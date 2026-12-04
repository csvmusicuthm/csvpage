'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPhase1Runtime } = require('./harness');

test('V8 flat global namespace: zero import/export/require across apps-script/*.js', () => {
  const rt = createPhase1Runtime();
  assert.equal(typeof rt.vm.createExecContext_, 'function');
  assert.equal(typeof rt.vm.deriveOrderToken_, 'function');
  assert.equal(typeof rt.vm.executeStockOperation_, 'function');
});

test('Sheets.js: single-read ScriptProperties, cached tab handles, batched writes, formula escaping', () => {
  const rt = createPhase1Runtime();
  const ctx = rt.vm.createExecContext_({ nowMs: Date.parse('2026-12-02T08:00:00.000Z') });

  // PropertiesService read exactly once per execution context
  assert.equal(rt.stats.getPropertiesCalls, 1);

  rt.vm.appendRows_(ctx, 'StockLedger', [
    { entry_id: 'SL-1', op_id: 'OP-1', time: ctx.nowIso, sku_id: 'SG-TEE-M', delta: 10, reason: '=SUM(A1)' },
    { entry_id: 'SL-2', op_id: 'OP-1', time: ctx.nowIso, sku_id: 'SG-BAG', delta: -5, reason: '+cmd|calc' }
  ]);
  rt.vm.readTable_(ctx, 'StockLedger');

  // Batched into 1 setValues call and 1 cached getSheetByName lookup for StockLedger
  assert.equal(rt.stats.setValuesCalls, 1);
  assert.equal(rt.stats.getSheetByNameCalls, 1);

  const ledger = rt.dumpTable('StockLedger');
  assert.equal(ledger[0].reason, "'=SUM(A1)");
  assert.equal(ledger[1].reason, "'+cmd|calc");
  assert.equal(ledger[1].delta, -5); // numeric negative preserved
});

test('Security.js (T15, T13, T07/T12): HMAC tokens, pickup codes, phone/email normalization, fingerprint, link expiry', () => {
  const rt = createPhase1Runtime();
  const secret = 'test-phase1-server-secret-do-not-use-in-prod';

  // T15: HMAC token derivation + verification + distinct 6-digit pickup code
  const tok1 = rt.vm.deriveOrderToken_('ORD-001', 1, secret);
  const tok2 = rt.vm.deriveOrderToken_('ORD-001', 2, secret);
  assert.notEqual(tok1, tok2);
  assert.equal(rt.vm.verifyOrderToken_('ORD-001', 1, tok1, secret), true);
  assert.equal(rt.vm.verifyOrderToken_('ORD-001', 2, tok1, secret), false);
  assert.equal(rt.vm.verifyOrderToken_('', '', tok1, secret), false);

  const pickup = rt.vm.derivePickupCode_('ORD-001', secret);
  assert.match(pickup, /^\d{6}$/);
  assert.notEqual(pickup, 'ORD-001');

  // T13: Malaysian mobile normalization + international rejection + duplicate SKU aggregation
  assert.equal(rt.vm.normalizeMalaysiaPhone_('012-345 6789'), '+60123456789');
  assert.equal(rt.vm.normalizeMalaysiaPhone_('601112345678'), '+601112345678');
  assert.equal(rt.vm.normalizeMalaysiaPhone_('+60198765432'), '+60198765432');
  assert.equal(rt.vm.normalizeMalaysiaPhone_('+6591234567'), null);
  assert.equal(rt.vm.normalizeMalaysiaPhone_('+14155551234'), null);
  assert.equal(rt.vm.normalizeEmail_('  Buyer@Example.COM '), 'buyer@example.com');

  const agg = rt.vm.aggregateLines_([
    { sku_id: 'SG-PIN', qty: 2 },
    { sku_id: 'SG-BAG', qty: 1 },
    { sku_id: 'SG-PIN', qty: 3 }
  ]);
  assert.deepEqual(Array.from(agg, (x) => ({ sku_id: x.sku_id, qty: x.qty })), [
    { sku_id: 'SG-BAG', qty: 1 },
    { sku_id: 'SG-PIN', qty: 5 }
  ]);

  // Fingerprint includes trimmed name, excludes quote fields
  const fpA = rt.vm.computeCheckoutFingerprint_(agg, '  Alice ', '+60123456789', 'a@b.com', 'S1');
  const fpB = rt.vm.computeCheckoutFingerprint_(agg, 'Alice', '+60123456789', 'a@b.com', 'S1');
  const fpC = rt.vm.computeCheckoutFingerprint_(agg, 'Bob', '+60123456789', 'a@b.com', 'S1');
  assert.equal(fpA, fpB);
  assert.notEqual(fpA, fpC);

  // Link access expiry: max(closed_at + 30d, link_extended_until) capped at closed_at + 90d
  const closedAt = '2026-10-01T00:00:00.000Z';
  const dayMs = 86400000;
  const closedMs = Date.parse(closedAt);
  const order = { closed_at: closedAt, link_extended_until: '' };
  assert.equal(rt.vm.isLinkAccessible_(order, closedMs + 29 * dayMs, {}), true);
  assert.equal(rt.vm.isLinkAccessible_(order, closedMs + 31 * dayMs, {}), false);

  order.link_extended_until = new Date(closedMs + 40 * dayMs).toISOString();
  assert.equal(rt.vm.isLinkAccessible_(order, closedMs + 35 * dayMs, {}), true);
  assert.equal(rt.vm.isLinkAccessible_(order, closedMs + 90 * dayMs, {}), false);
});

test('Operations.js (T08, T46): 3-SKU collection crash injection after every ledger line and commit', () => {
  const crashStages = [
    { point: 'after_op_prepared', expectedOutcome: 'voided', expectedDelta: 0 },
    { point: 'after_ledger_line', index: 0, expectedOutcome: 'voided', expectedDelta: 0 },
    { point: 'after_ledger_line', index: 1, expectedOutcome: 'voided', expectedDelta: 0 },
    { point: 'after_ledger_line', index: 2, expectedOutcome: 'committed', expectedDelta: -1 },
    { point: 'before_op_commit', expectedOutcome: 'committed', expectedDelta: -1 },
    { point: 'after_op_commit', expectedOutcome: 'committed', expectedDelta: -1 }
  ];

  for (const stage of crashStages) {
    const rt = createPhase1Runtime();
    const baseTime = Date.parse('2026-12-02T08:00:00.000Z');
    const ctx0 = rt.vm.createExecContext_({ nowMs: baseTime });

    // Seed opening stock: 10 units each of 3 SKUs
    rt.vm.executeStockOperation_(ctx0, {
      type: 'opening',
      ref: 'OPEN-1',
      entries: [
        { sku_id: 'SKU-A', delta: 10, reason: 'opening' },
        { sku_id: 'SKU-B', delta: 10, reason: 'opening' },
        { sku_id: 'SKU-C', delta: 10, reason: 'opening' }
      ]
    });

    rt.seedRows('Orders', [{
      order_id: 'ORD-100',
      request_id: 'REQ-100',
      status: 'paid',
      created_at: '2026-12-02T07:00:00.000Z'
    }]);

    rt.setCrashHook((point, detail) => {
      if (point === stage.point && (stage.index === undefined || detail.index === stage.index)) {
        throw new Error(`INJECTED_CRASH:${point}:${detail.index}`);
      }
    });

    const ctxCrash = rt.vm.createExecContext_({ nowMs: baseTime + 1000 });
    if (stage.point === 'after_op_commit') {
      assert.throws(() => rt.vm.executeStockOperation_(ctxCrash, {
        type: 'collect',
        ref: 'ORD-100',
        entries: [
          { sku_id: 'SKU-A', delta: -1, reason: 'collect' },
          { sku_id: 'SKU-B', delta: -1, reason: 'collect' },
          { sku_id: 'SKU-C', delta: -1, reason: 'collect' }
        ]
      }), /INJECTED_CRASH/);
    } else {
      assert.throws(() => rt.vm.executeStockOperation_(ctxCrash, {
        type: 'collect',
        ref: 'ORD-100',
        entries: [
          { sku_id: 'SKU-A', delta: -1, reason: 'collect' },
          { sku_id: 'SKU-B', delta: -1, reason: 'collect' },
          { sku_id: 'SKU-C', delta: -1, reason: 'collect' }
        ]
      }), /INJECTED_CRASH/);
    }

    rt.clearCrashHook();

    // Run recovery 3 minutes later (> recovery_age_minutes=2)
    const ctxRec = rt.vm.createExecContext_({ nowMs: baseTime + 5 * 60000 });
    rt.vm.runRecovery_(ctxRec);

    const ops = rt.dumpTable('Operations').filter((o) => o.type === 'collect');
    assert.equal(ops.length, 1);
    assert.equal(ops[0].status, stage.expectedOutcome);

    const phys = rt.vm.computePhysicalStock_(ctxRec);
    assert.equal(phys['SKU-A'], 10 + stage.expectedDelta);
    assert.equal(phys['SKU-B'], 10 + stage.expectedDelta);
    assert.equal(phys['SKU-C'], 10 + stage.expectedDelta);

    // If committed, Orders.status cache repaired & retry is idempotent (1 deduction total)
    const orders = rt.dumpTable('Orders');
    if (stage.expectedOutcome === 'committed') {
      assert.equal(orders[0].status, 'collected');
      const retry = rt.vm.executeStockOperation_(ctxRec, {
        type: 'collect',
        ref: 'ORD-100',
        entries: [
          { sku_id: 'SKU-A', delta: -1, reason: 'collect' },
          { sku_id: 'SKU-B', delta: -1, reason: 'collect' },
          { sku_id: 'SKU-C', delta: -1, reason: 'collect' }
        ]
      });
      assert.equal(retry.already_committed, true);
      const physAfterRetry = rt.vm.computePhysicalStock_(ctxRec);
      assert.equal(physAfterRetry['SKU-A'], 9);
    } else {
      assert.equal(orders[0].status, 'paid');
    }
  }
});

test('Operations.js (T05 + Integrity Freeze): orphan OrderLines cleanup and corrupt prepared op freeze', () => {
  const rt = createPhase1Runtime();
  const baseTime = Date.parse('2026-12-02T08:00:00.000Z');

  // Seed orphan OrderLines (crash between OrderLines and Orders header)
  rt.seedRows('OrderLines', [
    { line_id: 'OL-1', order_id: 'ORD-GHOST', op_id: 'OP-GHOST', sku_id: 'SKU-X', qty: 2, created_at: '2026-12-02T07:50:00.000Z' },
    { line_id: 'OL-2', order_id: 'ORD-REAL', op_id: 'OP-REAL', sku_id: 'SKU-X', qty: 1, created_at: '2026-12-02T07:50:00.000Z' }
  ]);
  rt.seedRows('Orders', [
    { order_id: 'ORD-REAL', request_id: 'REQ-REAL', op_id: 'OP-REAL', status: 'pending_payment', created_at: '2026-12-02T07:50:00.000Z' }
  ]);

  // Seed corrupt prepared op (actual 2 lines > expected_lines 1)
  rt.seedRows('Operations', [
    { op_id: 'OP-BAD', type: 'adjust', ref: 'ADJ-1', status: 'prepared', expected_lines: 1, created_at: '2026-12-02T07:50:00.000Z' }
  ]);
  rt.seedRows('StockLedger', [
    { entry_id: 'SL-BAD-1', op_id: 'OP-BAD', time: '2026-12-02T07:50:00.000Z', sku_id: 'SKU-X', delta: -1, reason: 'adjust' },
    { entry_id: 'SL-BAD-2', op_id: 'OP-BAD', time: '2026-12-02T07:50:00.000Z', sku_id: 'SKU-X', delta: -1, reason: 'adjust' }
  ]);

  const ctx = rt.vm.createExecContext_({ nowMs: baseTime });
  const summary = rt.vm.runRecovery_(ctx);

  assert.equal(summary.orphan_lines_cleaned, 1);
  assert.equal(summary.unresolved, 1);

  const remainingLines = rt.dumpTable('OrderLines');
  assert.equal(remainingLines.length, 1);
  assert.equal(remainingLines[0].order_id, 'ORD-REAL');

  const frozen = rt.vm.getIntegrityFrozenSkus_(ctx);
  assert.equal(frozen['SKU-X'], true);
});

test('Audit #1: Rapid collect retry within recovery_age_minutes resolves prepared op without double deduction', () => {
  const rt = createPhase1Runtime();
  const baseTime = Date.parse('2026-12-02T08:00:00.000Z');
  const ctx0 = rt.vm.createExecContext_({ nowMs: baseTime });

  rt.vm.executeStockOperation_(ctx0, {
    type: 'opening',
    ref: 'OPEN-RAPID',
    entries: [
      { sku_id: 'SKU-A', delta: 10, reason: 'opening' },
      { sku_id: 'SKU-B', delta: 10, reason: 'opening' },
      { sku_id: 'SKU-C', delta: 10, reason: 'opening' }
    ]
  });
  rt.seedRows('Orders', [{
    order_id: 'ORD-RAPID', request_id: 'REQ-RAPID', op_id: 'OP-ORD-RAPID',
    status: 'paid', created_at: '2026-12-02T07:00:00.000Z'
  }]);
  rt.seedRows('OrderLines', [
    { line_id: 'OL-1', order_id: 'ORD-RAPID', op_id: 'OP-ORD-RAPID', sku_id: 'SKU-A', qty: 1, created_at: '2026-12-02T07:00:00.000Z' },
    { line_id: 'OL-2', order_id: 'ORD-RAPID', op_id: 'OP-ORD-RAPID', sku_id: 'SKU-B', qty: 1, created_at: '2026-12-02T07:00:00.000Z' },
    { line_id: 'OL-3', order_id: 'ORD-RAPID', op_id: 'OP-ORD-RAPID', sku_id: 'SKU-C', qty: 1, created_at: '2026-12-02T07:00:00.000Z' }
  ]);

  const pickupCode = rt.vm.derivePickupCode_('ORD-RAPID', 'test-phase1-server-secret-do-not-use-in-prod');
  rt.setCrashHook((point) => {
    if (point === 'before_op_commit') throw new Error('CRASH_BEFORE_COMMIT');
  });
  assert.throws(() => {
    const ctx1 = rt.vm.createExecContext_({ nowMs: baseTime + 1000 });
    rt.vm.markCollected_(ctx1, { order_id: 'ORD-RAPID', pickup_code: pickupCode });
  }, /CRASH_BEFORE_COMMIT/);

  rt.clearCrashHook();
  // Retry 10 seconds later (< recovery_age_minutes=2)
  const ctxRetry = rt.vm.createExecContext_({ nowMs: baseTime + 11000 });
  const res = rt.vm.markCollected_(ctxRetry, { order_id: 'ORD-RAPID', pickup_code: pickupCode });
  assert.equal(res.ok, true);

  // Advance past recovery_age_minutes and run recovery
  const ctxLate = rt.vm.createExecContext_({ nowMs: baseTime + 5 * 60000 });
  rt.vm.runRecovery_(ctxLate);

  const phys = rt.vm.computePhysicalStock_(ctxLate);
  assert.equal(phys['SKU-A'], 9);
  assert.equal(phys['SKU-B'], 9);
  assert.equal(phys['SKU-C'], 9);
  assert.equal(rt.dumpTable('Orders')[0].status, 'collected');
  assert.equal(rt.dumpTable('Operations').filter((o) => o.type === 'collect' && o.status === 'committed').length, 1);
});

test('Audit #3: withScriptLock_ resets ctx.lockHeld even on sequential reuse or flush() failure', () => {
  const rt = createPhase1Runtime();
  const ctx = rt.vm.createExecContext_({ nowMs: Date.parse('2026-12-02T08:00:00.000Z') });

  rt.vm.withScriptLock_({ ctx }, (c) => {
    assert.equal(c.lockHeld, true);
    return { ok: true };
  });
  assert.equal(ctx.lockHeld, false);

  rt.vm.withScriptLock_({ ctx }, (c) => {
    assert.equal(c.lockHeld, true);
    return { ok: true };
  });
  assert.equal(ctx.lockHeld, false);
  assert.equal(rt.stats.lockAttempts, 2, 'second sequential call must acquire ScriptLock again');

  // Even if callback and flush() both throw, ctx.lockHeld resets to false and lock is released
  rt.setFlushThrow(true);
  assert.throws(() => {
    rt.vm.withScriptLock_({ ctx }, () => { throw new Error('CALLBACK_ERR'); });
  }, /FLUSH_FAILED/);
  assert.equal(ctx.lockHeld, false);
  assert.equal(rt.stats.lockHeldNow, false);
});

test('Audit #8: markCollected_ crash seams (collect_after_stock_op, collect_after_order_update) recover cleanly', () => {
  for (const seam of ['collect_after_stock_op', 'collect_after_order_update']) {
    const rt = createPhase1Runtime();
    const baseTime = Date.parse('2026-12-02T08:00:00.000Z');
    const ctx0 = rt.vm.createExecContext_({ nowMs: baseTime });
    rt.vm.executeStockOperation_(ctx0, {
      type: 'opening', ref: 'OPEN-SEAM', entries: [{ sku_id: 'SKU-A', delta: 5, reason: 'opening' }]
    });
    rt.seedRows('Orders', [{
      order_id: 'ORD-SEAM', request_id: 'REQ-SEAM', op_id: 'OP-ORD-SEAM',
      status: 'paid', created_at: '2026-12-02T07:00:00.000Z'
    }]);
    rt.seedRows('OrderLines', [{
      line_id: 'OL-S1', order_id: 'ORD-SEAM', op_id: 'OP-ORD-SEAM', sku_id: 'SKU-A', qty: 2, created_at: '2026-12-02T07:00:00.000Z'
    }]);

    const code = rt.vm.derivePickupCode_('ORD-SEAM', 'test-phase1-server-secret-do-not-use-in-prod');
    rt.setCrashHook((p) => { if (p === seam) throw new Error('CRASH_' + seam); });
    assert.throws(() => {
      rt.vm.markCollected_(rt.vm.createExecContext_({ nowMs: baseTime + 1000 }), { order_id: 'ORD-SEAM', pickup_code: code });
    }, /CRASH_/);
    rt.clearCrashHook();

    const ctxRec = rt.vm.createExecContext_({ nowMs: baseTime + 5000 });
    rt.vm.runRecovery_(ctxRec);
    assert.equal(rt.dumpTable('Orders')[0].status, 'collected');
    assert.equal(rt.vm.computePhysicalStock_(ctxRec)['SKU-A'], 3);
  }
});

test('Audit L2: runRecovery_ invalidates 60s catalogue response cache when stock or integrity mutates', () => {
  const { seedStandardShop } = require('./harness');
  const rt = createPhase1Runtime();
  seedStandardShop(rt, { teeStock: 10 });

  // Warm GET ?op=catalogue cache
  const cat1 = rt.callGet('catalogue');
  assert.equal(cat1.ok, true);
  assert.equal(cat1.data.skus.find((s) => s.sku_id === 'SG-TEE-M').available, 10);

  // Seed a complete prepared stock adjustment (-3) older than recovery_age_minutes
  const oldIso = new Date(rt.getNowMs() - 5 * 60000).toISOString();
  rt.seedRows('Operations', [
    { op_id: 'OP-REC-CACHE', type: 'adjust', ref: 'ADJ-CACHE', status: 'prepared', expected_lines: 1, created_at: oldIso, committed_at: '' }
  ]);
  rt.seedRows('StockLedger', [
    { entry_id: 'SL-REC-CACHE', op_id: 'OP-REC-CACHE', time: oldIso, sku_id: 'SG-TEE-M', delta: -3, reason: 'damaged' }
  ]);

  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const sum = rt.vm.runRecovery_(ctx);
  assert.equal(sum.rolled_forward, 1);

  // Subsequent GET ?op=catalogue must see 7 instead of stale cached 10
  const cat2 = rt.callGet('catalogue');
  assert.equal(cat2.ok, true);
  assert.equal(cat2.data.skus.find((s) => s.sku_id === 'SG-TEE-M').available, 7);
});
