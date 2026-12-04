(function (root) {
  'use strict';

  var Config = (typeof root !== 'undefined' && root.CSVStore && root.CSVStore.Config)
    ? root.CSVStore.Config
    : (typeof require === 'function' ? require('./config.js') : { TIMEOUTS: { MUTATION_MS: 65000, READ_MS: 20000 }, BUSY_RETRY_DELAY_MS: 1500 });

  var RECOVERY_STORAGE_KEY = 'csv_checkout_recovery_v1';
  var CATALOGUE_CACHE_KEY = 'csv_catalogue_cache_v1';
  var CATALOGUE_CACHE_MAX_AGE_MS = 24 * 3600 * 1000;
  var MAX_RECEIPT_BYTES = 2500000;

  function base64ByteLength(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    if (!clean) return 0;
    var padding = clean.slice(-2) === '==' ? 2 : (clean.slice(-1) === '=' ? 1 : 0);
    return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
  }

  function generateRequestId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      var b = new Uint8Array(16);
      crypto.getRandomValues(b);
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      var hex = Array.prototype.map.call(b, function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
      return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
    }
    return 'req-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  }

  function saveCheckoutRecovery(requestId, _unused, win) {
    var w = win || (typeof window !== 'undefined' ? window : null);
    if (!requestId || !w) return;
    try {
      if (w.history && typeof w.history.replaceState === 'function') {
        var base = (w.location && w.location.pathname) ? w.location.pathname : '/checkout';
        w.history.replaceState(null, '', base + '#r=' + encodeURIComponent(requestId));
      }
    } catch (_) { /* ignore history errors */ }
    try {
      if (w.localStorage) {
        w.localStorage.setItem(RECOVERY_STORAGE_KEY, JSON.stringify({
          request_id: String(requestId),
          saved_at: Date.now()
        }));
      }
    } catch (_) { /* ignore storage quota/disabled */ }
  }

  function loadCheckoutRecovery(win) {
    var w = win || (typeof window !== 'undefined' ? window : null);
    if (w && w.location && w.location.hash) {
      var params = new URLSearchParams(String(w.location.hash).replace(/^#/, ''));
      var r = params.get('r');
      if (r) return { request_id: r, meta: null };
    }
    try {
      if (w && w.localStorage) {
        var raw = w.localStorage.getItem(RECOVERY_STORAGE_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.request_id) return parsed;
        }
      }
    } catch (_) { /* ignore */ }
    return null;
  }

  function clearCheckoutRecovery(win) {
    var w = win || (typeof window !== 'undefined' ? window : null);
    try {
      if (w && w.localStorage) w.localStorage.removeItem(RECOVERY_STORAGE_KEY);
    } catch (_) { /* ignore */ }
  }

  function loadCachedCatalogue(win, apiUrl) {
    var w = win || (typeof window !== 'undefined' ? window : null);
    try {
      if (!w || !w.localStorage) return null;
      var raw = w.localStorage.getItem(CATALOGUE_CACHE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.data) return null;
      if (apiUrl && parsed.api_url !== apiUrl) return null;
      if (typeof parsed.saved_at === 'number' && (Date.now() - parsed.saved_at) > CATALOGUE_CACHE_MAX_AGE_MS) {
        return null;
      }
      var d = parsed.data;
      if (!Array.isArray(d.skus) || !d.shop) return null;
      return d;
    } catch (_) {
      return null;
    }
  }

  function saveCachedCatalogue(data, win, apiUrl) {
    var w = win || (typeof window !== 'undefined' ? window : null);
    try {
      if (!w || !w.localStorage || !data || !Array.isArray(data.skus)) return;
      var payload = {
        saved_at: Date.now(),
        data: data
      };
      if (apiUrl) payload.api_url = String(apiUrl);
      w.localStorage.setItem(CATALOGUE_CACHE_KEY, JSON.stringify(payload));
    } catch (_) { /* ignore storage quota/disabled */ }
  }

  function clearCachedCatalogue(win) {
    var w = win || (typeof window !== 'undefined' ? window : null);
    try {
      if (w && w.localStorage) w.localStorage.removeItem(CATALOGUE_CACHE_KEY);
    } catch (_) { /* ignore */ }
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function singleFetchJson(opts) {
    if (typeof Config.isValidExecUrl === 'function' && !Config.isValidExecUrl(opts.apiUrl)) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: 'Invalid API endpoint URL', detail: {} } };
    }
    var fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!fetchImpl) {
      return { ok: false, unknownOutcome: true, error: { code: 'OFFLINE', message: 'Fetch unavailable', detail: {} } };
    }

    var isGet = opts.method === 'GET';
    var timeoutMs = opts.timeoutMs || Config.TIMEOUTS.READ_MS;
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, timeoutMs) : null;

    var url = isGet ? (opts.apiUrl + '?op=' + encodeURIComponent(opts.op || 'catalogue')) : opts.apiUrl;
    var fetchOpts = {
      method: isGet ? 'GET' : 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer'
    };
    if (controller) fetchOpts.signal = controller.signal;
    if (!isGet) {
      fetchOpts.headers = { 'Content-Type': 'text/plain;charset=UTF-8' };
      fetchOpts.body = JSON.stringify(opts.body);
    }

    try {
      var res = await fetchImpl(url, fetchOpts);
      var text = await res.text();
      var parsed;
      try {
        parsed = JSON.parse(text);
      } catch (_) {
        return {
          ok: false,
          unknownOutcome: true,
          error: { code: 'NON_JSON', message: 'Non-JSON server response', detail: {} }
        };
      }
      if (!parsed || typeof parsed !== 'object' || typeof parsed.ok !== 'boolean') {
        return {
          ok: false,
          unknownOutcome: true,
          error: { code: 'NON_JSON', message: 'Unexpected response envelope', detail: {} }
        };
      }
      return parsed;
    } catch (err) {
      var isAbort = err && err.name === 'AbortError';
      return {
        ok: false,
        unknownOutcome: true,
        error: {
          code: isAbort ? 'TIMEOUT' : 'OFFLINE',
          message: isAbort ? 'Request timed out' : 'Network request failed',
          detail: {}
        }
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function requestJson(opts) {
    var first = await singleFetchJson(opts);
    if (!first.ok && first.error && first.error.code === 'BUSY' && opts.retryOnBusy !== false) {
      if (typeof opts.onBusyRetry === 'function') opts.onBusyRetry();
      await sleep(opts.busyDelayMs !== undefined ? opts.busyDelayMs : Config.BUSY_RETRY_DELAY_MS);
      return singleFetchJson(opts);
    }
    return first;
  }

  function fetchCatalogue(apiUrl, opts) {
    return requestJson(Object.assign({}, opts, {
      apiUrl: apiUrl,
      method: 'GET',
      op: 'catalogue',
      timeoutMs: Config.TIMEOUTS.READ_MS
    }));
  }

  function createOrder(apiUrl, payload, opts) {
    return requestJson(Object.assign({}, opts, {
      apiUrl: apiUrl,
      method: 'POST',
      body: Object.assign({ op: 'order.create' }, payload),
      timeoutMs: Config.TIMEOUTS.MUTATION_MS
    }));
  }

  function getOrder(apiUrl, orderId, token, opts) {
    return requestJson(Object.assign({}, opts, {
      apiUrl: apiUrl,
      method: 'POST',
      body: { op: 'order.get', order_id: orderId, token: token },
      timeoutMs: Config.TIMEOUTS.READ_MS
    }));
  }

  function uploadReceipt(apiUrl, payload, opts) {
    // Never blindly auto-retry unknown outcomes on receipt upload (FRONTEND_ADDENDUM.md §1.9)
    return requestJson(Object.assign({}, opts, {
      apiUrl: apiUrl,
      method: 'POST',
      body: Object.assign({ op: 'order.uploadReceipt' }, payload),
      timeoutMs: Config.TIMEOUTS.MUTATION_MS
    }));
  }

  function cancelOrder(apiUrl, orderId, token, opts) {
    return requestJson(Object.assign({}, opts, {
      apiUrl: apiUrl,
      method: 'POST',
      body: { op: 'order.cancel', order_id: orderId, token: token },
      timeoutMs: Config.TIMEOUTS.MUTATION_MS
    }));
  }

  function requestCancelOrder(apiUrl, orderId, token, opts) {
    return requestJson(Object.assign({}, opts, {
      apiUrl: apiUrl,
      method: 'POST',
      body: { op: 'order.requestCancel', order_id: orderId, token: token },
      timeoutMs: Config.TIMEOUTS.MUTATION_MS
    }));
  }

  function rescheduleOrder(apiUrl, orderId, token, slotId, opts) {
    return requestJson(Object.assign({}, opts, {
      apiUrl: apiUrl,
      method: 'POST',
      body: { op: 'order.reschedule', order_id: orderId, token: token, slot_id: slotId },
      timeoutMs: Config.TIMEOUTS.MUTATION_MS
    }));
  }

  function findOrder(apiUrl, contact, opts) {
    return requestJson(Object.assign({}, opts, {
      apiUrl: apiUrl,
      method: 'POST',
      body: { op: 'order.find', contact: contact },
      timeoutMs: Config.TIMEOUTS.READ_MS
    }));
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      if (typeof FileReader === 'undefined') {
        reject(new Error('FileReader unavailable'));
        return;
      }
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('Failed to read file')); };
      reader.readAsDataURL(file);
    });
  }

  function compressImageDataUrl(dataUrl, maxDim, maxBytes) {
    return new Promise(function (resolve) {
      if (typeof Image === 'undefined' || typeof document === 'undefined') {
        resolve(null);
        return;
      }
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth || img.width;
        var h = img.naturalHeight || img.height;
        if (!w || !h) { resolve(null); return; }
        var dimSteps = [maxDim, 900];
        var qualities = [0.72, 0.58];
        var canvas = document.createElement('canvas');
        var ctx2d = canvas.getContext('2d');
        if (!ctx2d) { resolve(null); return; }

        for (var d = 0; d < dimSteps.length; d++) {
          var targetMax = Math.min(maxDim, dimSteps[d]);
          var scale = Math.min(1, targetMax / Math.max(w, h));
          var tw = Math.max(1, Math.round(w * scale));
          var th = Math.max(1, Math.round(h * scale));
          canvas.width = tw;
          canvas.height = th;
          if (typeof ctx2d.fillRect === 'function') {
            ctx2d.fillStyle = '#ffffff';
            ctx2d.fillRect(0, 0, tw, th);
          }
          ctx2d.drawImage(img, 0, 0, tw, th);
          for (var i = 0; i < qualities.length; i++) {
            var out = canvas.toDataURL('image/jpeg', qualities[i]);
            var b64 = out.split(',')[1] || '';
            if (b64 && base64ByteLength(b64) <= maxBytes) {
              resolve({ mime_type: 'image/jpeg', file_base64: b64 });
              return;
            }
          }
        }
        resolve({ oversized: true });
      };
      img.onerror = function () { resolve(null); };
      img.src = dataUrl;
    });
  }

  async function prepareReceiptFile(file, opts) {
    if (!file) return { ok: false, code: 'FILE_REJECTED', reason: 'EMPTY_FILE' };
    var maxBytes = (opts && typeof opts.maxBytes === 'number' && opts.maxBytes > 0)
      ? opts.maxBytes
      : MAX_RECEIPT_BYTES;
    var mime = String(file.type || '').trim().toLowerCase();
    var name = String(file.name || '').trim().toLowerCase();
    if (mime === 'image/heic' || mime === 'image/heif' || /\.(heic|heif)$/.test(name)) {
      return { ok: false, code: 'FILE_REJECTED', reason: 'HEIC_UNSUPPORTED' };
    }
    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (!mime) {
      if (/\.jpe?g$/.test(name)) mime = 'image/jpeg';
      else if (/\.png$/.test(name)) mime = 'image/png';
      else if (/\.pdf$/.test(name)) mime = 'application/pdf';
    }
    if (['image/jpeg', 'image/png', 'application/pdf'].indexOf(mime) === -1) {
      return { ok: false, code: 'FILE_REJECTED', reason: 'UNSUPPORTED_MIME' };
    }
    if (mime === 'application/pdf' && typeof file.size === 'number' && file.size > maxBytes) {
      return { ok: false, code: 'FILE_REJECTED', reason: 'SIZE_EXCEEDED' };
    }

    var dataUrl;
    try {
      dataUrl = await readFileAsDataUrl(file);
    } catch (_) {
      return { ok: false, code: 'FILE_REJECTED', reason: 'READ_ERROR' };
    }
    var commaIdx = dataUrl.indexOf(',');
    var rawB64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
    if (!rawB64) return { ok: false, code: 'FILE_REJECTED', reason: 'EMPTY_FILE' };

    if (mime === 'application/pdf') {
      if (base64ByteLength(rawB64) > maxBytes) {
        return { ok: false, code: 'FILE_REJECTED', reason: 'SIZE_EXCEEDED' };
      }
      return { ok: true, mime_type: 'application/pdf', file_base64: rawB64 };
    }

    if (opts && typeof opts.onStage === 'function') {
      opts.onStage('compressing');
    }
    var compressed = await compressImageDataUrl(dataUrl, 1200, maxBytes);
    if (compressed && compressed.oversized) {
      return { ok: false, code: 'FILE_REJECTED', reason: 'SIZE_EXCEEDED' };
    }
    if (compressed && compressed.file_base64) {
      return { ok: true, mime_type: compressed.mime_type, file_base64: compressed.file_base64 };
    }
    if (base64ByteLength(rawB64) > maxBytes) {
      return { ok: false, code: 'FILE_REJECTED', reason: 'SIZE_EXCEEDED' };
    }
    return { ok: true, mime_type: mime, file_base64: rawB64 };
  }

  var api = {
    RECOVERY_STORAGE_KEY: RECOVERY_STORAGE_KEY,
    CATALOGUE_CACHE_KEY: CATALOGUE_CACHE_KEY,
    MAX_RECEIPT_BYTES: MAX_RECEIPT_BYTES,
    base64ByteLength: base64ByteLength,
    generateRequestId: generateRequestId,
    saveCheckoutRecovery: saveCheckoutRecovery,
    loadCheckoutRecovery: loadCheckoutRecovery,
    clearCheckoutRecovery: clearCheckoutRecovery,
    loadCachedCatalogue: loadCachedCatalogue,
    saveCachedCatalogue: saveCachedCatalogue,
    clearCachedCatalogue: clearCachedCatalogue,
    requestJson: requestJson,
    fetchCatalogue: fetchCatalogue,
    createOrder: createOrder,
    getOrder: getOrder,
    uploadReceipt: uploadReceipt,
    cancelOrder: cancelOrder,
    requestCancelOrder: requestCancelOrder,
    rescheduleOrder: rescheduleOrder,
    findOrder: findOrder,
    prepareReceiptFile: prepareReceiptFile
  };

  if (typeof root !== 'undefined') {
    root.CSVStore = root.CSVStore || {};
    root.CSVStore.Api = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
