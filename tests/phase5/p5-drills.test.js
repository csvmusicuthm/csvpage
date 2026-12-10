'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPhase1Runtime, seedStandardShop } = require('../phase1/harness');

const PNG_B64 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]).toString('base64');

function createPublicOrder(rt, reqId, overrides = {}) {
  const res = rt.callPost({
    op: 'order.create',
    request_id: reqId,
    quoted_version: 1,
    quoted_total_sen: overrides.quoted_total_sen !== undefined ? overrides.quoted_total_sen : 4500,
    lines: overrides.lines || [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: overrides.name || 'Drill Buyer',
    whatsapp: overrides.whatsapp || '012-3456789',
    email: overrides.email || 'drill@example.com',
    slot_id: overrides.slot_id || 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(res.ok, true, JSON.stringify(res));
  return res.data;
}

function snapshotAllSheets(rt) {
  const snap = {};
  for (const [name, sheet] of Object.entries(rt.sheets)) {
    snap[name] = sheet._rawRows.map((row) => row.slice());
  }
  return snap;
}

function restoreAllSheets(rt, snap) {
  for (const [name, rows] of Object.entries(snap)) {
    const raw = rt.sheets[name]._rawRows;
    raw.length = 0;
    for (const row of rows) raw.push(row.slice());
  }
  rt.clearCache();
}

test('T43: Backup restore & post-backup reconstruction with zero automatic email sends', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 10 });
  rt.setConfig('committee_email', 'committee@example.com');

  // 1) Pre-backup state: Order A is created, paid, confirmed
  const { order: ordA, token: tokA_v1 } = createPublicOrder(rt, 'req-t43-a', {
    name: 'Alice PreBackup',
    email: 'alice@example.com',
    whatsapp: '012-1111111'
  });
  const ctx0 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.recordPayment_(ctx0, {
    dest_id: 'D1', bank_reference: 'PRE-BAK-A', amount_sen: 4500,
    allocations: [{ order_id: ordA.order_id, amount_sen: 4500 }]
  });
  rt.vm.confirmPayment_(ctx0, { order_id: ordA.order_id, actor: 'Treasurer' });
  rt.vm.processEmailQueue_(ctx0);

  // Take daily backup at T=0 and snapshot Sheet state
  const bak = rt.vm.runDailyBackup_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(bak.ok, true);
  const sheetBackupSnap = snapshotAllSheets(rt);

  // 2) Post-backup activity (lost when Sheet is restored):
  //    - Order B created + receipt uploaded to Drive + ack sent
  //    - Order A link rotated (tokA_v1 revoked -> tokA_v2)
  //    - Bank payment for Order B recorded
  rt.advanceMs(3600000);
  const { order: ordB, token: tokB } = createPublicOrder(rt, 'req-t43-b', {
    name: 'Bob PostBackup',
    email: 'bob@example.com',
    whatsapp: '012-2222222'
  });
  const upB = rt.callPost({
    op: 'order.uploadReceipt',
    order_id: ordB.order_id,
    token: tokB,
    mime_type: 'image/png',
    file_base64: PNG_B64
  });
  assert.equal(upB.ok, true);
  const receiptFileIdB = rt.dumpTable('UploadLog').find((u) => u.order_id === ordB.order_id).file_id;
  assert.ok(receiptFileIdB);

  const ctxPost = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.processEmailQueue_(ctxPost); // Gmail Sent now has Order B's order_ack
  const rotA = rt.vm.reissueLink_(ctxPost, { order_id: ordA.order_id, reason: 'post-backup rotation' });
  assert.equal(rotA.ok, true);
  rt.vm.recordPayment_(ctxPost, {
    dest_id: 'D1', bank_reference: 'POST-BAK-B', amount_sen: 4500,
    allocations: [{ order_id: ordB.order_id, amount_sen: 4500 }]
  });

  // Snapshot Order B's durable metadata as if reconstructed from Gmail Sent + Drive Receipt filename
  const ordBRow = rt.dumpTable('Orders').find((o) => o.order_id === ordB.order_id);
  const ordBLines = rt.dumpTable('OrderLines').filter((l) => l.order_id === ordB.order_id);

  // 3) Simulate Restore: pause shop and restore Sheet to T=0 backup
  restoreAllSheets(rt, sheetBackupSnap);
  rt.setConfig('shop_open', 'false');
  rt.setConfig('manual_pause', 'true');
  assert.equal(rt.dumpTable('Orders').some((o) => o.order_id === ordB.order_id), false);

  const sentBeforeRestore = rt.getSentEmails().length;

  // 4) Reconstruct per Section 5.13 WITHOUT auto-sending any emails:
  //    a) Re-seed Order B & OrderLines & linked UploadLog (from Drive Receipts folder)
  rt.advanceMs(3 * 60000);
  rt.seedRows('Orders', [Object.assign({}, ordBRow, { status: 'payment_submitted' })]);
  rt.seedRows('OrderLines', ordBLines);
  rt.seedRows('UploadLog', [{
    upload_id: upB.data.upload_id,
    order_id: ordB.order_id,
    file_id: receiptFileIdB,
    sha256: 'reconstructed-from-drive',
    created_at: ordBRow.created_at,
    status: 'completed',
    superseded_by: '',
    mime_type: 'image/png',
    bytes: 12,
    error_stage: '',
    error_code: ''
  }]);

  // Verify reconcileOrphanReceipts_ preserves the linked Drive receipt
  const ctxRec = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const orph = rt.vm.reconcileOrphanReceipts_(ctxRec);
  assert.equal(orph.data.trashed_files, 0);
  assert.equal(rt.getDriveFolderFiles('TEST_RECEIPT_FOLDER_ID').some((f) => f.getId() === receiptFileIdB && !f.isTrashed()), true);

  //    b) Rebuild EmailLog from Gmail Sent (Order B order_ack = sent; unknown post-backup send = uncertain)
  rt.seedRows('EmailLog', [
    {
      message_key: `${ordB.order_id}:order_ack:initial`,
      order_id: ordB.order_id,
      type: 'order_ack',
      event_ref: 'initial',
      priority: 2,
      status: 'sent',
      attempts: 1,
      last_error: '',
      queued_at: ordBRow.created_at,
      sent_at: ordBRow.created_at,
      instructions_version: 1,
      token_version: 1,
      recipient_email: 'bob@example.com'
    },
    {
      message_key: `${ordB.order_id}:reminder:d3`,
      order_id: ordB.order_id,
      type: 'reminder',
      event_ref: 'd3',
      priority: 5,
      status: 'uncertain',
      attempts: 1,
      last_error: 'RESTORE_UNCERTAIN',
      queued_at: ordBRow.created_at,
      sent_at: '',
      instructions_version: 1,
      token_version: 1,
      recipient_email: 'bob@example.com'
    }
  ]);

  // Reconciler must NOT duplicate Order B's order_ack, and processEmailQueue_ must NOT send 'uncertain' rows
  rt.vm.reconcileEmails_(ctxRec);
  assert.equal(rt.dumpTable('EmailLog').filter((e) => e.message_key === `${ordB.order_id}:order_ack:initial`).length, 1);
  rt.vm.processEmailQueue_(ctxRec);
  assert.equal(rt.getSentEmails().length, sentBeforeRestore, 'Zero automatic sends allowed during restore reconstruction');

  //    c) Re-record Order B's post-backup bank payment from bank statement & confirm
  const payRec = rt.vm.recordPayment_(ctxRec, {
    dest_id: 'D1', bank_reference: 'POST-BAK-B', amount_sen: 4500, recorded_by: 'Treasurer',
    allocations: [{ order_id: ordB.order_id, amount_sen: 4500 }]
  });
  assert.equal(payRec.ok, true);
  assert.equal(rt.vm.confirmPayment_(ctxRec, { order_id: ordB.order_id, actor: 'Treasurer' }).ok, true);

  //    d) Reissue link on Order A so lost revocation of tokA_v1 is enforced
  const reissueA = rt.vm.reissueLink_(ctxRec, { order_id: ordA.order_id, reason: 'post-restore link reissue' });
  assert.equal(reissueA.ok, true);
  assert.equal(rt.callPost({ op: 'order.get', order_id: ordA.order_id, token: tokA_v1 }).error.code, 'TOKEN_INVALID');
  assert.equal(rt.callPost({ op: 'order.get', order_id: ordA.order_id, token: reissueA.data.token }).ok, true);

  //    e) Verify stock consistency: 10 opening - 1 (Order A paid) - 1 (Order B paid) = 8 available
  const avail = rt.vm.computeAvailability_(ctxRec, { recordHealth: false });
  assert.equal(avail['SG-TEE-M'].allocated, 2);
  assert.equal(avail['SG-TEE-M'].publicAvailable, 8);
});

test('T65: Rollback after schema/code change blocks writes cleanly and resumes on compatible schema', () => {
  const rt = createPhase1Runtime({ activeUserEmail: 'club-owner@example.com', ownerEmail: 'club-owner@example.com' });
  seedStandardShop(rt, { teeStock: 10 });

  // Simulate Sheet schema bumped to v3 while Apps Script code supports only [2..2] (and v1 is also rejected)
  rt.setConfig('schema_version', '1');
  assert.equal(rt.vm.triggerSweepAndReconcile().error.code, 'SCHEMA_INCOMPATIBLE');
  rt.setConfig('schema_version', '3');

  const ordersBefore = rt.dumpTable('Orders').length;
  const ledgerBefore = rt.dumpTable('StockLedger').length;
  const txnsBefore = rt.dumpTable('BankTransactions').length;
  const cmdBefore = rt.dumpTable('CommandLog').length;

  // All triggers & admin actions halt cleanly with SCHEMA_INCOMPATIBLE
  assert.equal(rt.vm.triggerSweepAndReconcile().error.code, 'SCHEMA_INCOMPATIBLE');
  assert.equal(rt.vm.triggerPersistExpired().error.code, 'SCHEMA_INCOMPATIBLE');
  assert.equal(rt.vm.triggerDailyBackup().error.code, 'SCHEMA_INCOMPATIBLE');
  assert.equal(rt.vm.triggerRetentionCleanup().error.code, 'SCHEMA_INCOMPATIBLE');
  assert.equal(rt.vm.triggerDailyDigest().error.code, 'SCHEMA_INCOMPATIBLE');
  assert.equal(rt.vm.triggerOnEdit({}).error.code, 'SCHEMA_INCOMPATIBLE');
  assert.equal(rt.vm.adminExecuteAction({ action: 'publish_changes', actor: 'President' }).code, 'SCHEMA_INCOMPATIBLE');

  // Non-owner Editor also blocked cleanly
  rt.setActiveUserEmail('treasurer@example.com');
  assert.equal(rt.vm.adminExecuteAction({ action: 'publish_changes', actor: 'Treasurer' }).code, 'SCHEMA_INCOMPATIBLE');
  rt.setActiveUserEmail('club-owner@example.com');

  // Health flagged and zero corrupt ledger writes
  assert.ok(rt.dumpTable('Health').find((h) => h.alert_key === 'schema_incompatible' && h.status === 'open'));
  assert.equal(rt.dumpTable('Orders').length, ordersBefore);
  assert.equal(rt.dumpTable('StockLedger').length, ledgerBefore);
  assert.equal(rt.dumpTable('BankTransactions').length, txnsBefore);
  assert.equal(rt.dumpTable('CommandLog').length, cmdBefore);

  // Restore compatible schema_version = 2 -> Health alert clears and triggers/actions resume normally
  rt.setConfig('schema_version', '2');
  rt.sheets.PaymentDestinations._rawRows[1][6] = '';
  const swOk = rt.vm.triggerSweepAndReconcile();
  assert.equal(swOk.ok, true);
  assert.equal(rt.dumpTable('Health').find((h) => h.alert_key === 'schema_incompatible').status, 'resolved');
});

test('RM1 Production Smoke-Test Dry Run: non-public SKU blocked publicly; full collect & refund lifecycles leave auditable ledgers', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 10 });

  // Seed designated non-public RM 1.00 test SKU + opening stock = 10
  rt.seedRows('Merch', [{
    sku_id: 'SKU-TEST-RM1',
    item_id: 'TEST-RM1',
    collection_id: 'shiguang',
    name_zh: '测试一元',
    name_en: 'RM1 Smoke Test Item',
    variant_label: 'Std',
    price_rm: 1,
    description_zh: 'Smoke test',
    description_en: 'Smoke test',
    materials: 'Test',
    size_guide_key: '',
    is_public: false,
    active: true
  }]);
  const ctx0 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.adjustStock_(ctx0, {
    type: 'opening',
    ref: 'OPEN-SMOKE-RM1',
    entries: [{ sku_id: 'SKU-TEST-RM1', delta: 10, reason: 'opening_smoke_test' }]
  });

  // 1) Hidden from GET ?op=catalogue and rejected on public order.create
  const cat = rt.callGet('catalogue');
  assert.equal(cat.ok, true);
  assert.equal(cat.data.skus.some((s) => s.sku_id === 'SKU-TEST-RM1'), false);

  const pubTry = rt.callPost({
    op: 'order.create',
    request_id: 'req-smoke-public-blocked',
    quoted_version: 1,
    quoted_total_sen: 100,
    lines: [{ sku_id: 'SKU-TEST-RM1', qty: 1 }],
    name: 'Public Probe',
    whatsapp: '012-3456789',
    email: 'probe@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(pubTry.ok, false);
  assert.equal(pubTry.error.code, 'UNAVAILABLE');
  assert.equal(rt.dumpTable('Orders').length, 0);

  // Helper to seed an internal committee-only is_test order (simulating live smoke order)
  function seedSmokeOrder(orderId, suffix) {
    const opId = `OP-SMOKE-${suffix}`;
    rt.seedRows('OrderLines', [{
      line_id: `OL-SMOKE-${suffix}`,
      order_id: orderId,
      op_id: opId,
      sku_id: 'SKU-TEST-RM1',
      qty: 1,
      unit_price_sen: 100,
      name_zh: '测试一元',
      name_en: 'RM1 Smoke Test Item',
      variant_label: 'Std',
      created_at: ctx0.nowIso
    }]);
    rt.seedRows('Orders', [{
      order_id: orderId,
      request_id: `REQ-SMOKE-${suffix}`,
      fingerprint: `fp-${suffix}`,
      token_version: 1,
      created_at: ctx0.nowIso,
      name: 'Smoke Steward',
      whatsapp_norm: '+60123456789',
      email_norm: 'steward@example.com',
      status: 'pending_payment',
      expires_at: new Date(rt.getNowMs() + 48 * 3600000).toISOString(),
      first_receipt_at: '',
      paid_at: '',
      collected_at: '',
      closed_at: '',
      last_reviewed_at: '',
      link_extended_until: '',
      slot_id: 'S1',
      slot_snapshot: JSON.stringify({ slot_id: 'S1', date: '2026-12-10', start: '18:00', end: '20:00', location: 'Block A' }),
      slot_version_booked: 1,
      dest_id: 'D1',
      instructions_version: 1,
      total_sen: 100,
      catalogue_version: 1,
      consent_policy_version: '2026-10-a',
      consent_at: ctx0.nowIso,
      flags: '',
      notes: 'RM1 live smoke test',
      is_test: true,
      op_id: opId
    }]);
  }

  // 2) Smoke Order 1 (Collect path): RM1 payment -> confirm -> 6-digit pickup code collect -> closure
  seedSmokeOrder('ORD-SMOKE-1', '1');
  const ctx1 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  assert.equal(rt.vm.recordPayment_(ctx1, {
    dest_id: 'D1', bank_reference: 'SMOKE-RM1-PAY-1', amount_sen: 100, recorded_by: 'Steward',
    allocations: [{ order_id: 'ORD-SMOKE-1', amount_sen: 100 }]
  }).ok, true);
  assert.equal(rt.vm.confirmPayment_(ctx1, { order_id: 'ORD-SMOKE-1', actor: 'Steward' }).ok, true);
  const pickupCode = rt.vm.derivePickupCode_('ORD-SMOKE-1', ctx1.props.server_secret);
  assert.equal(rt.vm.markCollected_(ctx1, { order_id: 'ORD-SMOKE-1', pickup_code: pickupCode, actor: 'Steward' }).ok, true);
  assert.equal(rt.vm.evaluateOrderClosures_(ctx1).data.closed_count, 1);

  // 3) Smoke Order 2 (Refund path): RM1 payment -> confirm -> committeeCancel_ -> recordRefund_
  seedSmokeOrder('ORD-SMOKE-2', '2');
  const ctx2 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  assert.equal(rt.vm.recordPayment_(ctx2, {
    dest_id: 'D1', bank_reference: 'SMOKE-RM1-PAY-2', amount_sen: 100, recorded_by: 'Steward',
    allocations: [{ order_id: 'ORD-SMOKE-2', amount_sen: 100 }]
  }).ok, true);
  assert.equal(rt.vm.confirmPayment_(ctx2, { order_id: 'ORD-SMOKE-2', actor: 'Steward' }).ok, true);
  assert.equal(rt.vm.committeeCancel_(ctx2, { order_id: 'ORD-SMOKE-2', actor: 'Steward', reason: 'Smoke refund drill' }).ok, true);
  const ref2 = rt.vm.recordRefund_(ctx2, {
    order_id: 'ORD-SMOKE-2', amount_sen: 100, bank_reference: 'SMOKE-RM1-REF-2',
    reason: 'Smoke refund drill', recorded_by: 'Steward'
  });
  assert.equal(ref2.ok, true);
  assert.equal(ref2.data.balances.amount_due, 0);
  assert.equal(ref2.data.balances.refund_owed, 0);

  // Verify final stock (10 - 1 collected = 9) and auditable ledger history retained
  assert.equal(rt.vm.computePhysicalStock_(ctx2)['SKU-TEST-RM1'], 9);
  assert.equal(rt.dumpTable('BankTransactions').filter((t) => t.bank_reference.startsWith('SMOKE-RM1-')).length, 3);
  assert.equal(rt.dumpTable('Allocations').filter((a) => a.order_id.startsWith('ORD-SMOKE-')).length, 3);
});
