/**
 * @fileoverview In-Sheet Admin UX: Dashboard tab, tab color-coding & hiding raw
 * database ledgers, CSV Store Admin menu, and HtmlService sidebar handlers.
 * Strictly internal to Google Sheets (zero public doPost exposure).
 * Non-owner Editors queue actions via the Command Protocol (Section 5.12).
 * Authority: handoff-v4.md Sections 5.6, 5.12, 5.13, 7; CONTRACT.md §1.
 */

var ADMIN_TAB_COLORS_ = {
  Dashboard: '#34A853',
  Health: '#34A853',
  Merch: '#4285F4',
  Announcements: '#4285F4',
  Slots: '#4285F4',
  Photos: '#4285F4',
  Collections: '#4285F4',
  Text: '#4285F4',
  SizeGuides: '#4285F4',
  PaymentEntries: '#FBBC04',
  Handover: '#FBBC04',
  AdjustmentRequests: '#FBBC04',
  Actions: '#FBBC04'
};

var ADMIN_HIDDEN_TABS_ = [
  'Orders',
  'OrderLines',
  'Operations',
  'StockLedger',
  'BankTransactions',
  'Allocations',
  'UploadLog',
  'EmailLog',
  'TransitionLog',
  'CommandLog',
  'Snapshots',
  'Config',
  'PaymentDestinations'
];

var OWNER_ONLY_MENU_MSG_ = 'Dashboard auto-refreshes every 5 minutes via the club owner account; only the owner can reorganize protected tabs.';

/**
 * Return true if the current active user is the spreadsheet owner.
 */
function isSpreadsheetOwner_(ctx) {
  var c = ctx || createExecContext_();
  var ownerEmail = (c.book && typeof c.book.getOwner === 'function' && c.book.getOwner())
    ? String(c.book.getOwner().getEmail() || '').trim().toLowerCase()
    : '';
  var activeEmail = (typeof Session !== 'undefined' && Session.getActiveUser)
    ? String(Session.getActiveUser().getEmail() || '').trim().toLowerCase()
    : '';
  return Boolean(ownerEmail && activeEmail && ownerEmail === activeEmail);
}

/**
 * Sheets onOpen menu for staff/committee inside the spreadsheet.
 */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('CSV Store Admin')
      .addItem('Open Control Panel', 'openAdminSidebar')
      .addItem('Refresh Dashboard', 'menuRefreshDashboard')
      .addItem('Organize Tabs (Hide Raw Ledgers)', 'menuOrganizeTabs')
      .addToUi();
  } catch (_) {
    // Non-UI execution context
  }
}

/**
 * Open the CSV Store Admin sidebar via HtmlService.
 */
function openAdminSidebar() {
  var html = HtmlService.createHtmlOutputFromFile('AdminSidebar')
    .setTitle('CSV Store Admin')
    .setWidth(400);
  SpreadsheetApp.getUi().showSidebar(html);
}

/**
 * Menu action: refresh the read-only Dashboard tab (owner only).
 */
function menuRefreshDashboard() {
  var ctx = createExecContext_();
  if (!isSpreadsheetOwner_(ctx)) {
    try { SpreadsheetApp.getUi().alert(OWNER_ONLY_MENU_MSG_); } catch (_) {}
    return { ok: false, owner_only: true, message: OWNER_ONLY_MENU_MSG_ };
  }
  return refreshDashboard_(ctx);
}

/**
 * Menu action: organize tab colors, move Dashboard to Tab 1, hide raw ledgers (owner only).
 */
function menuOrganizeTabs() {
  var ctx = createExecContext_();
  if (!isSpreadsheetOwner_(ctx)) {
    try { SpreadsheetApp.getUi().alert(OWNER_ONLY_MENU_MSG_); } catch (_) {}
    return { ok: false, owner_only: true, message: OWNER_ONLY_MENU_MSG_ };
  }
  return setupAdminWorkbookLayout_(ctx);
}

/**
 * Apply read-only protection to the Dashboard tab idempotently (no duplicates).
 */
function protectDashboardSheet_(sheet) {
  if (!sheet || typeof sheet.protect !== 'function') return;
  var existing = (typeof sheet.getProtections === 'function' &&
    typeof SpreadsheetApp !== 'undefined' &&
    SpreadsheetApp.ProtectionType &&
    SpreadsheetApp.ProtectionType.SHEET)
    ? sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET)
    : [];

  var prot;
  if (existing && existing.length > 0) {
    prot = existing[0];
    for (var i = 1; i < existing.length; i++) {
      if (typeof existing[i].remove === 'function') existing[i].remove();
    }
  } else {
    prot = sheet.protect();
  }
  prot.setDescription('System Dashboard (Read-Only)');
  prot.setWarningOnly(false);
  if (typeof prot.getEditors === 'function' && typeof prot.removeEditors === 'function') {
    prot.removeEditors(prot.getEditors());
  }
}

/**
 * Ensure Dashboard exists at Tab 1, color-code staff tabs, hide raw database tabs,
 * and refresh Dashboard contents without altering existing restricted protections.
 */
function setupAdminWorkbookLayout_(ctx) {
  var c = ctx || createExecContext_();
  var book = c.book;
  if (!book) {
    return { ok: false, error: { code: 'INTERNAL', message: 'Spreadsheet not available', detail: {} } };
  }

  var dash = book.getSheetByName('Dashboard');
  if (!dash && typeof book.insertSheet === 'function') {
    dash = book.insertSheet('Dashboard', 0);
  }
  if (dash && typeof book.setActiveSheet === 'function' && typeof book.moveActiveSheet === 'function') {
    book.setActiveSheet(dash);
    book.moveActiveSheet(1);
  }
  protectDashboardSheet_(dash);

  var colored = 0;
  var colorTabs = Object.keys(ADMIN_TAB_COLORS_);
  for (var i = 0; i < colorTabs.length; i++) {
    var tName = colorTabs[i];
    var sh = book.getSheetByName(tName);
    if (sh && typeof sh.setTabColor === 'function') {
      sh.setTabColor(ADMIN_TAB_COLORS_[tName]);
      colored++;
    }
  }

  var hidden = 0;
  for (var h = 0; h < ADMIN_HIDDEN_TABS_.length; h++) {
    var hName = ADMIN_HIDDEN_TABS_[h];
    var hSh = book.getSheetByName(hName);
    if (hSh && typeof hSh.hideSheet === 'function') {
      hSh.hideSheet();
      hidden++;
    }
  }

  var dashRes = refreshDashboard_(c);
  return {
    ok: true,
    data: {
      tabs_colored: colored,
      tabs_hidden: hidden,
      dashboard: dashRes.data
    }
  };
}

/**
 * Format integer sen as RM string (e.g. 4500 -> '45.00').
 */
function formatSenToRm_(sen) {
  var n = Number(sen) || 0;
  return (n / 100).toFixed(2);
}

/**
 * Compute live dashboard metrics and actionable orders list.
 */
function computeAdminSummary_(ctx) {
  var cfg = readConfig_(ctx);
  var orders = readTable_(ctx, 'Orders');
  var allocs = readTable_(ctx, 'Allocations');
  var txns = readTable_(ctx, 'BankTransactions');
  var ops = readTable_(ctx, 'Operations');
  var slots = readTable_(ctx, 'Slots');
  var merch = readTable_(ctx, 'Merch');
  var healthRows = readTable_(ctx, 'Health');
  var frozenSkus = getIntegrityFrozenSkus_(ctx);
  var availMap = computeAvailability_(ctx, { orders: orders, recordHealth: false });
  var pauseReasons = evaluateLivePauseReasons_(ctx, cfg, orders, frozenSkus);

  var slotsById = {};
  for (var s = 0; s < slots.length; s++) slotsById[slots[s].slot_id] = slots[s];

  var shopStatus = !cfg.shop_open ? 'CLOSED' : (pauseReasons.length > 0 ? 'PAUSED' : 'OPEN');
  var openHealth = healthRows.filter(function (r) { return r.status === 'open'; }).length;

  var lowStockSkus = [];
  for (var m = 0; m < merch.length; m++) {
    var sku = merch[m];
    if (isLishifuSku_(sku) || !isTruthyBool_(sku.is_public) || !isTruthyBool_(sku.active)) continue;
    var av = availMap[sku.sku_id];
    var qtyAvail = av ? av.publicAvailable : 0;
    if (qtyAvail <= 5) {
      lowStockSkus.push({ sku_id: sku.sku_id, name_en: sku.name_en || sku.name_zh || sku.sku_id, available: qtyAvail });
    }
  }

  var counts = {
    awaiting_verification: 0,
    awaiting_over_2d: 0,
    ready_for_pickup: 0,
    needs_attention: 0,
    refund_owed: 0,
    open_health_alerts: openHealth,
    low_stock_skus: lowStockSkus.length
  };

  var twoDaysMs = 2 * 86400000;
  var actionableOrders = [];

  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    if (ord.closed_at) continue;
    var eff = effectiveStatus_(ord, ctx.nowMs);
    var bal = computeOrderBalances_(ord, eff, allocs, txns, ops);
    var slot = slotsById[ord.slot_id] || null;
    var disp = computeDisplayState_(ord, eff, bal, slot, ctx.nowMs);
    var flags = parseFlags_(ord.flags);

    var refIso = ord.last_reviewed_at || ord.first_receipt_at || ord.created_at;
    var refMs = Date.parse(refIso);
    var reviewAgeDays = Number.isFinite(refMs) ? Math.floor((ctx.nowMs - refMs) / 86400000) : 0;
    var overTwoDays = eff === 'payment_submitted' && Number.isFinite(refMs) && (ctx.nowMs - refMs) >= twoDaysMs;

    if (eff === 'payment_submitted') {
      counts.awaiting_verification++;
      if (overTwoDays) counts.awaiting_over_2d++;
    }
    if (disp === 'ready_for_pickup') counts.ready_for_pickup++;
    if (bal.refund_owed > 0) counts.refund_owed++;

    var hasAttention = flags.length > 0 || overTwoDays || bal.refund_owed > 0 || disp === 'needs_new_slot';
    if (hasAttention) counts.needs_attention++;

    if (eff !== 'collected') {
      var dueOrRefund = bal.refund_owed > 0
        ? ('Refund RM ' + formatSenToRm_(bal.refund_owed))
        : (bal.amount_due > 0 ? ('Due RM ' + formatSenToRm_(bal.amount_due)) : 'Settled');
      actionableOrders.push({
        order_id: ord.order_id,
        display_state: disp,
        buyer_name: ord.name || '',
        total_rm: formatSenToRm_(ord.total_sen),
        due_or_refund: dueOrRefund,
        slot_id: ord.slot_id || '',
        flags: flags.join(', '),
        review_age: eff === 'payment_submitted' ? (reviewAgeDays + 'd' + (overTwoDays ? ' (>2d!)' : '')) : ''
      });
    }
  }

  return {
    shop_status: shopStatus,
    pause_reasons: pauseReasons,
    counts: counts,
    low_stock_skus: lowStockSkus,
    actionable_orders: actionableOrders,
    updated_at: ctx.nowIso
  };
}

/**
 * Refresh the protected, read-only Dashboard tab (Tab 1).
 */
function refreshDashboard_(ctx) {
  var c = ctx || createExecContext_();
  var summary = computeAdminSummary_(c);
  var dash = c.book ? c.book.getSheetByName('Dashboard') : null;
  if (!dash && c.book && typeof c.book.insertSheet === 'function') {
    dash = c.book.insertSheet('Dashboard', 0);
  }
  if (!dash) {
    return { ok: true, data: summary };
  }

  var rows = [];
  rows.push(['CSV Music Club Store — Admin Dashboard', '', '', '', '', '', '', 'Updated: ' + summary.updated_at]);
  rows.push([
    'Shop Status',
    summary.shop_status,
    'Active Pause Reasons',
    summary.pause_reasons.length > 0 ? summary.pause_reasons.join(', ') : 'none',
    'Open Health Alerts',
    summary.counts.open_health_alerts,
    'Low Stock SKUs (<=5)',
    summary.counts.low_stock_skus
  ]);
  rows.push([
    'Awaiting Verification',
    summary.counts.awaiting_verification,
    'Overdue (>2 days)',
    summary.counts.awaiting_over_2d,
    'Ready for Pickup',
    summary.counts.ready_for_pickup,
    'Needs Attention / Refund Owed',
    summary.counts.needs_attention + ' / ' + summary.counts.refund_owed
  ]);
  rows.push(['', '', '', '', '', '', '', '']);
  rows.push(['Order ID', 'Display State', 'Buyer Name', 'Total (RM)', 'Due / Refund', 'Pickup Slot', 'Flags', 'Review Age']);

  for (var i = 0; i < summary.actionable_orders.length; i++) {
    var o = summary.actionable_orders[i];
    rows.push([
      escapeFormula_(o.order_id),
      escapeFormula_(o.display_state),
      escapeFormula_(o.buyer_name),
      escapeFormula_(o.total_rm),
      escapeFormula_(o.due_or_refund),
      escapeFormula_(o.slot_id),
      escapeFormula_(o.flags),
      escapeFormula_(o.review_age)
    ]);
  }

  if (summary.low_stock_skus.length > 0) {
    rows.push(['', '', '', '', '', '', '', '']);
    rows.push(['Low Stock SKUs (<=5)', 'SKU ID', 'Name', 'Available', '', '', '', '']);
    for (var ls = 0; ls < summary.low_stock_skus.length; ls++) {
      var item = summary.low_stock_skus[ls];
      rows.push([
        'LOW_STOCK',
        escapeFormula_(item.sku_id),
        escapeFormula_(item.name_en),
        item.available,
        '', '', '', ''
      ]);
    }
  }

  if (typeof dash.clearContents === 'function') dash.clearContents();
  dash.getRange(1, 1, rows.length, 8).setValues(rows);
  if (typeof dash.getRange(1, 1, 1, 8).setFontWeight === 'function') {
    dash.getRange(1, 1, 1, 8).setFontWeight('bold');
    dash.getRange(5, 1, 1, 8).setFontWeight('bold');
  }
  protectDashboardSheet_(dash);

  return { ok: true, data: summary };
}

/**
 * Read-only sidebar data provider: returns shop status, queue counts, destinations,
 * slots, and filtered order cards with private Drive receipt links.
 */
function adminGetWorkspaceState(filter) {
  var f = filter || {};
  var queue = String(f.queue || 'awaiting_verification').trim();
  var search = String(f.search || '').trim().toLowerCase();

  var ctx = createExecContext_();
  var cfg = readConfig_(ctx);
  var orders = readTable_(ctx, 'Orders');
  var orderLines = readTable_(ctx, 'OrderLines');
  var allocs = readTable_(ctx, 'Allocations');
  var txns = readTable_(ctx, 'BankTransactions');
  var ops = readTable_(ctx, 'Operations');
  var slots = readTable_(ctx, 'Slots');
  var dests = readTable_(ctx, 'PaymentDestinations');
  var uploads = readTable_(ctx, 'UploadLog');
  var frozenSkus = getIntegrityFrozenSkus_(ctx);
  var pauseReasons = evaluateLivePauseReasons_(ctx, cfg, orders, frozenSkus);
  var healthOpen = readTable_(ctx, 'Health').filter(function (h) { return h.status === 'open'; }).length;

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
        drive_url: 'https://drive.google.com/file/d/' + encodeURIComponent(String(up.file_id)) + '/view',
        created_at: up.created_at,
        superseded_by: up.superseded_by || ''
      });
    }
  }

  var counts = { awaiting_verification: 0, ready_for_pickup: 0, needs_attention: 0, all: 0 };
  var cards = [];
  var twoDaysMs = 2 * 86400000;

  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    var eff = effectiveStatus_(ord, ctx.nowMs);
    var bal = computeOrderBalances_(ord, eff, allocs, txns, ops);
    var slot = slotsById[ord.slot_id] || null;
    var disp = computeDisplayState_(ord, eff, bal, slot, ctx.nowMs);
    var flags = parseFlags_(ord.flags);

    var refIso = ord.last_reviewed_at || ord.first_receipt_at || ord.created_at;
    var refMs = Date.parse(refIso);
    var reviewAgeDays = Number.isFinite(refMs) ? Math.floor((ctx.nowMs - refMs) / 86400000) : 0;
    var overTwoDays = eff === 'payment_submitted' && Number.isFinite(refMs) && (ctx.nowMs - refMs) >= twoDaysMs;
    var needsAttn = flags.length > 0 || overTwoDays || bal.refund_owed > 0 || disp === 'needs_new_slot';

    counts.all++;
    if (!ord.closed_at) {
      if (eff === 'payment_submitted') counts.awaiting_verification++;
      if (disp === 'ready_for_pickup') counts.ready_for_pickup++;
      if (needsAttn) counts.needs_attention++;
    }

    var inQueue = false;
    if (queue === 'all') inQueue = true;
    else if (queue === 'awaiting_verification') inQueue = !ord.closed_at && eff === 'payment_submitted';
    else if (queue === 'ready_for_pickup') inQueue = !ord.closed_at && disp === 'ready_for_pickup';
    else if (queue === 'needs_attention') inQueue = !ord.closed_at && needsAttn;

    if (!inQueue) continue;

    if (search) {
      var hay = (String(ord.order_id) + ' ' + String(ord.name) + ' ' + String(ord.whatsapp_norm) + ' ' + String(ord.email_norm)).toLowerCase();
      if (hay.indexOf(search) === -1) continue;
    }

    var matchingLines = (linesByOrder[ord.order_id] || []).filter(function (x) {
      return !ord.op_id || x.op_id === ord.op_id;
    }).map(function (x) {
      return {
        sku_id: x.sku_id,
        name_en: x.name_en || x.name_zh || x.sku_id,
        variant_label: x.variant_label || '',
        qty: Number(x.qty) || 0,
        unit_price_sen: Number(x.unit_price_sen) || 0
      };
    });

    cards.push({
      order_id: ord.order_id,
      display_state: disp,
      effective_status: eff,
      closed_at: ord.closed_at || '',
      name: ord.name || '',
      whatsapp_norm: ord.whatsapp_norm || '',
      email_norm: ord.email_norm || '',
      total_sen: Number(ord.total_sen) || 0,
      gross_paid_sen: bal.gross_paid,
      refunded_sen: bal.refunded,
      amount_due_sen: bal.amount_due,
      refund_owed_sen: bal.refund_owed,
      slot_id: ord.slot_id || '',
      slot_label: slot ? (slot.date + ' ' + slot.start + '-' + slot.end + ' (' + slot.location + ')') : (ord.slot_id || ''),
      dest_id: ord.dest_id || '',
      flags: flags,
      notes: ord.notes || '',
      over_two_days: overTwoDays,
      review_age_days: reviewAgeDays,
      items: matchingLines,
      receipts: uploadsByOrder[ord.order_id] || []
    });
  }

  return {
    ok: true,
    data: {
      shop: {
        state: !cfg.shop_open ? 'CLOSED' : (pauseReasons.length > 0 ? 'PAUSED' : 'OPEN'),
        shop_open: Boolean(cfg.shop_open),
        manual_pause: Boolean(cfg.manual_pause),
        pause_reasons: pauseReasons,
        open_health_alerts: healthOpen
      },
      counts: counts,
      orders: cards,
      destinations: dests.map(function (d) { return { dest_id: d.dest_id, recipient_name: d.recipient_name, status: d.status }; }),
      slots: slots.filter(function (s) { return s.status === 'open'; }).map(function (s) {
        return { slot_id: s.slot_id, label: s.date + ' ' + s.start + '-' + s.end + ' (' + s.location + ')' };
      })
    }
  };
}

/**
 * Resolve destination ID explicitly from request, order, or current active destination.
 */
function resolveAdminDestId_(ctx, reqDestId, orderId) {
  var explicit = String(reqDestId || '').trim();
  if (explicit) return explicit;
  if (orderId) {
    var ord = readTable_(ctx, 'Orders').find(function (o) { return o.order_id === orderId; });
    if (ord && ord.dest_id) return String(ord.dest_id).trim();
  }
  var cur = findDestination_(ctx, null);
  return cur ? String(cur.dest_id).trim() : '';
}

/**
 * Build Command Protocol tab name and row object for a sidebar action.
 */
function buildSidebarCommandSpec_(ctx, req) {
  var action = String(req.action || '').trim();
  var actor = String(req.actor || 'staff').trim() || 'staff';
  var orderId = String(req.order_id || '').trim();
  var reason = String(req.reason || '').trim();

  switch (action) {
    case 'record_payment': {
      var destId = resolveAdminDestId_(ctx, req.dest_id, orderId);
      if (!destId) return { ok: false, code: 'INVALID_INPUT', message: 'Payment destination (dest_id) is required' };
      var amtRm = Number(req.amount_rm);
      if (!Number.isFinite(amtRm) || amtRm <= 0) return { ok: false, code: 'INVALID_INPUT', message: 'Positive amount_rm required' };
      var allocRm = (req.alloc_amount_rm !== undefined && req.alloc_amount_rm !== '') ? Number(req.alloc_amount_rm) : amtRm;
      return {
        ok: true,
        tab: 'PaymentEntries',
        row: {
          dest_id: destId,
          bank_reference: String(req.bank_reference || '').trim(),
          amount_rm: amtRm,
          txn_time: req.txn_time || ctx.nowIso,
          order_id: orderId,
          alloc_amount_rm: allocRm,
          entry_type: 'payment',
          reason: reason || 'sidebar_payment',
          self_reported_by: actor
        }
      };
    }
    case 'record_refund': {
      var rDestId = resolveAdminDestId_(ctx, req.dest_id, orderId);
      if (!rDestId) return { ok: false, code: 'INVALID_INPUT', message: 'Payment destination (dest_id) is required' };
      var refRm = Number(req.amount_rm);
      if (!Number.isFinite(refRm) || refRm <= 0) return { ok: false, code: 'INVALID_INPUT', message: 'Positive refund amount_rm required' };
      return {
        ok: true,
        tab: 'PaymentEntries',
        row: {
          dest_id: rDestId,
          bank_reference: String(req.bank_reference || '').trim(),
          amount_rm: refRm,
          txn_time: req.txn_time || ctx.nowIso,
          order_id: orderId,
          alloc_amount_rm: refRm,
          entry_type: 'refund',
          reason: reason || 'sidebar_refund',
          self_reported_by: actor
        }
      };
    }
    case 'mark_collected':
      return {
        ok: true,
        tab: 'Handover',
        row: {
          order_id: orderId,
          pickup_code: String(req.pickup_code || '').trim(),
          self_reported_by: actor
        }
      };
    case 'adjust_stock':
      return {
        ok: true,
        tab: 'AdjustmentRequests',
        row: {
          sku_id: String(req.sku_id || '').trim(),
          delta: Number(req.delta),
          reason: reason,
          self_reported_by: actor
        }
      };
    case 'confirm_payment':
    case 'reject_receipt':
    case 'mark_reviewed':
    case 'reissue_link':
    case 'reissue_instructions':
    case 'publish_changes':
    case 'publish':
    case 'sync_photos':
    case 'cancel_order':
    case 'cancel':
    case 'reinstate_order':
    case 'reinstate':
    case 'assign_slot':
    case 'override_flag':
    case 'void_entry': {
      var targetVal = req.target_value || req.slot_id || req.flag || req.target_status || req.entry_id || '';
      return {
        ok: true,
        tab: 'Actions',
        row: {
          action: action,
          order_id: orderId,
          target_value: String(targetVal),
          reason: reason || req.note || '',
          self_reported_by: actor
        }
      };
    }
    case 'set_pause':
      return {
        ok: true,
        tab: 'Actions',
        row: {
          action: req.enabled ? 'pause' : 'resume',
          order_id: '',
          target_value: String(req.kind || 'manual_pause'),
          reason: reason || 'sidebar_toggle',
          self_reported_by: actor
        }
      };
    default:
      return { ok: false, code: 'UNKNOWN_ACTION', message: 'Unsupported admin action: ' + action };
  }
}

/**
 * Append a command row writing ONLY to unprotected input columns and `submit` (Section 5.12).
 * Never writes to protected columns (`row_id`, `result`, `command_id`, `payload_hash`).
 */
function appendUnprotectedCommandRow_(ctx, tabName, rowObj, writeRowId) {
  var handle = getTabHandle_(ctx, tabName);
  var startRow = Math.max(handle.sheet.getLastRow() + 1, 2);
  var rowId = writeRowId ? generateId_('ROW') : '';

  // Write unprotected input columns (cols 4 .. headers.length - 2, 1-based).
  var inputStartCol = 4;
  var inputEndCol = handle.headers.length - 2;
  var inputVals = [];
  for (var c = inputStartCol - 1; c < inputEndCol; c++) {
    var colName = handle.headers[c];
    var v = Object.prototype.hasOwnProperty.call(rowObj, colName) && rowObj[colName] !== undefined && rowObj[colName] !== null
      ? rowObj[colName]
      : '';
    inputVals.push(escapeFormula_(v));
  }
  handle.sheet.getRange(startRow, inputStartCol, 1, inputVals.length).setValues([inputVals]);

  // Write `submit` column (col 2, unprotected).
  handle.sheet.getRange(startRow, 2, 1, 1).setValues([['SUBMIT']]);

  if (writeRowId) {
    handle.sheet.getRange(startRow, 1, 1, 1).setValues([[rowId]]);
  }
  invalidateRowCache_(ctx, tabName);

  var canon = canonicalCommandPayload_(ctx, tabName, rowObj);
  return { rowIndex: startRow, rowId: rowId, payloadHash: canon.hash };
}

/**
 * Poll the status of a queued Command Protocol row (read-only; safe for Editors).
 */
function adminPollCommandResult(tabName, rowId, payloadHash, rowIndex) {
  if (STAFF_COMMAND_TABS_.indexOf(tabName) === -1) {
    return { ok: false, done: true, status: 'REJECTED', message: 'Invalid command tab' };
  }
  var ctx = createExecContext_();
  var rows = readTable_(ctx, tabName);
  var match = null;
  if (rowId) {
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].row_id === rowId) { match = rows[i]; break; }
    }
  }
  if (!match && rowIndex) {
    var targetIdx = Number(rowIndex);
    for (var j = 0; j < rows.length; j++) {
      if (rows[j]._rowIndex === targetIdx && (!payloadHash || !rows[j].payload_hash || rows[j].payload_hash === payloadHash)) {
        match = rows[j];
        break;
      }
    }
  }
  if (!match && payloadHash) {
    for (var k = rows.length - 1; k >= 0; k--) {
      if (rows[k].payload_hash === payloadHash) { match = rows[k]; break; }
    }
  }
  if (!match) {
    return { ok: true, done: false, status: 'QUEUED', tab: tabName, message: 'Waiting for owner worker...' };
  }
  var resStr = String(match.result || '').trim();
  if (!resStr) {
    return {
      ok: true,
      done: false,
      status: 'QUEUED',
      tab: tabName,
      row_id: match.row_id || '',
      message: 'Queued for owner worker...'
    };
  }
  var isApplied = resStr.indexOf('APPLIED') === 0;
  return {
    ok: isApplied,
    done: true,
    status: isApplied ? 'APPLIED' : 'REJECTED',
    tab: tabName,
    row_id: match.row_id || '',
    result: resStr,
    message: resStr
  };
}

/**
 * Execute a guided staff action from the Sheets Sidebar via the Command Protocol (Section 5.12).
 * Non-owner Editors only write to unprotected input columns + `submit` and poll for completion.
 * When executed by the spreadsheet owner, sweeps immediately and returns final APPLIED/REJECTED.
 */
function adminExecuteAction(request) {
  var req = request || {};
  var ctx = createExecContext_();
  var isOwner = isSpreadsheetOwner_(ctx);

  var compat = checkSchemaCompatibility_(ctx, { readOnly: !isOwner });
  if (!compat.ok) {
    return {
      ok: false,
      status: 'REJECTED',
      code: compat.error.code,
      message: 'REJECTED (' + compat.error.code + '): ' + compat.error.message
    };
  }

  var spec = buildSidebarCommandSpec_(ctx, req);
  if (!spec.ok) {
    return {
      ok: false,
      status: 'REJECTED',
      code: spec.code || 'INVALID_INPUT',
      message: 'REJECTED (' + (spec.code || 'INVALID_INPUT') + '): ' + spec.message
    };
  }

  var queueRes = withScriptLock_({ ctx: ctx }, function (lctx) {
    return appendUnprotectedCommandRow_(lctx, spec.tab, spec.row, isOwner);
  });

  if (queueRes && queueRes.busy) {
    return {
      ok: false,
      status: 'REJECTED',
      code: 'BUSY',
      message: 'REJECTED (BUSY): Sheet is busy with another operation; please try again.'
    };
  }

  if (!isOwner) {
    return {
      ok: true,
      queued: true,
      status: 'QUEUED',
      tab: spec.tab,
      row_id: queueRes.rowId,
      row_index: queueRes.rowIndex,
      payload_hash: queueRes.payloadHash,
      message: 'Queued for owner worker (' + spec.tab + ' row ' + queueRes.rowIndex + ')...'
    };
  }

  // Owner context: sweep immediately (outside lock for sync_photos) and refresh Dashboard.
  var sweepRes = sweepCommands_(createExecContext_({ nowMs: ctx.nowMs, spreadsheet: ctx.book }));
  if (sweepRes && sweepRes.busy) {
    return {
      ok: false,
      status: 'REJECTED',
      code: 'BUSY',
      message: 'REJECTED (BUSY): Sheet is busy with another operation; please try again.'
    };
  }
  refreshDashboard_(createExecContext_({ nowMs: ctx.nowMs, spreadsheet: ctx.book }));

  var polled = adminPollCommandResult(spec.tab, queueRes.rowId, queueRes.payloadHash, queueRes.rowIndex);
  var logRow = readTable_(createExecContext_({ nowMs: ctx.nowMs, spreadsheet: ctx.book }), spec.tab)
    .find(function (r) { return r.row_id === queueRes.rowId || r.payload_hash === queueRes.payloadHash; });

  var dataOut = {};
  if (polled.ok && req.action === 'reissue_link') {
    var ordAfter = readTable_(createExecContext_({ nowMs: ctx.nowMs, spreadsheet: ctx.book }), 'Orders')
      .find(function (o) { return o.order_id === String(req.order_id || '').trim(); });
    if (ordAfter) dataOut.token_version = ordAfter.token_version;
  }

  return {
    ok: polled.ok,
    queued: false,
    status: polled.status,
    tab: spec.tab,
    row_id: polled.row_id || (logRow ? logRow.row_id : ''),
    row_index: queueRes.rowIndex,
    payload_hash: queueRes.payloadHash,
    message: polled.ok
      ? ('APPLIED: ' + req.action + (req.order_id ? (' on ' + req.order_id) : ''))
      : polled.message,
    data: dataOut
  };
}
