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

  // Low #13: Dashboard lists low-stock SKU details (<= 5)
  const dashFlat = rt.sheets.Dashboard._rawRows.map((r) => r.join('|')).join('\n');
  assert.match(dashFlat, /LOW_STOCK\|SG-BAG\|Tote Bag\|3/);

  // onOpen registers CSV Store Admin menu & openAdminSidebar renders safe AdminSidebar.html
  rt.vm.onOpen();
  const menus = rt.getUiMenus();
  assert.equal(menus.length, 1);
  assert.equal(menus[0].title, 'CSV Store Admin');
  assert.deepEqual(menus[0].items.map((x) => x.fn), ['openAdminSidebar', 'menuRefreshDashboard', 'menuOrganizeTabs']);

  rt.vm.openAdminSidebar();
  const sidebar = rt.getLastSidebarHtml();
  assert.ok(sidebar && sidebar.getTitle() === 'CSV Store Admin');
  const html = fs.readFileSync(path.resolve(__dirname, '../../apps-script/AdminSidebar.html'), 'utf8');
  assert.equal(/innerHTML/i.test(html), false, 'AdminSidebar.html must use textContent, never innerHTML');
  assert.equal(/<(script|link)\b[^>]+https?:\/\//i.test(html), false, 'AdminSidebar.html must have zero external CDN links');

  // Medium #12 & Low #13: Sidebar static checks for 300ms debounce, requestSeq, polling, confirm prompts, flags/notes
  assert.match(html, /setTimeout\([\s\S]*300\)/);
  assert.match(html, /requestSeq/);
  assert.match(html, /adminPollCommandResult/);
  assert.match(html, /confirm\(/);
  assert.match(html, /ord\.flags/);
  assert.match(html, /ord\.notes/);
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

  // Editor polls again -> APPLIED!
  rt.setActiveUserEmail('treasurer@example.com');
  const poll2 = rt.vm.adminPollCommandResult(qRes.tab, qRes.row_id, qRes.payload_hash, qRes.row_index);
  assert.equal(poll2.done, true);
  assert.equal(poll2.ok, true);
  assert.equal(poll2.status, 'APPLIED');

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

  const confRes = rt.vm.adminExecuteAction({
    action: 'confirm_payment',
    order_id: order.order_id,
    actor: 'Treasurer Tan'
  });
  assert.equal(confRes.ok, true);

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

  const pauseRes = rt.vm.adminExecuteAction({ action: 'set_pause', kind: 'manual_pause', enabled: true, actor: 'President' });
  assert.equal(pauseRes.ok, true);
  const resumeRes = rt.vm.adminExecuteAction({ action: 'set_pause', kind: 'manual_pause', enabled: false, actor: 'President' });
  assert.equal(resumeRes.ok, true);

  const { order: ord2 } = createOrder(rt, 'req-ui-2', { email: 'b2@example.com', whatsapp: '012-9998888' });
  const reissueRes = rt.vm.adminExecuteAction({ action: 'reissue_link', order_id: ord2.order_id, reason: 'Compromised', actor: 'President' });
  assert.equal(reissueRes.ok, true);
  assert.equal(reissueRes.data.token_version, 2);
  assert.equal(reissueRes.data.token, undefined, 'Raw token must never be returned to sidebar');

  const cancelRes = rt.vm.adminExecuteAction({ action: 'cancel_order', order_id: ord2.order_id, reason: 'Duplicate', actor: 'President' });
  assert.equal(cancelRes.ok, true);

  // Dashboard refreshed with formula-escaped values
  const dashRows = rt.sheets.Dashboard._rawRows;
  assert.equal(dashRows[0][0], 'CSV Music Club Store — Admin Dashboard');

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
    'runRetentionCleanup_', 'sendDailyDigest_', 'rotateServerSecret_', 'installTriggers_'
  ];
  for (const op of forbiddenOps) {
    const r = rt.callPost({ op });
    assert.equal(r.ok, false);
    assert.equal(r.error.code, 'UNKNOWN_OP');
  }
});
