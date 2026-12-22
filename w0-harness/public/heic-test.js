(function () {
  'use strict';

  var envInfoEl = document.getElementById('env-info');
  var cspCountEl = document.getElementById('csp-count');
  var resultsLogEl = document.getElementById('results-log');
  var previewImgEl = document.getElementById('preview-img');
  var previewPlaceholderEl = document.getElementById('preview-placeholder');
  var dropZoneEl = document.getElementById('drop-zone');
  var copyBtnEl = document.getElementById('btn-copy-json');

  var cspViolations = 0;
  var currentPreviewUrl = '';
  var history = [];

  document.addEventListener('securitypolicyviolation', function () {
    cspViolations += 1;
    cspCountEl.textContent = String(cspViolations);
  });

  envInfoEl.textContent = navigator.userAgent +
    ' | viewport=' + window.innerWidth + 'x' + window.innerHeight +
    ' | createImageBitmap=' + (typeof window.createImageBitmap === 'function');

  function detectMagic(bytes) {
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg (magic FF D8 FF)';
    }
    if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'image/png (magic 89 50 4E 47)';
    }
    if (bytes.length >= 12 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
      return 'image/webp (RIFF WEBP)';
    }
    if (bytes.length >= 12 &&
      bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      var brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
      return 'ISO-BMFF ftyp:' + brand;
    }
    return 'unknown';
  }

  function testCreateImageBitmap(file) {
    if (typeof window.createImageBitmap !== 'function') {
      return Promise.resolve({ ok: false, error: 'createImageBitmap not supported' });
    }
    var t0 = performance.now();
    return window.createImageBitmap(file).then(function (bmp) {
      var res = {
        ok: true,
        width: bmp.width,
        height: bmp.height,
        ms: Math.round(performance.now() - t0)
      };
      if (typeof bmp.close === 'function') bmp.close();
      return res;
    }).catch(function (err) {
      return {
        ok: false,
        ms: Math.round(performance.now() - t0),
        error: err && err.message ? err.message : String(err)
      };
    });
  }

  function testImgDecode(file) {
    return new Promise(function (resolve) {
      var t0 = performance.now();
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var res = {
          ok: true,
          width: img.naturalWidth,
          height: img.naturalHeight,
          ms: Math.round(performance.now() - t0)
        };
        resolve({ result: res, img: img, url: url });
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        resolve({
          result: {
            ok: false,
            ms: Math.round(performance.now() - t0),
            error: 'HTMLImageElement onerror'
          },
          img: null,
          url: ''
        });
      };
      img.src = url;
    });
  }

  function testCanvasReencode(img) {
    return new Promise(function (resolve) {
      if (!img || !img.naturalWidth || !img.naturalHeight) {
        resolve({ ok: false, error: 'No decoded image available for canvas re-encode' });
        return;
      }
      var t0 = performance.now();
      var maxWidth = 1600;
      var scale = img.naturalWidth > maxWidth ? (maxWidth / img.naturalWidth) : 1;
      var outW = Math.max(1, Math.round(img.naturalWidth * scale));
      var outH = Math.max(1, Math.round(img.naturalHeight * scale));
      var canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      var ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ ok: false, error: '2D canvas context unavailable' });
        return;
      }
      ctx.drawImage(img, 0, 0, outW, outH);
      canvas.toBlob(function (blob) {
        if (!blob) {
          resolve({
            ok: false,
            ms: Math.round(performance.now() - t0),
            error: 'canvas.toBlob returned null'
          });
          return;
        }
        resolve({
          ok: true,
          out_mime: blob.type,
          out_bytes: blob.size,
          out_width: outW,
          out_height: outH,
          ms: Math.round(performance.now() - t0),
          blob: blob
        });
      }, 'image/jpeg', 0.85);
    });
  }

  function clearPreview() {
    if (currentPreviewUrl) {
      URL.revokeObjectURL(currentPreviewUrl);
      currentPreviewUrl = '';
    }
    previewImgEl.removeAttribute('src');
    previewImgEl.classList.add('hidden');
    previewPlaceholderEl.classList.remove('hidden');
  }

  async function inspectFile(file, sourceLabel) {
    if (!file) return;
    clearPreview();
    resultsLogEl.textContent = 'Testing ' + file.name + ' (' + sourceLabel + ')...';

    var headerBuf = await file.slice(0, 16).arrayBuffer();
    var magic = detectMagic(new Uint8Array(headerBuf));
    var bitmapRes = await testCreateImageBitmap(file);
    var imgOutcome = await testImgDecode(file);
    var canvasRes = await testCanvasReencode(imgOutcome.img);

    if (imgOutcome.url) {
      URL.revokeObjectURL(imgOutcome.url);
    }

    if (canvasRes.ok && canvasRes.blob) {
      currentPreviewUrl = URL.createObjectURL(canvasRes.blob);
      previewImgEl.src = currentPreviewUrl;
      previewImgEl.classList.remove('hidden');
      previewPlaceholderEl.classList.add('hidden');
      delete canvasRes.blob;
    }

    var record = {
      tested_at: new Date().toISOString(),
      source_input: sourceLabel,
      file_name: file.name,
      detected_mime: file.type || '(empty)',
      magic_header: magic,
      input_bytes: file.size,
      create_image_bitmap: bitmapRes,
      img_element: imgOutcome.result,
      canvas_jpeg_reencode: canvasRes,
      csp_violations: cspViolations
    };

    history.unshift(record);
    resultsLogEl.textContent = JSON.stringify({
      user_agent: navigator.userAgent,
      tests: history
    }, null, 2);
  }

  document.getElementById('input-accept').addEventListener('change', function (ev) {
    inspectFile(ev.target.files && ev.target.files[0], 'input[accept=jpg,png,webp]');
  });

  document.getElementById('input-raw').addEventListener('change', function (ev) {
    inspectFile(ev.target.files && ev.target.files[0], 'input[unfiltered]');
  });

  document.getElementById('input-heic').addEventListener('change', function (ev) {
    inspectFile(ev.target.files && ev.target.files[0], 'input[accept=.heic,.heif]');
  });

  dropZoneEl.addEventListener('dragover', function (ev) {
    ev.preventDefault();
    dropZoneEl.classList.add('is-dragover');
  });

  dropZoneEl.addEventListener('dragleave', function () {
    dropZoneEl.classList.remove('is-dragover');
  });

  dropZoneEl.addEventListener('drop', function (ev) {
    ev.preventDefault();
    dropZoneEl.classList.remove('is-dragover');
    var file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    inspectFile(file, 'drag-and-drop');
  });

  copyBtnEl.addEventListener('click', function () {
    var text = resultsLogEl.textContent || '';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        copyBtnEl.textContent = 'Copied!';
        setTimeout(function () { copyBtnEl.textContent = 'Copy JSON Results'; }, 1500);
      }).catch(function () {
        copyBtnEl.textContent = 'Copy Failed — Select Log Manually';
      });
    }
  });
})();
