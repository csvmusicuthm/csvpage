'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPhase1Runtime, seedStandardShop } = require('./harness');

function makeCheckoutBody(overrides = {}) {
  return Object.assign({
    op: 'order.create',
    request_id: 'req-uuid-' + Math.random().toString(16).slice(2),
    quoted_version: 1,
    quoted_total_sen: 9000,
    lines: [{ sku_id: 'SG-TEE-M', qty: 2 }],
    name: 'Alice Tan',
    whatsapp: '012-3456789',
    email: 'alice@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  }, overrides);
}

test('T04: Two buyers race for last unit — one wins, one gets UNAVAILABLE with zero writes', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 1, bagStock: 0 });

  const r1 = rt.callPost(makeCheckoutBody({ request_id: 'req-b1', lines: [{ sku_id: 'SG-TEE-M', qty: 1 }], quoted_total_sen: 4500 }));
  assert.equal(r1.ok, true);

  const r2 = rt.callPost(makeCheckoutBody({
    request_id: 'req-b2', lines: [{ sku_id: 'SG-TEE-M', qty: 1 }], quoted_total_sen: 4500,
    name: 'Bob', whatsapp: '013-9876543', email: 'bob@example.com'
  }));
  assert.equal(r2.ok, false);
  assert.equal(r2.error.code, 'UNAVAILABLE');
  assert.equal(rt.dumpTable('Orders').length, 1);
});

test('T05: Crash between OrderLines and Orders header exposes nothing and recovery cleans orphans', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 2 });

  rt.setCrashHook((point) => {
    if (point === 'after_order_lines') throw new Error('INJECTED_CRASH_AFTER_LINES');
  });

  const crashed = rt.callPost(makeCheckoutBody({ request_id: 'req-t05', lines: [{ sku_id: 'SG-TEE-M', qty: 2 }], quoted_total_sen: 9000 }));
  assert.equal(crashed.ok, false);
  assert.equal(crashed.error.code, 'INTERNAL');
  assert.equal(rt.dumpTable('Orders').length, 0);
  assert.equal(rt.dumpTable('OrderLines').length, 1);

  rt.clearCrashHook();
  // Orphaned lines do NOT reduce public availability
  const cat = rt.callGet('catalogue');
  const tee = cat.data.skus.find((s) => s.sku_id === 'SG-TEE-M');
  assert.equal(tee.available, 2);

  // Advance past recovery_age_minutes and retry with same request_id
  rt.advanceMs(3 * 60000);
  const retry = rt.callPost(makeCheckoutBody({ request_id: 'req-t05', lines: [{ sku_id: 'SG-TEE-M', qty: 2 }], quoted_total_sen: 9000 }));
  assert.equal(retry.ok, true);
  assert.equal(rt.dumpTable('Orders').length, 1);
  assert.equal(rt.dumpTable('OrderLines').length, 1);
});

test('T06, T07, T09, T51 (C3 carry-forwards): Replay returns same order/token even if closed; conflict rejects; order.find generic', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  const req = makeCheckoutBody({ request_id: 'req-c3-idemp' });
  const first = rt.callPost(req);
  assert.equal(first.ok, true);
  assert.ok(first.data.token);
  assert.equal(first.data.order.pickup_code.length, 6);

  // T07: Same request_id with different cart (or different trimmed name) -> REQUEST_CONFLICT
  const conflict = rt.callPost(makeCheckoutBody({ request_id: 'req-c3-idemp', name: 'Different Name' }));
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.code, 'REQUEST_CONFLICT');
  assert.equal(rt.dumpTable('Orders').length, 1);

  // T09: Close shop, then replay with original request_id -> still recovers original order & token!
  rt.setConfig('shop_open', 'false');
  const replayClosed = rt.callPost(req);
  assert.equal(replayClosed.ok, true);
  assert.equal(replayClosed.data.order.order_id, first.data.order.order_id);
  assert.equal(replayClosed.data.token, first.data.token);

  // T51: order.find returns identical generic message for matched & unmatched contacts
  const f1 = rt.callPost({ op: 'order.find', contact: 'alice@example.com' });
  const f2 = rt.callPost({ op: 'order.find', contact: 'nobody@example.com' });
  assert.equal(f1.ok, true);
  assert.equal(f2.ok, true);
  assert.equal(f1.data.message, f2.data.message);
});

test('T10: Multi-item order with one unavailable line reserves nothing and reports failing line', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 5, bagStock: 1 });

  const res = rt.callPost(makeCheckoutBody({
    request_id: 'req-t10',
    lines: [{ sku_id: 'SG-TEE-M', qty: 2 }, { sku_id: 'SG-BAG', qty: 2 }],
    quoted_total_sen: 15000
  }));
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'UNAVAILABLE');
  assert.deepEqual(res.error.detail.lines, [{ sku_id: 'SG-BAG', available: 1 }]);
  assert.equal(rt.dumpTable('Orders').length, 0);
  assert.equal(rt.dumpTable('OrderLines').length, 0);
});

test('T11, T16, T17: Direct calls (理事服, archived collection, tampered totals, staff ops) rejected; allowlist enforced; blank != 0', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  // T16: Catalogue allowlist excludes LISHIFU-M, internal stock fields, and marks NO-PRICE-SKU/ARCH-ITEM unsellable
  const preLock = rt.stats.lockAttempts;
  const preFlush = rt.stats.flushCalls;
  const cat = rt.callGet('catalogue');
  assert.equal(cat.ok, true);
  assert.equal(rt.stats.lockAttempts, preLock, 'catalogue must take NO ScriptLock');
  assert.equal(rt.stats.flushCalls, preFlush, 'catalogue must call NO flush()');
  assert.equal(cat.data.policy_version, '2026-10-a');
  assert.equal(cat.data.text.privacy_notice.ms, 'Privasi');

  const ids = cat.data.skus.map((s) => s.sku_id);
  assert.equal(ids.includes('LISHIFU-M'), false);
  const tee = cat.data.skus.find((s) => s.sku_id === 'SG-TEE-M');
  assert.equal(tee.physical, undefined);
  assert.equal(tee.reserved, undefined);

  // T17: Blank price / unknown stock -> sellable=false, available=0
  const noPrice = cat.data.skus.find((s) => s.sku_id === 'NO-PRICE-SKU');
  const arch = cat.data.skus.find((s) => s.sku_id === 'ARCH-ITEM');
  assert.equal(noPrice.sellable, false);
  assert.equal(noPrice.available, 0);
  assert.equal(arch.sellable, false);

  // T11: Direct order for 理事服 rejected
  const lsf = rt.callPost(makeCheckoutBody({ request_id: 'req-lsf', lines: [{ sku_id: 'LISHIFU-M', qty: 1 }], quoted_total_sen: 5000 }));
  assert.equal(lsf.ok, false);
  assert.equal(lsf.error.code, 'INVALID_INPUT');

  // T11: Tampered status/paid fields ignored and tampered total rejected as PRICE_CHANGED
  const tampered = rt.callPost(makeCheckoutBody({
    request_id: 'req-tamper', lines: [{ sku_id: 'SG-TEE-M', qty: 2 }], quoted_total_sen: 100, status: 'paid', paid: true
  }));
  assert.equal(tampered.ok, false);
  assert.equal(tampered.error.code, 'PRICE_CHANGED');

  // T11: Staff/internal op routed to doPost rejected as UNKNOWN_OP
  const staffAttempt = rt.callPost({ op: 'record_payment', order_id: 'ORD-1', amount_sen: 100 });
  assert.equal(staffAttempt.ok, false);
  assert.equal(staffAttempt.error.code, 'UNKNOWN_OP');
});

test('T12, T50: PRICE_CHANGED returns unit_price_sen with zero writes, reconfirm succeeds with same request_id', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  const reqId = 'req-t12';
  const stale = rt.callPost(makeCheckoutBody({ request_id: reqId, quoted_version: 1, quoted_total_sen: 5000 }));
  assert.equal(stale.ok, false);
  assert.equal(stale.error.code, 'PRICE_CHANGED');
  assert.equal(stale.error.detail.total_sen, 9000);
  assert.equal(stale.error.detail.lines[0].unit_price_sen, 4500);
  assert.equal(rt.dumpTable('Orders').length, 0);

  const reconfirm = rt.callPost(makeCheckoutBody({ request_id: reqId, quoted_version: 1, quoted_total_sen: 9000 }));
  assert.equal(reconfirm.ok, true);
  assert.equal(rt.dumpTable('Orders').length, 1);
});

test('T13, T14, T56: Server-side contact/unit caps, Malaysian phone validation, uploads never blocked by checkout cap', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 20 });

  // T13: Non-Malaysian phone rejected
  const intl = rt.callPost(makeCheckoutBody({ request_id: 'req-intl', whatsapp: '+6591234567' }));
  assert.equal(intl.ok, false);
  assert.equal(intl.error.code, 'INVALID_INPUT');

  // T14: Unit cap enforced server-side
  const overUnits = rt.callPost(makeCheckoutBody({ request_id: 'req-units', lines: [{ sku_id: 'SG-TEE-M', qty: 21 }], quoted_total_sen: 94500 }));
  assert.equal(overUnits.ok, false);
  assert.equal(overUnits.error.code, 'LIMIT_REACHED');

  // T56: Two pending orders reach pending cap (2), 3rd blocked; then upload receipts on existing orders still allowed!
  const o1 = rt.callPost(makeCheckoutBody({ request_id: 'req-c1', lines: [{ sku_id: 'SG-TEE-M', qty: 1 }], quoted_total_sen: 4500 }));
  const o2 = rt.callPost(makeCheckoutBody({ request_id: 'req-c2', lines: [{ sku_id: 'SG-TEE-M', qty: 1 }], quoted_total_sen: 4500 }));
  assert.equal(o1.ok && o2.ok, true);

  const o3 = rt.callPost(makeCheckoutBody({ request_id: 'req-c3', lines: [{ sku_id: 'SG-TEE-M', qty: 1 }], quoted_total_sen: 4500 }));
  assert.equal(o3.ok, false);
  assert.equal(o3.error.code, 'LIMIT_REACHED');

  // Receipts on both existing orders succeed even though checkout cap is reached (T56)
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const up1 = rt.vm.recordReceiptSubmittedForP1_(ctx, o1.data.order.order_id);
  const up2 = rt.vm.recordReceiptSubmittedForP1_(ctx, o2.data.order.order_id);
  assert.equal(up1.ok && up2.ok, true);
});

test('T15: Uniform TOKEN_INVALID on unknown/forged/expired order; order.get takes NO lock and fetches QR outside lock', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  const created = rt.callPost(makeCheckoutBody({ request_id: 'req-t15' }));
  assert.equal(created.ok, true);
  assert.equal(rt.stats.driveReadsInsideLock, 0, 'QR Drive fetch must happen outside ScriptLock');

  const oid = created.data.order.order_id;
  const tok = created.data.token;

  const lockBefore = rt.stats.lockAttempts;
  const flushBefore = rt.stats.flushCalls;
  const got = rt.callPost({ op: 'order.get', order_id: oid, token: tok });
  assert.equal(got.ok, true);
  assert.equal(rt.stats.lockAttempts, lockBefore, 'order.get must take NO ScriptLock');
  assert.equal(rt.stats.flushCalls, flushBefore, 'order.get must call NO flush()');
  assert.deepEqual(got.data.order, created.data.order, 'order.create and order.get order shapes must match');

  const badTok = rt.callPost({ op: 'order.get', order_id: oid, token: 'forged-token' });
  const unknownOrd = rt.callPost({ op: 'order.get', order_id: 'ORD-NONEXISTENT', token: tok });
  assert.equal(badTok.error.code, 'TOKEN_INVALID');
  assert.equal(unknownOrd.error.code, 'TOKEN_INVALID');
  assert.equal(badTok.error.message, unknownOrd.error.message);
});

test('T18: Closed shop blocks new orders (bypassing stale cache), while existing links/retries still work', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  const created = rt.callPost(makeCheckoutBody({ request_id: 'req-t18-pre' }));
  assert.equal(created.ok, true);

  // Populate catalogue cache while shop is open
  const catOpen = rt.callGet('catalogue');
  assert.equal(catOpen.data.shop.state, 'open');

  // Close shop in Config without clearing CacheService
  rt.setConfig('shop_open', 'false');

  // New order MUST bypass cache and reject with SHOP_CLOSED
  const blocked = rt.callPost(makeCheckoutBody({ request_id: 'req-t18-new', email: 'other@example.com', whatsapp: '019-1112222' }));
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.code, 'SHOP_CLOSED');

  // Existing order link still works
  const got = rt.callPost({ op: 'order.get', order_id: created.data.order.order_id, token: created.data.token });
  assert.equal(got.ok, true);
});

test('T19: Physical below commitments creates negative availability shortage in Health and blocks SKU', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 2 });

  const o1 = rt.callPost(makeCheckoutBody({ request_id: 'req-t19', lines: [{ sku_id: 'SG-TEE-M', qty: 2 }], quoted_total_sen: 9000 }));
  assert.equal(o1.ok, true);

  // Admin adjusts physical stock down by 1 -> physical=1, reserved=2, available=-1
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.adjustStock_(ctx, { entries: [{ sku_id: 'SG-TEE-M', delta: -1, reason: 'damaged' }] });

  const cat = rt.callGet('catalogue');
  const tee = cat.data.skus.find((s) => s.sku_id === 'SG-TEE-M');
  assert.equal(tee.available, 0);
  assert.equal(tee.sellable, false);

  // Attempt new order -> UNAVAILABLE + Health shortage alert listing affected order
  const o2 = rt.callPost(makeCheckoutBody({
    request_id: 'req-t19-b', lines: [{ sku_id: 'SG-TEE-M', qty: 1 }], quoted_total_sen: 4500,
    email: 'b@example.com', whatsapp: '019-2223333'
  }));
  assert.equal(o2.ok, false);
  assert.equal(o2.error.code, 'UNAVAILABLE');
  const health = rt.dumpTable('Health').find((h) => h.alert_key === 'shortage:SG-TEE-M');
  assert.ok(health);
  assert.match(health.detail, new RegExp(o1.data.order.order_id));
});

test('T20: ScriptLock contention retries once then returns clean BUSY with zero partial state', () => {
  const rt = createPhase1Runtime({ lockBusy: true });
  seedStandardShop(rt);

  const res = rt.callPost(makeCheckoutBody({ request_id: 'req-t20' }));
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'BUSY');
  assert.equal(rt.stats.lockAttempts, 2, 'must wait 30s and retry once');
  assert.equal(rt.dumpTable('Orders').length, 0);
});

test('T49: Header commits, crash after header — retry finds order and records TransitionLog', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  rt.setCrashHook((point) => {
    if (point === 'after_order_header') throw new Error('CRASH_AFTER_HEADER');
  });

  const req = makeCheckoutBody({ request_id: 'req-t49' });
  const crashed = rt.callPost(req);
  assert.equal(crashed.ok, false);
  assert.equal(crashed.error.code, 'INTERNAL');
  assert.equal(rt.dumpTable('Orders').length, 1);

  rt.clearCrashHook();
  const recovered = rt.callPost(req);
  assert.equal(recovered.ok, true);
  assert.equal(recovered.data.order.order_id, rt.dumpTable('Orders')[0].order_id);
  const tl = rt.dumpTable('TransitionLog').find((t) => t.order_id === recovered.data.order.order_id);
  assert.equal(tl.to_status, 'pending_payment');
});

test('T64: Malformed JSON / unhandled platform error returns safe JSON envelope (non-JSON handled safely)', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  const badJson = rt.callPost('{not-valid-json');
  assert.equal(badJson.ok, false);
  assert.equal(badJson.error.code, 'INVALID_INPUT');

  const badGet = rt.callGet('nonexistent');
  assert.equal(badGet.ok, false);
  assert.equal(badGet.error.code, 'UNKNOWN_OP');

  // SHOP_PAUSED hides internal pause reasons (e.g. abuse) from public detail
  rt.setConfig('abuse_pause', 'true');
  const paused = rt.callPost(makeCheckoutBody({ request_id: 'req-paused' }));
  assert.equal(paused.ok, false);
  assert.equal(paused.error.code, 'SHOP_PAUSED');
  assert.deepEqual(paused.error.detail, {});
});

test('Audit #6, #8, #10, #11: ready_for_pickup slot end (+08:00), after_order_header_before_transition, needs_new_slot, uploadReceipt stub', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  // Audit #8: Crash between Orders header and TransitionLog
  rt.setCrashHook((p) => {
    if (p === 'after_order_header_before_transition') throw new Error('CRASH_BEFORE_TL');
  });
  const req = makeCheckoutBody({ request_id: 'req-tl-seam' });
  const crashed = rt.callPost(req);
  assert.equal(crashed.ok, false);
  assert.equal(crashed.error.code, 'INTERNAL');
  rt.clearCrashHook();

  const recovered = rt.callPost(req);
  assert.equal(recovered.ok, true);
  const oid = recovered.data.order.order_id;
  const tok = recovered.data.token;

  // Confirm payment so order becomes paid
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.recordPayment_(ctx, {
    dest_id: 'D1', bank_reference: 'PAY-SLOT-1', amount_sen: 9000,
    allocations: [{ order_id: oid, amount_sen: 9000 }]
  });
  assert.equal(rt.vm.confirmPayment_(ctx, { order_id: oid }).ok, true);

  // Audit #6: Slot S1 has booking_cutoff 2026-12-09T18:00:00Z, slot date=2026-12-10, end=20:00 (+08:00 = 12:00:00Z)
  // Between booking_cutoff and slotEnd -> MUST be ready_for_pickup
  rt.setNowMs(Date.parse('2026-12-10T10:00:00.000Z')); // 18:00 +08:00 (past cutoff, before 20:00 +08:00)
  const ready = rt.callPost({ op: 'order.get', order_id: oid, token: tok });
  assert.equal(ready.ok, true);
  assert.equal(ready.data.order.display_state, 'ready_for_pickup');

  // At or after slotEnd -> switches to 'paid'
  rt.setNowMs(Date.parse('2026-12-10T12:00:00.000Z')); // 20:00 +08:00
  const pastSlot = rt.callPost({ op: 'order.get', order_id: oid, token: tok });
  assert.equal(pastSlot.data.order.display_state, 'paid');

  // Audit #10: Slot version mismatch -> unified needs_new_slot & reschedule allowed past old cutoff
  const slotsSheet = rt.sheets.Slots._rawRows;
  slotsSheet[1][8] = 2; // bump S1 version from 1 to 2
  const needsSlot = rt.callPost({ op: 'order.get', order_id: oid, token: tok });
  assert.equal(needsSlot.data.order.display_state, 'needs_new_slot');
  assert.equal(needsSlot.data.order.can.reschedule, true);

  const resched = rt.callPost({ op: 'order.reschedule', order_id: oid, token: tok, slot_id: 'S2' });
  assert.equal(resched.ok, true);
  assert.equal(resched.data.order.slot.slot_id, 'S2');

  // Audit #11: order.uploadReceipt authenticates first (TOKEN_INVALID on forged, INVALID_STATE on paid order)
  const pngB64 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64');
  const badUp = rt.callPost({ op: 'order.uploadReceipt', order_id: oid, token: 'bad', mime_type: 'image/png', file_base64: pngB64 });
  assert.equal(badUp.error.code, 'TOKEN_INVALID');
  const stubUp = rt.callPost({ op: 'order.uploadReceipt', order_id: oid, token: tok, mime_type: 'image/png', file_base64: pngB64 });
  assert.equal(stubUp.error.code, 'INVALID_STATE');
});
