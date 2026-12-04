'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createPhase1Runtime, seedStandardShop } = require('../phase1/harness');

const PNG_B64 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]).toString('base64');

function createOrder(rt, reqId, overrides = {}) {
  const res = rt.callPost({
    op: 'order.create',
    request_id: reqId,
    quoted_version: 1,
    quoted_total_sen: overrides.quoted_total_sen !== undefined ? overrides.quoted_total_sen : 4500,
    lines: overrides.lines || [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: overrides.name || 'Admin Test Buyer',
    whatsapp: overrides.whatsapp || '012-3456789',
    email: overrides.email || 'adminbuyer@example.com',
    slot_id: overrides.slot_id || 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(res.ok, true, JSON.stringify(res));
  return res.data;
}

test('AdminUi: Workbook layout, tab colors, hidden raw ledgers, no duplicate Dashboard protections, and menu/sidebar safety', () => {
  const rt = createPhase1Runtime({ activeUserEmail: 'club-owner@example.com', ownerEmail: 'club-owner@example.com' });
  seedStandardShop(rt, { bagStock: 3 });

  const layout = rt.vm.setupAdminWorkbookLayout_();
  assert.equal(layout.ok, true);
  assert.equal(rt.getSheetOrder()[0], 'Dashboard', 'Dashboard must be Tab 1');
  assert.equal(rt.sheets.Dashboard.getTabColor(), '#34A853');
  assert.equal(rt.sheets.Merch.getTabColor(), '#4285F4');
  assert.equal(rt.sheets.PaymentEntries.getTabColor(), '#FBBC04');
  assert.equal(rt.sheets.Orders.isSheetHidden(), true);
  assert.equal(rt.sheets.BankTransactions.isSheetHidden(), true);

  // High #2: Repeated refreshDashboard_ calls must NOT create duplicate sheet protections
  rt.vm.refreshDashboard_();
  rt.vm.refreshDashboard_();
  rt.vm.refreshDashboard_();
  const sheetProts = rt.sheets.Dashboard.getProtections('SHEET');
  assert.equal(sheetProts.length, 1);
  assert.equal(sheetProts[0]._meta().warningOnly, false);
  assert.equal(sheetProts[0]._meta().editors.length, 0);

  // Low #13 & Overview Upgrade: Dashboard lists banner, KPI cards, low-stock SKUs, alerts strip, and handover legend
  const dashRows = rt.sheets.Dashboard._rawRows;
  const dashFlat = dashRows.map((r) => r.join('|')).join('\n');
  assert.equal(dashRows[0][0], 'CSV Music Club Store — Overview');
  assert.equal(dashRows[0][5], 'OPEN');
  assert.match(dashRows[0][6], /^Last updated: \d{4}-\d{2}-\d{2} \d{2}:\d{2} MYT$/);
  assert.match(dashRows[1][0], /CSV Store Admin.*Open Control Panel/);
  assert.match(dashFlat, /LOW_STOCK\|SG-BAG\|Tote Bag\|3/);
  assert.match(dashFlat, /All clear — no active system alerts/);
  assert.match(dashFlat, /WHERE EVERYTHING LIVES/);
  assert.match(dashFlat, /GREEN TABS\|Dashboard, Health/);
  assert.match(dashFlat, /BLUE TABS\|Merch, Announcements/);
  assert.match(dashFlat, /AMBER TABS\|PaymentEntries, Handover/);
  assert.equal(rt.sheets.Dashboard.isHiddenGridlines(), true);
  assert.equal(rt.sheets.Dashboard.getFrozenRows(), 2);

  // onOpen registers CSV Store Admin menu & openAdminSidebar renders safe AdminSidebar.html
  rt.vm.onOpen();
  const menus = rt.getUiMenus();
  assert.equal(menus.length, 1);
  assert.equal(menus[0].title, 'CSV Store Admin');
  assert.deepEqual(menus[0].items.map((x) => x.fn), ['openAdminSidebar', 'menuRefreshDashboard', 'menuOrganizeTabs', 'applySheetValidationsMenu']);

  rt.vm.openAdminSidebar();
  const sidebar = rt.getLastSidebarHtml();
  assert.ok(sidebar && sidebar.getTitle() === 'CSV Store Admin');
  const html = fs.readFileSync(path.resolve(__dirname, '../../apps-script/AdminSidebar.html'), 'utf8');
  assert.equal(/innerHTML/i.test(html), false, 'AdminSidebar.html must use textContent, never innerHTML');
  assert.equal(/<(script|link)\b[^>]+https?:\/\//i.test(html), false, 'AdminSidebar.html must have zero external CDN links');

  // Medium #12 & Low #13 + UX Upgrade: Sidebar static checks for 300ms debounce, requestSeq, polling, confirm prompts, flags/notes,
  // sticky Back/Close buttons, loadingWorkspace lock, Saving... indicator, and collapsible state-aware sections
  assert.match(html, /setTimeout\([\s\S]*300\)/);
  assert.match(html, /requestSeq/);
  assert.match(html, /adminPollCommandResult/);
  assert.match(html, /confirm\(/);
  assert.match(html, /ord\.flags/);
  assert.match(html, /ord\.notes/);
  assert.match(html, /← Back to Queue/);
  assert.match(html, /closeDetailBtn/);
  assert.match(html, /loadingWorkspace/);
  assert.match(html, /Saving\.\.\./);
  assert.match(html, /Advanced \/ Post-Completion Actions/);
  assert.match(html, /More Treasurer Actions/);
  assert.match(html, /record_and_confirm_payment/);
  assert.match(html, /applyActionUpdate/);
  assert.match(html, /setButtonLoading/);
  assert.match(html, /is-loading/);
  assert.match(html, /aria-busy/);
  assert.match(html, /Reassign Pickup Slot/);
  assert.match(html, /Reassign Slot/);
  assert.match(html, /assign_slot/);
  assert.match(html, /applyActionUpdate[\s\S]*state\.requestSeq\+\+[\s\S]*state\.loadingWorkspace[\s\S]*state\.pendingReload\s*=\s*true/);
  assert.equal(/setButtonsDisabled/.test(html), false, 'AdminSidebar.html must not block entire sidebar with setButtonsDisabled');
});

test('High #1: Non-owner Editor sidebar queues commands safely under enforced sheet/column protections and polls for APPLIED', () => {
  const rt = createPhase1Runtime({
    activeUserEmail: 'club-owner@example.com',
    ownerEmail: 'club-owner@example.com',
    enforceProtections: true
  });
  seedStandardShop(rt, { teeStock: 10 });

  // Owner sets up workbook layout and restricted sheet/column protections
  const ctxOwner = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.setupAdminWorkbookLayout_(ctxOwner);
  rt.vm.applySheetProtections_(ctxOwner);

  const { order } = createOrder(rt, 'req-editor-1');

  // Switch active user to non-owner Editor (Treasurer)
  rt.setActiveUserEmail('treasurer@example.com');

  // Non-owner menuRefreshDashboard / menuOrganizeTabs return clear owner-only message without throwing
  const mRef = rt.vm.menuRefreshDashboard();
  assert.equal(mRef.ok, false);
  assert.equal(mRef.owner_only, true);
  assert.match(mRef.message, /auto-refreshes every 5 minutes/);
  const mOrg = rt.vm.menuOrganizeTabs();
  assert.equal(mOrg.ok, false);
  assert.equal(mOrg.owner_only, true);

  // Non-owner adminExecuteAction writes ONLY to unprotected input columns + submit, returning queued: true
  const qRes = rt.vm.adminExecuteAction({
    action: 'record_payment',
    order_id: order.order_id,
    dest_id: 'D1',
    bank_reference: 'ED-PAY-1',
    amount_rm: '45.00',
    actor: 'Treasurer Tan',
    reason: 'Bank verified'
  });
  assert.equal(qRes.ok, true);
  assert.equal(qRes.queued, true);
  assert.equal(qRes.status, 'QUEUED');
  assert.equal(qRes.tab, 'PaymentEntries');

  // Poll before owner sweep -> still QUEUED
  const poll1 = rt.vm.adminPollCommandResult(qRes.tab, qRes.row_id, qRes.payload_hash, qRes.row_index);
  assert.equal(poll1.done, false);
  assert.equal(poll1.status, 'QUEUED');

  // Owner 5-min trigger runs sweepCommands_ -> processes row & writes result
  rt.setActiveUserEmail('club-owner@example.com');
  const sw = rt.vm.triggerSweepAndReconcile();
  assert.equal(sw.ok, true);

  // Editor polls again -> APPLIED with updated order, counts, and shop!
  rt.setActiveUserEmail('treasurer@example.com');
  const poll2 = rt.vm.adminPollCommandResult(qRes.tab, qRes.row_id, qRes.payload_hash, qRes.row_index);
  assert.equal(poll2.done, true);
  assert.equal(poll2.ok, true);
  assert.equal(poll2.status, 'APPLIED');
  assert.ok(poll2.order && poll2.order.order_id === order.order_id);
  assert.equal(poll2.order.gross_paid_sen, 4500);
  assert.equal(poll2.order.amount_due_sen, 0);
  assert.ok(poll2.counts && poll2.shop);

  // Medium #10: Non-owner Editor respects schema compatibility guard
  rt.setConfig('schema_version', '2');
  const badSchema = rt.vm.adminExecuteAction({ action: 'publish_changes', actor: 'Treasurer Tan' });
  assert.equal(badSchema.ok, false);
  assert.equal(badSchema.code, 'SCHEMA_INCOMPATIBLE');
});

test('AdminUi (Owner): adminGetWorkspaceState & adminExecuteAction (Treasurer, Pickup Duty, Shop Admin, BUSY, zero I/O in lock)', () => {
  const rt = createPhase1Runtime({ activeUserEmail: 'club-owner@example.com', ownerEmail: 'club-owner@example.com' });
  seedStandardShop(rt, { teeStock: 10, bagStock: 4 });

  // Create order with formula-like buyer name to verify Dashboard escaping
  const { order, token } = createOrder(rt, 'req-ui-1', { name: '=HYPERLINK("bad")' });
  rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/png', file_base64: PNG_B64 });

  // Advance 3 days so order appears as >2d overdue in Dashboard and Awaiting Verification queue
  rt.advanceMs(3 * 86400000);
  rt.vm.setupAdminWorkbookLayout_();

  const ws1 = rt.vm.adminGetWorkspaceState({ queue: 'awaiting_verification', search: order.order_id });
  assert.equal(ws1.ok, true);
  assert.equal(ws1.data.counts.awaiting_verification, 1);
  assert.equal(ws1.data.counts.all, 1);
  assert.equal(ws1.data.orders.length, 1);
  assert.equal(ws1.data.orders[0].over_two_days, true);
  assert.match(ws1.data.orders[0].receipts[0].drive_url, /^https:\/\/drive\.google\.com\/file\/d\/.+\/view$/);
  assert.equal(JSON.stringify(ws1.data).includes('server_secret'), false);

  // 1) Treasurer: record_payment & confirm_payment via adminExecuteAction (no hardcoded D1 fallback when missing)
  const payRes = rt.vm.adminExecuteAction({
    action: 'record_payment',
    order_id: order.order_id,
    bank_reference: 'UI-PAY-1',
    amount_rm: '45.00',
    actor: 'Treasurer Tan',
    reason: 'Verified bank'
  });
  assert.equal(payRes.ok, true);
  assert.equal(payRes.status, 'APPLIED');
  assert.ok(payRes.order && payRes.order.order_id === order.order_id);
  assert.equal(payRes.order.amount_due_sen, 0);
  assert.ok(payRes.counts && payRes.shop);

  const confRes = rt.vm.adminExecuteAction({
    action: 'confirm_payment',
    order_id: order.order_id,
    actor: 'Treasurer Tan'
  });
  assert.equal(confRes.ok, true);
  assert.ok(confRes.order && confRes.order.display_state === 'ready_for_pickup');
  assert.equal(confRes.counts.ready_for_pickup, 1);
  assert.equal(confRes.counts.awaiting_verification, 0);

  // 2) Pickup Duty: bad pickup_code rejected, valid 6-digit pickup_code applied
  const badCol = rt.vm.adminExecuteAction({
    action: 'mark_collected',
    order_id: order.order_id,
    pickup_code: '000000',
    actor: 'Booth Ali'
  });
  assert.equal(badCol.ok, false);
  assert.equal(badCol.status, 'REJECTED');

  const okCol = rt.vm.adminExecuteAction({
    action: 'mark_collected',
    order_id: order.order_id,
    pickup_code: order.pickup_code,
    actor: 'Booth Ali'
  });
  assert.equal(okCol.ok, true);
  assert.equal(okCol.status, 'APPLIED');
  assert.ok(okCol.order && okCol.order.display_state === 'collected');
  assert.equal(okCol.counts.ready_for_pickup, 0);

  // Low #13: counts.all matches queue === 'all' even when closed/collected orders exist
  const wsAll = rt.vm.adminGetWorkspaceState({ queue: 'all' });
  assert.equal(wsAll.data.counts.all, wsAll.data.orders.length);

  // 3) Shop Admin: publish_changes (rejects invalid draft NO-PRICE-SKU, then succeeds when deactivated), set_pause, reissue_link (no raw token!), cancel_order
  const pubInvalid = rt.vm.adminExecuteAction({ action: 'publish_changes', actor: 'President' });
  assert.equal(pubInvalid.ok, false);
  assert.equal(pubInvalid.status, 'REJECTED');

  const merchRows = rt.sheets.Merch._rawRows;
  for (let r = 1; r < merchRows.length; r++) {
    if (merchRows[r][0] === 'NO-PRICE-SKU') merchRows[r][12] = false;
  }
  const pubRes = rt.vm.adminExecuteAction({ action: 'publish_changes', actor: 'President' });
  assert.equal(pubRes.ok, true, JSON.stringify(pubRes));
  assert.ok(pubRes.shop && pubRes.counts);

  const pauseRes = rt.vm.adminExecuteAction({ action: 'set_pause', kind: 'manual_pause', enabled: true, actor: 'President' });
  assert.equal(pauseRes.ok, true);
  assert.equal(pauseRes.shop.manual_pause, true);
  assert.equal(pauseRes.shop.state, 'PAUSED');
  const resumeRes = rt.vm.adminExecuteAction({ action: 'set_pause', kind: 'manual_pause', enabled: false, actor: 'President' });
  assert.equal(resumeRes.ok, true);
  assert.equal(resumeRes.shop.manual_pause, false);

  const { order: ord2 } = createOrder(rt, 'req-ui-2', { email: 'b2@example.com', whatsapp: '012-9998888' });
  const reissueRes = rt.vm.adminExecuteAction({ action: 'reissue_link', order_id: ord2.order_id, reason: 'Compromised', actor: 'President' });
  assert.equal(reissueRes.ok, true);
  assert.equal(reissueRes.data.token_version, 2);
  assert.equal(reissueRes.data.token, undefined, 'Raw token must never be returned to sidebar');
  assert.equal(JSON.stringify(reissueRes).includes('server_secret'), false);
  assert.ok(reissueRes.order && reissueRes.order.order_id === ord2.order_id);

  const cancelRes = rt.vm.adminExecuteAction({ action: 'cancel_order', order_id: ord2.order_id, reason: 'Duplicate', actor: 'President' });
  assert.equal(cancelRes.ok, true);
  assert.ok(cancelRes.order && cancelRes.order.display_state === 'cancelled');

  // Dashboard refreshed with Overview layout & items summary
  const dashRows = rt.sheets.Dashboard._rawRows;
  assert.equal(dashRows[0][0], 'CSV Music Club Store — Overview');
  const dashFlat = dashRows.map((r) => r.join('|')).join('\n');
  assert.match(dashFlat, /1x Time Tee \(M\)/);
  assert.ok(rt.sheets.Dashboard._formatting.backgrounds);
  assert.ok(rt.sheets.Dashboard._formatting.numberFormats);

  // Lock contention returns REJECTED (BUSY)
  rt.setLockBusy(true);
  const busyRes = rt.vm.adminExecuteAction({ action: 'publish_changes', actor: 'President' });
  rt.setLockBusy(false);
  assert.equal(busyRes.ok, false);
  assert.equal(busyRes.code, 'BUSY');

  // Zero external I/O inside ScriptLock
  assert.equal(rt.stats.driveReadsInsideLock, 0);
  assert.equal(rt.stats.driveWritesInsideLock, 0);
  assert.equal(rt.stats.mailSendsInsideLock, 0);
  assert.equal(rt.stats.urlFetchInsideLock, 0);

  // Strict doPost isolation: none of the admin or hardening operations are exposed on doPost
  const forbiddenOps = [
    'adminExecuteAction', 'adminGetWorkspaceState', 'adminPollCommandResult',
    'setupAdminWorkbookLayout_', 'refreshDashboard_', 'runDailyBackup_',
    'runRetentionCleanup_', 'sendDailyDigest_', 'rotateServerSecret_', 'installTriggers_',
    'applySheetValidationsMenu', 'applySheetValidations_'
  ];
  for (const op of forbiddenOps) {
    const r = rt.callPost({ op });
    assert.equal(r.ok, false);
    assert.equal(r.error.code, 'UNKNOWN_OP');
  }
});

test('Dashboard Overview: urgency sorting, KPI card fills, open Health alerts strip, and batched write count', () => {
  const rt = createPhase1Runtime({ activeUserEmail: 'club-owner@example.com', ownerEmail: 'club-owner@example.com' });
  seedStandardShop(rt, { teeStock: 10, bagStock: 10 });

  // Create 4 orders in different states/ages:
  // 1) Awaiting payment (oldest)
  const { order: ordPending } = createOrder(rt, 'req-ov-pend', { name: 'Pending Buyer', email: 'p@example.com', whatsapp: '012-1000001' });
  // 2) Ready for pickup (paid)
  const { order: ordReady } = createOrder(rt, 'req-ov-ready', { name: 'Ready Buyer', email: 'r@example.com', whatsapp: '012-1000002' });
  const ctx0 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.recordPayment_(ctx0, { dest_id: 'D1', bank_reference: 'OV-READY', amount_sen: 4500, allocations: [{ order_id: ordReady.order_id, amount_sen: 4500 }] });
  rt.vm.confirmPayment_(ctx0, { order_id: ordReady.order_id, actor: 'Treasurer' });

  // 3) Awaiting verification (within 2d)
  const { order: ordVerify, token: tokVerify } = createOrder(rt, 'req-ov-ver', { name: 'Verify Buyer', email: 'v@example.com', whatsapp: '012-1000003' });
  rt.callPost({ op: 'order.uploadReceipt', order_id: ordVerify.order_id, token: tokVerify, mime_type: 'image/png', file_base64: PNG_B64 });

  // 4) Needs attention (flagged with cancel_requested)
  const { order: ordFlag, token: tokFlag } = createOrder(rt, 'req-ov-flag', { name: '=SUM(1,2)', email: 'f@example.com', whatsapp: '012-1000004' });
  rt.callPost({ op: 'order.uploadReceipt', order_id: ordFlag.order_id, token: tokFlag, mime_type: 'image/png', file_base64: PNG_B64 });
  rt.callPost({ op: 'order.requestCancel', order_id: ordFlag.order_id, token: tokFlag });

  // Open a Health alert
  rt.vm.upsertHealth_(ctx0, 'test_alert_1', 'worker', 'high', 'Triggers', 'Simulated alert');

  const setValuesBefore = rt.stats.setValuesCalls;
  const dashRes = rt.vm.refreshDashboard_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(dashRes.ok, true);
  assert.equal(rt.stats.setValuesCalls - setValuesBefore, 1, 'Dashboard refresh must use a single batched setValues call');

  const rows = rt.sheets.Dashboard._rawRows;
  // Find table header row and assert urgency order: Needs Attention -> Awaiting Verification -> Ready for Pickup -> Awaiting Payment
  const headerIdx = rows.findIndex((r) => r[0] === 'Order ID' && r[1] === 'Status');
  assert.ok(headerIdx >= 8);
  assert.equal(rows[headerIdx + 1][0], ordFlag.order_id);
  assert.equal(rows[headerIdx + 1][2], "'=SUM(1,2)");
  assert.equal(rows[headerIdx + 2][0], ordVerify.order_id);
  assert.equal(rows[headerIdx + 3][0], ordReady.order_id);
  assert.equal(rows[headerIdx + 4][0], ordPending.order_id);

  // Open Health alert is surfaced in the Alerts strip
  const flat = rows.map((r) => r.join('|')).join('\n');
  assert.match(flat, /HEALTH ALERT \[HIGH\]\|test_alert_1\|Triggers\|Simulated alert/);
});

test('AdminUi: record_and_confirm_payment compound action (Owner + Editor) and public setupAllTriggers() wrapper', () => {
  const rt = createPhase1Runtime({
    activeUserEmail: 'club-owner@example.com',
    ownerEmail: 'club-owner@example.com',
    enforceProtections: true
  });
  seedStandardShop(rt, { teeStock: 10 });
  const ctxOwner = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.setupAdminWorkbookLayout_(ctxOwner);
  rt.vm.applySheetProtections_(ctxOwner);

  // 1) Owner: record_and_confirm_payment records bank payment + confirms in one step + sends payment_confirmed outside lock
  const { order: ord1, token: tok1 } = createOrder(rt, 'req-rc-1');
  rt.callPost({ op: 'order.uploadReceipt', order_id: ord1.order_id, token: tok1, mime_type: 'image/png', file_base64: PNG_B64 });

  const missingRef = rt.vm.adminExecuteAction({
    action: 'record_and_confirm_payment',
    order_id: ord1.order_id,
    amount_rm: '45.00',
    actor: 'Treasurer'
  });
  assert.equal(missingRef.ok, false);
  assert.equal(missingRef.code, 'INVALID_INPUT');

  const rcOwner = rt.vm.adminExecuteAction({
    action: 'record_and_confirm_payment',
    order_id: ord1.order_id,
    bank_reference: 'RC-OWNER-1',
    amount_rm: '45.00',
    actor: 'Treasurer'
  });
  assert.equal(rcOwner.ok, true);
  assert.equal(rcOwner.status, 'APPLIED');
  assert.ok(rcOwner.order && rcOwner.order.display_state === 'ready_for_pickup');
  assert.ok(rcOwner.counts && rcOwner.shop);
  assert.equal(rt.stats.mailSendsInsideLock, 0);
  const got1 = rt.callPost({ op: 'order.get', order_id: ord1.order_id, token: tok1 });
  assert.equal(got1.data.order.display_state, 'ready_for_pickup');
  assert.equal(rt.getSentEmails().length, 0, 'Queue-only mode must not send email inline during adminExecuteAction');
  assert.ok(rt.dumpTable('EmailLog').some((m) => m.order_id === ord1.order_id && m.type === 'payment_confirmed' && m.status === 'queued'));
  rt.vm.processEmailQueue_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.ok(rt.getSentEmails().some((m) => m.subject.includes(ord1.order_id) && m.subject.includes('Payment Confirmed')));

  // 2) Non-owner Editor: record_and_confirm_payment queues both rows safely under enforced protections
  const { order: ord2, token: tok2 } = createOrder(rt, 'req-rc-2', { email: 'ed2@example.com', whatsapp: '012-5556677' });
  rt.callPost({ op: 'order.uploadReceipt', order_id: ord2.order_id, token: tok2, mime_type: 'image/png', file_base64: PNG_B64 });
  rt.setActiveUserEmail('treasurer@example.com');
  const rcEditor = rt.vm.adminExecuteAction({
    action: 'record_and_confirm_payment',
    order_id: ord2.order_id,
    bank_reference: 'RC-ED-2',
    amount_rm: '45.00',
    actor: 'Editor Treas'
  });
  assert.equal(rcEditor.ok, true);
  assert.equal(rcEditor.queued, true);
  assert.equal(rcEditor.status, 'QUEUED');

  rt.setActiveUserEmail('club-owner@example.com');
  const sw = rt.vm.triggerSweepAndReconcile();
  assert.equal(sw.ok, true);
  const got2 = rt.callPost({ op: 'order.get', order_id: ord2.order_id, token: tok2 });
  assert.equal(got2.data.order.display_state, 'ready_for_pickup');

  // 3) Public setupAllTriggers() installs all 6 triggers and is NOT exposed on doPost
  const trigRes = rt.vm.setupAllTriggers();
  assert.equal(trigRes.ok, true);
  assert.equal(rt.getTriggers().length, 6);
  const forbidden = rt.callPost({ op: 'setupAllTriggers' });
  assert.equal(forbidden.ok, false);
  assert.equal(forbidden.error.code, 'UNKNOWN_OP');

  // 4) Audit Remediation: partial-commit reporting, non-owner companion polling (duplicate ref + partial), and pre-validation
  // a) Partial-commit: Owner submits RM 10.00 against RM 45.00 order -> PaymentEntries applies, confirm_payment rejects, clear PARTIAL message
  const { order: ordPart, token: tokPart } = createOrder(rt, 'req-rc-part', { email: 'part@example.com', whatsapp: '012-7770001' });
  rt.callPost({ op: 'order.uploadReceipt', order_id: ordPart.order_id, token: tokPart, mime_type: 'image/png', file_base64: PNG_B64 });
  const partOwner = rt.vm.adminExecuteAction({
    action: 'record_and_confirm_payment',
    order_id: ordPart.order_id,
    bank_reference: 'RC-PART-1',
    amount_rm: '10.00',
    actor: 'Treasurer'
  });
  assert.equal(partOwner.ok, false);
  assert.equal(partOwner.payment_applied, true);
  assert.ok(partOwner.order && partOwner.order.gross_paid_sen === 1000);
  assert.match(partOwner.message, /PARTIAL — Payment was recorded in PaymentEntries, but Confirm Payment was rejected/);

  // b) Non-owner Editor duplicate bank_reference surfaces PaymentEntries root-cause via companion poll
  const { order: ordDup, token: tokDup } = createOrder(rt, 'req-rc-dup', { email: 'dup@example.com', whatsapp: '012-7770002' });
  rt.callPost({ op: 'order.uploadReceipt', order_id: ordDup.order_id, token: tokDup, mime_type: 'image/png', file_base64: PNG_B64 });
  rt.setActiveUserEmail('treasurer@example.com');
  const dupEd = rt.vm.adminExecuteAction({
    action: 'record_and_confirm_payment',
    order_id: ordDup.order_id,
    bank_reference: 'RC-OWNER-1',
    amount_rm: '45.00',
    actor: 'Editor Treas'
  });
  assert.equal(dupEd.queued, true);
  assert.ok(dupEd.companion && dupEd.companion.tab === 'PaymentEntries');

  rt.setActiveUserEmail('club-owner@example.com');
  rt.vm.triggerSweepAndReconcile();
  rt.setActiveUserEmail('treasurer@example.com');
  const dupPoll = rt.vm.adminPollCommandResult(dupEd.tab, dupEd.row_id, dupEd.payload_hash, dupEd.row_index, dupEd.companion);
  assert.equal(dupPoll.done, true);
  assert.equal(dupPoll.ok, false);
  assert.match(dupPoll.message, /DUPLICATE_BANK_REFERENCE/);

  // c) Pre-validation rejects record_and_confirm_payment on a collected order without writing PaymentEntries
  rt.setActiveUserEmail('club-owner@example.com');
  rt.vm.markCollected_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), {
    order_id: ord1.order_id,
    pickup_code: ord1.pickup_code,
    actor: 'Booth'
  });
  const payCountBefore = rt.dumpTable('PaymentEntries').length;
  const colTry = rt.vm.adminExecuteAction({
    action: 'record_and_confirm_payment',
    order_id: ord1.order_id,
    bank_reference: 'RC-AFTER-COL',
    amount_rm: '45.00',
    actor: 'Treasurer'
  });
  assert.equal(colTry.ok, false);
  assert.equal(rt.dumpTable('PaymentEntries').length, payCountBefore);

  // 5) Audit Remediation: buildAdminActionUpdate_ runs AT MOST ONCE per completed action/poll (zero 2x/3x redundant reads)
  let updateCalls = 0;
  const origBuildUpdate = rt.vm.buildAdminActionUpdate_;
  rt.vm.buildAdminActionUpdate_ = (ctxArg, orderIdArg) => {
    updateCalls++;
    return origBuildUpdate(ctxArg, orderIdArg);
  };
  try {
    const { order: ordSingle, token: tokSingle } = createOrder(rt, 'req-once-1', { email: 'once1@example.com', whatsapp: '012-8880001' });
    rt.callPost({ op: 'order.uploadReceipt', order_id: ordSingle.order_id, token: tokSingle, mime_type: 'image/png', file_base64: PNG_B64 });

    // a) Single owner action -> 1 call
    updateCalls = 0;
    const singleAct = rt.vm.adminExecuteAction({ action: 'mark_reviewed', order_id: ordSingle.order_id, note: 'ok', actor: 'Treasurer' });
    assert.equal(singleAct.ok, true);
    assert.equal(updateCalls, 1, 'Single owner adminExecuteAction must call buildAdminActionUpdate_ exactly once');

    // b) Compound owner action -> 1 call
    updateCalls = 0;
    const compAct = rt.vm.adminExecuteAction({
      action: 'record_and_confirm_payment',
      order_id: ordSingle.order_id,
      bank_reference: 'ONCE-COMP-1',
      amount_rm: '45.00',
      actor: 'Treasurer'
    });
    assert.equal(compAct.ok, true);
    assert.equal(updateCalls, 1, 'Compound owner record_and_confirm_payment must call buildAdminActionUpdate_ exactly once');

    // c) Non-owner Editor companion poll -> 1 call
    const { order: ordEd, token: tokEd } = createOrder(rt, 'req-once-2', { email: 'once2@example.com', whatsapp: '012-8880002' });
    rt.callPost({ op: 'order.uploadReceipt', order_id: ordEd.order_id, token: tokEd, mime_type: 'image/png', file_base64: PNG_B64 });
    rt.setActiveUserEmail('treasurer@example.com');
    const edQueue = rt.vm.adminExecuteAction({
      action: 'record_and_confirm_payment',
      order_id: ordEd.order_id,
      bank_reference: 'ONCE-ED-1',
      amount_rm: '45.00',
      actor: 'Editor Treas'
    });
    assert.equal(edQueue.queued, true);
    rt.setActiveUserEmail('club-owner@example.com');
    rt.vm.triggerSweepAndReconcile();
    rt.setActiveUserEmail('treasurer@example.com');
    updateCalls = 0;
    const edPoll = rt.vm.adminPollCommandResult(edQueue.tab, edQueue.row_id, edQueue.payload_hash, edQueue.row_index, edQueue.companion);
    assert.equal(edPoll.done, true);
    assert.equal(edPoll.ok, true);
    assert.ok(edPoll.order && edPoll.order.display_state === 'ready_for_pickup');
    assert.equal(updateCalls, 1, 'Non-owner companion adminPollCommandResult must call buildAdminActionUpdate_ exactly once');
  } finally {
    rt.vm.buildAdminActionUpdate_ = origBuildUpdate;
  }
});

test('AdminUi: assign_slot reassigns pickup slot, clears needs_new_slot, queues slot_changed email, and returns open slots (Owner + Editor)', () => {
  const rt = createPhase1Runtime({
    activeUserEmail: 'club-owner@example.com',
    ownerEmail: 'club-owner@example.com',
    enforceProtections: true
  });
  seedStandardShop(rt, { teeStock: 10 });
  const ctxOwner = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.setupAdminWorkbookLayout_(ctxOwner);
  rt.vm.applySheetProtections_(ctxOwner);

  const { order } = createOrder(rt, 'req-assign-ui-1', { email: 'slotui@example.com', whatsapp: '012-7770001', slot_id: 'S1' });
  rt.vm.recordPayment_(ctxOwner, { dest_id: 'D1', bank_reference: 'ASSIGN-UI-1', amount_sen: 4500, allocations: [{ order_id: order.order_id, amount_sen: 4500 }] });
  rt.vm.confirmPayment_(ctxOwner, { order_id: order.order_id, actor: 'Treasurer' });

  // Material slot edit on S1 sets needs_new_slot on the order
  rt.vm.updateSlot_(ctxOwner, { slot_id: 'S1', location: 'Moved Hall' });

  // 1) Blank slot_id rejected before appending to Actions
  const actionsBefore = rt.dumpTable('Actions').length;
  const blankRes = rt.vm.adminExecuteAction({ action: 'assign_slot', order_id: order.order_id, slot_id: '', actor: 'President' });
  assert.equal(blankRes.ok, false);
  assert.equal(blankRes.code, 'INVALID_INPUT');
  assert.equal(rt.dumpTable('Actions').length, actionsBefore);

  // 2) Owner assigns S2 -> applied in-place, needs_new_slot cleared, slot_changed queued (not sent inline)
  const emailCountBefore = rt.dumpTable('EmailLog').filter((e) => e.order_id === order.order_id && e.type === 'slot_changed').length;
  const ownerRes = rt.vm.adminExecuteAction({
    action: 'assign_slot',
    order_id: order.order_id,
    slot_id: 'S2',
    reason: 'Buyer requested S2',
    actor: 'President'
  });
  assert.equal(ownerRes.ok, true, JSON.stringify(ownerRes));
  assert.equal(ownerRes.queued, false);
  assert.ok(ownerRes.order && ownerRes.order.slot_id === 'S2');
  assert.equal(ownerRes.order.display_state, 'ready_for_pickup');
  assert.equal(ownerRes.order.flags.includes('needs_new_slot'), false);
  assert.ok(Array.isArray(ownerRes.slots) && ownerRes.slots.some((s) => s.slot_id === 'S2'));
  assert.ok(ownerRes.counts && ownerRes.shop);

  const afterOwnerEmails = rt.dumpTable('EmailLog').filter((e) => e.order_id === order.order_id && e.type === 'slot_changed');
  assert.equal(afterOwnerEmails.length, emailCountBefore + 1);
  assert.equal(afterOwnerEmails[afterOwnerEmails.length - 1].status, 'queued');
  assert.equal(rt.stats.mailSendsInsideLock, 0);
  assert.equal(rt.getSentEmails().length, 0);

  // 3) Non-owner Editor queues assign_slot back to S1, owner sweeps, Editor polls -> in-place update + slot_changed queued
  rt.setActiveUserEmail('treasurer@example.com');
  const edRes = rt.vm.adminExecuteAction({
    action: 'assign_slot',
    order_id: order.order_id,
    slot_id: 'S1',
    actor: 'Committee'
  });
  assert.equal(edRes.ok, true);
  assert.equal(edRes.queued, true);
  assert.equal(edRes.tab, 'Actions');

  rt.setActiveUserEmail('club-owner@example.com');
  rt.vm.sweepCommands_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));

  rt.setActiveUserEmail('treasurer@example.com');
  const polled = rt.vm.adminPollCommandResult(edRes.tab, edRes.row_id, edRes.payload_hash, edRes.row_index);
  assert.equal(polled.done, true);
  assert.equal(polled.ok, true);
  assert.ok(polled.order && polled.order.slot_id === 'S1');
  assert.ok(Array.isArray(polled.slots) && polled.slots.some((s) => s.slot_id === 'S1'));

  const afterEdEmails = rt.dumpTable('EmailLog').filter((e) => e.order_id === order.order_id && e.type === 'slot_changed');
  assert.equal(afterEdEmails.length, emailCountBefore + 2);
});

test('Audit M1, M4, M5: Closed-slot placeholder in AdminSidebar.html, assignSlot_ & workspace slot hardening, and plain-text command formatting', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../apps-script/AdminSidebar.html'), 'utf8');
  assert.match(html, /-- Select a new open slot --/);
  assert.match(html, /!hasCurrentSlot/);

  const rt = createPhase1Runtime({
    activeUserEmail: 'club-owner@example.com',
    ownerEmail: 'club-owner@example.com',
    enforceProtections: true
  });
  seedStandardShop(rt, { teeStock: 10 });
  const ctxOwner = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.setupAdminWorkbookLayout_(ctxOwner);
  rt.vm.applySheetProtections_(ctxOwner);

  // Add a past-end open slot S_PAST (date 2026-12-01, while nowMs is 2026-12-02T08:00Z)
  rt.seedRows('Slots', [{
    slot_id: 'S_PAST', date: '2026-12-01', start: '10:00', end: '12:00',
    location: 'Old Hall', capacity_orders: 10,
    booking_cutoff: '2026-11-30T18:00:00.000Z', status: 'open', version: 1
  }]);

  const ws = rt.vm.adminGetWorkspaceState({ queue: 'all' });
  assert.equal(ws.data.slots.some((s) => s.slot_id === 'S_PAST'), false, 'Past-end open slot must be excluded from workspace slots');
  const upd = rt.vm.buildAdminActionUpdate_(ctxOwner, '');
  assert.equal(upd.slots.some((s) => s.slot_id === 'S_PAST'), false, 'Past-end open slot must be excluded from action update slots');

  // M4: assignSlot_ rejects past-end slot, no-op reassignment, and collected/cancelled/expired orders
  const { order: ordActive } = createOrder(rt, 'req-m4-1', { email: 'm4a@example.com', whatsapp: '012-1010101', slot_id: 'S1' });
  const pastRes = rt.vm.assignSlot_(ctxOwner, { order_id: ordActive.order_id, slot_id: 'S_PAST', actor: 'Admin' });
  assert.equal(pastRes.ok, false);
  assert.equal(pastRes.error.code, 'SLOT_INVALID');

  const emailsBeforeNoop = rt.dumpTable('EmailLog').filter((e) => e.order_id === ordActive.order_id && e.type === 'slot_changed').length;
  const noopRes = rt.vm.assignSlot_(ctxOwner, { order_id: ordActive.order_id, slot_id: 'S1', actor: 'Admin' });
  assert.equal(noopRes.ok, false);
  assert.equal(noopRes.error.code, 'INVALID_INPUT');
  assert.equal(rt.dumpTable('EmailLog').filter((e) => e.order_id === ordActive.order_id && e.type === 'slot_changed').length, emailsBeforeNoop);

  // Confirming same slot when needs_new_slot is set IS allowed
  rt.vm.updateSlot_(ctxOwner, { slot_id: 'S1', location: 'Updated Hall' });
  const confirmSame = rt.vm.assignSlot_(ctxOwner, { order_id: ordActive.order_id, slot_id: 'S1', actor: 'Admin' });
  assert.equal(confirmSame.ok, true);

  // Cancelled, expired, and collected orders are rejected by assignSlot_
  const { order: ordCan } = createOrder(rt, 'req-m4-can', { email: 'm4can@example.com', whatsapp: '012-1010102' });
  rt.vm.committeeCancel_(ctxOwner, { order_id: ordCan.order_id, reason: 'test', actor: 'Admin' });
  assert.equal(rt.vm.assignSlot_(ctxOwner, { order_id: ordCan.order_id, slot_id: 'S2' }).error.code, 'INVALID_STATE');

  const { order: ordCol } = createOrder(rt, 'req-m4-col', { email: 'm4col@example.com', whatsapp: '012-1010103' });
  rt.vm.recordPayment_(ctxOwner, { dest_id: 'D1', bank_reference: 'M4-COL-PAY', amount_sen: 4500, allocations: [{ order_id: ordCol.order_id, amount_sen: 4500 }] });
  rt.vm.confirmPayment_(ctxOwner, { order_id: ordCol.order_id, actor: 'Treasurer' });
  rt.vm.markCollected_(ctxOwner, { order_id: ordCol.order_id, pickup_code: ordCol.pickup_code, actor: 'Booth' });
  assert.equal(rt.vm.assignSlot_(ctxOwner, { order_id: ordCol.order_id, slot_id: 'S2' }).error.code, 'INVALID_STATE');

  const { order: ordExp } = createOrder(rt, 'req-m4-exp', { email: 'm4exp@example.com', whatsapp: '012-1010104' });
  rt.advanceMs(49 * 3600000);
  const ctxLate = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  assert.equal(rt.vm.assignSlot_(ctxLate, { order_id: ordExp.order_id, slot_id: 'S2' }).error.code, 'INVALID_STATE');

  // M5: Non-owner Editor command row formats text/ID columns as '@' plain text
  rt.setActiveUserEmail('treasurer@example.com');
  const qHand = rt.vm.adminExecuteAction({
    action: 'mark_collected',
    order_id: ordActive.order_id,
    pickup_code: '012345',
    actor: 'Booth Ali'
  });
  assert.equal(qHand.ok, true);
  assert.equal(qHand.queued, true);
  const handFmts = rt.sheets.Handover._formatting.cellNumberFormats;
  assert.equal(handFmts[`${qHand.row_index}:4`], '@'); // order_id
  assert.equal(handFmts[`${qHand.row_index}:5`], '@'); // pickup_code

  const qPay = rt.vm.adminExecuteAction({
    action: 'record_payment',
    order_id: ordActive.order_id,
    dest_id: 'D1',
    bank_reference: '000999',
    amount_rm: '45.00',
    reason: '00123',
    actor: 'Treasurer'
  });
  assert.equal(qPay.ok, true);
  const payFmts = rt.sheets.PaymentEntries._formatting.cellNumberFormats;
  assert.equal(payFmts[`${qPay.row_index}:5`], '@');  // bank_reference
  assert.equal(payFmts[`${qPay.row_index}:8`], '@');  // order_id
  assert.equal(payFmts[`${qPay.row_index}:11`], '@'); // reason
});

test('applySheetValidations_ & applySheetValidationsMenu: idempotent dropdowns, FK ranges, plain-text formats, header notes, and owner guard', () => {
  const rt = createPhase1Runtime({
    activeUserEmail: 'club-owner@example.com',
    ownerEmail: 'club-owner@example.com'
  });
  seedStandardShop(rt);

  // Non-owner cannot run applySheetValidationsMenu
  rt.setActiveUserEmail('treasurer@example.com');
  const nonOwner = rt.vm.applySheetValidationsMenu();
  assert.equal(nonOwner.ok, false);
  assert.equal(nonOwner.owner_only, true);

  // Owner runs applySheetValidationsMenu twice -> idempotent counts, alert shown
  rt.setActiveUserEmail('club-owner@example.com');
  const r1 = rt.vm.applySheetValidationsMenu();
  assert.equal(r1.ok, true);
  assert.equal(r1.data.tabs_configured, 11);
  assert.equal(r1.data.validations_applied, 23);
  assert.equal(r1.data.text_formats_applied, 32);
  assert.equal(r1.data.notes_applied, 47);
  assert.ok(rt.getUiAlerts().some((a) => /Applied 23 dropdowns, 32 text formats, and 47 header notes across 11 tabs/.test(a)));

  const r2 = rt.vm.applySheetValidations_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(r2.ok, true);
  assert.deepEqual(Array.from([r2.data.validations_applied, r2.data.text_formats_applied, r2.data.notes_applied]), [23, 32, 47]);
  assert.equal(Object.keys(rt.sheets.Slots._formatting.dataValidations).length, 1);
  assert.equal(Object.keys(rt.sheets.Actions._formatting.dataValidations).length, 3);

  // Verify strict list dropdowns
  const slotsStatusDv = rt.sheets.Slots._formatting.dataValidations['2:8:999:1'];
  assert.equal(slotsStatusDv.type, 'VALUE_IN_LIST');
  assert.deepEqual(Array.from(slotsStatusDv.values), ['open', 'cancelled']);
  assert.equal(slotsStatusDv.showDropdown, true);
  assert.equal(slotsStatusDv.allowInvalid, false);

  const actionsActDv = rt.sheets.Actions._formatting.dataValidations['2:4:999:1'];
  assert.equal(actionsActDv.type, 'VALUE_IN_LIST');
  assert.equal(actionsActDv.allowInvalid, false);
  assert.ok(actionsActDv.values.includes('confirm_payment'));
  assert.ok(actionsActDv.values.includes('publish_changes'));
  assert.ok(actionsActDv.values.includes('assign_slot'));

  for (const cmdTab of ['PaymentEntries', 'AdjustmentRequests', 'Handover', 'Actions']) {
    const subDv = rt.sheets[cmdTab]._formatting.dataValidations['2:2:999:1'];
    assert.equal(subDv.type, 'VALUE_IN_LIST');
    assert.deepEqual(Array.from(subDv.values), ['SUBMIT']);
    assert.equal(subDv.allowInvalid, false);
  }

  const payTypeDv = rt.sheets.PaymentEntries._formatting.dataValidations['2:10:999:1'];
  assert.deepEqual(Array.from(payTypeDv.values), ['payment', 'refund']);
  assert.equal(payTypeDv.allowInvalid, false);

  const photosStatusDv = rt.sheets.Photos._formatting.dataValidations['2:9:999:1'];
  assert.deepEqual(Array.from(photosStatusDv.values), ['staged', 'approved', 'published', 'failed', 'removed']);
  assert.equal(photosStatusDv.allowInvalid, false);

  // Verify FK range dropdowns
  const merchColDv = rt.sheets.Merch._formatting.dataValidations['2:3:999:1'];
  assert.equal(merchColDv.type, 'VALUE_IN_RANGE');
  assert.equal(merchColDv.targetRange.sheet, 'Collections');
  assert.equal(merchColDv.targetRange.col, 1);
  assert.equal(merchColDv.targetRange.row, 2);
  assert.equal(merchColDv.allowInvalid, false);

  const merchSgDv = rt.sheets.Merch._formatting.dataValidations['2:11:999:1'];
  assert.equal(merchSgDv.type, 'VALUE_IN_RANGE');
  assert.equal(merchSgDv.targetRange.sheet, 'SizeGuides');
  assert.equal(merchSgDv.allowInvalid, true);

  const handOrdDv = rt.sheets.Handover._formatting.dataValidations['2:4:999:1'];
  assert.equal(handOrdDv.type, 'VALUE_IN_RANGE');
  assert.equal(handOrdDv.targetRange.sheet, 'Orders');
  assert.equal(handOrdDv.allowInvalid, false);

  const adjSkuDv = rt.sheets.AdjustmentRequests._formatting.dataValidations['2:4:999:1'];
  assert.equal(adjSkuDv.type, 'VALUE_IN_RANGE');
  assert.equal(adjSkuDv.targetRange.sheet, 'Merch');
  assert.equal(adjSkuDv.allowInvalid, false);

  // Verify plain-text '@' formats on Slots date/start/end/cutoff & Handover.pickup_code
  assert.equal(rt.sheets.Slots._formatting.cellNumberFormats['2:2'], '@');
  assert.equal(rt.sheets.Slots._formatting.cellNumberFormats['2:3'], '@');
  assert.equal(rt.sheets.Slots._formatting.cellNumberFormats['2:4'], '@');
  assert.equal(rt.sheets.Slots._formatting.cellNumberFormats['2:7'], '@');
  assert.equal(rt.sheets.Handover._formatting.cellNumberFormats['2:5'], '@');

  // Verify Row-1 header notes
  assert.match(rt.sheets.Slots._formatting.notes['1:2'], /YYYY-MM-DD/);
  assert.match(rt.sheets.Slots._formatting.notes['1:3'], /HH:MM/);
  assert.match(rt.sheets.Slots._formatting.notes['1:7'], /YYYY-MM-DDTHH:MM:SS\+08:00/);
  assert.match(rt.sheets.Handover._formatting.notes['1:5'], /6-digit pickup code/);
});
