import { jsonResponse, verifySession } from '../../_lib/admin-auth.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const auth = await verifySession(request, env);
  if (!auth.ok) return auth.response;

  return jsonResponse({
    ok: true,
    data: {
      admin_id: auth.session.sub,
      role: auth.session.role || 'committee',
      csrf: auth.session.csrf,
      expires_at: new Date(auth.session.exp * 1000).toISOString()
    }
  });
}
