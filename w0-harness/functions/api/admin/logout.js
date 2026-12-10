import {
  jsonResponse,
  verifySession,
  verifyCsrf,
  clearSessionCookieHeader
} from '../../_lib/auth.js';

export async function onRequestPost({ request, env }) {
  const sessRes = await verifySession(request, env);
  if (!sessRes.ok) return sessRes.response;

  const csrfRes = verifyCsrf(request, sessRes.session);
  if (!csrfRes.ok) return csrfRes.response;

  return jsonResponse(
    { ok: true, data: { logged_out: true } },
    200,
    { 'Set-Cookie': clearSessionCookieHeader() }
  );
}
