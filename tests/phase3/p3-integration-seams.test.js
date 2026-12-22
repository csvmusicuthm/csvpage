'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const sharp = require('sharp');

const { createPhase1Runtime, seedStandardShop } = require('../phase1/harness');
const { build, SOURCE_PHOTOS_DIR_NAME } = require('../../scripts/build-photos.cjs');
const Config = require('../../web/js/config.js');
const I18n = require('../../web/js/i18n.js');
const State = require('../../web/js/state.js');
const Api = require('../../web/js/api.js');
const Render = require('../../web/js/render.js');
const { createDomShim } = require('./dom-shim.js');

test('Seam 1 (Photo Pipeline): Publishing.js syncPhotos_/publishSnapshot_ <-> build-photos.cjs <-> state.js/render.js agree on exact paths', async () => {
  const fileId = '1aB2cD_eF-3gH4iJ5kL6mN';
  const origJpeg = await sharp({
    create: { width: 1600, height: 1200, channels: 3, background: { r: 29, g: 110, b: 140 } }
  }).jpeg({ quality: 90 }).toBuffer();

  const rt = createPhase1Runtime({
    properties: { SITE_ORIGIN: 'https://csvtestpage.pages.dev/' } // trailing slash normalization test
  });
  seedStandardShop(rt);
  // Make draft valid (NO-PRICE-SKU inactive)
  rt.sheets.Merch._rawRows[4][12] = false;

  // Replace Drive mock for our realistic file_id with real 1600x1200 JPEG bytes
  const realBytes = Array.from(origJpeg, (b) => (b > 127 ? b - 256 : b));
  const origGetFile = rt.vm.DriveApp.getFileById;
  rt.vm.DriveApp.getFileById = (id) => {
    if (id === fileId) {
      return {
        getId: () => fileId,
        getBlob: () => ({ getBytes: () => realBytes.slice(), getContentType: () => 'image/jpeg' })
      };
    }
    return origGetFile(id);
  };

  // Capture exact URLs requested via UrlFetchApp (GitHub PUT + Pages HEAD)
  const fetched = [];
  const origFetch = rt.vm.UrlFetchApp.fetch;
  rt.vm.UrlFetchApp.fetch = (url, opts) => {
    fetched.push({ url, method: String((opts && opts.method) || 'get').toLowerCase() });
    return origFetch(url, opts);
  };

  rt.seedRows('Photos', [
    {
      file_id: fileId, target: 'sku:SG-TEE-M', sort: 1,
      alt_zh: '时光衣正面', alt_en: 'Time Tee Front', model_permission: true, approved: true,
      replaces: '', status: 'staged', commit_sha: '', published_url: '', last_error: ''
    },
    {
      file_id: '../evil', target: 'sku:SG-TEE-M', sort: 2,
      alt_zh: 'Bad', alt_en: 'Bad', model_permission: true, approved: true,
      replaces: '', status: 'staged', commit_sha: '', published_url: '', last_error: ''
    }
  ]);
  rt.seedRows('Announcements', [
    {
      id: 'ann-photo', title_zh: '新品', title_en: 'New Drop', body_zh: '详情', body_en: 'Details',
      photo_ref: fileId, show_from: '', show_until: '', active: true
    }
  ]);

  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const syncRes = rt.vm.syncPhotos_(ctx);
  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.data.published, 1);
  assert.equal(syncRes.data.rejected, 1); // '../evil' rejected as INVALID_FILE_ID

  const badRow = rt.dumpTable('Photos')[1];
  assert.equal(badRow.last_error, 'INVALID_FILE_ID');

  // 1) Verify exact GitHub repo path committed by syncPhotos_
  const committedRepoPaths = Array.from(rt.getGhRepoFiles().keys());
  assert.deepEqual(committedRepoPaths, [`${SOURCE_PHOTOS_DIR_NAME}/${fileId}-1200.jpg`]);
  const committedRepoPath = committedRepoPaths[0];
  assert.equal(committedRepoPath.split('/')[0], SOURCE_PHOTOS_DIR_NAME);

  // 2) Verify exact live URL checked by syncPhotos_ (no double slash)
  const headCall = fetched.find((f) => (f.method === 'head' || f.method === 'get') && f.url.startsWith('https://csvtestpage.pages.dev/'));
  assert.ok(headCall);
  assert.equal(headCall.url, `https://csvtestpage.pages.dev/photos/${fileId}-1200.jpg`);

  // 3) Verify publishSnapshot_ + GET catalogue emit the exact same /photos/... URL
  const pubRes = rt.vm.publishSnapshot_(ctx);
  assert.equal(pubRes.ok, true);
  const catRes = rt.callGet('catalogue');
  assert.equal(catRes.ok, true);
  const sku = catRes.data.skus.find((s) => s.sku_id === 'SG-TEE-M');
  assert.equal(sku.images.length, 1);
  assert.equal(sku.images[0].url, `/photos/${fileId}-1200.jpg`);
  assert.equal(catRes.data.announcements[0].photo, `/photos/${fileId}-1200.jpg`);

  // 4) Run scripts/build-photos.cjs reading from the exact repo path committed by syncPhotos_
  const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'csv-seam-photo-'));
  try {
    const repoPhotoFile = path.join(tmpRoot, committedRepoPath);
    await fsp.mkdir(path.dirname(repoPhotoFile), { recursive: true });
    const committedB64 = rt.getGhRepoFiles().get(committedRepoPath).content;
    await fsp.writeFile(repoPhotoFile, Buffer.from(committedB64, 'base64'));

    const outDir = path.join(tmpRoot, 'dist');
    const summary = await build({
      webDir: path.resolve(__dirname, '../../web'),
      photosDir: path.join(tmpRoot, SOURCE_PHOTOS_DIR_NAME),
      outDir
    });
    assert.equal(summary.processedPhotos.length, 1);

    // 5) Verify web/js/state.js + web/js/render.js consume that exact URL and every emitted src exists in dist/
    const sources = State.buildPhotoSources(sku.images[0].url);
    assert.ok(sources);
    assert.equal(sources.fallbackSrc, `/photos/${fileId}-1200.jpg`);
    assert.equal(sources.webpSrcset, `/photos/${fileId}-600.webp 600w, /photos/${fileId}-1200.webp 1200w`);

    const renderedUrls = [
      sources.fallbackSrc,
      ...sources.webpSrcset.split(',').map((part) => part.trim().split(/\s+/)[0])
    ];
    for (const relUrl of renderedUrls) {
      assert.equal(State.isSafePhotoPath(relUrl), true);
      const diskPath = path.join(outDir, relUrl.replace(/^\//, ''));
      const meta = await sharp(await fsp.readFile(diskPath)).metadata();
      assert.ok(meta.width === 600 || meta.width === 1200);
    }

    // Confirm rendered <picture> in render.js uses exact paths
    const doc = createDomShim();
    const homeTree = Render.renderShopHome(doc, { lang: 'en', catalogue: catRes.data, cart: [] });
    const imgEl = homeTree.findOne((n) => n.tagName === 'img' && n.attrs.src === `/photos/${fileId}-1200.jpg`);
    const srcEl = homeTree.findOne((n) => n.tagName === 'source' && n.attrs.srcset === sources.webpSrcset);
    assert.ok(imgEl);
    assert.ok(srcEl);
  } finally {
    await fsp.rm(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }

  // Reject path traversal & external hosts in State.isSafePhotoPath
  assert.equal(State.isSafePhotoPath('/photos/../secret.jpg'), false);
  assert.equal(State.isSafePhotoPath('/photos//double.jpg'), false);
  assert.equal(State.isSafePhotoPath('https://drive.google.com/uc?id=123'), false);
});

test('Seam 2 (Cloudflare Pages SPA & Headers): dist has no 404.html, root-relative assets, all SPA routes resolve, and optional apiUrl injection validates /exec', async () => {
  const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'csv-seam-spa-'));
  try {
    const outDir = path.join(tmpRoot, 'dist');
    const validExec = 'https://script.google.com/macros/s/AKfycbTestDeployId_123/exec';
    await build({
      webDir: path.resolve(__dirname, '../../web'),
      photosDir: path.join(tmpRoot, 'photos'),
      outDir,
      apiUrl: validExec
    });

    // No 404.html in dist/ (Cloudflare Pages serves index.html with HTTP 200 for SPA routes)
    assert.equal(fs.existsSync(path.join(outDir, '404.html')), false);
    assert.equal(fs.existsSync(path.join(outDir, 'index.html')), true);

    const html = await fsp.readFile(path.join(outDir, 'index.html'), 'utf8');
    assert.match(html, new RegExp(`<meta name="csv-api-url" content="${validExec}">`));
    assert.match(html, /href="\/css\/styles\.css"/);
    assert.match(html, /src="\/js\/app\.js"/);

    // _headers covers all SPA HTML routes with no-store and /photos/* immutable
    const headers = await fsp.readFile(path.join(outDir, '_headers'), 'utf8');
    for (const route of ['/', '/*.html', '/order', '/pay', '/checkout', '/find', '/policy', '/faq', '/contact', '/shop/*']) {
      const escaped = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      assert.match(headers, new RegExp(`^${escaped}\\r?\\n\\s+Cache-Control:\\s*no-store`, 'm'), `Missing no-store for ${route}`);
    }

    // All 8 SPA routes parse cleanly in state.js
    assert.deepEqual(State.parseRoute('/order'), { page: 'order', itemId: null });
    assert.deepEqual(State.parseRoute('/checkout'), { page: 'checkout', itemId: null });
    assert.deepEqual(State.parseRoute('/pay'), { page: 'pay', itemId: null });
    assert.deepEqual(State.parseRoute('/find'), { page: 'find', itemId: null });
    assert.deepEqual(State.parseRoute('/policy'), { page: 'policy', itemId: null });
    assert.deepEqual(State.parseRoute('/faq'), { page: 'faq', itemId: null });
    assert.deepEqual(State.parseRoute('/contact'), { page: 'contact', itemId: null });
    assert.deepEqual(State.parseRoute('/shop/SG-TEE'), { page: 'shop', itemId: 'SG-TEE' });

    // Invalid apiUrl fails build loudly
    await assert.rejects(
      () => build({ webDir: path.resolve(__dirname, '../../web'), photosDir: path.join(tmpRoot, 'photos'), outDir, apiUrl: 'https://evil.example/exec' }),
      /CSV_API_URL/
    );
  } finally {
    await fsp.rm(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

test('Seam 2b (Config & Credential Hygiene): config.js strictly validates /exec URL; api.js never logs or leaks token/request_id in query strings or persists token in localStorage', async () => {
  const validUrl = 'https://script.google.com/macros/s/AKfycbz_987-AbC/exec';
  assert.equal(Config.isValidExecUrl(validUrl), true);
  for (const bad of [
    '',
    'http://script.google.com/macros/s/abc/exec',
    'https://script.google.com/macros/s/abc/dev',
    'https://script.google.com/macros/s/abc/exec?token=leak',
    'https://script.google.com/macros/s/abc/exec#frag',
    'https://evil.example.com/macros/s/abc/exec',
    'javascript:alert(1)'
  ]) {
    assert.equal(Config.isValidExecUrl(bad), false, `Should reject ${bad}`);
    const fakeDoc = { querySelector: () => ({ getAttribute: () => bad }) };
    assert.equal(Config.getApiUrl(fakeDoc), '', `getApiUrl should reject ${bad}`);
  }
  const goodDoc = { querySelector: () => ({ getAttribute: () => `  ${validUrl}  ` }) };
  assert.equal(Config.getApiUrl(goodDoc), validUrl);

  // Api refuses to call fetchImpl with an invalid /exec URL
  let fetchCalled = 0;
  const badRes = await Api.getOrder('https://evil.example/exec', 'ORD-1', 'SECRET-TOK', {
    fetchImpl: async () => { fetchCalled++; return { text: async () => '{"ok":true,"data":{}}' }; }
  });
  assert.equal(fetchCalled, 0);
  assert.equal(badRes.ok, false);
  assert.equal(badRes.error.code, 'INVALID_INPUT');

  // Across ALL Api methods, token & request_id NEVER appear in request URLs/query strings
  const seenUrls = [];
  const fakeFetch = async (url) => {
    seenUrls.push(url);
    return { text: async () => JSON.stringify({ ok: true, data: {} }) };
  };
  const SECRET_TOK = 'SUPER-SECRET-HMAC-TOKEN-999';
  const SECRET_REQ = '11111111-2222-4333-8444-555555555555';
  await Api.fetchCatalogue(validUrl, { fetchImpl: fakeFetch });
  await Api.createOrder(validUrl, { request_id: SECRET_REQ }, { fetchImpl: fakeFetch });
  await Api.getOrder(validUrl, 'ORD-1', SECRET_TOK, { fetchImpl: fakeFetch });
  await Api.uploadReceipt(validUrl, { order_id: 'ORD-1', token: SECRET_TOK, mime_type: 'application/pdf', file_base64: 'JVBERi0=' }, { fetchImpl: fakeFetch });
  await Api.cancelOrder(validUrl, 'ORD-1', SECRET_TOK, { fetchImpl: fakeFetch });
  await Api.requestCancelOrder(validUrl, 'ORD-1', SECRET_TOK, { fetchImpl: fakeFetch });
  await Api.rescheduleOrder(validUrl, 'ORD-1', SECRET_TOK, 'S2', { fetchImpl: fakeFetch });
  await Api.findOrder(validUrl, 'buyer@example.com', { fetchImpl: fakeFetch });

  assert.equal(seenUrls.length, 8);
  for (const u of seenUrls) {
    assert.equal(u.includes(SECRET_TOK), false, `token leaked in URL: ${u}`);
    assert.equal(u.includes(SECRET_REQ), false, `request_id leaked in URL: ${u}`);
  }
  // Only GET catalogue uses a query string (?op=catalogue); all POST ops have zero query string
  assert.equal(seenUrls[0], `${validUrl}?op=catalogue`);
  for (let i = 1; i < seenUrls.length; i++) {
    assert.equal(seenUrls[i], validUrl);
  }

  // Static audit: zero console.* calls in web/js/, and token never written to localStorage
  const jsDir = path.resolve(__dirname, '../../web/js');
  for (const f of fs.readdirSync(jsDir).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(jsDir, f), 'utf8');
    assert.equal(/\bconsole\s*\./.test(src), false, `Forbidden console.* call in web/js/${f}`);
  }
  const appSrc = fs.readFileSync(path.join(jsDir, 'app.js'), 'utf8');
  assert.equal(/localStorage\.setItem\([^)]*token/i.test(appSrc), false);
  const apiSrc = fs.readFileSync(path.join(jsDir, 'api.js'), 'utf8');
  assert.equal(/localStorage\.setItem\([^)]*token/i.test(apiSrc), false);

  // clearCheckoutRecovery removes request_id from localStorage cleanly
  const store = new Map();
  const fakeWin = {
    location: { pathname: '/checkout', hash: '' },
    history: { replaceState: (_s, _t, u) => { fakeWin.location.hash = u.includes('#') ? u.slice(u.indexOf('#')) : ''; } },
    localStorage: {
      setItem: (k, v) => store.set(k, v),
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      removeItem: (k) => store.delete(k)
    }
  };
  Api.saveCheckoutRecovery(SECRET_REQ, null, fakeWin);
  assert.equal(Api.loadCheckoutRecovery(fakeWin).request_id, SECRET_REQ);
  Api.clearCheckoutRecovery(fakeWin);
  assert.equal(store.size, 0);
});

test('Seam 2c (Receipt Preparation): JPEG/PNG compress via FileReader+Canvas, PDF bypasses Canvas, HEIC and oversized files rejected cleanly', async () => {
  const prevFileReader = globalThis.FileReader;
  const prevImage = globalThis.Image;
  const prevDocument = globalThis.document;

  let canvasDrawCalls = 0;
  let fillRectCalls = 0;
  let imageCreatedCalls = 0;
  let forceOversizedCanvas = false;

  globalThis.FileReader = class MockFileReader {
    readAsDataURL(file) {
      setImmediate(() => {
        if (file._failRead) {
          if (typeof this.onerror === 'function') this.onerror(new Error('read error'));
          return;
        }
        const mime = file.type || 'application/octet-stream';
        this.result = `data:${mime};base64,${file._buffer.toString('base64')}`;
        if (typeof this.onload === 'function') this.onload();
      });
    }
  };

  globalThis.Image = class MockImage {
    set src(_val) {
      imageCreatedCalls++;
      this.naturalWidth = 2400;
      this.naturalHeight = 1800;
      setImmediate(() => {
        if (typeof this.onload === 'function') this.onload();
      });
    }
  };

  globalThis.document = {
    createElement: (tag) => {
      assert.equal(tag, 'canvas');
      return {
        width: 0,
        height: 0,
        getContext: () => ({
          fillStyle: '',
          fillRect: () => { fillRectCalls++; },
          drawImage: () => { canvasDrawCalls++; }
        }),
        toDataURL: (_mime, _quality) => {
          const buf = forceOversizedCanvas
            ? Buffer.alloc(4096, 0xab)
            : Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
          return `data:image/jpeg;base64,${buf.toString('base64')}`;
        }
      };
    }
  };

  try {
    // 1) Real JPEG compressed through FileReader + Canvas
    const realJpg = await sharp({
      create: { width: 400, height: 300, channels: 3, background: { r: 20, g: 40, b: 80 } }
    }).jpeg().toBuffer();
    const jpgRes = await Api.prepareReceiptFile({ name: 'receipt.jpg', type: 'image/jpeg', size: realJpg.length, _buffer: realJpg });
    assert.equal(jpgRes.ok, true);
    assert.equal(jpgRes.mime_type, 'image/jpeg');
    assert.equal(canvasDrawCalls, 1);

    // 2) Real PNG fills white background and exports JPEG
    const realPng = await sharp({
      create: { width: 400, height: 300, channels: 4, background: { r: 20, g: 40, b: 80, alpha: 0.5 } }
    }).png().toBuffer();
    const pngRes = await Api.prepareReceiptFile({ name: 'receipt.png', type: 'image/png', size: realPng.length, _buffer: realPng });
    assert.equal(pngRes.ok, true);
    assert.equal(pngRes.mime_type, 'image/jpeg');
    assert.equal(fillRectCalls, 2);
    assert.equal(canvasDrawCalls, 2);

    // 3) Real PDF passes straight through WITHOUT touching Image or <canvas>
    const drawsBeforePdf = canvasDrawCalls;
    const imgsBeforePdf = imageCreatedCalls;
    const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');
    const pdfRes = await Api.prepareReceiptFile({ name: 'bank-slip.pdf', type: 'application/pdf', size: pdfBuf.length, _buffer: pdfBuf });
    assert.equal(pdfRes.ok, true);
    assert.equal(pdfRes.mime_type, 'application/pdf');
    assert.equal(pdfRes.file_base64, pdfBuf.toString('base64'));
    assert.equal(canvasDrawCalls, drawsBeforePdf);
    assert.equal(imageCreatedCalls, imgsBeforePdf);

    // 4) Oversized PDF rejected immediately with SIZE_EXCEEDED
    const bigPdfRes = await Api.prepareReceiptFile({
      name: 'huge.pdf', type: 'application/pdf', size: Api.MAX_RECEIPT_BYTES + 1, _buffer: pdfBuf
    });
    assert.equal(bigPdfRes.ok, false);
    assert.equal(bigPdfRes.code, 'FILE_REJECTED');
    assert.equal(bigPdfRes.reason, 'SIZE_EXCEEDED');

    // 5) Image that cannot compress under maxBytes rejected with SIZE_EXCEEDED
    forceOversizedCanvas = true;
    const hugeImgRes = await Api.prepareReceiptFile(
      { name: 'huge.jpg', type: 'image/jpeg', size: 10000, _buffer: realJpg },
      { maxBytes: 1024 }
    );
    assert.equal(hugeImgRes.ok, false);
    assert.equal(hugeImgRes.code, 'FILE_REJECTED');
    assert.equal(hugeImgRes.reason, 'SIZE_EXCEEDED');
    forceOversizedCanvas = false;

    // 6) HEIC rejected clearly (even with empty MIME)
    const heicRes = await Api.prepareReceiptFile({ name: 'IMG_9999.HEIC', type: '', size: 100, _buffer: Buffer.from('heic') });
    assert.equal(heicRes.ok, false);
    assert.equal(heicRes.code, 'FILE_REJECTED');
    assert.equal(heicRes.reason, 'HEIC_UNSUPPORTED');

    // 7) FileReader error handled cleanly without throwing
    const errRes = await Api.prepareReceiptFile({ name: 'bad.jpg', type: 'image/jpeg', size: 100, _failRead: true });
    assert.equal(errRes.ok, false);
    assert.equal(errRes.code, 'FILE_REJECTED');
    assert.equal(errRes.reason, 'READ_ERROR');
  } finally {
    globalThis.FileReader = prevFileReader;
    globalThis.Image = prevImage;
    globalThis.document = prevDocument;
  }
});

test('Phone-test regressions: Slots Date coercion in Sheets.js/Orders.js, I18n.formatSlotLabel, and post-upload /pay CTA', () => {
  // 1) Backend: Google Sheets Date objects in Slots normalize to YYYY-MM-DD / HH:mm and allow ready_for_pickup
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  rt.sheets.Slots._rawRows[1][1] = new Date('2026-12-17T16:00:00.000Z'); // 2026-12-18 00:00 +08:00
  rt.sheets.Slots._rawRows[1][2] = new Date('1899-12-30T11:04:35.000Z'); // 18:00 MYT (1899 LMT)
  rt.sheets.Slots._rawRows[1][3] = new Date('1899-12-30T13:04:35.000Z'); // 20:00 MYT (1899 LMT)

  const catRes = rt.callGet('catalogue');
  assert.equal(catRes.ok, true);
  assert.equal(catRes.data.slots[0].date, '2026-12-18');
  assert.equal(catRes.data.slots[0].start, '18:00');
  assert.equal(catRes.data.slots[0].end, '20:00');

  const createRes = rt.callPost({
    op: 'order.create',
    request_id: 'req-slot-date-coercion',
    quoted_version: 1,
    quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: 'Buyer',
    whatsapp: '012-3456789',
    email: 'buyer@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(createRes.ok, true);
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.recordPayment_(ctx, {
    dest_id: 'D1',
    bank_reference: 'REF-DATE-1',
    amount_sen: 4500,
    allocations: [{ order_id: createRes.data.order.order_id, amount_sen: 4500 }]
  });
  rt.vm.confirmPayment_(ctx, { order_id: createRes.data.order.order_id });
  const gotPaid = rt.callPost({ op: 'order.get', order_id: createRes.data.order.order_id, token: createRes.data.token });
  assert.equal(gotPaid.data.order.display_state, 'ready_for_pickup');

  // 2) Frontend: I18n.formatSlotLabel handles both plain strings and raw Google Sheets ISO timestamps
  assert.equal(
    I18n.formatSlotLabel({ date: '2026-12-18', start: '18:00', end: '20:00', location: 'UTHM Block A (Test)' }),
    '2026-12-18 18:00–20:00 · UTHM Block A (Test)'
  );
  assert.equal(
    I18n.formatSlotLabel({
      date: '2026-12-17T16:00:00.000Z',
      start: '1899-12-30T11:04:35.000Z',
      end: '1899-12-30T13:04:35.000Z',
      location: 'UTHM Block A (Test)'
    }),
    '2026-12-18 18:00–20:00 · UTHM Block A (Test)'
  );

  // 3) Frontend: /pay after receipt upload shows View order status CTA and hides Upload later
  const doc = createDomShim();
  const payTree = Render.renderPayment(doc, {
    lang: 'en',
    catalogue: { text: {} },
    orderToken: 'TOK-1',
    order: {
      order_id: 'ORD-1',
      display_state: 'awaiting_verification',
      total_sen: 4500,
      amount_due_sen: 0,
      expires_at: '2026-12-04T09:00:00.000Z',
      receipt_status: 'received',
      payment: { dest_id: 'D1', recipient_name: 'Treas', qr_data_url: '', fallback_details: 'TEST', reference: 'ORD-1' },
      can: { upload: true }
    },
    uploadState: { status: 'done', progress: 100 },
    cart: []
  });
  assert.ok(payTree.textContent.includes('View order now'));
  assert.equal(payTree.textContent.includes('Upload later'), false);
});

test('Latency Opts (Backend): ctx.rowCache write/lock safety, 60s full catalogue cache + invalidation, and 6h QR cache', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  // 1) ctx.rowCache: repeated readTable_ within one ctx makes 1 getValues call; write invalidates; lock clears
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const vBefore = rt.stats.getValuesCalls;
  rt.vm.readTable_(ctx, 'Merch');
  const vAfterFirst = rt.stats.getValuesCalls;
  rt.vm.readTable_(ctx, 'Merch');
  assert.equal(rt.stats.getValuesCalls, vAfterFirst, 'Repeated readTable_ in same ctx must hit ctx.rowCache');
  assert.ok(vAfterFirst > vBefore);

  // Out-of-band edit is hidden from stale unlocked ctx.rowCache, UNTIL lock acquisition clears it
  rt.sheets.Merch._rawRows[1][3] = 'Updated Name';
  assert.notEqual(rt.vm.readTable_(ctx, 'Merch')[0].name_zh, 'Updated Name');
  rt.vm.withScriptLock_({ ctx }, (lockedCtx) => {
    assert.equal(rt.vm.readTable_(lockedCtx, 'Merch')[0].name_zh, 'Updated Name');
  });

  // appendRows_, updateRowCell_, updateRowFields_, deleteRowsByIndices_ all invalidate ctx.rowCache[tabName]
  const ctxWrite = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  rt.vm.readTable_(ctxWrite, 'Text');
  rt.vm.appendRows_(ctxWrite, 'Text', [{ key: 'extra', zh: 'z', en: 'e', ms: 'm' }]);
  assert.ok(rt.vm.readTable_(ctxWrite, 'Text').find((r) => r.key === 'extra'));
  const extraRow = rt.vm.readTable_(ctxWrite, 'Text').find((r) => r.key === 'extra');
  rt.vm.updateRowCell_(ctxWrite, 'Text', extraRow._rowIndex, 'zh', 'z2');
  assert.equal(rt.vm.readTable_(ctxWrite, 'Text').find((r) => r.key === 'extra').zh, 'z2');
  rt.vm.updateRowFields_(ctxWrite, 'Text', extraRow._rowIndex, { en: 'e2' });
  assert.equal(rt.vm.readTable_(ctxWrite, 'Text').find((r) => r.key === 'extra').en, 'e2');
  rt.vm.deleteRowsByIndices_(ctxWrite, 'Text', [extraRow._rowIndex]);
  assert.equal(rt.vm.readTable_(ctxWrite, 'Text').find((r) => r.key === 'extra'), undefined);

  // 2) Full catalogue 25s cache: warm GET ?op=catalogue skips openById() and getValues() completely
  const cat1 = rt.callGet('catalogue');
  assert.equal(cat1.ok, true);
  const openBefore = rt.stats.openByIdCalls;
  const valuesBefore = rt.stats.getValuesCalls;
  const cat2 = rt.callGet('catalogue');
  assert.equal(cat2.ok, true);
  assert.equal(rt.stats.openByIdCalls, openBefore, 'Warm catalogue must skip openById()');
  assert.equal(rt.stats.getValuesCalls, valuesBefore, 'Warm catalogue must skip getValues()');

  // order.create immediately invalidates full catalogue cache
  const created = rt.callPost({
    op: 'order.create',
    request_id: 'req-cache-inv-1',
    quoted_version: 1,
    quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: 'Buyer',
    whatsapp: '012-3456789',
    email: 'cache@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(created.ok, true);
  const cat3 = rt.callGet('catalogue');
  assert.equal(cat3.data.skus.find((s) => s.sku_id === 'SG-TEE-M').available, 9);
  assert.equal(cat3.data.slots.find((s) => s.slot_id === 'S1').spaces_left, 9);

  // order.cancel immediately invalidates full catalogue cache
  const cancelled = rt.callPost({ op: 'order.cancel', order_id: created.data.order.order_id, token: created.data.token });
  assert.equal(cancelled.ok, true);
  const cat4 = rt.callGet('catalogue');
  assert.equal(cat4.data.skus.find((s) => s.sku_id === 'SG-TEE-M').available, 10);

  // 60s TTL: stays warm at +30s and refreshes at +61s
  const openBeforeMidTtl = rt.stats.openByIdCalls;
  rt.advanceMs(30000);
  const catMid = rt.callGet('catalogue');
  assert.equal(catMid.ok, true);
  assert.equal(rt.stats.openByIdCalls, openBeforeMidTtl, '60s catalogue cache must stay warm at 30s');

  rt.advanceMs(31000);
  const cat5 = rt.callGet('catalogue');
  assert.equal(cat5.ok, true);
  assert.ok(rt.stats.openByIdCalls > openBeforeMidTtl);

  // publishSnapshot_ immediately invalidates full catalogue response cache
  rt.sheets.Merch._rawRows[4][12] = false; // deactivate NO-PRICE-SKU so draft validates
  const openBeforePub = rt.stats.openByIdCalls;
  const pubRes = rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(pubRes.ok, true);
  const catAfterPub = rt.callGet('catalogue');
  assert.equal(catAfterPub.ok, true);
  assert.equal(catAfterPub.data.version, 1);
  assert.equal(rt.dumpTable('Snapshots').length, 1);
  assert.ok(rt.stats.openByIdCalls > openBeforePub, 'publishSnapshot_ must invalidate 60s catalogue cache');

  // 3) QR 6h cache keyed by dest_id + content_hash
  let driveQrReads = 0;
  const origGetFileById = rt.vm.DriveApp.getFileById;
  rt.vm.DriveApp.getFileById = (id) => {
    if (id === 'QR-FILE-1') driveQrReads++;
    return origGetFileById(id);
  };
  const qr1 = rt.vm.getDestinationQrDataUrl_(ctx, { dest_id: 'D1', qr_file_id: 'QR-FILE-1', content_hash: 'hash-v1' });
  const qr2 = rt.vm.getDestinationQrDataUrl_(ctx, { dest_id: 'D1', qr_file_id: 'QR-FILE-1', content_hash: 'hash-v1' });
  const qr3 = rt.vm.getDestinationQrDataUrl_(ctx, { dest_id: 'D1', qr_file_id: 'QR-FILE-1', content_hash: 'hash-v2' });
  assert.equal(qr1, qr2);
  assert.equal(qr3, qr1);
  assert.equal(driveQrReads, 2);
});

test('Latency & UX Opts (Frontend): preconnect, 300s css/js headers, 1200px/0.72 compression, zero redundant order.get, and post-upload auto-redirect', async () => {
  // 1) Preconnect links in web/index.html + 300s max-age on /css/* and /js/* in web/_headers
  const html = fs.readFileSync(path.resolve(__dirname, '../../web/index.html'), 'utf8');
  assert.match(html, /<link\s+rel="preconnect"\s+href="https:\/\/script\.google\.com">/);
  assert.match(html, /<link\s+rel="preconnect"\s+href="https:\/\/script\.googleusercontent\.com">/);
  const headers = fs.readFileSync(path.resolve(__dirname, '../../web/_headers'), 'utf8');
  assert.match(headers, /^\/css\/\*\r?\n\s+Cache-Control:\s*public, max-age=300/m);
  assert.match(headers, /^\/js\/\*\r?\n\s+Cache-Control:\s*public, max-age=300/m);

  // 2) Stale-while-revalidate catalogue cache helper (with apiUrl scoping & clearCachedCatalogue)
  const store = new Map();
  const fakeWin = {
    localStorage: {
      setItem: (k, v) => store.set(k, v),
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      removeItem: (k) => store.delete(k)
    }
  };
  const sampleCat = { version: 5, shop: { state: 'open' }, skus: [{ sku_id: 'SG-TEE-M', item_id: 'SG-TEE', collection_id: 'shiguang', name_zh: '时光衣', name_en: 'Time Tee', price_sen: 4500, available: 5, sellable: true }], collections: [{ collection_id: 'shiguang', title_zh: '时光', title_en: 'Time', sort: 1 }], slots: [], text: {} };
  const apiUrlA = 'https://script.google.com/macros/s/AKfycbTestExecId_123/exec';
  const apiUrlB = 'https://script.google.com/macros/s/AKfycbOtherExecId_456/exec';
  Api.saveCachedCatalogue(sampleCat, fakeWin, apiUrlA);
  assert.deepEqual(Api.loadCachedCatalogue(fakeWin, apiUrlA), sampleCat);
  assert.equal(Api.loadCachedCatalogue(fakeWin, apiUrlB), null, 'Cache must not leak across different API URLs');
  // Legacy un-scoped cache entry (missing api_url) is rejected when apiUrl is supplied, but readable without apiUrl
  Api.saveCachedCatalogue(sampleCat, fakeWin);
  assert.equal(Api.loadCachedCatalogue(fakeWin, apiUrlA), null, 'Legacy cache without api_url must be ignored when apiUrl is specified');
  assert.deepEqual(Api.loadCachedCatalogue(fakeWin), sampleCat);
  Api.clearCachedCatalogue(fakeWin);
  assert.equal(Api.loadCachedCatalogue(fakeWin, apiUrlA), null);
  Api.saveCachedCatalogue(sampleCat, fakeWin, apiUrlA);

  // 3) Compression targets max 1200px & quality 0.72 and emits onStage('compressing')
  const prevFR = globalThis.FileReader;
  const prevImg = globalThis.Image;
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;

  let seenCanvasWidth = 0;
  let seenCanvasHeight = 0;
  let seenQuality = 0;
  const stages = [];

  globalThis.FileReader = class {
    readAsDataURL() {
      setImmediate(() => {
        this.result = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64');
        this.onload();
      });
    }
  };
  globalThis.Image = class {
    set src(_) {
      this.naturalWidth = 3000;
      this.naturalHeight = 1500;
      setImmediate(() => this.onload());
    }
  };
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ fillStyle: '', fillRect: () => {}, drawImage: () => {} }),
      toDataURL: (_m, q) => {
        seenQuality = q;
        return 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64');
      }
    }),
    getElementById: () => null,
    documentElement: { lang: 'zh' },
    querySelector: (sel) => (sel === 'meta[name="csv-api-url"]'
      ? { getAttribute: () => 'https://script.google.com/macros/s/AKfycbTestExecId_123/exec' }
      : null),
    addEventListener: () => {}
  };
  // Capture canvas width/height
  const origCreate = globalThis.document.createElement;
  globalThis.document.createElement = (tag) => {
    const c = origCreate(tag);
    if (tag === 'canvas') {
      return new Proxy(c, {
        set(target, prop, val) {
          target[prop] = val;
          if (prop === 'width') seenCanvasWidth = val;
          if (prop === 'height') seenCanvasHeight = val;
          return true;
        }
      });
    }
    return c;
  };

  try {
    const prep = await Api.prepareReceiptFile(
      { name: 'big.jpg', type: 'image/jpeg', size: 100000 },
      { onStage: (s) => stages.push(s) }
    );
    assert.equal(prep.ok, true);
    assert.deepEqual(stages, ['compressing']);
    assert.equal(seenCanvasWidth, 1200);
    assert.equal(seenCanvasHeight, 600);
    assert.equal(seenQuality, 0.72);

    // 4) app.js controller: order.create -> /pay and uploadReceipt -> /order avoid redundant order.get
    const opsCalled = [];
    const createdOrder = {
      order_id: 'ORD-OPT-1',
      display_state: 'awaiting_payment',
      total_sen: 4500,
      amount_due_sen: 4500,
      expires_at: '2026-12-04T09:00:00.000Z',
      lines: [{ sku_id: 'SG-TEE-M', name_zh: '时光衣', name_en: 'Time Tee', variant_label: 'M', qty: 1, unit_price_sen: 4500 }],
      slot: { slot_id: 'S1', date: '2026-12-18', start: '18:00', end: '20:00', location: 'Block A' },
      payment: { dest_id: 'D1', recipient_name: 'Treas', qr_data_url: '', fallback_details: 'TEST', reference: 'ORD-OPT-1' },
      receipt_status: 'none',
      pickup_code: '123456',
      flags: [],
      can: { upload: true, cancel: true, request_cancel: false, reschedule: true }
    };
    const uploadedOrder = Object.assign({}, createdOrder, {
      display_state: 'awaiting_verification',
      receipt_status: 'received',
      can: { upload: true, cancel: false, request_cancel: true, reschedule: true }
    });

    globalThis.fetch = async (_url, fetchOpts) => {
      const body = fetchOpts && fetchOpts.body ? JSON.parse(fetchOpts.body) : { op: 'catalogue' };
      opsCalled.push(body.op);
      if (body.op === 'order.create') {
        return { text: async () => JSON.stringify({ ok: true, data: { order: createdOrder, token: 'TOK-OPT-1' } }) };
      }
      if (body.op === 'order.uploadReceipt') {
        return { text: async () => JSON.stringify({ ok: true, data: { order: uploadedOrder } }) };
      }
      return { text: async () => JSON.stringify({ ok: true, data: { order: uploadedOrder } }) };
    };

    const domShim = createDomShim();
    const appContainer = domShim.createElement('div');
    const overlayContainer = domShim.createElement('div');
    globalThis.document.getElementById = (id) => (id === 'app' ? appContainer : (id === 'overlay' ? overlayContainer : null));
    globalThis.document.createTextNode = domShim.createTextNode;
    globalThis.document.createElementNS = domShim.createElementNS;
    const origCe = globalThis.document.createElement;
    globalThis.document.createElement = (tag) => (tag === 'canvas' ? origCe(tag) : domShim.createElement(tag));

    globalThis.window = {
      location: { pathname: '/checkout', hash: '' },
      history: {
        pushState: (_s, _t, u) => {
          const [p, h] = u.split('#');
          globalThis.window.location.pathname = p || '/';
          globalThis.window.location.hash = h ? '#' + h : '';
        },
        replaceState: (_s, _t, u) => {
          const [p, h] = u.split('#');
          globalThis.window.location.pathname = p || '/';
          globalThis.window.location.hash = h ? '#' + h : '';
        }
      },
      localStorage: fakeWin.localStorage,
      addEventListener: () => {},
      scrollTo: () => {},
      CSVStore: { Config, I18n, State, Api, Render }
    };

    delete require.cache[require.resolve('../../web/js/app.js')];
    const App = require('../../web/js/app.js');
    App.state.catalogue = { version: 1, policy_version: '2026-10-a', shop: { state: 'open' }, skus: [{ sku_id: 'SG-TEE-M', price_sen: 4500 }], slots: [], text: {} };
    App.state.cart = [{ sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }];
    App.state.form = { name: 'Buyer', whatsapp: '0123456789', email: 'buyer@example.com', slot_id: 'S1', consent: true };

    await App.submitCheckout(false);
    assert.equal(App.state.route.page, 'pay');
    assert.deepEqual(opsCalled.filter((op) => op !== 'catalogue'), ['order.create']); // Zero redundant order.get!
    const recentAfterCreate = State.loadRecentOrders(globalThis.window);
    assert.equal(recentAfterCreate.length, 1);
    assert.equal(recentAfterCreate[0].order_id, 'ORD-OPT-1');
    assert.equal(recentAfterCreate[0].status, 'awaiting_payment');

    const prevSetTimeout = globalThis.setTimeout;
    const prevClearTimeout = globalThis.clearTimeout;
    let pendingTimers = [];
    let nextTimerId = 1;
    const flushTimers = () => {
      const batch = pendingTimers.slice();
      pendingTimers = [];
      for (const t of batch) t.fn();
    };
    globalThis.setTimeout = (fn, ms) => {
      const id = nextTimerId++;
      pendingTimers.push({ id, fn, ms });
      return id;
    };
    globalThis.clearTimeout = (id) => {
      pendingTimers = pendingTimers.filter((t) => t.id !== id);
    };

    try {
      await App.handleReceiptFileChange({ name: 'receipt.jpg', type: 'image/jpeg', size: 10000 });
      assert.equal(App.state.uploadState.status, 'done');
      assert.ok(appContainer.textContent.includes('付款凭证已提交'));
      assert.equal(State.loadRecentOrders(globalThis.window)[0].status, 'awaiting_verification');

      // Flush scheduled 1200ms auto-redirect to /order#o=...&t=...
      assert.ok(pendingTimers.some((t) => t.ms === 1200));
      flushTimers();
      assert.equal(App.state.route.page, 'order');
      assert.deepEqual(opsCalled.filter((op) => op !== 'catalogue'), ['order.create', 'order.uploadReceipt']); // Still zero redundant order.get!
      assert.ok(appContainer.textContent.includes('已收到付款凭证 — 等待财政核实'));
      assert.equal(appContainer.findAll((n) => n.tagName === 'img').length, 0);

      // Direct load with empty in-memory order DOES fire order.get
      App.state.order = null;
      App.state.orderToken = null;
      await App.loadOrderFromFragment();
      assert.deepEqual(opsCalled.filter((op) => op !== 'catalogue'), ['order.create', 'order.uploadReceipt', 'order.get']);

      // When order.get returns TOKEN_INVALID, the stale csv_recent_orders entry is auto-pruned
      State.saveRecentOrder({
        order_id: 'ORD-OPT-1',
        token: 'TOK-EXPIRED',
        total_rm: '45.00',
        status: 'awaiting_verification',
        updated_at: new Date().toISOString()
      }, globalThis.window);
      globalThis.window.location.hash = '#o=ORD-OPT-1&t=TOK-EXPIRED';
      App.state.order = null;
      App.state.orderToken = null;
      globalThis.fetch = async () => ({
        text: async () => JSON.stringify({ ok: false, error: { code: 'TOKEN_INVALID', message: 'Expired', detail: {} } })
      });
      await App.loadOrderFromFragment();
      assert.equal(App.state.orderError, 'TOKEN_INVALID');
      assert.equal(State.loadRecentOrders(globalThis.window).some((x) => x.order_id === 'ORD-OPT-1'), false);

      // 5) Late-receipt upload on expired order keeps display_state='expired' and does not show awaiting-verification banner
      App.state.route = { page: 'pay', itemId: null };
      App.state.orderToken = 'TOK-EXP';
      App.state.order = Object.assign({}, createdOrder, {
        order_id: 'ORD-EXP-1',
        display_state: 'expired',
        receipt_status: 'none',
        can: { upload: true, cancel: false, request_cancel: false, reschedule: false }
      });
      const lateExpiredOrder = Object.assign({}, App.state.order, {
        display_state: 'expired',
        receipt_status: 'received',
        flags: ['late_receipt']
      });
      globalThis.fetch = async (_url, fetchOpts) => {
        const body = fetchOpts && fetchOpts.body ? JSON.parse(fetchOpts.body) : {};
        if (body.op === 'order.uploadReceipt') {
          return { text: async () => JSON.stringify({ ok: true, data: { order: lateExpiredOrder } }) };
        }
        return { text: async () => JSON.stringify({ ok: true, data: { order: lateExpiredOrder } }) };
      };
      await App.handleReceiptFileChange({ name: 'late.jpg', type: 'image/jpeg', size: 5000 });
      assert.equal(App.state.order.display_state, 'expired');
      assert.ok(pendingTimers.some((t) => t.ms === 1200));
      flushTimers();
      assert.equal(App.state.route.page, 'order');
      assert.equal(App.state.order.display_state, 'expired');
      assert.equal(appContainer.findOne((n) => n.attrs['data-banner'] === 'receipt-received'), null);
    } finally {
      globalThis.setTimeout = prevSetTimeout;
      globalThis.clearTimeout = prevClearTimeout;
    }

    // 6) Stale-while-revalidate loadCatalogue: renders cached immediately, skips redundant render when unchanged, silently updates on fresh change
    App.state.route = { page: 'shop', itemId: null };
    App.state.catalogue = null;
    App.state.catalogueLoading = true;
    Api.saveCachedCatalogue(sampleCat, globalThis.window, apiUrlA);
    let catGetCount = 0;
    globalThis.fetch = async () => {
      catGetCount++;
      if (catGetCount === 1) {
        return { text: async () => JSON.stringify({ ok: true, data: sampleCat }) };
      }
      const updatedCat = Object.assign({}, sampleCat, {
        skus: [Object.assign({}, sampleCat.skus[0], { available: 2 })]
      });
      return { text: async () => JSON.stringify({ ok: true, data: updatedCat }) };
    };
    let renderCalls = 0;
    const origAppend = appContainer.appendChild.bind(appContainer);
    appContainer.appendChild = (node) => { renderCalls++; return origAppend(node); };

    // First load: hydrates from cache (1 render), fresh matches cache -> no 2nd render
    await App.loadCatalogue();
    assert.equal(App.state.catalogueLoading, false);
    assert.equal(renderCalls, 1, 'Unchanged fresh response must not trigger duplicate render');
    assert.equal(App.state.catalogue.skus[0].available, 5);

    // Second load: fresh has updated stock (2 left) -> silently updates UI
    await App.loadCatalogue();
    assert.equal(renderCalls, 2, 'Changed fresh response must silently update UI');
    assert.equal(App.state.catalogue.skus[0].available, 2);
    assert.ok(appContainer.textContent.includes('仅剩 2 件'));
    appContainer.appendChild = origAppend;
  } finally {
    globalThis.FileReader = prevFR;
    globalThis.Image = prevImg;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('UI Polish & Safety: status-chip/order-heading CSS, replace_receipt wording, hide (Std), zh date format, and CacheService.put resilience', () => {
  // 1) CSS checks
  const css = fs.readFileSync(path.resolve(__dirname, '../../web/css/styles.css'), 'utf8');
  assert.match(css, /\.order-heading\s*\{[^}]*clamp\(1\.05rem,\s*4\.5vw,\s*1\.5rem\)[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(css, /\.status-chip\s*\{[^}]*white-space:\s*nowrap[^}]*flex-shrink:\s*0/s);

  // 2) Chinese date formatting vs English
  assert.equal(I18n.formatKLTime('2026-12-17T18:00:00+08:00', 'zh'), '2026-12-17 18:00 MYT');
  assert.equal(I18n.formatKLTime('2026-12-17T18:00:00+08:00', 'en'), '17 Dec 2026, 18:00 MYT');

  // 3) Hide (Std) in Cart, Checkout, and Order while preserving real sizes like (M)
  const doc = createDomShim();
  const cat = {
    policy_version: '2026-10-a',
    skus: [
      { sku_id: 'SG-BAG', item_id: 'SG-BAG', name_zh: '帆布袋', name_en: 'Tote Bag', variant_label: 'Std', price_sen: 2500, available: 5, sellable: true },
      { sku_id: 'SG-TEE-M', item_id: 'SG-TEE', name_zh: '时光衣', name_en: 'Time Tee', variant_label: 'M', price_sen: 4500, available: 5, sellable: true }
    ],
    slots: [],
    text: {}
  };
  const cart = [{ sku_id: 'SG-BAG', qty: 1, unit_price_sen: 2500 }, { sku_id: 'SG-TEE-M', qty: 1, unit_price_sen: 4500 }];
  const cartTree = Render.renderCartSheet(doc, { lang: 'en', catalogue: cat, cart });
  assert.equal(cartTree.textContent.includes('(Std)'), false);
  assert.ok(cartTree.textContent.includes('Tote Bag'));
  assert.ok(cartTree.textContent.includes('Time Tee (M)'));

  const chkTree = Render.renderCheckout(doc, { lang: 'zh', catalogue: cat, cart, form: {}, formErrors: {} });
  assert.equal(chkTree.textContent.includes('(Std)'), false);
  assert.ok(chkTree.textContent.includes('时光衣 (M)'));

  // 4) Order page hides (Std) and uses replace_receipt wording when receipt_status is submitted/received
  const baseOrder = {
    order_id: 'ORD-UI-1',
    display_state: 'awaiting_verification',
    total_sen: 2500,
    lines: [
      { sku_id: 'SG-BAG', name_zh: '帆布袋', name_en: 'Tote Bag', variant_label: 'std', qty: 1, unit_price_sen: 2500 },
      { sku_id: 'SG-TEE-M', name_zh: '时光衣', name_en: 'Time Tee', variant_label: 'M', qty: 1, unit_price_sen: 4500 }
    ],
    receipt_status: 'submitted',
    can: { upload: true, cancel: false, request_cancel: true, reschedule: true }
  };
  const ordZh = Render.renderOrder(doc, { lang: 'zh', catalogue: cat, order: baseOrder, orderToken: 'TOK', cart: [] });
  assert.equal(ordZh.textContent.includes('(std)'), false);
  assert.ok(ordZh.textContent.includes('时光衣 (M)'));
  assert.ok(ordZh.textContent.includes('重新上传付款凭证'));

  const ordEn = Render.renderOrder(doc, { lang: 'en', catalogue: cat, order: baseOrder, orderToken: 'TOK', cart: [] });
  assert.ok(ordEn.textContent.includes('Replace receipt'));

  const ordNone = Render.renderOrder(doc, {
    lang: 'zh',
    catalogue: cat,
    order: Object.assign({}, baseOrder, { display_state: 'expired', receipt_status: 'none' }),
    orderToken: 'TOK',
    cart: []
  });
  assert.ok(ordNone.textContent.includes('上传付款凭证'));

  // 5) Backend CacheService.put throwing (>100KB) does not fail getCurrentCatalogueSnapshot_
  const rt = createPhase1Runtime();
  seedStandardShop(rt);
  rt.vm.CacheService.getScriptCache = () => ({
    get: () => null,
    put: () => { throw new Error('Argument too large'); },
    remove: () => {}
  });
  const ctx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  const snap = rt.vm.getCurrentCatalogueSnapshot_(ctx, false);
  assert.ok(Array.isArray(snap.merch) && snap.merch.length > 0);
});

test('Phase 2 optimization pass: lazy openById, single-RPC readTable_, 100KB cache guard, complete cache invalidation, and tighter lock scope', () => {
  const rt = createPhase1Runtime();
  seedStandardShop(rt);

  // 1) Unknown doPost op & invalid pre-lock inputs touch zero openById() and zero getValues()
  const open0 = rt.stats.openByIdCalls;
  const val0 = rt.stats.getValuesCalls;
  const prop0 = rt.stats.getPropertiesCalls;

  const unk = rt.callPost({ op: 'staff.secretAdmin' });
  assert.equal(unk.ok, false);
  assert.equal(unk.error.code, 'UNKNOWN_OP');
  assert.equal(rt.stats.getPropertiesCalls, prop0, 'Unknown op must not call getProperties()');

  const badCreate = rt.callPost({ op: 'order.create', request_id: '' });
  assert.equal(badCreate.ok, false);
  assert.equal(badCreate.error.code, 'INVALID_INPUT');

  const heicUpload = rt.callPost({ op: 'order.uploadReceipt', order_id: 'ORD-1', token: 'TOK', mime_type: 'image/heic', file_base64: 'AAAA' });
  assert.equal(heicUpload.ok, false);
  assert.equal(heicUpload.error.code, 'FILE_REJECTED');

  assert.equal(rt.stats.openByIdCalls, open0, 'Pre-lock rejections & unknown ops must skip openById()');
  assert.equal(rt.stats.getValuesCalls, val0, 'Pre-lock rejections & unknown ops must skip getValues()');

  // 2) Single-RPC cold readTable_ takes exactly 1 getValuesCalls (header + data in one call)
  const coldCtx = rt.vm.createExecContext_({ nowMs: rt.getNowMs() });
  assert.equal(rt.stats.openByIdCalls, open0, 'createExecContext_ must defer openById() until sheet access');
  const valBeforeRead = rt.stats.getValuesCalls;
  const merchRows = rt.vm.readTable_(coldCtx, 'Merch');
  assert.ok(merchRows.length > 0);
  assert.equal(rt.stats.getValuesCalls - valBeforeRead, 1, 'Cold readTable_ must combine header + data into 1 getValues()');

  // 3) 95KB UTF-8 guard skips CacheService.put cleanly for oversized payloads
  let putCalled = 0;
  const origCache = rt.vm.CacheService.getScriptCache;
  rt.vm.CacheService.getScriptCache = () => {
    const inner = origCache();
    return {
      get: (k) => inner.get(k),
      put: (k, v, ttl) => { putCalled++; return inner.put(k, v, ttl); },
      remove: (k) => inner.remove(k)
    };
  };
  rt.vm.putCachedCatalogueEnvelopeJson_('x'.repeat(96000));
  assert.equal(putCalled, 0, 'Oversized payload (>95KB) must bypass CacheService.put');
  rt.vm.CacheService.getScriptCache = origCache;

  // 4) executeStockOperation_ and setConfigValue_(shop_open) invalidate catalogue cache
  const warmCat1 = rt.callGet('catalogue');
  assert.equal(warmCat1.ok, true);
  assert.equal(warmCat1.data.skus.find((s) => s.sku_id === 'SG-TEE-M').available, 10);

  rt.vm.executeStockOperation_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), {
    type: 'adjust',
    ref: 'ADJ-OPT-1',
    entries: [{ sku_id: 'SG-TEE-M', delta: -3, reason: 'audit' }]
  });
  const afterStockCat = rt.callGet('catalogue');
  assert.equal(afterStockCat.data.skus.find((s) => s.sku_id === 'SG-TEE-M').available, 7);

  rt.vm.setConfigValue_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), 'shop_open', 'false');
  const afterCfgCat = rt.callGet('catalogue');
  assert.equal(afterCfgCat.data.shop.state, 'closed');
  rt.vm.setConfigValue_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }), 'shop_open', 'true');

  // 5) Tighter lock scope: order.create, order.uploadReceipt (reusing tab handles), order.reschedule, order.cancel
  const created = rt.callPost({
    op: 'order.create',
    request_id: 'req-p2-opt-1',
    quoted_version: 1,
    quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: 'Opt Buyer',
    whatsapp: '012-3456789',
    email: 'opt@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(created.ok, true);

  // Replay preserves exact order & token with outside-lock read-only assembly
  const replay = rt.callPost({
    op: 'order.create',
    request_id: 'req-p2-opt-1',
    quoted_version: 1,
    quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: 'Opt Buyer',
    whatsapp: '012-3456789',
    email: 'opt@example.com',
    slot_id: 'S1',
    consent_policy_version: '2026-10-a'
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.data.order.order_id, created.data.order.order_id);
  assert.equal(replay.data.token, created.data.token);

  const pngB64 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 9]).toString('base64');
  const sheetsBeforeUp = rt.stats.getSheetByNameCalls;
  const uploaded = rt.callPost({
    op: 'order.uploadReceipt',
    order_id: created.data.order.order_id,
    token: created.data.token,
    mime_type: 'image/png',
    file_base64: pngB64
  });
  assert.equal(uploaded.ok, true);
  assert.equal(uploaded.data.order.display_state, 'awaiting_verification');
  assert.equal(rt.stats.driveWritesInsideLock, 0);
  // Step 3 reuses ctx tab handles across all 10 unique tabs touched (Config, Orders, UploadLog, TransitionLog, OrderLines, Allocations, BankTransactions, Operations, Slots, PaymentDestinations)
  assert.ok(rt.stats.getSheetByNameCalls - sheetsBeforeUp <= 10, 'uploadReceipt must reuse tab handles across Step 1 and Step 3');

  const reqCancel = rt.callPost({
    op: 'order.requestCancel',
    order_id: created.data.order.order_id,
    token: created.data.token
  });
  assert.equal(reqCancel.ok, true);
  assert.ok(reqCancel.data.order.flags.includes('cancel_requested'));

  const resched = rt.callPost({
    op: 'order.reschedule',
    order_id: created.data.order.order_id,
    token: created.data.token,
    slot_id: 'S2'
  });
  assert.equal(resched.ok, true);
  assert.equal(resched.data.order.slot.slot_id, 'S2');
});


