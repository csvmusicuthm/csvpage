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
  // Keep mailQuota = 0 during confirmPayment_ & order.find so T42 tests priority queue deferral cleanly
  rt.setMailQuota(0);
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
  rt.setMailQuota(2);
  const proc = rt.vm.processEmailQueue_(ctx);
  assert.equal(proc.data.sent, 2);
  assert.equal(proc.data.deferred, 1);
  const sentSubjects = rt.getSentEmails().map((e) => e.subject);
  assert.match(sentSubjects[0], /Payment Confirmed/);
  assert.match(sentSubjects[1], /Order Received/);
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
  assert.equal(rt.stats.driveReadsInsideLock, 0);
  assert.equal(rt.stats.driveWritesInsideLock, 0);

  rt.advanceMs(3 * 60000);
  const ctxLate = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const lateRec = rt.vm.reconcileOrphanReceipts_(ctxLate);
  assert.equal(lateRec.data.trashed_files, 1);
  assert.equal(rt.stats.driveReadsInsideLock, 0);
  assert.equal(rt.stats.driveWritesInsideLock, 0);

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

test('Stage 1 Audit: Stale email suppression, token/instructions regeneration, and order.find cooldown + daily rate cap', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  // Defer instant send during order.create so order_ack stays queued until after reissueInstructions_ + reissueLink_
  rt.setMailQuota(0);
  const { order } = createOrder(rt, 'req-audit-email');
  rt.setMailQuota(90);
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
  const sentMail = rt.getSentEmails()[0];
  assert.match(sentMail.body, new RegExp(rot.data.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(sentMail.body, /Club Treasurer/);
  assert.equal(/dest D1|dest D2|instructions v2/i.test(sentMail.body), false, 'Raw internal strings must not appear in buyer emails');
  assert.equal(rt.dumpTable('EmailLog')[0].instructions_version, 2);

  // Cancelled order suppresses queued slot_changed & order_ack
  rt.vm.enqueueEmail_(ctx, { order_id: order.order_id, type: 'slot_changed', event_ref: 'S1_v2', recipient_email: 'buyer@example.com' });
  rt.vm.committeeCancel_(ctx, { order_id: order.order_id, reason: 'cancel test' });
  const proc2 = rt.vm.processEmailQueue_(ctx);
  assert.equal(proc2.data.suppressed, 1);

  // order.find 3-minute cooldown + daily cap (max 3 per order per day)
  const { order: ordActive } = createOrder(rt, 'req-audit-find', { email: 'findcap@example.com', whatsapp: '019-8889999' });
  // 5 immediate calls within 3-minute cooldown -> only 1 link_resend queued
  for (let i = 0; i < 5; i++) {
    const f = rt.callPost({ op: 'order.find', contact: 'findcap@example.com' });
    assert.equal(f.ok, true);
  }
  assert.equal(rt.dumpTable('EmailLog').filter((e) => e.order_id === ordActive.order_id && e.type === 'link_resend').length, 1);

  // Advance 4 minutes between calls -> daily cap of 3 still enforced
  for (let i = 0; i < 4; i++) {
    rt.advanceMs(4 * 60000);
    const f = rt.callPost({ op: 'order.find', contact: 'findcap@example.com' });
    assert.equal(f.ok, true);
  }
  const resends = rt.dumpTable('EmailLog').filter((e) => e.order_id === ordActive.order_id && e.type === 'link_resend');
  assert.equal(resends.length, 3);
});

test('Bilingual HTML emails, default queue-only mode, clean sender headers (GmailApp preferred), opt-in instant send, and link_resend cooldown', () => {
  // Part A: Default queue-only mode (EMAIL_QUEUE_ONLY unset -> true)
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  // 1) order.create only enqueues order_ack (zero instant send as Web App user)
  const { order: ord1 } = createOrder(rt, 'req-bilingual-1', {
    name: 'Alice <Test>',
    email: 'bilingual@example.com',
    whatsapp: '012-1112233'
  });
  assert.equal(rt.getSentEmails().length, 0, 'Default queue-only mode must not instant-send on order.create');
  const ackRow = rt.dumpTable('EmailLog').find((e) => e.order_id === ord1.order_id && e.type === 'order_ack');
  assert.equal(ackRow.status, 'queued');

  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const proc1 = rt.vm.processEmailQueue_(ctx);
  assert.equal(proc1.data.sent, 1);
  assert.equal(rt.stats.mailSendsInsideLock, 0);
  const emails1 = rt.getSentEmails();
  assert.equal(emails1.length, 1);
  assert.equal(emails1[0].name, 'CSV Music Club');
  assert.equal(emails1[0].noReply, undefined);
  assert.equal(emails1[0].from, undefined);
  assert.equal(emails1[0].subject, `【敦大心语轩音乐坊】订单已收到 ${ord1.order_id} | Order Received`);
  assert.match(emails1[0].htmlBody, /查看订单 \/ View Order/);
  assert.match(emails1[0].htmlBody, /Alice &lt;Test&gt;/);
  assert.match(emails1[0].htmlBody, new RegExp(ord1.pickup_code));
  assert.equal(/dest D1|instructions v1/i.test(emails1[0].htmlBody + emails1[0].body), false);

  // 2) confirmPayment_ enqueues payment_confirmed (queued), and processEmailQueue_ sends via GmailApp when available
  rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'BIL-PAY-1', amount_sen: 4500,
    allocations: [{ order_id: ord1.order_id, amount_sen: 4500 }]
  });
  const confRes = rt.vm.confirmPayment_(ctx, { order_id: ord1.order_id, actor: 'Treasurer' });
  assert.equal(confRes.ok, true);
  assert.equal(rt.getSentEmails().length, 1, 'confirmPayment_ must remain queue-only by default');

  const gmailCalls = [];
  rt.vm.GmailApp = {
    sendEmail: (to, subject, body, opts) => {
      gmailCalls.push({ to, subject, body, opts });
    }
  };
  const proc2 = rt.vm.processEmailQueue_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  delete rt.vm.GmailApp;
  assert.equal(proc2.data.sent, 1);
  assert.equal(gmailCalls.length, 1);
  assert.equal(gmailCalls[0].to, 'bilingual@example.com');
  assert.equal(gmailCalls[0].subject, `【敦大心语轩音乐坊】付款已确认，可准备取货 ${ord1.order_id} | Payment Confirmed`);
  assert.equal(gmailCalls[0].opts.name, 'CSV Music Club');
  assert.equal(gmailCalls[0].opts.noReply, undefined);
  assert.equal(gmailCalls[0].opts.from, undefined);
  assert.match(gmailCalls[0].opts.htmlBody, /查看订单 \/ View Order/);

  // 3) Per-email cooldown: order.find enqueues link_resend (queue-only), repeat within 3m suppressed, after >3m enqueues again
  const { order: ord2 } = createOrder(rt, 'req-bilingual-2', {
    name: 'Alice Two',
    email: 'bilingual@example.com',
    whatsapp: '012-1112234'
  });
  const f1 = rt.callPost({ op: 'order.find', contact: 'bilingual@example.com' });
  assert.equal(f1.ok, true);
  assert.equal(rt.dumpTable('EmailLog').filter((e) => e.type === 'link_resend').length, 2);

  const fSpam = rt.callPost({ op: 'order.find', contact: 'bilingual@example.com' });
  assert.equal(fSpam.ok, true);
  assert.equal(rt.dumpTable('EmailLog').filter((e) => e.type === 'link_resend').length, 2, 'Repeat order.find within 3m cooldown must not enqueue');

  rt.advanceMs(4 * 60000);
  const fAfter = rt.callPost({ op: 'order.find', contact: 'bilingual@example.com' });
  assert.equal(fAfter.ok, true);
  assert.equal(rt.dumpTable('EmailLog').filter((e) => e.type === 'link_resend').length, 4, 'order.find after 3m cooldown enqueues again');

  const proc3 = rt.vm.processEmailQueue_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(proc3.data.sent, 5); // ord2 order_ack + 2 link_resends (f1) + 2 link_resends (fAfter)
  assert.ok(rt.getSentEmails().some((m) => m.subject === `【敦大心语轩音乐坊】您的订单链接 ${ord2.order_id} | Your Order Link`));

  // Part B: Opt-in instant send (EMAIL_QUEUE_ONLY = 'false') + safe failure fallback
  const rtInst = createPhase1Runtime({ properties: { EMAIL_QUEUE_ONLY: 'false' } });
  seedStandardShop(rtInst);
  const { order: ordInst } = createOrder(rtInst, 'req-instant-1', {
    name: 'Instant Buyer',
    email: 'instant@example.com',
    whatsapp: '012-8881111'
  });
  assert.equal(rtInst.stats.mailSendsInsideLock, 0);
  assert.equal(rtInst.getSentEmails().length, 1);
  assert.equal(rtInst.getSentEmails()[0].to, 'instant@example.com');
  assert.ok(ordInst.order_id);

  // Safe fallback when MailApp throws in instant-send mode: order.create succeeds, row stays queued, worker retries later
  const origSend = rtInst.vm.MailApp.sendEmail;
  rtInst.vm.MailApp.sendEmail = () => { throw new Error('TEMP_MAIL_ERR'); };
  const { order: ordFail } = createOrder(rtInst, 'req-bilingual-fail', {
    name: 'Retry Buyer',
    email: 'retry@example.com',
    whatsapp: '012-9991111'
  });
  rtInst.vm.MailApp.sendEmail = origSend;
  const queuedRow = rtInst.dumpTable('EmailLog').find((e) => e.order_id === ordFail.order_id && e.type === 'order_ack');
  assert.equal(queuedRow.status, 'queued');
  assert.equal(queuedRow.attempts, 1);
  assert.equal(queuedRow.last_error, 'TEMP_MAIL_ERR');

  const retryProc = rtInst.vm.processEmailQueue_(rtInst.vm.createExecContext_({ nowMs: rtInst.getNowMs() }));
  assert.equal(retryProc.data.sent, 1);
  const sentAfterRetry = rtInst.dumpTable('EmailLog').find((e) => e.order_id === ordFail.order_id && e.type === 'order_ack');
  assert.equal(sentAfterRetry.status, 'sent');

  // Part C: GmailApp OAuth permission error falls back cleanly to MailApp; non-permission error rethrows & keeps row queued
  const rtFb = createPhase1Runtime();
  seedStandardShop(rtFb);
  const { order: ordPerm } = createOrder(rtFb, 'req-gmail-perm', {
    name: 'Perm Buyer',
    email: 'perm@example.com',
    whatsapp: '012-7771111'
  });
  rtFb.vm.GmailApp = {
    sendEmail: () => { throw new Error('Specified permissions are not sufficient to call GmailApp.sendEmail'); }
  };
  const fbProc = rtFb.vm.processEmailQueue_(rtFb.vm.createExecContext_({ nowMs: rtFb.getNowMs() }));
  assert.equal(fbProc.data.sent, 1);
  assert.equal(rtFb.getSentEmails().length, 1);
  assert.equal(rtFb.getSentEmails()[0].to, 'perm@example.com');
  assert.equal(rtFb.getSentEmails()[0].name, 'CSV Music Club');
  assert.equal(rtFb.getSentEmails()[0].noReply, undefined);
  assert.equal(rtFb.getSentEmails()[0].from, undefined);
  assert.equal(rtFb.dumpTable('EmailLog').find((e) => e.order_id === ordPerm.order_id).status, 'sent');

  const { order: ordNonPerm } = createOrder(rtFb, 'req-gmail-nonperm', {
    name: 'NonPerm Buyer',
    email: 'nonperm@example.com',
    whatsapp: '012-7772222'
  });
  rtFb.vm.GmailApp = {
    sendEmail: () => { throw new Error('TEMP_GMAIL_ERR'); }
  };
  const nonPermProc = rtFb.vm.processEmailQueue_(rtFb.vm.createExecContext_({ nowMs: rtFb.getNowMs() }));
  delete rtFb.vm.GmailApp;
  assert.equal(nonPermProc.data.sent, 0);
  assert.equal(rtFb.getSentEmails().length, 1, 'Non-permission GmailApp error must NOT fall back to MailApp');
  const nonPermRow = rtFb.dumpTable('EmailLog').find((e) => e.order_id === ordNonPerm.order_id);
  assert.equal(nonPermRow.status, 'queued');
  assert.equal(nonPermRow.last_error, 'TEMP_GMAIL_ERR');
});

test('Audit Remediation: atomic sending claim, stale-sending reconcile, priority guard, active-only pickup code, and zero cooldown', () => {
  // 1) Atomic claim prevents processEmailQueue_ from double-sending a row currently in 'sending',
  //    and stale 'sending' (> recovery_age_minutes) reconciles to 'uncertain' with Health alert.
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  rt.setMailQuota(0);
  const { order: ordA } = createOrder(rt, 'req-rem-1', { email: 'rem1@example.com', whatsapp: '012-1000011' });
  const { order: ordB } = createOrder(rt, 'req-rem-2', { email: 'rem2@example.com', whatsapp: '012-1000022' });
  rt.setMailQuota(90);

  // Mark ordA's order_ack as fresh 'sending' (30s ago) -> processEmailQueue_ skips it (no duplicate send), sends only ordB
  const ctx0 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const ackRowA = rt.vm.readTable_(ctx0, 'EmailLog').find((r) => r.order_id === ordA.order_id);
  rt.vm.updateRowFields_(ctx0, 'EmailLog', ackRowA._rowIndex, {
    status: 'sending',
    last_error: 'sending:' + ctx0.nowIso
  });
  rt.advanceMs(30 * 1000);
  const p1 = rt.vm.processEmailQueue_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(p1.data.sent, 1);
  assert.equal(rt.getSentEmails().length, 1);
  assert.equal(rt.getSentEmails()[0].to, 'rem2@example.com');

  // Advance past recovery_age_minutes (2m) -> stale 'sending' reconciles to 'uncertain' and flags Health
  rt.advanceMs(3 * 60000);
  const p2 = rt.vm.processEmailQueue_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(p2.data.sent, 0);
  assert.equal(rt.dumpTable('EmailLog').find((r) => r.order_id === ordA.order_id).status, 'uncertain');
  assert.ok(rt.dumpTable('Health').find((h) => h.alert_key === `email_send_uncertain:${ackRowA.message_key}` && h.status === 'open'));

  // 2) Priority guard in trySendSingleEmailNow_ (when instant send enabled): when quota=1 and priority-1 payment_confirmed is queued,
  //    order.find (priority-4 link_resend) defers so payment_confirmed sends first.
  const rtPrio = createPhase1Runtime({ mailQuota: 0, properties: { EMAIL_QUEUE_ONLY: 'false' } });
  seedStandardShop(rtPrio);
  const { order: ordP } = createOrder(rtPrio, 'req-prio-1', { email: 'prio@example.com', whatsapp: '012-2000011' });
  const ctxP = rtPrio.vm.createExecContext_({ nowMs: rtPrio.getNowMs() });
  rtPrio.vm.recordPayment_(ctxP, {
    dest_id: 'D1', bank_reference: 'PRIO-PAY-1', amount_sen: 4500,
    allocations: [{ order_id: ordP.order_id, amount_sen: 4500 }]
  });
  rtPrio.vm.confirmPayment_(ctxP, { order_id: ordP.order_id, actor: 'Treasurer' });
  // Now quota becomes 1: payment_confirmed (prio 1) and order_ack (prio 2) are queued.
  // Calling order.find queues link_resend (prio 4), which MUST defer to higher-priority queued emails.
  rtPrio.setMailQuota(1);
  const findP = rtPrio.callPost({ op: 'order.find', contact: 'prio@example.com' });
  assert.equal(findP.ok, true);
  assert.equal(rtPrio.getSentEmails().length, 0, 'link_resend must not jump ahead of queued payment_confirmed');
  const qRes = rtPrio.vm.processEmailQueue_(rtPrio.vm.createExecContext_({ nowMs: rtPrio.getNowMs() }));
  assert.equal(qRes.data.sent, 1);
  assert.match(rtPrio.getSentEmails()[0].subject, /Payment Confirmed/);

  // 3) Pickup code omitted on cancelled/expired/collected orders and refund_notice
  const rtCode = createPhase1Runtime();
  seedStandardShop(rtCode);
  const { order: ordC } = createOrder(rtCode, 'req-code-1', { email: 'code@example.com', whatsapp: '012-3000011' });
  const ctxC = rtCode.vm.createExecContext_({ nowMs: rtCode.getNowMs() });
  rtCode.vm.committeeCancel_(ctxC, { order_id: ordC.order_id, actor: 'Admin', reason: 'test cancel' });
  rtCode.advanceMs(4 * 60000);
  rtCode.callPost({ op: 'order.find', contact: 'code@example.com' });
  rtCode.vm.processEmailQueue_(rtCode.vm.createExecContext_({ nowMs: rtCode.getNowMs() }));
  const lastLinkMail = rtCode.getSentEmails().pop();
  assert.match(lastLinkMail.subject, /Your Order Link/);
  assert.equal(lastLinkMail.htmlBody.includes('Pickup Code'), false, 'Cancelled order email must not show Pickup Code box');
  assert.equal(lastLinkMail.body.includes(ordC.pickup_code), false);

  // 4) Explicit link_resend_cooldown_minutes: 0 disables cooldown cleanly (falsy-zero check)
  rtCode.setConfig('link_resend_cooldown_minutes', 0);
  const { order: ordZero } = createOrder(rtCode, 'req-zero-cd', { email: 'zerocd@example.com', whatsapp: '012-4000011' });
  rtCode.callPost({ op: 'order.find', contact: 'zerocd@example.com' });
  rtCode.callPost({ op: 'order.find', contact: 'zerocd@example.com' });
  const zeroResends = rtCode.dumpTable('EmailLog').filter((e) => e.order_id === ordZero.order_id && e.type === 'link_resend');
  assert.equal(zeroResends.length, 2, 'Explicit 0 cooldown must allow immediate repeat up to daily cap');
});

test('Audit M2: order.create enqueues order_ack inside ScriptLock', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  let lockHeldDuringEnqueue = null;
  const origEnqueue = rt.vm.enqueueEmail_;
  rt.vm.enqueueEmail_ = (c, params) => {
    lockHeldDuringEnqueue = c.lockHeld;
    return origEnqueue(c, params);
  };
  try {
    const { order } = createOrder(rt, 'req-m2-lock');
    assert.equal(lockHeldDuringEnqueue, true, 'order.create must call enqueueEmail_ inside ScriptLock');
    const row = rt.dumpTable('EmailLog').find((e) => e.order_id === order.order_id && e.type === 'order_ack');
    assert.ok(row && row.status === 'queued');
  } finally {
    rt.vm.enqueueEmail_ = origEnqueue;
  }
});
