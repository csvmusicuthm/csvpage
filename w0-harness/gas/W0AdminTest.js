/**
 * @fileoverview W0 Feasibility Test Harness for Google Apps Script (test project ONLY).
 * Paste into the test Apps Script project alongside v4 files and wire w0.* ops in Router.js.
 * Zero production edits. Follows Apps Script V8 flat global namespace.
 */

var W0_ALLOWED_ACTIONS_ = ['publish', 'adjust_stock', 'pause', 'resume'];

function w0GetScriptProp_(key) {
  return String(PropertiesService.getScriptProperties().getProperty(key) || '').trim();
}

function w0VerifyProxySecret_(body) {
  var expected = w0GetScriptProp_('W0_PROXY_SECRET');
  var supplied = body && typeof body.proxy_secret === 'string' ? body.proxy_secret : '';
  if (!expected || !constantTimeEqual_(expected, supplied)) {
    return {
      ok: false,
      error: {
        code: 'UNAUTHORIZED_PROXY',
        message: 'Unauthorized proxy request',
        detail: {}
      }
    };
  }
  return { ok: true };
}

function w0CanonicalJson_(val) {
  if (val === null || val === undefined) return 'null';
  if (Array.isArray(val)) {
    var arrParts = [];
    for (var i = 0; i < val.length; i++) {
      arrParts.push(w0CanonicalJson_(val[i]));
    }
    return '[' + arrParts.join(',') + ']';
  }
  if (typeof val === 'object') {
    var keys = Object.keys(val).sort();
    var objParts = [];
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (val[key] === undefined) continue;
      objParts.push(JSON.stringify(key) + ':' + w0CanonicalJson_(val[key]));
    }
    return '{' + objParts.join(',') + '}';
  }
  return JSON.stringify(val);
}

function w0Sha256Hex_(str) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str), Utilities.Charset.UTF_8);
  return bytesToHex_(digest);
}

function handleW0Ping_(ctx, body) {
  var auth = w0VerifyProxySecret_(body);
  if (!auth.ok) return auth;
  var adminId = body && typeof body.admin_id === 'string' ? body.admin_id.trim() : '';
  if (!adminId) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'admin_id required', detail: {} } };
  }
  var cfg = readConfig_(ctx);
  return {
    ok: true,
    data: {
      pong: true,
      admin_id: adminId,
      schema_version: Number(cfg.schema_version || 1),
      max_upload_bytes: Number(cfg.max_upload_bytes || 2500000),
      now: ctx.nowIso
    }
  };
}

function handleW0ReceiptFetch_(ctx, body) {
  var auth = w0VerifyProxySecret_(body);
  if (!auth.ok) return auth;
  var adminId = body && typeof body.admin_id === 'string' ? body.admin_id.trim() : '';
  var payload = (body && body.payload && typeof body.payload === 'object') ? body.payload : {};
  var fileId = String(payload.file_id || '').trim();
  if (!adminId || !fileId) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'admin_id and payload.file_id required', detail: {} } };
  }

  var folderId = w0GetScriptProp_('W0_TEST_RECEIPT_FOLDER_ID');
  if (!folderId) {
    return { ok: false, error: { code: 'CONFIG_ERROR', message: 'W0_TEST_RECEIPT_FOLDER_ID not set', detail: {} } };
  }

  var cfg = readConfig_(ctx);
  var maxBytes = Number(cfg.max_upload_bytes || 2500000);

  var folder = DriveApp.getFolderById(folderId);
  var folderPrivate = folder.getSharingAccess() === DriveApp.Access.PRIVATE;

  var file;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (e) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Receipt file not found', detail: { file_id: fileId } } };
  }
  if (file.isTrashed()) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Receipt file is trashed', detail: { file_id: fileId } } };
  }

  var inExpectedFolder = false;
  var parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === folderId) {
      inExpectedFolder = true;
      break;
    }
  }
  if (!inExpectedFolder) {
    return { ok: false, error: { code: 'FORBIDDEN', message: 'File is not in W0_TEST_RECEIPT_FOLDER_ID', detail: { file_id: fileId } } };
  }

  var blob = file.getBlob();
  var bytes = blob.getBytes();
  if (bytes.length > maxBytes) {
    return {
      ok: false,
      error: {
        code: 'FILE_TOO_LARGE',
        message: 'File exceeds Config.max_upload_bytes',
        detail: { raw_bytes: bytes.length, max_upload_bytes: maxBytes }
      }
    };
  }

  var mimeType = String(blob.getContentType() || '').trim().toLowerCase();
  var sha256 = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));
  var b64 = Utilities.base64Encode(bytes);

  return {
    ok: true,
    data: {
      file_id: fileId,
      mime_type: mimeType,
      raw_bytes: bytes.length,
      file_base64: b64,
      sha256: sha256,
      folder_private: folderPrivate
    }
  };
}

function handleW0AdminCommand_(ctx, body) {
  var auth = w0VerifyProxySecret_(body);
  if (!auth.ok) return auth;

  var adminId = body && typeof body.admin_id === 'string' ? body.admin_id.trim() : '';
  var payload = (body && body.payload && typeof body.payload === 'object') ? body.payload : {};
  var cmdId = String(payload.command_id || '').trim();
  var action = String(payload.action || '').trim();
  var params = (payload.params && typeof payload.params === 'object' && !Array.isArray(payload.params)) ? payload.params : {};

  if (!adminId || !cmdId || W0_ALLOWED_ACTIONS_.indexOf(action) === -1) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'admin_id, command_id, and allowed action required',
        detail: {}
      }
    };
  }

  var canonObj = { action: action, params: params };
  var payloadJson = w0CanonicalJson_(canonObj);
  var payloadHash = w0Sha256Hex_(payloadJson);

  return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
    var existing = readTable_(lockedCtx, 'CommandLog');
    for (var i = 0; i < existing.length; i++) {
      if (existing[i].command_id === cmdId) {
        if (existing[i].payload_hash !== payloadHash) {
          return {
            ok: false,
            error: {
              code: 'PAYLOAD_HASH_MISMATCH',
              message: 'command_id already recorded with a different payload',
              detail: { command_id: cmdId }
            }
          };
        }
        return {
          ok: true,
          data: {
            command_id: cmdId,
            replayed: true,
            status: existing[i].status,
            result_message: existing[i].result_message,
            payload_hash: payloadHash,
            admin_id: existing[i].self_reported_by,
            source: 'admin'
          }
        };
      }
    }

    var logRow = appendRows_(lockedCtx, 'CommandLog', [{
      command_id: cmdId,
      tab_name: 'admin',
      row_id: 'source=admin',
      payload_json: payloadJson,
      payload_hash: payloadHash,
      submitted_at: lockedCtx.nowIso,
      self_reported_by: adminId,
      status: 'captured',
      result_message: '',
      processed_at: ''
    }]);

    var dispatchRes;
    if (action === 'publish') {
      dispatchRes = publishSnapshot_(lockedCtx);
    } else if (action === 'adjust_stock') {
      var skuId = String(params.sku_id || '').trim();
      var delta = Number(params.delta);
      var reason = String(params.reason || '').trim();
      if (!skuId || !Number.isInteger(delta) || delta === 0 || !reason) {
        dispatchRes = {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'sku_id, non-zero integer delta, and reason required', detail: {} }
        };
      } else {
        dispatchRes = adjustStock_(lockedCtx, {
          type: 'adjust',
          ref: cmdId,
          entries: [{ sku_id: skuId, delta: delta, reason: '[admin:' + adminId + '] ' + reason }]
        });
      }
    } else if (action === 'pause' || action === 'resume') {
      var kind = String(params.kind || 'manual_pause').trim();
      dispatchRes = setPause_(lockedCtx, {
        kind: kind,
        enabled: action === 'pause',
        actor: adminId,
        reason: String(params.reason || '').trim()
      });
    }

    var finalStatus = (dispatchRes && dispatchRes.ok) ? 'applied' : 'rejected';
    var msg = (dispatchRes && dispatchRes.ok)
      ? 'APPLIED'
      : ('REJECTED: ' + (dispatchRes && dispatchRes.error ? (dispatchRes.error.code + ' - ' + dispatchRes.error.message) : 'ERROR'));

    updateRowFields_(lockedCtx, 'CommandLog', logRow, {
      status: finalStatus,
      result_message: msg,
      processed_at: lockedCtx.nowIso
    });

    return {
      ok: true,
      data: {
        command_id: cmdId,
        replayed: false,
        status: finalStatus,
        result_message: msg,
        payload_hash: payloadHash,
        admin_id: adminId,
        source: 'admin',
        result: (dispatchRes && dispatchRes.ok) ? dispatchRes.data : (dispatchRes ? dispatchRes.error : {}),
        live_pause_reasons: evaluateLivePauseReasons_(lockedCtx)
      }
    };
  });
}

function handleW0UploadBench_(ctx, body) {
  var tStart = Date.now();
  var auth = w0VerifyProxySecret_(body);
  if (!auth.ok) return auth;

  var adminId = body && typeof body.admin_id === 'string' ? body.admin_id.trim() : '';
  var payload = (body && body.payload && typeof body.payload === 'object') ? body.payload : {};
  var cmdId = String(payload.command_id || '').trim();
  var mimeType = String(payload.mime_type || '').trim().toLowerCase();
  var expectedSha = String(payload.sha256 || '').trim().toLowerCase();
  var b64 = typeof payload.file_base64 === 'string' ? payload.file_base64 : '';
  var writeDrive = payload.write_drive !== false;

  if (!adminId || !cmdId || !mimeType || !expectedSha || !b64) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'admin_id, command_id, mime_type, sha256, and file_base64 required',
        detail: {}
      }
    };
  }

  var tDecode0 = Date.now();
  var bytes = Utilities.base64Decode(b64);
  var actualSha = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));
  var decodeMs = Date.now() - tDecode0;
  var shaMatch = actualSha === expectedSha;

  var driveWriteMs = 0;
  var driveTrashMs = 0;
  var fileId = '';
  if (writeDrive) {
    var folderId = w0GetScriptProp_('W0_TEST_STAGING_FOLDER_ID') || w0GetScriptProp_('W0_TEST_RECEIPT_FOLDER_ID');
    if (!folderId) {
      return {
        ok: false,
        error: {
          code: 'CONFIG_ERROR',
          message: 'W0_TEST_STAGING_FOLDER_ID or W0_TEST_RECEIPT_FOLDER_ID not set',
          detail: {}
        }
      };
    }
    var ext = mimeType === 'image/webp' ? 'webp' : (mimeType === 'image/png' ? 'png' : 'jpg');
    var blob = Utilities.newBlob(bytes, mimeType, 'w0bench-' + cmdId + '.' + ext);
    var folder = DriveApp.getFolderById(folderId);
    var tWrite0 = Date.now();
    var created = folder.createFile(blob);
    fileId = created.getId();
    driveWriteMs = Date.now() - tWrite0;

    var tTrash0 = Date.now();
    created.setTrashed(true);
    driveTrashMs = Date.now() - tTrash0;
  }

  return {
    ok: true,
    data: {
      command_id: cmdId,
      admin_id: adminId,
      mime_type: mimeType,
      raw_bytes: bytes.length,
      base64_chars: b64.length,
      sha256_match: shaMatch,
      write_drive: writeDrive,
      file_id: fileId,
      decode_ms: decodeMs,
      drive_write_ms: driveWriteMs,
      drive_trash_ms: driveTrashMs,
      total_gas_ms: Date.now() - tStart
    }
  };
}

function w0PadBytes_(prefixBytes, targetLen) {
  var out = [];
  for (var i = 0; i < prefixBytes.length && out.length < targetLen; i++) {
    out.push(prefixBytes[i]);
  }
  while (out.length < targetLen) {
    out.push(0x20);
  }
  return out;
}

function w0SeedTestReceipts() {
  var folderId = w0GetScriptProp_('W0_TEST_RECEIPT_FOLDER_ID');
  if (!folderId) throw new Error('Set W0_TEST_RECEIPT_FOLDER_ID in Script Properties first.');
  var folder = DriveApp.getFolderById(folderId);
  if (folder.getSharingAccess() !== DriveApp.Access.PRIVATE) {
    throw new Error('Test receipt folder must be PRIVATE (Restricted).');
  }

  var jpgBase = Utilities.base64Decode('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=');
  var pngBase = Utilities.base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAADklEQVR4nGNgGAWjgAoAAA8AAQKjQ6kAAAAASUVORK5CYII=');
  var pdfBaseStr = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF\n';
  var pdfBase = Utilities.newBlob(pdfBaseStr).getBytes();

  var sizes = [
    { tag: '1mb', bytes: 1048576 },
    { tag: 'mid', bytes: 1750000 },
    { tag: 'cap', bytes: 2500000 }
  ];

  var specs = [
    { ext: 'jpg', mime: 'image/jpeg', base: jpgBase },
    { ext: 'png', mime: 'image/png', base: pngBase },
    { ext: 'pdf', mime: 'application/pdf', base: pdfBase }
  ];

  var manifest = [];
  for (var s = 0; s < specs.length; s++) {
    for (var z = 0; z < sizes.length; z++) {
      var label = 'w0-' + specs[s].ext + '-' + sizes[z].tag;
      var padded = w0PadBytes_(specs[s].base, sizes[z].bytes);
      var blob = Utilities.newBlob(padded, specs[s].mime, label + '.' + specs[s].ext);
      var f = folder.createFile(blob);
      manifest.push({
        label: label,
        mime_type: specs[s].mime,
        bytes: padded.length,
        file_id: f.getId()
      });
    }
  }

  var htmlBlob = Utilities.newBlob('<html><body>disallowed</body></html>', 'text/html', 'w0-disallowed.html');
  var htmlFile = folder.createFile(htmlBlob);
  manifest.push({
    label: 'w0-disallowed-html',
    mime_type: 'text/html',
    bytes: htmlBlob.getBytes().length,
    file_id: htmlFile.getId()
  });

  var out = { folder_id: folderId, files: manifest };
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}
