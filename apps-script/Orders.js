/**
 * @fileoverview Effective state machine, order lifecycle, idempotent checkout,
 * authenticated buyer endpoints, and internal committee/staff transitions.
 * Authority: handoff-v4.md Sections 5.1, 5.2, 5.4, 5.5, 5.6, 5.7, 5.8, 5.11, 7; CONTRACT.md.
 */

var QR_CACHE_PREFIX_ = 'p1_dest_qr_v1_';

/**
 * Single authoritative effective_status(order, nowMs) (Section 5.2).
 * Fails closed to 'expired' if pending_payment has blank or malformed expires_at.
 */
function effectiveStatus_(order, nowMs) {
  if (!order) return 'expired';
  if (order.status === 'pending_payment') {
    if (!order.expires_at) return 'expired';
    var expMs = Date.parse(order.expires_at);
    if (!Number.isFinite(expMs) || nowMs >= expMs) return 'expired';
  }
  return order.status;
}

/**
 * Fetch and cache destination QR as data: URL OUTSIDE ScriptLock (Section 5.7, 5.11).
 */
function getDestinationQrDataUrl_(ctx, dest) {
  if (!dest || !dest.qr_file_id) return '';
  var cacheKey = QR_CACHE_PREFIX_ + dest.dest_id + '_' + String(dest.content_hash || dest.instructions_version || '1');
  var cache = CacheService.getScriptCache();
  var cached = cache.get(cacheKey);
  if (cached) return cached;

  try {
    var blob = DriveApp.getFileById(String(dest.qr_file_id)).getBlob();
    var mime = blob.getContentType() || 'image/png';
    var b64 = Utilities.base64Encode(blob.getBytes());
    var dataUrl = 'data:' + mime + ';base64,' + b64;
    try { cache.put(cacheKey, dataUrl, 21600); } catch (_) { /* ignore cache size limit */ }
    return dataUrl;
  } catch (_) {
    return '';
  }
}

/**
 * Unified needs_new_slot check (Finding #10).
 */
function orderNeedsNewSlot_(order, slot, flags) {
  var flagList = flags || parseFlags_(order.flags);
  if (flagList.indexOf('needs_new_slot') !== -1) return true;
  if (!slot || slot.status !== 'open') return true;
  return Number(order.slot_version_booked) !== Number(slot.version);
}

/**
 * Parse slot end timestamp in Asia/Kuala_Lumpur (+08:00), failing closed to null if malformed (Finding #6).
 */
function parseSlotEndMs_(slot) {
  if (!slot) return null;
  var dateStr = formatSheetDate_(slot.date);
  var endStr = formatSheetTime_(slot.end);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(endStr)) return null;
  var timePart = endStr.length === 5 ? endStr + ':00' : endStr;
  var ms = Date.parse(dateStr + 'T' + timePart + '+08:00');
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Derive public display_state from effective status, balances, and slot state (CONTRACT.md §3).
 */
function computeDisplayState_(order, eff, balances, slot, nowMs) {
  var flags = parseFlags_(order.flags);
  if (eff === 'pending_payment') return 'awaiting_payment';
  if (eff === 'payment_submitted') return 'awaiting_verification';
  if (eff === 'collected') return 'collected';
  if (eff === 'cancelled' || eff === 'expired') {
    if (balances.refund_owed > 0) return 'refund_pending';
    if (balances.refunded > 0 && balances.net_retained === 0 && balances.refund_owed === 0) return 'refunded';
    return eff;
  }
  if (eff === 'paid') {
    if (orderNeedsNewSlot_(order, slot, flags)) return 'needs_new_slot';
    var endMs = parseSlotEndMs_(slot);
    if (endMs !== null && nowMs < endMs) return 'ready_for_pickup';
    return 'paid';
  }
  return eff;
}

/**
 * Check whether an expired or cancelled order is still within the late-evidence window (Section 5.2, 5.9).
 */
function isWithinLateEvidenceWindow_(order, eff, cfg, nowMs) {
  if (eff !== 'expired' && eff !== 'cancelled') return false;
  var lateDaysMs = (cfg.late_evidence_days || 14) * 86400000;
  var refIso = eff === 'expired' ? (order.expires_at || order.created_at) : (order.last_reviewed_at || order.created_at);
  var refMs = Date.parse(refIso);
  return Number.isFinite(refMs) && (nowMs < refMs + lateDaysMs);
}

/**
 * Count completed receipt uploads for an order (excludes prepared/failed UploadLog rows).
 */
function countCompletedUploads_(ctx, orderId) {
  var uploads = readTable_(ctx, 'UploadLog');
  var count = 0;
  for (var i = 0; i < uploads.length; i++) {
    if (uploads[i].order_id === orderId && uploads[i].status === 'completed') count++;
  }
  return count;
}

/**
 * Derive server-computed can.* booleans (CONTRACT.md §3).
 */
function computeCanActions_(order, eff, flags, slot, uploadCount, cfg, nowMs) {
  var closed = Boolean(order.closed_at);
  var withinLateWindow = isWithinLateEvidenceWindow_(order, eff, cfg, nowMs);

  var canUpload = !closed &&
    (eff === 'pending_payment' || eff === 'payment_submitted' || withinLateWindow) &&
    (uploadCount < (cfg.max_uploads_per_order || 3));

  var canCancel = !closed && eff === 'pending_payment';
  var canRequestCancel = !closed && eff === 'payment_submitted' && flags.indexOf('cancel_requested') === -1;

  var needsNewSlot = orderNeedsNewSlot_(order, slot, flags);
  var cutoffOk = slot && slot.booking_cutoff ? (nowMs < Date.parse(slot.booking_cutoff)) : false;
  var canReschedule = !closed &&
    (eff === 'pending_payment' || eff === 'payment_submitted' || eff === 'paid') &&
    (needsNewSlot || cutoffOk);

  return {
    upload: canUpload,
    cancel: canCancel,
    request_cancel: canRequestCancel,
    reschedule: canReschedule
  };
}

/**
 * Format identical public order object for order.create and order.get (CONTRACT.md §2.2, §2.3).
 */
function formatOrderPayload_(ctx, order, lines, balances, slot, dest, qrDataUrl, uploadCount, cfg) {
  var eff = effectiveStatus_(order, ctx.nowMs);
  var flags = parseFlags_(order.flags);
  var displayState = computeDisplayState_(order, eff, balances, slot, ctx.nowMs);
  var can = computeCanActions_(order, eff, flags, slot, uploadCount, cfg, ctx.nowMs);

  var activePickupStates = ['awaiting_payment', 'awaiting_verification', 'paid', 'needs_new_slot', 'ready_for_pickup'];
  var pickupCode = activePickupStates.indexOf(displayState) !== -1
    ? derivePickupCode_(order.order_id, ctx.props.server_secret)
    : null;

  var slotOut = null;
  if (order.slot_snapshot) {
    try {
      slotOut = JSON.parse(order.slot_snapshot);
    } catch (_) {
      slotOut = null;
    }
  }
  if (!slotOut && slot) {
    slotOut = {
      slot_id: slot.slot_id,
      date: slot.date,
      start: slot.start,
      end: slot.end,
      location: slot.location
    };
  }

  var publicLines = [];
  for (var i = 0; i < lines.length; i++) {
    publicLines.push({
      sku_id: lines[i].sku_id,
      name_zh: lines[i].name_zh || '',
      name_en: lines[i].name_en || '',
      variant_label: lines[i].variant_label || '',
      qty: Number(lines[i].qty),
      unit_price_sen: Number(lines[i].unit_price_sen)
    });
  }

  return {
    order_id: order.order_id,
    display_state: displayState,
    created_at: order.created_at,
    expires_at: order.expires_at,
    total_sen: Number(order.total_sen),
    amount_due_sen: balances.amount_due,
    refund_owed_sen: balances.refund_owed,
    lines: publicLines,
    slot: slotOut,
    payment: {
      dest_id: order.dest_id,
      instructions_version: Number(order.instructions_version) || 1,
      recipient_name: dest ? dest.recipient_name : '',
      qr_data_url: qrDataUrl || '',
      fallback_details: dest ? dest.fallback_details : '',
      reference: order.order_id
    },
    receipt_status: uploadCount > 0 ? 'received' : 'none',
    pickup_code: pickupCode,
    flags: flags,
    can: can
  };
}

/**
 * Find PaymentDestination row by dest_id (or current active destination).
 */
function findDestination_(ctx, destId) {
  var dests = readTable_(ctx, 'PaymentDestinations');
  for (var i = 0; i < dests.length; i++) {
    if (destId && dests[i].dest_id === destId) return dests[i];
    if (!destId && dests[i].status === 'current') return dests[i];
  }
  return null;
}

/**
 * Find Slot row by slot_id.
 */
function findSlot_(ctx, slotId) {
  var slots = readTable_(ctx, 'Slots');
  for (var i = 0; i < slots.length; i++) {
    if (slots[i].slot_id === slotId) return slots[i];
  }
  return null;
}

/**
 * Authenticate an order request with constant-time HMAC verification and link-expiry check.
 * Always returns uniform TOKEN_INVALID on unknown order_id, bad token, or expired/anonymised link (T15).
 */
function authenticateOrder_(ctx, orderId, token, cfg) {
  var orders = readTable_(ctx, 'Orders');
  var ord = null;
  var oid = typeof orderId === 'string' ? orderId.trim() : '';
  for (var i = 0; i < orders.length; i++) {
    if (orders[i].order_id === oid) { ord = orders[i]; break; }
  }
  var secret = ctx.props.server_secret;
  var secretEpoch = cfg ? cfg.secret_epoch : 1;
  var verified = verifyOrderToken_(ord ? ord.order_id : '', ord ? ord.token_version : '', token, secret, secretEpoch);
  var accessible = ord ? isLinkAccessible_(ord, ctx.nowMs, cfg) : false;

  if (!verified || !accessible) {
    return { ok: false, error: { code: 'TOKEN_INVALID', message: 'Invalid or expired order link.', detail: {} } };
  }
  return { ok: true, order: ord, allOrders: orders };
}

/**
 * POST order.create (Sections 5.1, 5.3, 5.5, 5.6, 5.11; CONTRACT.md §2.2).
 */
function handleOrderCreate_(ctx, body) {
  // 1. Pre-lock validation (ignores tampered price/status/paid fields — T11).
  var requestId = typeof body.request_id === 'string' ? body.request_id.trim() : '';
  if (!requestId || requestId.length > 128) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Invalid request_id', detail: { fields: { request_id: 'required' } } } };
  }

  var rawName = typeof body.name === 'string' ? body.name.trim() : '';
  var emailNorm = normalizeEmail_(body.email);
  var whatsappNorm = normalizeMalaysiaPhone_(body.whatsapp);
  var slotId = typeof body.slot_id === 'string' ? body.slot_id.trim() : '';
  var aggLines = aggregateLines_(body.lines);
  var consentVer = typeof body.consent_policy_version === 'string' ? body.consent_policy_version.trim() : '';
  var quotedVersion = body.quoted_version;
  var quotedTotal = body.quoted_total_sen;

  var fieldErrors = {};
  if (!rawName || rawName.length > 120) fieldErrors.name = 'Invalid name';
  if (!emailNorm) fieldErrors.email = 'Invalid email';
  if (!whatsappNorm) fieldErrors.whatsapp = 'Valid Malaysian mobile number required (+601x...)';
  if (!slotId) fieldErrors.slot_id = 'Pickup slot required';
  if (!aggLines) fieldErrors.lines = 'Valid cart lines with positive integer qty required';
  if (!consentVer) fieldErrors.consent_policy_version = 'Privacy policy consent required';
  if (typeof quotedVersion !== 'number' || typeof quotedTotal !== 'number' || !Number.isInteger(quotedTotal) || quotedTotal < 0) {
    fieldErrors.quoted_total_sen = 'Valid quote required';
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Invalid checkout input', detail: { fields: fieldErrors } } };
  }

  var fingerprint = computeCheckoutFingerprint_(aggLines, rawName, whatsappNorm, emailNorm, slotId);

  // 2. Under ScriptLock: check request_id replay FIRST (T06, T07, T09, T51).
  var lockedResult = withScriptLock_({ ctx: ctx }, function (lctx) {
    var orders = readTable_(lctx, 'Orders');
    for (var r = 0; r < orders.length; r++) {
      if (orders[r].request_id === requestId) {
        var existing = orders[r];
        if (existing.fingerprint !== fingerprint) {
          return { ok: false, error: { code: 'REQUEST_CONFLICT', message: 'Request ID already used with different checkout details', detail: {} } };
        }
        return {
          ok: true,
          replay: true,
          order: existing,
          cfg: readConfig_(lctx)
        };
      }
    }

    var cfg = readConfig_(lctx);
    if (!cfg.shop_open) {
      return { ok: false, error: { code: 'SHOP_CLOSED', message: cfg.closed_message, detail: {} } };
    }
    if (consentVer !== cfg.policy_version) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: 'Outdated privacy/policy version', detail: { fields: { consent_policy_version: cfg.policy_version } } } };
    }

    // Server-side contact & volume limits (Section 5.6 / T13, T14, T56).
    var totalUnits = 0;
    for (var q = 0; q < aggLines.length; q++) totalUnits += aggLines[q].qty;
    if (totalUnits > cfg.max_units_per_order) {
      return { ok: false, error: { code: 'LIMIT_REACHED', message: 'Maximum units per order exceeded', detail: { limit: 'max_units_per_order' } } };
    }

    // Run recovery under lock before stock-changing checks (Section 5.1).
    runRecovery_(lctx);
    orders = readTable_(lctx, 'Orders');

    var targetSkuIds = aggLines.map(function (x) { return x.sku_id; });
    var frozenSkus = getIntegrityFrozenSkus_(lctx);
    var pauseReasons = evaluateLivePauseReasons_(lctx, cfg, orders, frozenSkus, targetSkuIds);
    if (pauseReasons.length > 0) {
      return { ok: false, error: { code: 'SHOP_PAUSED', message: cfg.paused_message, detail: {} } };
    }

    var pendingForContact = 0;
    var submittedForContact = 0;
    var ordersLastHour = 0;
    var hourAgoMs = lctx.nowMs - 3600000;
    for (var o = 0; o < orders.length; o++) {
      var ord = orders[o];
      var createdMs = Date.parse(ord.created_at);
      if (Number.isFinite(createdMs) && createdMs >= hourAgoMs) ordersLastHour++;
      if (ord.email_norm === emailNorm || ord.whatsapp_norm === whatsappNorm) {
        var eff = effectiveStatus_(ord, lctx.nowMs);
        if (eff === 'pending_payment') pendingForContact++;
        else if (eff === 'payment_submitted') submittedForContact++;
      }
    }
    if (ordersLastHour >= cfg.max_orders_per_hour) {
      return { ok: false, error: { code: 'LIMIT_REACHED', message: 'Shop order rate limit reached; try again shortly', detail: { limit: 'max_orders_per_hour' } } };
    }
    if (pendingForContact >= cfg.max_pending_per_contact) {
      return { ok: false, error: { code: 'LIMIT_REACHED', message: 'Too many unpaid orders for this contact', detail: { limit: 'max_pending_per_contact' } } };
    }
    if (submittedForContact >= cfg.max_submitted_per_contact) {
      return { ok: false, error: { code: 'LIMIT_REACHED', message: 'An order for this contact is awaiting payment verification', detail: { limit: 'max_submitted_per_contact' } } };
    }

    // Bypass cache for fresh catalogue, availability, and slot checks (T18).
    var snap = getCurrentCatalogueSnapshot_(lctx, true);
    var availMap = computeAvailability_(lctx, { orders: orders, recordHealth: true });

    var colsById = {};
    for (var c = 0; c < snap.collections.length; c++) {
      colsById[String(snap.collections[c].collection_id)] = snap.collections[c];
    }
    var merchById = {};
    for (var m = 0; m < snap.merch.length; m++) {
      merchById[String(snap.merch[m].sku_id)] = snap.merch[m];
    }

    var unavailableLines = [];
    var serverTotalSen = 0;
    var quoteLines = [];
    var orderLineDocs = [];

    for (var i = 0; i < aggLines.length; i++) {
      var reqLine = aggLines[i];
      var sku = merchById[reqLine.sku_id];
      if ((sku && isLishifuSku_(sku)) || reqLine.sku_id.indexOf('理事服') !== -1) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: 'Item cannot be ordered publicly', detail: { fields: { lines: reqLine.sku_id } } } };
      }
      var avail = availMap[reqLine.sku_id] || { hasPhysical: false, rawAvailable: null, publicAvailable: 0 };
      var sellable = isSkuSellable_(sku, colsById, frozenSkus, avail);
      if (!sellable || avail.rawAvailable < reqLine.qty) {
        unavailableLines.push({ sku_id: reqLine.sku_id, available: avail.publicAvailable });
      } else {
        var unitSen = parsePriceSen_(sku.price_rm);
        serverTotalSen += unitSen * reqLine.qty;
        quoteLines.push({ sku_id: reqLine.sku_id, unit_price_sen: unitSen, qty: reqLine.qty });
        orderLineDocs.push({
          sku_id: reqLine.sku_id,
          qty: reqLine.qty,
          unit_price_sen: unitSen,
          name_zh: sku.name_zh || '',
          name_en: sku.name_en || '',
          variant_label: sku.variant_label || ''
        });
      }
    }

    if (unavailableLines.length > 0) {
      return { ok: false, error: { code: 'UNAVAILABLE', message: 'One or more items are unavailable', detail: { lines: unavailableLines } } };
    }

    // Slot check under lock (Section 5.8).
    var slot = findSlot_(lctx, slotId);
    if (!slot || slot.status !== 'open' || !Number.isFinite(Date.parse(slot.booking_cutoff)) || lctx.nowMs >= Date.parse(slot.booking_cutoff)) {
      return { ok: false, error: { code: 'SLOT_INVALID', message: 'Selected pickup slot is not available', detail: { slot_id: slotId } } };
    }
    var slotOcc = computeSlotOccupancy_(orders, lctx.nowMs);
    if ((slotOcc[slotId] || 0) >= (Number(slot.capacity_orders) || 0)) {
      return { ok: false, error: { code: 'SLOT_FULL', message: 'Selected pickup slot is full', detail: { slot_id: slotId } } };
    }

    // Quote & catalogue_version check — zero writes on mismatch (Section 5.5 / T12, T50).
    if (quotedVersion !== snap.version || quotedTotal !== serverTotalSen) {
      return {
        ok: false,
        error: {
          code: 'PRICE_CHANGED',
          message: 'Catalogue version or total changed; please confirm the updated quote',
          detail: { version: snap.version, total_sen: serverTotalSen, lines: quoteLines }
        }
      };
    }

    var dest = findDestination_(lctx, null);
    if (!dest) {
      return { ok: false, error: { code: 'INTERNAL', message: 'No active payment destination configured', detail: {} } };
    }

    var orderId = generateId_('ORD');
    var opId = generateId_('OP');
    var expiresAt = new Date(lctx.nowMs + (cfg.hold_hours || 48) * 3600000).toISOString();
    var slotSnapshotObj = {
      slot_id: slot.slot_id,
      date: slot.date,
      start: slot.start,
      end: slot.end,
      location: slot.location
    };

    var linesToWrite = [];
    for (var w = 0; w < orderLineDocs.length; w++) {
      linesToWrite.push({
        line_id: generateId_('OL'),
        order_id: orderId,
        op_id: opId,
        sku_id: orderLineDocs[w].sku_id,
        qty: orderLineDocs[w].qty,
        unit_price_sen: orderLineDocs[w].unit_price_sen,
        name_zh: orderLineDocs[w].name_zh,
        name_en: orderLineDocs[w].name_en,
        variant_label: orderLineDocs[w].variant_label,
        created_at: lctx.nowIso
      });
    }

    // Commit sequence (Section 5.1 / T05, T49): OrderLines first, Orders header last.
    appendRows_(lctx, 'OrderLines', linesToWrite);
    maybeCrash_('after_order_lines', { order_id: orderId, op_id: opId });

    var orderRow = {
      order_id: orderId,
      request_id: requestId,
      fingerprint: fingerprint,
      token_version: 1,
      created_at: lctx.nowIso,
      name: rawName,
      whatsapp_norm: whatsappNorm,
      email_norm: emailNorm,
      status: 'pending_payment',
      expires_at: expiresAt,
      first_receipt_at: '',
      paid_at: '',
      collected_at: '',
      closed_at: '',
      last_reviewed_at: '',
      link_extended_until: '',
      slot_id: slot.slot_id,
      slot_snapshot: JSON.stringify(slotSnapshotObj),
      slot_version_booked: Number(slot.version) || 1,
      dest_id: dest.dest_id,
      instructions_version: Number(dest.instructions_version) || 1,
      total_sen: serverTotalSen,
      catalogue_version: snap.version,
      consent_policy_version: consentVer,
      consent_at: lctx.nowIso,
      flags: '',
      notes: '',
      is_test: false,
      op_id: opId
    };
    appendRows_(lctx, 'Orders', [orderRow]);
    maybeCrash_('after_order_header_before_transition', { order_id: orderId, op_id: opId });

    writeTransition_(lctx, {
      op_id: opId,
      order_id: orderId,
      from_status: '',
      to_status: 'pending_payment',
      actor: 'buyer',
      reason: 'create_order'
    });
    maybeCrash_('after_order_header', { order_id: orderId, op_id: opId });
    invalidateCatalogueResponseCache_();

    var ackMessageKey = '';
    if (typeof enqueueEmail_ === 'function') {
      try {
        var ackEnq = enqueueEmail_(lctx, {
          order_id: orderId,
          type: 'order_ack',
          event_ref: 'initial',
          instructions_version: orderRow.instructions_version,
          token_version: orderRow.token_version,
          recipient_email: orderRow.email_norm
        });
        if (ackEnq && ackEnq.ok && !ackEnq.duplicate) {
          ackMessageKey = ackEnq.message_key;
        }
      } catch (_) { /* Email reconciler (5.10) recovers missed order_ack */ }
    }

    return {
      ok: true,
      replay: false,
      order: orderRow,
      lines: linesToWrite,
      balances: {
        gross_paid: 0,
        refunded: 0,
        net_retained: 0,
        required: serverTotalSen,
        amount_due: serverTotalSen,
        refund_owed: 0,
        label: 'unpaid'
      },
      uploadCount: 0,
      cfg: cfg,
      slot: slot,
      dest: dest,
      ack_message_key: ackMessageKey
    };
  });

  if (lockedResult && lockedResult.busy) {
    return { ok: false, error: { code: 'BUSY', message: 'Server is busy; please retry shortly', detail: {} } };
  }
  if (!lockedResult.ok) return lockedResult;

  // 3. Outside ScriptLock: replay read-only assembly, QR data URL, opt-in instant send.
  var outLines = lockedResult.lines;
  var outBalances = lockedResult.balances;
  var outUploadCount = lockedResult.uploadCount;
  var outSlot = lockedResult.slot;
  var outDest = lockedResult.dest;
  if (lockedResult.replay) {
    outLines = readTable_(ctx, 'OrderLines').filter(function (ln) {
      return ln.order_id === lockedResult.order.order_id && ln.op_id === lockedResult.order.op_id;
    });
    var replayEff = effectiveStatus_(lockedResult.order, ctx.nowMs);
    outBalances = computeEffectiveOrderBalances_(ctx, lockedResult.order, replayEff);
    outUploadCount = countCompletedUploads_(ctx, lockedResult.order.order_id);
    outSlot = findSlot_(ctx, lockedResult.order.slot_id);
    outDest = findDestination_(ctx, lockedResult.order.dest_id);
  }
  if (!lockedResult.replay && lockedResult.ack_message_key &&
      typeof isEmailQueueOnly_ === 'function' && !isEmailQueueOnly_(ctx) &&
      typeof trySendSingleEmailNow_ === 'function') {
    try {
      trySendSingleEmailNow_(ctx, lockedResult.ack_message_key);
    } catch (_) { /* Email reconciler / worker (5.10) retries */ }
  }
  var qrDataUrl = getDestinationQrDataUrl_(ctx, outDest);
  var token = deriveOrderToken_(lockedResult.order.order_id, lockedResult.order.token_version, ctx.props.server_secret, lockedResult.cfg.secret_epoch);
  var payload = formatOrderPayload_(
    ctx,
    lockedResult.order,
    outLines,
    outBalances,
    outSlot,
    outDest,
    qrDataUrl,
    outUploadCount,
    lockedResult.cfg
  );

  return { ok: true, data: { order: payload, token: token } };
}

/**
 * POST order.get (Sections 5.6, 5.11; CONTRACT.md §2.3).
 * Takes NO ScriptLock and calls NO SpreadsheetApp.flush().
 */
function handleOrderGet_(ctx, body) {
  var cfg = readConfig_(ctx);
  var auth = authenticateOrder_(ctx, body.order_id, body.token, cfg);
  if (!auth.ok) return auth;

  var ord = auth.order;
  var lines = readTable_(ctx, 'OrderLines').filter(function (ln) {
    return ln.order_id === ord.order_id && ln.op_id === ord.op_id;
  });
  var eff = effectiveStatus_(ord, ctx.nowMs);
  var balances = computeEffectiveOrderBalances_(ctx, ord, eff);
  var uploadCount = countCompletedUploads_(ctx, ord.order_id);
  var slot = findSlot_(ctx, ord.slot_id);
  var dest = findDestination_(ctx, ord.dest_id);
  var qrDataUrl = getDestinationQrDataUrl_(ctx, dest);

  return {
    ok: true,
    data: {
      order: formatOrderPayload_(ctx, ord, lines, balances, slot, dest, qrDataUrl, uploadCount, cfg)
    }
  };
}

/**
 * POST order.cancel — buyer cancel from pending_payment only (Section 5.2, 5.9 / T24).
 * Does NOT set closed_at immediately (stays open for late_evidence_days).
 */
function handleOrderCancel_(ctx, body) {
  var res = withScriptLock_({ ctx: ctx }, function (lctx) {
    var cfg = readConfig_(lctx);
    var auth = authenticateOrder_(lctx, body.order_id, body.token, cfg);
    if (!auth.ok) return auth;

    var ord = auth.order;
    var eff = effectiveStatus_(ord, lctx.nowMs);
    if (eff !== 'pending_payment') {
      var errSlot = findSlot_(lctx, ord.slot_id);
      var currentBalances = computeEffectiveOrderBalances_(lctx, ord, eff);
      var pubState = computeDisplayState_(ord, eff, currentBalances, errSlot, lctx.nowMs);
      return { ok: false, error: { code: 'INVALID_STATE', message: 'Order can only be cancelled while awaiting payment', detail: { display_state: pubState } } };
    }

    var balances = computeEffectiveOrderBalances_(lctx, ord, 'cancelled');
    var flags = parseFlags_(ord.flags);
    if (balances.net_retained > 0 && flags.indexOf('refund_owed') === -1) {
      flags.push('refund_owed');
    }
    var serializedFlags = serializeFlags_(flags);

    updateRowFields_(lctx, 'Orders', ord._rowIndex, {
      status: 'cancelled',
      flags: serializedFlags,
      last_reviewed_at: lctx.nowIso
    });
    ord.status = 'cancelled';
    ord.flags = serializedFlags;
    ord.last_reviewed_at = lctx.nowIso;

    writeTransition_(lctx, {
      order_id: ord.order_id,
      from_status: 'pending_payment',
      to_status: 'cancelled',
      actor: 'buyer',
      reason: 'buyer_cancel'
    });
    invalidateCatalogueResponseCache_();

    return { ok: true, order: ord, balances: balances, cfg: cfg };
  });

  if (res && res.busy) return { ok: false, error: { code: 'BUSY', message: 'Server is busy; please retry shortly', detail: {} } };
  if (!res.ok) return res;

  var lines = readTable_(ctx, 'OrderLines').filter(function (ln) { return ln.order_id === res.order.order_id && ln.op_id === res.order.op_id; });
  var uploadCount = countCompletedUploads_(ctx, res.order.order_id);
  var slot = findSlot_(ctx, res.order.slot_id);
  var dest = findDestination_(ctx, res.order.dest_id);
  var qrDataUrl = getDestinationQrDataUrl_(ctx, dest);
  return { ok: true, data: { order: formatOrderPayload_(ctx, res.order, lines, res.balances, slot, dest, qrDataUrl, uploadCount, res.cfg) } };
}

/**
 * POST order.requestCancel — buyer request cancel from payment_submitted (Section 5.2).
 */
function handleOrderRequestCancel_(ctx, body) {
  var res = withScriptLock_({ ctx: ctx }, function (lctx) {
    var cfg = readConfig_(lctx);
    var auth = authenticateOrder_(lctx, body.order_id, body.token, cfg);
    if (!auth.ok) return auth;

    var ord = auth.order;
    var eff = effectiveStatus_(ord, lctx.nowMs);
    var flags = parseFlags_(ord.flags);
    if (eff !== 'payment_submitted' || flags.indexOf('cancel_requested') !== -1) {
      var errBalances = computeEffectiveOrderBalances_(lctx, ord, eff);
      var errSlot = findSlot_(lctx, ord.slot_id);
      var pubState = computeDisplayState_(ord, eff, errBalances, errSlot, lctx.nowMs);
      return { ok: false, error: { code: 'INVALID_STATE', message: 'Cancel request not allowed in current state', detail: { display_state: pubState } } };
    }

    flags.push('cancel_requested');
    var serialized = serializeFlags_(flags);
    updateRowCell_(lctx, 'Orders', ord._rowIndex, 'flags', serialized);
    ord.flags = serialized;

    writeTransition_(lctx, {
      order_id: ord.order_id,
      from_status: 'payment_submitted',
      to_status: 'payment_submitted',
      actor: 'buyer',
      reason: 'cancel_requested'
    });

    return { ok: true, order: ord, eff: eff, cfg: cfg };
  });

  if (res && res.busy) return { ok: false, error: { code: 'BUSY', message: 'Server is busy; please retry shortly', detail: {} } };
  if (!res.ok) return res;

  var lines = readTable_(ctx, 'OrderLines').filter(function (ln) { return ln.order_id === res.order.order_id && ln.op_id === res.order.op_id; });
  var balances = computeEffectiveOrderBalances_(ctx, res.order, res.eff);
  var slot = findSlot_(ctx, res.order.slot_id);
  var uploadCount = countCompletedUploads_(ctx, res.order.order_id);
  var dest = findDestination_(ctx, res.order.dest_id);
  var qrDataUrl = getDestinationQrDataUrl_(ctx, dest);
  return { ok: true, data: { order: formatOrderPayload_(ctx, res.order, lines, balances, slot, dest, qrDataUrl, uploadCount, res.cfg) } };
}

/**
 * POST order.reschedule — slot change under lock (Section 5.8).
 */
function handleOrderReschedule_(ctx, body) {
  var targetSlotId = typeof body.slot_id === 'string' ? body.slot_id.trim() : '';
  if (!targetSlotId) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'slot_id required', detail: { fields: { slot_id: 'required' } } } };
  }

  var res = withScriptLock_({ ctx: ctx }, function (lctx) {
    var cfg = readConfig_(lctx);
    var auth = authenticateOrder_(lctx, body.order_id, body.token, cfg);
    if (!auth.ok) return auth;

    var ord = auth.order;
    var eff = effectiveStatus_(ord, lctx.nowMs);
    var flags = parseFlags_(ord.flags);
    var currentSlot = findSlot_(lctx, ord.slot_id);

    if (eff !== 'pending_payment' && eff !== 'payment_submitted' && eff !== 'paid') {
      var errBalances = computeEffectiveOrderBalances_(lctx, ord, eff);
      var pubState = computeDisplayState_(ord, eff, errBalances, currentSlot, lctx.nowMs);
      return { ok: false, error: { code: 'INVALID_STATE', message: 'Cannot reschedule in current state', detail: { display_state: pubState } } };
    }

    var needsNewSlot = orderNeedsNewSlot_(ord, currentSlot, flags);
    if (!needsNewSlot && (!currentSlot || lctx.nowMs >= Date.parse(currentSlot.booking_cutoff))) {
      return { ok: false, error: { code: 'SLOT_INVALID', message: 'Current slot cutoff has passed', detail: { slot_id: ord.slot_id } } };
    }

    var targetSlot = findSlot_(lctx, targetSlotId);
    if (!targetSlot || targetSlot.status !== 'open' || lctx.nowMs >= Date.parse(targetSlot.booking_cutoff)) {
      return { ok: false, error: { code: 'SLOT_INVALID', message: 'Target slot is not available', detail: { slot_id: targetSlotId } } };
    }

    var slotOcc = computeSlotOccupancy_(auth.allOrders, lctx.nowMs);
    var occupied = slotOcc[targetSlotId] || 0;
    if (ord.slot_id !== targetSlotId && occupied >= (Number(targetSlot.capacity_orders) || 0)) {
      return { ok: false, error: { code: 'SLOT_FULL', message: 'Target slot is full', detail: { slot_id: targetSlotId } } };
    }

    var filteredFlags = flags.filter(function (f) { return f !== 'needs_new_slot'; });
    var snapObj = {
      slot_id: targetSlot.slot_id,
      date: targetSlot.date,
      start: targetSlot.start,
      end: targetSlot.end,
      location: targetSlot.location
    };
    updateRowFields_(lctx, 'Orders', ord._rowIndex, {
      slot_id: targetSlot.slot_id,
      slot_snapshot: JSON.stringify(snapObj),
      slot_version_booked: Number(targetSlot.version) || 1,
      flags: serializeFlags_(filteredFlags)
    });
    ord.slot_id = targetSlot.slot_id;
    ord.slot_snapshot = JSON.stringify(snapObj);
    ord.slot_version_booked = Number(targetSlot.version) || 1;
    ord.flags = serializeFlags_(filteredFlags);

    writeTransition_(lctx, {
      order_id: ord.order_id,
      from_status: eff,
      to_status: eff,
      actor: 'buyer',
      reason: 'reschedule:' + targetSlot.slot_id
    });
    invalidateCatalogueResponseCache_();

    return { ok: true, order: ord, eff: eff, slot: targetSlot, cfg: cfg };
  });

  if (res && res.busy) return { ok: false, error: { code: 'BUSY', message: 'Server is busy; please retry shortly', detail: {} } };
  if (!res.ok) return res;

  var lines = readTable_(ctx, 'OrderLines').filter(function (ln) { return ln.order_id === res.order.order_id && ln.op_id === res.order.op_id; });
  var balances = computeEffectiveOrderBalances_(ctx, res.order, res.eff);
  var uploadCount = countCompletedUploads_(ctx, res.order.order_id);
  var dest = findDestination_(ctx, res.order.dest_id);
  var qrDataUrl = getDestinationQrDataUrl_(ctx, dest);
  return { ok: true, data: { order: formatOrderPayload_(ctx, res.order, lines, balances, res.slot, dest, qrDataUrl, uploadCount, res.cfg) } };
}

/**
 * POST order.find — uniform generic response regardless of match (Section 5.6 / T51).
 */
function handleOrderFind_(ctx, body) {
  var contact = typeof body.contact === 'string' ? body.contact.trim() : '';
  if (!contact) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Email or Malaysian mobile number required', detail: { fields: { contact: 'required' } } } };
  }

  var emailNorm = normalizeEmail_(contact);
  var phoneNorm = normalizeMalaysiaPhone_(contact);
  if ((emailNorm || phoneNorm) && typeof enqueueEmail_ === 'function') {
    var lockRes = withScriptLock_({ ctx: ctx }, function (lctx) {
      var cfg = readConfig_(lctx);
      var cap = cfg.link_resend_daily_cap || 3;
      var cooldownMin = (typeof cfg.link_resend_cooldown_minutes === 'number' &&
        Number.isFinite(cfg.link_resend_cooldown_minutes) &&
        cfg.link_resend_cooldown_minutes >= 0)
        ? cfg.link_resend_cooldown_minutes
        : 3;
      var cooldownMs = cooldownMin * 60000;
      var dayAgoMs = lctx.nowMs - 86400000;
      var orders = readTable_(lctx, 'Orders');
      var existingLogs = readTable_(lctx, 'EmailLog');
      var queuedKeys = [];

      for (var i = 0; i < orders.length; i++) {
        var ord = orders[i];
        var matches = (emailNorm && ord.email_norm === emailNorm) || (phoneNorm && ord.whatsapp_norm === phoneNorm);
        if (!matches || !isLinkAccessible_(ord, lctx.nowMs, cfg)) continue;

        var recentCount = 0;
        var inCooldown = false;
        for (var e = 0; e < existingLogs.length; e++) {
          var row = existingLogs[e];
          if (row.type !== 'link_resend') continue;
          var qMs = Date.parse(row.queued_at);
          if (!Number.isFinite(qMs)) continue;
          if (row.order_id === ord.order_id && qMs >= dayAgoMs) recentCount++;
          if ((row.order_id === ord.order_id || (ord.email_norm && row.recipient_email === ord.email_norm)) &&
              (lctx.nowMs - qMs) < cooldownMs) {
            inCooldown = true;
          }
        }
        if (!inCooldown && recentCount < cap) {
          var enqRes = enqueueEmail_(lctx, {
            order_id: ord.order_id,
            type: 'link_resend',
            event_ref: generateId_('LR'),
            instructions_version: ord.instructions_version,
            token_version: ord.token_version,
            recipient_email: ord.email_norm
          });
          if (enqRes && enqRes.ok && !enqRes.duplicate) {
            queuedKeys.push(enqRes.message_key);
          }
        }
      }
      return { ok: true, queuedKeys: queuedKeys };
    });
    if (lockRes && lockRes.busy) {
      return { ok: false, error: { code: 'BUSY', message: 'Server is busy; please retry shortly', detail: {} } };
    }
    if (lockRes && lockRes.ok && Array.isArray(lockRes.queuedKeys) &&
        typeof isEmailQueueOnly_ === 'function' && !isEmailQueueOnly_(ctx) &&
        typeof trySendSingleEmailNow_ === 'function') {
      for (var qk = 0; qk < lockRes.queuedKeys.length; qk++) {
        try {
          trySendSingleEmailNow_(ctx, lockRes.queuedKeys[qk]);
        } catch (_) { /* best-effort instant send; 5-min worker retries */ }
      }
    }
  }

  return {
    ok: true,
    data: {
      message: 'If an order matches that contact, we have queued its link to the email on file.'
    }
  };
}

/* ==========================================================================
 * INTERNAL COMMITTEE / STAFF DOMAIN FUNCTIONS (NEVER routed via doPost)
 * ========================================================================== */

/**
 * Confirm payment (Section 5.2, 5.4, 7; T02, T03, T21, T23, T25, T47, T54).
 */
function confirmPayment_(ctx, params) {
  if (!ctx.lockHeld) {
    var res = withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return confirmPayment_(lockedCtx, params);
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
  runRecovery_(ctx, { resolveMoneyOpsNow: true });

  var orderId = String(params.order_id || '').trim();
  var orders = readTable_(ctx, 'Orders');
  var ord = null;
  for (var i = 0; i < orders.length; i++) {
    if (orders[i].order_id === orderId) { ord = orders[i]; break; }
  }
  if (!ord) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };
  }

  var eff = effectiveStatus_(ord, ctx.nowMs);
  if (eff !== 'pending_payment' && eff !== 'payment_submitted' && eff !== 'expired') {
    return { ok: false, error: { code: 'INVALID_STATE', message: 'Cannot confirm payment in state ' + eff, detail: { display_state: eff } } };
  }

  var blocking = getBlockingFlags_(ord);
  if (blocking.length > 0) {
    return { ok: false, error: { code: 'BLOCKING_FLAGS', message: 'Resolve blocking flags before confirming', detail: { flags: blocking } } };
  }

  var balances = computeEffectiveOrderBalances_(ctx, ord, 'paid');
  if (balances.net_retained < Number(ord.total_sen)) {
    return { ok: false, error: { code: 'INSUFFICIENT_PAYMENT', message: 'Net retained payment is below order total', detail: { amount_due: balances.amount_due } } };
  }

  // On effectively expired order: reinstate-and-confirm requires fresh availability (T02, T47).
  if (eff === 'expired') {
    var orderLines = readTable_(ctx, 'OrderLines').filter(function (ln) {
      return ln.order_id === ord.order_id && ln.op_id === ord.op_id;
    });
    var availMap = computeAvailability_(ctx, { orders: orders, recordHealth: false });
    var frozenSkus = getIntegrityFrozenSkus_(ctx);
    for (var l = 0; l < orderLines.length; l++) {
      var av = availMap[orderLines[l].sku_id];
      if (frozenSkus[orderLines[l].sku_id] || !av || !av.hasPhysical || av.rawAvailable < Number(orderLines[l].qty)) {
        if (ord.status !== 'expired') updateRowCell_(ctx, 'Orders', ord._rowIndex, 'status', 'expired');
        updateOrderFlag_(ctx, ord, 'refund_owed', true);
        return { ok: false, error: { code: 'UNAVAILABLE', message: 'Insufficient fresh availability to reinstate expired order; refund required', detail: { sku_id: orderLines[l].sku_id } } };
      }
    }
  }

  var flags = parseFlags_(ord.flags).filter(function (f) { return f !== 'unreconciled_payment'; });
  if (balances.refund_owed > 0 && flags.indexOf('refund_owed') === -1) flags.push('refund_owed');

  updateRowFields_(ctx, 'Orders', ord._rowIndex, {
    status: 'paid',
    paid_at: ctx.nowIso,
    closed_at: '',
    last_reviewed_at: ctx.nowIso,
    flags: serializeFlags_(flags)
  });
  writeTransition_(ctx, {
    order_id: orderId,
    from_status: eff,
    to_status: 'paid',
    actor: params.actor || 'treasurer',
    reason: params.reason || (eff === 'expired' ? 'reinstate_and_confirm' : 'confirm_payment')
  });
  clearHealth_(ctx, 'review_backlog:' + orderId);
  invalidateCatalogueResponseCache_();

  var emailMessageKey = '';
  if (typeof enqueueEmail_ === 'function') {
    var paidEnq = enqueueEmail_(ctx, {
      order_id: orderId,
      type: 'payment_confirmed',
      event_ref: 'paid',
      instructions_version: ord.instructions_version,
      token_version: ord.token_version,
      recipient_email: ord.email_norm
    });
    if (paidEnq && paidEnq.ok && !paidEnq.duplicate) {
      emailMessageKey = paidEnq.message_key;
    }
  }

  return { ok: true, data: { order_id: orderId, status: 'paid', balances: balances, email_message_key: emailMessageKey } };
}

/**
 * Reject receipt: payment_submitted -> pending_payment, persists expires_at = now + reject_hold_hours (Section 5.2, 5.14).
 */
function rejectReceipt_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return rejectReceipt_(lockedCtx, params);
    });
  }
  var reason = String(params.reason || '').trim();
  if (!reason) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Reason required', detail: {} } };

  var orders = readTable_(ctx, 'Orders');
  var ord = orders.find(function (o) { return o.order_id === params.order_id; });
  if (!ord) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };
  var eff = effectiveStatus_(ord, ctx.nowMs);
  if (eff !== 'payment_submitted') {
    return { ok: false, error: { code: 'INVALID_STATE', message: 'Order is not in payment_submitted', detail: {} } };
  }

  var cfg = readConfig_(ctx);
  var newExp = new Date(ctx.nowMs + (cfg.reject_hold_hours || 24) * 3600000).toISOString();
  updateRowFields_(ctx, 'Orders', ord._rowIndex, {
    status: 'pending_payment',
    expires_at: newExp,
    last_reviewed_at: ctx.nowIso
  });
  writeTransition_(ctx, {
    order_id: ord.order_id,
    from_status: 'payment_submitted',
    to_status: 'pending_payment',
    actor: params.actor || 'committee',
    reason: 'reject_receipt:' + reason
  });
  clearHealth_(ctx, 'review_backlog:' + ord.order_id);
  invalidateCatalogueResponseCache_();
  return { ok: true, data: { order_id: ord.order_id, status: 'pending_payment', expires_at: newExp } };
}

/**
 * Mark a payment_submitted order as reviewed (Section 5.13, Section 7).
 */
function markReviewed_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return markReviewed_(lockedCtx, params);
    });
  }
  var orders = readTable_(ctx, 'Orders');
  var ord = orders.find(function (o) { return o.order_id === params.order_id; });
  if (!ord) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };
  var eff = effectiveStatus_(ord, ctx.nowMs);
  if (eff !== 'payment_submitted') {
    return { ok: false, error: { code: 'INVALID_STATE', message: 'Order is not in payment_submitted', detail: {} } };
  }
  updateRowFields_(ctx, 'Orders', ord._rowIndex, {
    last_reviewed_at: ctx.nowIso,
    notes: params.note ? String(params.note) : ord.notes
  });
  writeTransition_(ctx, {
    order_id: ord.order_id,
    from_status: 'payment_submitted',
    to_status: 'payment_submitted',
    actor: params.actor || 'committee',
    reason: 'mark_reviewed:' + String(params.note || '')
  });
  clearHealth_(ctx, 'review_backlog:' + ord.order_id);
  invalidateCatalogueResponseCache_();
  return { ok: true, data: { order_id: ord.order_id, last_reviewed_at: ctx.nowIso } };
}

/**
 * Committee reinstate from expired/cancelled -> pending_payment | paid (Section 5.2, 7; T02, T47).
 */
function reinstateOrder_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return reinstateOrder_(lockedCtx, params);
    });
  }
  var target = params.target_status || 'pending_payment';
  var reason = String(params.reason || '').trim();
  if (!reason || (target !== 'pending_payment' && target !== 'paid')) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Valid target_status and reason required', detail: {} } };
  }

  var orders = readTable_(ctx, 'Orders');
  var ord = orders.find(function (o) { return o.order_id === params.order_id; });
  if (!ord) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };
  var cfg = readConfig_(ctx);
  var anonymisedAt = ord.closed_at ? Date.parse(ord.closed_at) + (cfg.anonymise_after_days || 90) * 86400000 : NaN;
  if (ord.name === '[REDACTED]' || ord.email_norm === '[REDACTED]' || (Number.isFinite(anonymisedAt) && ctx.nowMs >= anonymisedAt)) {
    return { ok: false, error: { code: 'INVALID_STATE', message: 'Anonymised orders cannot be reinstated', detail: {} } };
  }
  var eff = effectiveStatus_(ord, ctx.nowMs);
  if (eff !== 'expired' && eff !== 'cancelled') {
    return { ok: false, error: { code: 'INVALID_STATE', message: 'Only expired or cancelled orders can be reinstated', detail: {} } };
  }

  runRecovery_(ctx);
  var orderLines = readTable_(ctx, 'OrderLines').filter(function (ln) {
    return ln.order_id === ord.order_id && ln.op_id === ord.op_id;
  });
  var availMap = computeAvailability_(ctx, { orders: orders, recordHealth: false });
  var frozenSkus = getIntegrityFrozenSkus_(ctx);
  for (var l = 0; l < orderLines.length; l++) {
    var av = availMap[orderLines[l].sku_id];
    if (frozenSkus[orderLines[l].sku_id] || !av || !av.hasPhysical || av.rawAvailable < Number(orderLines[l].qty)) {
      return { ok: false, error: { code: 'UNAVAILABLE', message: 'Insufficient fresh availability to reinstate order', detail: { sku_id: orderLines[l].sku_id } } };
    }
  }

  var patch = {
    status: target,
    closed_at: '',
    last_reviewed_at: ctx.nowIso
  };
  if (target === 'pending_payment') {
    patch.expires_at = new Date(ctx.nowMs + (cfg.hold_hours || 48) * 3600000).toISOString();
  } else {
    patch.paid_at = ord.paid_at || ctx.nowIso;
  }
  updateRowFields_(ctx, 'Orders', ord._rowIndex, patch);
  writeTransition_(ctx, {
    order_id: ord.order_id,
    from_status: eff,
    to_status: target,
    actor: params.actor || 'committee',
    reason: 'reinstate:' + reason
  });
  invalidateCatalogueResponseCache_();
  return { ok: true, data: { order_id: ord.order_id, status: target } };
}

/**
 * Committee cancel from any non-collected state (Section 5.2, 5.9, 7; T24).
 * Does NOT set closed_at immediately (stays open for late_evidence_days).
 */
function committeeCancel_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return committeeCancel_(lockedCtx, params);
    });
  }
  var reason = String(params.reason || '').trim();
  if (!reason) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Reason required', detail: {} } };

  var orders = readTable_(ctx, 'Orders');
  var ord = orders.find(function (o) { return o.order_id === params.order_id; });
  if (!ord) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };
  var eff = effectiveStatus_(ord, ctx.nowMs);
  if (eff === 'collected') {
    return { ok: false, error: { code: 'INVALID_STATE', message: 'Collected orders cannot be cancelled', detail: {} } };
  }

  var balances = computeEffectiveOrderBalances_(ctx, ord, 'cancelled');
  var flags = parseFlags_(ord.flags).filter(function (f) { return f !== 'cancel_requested'; });
  if (balances.net_retained > 0 && flags.indexOf('refund_owed') === -1) flags.push('refund_owed');

  updateRowFields_(ctx, 'Orders', ord._rowIndex, {
    status: 'cancelled',
    flags: serializeFlags_(flags),
    last_reviewed_at: ctx.nowIso
  });
  writeTransition_(ctx, {
    order_id: ord.order_id,
    from_status: eff,
    to_status: 'cancelled',
    actor: params.actor || 'committee',
    reason: 'committee_cancel:' + reason
  });
  clearHealth_(ctx, 'review_backlog:' + ord.order_id);
  invalidateCatalogueResponseCache_();
  return { ok: true, data: { order_id: ord.order_id, status: 'cancelled', balances: balances } };
}

/**
 * Mark collected: requires effective 'paid' and constant-time pickup_code check (Section 5.1, 5.2, 5.8, 7; T08, T15, T46).
 */
function markCollected_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return markCollected_(lockedCtx, params);
    });
  }
  var orders = readTable_(ctx, 'Orders');
  var ord = orders.find(function (o) { return o.order_id === params.order_id; });
  if (!ord) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };

  runRecovery_(ctx);
  orders = readTable_(ctx, 'Orders');
  ord = orders.find(function (o) { return o.order_id === params.order_id; });

  var eff = effectiveStatus_(ord, ctx.nowMs);
  if (eff === 'collected') {
    return { ok: true, data: { order_id: ord.order_id, status: 'collected', already_collected: true } };
  }
  if (eff !== 'paid') {
    return { ok: false, error: { code: 'INVALID_STATE', message: 'Order must be paid before collection', detail: { display_state: eff } } };
  }

  var expectedCode = derivePickupCode_(ord.order_id, ctx.props.server_secret);
  if (!constantTimeEqual_(expectedCode, String(params.pickup_code || '').trim())) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Invalid pickup code', detail: {} } };
  }

  var lines = readTable_(ctx, 'OrderLines').filter(function (ln) {
    return ln.order_id === ord.order_id && ln.op_id === ord.op_id;
  });
  var entries = lines.map(function (ln) {
    return { sku_id: ln.sku_id, delta: -Number(ln.qty), reason: 'collect:' + ord.order_id };
  });

  var opRes = executeStockOperation_(ctx, {
    type: 'collect',
    ref: ord.order_id,
    entries: entries
  });
  maybeCrash_('collect_after_stock_op', { order_id: ord.order_id, op_id: opRes.op_id });

  updateRowFields_(ctx, 'Orders', ord._rowIndex, {
    status: 'collected',
    collected_at: ctx.nowIso,
    last_reviewed_at: ctx.nowIso
  });
  maybeCrash_('collect_after_order_update', { order_id: ord.order_id, op_id: opRes.op_id });

  writeTransition_(ctx, {
    op_id: opRes.op_id,
    order_id: ord.order_id,
    from_status: 'paid',
    to_status: 'collected',
    actor: params.actor || 'committee',
    reason: 'mark_collected'
  });
  invalidateCatalogueResponseCache_();

  return { ok: true, data: { order_id: ord.order_id, status: 'collected', op_id: opRes.op_id } };
}

/**
 * Adjust physical stock via Operations + StockLedger (Section 5.1, 7).
 */
function adjustStock_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return adjustStock_(lockedCtx, params);
    });
  }
  var opRes = executeStockOperation_(ctx, {
    type: params.type || 'adjust',
    ref: params.ref || generateId_('ADJ'),
    entries: params.entries
  });
  invalidateCatalogueResponseCache_();
  return { ok: true, data: opRes };
}

/**
 * Reissue link: increments token_version and optionally extends access by <= 7d (never past closed_at + 90d) (Section 5.6, 5.9).
 */
function reissueLink_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return reissueLink_(lockedCtx, params);
    });
  }
  var reason = String(params.reason || '').trim();
  if (!reason) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Reason required', detail: {} } };

  var orders = readTable_(ctx, 'Orders');
  var ord = orders.find(function (o) { return o.order_id === params.order_id; });
  if (!ord) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };

  var cfg = readConfig_(ctx);
  var dayMs = 86400000;
  var nextVer = (Number(ord.token_version) || 1) + 1;
  var patch = { token_version: nextVer };

  if (ord.name === '[REDACTED]' || ord.email_norm === '[REDACTED]') {
    return { ok: false, error: { code: 'INVALID_STATE', message: 'Cannot reissue link after anonymisation', detail: {} } };
  }
  if (ord.closed_at) {
    var closedMs = Date.parse(ord.closed_at);
    if (!Number.isFinite(closedMs) || ctx.nowMs >= closedMs + (cfg.anonymise_after_days || 90) * dayMs) {
      return { ok: false, error: { code: 'INVALID_STATE', message: 'Cannot reissue link after anonymisation', detail: {} } };
    }
    var extMs = Math.min(ctx.nowMs + (cfg.link_max_extension_days || 7) * dayMs, closedMs + (cfg.anonymise_after_days || 90) * dayMs);
    patch.link_extended_until = new Date(extMs).toISOString();
  }

  updateRowFields_(ctx, 'Orders', ord._rowIndex, patch);
  writeTransition_(ctx, {
    order_id: ord.order_id,
    from_status: ord.status,
    to_status: ord.status,
    actor: params.actor || 'committee',
    reason: 'reissue_link:' + reason
  });
  var newToken = deriveOrderToken_(ord.order_id, nextVer, ctx.props.server_secret, cfg.secret_epoch);
  return { ok: true, data: { order_id: ord.order_id, token_version: nextVer, token: newToken } };
}

/**
 * Set or clear manual/abuse pause in Config (Section 5.13). Never clears integrity.
 */
function setPause_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return setPause_(lockedCtx, params);
    });
  }
  var kind = params.kind;
  if (kind !== 'manual_pause' && kind !== 'abuse_pause') {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Only manual_pause or abuse_pause can be toggled', detail: {} } };
  }
  var valStr = params.enabled ? 'true' : 'false';
  setConfigValue_(ctx, kind, valStr);
  writeTransition_(ctx, {
    order_id: '',
    from_status: kind,
    to_status: kind + ':' + valStr,
    actor: params.actor || 'committee',
    reason: params.reason || ('set_pause:' + kind + ':' + valStr)
  });
  invalidateCatalogueResponseCache_();
  return { ok: true, data: { key: kind, value: valStr } };
}

/**
 * Phase 1 domain helper for T01/T56: simulates committed receipt upload state transition
 * (enforces per-order upload cap only; never refused for checkout contact caps).
 */
function recordReceiptSubmittedForP1_(ctx, orderId) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return recordReceiptSubmittedForP1_(lockedCtx, orderId);
    });
  }
  var cfg = readConfig_(ctx);
  var orders = readTable_(ctx, 'Orders');
  var ord = orders.find(function (o) { return o.order_id === orderId; });
  if (!ord) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };

  var uploadCount = countCompletedUploads_(ctx, orderId);
  if (uploadCount >= (cfg.max_uploads_per_order || 3)) {
    return { ok: false, error: { code: 'UPLOAD_LIMIT', message: 'Maximum receipt uploads reached', detail: { max: cfg.max_uploads_per_order || 3 } } };
  }

  var eff = effectiveStatus_(ord, ctx.nowMs);
  appendRows_(ctx, 'UploadLog', [{
    upload_id: generateId_('UP'),
    order_id: orderId,
    file_id: 'DRV-' + generateId_('F'),
    sha256: 'phase1-mock-sha256',
    created_at: ctx.nowIso,
    status: 'completed',
    superseded_by: ''
  }]);

  if (eff === 'pending_payment') {
    updateRowFields_(ctx, 'Orders', ord._rowIndex, {
      status: 'payment_submitted',
      first_receipt_at: ord.first_receipt_at || ctx.nowIso,
      last_reviewed_at: ord.last_reviewed_at || ctx.nowIso
    });
    writeTransition_(ctx, {
      order_id: orderId,
      from_status: 'pending_payment',
      to_status: 'payment_submitted',
      actor: 'buyer',
      reason: 'receipt_uploaded'
    });
  } else if (eff === 'expired' || eff === 'cancelled') {
    updateOrderFlag_(ctx, ord, 'late_receipt', true);
  }
  if (typeof invalidateCatalogueResponseCache_ === 'function') {
    invalidateCatalogueResponseCache_();
  }
  return { ok: true, data: { order_id: orderId } };
}
