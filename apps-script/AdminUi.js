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
  Bundles: '#4285F4',
  BundleComponents: '#4285F4',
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

var TEXT_COMMAND_COLS_ = {
  pickup_code: true,
  bank_reference: true,
  target_value: true,
  order_id: true,
  reason: true
};

/**
 * Return true if a pickup slot is open and has not yet ended.
 */
function isAssignableOpenSlot_(slot, nowMs) {
  if (!slot || slot.status !== 'open') return false;
  var endMs = parseSlotEndMs_(slot);
  return endMs !== null && endMs > nowMs;
}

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
      .addItem('Apply Sheet Dropdowns & Formats', 'applySheetValidationsMenu')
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
    try { SpreadsheetApp.getUi().alert(OWNER_ONLY_MENU_MSG_); } catch (_) { }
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
    try { SpreadsheetApp.getUi().alert(OWNER_ONLY_MENU_MSG_); } catch (_) { }
    return { ok: false, owner_only: true, message: OWNER_ONLY_MENU_MSG_ };
  }
  return setupAdminWorkbookLayout_(ctx);
}

/**
 * Menu action: apply idempotent DataValidation dropdowns, plain-text formats,
 * and header notes across Blue/Amber tabs (owner only).
 */
function applySheetValidationsMenu() {
  var ctx = createExecContext_();
  if (!isSpreadsheetOwner_(ctx)) {
    try { SpreadsheetApp.getUi().alert(OWNER_ONLY_MENU_MSG_); } catch (_) { }
    return { ok: false, owner_only: true, message: OWNER_ONLY_MENU_MSG_ };
  }
  var res = applySheetValidations_(ctx);
  if (res && res.ok && res.data) {
    try {
      SpreadsheetApp.getUi().alert(
        'Applied ' + res.data.validations_applied + ' dropdowns, ' +
        res.data.text_formats_applied + ' text formats, and ' +
        res.data.notes_applied + ' header notes across ' +
        res.data.tabs_configured + ' tabs.'
      );
    } catch (_) { }
  }
  return res;
}

/**
 * Apply read-only protection to the Dashboard tab idempotently (no duplicates).
 */
function protectDashboardSheet_(sheet, ctx) {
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
  var workerEmail = ctx && ctx.props && ctx.props.EMAIL_WORKER_EMAIL
    ? String(ctx.props.EMAIL_WORKER_EMAIL).trim()
    : '';
  if (workerEmail && typeof prot.addEditor === 'function') {
    prot.addEditor(workerEmail);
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
  protectDashboardSheet_(dash, c);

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
 * Build a compact items summary map (order_id -> "2x Time Tee (M), 1x Tote Bag").
 */
function buildItemsSummaryByOrder_(ctx) {
  var orderLines = readTable_(ctx, 'OrderLines');
  var orders = readTable_(ctx, 'Orders');
  var opByOrder = {};
  for (var i = 0; i < orders.length; i++) {
    opByOrder[orders[i].order_id] = orders[i].op_id || '';
  }
  var map = {};
  for (var j = 0; j < orderLines.length; j++) {
    var ln = orderLines[j];
    var expectedOp = opByOrder[ln.order_id];
    if (expectedOp && ln.op_id && ln.op_id !== expectedOp) continue;
    var label = String(ln.qty || 0) + 'x ' + String(ln.name_en || ln.name_zh || ln.sku_id);
    if (ln.variant_label) label += ' (' + ln.variant_label + ')';
    if (!map[ln.order_id]) map[ln.order_id] = [];
    map[ln.order_id].push(label);
  }
  var out = {};
  var keys = Object.keys(map);
  for (var k = 0; k < keys.length; k++) {
    out[keys[k]] = map[keys[k]].join(', ');
  }
  return out;
}

/**
 * Derive urgency bucket (0=most urgent) and plain-language next step for an open order.
 */
function classifyOrderUrgency_(disp, eff, flags, overTwoDays, reviewAgeDays, refundOwedSen, amountDueSen) {
  var needsAttn = flags.length > 0 || overTwoDays || refundOwedSen > 0 || disp === 'needs_new_slot';
  var rank = 4;
  if (needsAttn) rank = 0;
  else if (eff === 'payment_submitted') rank = 1;
  else if (disp === 'ready_for_pickup' || disp === 'paid') rank = 2;
  else if (eff === 'pending_payment') rank = 3;

  var hints = [];
  if (flags.length > 0) hints.push('Flags: ' + flags.join(', '));
  if (overTwoDays) hints.push('Unreviewed ' + reviewAgeDays + 'd (>2d!)');
  if (refundOwedSen > 0) hints.push('Issue RM ' + formatSenToRm_(refundOwedSen) + ' refund');
  else if (disp === 'needs_new_slot') hints.push('Reassign pickup slot');
  else if (eff === 'payment_submitted') hints.push('Verify bank statement (' + reviewAgeDays + 'd)');
  else if (disp === 'ready_for_pickup') hints.push('Ready at booth (6-digit code)');
  else if (eff === 'pending_payment') hints.push(amountDueSen > 0 ? 'Awaiting buyer payment' : 'Confirm payment');
  else if (disp === 'expired' || disp === 'cancelled') hints.push('Late evidence window');

  return { rank: rank, next_step: hints.join(' | ') };
}

/**
 * Compute live dashboard metrics, urgency-sorted actionable orders, and active Health alerts.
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
  var itemsByOrder = buildItemsSummaryByOrder_(ctx);

  var slotsById = {};
  for (var s = 0; s < slots.length; s++) slotsById[slots[s].slot_id] = slots[s];

  var shopStatus = !cfg.shop_open ? 'CLOSED' : (pauseReasons.length > 0 ? 'PAUSED' : 'OPEN');
  var openAlerts = [];
  for (var h = 0; h < healthRows.length; h++) {
    if (healthRows[h].status === 'open') {
      openAlerts.push({
        alert_key: healthRows[h].alert_key,
        severity: healthRows[h].severity || 'medium',
        target: healthRows[h].target || '',
        detail: healthRows[h].detail || ''
      });
    }
  }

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
    collected: 0,
    open_health_alerts: openAlerts.length,
    low_stock_skus: lowStockSkus.length
  };

  var twoDaysMs = 2 * 86400000;
  var actionableOrders = [];
  var effAllocs = getEffectiveAllocations_(allocs, txns, getOpsStatusMap_(ops));
  var allocsByOrder = groupAllocationsByOrder_(effAllocs);

  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    var eff = effectiveStatus_(ord, ctx.nowMs);
    if (eff === 'collected') counts.collected++;
    if (ord.closed_at) continue;

    var bal = computeOrderBalances_(ord, eff, allocsByOrder[ord.order_id] || []);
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
      var urg = classifyOrderUrgency_(disp, eff, flags, overTwoDays, reviewAgeDays, bal.refund_owed, bal.amount_due);
      var sortTs = eff === 'payment_submitted' && Number.isFinite(refMs)
        ? refMs
        : (Number.isFinite(Date.parse(ord.created_at)) ? Date.parse(ord.created_at) : 0);
      var slotLabel = slot
        ? (slot.date + ' ' + slot.start + '-' + slot.end + ' (' + slot.location + ')')
        : (ord.slot_id || '');
      var dueOrRefundNum = bal.refund_owed > 0 ? (bal.refund_owed / 100) : (bal.amount_due / 100);
      var dueOrRefundFmt = bal.refund_owed > 0 ? '"Refund RM "#,##0.00' : '"RM "#,##0.00';

      actionableOrders.push({
        order_id: ord.order_id,
        display_state: disp,
        buyer_name: ord.name || '',
        items_summary: itemsByOrder[ord.order_id] || '',
        total_rm_num: (Number(ord.total_sen) || 0) / 100,
        total_rm: formatSenToRm_(ord.total_sen),
        due_or_refund_num: dueOrRefundNum,
        due_or_refund_fmt: dueOrRefundFmt,
        due_or_refund: bal.refund_owed > 0
          ? ('Refund RM ' + formatSenToRm_(bal.refund_owed))
          : (bal.amount_due > 0 ? ('Due RM ' + formatSenToRm_(bal.amount_due)) : 'Settled'),
        slot_id: ord.slot_id || '',
        slot_label: slotLabel,
        flags: flags.join(', '),
        review_age: eff === 'payment_submitted' ? (reviewAgeDays + 'd' + (overTwoDays ? ' (>2d!)' : '')) : '',
        next_step: urg.next_step,
        urgency_rank: urg.rank,
        sort_ts: sortTs
      });
    }
  }

  actionableOrders.sort(function (a, b) {
    if (a.urgency_rank !== b.urgency_rank) return a.urgency_rank - b.urgency_rank;
    if (a.sort_ts !== b.sort_ts) return a.sort_ts - b.sort_ts;
    return String(a.order_id).localeCompare(String(b.order_id));
  });

  var nowDate = new Date(ctx.nowMs);
  return {
    shop_status: shopStatus,
    pause_reasons: pauseReasons,
    counts: counts,
    open_alerts: openAlerts,
    low_stock_skus: lowStockSkus,
    actionable_orders: actionableOrders,
    updated_at: ctx.nowIso,
    updated_at_myt: formatSheetDate_(nowDate) + ' ' + formatSheetTime_(nowDate) + ' MYT'
  };
}

/**
 * Status pill palette for Dashboard order rows.
 */
function getDashboardStatusStyle_(disp) {
  switch (disp) {
    case 'ready_for_pickup': return { bg: '#DCFCE7', fg: '#166534' };
    case 'awaiting_verification': return { bg: '#FEF3C7', fg: '#92400E' };
    case 'needs_new_slot':
    case 'refund_pending': return { bg: '#FEE2E2', fg: '#991B1B' };
    case 'awaiting_payment': return { bg: '#DBEAFE', fg: '#1E40AF' };
    case 'paid': return { bg: '#E0E7FF', fg: '#3730A3' };
    default: return { bg: '#F1F5F9', fg: '#475569' };
  }
}

/**
 * Refresh the protected, read-only Dashboard tab (Tab 1) as a batched Overview & Control Center.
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

  var COLS = 8;
  var rows = [];
  var bgs = [];
  var weights = [];
  var colors = [];
  var sizes = [];
  var formats = [];
  var aligns = [];

  function pushRow(vals, opts) {
    var o = opts || {};
    var bg = o.bg || '#FFFFFF';
    var fg = o.fg || '#1E293B';
    var wt = o.bold ? 'bold' : 'normal';
    var sz = o.size || 10;
    var al = o.align || 'left';
    var rowVals = [];
    var rowBgs = [];
    var rowWts = [];
    var rowCols = [];
    var rowSzs = [];
    var rowFmts = [];
    var rowAls = [];
    for (var idx = 0; idx < COLS; idx++) {
      rowVals.push(idx < vals.length ? vals[idx] : '');
      rowBgs.push(o.bgs && o.bgs[idx] ? o.bgs[idx] : bg);
      rowWts.push(o.weights && o.weights[idx] ? o.weights[idx] : wt);
      rowCols.push(o.colors && o.colors[idx] ? o.colors[idx] : fg);
      rowSzs.push(o.sizes && o.sizes[idx] ? o.sizes[idx] : sz);
      rowFmts.push(o.formats && o.formats[idx] ? o.formats[idx] : '@');
      rowAls.push(o.aligns && o.aligns[idx] ? o.aligns[idx] : al);
    }
    rows.push(rowVals);
    bgs.push(rowBgs);
    weights.push(rowWts);
    colors.push(rowCols);
    sizes.push(rowSzs);
    formats.push(rowFmts);
    aligns.push(rowAls);
  }

  // 1. Top Control Banner (Rows 1-3)
  var isSeverePause = summary.pause_reasons.indexOf('integrity') !== -1 ||
    summary.pause_reasons.indexOf('worker_stale') !== -1;
  var badgeText = summary.shop_status === 'PAUSED' && summary.pause_reasons.length > 0
    ? ('PAUSED — ' + summary.pause_reasons.join(', '))
    : summary.shop_status;
  var badgeBg = summary.shop_status === 'OPEN'
    ? '#16A34A'
    : (summary.shop_status === 'PAUSED' ? (isSeverePause ? '#DC2626' : '#D97706') : '#64748B');

  pushRow(
    ['CSV Music Club Store — Overview', '', '', '', '', badgeText, 'Last updated: ' + summary.updated_at_myt, ''],
    {
      bg: '#1E293B', fg: '#FFFFFF', bold: true, size: 13,
      bgs: { 5: badgeBg },
      sizes: { 5: 11, 6: 9, 7: 9 },
      aligns: { 5: 'center', 6: 'right', 7: 'right' }
    }
  );
  pushRow(
    ['To process orders, verify payments, or publish changes: click "CSV Store Admin" → "Open Control Panel" in the top menu.', '', '', '', '', '', '', ''],
    { bg: '#EFF6FF', fg: '#1E3A8A', bold: true, size: 10 }
  );
  pushRow([''], { bg: '#FFFFFF', size: 6 });

  // 2. KPI Metric Cards (Rows 4-8)
  pushRow(['KEY METRICS'], { bg: '#F1F5F9', fg: '#334155', bold: true, size: 10 });
  pushRow(
    [
      'Awaiting Verification',
      'Ready for Pickup',
      'Needs Attention / Flags',
      'Refunds Owed',
      'Low Stock SKUs (<=5)',
      'Collected',
      'Open System Alerts',
      'Active Pause'
    ],
    { bg: '#F8FAFC', fg: '#475569', bold: true, size: 9, align: 'center' }
  );

  var kpiAwaitingBg = summary.counts.awaiting_over_2d > 0 ? '#FEE2E2' : (summary.counts.awaiting_verification > 0 ? '#FEF3C7' : '#F8FAFC');
  var kpiAwaitingFg = summary.counts.awaiting_over_2d > 0 ? '#991B1B' : (summary.counts.awaiting_verification > 0 ? '#92400E' : '#1E293B');
  var kpiPickupBg = summary.counts.ready_for_pickup > 0 ? '#DCFCE7' : '#F8FAFC';
  var kpiPickupFg = summary.counts.ready_for_pickup > 0 ? '#166534' : '#1E293B';
  var kpiAttnBg = summary.counts.needs_attention > 0 ? '#FEE2E2' : '#DCFCE7';
  var kpiAttnFg = summary.counts.needs_attention > 0 ? '#991B1B' : '#166534';
  var kpiRefBg = summary.counts.refund_owed > 0 ? '#FEF3C7' : '#F8FAFC';
  var kpiRefFg = summary.counts.refund_owed > 0 ? '#92400E' : '#1E293B';
  var kpiLowBg = summary.counts.low_stock_skus > 0 ? '#FEF3C7' : '#F8FAFC';
  var kpiLowFg = summary.counts.low_stock_skus > 0 ? '#92400E' : '#1E293B';
  var kpiAlertBg = summary.counts.open_health_alerts > 0 ? '#FEE2E2' : '#DCFCE7';
  var kpiAlertFg = summary.counts.open_health_alerts > 0 ? '#991B1B' : '#166534';
  var pauseVal = summary.pause_reasons.length > 0 ? summary.pause_reasons.join(', ') : 'None';

  pushRow(
    [
      summary.counts.awaiting_verification,
      summary.counts.ready_for_pickup,
      summary.counts.needs_attention,
      summary.counts.refund_owed,
      summary.counts.low_stock_skus,
      summary.counts.collected,
      summary.counts.open_health_alerts,
      pauseVal
    ],
    {
      bold: true,
      size: 16,
      align: 'center',
      bgs: [kpiAwaitingBg, kpiPickupBg, kpiAttnBg, kpiRefBg, kpiLowBg, '#F1F5F9', kpiAlertBg, summary.pause_reasons.length > 0 ? '#FEE2E2' : '#F8FAFC'],
      colors: [kpiAwaitingFg, kpiPickupFg, kpiAttnFg, kpiRefFg, kpiLowFg, '#334155', kpiAlertFg, summary.pause_reasons.length > 0 ? '#991B1B' : '#334155'],
      sizes: { 7: summary.pause_reasons.length > 0 ? 10 : 14 },
      formats: ['0', '0', '0', '0', '0', '0', '0', '@']
    }
  );
  pushRow(
    [
      summary.counts.awaiting_over_2d > 0 ? (summary.counts.awaiting_over_2d + ' overdue (>2d)!') : 'All within 2 days',
      'Verify 6-digit code',
      summary.counts.needs_attention > 0 ? 'Review flagged rows' : 'None flagged',
      summary.counts.refund_owed > 0 ? 'Manual bank refund' : 'Settled',
      summary.counts.low_stock_skus > 0 ? 'Restock / monitor' : 'Stock healthy',
      'Fulfilled orders',
      summary.counts.open_health_alerts > 0 ? 'See Health strip below' : 'All clear',
      summary.pause_reasons.length > 0 ? 'Checkovers / Health' : 'Accepting checkouts'
    ],
    { bg: '#F8FAFC', fg: '#64748B', size: 9, align: 'center' }
  );
  pushRow([''], { bg: '#FFFFFF', size: 6 });

  // 3. Actionable Orders Table (Sorted by Urgency)
  pushRow(['ACTIONABLE ORDERS (SORTED BY URGENCY)'], { bg: '#F1F5F9', fg: '#334155', bold: true, size: 10 });
  pushRow(
    ['Order ID', 'Status', 'Buyer Name', 'Items Summary', 'Total (RM)', 'Due / Refund (RM)', 'Pickup Slot', 'Flags / Next Step'],
    { bg: '#334155', fg: '#FFFFFF', bold: true, size: 10, aligns: { 4: 'right', 5: 'right' } }
  );

  if (summary.actionable_orders.length === 0) {
    pushRow(['No open actionable orders right now.', '', '', '', '', '', '', ''], { bg: '#F8FAFC', fg: '#64748B' });
  } else {
    for (var i = 0; i < summary.actionable_orders.length; i++) {
      var o = summary.actionable_orders[i];
      var stripe = (i % 2 === 0) ? '#FFFFFF' : '#F8FAFC';
      var pill = getDashboardStatusStyle_(o.display_state);
      var dueFg = o.due_or_refund_fmt.indexOf('Refund') === 0 ? '#991B1B' : (o.due_or_refund_num > 0 ? '#92400E' : '#166534');
      pushRow(
        [
          escapeFormula_(o.order_id),
          escapeFormula_(o.display_state),
          escapeFormula_(o.buyer_name),
          escapeFormula_(o.items_summary),
          o.total_rm_num,
          o.due_or_refund_num,
          escapeFormula_(o.slot_label),
          escapeFormula_(o.next_step)
        ],
        {
          bg: stripe,
          fg: '#1E293B',
          size: 10,
          bgs: { 1: pill.bg },
          colors: { 1: pill.fg, 5: dueFg, 7: o.urgency_rank === 0 ? '#991B1B' : '#334155' },
          weights: { 0: 'bold', 1: 'bold', 5: 'bold' },
          formats: { 4: '"RM "#,##0.00', 5: o.due_or_refund_fmt },
          aligns: { 1: 'center', 4: 'right', 5: 'right' }
        }
      );
    }
  }
  pushRow([''], { bg: '#FFFFFF', size: 6 });

  // 4. Alerts & Low-Stock Strip
  pushRow(['SYSTEM ALERTS & LOW-STOCK STRIP'], { bg: '#F1F5F9', fg: '#334155', bold: true, size: 10 });
  if (summary.open_alerts.length === 0) {
    pushRow(['All clear — no active system alerts', '', '', '', '', '', '', ''], {
      bg: '#DCFCE7', fg: '#166534', bold: true, size: 10
    });
  } else {
    for (var alIdx = 0; alIdx < summary.open_alerts.length; alIdx++) {
      var al = summary.open_alerts[alIdx];
      pushRow(
        ['HEALTH ALERT [' + String(al.severity).toUpperCase() + ']', escapeFormula_(al.alert_key), escapeFormula_(al.target), escapeFormula_(al.detail), '', '', '', ''],
        { bg: '#FEE2E2', fg: '#991B1B', weights: { 0: 'bold', 1: 'bold' }, size: 10 }
      );
    }
  }

  if (summary.low_stock_skus.length === 0) {
    pushRow(['All active public SKUs have > 5 units available', '', '', '', '', '', '', ''], {
      bg: '#F8FAFC', fg: '#475569', size: 10
    });
  } else {
    pushRow(['Low Stock SKUs (<=5)', 'SKU ID', 'Name', 'Available', '', '', '', ''], {
      bg: '#FEF3C7', fg: '#92400E', bold: true, size: 9
    });
    for (var ls = 0; ls < summary.low_stock_skus.length; ls++) {
      var item = summary.low_stock_skus[ls];
      pushRow(
        ['LOW_STOCK', escapeFormula_(item.sku_id), escapeFormula_(item.name_en), item.available, '', '', '', ''],
        { bg: '#FFFBEB', fg: '#92400E', weights: { 0: 'bold', 3: 'bold' }, formats: { 3: '0' }, size: 10 }
      );
    }
  }
  pushRow([''], { bg: '#FFFFFF', size: 6 });

  // 5. Handover Tab Legend ("Where Everything Lives")
  pushRow(['WHERE EVERYTHING LIVES (WORKBOOK GUIDE)'], { bg: '#F1F5F9', fg: '#334155', bold: true, size: 10 });
  pushRow(
    ['GREEN TABS', 'Dashboard, Health', 'Read-only live overview & system alerts (auto-refreshes every 5 minutes).', '', '', '', '', ''],
    { bg: '#DCFCE7', fg: '#166534', weights: { 0: 'bold', 1: 'bold' }, size: 10 }
  );
  pushRow(
    ['BLUE TABS', 'Merch, Announcements, Slots, Photos, Text, Collections, Bundles, BundleComponents, SizeGuides', 'Edit shop content here, then click "Publish Shop Changes" in the sidebar.', '', '', '', '', ''],
    { bg: '#DBEAFE', fg: '#1E40AF', weights: { 0: 'bold', 1: 'bold' }, size: 10 }
  );
  pushRow(
    ['AMBER TABS', 'PaymentEntries, Handover, AdjustmentRequests, Actions', 'Mobile/offline command fallback (the sidebar writes here automatically).', '', '', '', '', ''],
    { bg: '#FEF3C7', fg: '#92400E', weights: { 0: 'bold', 1: 'bold' }, size: 10 }
  );
  pushRow(
    ['Raw ledger tabs are hidden to prevent accidental edits. Use View → Hidden sheets if needed for audits.', '', '', '', '', '', '', ''],
    { bg: '#F8FAFC', fg: '#64748B', size: 9 }
  );

  // Apply batched writes & formatting
  if (typeof dash.getDataRange === 'function') {
    var existingRange = dash.getDataRange();
    if (existingRange && typeof existingRange.breakApart === 'function') existingRange.breakApart();
  }
  if (typeof dash.clearContents === 'function') dash.clearContents();

  var range = dash.getRange(1, 1, rows.length, COLS);
  range.setValues(rows);
  if (typeof range.setBackgrounds === 'function') range.setBackgrounds(bgs);
  if (typeof range.setFontWeights === 'function') range.setFontWeights(weights);
  if (typeof range.setFontColors === 'function') range.setFontColors(colors);
  if (typeof range.setFontSizes === 'function') range.setFontSizes(sizes);
  if (typeof range.setNumberFormats === 'function') range.setNumberFormats(formats);
  if (typeof range.setHorizontalAlignments === 'function') range.setHorizontalAlignments(aligns);
  if (typeof range.setWrap === 'function') range.setWrap(true);

  // Merge banner cells cleanly
  var merges = [
    [1, 1, 1, 5],
    [1, 7, 1, 2],
    [2, 1, 1, 8]
  ];
  for (var mg = 0; mg < merges.length; mg++) {
    var mr = dash.getRange(merges[mg][0], merges[mg][1], merges[mg][2], merges[mg][3]);
    if (mr && typeof mr.merge === 'function') mr.merge();
  }

  // Column widths, hidden gridlines, frozen banner
  var colWidths = [155, 150, 170, 230, 115, 145, 175, 230];
  if (typeof dash.setColumnWidth === 'function') {
    for (var cw = 0; cw < colWidths.length; cw++) {
      dash.setColumnWidth(cw + 1, colWidths[cw]);
    }
  }
  if (typeof dash.setHiddenGridlines === 'function') dash.setHiddenGridlines(true);
  if (typeof dash.setFrozenRows === 'function') dash.setFrozenRows(2);

  protectDashboardSheet_(dash, c);

  return { ok: true, data: summary };
}

/**
 * Build a single sidebar order card + queue membership flags.
 */
function buildAdminOrderCard_(ord, ctx, allocs, txns, ops, slotsById, linesByOrder, uploadsByOrder) {
  var eff = effectiveStatus_(ord, ctx.nowMs);
  var bal = computeOrderBalances_(ord, eff, allocs, txns, ops);
  var slot = slotsById[ord.slot_id] || null;
  var disp = computeDisplayState_(ord, eff, bal, slot, ctx.nowMs);
  var flags = parseFlags_(ord.flags);

  var twoDaysMs = 2 * 86400000;
  var refIso = ord.last_reviewed_at || ord.first_receipt_at || ord.created_at;
  var refMs = Date.parse(refIso);
  var reviewAgeDays = Number.isFinite(refMs) ? Math.floor((ctx.nowMs - refMs) / 86400000) : 0;
  var overTwoDays = eff === 'payment_submitted' && Number.isFinite(refMs) && (ctx.nowMs - refMs) >= twoDaysMs;
  var needsAttn = flags.length > 0 || overTwoDays || bal.refund_owed > 0 || disp === 'needs_new_slot';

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

  return {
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
    receipts: uploadsByOrder[ord.order_id] || [],
    queues: {
      awaiting_verification: !ord.closed_at && eff === 'payment_submitted',
      ready_for_pickup: !ord.closed_at && disp === 'ready_for_pickup',
      needs_attention: !ord.closed_at && needsAttn
    }
  };
}

/**
 * Compute lightweight post-action update payload (shop status, queue counts, and
 * single updated order card) for in-place sidebar updates without full reload.
 */
function buildAdminActionUpdate_(ctx, orderId) {
  var cfg = readConfig_(ctx);
  var orders = readTable_(ctx, 'Orders');
  var allocs = readTable_(ctx, 'Allocations');
  var txns = readTable_(ctx, 'BankTransactions');
  var ops = readTable_(ctx, 'Operations');
  var slots = readTable_(ctx, 'Slots');
  var frozenSkus = getIntegrityFrozenSkus_(ctx);
  var pauseReasons = evaluateLivePauseReasons_(ctx, cfg, orders, frozenSkus);
  var healthOpen = readTable_(ctx, 'Health').filter(function (h) { return h.status === 'open'; }).length;

  var slotsById = {};
  for (var s = 0; s < slots.length; s++) slotsById[slots[s].slot_id] = slots[s];

  var counts = { awaiting_verification: 0, ready_for_pickup: 0, needs_attention: 0, all: 0 };
  var targetOrd = null;
  var targetId = String(orderId || '').trim();
  var twoDaysMs = 2 * 86400000;
  var effAllocs = getEffectiveAllocations_(allocs, txns, getOpsStatusMap_(ops));
  var allocsByOrder = groupAllocationsByOrder_(effAllocs);

  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    if (targetId && ord.order_id === targetId) targetOrd = ord;
    var eff = effectiveStatus_(ord, ctx.nowMs);
    var bal = computeOrderBalances_(ord, eff, allocsByOrder[ord.order_id] || []);
    var slot = slotsById[ord.slot_id] || null;
    var disp = computeDisplayState_(ord, eff, bal, slot, ctx.nowMs);
    var flags = parseFlags_(ord.flags);
    var refIso = ord.last_reviewed_at || ord.first_receipt_at || ord.created_at;
    var refMs = Date.parse(refIso);
    var overTwoDays = eff === 'payment_submitted' && Number.isFinite(refMs) && (ctx.nowMs - refMs) >= twoDaysMs;
    var needsAttn = flags.length > 0 || overTwoDays || bal.refund_owed > 0 || disp === 'needs_new_slot';

    counts.all++;
    if (!ord.closed_at) {
      if (eff === 'payment_submitted') counts.awaiting_verification++;
      if (disp === 'ready_for_pickup') counts.ready_for_pickup++;
      if (needsAttn) counts.needs_attention++;
    }
  }

  var updatedCard = null;
  if (targetOrd) {
    var linesByOrder = {};
    var orderLines = readTable_(ctx, 'OrderLines');
    for (var l = 0; l < orderLines.length; l++) {
      var ln = orderLines[l];
      if (ln.order_id === targetOrd.order_id) {
        if (!linesByOrder[ln.order_id]) linesByOrder[ln.order_id] = [];
        linesByOrder[ln.order_id].push(ln);
      }
    }
    var uploadsByOrder = {};
    var uploads = readTable_(ctx, 'UploadLog');
    for (var u = 0; u < uploads.length; u++) {
      var up = uploads[u];
      if (up.order_id === targetOrd.order_id && up.status === 'completed' && up.file_id) {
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
    updatedCard = buildAdminOrderCard_(targetOrd, ctx, allocsByOrder[targetOrd.order_id] || [], null, null, slotsById, linesByOrder, uploadsByOrder);
  }

  return {
    shop: {
      state: !cfg.shop_open ? 'CLOSED' : (pauseReasons.length > 0 ? 'PAUSED' : 'OPEN'),
      shop_open: Boolean(cfg.shop_open),
      manual_pause: Boolean(cfg.manual_pause),
      pause_reasons: pauseReasons,
      open_health_alerts: healthOpen
    },
    counts: counts,
    order: updatedCard,
    slots: slots.filter(function (s) { return isAssignableOpenSlot_(s, ctx.nowMs); }).map(function (s) {
      return { slot_id: s.slot_id, label: s.date + ' ' + s.start + '-' + s.end + ' (' + s.location + ')' };
    })
  };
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
  var effAllocs = getEffectiveAllocations_(allocs, txns, getOpsStatusMap_(ops));
  var allocsByOrder = groupAllocationsByOrder_(effAllocs);

  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    var card = buildAdminOrderCard_(ord, ctx, allocsByOrder[ord.order_id] || [], null, null, slotsById, linesByOrder, uploadsByOrder);

    counts.all++;
    if (card.queues.awaiting_verification) counts.awaiting_verification++;
    if (card.queues.ready_for_pickup) counts.ready_for_pickup++;
    if (card.queues.needs_attention) counts.needs_attention++;

    var inQueue = false;
    if (queue === 'all') inQueue = true;
    else if (queue === 'awaiting_verification') inQueue = card.queues.awaiting_verification;
    else if (queue === 'ready_for_pickup') inQueue = card.queues.ready_for_pickup;
    else if (queue === 'needs_attention') inQueue = card.queues.needs_attention;

    if (!inQueue) continue;

    if (search) {
      var hay = (String(ord.order_id) + ' ' + String(ord.name) + ' ' + String(ord.whatsapp_norm) + ' ' + String(ord.email_norm)).toLowerCase();
      if (hay.indexOf(search) === -1) continue;
    }

    cards.push(card);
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
      slots: slots.filter(function (s) { return isAssignableOpenSlot_(s, ctx.nowMs); }).map(function (s) {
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
      var targetVal = String(req.target_value || req.slot_id || req.flag || req.target_status || req.entry_id || '').trim();
      if (action === 'assign_slot' && !targetVal) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Target pickup slot (slot_id) is required' };
      }
      return {
        ok: true,
        tab: 'Actions',
        row: {
          action: action,
          order_id: orderId,
          target_value: targetVal,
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
    if (TEXT_COMMAND_COLS_[colName]) {
      var cellRange = handle.sheet.getRange(startRow, c + 1, 1, 1);
      if (cellRange && typeof cellRange.setNumberFormat === 'function') {
        cellRange.setNumberFormat('@');
      }
    }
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
 * Combine PaymentEntries + Actions poll results for compound record_and_confirm_payment.
 */
function combineRecordAndConfirmPoll_(payPolled, confirmPolled, orderId) {
  if (!payPolled.done || !confirmPolled.done) {
    return {
      ok: true,
      done: false,
      status: 'QUEUED',
      tab: confirmPolled.tab,
      row_id: confirmPolled.row_id || '',
      message: 'Queued payment & confirmation for owner worker...'
    };
  }
  if (payPolled.ok && confirmPolled.ok) {
    return {
      ok: true,
      done: true,
      status: 'APPLIED',
      tab: confirmPolled.tab,
      row_id: confirmPolled.row_id || '',
      result: confirmPolled.result || 'APPLIED',
      message: 'APPLIED: record_and_confirm_payment on ' + orderId
    };
  }
  if (payPolled.ok && !confirmPolled.ok) {
    return {
      ok: false,
      done: true,
      status: 'REJECTED',
      payment_applied: true,
      tab: confirmPolled.tab,
      row_id: confirmPolled.row_id || '',
      result: confirmPolled.result || '',
      message: 'PARTIAL — Payment was recorded in PaymentEntries, but Confirm Payment was rejected: ' + confirmPolled.message
    };
  }
  if (!payPolled.ok && confirmPolled.ok) {
    return {
      ok: true,
      done: true,
      status: 'APPLIED',
      payment_rejected: true,
      tab: confirmPolled.tab,
      row_id: confirmPolled.row_id || '',
      result: confirmPolled.result || 'APPLIED',
      message: 'APPLIED (warning: new payment row rejected — ' + payPolled.message + '; order was already covered and is now confirmed)'
    };
  }
  return {
    ok: false,
    done: true,
    status: 'REJECTED',
    tab: payPolled.tab,
    row_id: payPolled.row_id || '',
    result: payPolled.result || '',
    message: payPolled.message + ' (Confirm Payment not applied)'
  };
}

/**
 * Read-only internal helper: poll a single Command Protocol row without building
 * a full workspace update payload.
 */
function pollCommandRow_(ctx, tabName, rowId, payloadHash, rowIndex) {
  if (STAFF_COMMAND_TABS_.indexOf(tabName) === -1) {
    return { ok: false, done: true, status: 'REJECTED', message: 'Invalid command tab' };
  }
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
    order_id: match.order_id || '',
    result: resStr,
    message: resStr
  };
}

/**
 * Poll the status of a queued Command Protocol row (read-only; safe for Editors).
 * Optional `companion` polls a paired PaymentEntries row for compound record_and_confirm_payment.
 */
function adminPollCommandResult(tabName, rowId, payloadHash, rowIndex, companion) {
  var ctx = createExecContext_();
  if (companion && companion.tab) {
    var payPolled = pollCommandRow_(ctx, companion.tab, companion.row_id, companion.payload_hash, companion.row_index);
    var confirmPolled = pollCommandRow_(ctx, tabName, rowId, payloadHash, rowIndex);
    var combinedPoll = combineRecordAndConfirmPoll_(payPolled, confirmPolled, companion.order_id || '');
    if (combinedPoll && combinedPoll.done && (combinedPoll.ok || combinedPoll.payment_applied)) {
      var pollUpd = buildAdminActionUpdate_(ctx, companion.order_id || '');
      combinedPoll.order = pollUpd.order;
      combinedPoll.counts = pollUpd.counts;
      combinedPoll.shop = pollUpd.shop;
      combinedPoll.slots = pollUpd.slots;
    }
    return combinedPoll;
  }
  var out = pollCommandRow_(ctx, tabName, rowId, payloadHash, rowIndex);
  if (out && out.done && out.ok) {
    var upd = buildAdminActionUpdate_(ctx, out.order_id || '');
    out.order = upd.order;
    out.counts = upd.counts;
    out.shop = upd.shop;
    out.slots = upd.slots;
  }
  if (out && Object.prototype.hasOwnProperty.call(out, 'order_id')) {
    delete out.order_id;
  }
  return out;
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

  if (String(req.action || '').trim() === 'record_and_confirm_payment') {
    var rcOrderId = String(req.order_id || '').trim();
    var rcDestId = resolveAdminDestId_(ctx, req.dest_id, rcOrderId);
    var rcBankRef = String(req.bank_reference || '').trim();
    var rcAmtRm = Number(req.amount_rm);
    if (!rcOrderId || !rcDestId || !rcBankRef || !Number.isFinite(rcAmtRm) || rcAmtRm <= 0) {
      return {
        ok: false,
        status: 'REJECTED',
        code: 'INVALID_INPUT',
        message: 'REJECTED (INVALID_INPUT): order_id, dest_id, bank_reference, and positive amount_rm are required'
      };
    }

    // Pre-validate confirmability before queueing two separate rows so an obviously unconfirmable order
    // (e.g. collected, cancelled, closed, or blocked by flags) does not commit an unintended payment row.
    var rcOrd = readTable_(ctx, 'Orders').find(function (o) { return o.order_id === rcOrderId; });
    if (!rcOrd) {
      return { ok: false, status: 'REJECTED', code: 'INVALID_INPUT', message: 'REJECTED (INVALID_INPUT): Order not found' };
    }
    if (rcOrd.closed_at) {
      return { ok: false, status: 'REJECTED', code: 'INVALID_STATE', message: 'REJECTED (INVALID_STATE): Order is already closed' };
    }
    var rcEff = effectiveStatus_(rcOrd, ctx.nowMs);
    if (rcEff !== 'pending_payment' && rcEff !== 'payment_submitted' && rcEff !== 'expired') {
      return { ok: false, status: 'REJECTED', code: 'INVALID_STATE', message: 'REJECTED (INVALID_STATE): Cannot confirm payment in state ' + rcEff };
    }
    var rcBlocking = getBlockingFlags_(rcOrd);
    if (rcBlocking.length > 0) {
      return { ok: false, status: 'REJECTED', code: 'BLOCKING_FLAGS', message: 'REJECTED (BLOCKING_FLAGS): Resolve blocking flags before confirming (' + rcBlocking.join(', ') + ')' };
    }

    var paySpec = buildSidebarCommandSpec_(ctx, {
      action: 'record_payment',
      order_id: rcOrderId,
      dest_id: rcDestId,
      bank_reference: rcBankRef,
      amount_rm: rcAmtRm,
      txn_time: req.txn_time,
      reason: req.reason || 'sidebar_record_and_confirm',
      actor: req.actor
    });
    var confirmSpec = buildSidebarCommandSpec_(ctx, {
      action: 'confirm_payment',
      order_id: rcOrderId,
      reason: req.reason || 'sidebar_record_and_confirm',
      actor: req.actor
    });
    if (!paySpec.ok) {
      return { ok: false, status: 'REJECTED', code: paySpec.code || 'INVALID_INPUT', message: 'REJECTED: ' + paySpec.message };
    }
    if (!confirmSpec.ok) {
      return { ok: false, status: 'REJECTED', code: confirmSpec.code || 'INVALID_INPUT', message: 'REJECTED: ' + confirmSpec.message };
    }

    var rcQueueRes = withScriptLock_({ ctx: ctx }, function (lctx) {
      var pRes = appendUnprotectedCommandRow_(lctx, paySpec.tab, paySpec.row, isOwner);
      var cRes = appendUnprotectedCommandRow_(lctx, confirmSpec.tab, confirmSpec.row, isOwner);
      return { pay: pRes, confirm: cRes };
    });
    if (rcQueueRes && rcQueueRes.busy) {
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
        tab: confirmSpec.tab,
        row_id: rcQueueRes.confirm.rowId,
        row_index: rcQueueRes.confirm.rowIndex,
        payload_hash: rcQueueRes.confirm.payloadHash,
        companion: {
          tab: paySpec.tab,
          row_id: rcQueueRes.pay.rowId,
          row_index: rcQueueRes.pay.rowIndex,
          payload_hash: rcQueueRes.pay.payloadHash,
          order_id: rcOrderId
        },
        message: 'Queued payment & confirmation for owner worker (' + confirmSpec.tab + ' row ' + rcQueueRes.confirm.rowIndex + ')...'
      };
    }

    var rcSweepRes = sweepCommands_(createExecContext_({ nowMs: ctx.nowMs, reuseFrom: ctx }));
    if (rcSweepRes && rcSweepRes.busy) {
      return {
        ok: false,
        status: 'REJECTED',
        code: 'BUSY',
        message: 'REJECTED (BUSY): Sheet is busy with another operation; please try again.'
      };
    }
    var rcPostCtx = createExecContext_({ nowMs: ctx.nowMs, reuseFrom: ctx });
    refreshDashboard_(rcPostCtx);

    var payPolled = pollCommandRow_(rcPostCtx, paySpec.tab, rcQueueRes.pay.rowId, rcQueueRes.pay.payloadHash, rcQueueRes.pay.rowIndex);
    var confirmPolled = pollCommandRow_(rcPostCtx, confirmSpec.tab, rcQueueRes.confirm.rowId, rcQueueRes.confirm.payloadHash, rcQueueRes.confirm.rowIndex);
    var combined = combineRecordAndConfirmPoll_(payPolled, confirmPolled, rcOrderId);
    var rcUpdate = (combined.ok || combined.payment_applied)
      ? buildAdminActionUpdate_(rcPostCtx, rcOrderId)
      : { order: null, counts: null, shop: null, slots: null };
    return {
      ok: combined.ok,
      queued: false,
      status: combined.status,
      payment_applied: Boolean(combined.payment_applied),
      payment_rejected: Boolean(combined.payment_rejected),
      tab: combined.tab,
      row_id: combined.row_id || '',
      row_index: rcQueueRes.confirm.rowIndex,
      payload_hash: rcQueueRes.confirm.payloadHash,
      message: combined.message,
      order: rcUpdate.order,
      counts: rcUpdate.counts,
      shop: rcUpdate.shop,
      slots: rcUpdate.slots,
      data: {}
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
  var sweepRes = sweepCommands_(createExecContext_({ nowMs: ctx.nowMs, reuseFrom: ctx }));
  if (sweepRes && sweepRes.busy) {
    return {
      ok: false,
      status: 'REJECTED',
      code: 'BUSY',
      message: 'REJECTED (BUSY): Sheet is busy with another operation; please try again.'
    };
  }
  var postCtx = createExecContext_({ nowMs: ctx.nowMs, reuseFrom: ctx });
  refreshDashboard_(postCtx);

  var polled = pollCommandRow_(postCtx, spec.tab, queueRes.rowId, queueRes.payloadHash, queueRes.rowIndex);
  var logRow = readTable_(postCtx, spec.tab)
    .find(function (r) { return r.row_id === queueRes.rowId || r.payload_hash === queueRes.payloadHash; });

  var targetOrderId = String(req.order_id || '').trim();
  var dataOut = {};
  if (polled.ok && req.action === 'reissue_link') {
    var ordAfter = readTable_(postCtx, 'Orders')
      .find(function (o) { return o.order_id === targetOrderId; });
    if (ordAfter) dataOut.token_version = ordAfter.token_version;
  }
  var actUpdate = polled.ok
    ? buildAdminActionUpdate_(postCtx, targetOrderId)
    : { order: null, counts: null, shop: null, slots: null };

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
    order: actUpdate.order,
    counts: actUpdate.counts,
    shop: actUpdate.shop,
    slots: actUpdate.slots,
    data: dataOut
  };
}
