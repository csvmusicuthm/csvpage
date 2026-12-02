/**
 * @fileoverview In-Sheet Admin UX: Dashboard tab, tab color-coding & hiding raw
 * database ledgers, CSV Store Admin menu, and HtmlService sidebar handlers.
 * Strictly internal to Google Sheets (zero public doPost exposure).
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
 * Menu action: refresh the read-only Dashboard tab.
 */
function menuRefreshDashboard() {
  var ctx = createExecContext_();
  return refreshDashboard_(ctx);
}

/**
 * Menu action: organize tab colors, move Dashboard to Tab 1, hide raw ledgers.
 */
function menuOrganizeTabs() {
  var ctx = createExecContext_();
  return setupAdminWorkbookLayout_(ctx);
}

/**
 * Apply read-only protection to the Dashboard tab.
 */
function protectDashboardSheet_(sheet) {
  if (!sheet || typeof sheet.protect !== 'function') return;
  var prot = sheet.protect().setDescription('System Dashboard (Read-Only)');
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

    if (!ord.closed_at) {
      counts.all++;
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
 * Execute a guided staff action from the Sheets Sidebar under ScriptLock.
 * Delegates strictly to existing domain functions and refreshes Dashboard.
 */
function adminExecuteAction(request) {
  var req = request || {};
  var action = String(req.action || '').trim();
  var actor = String(req.actor || 'staff').trim() || 'staff';
  var orderId = String(req.order_id || '').trim();
  var reason = String(req.reason || '').trim();

  var lockRes = withScriptLock_(function (ctx) {
    var res;
    switch (action) {
      case 'record_payment': {
        var paySen = Math.round(Number(req.amount_rm) * 100);
        res = recordPayment_(ctx, {
          dest_id: req.dest_id || 'D1',
          bank_reference: req.bank_reference,
          amount_sen: paySen,
          txn_time: req.txn_time || ctx.nowIso,
          recorded_by: actor,
          reason: reason || 'sidebar_payment',
          allocations: [{ order_id: orderId, amount_sen: paySen }]
        });
        break;
      }
      case 'confirm_payment':
        res = confirmPayment_(ctx, { order_id: orderId, actor: actor, reason: reason || 'sidebar_confirm' });
        break;
      case 'reject_receipt':
        res = rejectReceipt_(ctx, { order_id: orderId, actor: actor, reason: reason });
        break;
      case 'mark_reviewed':
        res = markReviewed_(ctx, { order_id: orderId, actor: actor, note: reason || req.note || 'reviewed' });
        break;
      case 'record_refund': {
        var refSen = Math.round(Number(req.amount_rm) * 100);
        res = recordRefund_(ctx, {
          order_id: orderId,
          amount_sen: refSen,
          dest_id: req.dest_id || '',
          bank_reference: req.bank_reference || '',
          reason: reason || 'sidebar_refund',
          recorded_by: actor,
          override_exceeding: Boolean(req.override_exceeding)
        });
        break;
      }
      case 'override_flag':
        res = overrideFlag_(ctx, { order_id: orderId, flag: req.flag, reason: reason, actor: actor });
        break;
      case 'mark_collected':
        res = markCollected_(ctx, { order_id: orderId, pickup_code: req.pickup_code, actor: actor });
        break;
      case 'publish_changes':
        res = publishSnapshot_(ctx);
        break;
      case 'set_pause':
        res = setPause_(ctx, {
          kind: req.kind || 'manual_pause',
          enabled: Boolean(req.enabled),
          actor: actor,
          reason: reason || 'sidebar_toggle'
        });
        break;
      case 'reissue_link':
        res = reissueLink_(ctx, { order_id: orderId, actor: actor, reason: reason });
        if (res && res.ok && req.queue_email !== false && typeof enqueueEmail_ === 'function') {
          var ordRow = readTable_(ctx, 'Orders').find(function (o) { return o.order_id === orderId; });
          if (ordRow && ordRow.email_norm) {
            enqueueEmail_(ctx, {
              order_id: orderId,
              type: 'link_resend',
              event_ref: generateId_('LR'),
              instructions_version: ordRow.instructions_version,
              token_version: res.data.token_version,
              recipient_email: ordRow.email_norm
            });
          }
        }
        break;
      case 'cancel_order':
        res = committeeCancel_(ctx, { order_id: orderId, actor: actor, reason: reason });
        break;
      case 'reinstate_order':
        res = reinstateOrder_(ctx, {
          order_id: orderId,
          target_status: req.target_status || 'pending_payment',
          actor: actor,
          reason: reason
        });
        break;
      case 'assign_slot':
        res = assignSlot_(ctx, { order_id: orderId, slot_id: req.slot_id, actor: actor, reason: reason });
        break;
      default:
        return { ok: false, status: 'REJECTED', code: 'UNKNOWN_ACTION', message: 'Unsupported admin action: ' + action };
    }

    if (res && res.ok) {
      refreshDashboard_(ctx);
      return {
        ok: true,
        status: 'APPLIED',
        message: 'APPLIED: ' + action + (orderId ? (' on ' + orderId) : ''),
        data: res.data || {}
      };
    }

    var err = (res && res.error) ? res.error : { code: 'ERROR', message: 'Action failed' };
    return {
      ok: false,
      status: 'REJECTED',
      code: err.code || 'ERROR',
      message: 'REJECTED (' + (err.code || 'ERROR') + '): ' + (err.message || 'Action failed')
    };
  });

  if (lockRes && lockRes.busy) {
    return {
      ok: false,
      status: 'REJECTED',
      code: 'BUSY',
      message: 'REJECTED (BUSY): Sheet is busy with another operation; please try again.'
    };
  }
  return lockRes;
}
