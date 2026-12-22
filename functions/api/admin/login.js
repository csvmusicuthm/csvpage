import {
  jsonResponse,
  errResponse,
  parseAdminUsers,
  verifyPasscodePbkdf2,
  dummyPbkdf2Work,
  createSessionCookie,
  checkAccountLockout,
  recordFailedLogin,
  clearLockoutIfPresent,
  DEFAULT_SESSION_TTL_SEC
} from '../../_lib/admin-auth.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env || !env.ADMIN_SESSION_SECRET) {
    return errResponse('CONFIG_ERROR', 'Admin auth not configured', 500);
  }
  const users = parseAdminUsers(env);
  if (!users) {
    return errResponse('CONFIG_ERROR', 'ADMIN_USERS_JSON not configured', 500);
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return errResponse('INVALID_INPUT', 'JSON body required', 400);
  }

  const adminId = String((body && body.admin_id) || '').trim();
  const passcode = String((body && body.passcode) || '');
  if (!adminId || !passcode) {
    return errResponse('INVALID_INPUT', 'admin_id and passcode required', 400);
  }

  const lock = await checkAccountLockout(env, adminId);
  if (lock.locked) {
    return errResponse(
      'ACCOUNT_LOCKED',
      `Too many failed sign-in attempts. Try again in ${lock.retry_after_sec}s.`,
      429,
      { retry_after_sec: lock.retry_after_sec },
      { 'Retry-After': String(lock.retry_after_sec) }
    );
  }

  const user = Object.prototype.hasOwnProperty.call(users, adminId) ? users[adminId] : null;
  if (!user || !user.salt_b64 || !user.hash_b64) {
    await dummyPbkdf2Work(passcode);
    await recordFailedLogin(env, adminId, lock.record);
    return errResponse('INVALID_CREDENTIALS', 'Invalid admin ID or passcode', 401);
  }

  const iterations = Math.min(100000, Math.max(10000, Number(user.iterations) || 100000));
  const ok = await verifyPasscodePbkdf2(passcode, user.salt_b64, user.hash_b64, iterations);
  if (!ok) {
    const rec = await recordFailedLogin(env, adminId, lock.record);
    const extra = rec.lock_sec > 0 ? { 'Retry-After': String(rec.lock_sec) } : {};
    return errResponse(
      'INVALID_CREDENTIALS',
      'Invalid admin ID or passcode',
      401,
      rec.lock_sec > 0 ? { retry_after_sec: rec.lock_sec } : {},
      extra
    );
  }

  await clearLockoutIfPresent(env, adminId, lock.record);
  const ttlSec = Number(env.ADMIN_SESSION_TTL_SEC) || DEFAULT_SESSION_TTL_SEC;
  const sess = await createSessionCookie(env, adminId, user.role || 'committee', ttlSec);
  return jsonResponse({
    ok: true,
    data: {
      admin_id: adminId,
      role: user.role || 'committee',
      csrf: sess.csrf,
      expires_at: sess.expires_at
    }
  }, 200, { 'Set-Cookie': sess.setCookie });
}
