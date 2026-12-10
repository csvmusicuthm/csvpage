/**
 * @fileoverview Public catalogue builder, snapshot/cache management, live
 * availability calculation, sellable(sku) checks, and live pause evaluation.
 * Authority: handoff-v4.md Sections 5.3, 5.6, 5.7, 5.13, 5.14; CONTRACT.md.
 */

var CATALOGUE_CACHE_KEY_ = 'p1_catalogue_static_v1';
var CATALOGUE_FULL_CACHE_KEY_ = 'p1_catalogue_full_v1';
var CATALOGUE_FULL_CACHE_TTL_SEC_ = 60;
var CATALOGUE_CACHE_MAX_BYTES_ = 95000;

function utf8ByteLength_(str) {
  var s = String(str || '');
  var bytes = 0;
  for (var i = 0; i < s.length; i++) {
    var code = s.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

function getCachedCatalogueEnvelopeJson_() {
  try {
    return CacheService.getScriptCache().get(CATALOGUE_FULL_CACHE_KEY_);
  } catch (_) {
    return null;
  }
}

function putCachedCatalogueEnvelopeJson_(jsonStr) {
  try {
    var payload = String(jsonStr);
    if (utf8ByteLength_(payload) > CATALOGUE_CACHE_MAX_BYTES_) return;
    CacheService.getScriptCache().put(CATALOGUE_FULL_CACHE_KEY_, payload, CATALOGUE_FULL_CACHE_TTL_SEC_);
  } catch (_) { /* ignore oversized or cache errors */ }
}

function invalidateCatalogueResponseCache_() {
  try {
    CacheService.getScriptCache().remove(CATALOGUE_FULL_CACHE_KEY_);
  } catch (_) { /* ignore */ }
}

/**
 * Strict boolean parser for Sheet cells (blank != true).
 */
function isTruthyBool_(val) {
  if (val === true) return true;
  if (typeof val === 'string') return val.trim().toLowerCase() === 'true';
  return false;
}

/**
 * Parse positive integer sen from price_rm. Blank, non-numeric, or <= 0 returns null (T17).
 */
function parsePriceSen_(priceRm) {
  if (priceRm === '' || priceRm === null || priceRm === undefined) return null;
  var n = Number(priceRm);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

/**
 * Hard exclusion of 理事服 from public sale (Section 5.6 / T11).
 */
function isLishifuSku_(sku) {
  if (!sku) return false;
  var fields = [sku.sku_id, sku.item_id, sku.collection_id, sku.name_zh, sku.name_en];
  for (var i = 0; i < fields.length; i++) {
    if (String(fields[i] || '').indexOf('理事服') !== -1) return true;
  }
  return false;
}

/**
 * Compute live physical, reserved, allocated, and available stock per SKU (Section 5.3).
 * Uses effectiveStatus_(order, ctx.nowMs) and ignores orphaned OrderLines (T05).
 */
function computeAvailability_(ctx, opts) {
  var options = opts || {};
  var physicalMap = computePhysicalStock_(ctx);
  var orders = options.orders || readTable_(ctx, 'Orders');
  var orderLines = options.orderLines || readTable_(ctx, 'OrderLines');

  var ordersById = {};
  var validOpIds = {};
  var effByOrderId = {};
  for (var i = 0; i < orders.length; i++) {
    var o = orders[i];
    ordersById[o.order_id] = o;
    if (o.op_id) validOpIds[o.op_id] = true;
    effByOrderId[o.order_id] = effectiveStatus_(o, ctx.nowMs);
  }

  var reserved = {};
  var allocated = {};
  var affectedOrdersBySku = {};

  for (var j = 0; j < orderLines.length; j++) {
    var line = orderLines[j];
    var ord = ordersById[line.order_id];
    if (!ord) continue;
    // Ignore orphaned lines whose op_id does not match the committed Orders header (T05).
    if (ord.op_id && line.op_id !== ord.op_id) continue;
    if (!ord.op_id && !validOpIds[line.op_id] && line.op_id) continue;

    var qty = Number(line.qty);
    if (!Number.isFinite(qty) || qty <= 0) continue;

    var skuId = String(line.sku_id);
    var eff = effByOrderId[line.order_id];
    if (eff === 'pending_payment' || eff === 'payment_submitted') {
      reserved[skuId] = (reserved[skuId] || 0) + qty;
      if (!affectedOrdersBySku[skuId]) affectedOrdersBySku[skuId] = [];
      affectedOrdersBySku[skuId].push(ord.order_id);
    } else if (eff === 'paid') {
      allocated[skuId] = (allocated[skuId] || 0) + qty;
      if (!affectedOrdersBySku[skuId]) affectedOrdersBySku[skuId] = [];
      affectedOrdersBySku[skuId].push(ord.order_id);
    }
  }

  var allSkus = {};
  var pKeys = Object.keys(physicalMap);
  for (var pk = 0; pk < pKeys.length; pk++) allSkus[pKeys[pk]] = true;
  var rKeys = Object.keys(reserved);
  for (var rk = 0; rk < rKeys.length; rk++) allSkus[rKeys[rk]] = true;
  var aKeys = Object.keys(allocated);
  for (var ak = 0; ak < aKeys.length; ak++) allSkus[aKeys[ak]] = true;

  var result = {};
  var skuKeys = Object.keys(allSkus);
  for (var s = 0; s < skuKeys.length; s++) {
    var id = skuKeys[s];
    var hasPhysical = Object.prototype.hasOwnProperty.call(physicalMap, id);
    var phys = hasPhysical ? physicalMap[id] : 0;
    var res = reserved[id] || 0;
    var alloc = allocated[id] || 0;
    var rawAvail = hasPhysical ? (phys - res - alloc) : null;
    var pubAvail = rawAvail === null ? 0 : Math.max(0, rawAvail);
    var affected = affectedOrdersBySku[id] || [];

    if (options.recordHealth && rawAvail !== null && rawAvail < 0) {
      upsertHealth_(ctx, 'shortage:' + id, 'shortage', 'high', id,
        'Negative availability (' + rawAvail + '); affected orders: ' + affected.join(', '));
    } else if (options.recordHealth && (rawAvail === null || rawAvail >= 0)) {
      clearHealth_(ctx, 'shortage:' + id);
    }

    result[id] = {
      hasPhysical: hasPhysical,
      physical: phys,
      reserved: res,
      allocated: alloc,
      rawAvailable: rawAvail,
      publicAvailable: pubAvail,
      affectedOrders: affected
    };
  }
  return result;
}

/**
 * Determine whether a SKU is sellable (Section 5.3, 5.6 / T11, T17).
 */
function isSkuSellable_(sku, collectionsById, frozenSkus, availInfo) {
  if (!sku || isLishifuSku_(sku)) return false;
  if (!isTruthyBool_(sku.is_public) || !isTruthyBool_(sku.active)) return false;
  var col = collectionsById[String(sku.collection_id || '')];
  if (!col || !isTruthyBool_(col.active)) return false;
  if (parsePriceSen_(sku.price_rm) === null) return false;
  if (frozenSkus && frozenSkus[sku.sku_id]) return false;
  if (!availInfo || !availInfo.hasPhysical) return false;
  if (availInfo.rawAvailable === null || availInfo.rawAvailable <= 0) return false;
  return true;
}

/**
 * Evaluate live pause reasons from current data (Section 5.13).
 * Returns internal reasons array (never exposed publicly in SHOP_PAUSED detail).
 */
function evaluateLivePauseReasons_(ctx, cfg, orders, frozenSkus, targetSkuIds) {
  var reasons = [];
  if (cfg.manual_pause) reasons.push('manual');
  if (cfg.abuse_pause) reasons.push('abuse');

  // staff_backlog: any effective payment_submitted order with last_reviewed_at older than staff_backlog_days
  var backlogMs = cfg.staff_backlog_days * 86400000;
  for (var i = 0; i < orders.length; i++) {
    var o = orders[i];
    if (effectiveStatus_(o, ctx.nowMs) === 'payment_submitted') {
      var refTime = o.last_reviewed_at || o.first_receipt_at || o.created_at;
      var refMs = Date.parse(refTime);
      if (Number.isFinite(refMs) && (ctx.nowMs - refMs) >= backlogMs) {
        reasons.push('staff_backlog');
        break;
      }
    }
  }

  // worker_stale: required jobs (recovery, email reconciler) or last_worker_run_at stale >= worker_stale_hours
  var staleMs = (cfg.worker_stale_hours || 6) * 3600000;
  var requiredJobs = ['last_recovery_run_at', 'last_email_reconciler_run_at'];
  var workerStale = false;
  for (var wj = 0; wj < requiredJobs.length; wj++) {
    var jobTs = cfg[requiredJobs[wj]];
    if (jobTs) {
      var jobMs = Date.parse(jobTs);
      if (!Number.isFinite(jobMs) || (ctx.nowMs - jobMs) >= staleMs) {
        workerStale = true;
        break;
      }
    } else if (cfg.enforce_worker_heartbeat) {
      workerStale = true;
      break;
    }
  }
  if (!workerStale && cfg.last_worker_run_at) {
    var lastWorkerMs = Date.parse(cfg.last_worker_run_at);
    if (!Number.isFinite(lastWorkerMs) || (ctx.nowMs - lastWorkerMs) >= staleMs) {
      workerStale = true;
    }
  }
  if (workerStale) {
    reasons.push('worker_stale');
  }

  // integrity: any target SKU frozen (or any frozen SKU if targetSkuIds omitted)
  if (frozenSkus) {
    if (Array.isArray(targetSkuIds) && targetSkuIds.length > 0) {
      for (var t = 0; t < targetSkuIds.length; t++) {
        if (frozenSkus[targetSkuIds[t]]) {
          reasons.push('integrity');
          break;
        }
      }
    } else if (Object.keys(frozenSkus).length > 0) {
      reasons.push('integrity');
    }
  }

  return reasons;
}

/**
 * Build or retrieve static catalogue snapshot.
 * When `bypassCache` is true (always on order.create — T18), CacheService is bypassed.
 */
function getCurrentCatalogueSnapshot_(ctx, bypassCache) {
  var cache = CacheService.getScriptCache();
  if (!bypassCache) {
    var cached = cache.get(CATALOGUE_CACHE_KEY_);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (_) {
        // ignore corrupt cache entry
      }
    }
  }

  var snapshots = readTable_(ctx, 'Snapshots');
  var snapVersion = 1;
  if (snapshots.length > 0) {
    var latest = snapshots[snapshots.length - 1];
    var parsedVer = Number(latest.version);
    if (Number.isFinite(parsedVer) && parsedVer > 0) snapVersion = parsedVer;
    if (latest.json) {
      try {
        var parsedSnap = JSON.parse(latest.json);
        if (parsedSnap && typeof parsedSnap === 'object') {
          parsedSnap.version = snapVersion;
          if (!bypassCache) {
            try {
              var snapStr = JSON.stringify(parsedSnap);
              if (utf8ByteLength_(snapStr) <= CATALOGUE_CACHE_MAX_BYTES_) {
                cache.put(CATALOGUE_CACHE_KEY_, snapStr, 60);
              }
            } catch (_) { /* ignore >100KB */ }
          }
          return parsedSnap;
        }
      } catch (_) {
        // fall through to live tab assembly
      }
    }
  }

  var merchRows = readTable_(ctx, 'Merch');
  var colRows = readTable_(ctx, 'Collections');
  var textRows = readTable_(ctx, 'Text');
  var sgRows = readTable_(ctx, 'SizeGuides');
  var annRows = readTable_(ctx, 'Announcements');

  var textMap = {};
  for (var t = 0; t < textRows.length; t++) {
    var tr = textRows[t];
    if (!tr.key) continue;
    var entry = { zh: tr.zh || '', en: tr.en || '' };
    if (tr.ms !== undefined && tr.ms !== '') entry.ms = tr.ms;
    textMap[String(tr.key)] = entry;
  }

  var sizeGuides = {};
  for (var s = 0; s < sgRows.length; s++) {
    var sg = sgRows[s];
    if (!sg.guide_key) continue;
    var k = String(sg.guide_key);
    if (!sizeGuides[k]) sizeGuides[k] = [];
    sizeGuides[k].push({
      size: sg.size_label,
      chest_cm: sg.chest_cm,
      length_cm: sg.length_cm,
      notes_zh: sg.notes_zh || '',
      notes_en: sg.notes_en || ''
    });
  }

  var built = {
    version: snapVersion,
    merch: merchRows,
    collections: colRows,
    text: textMap,
    size_guides: sizeGuides,
    announcements: annRows
  };
  if (!bypassCache) {
    try {
      var builtStr = JSON.stringify(built);
      if (utf8ByteLength_(builtStr) <= CATALOGUE_CACHE_MAX_BYTES_) {
        cache.put(CATALOGUE_CACHE_KEY_, builtStr, 60);
      }
    } catch (_) { /* ignore >100KB */ }
  }
  return built;
}

/**
 * Compute slot occupancy map across open orders (Section 5.8).
 */
function computeSlotOccupancy_(orders, nowMs) {
  var occ = {};
  for (var i = 0; i < orders.length; i++) {
    var eff = effectiveStatus_(orders[i], nowMs);
    if (eff === 'pending_payment' || eff === 'payment_submitted' || eff === 'paid') {
      var sid = String(orders[i].slot_id || '');
      if (sid) occ[sid] = (occ[sid] || 0) + 1;
    }
  }
  return occ;
}

/**
 * Public GET ?op=catalogue handler (Sections 5.3, 5.6, 5.9, 6; CONTRACT.md §2.1).
 * Takes NO ScriptLock and calls NO SpreadsheetApp.flush().
 */
function getPublicCatalogue_(ctx) {
  var cfg = readConfig_(ctx);
  var snap = getCurrentCatalogueSnapshot_(ctx, false);
  var orders = readTable_(ctx, 'Orders');
  var frozenSkus = getIntegrityFrozenSkus_(ctx);
  var availMap = computeAvailability_(ctx, { orders: orders, recordHealth: false });
  var slotsRows = readTable_(ctx, 'Slots');
  var slotOcc = computeSlotOccupancy_(orders, ctx.nowMs);

  var collectionsById = {};
  var publicCollections = [];
  for (var c = 0; c < snap.collections.length; c++) {
    var col = snap.collections[c];
    collectionsById[String(col.collection_id)] = col;
    if (isTruthyBool_(col.active)) {
      publicCollections.push({
        collection_id: col.collection_id,
        title_zh: col.title_zh || '',
        title_en: col.title_en || '',
        sort: Number(col.sort_order) || 0
      });
    }
  }
  publicCollections.sort(function (a, b) { return a.sort - b.sort; });

  var publicSkus = [];
  for (var m = 0; m < snap.merch.length; m++) {
    var raw = snap.merch[m];
    if (isLishifuSku_(raw) || !isTruthyBool_(raw.is_public)) continue;
    var priceSen = parsePriceSen_(raw.price_rm);
    var avail = availMap[raw.sku_id] || { hasPhysical: false, rawAvailable: null, publicAvailable: 0 };
    var sellable = isSkuSellable_(raw, collectionsById, frozenSkus, avail);

    publicSkus.push(pickAllowlistedSku_({
      sku_id: raw.sku_id,
      item_id: raw.item_id,
      collection_id: raw.collection_id,
      name_zh: raw.name_zh || '',
      name_en: raw.name_en || '',
      variant_label: raw.variant_label || '',
      price_sen: priceSen,
      available: avail.publicAvailable,
      sellable: sellable,
      description_zh: raw.description_zh || '',
      description_en: raw.description_en || '',
      materials: raw.materials || '',
      size_guide_key: raw.size_guide_key || '',
      images: Array.isArray(raw.images) ? raw.images : []
    }));
  }

  // Announcements: show_from inclusive, show_until exclusive (Section 5.14).
  var publicAnns = [];
  for (var a = 0; a < snap.announcements.length; a++) {
    var ann = snap.announcements[a];
    if (!isTruthyBool_(ann.active)) continue;
    var fromMs = ann.show_from ? Date.parse(ann.show_from) : Number.NEGATIVE_INFINITY;
    var untilMs = ann.show_until ? Date.parse(ann.show_until) : Number.POSITIVE_INFINITY;
    if (Number.isFinite(fromMs) && ctx.nowMs < fromMs) continue;
    if (Number.isFinite(untilMs) && ctx.nowMs >= untilMs) continue;
    publicAnns.push({
      id: ann.id,
      title_zh: ann.title_zh || '',
      title_en: ann.title_en || '',
      body_zh: ann.body_zh || '',
      body_en: ann.body_en || '',
      photo: ann.photo_ref ? photoPublicUrl_(ann.photo_ref) : null
    });
  }

  var publicSlots = [];
  for (var s = 0; s < slotsRows.length; s++) {
    var sl = slotsRows[s];
    if (sl.status !== 'open') continue;
    var cutoffMs = Date.parse(sl.booking_cutoff);
    if (!Number.isFinite(cutoffMs) || ctx.nowMs >= cutoffMs) continue;
    var cap = Number(sl.capacity_orders) || 0;
    var used = slotOcc[sl.slot_id] || 0;
    var left = Math.max(0, cap - used);
    publicSlots.push({
      slot_id: sl.slot_id,
      date: sl.date,
      start: sl.start,
      end: sl.end,
      location: sl.location,
      spaces_left: left,
      booking_cutoff: sl.booking_cutoff
    });
  }

  var pauseReasons = evaluateLivePauseReasons_(ctx, cfg, orders, frozenSkus);
  var shopState = !cfg.shop_open ? 'closed' : (pauseReasons.length > 0 ? 'paused' : 'open');
  var shopMsg = shopState === 'closed'
    ? cfg.closed_message
    : (shopState === 'paused' ? cfg.paused_message : null);

  return {
    version: snap.version,
    policy_version: cfg.policy_version,
    shop: { state: shopState, message: shopMsg },
    collections: publicCollections,
    skus: publicSkus,
    announcements: publicAnns,
    slots: publicSlots,
    size_guides: snap.size_guides,
    text: snap.text
  };
}
