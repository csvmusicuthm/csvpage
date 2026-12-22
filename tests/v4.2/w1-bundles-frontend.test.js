'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDomShim } = require('../phase3/dom-shim');
const { createPhase1Runtime, seedStandardShop } = require('../phase1/harness');

const State = require('../../web/js/state.js');
const I18n = require('../../web/js/i18n.js');
const Render = require('../../web/js/render.js');
const Config = require('../../web/js/config.js');
const Api = require('../../web/js/api.js');

function sampleBundleCatalogue() {
  return {
    version: 12,
    policy_version: '2026-10-a',
    shop: { state: 'open', message: null },
    collections: [
      { collection_id: 'shiguang', title_zh: '时光', title_en: 'Time', sort: 1 }
    ],
    skus: [
      {
        sku_id: 'SG-TEE-M',
        item_id: 'SG-TEE',
        collection_id: 'shiguang',
        name_zh: '时光衣',
        name_en: 'Time Tee',
        variant_label: 'M',
        price_sen: 4500,
        available: 1,
        sellable: true,
        images: [{ url: '/photos/tee1-1200.jpg', alt_zh: '时光衣', alt_en: 'Time Tee' }]
      },
      {
        sku_id: 'SG-TEE-L',
        item_id: 'SG-TEE',
        collection_id: 'shiguang',
        name_zh: '时光衣',
        name_en: 'Time Tee',
        variant_label: 'L',
        price_sen: 4800,
        available: 4,
        sellable: true,
        images: [{ url: '/photos/tee1-1200.jpg', alt_zh: '时光衣', alt_en: 'Time Tee' }]
      },
      {
        sku_id: 'SG-TOTE-01',
        item_id: 'SG-TOTE',
        collection_id: 'shiguang',
        name_zh: '帆布袋',
        name_en: 'Tote',
        variant_label: '',
        price_sen: 2500,
        available: 10,
        sellable: true,
        images: [{ url: '/photos/tote1-1200.jpg', alt_zh: '帆布袋', alt_en: 'Tote' }]
      }
    ],
    bundles: [
      {
        bundle_id: 'BND-DUO',
        name_zh: '双衣组合',
        name_en: '2-Shirt Duo',
        description_zh: '任选两件时光衣',
        description_en: 'Pick any 2 Time Tees',
        sort: 1,
        price_sen: 8000,
        min_retail_sen: 9000,
        savings_sen: 1000,
        sellable: true,
        available: true,
        components: [
          {
            component_index: 1,
            item_id: 'SG-TEE',
            label_zh: '第 1 件 T 恤',
            label_en: 'Shirt 1',
            options: [
              { sku_id: 'SG-TEE-M', variant_label: 'M', unit_price_sen: 4500, available: 1 },
              { sku_id: 'SG-TEE-L', variant_label: 'L', unit_price_sen: 4800, available: 4 }
            ]
          },
          {
            component_index: 2,
            item_id: 'SG-TEE',
            label_zh: '第 2 件 T 恤',
            label_en: 'Shirt 2',
            options: [
              { sku_id: 'SG-TEE-M', variant_label: 'M', unit_price_sen: 4500, available: 1 },
              { sku_id: 'SG-TEE-L', variant_label: 'L', unit_price_sen: 4800, available: 4 }
            ]
          }
        ]
      },
      {
        bundle_id: 'BND-SET',
        name_zh: '衣袋组合',
        name_en: 'Tee + Tote',
        description_zh: '时光衣配帆布袋',
        description_en: 'Time Tee + Tote',
        sort: 2,
        price_sen: 6000,
        min_retail_sen: 7000,
        savings_sen: 1000,
        sellable: true,
        available: true,
        components: [
          {
            component_index: 1,
            item_id: 'SG-TEE',
            label_zh: '时光衣',
            label_en: 'Tee',
            options: [
              { sku_id: 'SG-TEE-M', variant_label: 'M', unit_price_sen: 4500, available: 1 },
              { sku_id: 'SG-TEE-L', variant_label: 'L', unit_price_sen: 4800, available: 4 }
            ]
          },
          {
            component_index: 2,
            item_id: 'SG-TOTE',
            label_zh: '帆布袋',
            label_en: 'Tote',
            options: [
              { sku_id: 'SG-TOTE-01', variant_label: '', unit_price_sen: 2500, available: 10 }
            ]
          }
        ]
      },
      {
        bundle_id: 'BND-SOLD',
        name_zh: '售罄组合',
        name_en: 'Sold Out Pack',
        description_zh: '',
        description_en: '',
        sort: 3,
        price_sen: 5000,
        min_retail_sen: 6000,
        savings_sen: 1000,
        sellable: true,
        available: false,
        components: []
      }
    ],
    announcements: [],
    slots: [
      { slot_id: 'S1', date: '2026-12-28', start: '18:00', end: '20:00', location: 'Foyer', spaces_left: 5, booking_cutoff: '2026-12-27T18:00:00+08:00' }
    ],
    size_guides: {},
    text: {}
  };
}

test('W1 Bundles Frontend: bundle room, derived component imagery, Save/Sold-Out tags, and routing', () => {
  assert.deepEqual(State.parseRoute('/bundle/BND-SET'), { page: 'shop', itemId: null, bundleId: 'BND-SET' });
  assert.deepEqual(State.parseRoute('/shop/SG-TEE'), { page: 'shop', itemId: 'SG-TEE' });

  const cat = sampleBundleCatalogue();
  const doc = createDomShim();
  const homeTree = Render.renderShopHome(doc, { lang: 'en', catalogue: cat, cart: [] });

  const bundleRoom = homeTree.findOne((n) => n.attrs.id === 'col-bundles');
  assert.ok(bundleRoom, 'Bundle room renders when catalogue.bundles is non-empty');
  const tiles = bundleRoom.findAll((n) => n.attrs['data-action'] === 'open-bundle');
  assert.equal(tiles.length, 3);
  assert.ok(tiles[0].textContent.includes('2-Shirt Duo'));
  assert.ok(tiles[0].textContent.includes('Save RM 10.00'));
  assert.ok(tiles[0].textContent.includes('RM 80.00'));
  assert.ok(tiles[0].textContent.includes('RM 90.00'));
  assert.ok(tiles[2].textContent.includes('Sold out'));

  // Derived component imagery (2 distinct photos -> collage)
  const imgs = State.buildBundleImages(cat.bundles[1], cat);
  assert.equal(imgs.length, 2);
  assert.equal(imgs[0].url, '/photos/tee1-1200.jpg');
  assert.equal(imgs[1].url, '/photos/tote1-1200.jpg');

  // Empty bundles array omits #col-bundles completely
  const noBundlesCat = Object.assign({}, cat, { bundles: [] });
  const emptyTree = Render.renderShopHome(doc, { lang: 'en', catalogue: noBundlesCat, cart: [] });
  assert.equal(emptyTree.findOne((n) => n.attrs.id === 'col-bundles'), null);
});

test('W1 Bundles Frontend (T76): same-item slot picker live availability, Add-bundle gate, and cart aggregation', () => {
  const cat = sampleBundleCatalogue();
  const duo = cat.bundles[0];
  const doc = createDomShim();

  // Before selecting both slots: Add bundle button is disabled
  const sheet0 = Render.renderBundleSheet(doc, {
    lang: 'en',
    catalogue: cat,
    cart: [],
    bundleSheet: { bundleId: 'BND-DUO', selections: { '1': 'SG-TEE-M' }, msg: null }
  }, duo);
  const addBtn0 = sheet0.findOne((n) => n.attrs['data-action'] === 'add-bundle-to-cart');
  assert.equal(addBtn0.disabled, true, 'Add bundle stays disabled until every slot is chosen');

  // Slot 1 picked M (available = 1): Slot 2's M option must be disabled while L stays enabled!
  const slot2M = sheet0.findOne((n) =>
    n.attrs['data-action'] === 'select-bundle-sku' &&
    n.attrs['data-component-index'] === '2' &&
    n.attrs['data-sku-id'] === 'SG-TEE-M'
  );
  const slot2L = sheet0.findOne((n) =>
    n.attrs['data-action'] === 'select-bundle-sku' &&
    n.attrs['data-component-index'] === '2' &&
    n.attrs['data-sku-id'] === 'SG-TEE-L'
  );
  assert.equal(slot2M.disabled, true, 'T76: M + M blocked when only 1 M remains');
  assert.equal(Boolean(slot2L.disabled), false, 'T76: M + L allowed');

  // Selecting M + L completes bundle with exact savings (4500 + 4800 - 8000 = 1300 = RM 13.00)
  const sheet1 = Render.renderBundleSheet(doc, {
    lang: 'en',
    catalogue: cat,
    cart: [],
    bundleSheet: { bundleId: 'BND-DUO', selections: { '1': 'SG-TEE-M', '2': 'SG-TEE-L' }, msg: null }
  }, duo);
  const addBtn1 = sheet1.findOne((n) => n.attrs['data-action'] === 'add-bundle-to-cart');
  assert.equal(Boolean(addBtn1.disabled), false);
  assert.ok(sheet1.textContent.includes('Save RM 13.00'));

  // Standalone 1x SG-TEE-M already in cart blocks SG-TEE-M across bundle slots and triggers cart warning if exceeded
  const cartWithM = [{ sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }];
  const remM = State.getBundleComponentRemaining(duo, {}, 1, 'SG-TEE-M', State.getCartSkuCounts(cartWithM));
  assert.equal(remM, 0);

  const overCart = [
    { sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 },
    {
      type: 'bundle',
      bundle_id: 'BND-SET',
      name_zh: '衣袋组合',
      name_en: 'Tee + Tote',
      price_sen: 6000,
      components: [
        { component_index: 1, sku_id: 'SG-TEE-M', variant_label: 'M', unit_price_sen: 4500 },
        { component_index: 2, sku_id: 'SG-TOTE-01', variant_label: '', unit_price_sen: 2500 }
      ]
    }
  ];
  const totals = State.computeCartTotals(overCart, cat);
  assert.equal(totals.hasStockWarning, true, 'T76: whole-cart aggregation detects 1 standalone + 1 bundle M > available 1');
  assert.equal(totals.totalSen, 10500);
  assert.equal(totals.count, 2);
});

test('W1 Bundles Frontend: Cart upsell never silently mutates cart & Order page groups bundle lines hiding allocated prices', () => {
  const cat = sampleBundleCatalogue();
  const doc = createDomShim();

  // Standalone cart triggers non-intrusive upsell card without mutating cart
  const cart = [{ sku_id: 'SG-TEE-L', qty: 1, unit_price_sen: 4800 }];
  const cartSnapshot = JSON.stringify(cart);
  const cartSheet = Render.renderCartSheet(doc, { lang: 'en', catalogue: cat, cart });
  assert.equal(JSON.stringify(cart), cartSnapshot, 'Cart upsell never silently changes cart');
  const upsellBtn = cartSheet.findOne((n) => n.attrs['data-action'] === 'open-bundle');
  assert.ok(upsellBtn, 'Cart shows optional bundle upsell button');

  // Order page groups bundle lines under bundle header showing bundle price & exact savings, NOT allocated line prices (CONTRACT.md §2.3)
  const order = {
    order_id: 'MSH-0042',
    display_state: 'awaiting_payment',
    total_sen: 8500,
    amount_due_sen: 8500,
    refund_owed_sen: 0,
    lines: [
      { sku_id: 'SG-TOTE-01', name_zh: '帆布袋', name_en: 'Tote', variant_label: '', qty: 1, unit_price_sen: 2500, bundle_id: null, bundle_instance_id: null, component_index: null },
      { sku_id: 'SG-TEE-M', name_zh: '时光衣', name_en: 'Time Tee', variant_label: 'M', qty: 1, unit_price_sen: 3857, bundle_id: 'BND-SET', bundle_instance_id: 'MSH-0042-B1', component_index: 1 },
      { sku_id: 'SG-TOTE-01', name_zh: '帆布袋', name_en: 'Tote', variant_label: '', qty: 1, unit_price_sen: 2143, bundle_id: 'BND-SET', bundle_instance_id: 'MSH-0042-B1', component_index: 2 }
    ],
    bundles: [
      { bundle_instance_id: 'MSH-0042-B1', bundle_id: 'BND-SET', name_zh: '衣袋组合', name_en: 'Tee + Tote', price_sen: 6000, retail_sen: 7000, savings_sen: 1000 }
    ],
    slot: cat.slots[0],
    payment: { dest_id: 'D1', recipient_name: 'CSV', reference: 'MSH-0042' },
    receipt_status: 'none',
    pickup_code: '482910',
    flags: [],
    can: { upload: true, cancel: true, request_cancel: false, reschedule: true }
  };

  const orderTree = Render.renderOrder(doc, { lang: 'en', catalogue: cat, order, orderToken: 'tok123' });
  const grp = orderTree.findOne((n) => n.attrs['data-bundle-instance'] === 'MSH-0042-B1');
  assert.ok(grp, 'Bundle instance group rendered on order page');
  assert.ok(grp.textContent.includes('Tee + Tote'));
  assert.ok(grp.textContent.includes('RM 60.00'));
  assert.ok(grp.textContent.includes('Save RM 10.00'));
  assert.ok(grp.textContent.includes('Time Tee (M)'));
  assert.equal(grp.textContent.includes('38.57'), false, 'Allocated component price must NOT be shown');
  assert.equal(grp.textContent.includes('21.43'), false, 'Allocated component price must NOT be shown');
  assert.ok(orderTree.textContent.includes('RM 25.00'), 'Standalone line price still rendered');
});

test('W1 Bundles End-to-End: buildOrderCreateLines submits directly to live GAS backend (order.create -> order.get parity)', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  // Deactivate T17's intentional blank-price SKU so initial publish succeeds
  const merchRows = rt.sheets.Merch._rawRows;
  const activeIdx = merchRows[0].indexOf('active');
  const skuIdx = merchRows[0].indexOf('sku_id');
  for (let i = 1; i < merchRows.length; i++) {
    if (merchRows[i][skuIdx] === 'NO-PRICE-SKU') merchRows[i][activeIdx] = false;
  }
  rt.seedRows('Bundles', [{
    bundle_id: 'BND-E2E',
    name_zh: '时光套装',
    name_en: 'Time Pack',
    description_zh: '衣+袋',
    description_en: 'Tee + Tote',
    bundle_price_sen: 6000,
    sort_order: 1,
    active: true
  }]);
  rt.seedRows('BundleComponents', [
    { bundle_id: 'BND-E2E', component_index: 1, component_item_id: 'SG-TEE', slot_label_zh: '时光衣', slot_label_en: 'Tee' },
    { bundle_id: 'BND-E2E', component_index: 2, component_item_id: 'SG-BAG', slot_label_zh: '帆布袋', slot_label_en: 'Tote' }
  ]);
  const ctx = rt.vm.createExecContext_();
  const pub = rt.vm.publishSnapshot_(ctx);
  assert.equal(pub.ok, true, `publishSnapshot_ failed: ${JSON.stringify(pub)}`);

  const catRes = rt.callGet('catalogue');
  assert.equal(catRes.ok, true);
  assert.equal(catRes.data.bundles.length, 1);

  const bundle = catRes.data.bundles[0];
  const defaults = State.getDefaultBundleSelections(bundle, {});
  // Both single-option items auto-select cleanly
  const bagSkuId = bundle.components[1].options[0].sku_id;
  const teeSkuId = bundle.components[0].options[0].sku_id;
  assert.equal(defaults['2'], bagSkuId);
  const selections = Object.assign({}, defaults, { '1': teeSkuId });
  const pricing = State.computeBundleSelectionPricing(bundle, selections);
  assert.equal(pricing.complete, true);

  const bagSku = catRes.data.skus.find((s) => s.sku_id === bagSkuId);
  const cart = [
    { sku_id: bagSkuId, qty: 1, unit_price_sen: bagSku.price_sen },
    {
      type: 'bundle',
      bundle_id: bundle.bundle_id,
      name_zh: bundle.name_zh,
      name_en: bundle.name_en,
      price_sen: bundle.price_sen,
      components: pricing.components
    }
  ];
  const totals = State.computeCartTotals(cart, catRes.data);
  const linesPayload = State.buildOrderCreateLines(cart);

  const createRes = rt.callPost({
    op: 'order.create',
    request_id: 'req-w1-fe-e2e-1',
    quoted_version: catRes.data.version,
    quoted_total_sen: totals.totalSen,
    lines: linesPayload,
    name: 'Bundle Buyer',
    whatsapp: '012-3456789',
    email: 'bundlebuyer@example.com',
    slot_id: catRes.data.slots[0].slot_id,
    consent_policy_version: catRes.data.policy_version
  });
  assert.equal(createRes.ok, true, `order.create failed: ${JSON.stringify(createRes)}`);
  assert.equal(createRes.data.order.total_sen, bagSku.price_sen + 6000);
  assert.equal(createRes.data.order.bundles.length, 1);
  assert.equal(createRes.data.order.bundles[0].price_sen, 6000);

  // Verify frontend order page renders the live GAS response properly
  const doc = createDomShim();
  const rendered = Render.renderOrder(doc, {
    lang: 'zh',
    catalogue: catRes.data,
    order: createRes.data.order,
    orderToken: createRes.data.token
  });
  assert.ok(rendered.textContent.includes('时光套装'));
  assert.ok(rendered.textContent.includes('RM 60.00'));
  assert.ok(rendered.textContent.includes(I18n.formatRM(bagSku.price_sen + 6000)));
});
