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

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return errResponse('INVALID_INPUT', 'Malformed JSON body', 400);
  }

  const gasPayload = {
    op: 'w0.uploadBench',
    proxy_secret: env.W0_PROXY_SECRET,
    admin_id: sessRes.session.sub,
    payload: {
      command_id: body?.command_id,
      mime_type: body?.mime_type,
      raw_bytes: body?.raw_bytes,
      sha256: body?.sha256,
      file_base64: body?.file_base64,
      write_drive: body?.write_drive !== false
    }
  };

  const gasBody = JSON.stringify(gasPayload);
  const wireJsonBytes = new TextEncoder().encode(gasBody).byteLength;

  const t0 = Date.now();
  let gasRes;
  let rawText = '';
  try {
    gasRes = await fetch(env.W0_GAS_EXEC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: gasBody
    });
    rawText = await gasRes.text();
  } catch (err) {
    return errResponse('UPSTREAM_FETCH_ERROR', 'Failed to reach GAS endpoint', 502, {
      message: err && err.message ? err.message : String(err),
      wire_json_bytes: wireJsonBytes,
      proxy_ms: Date.now() - t0
    });
  }

  const proxyMs = Date.now() - t0;
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (_) {
    return errResponse('UPSTREAM_NON_JSON', 'GAS returned non-JSON response', 502, {
      upstream_status: gasRes.status,
      wire_json_bytes: wireJsonBytes,
      proxy_ms: proxyMs,
      snippet: rawText.slice(0, 300)
    });
  }

  return jsonResponse({
    ok: Boolean(parsed && parsed.ok),
    upstream_status: gasRes.status,
    wire_json_bytes: wireJsonBytes,
    proxy_ms: proxyMs,
    ...(parsed && parsed.ok ? { data: parsed.data } : { error: parsed ? parsed.error : { code: 'INTERNAL' } })
  }, parsed && parsed.ok ? 200 : 400);
}
