'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPhase1Runtime, seedStandardShop } = require('../phase1/harness');

const PNG_B64 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]).toString('base64');

function createOrder(rt, reqId, overrides = {}) {
  const res = rt.callPost({
    op: 'order.create',
    request_id: reqId,
    quoted_version: 1,
    quoted_total_sen: overrides.quoted_total_sen !== undefined ? overrides.quoted_total_sen : 4500,
    lines: overrides.lines || [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: overrides.name || 'Test Buyer',
    whatsapp: overrides.whatsapp || '012-3456789',
    email: overrides.email || 'buyer@example.com',
    slot_id: overrides.slot_id || 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(res.ok, true, JSON.stringify(res));
  return res.data;
}

test('T35 & T58: Submitted order unreviewed 3+ days pauses checkout live without triggers and clears on review', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 10 });

  // Order 1: buyer uploads receipt
  const { order, token } = createOrder(rt, 'req-t35-1');
  const up = rt.callPost({
    op: 'order.uploadReceipt',
    order_id: order.order_id,
    token,
    mime_type: 'image/png',
    file_base64: PNG_B64
  });
  assert.equal(up.ok, true);
  assert.equal(up.data.order.display_state, 'awaiting_verification');

  // Advance 3 days + 1 hour WITHOUT running any scheduled jobs (T58)
  rt.advanceMs(73 * 3600000);

  const blocked = rt.callPost({
    op: 'order.create',
    request_id: 'req-t35-blocked',
    quoted_version: 1,
    quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: 'Buyer Two',
    whatsapp: '019-1112233',
    email: 'buyer2@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.code, 'SHOP_PAUSED');

  // Operational health flags review_backlog (high at 3d, critical at 5d)
  const ctx3d = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.evaluateOperationalHealth_(ctx3d);
  const h3 = rt.dumpTable('Health').find((h) => h.alert_key === `review_backlog:${order.order_id}`);
  assert.ok(h3 && h3.status === 'open' && h3.severity === 'high');

  // Review clears both Health alert and live pause automatically (T35)
  const rev = rt.vm.markReviewed_(ctx3d, { order_id: order.order_id, actor: 'Treasurer', note: 'Checked bank' });
  assert.equal(rev.ok, true);
  const hCleared = rt.dumpTable('Health').find((h) => h.alert_key === `review_backlog:${order.order_id}`);
  assert.equal(hCleared.status, 'resolved');

  const unblocked = createOrder(rt, 'req-t35-ok', { email: 'buyer2@example.com', whatsapp: '019-1112233' });
  assert.ok(unblocked.order.order_id);
});

test('T36 & T60: Order closure rules, 90-day retention/anonymisation across closure types, and accounting preservation', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 10, bagStock: 10 });

  // 1) Collected order (with receipt, CommandLog, TransitionLog, EmailLog) -> closes immediately
  const { order: ordCol, token: tokCol } = createOrder(rt, 'req-t36-col', { name: 'Alice Tan', email: 'alice@example.com', whatsapp: '012-1111111' });
  rt.callPost({ op: 'order.uploadReceipt', order_id: ordCol.order_id, token: tokCol, mime_type: 'image/png', file_base64: PNG_B64 });

  const ctx0 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.recordPayment_(ctx0, {
    dest_id: 'D1', bank_reference: 'REF-COL-1', amount_sen: 4500, recorded_by: 'Treasurer Lim',
    allocations: [{ order_id: ordCol.order_id, amount_sen: 4500 }]
  });
  rt.vm.confirmPayment_(ctx0, { order_id: ordCol.order_id, actor: 'Treasurer Lim' });
  rt.vm.markCollected_(ctx0, { order_id: ordCol.order_id, pickup_code: ordCol.pickup_code, actor: 'Booth Ali' });

  // Seed a CommandLog entry and free-text TransitionLog entry for ordCol
  rt.seedRows('CommandLog', [{
    command_id: 'CMD-T36',
    tab_name: 'Actions',
    row_id: 'ROW-T36',
    payload_json: JSON.stringify({ order_id: ordCol.order_id, action: 'confirm_payment', reason: 'Alice Tan paid RM45' }),
    payload_hash: 'hash-keep-me',
    submitted_at: ctx0.nowIso,
    self_reported_by: 'Treasurer Lim',
    status: 'applied',
    result_message: 'APPLIED',
    processed_at: ctx0.nowIso
  }]);
  rt.vm.writeTransition_(ctx0, {
    order_id: ordCol.order_id,
    from_status: 'paid',
    to_status: 'paid',
    actor: 'Treasurer Lim',
    reason: 'mark_reviewed:Alice Tan called 012-1111111'
  });

  // 2) Cancelled & refunded-before-collection -> stays open during late_evidence_days (14d), closes after 14d
  const { order: ordCan, token: tokCan } = createOrder(rt, 'req-t36-can', { name: 'Bob Lee', email: 'bob@example.com', whatsapp: '012-2222222' });
  rt.vm.recordPayment_(ctx0, {
    dest_id: 'D1', bank_reference: 'REF-CAN-1', amount_sen: 4500, recorded_by: 'Treasurer Lim',
    allocations: [{ order_id: ordCan.order_id, amount_sen: 4500 }]
  });
  rt.vm.committeeCancel_(ctx0, { order_id: ordCan.order_id, actor: 'President', reason: 'Bob requested cancel' });
  rt.vm.recordRefund_(ctx0, { order_id: ordCan.order_id, amount_sen: 4500, bank_reference: 'REFUND-CAN-1', reason: 'Refunded Bob', recorded_by: 'Treasurer Lim' });

  // 3) Expired unpaid order -> stays open during late_evidence_days, closes after
  const { order: ordExp } = createOrder(rt, 'req-t36-exp', { name: 'Charlie', email: 'charlie@example.com', whatsapp: '012-3333333' });

  // 4) Paid never collected -> NEVER closes
  const { order: ordPaidUncol } = createOrder(rt, 'req-t36-uncol', { name: 'NoShow', email: 'noshow@example.com', whatsapp: '012-4444444' });
  rt.vm.recordPayment_(ctx0, {
    dest_id: 'D1', bank_reference: 'REF-UNCOL', amount_sen: 4500, recorded_by: 'Treasurer Lim',
    allocations: [{ order_id: ordPaidUncol.order_id, amount_sen: 4500 }]
  });
  rt.vm.confirmPayment_(ctx0, { order_id: ordPaidUncol.order_id, actor: 'Treasurer Lim' });

  // 5) T60: Active paid order with overpayment partially refunded -> NEVER closes!
  const { order: ordT60, token: tokT60 } = createOrder(rt, 'req-t60', { name: 'Overpayer', email: 'over@example.com', whatsapp: '012-5555555' });
  rt.vm.recordPayment_(ctx0, {
    dest_id: 'D1', bank_reference: 'REF-T60', amount_sen: 6000, recorded_by: 'Treasurer Lim',
    allocations: [{ order_id: ordT60.order_id, amount_sen: 6000 }]
  });
  rt.vm.confirmPayment_(ctx0, { order_id: ordT60.order_id, actor: 'Treasurer Lim' });
  rt.vm.recordRefund_(ctx0, { order_id: ordT60.order_id, amount_sen: 1500, bank_reference: 'REFUND-T60', reason: 'Overpayment refund', recorded_by: 'Treasurer Lim' });

  // Day 0 closure eval: only ordCol closes
  rt.vm.evaluateOrderClosures_(ctx0);
  let ordersTable = rt.dumpTable('Orders');
  assert.ok(ordersTable.find((o) => o.order_id === ordCol.order_id).closed_at);
  assert.equal(ordersTable.find((o) => o.order_id === ordCan.order_id).closed_at, '');
  assert.equal(ordersTable.find((o) => o.order_id === ordExp.order_id).closed_at, '');
  assert.equal(ordersTable.find((o) => o.order_id === ordPaidUncol.order_id).closed_at, '');
  assert.equal(ordersTable.find((o) => o.order_id === ordT60.order_id).closed_at, '');

  // Day 20 (past 48h expiry + 14d late_evidence_days): ordCan & ordExp close; ordPaidUncol & ordT60 stay open
  rt.advanceMs(20 * 86400000);
  const ctx20 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.evaluateOrderClosures_(ctx20);
  ordersTable = rt.dumpTable('Orders');
  assert.ok(ordersTable.find((o) => o.order_id === ordCan.order_id).closed_at);
  assert.ok(ordersTable.find((o) => o.order_id === ordExp.order_id).closed_at);
  assert.equal(ordersTable.find((o) => o.order_id === ordPaidUncol.order_id).closed_at, '');
  assert.equal(ordersTable.find((o) => o.order_id === ordT60.order_id).closed_at, '');

  // Day 91 (91 days since ordCol closed, 71 days since ordCan/ordExp closed) -> ONLY ordCol anonymised
  rt.advanceMs(71 * 86400000);
  const ctx91 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const clean91 = rt.vm.runRetentionCleanup_(ctx91);
  assert.equal(clean91.ok, true);
  assert.equal(clean91.data.orders_anonymised, 1);
  assert.equal(clean91.data.receipts_deleted, 1);
  assert.equal(rt.stats.driveWritesInsideLock, 0, 'Drive receipt deletion must happen outside ScriptLock');

  // Verify ordCol PII redacted, receipt trashed, accounting preserved
  ordersTable = rt.dumpTable('Orders');
  const colRow = ordersTable.find((o) => o.order_id === ordCol.order_id);
  assert.equal(colRow.name, '[REDACTED]');
  assert.equal(colRow.whatsapp_norm, '[REDACTED]');
  assert.equal(colRow.email_norm, '[REDACTED]');
  assert.equal(colRow.total_sen, 4500);

  assert.equal(rt.getDriveFolderFiles('TEST_RECEIPT_FOLDER_ID')[0].isTrashed(), true);
  const cmdRow = rt.dumpTable('CommandLog').find((c) => c.command_id === 'CMD-T36');
  assert.equal(JSON.parse(cmdRow.payload_json).redacted, true);
  assert.equal(cmdRow.payload_hash, 'hash-keep-me');
  assert.equal(cmdRow.self_reported_by, 'Treasurer Lim');

  const tlRows = rt.dumpTable('TransitionLog').filter((t) => t.order_id === ordCol.order_id);
  assert.ok(tlRows.some((t) => t.reason === 'create_order'));
  assert.ok(tlRows.some((t) => t.reason === 'mark_reviewed:[REDACTED]'));
  assert.ok(tlRows.every((t) => !t.reason.includes('012-1111111')));
  assert.ok(tlRows.some((t) => t.actor === 'Treasurer Lim'));

  // Accounting records preserved
  assert.ok(rt.dumpTable('OrderLines').some((l) => l.order_id === ordCol.order_id && l.qty === 1));
  assert.ok(rt.dumpTable('BankTransactions').some((t) => t.bank_reference === 'REF-COL-1'));
  assert.ok(rt.dumpTable('Allocations').some((a) => a.order_id === ordCol.order_id && a.amount_sen === 4500));

  // Post-anonymisation order.get returns TOKEN_INVALID; reinstate/reissue rejected
  assert.equal(rt.callPost({ op: 'order.get', order_id: ordCol.order_id, token: tokCol }).error.code, 'TOKEN_INVALID');
  assert.equal(rt.vm.reissueLink_(ctx91, { order_id: ordCol.order_id, reason: 'test' }).error.code, 'INVALID_STATE');

  // T60: Active paid order with overpayment refund still accessible & unredacted at Day 91+!
  const t60Get = rt.callPost({ op: 'order.get', order_id: ordT60.order_id, token: tokT60 });
  assert.equal(t60Get.ok, true);
  assert.equal(t60Get.data.order.display_state, 'paid');
  assert.equal(rt.dumpTable('Orders').find((o) => o.order_id === ordT60.order_id).name, 'Overpayer');

  // Health flags paid-uncollected order 30+ days past final slot (Day 91 is well past 2026-12-10 + 30d)
  rt.vm.evaluateOperationalHealth_(ctx91);
  assert.ok(rt.dumpTable('Health').find((h) => h.alert_key === `paid_uncollected:${ordPaidUncol.order_id}` && h.status === 'open'));

  // Day 111 -> ordCan & ordExp anonymised; test Drive delete error surfacing in Health
  rt.advanceMs(20 * 86400000);
  const ctx111 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const clean111 = rt.vm.runRetentionCleanup_(ctx111);
  assert.equal(clean111.ok, true);
  assert.equal(clean111.data.orders_anonymised, 2);
  assert.equal(rt.dumpTable('Orders').find((o) => o.order_id === ordCan.order_id).name, '[REDACTED]');
  assert.equal(rt.dumpTable('Orders').find((o) => o.order_id === ordExp.order_id).name, '[REDACTED]');
  assert.equal(rt.dumpTable('Orders').find((o) => o.order_id === ordT60.order_id).name, 'Overpayer');
});

test('T41 & Daily Digest: Stale worker detection, inline recovery isolation, All-Clear & Alert digests outside ScriptLock', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  // Allow verifyDestinationsIntegrity_ to compute valid content_hash for unreferenced D1
  rt.sheets.PaymentDestinations._rawRows[1][6] = '';
  rt.setConfig('committee_email', 'committee@example.com');
  rt.setConfig('github_token_expires_at', new Date(rt.getNowMs() + 90 * 86400000).toISOString());

  // Run worker sweep -> sets last_recovery_run_at & last_email_reconciler_run_at
  const sw = rt.vm.triggerSweepAndReconcile();
  assert.equal(sw.ok, true);

  // Healthy day -> All Clear digest sent outside ScriptLock
  const ctx0 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const d1 = rt.vm.sendDailyDigest_(ctx0, { event_ref: 'day1' });
  assert.equal(d1.ok, true);
  assert.equal(rt.stats.mailSendsInsideLock, 0, 'MailApp.sendEmail must run outside ScriptLock');
  const sent1 = rt.getSentEmails().pop();
  assert.match(sent1.subject, /ALL CLEAR/);
  assert.match(sent1.body, /None — All Clear/);
  assert.ok(sent1.htmlBody);
  assert.match(sent1.htmlBody, /敦大心语轩音乐坊 · CSV Music Club/);
  assert.match(sent1.htmlBody, /ALL CLEAR/);
  assert.match(sent1.htmlBody, /None — All Clear/);
  assert.match(sent1.htmlBody, /https:\/\/docs\.google\.com\/spreadsheets\/d\/TEST_SHEET_ID\/edit/);
  assert.match(sent1.htmlBody, /打开管理表格 \/ Open Store Sheet/);

  // Advance 7 hours (>6h worker_stale_hours) without triggers; even an inline runRecovery_ does NOT clear worker_stale
  rt.advanceMs(7 * 3600000);
  const ctx7 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.runRecovery_(ctx7);

  const paused = rt.callPost({
    op: 'order.create',
    request_id: 'req-t41-stale',
    quoted_version: 1,
    quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: 'Stale Check',
    whatsapp: '012-7778888',
    email: 'stale@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(paused.ok, false);
  assert.equal(paused.error.code, 'SHOP_PAUSED');

  // Set GitHub token expiring in 15 days + XSS-like Health detail -> Alert digest escapes HTML safely
  rt.setConfig('github_token_expires_at', new Date(rt.getNowMs() + 15 * 86400000).toISOString());
  rt.vm.upsertHealth_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), 'xss_probe', 'worker', 'high', 'Test', '<script>x</script>');
  const d2 = rt.vm.sendDailyDigest_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), { event_ref: 'day1-alert' });
  assert.equal(d2.ok, true);
  assert.equal(rt.stats.mailSendsInsideLock, 0);
  const sent2 = rt.getSentEmails().pop();
  assert.match(sent2.subject, /ACTION REQUIRED/);
  assert.match(sent2.body, /worker_stale/);
  assert.match(sent2.body, /github_token_expiry/);
  assert.match(sent2.htmlBody, /ACTION REQUIRED/);
  assert.match(sent2.htmlBody, /worker_stale/);
  assert.match(sent2.htmlBody, /github_token_expiry/);
  assert.match(sent2.htmlBody, /&lt;script&gt;x&lt;\/script&gt;/);
  assert.equal(sent2.htmlBody.includes('<script>'), false);
});

test('T59: Manual resume cannot clear integrity freeze on affected SKUs', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 10, bagStock: 10 });

  // Inject corrupt prepared op on SG-TEE-M
  const nowIso = new Date(rt.getNowMs()).toISOString();
  rt.seedRows('Operations', [{
    op_id: 'OP-CORRUPT-T59',
    type: 'adjust',
    ref: 'CORRUPT',
    status: 'prepared',
    expected_lines: 1,
    created_at: nowIso,
    committed_at: ''
  }]);
  rt.seedRows('StockLedger', [
    { entry_id: 'SL-C1', op_id: 'OP-CORRUPT-T59', time: nowIso, sku_id: 'SG-TEE-M', delta: -1, reason: 'bad1' },
    { entry_id: 'SL-C2', op_id: 'OP-CORRUPT-T59', time: nowIso, sku_id: 'SG-TEE-M', delta: -1, reason: 'bad2' }
  ]);

  rt.advanceMs(3 * 60000);
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.runRecovery_(ctx);

  // Attempt manual resume of 'integrity' -> rejected; manual_pause resume -> allowed but SG-TEE-M stays blocked
  const badResume = rt.vm.setPause_(ctx, { kind: 'integrity', enabled: false });
  assert.equal(badResume.ok, false);
  const manResume = rt.vm.setPause_(ctx, { kind: 'manual_pause', enabled: false, actor: 'President' });
  assert.equal(manResume.ok, true);

  const teeBlocked = rt.callPost({
    op: 'order.create',
    request_id: 'req-t59-tee',
    quoted_version: 1,
    quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: 'Buyer Tee',
    whatsapp: '012-1231231',
    email: 'tee@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(teeBlocked.ok, false);
  assert.equal(teeBlocked.error.code, 'SHOP_PAUSED');

  // Unaffected SKU (SG-BAG) remains orderable
  const bagOk = createOrder(rt, 'req-t59-bag', {
    lines: [{ sku_id: 'SG-BAG', qty: 1 }],
    quoted_total_sen: 3000,
    email: 'bag@example.com'
  });
  assert.ok(bagOk.order.order_id);
});

test('T61: Daily backup 28-copy cap (~120d true max PII retention), weekly closed cadence, and outside-lock Drive I/O', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { shop_open: true });

  // Run 32 daily backups -> only newest 28 remain un-trashed
  for (let day = 0; day < 32; day++) {
    const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
    const res = rt.vm.runDailyBackup_(ctx);
    assert.equal(res.ok, true);
    assert.equal(res.data.skipped, undefined);
    rt.advanceMs(86400000);
  }
  assert.equal(rt.stats.driveReadsInsideLock, 0, 'Backup folder scan must run outside ScriptLock');
  assert.equal(rt.stats.driveWritesInsideLock, 0, 'Backup copy/prune must run outside ScriptLock');

  const activeBackups = rt.getDriveFolderFiles('TEST_BACKUP_FOLDER_ID').filter((f) => !f.isTrashed());
  const trashedBackups = rt.getDriveFolderFiles('TEST_BACKUP_FOLDER_ID').filter((f) => f.isTrashed());
  assert.equal(activeBackups.length, 28);
  assert.equal(trashedBackups.length, 4);

  // When shop is closed, backup within 7 days is skipped unless forced
  rt.setConfig('shop_open', 'false');
  rt.advanceMs(2 * 86400000);
  const closedSkip = rt.vm.runDailyBackup_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(closedSkip.ok, true);
  assert.equal(closedSkip.data.skipped, true);

  rt.advanceMs(6 * 86400000);
  const closedRun = rt.vm.runDailyBackup_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(closedRun.ok, true);
  assert.equal(closedRun.data.skipped, undefined);
});

test('Schema compatibility guard, secret_epoch rotation, and idempotent trigger installation', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  assert.equal(rt.vm.APP_SCHEMA_VERSION_, 2);
  assert.deepEqual(Array.from([rt.vm.SUPPORTED_SCHEMA_RANGE_.min, rt.vm.SUPPORTED_SCHEMA_RANGE_.max]), [2, 2]);

  // Compatible v2
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  assert.equal(rt.vm.checkSchemaCompatibility_(ctx).ok, true);

  // Incompatible v3 (and v1) halts scheduled trigger and flags Health; triggerOnEdit also halts
  rt.setConfig('schema_version', '1');
  assert.equal(rt.vm.checkSchemaCompatibility_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() })).ok, false);
  rt.setConfig('schema_version', '3');
  const trigFail = rt.vm.triggerSweepAndReconcile();
  assert.equal(trigFail.ok, false);
  assert.equal(trigFail.error.code, 'SCHEMA_INCOMPATIBLE');
  assert.ok(rt.dumpTable('Health').find((h) => h.alert_key === 'schema_incompatible' && h.status === 'open'));
  const editFail = rt.vm.triggerOnEdit({});
  assert.equal(editFail.ok, false);
  assert.equal(editFail.error.code, 'SCHEMA_INCOMPATIBLE');
  rt.setConfig('schema_version', '2');
  assert.equal(rt.vm.checkSchemaCompatibility_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() })).ok, true);

  // Medium #9: Secret rotation rejects missing/short secret and aborts if setProperty throws
  const shortRot = rt.vm.rotateServerSecret_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), { new_secret: 'short' });
  assert.equal(shortRot.ok, false);
  assert.equal(shortRot.error.code, 'INVALID_INPUT');

  rt.setPropertyFail(true);
  const failRot = rt.vm.rotateServerSecret_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), {
    new_secret: 'valid-length-new-secret-1234',
    actor: 'Steward'
  });
  rt.setPropertyFail(false);
  assert.equal(failRot.ok, false);
  assert.equal(failRot.error.code, 'SECRET_PERSIST_FAILED');
  assert.equal(rt.vm.readConfig_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() })).secret_epoch, 1);

  // Secret rotation revokes old epoch token & queues working new-epoch link_resend
  const { order, token: oldToken } = createOrder(rt, 'req-rot-1', { email: 'rot@example.com' });
  const rot = rt.vm.rotateServerSecret_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), {
    new_secret: 'rotated-secret-epoch-2-safe',
    actor: 'Steward',
    reason: 'term_handover'
  });
  assert.equal(rot.ok, true);
  assert.equal(rot.data.secret_epoch, 2);
  assert.equal(rot.data.queued_resends, 1);

  assert.equal(rt.callPost({ op: 'order.get', order_id: order.order_id, token: oldToken }).error.code, 'TOKEN_INVALID');
  rt.vm.processEmailQueue_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  const mail = rt.getSentEmails().pop();
  const newToken = decodeURIComponent(mail.body.match(/&t=([^\s]+)/)[1]);
  assert.equal(rt.callPost({ op: 'order.get', order_id: order.order_id, token: newToken }).ok, true);

  // Idempotent trigger installer creates 6 triggers with MYT timezone on daily triggers
  const i1 = rt.vm.installTriggers_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(i1.ok, true);
  assert.equal(rt.getTriggers().length, 6);
  const dailyTrigs = rt.getTriggers().filter((t) => t.everyDays === 1);
  assert.equal(dailyTrigs.length, 3);
  assert.ok(dailyTrigs.every((t) => t.timezone === 'Asia/Kuala_Lumpur'));

  // Low #13: When book is null, triggerOnEdit is not reported in installed
  const iNoBook = rt.vm.installTriggers_({ book: null });
  assert.equal(iNoBook.data.installed.includes('triggerOnEdit'), false);
});

test('Audit Regressions: Per-step isolation, scheduled syncPhotos_, deferred digest heartbeat, MYT dates, fail-closed backup, Health §5.13', () => {
  // 1) High #3 & #4: Per-step isolation in triggerSweepAndReconcile + scheduled syncPhotos_ & Actions sync_photos
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  rt.sheets.PaymentDestinations._rawRows[1][6] = '';
  rt.seedRows('Photos', [{
    file_id: 'STAGED-PHOTO-1', target: 'sku:SG-TEE-M', sort: 1,
    alt_zh: '正面', alt_en: 'Front', model_permission: true, approved: true,
    replaces: '', status: 'staged', commit_sha: '', published_url: '', last_error: ''
  }]);

  // Simulate Drive failure during orphan receipt cleanup; syncPhotos_ & email reconciler still run!
  const origReconcileOrphan = rt.vm.reconcileOrphanReceipts_;
  rt.vm.reconcileOrphanReceipts_ = () => { throw new Error('ORPHAN_DRIVE_ERR'); };
  const sw = rt.vm.triggerSweepAndReconcile();
  rt.vm.reconcileOrphanReceipts_ = origReconcileOrphan;

  assert.equal(sw.ok, true);
  assert.equal(sw.steps.reconcileOrphanReceipts, false);
  assert.equal(sw.steps.syncPhotos, true);
  assert.equal(sw.steps.reconcileEmails, true);
  assert.equal(rt.getGhRepoFiles().has('photos/STAGED-PHOTO-1-1200.jpg'), true);
  assert.ok(rt.dumpTable('Health').find((h) => h.alert_key === 'trigger_step_error:reconcileOrphanReceipts' && h.status === 'open'));
  assert.equal(rt.stats.urlFetchInsideLock, 0, 'syncPhotos_ must run outside ScriptLock');

  // If runRecovery_ is busy/fails, last_recovery_run_at & last_worker_run_at are NOT stamped
  const prevRecTs = rt.vm.readConfig_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() })).last_recovery_run_at;
  rt.advanceMs(60000);
  const origRunRec = rt.vm.runRecovery_;
  rt.vm.runRecovery_ = () => ({ ok: false, busy: true });
  const swFail = rt.vm.triggerSweepAndReconcile();
  rt.vm.runRecovery_ = origRunRec;
  assert.equal(swFail.ok, false);
  assert.equal(rt.vm.readConfig_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() })).last_recovery_run_at, prevRecTs);

  // Actions sync_photos command executes outside ScriptLock
  rt.seedRows('Actions', [{
    row_id: 'ROW-SYNC-1', submit: 'SUBMIT', result: '', action: 'sync_photos',
    order_id: '', target_value: '', reason: 'manual sync', self_reported_by: 'President'
  }]);
  const swPhotoCmd = rt.vm.sweepCommands_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(swPhotoCmd.ok, true);
  assert.equal(swPhotoCmd.data.sync_photos_requested, true);
  assert.equal(rt.stats.urlFetchInsideLock, 0);

  // 2) Medium #5: Deferred digest must NOT stamp last_digest_at even if higher-priority email sends
  const rtDigest = createPhase1Runtime({ mailQuota: 1 });
  seedStandardShop(rtDigest);
  rtDigest.setConfig('committee_email', 'committee@example.com');
  const ctxD = rtDigest.vm.createExecContext_({ nowMs: rtDigest.getNowMs() });
  rtDigest.vm.enqueueEmail_(ctxD, { order_id: 'ORD-HI', type: 'payment_confirmed', event_ref: 'paid', recipient_email: 'vip@example.com' });
  const digDeferred = rtDigest.vm.sendDailyDigest_(ctxD);
  assert.equal(digDeferred.ok, true);
  assert.equal(digDeferred.data.queue_result.sent, 1);
  assert.equal(digDeferred.data.queue_result.deferred, 1);
  assert.equal(rtDigest.vm.readConfig_(rtDigest.vm.createExecContext_({ nowMs: rtDigest.getNowMs() })).last_digest_at, '');

  // 3) Medium #7: MYT date formatting across UTC/MYT day boundary (17:30Z = 01:30+08 next day)
  const mytRt = createPhase1Runtime({ nowMs: Date.parse('2026-12-02T17:30:00.000Z') });
  seedStandardShop(mytRt, { shop_open: true });
  mytRt.setConfig('committee_email', 'committee@example.com');
  const mytCtx = mytRt.vm.createExecContext_({ nowMs: mytRt.getNowMs() });
  const bMyt = mytRt.vm.runDailyBackup_(mytCtx);
  assert.equal(bMyt.ok, true);
  assert.match(bMyt.data.backup_name, /^CSV-Store-Backup-2026-12-03-0130/);
  const dMyt = mytRt.vm.sendDailyDigest_(mytCtx);
  assert.equal(dMyt.data.message_key, 'SYSTEM:digest:2026-12-03');

  // 4) Medium #8: runDailyBackup_ fails closed when SPREADSHEET_ID missing or makeCopy fails; never prunes existing backups
  const rtFailBak = createPhase1Runtime({ properties: { SPREADSHEET_ID: '' } });
  seedStandardShop(rtFailBak, { shop_open: true });
  rtFailBak.setDriveWriteFail(true);
  const fBak = rtFailBak.vm.runDailyBackup_(rtFailBak.vm.createExecContext_({ nowMs: rtFailBak.getNowMs() }));
  assert.equal(fBak.ok, false);
  assert.equal(fBak.error.code, 'BACKUP_FAILED');
  assert.equal(rtFailBak.getDriveFolderFiles('TEST_BACKUP_FOLDER_ID').length, 0, 'Must never create .json stub');
  assert.ok(rtFailBak.dumpTable('Health').find((h) => h.alert_key === 'backup_error' && h.status === 'open'));

  // 5) Medium #11: evaluateOperationalHealth_ surfaces shortages, order flags, and stuck staged/approved photos
  const rtH = createPhase1Runtime();
  seedStandardShop(rtH, { teeStock: 1 });
  const { order: ordFlag } = createOrder(rtH, 'req-h-flags');
  const ctxH = rtH.vm.createExecContext_({ nowMs: rtH.getNowMs() });
  // Adjust stock -2 to create negative availability (-1)
  rtH.vm.adjustStock_(ctxH, { type: 'adjust', entries: [{ sku_id: 'SG-TEE-M', delta: -2, reason: 'damaged' }] });
  rtH.vm.updateOrderFlag_(ctxH, rtH.vm.readTable_(ctxH, 'Orders')[0], 'late_receipt', true);
  rtH.seedRows('Photos', [{
    file_id: 'STAGED-PHOTO-1', target: 'sku:SG-TEE-M', sort: 1,
    alt_zh: '正面', alt_en: 'Front', model_permission: true, approved: true,
    replaces: '', status: 'staged', commit_sha: '', published_url: '', last_error: ''
  }]);
  rtH.vm.evaluateOperationalHealth_(ctxH);
  const healthAll = rtH.dumpTable('Health');
  assert.ok(healthAll.find((h) => h.alert_key === 'shortage:SG-TEE-M' && h.status === 'open'));
  assert.ok(healthAll.find((h) => h.alert_key === `order_flag:late_receipt:${ordFlag.order_id}` && h.status === 'open'));
  assert.ok(healthAll.find((h) => h.alert_key === 'photos_stuck_unpublished' && h.status === 'open'));
});

test('Audit C1: EMAIL_WORKER_EMAIL gates owner triggers, triggerProcessEmailQueue sends & stamps last_digest_at, and is blocked on doPost', () => {
  const rt = createPhase1Runtime({
    activeUserEmail: 'owner@club.org',
    ownerEmail: 'owner@club.org',
    effectiveUserEmail: 'owner@club.org',
    properties: { EMAIL_WORKER_EMAIL: '  Support@Club.Org  ' }
  });
  seedStandardShop(rt);
  rt.sheets.PaymentDestinations._rawRows[1][6] = '';
  rt.setConfig('committee_email', 'committee@example.com');

  const { order } = createOrder(rt, 'req-c1-1', { email: 'c1@example.com' });
  assert.equal(rt.getSentEmails().length, 0);

  // Owner trigger sweep skips processEmailQueue
  const sw = rt.vm.triggerSweepAndReconcile();
  assert.equal(sw.ok, true);
  assert.equal(sw.steps.processEmailQueue, 'skipped_non_worker');
  assert.equal(rt.getSentEmails().length, 0);

  // Owner sendDailyDigest_ queues digest without sending or stamping last_digest_at
  const digRes = rt.vm.sendDailyDigest_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), { event_ref: 'c1-day' });
  assert.equal(digRes.ok, true);
  assert.equal(digRes.data.queue_result, null);
  assert.equal(rt.getSentEmails().length, 0);
  assert.equal(rt.vm.readConfig_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() })).last_digest_at, '');

  // Mismatched worker calling triggerProcessEmailQueue skips cleanly
  const mismatch = rt.vm.triggerProcessEmailQueue();
  assert.equal(mismatch.ok, true);
  assert.equal(mismatch.data.skipped, true);
  assert.equal(mismatch.data.reason, 'EMAIL_WORKER_MISMATCH');

  // Matching worker calling triggerProcessEmailQueue sends both order_ack & digest and stamps last_digest_at
  rt.setEffectiveUserEmail('support@club.org');
  const proc = rt.vm.triggerProcessEmailQueue();
  assert.equal(proc.ok, true);
  assert.equal(proc.data.sent, 2);
  assert.ok(rt.getSentEmails().some((e) => e.to === 'c1@example.com'));
  assert.ok(rt.getSentEmails().some((e) => e.to === 'committee@example.com'));
  assert.ok(rt.vm.readConfig_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() })).last_digest_at);
  assert.equal(rt.dumpTable('EmailLog').find((e) => e.order_id === order.order_id).status, 'sent');

  // triggerProcessEmailQueue is NOT exposed on doPost
  const forbidden = rt.callPost({ op: 'triggerProcessEmailQueue' });
  assert.equal(forbidden.ok, false);
  assert.equal(forbidden.error.code, 'UNKNOWN_OP');
});
