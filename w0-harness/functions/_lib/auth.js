const SEC_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};

export const ALLOWED_RECEIPT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'application/pdf'
]);

const COOKIE_NAME = '__Host-csv_w0_sess';
const LOCKOUT_SCHEDULE_SEC = [0, 0, 10, 30, 60, 120];
const LOCKOUT_TTL_SEC = 900;

export function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SEC_HEADERS,
      ...extraHeaders
    }
  });
}

export function errResponse(code, message, status = 400, detail = {}, extraHeaders = {}) {
  return jsonResponse({
    ok: false,
    error: { code, message, detail }
  }, status, extraHeaders);
}

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function constantTimeEqualBytes(a, b) {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (i < a.length ? a[i] : 0) ^ (i < b.length ? b[i] : 0);
  }
  return diff === 0 && a.length > 0;
}

export function constantTimeEqualStrings(a, b) {
  const enc = new TextEncoder();
  return constantTimeEqualBytes(enc.encode(String(a || '')), enc.encode(String(b || '')));
}

export async function verifyPasscodePbkdf2(passcode, saltB64, expectedHashB64, iterations = 100000) {
  const t0 = Date.now();
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(passcode || '')),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const salt = base64ToBytes(saltB64);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256'
    },
    key,
    256
  );
  const derived = new Uint8Array(bits);
  const expected = base64ToBytes(expectedHashB64);
  const ok = constantTimeEqualBytes(derived, expected);
  return {
    ok,
    verify_ms: Date.now() - t0,
    iterations
  };
}

async function hmacSign(secret, dataStr) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(dataStr));
  return bytesToBase64Url(new Uint8Array(sig));
}

export async function createSessionCookie(env, adminId, ttlSec = 3600) {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + ttlSec;
  const csrfBytes = new Uint8Array(18);
  crypto.getRandomValues(csrfBytes);
  const csrf = bytesToBase64Url(csrfBytes);
  const payloadObj = { sub: adminId, iat: nowSec, exp: expSec, csrf };
  const payloadB64 = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payloadObj)));
  const sigB64 = await hmacSign(env.W0_SESSION_SECRET, payloadB64);
  const cookieVal = `${payloadB64}.${sigB64}`;
  const setCookie = `${COOKIE_NAME}=${cookieVal}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${ttlSec}`;
  return {
    setCookie,
    csrf,
    expires_at: new Date(expSec * 1000).toISOString()
  };
}

export function clearSessionCookieHeader() {
  return `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

function parseCookies(cookieHeader) {
  const map = {};
  if (!cookieHeader) return map;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    map[k] = v;
  }
  return map;
}

export async function verifySession(request, env) {
  if (!env.W0_SESSION_SECRET) {
    return { ok: false, response: errResponse('CONFIG_ERROR', 'Session secret not configured', 500) };
  }
  const cookies = parseCookies(request.headers.get('Cookie'));
  const raw = cookies[COOKIE_NAME];
  if (!raw) {
    return { ok: false, response: errResponse('UNAUTHORIZED', 'Authentication required', 401) };
  }
  const dot = raw.indexOf('.');
  if (dot <= 0) {
    return { ok: false, response: errResponse('UNAUTHORIZED', 'Invalid session token', 401) };
  }
  const payloadB64 = raw.slice(0, dot);
  const sigB64 = raw.slice(dot + 1);
  const expectedSig = await hmacSign(env.W0_SESSION_SECRET, payloadB64);
  if (!constantTimeEqualStrings(sigB64, expectedSig)) {
    return { ok: false, response: errResponse('UNAUTHORIZED', 'Invalid session signature', 401) };
  }
  let session;
  try {
    session = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64)));
  } catch (_) {
    return { ok: false, response: errResponse('UNAUTHORIZED', 'Malformed session payload', 401) };
  }
  if (!session || typeof session.sub !== 'string' || typeof session.exp !== 'number') {
    return { ok: false, response: errResponse('UNAUTHORIZED', 'Malformed session claims', 401) };
  }
  if (Date.now() >= session.exp * 1000) {
    return { ok: false, response: errResponse('SESSION_EXPIRED', 'Session has expired; sign in again', 401) };
  }
  return { ok: true, session };
}

export function verifyCsrf(request, session) {
  const origin = request.headers.get('Origin');
  if (origin) {
    const expectedOrigin = new URL(request.url).origin;
    if (origin !== expectedOrigin) {
      return { ok: false, response: errResponse('CSRF_FAILED', 'Origin mismatch', 403) };
    }
  }
  const supplied = request.headers.get('X-CSRF-Token') || '';
  if (!constantTimeEqualStrings(supplied, session.csrf || '')) {
    return { ok: false, response: errResponse('CSRF_FAILED', 'Invalid or missing CSRF token', 403) };
  }
  return { ok: true };
}

export async function checkAccountLockout(env, adminId) {
  if (!env.AUTH_KV || !adminId) return { locked: false, record: null };
  const raw = await env.AUTH_KV.get(`lockout:${adminId}`);
  if (!raw) return { locked: false, record: null };
  let rec;
  try { rec = JSON.parse(raw); } catch (_) { return { locked: false, record: null }; }
  const nowMs = Date.now();
  if (rec && typeof rec.locked_until_ms === 'number' && rec.locked_until_ms > nowMs) {
    const retryAfterSec = Math.max(1, Math.ceil((rec.locked_until_ms - nowMs) / 1000));
    return { locked: true, retry_after_sec: retryAfterSec, record: rec };
  }
  return { locked: false, record: rec };
}

export async function recordFailedLogin(env, adminId, existingRecord) {
  if (!env.AUTH_KV || !adminId) return { failures: 0, lock_sec: 0 };
  const failures = (existingRecord && typeof existingRecord.failures === 'number' ? existingRecord.failures : 0) + 1;
  const idx = Math.min(failures, LOCKOUT_SCHEDULE_SEC.length - 1);
  const lockSec = LOCKOUT_SCHEDULE_SEC[idx];
  const lockedUntilMs = lockSec > 0 ? Date.now() + lockSec * 1000 : 0;
  await env.AUTH_KV.put(
    `lockout:${adminId}`,
    JSON.stringify({ failures, locked_until_ms: lockedUntilMs, updated_at: new Date().toISOString() }),
    { expirationTtl: LOCKOUT_TTL_SEC }
  );
  return { failures, lock_sec: lockSec };
}

export async function clearLockoutIfPresent(env, adminId, existingRecord) {
  if (!env.AUTH_KV || !adminId || !existingRecord) return;
  await env.AUTH_KV.delete(`lockout:${adminId}`);
}
