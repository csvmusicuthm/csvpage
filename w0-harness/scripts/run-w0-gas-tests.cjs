'use strict';

/**
 * Automated live W0.2 (proxy_secret), W0.4 (Drive receipt fetch), and W0.6 (admin_command)
 * runner. Execute after pasting W0AdminTest.js into the test GAS project, setting Script
 * Properties, deploying a new version, and running w0SeedTestReceipts().
 *
 * Required env vars (never commit secrets):
 *   W0_BASE_URL       default https://csv-w0-test.pages.dev
 *   W0_ADMIN_ID       e.g. admin_beta
 *   W0_ADMIN_PASS     disposable test passcode
 *   W0_GAS_EXEC_URL   test GAS /exec URL
 *   W0_SKU_ID         test SKU ID from test Sheet Merch tab
 *   W0_MANIFEST_JSON  JSON string from w0SeedTestReceipts()
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BASE_URL = (process.env.W0_BASE_URL || 'https://csv-w0-test.pages.dev').replace(/\/$/, '');
const ADMIN_ID = process.env.W0_ADMIN_ID || 'admin_beta';
const ADMIN_PASS = process.env.W0_ADMIN_PASS || '';
const GAS_EXEC_URL = process.env.W0_GAS_EXEC_URL || '';
const SKU_ID = process.env.W0_SKU_ID || '';
const MANIFEST = process.env.W0_MANIFEST_JSON ? JSON.parse(process.env.W0_MANIFEST_JSON) : null;

if (!ADMIN_PASS || !GAS_EXEC_URL || !SKU_ID || !MANIFEST || !Array.isArray(MANIFEST.files)) {
  console.error('Missing required env vars: W0_ADMIN_PASS, W0_GAS_EXEC_URL, W0_SKU_ID, W0_MANIFEST_JSON');
  process.exit(1);
}

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT_FAILED: ' + msg);
}

async function main() {
  const results = {
    base_url: BASE_URL,
    executed_at: new Date().toISOString(),
    w0_2_proxy_secret: {},
    w0_4_receipt_fetch: [],
    w0_6_admin_command: {}
  };

  // W0.2: Direct GAS call without proxy_secret & with wrong proxy_secret
  const directMissing = await fetch(GAS_EXEC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ op: 'w0.ping', admin_id: ADMIN_ID, payload: {} })
  });
  const directMissingJson = await directMissing.json();
  assert(directMissing.status === 200 && directMissingJson?.error?.code === 'UNAUTHORIZED_PROXY', 'Direct missing secret must fail UNAUTHORIZED_PROXY');

  const directWrong = await fetch(GAS_EXEC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ op: 'w0.ping', proxy_secret: 'wrong-secret', admin_id: ADMIN_ID, payload: {} })
  });
  const directWrongJson = await directWrong.json();
  assert(directWrong.status === 200 && directWrongJson?.error?.code === 'UNAUTHORIZED_PROXY', 'Direct wrong secret must fail UNAUTHORIZED_PROXY');

  // Login to Pages Function
  const loginRes = await fetch(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ admin_id: ADMIN_ID, passcode: ADMIN_PASS })
  });
  const loginJson = await loginRes.json();
  assert(loginRes.status === 200 && loginJson.ok, 'Pages login failed');
  const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
  const csrf = loginJson.data.csrf_token;

  // Valid proxy ping via Pages Function
  const pingRes = await fetch(`${BASE_URL}/api/admin/ping-gas`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: BASE_URL, 'X-CSRF-Token': csrf }
  });
  const pingJson = await pingRes.json();
  assert(pingRes.status === 200 && pingJson.ok === true && pingJson.data.pong === true, `Proxy ping failed: ${JSON.stringify(pingJson)}`);
  results.w0_2_proxy_secret = {
    direct_missing_secret: { http_status: directMissing.status, code: directMissingJson.error.code },
    direct_wrong_secret: { http_status: directWrong.status, code: directWrongJson.error.code },
    proxy_ping: { http_status: pingRes.status, gas_ms: pingJson.gas_ms, max_upload_bytes: pingJson.data.max_upload_bytes }
  };

  // W0.4: Unauthenticated receipt fetch -> 401
  const firstFile = MANIFEST.files[0];
  const unauthFileRes = await fetch(`${BASE_URL}/api/admin/receipt?file_id=${encodeURIComponent(firstFile.file_id)}`);
  assert(unauthFileRes.status === 401, 'Unauthenticated Drive receipt fetch must return 401');

  // W0.4: Fetch all seeded files (1MB, 1.75MB, 2.5MB JPG/PNG/PDF + disallowed HTML)
  for (const item of MANIFEST.files) {
    const t0 = Date.now();
    const r = await fetch(`${BASE_URL}/api/admin/receipt?file_id=${encodeURIComponent(item.file_id)}`, {
      headers: { Cookie: cookie }
    });
    const totalMs = Date.now() - t0;
    if (item.mime_type === 'text/html') {
      const errJson = await r.json();
      assert(r.status === 415 && errJson?.error?.code === 'UNSUPPORTED_MEDIA_TYPE', `Expected 415 for text/html, got ${r.status}`);
      results.w0_4_receipt_fetch.push({
        label: item.label,
        expected_mime: item.mime_type,
        http_status: r.status,
        error_code: errJson.error.code,
        total_ms: totalMs
      });
    } else {
      const buf = new Uint8Array(await r.arrayBuffer());
      assert(r.status === 200, `Failed fetching ${item.label}: status=${r.status}`);
      assert(r.headers.get('content-type') === item.mime_type, `MIME mismatch for ${item.label}`);
      assert(r.headers.get('x-content-type-options') === 'nosniff', 'Missing nosniff');
      assert(r.headers.get('cache-control') === 'no-store', 'Missing no-store');
      assert(buf.byteLength === item.bytes, `Byte size mismatch for ${item.label}: got ${buf.byteLength}, expected ${item.bytes}`);
      results.w0_4_receipt_fetch.push({
        label: item.label,
        mime_type: r.headers.get('content-type'),
        raw_bytes: Number(r.headers.get('x-w0-raw-bytes') || buf.byteLength),
        base64_json_bytes: Number(r.headers.get('x-w0-json-bytes') || 0),
        gas_ms: Number(r.headers.get('x-w0-gas-ms') || 0),
        total_ms: totalMs,
        cache_control: r.headers.get('cache-control'),
        nosniff: r.headers.get('x-content-type-options') === 'nosniff'
      });
    }
  }

  // W0.6: admin_command tests (publish, adjust_stock + double-click + replay + hash mismatch, pause/resume)
  async function sendCmd(commandId, action, params) {
    const r = await fetch(`${BASE_URL}/api/admin/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: BASE_URL,
        'X-CSRF-Token': csrf
      },
      body: JSON.stringify({ command_id: commandId, action, params })
    });
    return { status: r.status, body: await r.json() };
  }

  const suffix = crypto.randomBytes(4).toString('hex');
  const pubId = `W0CMD-PUB-${suffix}`;
  const pubRes = await sendCmd(pubId, 'publish', {});
  assert(pubRes.status === 200 && pubRes.body.ok, `publish failed: ${JSON.stringify(pubRes)}`);

  const adjId = `W0CMD-ADJ-${suffix}`;
  // Double-click concurrency test (two simultaneous requests with same command_id & payload)
  const [adj1, adj2] = await Promise.all([
    sendCmd(adjId, 'adjust_stock', { sku_id: SKU_ID, delta: 1, reason: 'W0.6 test +1' }),
    sendCmd(adjId, 'adjust_stock', { sku_id: SKU_ID, delta: 1, reason: 'W0.6 test +1' })
  ]);
  assert(adj1.status === 200 && adj2.status === 200, 'Double-click adjust_stock failed');
  const replayedCount = [adj1.body.data.replayed, adj2.body.data.replayed].filter(Boolean).length;
  assert(replayedCount === 1, `Expected exactly 1 applied and 1 replayed on double-click, got ${replayedCount}`);

  // Replay with SAME command_id and DIFFERENT payload -> PAYLOAD_HASH_MISMATCH
  const mismatch = await sendCmd(adjId, 'adjust_stock', { sku_id: SKU_ID, delta: 5, reason: 'Tampered payload' });
  assert(mismatch.body?.error?.code === 'PAYLOAD_HASH_MISMATCH', `Expected PAYLOAD_HASH_MISMATCH, got ${JSON.stringify(mismatch)}`);

  // Compensate back -1 so test stock returns to baseline
  const compId = `W0CMD-COMP-${suffix}`;
  const compRes = await sendCmd(compId, 'adjust_stock', { sku_id: SKU_ID, delta: -1, reason: 'W0.6 compensate -1' });
  assert(compRes.status === 200 && compRes.body.ok, 'Compensating adjust_stock failed');

  // Pause and resume
  const pauseRes = await sendCmd(`W0CMD-PAUSE-${suffix}`, 'pause', { kind: 'manual_pause', reason: 'W0.6 pause check' });
  assert(pauseRes.status === 200 && pauseRes.body.ok, 'Pause failed');
  const resumeRes = await sendCmd(`W0CMD-RESUME-${suffix}`, 'resume', { kind: 'manual_pause', reason: 'W0.6 resume check' });
  assert(resumeRes.status === 200 && resumeRes.body.ok, 'Resume failed');

  results.w0_6_admin_command = {
    publish: { command_id: pubId, status: pubRes.body.data.status, admin_id: pubRes.body.data.admin_id },
    adjust_double_click: {
      command_id: adjId,
      replayed_flags: [adj1.body.data.replayed, adj2.body.data.replayed],
      statuses: [adj1.body.data.status, adj2.body.data.status]
    },
    payload_hash_mismatch: {
      command_id: adjId,
      http_status: mismatch.status,
      error_code: mismatch.body.error.code
    },
    compensate: { command_id: compId, status: compRes.body.data.status },
    pause: { status: pauseRes.body.data.status, live_pause_reasons: pauseRes.body.data.live_pause_reasons },
    resume: { status: resumeRes.body.data.status, live_pause_reasons: resumeRes.body.data.live_pause_reasons }
  };

  const outDir = path.join(__dirname, '..', 'evidence');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'w0-gas-test-results.json');
  fs.writeFileSync(outPath, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  console.log('SAVED_REDACTED_RESULTS=' + outPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
