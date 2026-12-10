import { jsonResponse, verifySession } from '../../_lib/auth.js';

export async function onRequestGet({ request, env }) {
  const sessRes = await verifySession(request, env);
  if (!sessRes.ok) return sessRes.response;

  return jsonResponse({
    ok: true,
    data: {
      admin_id: sessRes.session.sub,
      expires_at: new Date(sessRes.session.exp * 1000).toISOString(),
      csrf_token: sessRes.session.csrf
    }
  });
}
