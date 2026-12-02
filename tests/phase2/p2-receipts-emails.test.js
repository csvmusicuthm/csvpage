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

test('Stage 1 Audit: Receipt magic bytes, outside-lock Drive write, failed-upload exclusion, orphan age guard, Step 3 revalidation', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  const { order, token } = createOrder(rt, 'req-audit-rcpt');

  // 1) Magic-byte validation: JPEG, PNG, PDF pass; spoofed PNG & mislabeled HEIC rejected
  const badPng = Buffer.from('NOT_A_PNG_FILE').toString('base64');
  const spoofRes = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/png', file_base64: badPng });
  assert.equal(spoofRes.ok, false);
  assert.equal(spoofRes.error.code, 'FILE_REJECTED');
  assert.equal(spoofRes.error.detail.reason, 'MAGIC_BYTE_MISMATCH');

  const heicBytes = Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]).toString('base64');
  const mislabeledHeic = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/jpeg', file_base64: heicBytes });
  assert.equal(mislabeledHeic.ok, false);
  assert.equal(mislabeledHeic.error.code, 'FILE_REJECTED');
  assert.equal(mislabeledHeic.error.detail.reason, 'HEIC_UNSUPPORTED');

  // Failed Drive write does NOT inflate receipt_status or block can.upload
  rt.setDriveWriteFail(true);
  const jpgB64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64');
  const failUp = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/jpeg', file_base64: jpgB64 });
  assert.equal(failUp.ok, false);
  rt.setDriveWriteFail(false);

  const afterFail = rt.callPost({ op: 'order.get', order_id: order.order_id, token });
  assert.equal(afterFail.data.order.receipt_status, 'none');
  assert.equal(afterFail.data.order.can.upload, true);

  // Valid JPEG & PDF succeed, and Drive writes occur strictly OUTSIDE ScriptLock
  const pdfB64 = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]).toString('base64');
  const okJpg = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/jpeg', file_base64: jpgB64 });
  assert.equal(okJpg.ok, true);
  assert.equal(rt.stats.driveWritesInsideLock, 0);

  const okPdf = rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'application/pdf', file_base64: pdfB64 });
  assert.equal(okPdf.ok, true);
  assert.equal(rt.stats.driveWritesInsideLock, 0);

  // 2) Orphan Drive file younger than recovery_age_minutes is NOT trashed; once aged, IS trashed
  const { order: ord2, token: tok2 } = createOrder(rt, 'req-audit-orphan', { email: 'o2@example.com', whatsapp: '019-1112233' });
  rt.setCrashHook((p) => { if (p === 'receipt_after_drive_write') throw new Error('CRASH_ORPHAN'); });
  assert.equal(rt.callPost({ op: 'order.uploadReceipt', order_id: ord2.order_id, token: tok2, mime_type: 'image/png', file_base64: PNG_B64_1 }).error.code, 'INTERNAL');
  rt.clearCrashHook();

  const ctxEarly = rt.vm.createExecContext_({ nowMs: rt.getNowMs() + 30000 }); // 30s < 2m
  const earlyRec = rt.vm.reconcileOrphanReceipts_(ctxEarly);
  assert.equal(earlyRec.data.trashed_files, 0);

  rt.advanceMs(3 * 60000);
  const ctxLate = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const lateRec = rt.vm.reconcileOrphanReceipts_(ctxLate);
  assert.equal(lateRec.data.trashed_files, 1);

  // 3) Step 3 revalidation: if order becomes 'paid' during Drive write, Step 3 rejects INVALID_STATE and trashes Drive file
  const { order: ord3, token: tok3 } = createOrder(rt, 'req-audit-step3', { email: 'o3@example.com', whatsapp: '019-2223344' });
  const filesBefore = rt.getDriveFolderFiles().filter((f) => !f.isTrashed()).length;
  rt.setCrashHook((p) => {
    if (p === 'receipt_after_drive_write') {
      const c = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
      rt.vm.recordPayment_(c, { dest_id: 'D1', bank_reference: 'RACE-PAY', amount_sen: 4500, allocations: [{ order_id: ord3.order_id, amount_sen: 4500 }] });
      rt.vm.confirmPayment_(c, { order_id: ord3.order_id });
    }
  });
  const step3Fail = rt.callPost({ op: 'order.uploadReceipt', order_id: ord3.order_id, token: tok3, mime_type: 'image/png', file_base64: PNG_B64_2 });
  rt.clearCrashHook();
  assert.equal(step3Fail.ok, false);
  assert.equal(step3Fail.error.code, 'INVALID_STATE');
  assert.equal(rt.getDriveFolderFiles().filter((f) => !f.isTrashed()).length, filesBefore);
});

test('Stage 1 Audit: Stale email suppression, token/instructions regeneration, and order.find daily rate cap', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  const { order } = createOrder(rt, 'req-audit-email');
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });

  // Add D2, reissue instructions & rotate link BEFORE processing queue -> queued order_ack regenerates with new token & instructions_version
  rt.seedRows('PaymentDestinations', [{
    dest_id: 'D2', recipient_name: 'New Treas', qr_file_id: 'QR-FILE-1',
    fallback_details: 'CIMB', status: 'current', effective_from: ctx.nowIso,
    content_hash: '', instructions_version: 1
  }]);
  rt.vm.reissueInstructions_(ctx, { order_id: order.order_id, reason: 'rotate dest' });
  const rot = rt.vm.reissueLink_(ctx, { order_id: order.order_id, reason: 'rotate link' });
  const proc1 = rt.vm.processEmailQueue_(ctx);
  assert.equal(proc1.data.sent, 1);
  const sentBody = rt.getSentEmails()[0].body;
  assert.match(sentBody, new RegExp(rot.data.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(sentBody, /instructions v2/);

  // Cancelled order suppresses queued slot_changed & order_ack
  rt.vm.enqueueEmail_(ctx, { order_id: order.order_id, type: 'slot_changed', event_ref: 'S1_v2', recipient_email: 'buyer@example.com' });
  rt.vm.committeeCancel_(ctx, { order_id: order.order_id, reason: 'cancel test' });
  const proc2 = rt.vm.processEmailQueue_(ctx);
  assert.equal(proc2.data.suppressed, 1);

  // order.find daily cap (max 3 per order per day)
  const { order: ordActive } = createOrder(rt, 'req-audit-find', { email: 'findcap@example.com', whatsapp: '019-8889999' });
  for (let i = 0; i < 5; i++) {
    const f = rt.callPost({ op: 'order.find', contact: 'findcap@example.com' });
    assert.equal(f.ok, true);
  }
  const resends = rt.dumpTable('EmailLog').filter((e) => e.order_id === ordActive.order_id && e.type === 'link_resend');
  assert.equal(resends.length, 3);
});
