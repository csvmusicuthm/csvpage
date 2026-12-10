import {
  jsonResponse,
  errResponse,
  verifySession,
  verifyCsrf
} from '../../_lib/auth.js';

export async function onRequestPost({ request, env }) {
  const sessRes = await verifySession(request, env);
  if (!sessRes.ok) return sessRes.response;

  const csrfRes = verifyCsrf(request, sessRes.session);
  if (!csrfRes.ok) return csrfRes.response;

  if (!env.W0_GAS_EXEC_URL) {
    return errResponse('GAS_NOT_CONFIGURED', 'W0_GAS_EXEC_URL is not configured yet', 503);
  }
  if (!env.W0_PROXY_SECRET) {
    return errResponse('CONFIG_ERROR', 'W0_PROXY_SECRET is not configured', 500);
  }

  const t0 = Date.now();
  const gasRes = await fetch(env.W0_GAS_EXEC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      op: 'w0.ping',
      proxy_secret: env.W0_PROXY_SECRET,
      admin_id: sessRes.session.sub,
      payload: {}
    })
  });
  const text = await gasRes.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (_) {
    return errResponse('UPSTREAM_NON_JSON', 'GAS returned non-JSON response', 502, {
      upstream_status: gasRes.status,
      elapsed_ms: Date.now() - t0
    });
  }
  return jsonResponse({
    ok: Boolean(parsed && parsed.ok),
    gas_ms: Date.now() - t0,
    ...(parsed && parsed.ok ? { data: parsed.data } : { error: parsed ? parsed.error : { code: 'INTERNAL' } })
  }, parsed && parsed.ok ? 200 : 502);
}
