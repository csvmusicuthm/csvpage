/* Disposable P0-2 diagnostic only; Section 9. No architecture change. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let running = false, active = 'idle', violations = 0;
  const log = message => { $('image-log').textContent += '\n' + new Date().toISOString() + ' ' + message; };
  document.addEventListener('securitypolicyviolation', event => {
    violations += 1;
    // This isolated page rejects query/fragment credentials and accepts a file ID only.
    log('CSP ' + JSON.stringify({ test: active, directive: event.effectiveDirective,
      blockedURI: event.blockedURI, disposition: event.disposition,
      originalPolicy: event.originalPolicy, statusCode: event.statusCode }));
  });
  if (location.search || location.hash) {
    $('run-images').disabled = true;
    $('probe-status').textContent = 'Remove the query string and fragment before running this isolated image probe.';
    return;
  }
  $('run-images').addEventListener('click', async () => {
    if (running) return;
    const id = $('file-id').value.trim();
    if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) {
      $('probe-status').textContent = 'Enter only the public dummy Drive file ID, not a URL or credential.';
      return;
    }
    running = true; $('run-images').disabled = true; $('file-id').disabled = true;
    $('image-results').replaceChildren();
    log('BEGIN: plain img, no crossorigin; page-level no-referrer remains active.');
    violations = 0;
    const forms = [
      ['a', 'https://lh3.googleusercontent.com/d/' + id + '=w1000'],
      ['b', 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1000'],
      ['c', 'https://drive.google.com/uc?export=view&id=' + id]
    ];
    let loaded = 0;
    try {
      for (const [form, url] of forms) {
        for (const policy of [null, 'no-referrer']) {
          active = form + ' / ' + (policy === null ? 'attribute omitted' : 'no-referrer');
          const section = document.createElement('section');
          const label = document.createElement('h2'); label.textContent = active;
          const source = document.createElement('p'); source.textContent = url;
          const result = document.createElement('p'); result.textContent = 'Loading';
          const img = document.createElement('img');
          img.width = 200; img.alt = 'Disposable dummy image: ' + active;
          // Deliberately never set crossorigin, including an empty attribute.
          if (policy !== null) img.setAttribute('referrerpolicy', policy);
          section.append(label, source, img, result); $('image-results').append(section);
          $('probe-status').textContent = 'Running ' + active;
          log('START ' + active + ' ' + url);
          const outcome = await new Promise(resolve => {
            const timer = setTimeout(() => finish('TIMEOUT after 15000ms'), 15000);
            function finish(value) {
              clearTimeout(timer); img.onload = null; img.onerror = null; resolve(value);
            }
            img.onload = () => finish(img.naturalWidth > 0 ? 'LOAD' : 'ERROR: zero natural width');
            img.onerror = () => finish('ERROR event; consult DevTools for exact cause');
            img.src = url;
          });
          if (outcome === 'LOAD') loaded += 1;
          result.textContent = outcome + '; natural dimensions ' + img.naturalWidth + ' x ' + img.naturalHeight;
          log(active + ': ' + result.textContent + '; crossorigin absent=' + !img.hasAttribute('crossorigin'));
          if (outcome.startsWith('TIMEOUT')) img.removeAttribute('src');
        }
      }
      log('END: ' + loaded + '/6 loaded; observed CSP events=' + violations + '. Confirm DevTools console separately.');
      $('probe-status').textContent = loaded === 0
        ? '0/6 loaded. STOP image investigation and report exact DevTools errors. Phone gate remains unpassed.'
        : loaded + '/6 loaded. Record environment, signed-out verification, visible image and exact network evidence. Phone gate requires a real phone.';
    } finally {
      active = 'idle'; running = false; $('run-images').disabled = false; $('file-id').disabled = false;
    }
  });
})();
