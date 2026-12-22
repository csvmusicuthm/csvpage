import {
  errResponse,
  verifySession,
  callGasAdmin,
  base64ToBytes,
  ALLOWED_RECEIPT_MIMES
} from '../../_lib/admin-auth.js';

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf'
};

export async function onRequestGet(context) {
  const { request, env } = context;
  const auth = await verifySession(request, env);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const orderId = String(url.searchParams.get('order_id') || '').trim();
  const fileId = String(url.searchParams.get('file_id') || '').trim();
  const forceDownload = url.searchParams.get('download') === '1';

  if (!orderId || !fileId) {
    return errResponse('INVALID_INPUT', 'order_id and file_id query parameters required', 400);
  }

  const gasRes = await callGasAdmin(
    env,
    'admin.receipt',
    auth.session.sub,
    { order_id: orderId, file_id: fileId },
    context.fetchImpl || fetch
  );
  if (!gasRes || !gasRes.ok || !gasRes.data) {
    const code = (gasRes && gasRes.error && gasRes.error.code) || 'UPSTREAM_ERROR';
    const msg = (gasRes && gasRes.error && gasRes.error.message) || 'Failed to fetch receipt';
    const status = code === 'NOT_FOUND' ? 404 : (code === 'FILE_REJECTED' ? 415 : ((gasRes && gasRes.status) || 502));
    return errResponse(code, msg, status, (gasRes && gasRes.error && gasRes.error.detail) || {});
  }

  const mime = String(gasRes.data.mime_type || '').trim().toLowerCase();
  if (!ALLOWED_RECEIPT_MIMES.has(mime)) {
    return errResponse('UNSUPPORTED_MEDIA_TYPE', 'Disallowed receipt media type', 415, { mime_type: mime });
  }

  let bytes;
  try {
    bytes = base64ToBytes(String(gasRes.data.file_base64 || ''));
  } catch (_) {
    return errResponse('UPSTREAM_ERROR', 'Malformed base64 receipt payload', 502);
  }

  const ext = MIME_TO_EXT[mime] || 'bin';
  const safeName = `${orderId.replace(/[^A-Za-z0-9_-]/g, '')}-${fileId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12)}.${ext}`;
  const headers = {
    'Content-Type': mime,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  };
  if (forceDownload) {
    headers['Content-Disposition'] = `attachment; filename="${safeName}"`;
  } else {
    headers['Content-Disposition'] = `inline; filename="${safeName}"`;
  }
  return new Response(bytes, { status: 200, headers });
}
