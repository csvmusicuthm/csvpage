/**
 * @fileoverview Receipt Upload Pipeline (3-step flow with outside-lock Drive write,
 * fresh-now inside-lock revalidation, UploadLog crash reconciliation, and C3 error-code logging).
 * Authority: handoff-v4.md Sections 5.2, 5.6, 5.9, 10 (T26, T27, T28, T48); Phase 0 C3.
 */

var ALLOWED_RECEIPT_MIMES_ = ['image/jpeg', 'image/png', 'application/pdf'];

/**
 * Validate receipt file magic bytes against declared MIME type and reject HEIC/HEIF
 * even when mislabeled (Section 5.9).
 */
function validateReceiptMagicBytes_(bytes, mime) {
  if (!bytes || bytes.length < 3) {
    return { ok: false, reason: 'MAGIC_BYTE_MISMATCH', message: 'File contents do not match declared file type; please upload JPG, PNG, or PDF' };
  }
  var b = [];
  var checkLen = Math.min(bytes.length, 12);
  for (var i = 0; i < checkLen; i++) {
    b.push(bytes[i] & 0xff);
  }
  if (bytes.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    var brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
    var heicBrands = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'];
    if (heicBrands.indexOf(brand) !== -1) {
      return { ok: false, reason: 'HEIC_UNSUPPORTED', message: 'HEIC/HEIF files are not supported; please upload JPG, PNG, or PDF' };
    }
  }
  if (mime === 'image/jpeg') {
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ok: true };
  } else if (mime === 'image/png') {
    if (bytes.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ok: true };
  } else if (mime === 'application/pdf') {
    if (bytes.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return { ok: true };
  }
  return { ok: false, reason: 'MAGIC_BYTE_MISMATCH', message: 'File contents do not match declared file type; please upload JPG, PNG, or PDF' };
}

/**
 * Return true if the order is open and in an uploadable effective state (Section 5.2, 5.9).
 */
function isOrderUploadableState_(order, eff, cfg, nowMs) {
  if (!order || order.closed_at) return false;
  if (eff === 'pending_payment' || eff === 'payment_submitted') return true;
  if (eff === 'expired' || eff === 'cancelled') {
    return isWithinLateEvidenceWindow_(order, eff, cfg, nowMs);
  }
  return false;
}

/**
 * Record structured receipt failure on UploadLog + Health (Phase 0 C3 obligation).
 */
function logReceiptFailure_(ctx, uploadRowIndex, uploadId, orderId, stage, code) {
  if (uploadRowIndex && uploadRowIndex >= 2) {
    updateRowFields_(ctx, 'UploadLog', uploadRowIndex, {
      status: 'failed',
      error_stage: stage,
      error_code: code
    });
  } else {
    appendRows_(ctx, 'UploadLog', [{
      upload_id: uploadId || generateId_('UP'),
      order_id: orderId || '',
      file_id: '',
      sha256: '',
      created_at: ctx.nowIso,
      status: 'failed',
      superseded_by: '',
      mime_type: '',
      bytes: 0,
      error_stage: stage,
      error_code: code
    }]);
  }
  upsertHealth_(ctx, 'receipt_error:' + (uploadId || orderId || ctx.nowIso), 'receipt', 'high',
    orderId || '', stage + ':' + code);
}

/**
 * POST order.uploadReceipt (Sections 5.2, 5.6, 5.9; CONTRACT.md §2.7; T26, T27, T28, T48).
 * Never refused for checkout contact caps (Section 5.6 / T56).
 */
function handleOrderUploadReceipt_(ctx, body) {
  // Pre-lock: validate MIME (reject HEIC clearly), base64 decode, size cap, and SHA-256.
  var mime = typeof body.mime_type === 'string' ? body.mime_type.trim().toLowerCase() : '';
  if (mime === 'image/heic' || mime === 'image/heif') {
    return { ok: false, error: { code: 'FILE_REJECTED', message: 'HEIC/HEIF files are not supported; please upload JPG, PNG, or PDF', detail: { reason: 'HEIC_UNSUPPORTED' } } };
  }
  if (ALLOWED_RECEIPT_MIMES_.indexOf(mime) === -1) {
    return { ok: false, error: { code: 'FILE_REJECTED', message: 'Unsupported file type; please upload JPG, PNG, or PDF', detail: { reason: 'UNSUPPORTED_MIME' } } };
  }
  var b64 = typeof body.file_base64 === 'string' ? body.file_base64.trim() : '';
  if (!b64) {
    return { ok: false, error: { code: 'FILE_REJECTED', message: 'Receipt file content is required', detail: { reason: 'EMPTY_FILE' } } };
  }

  var bytes;
  try {
    bytes = Utilities.base64Decode(b64);
  } catch (_) {
    return { ok: false, error: { code: 'FILE_REJECTED', message: 'Invalid base64 receipt payload', detail: { reason: 'INVALID_BASE64' } } };
  }
  if (!bytes || bytes.length === 0) {
    return { ok: false, error: { code: 'FILE_REJECTED', message: 'Receipt file content is required', detail: { reason: 'EMPTY_FILE' } } };
  }
  var cfg = readConfig_(ctx);
  var maxBytes = cfg.max_upload_bytes || 2500000;
  if (bytes.length > maxBytes) {
    return { ok: false, error: { code: 'FILE_REJECTED', message: 'File size must be between 1 byte and ' + maxBytes + ' bytes', detail: { reason: 'SIZE_EXCEEDED' } } };
  }

  var magicCheck = validateReceiptMagicBytes_(bytes, mime);
  if (!magicCheck.ok) {
    return { ok: false, error: { code: 'FILE_REJECTED', message: magicCheck.message, detail: { reason: magicCheck.reason } } };
  }

  var sha256 = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));

  // Step 1 (under ScriptLock): authenticate, validate effective state, dedupe, cap, write UploadLog 'prepared'.
  var step1 = withScriptLock_({ ctx: ctx }, function (lctx) {
    var lcfg = readConfig_(lctx);
    var auth = authenticateOrder_(lctx, body.order_id, body.token, lcfg);
    if (!auth.ok) return auth;

    var ord = auth.order;
    if (ord.closed_at) {
      return { ok: false, error: { code: 'INVALID_STATE', message: 'Closed orders cannot accept receipt uploads', detail: { display_state: ord.status } } };
    }

    var eff = effectiveStatus_(ord, lctx.nowMs);
    var uploads = readTable_(lctx, 'UploadLog').filter(function (u) { return u.order_id === ord.order_id; });
    var completedUploads = uploads.filter(function (u) { return u.status === 'completed'; });

    // Check allowed effective states (pending_payment, payment_submitted, or expired/cancelled within late_evidence_days).
    if (!isOrderUploadableState_(ord, eff, lcfg, lctx.nowMs)) {
      var errSlot = findSlot_(lctx, ord.slot_id);
      var errBalances = computeEffectiveOrderBalances_(lctx, ord, eff);
      var pubState = computeDisplayState_(ord, eff, errBalances, errSlot, lctx.nowMs);
      return { ok: false, error: { code: 'INVALID_STATE', message: 'Receipt upload not allowed in current state', detail: { display_state: pubState } } };
    }

    // Dedupe by SHA-256 within the SAME order only (Section 5.9 / T27).
    for (var d = 0; d < completedUploads.length; d++) {
      if (completedUploads[d].sha256 === sha256) {
        return {
          ok: true,
          duplicate: true,
          upload_id: completedUploads[d].upload_id,
          order: ord,
          eff: eff,
          uploadCount: completedUploads.length,
          cfg: lcfg
        };
      }
    }

    // Per-order upload cap only (never checkout contact caps — Section 5.6 / T27, T56).
    if (completedUploads.length >= (lcfg.max_uploads_per_order || 3)) {
      return { ok: false, error: { code: 'UPLOAD_LIMIT', message: 'Maximum receipt uploads reached for this order', detail: { max: lcfg.max_uploads_per_order || 3 } } };
    }

    var uploadId = generateId_('UP');
    var startRow = appendRows_(lctx, 'UploadLog', [{
      upload_id: uploadId,
      order_id: ord.order_id,
      file_id: '',
      sha256: sha256,
      created_at: lctx.nowIso,
      status: 'prepared',
      superseded_by: '',
      mime_type: mime,
      bytes: bytes.length,
      error_stage: '',
      error_code: ''
    }]);
    maybeCrash_('receipt_after_prepared', { upload_id: uploadId, order_id: ord.order_id });

    return {
      ok: true,
      duplicate: false,
      upload_id: uploadId,
      uploadRowIndex: startRow,
      order_id: ord.order_id,
      cfg: lcfg
    };
  });

  if (step1 && step1.busy) return { ok: false, error: { code: 'BUSY', message: 'Server is busy; please retry shortly', detail: {} } };
  if (!step1.ok) return step1;

  if (step1.duplicate) {
    var dupLines = readTable_(ctx, 'OrderLines').filter(function (ln) { return ln.order_id === step1.order.order_id && ln.op_id === step1.order.op_id; });
    var dupBalances = computeEffectiveOrderBalances_(ctx, step1.order, step1.eff);
    var dupSlot = findSlot_(ctx, step1.order.slot_id);
    var dupDest = findDestination_(ctx, step1.order.dest_id);
    var dupQr = getDestinationQrDataUrl_(ctx, dupDest);
    return {
      ok: true,
      data: {
        upload_id: step1.upload_id,
        duplicate: true,
        order: formatOrderPayload_(ctx, step1.order, dupLines, dupBalances, dupSlot, dupDest, dupQr, step1.uploadCount, step1.cfg)
      }
    };
  }

  // Step 2 (OUTSIDE ScriptLock): write private Drive file to RECEIPT_FOLDER_ID.
  var driveFileId = '';
  try {
    var folderId = ctx.props.RECEIPT_FOLDER_ID || ctx.props.TEST_RECEIPT_FOLDER_ID || '';
    if (!folderId) throw new Error('RECEIPT_FOLDER_ID_NOT_CONFIGURED');
    var ext = mime === 'image/png' ? '.png' : (mime === 'application/pdf' ? '.pdf' : '.jpg');
    var filename = step1.order_id + '_' + step1.upload_id + ext;
    var folder = DriveApp.getFolderById(folderId);
    var blob = Utilities.newBlob(bytes, mime, filename);
    var file = folder.createFile(blob);
    if (typeof file.setSharing === 'function') {
      file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    }
    driveFileId = file.getId();
  } catch (err) {
    var errCode = (err && err.message === 'RECEIPT_FOLDER_ID_NOT_CONFIGURED') ? 'RECEIPT_FOLDER_ID_NOT_CONFIGURED' : 'DRIVE_WRITE_FAILED';
    withScriptLock_({ ctx: createExecContext_({ nowMs: Date.now(), reuseFrom: ctx }) }, function (errCtx) {
      logReceiptFailure_(errCtx, step1.uploadRowIndex, step1.upload_id, step1.order_id, 'drive_write', errCode);
    });
    return { ok: false, error: { code: 'INTERNAL', message: 'Unable to store receipt; please retry', detail: {} } };
  }

  maybeCrash_('receipt_after_drive_write', { upload_id: step1.upload_id, order_id: step1.order_id, file_id: driveFileId });

  // Step 3 (under ScriptLock with FRESH Date.now()): revalidate effective_status and commit (T48).
  var freshCtx = createExecContext_({ nowMs: Date.now(), reuseFrom: ctx });
  var step3 = withScriptLock_({ ctx: freshCtx }, function (lctx) {
    var lcfg = readConfig_(lctx);
    var orders = readTable_(lctx, 'Orders');
    var ord = null;
    for (var i = 0; i < orders.length; i++) {
      if (orders[i].order_id === step1.order_id) { ord = orders[i]; break; }
    }
    if (!ord) {
      logReceiptFailure_(lctx, step1.uploadRowIndex, step1.upload_id, step1.order_id, 'commit', 'ORDER_NOT_FOUND');
      return { ok: false, error: { code: 'INTERNAL', message: 'Order record unavailable', detail: {} } };
    }

    // Revalidate effective status using FRESH server timestamp (Section 5.2 / T48).
    var freshEff = effectiveStatus_(ord, lctx.nowMs);
    var allUploads = readTable_(lctx, 'UploadLog');
    var prepRowIndex = step1.uploadRowIndex;
    for (var p = 0; p < allUploads.length; p++) {
      if (allUploads[p].upload_id === step1.upload_id) {
        prepRowIndex = allUploads[p]._rowIndex;
        break;
      }
    }

    var completedUploads = [];
    for (var u = 0; u < allUploads.length; u++) {
      if (allUploads[u].order_id === ord.order_id && allUploads[u].status === 'completed') {
        completedUploads.push(allUploads[u]);
      }
    }

    if (!isOrderUploadableState_(ord, freshEff, lcfg, lctx.nowMs)) {
      var invalidSlot = findSlot_(lctx, ord.slot_id);
      var invalidBalances = computeEffectiveOrderBalances_(lctx, ord, freshEff);
      var invalidPubState = computeDisplayState_(ord, freshEff, invalidBalances, invalidSlot, lctx.nowMs);
      logReceiptFailure_(lctx, prepRowIndex, step1.upload_id, ord.order_id, 'commit', 'INVALID_STATE');
      return {
        ok: false,
        trashFileId: driveFileId,
        error: { code: 'INVALID_STATE', message: 'Receipt upload no longer allowed in current state', detail: { display_state: invalidPubState } }
      };
    }

    for (var d2 = 0; d2 < completedUploads.length; d2++) {
      if (completedUploads[d2].sha256 === sha256) {
        updateRowFields_(lctx, 'UploadLog', prepRowIndex, {
          status: 'failed',
          error_stage: 'commit',
          error_code: 'CONCURRENT_DUPLICATE'
        });
        return {
          ok: true,
          duplicate: true,
          trashFileId: driveFileId,
          upload_id: completedUploads[d2].upload_id,
          order: ord,
          eff: freshEff,
          uploadCount: completedUploads.length,
          cfg: lcfg
        };
      }
    }

    var maxUploads = lcfg.max_uploads_per_order || 3;
    if (completedUploads.length >= maxUploads) {
      logReceiptFailure_(lctx, prepRowIndex, step1.upload_id, ord.order_id, 'commit', 'UPLOAD_LIMIT');
      return {
        ok: false,
        trashFileId: driveFileId,
        error: { code: 'UPLOAD_LIMIT', message: 'Maximum receipt uploads reached for this order', detail: { max: maxUploads } }
      };
    }

    // Supersede any prior completed uploads on this order (keep files for audit — T27).
    var completedCount = completedUploads.length;
    for (var cu = 0; cu < completedUploads.length; cu++) {
      if (!completedUploads[cu].superseded_by) {
        updateRowCell_(lctx, 'UploadLog', completedUploads[cu]._rowIndex, 'superseded_by', step1.upload_id);
      }
    }

    updateRowFields_(lctx, 'UploadLog', prepRowIndex, {
      file_id: driveFileId,
      status: 'completed'
    });
    completedCount++;

    if (freshEff === 'pending_payment') {
      updateRowFields_(lctx, 'Orders', ord._rowIndex, {
        status: 'payment_submitted',
        first_receipt_at: ord.first_receipt_at || lctx.nowIso,
        last_reviewed_at: ord.last_reviewed_at || lctx.nowIso
      });
      ord.status = 'payment_submitted';
      ord.first_receipt_at = ord.first_receipt_at || lctx.nowIso;
      writeTransition_(lctx, {
        order_id: ord.order_id,
        from_status: 'pending_payment',
        to_status: 'payment_submitted',
        actor: 'buyer',
        reason: 'receipt_uploaded'
      });
    } else if (freshEff === 'payment_submitted') {
      // Never extend or restart hold on repeat upload (T27).
      writeTransition_(lctx, {
        order_id: ord.order_id,
        from_status: 'payment_submitted',
        to_status: 'payment_submitted',
        actor: 'buyer',
        reason: 'receipt_replaced'
      });
    } else if (freshEff === 'expired' || freshEff === 'cancelled') {
      // Deadline passed before or during Drive write -> late_receipt flag only; NO status change or stock re-reservation (T28, T48).
      if (ord.status === 'pending_payment') {
        updateRowCell_(lctx, 'Orders', ord._rowIndex, 'status', 'expired');
        ord.status = 'expired';
      }
      updateOrderFlag_(lctx, ord, 'late_receipt', true);
      writeTransition_(lctx, {
        order_id: ord.order_id,
        from_status: freshEff,
        to_status: freshEff,
        actor: 'buyer',
        reason: 'late_receipt_uploaded'
      });
    }

    var finalEff = effectiveStatus_(ord, lctx.nowMs);
    invalidateCatalogueResponseCache_();
    return {
      ok: true,
      duplicate: false,
      order: ord,
      eff: finalEff,
      uploadCount: completedCount,
      cfg: lcfg
    };
  });

  if (step3 && step3.trashFileId) {
    try {
      DriveApp.getFileById(step3.trashFileId).setTrashed(true);
    } catch (_) { /* Orphan job cleans up if Drive trash fails */ }
  }

  if (step3 && step3.busy) return { ok: false, error: { code: 'BUSY', message: 'Server is busy; please retry shortly', detail: {} } };
  if (!step3.ok) return step3;

  var lines = readTable_(freshCtx, 'OrderLines').filter(function (ln) {
    return ln.order_id === step3.order.order_id && ln.op_id === step3.order.op_id;
  });
  var balances = computeEffectiveOrderBalances_(freshCtx, step3.order, step3.eff);
  var slot = findSlot_(freshCtx, step3.order.slot_id);
  var dest = findDestination_(freshCtx, step3.order.dest_id);
  var qrDataUrl = getDestinationQrDataUrl_(freshCtx, dest);
  return {
    ok: true,
    data: {
      upload_id: step3.duplicate ? step3.upload_id : step1.upload_id,
      duplicate: Boolean(step3.duplicate),
      order: formatOrderPayload_(freshCtx, step3.order, lines, balances, slot, dest, qrDataUrl, step3.uploadCount, step3.cfg)
    }
  };
}

/**
 * Reconcile Drive receipt folder against UploadLog (Section 5.9 / T26).
 * Trashes orphan Drive files with no completed UploadLog association and marks
 * stale prepared UploadLog rows failed with structured error codes.
 */
function reconcileOrphanReceipts_(ctx) {
  var runLocked = function (fn) {
    if (ctx.lockHeld) return fn(ctx);
    return withScriptLock_({ ctx: ctx }, fn);
  };

  // Step 1 (locked): snapshot completed file IDs and mark stale prepared rows failed.
  var prepRes = runLocked(function (lctx) {
    var cfg = readConfig_(lctx);
    var thresholdMs = cfg.recovery_age_minutes * 60000;
    var uploads = readTable_(lctx, 'UploadLog');
    var completedFileIds = {};
    var failedPrepared = 0;

    for (var i = 0; i < uploads.length; i++) {
      var u = uploads[i];
      if (u.status === 'completed' && u.file_id) {
        completedFileIds[String(u.file_id)] = true;
      } else if (u.status === 'prepared') {
        var ageMs = lctx.nowMs - Date.parse(u.created_at);
        if (!Number.isFinite(ageMs) || ageMs >= thresholdMs) {
          logReceiptFailure_(lctx, u._rowIndex, u.upload_id, u.order_id, 'commit', 'ORPHAN_RECONCILED');
          failedPrepared++;
        }
      }
    }
    return {
      ok: true,
      thresholdMs: thresholdMs,
      completedFileIds: completedFileIds,
      failedPrepared: failedPrepared
    };
  });
  if (prepRes && prepRes.busy) return prepRes;

  // Step 2 (OUTSIDE ScriptLock per Section 5.11): scan and trash stale orphan Drive files.
  var trashedCount = 0;
  var folderId = ctx.props.RECEIPT_FOLDER_ID || ctx.props.TEST_RECEIPT_FOLDER_ID || '';
  if (folderId) {
    var folder = DriveApp.getFolderById(folderId);
    var files = folder.getFiles();
    while (files.hasNext()) {
      var f = files.next();
      var fileAgeMs = (typeof f.getDateCreated === 'function' && f.getDateCreated())
        ? (ctx.nowMs - f.getDateCreated().getTime())
        : Number.POSITIVE_INFINITY;
      if (!f.isTrashed() && !prepRes.completedFileIds[f.getId()] && fileAgeMs >= prepRes.thresholdMs) {
        f.setTrashed(true);
        trashedCount++;
      }
    }
  }

  // Step 3 (short lock): log transition audit entry if anything was reconciled.
  if (trashedCount > 0 || prepRes.failedPrepared > 0) {
    var logRes = runLocked(function (lctx) {
      writeTransition_(lctx, {
        order_id: '',
        from_status: 'orphan_receipts',
        to_status: 'cleaned',
        actor: 'recovery',
        reason: 'trashed=' + trashedCount + ',failed_prepared=' + prepRes.failedPrepared
      });
      return { ok: true };
    });
    if (logRes && logRes.busy) return logRes;
  }
  return { ok: true, data: { trashed_files: trashedCount, failed_prepared: prepRes.failedPrepared } };
}
