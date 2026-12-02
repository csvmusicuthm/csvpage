'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPhase1Runtime, seedStandardShop } = require('../phase1/harness');

function createOrder(rt, reqId = 'req-p2-1', overrides = {}) {
  const res = rt.callPost(Object.assign({
    op: 'order.create',
    request_id: reqId,
    quoted_version: 1,
    quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: 'Buyer P2',
    whatsapp: '012-3456789',
    email: 'buyer@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  }, overrides));
  assert.equal(res.ok, true);
  return res.data;
}

const PNG_B64_1 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]).toString('base64');
const PNG_B64_2 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 2]).toString('base64');
const PNG_B64_3 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 3]).toString('base64');
const PNG_B64_4 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 4]).toString('base64');

test('T26 & C3 Error Logging: Drive upload ok, Sheet commit crash -> orphan Drive file cleaned & UploadLog error_stage/error_code logged', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  const { order, token } = createOrder(rt, 'req-t26');

  // Crash right after Drive write before Step 3 Sheet commit
  rt.setCrashHook((p) => { if (p === 'receipt_after_drive_write') throw new Error('CRASH_AFTER_DRIVE'); });
  const crashedUp = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/png', file_base64: PNG_B64_1 });
  assert.equal(crashedUp.ok, false);
  assert.equal(crashedUp.error.code, 'INTERNAL');
  rt.clearCrashHook();

  assert.equal(rt.getDriveFolderFiles().filter((f) => !f.isTrashed()).length, 1);
  assert.equal(rt.dumpTable('UploadLog')[0].status, 'prepared');

  // Reconcile after recovery_age_minutes
  rt.advanceMs(3 * 60000);
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const rec = rt.vm.reconcileOrphanReceipts_(ctx);
  assert.equal(rec.data.trashed_files, 1);
  assert.equal(rec.data.failed_prepared, 1);
  assert.equal(rt.getDriveFolderFiles().filter((f) => !f.isTrashed()).length, 0);

  const upRow = rt.dumpTable('UploadLog')[0];
  assert.equal(upRow.status, 'failed');
  assert.equal(upRow.error_stage, 'commit');
  assert.equal(upRow.error_code, 'ORPHAN_RECONCILED');

  // Also verify Drive write failure logs error_stage='drive_write', error_code='DRIVE_WRITE_FAILED'
  rt.setDriveWriteFail(true);
  const failRes = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/png', file_base64: PNG_B64_2 });
  assert.equal(failRes.ok, false);
  const failedRow = rt.dumpTable('UploadLog')[1];
  assert.equal(failedRow.error_stage, 'drive_write');
  assert.equal(failedRow.error_code, 'DRIVE_WRITE_FAILED');
});

test('T27: HEIC rejected, repeat uploads supersede without changing expires_at, same-order dedupe, per-order cap enforced', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  const { order, token } = createOrder(rt, 'req-t27');
  const originalExpiry = order.expires_at;

  // HEIC clearly rejected
  const heic = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/heic', file_base64: PNG_B64_1 });
  assert.equal(heic.error.code, 'FILE_REJECTED');

  // Upload 1 -> payment_submitted, expires_at unchanged
  const u1 = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/png', file_base64: PNG_B64_1 });
  assert.equal(u1.ok, true);
  assert.equal(u1.data.order.display_state, 'awaiting_verification');
  assert.equal(u1.data.order.expires_at, originalExpiry);

  // Same file uploaded again -> deduped within same order, does NOT count toward cap
  const u1Dup = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/png', file_base64: PNG_B64_1 });
  assert.equal(u1Dup.ok, true);
  assert.equal(u1Dup.data.duplicate, true);

  // Upload 2 & 3 -> supersede prior, expires_at still unchanged
  const u2 = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/png', file_base64: PNG_B64_2 });
  const u3 = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/png', file_base64: PNG_B64_3 });
  assert.equal(u2.ok && u3.ok, true);
  assert.equal(u3.data.order.expires_at, originalExpiry);

  // Upload 4 -> UPLOAD_LIMIT
  const u4 = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/png', file_base64: PNG_B64_4 });
  assert.equal(u4.error.code, 'UPLOAD_LIMIT');
});

test('T28 & T48: Late receipt on expired order & deadline passing during Drive write both set late_receipt without re-reserving stock', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 1 });
  const { order, token } = createOrder(rt, 'req-t48');

  // Advance clock right when Drive write finishes (simulating deadline passing during Drive write — T48)
  rt.setCrashHook((p) => {
    if (p === 'receipt_after_drive_write') {
      rt.advanceMs(49 * 3600000);
    }
  });
  const res = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/png', file_base64: PNG_B64_1 });
  rt.clearCrashHook();

  assert.equal(res.ok, true);
  assert.equal(res.data.order.display_state, 'expired');
  assert.ok(res.data.order.flags.includes('late_receipt'));

  // Stock was NOT re-acquired (remains available = 1)
  const cat = rt.callGet('catalogue');
  assert.equal(cat.data.skus.find((s) => s.sku_id === 'SG-TEE-M').available, 1);
});

test('T29, T30, T38, T42, T57: Email reconciler, no duplicates on re-edit, order.find generic + no rotation, priority & quota deferral', () => {
  const rt = createPhase1Runtime({ mailQuota: 2 });
  seedStandardShop(rt);

  // Simulate crash right after header commit before order_ack enqueue (T29)
  rt.setCrashHook((p) => { if (p === 'after_order_header') throw new Error('CRASH_BEFORE_EMAIL'); });
  assert.equal(rt.callPost({
    op: 'order.create', request_id: 'req-t29', quoted_version: 1, quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }], name: 'Mail Buyer', whatsapp: '012-3456789',
    email: 'mail@example.com', slot_id: 'S1', consent_policy_version: '2026-10-a'
  }).error.code, 'INTERNAL');
  rt.clearCrashHook();

  const ord = rt.dumpTable('Orders')[0];
  assert.equal(rt.dumpTable('EmailLog').length, 0);

  // Reconciler creates missing order_ack
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.reconcileEmails_(ctx);
  assert.equal(rt.dumpTable('EmailLog').length, 1);

  // Confirm payment & re-run reconciler (T30: no duplicate payment_confirmed)
  rt.vm.recordPayment_(ctx, { dest_id: 'D1', bank_reference: 'E-PAY', amount_sen: 4500, allocations: [{ order_id: ord.order_id, amount_sen: 4500 }] });
  rt.vm.confirmPayment_(ctx, { order_id: ord.order_id });
  rt.vm.reconcileEmails_(ctx);
  assert.equal(rt.dumpTable('EmailLog').filter((e) => e.type === 'payment_confirmed').length, 1);

  // T38: order.find queues link_resend without rotating token_version
  const tokBefore = rt.dumpTable('Orders')[0].token_version;
  const findRes = rt.callPost({ op: 'order.find', contact: 'mail@example.com' });
  assert.equal(findRes.ok, true);
  assert.equal(rt.dumpTable('Orders')[0].token_version, tokBefore);

  // T42: Quota = 2 -> sends priority 1 (payment_confirmed) & priority 2 (order_ack), defers priority 4 (link_resend)
  const proc = rt.vm.processEmailQueue_(ctx);
  assert.equal(proc.data.sent, 2);
  assert.equal(proc.data.deferred, 1);
  const sentSubjects = rt.getSentEmails().map((e) => e.subject);
  assert.match(sentSubjects[0], /\(payment_confirmed\)/);
  assert.match(sentSubjects[1], /\(order_ack\)/);
  assert.ok(rt.dumpTable('Health').find((h) => h.alert_key === 'email_quota_exhausted' && h.status === 'open'));

  // T57: Two distinct refunds enqueue two distinct refund_notice emails
  rt.vm.recordRefund_(ctx, { order_id: ord.order_id, amount_sen: 100, override_exceeding: false, reason: 'r1', bank_reference: 'REF-1' });
  rt.vm.recordRefund_(ctx, { order_id: ord.order_id, amount_sen: 100, override_exceeding: false, reason: 'r2', bank_reference: 'REF-2' });
  assert.equal(rt.dumpTable('EmailLog').filter((e) => e.type === 'refund_notice').length, 2);
});
