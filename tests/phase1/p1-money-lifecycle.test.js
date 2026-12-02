'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPhase1Runtime, seedStandardShop } = require('./harness');

function createTestOrder(rt, reqId, qty = 1, overrides = {}) {
  const body = Object.assign({
    op: 'order.create',
    request_id: reqId,
    quoted_version: 1,
    quoted_total_sen: qty * 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty }],
    name: 'Buyer One',
    whatsapp: '012-3456789',
    email: 'buyer1@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  }, overrides);
  const res = rt.callPost(body);
  assert.equal(res.ok, true);
  return res.data;
}

test('T01: Receipt day 1, review day 6 — stock stays reserved with no silent release', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 1 });

  const { order } = createTestOrder(rt, 'req-t01', 1);
  rt.advanceMs(1 * 86400000);

  const ctx1 = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const up = rt.vm.recordReceiptSubmittedForP1_(ctx1, order.order_id);
  assert.equal(up.ok, true);

  // Advance 6 days (past 48h hold) — payment_submitted never auto-expires
  rt.advanceMs(6 * 86400000);
  const cat = rt.callGet('catalogue');
  const tee = cat.data.skus.find((s) => s.sku_id === 'SG-TEE-M');
  assert.equal(tee.available, 0);
  assert.equal(tee.sellable, false);
});

test('T02, T47: Payment after expiry (no upload) — stays expired with unreconciled_payment; confirm reinstates iff stock free', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 1 });

  const { order: ordA } = createTestOrder(rt, 'req-t02-a', 1);

  // Advance past 48h expiry
  rt.advanceMs(49 * 3600000);

  // Treasurer records payment against expired order (T02)
  const ctxExp = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const rec = rt.vm.recordPayment_(ctxExp, {
    dest_id: 'D1',
    bank_reference: 'REF-T02',
    amount_sen: 4500,
    allocations: [{ order_id: ordA.order_id, amount_sen: 4500 }]
  });
  assert.equal(rec.ok, true);
  const rowA = rt.dumpTable('Orders').find((o) => o.order_id === ordA.order_id);
  assert.equal(rowA.status, 'expired');
  assert.match(rowA.flags, /unreconciled_payment/);

  // Buyer B buys the last unit before confirm_payment (T47)
  const { order: ordB } = createTestOrder(rt, 'req-t47-b', 1, {
    email: 'b@example.com', whatsapp: '013-1112233', name: 'Buyer B'
  });
  assert.ok(ordB.order_id);

  // Confirming expired order A must fail UNAVAILABLE and flag refund_owed
  const ctxConf = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const conf = rt.vm.confirmPayment_(ctxConf, { order_id: ordA.order_id });
  assert.equal(conf.ok, false);
  assert.equal(conf.error.code, 'UNAVAILABLE');
  const rowAAfter = rt.dumpTable('Orders').find((o) => o.order_id === ordA.order_id);
  assert.match(rowAAfter.flags, /refund_owed/);
});

test('T03: Confirm vs expiry race resolved under lock via effective_status', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 1 });

  const { order } = createTestOrder(rt, 'req-t03', 1);
  // Record payment at 49h (after expiry) -> order is effectively expired; confirm succeeds only because stock=1 is free
  rt.advanceMs(49 * 3600000);
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'REF-T03', amount_sen: 4500,
    allocations: [{ order_id: order.order_id, amount_sen: 4500 }]
  });
  const conf = rt.vm.confirmPayment_(ctx, { order_id: order.order_id });
  assert.equal(conf.ok, true);
  assert.equal(conf.data.status, 'paid');
});

test('T21, T54: Duplicate (dest_id, bank_reference) blocks confirmation; override_flag clears duplicate but NEVER over_allocated; refund before confirm', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 5 });

  const { order } = createTestOrder(rt, 'req-t21', 1);
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });

  const p1 = rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'DUP-REF-1', amount_sen: 4500,
    allocations: [{ order_id: order.order_id, amount_sen: 4500 }]
  });
  assert.equal(p1.ok, true);

  // Duplicate reference on same destination raises blocking flag, no double counting
  const pDup = rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'DUP-REF-1', amount_sen: 4500,
    allocations: [{ order_id: order.order_id, amount_sen: 4500 }]
  });
  assert.equal(pDup.ok, false);
  assert.equal(pDup.error.code, 'DUPLICATE_BANK_REFERENCE');

  // Confirmation blocked until duplicate_bank_reference resolved/overridden
  const blockedConf = rt.vm.confirmPayment_(ctx, { order_id: order.order_id });
  assert.equal(blockedConf.ok, false);
  assert.equal(blockedConf.error.code, 'BLOCKING_FLAGS');

  // Cannot override `over_allocated`
  const badOverride = rt.vm.overrideFlag_(ctx, { order_id: order.order_id, flag: 'over_allocated', reason: 'try bypass' });
  assert.equal(badOverride.ok, false);
  assert.equal(badOverride.error.code, 'INVALID_STATE');

  // T54: Partial refund before confirmation reduces net_retained below total_sen -> confirm blocked
  rt.vm.overrideFlag_(ctx, { order_id: order.order_id, flag: 'duplicate_bank_reference', reason: 'verified bank statement' });
  const ref = rt.vm.recordRefund_(ctx, { order_id: order.order_id, amount_sen: 500, reason: 'partial refund before confirm' });
  assert.equal(ref.ok, true);
  assert.equal(ref.data.balances.net_retained, 4000);

  const insuffConf = rt.vm.confirmPayment_(ctx, { order_id: order.order_id });
  assert.equal(insuffConf.ok, false);
  assert.equal(insuffConf.error.code, 'INSUFFICIENT_PAYMENT');
});

test('T22: Two transfers cover one order; one transfer funds two orders; Sigma allocations <= txn enforced', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 10 });

  const { order: o1 } = createTestOrder(rt, 'req-t22-1', 2); // 9000 sen
  const { order: o2 } = createTestOrder(rt, 'req-t22-2', 1, { email: 'b2@example.com', whatsapp: '019-3334444' }); // 4500 sen

  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  // One transfer of 10000 sen funds o1 (5500) and o2 (4500)
  const multiOrder = rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'BIG-TXN', amount_sen: 10000,
    allocations: [
      { order_id: o1.order_id, amount_sen: 5500 },
      { order_id: o2.order_id, amount_sen: 4500 }
    ]
  });
  assert.equal(multiOrder.ok, true);

  // Trying to allocate 1 more sen from BIG-TXN fails OVER_ALLOCATED
  const over = rt.vm.recordPayment_(ctx, {
    txn_id: multiOrder.data.txn_id,
    allocations: [{ order_id: o1.order_id, amount_sen: 1 }]
  });
  assert.equal(over.ok, false);
  assert.equal(over.error.code, 'OVER_ALLOCATED');

  // Second transfer covers remaining 3500 sen of o1
  const second = rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'TOPUP-TXN', amount_sen: 3500,
    allocations: [{ order_id: o1.order_id, amount_sen: 3500 }]
  });
  assert.equal(second.ok, true);

  assert.equal(rt.vm.confirmPayment_(ctx, { order_id: o1.order_id }).ok, true);
  assert.equal(rt.vm.confirmPayment_(ctx, { order_id: o2.order_id }).ok, true);
});

test('T23, T25: Paid from bank record (no receipt); overpayment partly refunded keeps order paid/allocated', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 5 });

  const { order } = createTestOrder(rt, 'req-t23', 1); // 4500 sen
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });

  // T25: Paid from bank record without receipt
  rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'OVERPAY-1', amount_sen: 6000,
    allocations: [{ order_id: order.order_id, amount_sen: 6000 }]
  });
  const conf = rt.vm.confirmPayment_(ctx, { order_id: order.order_id });
  assert.equal(conf.ok, true);
  assert.equal(conf.data.balances.refund_owed, 1500);

  // T23: Partial refund of 1000 sen -> order stays paid, refund_owed=500
  const ref = rt.vm.recordRefund_(ctx, { order_id: order.order_id, amount_sen: 1000, reason: 'partial excess return' });
  assert.equal(ref.ok, true);
  assert.equal(ref.data.balances.refund_owed, 500);
  const ordRow = rt.dumpTable('Orders').find((o) => o.order_id === order.order_id);
  assert.equal(ordRow.status, 'paid');

  // Mark collected requires exact 6-digit pickup code
  const badCollect = rt.vm.markCollected_(ctx, { order_id: order.order_id, pickup_code: '000000' });
  assert.equal(badCollect.ok, false);
  const goodCollect = rt.vm.markCollected_(ctx, { order_id: order.order_id, pickup_code: order.pickup_code });
  assert.equal(goodCollect.ok, true);
});

test('T24: Committee cancel after payment (payment_submitted & paid) releases stock, leaves closed_at empty, sets refund_owed, records refund', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 4 });

  // 1) Order in payment_submitted
  const { order: oSub, token: tokSub } = createTestOrder(rt, 'req-t24-sub', 1); // 4500 sen
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'T24-PAY-SUB', amount_sen: 4500,
    allocations: [{ order_id: oSub.order_id, amount_sen: 4500 }]
  });
  const cSub = rt.vm.committeeCancel_(ctx, { order_id: oSub.order_id, reason: 'buyer_requested_cancel' });
  assert.equal(cSub.ok, true);
  assert.equal(cSub.data.status, 'cancelled');
  assert.equal(cSub.data.balances.refund_owed, 4500);

  // 2) Order in paid
  const { order: oPaid, token: tokPaid } = createTestOrder(rt, 'req-t24-paid', 2, {
    email: 'paid24@example.com', whatsapp: '019-4445566'
  }); // 9000 sen
  rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'T24-PAY-PAID', amount_sen: 9000,
    allocations: [{ order_id: oPaid.order_id, amount_sen: 9000 }]
  });
  assert.equal(rt.vm.confirmPayment_(ctx, { order_id: oPaid.order_id }).ok, true);

  const cPaid = rt.vm.committeeCancel_(ctx, { order_id: oPaid.order_id, reason: 'stock_issue' });
  assert.equal(cPaid.ok, true);
  assert.equal(cPaid.data.status, 'cancelled');
  assert.equal(cPaid.data.balances.refund_owed, 9000);

  // closed_at must NOT be set immediately (stays open for late_evidence_days)
  const ordRows = rt.dumpTable('Orders');
  assert.equal(ordRows.find((o) => o.order_id === oSub.order_id).closed_at, '');
  assert.equal(ordRows.find((o) => o.order_id === oPaid.order_id).closed_at, '');

  // All 4 units released back to catalogue
  const cat = rt.callGet('catalogue');
  assert.equal(cat.data.skus.find((s) => s.sku_id === 'SG-TEE-M').available, 4);

  // Refund clears refund_owed and transitions display_state refund_pending -> refunded
  assert.equal(rt.callPost({ op: 'order.get', order_id: oPaid.order_id, token: tokPaid }).data.order.display_state, 'refund_pending');
  const ref = rt.vm.recordRefund_(ctx, { order_id: oPaid.order_id, amount_sen: 9000, reason: 'cancelled paid order refund' });
  assert.equal(ref.ok, true);
  assert.equal(ref.data.balances.refund_owed, 0);
  assert.equal(rt.callPost({ op: 'order.get', order_id: oPaid.order_id, token: tokPaid }).data.order.display_state, 'refunded');
  assert.equal(rt.callPost({ op: 'order.get', order_id: oSub.order_id, token: tokSub }).data.order.display_state, 'refund_pending');
});

test('T53: recordPayment_ and recordRefund_ allowed on ALL post-active states (expired, cancelled, collected)', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 5 });

  // 1) Collected order receives duplicate/late overpayment -> refund_owed -> refunded
  const { order: oCol } = createTestOrder(rt, 'req-t53-col', 1); // 4500 sen
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'T53-COL-1', amount_sen: 4500,
    allocations: [{ order_id: oCol.order_id, amount_sen: 4500 }]
  });
  assert.equal(rt.vm.confirmPayment_(ctx, { order_id: oCol.order_id }).ok, true);
  assert.equal(rt.vm.markCollected_(ctx, { order_id: oCol.order_id, pickup_code: oCol.pickup_code }).ok, true);

  const lateOnCollected = rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'T53-COL-EXTRA', amount_sen: 4500,
    allocations: [{ order_id: oCol.order_id, amount_sen: 4500 }]
  });
  assert.equal(lateOnCollected.ok, true);
  assert.equal(lateOnCollected.data.orders[0].balances.gross_paid, 9000);
  assert.equal(lateOnCollected.data.orders[0].balances.refund_owed, 4500);
  const refCol = rt.vm.recordRefund_(ctx, { order_id: oCol.order_id, amount_sen: 4500, reason: 'duplicate transfer after collection' });
  assert.equal(refCol.ok, true);
  assert.equal(refCol.data.balances.refund_owed, 0);

  // 2) Cancelled order receives late payment -> refund_owed
  const { order: oCan, token: tokCan } = createTestOrder(rt, 'req-t53-can', 1, { email: 'c53@example.com', whatsapp: '019-5556677' });
  assert.equal(rt.callPost({ op: 'order.cancel', order_id: oCan.order_id, token: tokCan }).ok, true);
  const lateOnCancelled = rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'T53-CAN-LATE', amount_sen: 4500,
    allocations: [{ order_id: oCan.order_id, amount_sen: 4500 }]
  });
  assert.equal(lateOnCancelled.ok, true);
  assert.equal(lateOnCancelled.data.orders[0].balances.refund_owed, 4500);

  // 3) Expired order receives late payment -> unreconciled_payment + refund_owed
  const { order: oExp } = createTestOrder(rt, 'req-t53-exp', 1, { email: 'e53@example.com', whatsapp: '019-7778899' });
  rt.advanceMs(49 * 3600000);
  const ctxExp = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const lateOnExpired = rt.vm.recordPayment_(ctxExp, {
    dest_id: 'D1', bank_reference: 'T53-EXP-LATE', amount_sen: 4500,
    allocations: [{ order_id: oExp.order_id, amount_sen: 4500 }]
  });
  assert.equal(lateOnExpired.ok, true);
  assert.equal(lateOnExpired.data.orders[0].status, 'expired');
  assert.equal(lateOnExpired.data.orders[0].balances.refund_owed, 4500);
});

test('Audit #5 & #7: Buyer order.cancel & order.requestCancel state matrix and public display_state in INVALID_STATE', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 5 });

  const { order: oSub, token: tokSub } = createTestOrder(rt, 'req-mat-1', 1);
  const { order: oPaid, token: tokPaid } = createTestOrder(rt, 'req-mat-2', 1, { email: 'm2@example.com', whatsapp: '019-1002000' });
  const { order: oExp, token: tokExp } = createTestOrder(rt, 'req-mat-3', 1, { email: 'm3@example.com', whatsapp: '019-1003000' });

  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.recordPayment_(ctx, { dest_id: 'D1', bank_reference: 'MAT-1', amount_sen: 4500, allocations: [{ order_id: oSub.order_id, amount_sen: 4500 }] });
  rt.vm.recordPayment_(ctx, { dest_id: 'D1', bank_reference: 'MAT-2', amount_sen: 4500, allocations: [{ order_id: oPaid.order_id, amount_sen: 4500 }] });
  rt.vm.confirmPayment_(ctx, { order_id: oPaid.order_id });

  // requestCancel succeeds on payment_submitted, rejects duplicate, rejects on paid
  const rcOk = rt.callPost({ op: 'order.requestCancel', order_id: oSub.order_id, token: tokSub });
  assert.equal(rcOk.ok, true);
  assert.ok(rcOk.data.order.flags.includes('cancel_requested'));

  const rcDup = rt.callPost({ op: 'order.requestCancel', order_id: oSub.order_id, token: tokSub });
  assert.equal(rcDup.error.code, 'INVALID_STATE');
  assert.equal(rcDup.error.detail.display_state, 'awaiting_verification');

  const rcPaid = rt.callPost({ op: 'order.requestCancel', order_id: oPaid.order_id, token: tokPaid });
  assert.equal(rcPaid.error.code, 'INVALID_STATE');
  assert.equal(rcPaid.error.detail.display_state, 'ready_for_pickup');

  // order.cancel returns INVALID_STATE with public display_state on payment_submitted, paid, collected, expired
  const cSub = rt.callPost({ op: 'order.cancel', order_id: oSub.order_id, token: tokSub });
  assert.equal(cSub.error.code, 'INVALID_STATE');
  assert.equal(cSub.error.detail.display_state, 'awaiting_verification');

  const cPaid = rt.callPost({ op: 'order.cancel', order_id: oPaid.order_id, token: tokPaid });
  assert.equal(cPaid.error.code, 'INVALID_STATE');
  assert.equal(cPaid.error.detail.display_state, 'ready_for_pickup');

  assert.equal(rt.vm.markCollected_(ctx, { order_id: oPaid.order_id, pickup_code: oPaid.pickup_code }).ok, true);
  const cCol = rt.callPost({ op: 'order.cancel', order_id: oPaid.order_id, token: tokPaid });
  assert.equal(cCol.error.code, 'INVALID_STATE');
  assert.equal(cCol.error.detail.display_state, 'collected');

  rt.advanceMs(49 * 3600000);
  const cExp = rt.callPost({ op: 'order.cancel', order_id: oExp.order_id, token: tokExp });
  assert.equal(cExp.error.code, 'INVALID_STATE');
  assert.equal(cExp.error.detail.display_state, 'expired');
});

test('Audit #2 & #9: Money.js crash injection & recovery (recordPayment_, recordRefund_, voidEntry_) and validate-before-mutate', () => {
  // 1) recordPayment_ crash at every seam
  const paymentSeams = [
    { point: 'money_after_op_prepared', expectedStatus: 'voided', expectedPaid: 0 },
    { point: 'money_after_txn_written', expectedStatus: 'voided', expectedPaid: 0 },
    { point: 'money_before_op_commit', expectedStatus: 'committed', expectedPaid: 4500 },
    { point: 'money_after_op_commit', expectedStatus: 'committed', expectedPaid: 4500 }
  ];
  for (const seam of paymentSeams) {
    const rt = createPhase1Runtime();
    seedStandardShop(rt, { teeStock: 5 });
    const { order, token } = createTestOrder(rt, 'req-mcrash-' + seam.point, 1);

    rt.setCrashHook((p) => { if (p === seam.point) throw new Error('CRASH_' + seam.point); });
    assert.throws(() => {
      const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
      rt.vm.recordPayment_(ctx, {
        dest_id: 'D1', bank_reference: 'SEAM-REF', amount_sen: 4500,
        allocations: [{ order_id: order.order_id, amount_sen: 4500 }]
      });
    }, /CRASH_/);
    rt.clearCrashHook();

    // Uncommitted/voided payment must NOT show up in order.get
    if (seam.expectedStatus === 'voided') {
      const preRec = rt.callPost({ op: 'order.get', order_id: order.order_id, token });
      assert.equal(preRec.data.order.amount_due_sen, 4500);
    }

    // Immediate recovery via next recordPayment_ or runRecovery_
    const ctxRec = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
    rt.vm.runRecovery_(ctxRec, { resolveMoneyOpsNow: true });

    const got = rt.callPost({ op: 'order.get', order_id: order.order_id, token });
    assert.equal(got.data.order.amount_due_sen, 4500 - seam.expectedPaid);
    if (seam.expectedStatus === 'committed') {
      assert.equal(got.data.order.display_state, 'awaiting_verification');
    } else {
      // Retrying with the exact same (dest_id, bank_reference) after void MUST succeed without DUPLICATE_BANK_REFERENCE
      const retry = rt.vm.recordPayment_(ctxRec, {
        dest_id: 'D1', bank_reference: 'SEAM-REF', amount_sen: 4500,
        allocations: [{ order_id: order.order_id, amount_sen: 4500 }]
      });
      assert.equal(retry.ok, true);
    }
  }

  // 2) voidEntry_ mid-loop crash + Audit #9 validate-before-mutate in recordRefund_
  const rt2 = createPhase1Runtime();
  seedStandardShop(rt2, { teeStock: 5 });
  const { order: ord2, token: tok2 } = createTestOrder(rt2, 'req-void-crash', 1);
  const ctx2 = rt2.vm.createExecContext_({ nowMs: rt2.getNowMs() });
  const payRes = rt2.vm.recordPayment_(ctx2, {
    dest_id: 'D1', bank_reference: 'VOID-CRASH-REF', amount_sen: 4500,
    allocations: [{ order_id: ord2.order_id, amount_sen: 4500 }]
  });

  // Audit #9: Exceeding refund with duplicate bank_reference fails BEFORE mutating flags
  const badRef = rt2.vm.recordRefund_(ctx2, {
    order_id: ord2.order_id, amount_sen: 9000, override_exceeding: true,
    reason: 'try', dest_id: 'D1', bank_reference: 'VOID-CRASH-REF'
  });
  assert.equal(badRef.ok, false);
  assert.equal(badRef.error.code, 'DUPLICATE_BANK_REFERENCE');
  assert.equal(rt2.dumpTable('Orders')[0].flags, '');

  // Crash voidEntry_ right after voiding BankTransaction (before Allocations loop)
  rt2.setCrashHook((p) => { if (p === 'void_after_txn_voided') throw new Error('CRASH_VOID_TXN'); });
  assert.throws(() => {
    rt2.vm.voidEntry_(ctx2, { txn_id: payRes.data.txn_id, reason: 'bounced' });
  }, /CRASH_VOID_TXN/);
  rt2.clearCrashHook();

  // Balances immediately exclude allocations of voided txn, and runRecovery_ cascade-voids them
  const gotVoided = rt2.callPost({ op: 'order.get', order_id: ord2.order_id, token: tok2 });
  assert.equal(gotVoided.data.order.amount_due_sen, 4500);
  const recSummary = rt2.vm.runRecovery_(ctx2, { resolveMoneyOpsNow: true });
  assert.equal(recSummary.cascade_voided_allocs, 1);
});

test('T52: Partial payment near expiry moves pending_payment to payment_submitted and preserves hold', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 1 });

  const { order } = createTestOrder(rt, 'req-t52', 1); // 4500 sen
  rt.advanceMs(47 * 3600000); // 1h before expiry

  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const partial = rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'PARTIAL-1', amount_sen: 2000,
    allocations: [{ order_id: order.order_id, amount_sen: 2000 }]
  });
  assert.equal(partial.ok, true);
  assert.equal(partial.data.orders[0].status, 'payment_submitted');

  // Advance past original 48h expiry -> still payment_submitted, stock still held
  rt.advanceMs(10 * 3600000);
  const cat = rt.callGet('catalogue');
  assert.equal(cat.data.skus.find((s) => s.sku_id === 'SG-TEE-M').available, 0);
});
