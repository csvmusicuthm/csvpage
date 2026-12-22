/**
 * @fileoverview Authenticated /admin proxy operations (`admin.workspace`,
 * `admin.receipt`, `admin.command`) called exclusively by Cloudflare Pages
 * Functions with a constant-time verified `proxy_secret` in the POST JSON body.
 * Authority: CSV Store v4.2 Plan v1.1 §§2, 4; Plan v1.2 §§3, 6.3; CONTRACT.md §2.9.
 */

var W2A_ADMIN_COMMAND_ACTIONS_ = ['publish'];
var ADMIN_ALLOWED_RECEIPT_MIMES_ = {
  'image/jpeg': true,
  'image/png': true,
  'application/pdf': true
};

/**
 * Constant-time verify POST-body `proxy_secret` against Script Properties `ADMIN_PROXY_SECRET`.
 * Never reads secrets from headers or query strings.
 */
function verifyAdminProxySecret_(ctx, body) {
  var expected = String((ctx && ctx.props && ctx.props.ADMIN_PROXY_SECRET) || '').trim();
  var supplied = body && typeof body.proxy_secret === 'string' ? body.proxy_secret : '';
  if (!expected || !supplied || !constantTimeEqual_(expected, supplied)) {
    return {
      ok: false,
      error: {
        code: 'UNAUTHORIZED_PROXY',
        message: 'Unauthorized proxy request',
        detail: {}
      }
    };
  }
  return { ok: true };
}

function canonicalAdminJson_(val) {
  if (val === null || val === undefined) return 'null';
  if (Array.isArray(val)) {
    var arr = [];
    for (var i = 0; i < val.length; i++) arr.push(canonicalAdminJson_(val[i]));
    return '[' + arr.join(',') + ']';
  }
  if (typeof val === 'object') {
    var keys = Object.keys(val).sort();
    var parts = [];
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (val[key] === undefined) continue;
      parts.push(JSON.stringify(key) + ':' + canonicalAdminJson_(val[key]));
    }
    return '{' + parts.join(',') + '}';
  }
  return JSON.stringify(val);
}

function hashAdminCommandPayload_(action, params) {
  var canonical = canonicalAdminJson_({ action: action, params: params || {} });
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, canonical, Utilities.Charset.UTF_8);
  return bytesToHex_(digest);
}

/**
 * Read-only `/admin` workspace payload (Overview, Health, Token Expiry Banner,
 * Orders queue with derived balances & receipt metadata, and Stock view).
 * Revenue = sum(net_retained) on non-is_test orders (v1.1 §4).
 */
function handleAdminWorkspace_(ctx, body) {
  var auth = verifyAdminProxySecret_(ctx, body);
  if (!auth.ok) return auth;
  var adminId = body && typeof body.admin_id === 'string' ? body.admin_id.trim() : '';
  if (!adminId) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'admin_id required', detail: {} } };
  }

  var cfg = readConfig_(ctx);
  var orders = readTable_(ctx, 'Orders');
  var orderLines = readTable_(ctx, 'OrderLines');
  var allocs = readTable_(ctx, 'Allocations');
  var txns = readTable_(ctx, 'BankTransactions');
  var ops = readTable_(ctx, 'Operations');
  var slots = readTable_(ctx, 'Slots');
  var uploads = readTable_(ctx, 'UploadLog');
  var merch = readTable_(ctx, 'Merch');
  var healthRows = readTable_(ctx, 'Health');

  var frozenSkus = getIntegrityFrozenSkus_(ctx);
  var pauseReasons = evaluateLivePauseReasons_(ctx, cfg, orders, frozenSkus);
  var availMap = computeAvailability_(ctx, { orders: orders, recordHealth: false });
  var effAllocs = getEffectiveAllocations_(allocs, txns, getOpsStatusMap_(ops));
  var allocsByOrder = groupAllocationsByOrder_(effAllocs);

  var slotsById = {};
  for (var s = 0; s < slots.length; s++) slotsById[slots[s].slot_id] = slots[s];

  var linesByOrder = {};
  for (var l = 0; l < orderLines.length; l++) {
    var ln = orderLines[l];
    if (!linesByOrder[ln.order_id]) linesByOrder[ln.order_id] = [];
    linesByOrder[ln.order_id].push(ln);
  }

  var uploadsByOrder = {};
  for (var u = 0; u < uploads.length; u++) {
    var up = uploads[u];
    if (up.status === 'completed' && up.file_id) {
      if (!uploadsByOrder[up.order_id]) uploadsByOrder[up.order_id] = [];
      uploadsByOrder[up.order_id].push({
        upload_id: up.upload_id,
        file_id: up.file_id,
        mime_type: up.mime_type || '',
        bytes: Number(up.bytes) || 0,
        created_at: up.created_at || '',
        superseded_by: up.superseded_by || ''
      });
    }
  }

  var counts = {
    awaiting_verification: 0,
    ready_for_pickup: 0,
    needs_attention: 0,
    needs_payment_entry: 0,
    refund_owed: 0,
    collected: 0,
    all: 0
  };
  var revenueSen = 0;
  var twoDaysMs = 2 * 86400000;
  var orderCards = [];

  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    var eff = effectiveStatus_(ord, ctx.nowMs);
    var bal = computeOrderBalances_(ord, eff, allocsByOrder[ord.order_id] || []);
    var slot = slotsById[ord.slot_id] || null;
    var disp = computeDisplayState_(ord, eff, bal, slot, ctx.nowMs);
    var flags = parseFlags_(ord.flags);
    var isTest = isTruthyBool_(ord.is_test);

    if (!isTest && bal.net_retained > 0) {
      revenueSen += bal.net_retained;
    }

    var refIso = ord.last_reviewed_at || ord.first_receipt_at || ord.created_at;
    var refMs = Date.parse(refIso);
    var overTwoDays = eff === 'payment_submitted' && Number.isFinite(refMs) && (ctx.nowMs - refMs) >= twoDaysMs;
    var orderUploads = uploadsByOrder[ord.order_id] || [];
    var needsPaymentEntry = !ord.closed_at && eff === 'payment_submitted' && orderUploads.length > 0 && bal.gross_paid <= 0;
    var needsRefundEntry = !ord.closed_at && bal.refund_owed > 0;
    var needsAttn = flags.length > 0 || overTwoDays || needsRefundEntry || disp === 'needs_new_slot' || needsPaymentEntry;

    counts.all++;
    if (eff === 'collected') counts.collected++;
    if (!ord.closed_at) {
      if (eff === 'payment_submitted') counts.awaiting_verification++;
      if (disp === 'ready_for_pickup') counts.ready_for_pickup++;
      if (needsAttn) counts.needs_attention++;
      if (needsPaymentEntry) counts.needs_payment_entry++;
      if (needsRefundEntry) counts.refund_owed++;
    }

    var matchingLines = (linesByOrder[ord.order_id] || []).filter(function (x) {
      return !ord.op_id || x.op_id === ord.op_id;
    }).map(function (x) {
      return {
        sku_id: x.sku_id,
        name_zh: x.name_zh || '',
        name_en: x.name_en || x.name_zh || x.sku_id,
        variant_label: x.variant_label || '',
        qty: Number(x.qty) || 0,
        unit_price_sen: Number(x.unit_price_sen) || 0,
        bundle_id: x.bundle_id || null,
        bundle_instance_id: x.bundle_instance_id || null,
        component_index: x.component_index ? Number(x.component_index) : null
      };
    });

    var waDigits = String(ord.whatsapp_norm || '').replace(/\D/g, '');
    orderCards.push({
      order_id: ord.order_id,
      display_state: disp,
      effective_status: eff,
      is_test: isTest,
      created_at: ord.created_at || '',
      closed_at: ord.closed_at || '',
      name: ord.name || '',
      whatsapp_digits: waDigits,
      total_sen: Number(ord.total_sen) || 0,
      gross_paid_sen: bal.gross_paid,
      net_retained_sen: bal.net_retained,
      refunded_sen: bal.refunded,
      amount_due_sen: bal.amount_due,
      refund_owed_sen: bal.refund_owed,
      slot_id: ord.slot_id || '',
      slot_label: slot ? (slot.date + ' ' + slot.start + '-' + slot.end + ' (' + slot.location + ')') : (ord.slot_id || ''),
      flags: flags,
      over_two_days: overTwoDays,
      needs_payment_entry: needsPaymentEntry,
      needs_refund_entry: needsRefundEntry,
      items: matchingLines,
      receipts: orderUploads,
      queues: {
        awaiting_verification: !ord.closed_at && eff === 'payment_submitted',
        ready_for_pickup: !ord.closed_at && disp === 'ready_for_pickup',
        needs_attention: !ord.closed_at && needsAttn
      }
    });
  }

  var stockView = [];
  for (var m = 0; m < merch.length; m++) {
    var sku = merch[m];
    var av = availMap[sku.sku_id] || { physical: 0, reserved: 0, allocated: 0, rawAvailable: 0, publicAvailable: 0, shortage: 0 };
    stockView.push({
      sku_id: sku.sku_id,
      item_id: sku.item_id || '',
      name_zh: sku.name_zh || '',
      name_en: sku.name_en || '',
      variant_label: sku.variant_label || '',
      is_public: isTruthyBool_(sku.is_public),
      active: isTruthyBool_(sku.active),
      physical: Number(av.physical) || 0,
      reserved: Number(av.reserved) || 0,
      allocated: Number(av.allocated) || 0,
      available: av.rawAvailable !== null && av.rawAvailable !== undefined ? Number(av.rawAvailable) : 0,
      shortage: Number(av.shortage) || 0,
      frozen: Boolean(frozenSkus[sku.sku_id])
    });
  }

  var openAlerts = [];
  for (var h = 0; h < healthRows.length; h++) {
    if (healthRows[h].status === 'open') {
      openAlerts.push({
        alert_key: healthRows[h].alert_key,
        category: healthRows[h].category,
        severity: healthRows[h].severity,
        target: healthRows[h].target || '',
        detail: healthRows[h].detail || '',
        updated_at: healthRows[h].updated_at || ''
      });
    }
  }

  var lastSnap = readLastRow_(ctx, 'Snapshots');
  var snapVersion = lastSnap && Number.isFinite(Number(lastSnap.version)) ? Number(lastSnap.version) : 0;

  return {
    ok: true,
    data: {
      admin_id: adminId,
      now: ctx.nowIso,
      shop: {
        state: !cfg.shop_open ? 'CLOSED' : (pauseReasons.length > 0 ? 'PAUSED' : 'OPEN'),
        shop_open: Boolean(cfg.shop_open),
        manual_pause: Boolean(cfg.manual_pause),
        pause_reasons: pauseReasons,
        snapshot_version: snapVersion,
        schema_version: Number(cfg.schema_version || APP_SCHEMA_VERSION_)
      },
      revenue_sen: revenueSen,
      counts: counts,
      github_token: computeGithubTokenBannerState_(ctx, cfg),
      open_alerts: openAlerts,
      orders: orderCards,
      stock: stockView
    }
  };
}

/**
 * Authenticated admin receipt byte fetch + view logging (T74, v1.1 §4).
 * Reads Drive bytes OUTSIDE ScriptLock (§5.11), then logs view in TransitionLog under a short lock.
 */
function handleAdminReceipt_(ctx, body) {
  var auth = verifyAdminProxySecret_(ctx, body);
  if (!auth.ok) return auth;

  var adminId = body && typeof body.admin_id === 'string' ? body.admin_id.trim() : '';
  var payload = (body && body.payload && typeof body.payload === 'object') ? body.payload : {};
  var orderId = String(payload.order_id || '').trim();
  var fileId = String(payload.file_id || '').trim();
  if (!adminId || !orderId || !fileId) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'admin_id, payload.order_id, and payload.file_id required', detail: {} } };
  }

  // Verify the file_id belongs to a completed UploadLog row for this order_id.
  var uploads = readTable_(ctx, 'UploadLog');
  var matched = null;
  for (var i = 0; i < uploads.length; i++) {
    if (uploads[i].order_id === orderId && uploads[i].file_id === fileId && uploads[i].status === 'completed') {
      matched = uploads[i];
      break;
    }
  }
  if (!matched) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Receipt not found for order', detail: { order_id: orderId, file_id: fileId } } };
  }

  var cfg = readConfig_(ctx);
  var maxBytes = Number(cfg.max_upload_bytes || 2500000);
  var file;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (_) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Receipt file not found in Drive', detail: { file_id: fileId } } };
  }
  if (!file || file.isTrashed()) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Receipt file is trashed', detail: { file_id: fileId } } };
  }

  // Read Drive bytes OUTSIDE ScriptLock (Section 5.11).
  var blob = file.getBlob();
  var bytes = blob.getBytes();
  if (bytes.length > maxBytes) {
    return { ok: false, error: { code: 'FILE_REJECTED', message: 'Receipt exceeds max_upload_bytes', detail: { raw_bytes: bytes.length, max_upload_bytes: maxBytes } } };
  }
  var mimeType = String(blob.getContentType() || matched.mime_type || '').trim().toLowerCase();
  if (!ADMIN_ALLOWED_RECEIPT_MIMES_[mimeType]) {
    return { ok: false, error: { code: 'FILE_REJECTED', message: 'Unsupported receipt media type', detail: { mime_type: mimeType } } };
  }

  var sha256 = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));
  var b64 = Utilities.base64Encode(bytes);

  // Log every receipt view (actor, order, time) under a short ScriptLock (v1.1 §4 / T74).
  var logRes = withScriptLock_({ ctx: ctx }, function (lctx) {
    writeTransition_(lctx, {
      order_id: orderId,
      from_status: 'receipt_view',
      to_status: 'receipt_viewed',
      actor: 'admin:' + adminId,
      reason: 'file_id=' + fileId
    });
    return { ok: true };
  });
  if (logRes && logRes.busy) {
    return { ok: false, error: { code: 'BUSY', message: 'Server is busy; please retry shortly', detail: {} } };
  }

  return {
    ok: true,
    data: {
      order_id: orderId,
      file_id: fileId,
      mime_type: mimeType,
      raw_bytes: bytes.length,
      file_base64: b64,
      sha256: sha256,
      viewed_by: adminId,
      viewed_at: ctx.nowIso
    }
  };
}

/**
 * Single `/admin` write path via CommandLog (`source=admin`) under ScriptLock (v1.1 §4).
 * W2A supports `publish` (Sync Store Now); W2B extends the allowed action set.
 */
function handleAdminCommand_(ctx, body) {
  var auth = verifyAdminProxySecret_(ctx, body);
  if (!auth.ok) return auth;

  var adminId = body && typeof body.admin_id === 'string' ? body.admin_id.trim() : '';
  var payload = (body && body.payload && typeof body.payload === 'object') ? body.payload : {};
  var cmdId = String(payload.command_id || '').trim();
  var action = String(payload.action || '').trim();
  var params = (payload.params && typeof payload.params === 'object' && !Array.isArray(payload.params)) ? payload.params : {};

  if (!adminId || !cmdId || W2A_ADMIN_COMMAND_ACTIONS_.indexOf(action) === -1) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'admin_id, command_id, and allowed W2A action required',
        detail: { allowed_actions: W2A_ADMIN_COMMAND_ACTIONS_ }
      }
    };
  }

  var payloadHash = hashAdminCommandPayload_(action, params);
  var res = withScriptLock_({ ctx: ctx }, function (lctx) {
    var existingLogs = readTable_(lctx, 'CommandLog');
    for (var i = 0; i < existingLogs.length; i++) {
      if (existingLogs[i].command_id === cmdId) {
        if (existingLogs[i].payload_hash !== payloadHash) {
          return {
            ok: false,
            error: {
              code: 'PAYLOAD_HASH_MISMATCH',
              message: 'command_id reused with different payload',
              detail: { command_id: cmdId }
            }
          };
        }
        return {
          ok: true,
          data: {
            command_id: cmdId,
            action: action,
            status: existingLogs[i].status,
            result_message: existingLogs[i].result_message || '',
            replayed: true
          }
        };
      }
    }

    var storedPayload = JSON.stringify({
      source: 'admin',
      admin_id: adminId,
      action: action,
      params: params
    });
    var logRowIdx = appendRows_(lctx, 'CommandLog', [{
      command_id: cmdId,
      tab_name: 'admin',
      row_id: 'admin:' + adminId,
      payload_json: storedPayload,
      payload_hash: payloadHash,
      submitted_at: lctx.nowIso,
      self_reported_by: adminId,
      status: 'captured',
      result_message: '',
      processed_at: ''
    }]);

    var execRes;
    if (action === 'publish') {
      execRes = publishSnapshot_(lctx);
    } else {
      execRes = { ok: false, error: { code: 'INVALID_INPUT', message: 'Unsupported action', detail: {} } };
    }

    var finalStatus = execRes && execRes.ok ? 'applied' : 'rejected';
    var resultMsg = execRes && execRes.ok
      ? ('APPLIED: ' + action + (execRes.data && execRes.data.version ? (' v' + execRes.data.version) : ''))
      : ('REJECTED: ' + (execRes && execRes.error ? execRes.error.message : 'failed'));

    updateRowFields_(lctx, 'CommandLog', logRowIdx, {
      status: finalStatus,
      result_message: resultMsg,
      processed_at: lctx.nowIso
    });

    if (!execRes || !execRes.ok) {
      return {
        ok: false,
        error: (execRes && execRes.error) || { code: 'INTERNAL', message: 'Command failed', detail: {} }
      };
    }
    return {
      ok: true,
      data: {
        command_id: cmdId,
        action: action,
        status: finalStatus,
        result_message: resultMsg,
        replayed: false,
        result: execRes.data
      }
    };
  });

  if (res && res.busy) {
    return { ok: false, error: { code: 'BUSY', message: 'Server is busy; please retry shortly', detail: {} } };
  }
  return res;
}
