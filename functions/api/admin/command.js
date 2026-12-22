import {
  jsonResponse,
  errResponse,
  verifySession,
  verifyCsrf,
  callGasAdmin
} from '../../_lib/admin-auth.js';

const W2A_ALLOWED_ACTIONS = new Set(['publish']);

export async function onRequestPost(context) {
  const { request, env } = context;
  const auth = await verifySession(request, env);
  if (!auth.ok) return auth.response;
  const csrf = verifyCsrf(request, auth.session);
  if (!csrf.ok) return csrf.response;

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return errResponse('INVALID_INPUT', 'JSON body required', 400);
  }

  const commandId = String((body && body.command_id) || '').trim();
  const action = String((body && body.action) || '').trim();
  const params = (body && body.params && typeof body.params === 'object' && !Array.isArray(body.params))
    ? body.params
    : {};

  if (!commandId || !W2A_ALLOWED_ACTIONS.has(action)) {
    return errResponse('INVALID_INPUT', 'Valid command_id and allowed action required', 400, {
      allowed_actions: Array.from(W2A_ALLOWED_ACTIONS)
    });
  }

  const gasRes = await callGasAdmin(
    env,
    'admin.command',
    auth.session.sub,
    { command_id: commandId, action, params },
    context.fetchImpl || fetch
  );
  if (!gasRes || !gasRes.ok) {
    const code = (gasRes && gasRes.error && gasRes.error.code) || 'UPSTREAM_ERROR';
    const msg = (gasRes && gasRes.error && gasRes.error.message) || 'Command failed';
    const status = code === 'PAYLOAD_HASH_MISMATCH' ? 409 : (code === 'INVALID_INPUT' ? 400 : ((gasRes && gasRes.status) || 502));
    return errResponse(code, msg, status, (gasRes && gasRes.error && gasRes.error.detail) || {});
  }
  return jsonResponse({ ok: true, data: gasRes.data });
}
