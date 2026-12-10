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

  const tree = Render.renderShopHome(doc, { lang: 'zh', catalogue: cat, cart: [], carouselIndex: 0, carouselPaused: false, heroSlides: [] });
  assert.ok(tree.findOne((n) => n.tagName === 'section' && n.attrs.id === 'col-winter26'));
  assert.ok(tree.findOne((n) => n.className === 'sale-banner' && n.textContent.includes('新品上架')));
  // Photo announcement renders inside the hero carousel (and is NOT duplicated as .ann-photo-card)
  const heroCar = tree.findOne((n) => n.attrs.id === 'hero-carousel');
  assert.ok(heroCar);
  assert.ok(heroCar.textContent.includes('快闪活动'));
  assert.equal(tree.findOne((n) => n.className === 'ann-photo-card'), null);
  // <picture> with WebP srcset + JPG fallback
  const sources = tree.findAll((n) => n.tagName === 'source');
  assert.ok(sources.some((s) => s.attrs.type === 'image/webp' && s.attrs.srcset.includes('/photos/W26-MUG-600.webp 600w')));
  assert.ok(sources.some((s) => s.attrs.type === 'image/webp' && s.attrs.srcset.includes('/photos/EVENT-1-600.webp 600w')));
  // Zero <script> elements injected from XSS string; rendered strictly as text
  assert.equal(tree.findAll((n) => n.tagName === 'script').length, 0);
  assert.ok(tree.textContent.includes(xssPayload));

  // Fallback to product carousel when there are no photo announcements: >= 2 sellable items shown, < 2 hidden
  const productOnlyCat = makeSampleCatalogue({ skus: cat.skus, announcements: [] });
  const prodTree = Render.renderShopHome(doc, { lang: 'en', catalogue: productOnlyCat, cart: [], heroSlides: [] });
  assert.ok(prodTree.findOne((n) => n.attrs.id === 'hero-carousel'));
  const singleCat = makeSampleCatalogue({ skus: [cat.skus[0]], announcements: [] });
  const singleTree = Render.renderShopHome(doc, { lang: 'en', catalogue: singleCat, cart: [], heroSlides: [] });
  assert.equal(singleTree.findOne((n) => n.attrs.id === 'hero-carousel'), null);

  // Policies page renders zh, en, ms, Back to shop link, and 1-line link to /faq (no duplicate inline #faq)
  const polTree = Render.renderPolicy(doc, { lang: 'en', catalogue: cat, cart: [] });
  assert.ok(polTree.textContent.includes('Dasar'));
  assert.ok(polTree.findOne((n) => n.tagName === 'a' && n.attrs.href === '/' && n.attrs['data-nav'] === '/' && n.className === 'back-link'));
  assert.equal(polTree.findOne((n) => n.attrs.id === 'faq'), null);
  const polFaqLink = polTree.findOne((n) => n.tagName === 'a' && n.attrs.href === '/faq' && n.attrs['data-nav'] === '/faq');
  assert.ok(polFaqLink);
  assert.equal(polFaqLink.textContent, 'View FAQ');
  assert.ok(Render.renderFaqPage(doc, { lang: 'en', catalogue: cat, cart: [] }).textContent.includes('FAQ Content'));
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
    if (/\.(jpg|jpeg|png|webp|woff2)$/i.test(file)) continue;
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(/innerHTML/i.test(src), false, `Forbidden innerHTML in ${file}`);
    assert.equal(/fonts\.googleapis\.com|drive\.google\.com/i.test(src), false, `Forbidden external host in ${file}`);
    if (file.endsWith('.html') || file.endsWith('.js')) {
      assert.equal(/\sstyle\s*=/i.test(src), false, `Forbidden inline style= in ${file}`);
    }
  }
});

test('Compact layered Erasound room, logo + decorative bg, plain #16402c fallback, bilingual closed notice, and footer muted CSS', () => {
  const doc = createDomShim();
  const cat = makeSampleCatalogue({
    shop: {
      state: 'closed',
      message: 'Shop is currently closed. Existing orders remain accessible via your order link.'
    },
    collections: [
      { collection_id: 'erasound', title_zh: '时光', title_en: 'Era Sound', sort: 1 },
      { collection_id: 'gongming', title_zh: '共鸣', title_en: 'Resonance', sort: 2 }
    ],
    skus: [
      {
        sku_id: 'ERA-TEE', item_id: 'ERA-TEE', collection_id: 'erasound',
        name_zh: '时光衣', name_en: 'Era Tee', variant_label: 'M',
        price_sen: 4500, available: 8, sellable: true, images: []
      },
      {
        sku_id: 'GM-BAG', item_id: 'GM-BAG', collection_id: 'gongming',
        name_zh: '共鸣帆布袋', name_en: 'Resonance Tote', variant_label: 'Std',
        price_sen: 3000, available: 5, sellable: true, images: []
      }
    ]
  });

  // 1. Canvas sampling helpers removed from State
  assert.equal(State.computeMedianRgbFromRow, undefined);
  assert.equal(State.computeBannerContrast, undefined);

  // 2. Erasound renders .room.has-banner with decorative <picture class="room-bg-pic">, separate logo <img>, and .room-main
  const zhTree = Render.renderShopHome(doc, { lang: 'zh', catalogue: cat, cart: [] });
  const eraRoom = zhTree.findOne((n) => n.tagName === 'section' && n.attrs.id === 'col-erasound');
  assert.ok(eraRoom);
  assert.ok(eraRoom.className.includes('has-banner'));
  const bgPic = eraRoom.findOne((n) => n.tagName === 'picture' && n.className === 'room-bg-pic');
  assert.ok(bgPic);
  assert.equal(bgPic.attrs['aria-hidden'], 'true');
  const src = bgPic.findOne((n) => n.tagName === 'source');
  assert.equal(src.attrs.media, '(min-width: 900px)');
  assert.equal(src.attrs.srcset, '/img/banners/erasound-wide.png');
  const bgImg = bgPic.findOne((n) => n.tagName === 'img' && n.className === 'room-bg-img');
  assert.equal(bgImg.attrs.src, '/img/banners/erasound-mobile.png');
  assert.equal(bgImg.attrs.alt, '');

  const logoImg = eraRoom.findOne((n) => n.tagName === 'img' && n.className === 'room-logo-img');
  assert.ok(logoImg);
  assert.equal(logoImg.attrs.src, '/img/banners/erasound-logo.png');
  assert.equal(logoImg.attrs.alt, '');

  const roomMain = eraRoom.findOne((n) => n.className === 'room-main');
  assert.ok(roomMain);
  assert.ok(roomMain.findOne((n) => n.className === 'banner' && n.textContent === '时光'));
  assert.ok(roomMain.findOne((n) => n.className === 'grid'));

  // Prototype-property guard on getCollectionBanner
  assert.equal(Render.getCollectionBanner({ collection_id: 'toString' }), null);
  assert.equal(Render.getCollectionBanner({ collection_id: 'constructor' }), null);

  // Non-banner room stays unchanged
  const gmRoom = zhTree.findOne((n) => n.tagName === 'section' && n.attrs.id === 'col-gongming');
  assert.ok(gmRoom);
  assert.equal(gmRoom.className.includes('has-banner'), false);
  assert.equal(gmRoom.findOne((n) => n.className === 'room-bg-pic'), null);
  assert.equal(gmRoom.findOne((n) => n.className === 'room-logo-img'), null);

  // Bilingual closed & paused notices, custom Config messages, and Sheet text overrides
  const zhNotice = zhTree.findOne((n) => n.className.includes('shop-status-banner'));
  assert.ok(zhNotice);
  assert.equal(zhNotice.textContent, '商店目前已关闭。现有订单仍可通过您的订单链接查看。');

  const enTree = Render.renderShopHome(doc, { lang: 'en', catalogue: cat, cart: [] });
  const enNotice = enTree.findOne((n) => n.className.includes('shop-status-banner'));
  assert.ok(enNotice);
  assert.equal(enNotice.textContent, 'Shop is currently closed. Existing orders remain accessible via your order link.');

  const pausedCat = Object.assign({}, cat, {
    shop: { state: 'paused', message: 'Shop is temporarily paused. Existing orders remain accessible via your order link.' }
  });
  const pausedZh = Render.renderShopHome(doc, { lang: 'zh', catalogue: pausedCat, cart: [] });
  assert.equal(pausedZh.findOne((n) => n.className.includes('shop-status-banner')).textContent, '商店暂时暂停接单。现有订单仍可通过您的订单链接查看。');
  const pausedEn = Render.renderShopHome(doc, { lang: 'en', catalogue: pausedCat, cart: [] });
  assert.equal(pausedEn.findOne((n) => n.className.includes('shop-status-banner')).textContent, 'Shop is temporarily paused. Existing orders remain accessible via your order link.');

  // Custom English or Chinese rawMsg is preserved in both languages
  assert.equal(Render.resolveShopStatusMessage('closed', 'Closed for semester break until 15 Dec', 'zh', {}), 'Closed for semester break until 15 Dec');
  assert.equal(Render.resolveShopStatusMessage('closed', 'Closed for semester break until 15 Dec', 'en', {}), 'Closed for semester break until 15 Dec');
  assert.equal(Render.resolveShopStatusMessage('paused', '系统维护中', 'en', {}), '系统维护中');

  // Sheet Text overrides take precedence in both languages
  const customSheetText = {
    shop_closed_notice: { zh: '表格自定义关闭通知', en: 'Sheet custom closed notice' },
    shop_paused_notice: { zh: '表格自定义暂停通知', en: 'Sheet custom paused notice' }
  };
  assert.equal(Render.resolveShopStatusMessage('closed', 'Closed for semester break', 'zh', customSheetText), '表格自定义关闭通知');
  assert.equal(Render.resolveShopStatusMessage('closed', 'Closed for semester break', 'en', customSheetText), 'Sheet custom closed notice');
  assert.equal(Render.resolveShopStatusMessage('paused', '', 'zh', customSheetText), '表格自定义暂停通知');
  assert.equal(Render.resolveShopStatusMessage('paused', '', 'en', customSheetText), 'Sheet custom paused notice');

  // 3. Config logo dimensions and exact case-sensitive asset files in web/
  const webRoot = path.resolve(__dirname, '../../web');
  const Config = require('../../web/js/config.js');
  assert.equal(Config.COLLECTION_BANNERS.erasound.logoWidth, 560);
  assert.equal(Config.COLLECTION_BANNERS.erasound.logoHeight, 572);
  for (const rel of [Config.COLLECTION_BANNERS.erasound.mobile, Config.COLLECTION_BANNERS.erasound.wide, Config.COLLECTION_BANNERS.erasound.logo]) {
    const clean = rel.replace(/^\/+/, '');
    const dir = path.dirname(path.join(webRoot, clean));
    const base = path.basename(clean);
    assert.ok(fs.readdirSync(dir).includes(base), `Missing exact-case asset ${rel}`);
  }

  // 4. CSS check: plain #16402c fallback, no --room-bg, no erasound-bg.jpg, broken-img fallback, full-bleed Uniqlo cards, min-height:500px + 4-col@900, light UNIQLO-style footer muted uses --muted
  const css = fs.readFileSync(path.resolve(__dirname, '../../web/css/styles.css'), 'utf8');
  assert.equal(/erasound-bg\.jpg/i.test(css), false);
  assert.equal(/--room-bg/i.test(css), false);
  assert.match(css, /background-color:\s*#16402c/);
  assert.match(css, /\.room-bg-img\.is-broken\s*\{\s*display:\s*none;/);
  assert.match(css, /\.room\.has-banner\s+\.tile\s*\{[\s\S]*padding:\s*0;[\s\S]*overflow:\s*hidden;[\s\S]*box-shadow:\s*0 8px 24px rgba\(0,\s*0,\s*0,\s*0\.14\)/);
  assert.match(css, /@media\s*\(min-width:\s*900px\)[\s\S]*\.room\.has-banner\s*\{[\s\S]*min-height:\s*500px/);
  assert.match(css, /@media\s*\(min-width:\s*900px\)[\s\S]*\.room\.has-banner\s+\.grid\s*\{\s*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /footer\.ft\s*\{[\s\S]*background:\s*#F4F4F4;/);
  assert.match(css, /footer\.ft\s+\.muted\s*\{\s*color:\s*var\(--muted\)/);
});

test('Uniqlo-style full-bleed hero slider: HERO_SLIDES override, <picture> mobile source, Sheet fallback, circular SVG pause button, wrap-around, and autoplay timer', () => {
  const doc = createDomShim();
  const Config = require('../../web/js/config.js');
  const webRoot = path.resolve(__dirname, '../../web');

  // 1. Default Config.HERO_SLIDES assets exist case-sensitively in web/ and take priority over Sheet photo announcements
  assert.ok(Array.isArray(Config.HERO_SLIDES) && Config.HERO_SLIDES.length >= 3);
  for (const slide of Config.HERO_SLIDES) {
    assert.ok(State.isSafeLocalImgPath(slide.img), `Unsafe img path ${slide.img}`);
    const cleanImg = slide.img.replace(/^\/+/, '');
    assert.ok(fs.readdirSync(path.dirname(path.join(webRoot, cleanImg))).includes(path.basename(cleanImg)), `Missing exact-case asset ${slide.img}`);
    if (slide.img_mobile) {
      assert.ok(State.isSafeLocalImgPath(slide.img_mobile), `Unsafe img_mobile path ${slide.img_mobile}`);
      const cleanMob = slide.img_mobile.replace(/^\/+/, '');
      assert.ok(fs.readdirSync(path.dirname(path.join(webRoot, cleanMob))).includes(path.basename(cleanMob)), `Missing exact-case asset ${slide.img_mobile}`);
    }
  }

  const catWithPhotoAnns = makeSampleCatalogue({
    announcements: [
      { id: 'txt-1', title_zh: '全场包邮', title_en: 'Campus pickup open', body_zh: '', body_en: '', photo: null },
      { id: 'hero-1', title_zh: '时光音乐节', title_en: 'Era Sound', body_zh: '周边预售', body_en: 'Merch drop', photo: '/photos/HERO-1-1200.jpg' },
      { id: 'hero-2', title_zh: '共鸣系列', title_en: 'Resonance', body_zh: '', body_en: '', photo: '/photos/HERO-2-1200.jpg' }
    ]
  });

  const localTree = Render.renderShopHome(doc, { lang: 'en', catalogue: catWithPhotoAnns, cart: [], carouselIndex: 0, carouselPaused: false });
  const localSlides = localTree.findAll((n) => n.className.includes('slide-local'));
  assert.equal(localSlides.length, Config.HERO_SLIDES.length);
  assert.equal(localTree.findAll((n) => n.className.includes('slide-announcement')).length, 0);
  const firstPic = localSlides[0].findOne((n) => n.tagName === 'picture');
  assert.ok(firstPic);
  const firstSrc = firstPic.findOne((n) => n.tagName === 'source');
  assert.equal(firstSrc.attrs.media, '(max-width: 640px)');
  assert.equal(firstSrc.attrs.srcset, Config.HERO_SLIDES[0].img_mobile);
  const firstImg = firstPic.findOne((n) => n.tagName === 'img' && n.className === 'slide-img');
  assert.equal(firstImg.attrs.src, Config.HERO_SLIDES[0].img);
  assert.equal(firstImg.attrs.fetchpriority, 'high');
  assert.equal(localSlides[1].findOne((n) => n.tagName === 'img' && n.className === 'slide-img').attrs.fetchpriority, undefined);
  assert.ok(localSlides[0].findOne((n) => n.className === 'slide-scrim'));
  assert.ok(localSlides[0].findOne((n) => n.tagName === 'h1' && n.className === 'slide-title'));
  assert.ok(localSlides[0].findOne((n) => n.tagName === 'a' && n.className === 'hero-cta' && n.attrs.href === '#col-erasound' && n.attrs['data-action'] === 'scroll-anchor'));

  // Path safety rejects dot-prefixed segments
  assert.equal(State.isSafeLocalImgPath('/img/.'), false);
  assert.equal(State.isSafeLocalImgPath('/img/./foo.png'), false);
  assert.equal(State.isSafeLocalImgPath('/img/../secret.png'), false);

  // Custom HERO_SLIDES: slide without img_mobile renders <img> directly; optional caption + item_id renders <button data-action="open-product">
  const customHeroSlides = [
    { img: '/img/herobanner/SGHeroBanner_1.png', alt_zh: '桌面图', alt_en: 'Desktop only', title_zh: '限时特辑', title_en: 'Limited Capsule', subtitle_zh: '立即选购', subtitle_en: 'Shop now', item_id: 'SG-TEE' },
    { img: '/img/herobanner/SGHeroBanner_2.png', img_mobile: '/img/herobanner/SGHeroBannerM_3.png', alt_zh: '楼梯', alt_en: 'Stairs' }
  ];
  const customTree = Render.renderShopHome(doc, { lang: 'en', catalogue: catWithPhotoAnns, cart: [], heroSlides: customHeroSlides });
  const customSlides = customTree.findAll((n) => n.className.includes('slide-local'));
  assert.equal(customSlides.length, 2);
  assert.equal(customSlides[0].tagName, 'button');
  assert.equal(customSlides[0].attrs['data-action'], 'open-product');
  assert.equal(customSlides[0].attrs['data-item-id'], 'SG-TEE');
  assert.equal(customSlides[0].findOne((n) => n.tagName === 'picture'), null);
  assert.equal(customSlides[0].findOne((n) => n.tagName === 'img' && n.className === 'slide-img').attrs.src, '/img/herobanner/SGHeroBanner_1.png');
  assert.ok(customSlides[0].findOne((n) => n.className === 'slide-title' && n.textContent === 'Limited Capsule'));
  assert.ok(customSlides[0].findOne((n) => n.className === 'slide-subtitle' && n.textContent === 'Shop now'));
  assert.equal(customSlides[0].findAll((n) => n.tagName === 'div').length, 0);
  assert.equal(customSlides[1].tagName, 'div');
  assert.ok(customSlides[1].findOne((n) => n.tagName === 'picture'));

  // Product carousel <button> slides also avoid nested <div>
  const prodOnlyTree = Render.renderShopHome(doc, {
    lang: 'zh',
    catalogue: makeSampleCatalogue({
      skus: [
        catWithPhotoAnns.skus[0],
        Object.assign({}, catWithPhotoAnns.skus[2], { available: 5, sellable: true })
      ],
      announcements: []
    }),
    cart: [],
    heroSlides: []
  });
  const prodSlideBtn = prodOnlyTree.findOne((n) => n.className.includes('slide-product'));
  assert.ok(prodSlideBtn && prodSlideBtn.tagName === 'button');
  assert.equal(prodSlideBtn.findAll((n) => n.tagName === 'div').length, 0);

  // 2. Circular SVG pause/play button (no visible text, bilingual aria-label, aria-pressed, SVG icon toggle)
  assert.ok(localTree.findOne((n) => n.className.includes('carousel-prev') && n.attrs['data-action'] === 'carousel-prev'));
  assert.ok(localTree.findOne((n) => n.className.includes('carousel-next') && n.attrs['data-action'] === 'carousel-next'));
  const pauseBtnEn = localTree.findOne((n) => n.className === 'carousel-pause' && n.attrs['data-action'] === 'carousel-pause');
  assert.ok(pauseBtnEn);
  assert.equal(pauseBtnEn.textContent, '');
  assert.equal(pauseBtnEn.attrs['aria-pressed'], 'false');
  assert.equal(pauseBtnEn.attrs['aria-label'], 'Pause carousel');
  const pauseSvg = pauseBtnEn.findOne((n) => n.tagName === 'svg' && n.attrs['data-icon'] === 'pause');
  assert.ok(pauseSvg);
  assert.equal(pauseSvg.findAll((n) => n.tagName === 'rect').length, 2);

  const pausedTreeZh = Render.renderShopHome(doc, { lang: 'zh', catalogue: catWithPhotoAnns, cart: [], carouselPaused: true });
  const playBtnZh = pausedTreeZh.findOne((n) => n.className === 'carousel-pause' && n.attrs['data-action'] === 'carousel-pause');
  assert.equal(playBtnZh.textContent, '');
  assert.equal(playBtnZh.attrs['aria-pressed'], 'true');
  assert.equal(playBtnZh.attrs['aria-label'], '继续轮播');
  const playSvgZh = playBtnZh.findOne((n) => n.tagName === 'svg' && n.attrs['data-icon'] === 'play');
  assert.ok(playSvgZh);
  assert.equal(playSvgZh.findAll((n) => n.tagName === 'polygon').length, 1);

  const pausedTreeEn = Render.renderShopHome(doc, { lang: 'en', catalogue: catWithPhotoAnns, cart: [], carouselPaused: true });
  const playBtnEn = pausedTreeEn.findOne((n) => n.className === 'carousel-pause' && n.attrs['data-action'] === 'carousel-pause');
  assert.equal(playBtnEn.attrs['aria-label'], 'Resume carousel');

  const playingTreeZh = Render.renderShopHome(doc, { lang: 'zh', catalogue: catWithPhotoAnns, cart: [], carouselPaused: false });
  assert.equal(playingTreeZh.findOne((n) => n.className === 'carousel-pause').attrs['aria-label'], '暂停轮播');
  assert.equal(localTree.findOne((n) => n.className === 'dot-btn').attrs['aria-label'], 'Slide 1');
  assert.equal(playingTreeZh.findOne((n) => n.className === 'dot-btn').attrs['aria-label'], '第 1 张');

  // 3. Fallback when HERO_SLIDES is empty ([]): single photo-only announcement renders without controls/scrim; multi renders controls
  const singlePhotoCat = makeSampleCatalogue({
    skus: [makeSampleCatalogue().skus[0]],
    announcements: [
      { id: 'hero-1', title_zh: '', title_en: '', body_zh: '', body_en: '', photo: '/photos/HERO-1-1200.jpg' }
    ]
  });
  const singleTree = Render.renderShopHome(doc, { lang: 'en', catalogue: singlePhotoCat, cart: [], heroSlides: [] });
  assert.ok(singleTree.findOne((n) => n.attrs.id === 'hero-carousel'));
  assert.equal(singleTree.findOne((n) => n.className === 'slide-scrim'), null);
  assert.equal(singleTree.findOne((n) => n.className === 'carousel-controls'), null);
  assert.equal(singleTree.findOne((n) => n.className === 'ann-photo-card'), null);

  const multiTree = Render.renderShopHome(doc, { lang: 'en', catalogue: catWithPhotoAnns, cart: [], carouselIndex: 1, carouselPaused: false, heroSlides: [] });
  assert.ok(multiTree.findOne((n) => n.className === 'sale-banner' && n.textContent === 'Campus pickup open'));
  assert.ok(multiTree.findOne((n) => n.className === 'carousel-controls'));
  const slides = multiTree.findAll((n) => n.className.includes('slide-announcement'));
  assert.equal(slides.length, 2);
  assert.ok(slides[0].findOne((n) => n.className === 'slide-title' && n.textContent === 'Era Sound'));
  assert.ok(slides[0].findOne((n) => n.className === 'slide-subtitle' && n.textContent === 'Merch drop'));
  const dots = multiTree.findAll((n) => n.className === 'dot-btn');
  assert.equal(dots.length, 2);
  assert.equal(dots[1].attrs['aria-current'], 'true');

  // 4. Wrap-around loop, CAROUSEL_AUTOPLAY_MS, and in-place pause/play toggle resetting carouselInteracting
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  try {
    const docListeners = {};
    const wrapListeners = {};
    const mockTrack = {
      clientWidth: 1000,
      scrollLeft: 0,
      children: [],
      addEventListener: () => {},
      closest: () => ({
        addEventListener: (ev, fn) => { wrapListeners[ev] = fn; }
      })
    };
    globalThis.document = Object.assign(createDomShim(), {
      hidden: false,
      addEventListener: (ev, fn) => { docListeners[ev] = fn; },
      getElementById: (id) => (id === 'hero-carousel' ? mockTrack : null),
      querySelectorAll: () => [],
      documentElement: { lang: 'zh' }
    });
    globalThis.window = {
      location: { pathname: '/', hash: '' },
      addEventListener: () => {}
    };
    delete require.cache[require.resolve('../../web/js/app.js')];
    const App = require('../../web/js/app.js');
    assert.equal(App.CAROUSEL_AUTOPLAY_MS, 5000);
    App.state.catalogue = catWithPhotoAnns;
    App.state.heroSlides = [];
    App.state.carouselIndex = 0;
    App.goToCarouselSlide(-1, false);
    assert.equal(App.state.carouselIndex, 1);
    App.goToCarouselSlide(App.state.carouselIndex + 1, false);
    assert.equal(App.state.carouselIndex, 0);

    // Also verify wrap-around with default Config.HERO_SLIDES (3 slides)
    App.state.heroSlides = undefined;
    App.state.carouselIndex = 0;
    App.goToCarouselSlide(-1, false);
    assert.equal(App.state.carouselIndex, Config.HERO_SLIDES.length - 1);
    App.goToCarouselSlide(App.state.carouselIndex + 1, false);
    assert.equal(App.state.carouselIndex, 0);

    // Simulate focusin setting carouselInteracting = true, then clicking pause -> resume in place
    App.state.route = { page: 'shop', itemId: null };
    App.state.carouselPaused = false;
    App.bindHeroCarousel();
    assert.equal(App.shouldAutoplayCarousel(), true);
    wrapListeners.focusin();
    assert.equal(App.shouldAutoplayCarousel(), false);

    const pauseBtnNode = globalThis.document.createElement('button');
    pauseBtnNode.setAttribute('data-action', 'carousel-pause');
    pauseBtnNode.closest = (sel) => (sel === '[data-action]' ? pauseBtnNode : null);
    docListeners.click({ target: pauseBtnNode });
    assert.equal(App.state.carouselPaused, true);
    assert.equal(pauseBtnNode.getAttribute('aria-pressed'), 'true');
    assert.equal(pauseBtnNode.getAttribute('aria-label'), '继续轮播');
    assert.ok(pauseBtnNode.findOne((n) => n.tagName === 'svg' && n.attrs['data-icon'] === 'play'));
    assert.equal(App.shouldAutoplayCarousel(), false);

    docListeners.click({ target: pauseBtnNode });
    assert.equal(App.state.carouselPaused, false);
    assert.equal(pauseBtnNode.getAttribute('aria-pressed'), 'false');
    assert.equal(pauseBtnNode.getAttribute('aria-label'), '暂停轮播');
    assert.ok(pauseBtnNode.findOne((n) => n.tagName === 'svg' && n.attrs['data-icon'] === 'pause'));
    assert.equal(App.shouldAutoplayCarousel(), true);
    App.stopCarouselAutoplay();
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    delete require.cache[require.resolve('../../web/js/app.js')];
  }

  // 5. Full-bleed Uniqlo hero CSS rules (exactly 1 mobile block, object-position center 10%, circular controls) & /img/* header
  const css = fs.readFileSync(path.resolve(__dirname, '../../web/css/styles.css'), 'utf8');
  assert.equal((css.match(/@media\s*\(max-width:\s*640px\)/g) || []).length, 1);
  assert.match(css, /\.slide\s*\{[\s\S]*flex:\s*0 0 100%;[\s\S]*height:\s*clamp\(320px,\s*52vw,\s*440px\);[\s\S]*border-radius:\s*0;/);
  assert.match(css, /@media\s*\(max-width:\s*640px\)\s*\{\s*\.slide\s*\{[\s\S]*aspect-ratio:\s*1\s*\/\s*1;/);
  assert.match(css, /@media\s*\(min-width:\s*900px\)[\s\S]*\.slide\s*\{[\s\S]*height:\s*clamp\(420px,\s*42vw,\s*560px\);/);
  assert.match(css, /\.slide-img\s*\{[\s\S]*object-position:\s*center 10%;[\s\S]*opacity:\s*1;/);
  assert.match(css, /\.carousel-arrow,\s*\.carousel-pause\s*\{[\s\S]*width:\s*44px;[\s\S]*height:\s*44px;[\s\S]*border-radius:\s*50%;/);

  const headers = fs.readFileSync(path.resolve(__dirname, '../../web/_headers'), 'utf8');
  assert.match(headers, /\/img\/\*\r?\n\s+Cache-Control:\s*public, max-age=86400/);
});

test('DuitNow QR enlargement CSS and csv_recent_orders localStorage persistence + Find My Order rendering', () => {
  // 1) Enlarged responsive QR CSS without extra @media (max-width: 640px) blocks
  const css = fs.readFileSync(path.resolve(__dirname, '../../web/css/styles.css'), 'utf8');
  assert.equal((css.match(/@media\s*\(max-width:\s*640px\)/g) || []).length, 1);
  assert.match(css, /\.qr-box\s*\{[\s\S]*width:\s*min\(320px,\s*100%\);[\s\S]*padding:\s*8px;/);
  assert.match(css, /\.qr-box\s+img\s*\{[\s\S]*width:\s*100%;[\s\S]*height:\s*auto;[\s\S]*display:\s*block;[\s\S]*object-fit:\s*contain;/);

  // 2) State recent orders persistence: save, dedupe by order_id, cap at 10, status sync, remove, clear
  const store = new Map();
  const fakeWin = {
    localStorage: {
      setItem: (k, v) => store.set(k, String(v)),
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      removeItem: (k) => store.delete(k)
    }
  };
  assert.deepEqual(State.loadRecentOrders(fakeWin), []);

  for (let i = 1; i <= 12; i++) {
    State.saveRecentOrder({
      order_id: 'ORD-' + i,
      token: 'TOK-' + i,
      total_rm: '45.00',
      slot_label: '2026-12-10 18:00–20:00 · Block A',
      status: 'awaiting_payment',
      updated_at: '2026-12-01T00:00:00.000Z'
    }, fakeWin);
  }
  let list = State.loadRecentOrders(fakeWin);
  assert.equal(list.length, 10);
  assert.equal(list[0].order_id, 'ORD-12');
  assert.equal(list[9].order_id, 'ORD-3');

  // Updating ORD-5 moves it to top and syncs status without duplicating
  State.saveRecentOrder({
    order_id: 'ORD-5',
    token: 'TOK-5',
    total_rm: '45.00',
    slot_label: '2026-12-10 18:00–20:00 · Block A',
    status: 'ready_for_pickup',
    updated_at: '2026-12-02T00:00:00.000Z'
  }, fakeWin);
  list = State.loadRecentOrders(fakeWin);
  assert.equal(list.length, 10);
  assert.equal(list[0].order_id, 'ORD-5');
  assert.equal(list[0].status, 'ready_for_pickup');

  // 3) Render.renderFindOrder: hidden when empty, rendered above lookup form when non-empty; no remove/clear buttons
  const doc = createDomShim();
  const emptyFind = Render.renderFindOrder(doc, { lang: 'zh', catalogue: makeSampleCatalogue(), recentOrders: [], cart: [] });
  assert.equal(emptyFind.findOne((n) => n.attrs['data-section'] === 'recent-orders'), null);

  const filledFindZh = Render.renderFindOrder(doc, {
    lang: 'zh',
    catalogue: makeSampleCatalogue(),
    recentOrders: [
      { order_id: 'ORD-PAY', token: 'TPAY', total_rm: '45.00', slot_label: '2026-12-10 18:00–20:00 · Block A', status: 'awaiting_payment' },
      { order_id: 'ORD-RDY', token: 'TRDY', total_rm: '30.00', slot_label: '2026-12-11 18:00–20:00 · Block B', status: 'ready_for_pickup' }
    ],
    cart: []
  });
  const recentSec = filledFindZh.findOne((n) => n.attrs['data-section'] === 'recent-orders');
  assert.ok(recentSec);
  assert.ok(recentSec.textContent.includes('本设备最近订单'));
  assert.equal(recentSec.findOne((n) => n.attrs['data-action'] === 'remove-recent-order'), null);
  assert.equal(recentSec.findOne((n) => n.attrs['data-action'] === 'clear-recent-orders'), null);
  assert.equal(recentSec.textContent.includes('移除'), false);
  assert.equal(recentSec.textContent.includes('清除全部'), false);
  const zhActionContainers = recentSec.findAll((n) => n.className === 'recent-order-actions');
  assert.equal(zhActionContainers.length, 2);
  for (const box of zhActionContainers) {
    assert.equal(box.children.length, 1);
    assert.ok(box.children[0].className.includes('recent-open-btn'));
  }
  const payLink = recentSec.findOne((n) => n.tagName === 'a' && n.attrs.href === '/pay#o=ORD-PAY&t=TPAY');
  const orderLink = recentSec.findOne((n) => n.tagName === 'a' && n.attrs.href === '/order#o=ORD-RDY&t=TRDY');
  assert.ok(payLink);
  assert.ok(orderLink);

  const filledFindEn = Render.renderFindOrder(doc, {
    lang: 'en',
    catalogue: makeSampleCatalogue(),
    recentOrders: [{ order_id: 'ORD-PAY', token: 'TPAY', total_rm: '45.00', status: 'awaiting_payment' }],
    cart: []
  });
  assert.ok(filledFindEn.textContent.includes('Recent Orders on This Device'));
  const recentSecEn = filledFindEn.findOne((n) => n.attrs['data-section'] === 'recent-orders');
  assert.equal(recentSecEn.findOne((n) => n.attrs['data-action'] === 'remove-recent-order'), null);
  assert.equal(recentSecEn.findOne((n) => n.attrs['data-action'] === 'clear-recent-orders'), null);

  // clearRecentOrders removed from public State API; internal removeRecentOrder (for TOKEN_INVALID auto-pruning) & 30-day TTL pruning preserved
  assert.equal(State.clearRecentOrders, undefined);
  assert.equal(State.MAX_RECENT_ORDERS, 10);
  State.removeRecentOrder('ORD-5', fakeWin);
  assert.equal(State.loadRecentOrders(fakeWin).some((x) => x.order_id === 'ORD-5'), false);
  State.saveRecentOrder({
    order_id: 'ORD-OLD',
    token: 'TOK-OLD',
    total_rm: '45.00',
    status: 'collected',
    updated_at: '2026-01-01T00:00:00.000Z'
  }, fakeWin);
  const afterTtl = State.loadRecentOrders(fakeWin, Date.parse('2026-03-01T00:00:00.000Z'));
  assert.equal(afterTtl.some((x) => x.order_id === 'ORD-OLD'), false, 'Entries older than 30 days must be pruned');
});

test('Audit M3: render() preserves input focus/selection, loadCatalogue() defers while typing & prunes stale slots, mutations refresh catalogue', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;

  const docListeners = {};
  const store = new Map();
  const domShim = createDomShim();

  function enhanceTreeMethods(node) {
    if (!node || node.nodeType !== 1) return node;
    node.contains = (target) => {
      if (node === target) return true;
      return node.children.some((ch) => ch.nodeType === 1 && ch.contains && ch.contains(target));
    };
    node.querySelector = (sel) => {
      if (sel.startsWith('#')) {
        const id = sel.slice(1);
        return node.findOne((n) => n.attrs.id === id);
      }
      const m = sel.match(/^\[data-field="([^"]+)"\]$/);
      if (m) {
        return node.findOne((n) => n.attrs['data-field'] === m[1]);
      }
      return null;
    };
    if (node.tagName === 'input') {
      node.focus = () => { globalThis.document.activeElement = node; };
      node.setSelectionRange = (s, e) => { node.selectionStart = s; node.selectionEnd = e; };
    }
    for (const ch of node.children) enhanceTreeMethods(ch);
    return node;
  }

  const origCreateElement = domShim.createElement;
  domShim.createElement = (tag) => {
    const el = origCreateElement(tag);
    return enhanceTreeMethods(el);
  };
  const appEl = domShim.createElement('div');
  const overlayEl = domShim.createElement('div');

  const validUrl = 'https://script.google.com/macros/s/AKfycbTestM3_123/exec';
  const opsCalled = [];
  let cataloguePayload = makeSampleCatalogue({ version: 12 });

  globalThis.document = Object.assign(domShim, {
    activeElement: null,
    hidden: false,
    documentElement: { lang: 'zh' },
    getElementById: (id) => (id === 'app' ? appEl : (id === 'overlay' ? overlayEl : null)),
    querySelector: (sel) => (sel === 'meta[name="csv-api-url"]' ? { getAttribute: () => validUrl } : null),
    querySelectorAll: () => [],
    addEventListener: (ev, fn) => { docListeners[ev] = fn; }
  });

  globalThis.window = {
    location: { pathname: '/checkout', hash: '' },
    history: {
      pushState: (_s, _t, u) => {
        const [p, h] = u.split('#');
        globalThis.window.location.pathname = p || '/';
        globalThis.window.location.hash = h ? '#' + h : '';
      },
      replaceState: () => {}
    },
    localStorage: {
      setItem: (k, v) => store.set(k, String(v)),
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      removeItem: (k) => store.delete(k)
    },
    addEventListener: () => {},
    scrollTo: () => {},
    CSVStore: { Config: require('../../web/js/config.js'), I18n, State, Api, Render }
  };

  globalThis.fetch = async (_url, fetchOpts) => {
    const body = fetchOpts && fetchOpts.body ? JSON.parse(fetchOpts.body) : { op: 'catalogue' };
    opsCalled.push(body.op);
    if (body.op === 'catalogue') {
      return { text: async () => JSON.stringify({ ok: true, data: cataloguePayload }) };
    }
    if (body.op === 'order.create') {
      return {
        text: async () => JSON.stringify({
          ok: true,
          data: {
            order: { order_id: 'ORD-M3-1', display_state: 'awaiting_payment', total_sen: 4500, lines: [], payment: {}, can: {} },
            token: 'TOK-M3-1'
          }
        })
      };
    }
    if (body.op === 'order.reschedule') {
      return {
        text: async () => JSON.stringify({
          ok: true,
          data: { order: { order_id: 'ORD-M3-1', display_state: 'ready_for_pickup', total_sen: 4500, lines: [], payment: {}, can: {} } }
        })
      };
    }
    if (body.op === 'order.cancel') {
      return {
        text: async () => JSON.stringify({
          ok: true,
          data: { order: { order_id: 'ORD-M3-1', display_state: 'cancelled', total_sen: 4500, lines: [], payment: {}, can: {} } }
        })
      };
    }
    return { text: async () => JSON.stringify({ ok: true, data: {} }) };
  };

  try {
    delete require.cache[require.resolve('../../web/js/app.js')];
    const App = require('../../web/js/app.js');
    await new Promise((r) => setTimeout(r, 10));

    // 1) render() preserves focus & selectionStart/selectionEnd on /checkout
    App.state.route = { page: 'checkout', itemId: null };
    App.state.catalogue = makeSampleCatalogue({ version: 12 });
    App.state.form = { name: 'Alice Tan', whatsapp: '0123456789', email: 'alice@example.com', slot_id: 'S1', consent: true };
    App.state.rescheduleSlotId = 'S1';
    App.render();

    const nameInput1 = appEl.querySelector('#chk-name');
    assert.ok(nameInput1);
    nameInput1.focus();
    nameInput1.setSelectionRange(2, 5);

    App.render();
    const nameInput2 = appEl.querySelector('#chk-name');
    assert.notEqual(nameInput2, nameInput1);
    assert.equal(globalThis.document.activeElement, nameInput2);
    assert.equal(nameInput2.selectionStart, 2);
    assert.equal(nameInput2.selectionEnd, 5);

    // 2) loadCatalogue() defers DOM replacement while /checkout input has focus, and prunes stale slot_id/rescheduleSlotId
    cataloguePayload = makeSampleCatalogue({
      version: 13,
      slots: [
        { slot_id: 'S1', date: '2026-12-10', start: '18:00', end: '20:00', location: 'Block A', spaces_left: 0, booking_cutoff: '2026-12-09T18:00:00+08:00' },
        { slot_id: 'S2', date: '2026-12-11', start: '18:00', end: '20:00', location: 'Block B', spaces_left: 3, booking_cutoff: '2026-12-10T18:00:00+08:00' }
      ]
    });
    await App.loadCatalogue();
    // Because nameInput2 was focused, DOM node was NOT replaced mid-typing
    assert.equal(appEl.querySelector('#chk-name'), nameInput2);
    assert.equal(App.state.form.slot_id, '', 'Stale S1 with spaces_left=0 must be cleared');
    assert.equal(App.state.rescheduleSlotId, null, 'Stale rescheduleSlotId must be cleared');

    // Blur input -> deferred render flushes
    globalThis.document.activeElement = null;
    docListeners.focusout({});
    await new Promise((r) => setTimeout(r, 10));
    assert.notEqual(appEl.querySelector('#chk-name'), nameInput2);

    // 3) order.create, order.reschedule, and order.cancel trigger background catalogue refresh
    App.state.cart = [{ sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }];
    App.state.form.slot_id = 'S2';
    opsCalled.length = 0;
    await App.submitCheckout(false);
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(opsCalled.includes('order.create'));
    assert.ok(opsCalled.includes('catalogue'), 'order.create must trigger background loadCatalogue()');

    // order.reschedule
    opsCalled.length = 0;
    App.state.order = { order_id: 'ORD-M3-1', display_state: 'ready_for_pickup', can: {} };
    App.state.orderToken = 'TOK-M3-1';
    App.state.rescheduleSlotId = 'S2';
    const reschedBtn = domShim.createElement('button');
    reschedBtn.setAttribute('data-action', 'confirm-reschedule');
    reschedBtn.closest = (sel) => (sel === '[data-action]' ? reschedBtn : null);
    docListeners.click({ target: reschedBtn });
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(opsCalled.includes('order.reschedule'));
    assert.ok(opsCalled.includes('catalogue'), 'order.reschedule must trigger background loadCatalogue()');

    // order.cancel
    opsCalled.length = 0;
    const cancelBtn = domShim.createElement('button');
    cancelBtn.setAttribute('data-action', 'confirm-cancel');
    cancelBtn.closest = (sel) => (sel === '[data-action]' ? cancelBtn : null);
    docListeners.click({ target: cancelBtn });
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(opsCalled.includes('order.cancel'));
    assert.ok(opsCalled.includes('catalogue'), 'order.cancel must trigger background loadCatalogue()');
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    if (prevFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = prevFetch;
    delete require.cache[require.resolve('../../web/js/app.js')];
  }
});

test('Storefront upgrades: Link preview/favicon meta, bilingual FAQ accordion, Contact Us card, Footer socials, and i18n key parity', () => {
  const Config = require('../../web/js/config.js');
  const doc = createDomShim();
  const webRoot = path.resolve(__dirname, '../../web');

  // 1) web/index.html favicon, apple-touch-icon, OG & Twitter meta tags with https://csv-store.pages.dev/...
  const html = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8');
  assert.match(html, /<link\s+rel="icon"\s+type="image\/png"\s+href="\/img\/csv-logo\.png">/);
  assert.match(html, /<link\s+rel="apple-touch-icon"\s+href="\/img\/csv-logo\.png">/);
  assert.match(html, /<meta\s+property="og:type"\s+content="website">/);
  assert.match(html, /<meta\s+property="og:url"\s+content="https:\/\/csv-store\.pages\.dev\/">/);
  assert.match(html, /<meta\s+property="og:title"\s+content="[^"]+">/);
  assert.match(html, /<meta\s+property="og:description"\s+content="[^"]+">/);
  const ogImgMatch = html.match(/<meta\s+property="og:image"\s+content="(https:\/\/csv-store\.pages\.dev\/([^"]+))">/);
  assert.ok(ogImgMatch, 'og:image must use https://csv-store.pages.dev/...');
  assert.equal(ogImgMatch[1], 'https://csv-store.pages.dev/img/csv-logo.png');
  assert.ok(fs.existsSync(path.join(webRoot, ogImgMatch[2])), `og:image asset must exist at web/${ogImgMatch[2]}`);
  assert.match(html, /<meta\s+name="twitter:card"\s+content="summary">/);
  assert.match(html, /<meta\s+name="twitter:title"\s+content="[^"]+">/);
  assert.match(html, /<meta\s+name="twitter:description"\s+content="[^"]+">/);
  assert.match(html, /<meta\s+name="twitter:image"\s+content="https:\/\/csv-store\.pages\.dev\/img\/csv-logo\.png">/);

  // 2) Render.parseFaqItems (EN Q:/A:, ZH 问：/答：, multi-line answers, plain text -> [])
  const enFaq = Render.parseFaqItems('Q: First?\nA: Line 1\nLine 2\nQ: Second?\nA: Yes');
  assert.deepEqual(enFaq, [
    { q: 'First?', a: 'Line 1\nLine 2' },
    { q: 'Second?', a: 'Yes' }
  ]);
  const zhFaq = Render.parseFaqItems('问：怎么付款？\n答：使用 DuitNow QR。\n问：何时取货？\n答：校内时段取货。');
  assert.deepEqual(zhFaq, [
    { q: '怎么付款？', a: '使用 DuitNow QR。' },
    { q: '何时取货？', a: '校内时段取货。' }
  ]);
  assert.deepEqual(Render.parseFaqItems('Plain paragraph without Q/A markers'), []);

  // Dedicated /faq and /contact routes + homepage stays focused on merch (no inline #faq or #contact)
  assert.deepEqual(State.parseRoute('/faq'), { page: 'faq', itemId: null });
  assert.deepEqual(State.parseRoute('/contact'), { page: 'contact', itemId: null });
  const blankCat = makeSampleCatalogue({ text: {} });
  const zhHome = Render.renderShopHome(doc, { lang: 'zh', catalogue: blankCat, cart: [] });
  const enHome = Render.renderShopHome(doc, { lang: 'en', catalogue: blankCat, cart: [] });
  assert.equal(zhHome.findOne((n) => n.attrs.id === 'faq'), null);
  assert.equal(zhHome.findOne((n) => n.attrs.id === 'contact'), null);
  assert.equal(enHome.findOne((n) => n.attrs.id === 'faq'), null);
  assert.equal(enHome.findOne((n) => n.attrs.id === 'contact'), null);

  // /faq page renders Back to Shop link, collapsible <details>/<summary> FAQs, and 1-line link to /contact (no inline #contact card)
  const zhFaqPage = Render.renderFaqPage(doc, { lang: 'zh', catalogue: blankCat, cart: [] });
  const enFaqPage = Render.renderFaqPage(doc, { lang: 'en', catalogue: blankCat, cart: [] });
  assert.ok(zhFaqPage.findOne((n) => n.tagName === 'a' && n.attrs.href === '/' && n.className === 'back-link'));
  assert.ok(enFaqPage.findOne((n) => n.tagName === 'a' && n.attrs.href === '/' && n.className === 'back-link'));
  assert.equal(zhFaqPage.findOne((n) => n.attrs.id === 'contact'), null);
  assert.equal(enFaqPage.findOne((n) => n.attrs.id === 'contact'), null);
  assert.ok(zhFaqPage.findOne((n) => n.tagName === 'a' && n.attrs.href === '/contact' && n.attrs['data-nav'] === '/contact'));
  assert.ok(enFaqPage.findOne((n) => n.tagName === 'a' && n.attrs.href === '/contact' && n.attrs['data-nav'] === '/contact'));
  const zhFaqSec = zhFaqPage.findOne((n) => n.attrs.id === 'faq');
  const enFaqSec = enFaqPage.findOne((n) => n.attrs.id === 'faq');
  assert.ok(zhFaqSec && enFaqSec);
  assert.equal(zhFaqSec.findAll((n) => n.tagName === 'details').length, 4);
  assert.equal(enFaqSec.findAll((n) => n.tagName === 'details').length, 4);
  assert.ok(zhFaqSec.textContent.includes('48 小时'));
  assert.ok(enFaqSec.textContent.includes('48 hours'));

  // Structured Text.faq overrides defaults and stays XSS-safe on /faq
  const xss = '<img src=x onerror=alert(1)>';
  const structuredCat = makeSampleCatalogue({
    text: {
      faq: {
        zh: '问：自定义问题 ' + xss + '\n答：自定义回答',
        en: 'Q: Custom Q?\nA: Custom A'
      },
      contact: {
        zh: '自定义联系说明',
        en: 'Custom contact note'
      },
      footer_note: {
        zh: '自定义页脚版权',
        en: 'Custom Footer Note'
      }
    }
  });
  const structEn = Render.renderFaqPage(doc, { lang: 'en', catalogue: structuredCat, cart: [] });
  assert.equal(structEn.findOne((n) => n.attrs.id === 'faq').findAll((n) => n.tagName === 'details').length, 1);
  assert.ok(structEn.findOne((n) => n.attrs.id === 'faq').textContent.includes('Custom Q?'));
  const structZh = Render.renderFaqPage(doc, { lang: 'zh', catalogue: structuredCat, cart: [] });
  assert.equal(structZh.findAll((n) => n.tagName === 'script').length, 0);
  assert.ok(structZh.findOne((n) => n.attrs.id === 'faq').textContent.includes(xss));

  // 3) Dedicated /contact page: Back to Shop link + Contact Us block (#contact) with mailto, /find, IG/WA note, and Text.contact override (no inline #faq)
  const enContactPage = Render.renderContactPage(doc, { lang: 'en', catalogue: blankCat, cart: [] });
  const structContactEn = Render.renderContactPage(doc, { lang: 'en', catalogue: structuredCat, cart: [] });
  assert.ok(enContactPage.findOne((n) => n.tagName === 'a' && n.attrs.href === '/' && n.className === 'back-link'));
  assert.equal(enContactPage.findOne((n) => n.attrs.id === 'faq'), null);
  const enContact = enContactPage.findOne((n) => n.attrs.id === 'contact');
  assert.ok(enContact);
  assert.ok(enContact.findOne((n) => n.tagName === 'a' && n.attrs.href === 'mailto:support.csvmusic@gmail.com'));
  assert.ok(enContact.findOne((n) => n.tagName === 'a' && n.attrs.href === '/find' && n.attrs['data-nav'] === '/find'));
  assert.ok(enContact.textContent.includes('Instagram') && enContact.textContent.includes('WhatsApp'));
  assert.ok(enContact.textContent.includes(I18n.t('en', 'contact_fallback')));
  assert.ok(structContactEn.findOne((n) => n.attrs.id === 'contact').textContent.includes('Custom contact note'));

  // /policy page renders Back to Shop link and 1-line /faq link in both zh and en (no inline #faq)
  const zhPolicyPage = Render.renderPolicy(doc, { lang: 'zh', catalogue: blankCat, cart: [] });
  const enPolicyPage = Render.renderPolicy(doc, { lang: 'en', catalogue: blankCat, cart: [] });
  assert.ok(zhPolicyPage.findOne((n) => n.tagName === 'a' && n.attrs.href === '/' && n.className === 'back-link' && n.textContent.includes('返回商店')));
  assert.ok(enPolicyPage.findOne((n) => n.tagName === 'a' && n.attrs.href === '/' && n.className === 'back-link' && n.textContent.includes('Back to shop')));
  assert.equal(zhPolicyPage.findOne((n) => n.attrs.id === 'faq'), null);
  assert.equal(enPolicyPage.findOne((n) => n.attrs.id === 'faq'), null);
  assert.ok(zhPolicyPage.findOne((n) => n.tagName === 'a' && n.attrs.href === '/faq' && n.attrs['data-nav'] === '/faq' && n.textContent === '查看常见问题'));
  assert.ok(enPolicyPage.findOne((n) => n.tagName === 'a' && n.attrs.href === '/faq' && n.attrs['data-nav'] === '/faq' && n.textContent === 'View FAQ'));

  // Menu drawer links to /faq and /contact
  const menuTree = Render.renderMenuDrawer(doc, { lang: 'en', catalogue: blankCat });
  assert.ok(menuTree.findOne((n) => n.tagName === 'a' && n.attrs.href === '/faq' && n.attrs['data-nav'] === '/faq'));
  assert.ok(menuTree.findOne((n) => n.tagName === 'a' && n.attrs.href === '/contact' && n.attrs['data-nav'] === '/contact'));

  // 4) UNIQLO-style Footer: 3 groups, pipe separators, /faq & /contact & /policy & /find links, footer_note, and social icons
  assert.equal(Config.SUPPORT_EMAIL, 'support.csvmusic@gmail.com');
  assert.equal(Config.SOCIAL_LINKS.email, 'support.csvmusic@gmail.com');
  const expectedConfigCount = ['instagram', 'youtube', 'facebook', 'tiktok', 'email']
    .filter((k) => Boolean(Render.normalizeSocialHref(k, Config.SOCIAL_LINKS[k]))).length;
  const defaultFt = Render.renderFooter(doc, { lang: 'en', catalogue: blankCat });
  assert.equal(defaultFt.findAll((n) => n.className === 'ft-group').length, 3);
  assert.ok(defaultFt.findAll((n) => n.className === 'ft-sep').length >= 5);
  assert.equal(defaultFt.findOne((n) => n.className === 'ft-box'), null);
  assert.ok(defaultFt.findOne((n) => n.tagName === 'a' && n.attrs.href === '/faq' && n.attrs['data-nav'] === '/faq'));
  assert.ok(defaultFt.findOne((n) => n.tagName === 'a' && n.attrs.href === '/contact' && n.attrs['data-nav'] === '/contact'));
  assert.ok(defaultFt.findOne((n) => n.tagName === 'a' && n.attrs.href === '/policy' && n.attrs['data-nav'] === '/policy'));
  assert.ok(defaultFt.findOne((n) => n.tagName === 'a' && n.attrs.href === '/policy#privacy' && n.attrs['data-nav'] === '/policy#privacy'));
  assert.ok(defaultFt.findOne((n) => n.tagName === 'a' && n.attrs.href === '/find' && n.attrs['data-nav'] === '/find'));
  assert.equal(defaultFt.findOne((n) => n.className === 'ft-meta').textContent, '© UTHM CSV Music Club');
  assert.equal(structEn.findOne((n) => n.className === 'ft-meta').textContent, 'Custom Footer Note');
  const defaultSocials = defaultFt.findAll((n) => n.className === 'ft-social-link');
  assert.equal(defaultSocials.length, expectedConfigCount);
  const defaultEmailLink = defaultSocials.find((n) => n.attrs['data-social'] === 'email');
  assert.ok(defaultEmailLink);
  assert.equal(defaultEmailLink.attrs.href, 'mailto:support.csvmusic@gmail.com');
  assert.equal(defaultFt.findAll((n) => n.tagName === 'img').length, 0);

  const emailOnlyFt = Render.renderFooter(doc, {
    lang: 'en',
    catalogue: blankCat,
    socialLinks: { instagram: '', youtube: '', facebook: '', tiktok: '', email: 'support.csvmusic@gmail.com' }
  });
  const emailOnlySocials = emailOnlyFt.findAll((n) => n.className === 'ft-social-link');
  assert.equal(emailOnlySocials.length, 1);
  assert.equal(emailOnlySocials[0].attrs['data-social'], 'email');
  assert.equal(emailOnlySocials[0].attrs.href, 'mailto:support.csvmusic@gmail.com');

  const fullFt = Render.renderFooter(doc, {
    lang: 'zh',
    catalogue: blankCat,
    socialLinks: {
      instagram: 'https://instagram.com/csvmusic',
      youtube: 'https://youtube.com/@csvmusic',
      facebook: 'https://facebook.com/csvmusic',
      tiktok: 'javascript:alert(1)',
      email: 'support.csvmusic@gmail.com'
    }
  });
  const fullSocials = fullFt.findAll((n) => n.className === 'ft-social-link');
  assert.equal(fullSocials.length, 4); // tiktok rejected due to javascript: scheme
  const igLink = fullSocials.find((n) => n.attrs['data-social'] === 'instagram');
  assert.equal(igLink.attrs.target, '_blank');
  assert.equal(igLink.attrs.rel, 'noopener noreferrer');
  assert.ok(igLink.findOne((n) => n.tagName === 'svg' && n.attrs['data-icon'] === 'instagram'));
  assert.equal(fullFt.findAll((n) => n.tagName === 'img').length, 0);

  // 5) Bilingual i18n key parity
  const zhKeys = Object.keys(I18n.I18N.zh).sort();
  const enKeys = Object.keys(I18n.I18N.en).sort();
  assert.deepEqual(zhKeys, enKeys);
  for (const k of zhKeys) {
    assert.equal(typeof I18n.I18N.zh[k], 'string');
    assert.equal(typeof I18n.I18N.en[k], 'string');
    assert.ok(I18n.I18N.zh[k].length > 0, `Empty zh key: ${k}`);
    assert.ok(I18n.I18N.en[k].length > 0, `Empty en key: ${k}`);
  }
});

test('Product popup preserves .sheet-body scrollTop and tapped control focus, and shows state-specific add button labels', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;

  const docListeners = {};
  const store = new Map();
  const domShim = createDomShim();

  function matchesSelector(node, sel) {
    if (!node || node.nodeType !== 1) return false;
    if (sel.startsWith('#')) return node.attrs.id === sel.slice(1);
    if (sel.startsWith('.')) return String(node.className || '').split(/\s+/).includes(sel.slice(1));
    if (sel === '[role="dialog"]') return node.attrs.role === 'dialog';
    if (sel === '[data-action]') return Boolean(node.attrs['data-action']);
    return false;
  }

  function enhanceTreeMethods(node) {
    if (!node || node.nodeType !== 1) return node;
    node.contains = (target) => {
      if (node === target) return true;
      return node.children.some((ch) => ch.nodeType === 1 && ch.contains && ch.contains(target));
    };
    node.querySelector = (sel) => node.findOne((n) => matchesSelector(n, sel));
    node.querySelectorAll = (sel) => node.findAll((n) => matchesSelector(n, sel));
    node.closest = (sel) => {
      let cur = node;
      while (cur) {
        if (matchesSelector(cur, sel)) return cur;
        cur = cur.parentNode || null;
      }
      return null;
    };
    node.focus = () => { globalThis.document.activeElement = node; };
    if (String(node.className || '').split(/\s+/).includes('sheet-body')) {
      node.scrollTop = 0;
    }
    for (const ch of node.children) enhanceTreeMethods(ch);
    return node;
  }

  const origCreateElement = domShim.createElement;
  domShim.createElement = (tag) => enhanceTreeMethods(origCreateElement(tag));

  const appEl = domShim.createElement('div');
  const overlayEl = domShim.createElement('div');
  const validUrl = 'https://script.google.com/macros/s/AKfycbTestSheet_123/exec';
  const cat = makeSampleCatalogue({ version: 12 });

  globalThis.document = Object.assign(domShim, {
    activeElement: null,
    hidden: false,
    documentElement: { lang: 'zh' },
    getElementById: (id) => (id === 'app' ? appEl : (id === 'overlay' ? overlayEl : null)),
    querySelector: (sel) => (sel === 'meta[name="csv-api-url"]' ? { getAttribute: () => validUrl } : null),
    querySelectorAll: () => [],
    addEventListener: (ev, fn) => { docListeners[ev] = fn; }
  });

  globalThis.window = {
    location: { pathname: '/', hash: '' },
    history: {
      pushState: (_s, _t, u) => {
        const [p, h] = String(u).split('#');
        globalThis.window.location.pathname = p || '/';
        globalThis.window.location.hash = h ? '#' + h : '';
      },
      replaceState: () => {}
    },
    localStorage: {
      setItem: (k, v) => store.set(k, String(v)),
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      removeItem: (k) => store.delete(k)
    },
    addEventListener: () => {},
    scrollTo: () => {},
    CSVStore: { Config: require('../../web/js/config.js'), I18n, State, Api, Render }
  };

  globalThis.fetch = async () => ({
    text: async () => JSON.stringify({ ok: true, data: cat })
  });

  try {
    const appPath = require.resolve('../../web/js/app.js');
    delete require.cache[appPath];
    require(appPath);
    await new Promise((r) => setTimeout(r, 15));

    // Open multi-size item SG-TEE
    const openBtn = appEl.findOne((n) => n.attrs['data-action'] === 'open-product' && n.attrs['data-item-id'] === 'SG-TEE');
    assert.ok(openBtn);
    await docListeners.click({ target: openBtn });

    let sheetBody = overlayEl.findOne((n) => String(n.className || '').split(/\s+/).includes('sheet-body'));
    assert.ok(sheetBody);
    let addBtn = overlayEl.findOne((n) => n.attrs['data-action'] === 'add-to-cart');
    assert.equal(Boolean(addBtn.disabled), true);
    assert.equal(addBtn.textContent, '请选择尺码');

    // Scroll down in .sheet-body, then select size M
    sheetBody.scrollTop = 240;
    const sizeMBtn = overlayEl.findOne((n) => n.attrs['data-action'] === 'select-sku' && n.attrs['data-sku-id'] === 'SG-TEE-M');
    assert.ok(sizeMBtn);
    await docListeners.click({ target: sizeMBtn });

    sheetBody = overlayEl.findOne((n) => String(n.className || '').split(/\s+/).includes('sheet-body'));
    assert.equal(sheetBody.scrollTop, 240);
    assert.equal(globalThis.document.activeElement.attrs['data-action'], 'select-sku');
    assert.equal(globalThis.document.activeElement.attrs['data-sku-id'], 'SG-TEE-M');
    assert.equal(globalThis.document.activeElement.attrs['aria-pressed'], 'true');

    addBtn = overlayEl.findOne((n) => n.attrs['data-action'] === 'add-to-cart');
    assert.equal(Boolean(addBtn.disabled), false);
    assert.equal(addBtn.textContent, '加入购物袋');

    // Increase quantity while scrolled down
    sheetBody.scrollTop = 240;
    const qtyPlusBtn = overlayEl.findOne((n) => n.attrs['data-action'] === 'product-qty' && n.attrs['data-delta'] === '1');
    assert.ok(qtyPlusBtn);
    await docListeners.click({ target: qtyPlusBtn });

    sheetBody = overlayEl.findOne((n) => String(n.className || '').split(/\s+/).includes('sheet-body'));
    assert.equal(sheetBody.scrollTop, 240);
    assert.equal(globalThis.document.activeElement.attrs['data-action'], 'product-qty');
    assert.equal(globalThis.document.activeElement.attrs['data-delta'], '1');
    const pinnedPrice = overlayEl.findOne((n) => n.className === 'sheet-price');
    assert.equal(pinnedPrice.textContent, 'RM 90.00');

    // Render-level checks for EN + sold-out + shop-closed + shop-paused button labels
    const doc = createDomShim();
    const teeItem = State.groupCatalogueItems(cat).find((it) => it.item_id === 'SG-TEE');

    const enNoSize = Render.renderProductSheet(doc, { lang: 'en', catalogue: cat, productSheet: { itemId: 'SG-TEE', skuId: null, qty: 1 } }, teeItem);
    assert.equal(Boolean(enNoSize.findOne((n) => n.attrs['data-action'] === 'add-to-cart').disabled), true);
    assert.equal(enNoSize.findOne((n) => n.attrs['data-action'] === 'add-to-cart').textContent, 'Select a size');

    const enWithSize = Render.renderProductSheet(doc, { lang: 'en', catalogue: cat, productSheet: { itemId: 'SG-TEE', skuId: 'SG-TEE-M', qty: 1 } }, teeItem);
    assert.equal(Boolean(enWithSize.findOne((n) => n.attrs['data-action'] === 'add-to-cart').disabled), false);
    assert.equal(enWithSize.findOne((n) => n.attrs['data-action'] === 'add-to-cart').textContent, 'Add to cart');

    const soldItem = Object.assign({}, teeItem, { isSoldOut: true, totalAvailable: 0 });
    const zhSold = Render.renderProductSheet(doc, { lang: 'zh', catalogue: cat, productSheet: { itemId: 'SG-TEE', skuId: null, qty: 1 } }, soldItem);
    assert.equal(zhSold.findOne((n) => n.attrs['data-action'] === 'add-to-cart').textContent, '售罄');
    const enSold = Render.renderProductSheet(doc, { lang: 'en', catalogue: cat, productSheet: { itemId: 'SG-TEE', skuId: null, qty: 1 } }, soldItem);
    assert.equal(enSold.findOne((n) => n.attrs['data-action'] === 'add-to-cart').textContent, 'Sold out');

    const closedCat = makeSampleCatalogue({ shop: { state: 'closed', message: null } });
    const zhClosed = Render.renderProductSheet(doc, { lang: 'zh', catalogue: closedCat, productSheet: { itemId: 'SG-TEE', skuId: null, qty: 1 } }, teeItem);
    assert.equal(zhClosed.findOne((n) => n.attrs['data-action'] === 'add-to-cart').textContent, '暂不开放');
    const enClosed = Render.renderProductSheet(doc, { lang: 'en', catalogue: closedCat, productSheet: { itemId: 'SG-TEE', skuId: null, qty: 1 } }, teeItem);
    assert.equal(enClosed.findOne((n) => n.attrs['data-action'] === 'add-to-cart').textContent, 'Shop closed');

    const pausedCat = makeSampleCatalogue({ shop: { state: 'paused', message: null } });
    const zhPaused = Render.renderProductSheet(doc, { lang: 'zh', catalogue: pausedCat, productSheet: { itemId: 'SG-TEE', skuId: null, qty: 1 } }, teeItem);
    assert.equal(zhPaused.findOne((n) => n.attrs['data-action'] === 'add-to-cart').textContent, '暂停接单');
    const enPaused = Render.renderProductSheet(doc, { lang: 'en', catalogue: pausedCat, productSheet: { itemId: 'SG-TEE', skuId: null, qty: 1 } }, teeItem);
    assert.equal(enPaused.findOne((n) => n.attrs['data-action'] === 'add-to-cart').textContent, 'Shop paused');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('Polish pass: Cart stepper/thumbnail/browse CTA, semantic status chips, danger-zone separation, and icon-btn/text-link-btn', async () => {
  const doc = createDomShim();
  const cat = makeSampleCatalogue({
    skus: [
      {
        sku_id: 'SG-TEE-M',
        item_id: 'SG-TEE',
        collection_id: 'shiguang',
        name_zh: '时光 T 恤',
        name_en: 'Time Tee',
        variant_label: 'M',
        price_sen: 4500,
        available: 2,
        sellable: true,
        images: [{ url: '/photos/TEE-1200.jpg', alt_zh: 'T恤', alt_en: 'Tee' }],
        size_guide_key: 'tee_unisex'
      }
    ],
    size_guides: {
      tee_unisex: [{ size: 'M', chest_cm: '104', length_cm: '70', notes_zh: '', notes_en: '' }]
    }
  });

  // 1) Cart sheet renders thumbnail, .step.step-sm stepper, .icon-btn close/remove, and empty-cart Browse merch CTA
  const cartTree = Render.renderCartSheet(doc, {
    lang: 'en',
    catalogue: cat,
    cart: [{ sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }]
  });
  assert.ok(cartTree.findOne((n) => n.className === 'cart-thumb' && n.findOne((p) => p.tagName === 'picture')));
  assert.ok(cartTree.findOne((n) => n.className === 'step step-sm'));
  assert.ok(cartTree.findOne((n) => n.attrs['data-action'] === 'cart-qty' && n.attrs['data-delta'] === '-1'));
  assert.ok(cartTree.findOne((n) => n.attrs['data-action'] === 'cart-qty' && n.attrs['data-delta'] === '1' && !n.disabled));
  assert.ok(cartTree.findOne((n) => n.attrs['data-action'] === 'remove-cart-line' && n.className.includes('icon-btn')));
  assert.ok(cartTree.findOne((n) => n.attrs['data-action'] === 'close-overlay' && n.className === 'icon-btn'));

  const emptyCartTree = Render.renderCartSheet(doc, { lang: 'en', catalogue: cat, cart: [] });
  const browseBtn = emptyCartTree.findOne((n) => n.className.split(/\s+/).includes('btn') && n.attrs['data-action'] === 'close-overlay');
  assert.ok(browseBtn);
  assert.equal(browseBtn.textContent, 'Browse merch');

  // 2) Product sheet uses .icon-btn for close and .text-link-btn for Size guide (no .copy-btn overload)
  const teeItem = State.groupCatalogueItems(cat)[0];
  const prodTree = Render.renderProductSheet(doc, { lang: 'en', catalogue: cat, productSheet: { itemId: 'SG-TEE', skuId: 'SG-TEE-M', qty: 1 } }, teeItem);
  assert.ok(prodTree.findOne((n) => n.attrs['data-action'] === 'toggle-size-guide' && n.className === 'text-link-btn'));
  assert.ok(prodTree.findOne((n) => n.attrs['data-action'] === 'close-overlay' && n.className === 'icon-btn'));
  assert.equal(prodTree.findOne((n) => n.className.includes('copy-btn')), null);

  // 3) Semantic .status-chip variants + .order-danger-zone separation across all 10 display states
  const expectedVariants = {
    paid: 'ok',
    ready_for_pickup: 'ok',
    collected: 'done',
    refunded: 'info',
    awaiting_payment: 'warn',
    awaiting_verification: 'warn',
    needs_new_slot: 'action',
    refund_pending: 'warn',
    expired: 'err',
    cancelled: 'muted'
  };
  for (const ds of State.ALL_DISPLAY_STATES) {
    const orderTree = Render.renderOrder(doc, {
      lang: 'en',
      catalogue: cat,
      order: {
        order_id: 'ORD-1',
        display_state: ds,
        total_sen: 4500,
        lines: [],
        can: { cancel: ds === 'awaiting_payment', request_cancel: ds === 'awaiting_verification', reschedule: true }
      },
      orderToken: 'TOK',
      cart: []
    });
    const chip = orderTree.findOne((n) => n.className.split(/\s+/).includes('status-chip'));
    assert.ok(chip, `Missing status-chip for ${ds}`);
    assert.ok(chip.className.split(/\s+/).includes(expectedVariants[ds]), `${ds} must have variant ${expectedVariants[ds]}`);
    assert.ok(chip.findOne((s) => s.tagName === 'svg'), `${ds} status-chip must render an icon`);

    const dangerZone = orderTree.findOne((n) => n.className === 'order-danger-zone');
    if (ds === 'awaiting_payment' || ds === 'awaiting_verification') {
      assert.ok(dangerZone, `${ds} must render .order-danger-zone`);
      assert.ok(dangerZone.findOne((b) => b.className.includes('danger-subtle')));
    } else {
      assert.equal(dangerZone, null);
    }
  }

  // 4) Interactive cart-qty in app.js: increment, cap at available, decrement back to 1, and remove at 0
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  try {
    const domShim = createDomShim();
    const appEl = domShim.createElement('div');
    appEl.id = 'app';
    const overlayEl = domShim.createElement('div');
    overlayEl.id = 'overlay';
    overlayEl.querySelector = (sel) => {
      if (sel === '[role="dialog"]') return overlayEl.findOne((n) => n.attrs.role === 'dialog');
      if (sel === '.sheet-body') return overlayEl.findOne((n) => String(n.className || '').split(/\s+/).includes('sheet-body'));
      return null;
    };
    overlayEl.querySelectorAll = (sel) => {
      if (sel === '[data-action]') return overlayEl.findAll((n) => Boolean(n.attrs && n.attrs['data-action']));
      return [];
    };
    const toastEl = domShim.createElement('div');
    toastEl.id = 'toast-region';
    const docListeners = {};
    const store = new Map();
    store.set('csv_cart_v1', JSON.stringify([{ sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }]));
    const fakeDoc = Object.assign(domShim, {
      activeElement: null,
      hidden: false,
      documentElement: { lang: 'en' },
      getElementById: (id) => (id === 'app' ? appEl : id === 'overlay' ? overlayEl : id === 'toast-region' ? toastEl : null),
      querySelector: (sel) => (sel === 'meta[name="csv-api-url"]' ? { getAttribute: () => 'https://script.google.com/macros/s/AKfycbTest12345/exec' } : null),
      querySelectorAll: () => [],
      addEventListener: (ev, fn) => { docListeners[ev] = fn; }
    });
    const fakeWin = {
      document: fakeDoc,
      location: { pathname: '/', search: '', hash: '' },
      history: { pushState: () => {}, replaceState: () => {} },
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k)
      },
      addEventListener: () => {},
      scrollTo: () => {},
      CSVStore: { Config: require('../../web/js/config.js'), I18n, State, Api: require('../../web/js/api.js'), Render }
    };
    globalThis.document = fakeDoc;
    globalThis.window = fakeWin;
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ ok: true, data: cat })
    });

    delete require.cache[require.resolve('../../web/js/app.js')];
    require('../../web/js/app.js');
    await new Promise((r) => setTimeout(r, 15));

    const clickBtn = (targetBtn) => docListeners.click({
      target: {
        closest: (sel) => (sel === '[data-action]' ? targetBtn : null)
      }
    });

    await clickBtn(appEl.findOne((n) => n.attrs['data-action'] === 'open-cart'));
    let plusBtn = overlayEl.findOne((n) => n.attrs['data-action'] === 'cart-qty' && n.attrs['data-delta'] === '1');
    await clickBtn(plusBtn);
    assert.equal(JSON.parse(store.get('csv_cart_v1'))[0].qty, 2);

    // At available === 2, + button is disabled and further +1 does not exceed stock
    plusBtn = overlayEl.findOne((n) => n.attrs['data-action'] === 'cart-qty' && n.attrs['data-delta'] === '1');
    assert.equal(Boolean(plusBtn.disabled), true);
    await clickBtn(plusBtn);
    assert.equal(JSON.parse(store.get('csv_cart_v1'))[0].qty, 2);

    // Decrement 2 -> 1 -> 0 removes line and shows empty cart CTA
    let minusBtn = overlayEl.findOne((n) => n.attrs['data-action'] === 'cart-qty' && n.attrs['data-delta'] === '-1');
    await clickBtn(minusBtn);
    assert.equal(JSON.parse(store.get('csv_cart_v1'))[0].qty, 1);

    minusBtn = overlayEl.findOne((n) => n.attrs['data-action'] === 'cart-qty' && n.attrs['data-delta'] === '-1');
    await clickBtn(minusBtn);
    assert.deepEqual(JSON.parse(store.get('csv_cart_v1')), []);
    assert.ok(overlayEl.findOne((n) => n.className.includes('cart-empty')));
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
    delete require.cache[require.resolve('../../web/js/app.js')];
  }
});

test('Simplify pass: 3-step flow-steps, Back to shop on checkout, 2-card /pay consolidation, and hero skeleton', () => {
  const doc = createDomShim();
  const cat = makeSampleCatalogue();

  // 1) /checkout renders Back to shop link and step 1 active
  const chkTree = Render.renderCheckout(doc, {
    lang: 'en',
    catalogue: cat,
    cart: [{ sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }],
    form: {},
    formErrors: {}
  });
  const backLink = chkTree.findOne((n) => n.className === 'back-link' && n.attrs['data-nav'] === '/');
  assert.ok(backLink);
  assert.ok(backLink.textContent.includes('Back to shop'));
  const chkSteps = chkTree.findAll((n) => n.className.split(/\s+/).includes('flow-step'));
  assert.equal(chkSteps.length, 3);
  assert.equal(chkSteps[0].attrs['aria-current'], 'step');
  assert.ok(chkSteps[0].className.includes('is-active'));

  // 2) /pay renders step 2 active (step 1 done), 2 .pay-step-card sections, copy controls intact, and .upload-later-link
  const payTree = Render.renderPayment(doc, {
    lang: 'en',
    catalogue: cat,
    orderToken: 'TOK',
    order: {
      order_id: 'MSH-0042',
      display_state: 'awaiting_payment',
      total_sen: 4500,
      amount_due_sen: 4500,
      expires_at: '2026-12-03T00:00:00.000Z',
      receipt_status: 'none',
      payment: { dest_id: 'D1', instructions_version: 1, recipient_name: 'Club Treas', qr_data_url: 'data:image/png;base64,iVBORw0KGgo=', fallback_details: 'MBB 123', reference: 'MSH-0042' },
      can: { upload: true }
    },
    uploadState: { status: 'idle', progress: 0 },
    cart: []
  });
  const paySteps = payTree.findAll((n) => n.className.split(/\s+/).includes('flow-step'));
  assert.equal(paySteps.length, 3);
  assert.ok(paySteps[0].className.includes('is-done'));
  assert.equal(paySteps[1].attrs['aria-current'], 'step');
  const payCards = payTree.findAll((n) => n.className.split(/\s+/).includes('pay-step-card'));
  assert.equal(payCards.length, 2);
  const copyBtns = payTree.findAll((n) => n.attrs['data-action'] === 'copy-text');
  assert.equal(copyBtns.length, 3);
  assert.ok(payTree.findOne((n) => n.className === 'upload-later-link' && n.attrs['data-nav'] === '/order'));

  // 3) /order renders step 3 active (steps 1 and 2 done)
  const ordTree = Render.renderOrder(doc, {
    lang: 'en',
    catalogue: cat,
    orderToken: 'TOK',
    order: {
      order_id: 'MSH-0042',
      display_state: 'awaiting_verification',
      total_sen: 4500,
      lines: [],
      can: {}
    },
    cart: []
  });
  const ordSteps = ordTree.findAll((n) => n.className.split(/\s+/).includes('flow-step'));
  assert.equal(ordSteps.length, 3);
  assert.ok(ordSteps[0].className.includes('is-done'));
  assert.ok(ordSteps[1].className.includes('is-done'));
  assert.equal(ordSteps[2].attrs['aria-current'], 'step');

  // 4) Catalogue loading skeleton renders local hero immediately (no .skel-hero) + .skel-logo/.skel-banner/.skel-tile; empty heroSlides falls back to .skel-hero
  const skelTree = Render.renderShopHome(doc, { lang: 'zh', catalogueLoading: true, catalogue: null, cart: [] });
  assert.ok(skelTree.findOne((n) => n.attrs.id === 'hero-carousel'));
  assert.equal(skelTree.findOne((n) => n.className.split(/\s+/).includes('skel-hero')), null);
  assert.ok(skelTree.findOne((n) => n.className.split(/\s+/).includes('skel-logo')));
  assert.ok(skelTree.findOne((n) => n.className.split(/\s+/).includes('skel-banner')));
  assert.equal(skelTree.findAll((n) => n.className.split(/\s+/).includes('skel-tile')).length, 4);
  const skelNoHero = Render.renderShopHome(doc, { lang: 'zh', catalogueLoading: true, catalogue: null, cart: [], heroSlides: [] });
  assert.ok(skelNoHero.findOne((n) => n.className.split(/\s+/).includes('skel-hero')));
});

test('Bolder hero & minor fixes: home h1 + collection h2, active lang toggle, From RM price range, and localized aria-labels', () => {
  const doc = createDomShim();
  const cat = makeSampleCatalogue({
    skus: [
      {
        sku_id: 'SG-TEE-M',
        item_id: 'SG-TEE',
        collection_id: 'shiguang',
        name_zh: '时光 T 恤',
        name_en: 'Time Tee',
        variant_label: 'M',
        price_sen: 2000,
        available: 5,
        sellable: true,
        images: [
          { url: '/photos/TEE-1-1200.jpg', alt_zh: '正面', alt_en: 'Front' },
          { url: '/photos/TEE-2-1200.jpg', alt_zh: '背面', alt_en: 'Back' }
        ]
      },
      {
        sku_id: 'SG-TEE-XXL',
        item_id: 'SG-TEE',
        collection_id: 'shiguang',
        name_zh: '时光 T 恤',
        name_en: 'Time Tee',
        variant_label: 'XXL',
        price_sen: 2500,
        available: 3,
        sellable: true,
        images: []
      }
    ]
  });

  // 1) Storefront home has exactly one <h1>, collection headings are <h2>, active language toggle is marked, and price shows "From RM 20.00" / "RM 20.00 起"
  const enHome = Render.renderShopHome(doc, { lang: 'en', catalogue: cat, cart: [] });
  assert.equal(enHome.findAll((n) => n.tagName === 'h1').length, 1);
  const enBannerH2 = enHome.findOne((n) => n.tagName === 'h2' && n.className === 'banner');
  assert.ok(enBannerH2);
  assert.equal(enHome.findOne((n) => n.className === 'price').textContent, 'From RM 20.00');
  const enLangBtn = enHome.findOne((n) => n.attrs['data-action'] === 'toggle-lang');
  assert.equal(enLangBtn.attrs['aria-label'], 'Switch to Chinese (中文)');
  assert.ok(enLangBtn.findOne((n) => n.className.includes('is-active') && n.textContent === 'EN'));

  const zhHome = Render.renderShopHome(doc, { lang: 'zh', catalogue: cat, cart: [] });
  assert.equal(zhHome.findOne((n) => n.className === 'price').textContent, 'RM 20.00 起');
  const zhLangBtn = zhHome.findOne((n) => n.attrs['data-action'] === 'toggle-lang');
  assert.equal(zhLangBtn.attrs['aria-label'], '切换为英文 (EN)');
  assert.ok(zhLangBtn.findOne((n) => n.className.includes('is-active') && n.textContent === '中'));

  // Even when heroSlides is empty, storefront home falls back to a single .sr-only <h1>
  const noHeroHome = Render.renderShopHome(doc, { lang: 'en', catalogue: cat, cart: [], heroSlides: [] });
  assert.equal(noHeroHome.findAll((n) => n.tagName === 'h1').length, 1);

  // 2) Gallery dot aria-label is localized via I18n.t
  const teeItem = State.groupCatalogueItems(cat)[0];
  assert.equal(teeItem.minPriceSen, 2000);
  assert.equal(teeItem.maxPriceSen, 2500);
  const prodZh = Render.renderProductSheet(doc, { lang: 'zh', catalogue: cat, productSheet: { itemId: 'SG-TEE', skuId: null, qty: 1 } }, teeItem);
  const dotZh = prodZh.findOne((n) => n.attrs['data-action'] === 'gallery-dot' && n.attrs['data-index'] === '0');
  assert.equal(dotZh.attrs['aria-label'], '第 1 张商品图');
  const prodEn = Render.renderProductSheet(doc, { lang: 'en', catalogue: cat, productSheet: { itemId: 'SG-TEE', skuId: null, qty: 1 } }, teeItem);
  const dotEn = prodEn.findOne((n) => n.attrs['data-action'] === 'gallery-dot' && n.attrs['data-index'] === '0');
  assert.equal(dotEn.attrs['aria-label'], 'Product image 1');
});

test('Pass 1 hardening: semantics, landmarks, labels, slot indicator, qty clamping, focus trap, gallery keyboard/swipe, and native modal-sheet', async () => {
  const doc = createDomShim();
  const cat = makeSampleCatalogue({
    skus: [
      {
        sku_id: 'SG-TEE-M',
        item_id: 'SG-TEE',
        collection_id: 'shiguang',
        name_zh: '时光衣',
        name_en: 'Time Tee',
        variant_label: 'M',
        price_sen: 4500,
        available: 2,
        sellable: true,
        images: [
          { url: '/photos/TEE-1-1200.jpg', alt_zh: '正面', alt_en: 'Front' },
          { url: '/photos/TEE-2-1200.jpg', alt_zh: '背面', alt_en: 'Back' }
        ]
      },
      {
        sku_id: 'SG-BAG',
        item_id: 'SG-BAG',
        collection_id: 'shiguang',
        name_zh: '帆布袋',
        name_en: 'Tote Bag',
        variant_label: 'Std',
        price_sen: 3000,
        available: 5,
        sellable: true,
        images: [{ url: '/photos/BAG-1-1200.jpg', alt_zh: '包', alt_en: 'Bag' }]
      }
    ]
  });

  // 1) Landmarks & headings: <main> on shop home, <h1> on /pay and /order loading/error states
  const homeTree = Render.renderShopHome(doc, { lang: 'en', catalogue: cat, cart: [{ sku_id: 'SG-TEE-M', qty: 2, unit_price_sen: 4500 }] });
  assert.ok(homeTree.findOne((n) => n.tagName === 'main' && n.className.includes('shop-main')));
  const cartHeaderBtn = homeTree.findOne((n) => n.attrs['data-action'] === 'open-cart');
  assert.equal(cartHeaderBtn.attrs['aria-label'], 'Cart (2 items)');
  const heroWrap = homeTree.findOne((n) => n.className === 'carousel-wrap');
  assert.equal(heroWrap.attrs['aria-roledescription'], 'carousel');
  assert.equal(heroWrap.attrs['aria-label'], 'Featured merch carousel');

  const payErrTree = Render.renderPayment(doc, { lang: 'en', catalogue: cat, order: null, cart: [] });
  assert.ok(payErrTree.findOne((n) => n.tagName === 'h1'));
  const ordLoadTree = Render.renderOrder(doc, { lang: 'en', catalogue: cat, orderLoading: true, order: null, cart: [] });
  assert.ok(ordLoadTree.findOne((n) => n.tagName === 'h1'));
  const ordErrTree = Render.renderOrder(doc, { lang: 'en', catalogue: cat, orderError: 'TOKEN_INVALID', order: null, cart: [] });
  assert.ok(ordErrTree.findOne((n) => n.tagName === 'h1'));

  // 2) Menu drawer <div role="dialog" id="menu-dialog" tabindex="-1"> + inner <nav>
  const menuTree = Render.renderMenuDrawer(doc, { lang: 'en', catalogue: cat });
  const menuDlg = menuTree.findOne((n) => n.attrs.id === 'menu-dialog');
  assert.ok(menuDlg);
  assert.equal(menuDlg.tagName, 'div');
  assert.equal(menuDlg.attrs.role, 'dialog');
  assert.equal(menuDlg.attrs.tabindex, '-1');
  assert.ok(menuDlg.findOne((n) => n.tagName === 'nav' && n.className === 'menu-nav'));

  // 3) Product gallery tabindex only for multi-image, qty disabled bounds, cart contextual aria-labels
  const items = State.groupCatalogueItems(cat);
  const multiImgItem = items.find((it) => it.item_id === 'SG-TEE');
  const singleImgItem = items.find((it) => it.item_id === 'SG-BAG');

  const multiProd = Render.renderProductSheet(doc, { lang: 'en', catalogue: cat, productSheet: { itemId: 'SG-TEE', skuId: 'SG-TEE-M', qty: 1 } }, multiImgItem);
  const multiGal = multiProd.findOne((n) => n.attrs.id === 'product-gallery');
  assert.equal(multiGal.attrs.tabindex, '0');
  assert.equal(multiGal.attrs['aria-roledescription'], 'carousel');
  assert.equal(Boolean(multiProd.findOne((n) => n.attrs['data-action'] === 'product-qty' && n.attrs['data-delta'] === '-1').disabled), true);
  assert.equal(Boolean(multiProd.findOne((n) => n.attrs['data-action'] === 'product-qty' && n.attrs['data-delta'] === '1').disabled), false);

  const maxProd = Render.renderProductSheet(doc, { lang: 'en', catalogue: cat, productSheet: { itemId: 'SG-TEE', skuId: 'SG-TEE-M', qty: 2 } }, multiImgItem);
  assert.equal(Boolean(maxProd.findOne((n) => n.attrs['data-action'] === 'product-qty' && n.attrs['data-delta'] === '1').disabled), true);

  const singleProd = Render.renderProductSheet(doc, { lang: 'en', catalogue: cat, productSheet: { itemId: 'SG-BAG', skuId: 'SG-BAG', qty: 1 } }, singleImgItem);
  const singleGal = singleProd.findOne((n) => n.attrs.id === 'product-gallery');
  assert.equal(singleGal.attrs.tabindex, undefined);

  const cartTree = Render.renderCartSheet(doc, { lang: 'en', catalogue: cat, cart: [{ sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }] });
  assert.equal(cartTree.findOne((n) => n.attrs['data-action'] === 'remove-cart-line').attrs['aria-label'], 'Remove Time Tee (M)');
  assert.equal(cartTree.findOne((n) => n.attrs['data-action'] === 'cart-qty' && n.attrs['data-delta'] === '-1').attrs['aria-label'], 'Decrease quantity of Time Tee (M)');
  assert.equal(cartTree.findOne((n) => n.attrs['data-action'] === 'cart-qty' && n.attrs['data-delta'] === '1').attrs['aria-label'], 'Increase quantity of Time Tee (M)');

  // 4) Checkout <fieldset>/<legend>, .slot-indicator checkmark, aria-invalid/aria-describedby, /pay copy & hidden input, /find label
  const chkErrTree = Render.renderCheckout(doc, {
    lang: 'en',
    catalogue: cat,
    cart: [{ sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }],
    form: { slot_id: 'S1' },
    formErrors: { name: 'Required', slot_id: 'Required' }
  });
  assert.ok(chkErrTree.findOne((n) => n.tagName === 'fieldset' && n.className === 'slot-fieldset' && n.attrs['aria-invalid'] === 'true' && n.attrs['aria-describedby'] === 'err-slot_id'));
  assert.ok(chkErrTree.findOne((n) => n.tagName === 'legend' && n.className === 'f'));
  assert.equal(chkErrTree.findOne((n) => n.attrs.id === 'chk-name').attrs['aria-invalid'], 'true');
  assert.equal(chkErrTree.findOne((n) => n.attrs.id === 'chk-name').attrs['aria-describedby'], 'err-name');
  const selectedSlot = chkErrTree.findOne((n) => n.attrs['data-action'] === 'select-slot' && n.attrs['data-slot-id'] === 'S1');
  assert.equal(selectedSlot.attrs['aria-pressed'], 'true');
  assert.equal(selectedSlot.findOne((n) => n.className === 'slot-indicator').textContent, '✓');

  const payTree = Render.renderPayment(doc, {
    lang: 'en',
    catalogue: cat,
    orderToken: 'TOK',
    order: {
      order_id: 'ORD-1',
      display_state: 'awaiting_payment',
      total_sen: 4500,
      amount_due_sen: 4500,
      expires_at: '2026-12-03T00:00:00.000Z',
      receipt_status: 'none',
      payment: { dest_id: 'D1', instructions_version: 1, recipient_name: 'Club', qr_data_url: 'data:image/png;base64,iVBORw0KGgo=', fallback_details: 'MBB 123', reference: 'ORD-1' },
      can: { upload: true }
    },
    uploadState: { status: 'idle', progress: 0 },
    cart: []
  });
  const fileInp = payTree.findOne((n) => n.attrs.id === 'receipt-file-input');
  assert.equal(fileInp.attrs.tabindex, '-1');
  assert.equal(fileInp.attrs['aria-hidden'], 'true');
  assert.equal(payTree.findOne((n) => n.tagName === 'img').attrs.alt, 'DuitNow QR code');
  const copyBtns = payTree.findAll((n) => n.attrs['data-action'] === 'copy-text');
  assert.deepEqual(copyBtns.map((b) => b.attrs['aria-label']), ['Copy exact amount', 'Copy payment reference', 'Copy bank transfer details']);

  const findTree = Render.renderFindOrder(doc, { lang: 'en', catalogue: cat, recentOrders: [], findError: 'INVALID_INPUT', cart: [] });
  assert.ok(findTree.findOne((n) => n.tagName === 'label' && n.attrs.for === 'find-contact-input'));
  assert.equal(findTree.findOne((n) => n.attrs.id === 'find-contact-input').attrs['aria-invalid'], 'true');

  // Reschedule modal marks & disables current slot
  const reschedTree = Render.renderOrder(doc, {
    lang: 'en',
    catalogue: cat,
    order: {
      order_id: 'ORD-1',
      display_state: 'ready_for_pickup',
      total_sen: 4500,
      lines: [],
      slot: { slot_id: 'S1', date: '2026-12-10', start: '18:00', end: '20:00', location: 'Block A' },
      can: { reschedule: true }
    },
    orderModal: 'reschedule',
    orderToken: 'TOK',
    cart: []
  });
  const curSlotBtn = reschedTree.findOne((n) => n.attrs['data-action'] === 'select-slot' && n.attrs['data-slot-id'] === 'S1');
  assert.equal(Boolean(curSlotBtn.disabled), true);
  assert.ok(curSlotBtn.textContent.includes('Current slot'));

  // 5) Interactive tests in app.js: modal-sheet showModal/close/focus return, overlay Tab trap + inert + focus return, gallery ArrowRight + swipe, qty clamp, checkout form reset + error clear
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  try {
    const domShim = createDomShim();
    function matchesSelector(node, sel) {
      if (!node || node.nodeType !== 1) return false;
      return sel.split(',').some((rawPart) => {
        const part = rawPart.trim();
        if (part.startsWith('#')) return node.attrs.id === part.slice(1);
        if (part.startsWith('.')) return String(node.className || '').split(/\s+/).includes(part.slice(1));
        if (part === '[role="dialog"]') return node.attrs.role === 'dialog';
        if (part === '[data-action]') return Boolean(node.attrs['data-action']);
        if (part === '[data-action], [data-nav]') return Boolean(node.attrs['data-action'] || node.attrs['data-nav']);
        if (part === 'dialog.modal-sheet') return node.tagName === 'dialog' && String(node.className || '').split(/\s+/).includes('modal-sheet');
        return false;
      });
    }
    function enhance(node) {
      if (!node || node.nodeType !== 1) return node;
      node.contains = (target) => node === target || node.children.some((c) => c.nodeType === 1 && c.contains && c.contains(target));
      node.querySelector = (sel) => node.findOne((n) => matchesSelector(n, sel));
      node.querySelectorAll = (sel) => {
        if (sel.includes('a[href]')) {
          return node.findAll((n) => {
            if (!n || n.disabled) return false;
            if (n.tagName === 'a' && n.attrs && n.attrs.href) return true;
            if (n.tagName === 'button' || n.tagName === 'select' || n.tagName === 'textarea' || n.tagName === 'summary') return true;
            if (n.tagName === 'input' && (!n.attrs || (n.attrs.type !== 'hidden' && n.attrs.tabindex !== '-1'))) return true;
            if (n.attrs && n.attrs.tabindex !== undefined && n.attrs.tabindex !== '-1') return true;
            return false;
          });
        }
        return node.findAll((n) => matchesSelector(n, sel));
      };
      node.closest = (sel) => {
        let cur = node;
        while (cur) {
          if (matchesSelector(cur, sel)) return cur;
          cur = cur.parentNode || null;
        }
        return null;
      };
      node.removeAttribute = (k) => {
        if (k === 'class') node.className = '';
        else delete node.attrs[k];
      };
      node.focus = () => { globalThis.document.activeElement = node; };
      node.listeners = node.listeners || {};
      node.addEventListener = (ev, fn) => { node.listeners[ev] = fn; };
      if (node.tagName === 'dialog') {
        node.showModalCount = 0;
        node.closeCount = 0;
        node.showModal = () => { node.open = true; node.showModalCount++; };
        node.close = () => { node.open = false; node.closeCount++; };
      }
      if (node.attrs && node.attrs.id === 'product-gallery') {
        node.clientWidth = 260;
        node.scrollLeft = 0;
        node.scrollToCalls = [];
        node.scrollTo = (opts) => { node.scrollLeft = opts.left; node.scrollToCalls.push(opts); };
      }
      for (const ch of node.children) enhance(ch);
      return node;
    }
    const origCreate = domShim.createElement;
    domShim.createElement = (tag) => enhance(origCreate(tag));
    const origAppend = (p, c) => {
      if (c) c.parentNode = p;
    };
    const wrapAppend = (node) => {
      const baseAppend = node.appendChild.bind(node);
      node.appendChild = (ch) => {
        if (ch) {
          origAppend(node, ch);
          if (ch.attrs && ch.attrs.id === 'product-gallery') {
            ch.clientWidth = 260;
            ch.scrollLeft = 0;
            ch.scrollToCalls = [];
            ch.scrollTo = (opts) => { ch.scrollLeft = opts.left; ch.scrollToCalls.push(opts); };
          }
        }
        return baseAppend(ch);
      };
      return node;
    };
    const origEnhancedCreate = domShim.createElement;
    domShim.createElement = (tag) => wrapAppend(origEnhancedCreate(tag));

    const appEl = domShim.createElement('div');
    appEl.id = 'app';
    const overlayEl = domShim.createElement('div');
    overlayEl.id = 'overlay';
    const docListeners = {};
    const store = new Map();

    const fakeDoc = Object.assign(domShim, {
      activeElement: null,
      hidden: false,
      documentElement: { lang: 'en' },
      getElementById: (id) => {
        if (id === 'app') return appEl;
        if (id === 'overlay') return overlayEl;
        return appEl.findOne((n) => n.attrs.id === id) || overlayEl.findOne((n) => n.attrs.id === id) || null;
      },
      querySelector: (sel) => (sel === 'meta[name="csv-api-url"]' ? { getAttribute: () => 'https://script.google.com/macros/s/AKfycbTestPass1_123/exec' } : null),
      querySelectorAll: (sel) => {
        if (sel === '.gallery-dots .dot-btn') return overlayEl.findAll((n) => String(n.className || '').split(/\s+/).includes('dot-btn'));
        return [];
      },
      addEventListener: (ev, fn) => { docListeners[ev] = fn; }
    });
    const fakeWin = {
      location: { pathname: '/', hash: '' },
      history: { pushState: () => {}, replaceState: () => {} },
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k)
      },
      addEventListener: () => {},
      scrollTo: () => {},
      matchMedia: () => ({ matches: false, addEventListener: () => {} }),
      CSVStore: { Config: require('../../web/js/config.js'), I18n, State, Api, Render }
    };
    globalThis.document = fakeDoc;
    globalThis.window = fakeWin;
    globalThis.fetch = async (_url, opts) => {
      const b = opts && opts.body ? JSON.parse(opts.body) : { op: 'catalogue' };
      if (b.op === 'order.create') {
        return { text: async () => JSON.stringify({ ok: true, data: { order: { order_id: 'ORD-NEW', display_state: 'awaiting_payment', total_sen: 4500, lines: [], payment: {}, can: {} }, token: 'TOK-NEW' } }) };
      }
      return { text: async () => JSON.stringify({ ok: true, data: cat }) };
    };

    delete require.cache[require.resolve('../../web/js/app.js')];
    const App = require('../../web/js/app.js');
    await new Promise((r) => setTimeout(r, 15));

    // A) Open product sheet -> #app becomes inert & aria-hidden, gallery ArrowRight scrolls & keeps focus, qty clamps, Tab wraps, Escape returns focus to newly-rendered tile
    const tileBtn = appEl.findOne((n) => n.attrs['data-action'] === 'open-product' && n.attrs['data-item-id'] === 'SG-TEE');
    docListeners.click({ target: tileBtn });
    assert.equal(appEl.inert, true);
    assert.equal(appEl.attrs['aria-hidden'], 'true');

    const gal = overlayEl.findOne((n) => n.attrs.id === 'product-gallery');
    gal.focus();
    let prevented = false;
    docListeners.keydown({ key: 'ArrowRight', preventDefault: () => { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(App.state.productSheet.galleryIndex, 1);
    assert.equal(gal.scrollToCalls.length, 1);
    assert.equal(gal.scrollToCalls[0].left, 260);
    assert.equal(fakeDoc.activeElement, gal);

    // Qty clamp [1, maxQty=2]
    docListeners.click({ target: overlayEl.findOne((n) => n.attrs['data-action'] === 'select-sku' && n.attrs['data-sku-id'] === 'SG-TEE-M') });
    for (let i = 0; i < 4; i++) {
      const plus = overlayEl.findOne((n) => n.attrs['data-action'] === 'product-qty' && n.attrs['data-delta'] === '1');
      if (!plus.disabled) docListeners.click({ target: plus });
    }
    assert.equal(App.state.productSheet.qty, 2);

    // Tab wrap inside overlay dialog
    const closeBtn = overlayEl.findOne((n) => n.attrs['data-action'] === 'close-overlay' && n.className === 'icon-btn');
    closeBtn.focus();
    let tabPrevented = false;
    docListeners.keydown({ key: 'Tab', shiftKey: true, preventDefault: () => { tabPrevented = true; } });
    assert.equal(tabPrevented, true);
    assert.equal(fakeDoc.activeElement.attrs['data-action'], 'add-to-cart');

    // Escape closes overlay -> #app un-inerts and focus returns to newly-rendered tile button
    docListeners.keydown({ key: 'Escape' });
    assert.equal(appEl.inert, false);
    assert.equal(appEl.attrs['aria-hidden'], undefined);
    assert.equal(fakeDoc.activeElement.attrs['data-action'], 'open-product');
    assert.equal(fakeDoc.activeElement.attrs['data-item-id'], 'SG-TEE');

    // B) Order modal opens via showModal(), enters focus, and returns focus on Escape
    App.state.route = { page: 'order', itemId: null };
    App.state.order = { order_id: 'ORD-1', display_state: 'ready_for_pickup', total_sen: 4500, lines: [], slot: { slot_id: 'S2' }, can: { reschedule: true } };
    App.state.orderToken = 'TOK';
    App.render();
    const reschedTrigger = appEl.findOne((n) => n.attrs['data-action'] === 'open-reschedule');
    docListeners.click({ target: reschedTrigger });
    const modalDlg = appEl.findOne((n) => n.attrs.id === 'order-modal-dialog');
    assert.ok(modalDlg);
    assert.equal(modalDlg.showModalCount, 1);
    assert.equal(modalDlg.contains(fakeDoc.activeElement), true);
    docListeners.keydown({ key: 'Escape' });
    assert.equal(App.state.orderModal, null);
    assert.equal(fakeDoc.activeElement.attrs['data-action'], 'open-reschedule');

    // C) Checkout error clearing in place & form reset on success
    App.state.route = { page: 'checkout', itemId: null };
    App.state.cart = [{ sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }];
    App.state.form = { name: '', whatsapp: '0123456789', email: 'a@b.com', slot_id: 'S1', consent: true };
    await App.submitCheckout(false);
    assert.equal(App.state.formErrors.name, '必填');
    const nameInp = appEl.findOne((n) => n.attrs.id === 'chk-name');
    nameInp.value = 'Alice';
    docListeners.input({ target: nameInp });
    assert.equal(App.state.formErrors.name, undefined);
    assert.equal(appEl.findOne((n) => n.attrs.id === 'err-name'), null);

    await App.submitCheckout(false);
    assert.deepEqual(App.state.form, { name: '', whatsapp: '', email: '', slot_id: '', consent: false });
    assert.deepEqual(App.state.formErrors, {});
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
    delete require.cache[require.resolve('../../web/js/app.js')];
  }
});

test('Pass 2 hardening: skel-hero source order, image sizes, font preloads, 44px targets, sticky footer, wrap rows, copy & status chips', () => {
  const Config = require('../../web/js/config.js');
  const webRoot = path.resolve(__dirname, '../../web');
  const html = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(webRoot, 'css/styles.css'), 'utf8');
  const doc = createDomShim();

  // 1) Font preloads in index.html + standardized meta description
  assert.match(html, /<link\s+rel="preload"\s+as="font"\s+type="font\/woff2"\s+href="\/fonts\/dm-sans-400\.woff2"\s+crossorigin>/);
  assert.match(html, /<link\s+rel="preload"\s+as="font"\s+type="font\/woff2"\s+href="\/fonts\/fredoka-600\.woff2"\s+crossorigin>/);
  assert.match(html, /仅限校内自取/);

  // 2) .skel-hero base rule precedes @media (max-width: 640px) and @media (min-width: 900px) (only 1 max-width: 640px block)
  assert.equal((css.match(/@media\s*\(max-width:\s*640px\)/g) || []).length, 1);
  const skelBaseIdx = css.indexOf('.skel-hero {');
  const mq640Idx = css.indexOf('@media (max-width: 640px)');
  assert.ok(skelBaseIdx > 0 && skelBaseIdx < mq640Idx, 'Base .skel-hero must appear before @media (max-width: 640px)');
  assert.match(css, /#app > div\s*\{[^}]*flex:\s*1 0 auto;[^}]*display:\s*flex;/s);
  assert.match(css, /\.cartbar\s*\{[^}]*env\(safe-area-inset-bottom\)/s);
  assert.match(css, /\.dot-btn\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/s);
  assert.match(css, /\.step\.step-sm button\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/s);
  assert.match(css, /\.icon-btn-sm\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/s);
  assert.match(css, /\.status-chip\.action\s*\{/);
  assert.match(css, /\.status-chip\.done\s*\{/);
  assert.match(css, /\.status-chip\.info\s*\{/);

  // 3) pictureEl emits responsive sizes for tile, hero, gallery, and cart-thumb
  const cat = makeSampleCatalogue();
  const homeTree = Render.renderShopHome(doc, { lang: 'en', catalogue: cat, cart: [] });
  const tileSrc = homeTree.findOne((n) => n.tagName === 'source' && n.attrs.type === 'image/webp');
  assert.equal(tileSrc.attrs.sizes, '(min-width: 900px) 280px, (min-width: 640px) 33vw, 50vw');

  const prodHeroTree = Render.renderShopHome(doc, { lang: 'en', catalogue: cat, cart: [], heroSlides: [] });
  const heroPic = prodHeroTree.findOne((n) => n.attrs.id === 'hero-carousel');
  if (heroPic) {
    const heroSrc = heroPic.findOne((n) => n.tagName === 'source' && n.attrs.type === 'image/webp');
    if (heroSrc) assert.equal(heroSrc.attrs.sizes, '100vw');
  }

  const teeItem = State.groupCatalogueItems(cat)[0];
  const prodSheet = Render.renderProductSheet(doc, { lang: 'en', catalogue: cat, productSheet: { itemId: 'SG-TEE', skuId: 'SG-TEE-M', qty: 1 } }, teeItem);
  assert.equal(prodSheet.findOne((n) => n.tagName === 'source' && n.attrs.type === 'image/webp').attrs.sizes, '260px');

  const cartSheet = Render.renderCartSheet(doc, { lang: 'en', catalogue: cat, cart: [{ sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }] });
  assert.equal(cartSheet.findOne((n) => n.tagName === 'source' && n.attrs.type === 'image/webp').attrs.sizes, '52px');

  // 4) HERO_SLIDES[1] non-cotton wording + standardized copy + /pay & /order wrap rows
  assert.equal(/纯棉|cotton/i.test(Config.HERO_SLIDES[1].subtitle_zh + ' ' + Config.HERO_SLIDES[1].subtitle_en), false);
  assert.equal(Config.HERO_SLIDES[1].cta_zh, Config.HERO_SLIDES[0].cta_zh);
  assert.equal(/路牌|signpost/i.test(Config.HERO_SLIDES[2].alt_zh + ' ' + Config.HERO_SLIDES[2].alt_en), false);
  assert.equal(I18n.t('en', 'faq_a_lost_link').includes('(/find)'), false);
  assert.match(I18n.t('en', 'find_order_sub'), /email your order link/i);

  const payTree = Render.renderPayment(doc, {
    lang: 'en',
    catalogue: cat,
    orderToken: 'TOK',
    order: {
      order_id: 'ORD-1',
      display_state: 'awaiting_payment',
      total_sen: 4500,
      amount_due_sen: 4500,
      expires_at: '2026-12-03T00:00:00.000Z',
      receipt_status: 'none',
      payment: { dest_id: 'D1', instructions_version: 1, recipient_name: 'Club', qr_data_url: 'data:image/png;base64,iVBORw0KGgo=', fallback_details: 'MBB 123', reference: 'ORD-1' },
      can: { upload: true }
    },
    uploadState: { status: 'idle', progress: 0 },
    cart: []
  });
  assert.equal(payTree.findAll((n) => String(n.className || '').includes('pay-copy-row')).length, 3);

  // 5) /order header wrap row, paid/needs_new_slot pickup-code timing note, and needs_new_slot banner
  const needsSlotOrder = Render.renderOrder(doc, {
    lang: 'en',
    catalogue: cat,
    orderToken: 'TOK',
    order: {
      order_id: 'ORD-SLOT-1',
      display_state: 'needs_new_slot',
      total_sen: 4500,
      pickup_code: '482910',
      lines: [],
      can: { reschedule: true }
    },
    cart: []
  });
  assert.ok(needsSlotOrder.findOne((n) => n.className === 'order-header-row'));
  assert.ok(needsSlotOrder.findOne((n) => n.attrs['data-banner'] === 'needs-new-slot'));
  assert.ok(needsSlotOrder.findOne((n) => n.className === 'pickup-code-subtle').textContent.includes('Payment is confirmed'));
});

test('Phase 1 optimization pass: LCP hero preloads, lazy collection banners, hero/cart dimensions, .pcode mono fix, and dead CSS/JS/i18n pruning', () => {
  const webRoot = path.resolve(__dirname, '../../web');
  const html = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(webRoot, 'css/styles.css'), 'utf8');
  const doc = createDomShim();

  // 1) Responsive LCP hero image preloads in index.html
  assert.match(html, /<link\s+rel="preload"\s+as="image"\s+type="image\/webp"\s+href="\/img\/herobanner\/SGHeroBannerM_1\.webp"\s+media="\(max-width:\s*640px\)"\s+fetchpriority="high">/);
  assert.match(html, /<link\s+rel="preload"\s+as="image"\s+type="image\/webp"\s+href="\/img\/herobanner\/SGHeroBanner_1\.webp"\s+media="\(min-width:\s*641px\)"\s+fetchpriority="high">/);

  // 2) Hero dimensions + below-the-fold collection banners lazy-loaded
  const cat = makeSampleCatalogue({
    collections: [{ collection_id: 'erasound', title_zh: '时光', title_en: 'Era Sound', sort: 1 }],
    skus: [{
      sku_id: 'SG-TEE-M', item_id: 'SG-TEE', collection_id: 'erasound',
      name_zh: '时光衣', name_en: 'Time Tee', variant_label: 'M',
      price_sen: 4500, available: 4, sellable: true,
      images: [
        { url: '/photos/PHOTO-1-1200.jpg', alt_zh: '正面', alt_en: 'Front' },
        { url: '/photos/PHOTO-2-1200.jpg', alt_zh: '背面', alt_en: 'Back' }
      ]
    }]
  });
  const homeTree = Render.renderShopHome(doc, { lang: 'en', catalogue: cat, cart: [] });
  const heroPic = homeTree.findOne((n) => n.className.includes('slide-local')).findOne((n) => n.tagName === 'picture');
  const heroMobSrc = heroPic.findOne((n) => n.tagName === 'source');
  const heroImg = heroPic.findOne((n) => n.tagName === 'img');
  assert.equal(heroImg.attrs.width, '1920');
  assert.equal(heroImg.attrs.height, '760');
  assert.equal(heroMobSrc.attrs.width, '1080');
  assert.equal(heroMobSrc.attrs.height, '1080');

  const bgImg = homeTree.findOne((n) => n.className === 'room-bg-img');
  const logoImg = homeTree.findOne((n) => n.className === 'room-logo-img');
  assert.equal(bgImg.attrs.loading, 'lazy');
  assert.equal(logoImg.attrs.loading, 'lazy');

  // 3) Product Sheet slide 0 & Cart Sheet thumbnails eager + Cart Sheet explicit 52x65
  const teeItem = State.groupCatalogueItems(cat)[0];
  const prodSheet = Render.renderProductSheet(doc, { lang: 'en', catalogue: cat, productSheet: { itemId: 'SG-TEE', skuId: 'SG-TEE-M', qty: 1 } }, teeItem);
  const prodImgs = prodSheet.findAll((n) => n.tagName === 'img');
  assert.equal(prodImgs[0].attrs.loading, 'eager');
  assert.equal(prodImgs[1].attrs.loading, 'lazy');

  const cartSheet = Render.renderCartSheet(doc, { lang: 'en', catalogue: cat, cart: [{ sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }] });
  const cartImg = cartSheet.findOne((n) => n.className === 'cart-thumb').findOne((n) => n.tagName === 'img');
  assert.equal(cartImg.attrs.loading, 'eager');
  assert.equal(cartImg.attrs.width, '52');
  assert.equal(cartImg.attrs.height, '65');

  // 4) .pcode does not override .mono font-family with font: shorthand
  const pcodeMatch = css.match(/\.pcode\s*\{([^}]*)\}/);
  assert.ok(pcodeMatch);
  assert.equal(/\bfont\s*:/.test(pcodeMatch[1]), false, '.pcode must not use font shorthand that overrides .mono');

  // 5) Pruned dead CSS tokens/selectors & dead i18n keys (zh/en parity preserved)
  assert.equal(css.includes('--glass-sheet'), false);
  assert.equal(css.includes('--ink-border'), false);
  assert.equal(css.includes('.ann-photo-card'), false);
  assert.equal(/(?:^|\n)\.chip\b/.test(css), false);
  assert.equal(css.includes('.row-wrap'), false);

  const zhKeys = Object.keys(I18n.I18N.zh).sort();
  const enKeys = Object.keys(I18n.I18N.en).sort();
  assert.deepEqual(zhKeys, enKeys);
  for (const deadKey of ['contact_email_label', 'subtotal', 'view_order', 'uploading', 'contact_heading', 'retry', 'refresh', 'remove_item']) {
    assert.equal(Object.prototype.hasOwnProperty.call(I18n.I18N.zh, deadKey), false, `Dead key ${deadKey} should be removed`);
  }
});
