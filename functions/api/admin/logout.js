import {
  jsonResponse,
  verifySession,
  verifyCsrf,
  clearSessionCookieHeader
} from '../../_lib/admin-auth.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  const auth = await verifySession(request, env);
  if (!auth.ok) return auth.response;
  const csrf = verifyCsrf(request, auth.session);
  if (!csrf.ok) return csrf.response;

  return jsonResponse(
    { ok: true, data: { signed_out: true } },
    200,
    { 'Set-Cookie': clearSessionCookieHeader() }
  );
}
