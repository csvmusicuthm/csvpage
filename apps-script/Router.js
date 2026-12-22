/**
 * @fileoverview Public HTTP entrypoints (doGet / doPost), strict buyer operation
 * whitelist, and HTTP-200 JSON envelope formatting.
 * Authority: handoff-v4.md Sections 4, 5.6, 5.11; CONTRACT.md.
 */

function jsonOutput_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function okEnvelope_(data) {
  return jsonOutput_({ ok: true, data: data });
}

function errEnvelope_(code, message, detail) {
  return jsonOutput_({
    ok: false,
    error: {
      code: code,
      message: message,
      detail: detail || {}
    }
  });
}

function resultToEnvelope_(res) {
  if (res && res.ok) return okEnvelope_(res.data);
  var err = (res && res.error) ? res.error : { code: 'INTERNAL', message: 'Internal error', detail: {} };
  return errEnvelope_(err.code, err.message, err.detail);
}

/**
 * Public GET handler: strictly supports ?op=catalogue only (no lock, no flush).
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var op = String(params.op || '').trim();
    if (op !== 'catalogue') {
      return errEnvelope_('UNKNOWN_OP', 'Unsupported GET operation', {});
    }
    var cached = getCachedCatalogueEnvelopeJson_();
    if (cached) {
      return ContentService
        .createTextOutput(cached)
        .setMimeType(ContentService.MimeType.JSON);
    }
    var ctx = createExecContext_();
    var payload = JSON.stringify({ ok: true, data: getPublicCatalogue_(ctx) });
    putCachedCatalogueEnvelopeJson_(payload);
    return ContentService
      .createTextOutput(payload)
      .setMimeType(ContentService.MimeType.JSON);
  } catch (_) {
    return errEnvelope_('INTERNAL', 'Unable to process request', {});
  }
}

/**
 * Public POST handler: strict buyer operation whitelist + proxy_secret-gated
 * `/admin` namespace (`admin.*` per CONTRACT.md §2.9).
 * Unauthenticated staff/money/recovery operations are NEVER exposed here.
 */
function doPost(e) {
  try {
    var raw = e && e.postData && typeof e.postData.contents === 'string'
      ? e.postData.contents
      : '';
    var body;
    try {
      body = JSON.parse(raw);
    } catch (_) {
      return errEnvelope_('INVALID_INPUT', 'Malformed JSON request body', {});
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return errEnvelope_('INVALID_INPUT', 'JSON object body required', {});
    }

    var op = typeof body.op === 'string' ? body.op.trim() : '';

    switch (op) {
      case 'order.create':
        return resultToEnvelope_(handleOrderCreate_(createExecContext_(), body));
      case 'order.get':
        return resultToEnvelope_(handleOrderGet_(createExecContext_(), body));
      case 'order.cancel':
        return resultToEnvelope_(handleOrderCancel_(createExecContext_(), body));
      case 'order.requestCancel':
        return resultToEnvelope_(handleOrderRequestCancel_(createExecContext_(), body));
      case 'order.reschedule':
        return resultToEnvelope_(handleOrderReschedule_(createExecContext_(), body));
      case 'order.find':
        return resultToEnvelope_(handleOrderFind_(createExecContext_(), body));
      case 'order.uploadReceipt':
        return resultToEnvelope_(handleOrderUploadReceipt_(createExecContext_(), body));
      case 'admin.workspace':
        return resultToEnvelope_(handleAdminWorkspace_(createExecContext_(), body));
      case 'admin.receipt':
        return resultToEnvelope_(handleAdminReceipt_(createExecContext_(), body));
      case 'admin.command':
        return resultToEnvelope_(handleAdminCommand_(createExecContext_(), body));
      default:
        return errEnvelope_('UNKNOWN_OP', 'Unsupported operation', {});
    }
  } catch (_) {
    return errEnvelope_('INTERNAL', 'Unable to process request', {});
  }
}
