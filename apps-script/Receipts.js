/**
 * @fileoverview Receipt Upload Pipeline (3-step flow with outside-lock Drive write,
 * fresh-now inside-lock revalidation, UploadLog crash reconciliation, and C3 error-code logging).
 * Authority: handoff-v4.md Sections 5.2, 5.6, 5.9, 10 (T26, T27, T28, T48); Phase 0 C3.
 */

var ALLOWED_RECEIPT_MIMES_ = ['image/jpeg', 'image/png', 'application/pdf'];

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
  var cfg = readConfig_(ctx);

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
  var maxBytes = cfg.max_upload_bytes || 2500000;
  if (!bytes || bytes.length === 0 || bytes.length > maxBytes) {
    return { ok: false, error: { code: 'FILE_REJECTED', message: 'File size must be between 1 byte and ' + maxBytes + ' bytes', detail: { reason: 'SIZE_EXCEEDED' } } };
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
    var slot = findSlot_(lctx, ord.slot_id);
    var balances = computeEffectiveOrderBalances_(lctx, ord, eff);
    var can = computeCanActions_(ord, eff, parseFlags_(ord.flags), slot, completedUploads.length, lcfg, lctx.nowMs);
    if (!can.upload && completedUploads.length < (lcfg.max_uploads_per_order || 3)) {
      var pubState = computeDisplayState_(ord, eff, balances, slot, lctx.nowMs);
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
          balances: balances,
          slot: slot,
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
    var dupDest = findDestination_(ctx, step1.order.dest_id);
    var dupQr = getDestinationQrDataUrl_(ctx, dupDest);
    return {
      ok: true,
      data: {
        upload_id: step1.upload_id,
        duplicate: true,
        order: formatOrderPayload_(ctx, step1.order, dupLines, step1.balances, step1.slot, dupDest, dupQr, step1.uploadCount, step1.cfg)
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
    var file = folder.createFile(filename, bytes, mime);
    if (typeof file.setSharing === 'function') {
      file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    }
    driveFileId = file.getId();
  } catch (err) {
    var errCode = (err && err.message === 'RECEIPT_FOLDER_ID_NOT_CONFIGURED') ? 'RECEIPT_FOLDER_ID_NOT_CONFIGURED' : 'DRIVE_WRITE_FAILED';
    withScriptLock_({ ctx: createExecContext_({ nowMs: Date.now(), spreadsheet: ctx.book }) }, function (errCtx) {
      logReceiptFailure_(errCtx, step1.uploadRowIndex, step1.upload_id, step1.order_id, 'drive_write', errCode);
    });
    return { ok: false, error: { code: 'INTERNAL', message: 'Unable to store receipt; please retry', detail: {} } };
  }

  maybeCrash_('receipt_after_drive_write', { upload_id: step1.upload_id, order_id: step1.order_id, file_id: driveFileId });

  // Step 3 (under ScriptLock with FRESH Date.now()): revalidate effective_status and commit (T48).
  var freshCtx = createExecContext_({ nowMs: Date.now(), spreadsheet: ctx.book });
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

    // Supersede any prior completed uploads on this order (keep files for audit — T27).
    var allUploads = readTable_(lctx, 'UploadLog');
    var completedCount = 0;
    for (var u = 0; u < allUploads.length; u++) {
      if (allUploads[u].order_id === ord.order_id && allUploads[u].status === 'completed') {
        completedCount++;
        if (!allUploads[u].superseded_by) {
          updateRowCell_(lctx, 'UploadLog', allUploads[u]._rowIndex, 'superseded_by', step1.upload_id);
        }
      }
    }

    updateRowFields_(lctx, 'UploadLog', step1.uploadRowIndex, {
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

    var balances = computeEffectiveOrderBalances_(lctx, ord, effectiveStatus_(ord, lctx.nowMs));
    var slot = findSlot_(lctx, ord.slot_id);
    var dest = findDestination_(lctx, ord.dest_id);
    return {
      ok: true,
      order: ord,
      balances: balances,
      slot: slot,
      dest: dest,
      uploadCount: completedCount,
      cfg: lcfg
    };
  });

  if (step3 && step3.busy) return { ok: false, error: { code: 'BUSY', message: 'Server is busy; please retry shortly', detail: {} } };
  if (!step3.ok) return step3;

  var lines = readTable_(freshCtx, 'OrderLines').filter(function (ln) {
    return ln.order_id === step3.order.order_id && ln.op_id === step3.order.op_id;
  });
  var qrDataUrl = getDestinationQrDataUrl_(freshCtx, step3.dest);
  return {
    ok: true,
    data: {
      upload_id: step1.upload_id,
      duplicate: false,
      order: formatOrderPayload_(freshCtx, step3.order, lines, step3.balances, step3.slot, step3.dest, qrDataUrl, step3.uploadCount, step3.cfg)
    }
  };
}

/**
 * Reconcile Drive receipt folder against UploadLog (Section 5.9 / T26).
 * Trashes orphan Drive files with no completed UploadLog association and marks
 * stale prepared UploadLog rows failed with structured error codes.
 */
function reconcileOrphanReceipts_(ctx) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return reconcileOrphanReceipts_(lockedCtx);
    });
  }
  var cfg = readConfig_(ctx);
  var thresholdMs = cfg.recovery_age_minutes * 60000;
  var uploads = readTable_(ctx, 'UploadLog');
  var completedFileIds = {};
  var failedPrepared = 0;

  for (var i = 0; i < uploads.length; i++) {
    var u = uploads[i];
    if (u.status === 'completed' && u.file_id) {
      completedFileIds[String(u.file_id)] = true;
    } else if (u.status === 'prepared') {
      var ageMs = ctx.nowMs - Date.parse(u.created_at);
      if (!Number.isFinite(ageMs) || ageMs >= thresholdMs) {
        logReceiptFailure_(ctx, u._rowIndex, u.upload_id, u.order_id, 'commit', 'ORPHAN_RECONCILED');
        failedPrepared++;
      }
    }
  }

  var trashedCount = 0;
  var folderId = ctx.props.RECEIPT_FOLDER_ID || ctx.props.TEST_RECEIPT_FOLDER_ID || '';
  if (folderId) {
    var folder = DriveApp.getFolderById(folderId);
    var files = folder.getFiles();
    while (files.hasNext()) {
      var f = files.next();
      if (!f.isTrashed() && !completedFileIds[f.getId()]) {
        f.setTrashed(true);
        trashedCount++;
      }
    }
  }

  if (trashedCount > 0 || failedPrepared > 0) {
    writeTransition_(ctx, {
      order_id: '',
      from_status: 'orphan_receipts',
      to_status: 'cleaned',
      actor: 'recovery',
      reason: 'trashed=' + trashedCount + ',failed_prepared=' + failedPrepared
    });
  }
  return { ok: true, data: { trashed_files: trashedCount, failed_prepared: failedPrepared } };
}
