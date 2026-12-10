import {
  ALLOWED_RECEIPT_MIMES,
  base64ToBytes,
  errResponse,
  verifySession
} from '../../_lib/auth.js';
import { getFixture } from '../../_lib/fixtures.js';

function binaryReceiptResponse(bytes, mimeType, filename, download, extraHeaders = {}) {
  const dispType = download ? 'attachment' : 'inline';
  const safeName = filename.replace(/[^A-Za-z0-9._-]/g, '_');
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(bytes.byteLength),
      'Content-Disposition': `${dispType}; filename="${safeName}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      ...extraHeaders
    }
  });
}

export async function onRequestGet({ request, env }) {
  const sessRes = await verifySession(request, env);
  if (!sessRes.ok) return sessRes.response;

  const url = new URL(request.url);
  const fixtureKind = (url.searchParams.get('fixture') || '').trim();
  const fileId = (url.searchParams.get('file_id') || '').trim();
  const download = url.searchParams.get('download') === '1';

  if (fixtureKind) {
    const fix = getFixture(fixtureKind);
    if (!fix) {
      return errResponse('INVALID_INPUT', 'Unknown fixture type', 400);
    }
    if (!ALLOWED_RECEIPT_MIMES.has(fix.mime_type)) {
      return errResponse('UNSUPPORTED_MEDIA_TYPE', 'Disallowed receipt Content-Type', 415, {
        mime_type: fix.mime_type
      });
    }
    return binaryReceiptResponse(fix.bytes, fix.mime_type, fix.filename, download, {
      'X-W0-Raw-Bytes': String(fix.bytes.byteLength),
      'X-W0-Source': 'fixture'
    });
  }

  if (!fileId) {
    return errResponse('INVALID_INPUT', 'Provide fixture or file_id query parameter', 400);
  }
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
      op: 'w0.receiptFetch',
      proxy_secret: env.W0_PROXY_SECRET,
      admin_id: sessRes.session.sub,
      payload: { file_id: fileId }
    })
  });
  const rawJsonText = await gasRes.text();
  const gasMs = Date.now() - t0;
  const jsonBytes = new TextEncoder().encode(rawJsonText).byteLength;

  let parsed;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch (_) {
    return errResponse('UPSTREAM_NON_JSON', 'GAS returned non-JSON response', 502, {
      upstream_status: gasRes.status,
      json_bytes: jsonBytes,
      gas_ms: gasMs
    });
  }

  if (!parsed || !parsed.ok || !parsed.data) {
    return errResponse(
      parsed?.error?.code || 'UPSTREAM_ERROR',
      parsed?.error?.message || 'GAS failed to fetch receipt',
      400,
      { ...(parsed?.error?.detail || {}), json_bytes: jsonBytes, gas_ms: gasMs }
    );
  }

  const mimeType = String(parsed.data.mime_type || '').trim().toLowerCase();
  if (!ALLOWED_RECEIPT_MIMES.has(mimeType)) {
    return errResponse('UNSUPPORTED_MEDIA_TYPE', 'Disallowed receipt Content-Type', 415, {
      mime_type: mimeType,
      json_bytes: jsonBytes,
      gas_ms: gasMs
    });
  }

  const bytes = base64ToBytes(parsed.data.file_base64 || '');
  const ext = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/png' ? 'png' : 'pdf';
  return binaryReceiptResponse(bytes, mimeType, `receipt-${fileId}.${ext}`, download, {
    'X-W0-Raw-Bytes': String(bytes.byteLength),
    'X-W0-Json-Bytes': String(jsonBytes),
    'X-W0-Gas-Ms': String(gasMs),
    'X-W0-Source': 'gas'
  });
}
