import { jsonResponse, errResponse, verifySession, callGasAdmin } from '../../_lib/admin-auth.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const auth = await verifySession(request, env);
  if (!auth.ok) return auth.response;

  const gasRes = await callGasAdmin(env, 'admin.workspace', auth.session.sub, {}, context.fetchImpl || fetch);
  if (!gasRes || !gasRes.ok) {
    const code = (gasRes && gasRes.error && gasRes.error.code) || 'UPSTREAM_ERROR';
    const msg = (gasRes && gasRes.error && gasRes.error.message) || 'Failed to load workspace';
    const status = (gasRes && gasRes.status) || 502;
    return errResponse(code, msg, status, (gasRes && gasRes.error && gasRes.error.detail) || {});
  }
  return jsonResponse({ ok: true, data: gasRes.data });
}
