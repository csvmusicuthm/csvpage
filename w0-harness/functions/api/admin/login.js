import {
  jsonResponse,
  errResponse,
  verifyPasscodePbkdf2,
  createSessionCookie,
  checkAccountLockout,
  recordFailedLogin,
  clearLockoutIfPresent
} from '../../_lib/auth.js';

const DUMMY_SALT_B64 = 'AAAAAAAAAAAAAAAAAAAAAA==';
const DUMMY_HASH_B64 = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return errResponse('INVALID_INPUT', 'Malformed JSON body', 400);
  }

  const adminId = typeof body?.admin_id === 'string' ? body.admin_id.trim() : '';
  const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
  if (!adminId || !passcode) {
    return errResponse('INVALID_INPUT', 'admin_id and passcode are required', 400);
  }

  const lockState = await checkAccountLockout(env, adminId);
  if (lockState.locked) {
    return errResponse(
      'ACCOUNT_LOCKED',
      'Too many failed attempts; try again later',
      429,
      { retry_after_sec: lockState.retry_after_sec },
      { 'Retry-After': String(lockState.retry_after_sec) }
    );
  }

  let usersMap = {};
  try {
    usersMap = JSON.parse(env.W0_ADMIN_USERS_JSON || '{}');
  } catch (_) {
    return errResponse('CONFIG_ERROR', 'Invalid admin users config', 500);
  }

  const user = Object.prototype.hasOwnProperty.call(usersMap, adminId) ? usersMap[adminId] : null;
  const saltB64 = user ? user.salt_b64 : DUMMY_SALT_B64;
  const hashB64 = user ? user.hash_b64 : DUMMY_HASH_B64;
  const iterations = user && Number.isInteger(user.iterations) ? user.iterations : 100000;

  const check = await verifyPasscodePbkdf2(passcode, saltB64, hashB64, iterations);
  if (!user || !check.ok) {
    const rec = await recordFailedLogin(env, adminId, lockState.record);
    return errResponse('INVALID_CREDENTIALS', 'Invalid admin_id or passcode', 401, {
      verify_ms: check.verify_ms,
      failures: rec.failures,
      lock_sec: rec.lock_sec
    });
  }

  await clearLockoutIfPresent(env, adminId, lockState.record);

  let ttlSec = 3600;
  if (Number.isInteger(body?.ttl_sec) && body.ttl_sec >= 2 && body.ttl_sec <= 3600) {
    ttlSec = body.ttl_sec;
  }

  const sess = await createSessionCookie(env, adminId, ttlSec);
  return jsonResponse(
    {
      ok: true,
      data: {
        admin_id: adminId,
        csrf_token: sess.csrf,
        expires_at: sess.expires_at,
        pbkdf2_iterations: check.iterations,
        verify_ms: check.verify_ms
      }
    },
    200,
    { 'Set-Cookie': sess.setCookie }
  );
}
