/**
 * @fileoverview PaymentDestinations integrity & withdrawal, Slot edits & assignment,
 * Content Snapshots validation/publishing, Photos staging->GitHub publisher, and
 * expiry persistence job.
 * Authority: handoff-v4.md Sections 5.2, 5.7, 5.8, 5.9, 10 (T31, T32, T62, T63, T66).
 */

var PHOTO_FILE_ID_RE_ = /^[A-Za-z0-9_-]{3,200}$/;
var PHOTO_MAX_INPUT_BYTES_ = 5000000;

/**
 * Canonical GitHub repository path for an approved photo (matches scripts/build-photos.cjs `photos/`).
 */
function photoRepoPath_(fileId) {
  return 'photos/' + String(fileId || '').trim() + '-1200.jpg';
}

/**
 * Canonical public URL path served by Cloudflare Pages (matches dist/photos/ and web/js/state.js).
 */
function photoPublicUrl_(fileId) {
  return '/' + photoRepoPath_(fileId);
}

/**
 * Compute immutable content_hash for a PaymentDestinations row (Section 5.7).
 */
function computeDestinationHash_(dest) {
  var canonical = JSON.stringify({
    dest_id: String(dest.dest_id || ''),
    recipient_name: String(dest.recipient_name || ''),
    qr_file_id: String(dest.qr_file_id || ''),
    fallback_details: String(dest.fallback_details || '')
  });
  return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, canonical, Utilities.Charset.UTF_8));
}

/**
 * Verify all PaymentDestinations rows against content_hash; flag mutations in Health (T63).
 */
function verifyDestinationsIntegrity_(ctx) {
  invalidateRowCache_(ctx);
  var dests = readTable_(ctx, 'PaymentDestinations');
  var orders = readTable_(ctx, 'Orders');
  var referencedDests = {};
  for (var o = 0; o < orders.length; o++) {
    if (orders[o].dest_id) referencedDests[String(orders[o].dest_id)] = true;
  }

  var violations = [];
  for (var i = 0; i < dests.length; i++) {
    var d = dests[i];
    var expected = computeDestinationHash_(d);
    if (!d.content_hash) {
      if (referencedDests[String(d.dest_id)]) {
        violations.push(d.dest_id);
        upsertHealth_(ctx, 'dest_hash_violation:' + d.dest_id, 'destination_integrity', 'critical',
          d.dest_id, 'PaymentDestination content_hash missing on referenced destination');
      } else {
        updateRowCell_(ctx, 'PaymentDestinations', d._rowIndex, 'content_hash', expected);
        d.content_hash = expected;
        clearHealth_(ctx, 'dest_hash_violation:' + d.dest_id);
      }
      continue;
    }
    if (expected !== d.content_hash) {
      violations.push(d.dest_id);
      upsertHealth_(ctx, 'dest_hash_violation:' + d.dest_id, 'destination_integrity', 'critical',
        d.dest_id, 'PaymentDestination content_hash mismatch');
    } else {
      clearHealth_(ctx, 'dest_hash_violation:' + d.dest_id);
    }
  }
  return { ok: violations.length === 0, violations: violations };
}

/**
 * Withdraw a payment destination (blocks new orders; late bank evidence remains recordable) (T63).
 */
function withdrawDestination_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return withdrawDestination_(lockedCtx, params);
    });
  }
  var destId = String(params.dest_id || '').trim();
  var dests = readTable_(ctx, 'PaymentDestinations');
  for (var i = 0; i < dests.length; i++) {
    if (dests[i].dest_id === destId) {
      updateRowCell_(ctx, 'PaymentDestinations', dests[i]._rowIndex, 'status', 'withdrawn');
      writeTransition_(ctx, {
        order_id: '',
        from_status: 'dest:' + dests[i].status,
        to_status: 'dest:withdrawn',
        actor: params.actor || 'committee',
        reason: params.reason || 'withdraw_destination'
      });
      return { ok: true, data: { dest_id: destId, status: 'withdrawn' } };
    }
  }
  return { ok: false, error: { code: 'INVALID_INPUT', message: 'Destination not found', detail: {} } };
}

/**
 * Reissue payment instructions on an existing order to the current active destination (T31, T63).
 * Increments instructions_version without creating a new order or changing stock/money.
 */
function reissueInstructions_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return reissueInstructions_(lockedCtx, params);
    });
  }
  var orders = readTable_(ctx, 'Orders');
  var ord = orders.find(function (o) { return o.order_id === params.order_id; });
  if (!ord) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };

  var currentDest = findDestination_(ctx, null);
  if (!currentDest) return { ok: false, error: { code: 'INTERNAL', message: 'No active current destination', detail: {} } };

  var nextVer = (Number(ord.instructions_version) || 1) + 1;
  updateRowFields_(ctx, 'Orders', ord._rowIndex, {
    dest_id: currentDest.dest_id,
    instructions_version: nextVer,
    last_reviewed_at: ctx.nowIso
  });
  writeTransition_(ctx, {
    order_id: ord.order_id,
    from_status: ord.status,
    to_status: ord.status,
    actor: params.actor || 'committee',
    reason: 'reissue_instructions:' + currentDest.dest_id + ':v' + nextVer
  });
  return { ok: true, data: { order_id: ord.order_id, dest_id: currentDest.dest_id, instructions_version: nextVer } };
}

/**
 * Update a Slots row. Material edits (date, start, end, location, cancel) increment version,
 * set `needs_new_slot` on affected open orders, and queue `slot_changed` emails (T32, T57).
 */
function updateSlot_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return updateSlot_(lockedCtx, params);
    });
  }
  var slot = findSlot_(ctx, params.slot_id);
  if (!slot) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Slot not found', detail: {} } };

  var isMaterial =
    (params.date !== undefined && String(params.date) !== String(slot.date)) ||
    (params.start !== undefined && String(params.start) !== String(slot.start)) ||
    (params.end !== undefined && String(params.end) !== String(slot.end)) ||
    (params.location !== undefined && String(params.location) !== String(slot.location)) ||
    (params.status !== undefined && params.status === 'cancelled' && slot.status !== 'cancelled');

  var nextVer = Number(slot.version) || 1;
  if (isMaterial) nextVer++;

  var patch = { version: nextVer };
  if (params.date !== undefined) patch.date = params.date;
  if (params.start !== undefined) patch.start = params.start;
  if (params.end !== undefined) patch.end = params.end;
  if (params.location !== undefined) patch.location = params.location;
  if (params.capacity_orders !== undefined) patch.capacity_orders = params.capacity_orders;
  if (params.booking_cutoff !== undefined) patch.booking_cutoff = params.booking_cutoff;
  if (params.status !== undefined) patch.status = params.status;

  updateRowFields_(ctx, 'Slots', slot._rowIndex, patch);

  var affectedOrders = 0;
  if (isMaterial) {
    var orders = readTable_(ctx, 'Orders');
    for (var i = 0; i < orders.length; i++) {
      var ord = orders[i];
      if (ord.slot_id !== slot.slot_id) continue;
      var eff = effectiveStatus_(ord, ctx.nowMs);
      if (eff === 'pending_payment' || eff === 'payment_submitted' || eff === 'paid') {
        updateOrderFlag_(ctx, ord, 'needs_new_slot', true);
        enqueueEmail_(ctx, {
          order_id: ord.order_id,
          type: 'slot_changed',
          event_ref: slot.slot_id + '_v' + nextVer,
          instructions_version: ord.instructions_version,
          token_version: ord.token_version,
          recipient_email: ord.email_norm
        });
        affectedOrders++;
      }
    }
  }
  invalidateCatalogueResponseCache_();
  return { ok: true, data: { slot_id: slot.slot_id, version: nextVer, material: isMaterial, affected_orders: affectedOrders } };
}

/**
 * Committee assign_slot for an order (Section 5.8 / T62).
 */
function assignSlot_(ctx, params) {
  if (!ctx.lockHeld) {
    var res = withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return assignSlot_(lockedCtx, params);
    });
    if (res && res.ok && res.data && res.data.email_message_key &&
        typeof isEmailQueueOnly_ === 'function' && !isEmailQueueOnly_(ctx) &&
        typeof trySendSingleEmailNow_ === 'function') {
      try {
        trySendSingleEmailNow_(ctx, res.data.email_message_key);
      } catch (_) { /* best-effort instant send; 5-min worker retries */ }
    }
    return res;
  }
  var orders = readTable_(ctx, 'Orders');
  var ord = orders.find(function (o) { return o.order_id === params.order_id; });
  if (!ord) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };
  var eff = effectiveStatus_(ord, ctx.nowMs);
  if (eff === 'collected' || eff === 'cancelled' || eff === 'expired') {
    return { ok: false, error: { code: 'INVALID_STATE', message: 'Cannot assign slot in final state', detail: {} } };
  }

  var targetSlot = findSlot_(ctx, params.slot_id);
  var targetEndMs = parseSlotEndMs_(targetSlot);
  if (!targetSlot || targetSlot.status !== 'open' || targetEndMs === null || targetEndMs <= ctx.nowMs) {
    return { ok: false, error: { code: 'SLOT_INVALID', message: 'Target slot not open or has already ended', detail: {} } };
  }
  if (ord.slot_id === targetSlot.slot_id && !orderNeedsNewSlot_(ord, targetSlot)) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order is already assigned to this slot', detail: { slot_id: targetSlot.slot_id } } };
  }
  var occ = computeSlotOccupancy_(orders, ctx.nowMs);
  if (ord.slot_id !== targetSlot.slot_id && (occ[targetSlot.slot_id] || 0) >= (Number(targetSlot.capacity_orders) || 0)) {
    return { ok: false, error: { code: 'SLOT_FULL', message: 'Target slot is full', detail: {} } };
  }

  var filteredFlags = parseFlags_(ord.flags).filter(function (f) { return f !== 'needs_new_slot'; });
  var snapObj = {
    slot_id: targetSlot.slot_id, date: targetSlot.date,
    start: targetSlot.start, end: targetSlot.end, location: targetSlot.location
  };
  updateRowFields_(ctx, 'Orders', ord._rowIndex, {
    slot_id: targetSlot.slot_id,
    slot_snapshot: JSON.stringify(snapObj),
    slot_version_booked: Number(targetSlot.version) || 1,
    flags: serializeFlags_(filteredFlags)
  });
  writeTransition_(ctx, {
    order_id: ord.order_id,
    from_status: eff,
    to_status: eff,
    actor: params.actor || 'committee',
    reason: 'assign_slot:' + targetSlot.slot_id
  });
  invalidateCatalogueResponseCache_();

  var emailMessageKey = '';
  if (typeof enqueueEmail_ === 'function' && ord.email_norm && ord.email_norm !== '[REDACTED]') {
    var slotEnq = enqueueEmail_(ctx, {
      order_id: ord.order_id,
      type: 'slot_changed',
      event_ref: 'assign_' + targetSlot.slot_id + '_' + generateId_('SL'),
      instructions_version: ord.instructions_version,
      token_version: ord.token_version,
      recipient_email: ord.email_norm
    });
    if (slotEnq && slotEnq.ok && !slotEnq.duplicate) {
      emailMessageKey = slotEnq.message_key;
    }
  }
  return { ok: true, data: { order_id: ord.order_id, slot_id: targetSlot.slot_id, email_message_key: emailMessageKey } };
}

var PHOTO_FOCAL_POINTS_ = {
  'top-left': true, top: true, 'top-right': true,
  left: true, center: true, right: true,
  'bottom-left': true, bottom: true, 'bottom-right': true
};

var PHOTO_SCRIM_TONES_ = {
  light: true, dark: true, none: true
};

function isValidPhotoTarget_(target) {
  var t = String(target || '').trim();
  if (!t) return false;
  return /^(sku|collection|announcement|sizeguide):[A-Za-z0-9_-]+$/.test(t) ||
    /^hero:home:[A-Za-z0-9_-]+$/.test(t);
}

function isBannerPhotoTarget_(target) {
  var t = String(target || '').trim();
  return /^hero:home:[A-Za-z0-9_-]+$/.test(t) || /^collection:[A-Za-z0-9_-]+$/.test(t);
}

function parsePhotosManifestMap_(ctx) {
  var raw = ctx && ctx.props ? ctx.props.PHOTOS_MANIFEST_JSON : '';
  if (!raw) return {};
  try {
    var parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return (parsed.photos && typeof parsed.photos === 'object') ? parsed.photos : parsed;
    }
  } catch (_) { /* ignore malformed cached manifest */ }
  return {};
}

function buildEmbeddedPhotoMeta_(ph, manifestMap) {
  var fid = String(ph.file_id || '').trim();
  var m = (manifestMap && fid && manifestMap[fid]) ? manifestMap[fid] : null;
  var fp = String(ph.focal_point || '').trim() || 'center';
  var sc = String(ph.scrim_tone || '').trim() || 'dark';
  return {
    file_id: fid,
    url: ph.published_url || photoPublicUrl_(fid),
    alt_zh: ph.alt_zh || '',
    alt_en: ph.alt_en || '',
    focal_point: fp,
    scrim_tone: sc,
    widths: (m && Array.isArray(m.widths)) ? m.widths : [600, 1200],
    formats: (m && Array.isArray(m.formats)) ? m.formats : ['webp', 'jpg'],
    edge_color: (m && typeof m.edge_color === 'string' && m.edge_color) ? m.edge_color : null
  };
}

/**
 * Validate draft tabs and publish a new Snapshots row (Section 5.7).
 * Leaves previous snapshot live if validation fails.
 */
function publishSnapshot_(ctx) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return publishSnapshot_(lockedCtx);
    });
  }
  var merch = readTable_(ctx, 'Merch');
  var cols = readTable_(ctx, 'Collections');
  var bundles = readTable_(ctx, 'Bundles');
  var bundleComponents = readTable_(ctx, 'BundleComponents');
  var textRows = readTable_(ctx, 'Text');
  var sgRows = readTable_(ctx, 'SizeGuides');
  var annRows = readTable_(ctx, 'Announcements');
  var photos = readTable_(ctx, 'Photos');
  var slots = readTable_(ctx, 'Slots');
  var errors = [];

  var seenCollections = {};
  var collectionsById = {};
  for (var c = 0; c < cols.length; c++) {
    var col = cols[c];
    var cid = String(col.collection_id || '').trim();
    if (!cid) {
      errors.push('Collections row ' + col._rowIndex + ': missing collection_id');
    } else if (seenCollections[cid]) {
      errors.push('Collections row ' + col._rowIndex + ': duplicate collection_id ' + cid);
    } else {
      seenCollections[cid] = true;
      collectionsById[cid] = col;
    }
    if (isTruthyBool_(col.active) && (!String(col.title_zh || '').trim() || !String(col.title_en || '').trim())) {
      errors.push('Collections row ' + col._rowIndex + ': active collection requires title_zh and title_en');
    }
  }

  var seenSkus = {};
  for (var m = 0; m < merch.length; m++) {
    var sku = merch[m];
    var skuId = String(sku.sku_id || '').trim();
    if (!skuId) {
      errors.push('Merch row ' + sku._rowIndex + ': missing sku_id');
    } else if (seenSkus[skuId]) {
      errors.push('Merch row ' + sku._rowIndex + ': duplicate sku_id ' + skuId);
    } else {
      seenSkus[skuId] = true;
    }
    if (isTruthyBool_(sku.is_public) && isTruthyBool_(sku.active)) {
      if (parsePriceSen_(sku.price_rm) === null) {
        errors.push('Merch row ' + sku._rowIndex + ': invalid price_rm');
      }
      if (!String(sku.name_zh || '').trim() || !String(sku.name_en || '').trim()) {
        errors.push('Merch row ' + sku._rowIndex + ': public active SKU requires name_zh and name_en');
      }
      if (!sku.collection_id || !seenCollections[String(sku.collection_id).trim()]) {
        errors.push('Merch row ' + sku._rowIndex + ': unknown collection_id ' + sku.collection_id);
      }
    }
  }

  var seenSlots = {};
  for (var slIdx = 0; slIdx < slots.length; slIdx++) {
    var sl = slots[slIdx];
    var sid = String(sl.slot_id || '').trim();
    if (!sid) {
      errors.push('Slots row ' + sl._rowIndex + ': missing slot_id');
    } else if (seenSlots[sid]) {
      errors.push('Slots row ' + sl._rowIndex + ': duplicate slot_id ' + sid);
    } else {
      seenSlots[sid] = true;
    }

    var slStatus = String(sl.status || '').trim().toLowerCase();
    if (slStatus !== 'open' && slStatus !== 'cancelled') {
      if (slStatus === 'close' || slStatus === 'closed') {
        errors.push('Slots row ' + sl._rowIndex + ': invalid status "' + slStatus + '" (use "open" or "cancelled", not "close"/"closed")');
      } else {
        errors.push('Slots row ' + sl._rowIndex + ': invalid status "' + slStatus + '" (must be "open" or "cancelled")');
      }
    }

    var capVal = sl.capacity_orders === '' || sl.capacity_orders === null || sl.capacity_orders === undefined
      ? NaN
      : Number(sl.capacity_orders);
    if (!Number.isFinite(capVal) || capVal <= 0) {
      errors.push('Slots row ' + sl._rowIndex + ': capacity_orders must be a positive number');
    }

    var dateStr = formatSheetDate_(sl.date);
    var dateValid = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && Number.isFinite(Date.parse(dateStr + 'T00:00:00+08:00'));
    if (!dateValid) {
      errors.push('Slots row ' + sl._rowIndex + ': invalid or unparseable date');
    }

    var startStr = formatSheetTime_(sl.start);
    var startValid = /^\d{2}:\d{2}(:\d{2})?$/.test(startStr) &&
      (!dateValid || Number.isFinite(Date.parse(dateStr + 'T' + (startStr.length === 5 ? startStr + ':00' : startStr) + '+08:00')));
    if (!startValid) {
      errors.push('Slots row ' + sl._rowIndex + ': invalid or unparseable start');
    }

    if (parseSlotEndMs_(sl) === null) {
      errors.push('Slots row ' + sl._rowIndex + ': invalid or unparseable end');
    }

    var cutoffStr = String(sl.booking_cutoff || '').trim();
    if (!cutoffStr || !Number.isFinite(Date.parse(cutoffStr))) {
      errors.push('Slots row ' + sl._rowIndex + ': invalid or unparseable booking_cutoff');
    }
  }

  var textMap = {};
  for (var t = 0; t < textRows.length; t++) {
    var tr = textRows[t];
    if (!tr.key) continue;
    var entry = { zh: tr.zh || '', en: tr.en || '' };
    if (tr.ms !== undefined && tr.ms !== '') entry.ms = tr.ms;
    textMap[String(tr.key)] = entry;
  }
  if (!textMap.policy || !String(textMap.policy.zh || '').trim() || !String(textMap.policy.en || '').trim() || !String(textMap.policy.ms || '').trim() ||
    !textMap.privacy_notice || !String(textMap.privacy_notice.zh || '').trim() || !String(textMap.privacy_notice.en || '').trim() || !String(textMap.privacy_notice.ms || '').trim()) {
    errors.push('Text: policy and privacy_notice require zh, en, and ms');
  }

  var publishedPhotoIds = {};
  var seenApprovedBannerSlots = {};
  for (var phIdx = 0; phIdx < photos.length; phIdx++) {
    var phRow = photos[phIdx];
    var phStatus = String(phRow.status || '').trim();
    if (phStatus === 'removed') continue;

    var phTarget = String(phRow.target || '').trim();
    var phApproved = isTruthyBool_(phRow.approved);
    var phFocal = String(phRow.focal_point || '').trim();
    var phScrim = String(phRow.scrim_tone || '').trim();

    if (phApproved || phTarget || phFocal || phScrim) {
      if (!isValidPhotoTarget_(phTarget)) {
        errors.push('Photos row ' + phRow._rowIndex + ': invalid target "' + phTarget + '"');
      }
      if (phFocal && !PHOTO_FOCAL_POINTS_[phFocal]) {
        errors.push('Photos row ' + phRow._rowIndex + ': invalid focal_point "' + phFocal + '"');
      }
      if (phScrim && !PHOTO_SCRIM_TONES_[phScrim]) {
        errors.push('Photos row ' + phRow._rowIndex + ': invalid scrim_tone "' + phScrim + '"');
      }
      if (isBannerPhotoTarget_(phTarget)) {
        var phSortNum = Number(phRow.sort);
        if (phSortNum !== 1 && phSortNum !== 2) {
          errors.push('Photos row ' + phRow._rowIndex + ': banner target ' + phTarget + ' sort must be 1 (desktop) or 2 (phone)');
        } else if (phApproved) {
          var bannerSlotKey = phTarget + '#' + phSortNum;
          if (seenApprovedBannerSlots[bannerSlotKey]) {
            errors.push('Photos row ' + phRow._rowIndex + ': duplicate approved banner slot (' + phTarget + ', sort ' + phSortNum + ')');
          } else {
            seenApprovedBannerSlots[bannerSlotKey] = true;
          }
        }
      }
    }

    if (phStatus === 'published' && phApproved && phRow.file_id) {
      publishedPhotoIds[String(phRow.file_id)] = true;
    }
  }
  for (var a = 0; a < annRows.length; a++) {
    var ann = annRows[a];
    if (isTruthyBool_(ann.active) && ann.photo_ref && !publishedPhotoIds[String(ann.photo_ref)]) {
      errors.push('Announcements row ' + ann._rowIndex + ': photo_ref ' + ann.photo_ref + ' is not published and approved');
    }
  }

  // Validate Bundles & BundleComponents (v4.2-W1 / Section 5.7).
  var merchByItem = indexMerchByItem_(merch);
  var seenBundles = {};
  var compsByBundle = {};
  for (var b = 0; b < bundles.length; b++) {
    var bRow = bundles[b];
    var bid = String(bRow.bundle_id || '').trim();
    if (!bid) {
      errors.push('Bundles row ' + bRow._rowIndex + ': missing bundle_id');
    } else if (seenBundles[bid]) {
      errors.push('Bundles row ' + bRow._rowIndex + ': duplicate bundle_id ' + bid);
    } else {
      seenBundles[bid] = bRow;
      compsByBundle[bid] = [];
    }
    if (parseBundlePriceSen_(bRow.bundle_price_sen) === null) {
      errors.push('Bundles row ' + bRow._rowIndex + ': bundle_price_sen must be a positive integer');
    }
    if (!String(bRow.name_zh || '').trim() || !String(bRow.name_en || '').trim()) {
      errors.push('Bundles row ' + bRow._rowIndex + ': requires name_zh and name_en');
    }
  }

  var seenCompPairs = {};
  for (var bc = 0; bc < bundleComponents.length; bc++) {
    var comp = bundleComponents[bc];
    var compBid = String(comp.bundle_id || '').trim();
    if (!compBid || !seenBundles[compBid]) {
      errors.push('BundleComponents row ' + comp._rowIndex + ': orphan component for unknown bundle_id ' + compBid);
      continue;
    }
    var compIdx = Number(comp.component_index);
    if (!Number.isInteger(compIdx) || compIdx < 1) {
      errors.push('BundleComponents row ' + comp._rowIndex + ': component_index must be a positive integer');
    } else {
      var pairKey = compBid + '#' + compIdx;
      if (seenCompPairs[pairKey]) {
        errors.push('BundleComponents row ' + comp._rowIndex + ': duplicate (bundle_id, component_index) ' + pairKey);
      } else {
        seenCompPairs[pairKey] = true;
      }
    }

    var compItemId = String(comp.component_item_id || '').trim();
    var itemRows = compItemId ? (merchByItem[compItemId] || []) : [];
    if (!compItemId || itemRows.length === 0) {
      errors.push('BundleComponents row ' + comp._rowIndex + ': unknown component_item_id ' + compItemId);
      continue;
    }

    var bundleIsActive = isTruthyBool_(seenBundles[compBid].active);
    var hasLishifu = false;
    var hasNonPublic = false;
    var minVarPrice = null;
    for (var ir = 0; ir < itemRows.length; ir++) {
      if (isLishifuSku_(itemRows[ir])) {
        hasLishifu = true;
        break;
      }
      if (!isTruthyBool_(itemRows[ir].is_public)) {
        hasNonPublic = true;
        continue;
      }
      if (isVariantCatalogSellable_(itemRows[ir], collectionsById)) {
        var vp = parsePriceSen_(itemRows[ir].price_rm);
        if (minVarPrice === null || vp < minVarPrice) minVarPrice = vp;
      }
    }
    if (hasLishifu) {
      errors.push('BundleComponents row ' + comp._rowIndex + ': item ' + compItemId + ' is 理事服 (never bundleable)');
    } else if (bundleIsActive && hasNonPublic) {
      errors.push('BundleComponents row ' + comp._rowIndex + ': item ' + compItemId + ' is non-public or 理事服 (never bundleable)');
    } else if (bundleIsActive && minVarPrice === null) {
      errors.push('BundleComponents row ' + comp._rowIndex + ': item ' + compItemId + ' has no sellable variants in an active collection');
    }
    compsByBundle[compBid].push({
      component_index: compIdx,
      minVarPrice: minVarPrice,
      validItem: !hasLishifu && (!bundleIsActive || (!hasNonPublic && minVarPrice !== null))
    });
  }

  for (var b2 = 0; b2 < bundles.length; b2++) {
    var br = bundles[b2];
    var b2Id = String(br.bundle_id || '').trim();
    if (!b2Id || !compsByBundle[b2Id]) continue;
    var b2Active = isTruthyBool_(br.active);
    var bComps = compsByBundle[b2Id].slice().sort(function (x, y) {
      return (Number(x.component_index) || 0) - (Number(y.component_index) || 0);
    });
    if (bComps.length < 2) {
      errors.push('Bundles row ' + br._rowIndex + ': bundle ' + b2Id + ' must have at least 2 components');
      continue;
    }
    var contiguous = true;
    var allItemsValid = true;
    var minPossibleRetailSen = 0;
    for (var ci = 0; ci < bComps.length; ci++) {
      if (bComps[ci].component_index !== ci + 1) contiguous = false;
      if (!bComps[ci].validItem || bComps[ci].minVarPrice === null) allItemsValid = false;
      else minPossibleRetailSen += bComps[ci].minVarPrice;
    }
    if (!contiguous) {
      errors.push('Bundles row ' + br._rowIndex + ': bundle ' + b2Id + ' component_index must start at 1 with no gaps');
    }
    var bPrice = parseBundlePriceSen_(br.bundle_price_sen);
    if (b2Active && bPrice !== null && allItemsValid && bPrice > minPossibleRetailSen) {
      errors.push('Bundles row ' + br._rowIndex + ': bundle_price_sen (' + bPrice + ') exceeds min_possible_retail_sen (' + minPossibleRetailSen + ')');
    }
  }

  if (errors.length > 0) {
    upsertHealth_(ctx, 'publish_draft_errors', 'publish', 'high', 'Snapshots', errors.join('; '));
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Draft validation failed; previous snapshot kept live', detail: { errors: errors } } };
  }
  clearHealth_(ctx, 'publish_draft_errors');

  // Attach ONLY published & approved photos (T66, W1.1 T78(b), D34).
  var manifestMap = parsePhotosManifestMap_(ctx);
  var photosBySku = {};
  var sizeGuideImagesOut = {};
  var approvedBannerTargets = {};
  var publishedBannersByTarget = {};
  for (var p = 0; p < photos.length; p++) {
    var ph = photos[p];
    var pStatus = String(ph.status || '').trim();
    var pApproved = isTruthyBool_(ph.approved);
    var pTarget = String(ph.target || '').trim();
    if (pStatus === 'removed') continue;

    if (pApproved && isBannerPhotoTarget_(pTarget)) {
      approvedBannerTargets[pTarget] = true;
    }
    if (pStatus !== 'published' || !pApproved) continue;

    if (pTarget.indexOf('sku:') === 0) {
      var targetSku = pTarget.slice(4);
      if (!photosBySku[targetSku]) photosBySku[targetSku] = [];
      photosBySku[targetSku].push({
        url: ph.published_url || photoPublicUrl_(ph.file_id),
        alt_zh: ph.alt_zh || '',
        alt_en: ph.alt_en || '',
        sort: Number(ph.sort) || 0
      });
    } else if (pTarget.indexOf('sizeguide:') === 0) {
      var guideKey = pTarget.slice(10);
      if (!sizeGuideImagesOut[guideKey]) sizeGuideImagesOut[guideKey] = [];
      var sgMeta = buildEmbeddedPhotoMeta_(ph, manifestMap);
      sizeGuideImagesOut[guideKey].push({
        file_id: sgMeta.file_id,
        url: sgMeta.url,
        alt_zh: sgMeta.alt_zh,
        alt_en: sgMeta.alt_en,
        widths: sgMeta.widths,
        formats: sgMeta.formats,
        sort: Number(ph.sort) || 0
      });
    } else if (isBannerPhotoTarget_(pTarget)) {
      var pSort = Number(ph.sort);
      if (!publishedBannersByTarget[pTarget]) publishedBannersByTarget[pTarget] = {};
      if (pSort === 1) publishedBannersByTarget[pTarget].desktop = ph;
      else if (pSort === 2) publishedBannersByTarget[pTarget].phone = ph;
    }
  }

  Object.keys(sizeGuideImagesOut).forEach(function (gk) {
    sizeGuideImagesOut[gk].sort(function (a, b) { return a.sort - b.sort; });
    sizeGuideImagesOut[gk] = sizeGuideImagesOut[gk].map(function (im) {
      return {
        file_id: im.file_id,
        url: im.url,
        alt_zh: im.alt_zh,
        alt_en: im.alt_en,
        widths: im.widths,
        formats: im.formats
      };
    });
  });

  // Evaluate complete vs incomplete banner pairs (T78(b), D25, D42).
  var healthRows = readTable_(ctx, 'Health');
  var allBannerTargetsToCheck = Object.assign({}, approvedBannerTargets);
  for (var h = 0; h < healthRows.length; h++) {
    var hk = String(healthRows[h].alert_key || '');
    if (healthRows[h].status !== 'resolved' && hk.indexOf('banner_incomplete:') === 0) {
      allBannerTargetsToCheck[hk.slice('banner_incomplete:'.length)] = true;
    }
  }

  var heroSlidesOut = [];
  var collectionBannersOut = {};
  Object.keys(allBannerTargetsToCheck).sort().forEach(function (bt) {
    var pair = publishedBannersByTarget[bt] || {};
    var hasDesktop = Boolean(pair.desktop);
    var hasPhone = Boolean(pair.phone);
    var alertKey = 'banner_incomplete:' + bt;
    if (hasDesktop && hasPhone) {
      var entry = {
        target: bt,
        desktop: buildEmbeddedPhotoMeta_(pair.desktop, manifestMap),
        phone: buildEmbeddedPhotoMeta_(pair.phone, manifestMap)
      };
      if (bt.indexOf('hero:home:') === 0) {
        entry.slide_id = bt.slice('hero:home:'.length);
        heroSlidesOut.push(entry);
      } else if (bt.indexOf('collection:') === 0) {
        var colId = bt.slice('collection:'.length);
        entry.collection_id = colId;
        collectionBannersOut[colId] = entry;
      }
      clearHealth_(ctx, alertKey);
    } else if (approvedBannerTargets[bt]) {
      var missingPart = !hasDesktop && !hasPhone
        ? 'desktop (sort 1) and phone (sort 2) not published'
        : (!hasDesktop ? 'missing published desktop (sort 1)' : 'missing published phone (sort 2)');
      upsertHealth_(ctx, alertKey, 'publish', 'medium', bt, 'Incomplete banner pair for ' + bt + ': ' + missingPart + '; using default fallback');
    } else {
      clearHealth_(ctx, alertKey);
    }
  });
  heroSlidesOut.sort(function (a, b) {
    return String(a.slide_id).localeCompare(String(b.slide_id));
  });
  var stripRowMeta = function (row) {
    var clean = Object.assign({}, row);
    delete clean._rowIndex;
    return clean;
  };
  var merchOut = merch.map(function (row) {
    var copy = stripRowMeta(row);
    var rowSkuId = String(row.sku_id || '').trim();
    var imgs = photosBySku[rowSkuId] || [];
    imgs.sort(function (a, b) { return a.sort - b.sort; });
    copy.images = imgs.map(function (im) { return { url: im.url, alt_zh: im.alt_zh, alt_en: im.alt_en }; });
    return copy;
  });

  var sizeGuides = {};
  for (var s = 0; s < sgRows.length; s++) {
    var sg = sgRows[s];
    if (!sg.guide_key) continue;
    if (!sizeGuides[sg.guide_key]) sizeGuides[sg.guide_key] = [];
    sizeGuides[sg.guide_key].push({
      size: sg.size_label, chest_cm: sg.chest_cm, length_cm: sg.length_cm,
      notes_zh: sg.notes_zh || '', notes_en: sg.notes_en || ''
    });
  }

  var lastSnap = readLastRow_(ctx, 'Snapshots');
  var lastVer = lastSnap ? Number(lastSnap.version) : 0;
  if (!Number.isFinite(lastVer) || lastVer <= 0) {
    var existingSnaps = readTable_(ctx, 'Snapshots');
    lastVer = existingSnaps.length > 0 ? (Number(existingSnaps[existingSnaps.length - 1].version) || 0) : 0;
  }
  var nextVer = lastVer + 1;
  var payload = {
    version: nextVer,
    merch: merchOut,
    collections: cols.map(stripRowMeta),
    bundles: bundles.map(stripRowMeta),
    bundle_components: bundleComponents.map(stripRowMeta),
    text: textMap,
    size_guides: sizeGuides,
    size_guide_images: sizeGuideImagesOut,
    hero_slides: heroSlidesOut,
    collection_banners: collectionBannersOut,
    announcements: annRows.map(stripRowMeta)
  };
  appendRows_(ctx, 'Snapshots', [{
    version: nextVer,
    published_at: ctx.nowIso,
    json: JSON.stringify(payload)
  }]);
  CacheService.getScriptCache().remove(CATALOGUE_CACHE_KEY_);
  invalidateCatalogueResponseCache_();
  return { ok: true, data: { version: nextVer } };
}

/**
 * Sync Photos staging -> GitHub site repo (Section 5.9 / T66).
 * Enforces model_permission (never inherited via `replaces`) and removes un-approved copies.
 */
function syncPhotos_(ctx) {
  var repo = ctx.props.GITHUB_REPO || '';
  var token = ctx.props.GITHUB_TOKEN || '';
  var stagingFolderId = ctx.props.PHOTO_STAGING_FOLDER_ID || '';
  var siteOrigin = String(ctx.props.SITE_ORIGIN || 'https://csvtestpage.pages.dev').replace(/\/+$/, '');
  if (!repo || !token || !stagingFolderId) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'GitHub/staging config missing', detail: {} } };
  }

  var photos = readTable_(ctx, 'Photos');
  var photosById = {};
  for (var i = 0; i < photos.length; i++) photosById[photos[i].file_id] = photos[i];

  var published = 0;
  var removed = 0;
  var rejected = 0;

  for (var p = 0; p < photos.length; p++) {
    var row = photos[p];
    var isApproved = isTruthyBool_(row.approved);

    // Carry over alt text from `replaces`, NEVER model_permission (T66).
    if (row.replaces && photosById[row.replaces]) {
      var prev = photosById[row.replaces];
      var altPatch = {};
      if (!row.alt_zh && prev.alt_zh) { altPatch.alt_zh = prev.alt_zh; row.alt_zh = prev.alt_zh; }
      if (!row.alt_en && prev.alt_en) { altPatch.alt_en = prev.alt_en; row.alt_en = prev.alt_en; }
      if (Object.keys(altPatch).length > 0) updateRowFields_(ctx, 'Photos', row._rowIndex, altPatch);
    }

    if (isApproved && row.status !== 'published') {
      if (!isTruthyBool_(row.model_permission)) {
        updateRowFields_(ctx, 'Photos', row._rowIndex, { status: 'failed', last_error: 'MODEL_PERMISSION_REQUIRED' });
        rejected++;
        continue;
      }
      var safeFileId = String(row.file_id || '').trim();
      if (!PHOTO_FILE_ID_RE_.test(safeFileId)) {
        updateRowFields_(ctx, 'Photos', row._rowIndex, { status: 'failed', last_error: 'INVALID_FILE_ID' });
        rejected++;
        continue;
      }

      var file = DriveApp.getFileById(safeFileId);
      var bytes = file.getBlob().getBytes();
      if (!bytes || bytes.length === 0 || bytes.length > PHOTO_MAX_INPUT_BYTES_) {
        updateRowFields_(ctx, 'Photos', row._rowIndex, { status: 'failed', last_error: 'FILE_TOO_LARGE' });
        rejected++;
        continue;
      }
      var ghPath = photoRepoPath_(safeFileId);
      var existingSha = '';
      var preGetRes = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/contents/' + ghPath, {
        method: 'get',
        muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' }
      });
      if (preGetRes.getResponseCode() === 200) {
        try {
          existingSha = JSON.parse(preGetRes.getContentText()).sha || '';
        } catch (_) {
          existingSha = '';
        }
      }
      var putPayload = { message: 'Publish approved photo ' + safeFileId, content: Utilities.base64Encode(bytes) };
      if (existingSha) putPayload.sha = existingSha;
      var putRes = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/contents/' + ghPath, {
        method: 'put',
        contentType: 'application/json',
        muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
        payload: JSON.stringify(putPayload)
      });
      if (putRes.getResponseCode() !== 201 && putRes.getResponseCode() !== 200) {
        updateRowFields_(ctx, 'Photos', row._rowIndex, { status: 'failed', last_error: 'GITHUB_HTTP_' + putRes.getResponseCode() });
        rejected++;
        continue;
      }
      var putBody = JSON.parse(putRes.getContentText());
      var commitSha = putBody.commit && putBody.commit.sha ? putBody.commit.sha : '';
      var pubUrl = photoPublicUrl_(safeFileId);
      var headRes = UrlFetchApp.fetch(siteOrigin + pubUrl, { method: 'get', muteHttpExceptions: true });
      if (headRes.getResponseCode() !== 200) {
        updateRowFields_(ctx, 'Photos', row._rowIndex, { status: 'failed', last_error: 'LIVE_HTTP_' + headRes.getResponseCode() });
        rejected++;
        continue;
      }

      updateRowFields_(ctx, 'Photos', row._rowIndex, {
        status: 'published',
        commit_sha: commitSha,
        published_url: pubUrl,
        last_error: ''
      });
      published++;
    } else if (!isApproved && row.status === 'published') {
      // Un-approved: remove committed file from repo (T66).
      var delPath = photoRepoPath_(row.file_id);
      var getRes = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/contents/' + delPath, {
        method: 'get',
        muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' }
      });
      if (getRes.getResponseCode() === 200) {
        var fileMeta = JSON.parse(getRes.getContentText());
        var delRes = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/contents/' + delPath, {
          method: 'delete',
          contentType: 'application/json',
          muteHttpExceptions: true,
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
          payload: JSON.stringify({ message: 'Remove unapproved photo ' + row.file_id, sha: fileMeta.sha })
        });
        var delCode = delRes.getResponseCode();
        if (delCode !== 200 && delCode !== 204) {
          updateRowFields_(ctx, 'Photos', row._rowIndex, { last_error: 'GITHUB_DELETE_HTTP_' + delCode });
          upsertHealth_(ctx, 'photo_delete_error:' + row.file_id, 'photos', 'high', row.file_id,
            'Failed to delete unapproved photo from GitHub: HTTP ' + delCode);
          rejected++;
          continue;
        }
      }
      clearHealth_(ctx, 'photo_delete_error:' + row.file_id);
      updateRowFields_(ctx, 'Photos', row._rowIndex, {
        status: 'removed',
        published_url: '',
        last_error: ''
      });
      removed++;
    }
  }

  return { ok: true, data: { published: published, removed: removed, rejected: rejected } };
}

/**
 * Scheduled job: persist stored status = 'expired' for orders effectively expired (Section 5.2).
 */
function persistExpiredOrders_(ctx) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return persistExpiredOrders_(lockedCtx);
    });
  }
  var orders = readTable_(ctx, 'Orders');
  var persisted = 0;
  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    if (ord.status === 'pending_payment' && effectiveStatus_(ord, ctx.nowMs) === 'expired') {
      updateRowCell_(ctx, 'Orders', ord._rowIndex, 'status', 'expired');
      writeTransition_(ctx, {
        order_id: ord.order_id,
        from_status: 'pending_payment',
        to_status: 'expired',
        actor: 'system',
        reason: 'expire_job'
      });
      persisted++;
    }
  }
  if (persisted > 0) invalidateCatalogueResponseCache_();
  return { ok: true, data: { persisted: persisted } };
}
