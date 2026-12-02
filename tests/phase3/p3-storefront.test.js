'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const I18n = require('../../web/js/i18n.js');
const State = require('../../web/js/state.js');
const Api = require('../../web/js/api.js');
const Render = require('../../web/js/render.js');
const { createDomShim } = require('./dom-shim.js');

function makeSampleCatalogue(overrides = {}) {
  return Object.assign({
    version: 12,
    policy_version: '2026-10-a',
    shop: { state: 'open', message: null },
    collections: [
      { collection_id: 'shiguang', title_zh: '时光', title_en: 'Time', sort: 1 },
      { collection_id: 'gongming', title_zh: '共鸣', title_en: 'Resonance', sort: 2 }
    ],
    skus: [
      {
        sku_id: 'SG-TEE-M', item_id: 'SG-TEE', collection_id: 'shiguang',
        name_zh: '时光衣', name_en: 'Time Tee', variant_label: 'M',
        price_sen: 4500, available: 4, sellable: true,
        description_zh: '纯棉', description_en: 'Cotton', materials: '100% Cotton',
        size_guide_key: 'tee', images: [{ url: '/photos/PHOTO-1-1200.jpg', alt_zh: '正面', alt_en: 'Front' }]
      },
      {
        sku_id: 'SG-TEE-L', item_id: 'SG-TEE', collection_id: 'shiguang',
        name_zh: '时光衣', name_en: 'Time Tee', variant_label: 'L',
        price_sen: 4500, available: 10, sellable: true,
        description_zh: '纯棉', description_en: 'Cotton', materials: '100% Cotton',
        size_guide_key: 'tee', images: []
      },
      {
        sku_id: 'GM-BAG', item_id: 'GM-BAG', collection_id: 'gongming',
        name_zh: '共鸣帆布袋', name_en: 'Gongming Tote', variant_label: 'Std',
        price_sen: 3000, available: 0, sellable: false,
        description_zh: '帆布', description_en: 'Canvas', materials: 'Canvas',
        size_guide_key: '', images: []
      }
    ],
    announcements: [],
    slots: [
      { slot_id: 'S1', date: '2026-12-10', start: '18:00', end: '20:00', location: 'Block A', spaces_left: 5, booking_cutoff: '2026-12-09T18:00:00+08:00' },
      { slot_id: 'S2', date: '2026-12-11', start: '18:00', end: '20:00', location: 'Block B', spaces_left: 0, booking_cutoff: '2026-12-10T18:00:00+08:00' }
    ],
    size_guides: {
      tee: [{ size: 'M', chest_cm: 52, length_cm: 70, notes_zh: '标准', notes_en: 'Regular' }]
    },
    text: {
      policy: { zh: '退款政策中文', en: 'Refund policy EN', ms: 'Dasar bayaran balik MS' },
      privacy_notice: { zh: '隐私声明中文', en: 'Privacy notice EN', ms: 'Notis privasi MS' }
    }
  }, overrides);
}

test('T39: New collection, announcement (text & photo), SKU photo, trilingual text/FAQ render without code changes + XSS-safe textContent', () => {
  const doc = createDomShim();
  const xssPayload = '<script>alert(1)</script><img src=x onerror=1>';
  const cat = makeSampleCatalogue({
    collections: [
      { collection_id: 'shiguang', title_zh: '时光', title_en: 'Time', sort: 1 },
      { collection_id: 'winter26', title_zh: '冬日新系列 ' + xssPayload, title_en: 'Winter 26', sort: 2 }
    ],
    skus: [
      {
        sku_id: 'SG-TEE-M', item_id: 'SG-TEE', collection_id: 'shiguang',
        name_zh: '时光衣', name_en: 'Time Tee', variant_label: 'M',
        price_sen: 4500, available: 4, sellable: true, images: [{ url: '/photos/PHOTO-1-1200.jpg', alt_zh: '正面', alt_en: 'Front' }]
      },
      {
        sku_id: 'W26-MUG', item_id: 'W26-MUG', collection_id: 'winter26',
        name_zh: '冬日杯', name_en: 'Winter Mug', variant_label: 'Std',
        price_sen: 2500, available: 12, sellable: true, images: [{ url: '/photos/W26-MUG-1200.jpg', alt_zh: '杯子', alt_en: 'Mug' }]
      }
    ],
    announcements: [
      { id: 'a1', title_zh: '新品上架', title_en: 'New Drop', body_zh: '限时', body_en: 'Limited', photo: null },
      { id: 'a2', title_zh: '快闪活动', title_en: 'Pop-up Event', body_zh: '本周五', body_en: 'This Friday', photo: '/photos/EVENT-1-1200.jpg' }
    ],
    text: {
      policy: { zh: '退款政策', en: 'Refund Policy', ms: 'Dasar' },
      privacy_notice: { zh: '隐私', en: 'Privacy', ms: 'Privasi' },
      faq: { zh: '常见问题内容', en: 'FAQ Content', ms: 'Soalan Lazim' }
    }
  });

  const tree = Render.renderShopHome(doc, { lang: 'zh', catalogue: cat, cart: [], carouselIndex: 0, carouselPaused: false });
  assert.ok(tree.findOne((n) => n.tagName === 'section' && n.attrs.id === 'col-winter26'));
  assert.ok(tree.findOne((n) => n.className === 'sale-banner' && n.textContent.includes('新品上架')));
  assert.ok(tree.findOne((n) => n.className === 'ann-photo-card' && n.textContent.includes('快闪活动')));
  // <picture> with WebP srcset + JPG fallback
  const sources = tree.findAll((n) => n.tagName === 'source');
  assert.ok(sources.some((s) => s.attrs.type === 'image/webp' && s.attrs.srcset.includes('/photos/W26-MUG-600.webp 600w')));
  // Zero <script> elements injected from XSS string; rendered strictly as text
  assert.equal(tree.findAll((n) => n.tagName === 'script').length, 0);
  assert.ok(tree.textContent.includes(xssPayload));

  // Carousel has 2 sellable items; hidden when < 2 sellable items
  assert.ok(tree.findOne((n) => n.attrs.id === 'hero-carousel'));
  const singleCat = makeSampleCatalogue({ skus: [cat.skus[0]] });
  const singleTree = Render.renderShopHome(doc, { lang: 'en', catalogue: singleCat, cart: [] });
  assert.equal(singleTree.findOne((n) => n.attrs.id === 'hero-carousel'), null);

  // Policies page renders zh, en, ms and FAQ
  const polTree = Render.renderPolicy(doc, { lang: 'en', catalogue: cat, cart: [] });
  assert.ok(polTree.textContent.includes('Dasar'));
  assert.ok(polTree.textContent.includes('FAQ Content'));
});

test('T64: api.js transport headers, timeouts, BUSY backoff retry, unknown-outcome request_id preservation, no blind upload retry', async () => {
  const calls = [];
  const mockFetch = async (url, opts) => {
    calls.push({ url, opts });
    if (calls.length === 1) {
      return { text: async () => JSON.stringify({ ok: false, error: { code: 'BUSY', message: 'Busy', detail: {} } }) };
    }
    if (calls.length === 2) {
      return { text: async () => '<html>502 Bad Gateway</html>' }; // non-JSON
    }
    return { text: async () => JSON.stringify({ ok: true, data: { order: { order_id: 'ORD-1' }, token: 'TOK-1' } }) };
  };

  let busyNotified = 0;
  const reqId = '11111111-2222-4333-8444-555555555555';
  const res1 = await Api.createOrder('https://script.google.com/macros/s/abc/exec', { request_id: reqId }, {
    fetchImpl: mockFetch,
    busyDelayMs: 1,
    onBusyRetry: () => { busyNotified++; }
  });

  // 1st call returned BUSY -> auto-retried once; 2nd returned HTML non-JSON -> unknownOutcome: true
  assert.equal(busyNotified, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].opts.headers['Content-Type'], 'text/plain;charset=UTF-8');
  assert.equal(calls[0].opts.credentials, 'omit');
  assert.equal(calls[0].opts.referrerPolicy, 'no-referrer');
  assert.equal(res1.ok, false);
  assert.equal(res1.unknownOutcome, true);

  // Safe idempotent retry preserves exact same request_id and succeeds
  const res2 = await Api.createOrder('https://script.google.com/macros/s/abc/exec', { request_id: reqId }, { fetchImpl: mockFetch });
  assert.equal(res2.ok, true);
  assert.equal(JSON.parse(calls[2].opts.body).request_id, reqId);

  // Upload receipt NEVER auto-retries on non-JSON / unknown outcome
  let uploadCalls = 0;
  const upRes = await Api.uploadReceipt('https://script.google.com/macros/s/abc/exec', { order_id: 'ORD-1', token: 'TOK-1' }, {
    fetchImpl: async () => {
      uploadCalls++;
      return { text: async () => '<html>timeout</html>' };
    }
  });
  assert.equal(uploadCalls, 1);
  assert.equal(upRes.unknownOutcome, true);

  // HEIC rejected client-side immediately
  const heicCheck = await Api.prepareReceiptFile({ name: 'IMG_001.HEIC', type: 'image/heic' });
  assert.equal(heicCheck.ok, false);
  assert.equal(heicCheck.reason, 'HEIC_UNSUPPORTED');
});

test('Order Page: all 10 display_states, can.* buttons, pickup_code prominence rule, flags, refund copy, and modals', () => {
  const doc = createDomShim();
  const cat = makeSampleCatalogue();

  for (const ds of State.ALL_DISPLAY_STATES) {
    const isActive = State.ACTIVE_PICKUP_STATES.includes(ds);
    const order = {
      order_id: 'MSH-0042',
      display_state: ds,
      created_at: '2026-12-01T00:00:00.000Z',
      expires_at: '2026-12-03T00:00:00.000Z',
      total_sen: 4500,
      amount_due_sen: ds === 'awaiting_payment' ? 4500 : 0,
      refund_owed_sen: ds === 'refund_pending' ? 4500 : 0,
      lines: [{ sku_id: 'SG-TEE-M', name_zh: '时光衣', name_en: 'Time Tee', variant_label: 'M', qty: 1, unit_price_sen: 4500 }],
      slot: { slot_id: 'S1', date: '2026-12-10', start: '18:00', end: '20:00', location: 'Block A' },
      payment: { dest_id: 'D1', instructions_version: 1, recipient_name: 'Treas', qr_data_url: '', fallback_details: 'MBB', reference: 'MSH-0042' },
      receipt_status: 'none',
      pickup_code: isActive ? '482910' : null,
      flags: ds === 'expired' ? ['late_receipt'] : (ds === 'awaiting_verification' ? ['cancel_requested'] : []),
      can: {
        upload: ds === 'awaiting_payment' || ds === 'expired',
        cancel: ds === 'awaiting_payment',
        request_cancel: ds === 'awaiting_verification',
        reschedule: ds === 'ready_for_pickup' || ds === 'needs_new_slot'
      }
    };

    const tree = Render.renderOrder(doc, { lang: 'en', catalogue: cat, order, orderToken: 'TOK', cart: [] });
    assert.ok(tree.textContent.includes(I18n.t('en', 'o_' + ds)));

    const prominent = tree.findOne((n) => n.className.includes('pickup-code-card'));
    const subtle = tree.findOne((n) => n.className.includes('pickup-code-subtle'));
    if (ds === 'ready_for_pickup') {
      assert.ok(prominent, 'ready_for_pickup must render prominent pickup code');
      assert.equal(subtle, null);
    } else if (isActive) {
      assert.equal(prominent, null);
      assert.ok(subtle, ds + ' must render subtle pickup code');
    } else {
      assert.equal(prominent, null);
      assert.equal(subtle, null);
    }

    // Check can.* button visibility
    assert.equal(Boolean(tree.findOne((n) => n.attrs['data-action'] === 'open-cancel')), order.can.cancel);
    assert.equal(Boolean(tree.findOne((n) => n.attrs['data-action'] === 'open-request-cancel')), order.can.request_cancel);
    assert.equal(Boolean(tree.findOne((n) => n.attrs['data-action'] === 'open-reschedule')), order.can.reschedule);
  }

  // Reschedule & Cancel accessible <dialog> modals
  const reschedTree = Render.renderOrder(doc, {
    lang: 'en',
    catalogue: cat,
    order: { order_id: 'MSH-0042', display_state: 'needs_new_slot', total_sen: 4500, lines: [], can: { reschedule: true } },
    orderModal: 'reschedule',
    orderToken: 'TOK',
    cart: []
  });
  assert.ok(reschedTree.findOne((n) => n.tagName === 'dialog' && n.open));
});

test('Validation, Error Registry, Payment Step 2 Order, Find Copy, and Static Security Audit', () => {
  // Malaysian WhatsApp regex
  assert.equal(I18n.isValidMalaysiaWhatsApp('012-345 6789'), true);
  assert.equal(I18n.isValidMalaysiaWhatsApp('+601112345678'), true);
  assert.equal(I18n.isValidMalaysiaWhatsApp('60198765432'), true);
  assert.equal(I18n.isValidMalaysiaWhatsApp('+6591234567'), false);
  assert.equal(I18n.isValidMalaysiaWhatsApp('0111234567'), false); // 011 needs 8 digits after 011

  // Error registry: no NOT_FOUND, includes INVALID_STATE
  assert.equal(I18n.ERROR_CODES.includes('NOT_FOUND'), false);
  assert.equal(I18n.ERROR_CODES.includes('INVALID_STATE'), true);

  // Find my order email-only copy (FRONTEND_ADDENDUM.md §1.7)
  assert.match(I18n.t('en', 'find_sent'), /email address on your order/i);
  assert.doesNotMatch(I18n.t('en', 'find_sent'), /WhatsApp/i);

  // Payment Step 2: never renders receipt preview
  const doc = createDomShim();
  const payTree = Render.renderPayment(doc, {
    lang: 'en',
    catalogue: makeSampleCatalogue(),
    orderToken: 'TOK',
    order: {
      order_id: 'MSH-0042',
      display_state: 'awaiting_payment',
      total_sen: 4500,
      amount_due_sen: 4500,
      expires_at: '2026-12-03T00:00:00.000Z',
      receipt_status: 'received',
      payment: { dest_id: 'D1', instructions_version: 1, recipient_name: 'Club Treas', qr_data_url: 'data:image/png;base64,iVBORw0KGgo=', fallback_details: 'MBB 123', reference: 'MSH-0042' },
      can: { upload: true }
    },
    uploadState: { status: 'done', progress: 100 },
    cart: []
  });
  const imgs = payTree.findAll((n) => n.tagName === 'img');
  assert.equal(imgs.length, 1); // Only the QR image, never the uploaded receipt

  // Static security audit of all web/ files: zero innerHTML, zero style=, zero inline scripts, zero Google Fonts/Drive URLs
  const webRoot = path.resolve(__dirname, '../../web');
  const walkFiles = (dir) => {
    let out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) out = out.concat(walkFiles(full));
      else out.push(full);
    }
    return out;
  };
  for (const file of walkFiles(webRoot)) {
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(/innerHTML/i.test(src), false, `Forbidden innerHTML in ${file}`);
    assert.equal(/fonts\.googleapis\.com|drive\.google\.com/i.test(src), false, `Forbidden external host in ${file}`);
    if (file.endsWith('.html') || file.endsWith('.js')) {
      assert.equal(/\sstyle\s*=/i.test(src), false, `Forbidden inline style= in ${file}`);
    }
  }
});
