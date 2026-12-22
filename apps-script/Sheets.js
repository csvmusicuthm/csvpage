/**
 * @fileoverview Sheets data layer, execution context, formula-injection escaping,
 * single-read ScriptProperties cache, validated tab-handle cache, and batched writes.
 * Authority: handoff-v4.md Sections 5.1, 5.6, 5.11, 5.13, 6.
 */

var SCHEMA_VERSION_ = 2;
var APP_SCHEMA_VERSION_ = 2;
var SUPPORTED_SCHEMA_RANGE_ = { min: 2, max: 2 };

var TAB_SCHEMAS_ = {
  Orders: [
    'order_id', 'request_id', 'fingerprint', 'token_version', 'created_at',
    'name', 'whatsapp_norm', 'email_norm', 'status', 'expires_at',
    'first_receipt_at', 'paid_at', 'collected_at', 'closed_at', 'last_reviewed_at',
    'link_extended_until', 'slot_id', 'slot_snapshot', 'slot_version_booked',
    'dest_id', 'instructions_version', 'total_sen', 'catalogue_version',
    'consent_policy_version', 'consent_at', 'flags', 'notes', 'is_test', 'op_id'
  ],
  OrderLines: [
    'line_id', 'order_id', 'op_id', 'sku_id', 'qty', 'unit_price_sen',
    'name_zh', 'name_en', 'variant_label', 'created_at',
    'bundle_id', 'bundle_instance_id', 'component_index'
  ],
  Operations: [
    'op_id', 'type', 'ref', 'status', 'expected_lines', 'created_at', 'committed_at'
  ],
  StockLedger: [
    'entry_id', 'op_id', 'time', 'sku_id', 'delta', 'reason'
  ],
  BankTransactions: [
    'txn_id', 'dest_id', 'bank_reference', 'amount_sen', 'txn_time',
    'recorded_by', 'recorded_at', 'status', 'op_id'
  ],
  Allocations: [
    'alloc_id', 'txn_id', 'order_id', 'type', 'amount_sen', 'status',
    'corrects', 'reason', 'recorded_by', 'recorded_at', 'op_id'
  ],
  TransitionLog: [
    'log_id', 'op_id', 'order_id', 'from_status', 'to_status',
    'actor', 'reason', 'time'
  ],
  Health: [
    'alert_key', 'category', 'severity', 'target', 'detail', 'status',
    'created_at', 'updated_at'
  ],
  Merch: [
    'sku_id', 'item_id', 'collection_id', 'name_zh', 'name_en', 'variant_label',
    'price_rm', 'description_zh', 'description_en', 'materials', 'size_guide_key',
    'is_public', 'active'
  ],
  Collections: [
    'collection_id', 'title_zh', 'title_en', 'sort_order', 'active'
  ],
  Bundles: [
    'bundle_id', 'name_zh', 'name_en', 'description_zh', 'description_en',
    'bundle_price_sen', 'sort_order', 'active'
  ],
  BundleComponents: [
    'bundle_id', 'component_index', 'component_item_id',
    'slot_label_zh', 'slot_label_en'
  ],
  Config: [
    'key', 'value'
  ],
  PaymentDestinations: [
    'dest_id', 'recipient_name', 'qr_file_id', 'fallback_details',
    'status', 'effective_from', 'content_hash', 'instructions_version'
  ],
  Slots: [
    'slot_id', 'date', 'start', 'end', 'location', 'capacity_orders',
    'booking_cutoff', 'status', 'version'
  ],
  Snapshots: [
    'version', 'published_at', 'json'
  ],
  Text: [
    'key', 'zh', 'en', 'ms'
  ],
  SizeGuides: [
    'guide_key', 'size_label', 'chest_cm', 'length_cm', 'notes_zh', 'notes_en'
  ],
  Announcements: [
    'id', 'title_zh', 'title_en', 'body_zh', 'body_en', 'photo_ref',
    'show_from', 'show_until', 'active'
  ],
  UploadLog: [
    'upload_id', 'order_id', 'file_id', 'sha256', 'created_at', 'status',
    'superseded_by', 'mime_type', 'bytes', 'error_stage', 'error_code'
  ],
  EmailLog: [
    'message_key', 'order_id', 'type', 'event_ref', 'priority', 'status',
    'attempts', 'last_error', 'queued_at', 'sent_at', 'instructions_version',
    'token_version', 'recipient_email'
  ],
  CommandLog: [
    'command_id', 'tab_name', 'row_id', 'payload_json', 'payload_hash',
    'submitted_at', 'self_reported_by', 'status', 'result_message', 'processed_at'
  ],
  Photos: [
    'file_id', 'target', 'sort', 'alt_zh', 'alt_en', 'model_permission',
    'approved', 'replaces', 'status', 'commit_sha', 'published_url', 'last_error',
    'committed_at', 'focal_point', 'scrim_tone'
  ],
  PaymentEntries: [
    'row_id', 'submit', 'result', 'dest_id', 'bank_reference', 'amount_rm',
    'txn_time', 'order_id', 'alloc_amount_rm', 'entry_type', 'reason',
    'self_reported_by', 'command_id', 'payload_hash'
  ],
  AdjustmentRequests: [
    'row_id', 'submit', 'result', 'sku_id', 'delta', 'reason',
    'self_reported_by', 'command_id', 'payload_hash'
  ],
  Handover: [
    'row_id', 'submit', 'result', 'order_id', 'pickup_code',
    'self_reported_by', 'command_id', 'payload_hash'
  ],
  Actions: [
    'row_id', 'submit', 'result', 'action', 'order_id', 'target_value',
    'reason', 'self_reported_by', 'command_id', 'payload_hash'
  ]
};

var DEFAULT_CONFIG_ = {
  shop_open: false,
  manual_pause: false,
  abuse_pause: false,
  hold_hours: 48,
  reject_hold_hours: 24,
  late_evidence_days: 14,
  max_pending_per_contact: 2,
  max_submitted_per_contact: 1,
  max_units_per_order: 20,
  max_orders_per_hour: 60,
  max_uploads_per_order: 3,
  max_upload_bytes: 2500000,
  daily_email_quota: 90,
  link_resend_daily_cap: 3,
  link_resend_cooldown_minutes: 3,
  reminder_d3_days: 3,
  reminder_d5_days: 5,
  recovery_age_minutes: 2,
  worker_stale_hours: 6,
  staff_backlog_days: 3,
  link_post_closure_days: 30,
  link_max_extension_days: 7,
  anonymise_after_days: 90,
  schema_version: 2,
  backup_max_copies: 28,
  committee_email: '',
  github_token_expires_at: '',
  github_token_warn_days: 30,
  uncollected_warn_days: 30,
  secret_epoch: 1,
  enforce_worker_heartbeat: false,
  last_recovery_run_at: '',
  last_email_reconciler_run_at: '',
  last_worker_run_at: '',
  last_backup_at: '',
  last_digest_at: '',
  last_retention_run_at: '',
  last_expiry_run_at: '',
  last_sweep_run_at: '',
  policy_version: '2026-10-a',
  paused_message: 'Shop is temporarily paused. Existing orders remain accessible via your order link.',
  closed_message: 'Shop is currently closed. Existing orders remain accessible via your order link.'
};

/**
 * Deterministic crash-injection seam for automated tests.
 * No-op in production Apps Script deployments.
 */
function maybeCrash_(point, detail) {
  if (typeof __P1_CRASH_HOOK__ === 'function') {
    __P1_CRASH_HOOK__(point, detail);
  }
}

/**
 * Neutralize spreadsheet formula injection on string writes (Section 5.6).
 */
function escapeFormula_(val) {
  if (typeof val !== 'string') return val;
  if (/^[=+\-@\t\r]/.test(val)) return "'" + val;
  return val;
}

function getBook_(ctx) {
  if (!ctx) return null;
  if (ctx._book) return ctx._book;
  var id = ctx._spreadsheetId || '';
  ctx._book = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  return ctx._book;
}

/**
 * Create a per-execution context: reads ScriptProperties once and lazily opens
 * the spreadsheet on first sheet access, caching tab handles and header maps.
 */
function createExecContext_(opts) {
  var options = opts || {};
  var nowMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs)
    ? options.nowMs
    : Date.now();
  var parent = options.reuseFrom || null;
  var props = parent && parent.props
    ? parent.props
    : PropertiesService.getScriptProperties().getProperties();
  var spreadsheetId = options.spreadsheetId || (parent ? parent._spreadsheetId : (props.SPREADSHEET_ID || ''));
  var initialBook = options.spreadsheet || (parent ? parent._book : null);

  var ctx = {
    nowMs: nowMs,
    nowIso: new Date(nowMs).toISOString(),
    lockHeld: Boolean(options.lockHeld),
    props: props,
    _spreadsheetId: spreadsheetId,
    _book: initialBook,
    sheets: parent && parent.sheets ? parent.sheets : {},
    headers: parent && parent.headers ? parent.headers : {},
    headerMaps: parent && parent.headerMaps ? parent.headerMaps : {},
    rowCache: {}
  };
  Object.defineProperty(ctx, 'book', {
    enumerable: true,
    configurable: true,
    get: function () { return getBook_(ctx); },
    set: function (val) { ctx._book = val; }
  });
  return ctx;
}

/**
 * Invalidate per-execution row cache for a tab (or all tabs if omitted).
 */
function invalidateRowCache_(ctx, tabName) {
  if (!ctx || !ctx.rowCache) return;
  if (tabName) delete ctx.rowCache[tabName];
  else ctx.rowCache = {};
}

/**
 * Execute `fn(ctx)` under LockService.getScriptLock(): wait 30s, retry once,
 * else return `{ ok: false, busy: true }` (Section 5.11 / T20).
 */
function withScriptLock_(opts, fn) {
  var options = opts || {};
  var callback = fn;
  if (typeof opts === 'function') {
    callback = opts;
    options = {};
  }
  if (options.ctx && options.ctx.lockHeld) {
    return callback(options.ctx);
  }
  var lock = LockService.getScriptLock();
  var acquired = lock.tryLock(30000);
  if (!acquired) {
    acquired = lock.tryLock(30000);
  }
  if (!acquired) {
    return { ok: false, busy: true };
  }
  var ctx = options.ctx
    ? options.ctx
    : createExecContext_(Object.assign({}, options, { lockHeld: true }));
  ctx.lockHeld = true;
  ctx.rowCache = {};
  try {
    return callback(ctx);
  } finally {
    ctx.lockHeld = false;
    ctx.rowCache = {};
    try {
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
  }
}

/**
 * Parse order flags (JSON array or comma-separated) into a deduplicated array.
 */
function parseFlags_(raw) {
  if (Array.isArray(raw)) return raw.filter(Boolean).map(String);
  var s = String(raw || '').trim();
  if (!s) return [];
  if (s.charAt(0) === '[') {
    try {
      var parsed = JSON.parse(s);
      if (Array.isArray(parsed)) return parsed.filter(Boolean).map(String);
    } catch (_) {
      // fall through to comma split
    }
  }
  return s.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
}

/**
 * Serialize order flags array as JSON string.
 */
function serializeFlags_(flags) {
  var seen = {};
  var out = [];
  for (var i = 0; i < (flags || []).length; i++) {
    var f = String(flags[i] || '').trim();
    if (f && !seen[f]) {
      seen[f] = true;
      out.push(f);
    }
  }
  return out.length > 0 ? JSON.stringify(out) : '';
}

function validateAndCacheHeaderRow_(ctx, tabName, sheet, headerRow) {
  var expected = TAB_SCHEMAS_[tabName];
  if (!expected) {
    throw new Error('Unknown sheet schema: ' + tabName);
  }
  var row = headerRow || [];
  var headers = [];
  var colMap = {};
  for (var i = 0; i < expected.length; i++) {
    var actual = String(row[i] || '').trim();
    if (actual !== expected[i]) {
      throw new Error('Header mismatch on ' + tabName + ' col ' + (i + 1) + ': expected ' + expected[i] + ', got ' + actual);
    }
    headers.push(actual);
    colMap[actual] = i;
  }
  ctx.sheets[tabName] = sheet;
  ctx.headers[tabName] = headers;
  ctx.headerMaps[tabName] = colMap;
  return { sheet: sheet, headers: headers, colMap: colMap };
}

/**
 * Return validated sheet handle and header index map, cached per execution.
 */
function getTabHandle_(ctx, tabName) {
  if (ctx.sheets[tabName]) {
    return {
      sheet: ctx.sheets[tabName],
      headers: ctx.headers[tabName],
      colMap: ctx.headerMaps[tabName]
    };
  }
  var sheet = getBook_(ctx).getSheetByName(tabName);
  if (!sheet) {
    throw new Error('Missing required sheet tab: ' + tabName);
  }
  var lastCol = sheet.getLastColumn();
  var expected = TAB_SCHEMAS_[tabName];
  if (!expected) {
    throw new Error('Unknown sheet schema: ' + tabName);
  }
  var width = Math.max(lastCol, expected.length);
  var headerRow = lastCol > 0 ? sheet.getRange(1, 1, 1, width).getValues()[0] : [];
  return validateAndCacheHeaderRow_(ctx, tabName, sheet, headerRow);
}

/**
 * Format a Google Sheets cell value (Date object, ISO string, or YYYY-MM-DD) as YYYY-MM-DD in Asia/Kuala_Lumpur.
 */
function formatSheetDate_(val) {
  if (val === '' || val === null || val === undefined) return '';
  if (typeof val === 'string') {
    var s = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
      var parsed = new Date(s);
      if (Number.isFinite(parsed.getTime())) val = parsed;
      else return s;
    } else {
      return s;
    }
  }
  if (Object.prototype.toString.call(val) === '[object Date]' && Number.isFinite(val.getTime())) {
    if (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function') {
      return Utilities.formatDate(val, 'Asia/Kuala_Lumpur', 'yyyy-MM-dd');
    }
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kuala_Lumpur',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(val);
    } catch (_) {
      return new Date(val.getTime() + 8 * 3600000).toISOString().slice(0, 10);
    }
  }
  return String(val);
}

/**
 * Format a Google Sheets cell value (Date object, ISO string, or HH:mm) as HH:mm in Asia/Kuala_Lumpur.
 */
function formatSheetTime_(val) {
  if (val === '' || val === null || val === undefined) return '';
  if (typeof val === 'string') {
    var s = val.trim();
    if (/^\d{2}:\d{2}(:\d{2})?$/.test(s)) return s;
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
      var parsed = new Date(s);
      if (Number.isFinite(parsed.getTime())) val = parsed;
      else return s;
    } else {
      return s;
    }
  }
  if (Object.prototype.toString.call(val) === '[object Date]' && Number.isFinite(val.getTime())) {
    if (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function') {
      return Utilities.formatDate(val, 'Asia/Kuala_Lumpur', 'HH:mm');
    }
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kuala_Lumpur',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(val);
    } catch (_) {
      return new Date(val.getTime() + 8 * 3600000).toISOString().slice(11, 16);
    }
  }
  return String(val);
}

/**
 * Read all data rows from a tab as objects with `_rowIndex` (1-based).
 * Blanks are preserved as '' (blank != 0).
 */
function readTable_(ctx, tabName) {
  if (ctx && ctx.rowCache && Object.prototype.hasOwnProperty.call(ctx.rowCache, tabName)) {
    return ctx.rowCache[tabName].map(function (r) { return Object.assign({}, r); });
  }
  var handle;
  var values;
  if (!ctx.sheets[tabName]) {
    var expected = TAB_SCHEMAS_[tabName];
    if (!expected) {
      throw new Error('Unknown sheet schema: ' + tabName);
    }
    var sheet = getBook_(ctx).getSheetByName(tabName);
    if (!sheet) {
      throw new Error('Missing required sheet tab: ' + tabName);
    }
    var lastRowCold = sheet.getLastRow();
    var lastColCold = sheet.getLastColumn();
    if (lastRowCold === 0) {
      validateAndCacheHeaderRow_(ctx, tabName, sheet, []);
    }
    var widthCold = Math.max(lastColCold, expected.length);
    var allValues = sheet.getRange(1, 1, lastRowCold, widthCold).getValues();
    handle = validateAndCacheHeaderRow_(ctx, tabName, sheet, allValues[0]);
    if (lastRowCold <= 1) {
      if (ctx && ctx.rowCache) ctx.rowCache[tabName] = [];
      return [];
    }
    values = allValues.slice(1);
  } else {
    handle = getTabHandle_(ctx, tabName);
    var lastRow = handle.sheet.getLastRow();
    if (lastRow <= 1) {
      if (ctx && ctx.rowCache) ctx.rowCache[tabName] = [];
      return [];
    }
    values = handle.sheet.getRange(2, 1, lastRow - 1, handle.headers.length).getValues();
  }
  var rows = [];
  for (var r = 0; r < values.length; r++) {
    var raw = values[r];
    var obj = { _rowIndex: r + 2 };
    for (var c = 0; c < handle.headers.length; c++) {
      obj[handle.headers[c]] = raw[c] === undefined || raw[c] === null ? '' : raw[c];
    }
    if (tabName === 'Slots') {
      obj.slot_id = String(obj.slot_id || '').trim();
      obj.status = String(obj.status || '').trim().toLowerCase();
      obj.date = formatSheetDate_(obj.date);
      obj.start = formatSheetTime_(obj.start);
      obj.end = formatSheetTime_(obj.end);
      if (Object.prototype.toString.call(obj.booking_cutoff) === '[object Date]' && Number.isFinite(obj.booking_cutoff.getTime())) {
        obj.booking_cutoff = obj.booking_cutoff.toISOString();
      }
    }
    rows.push(obj);
  }
  if (ctx && ctx.rowCache) {
    ctx.rowCache[tabName] = rows.map(function (r) { return Object.assign({}, r); });
  }
  return rows;
}

/**
 * Read only the last data row of a tab (e.g., latest Snapshots row) without
 * downloading every historical row. Returns null when the tab has no data rows.
 */
function readLastRow_(ctx, tabName) {
  if (ctx && ctx.rowCache && Object.prototype.hasOwnProperty.call(ctx.rowCache, tabName)) {
    var cachedRows = ctx.rowCache[tabName];
    return cachedRows.length > 0 ? Object.assign({}, cachedRows[cachedRows.length - 1]) : null;
  }
  var handle = getTabHandle_(ctx, tabName);
  var lastRow = handle.sheet.getLastRow();
  if (lastRow <= 1) return null;
  var raw = handle.sheet.getRange(lastRow, 1, 1, handle.headers.length).getValues()[0];
  var obj = { _rowIndex: lastRow };
  for (var c = 0; c < handle.headers.length; c++) {
    obj[handle.headers[c]] = raw[c] === undefined || raw[c] === null ? '' : raw[c];
  }
  return obj;
}

/**
 * Batch-append rows to a tab in a single `setValues()` call.
 * Returns the 1-based starting row index of the appended block.
 */
function appendRows_(ctx, tabName, rowObjects) {
  if (!rowObjects || rowObjects.length === 0) return -1;
  var handle = getTabHandle_(ctx, tabName);
  var startRow = Math.max(handle.sheet.getLastRow() + 1, 2);
  var matrix = [];
  for (var r = 0; r < rowObjects.length; r++) {
    var src = rowObjects[r];
    var line = [];
    for (var c = 0; c < handle.headers.length; c++) {
      var key = handle.headers[c];
      var val = Object.prototype.hasOwnProperty.call(src, key) && src[key] !== undefined && src[key] !== null
        ? src[key]
        : '';
      line.push(escapeFormula_(val));
    }
    matrix.push(line);
  }
  handle.sheet.getRange(startRow, 1, matrix.length, handle.headers.length).setValues(matrix);
  invalidateRowCache_(ctx, tabName);
  return startRow;
}

/**
 * Update a single cell by 1-based rowIndex and column name (commit point helper).
 */
function updateRowCell_(ctx, tabName, rowIndex, colName, value) {
  var handle = getTabHandle_(ctx, tabName);
  var colIdx = handle.colMap[colName];
  if (colIdx === undefined) {
    throw new Error('Unknown column ' + colName + ' on ' + tabName);
  }
  handle.sheet.getRange(rowIndex, colIdx + 1).setValue(escapeFormula_(value === undefined || value === null ? '' : value));
  invalidateRowCache_(ctx, tabName);
}

/**
 * Update multiple fields on an existing row using one contiguous write.
 */
function updateRowFields_(ctx, tabName, rowIndex, patch) {
  var handle = getTabHandle_(ctx, tabName);
  var current = handle.sheet.getRange(rowIndex, 1, 1, handle.headers.length).getValues()[0];
  for (var i = 0; i < handle.headers.length; i++) {
    var col = handle.headers[i];
    if (Object.prototype.hasOwnProperty.call(patch, col)) {
      var val = patch[col] === undefined || patch[col] === null ? '' : patch[col];
      current[i] = escapeFormula_(val);
    }
  }
  handle.sheet.getRange(rowIndex, 1, 1, handle.headers.length).setValues([current]);
  invalidateRowCache_(ctx, tabName);
}

/**
 * Delete rows by 1-based row indices (descending order). Used only by recovery
 * to clean orphaned un-headered OrderLines (Section 5.1 / T05).
 */
function deleteRowsByIndices_(ctx, tabName, rowIndices) {
  if (!rowIndices || rowIndices.length === 0) return;
  var handle = getTabHandle_(ctx, tabName);
  var sorted = rowIndices.slice().sort(function (a, b) { return b - a; });
  for (var i = 0; i < sorted.length; i++) {
    handle.sheet.deleteRow(sorted[i]);
  }
  invalidateRowCache_(ctx, tabName);
}

/**
 * Parse boolean/number/string config values cleanly while preserving defaults.
 */
function parseConfigValue_(raw, defaultVal) {
  if (raw === '' || raw === null || raw === undefined) return defaultVal;
  if (typeof defaultVal === 'boolean') {
    if (typeof raw === 'boolean') return raw;
    return String(raw).trim().toLowerCase() === 'true';
  }
  if (typeof defaultVal === 'number') {
    var n = Number(raw);
    return Number.isFinite(n) ? n : defaultVal;
  }
  return String(raw);
}

/**
 * Read key/value Config tab merged over DEFAULT_CONFIG_.
 */
function readConfig_(ctx) {
  var cfg = {};
  var keys = Object.keys(DEFAULT_CONFIG_);
  for (var i = 0; i < keys.length; i++) {
    cfg[keys[i]] = DEFAULT_CONFIG_[keys[i]];
  }
  var rows = readTable_(ctx, 'Config');
  for (var r = 0; r < rows.length; r++) {
    var k = String(rows[r].key || '').trim();
    if (!k) continue;
    if (Object.prototype.hasOwnProperty.call(DEFAULT_CONFIG_, k)) {
      cfg[k] = parseConfigValue_(rows[r].value, DEFAULT_CONFIG_[k]);
    } else {
      cfg[k] = rows[r].value;
    }
  }
  return cfg;
}

var CATALOGUE_CONFIG_KEYS_ = {
  shop_open: true,
  manual_pause: true,
  abuse_pause: true,
  policy_version: true,
  paused_message: true,
  closed_message: true,
  last_recovery_run_at: true,
  last_email_reconciler_run_at: true,
  last_worker_run_at: true,
  enforce_worker_heartbeat: true,
  worker_stale_hours: true,
  staff_backlog_days: true
};

/**
 * Persist multiple Config key/value pairs in one table pass and at most one
 * catalogue response cache invalidation.
 */
function setConfigValues_(ctx, pairs) {
  if (!pairs || typeof pairs !== 'object') return;
  var keys = Object.keys(pairs);
  if (keys.length === 0) return;
  var rows = readTable_(ctx, 'Config');
  var rowIndexByKey = {};
  for (var i = 0; i < rows.length; i++) {
    var rk = String(rows[i].key || '').trim();
    if (rk && !rowIndexByKey[rk]) rowIndexByKey[rk] = rows[i]._rowIndex;
  }
  var toAppend = [];
  var shouldInvalidateCatalogue = false;
  for (var j = 0; j < keys.length; j++) {
    var k = String(keys[j] || '').trim();
    if (!k) continue;
    var valStr = pairs[keys[j]] === undefined || pairs[keys[j]] === null ? '' : String(pairs[keys[j]]);
    if (rowIndexByKey[k]) {
      updateRowCell_(ctx, 'Config', rowIndexByKey[k], 'value', valStr);
    } else {
      toAppend.push({ key: k, value: valStr });
    }
    if (CATALOGUE_CONFIG_KEYS_[k]) shouldInvalidateCatalogue = true;
  }
  if (toAppend.length > 0) {
    appendRows_(ctx, 'Config', toAppend);
  }
  if (shouldInvalidateCatalogue && typeof invalidateCatalogueResponseCache_ === 'function') {
    invalidateCatalogueResponseCache_();
  }
}

/**
 * Persist a Config key/value pair (update existing row or append new row).
 */
function setConfigValue_(ctx, key, value) {
  var k = String(key || '').trim();
  if (!k) return;
  var obj = {};
  obj[k] = value;
  setConfigValues_(ctx, obj);
}

/**
 * Check whether an alert_key is currently open in Health (read-only).
 */
function hasOpenHealthAlert_(ctx, alertKey) {
  var rows = readTable_(ctx, 'Health');
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].alert_key === alertKey && rows[i].status !== 'resolved') {
      return true;
    }
  }
  return false;
}

/**
 * Verify Sheet schema_version falls within SUPPORTED_SCHEMA_RANGE_ (Section 5.13).
 * When opts.readOnly is true, validates without writing to the protected Health tab.
 */
function checkSchemaCompatibility_(ctx, opts) {
  var options = opts || {};
  var cfg = readConfig_(ctx);
  var ver = Number(cfg.schema_version);
  var ok = Number.isInteger(ver) && ver >= SUPPORTED_SCHEMA_RANGE_.min && ver <= SUPPORTED_SCHEMA_RANGE_.max;
  if (!ok) {
    if (!options.readOnly) {
      withScriptLock_({ ctx: ctx }, function (lctx) {
        upsertHealth_(lctx, 'schema_incompatible', 'schema', 'critical', 'Config',
          'Sheet schema_version ' + cfg.schema_version + ' outside supported range [' +
          SUPPORTED_SCHEMA_RANGE_.min + ', ' + SUPPORTED_SCHEMA_RANGE_.max + ']');
      });
    }
    return {
      ok: false,
      error: {
        code: 'SCHEMA_INCOMPATIBLE',
        message: 'Sheet schema_version is incompatible with this code version',
        detail: { actual: cfg.schema_version, min: SUPPORTED_SCHEMA_RANGE_.min, max: SUPPORTED_SCHEMA_RANGE_.max }
      }
    };
  }
  if (!options.readOnly && hasOpenHealthAlert_(ctx, 'schema_incompatible')) {
    withScriptLock_({ ctx: ctx }, function (lctx) {
      clearHealth_(lctx, 'schema_incompatible');
    });
  }
  return {
    ok: true,
    data: {
      schema_version: ver,
      app_schema_version: APP_SCHEMA_VERSION_,
      supported_range: SUPPORTED_SCHEMA_RANGE_
    }
  };
}

/**
 * Generate a unique ID with a prefix using Utilities.getUuid().
 */
function generateId_(prefix) {
  return prefix + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
}

/**
 * Append an immutable audit entry to TransitionLog (Section 5.2, Section 7).
 */
function writeTransition_(ctx, entry) {
  appendRows_(ctx, 'TransitionLog', [{
    log_id: generateId_('TL'),
    op_id: entry.op_id || '',
    order_id: entry.order_id || '',
    from_status: entry.from_status || '',
    to_status: entry.to_status || '',
    actor: entry.actor || 'system',
    reason: entry.reason || '',
    time: entry.time || ctx.nowIso
  }]);
}

/**
 * Upsert an alert row in Health by unique `alert_key`.
 */
function upsertHealth_(ctx, alertKey, category, severity, target, detail) {
  var targetStr = target || '';
  var detailStr = detail || '';
  var rows = readTable_(ctx, 'Health');
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].alert_key === alertKey) {
      if (rows[i].status === 'open' &&
          String(rows[i].category || '') === String(category || '') &&
          String(rows[i].severity || '') === String(severity || '') &&
          String(rows[i].target || '') === String(targetStr) &&
          String(rows[i].detail || '') === String(detailStr)) {
        return;
      }
      updateRowFields_(ctx, 'Health', rows[i]._rowIndex, {
        category: category,
        severity: severity,
        target: targetStr,
        detail: detailStr,
        status: 'open',
        updated_at: ctx.nowIso
      });
      return;
    }
  }
  appendRows_(ctx, 'Health', [{
    alert_key: alertKey,
    category: category,
    severity: severity,
    target: targetStr,
    detail: detailStr,
    status: 'open',
    created_at: ctx.nowIso,
    updated_at: ctx.nowIso
  }]);
}

/**
 * Resolve an alert row in Health by `alert_key`.
 */
function clearHealth_(ctx, alertKey) {
  var rows = readTable_(ctx, 'Health');
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].alert_key === alertKey && rows[i].status !== 'resolved') {
      updateRowFields_(ctx, 'Health', rows[i]._rowIndex, {
        status: 'resolved',
        updated_at: ctx.nowIso
      });
    }
  }
}

/**
 * Return map of SKU IDs currently under an open `integrity` freeze in Health.
 */
function getIntegrityFrozenSkus_(ctx) {
  var rows = readTable_(ctx, 'Health');
  var frozen = {};
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].category === 'integrity' && rows[i].status === 'open' && rows[i].target) {
      frozen[String(rows[i].target)] = true;
    }
  }
  return frozen;
}
