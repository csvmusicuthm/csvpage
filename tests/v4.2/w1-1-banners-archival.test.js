'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPhase1Runtime, seedStandardShop } = require('../phase1/harness');

function getHealthRows(rt) {
  return rt.vm.readTable_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), 'Health');
}

function initPublishableShop(opts = {}) {
  const rt = createPhase1Runtime(opts);
  seedStandardShop(rt);
  // Deactivate T17's intentional blank-price SKU so initial publish succeeds
  const merchRows = rt.sheets.Merch._rawRows;
  const activeIdx = merchRows[0].indexOf('active');
  const skuIdx = merchRows[0].indexOf('sku_id');
  for (let i = 1; i < merchRows.length; i++) {
    if (merchRows[i][skuIdx] === 'NO-PRICE-SKU') merchRows[i][activeIdx] = false;
  }
  const initPub = rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(initPub.ok, true, `Baseline publish failed: ${JSON.stringify(initPub)}`);
  return rt;
}

test('T78(a): Hard-reject invalid focal_point, scrim_tone, target, wrong banner sort, and duplicate approved (target, sort)', () => {
  const cases = [
    {
      name: 'invalid focal_point',
      row: { file_id: 'F-BAD-FP', target: 'hero:home:01', sort: 1, alt_zh: '主图', alt_en: 'Hero', model_permission: true, approved: true, status: 'published', focal_point: 'diagonal', scrim_tone: 'dark' },
      expectErr: /invalid focal_point/
    },
    {
      name: 'invalid scrim_tone',
      row: { file_id: 'F-BAD-SC', target: 'hero:home:01', sort: 1, alt_zh: '主图', alt_en: 'Hero', model_permission: true, approved: true, status: 'published', focal_point: 'center', scrim_tone: 'neon' },
      expectErr: /invalid scrim_tone/
    },
    {
      name: 'invalid target pattern',
      row: { file_id: 'F-BAD-TG', target: 'bundle:BND-01', sort: 1, alt_zh: '图', alt_en: 'Img', model_permission: true, approved: true, status: 'published', focal_point: 'center', scrim_tone: 'none' },
      expectErr: /invalid target/
    },
    {
      name: 'wrong banner sort (3)',
      row: { file_id: 'F-BAD-SORT', target: 'collection:shiguang', sort: 3, alt_zh: '横幅', alt_en: 'Banner', model_permission: true, approved: true, status: 'published', focal_point: 'top', scrim_tone: 'light' },
      expectErr: /sort must be 1 \(desktop\) or 2 \(phone\)/
    }
  ];

  for (const tc of cases) {
    const rt = initPublishableShop();
    const beforeVer = rt.callGet('catalogue').data.version;
    rt.seedRows('Photos', [tc.row]);
    const pub = rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
    assert.equal(pub.ok, false, `${tc.name} must fail publish`);
    assert.match(pub.error.detail.errors.join('; '), tc.expectErr);
    assert.equal(rt.callGet('catalogue').data.version, beforeVer, `${tc.name} keeps previous snapshot live`);
    const health = getHealthRows(rt);
    assert.ok(health.some((h) => h.alert_key === 'publish_draft_errors' && h.status === 'open'));
  }

  // Duplicate approved (target, sort) on a banner slot must hard-reject
  const rtDup = initPublishableShop();
  const prevVer = rtDup.callGet('catalogue').data.version;
  rtDup.seedRows('Photos', [
    { file_id: 'F-H1', target: 'hero:home:01', sort: 1, alt_zh: '一', alt_en: 'One', model_permission: true, approved: true, status: 'published', focal_point: 'center', scrim_tone: 'dark' },
    { file_id: 'F-H2', target: 'hero:home:01', sort: 1, alt_zh: '二', alt_en: 'Two', model_permission: true, approved: true, status: 'published', focal_point: 'top', scrim_tone: 'light' }
  ]);
  const pubDup = rtDup.vm.publishSnapshot_(rtDup.vm.createExecContext_({ nowMs: rtDup.getNowMs() }));
  assert.equal(pubDup.ok, false);
  assert.match(pubDup.error.detail.errors.join('; '), /duplicate approved banner slot/);
  assert.equal(rtDup.callGet('catalogue').data.version, prevVer);
});

test('T78(b): Incomplete banner pair never blocks publish, omits slot, raises banner_incomplete:<target>, and auto-clears on completion or un-approval', () => {
  const manifestJson = JSON.stringify({
    photos: {
      'H-01-D': { widths: [1200, 1920], formats: ['webp', 'jpg'], edge_color: '#1A2B3C' },
      'H-01-M': { widths: [600, 1080], formats: ['webp', 'jpg'], edge_color: '#1A2B3C' },
      'C-SG-D': { widths: [1200, 2400], formats: ['webp', 'jpg'], edge_color: '#0D1117' },
      'C-SG-M': { widths: [600, 1080], formats: ['webp', 'jpg'], edge_color: '#0D1117' },
      'SG-IMG-1': { widths: [600, 1200], formats: ['webp', 'jpg'], edge_color: null }
    }
  });
  const rt = initPublishableShop({ properties: { PHOTOS_MANIFEST_JSON: manifestJson } });

  // 1) Half-pair (only desktop sort=1 for hero:home:01) + sizeguide photo: publish MUST SUCCEED
  rt.seedRows('SizeGuides', [
    { guide_key: 'tee', size_label: 'M', chest_cm: 52, length_cm: 70, notes_zh: '', notes_en: '' }
  ]);
  rt.seedRows('Photos', [
    { file_id: 'H-01-D', target: 'hero:home:01', sort: 1, alt_zh: '首页桌面', alt_en: 'Home Desktop', model_permission: true, approved: true, status: 'published', focal_point: 'top', scrim_tone: 'dark' },
    { file_id: 'SG-IMG-1', target: 'sizeguide:tee', sort: 1, alt_zh: '尺码图', alt_en: 'Size Chart', model_permission: true, approved: true, status: 'published' }
  ]);
  const pubHalf = rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(pubHalf.ok, true, `Incomplete pair must not block publish: ${JSON.stringify(pubHalf)}`);

  const catHalf = rt.callGet('catalogue').data;
  assert.deepEqual(catHalf.hero_slides, [], 'Incomplete hero slide omitted so storefront falls back to default');
  assert.ok(Array.isArray(catHalf.size_guides.tee), 'size_guides[guide_key] remains an Array');
  assert.equal(catHalf.size_guide_images.tee.length, 1);
  assert.equal(catHalf.size_guide_images.tee[0].file_id, 'SG-IMG-1');

  const healthHalf = getHealthRows(rt);
  const incAlert = healthHalf.find((h) => h.alert_key === 'banner_incomplete:hero:home:01');
  assert.ok(incAlert && incAlert.status === 'open', 'banner_incomplete:<target> Health alert must open');

  // 2) Add matching phone (sort=2) + complete collection banner -> hero_slides & collection_banners publish and alert clears
  rt.seedRows('Photos', [
    { file_id: 'H-01-M', target: 'hero:home:01', sort: 2, alt_zh: '首页手机', alt_en: 'Home Phone', model_permission: true, approved: true, status: 'published', focal_point: 'center', scrim_tone: 'light' },
    { file_id: 'C-SG-D', target: 'collection:shiguang', sort: 1, alt_zh: '时光横幅', alt_en: 'Time Desktop', model_permission: true, approved: true, status: 'published', focal_point: 'bottom', scrim_tone: 'none' },
    { file_id: 'C-SG-M', target: 'collection:shiguang', sort: 2, alt_zh: '时光手机', alt_en: 'Time Phone', model_permission: true, approved: true, status: 'published', focal_point: 'center', scrim_tone: 'none' }
  ]);
  const pubFull = rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(pubFull.ok, true);

  const catFull = rt.callGet('catalogue').data;
  assert.equal(catFull.hero_slides.length, 1);
  assert.equal(catFull.hero_slides[0].slide_id, '01');
  assert.equal(catFull.hero_slides[0].desktop.edge_color, '#1A2B3C');
  assert.equal(catFull.hero_slides[0].desktop.focal_point, 'top');
  assert.equal(catFull.hero_slides[0].phone.scrim_tone, 'light');
  assert.equal(catFull.collection_banners.shiguang.desktop.file_id, 'C-SG-D');
  assert.deepEqual(catFull.collection_banners.shiguang.desktop.widths, [1200, 2400]);

  const healthCleared = getHealthRows(rt).find((h) => h.alert_key === 'banner_incomplete:hero:home:01');
  assert.equal(healthCleared.status, 'resolved', 'banner_incomplete:<target> auto-clears once pair completes');

  // 3) Create another incomplete pair, then un-approve it -> alert auto-clears when neither file is approved
  rt.seedRows('Photos', [
    { file_id: 'H-02-D', target: 'hero:home:02', sort: 1, alt_zh: '二号', alt_en: 'Two', model_permission: true, approved: true, status: 'published', focal_point: 'center', scrim_tone: 'dark' }
  ]);
  assert.equal(rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() })).ok, true);
  assert.equal(getHealthRows(rt).find((h) => h.alert_key === 'banner_incomplete:hero:home:02').status, 'open');

  const pRows = rt.sheets.Photos._rawRows;
  const fidIdx = pRows[0].indexOf('file_id');
  const appIdx = pRows[0].indexOf('approved');
  for (let i = 1; i < pRows.length; i++) {
    if (pRows[i][fidIdx] === 'H-02-D') pRows[i][appIdx] = false;
  }
  assert.equal(rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() })).ok, true);
  assert.equal(getHealthRows(rt).find((h) => h.alert_key === 'banner_incomplete:hero:home:02').status, 'resolved');
});

test('T78(c): Inactive bundle referencing archived/non-public (non-理事服) item does not block publishSnapshot_, while 理事服 is still hard-rejected', () => {
  const rt = initPublishableShop();

  // Add archived smoke-test SKU (is_public=false, active=false, NOT 理事服)
  rt.seedRows('Merch', [{
    sku_id: 'SKU-TEST-RM1', item_id: 'ITEM-TEST-RM1', collection_id: 'shiguang',
    name_zh: '测试商品', name_en: 'RM1 Smoke Item', variant_label: 'Std',
    price_rm: 1, description_zh: '测试', description_en: 'Test',
    materials: '', size_guide_key: '', is_public: false, active: false
  }]);

  // Inactive smoke-test bundle referencing archived RM1 item MUST NOT block publish (and stays omitted publicly)
  rt.seedRows('Bundles', [{
    bundle_id: 'BND-SMOKE-ARCHIVED',
    name_zh: '归档测试组合', name_en: 'Archived Smoke Bundle',
    description_zh: '测试', description_en: 'Test',
    bundle_price_sen: 200, sort_order: 9, active: false
  }]);
  rt.seedRows('BundleComponents', [
    { bundle_id: 'BND-SMOKE-ARCHIVED', component_index: 1, component_item_id: 'ITEM-TEST-RM1', slot_label_zh: '测试1', slot_label_en: 'Test 1' },
    { bundle_id: 'BND-SMOKE-ARCHIVED', component_index: 2, component_item_id: 'ITEM-TEST-RM1', slot_label_zh: '测试2', slot_label_en: 'Test 2' }
  ]);

  const pubOk = rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(pubOk.ok, true, `Inactive non-理事服 bundle must not block publish: ${JSON.stringify(pubOk)}`);
  const cat = rt.callGet('catalogue').data;
  assert.equal(cat.bundles.some((b) => b.bundle_id === 'BND-SMOKE-ARCHIVED'), false, 'Archived bundle stays omitted publicly');

  // Even an INACTIVE bundle referencing 理事服 MUST still hard-reject!
  rt.seedRows('Bundles', [{
    bundle_id: 'BND-BAD-LISHIFU',
    name_zh: '违规组合', name_en: 'Forbidden Bundle',
    description_zh: '违规', description_en: 'Forbidden',
    bundle_price_sen: 1000, sort_order: 10, active: false
  }]);
  rt.seedRows('BundleComponents', [
    { bundle_id: 'BND-BAD-LISHIFU', component_index: 1, component_item_id: 'LISHIFU', slot_label_zh: '理事服', slot_label_en: 'Lishifu' },
    { bundle_id: 'BND-BAD-LISHIFU', component_index: 2, component_item_id: 'SG-TEE', slot_label_zh: '时光衣', slot_label_en: 'Tee' }
  ]);
  const pubBad = rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(pubBad.ok, false, '理事服 is never bundleable even when Bundles.active = FALSE');
  assert.match(pubBad.error.detail.errors.join('; '), /理事服/);
});
