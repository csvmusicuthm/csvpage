'use strict';

const fs = require('fs');
const path = require('path');

const BASE_URL = (process.env.W0_BASE_URL || 'https://csv-w0-test.pages.dev').replace(/\/$/, '');
const ALPHA_PASS = process.env.W0_ALPHA_PASS || '';
const BETA_PASS = process.env.W0_BETA_PASS || '';

if (!ALPHA_PASS || !BETA_PASS) {
  console.error('Missing W0_ALPHA_PASS or W0_BETA_PASS env vars');
  process.exit(1);
}

function extractCookie(setCookieHeader) {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT_FAILED: ' + msg);
}

async function main() {
  const results = {
    target: BASE_URL,
    executed_at: new Date().toISOString(),
    checks: {}
  };

  // 1. GET /admin headers & CSP check (W0.5)
  const adminRes = await fetch(`${BASE_URL}/admin`);
  const adminHtml = await adminRes.text();
  const csp = adminRes.headers.get('content-security-policy') || '';
  const hasInlineScript = /<script(?![^>]*\bsrc=)[^>]*>/i.test(adminHtml);
  const hasInlineStyle = /<style[\s>]/i.test(adminHtml) || /\bstyle\s*=/i.test(adminHtml);
  assert(adminRes.status === 200, `GET /admin expected 200, got ${adminRes.status}`);
  assert(csp.includes("default-src 'self'"), 'Missing default-src self');
  assert(csp.includes("img-src 'self' data: blob:"), 'Missing img-src blob:');
  assert(csp.includes("frame-src 'self' blob:"), 'Missing frame-src blob:');
  assert(!hasInlineScript && !hasInlineStyle, 'Inline script or style detected in /admin HTML');
  results.checks.admin_csp = {
    status: adminRes.status,
    csp,
    cache_control: adminRes.headers.get('cache-control'),
    referrer_policy: adminRes.headers.get('referrer-policy'),
    x_content_type_options: adminRes.headers.get('x-content-type-options'),
    inline_script: hasInlineScript,
    inline_style: hasInlineStyle
  };

  // 2. Unauthenticated /api/admin/me & /api/admin/receipt -> 401 JSON (no 302)
  const unauthMe = await fetch(`${BASE_URL}/api/admin/me`, { redirect: 'manual' });
  const unauthMeJson = await unauthMe.json();
  assert(unauthMe.status === 401 && unauthMeJson.ok === false, 'Unauthenticated /me must return 401 JSON');

  const forgedMe = await fetch(`${BASE_URL}/api/admin/me`, {
    headers: { Cookie: '__Host-csv_w0_sess=forged.invalid' },
    redirect: 'manual'
  });
  assert(forgedMe.status === 401, 'Forged cookie must return 401');

  const unauthReceipt = await fetch(`${BASE_URL}/api/admin/receipt?fixture=pdf`, { redirect: 'manual' });
  assert(unauthReceipt.status === 401, 'Unauthenticated receipt must return 401');

  results.checks.unauthenticated = {
    me_status: unauthMe.status,
    me_code: unauthMeJson?.error?.code,
    forged_status: forgedMe.status,
    receipt_status: unauthReceipt.status
  };

  // 3. Valid PBKDF2 login (admin_alpha) + cookie flags + CPU timing (W0.3)
  const tLogin0 = Date.now();
  const loginRes = await fetch(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ admin_id: 'admin_alpha', passcode: ALPHA_PASS })
  });
  const loginRttMs = Date.now() - tLogin0;
  const loginJson = await loginRes.json();
  const setCookie = loginRes.headers.get('set-cookie') || '';
  assert(loginRes.status === 200 && loginJson.ok === true, `Login failed: ${JSON.stringify(loginJson)}`);
  assert(/HttpOnly/i.test(setCookie) && /Secure/i.test(setCookie) && /SameSite=Strict/i.test(setCookie), 'Missing secure cookie flags');
  const alphaCookie = extractCookie(setCookie);
  const alphaCsrf = loginJson.data.csrf_token;
  results.checks.pbkdf2_login = {
    status: loginRes.status,
    iterations: loginJson.data.pbkdf2_iterations,
    verify_ms: loginJson.data.verify_ms,
    rtt_ms: loginRttMs,
    cookie_flags_verified: {
      httpOnly: /HttpOnly/i.test(setCookie),
      secure: /Secure/i.test(setCookie),
      sameSiteStrict: /SameSite=Strict/i.test(setCookie),
      hostPrefix: setCookie.startsWith('__Host-csv_w0_sess=')
    }
  };

  // 4. Strict Content-Type allowlist & headers on Function receipt endpoint (fixture mode)
  const fixResults = {};
  for (const kind of ['jpg', 'png', 'pdf', 'html']) {
    const r = await fetch(`${BASE_URL}/api/admin/receipt?fixture=${kind}`, {
      headers: { Cookie: alphaCookie },
      redirect: 'manual'
    });
    if (kind === 'html') {
      const errBody = await r.json();
      assert(r.status === 415 && errBody?.error?.code === 'UNSUPPORTED_MEDIA_TYPE', 'HTML fixture must be rejected 415');
      fixResults[kind] = { status: r.status, code: errBody.error.code };
    } else {
      const buf = new Uint8Array(await r.arrayBuffer());
      assert(r.status === 200, `Fixture ${kind} expected 200, got ${r.status}`);
      assert(r.headers.get('x-content-type-options') === 'nosniff', 'Missing nosniff');
      assert(r.headers.get('cache-control') === 'no-store', 'Missing no-store');
      fixResults[kind] = {
        status: r.status,
        content_type: r.headers.get('content-type'),
        x_content_type_options: r.headers.get('x-content-type-options'),
        cache_control: r.headers.get('cache-control'),
        content_disposition: r.headers.get('content-disposition'),
        bytes: buf.byteLength
      };
    }
  }
  const pdfDl = await fetch(`${BASE_URL}/api/admin/receipt?fixture=pdf&download=1`, {
    headers: { Cookie: alphaCookie }
  });
  assert(pdfDl.status === 200 && (pdfDl.headers.get('content-disposition') || '').startsWith('attachment;'), 'Download must set attachment');
  fixResults.pdf_download = {
    status: pdfDl.status,
    content_disposition: pdfDl.headers.get('content-disposition')
  };
  results.checks.receipt_fixtures = fixResults;

  // 5. CSRF checks on POST /api/admin/logout
  const csrfMissing = await fetch(`${BASE_URL}/api/admin/logout`, {
    method: 'POST',
    headers: { Cookie: alphaCookie, Origin: BASE_URL }
  });
  assert(csrfMissing.status === 403, 'Missing CSRF must return 403');

  const csrfWrong = await fetch(`${BASE_URL}/api/admin/logout`, {
    method: 'POST',
    headers: { Cookie: alphaCookie, Origin: BASE_URL, 'X-CSRF-Token': 'wrong-token' }
  });
  assert(csrfWrong.status === 403, 'Wrong CSRF must return 403');

  const csrfOriginBad = await fetch(`${BASE_URL}/api/admin/logout`, {
    method: 'POST',
    headers: { Cookie: alphaCookie, Origin: 'https://evil.example', 'X-CSRF-Token': alphaCsrf }
  });
  assert(csrfOriginBad.status === 403, 'Bad Origin must return 403');

  const logoutOk = await fetch(`${BASE_URL}/api/admin/logout`, {
    method: 'POST',
    headers: { Cookie: alphaCookie, Origin: BASE_URL, 'X-CSRF-Token': alphaCsrf }
  });
  assert(logoutOk.status === 200, 'Valid CSRF logout must return 200');
  results.checks.csrf = {
    missing_token_status: csrfMissing.status,
    wrong_token_status: csrfWrong.status,
    bad_origin_status: csrfOriginBad.status,
    valid_logout_status: logoutOk.status
  };

  // 6. Expired session fetch() behavior (no 302 redirect, returns 401 JSON SESSION_EXPIRED)
  const shortLogin = await fetch(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ admin_id: 'admin_alpha', passcode: ALPHA_PASS, ttl_sec: 2 })
  });
  const shortCookie = extractCookie(shortLogin.headers.get('set-cookie'));
  assert(shortLogin.status === 200 && shortCookie, 'Short TTL login must succeed');
  const immediateMe = await fetch(`${BASE_URL}/api/admin/me`, {
    headers: { Cookie: shortCookie },
    redirect: 'manual'
  });
  assert(immediateMe.status === 200, 'Immediate /me should be 200');
  await new Promise((r) => setTimeout(r, 3200));
  const expiredMe = await fetch(`${BASE_URL}/api/admin/me`, {
    headers: { Cookie: shortCookie },
    redirect: 'manual'
  });
  const expiredMeJson = await expiredMe.json();
  assert(expiredMe.status === 401 && expiredMeJson?.error?.code === 'SESSION_EXPIRED', 'Expired session must return 401 JSON SESSION_EXPIRED');
  results.checks.expired_session_fetch = {
    immediate_status: immediateMe.status,
    expired_status: expiredMe.status,
    expired_code: expiredMeJson.error.code,
    redirected: expiredMe.redirected
  };

  // 7. KV Per-account lockout (parallel + sequential) & unaffected sibling account on same IP
  const parallelAttempts = await Promise.all([1, 2, 3, 4].map(() =>
    fetch(`${BASE_URL}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin_id: 'admin_alpha', passcode: 'wrong-passcode' })
    }).then(async (r) => ({ status: r.status, body: await r.json() }))
  ));
  const seqAttempts = [];
  for (let i = 0; i < 4; i++) {
    const r = await fetch(`${BASE_URL}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin_id: 'admin_alpha', passcode: 'wrong-passcode' })
    });
    seqAttempts.push({
      status: r.status,
      retry_after: r.headers.get('retry-after'),
      code: (await r.json())?.error?.code
    });
  }
  const lockedObserved = parallelAttempts.some((x) => x.status === 429) || seqAttempts.some((x) => x.status === 429);
  assert(lockedObserved, 'Expected 429 ACCOUNT_LOCKED on admin_alpha after repeated failures');

  // Sibling account (admin_beta) from same IP must succeed immediately
  const betaLogin = await fetch(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ admin_id: 'admin_beta', passcode: BETA_PASS })
  });
  const betaJson = await betaLogin.json();
  assert(betaLogin.status === 200 && betaJson.ok === true, 'Sibling admin_beta on same IP must not be locked');
  results.checks.kv_lockout = {
    alpha_parallel_statuses: parallelAttempts.map((x) => x.status),
    alpha_sequential: seqAttempts,
    locked_observed: lockedObserved,
    beta_same_ip_status: betaLogin.status,
    beta_verify_ms: betaJson.data.verify_ms
  };

  const outDir = path.join(__dirname, '..', 'evidence');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'w0-pages-test-results.json');
  fs.writeFileSync(outPath, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  console.log('SAVED_REDACTED_RESULTS=' + outPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
