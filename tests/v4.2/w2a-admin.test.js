'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { createPhase1Runtime, seedStandardShop } = require('../phase1/harness');

function makePbkdf2User(passcode, role = 'committee', iterations = 100000) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(passcode, salt, iterations, 32, 'sha256');
  return {
    salt_b64: salt.toString('base64'),
    hash_b64: hash.toString('base64'),
    iterations,
    role
  };
}

function createMemoryKv() {
  const store = new Map();
  const stats = { gets: 0, puts: 0, deletes: 0 };
  return {
    stats,
    async get(key) {
      stats.gets++;
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, val) {
      stats.puts++;
      store.set(key, String(val));
    },
    async delete(key) {
      stats.deletes++;
      store.delete(key);
    }
  };
}

function extractCookiePair(setCookieHeader) {
  return String(setCookieHeader || '').split(';')[0];
}

function createGasFetchBridge(rt) {
  return async (_url, opts) => {
    const body = JSON.parse(opts.body);
    const out = rt.callPost(body);
    return {
      status: 200,
      text: async () => JSON.stringify(out)
    };
  };
}

async function importFn(relPath) {
  const full = path.resolve(__dirname, '../../', relPath);
  return import(pathToFileURL(full).href);
}

function setupW2aRuntime(extraProps = {}) {
  const rt = createPhase1Runtime({
    properties: Object.assign({
      ADMIN_PROXY_SECRET: 'test-admin-proxy-secret-v42'
    }, extraProps)
  });
  seedStandardShop(rt);
  // Deactivate T17 blank-price SKU so publish succeeds cleanly
  const merchRows = rt.sheets.Merch._rawRows;
  const activeIdx = merchRows[0].indexOf('active');
  const skuIdx = merchRows[0].indexOf('sku_id');
  for (let i = 1; i < merchRows.length; i++) {
    if (merchRows[i][skuIdx] === 'NO-PRICE-SKU') merchRows[i][activeIdx] = false;
  }
  const initPub = rt.vm.publishSnapshot_(rt.vm.createExecContext_({ nowMs: rt.getNowMs() }));
  assert.equal(initPub.ok, true);
  return rt;
}

test('T67 & T73: Custom auth PBKDF2 + __Host- cookie + CSRF + per-account KV lockout (second admin unaffected) + proxy_secret gate', async () => {
  const rt = setupW2aRuntime();
  const loginMod = await importFn('functions/api/admin/login.js');
  const meMod = await importFn('functions/api/admin/me.js');
  const logoutMod = await importFn('functions/api/admin/logout.js');
  const wsMod = await importFn('functions/api/admin/workspace.js');
  const cmdMod = await importFn('functions/api/admin/command.js');
  const authLib = await importFn('functions/_lib/admin-auth.js');

  const kv = createMemoryKv();
  const env = {
    ADMIN_SESSION_SECRET: 'test-session-secret-0123456789abcdef',
    ADMIN_PROXY_SECRET: 'test-admin-proxy-secret-v42',
    GAS_API_URL: 'https://script.google.com/macros/s/TEST/exec',
    AUTH_KV: kv,
    ADMIN_USERS_JSON: JSON.stringify({
      admin_alpha: makePbkdf2User('alpha-pass-2026', 'treasurer'),
      admin_beta: makePbkdf2User('beta-pass-2026', 'president')
    })
  };
  const fetchImpl = createGasFetchBridge(rt);

  // T67(a): Missing, forged, and expired credentials rejected with 401 and zero data
  const noCookieRes = await meMod.onRequestGet({ request: new Request('https://csv-store.pages.dev/api/admin/me'), env });
  assert.equal(noCookieRes.status, 401);
  const noCookieJson = await noCookieRes.json();
  assert.equal(noCookieJson.ok, false);
  assert.equal(noCookieJson.error.code, 'UNAUTHORIZED');
  assert.equal(noCookieJson.data, undefined);

  const forgedRes = await wsMod.onRequestGet({
    request: new Request('https://csv-store.pages.dev/api/admin/workspace', {
      headers: { Cookie: '__Host-csv_admin_sess=Zm9yZ2Vk.Zm9yZ2Vk' }
    }),
    env,
    fetchImpl
  });
  assert.equal(forgedRes.status, 401);
  assert.equal((await forgedRes.json()).data, undefined);

  // Expired cookie -> 401 SESSION_EXPIRED (never 302)
  const expSess = await authLib.createSessionCookie(env, 'admin_alpha', 'treasurer', -10);
  const expRes = await meMod.onRequestGet({
    request: new Request('https://csv-store.pages.dev/api/admin/me', {
      headers: { Cookie: extractCookiePair(expSess.setCookie) }
    }),
    env
  });
  assert.equal(expRes.status, 401);
  assert.equal((await expRes.json()).error.code, 'SESSION_EXPIRED');

  // T67(b): Direct GAS doPost with missing or wrong proxy_secret -> UNAUTHORIZED_PROXY
  assert.equal(rt.callPost({ op: 'admin.workspace', admin_id: 'admin_alpha' }).error.code, 'UNAUTHORIZED_PROXY');
  assert.equal(rt.callPost({ op: 'admin.workspace', proxy_secret: 'wrong', admin_id: 'admin_alpha' }).error.code, 'UNAUTHORIZED_PROXY');
  assert.equal(rt.callPost({ op: 'admin.command', proxy_secret: 'wrong', admin_id: 'admin_alpha', payload: { command_id: 'c1', action: 'publish' } }).error.code, 'UNAUTHORIZED_PROXY');

  // T73: Lock out admin_alpha via repeated wrong passcodes; admin_beta remains completely unaffected
  const fail1 = await loginMod.onRequestPost({
    request: new Request('https://csv-store.pages.dev/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin_id: 'admin_alpha', passcode: 'wrong-1' })
    }),
    env
  });
  assert.equal(fail1.status, 401);

  const fail2 = await loginMod.onRequestPost({
    request: new Request('https://csv-store.pages.dev/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin_id: 'admin_alpha', passcode: 'wrong-2' })
    }),
    env
  });
  assert.equal(fail2.status, 401);
  assert.ok(Number(fail2.headers.get('Retry-After')) >= 10);

  const locked = await loginMod.onRequestPost({
    request: new Request('https://csv-store.pages.dev/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin_id: 'admin_alpha', passcode: 'alpha-pass-2026' })
    }),
    env
  });
  assert.equal(locked.status, 429);
  assert.equal((await locked.json()).error.code, 'ACCOUNT_LOCKED');

  // Second admin (admin_beta) signs in immediately on the same KV/IP!
  const betaLogin = await loginMod.onRequestPost({
    request: new Request('https://csv-store.pages.dev/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin_id: 'admin_beta', passcode: 'beta-pass-2026' })
    }),
    env
  });
  assert.equal(betaLogin.status, 200);
  const setCookie = betaLogin.headers.get('Set-Cookie');
  assert.match(setCookie, /^__Host-csv_admin_sess=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Strict/);
  assert.match(setCookie, /Path=\//);
  const betaJson = await betaLogin.json();
  assert.equal(betaJson.ok, true);
  assert.equal(betaJson.data.admin_id, 'admin_beta');
  const cookiePair = extractCookiePair(setCookie);
  const csrf = betaJson.data.csrf;

  // Stateless session check: authenticated GET /me & /workspace perform ZERO KV reads/writes
  const kvBefore = Object.assign({}, kv.stats);
  const wsRes = await wsMod.onRequestGet({
    request: new Request('https://csv-store.pages.dev/api/admin/workspace', {
      headers: { Cookie: cookiePair }
    }),
    env,
    fetchImpl
  });
  assert.equal(wsRes.status, 200);
  assert.equal(wsRes.headers.get('Cache-Control'), 'no-store');
  const wsJson = await wsRes.json();
  assert.equal(wsJson.ok, true);
  assert.equal(kv.stats.gets, kvBefore.gets);
  assert.equal(kv.stats.puts, kvBefore.puts);

  // CSRF check on POST /api/admin/command
  const badCsrf = await cmdMod.onRequestPost({
    request: new Request('https://csv-store.pages.dev/api/admin/command', {
      method: 'POST',
      headers: { Cookie: cookiePair, 'Content-Type': 'application/json', Origin: 'https://csv-store.pages.dev' },
      body: JSON.stringify({ command_id: 'cmd-pub-1', action: 'publish', params: {} })
    }),
    env,
    fetchImpl
  });
  assert.equal(badCsrf.status, 403);
  assert.equal((await badCsrf.json()).error.code, 'CSRF_FAILED');

  // Valid Sync Store Now (publish) + idempotent replay + PAYLOAD_HASH_MISMATCH
  const beforeVer = wsJson.data.shop.snapshot_version;
  const pub1 = await cmdMod.onRequestPost({
    request: new Request('https://csv-store.pages.dev/api/admin/command', {
      method: 'POST',
      headers: { Cookie: cookiePair, 'X-CSRF-Token': csrf, Origin: 'https://csv-store.pages.dev', 'Content-Type': 'application/json' },
      body: JSON.stringify({ command_id: 'cmd-pub-1', action: 'publish', params: {} })
    }),
    env,
    fetchImpl
  });
  assert.equal(pub1.status, 200);
  const pub1Json = await pub1.json();
  assert.equal(pub1Json.ok, true);
  assert.equal(pub1Json.data.replayed, false);
  assert.equal(pub1Json.data.result.version, beforeVer + 1);

  const pubReplay = await cmdMod.onRequestPost({
    request: new Request('https://csv-store.pages.dev/api/admin/command', {
      method: 'POST',
      headers: { Cookie: cookiePair, 'X-CSRF-Token': csrf, Origin: 'https://csv-store.pages.dev', 'Content-Type': 'application/json' },
      body: JSON.stringify({ command_id: 'cmd-pub-1', action: 'publish', params: {} })
    }),
    env,
    fetchImpl
  });
  assert.equal(pubReplay.status, 200);
  assert.equal((await pubReplay.json()).data.replayed, true);

  const pubMismatch = await cmdMod.onRequestPost({
    request: new Request('https://csv-store.pages.dev/api/admin/command', {
      method: 'POST',
      headers: { Cookie: cookiePair, 'X-CSRF-Token': csrf, Origin: 'https://csv-store.pages.dev', 'Content-Type': 'application/json' },
      body: JSON.stringify({ command_id: 'cmd-pub-1', action: 'publish', params: { note: 'different' } })
    }),
    env,
    fetchImpl
  });
  assert.equal(pubMismatch.status, 409);
  assert.equal((await pubMismatch.json()).error.code, 'PAYLOAD_HASH_MISMATCH');

  // Logout clears cookie
  const outRes = await logoutMod.onRequestPost({
    request: new Request('https://csv-store.pages.dev/api/admin/logout', {
      method: 'POST',
      headers: { Cookie: cookiePair, 'X-CSRF-Token': csrf, Origin: 'https://csv-store.pages.dev' }
    }),
    env
  });
  assert.equal(outRes.status, 200);
  assert.match(outRes.headers.get('Set-Cookie'), /Max-Age=0/);
});

test('T74: Admin receipt endpoint (image + PDF): auth required, no-store, MIME allowlist, outside-lock Drive read, and view logged', async () => {
  const rt = setupW2aRuntime();
  const receiptMod = await importFn('functions/api/admin/receipt.js');
  const authLib = await importFn('functions/_lib/admin-auth.js');

  const env = {
    ADMIN_SESSION_SECRET: 'test-session-secret-0123456789abcdef',
    ADMIN_PROXY_SECRET: 'test-admin-proxy-secret-v42',
    GAS_API_URL: 'https://script.google.com/macros/s/TEST/exec'
  };
  const fetchImpl = createGasFetchBridge(rt);

  // Create order & upload both a JPEG and a PDF receipt
  const cat = rt.callGet('catalogue').data;
  const ordRes = rt.callPost({
    op: 'order.create',
    request_id: 'req-t74-ord',
    quoted_version: cat.version,
    quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }],
    name: 'Receipt Buyer',
    whatsapp: '012-3456789',
    email: 'receiptbuyer@example.com',
    slot_id: cat.slots[0].slot_id,
    consent_policy_version: cat.policy_version
  });
  assert.equal(ordRes.ok, true);
  const { order, token } = ordRes.data;

  const jpgBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');
  assert.equal(rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'image/jpeg', file_base64: jpgBytes.toString('base64') }).ok, true);
  assert.equal(rt.callPost({ op: 'order.uploadReceipt', order_id: order.order_id, token, mime_type: 'application/pdf', file_base64: pdfBytes.toString('base64') }).ok, true);

  const uploads = rt.vm.readTable_(rt.vm.createExecContext_(), 'UploadLog').filter((u) => u.order_id === order.order_id && u.status === 'completed');
  assert.equal(uploads.length, 2);
  const jpgUpload = uploads.find((u) => u.mime_type === 'image/jpeg');
  const pdfUpload = uploads.find((u) => u.mime_type === 'application/pdf');

  // Unauthenticated -> 401
  const unauth = await receiptMod.onRequestGet({
    request: new Request(`https://csv-store.pages.dev/api/admin/receipt?order_id=${order.order_id}&file_id=${jpgUpload.file_id}`),
    env,
    fetchImpl
  });
  assert.equal(unauth.status, 401);

  const sess = await authLib.createSessionCookie(env, 'treasurer_1', 'treasurer');
  const cookiePair = extractCookiePair(sess.setCookie);

  // Authenticated JPEG view
  const jpgRes = await receiptMod.onRequestGet({
    request: new Request(`https://csv-store.pages.dev/api/admin/receipt?order_id=${order.order_id}&file_id=${jpgUpload.file_id}`, {
      headers: { Cookie: cookiePair }
    }),
    env,
    fetchImpl
  });
  assert.equal(jpgRes.status, 200);
  assert.equal(jpgRes.headers.get('Content-Type'), 'image/jpeg');
  assert.equal(jpgRes.headers.get('Cache-Control'), 'no-store');
  assert.equal(jpgRes.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.deepEqual(Buffer.from(await jpgRes.arrayBuffer()), jpgBytes);

  // Authenticated PDF download (&download=1)
  const pdfRes = await receiptMod.onRequestGet({
    request: new Request(`https://csv-store.pages.dev/api/admin/receipt?order_id=${order.order_id}&file_id=${pdfUpload.file_id}&download=1`, {
      headers: { Cookie: cookiePair }
    }),
    env,
    fetchImpl
  });
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get('Content-Type'), 'application/pdf');
  assert.equal(pdfRes.headers.get('Cache-Control'), 'no-store');
  assert.match(pdfRes.headers.get('Content-Disposition'), /^attachment;/);
  assert.deepEqual(Buffer.from(await pdfRes.arrayBuffer()), pdfBytes);

  // Drive reads occurred strictly OUTSIDE ScriptLock (§5.11) and BOTH views were logged in TransitionLog
  assert.equal(rt.stats.driveReadsInsideLock, 0);
  const viewLogs = rt.vm.readTable_(rt.vm.createExecContext_(), 'TransitionLog').filter((t) => t.from_status === 'receipt_view' && t.order_id === order.order_id);
  assert.equal(viewLogs.length, 2);
  assert.equal(viewLogs[0].actor, 'admin:treasurer_1');

  // Arbitrary unlinked file_id -> 404
  const notFound = await receiptMod.onRequestGet({
    request: new Request(`https://csv-store.pages.dev/api/admin/receipt?order_id=${order.order_id}&file_id=UNLINKED-DRIVE-FILE`, {
      headers: { Cookie: cookiePair }
    }),
    env,
    fetchImpl
  });
  assert.equal(notFound.status, 404);

  // Disallowed MIME (text/html) rejected 415
  const htmlRes = await receiptMod.onRequestGet({
    request: new Request(`https://csv-store.pages.dev/api/admin/receipt?order_id=${order.order_id}&file_id=FAKE-HTML`, {
      headers: { Cookie: cookiePair }
    }),
    env,
    fetchImpl: async () => ({
      status: 200,
      text: async () => JSON.stringify({
        ok: true,
        data: { mime_type: 'text/html', file_base64: Buffer.from('<script>alert(1)</script>').toString('base64') }
      })
    })
  });
  assert.equal(htmlRes.status, 415);
  assert.equal((await htmlRes.json()).error.code, 'UNSUPPORTED_MEDIA_TYPE');
});

test('T79: Daily GitHub token probe runs outside ScriptLock, Script Properties overrides stale Config, 45d banner & 401/missing/rotated states', () => {
  const rt = setupW2aRuntime();
  const baseMs = rt.getNowMs();
  const dayMs = 86400000;

  // Put a stale EXPIRED date in Config.github_token_expires_at to prove Script Properties takes precedence (D37)
  rt.vm.setConfigValue_(rt.vm.createExecContext_({ nowMs: baseMs }), 'github_token_expires_at', '2020-01-01T00:00:00Z');

  // 1) 40 days out (in +0800 header format): banner shows (<= 45d), 30-day Health warning stays clear
  const in40d = new Date(baseMs + 40 * dayMs);
  const hdr40 = in40d.toISOString().slice(0, 10) + ' 08:00:00 UTC';
  rt.setGithubRateLimitMock(() => ({
    getResponseCode: () => 200,
    getContentText: () => '{}',
    getAllHeaders: () => ({ 'GitHub-Authentication-Token-Expiration': hdr40 })
  }));
  const probe40 = rt.vm.probeGithubTokenExpiry_(rt.vm.createExecContext_({ nowMs: baseMs }));
  assert.equal(probe40.ok, true);
  assert.equal(rt.stats.urlFetchInsideLock, 0, 'T79: daily probe MUST run outside ScriptLock');

  rt.vm.evaluateOperationalHealth_(rt.vm.createExecContext_({ nowMs: baseMs }));
  const ws40 = rt.callPost({ op: 'admin.workspace', proxy_secret: 'test-admin-proxy-secret-v42', admin_id: 'pres' });
  assert.equal(ws40.ok, true);
  assert.equal(ws40.data.github_token.state, 'expiring_soon');
  assert.equal(ws40.data.github_token.show_banner, true);
  assert.equal(ws40.data.open_alerts.some((a) => a.alert_key === 'github_token_expiry'), false, 'Script Properties overrides stale Config date; >30d keeps Health clear');

  // 2) 20 days out: BOTH 45-day banner AND 30-day Health warning fire
  const in20d = new Date(baseMs + 20 * dayMs);
  rt.setGithubRateLimitMock(() => ({
    getResponseCode: () => 200,
    getContentText: () => '{}',
    getAllHeaders: () => ({ 'github-authentication-token-expiration': in20d.toISOString().slice(0, 10) + ' 12:00:00 +0800' })
  }));
  rt.vm.triggerDailyDigest();
  assert.equal(rt.stats.urlFetchInsideLock, 0);
  const ws20 = rt.callPost({ op: 'admin.workspace', proxy_secret: 'test-admin-proxy-secret-v42', admin_id: 'pres' });
  assert.equal(ws20.data.github_token.state, 'expiring_soon');
  assert.equal(ws20.data.github_token.show_banner, true);
  assert.equal(ws20.data.open_alerts.some((a) => a.alert_key === 'github_token_expiry'), true);

  // 3) 401 -> urgent expired banner + critical Health alert
  rt.setGithubRateLimitMock(() => ({
    getResponseCode: () => 401,
    getContentText: () => '{"message":"Bad credentials"}',
    getAllHeaders: () => ({})
  }));
  rt.vm.probeGithubTokenExpiry_(rt.vm.createExecContext_({ nowMs: baseMs }));
  rt.vm.evaluateOperationalHealth_(rt.vm.createExecContext_({ nowMs: baseMs }));
  const ws401 = rt.callPost({ op: 'admin.workspace', proxy_secret: 'test-admin-proxy-secret-v42', admin_id: 'pres' });
  assert.equal(ws401.data.github_token.state, 'expired');
  assert.equal(ws401.data.github_token.show_banner, true);
  assert.equal(ws401.data.github_token.severity, 'critical');

  // 4) 200 without header -> missing_header warning banner
  rt.setGithubRateLimitMock(() => ({
    getResponseCode: () => 200,
    getContentText: () => '{}',
    getAllHeaders: () => ({})
  }));
  rt.vm.probeGithubTokenExpiry_(rt.vm.createExecContext_({ nowMs: baseMs }));
  const wsNoHdr = rt.callPost({ op: 'admin.workspace', proxy_secret: 'test-admin-proxy-secret-v42', admin_id: 'pres' });
  assert.equal(wsNoHdr.data.github_token.state, 'missing_header');
  assert.equal(wsNoHdr.data.github_token.show_banner, true);

  // 5) Rotated token returning 90 days out -> clears banner and Health warning on next daily probe
  const in90d = new Date(baseMs + 90 * dayMs);
  rt.setGithubRateLimitMock(() => ({
    getResponseCode: () => 200,
    getContentText: () => '{}',
    getAllHeaders: () => ({ 'github-authentication-token-expiration': in90d.toISOString().slice(0, 10) + ' 00:00:00 UTC' })
  }));
  rt.vm.probeGithubTokenExpiry_(rt.vm.createExecContext_({ nowMs: baseMs }));
  rt.vm.evaluateOperationalHealth_(rt.vm.createExecContext_({ nowMs: baseMs }));
  const ws90 = rt.callPost({ op: 'admin.workspace', proxy_secret: 'test-admin-proxy-secret-v42', admin_id: 'pres' });
  assert.equal(ws90.data.github_token.state, 'ok');
  assert.equal(ws90.data.github_token.show_banner, false);
  assert.equal(ws90.data.open_alerts.some((a) => a.alert_key === 'github_token_expiry'), false);
});

test('W2A Static Security & Revenue: zero inline scripts/styles, zero innerHTML, strict /admin CSP, and non-test revenue', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../web/admin/index.html'), 'utf8');
  const js = fs.readFileSync(path.resolve(__dirname, '../../web/admin/admin.js'), 'utf8');
  const headers = fs.readFileSync(path.resolve(__dirname, '../../web/_headers'), 'utf8');

  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/i, 'Zero inline <script> in /admin/index.html');
  assert.doesNotMatch(html, /<style\b/i, 'Zero inline <style> in /admin/index.html');
  assert.doesNotMatch(js, /\.innerHTML\s*=/i, 'Zero innerHTML in /admin/admin.js (textContent only per §5.6)');
  assert.match(headers, /\/admin\r?\n\s+Cache-Control:\s*no-store/);
  assert.match(headers, /frame-src 'self' blob:/);
  assert.match(headers, /\/api\/admin\/\*\r?\n\s+Cache-Control:\s*no-store/);

  // Verify revenue excludes is_test=true orders (v1.1 §4)
  const rt = setupW2aRuntime();
  const cat = rt.callGet('catalogue').data;
  const oReal = rt.callPost({
    op: 'order.create', request_id: 'req-rev-real', quoted_version: cat.version, quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }], name: 'Real', whatsapp: '012-1111111', email: 'real@example.com',
    slot_id: cat.slots[0].slot_id, consent_policy_version: cat.policy_version
  }).data.order;
  const oTest = rt.callPost({
    op: 'order.create', request_id: 'req-rev-test', quoted_version: cat.version, quoted_total_sen: 4500,
    lines: [{ sku_id: 'SG-TEE-M', qty: 1 }], name: 'Test', whatsapp: '012-2222222', email: 'test@example.com',
    slot_id: cat.slots[0].slot_id, consent_policy_version: cat.policy_version
  }).data.order;
  const ctx = rt.vm.createExecContext_();
  rt.vm.recordPayment_(ctx, { dest_id: 'D1', bank_reference: 'REF-REAL', amount_sen: 4500, allocations: [{ order_id: oReal.order_id, amount_sen: 4500 }] });
  rt.vm.recordPayment_(ctx, { dest_id: 'D1', bank_reference: 'REF-TEST', amount_sen: 4500, allocations: [{ order_id: oTest.order_id, amount_sen: 4500 }] });
  // Mark oTest as is_test = TRUE
  const oRows = rt.sheets.Orders._rawRows;
  const idIdx = oRows[0].indexOf('order_id');
  const testIdx = oRows[0].indexOf('is_test');
  for (let i = 1; i < oRows.length; i++) {
    if (oRows[i][idIdx] === oTest.order_id) oRows[i][testIdx] = true;
  }
  const ws = rt.callPost({ op: 'admin.workspace', proxy_secret: 'test-admin-proxy-secret-v42', admin_id: 'pres' });
  assert.equal(ws.ok, true);
  assert.equal(ws.data.revenue_sen, 4500, 'Revenue sums net_retained on non-is_test orders only');
});
