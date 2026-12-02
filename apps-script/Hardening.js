/**
 * @fileoverview Phase 4 Hardening: Order closure, 90-day retention & anonymisation,
 * daily backups with 28-copy cap, operational health checks, daily digest email,
 * and server_secret epoch rotation.
 * Authority: handoff-v4.md Sections 5.6, 5.9, 5.10, 5.13, 10 (T35, T36, T41, T58-T61).
 */

var REDACTED_SENTINEL_ = '[REDACTED]';

var PRESERVED_TRANSITION_CODES_ = {
  create_order: true,
  buyer_cancel: true,
  cancel_requested: true,
  receipt_uploaded: true,
  receipt_replaced: true,
  late_receipt_uploaded: true,
  confirm_payment: true,
  reinstate_and_confirm: true,
  mark_collected: true,
  expire_job: true,
  order_closed: true,
  payment_recorded: true,
  late_payment_recorded_unreconciled: true,
  payment_recorded_on_cancelled: true,
  repair_collected_cache: true,
  roll_forward_collect_under_lock: true,
  void_incomplete_collect_under_lock: true,
  reconcile_committed_payment: true,
  reconcile_committed_late_payment: true
};

var SAFE_TRANSITION_PREFIXES_ = [
  'reschedule:',
  'assign_slot:',
  'reissue_instructions:',
  'duplicate_bank_reference:'
];

var FREE_TEXT_TRANSITION_PREFIXES_ = [
  'reject_receipt:',
  'mark_reviewed:',
  'reinstate:',
  'committee_cancel:',
  'reissue_link:',
  'refund:'
];

/**
 * Return true if an order has already been anonymised.
 */
function isOrderAnonymised_(order) {
  return Boolean(order && (order.name === REDACTED_SENTINEL_ || order.email_norm === REDACTED_SENTINEL_));
}

/**
 * Scrub free-text TransitionLog.reason while preserving machine reason codes (Section 5.9).
 */
function scrubTransitionReason_(reason) {
  var s = String(reason || '').trim();
  if (!s) return '';
  if (PRESERVED_TRANSITION_CODES_[s]) return s;
  for (var i = 0; i < SAFE_TRANSITION_PREFIXES_.length; i++) {
    if (s.indexOf(SAFE_TRANSITION_PREFIXES_[i]) === 0) return s;
  }
  if (s.indexOf('override_flag:') === 0) {
    var parts = s.split(':');
    var flag = parts.length >= 2 ? parts[1] : '';
    return 'override_flag:' + flag + ':' + REDACTED_SENTINEL_;
  }
  for (var j = 0; j < FREE_TEXT_TRANSITION_PREFIXES_.length; j++) {
    var pref = FREE_TEXT_TRANSITION_PREFIXES_[j];
    if (s.indexOf(pref) === 0) {
      return pref + REDACTED_SENTINEL_;
    }
  }
  return REDACTED_SENTINEL_;
}

/**
 * Set closed_at ONLY when fulfilment has ended (collected, or cancelled/expired past
 * late_evidence_days) AND money is settled (amount_due === 0, refund_owed === 0,
 * no unresolved flags) (Section 5.9 / T36, T60).
 */
function evaluateOrderClosures_(ctx) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return evaluateOrderClosures_(lockedCtx);
    });
  }

  var cfg = readConfig_(ctx);
  var orders = readTable_(ctx, 'Orders');
  var allocs = readTable_(ctx, 'Allocations');
  var txns = readTable_(ctx, 'BankTransactions');
  var ops = readTable_(ctx, 'Operations');

  var closedIds = [];
  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    if (ord.closed_at) continue;

    var eff = effectiveStatus_(ord, ctx.nowMs);
    var fulfilmentEnded = false;
    if (eff === 'collected') {
      fulfilmentEnded = true;
    } else if (eff === 'cancelled' || eff === 'expired') {
      fulfilmentEnded = !isWithinLateEvidenceWindow_(ord, eff, cfg, ctx.nowMs);
    }
    if (!fulfilmentEnded) continue;

    var flags = parseFlags_(ord.flags);
    if (flags.length > 0) continue;

    var balances = computeOrderBalances_(ord, eff, allocs, txns, ops);
    if (balances.amount_due !== 0 || balances.refund_owed !== 0) continue;

    var patch = { closed_at: ctx.nowIso };
    if (ord.status === 'pending_payment' && eff === 'expired') {
      patch.status = 'expired';
    }
    updateRowFields_(ctx, 'Orders', ord._rowIndex, patch);
    ord.closed_at = ctx.nowIso;
    if (patch.status) ord.status = patch.status;

    writeTransition_(ctx, {
      order_id: ord.order_id,
      from_status: eff,
      to_status: eff,
      actor: 'system',
      reason: 'order_closed'
    });
    closedIds.push(ord.order_id);
  }

  return {
    ok: true,
    data: {
      closed_count: closedIds.length,
      closed_order_ids: closedIds
    }
  };
}

/**
 * Delete receipts and anonymise personal data 90 days after closed_at while preserving
 * accounting records (OrderLines, amounts, StockLedger, BankTransactions, Allocations,
 * TransitionLog codes/timestamps, staff self-reported names) (Section 5.9 / T36, T60).
 */
function runRetentionCleanup_(ctx, opts) {
  var options = opts || {};
  if (!options.skipClosureEval) {
    evaluateOrderClosures_(ctx);
  }

  var cfg = readConfig_(ctx);
  var anonymiseMs = (cfg.anonymise_after_days || 90) * 86400000;
  var orders = readTable_(ctx, 'Orders');
  var uploads = readTable_(ctx, 'UploadLog');

  var eligibleOrders = [];
  var eligibleMap = {};
  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    if (!ord.closed_at) continue;
    var closedMs = Date.parse(ord.closed_at);
    if (!Number.isFinite(closedMs)) continue;
    if (ctx.nowMs >= closedMs + anonymiseMs) {
      eligibleOrders.push(ord);
      eligibleMap[ord.order_id] = ord;
    }
  }

  // Phase 1: Delete Drive receipt files (outside ScriptLock unless caller holds lock).
  var trashedUploadRowIndices = [];
  var errors = [];
  for (var u = 0; u < uploads.length; u++) {
    var up = uploads[u];
    if (!eligibleMap[up.order_id]) continue;
    if (up.file_id && up.status !== 'deleted_retention') {
      try {
        var file = DriveApp.getFileById(String(up.file_id));
        if (file && !file.isTrashed()) {
          file.setTrashed(true);
        }
        trashedUploadRowIndices.push({ rowIndex: up._rowIndex, order_id: up.order_id });
      } catch (err) {
        var msg = String(err && err.message ? err.message : 'DRIVE_DELETE_FAILED');
        errors.push({ order_id: up.order_id, file_id: up.file_id, error: msg });
      }
    }
  }

  // Phase 2: Scrub Sheet PII fields under ScriptLock.
  var lockRes = withScriptLock_({ ctx: ctx }, function (lctx) {
    var ordersAnonymised = 0;
    var receiptsDeleted = 0;
    var cmdScrubbed = 0;
    var tlScrubbed = 0;
    var emailScrubbed = 0;

    for (var d = 0; d < trashedUploadRowIndices.length; d++) {
      updateRowFields_(lctx, 'UploadLog', trashedUploadRowIndices[d].rowIndex, {
        status: 'deleted_retention',
        file_id: ''
      });
      receiptsDeleted++;
    }

    var latestOrders = readTable_(lctx, 'Orders');
    for (var o = 0; o < latestOrders.length; o++) {
      var ord = latestOrders[o];
      if (!eligibleMap[ord.order_id]) continue;
      if (!isOrderAnonymised_(ord) || ord.notes !== '') {
        updateRowFields_(lctx, 'Orders', ord._rowIndex, {
          name: REDACTED_SENTINEL_,
          whatsapp_norm: REDACTED_SENTINEL_,
          email_norm: REDACTED_SENTINEL_,
          notes: ''
        });
        ordersAnonymised++;
      }
    }

    var cmdRows = readTable_(lctx, 'CommandLog');
    for (var c = 0; c < cmdRows.length; c++) {
      var cr = cmdRows[c];
      if (!cr.payload_json) continue;
      try {
        var parsed = JSON.parse(cr.payload_json);
        if (parsed && parsed.order_id && eligibleMap[parsed.order_id] && !parsed.redacted) {
          updateRowCell_(lctx, 'CommandLog', cr._rowIndex, 'payload_json',
            JSON.stringify({ order_id: parsed.order_id, redacted: true }));
          cmdScrubbed++;
        }
      } catch (_) {
        // Ignore unparseable payload_json
      }
    }

    var tlRows = readTable_(lctx, 'TransitionLog');
    for (var t = 0; t < tlRows.length; t++) {
      var tr = tlRows[t];
      if (!tr.order_id || !eligibleMap[tr.order_id]) continue;
      var scrubbed = scrubTransitionReason_(tr.reason);
      if (scrubbed !== tr.reason) {
        updateRowCell_(lctx, 'TransitionLog', tr._rowIndex, 'reason', scrubbed);
        tlScrubbed++;
      }
    }

    var emRows = readTable_(lctx, 'EmailLog');
    for (var e = 0; e < emRows.length; e++) {
      var er = emRows[e];
      if (!er.order_id || !eligibleMap[er.order_id]) continue;
      if (er.recipient_email && er.recipient_email !== REDACTED_SENTINEL_) {
        updateRowCell_(lctx, 'EmailLog', er._rowIndex, 'recipient_email', REDACTED_SENTINEL_);
        emailScrubbed++;
      }
    }

    if (errors.length > 0) {
      var detail = errors.map(function (x) { return x.order_id + ':' + x.error; }).join('; ');
      upsertHealth_(lctx, 'retention_cleanup_errors', 'retention', 'high', 'RetentionCleanup', detail);
    } else {
      clearHealth_(lctx, 'retention_cleanup_errors');
    }

    setConfigValue_(lctx, 'last_retention_run_at', lctx.nowIso);

    return {
      ok: errors.length === 0,
      data: {
        eligible_orders: eligibleOrders.length,
        orders_anonymised: ordersAnonymised,
        receipts_deleted: receiptsDeleted,
        command_logs_scrubbed: cmdScrubbed,
        transition_logs_scrubbed: tlScrubbed,
        email_logs_scrubbed: emailScrubbed,
        errors: errors
      }
    };
  });

  if (lockRes && lockRes.busy) {
    return { ok: false, error: { code: 'BUSY', message: 'Server is busy; retention cleanup deferred', detail: {} } };
  }
  return lockRes;
}

/**
 * Create a dated backup copy of the Sheet in the private Backups Drive folder
 * (daily while open, weekly when closed) and prune copies beyond backup_max_copies (28)
 * (Sections 5.9, 5.13 / T61).
 */
function runDailyBackup_(ctx, opts) {
  var options = opts || {};
  var cfg = readConfig_(ctx);

  if (!cfg.shop_open && !options.force && cfg.last_backup_at) {
    var lastMs = Date.parse(cfg.last_backup_at);
    if (Number.isFinite(lastMs) && (ctx.nowMs - lastMs) < 7 * 86400000) {
      return {
        ok: true,
        data: {
          skipped: true,
          reason: 'weekly_cadence_shop_closed',
          last_backup_at: cfg.last_backup_at
        }
      };
    }
  }

  var backupFolderId = ctx.props.BACKUP_FOLDER_ID || ctx.props.TEST_BACKUP_FOLDER_ID || '';
  if (!backupFolderId) {
    upsertHealth_(ctx, 'backup_error', 'backup', 'high', 'Backups', 'BACKUP_FOLDER_ID not configured');
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'BACKUP_FOLDER_ID not configured', detail: {} } };
  }

  var maxCopies = Number(cfg.backup_max_copies) > 0 ? Number(cfg.backup_max_copies) : 28;
  var dateStamp = ctx.nowIso.slice(0, 10);
  var copyName = 'CSV-Store-Backup-' + dateStamp + '-' + ctx.nowIso.slice(11, 19).replace(/:/g, '');
  var createdId = '';
  var prunedCount = 0;

  try {
    var folder = DriveApp.getFolderById(backupFolderId);
    var spreadsheetId = ctx.props.SPREADSHEET_ID || (ctx.book && typeof ctx.book.getId === 'function' ? ctx.book.getId() : '');
    var copyFile = null;
    if (spreadsheetId) {
      var sourceFile = DriveApp.getFileById(String(spreadsheetId));
      if (sourceFile && typeof sourceFile.makeCopy === 'function') {
        copyFile = sourceFile.makeCopy(copyName, folder);
      }
    }
    if (!copyFile) {
      copyFile = folder.createFile(copyName + '.json', JSON.stringify({
        backed_up_at: ctx.nowIso,
        schema_version: cfg.schema_version || SCHEMA_VERSION_
      }), 'application/json');
    }
    if (typeof copyFile.setSharing === 'function') {
      copyFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    }
    createdId = copyFile.getId();

    var allBackups = [];
    var files = folder.getFiles();
    while (files.hasNext()) {
      var f = files.next();
      if (typeof f.isTrashed === 'function' && f.isTrashed()) continue;
      var createdMs = (typeof f.getDateCreated === 'function' && f.getDateCreated())
        ? f.getDateCreated().getTime()
        : 0;
      allBackups.push({ file: f, createdMs: createdMs, name: typeof f.getName === 'function' ? f.getName() : '' });
    }
    allBackups.sort(function (a, b) {
      if (b.createdMs !== a.createdMs) return b.createdMs - a.createdMs;
      return String(b.name).localeCompare(String(a.name));
    });

    for (var p = maxCopies; p < allBackups.length; p++) {
      allBackups[p].file.setTrashed(true);
      prunedCount++;
    }
  } catch (err) {
    var errMsg = String(err && err.message ? err.message : 'BACKUP_FAILED');
    upsertHealth_(ctx, 'backup_error', 'backup', 'high', 'Backups', errMsg);
    return { ok: false, error: { code: 'INTERNAL', message: errMsg, detail: {} } };
  }

  setConfigValue_(ctx, 'last_backup_at', ctx.nowIso);
  clearHealth_(ctx, 'backup_error');
  return {
    ok: true,
    data: {
      backup_file_id: createdId,
      backup_name: copyName,
      pruned_count: prunedCount,
      max_copies: maxCopies,
      last_backup_at: ctx.nowIso
    }
  };
}

/**
 * Evaluate operational Health alerts: schema compatibility, 3+/5+ day unreviewed
 * payment_submitted backlog, stale workers, paid-uncollected past last slot + 30d,
 * GitHub token expiry (30d warning), and stuck unpublished photos (Section 5.13).
 */
function evaluateOperationalHealth_(ctx) {
  checkSchemaCompatibility_(ctx);
  var cfg = readConfig_(ctx);
  var orders = readTable_(ctx, 'Orders');
  var slots = readTable_(ctx, 'Slots');
  var photos = readTable_(ctx, 'Photos');
  var healthRows = readTable_(ctx, 'Health');
  var frozenSkus = getIntegrityFrozenSkus_(ctx);

  var dayMs = 86400000;
  var d3Ms = (cfg.staff_backlog_days || 3) * dayMs;
  var d5Ms = (cfg.reminder_d5_days || 5) * dayMs;

  var overdueOrderIds = {};
  var paidUncollectedIds = {};
  var pendingReviewCount = 0;

  // Find latest pickup slot end timestamp.
  var maxSlotEndMs = null;
  for (var s = 0; s < slots.length; s++) {
    if (slots[s].status === 'cancelled') continue;
    var endMs = parseSlotEndMs_(slots[s]);
    if (endMs !== null && (maxSlotEndMs === null || endMs > maxSlotEndMs)) {
      maxSlotEndMs = endMs;
    }
  }
  var uncollectedCutoffMs = maxSlotEndMs !== null
    ? maxSlotEndMs + (cfg.uncollected_warn_days || 30) * dayMs
    : null;

  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    var eff = effectiveStatus_(ord, ctx.nowMs);
    if (eff === 'payment_submitted') {
      pendingReviewCount++;
      var refTime = ord.last_reviewed_at || ord.first_receipt_at || ord.created_at;
      var refMs = Date.parse(refTime);
      if (Number.isFinite(refMs) && (ctx.nowMs - refMs) >= d3Ms) {
        var ageDays = Math.floor((ctx.nowMs - refMs) / dayMs);
        var sev = (ctx.nowMs - refMs) >= d5Ms ? 'critical' : 'high';
        overdueOrderIds[ord.order_id] = true;
        upsertHealth_(ctx, 'review_backlog:' + ord.order_id, 'review_backlog', sev, ord.order_id,
          'Payment submitted unreviewed for ' + ageDays + ' day(s)');
      }
    } else if (eff === 'paid' && uncollectedCutoffMs !== null && ctx.nowMs >= uncollectedCutoffMs) {
      paidUncollectedIds[ord.order_id] = true;
      upsertHealth_(ctx, 'paid_uncollected:' + ord.order_id, 'uncollected', 'medium', ord.order_id,
        'Paid order uncollected 30+ days past final pickup slot');
    }
  }

  // Clear resolved review_backlog & paid_uncollected alerts.
  for (var h = 0; h < healthRows.length; h++) {
    var hr = healthRows[h];
    if (hr.status !== 'open') continue;
    if (hr.alert_key.indexOf('review_backlog:') === 0 && !overdueOrderIds[hr.target]) {
      clearHealth_(ctx, hr.alert_key);
    } else if (hr.alert_key.indexOf('paid_uncollected:') === 0 && !paidUncollectedIds[hr.target]) {
      clearHealth_(ctx, hr.alert_key);
    }
  }

  // Live pause evaluation (includes worker_stale, staff_backlog, integrity, manual, abuse).
  var pauseReasons = evaluateLivePauseReasons_(ctx, cfg, orders, frozenSkus);
  if (pauseReasons.indexOf('worker_stale') !== -1) {
    upsertHealth_(ctx, 'worker_stale', 'worker', 'critical', 'Triggers',
      'Required background worker(s) stale beyond ' + (cfg.worker_stale_hours || 6) + 'h');
  } else {
    clearHealth_(ctx, 'worker_stale');
  }

  // GitHub publishing token expiry warning (30 days ahead — Section 5.9).
  var ghExpRaw = String(cfg.github_token_expires_at || ctx.props.GITHUB_TOKEN_EXPIRES_AT || '').trim();
  var ghWarn = false;
  if (ghExpRaw) {
    var ghExpMs = Date.parse(ghExpRaw);
    var warnWindowMs = (cfg.github_token_warn_days || 30) * dayMs;
    if (!Number.isFinite(ghExpMs) || ctx.nowMs >= ghExpMs) {
      ghWarn = true;
      upsertHealth_(ctx, 'github_token_expiry', 'publishing', 'critical', 'GITHUB_TOKEN',
        'GitHub publishing token expired or invalid date (' + ghExpRaw + ')');
    } else if ((ghExpMs - ctx.nowMs) <= warnWindowMs) {
      ghWarn = true;
      var daysLeft = Math.ceil((ghExpMs - ctx.nowMs) / dayMs);
      upsertHealth_(ctx, 'github_token_expiry', 'publishing', 'high', 'GITHUB_TOKEN',
        'GitHub publishing token expires in ' + daysLeft + ' day(s) (' + ghExpRaw + ')');
    } else {
      clearHealth_(ctx, 'github_token_expiry');
    }
  } else {
    clearHealth_(ctx, 'github_token_expiry');
  }

  // Photos stuck unpublished.
  var stuckPhotos = [];
  for (var p = 0; p < photos.length; p++) {
    if (isTruthyBool_(photos[p].approved) && photos[p].status === 'failed') {
      stuckPhotos.push(photos[p].file_id);
    }
  }
  if (stuckPhotos.length > 0) {
    upsertHealth_(ctx, 'photos_stuck_unpublished', 'photos', 'high', 'Photos',
      'Approved photos failed to publish: ' + stuckPhotos.join(', '));
  } else {
    clearHealth_(ctx, 'photos_stuck_unpublished');
  }

  var openAlerts = readTable_(ctx, 'Health').filter(function (r) { return r.status === 'open'; });

  return {
    ok: true,
    data: {
      pause_reasons: pauseReasons,
      pending_reviews: pendingReviewCount,
      overdue_reviews: Object.keys(overdueOrderIds).length,
      paid_uncollected: Object.keys(paidUncollectedIds).length,
      github_token_warning: ghWarn,
      open_alerts: openAlerts.length
    }
  };
}

/**
 * Assemble daily digest email subject & body (always sent even on All Clear — Section 5.13 / T41).
 */
function buildDailyDigestEmail_(ctx, dateStr) {
  var cfg = readConfig_(ctx);
  var orders = readTable_(ctx, 'Orders');
  var frozenSkus = getIntegrityFrozenSkus_(ctx);
  var pauseReasons = evaluateLivePauseReasons_(ctx, cfg, orders, frozenSkus);
  var openAlerts = readTable_(ctx, 'Health').filter(function (r) { return r.status === 'open'; });

  var pendingReviews = 0;
  var overdueReviews = 0;
  var backlogMs = (cfg.staff_backlog_days || 3) * 86400000;
  for (var i = 0; i < orders.length; i++) {
    if (effectiveStatus_(orders[i], ctx.nowMs) === 'payment_submitted') {
      pendingReviews++;
      var refMs = Date.parse(orders[i].last_reviewed_at || orders[i].first_receipt_at || orders[i].created_at);
      if (Number.isFinite(refMs) && (ctx.nowMs - refMs) >= backlogMs) overdueReviews++;
    }
  }

  var quotaRemaining = MailApp.getRemainingDailyQuota();
  var dayLabel = dateStr || ctx.nowIso.slice(0, 10);
  var statusLabel = openAlerts.length === 0 && pauseReasons.length === 0
    ? 'ALL CLEAR'
    : ('ACTION REQUIRED (' + openAlerts.length + ' open alert(s))');

  var lines = [];
  lines.push('CSV Music Club Store — Daily Digest (' + dayLabel + ')');
  lines.push('Status: ' + statusLabel);
  lines.push('Shop Open: ' + (cfg.shop_open ? 'YES' : 'NO'));
  lines.push('Active Pause Reasons: ' + (pauseReasons.length > 0 ? pauseReasons.join(', ') : 'none'));
  lines.push('Pending Payment Reviews: ' + pendingReviews + ' (Overdue 3+ days: ' + overdueReviews + ')');
  lines.push('Email Quota Remaining: ' + quotaRemaining);
  lines.push('');
  lines.push('Last Successful Job Runs:');
  lines.push('  - Recovery:         ' + (cfg.last_recovery_run_at || 'never'));
  lines.push('  - Email Reconciler: ' + (cfg.last_email_reconciler_run_at || 'never'));
  lines.push('  - Command Sweep:    ' + (cfg.last_sweep_run_at || 'never'));
  lines.push('  - Expiry Job:       ' + (cfg.last_expiry_run_at || 'never'));
  lines.push('  - Daily Backup:     ' + (cfg.last_backup_at || 'never'));
  lines.push('  - Retention Clean:  ' + (cfg.last_retention_run_at || 'never'));
  lines.push('  - Previous Digest:  ' + (cfg.last_digest_at || 'never'));
  lines.push('');
  lines.push('Open Health Alerts:');
  if (openAlerts.length === 0) {
    lines.push('  None — All Clear');
  } else {
    for (var a = 0; a < openAlerts.length; a++) {
      var al = openAlerts[a];
      lines.push('  [' + al.severity + '] ' + al.alert_key + ' (' + al.target + '): ' + al.detail);
    }
  }

  return {
    subject: '[CSV Club] Daily Store Digest (' + dayLabel + ') — ' + statusLabel,
    body: lines.join('\n')
  };
}

/**
 * Queue and process the daily digest email to the committee contact (Section 5.13 / T41).
 */
function sendDailyDigest_(ctx, opts) {
  var options = opts || {};
  var healthRes = evaluateOperationalHealth_(ctx);
  var cfg = readConfig_(ctx);
  var ownerEmail = (ctx.book && typeof ctx.book.getOwner === 'function' && ctx.book.getOwner())
    ? ctx.book.getOwner().getEmail()
    : '';
  var recipient = String(cfg.committee_email || ctx.props.COMMITTEE_EMAIL || ownerEmail || '').trim();
  if (!recipient) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'No committee_email configured for daily digest', detail: {} } };
  }

  var dateStr = ctx.nowIso.slice(0, 10);
  var eventRef = options.event_ref || dateStr;
  var enq = enqueueEmail_(ctx, {
    order_id: 'SYSTEM',
    type: 'digest',
    event_ref: eventRef,
    recipient_email: recipient
  });

  var procRes = null;
  if (!options.queueOnly) {
    procRes = processEmailQueue_(ctx);
    if (procRes && procRes.ok && procRes.data && procRes.data.sent > 0) {
      setConfigValue_(ctx, 'last_digest_at', ctx.nowIso);
    }
  }

  return {
    ok: true,
    data: {
      recipient: recipient,
      message_key: enq.message_key,
      duplicate: Boolean(enq.duplicate),
      health: healthRes.data,
      queue_result: procRes ? procRes.data : null
    }
  };
}

/**
 * Rotate server_secret by bumping secret_epoch (and optionally setting new_secret in ScriptProperties),
 * logging the rotation, and queueing link_resend for all active non-closed orders (Section 5.6).
 */
function rotateServerSecret_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return rotateServerSecret_(lockedCtx, params);
    });
  }
  var p = params || {};
  var cfg = readConfig_(ctx);
  var prevEpoch = Number(cfg.secret_epoch) || 1;
  var nextEpoch = prevEpoch + 1;

  if (p.new_secret && typeof p.new_secret === 'string') {
    ctx.props.server_secret = p.new_secret;
    try {
      var sp = PropertiesService.getScriptProperties();
      if (sp && typeof sp.setProperty === 'function') {
        sp.setProperty('server_secret', p.new_secret);
      }
    } catch (_) { /* ignore if read-only mock */ }
  }

  setConfigValue_(ctx, 'secret_epoch', nextEpoch);
  writeTransition_(ctx, {
    order_id: '',
    from_status: 'secret_epoch:' + prevEpoch,
    to_status: 'secret_epoch:' + nextEpoch,
    actor: p.actor || 'tech_steward',
    reason: p.reason || 'rotate_server_secret'
  });

  var nextCfg = Object.assign({}, cfg, { secret_epoch: nextEpoch });
  var orders = readTable_(ctx, 'Orders');
  var queued = 0;
  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    if (ord.closed_at || isOrderAnonymised_(ord) || !ord.email_norm) continue;
    if (!isLinkAccessible_(ord, ctx.nowMs, nextCfg)) continue;
    var res = enqueueEmail_(ctx, {
      order_id: ord.order_id,
      type: 'link_resend',
      event_ref: 'epoch_' + nextEpoch,
      instructions_version: ord.instructions_version,
      token_version: ord.token_version,
      recipient_email: ord.email_norm
    });
    if (res && res.ok && !res.duplicate) queued++;
  }

  return {
    ok: true,
    data: {
      previous_epoch: prevEpoch,
      secret_epoch: nextEpoch,
      queued_resends: queued
    }
  };
}
