(function () {
  'use strict';

  var csrfToken = '';
  var currentBlobUrl = '';
  var currentBlobMime = '';
  var cspViolations = [];

  var sessionStatusEl = document.getElementById('session-status');
  var sessionDetailEl = document.getElementById('session-detail');
  var authLogEl = document.getElementById('auth-log');
  var receiptMetaEl = document.getElementById('receipt-meta');
  var receiptImgEl = document.getElementById('receipt-img');
  var imgPlaceholderEl = document.getElementById('img-placeholder');
  var receiptIframeEl = document.getElementById('receipt-iframe');
  var iframePlaceholderEl = document.getElementById('iframe-placeholder');
  var objectHostEl = document.getElementById('object-host');
  var cspCountEl = document.getElementById('csp-count');
  var cspLogEl = document.getElementById('csp-log');
  var driveFileIdEl = document.getElementById('drive-file-id');
  var linkDirectTabEl = document.getElementById('link-direct-tab');
  var linkDownloadEl = document.getElementById('link-download');

  document.addEventListener('securitypolicyviolation', function (ev) {
    cspViolations.push({
      directive: ev.violatedDirective,
      effectiveDirective: ev.effectiveDirective,
      blockedURI: ev.blockedURI,
      disposition: ev.disposition
    });
    cspCountEl.textContent = String(cspViolations.length);
    cspLogEl.textContent = JSON.stringify(cspViolations, null, 2);
  });

  function setAuthLog(obj) {
    authLogEl.textContent = typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2);
  }

  function clearMedia() {
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl);
      currentBlobUrl = '';
      currentBlobMime = '';
    }
    receiptImgEl.removeAttribute('src');
    receiptImgEl.classList.add('hidden');
    imgPlaceholderEl.classList.remove('hidden');

    receiptIframeEl.removeAttribute('src');
    receiptIframeEl.classList.add('hidden');
    iframePlaceholderEl.classList.remove('hidden');

    while (objectHostEl.firstChild) {
      objectHostEl.removeChild(objectHostEl.firstChild);
    }
    var p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'No PDF loaded.';
    objectHostEl.appendChild(p);
  }

  async function checkSession() {
    try {
      var res = await fetch('/api/admin/me', {
        method: 'GET',
        credentials: 'same-origin',
        redirect: 'manual'
      });
      var text = await res.text();
      var body = null;
      try { body = JSON.parse(text); } catch (_) { body = text; }
      if (res.ok && body && body.ok) {
        sessionStatusEl.textContent = 'Authenticated';
        sessionDetailEl.textContent = 'admin_id=' + body.data.admin_id + ' exp=' + body.data.expires_at;
        csrfToken = body.data.csrf_token || csrfToken;
      } else {
        sessionStatusEl.textContent = 'Unauthenticated (' + res.status + ')';
        sessionDetailEl.textContent = '';
      }
      return { status: res.status, type: res.type, redirected: res.redirected, body: body };
    } catch (err) {
      sessionStatusEl.textContent = 'Error';
      return { error: String(err) };
    }
  }

  document.getElementById('login-form').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var adminId = document.getElementById('admin-id').value.trim();
    var passcode = document.getElementById('passcode').value;
    var res = await fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin_id: adminId, passcode: passcode })
    });
    var body = await res.json().catch(function () { return { ok: false }; });
    if (res.ok && body.ok && body.data) {
      csrfToken = body.data.csrf_token || '';
    }
    setAuthLog({ http_status: res.status, response: body });
    await checkSession();
  });

  document.getElementById('btn-logout').addEventListener('click', async function () {
    var res = await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-CSRF-Token': csrfToken }
    });
    var body = await res.json().catch(function () { return { ok: false }; });
    if (res.ok && body.ok) csrfToken = '';
    setAuthLog({ http_status: res.status, response: body });
    await checkSession();
  });

  document.getElementById('btn-me').addEventListener('click', async function () {
    var info = await checkSession();
    setAuthLog(info);
  });

  document.getElementById('btn-expired-test').addEventListener('click', async function () {
    var adminId = document.getElementById('admin-id').value.trim();
    var passcode = document.getElementById('passcode').value;
    if (!passcode) {
      setAuthLog('Enter passcode first so the harness can issue a 2-second test session.');
      return;
    }
    setAuthLog('Issuing 2-second test session...');
    var loginRes = await fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin_id: adminId, passcode: passcode, ttl_sec: 2 })
    });
    var loginBody = await loginRes.json().catch(function () { return { ok: false }; });
    if (!loginRes.ok || !loginBody.ok) {
      setAuthLog({ step: 'short_login_failed', http_status: loginRes.status, response: loginBody });
      return;
    }
    setAuthLog('Waiting 3.2 seconds for session expiry...');
    await new Promise(function (r) { setTimeout(r, 3200); });
    var expiredCheck = await checkSession();
    setAuthLog({ step: 'expired_fetch_result', result: expiredCheck });
  });

  async function loadReceipt(queryStr) {
    clearMedia();
    linkDirectTabEl.href = '/api/admin/receipt?' + queryStr;
    linkDownloadEl.href = '/api/admin/receipt?' + queryStr + '&download=1';

    var res = await fetch('/api/admin/receipt?' + queryStr, {
      method: 'GET',
      credentials: 'same-origin',
      redirect: 'manual'
    });
    var ct = res.headers.get('content-type') || '';
    var info = {
      http_status: res.status,
      content_type: ct,
      cache_control: res.headers.get('cache-control'),
      x_content_type_options: res.headers.get('x-content-type-options'),
      content_disposition: res.headers.get('content-disposition'),
      x_w0_raw_bytes: res.headers.get('x-w0-raw-bytes'),
      x_w0_json_bytes: res.headers.get('x-w0-json-bytes'),
      x_w0_gas_ms: res.headers.get('x-w0-gas-ms')
    };

    if (!res.ok) {
      var errText = await res.text();
      info.body = errText;
      receiptMetaEl.textContent = JSON.stringify(info, null, 2);
      return;
    }

    var blob = await res.blob();
    info.blob_size = blob.size;
    info.blob_type = blob.type;
    receiptMetaEl.textContent = JSON.stringify(info, null, 2);

    currentBlobMime = ct;
    currentBlobUrl = URL.createObjectURL(blob);

    if (ct === 'image/jpeg' || ct === 'image/png') {
      receiptImgEl.src = currentBlobUrl;
      receiptImgEl.classList.remove('hidden');
      imgPlaceholderEl.classList.add('hidden');
    } else if (ct === 'application/pdf') {
      receiptIframeEl.src = currentBlobUrl;
      receiptIframeEl.classList.remove('hidden');
      iframePlaceholderEl.classList.add('hidden');

      while (objectHostEl.firstChild) {
        objectHostEl.removeChild(objectHostEl.firstChild);
      }
      var obj = document.createElement('object');
      obj.type = 'application/pdf';
      obj.data = currentBlobUrl;
      obj.className = 'pdf-frame';
      var fallback = document.createElement('p');
      fallback.className = 'muted';
      fallback.textContent = 'Browser did not render inline <object> PDF.';
      obj.appendChild(fallback);
      objectHostEl.appendChild(obj);
    }
  }

  var fixtureBtns = document.querySelectorAll('button[data-fixture]');
  for (var i = 0; i < fixtureBtns.length; i++) {
    fixtureBtns[i].addEventListener('click', function (ev) {
      var kind = ev.currentTarget.getAttribute('data-fixture');
      loadReceipt('fixture=' + encodeURIComponent(kind));
    });
  }

  document.getElementById('btn-load-drive').addEventListener('click', function () {
    var fid = driveFileIdEl.value.trim();
    if (!fid) {
      receiptMetaEl.textContent = 'Enter a Drive file_id first.';
      return;
    }
    loadReceipt('file_id=' + encodeURIComponent(fid));
  });

  document.getElementById('btn-open-blob-tab').addEventListener('click', function () {
    if (!currentBlobUrl) {
      receiptMetaEl.textContent = 'Load a receipt first.';
      return;
    }
    window.open(currentBlobUrl, '_blank', 'noopener');
  });

  checkSession();
})();
