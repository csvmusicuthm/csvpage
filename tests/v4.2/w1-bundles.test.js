'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPhase1Runtime, seedStandardShop } = require('../phase1/harness');

function seedBundleShop(rt, opts = {}) {
  seedStandardShop(rt, opts);
  const nowIso = new Date(rt.getNowMs()).toISOString();

  // Add second Tee variant (L) and second item variant for bundle testing
  rt.seedRows('Merch', [
    {
      sku_id: 'SG-TEE-L', item_id: 'SG-TEE', collection_id: 'shiguang',
      name_zh: '时光衣', name_en: 'Time Tee', variant_label: 'L',
      price_rm: opts.teeLPriceRm !== undefined ? opts.teeLPriceRm : 45,
      description_zh: '棉质', description_en: 'Cotton',
      materials: '100% Cotton', size_guide_key: 'tee', is_public: true, active: true
    },
    {
      sku_id: 'SG-CAP', item_id: 'SG-CAP', collection_id: 'shiguang',
      name_zh: '鸭舌帽', name_en: 'Club Cap', variant_label: 'Free',
      price_rm: 25, description_zh: '帽', description_en: 'Cap',
      materials: 'Cotton', size_guide_key: '', is_public: true, active: true
    }
  ]);

  const teeLStock = opts.teeLStock !== undefined ? opts.teeLStock : 4;
  const capStock = opts.capStock !== undefined ? opts.capStock : 6;
  rt.seedRows('Operations', [
    { op_id: 'OP-OPEN-B1', type: 'opening', ref: 'OPEN-B1', status: 'committed', expected_lines: 2, created_at: nowIso, committed_at: nowIso }
  ]);
  rt.seedRows('StockLedger', [
    { entry_id: 'SL-OB1', op_id: 'OP-OPEN-B1', time: nowIso, sku_id: 'SG-TEE-L', delta: teeLStock, reason: 'opening' },
    { entry_id: 'SL-OB2', op_id: 'OP-OPEN-B1', time: nowIso, sku_id: 'SG-CAP', delta: capStock, reason: 'opening' }
  ]);

  // BND-01: Tee (4500) + Bag (3000) = 6000 sen (min_retail 7500, savings 1500)
  // BND-02: 2x Tee (4500 + 4500) = 8000 sen (min_retail 9000, savings 1000)
  rt.seedRows('Bundles', [
    {
      bundle_id: 'BND-01',
      name_zh: '衣袋组合', name_en: 'Tee + Tote Bundle',
      description_zh: '优惠组合', description_en: 'Combo deal',
      bundle_price_sen: 6000, sort_order: 1, active: true
    },
    {
      bundle_id: 'BND-02',
      name_zh: '双衣组合', name_en: 'Twin Tee Bundle',
      description_zh: '两件优惠', description_en: 'Two tees',
      bundle_price_sen: 8000, sort_order: 2, active: true
    }
  ]);
  rt.seedRows('BundleComponents', [
    { bundle_id: 'BND-01', component_index: 1, component_item_id: 'SG-TEE', slot_label_zh: '衣服', slot_label_en: 'Shirt' },
    { bundle_id: 'BND-01', component_index: 2, component_item_id: 'SG-BAG', slot_label_zh: '帆布袋', slot_label_en: 'Tote' },
    { bundle_id: 'BND-02', component_index: 1, component_item_id: 'SG-TEE', slot_label_zh: '第一件', slot_label_en: 'Shirt 1' },
    { bundle_id: 'BND-02', component_index: 2, component_item_id: 'SG-TEE', slot_label_zh: '第二件', slot_label_en: 'Shirt 2' }
  ]);

  if (opts.publish !== false) {
    // seedStandardShop includes NO-PRICE-SKU (active=true, price_rm='') for T17; deactivate it so initial publish succeeds
    const merchRows = rt.sheets.Merch._rawRows;
    const activeIdx = merchRows[0].indexOf('active');
    const skuIdx = merchRows[0].indexOf('sku_id');
    for (let i = 1; i < merchRows.length; i++) {
      if (merchRows[i][skuIdx] === 'NO-PRICE-SKU') merchRows[i][activeIdx] = false;
    }
    const pub = rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
    assert.equal(pub.ok, true, `Initial bundle publish failed: ${JSON.stringify(pub)}`);
  }
}

function getCatVersion(rt) {
  const cat = rt.callGet('catalogue');
  assert.equal(cat.ok, true);
  return cat.data.version;
}

test('T68: Bundle allocation sums exactly to bundle_price_sen with remainder on last slot, and order.create/get parity holds', () => {
  const rt = createPhase1Runtime();
  seedBundleShop(rt, { teeStock: 10, bagStock: 10 });

  // 1) Direct allocation math verification (including remainder & tie-break)
  const alloc1 = rt.vm.allocateBundlePriceSen_(6000, [
    { component_index: 1, sku_id: 'SG-TEE-M', retail_sen: 4500 },
    { component_index: 2, sku_id: 'SG-BAG', retail_sen: 2500 }
  ]);
  assert.deepEqual(Array.from(alloc1), [3857, 2143]);
  assert.equal(alloc1.reduce((a, b) => a + b, 0), 6000);

  const alloc2 = rt.vm.allocateBundlePriceSen_(1000, [
    { component_index: 3, sku_id: 'SKU-C', retail_sen: 333 },
    { component_index: 1, sku_id: 'SKU-A', retail_sen: 333 },
    { component_index: 2, sku_id: 'SKU-B', retail_sen: 333 }
  ]);
  // Remainder 1 must land on component_index=3 (index 0 in input array)
  assert.deepEqual(Array.from(alloc2), [334, 333, 333]);
  assert.equal(alloc2.reduce((a, b) => a + b, 0), 1000);

  // Tie-break on same component_index: larger sku_id gets remainder
  const allocTie = rt.vm.allocateBundlePriceSen_(100, [
    { component_index: 1, sku_id: 'SKU-B', retail_sen: 100 },
    { component_index: 1, sku_id: 'SKU-A', retail_sen: 100 },
    { component_index: 1, sku_id: 'SKU-C', retail_sen: 100 }
  ]);
  assert.deepEqual(Array.from(allocTie), [33, 33, 34]);
  assert.equal(allocTie.reduce((a, b) => a + b, 0), 100);

  // 2) End-to-end order.create + order.get with BND-01 (6000 sen over 4500 + 3000 -> 3600 + 2400)
  const ver = getCatVersion(rt);
  const created = rt.callPost({
    op: 'order.create',
    request_id: 'req-t68-bundle',
    quoted_version: ver,
    quoted_total_sen: 6000,
    lines: [
      {
        type: 'bundle',
        bundle_id: 'BND-01',
        components: [
          { component_index: 1, sku_id: 'SG-TEE-M' },
          { component_index: 2, sku_id: 'SG-BAG' }
        ]
      }
    ],
    name: 'Alice Tan',
    whatsapp: '012-3456789',
    email: 'alice@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(created.ok, true);
  assert.equal(created.data.order.total_sen, 6000);
  assert.equal(created.data.order.lines.length, 2);
  assert.equal(created.data.order.lines.reduce((s, l) => s + l.unit_price_sen * l.qty, 0), 6000);
  assert.equal(created.data.order.lines[0].bundle_id, 'BND-01');
  assert.equal(created.data.order.lines[0].bundle_instance_id, `${created.data.order.order_id}-B1`);
  assert.equal(created.data.order.lines[0].component_index, 1);
  assert.equal(created.data.order.bundles.length, 1);
  assert.deepEqual(created.data.order.bundles[0], {
    bundle_instance_id: `${created.data.order.order_id}-B1`,
    bundle_id: 'BND-01',
    name_zh: '衣袋组合',
    name_en: 'Tee + Tote Bundle',
    price_sen: 6000,
    retail_sen: 7500,
    savings_sen: 1500
  });

  const got = rt.callPost({
    op: 'order.get',
    order_id: created.data.order.order_id,
    token: created.data.token
  });
  assert.equal(got.ok, true);
  assert.deepEqual(got.data.order, created.data.order);

  // 3) Standalone order keeps bundles: [] and null bundle fields
  const standalone = rt.callPost({
    op: 'order.create',
    request_id: 'req-t68-standalone',
    quoted_version: ver,
    quoted_total_sen: 2500,
    lines: [{ sku_id: 'SG-CAP', qty: 1 }],
    name: 'Bob Lim',
    whatsapp: '013-9876543',
    email: 'bob@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(standalone.ok, true);
  assert.deepEqual(standalone.data.order.bundles, []);
  assert.equal(standalone.data.order.lines[0].bundle_id, null);
  assert.equal(standalone.data.order.lines[0].bundle_instance_id, null);
  assert.equal(standalone.data.order.lines[0].component_index, null);
});

test('T69: Bundle publish validation, omission of Lishifu/inactive collections, snapshot preservation, and Health shortage', () => {
  const rt = createPhase1Runtime();
  seedBundleShop(rt, { teeStock: 10, teeLStock: 4, bagStock: 0 });

  // Bag has 0 stock -> BND-01 shows available: false in catalogue and rejects with UNAVAILABLE
  const cat1 = rt.callGet('catalogue');
  assert.equal(cat1.ok, true);
  const bnd1 = cat1.data.bundles.find((b) => b.bundle_id === 'BND-01');
  assert.ok(bnd1);
  assert.equal(bnd1.available, false);
  assert.equal(bnd1.sellable, true);

  const checkoutFail = rt.callPost({
    op: 'order.create',
    request_id: 'req-t69-unavail',
    quoted_version: cat1.data.version,
    quoted_total_sen: 6000,
    lines: [{
      type: 'bundle',
      bundle_id: 'BND-01',
      components: [
        { component_index: 1, sku_id: 'SG-TEE-M' },
        { component_index: 2, sku_id: 'SG-BAG' }
      ]
    }],
    name: 'Alice',
    whatsapp: '012-3456789',
    email: 'alice@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(checkoutFail.ok, false);
  assert.equal(checkoutFail.error.code, 'UNAVAILABLE');
  assert.ok(Array.isArray(checkoutFail.error.detail.bundles));
  assert.equal(checkoutFail.error.detail.bundles[0].bundle_id, 'BND-01');
  assert.equal(checkoutFail.error.detail.bundles[0].reason, 'unavailable');

  // Record previous live snapshot version
  const prevVersion = cat1.data.version;

  // Invalid bundle tests:
  // a) 理事服 in BundleComponents -> publish fails, previous snapshot stays live, Health flagged
  rt.seedRows('Bundles', [
    { bundle_id: 'BND-BAD-LISHIFU', name_zh: '坏', name_en: 'Bad', description_zh: '', description_en: '', bundle_price_sen: 5000, sort_order: 3, active: true }
  ]);
  rt.seedRows('BundleComponents', [
    { bundle_id: 'BND-BAD-LISHIFU', component_index: 1, component_item_id: 'LISHIFU', slot_label_zh: '1', slot_label_en: '1' },
    { bundle_id: 'BND-BAD-LISHIFU', component_index: 2, component_item_id: 'SG-CAP', slot_label_zh: '2', slot_label_en: '2' }
  ]);
  const pubBad1 = rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(pubBad1.ok, false);
  assert.equal(pubBad1.error.code, 'INVALID_INPUT');
  assert.ok(pubBad1.error.detail.errors.some((e) => e.includes('理事服') || e.includes('non-public')));
  assert.equal(rt.callGet('catalogue').data.version, prevVersion);
  assert.ok(rt.dumpTable('Health').find((h) => h.alert_key === 'publish_draft_errors' && h.status === 'open'));

  // Remove bad Lishifu bundle and test inactive collection, orphan component, <2 components, price > min_retail_sen
  const bundlesRaw = rt.sheets.Bundles._rawRows;
  bundlesRaw.pop();
  const compsRaw = rt.sheets.BundleComponents._rawRows;
  compsRaw.pop();
  compsRaw.pop();

  // b) Inactive collection + orphan + <2 components + price > min_retail_sen
  rt.seedRows('Bundles', [
    { bundle_id: 'BND-ARCH', name_zh: '旧', name_en: 'Arch', description_zh: '', description_en: '', bundle_price_sen: 4000, sort_order: 3, active: true },
    { bundle_id: 'BND-ONE', name_zh: '单', name_en: 'One', description_zh: '', description_en: '', bundle_price_sen: 2000, sort_order: 4, active: true },
    { bundle_id: 'BND-EXPENSIVE', name_zh: '贵', name_en: 'Expensive', description_zh: '', description_en: '', bundle_price_sen: 99999, sort_order: 5, active: true }
  ]);
  rt.seedRows('BundleComponents', [
    { bundle_id: 'BND-ARCH', component_index: 1, component_item_id: 'ARCH', slot_label_zh: '1', slot_label_en: '1' },
    { bundle_id: 'BND-ARCH', component_index: 2, component_item_id: 'SG-CAP', slot_label_zh: '2', slot_label_en: '2' },
    { bundle_id: 'BND-ONE', component_index: 1, component_item_id: 'SG-CAP', slot_label_zh: '1', slot_label_en: '1' },
    { bundle_id: 'BND-ORPHAN', component_index: 1, component_item_id: 'SG-CAP', slot_label_zh: '1', slot_label_en: '1' },
    { bundle_id: 'BND-EXPENSIVE', component_index: 1, component_item_id: 'SG-TEE', slot_label_zh: '1', slot_label_en: '1' },
    { bundle_id: 'BND-EXPENSIVE', component_index: 2, component_item_id: 'SG-CAP', slot_label_zh: '2', slot_label_en: '2' }
  ]);
  const pubBad2 = rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(pubBad2.ok, false);
  const errs = pubBad2.error.detail.errors.join(' | ');
  assert.match(errs, /no sellable variants in an active collection/);
  assert.match(errs, /must have at least 2 components/);
  assert.match(errs, /orphan component/);
  assert.match(errs, /exceeds min_possible_retail_sen/);
  assert.equal(rt.callGet('catalogue').data.version, prevVersion);

  // c) Negative component availability triggers bundle_shortage in evaluateOperationalHealth_
  rt.vm.adjustStock_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), {
    entries: [{ sku_id: 'SG-BAG', delta: -5, reason: 'test_shortage' }]
  });
  const healthRes = rt.vm.evaluateOperationalHealth_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(healthRes.ok, true);
  assert.ok(rt.dumpTable('Health').find((h) => h.alert_key === 'bundle_shortage:BND-01' && h.status === 'open'));

  // Clear shortage -> bundle_shortage alert resolves
  rt.vm.adjustStock_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), {
    entries: [{ sku_id: 'SG-BAG', delta: 10, reason: 'restock' }]
  });
  rt.vm.evaluateOperationalHealth_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(rt.dumpTable('Health').find((h) => h.alert_key === 'bundle_shortage:BND-01').status, 'resolved');
});

test('T70: Bundle request_id retry returns identical order and bundle_instance_ids; PRICE_CHANGED then reconfirm works', () => {
  const rt = createPhase1Runtime();
  seedBundleShop(rt, { teeStock: 10, teeLStock: 10, bagStock: 10 });
  const ver1 = getCatVersion(rt);

  const reqPayload = {
    op: 'order.create',
    request_id: 'req-t70-1',
    quoted_version: ver1,
    quoted_total_sen: 14000,
    lines: [
      {
        type: 'bundle',
        bundle_id: 'BND-02',
        components: [
          { component_index: 2, sku_id: 'SG-TEE-L' },
          { component_index: 1, sku_id: 'SG-TEE-M' }
        ]
      },
      {
        type: 'bundle',
        bundle_id: 'BND-01',
        components: [
          { component_index: 1, sku_id: 'SG-TEE-M' },
          { component_index: 2, sku_id: 'SG-BAG' }
        ]
      }
    ],
    name: 'Chloe',
    whatsapp: '012-1112222',
    email: 'chloe@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  };

  // First call: Price changed simulation (quoted_total_sen wrong -> PRICE_CHANGED, zero writes)
  const staleQuote = rt.callPost(Object.assign({}, reqPayload, { quoted_total_sen: 9999 }));
  assert.equal(staleQuote.ok, false);
  assert.equal(staleQuote.error.code, 'PRICE_CHANGED');
  assert.equal(staleQuote.error.detail.total_sen, 14000);
  assert.equal(staleQuote.error.detail.bundles.length, 2);
  assert.equal(rt.dumpTable('Orders').length, 0);

  // Reconfirm with same request_id and updated quote
  const first = rt.callPost(reqPayload);
  assert.equal(first.ok, true);
  assert.equal(first.data.order.bundles.length, 2);
  const instIds = first.data.order.bundles.map((b) => b.bundle_instance_id);
  assert.deepEqual(instIds, [`${first.data.order.order_id}-B1`, `${first.data.order.order_id}-B2`]);

  // Retry with same request_id and reversed bundle array order -> identical order, token, and bundle_instance_ids
  const retryPayload = Object.assign({}, reqPayload, {
    lines: [reqPayload.lines[1], reqPayload.lines[0]]
  });
  const retry = rt.callPost(retryPayload);
  assert.equal(retry.ok, true);
  assert.equal(retry.data.token, first.data.token);
  assert.deepEqual(retry.data.order, first.data.order);

  // Different slot selection with same request_id -> REQUEST_CONFLICT
  const conflict = rt.callPost(Object.assign({}, reqPayload, {
    lines: [
      {
        type: 'bundle',
        bundle_id: 'BND-02',
        components: [
          { component_index: 1, sku_id: 'SG-TEE-L' },
          { component_index: 2, sku_id: 'SG-TEE-L' }
        ]
      },
      reqPayload.lines[1]
    ]
  }));
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.code, 'REQUEST_CONFLICT');
});

test('T71: Partial refund of one bundle component refunds only its allocated sen; stock and ledger correct', () => {
  const rt = createPhase1Runtime();
  seedBundleShop(rt, { teeStock: 10, bagStock: 10 });
  const ver = getCatVersion(rt);

  // BND-01 = 6000 sen (Tee 4500 -> 3600 sen, Bag 3000 -> 2400 sen)
  const created = rt.callPost({
    op: 'order.create',
    request_id: 'req-t71-1',
    quoted_version: ver,
    quoted_total_sen: 6000,
    lines: [{
      type: 'bundle',
      bundle_id: 'BND-01',
      components: [
        { component_index: 1, sku_id: 'SG-TEE-M' },
        { component_index: 2, sku_id: 'SG-BAG' }
      ]
    }],
    name: 'Dan',
    whatsapp: '019-2223333',
    email: 'dan@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(created.ok, true);
  const orderId = created.data.order.order_id;
  const bagLine = created.data.order.lines.find((l) => l.sku_id === 'SG-BAG');
  assert.equal(bagLine.unit_price_sen, 2400);

  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const pay = rt.vm.recordPayment_(ctx, {
    dest_id: 'D1',
    bank_reference: 'REF-T71-1',
    amount_sen: 6000,
    txn_time: new Date(rt.getNowMs()).toISOString(),
    recorded_by: 'Treasurer',
    allocations: [{ order_id: orderId, amount_sen: 6000, reason: 'full_bundle_payment' }]
  });
  assert.equal(pay.ok, true);

  const conf = rt.vm.confirmPayment_(ctx, { order_id: orderId, actor: 'Treasurer' });
  assert.equal(conf.ok, true, `confirmPayment_ failed: ${JSON.stringify(conf)}`);

  const col = rt.vm.markCollected_(ctx, {
    order_id: orderId,
    pickup_code: created.data.order.pickup_code,
    actor: 'Duty'
  });
  assert.equal(col.ok, true);

  // Record partial refund of ONLY the Bag component's allocated sen (2400)
  const ref = rt.vm.recordRefund_(ctx, {
    order_id: orderId,
    dest_id: 'D1',
    bank_reference: 'REFUND-T71-1',
    amount_sen: 2400,
    txn_time: new Date(rt.getNowMs()).toISOString(),
    recorded_by: 'Treasurer',
    reason: 'partial_refund_bag_component'
  });
  assert.equal(ref.ok, true, `recordRefund_ failed: ${JSON.stringify(ref)}`);

  const ordRow = rt.dumpTable('Orders').find((o) => o.order_id === orderId);
  const balances = rt.vm.computeEffectiveOrderBalances_(ctx, ordRow, 'collected');
  assert.equal(balances.gross_paid, 6000);
  assert.equal(balances.refunded, 2400);
  assert.equal(balances.net_retained, 3600);

  // Verify StockLedger deducted 1 Tee and 1 Bag on collect
  const ledger = rt.dumpTable('StockLedger').filter((r) => r.reason === `collect:${orderId}`);
  assert.equal(ledger.length, 2);
  assert.equal(ledger.find((r) => r.sku_id === 'SG-TEE-M').delta, -1);
  assert.equal(ledger.find((r) => r.sku_id === 'SG-BAG').delta, -1);

  const avail = rt.vm.computeAvailability_(ctx, { recordHealth: false });
  assert.equal(avail['SG-TEE-M'].physical, 9);
  assert.equal(avail['SG-TEE-M'].publicAvailable, 9);
  assert.equal(avail['SG-BAG'].physical, 9);
  assert.equal(avail['SG-BAG'].publicAvailable, 9);
});

test('T75: Bundle last-unit race yields one success, one clean UNAVAILABLE, and immediate cache invalidation', () => {
  const rt = createPhase1Runtime();
  seedBundleShop(rt, { teeStock: 1, bagStock: 5 });

  // Warm catalogue cache
  const catBefore = rt.callGet('catalogue');
  assert.equal(catBefore.ok, true);
  const bndBefore = catBefore.data.bundles.find((b) => b.bundle_id === 'BND-01');
  assert.equal(bndBefore.available, true);

  const mkReq = (reqId, email, wa) => ({
    op: 'order.create',
    request_id: reqId,
    quoted_version: catBefore.data.version,
    quoted_total_sen: 6000,
    lines: [{
      type: 'bundle',
      bundle_id: 'BND-01',
      components: [
        { component_index: 1, sku_id: 'SG-TEE-M' },
        { component_index: 2, sku_id: 'SG-BAG' }
      ]
    }],
    name: 'Racer',
    whatsapp: wa,
    email,
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });

  const win = rt.callPost(mkReq('req-t75-win', 'win@example.com', '012-0000001'));
  assert.equal(win.ok, true);

  const lose = rt.callPost(mkReq('req-t75-lose', 'lose@example.com', '012-0000002'));
  assert.equal(lose.ok, false);
  assert.equal(lose.error.code, 'UNAVAILABLE');
  assert.deepEqual(lose.error.detail.lines, [{ sku_id: 'SG-TEE-M', available: 0 }]);
  assert.equal(lose.error.detail.bundles[0].bundle_id, 'BND-01');
  assert.equal(lose.error.detail.bundles[0].reason, 'unavailable');

  // Only 1 order written; no orphan lines
  assert.equal(rt.dumpTable('Orders').length, 1);
  assert.equal(rt.dumpTable('OrderLines').length, 2);

  // Catalogue cache was invalidated so SG-TEE-M now shows 0
  const catAfter = rt.callGet('catalogue');
  const teeM = catAfter.data.skus.find((s) => s.sku_id === 'SG-TEE-M');
  assert.equal(teeM.available, 0);
});

test('T76: Duplicate-SKU bundle slots aggregate availability at display & whole-order checkout, and enforce unit caps', () => {
  // 1) Display availability: 1 M + 0 L -> BND-02 (2x SG-TEE) available: false
  const rt1 = createPhase1Runtime();
  seedBundleShop(rt1, { teeStock: 1, teeLStock: 0, bagStock: 5 });
  const catLow = rt1.callGet('catalogue');
  assert.equal(catLow.data.bundles.find((b) => b.bundle_id === 'BND-02').available, false);

  // 2) Display availability: 1 M + 1 L -> BND-02 available: true; M+M fails, M+L succeeds
  const rt2 = createPhase1Runtime();
  seedBundleShop(rt2, { teeStock: 1, teeLStock: 1, bagStock: 5 });
  const catSplit = rt2.callGet('catalogue');
  assert.equal(catSplit.data.bundles.find((b) => b.bundle_id === 'BND-02').available, true);

  const sameSkuFail = rt2.callPost({
    op: 'order.create',
    request_id: 'req-t76-mm',
    quoted_version: catSplit.data.version,
    quoted_total_sen: 8000,
    lines: [{
      type: 'bundle',
      bundle_id: 'BND-02',
      components: [
        { component_index: 1, sku_id: 'SG-TEE-M' },
        { component_index: 2, sku_id: 'SG-TEE-M' }
      ]
    }],
    name: 'Eve',
    whatsapp: '012-3334444',
    email: 'eve@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(sameSkuFail.ok, false);
  assert.equal(sameSkuFail.error.code, 'UNAVAILABLE');
  assert.deepEqual(sameSkuFail.error.detail.lines, [{ sku_id: 'SG-TEE-M', available: 1 }]);

  const splitOk = rt2.callPost({
    op: 'order.create',
    request_id: 'req-t76-ml',
    quoted_version: catSplit.data.version,
    quoted_total_sen: 8000,
    lines: [{
      type: 'bundle',
      bundle_id: 'BND-02',
      components: [
        { component_index: 1, sku_id: 'SG-TEE-M' },
        { component_index: 2, sku_id: 'SG-TEE-L' }
      ]
    }],
    name: 'Eve',
    whatsapp: '012-3334444',
    email: 'eve@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(splitOk.ok, true);

  // 3) Whole-order aggregation: 2 M + 1 L available; standalone 1 M + BND-02(M+M) needs 3 M -> UNAVAILABLE
  const rt3 = createPhase1Runtime();
  seedBundleShop(rt3, { teeStock: 2, teeLStock: 1, bagStock: 5 });
  const ver3 = getCatVersion(rt3);

  const crossFail = rt3.callPost({
    op: 'order.create',
    request_id: 'req-t76-cross-fail',
    quoted_version: ver3,
    quoted_total_sen: 12500,
    lines: [
      { sku_id: 'SG-TEE-M', qty: 1 },
      {
        type: 'bundle',
        bundle_id: 'BND-02',
        components: [
          { component_index: 1, sku_id: 'SG-TEE-M' },
          { component_index: 2, sku_id: 'SG-TEE-M' }
        ]
      }
    ],
    name: 'Frank',
    whatsapp: '012-5556666',
    email: 'frank@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(crossFail.ok, false);
  assert.equal(crossFail.error.code, 'UNAVAILABLE');
  assert.deepEqual(crossFail.error.detail.lines, [{ sku_id: 'SG-TEE-M', available: 2 }]);

  // Standalone 1 M + BND-02(M+L) needs 2 M + 1 L -> succeeds
  const crossOk = rt3.callPost({
    op: 'order.create',
    request_id: 'req-t76-cross-ok',
    quoted_version: ver3,
    quoted_total_sen: 12500,
    lines: [
      { sku_id: 'SG-TEE-M', qty: 1 },
      {
        type: 'bundle',
        bundle_id: 'BND-02',
        components: [
          { component_index: 1, sku_id: 'SG-TEE-M' },
          { component_index: 2, sku_id: 'SG-TEE-L' }
        ]
      }
    ],
    name: 'Frank',
    whatsapp: '012-5556666',
    email: 'frank@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(crossOk.ok, true);
  assert.equal(crossOk.data.order.total_sen, 12500);

  // 4) Bundle components count toward max_units_per_order (set cap=2, standalone 1 + bundle 2 = 3 -> LIMIT_REACHED)
  rt3.setConfig('max_units_per_order', 2);
  const capFail = rt3.callPost({
    op: 'order.create',
    request_id: 'req-t76-cap',
    quoted_version: ver3,
    quoted_total_sen: 12500,
    lines: [
      { sku_id: 'SG-TEE-M', qty: 1 },
      {
        type: 'bundle',
        bundle_id: 'BND-02',
        components: [
          { component_index: 1, sku_id: 'SG-TEE-M' },
          { component_index: 2, sku_id: 'SG-TEE-L' }
        ]
      }
    ],
    name: 'Grace',
    whatsapp: '012-7778888',
    email: 'grace@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(capFail.ok, false);
  assert.equal(capFail.error.code, 'LIMIT_REACHED');
  assert.equal(capFail.error.detail.limit, 'max_units_per_order');
});
