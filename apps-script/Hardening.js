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
  var effAllocs = getEffectiveAllocations_(allocs, txns, getOpsStatusMap_(ops));
  var allocsByOrder = groupAllocationsByOrder_(effAllocs);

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

    var balances = computeOrderBalances_(ord, eff, allocsByOrder[ord.order_id] || []);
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
  var trashedUploadIds = {};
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
        trashedUploadIds[up.upload_id] = true;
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

    var latestUploads = readTable_(lctx, 'UploadLog');
    for (var d = 0; d < latestUploads.length; d++) {
      if (trashedUploadIds[latestUploads[d].upload_id]) {
        updateRowFields_(lctx, 'UploadLog', latestUploads[d]._rowIndex, {
          status: 'deleted_retention',
          file_id: ''
        });
        receiptsDeleted++;
      }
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
    withScriptLock_({ ctx: ctx }, function (lctx) {
      upsertHealth_(lctx, 'backup_error', 'backup', 'high', 'Backups', 'BACKUP_FOLDER_ID not configured');
    });
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'BACKUP_FOLDER_ID not configured', detail: {} } };
  }

  var spreadsheetId = ctx.props.SPREADSHEET_ID || (ctx.book && typeof ctx.book.getId === 'function' ? ctx.book.getId() : '');
  if (!spreadsheetId) {
    withScriptLock_({ ctx: ctx }, function (lctx) {
      upsertHealth_(lctx, 'backup_error', 'backup', 'high', 'Backups', 'SPREADSHEET_ID not configured for backup');
    });
    return { ok: false, error: { code: 'BACKUP_FAILED', message: 'SPREADSHEET_ID not configured', detail: {} } };
  }

  var maxCopies = Number(cfg.backup_max_copies) > 0 ? Number(cfg.backup_max_copies) : 28;
  var nowDate = new Date(ctx.nowMs);
  var dateStamp = formatSheetDate_(nowDate);
  var timeStamp = formatSheetTime_(nowDate).replace(':', '');
  var copyName = 'CSV-Store-Backup-' + dateStamp + '-' + timeStamp;
  var createdId = '';
  var prunedCount = 0;

  try {
    var folder = DriveApp.getFolderById(backupFolderId);
    var sourceFile = DriveApp.getFileById(String(spreadsheetId));
    if (!sourceFile || typeof sourceFile.makeCopy !== 'function') {
      throw new Error('SPREADSHEET_COPY_UNSUPPORTED');
    }
    var copyFile = sourceFile.makeCopy(copyName, folder);
    if (!copyFile || !copyFile.getId()) {
      throw new Error('BACKUP_COPY_FAILED');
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
    withScriptLock_({ ctx: ctx }, function (lctx) {
      upsertHealth_(lctx, 'backup_error', 'backup', 'high', 'Backups', errMsg);
    });
    return { ok: false, error: { code: 'BACKUP_FAILED', message: errMsg, detail: {} } };
  }

  var lockRes = withScriptLock_({ ctx: ctx }, function (lctx) {
    setConfigValue_(lctx, 'last_backup_at', lctx.nowIso);
    clearHealth_(lctx, 'backup_error');
    return { ok: true };
  });
  if (lockRes && lockRes.busy) {
    return { ok: false, error: { code: 'BUSY', message: 'Backup created but Config update busy', detail: { backup_file_id: createdId } } };
  }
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
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return evaluateOperationalHealth_(lockedCtx);
    });
  }

  checkSchemaCompatibility_(ctx);
  var cfg = readConfig_(ctx);
  var orders = readTable_(ctx, 'Orders');
  var slots = readTable_(ctx, 'Slots');
  var photos = readTable_(ctx, 'Photos');
  var healthRows = readTable_(ctx, 'Health');
  var frozenSkus = getIntegrityFrozenSkus_(ctx);

  // Record negative-stock shortages in Health (Section 5.3, 5.13).
  var availMap = computeAvailability_(ctx, { orders: orders, recordHealth: true });
  var bundleRows = readTable_(ctx, 'Bundles');
  var bundleCompRows = readTable_(ctx, 'BundleComponents');
  var merchRows = readTable_(ctx, 'Merch');
  var merchByItem = indexMerchByItem_(merchRows);
  var compsByBundle = indexBundleComponents_(bundleCompRows);
  var shortageBundleIds = {};
  for (var b = 0; b < bundleRows.length; b++) {
    var bRow = bundleRows[b];
    if (!isTruthyBool_(bRow.active)) continue;
    var bid = String(bRow.bundle_id || '').trim();
    if (!bid) continue;
    var bComps = compsByBundle[bid] || [];
    var negSkus = [];
    var seenNeg = {};
    for (var bc = 0; bc < bComps.length; bc++) {
      var itemRows = merchByItem[String(bComps[bc].component_item_id || '').trim()] || [];
      for (var ir = 0; ir < itemRows.length; ir++) {
        var sid = String(itemRows[ir].sku_id || '').trim();
        var av = availMap[sid];
        if (av && av.rawAvailable !== null && av.rawAvailable < 0 && !seenNeg[sid]) {
          seenNeg[sid] = true;
          negSkus.push(sid + '(' + av.rawAvailable + ')');
        }
      }
    }
    if (negSkus.length > 0) {
      shortageBundleIds[bid] = true;
      upsertHealth_(ctx, 'bundle_shortage:' + bid, 'shortage', 'high', bid,
        'Bundle component SKU(s) have negative availability: ' + negSkus.join(', '));
    }
  }

  var dayMs = 86400000;
  var d3Ms = (cfg.staff_backlog_days || 3) * dayMs;
  var d5Ms = (cfg.reminder_d5_days || 5) * dayMs;
  var uncollectedDays = cfg.uncollected_warn_days || 30;

  var overdueOrderIds = {};
  var paidUncollectedIds = {};
  var activeOrderFlagKeys = {};
  var pendingReviewCount = 0;

  var trackedOrderFlags = {
    late_receipt: 'high',
    unreconciled_payment: 'high',
    refund_owed: 'high',
    cancel_requested: 'medium',
    needs_new_slot: 'medium'
  };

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
    ? maxSlotEndMs + uncollectedDays * dayMs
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
        'Paid order uncollected ' + uncollectedDays + '+ days past final pickup slot');
    }

    if (!ord.closed_at) {
      var ordFlags = parseFlags_(ord.flags);
      for (var flIdx = 0; flIdx < ordFlags.length; flIdx++) {
        var fl = ordFlags[flIdx];
        if (trackedOrderFlags[fl]) {
          var fk = 'order_flag:' + fl + ':' + ord.order_id;
          activeOrderFlagKeys[fk] = true;
          upsertHealth_(ctx, fk, 'order_flag', trackedOrderFlags[fl], ord.order_id,
            'Order ' + ord.order_id + ' has unresolved flag: ' + fl);
        }
      }
    }
  }

  // Clear resolved review_backlog, paid_uncollected, and order_flag alerts.
  for (var h = 0; h < healthRows.length; h++) {
    var hr = healthRows[h];
    if (hr.status !== 'open') continue;
    if (hr.alert_key.indexOf('review_backlog:') === 0 && !overdueOrderIds[hr.target]) {
      clearHealth_(ctx, hr.alert_key);
    } else if (hr.alert_key.indexOf('paid_uncollected:') === 0 && !paidUncollectedIds[hr.target]) {
      clearHealth_(ctx, hr.alert_key);
    } else if (hr.alert_key.indexOf('order_flag:') === 0 && !activeOrderFlagKeys[hr.alert_key]) {
      clearHealth_(ctx, hr.alert_key);
    } else if (hr.alert_key.indexOf('bundle_shortage:') === 0 && !shortageBundleIds[hr.target]) {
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

  // GitHub publishing token expiry warning (30 days ahead — Section 5.9;
  // Script Properties takes precedence over Config per v1.2 §6.3 / D37 / T79).
  var ghProbeStatus = String((ctx.props && ctx.props.GITHUB_TOKEN_PROBE_STATUS) || '').trim();
  var ghExpRaw = String((ctx.props && ctx.props.GITHUB_TOKEN_EXPIRES_AT) || cfg.github_token_expires_at || '').trim();
  var ghWarn = false;
  if (ghProbeStatus === 'expired_401') {
    ghWarn = true;
    upsertHealth_(ctx, 'github_token_expiry', 'publishing', 'critical', 'GITHUB_TOKEN',
      'GitHub publishing token expired or revoked (HTTP 401)');
  } else if (ghExpRaw) {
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

  // Approved photos stuck unpublished (staged, approved, or failed).
  var stuckPhotos = [];
  for (var p = 0; p < photos.length; p++) {
    if (isTruthyBool_(photos[p].approved) && photos[p].status !== 'published') {
      stuckPhotos.push(photos[p].file_id + '(' + (photos[p].status || 'staged') + ')');
    }
  }
  if (stuckPhotos.length > 0) {
    upsertHealth_(ctx, 'photos_stuck_unpublished', 'photos', 'high', 'Photos',
      'Approved photos not yet published: ' + stuckPhotos.join(', '));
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
 * Normalize GitHub's `github-authentication-token-expiration` response header
 * (e.g. `2027-02-01 00:00:00 UTC` or `2027-02-01 08:00:00 +0800`) to ISO-8601 UTC.
 */
function normalizeGithubExpiryHeader_(rawHeader) {
  var s = String(rawHeader || '').trim();
  if (!s) return null;
  var isoCandidate = s;
  // Convert `YYYY-MM-DD HH:MM:SS UTC` -> `YYYY-MM-DDTHH:MM:SSZ`
  var mUtc = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})\s*UTC$/i);
  if (mUtc) {
    isoCandidate = mUtc[1] + 'T' + mUtc[2] + 'Z';
  } else {
    // Convert `YYYY-MM-DD HH:MM:SS +0800` -> `YYYY-MM-DDTHH:MM:SS+08:00`
    var mOff = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})\s*([+-])(\d{2}):?(\d{2})$/);
    if (mOff) {
      isoCandidate = mOff[1] + 'T' + mOff[2] + mOff[3] + mOff[4] + ':' + mOff[5];
    }
  }
  var ms = Date.parse(isoCandidate);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

/**
 * Case-insensitive extraction of `github-authentication-token-expiration` header.
 */
function extractGithubExpiryHeader_(headers) {
  if (!headers || typeof headers !== 'object') return '';
  var keys = Object.keys(headers);
  for (var i = 0; i < keys.length; i++) {
    if (String(keys[i]).toLowerCase() === 'github-authentication-token-expiration') {
      return String(headers[keys[i]] || '').trim();
    }
  }
  return '';
}

/**
 * Record GitHub token expiry header observed on any GitHub API response (v1.2 §6.3).
 */
function recordGithubTokenResponseMeta_(ctx, statusCode, headers) {
  var sp = PropertiesService.getScriptProperties();
  if (statusCode === 401) {
    sp.setProperty('GITHUB_TOKEN_PROBE_STATUS', 'expired_401');
    sp.setProperty('GITHUB_TOKEN_PROBE_AT', ctx.nowIso);
    if (ctx && ctx.props) {
      ctx.props.GITHUB_TOKEN_PROBE_STATUS = 'expired_401';
      ctx.props.GITHUB_TOKEN_PROBE_AT = ctx.nowIso;
    }
    return { state: 'expired_401', expires_at: null };
  }
  if (statusCode >= 200 && statusCode < 300) {
    var rawHdr = extractGithubExpiryHeader_(headers);
    var normIso = normalizeGithubExpiryHeader_(rawHdr);
    if (normIso) {
      sp.setProperty('GITHUB_TOKEN_EXPIRES_AT', normIso);
      sp.setProperty('GITHUB_TOKEN_PROBE_STATUS', 'ok');
      sp.setProperty('GITHUB_TOKEN_PROBE_AT', ctx.nowIso);
      if (ctx && ctx.props) {
        ctx.props.GITHUB_TOKEN_EXPIRES_AT = normIso;
        ctx.props.GITHUB_TOKEN_PROBE_STATUS = 'ok';
        ctx.props.GITHUB_TOKEN_PROBE_AT = ctx.nowIso;
      }
      return { state: 'ok', expires_at: normIso };
    }
    sp.setProperty('GITHUB_TOKEN_PROBE_STATUS', 'missing_header');
    sp.setProperty('GITHUB_TOKEN_PROBE_AT', ctx.nowIso);
    if (ctx && ctx.props) {
      ctx.props.GITHUB_TOKEN_PROBE_STATUS = 'missing_header';
      ctx.props.GITHUB_TOKEN_PROBE_AT = ctx.nowIso;
    }
    return { state: 'missing_header', expires_at: null };
  }
  return { state: 'error', expires_at: null };
}

/**
 * Daily GitHub token expiry probe (`GET https://api.github.com/rate_limit`).
 * Runs STRICTLY OUTSIDE ScriptLock (v1.2 §6.3, D23, D37, T79).
 */
function probeGithubTokenExpiry_(ctx) {
  var token = String((ctx && ctx.props && ctx.props.GITHUB_TOKEN) || '').trim();
  if (!token) {
    return { ok: true, data: { skipped: true, state: 'unconfigured' } };
  }

  var code = 0;
  var headers = {};
  var errMsg = '';
  try {
    var resp = UrlFetchApp.fetch('https://api.github.com/rate_limit', {
      method: 'get',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'csv-music-store'
      },
      muteHttpExceptions: true
    });
    code = resp.getResponseCode();
    headers = (typeof resp.getAllHeaders === 'function')
      ? resp.getAllHeaders()
      : (typeof resp.getHeaders === 'function' ? resp.getHeaders() : {});
  } catch (err) {
    errMsg = String(err && err.message ? err.message : 'NETWORK_ERROR');
  }

  if (code === 401 || (code >= 200 && code < 300)) {
    var meta = recordGithubTokenResponseMeta_(ctx, code, headers);
    if (hasOpenHealthAlert_(ctx, 'github_token_probe_failed')) {
      withScriptLock_({ ctx: ctx }, function (lctx) {
        clearHealth_(lctx, 'github_token_probe_failed');
      });
    }
    return { ok: true, data: { http_code: code, state: meta.state, expires_at: meta.expires_at } };
  }

  // Other failure (network, 403, 5xx): keep last stored expiry date and log in Health.
  withScriptLock_({ ctx: ctx }, function (lctx) {
    upsertHealth_(lctx, 'github_token_probe_failed', 'publishing', 'medium', 'GITHUB_TOKEN',
      'Daily GitHub token expiry probe failed (' + (errMsg || ('HTTP ' + code)) + ')');
  });
  return { ok: false, data: { http_code: code, state: 'error', error: errMsg || ('HTTP ' + code) } };
}

/**
 * Derive `/admin` Overview 45-day token expiry banner state (v1.2 §2.5, §6.3, T79).
 */
function computeGithubTokenBannerState_(ctx, cfg) {
  var token = String((ctx && ctx.props && ctx.props.GITHUB_TOKEN) || '').trim();
  var probeStatus = String((ctx && ctx.props && ctx.props.GITHUB_TOKEN_PROBE_STATUS) || '').trim();
  var expRaw = String((ctx && ctx.props && ctx.props.GITHUB_TOKEN_EXPIRES_AT) || (cfg && cfg.github_token_expires_at) || '').trim();
  var dayMs = 86400000;

  if (!token && !expRaw && !probeStatus) {
    return { state: 'unconfigured', show_banner: false, severity: 'none', expires_at: null, days_left: null, probe_status: '' };
  }
  if (probeStatus === 'expired_401') {
    return { state: 'expired', show_banner: true, severity: 'critical', expires_at: expRaw || null, days_left: 0, probe_status: probeStatus };
  }
  if (probeStatus === 'missing_header') {
    return { state: 'missing_header', show_banner: true, severity: 'warning', expires_at: null, days_left: null, probe_status: probeStatus };
  }
  if (expRaw) {
    var expMs = Date.parse(expRaw);
    if (!Number.isFinite(expMs) || ctx.nowMs >= expMs) {
      return { state: 'expired', show_banner: true, severity: 'critical', expires_at: expRaw, days_left: 0, probe_status: probeStatus || 'ok' };
    }
    var daysLeft = Math.ceil((expMs - ctx.nowMs) / dayMs);
    if (daysLeft <= 45) {
      return {
        state: 'expiring_soon',
        show_banner: true,
        severity: daysLeft <= 30 ? 'high' : 'warning',
        expires_at: expRaw,
        days_left: daysLeft,
        probe_status: probeStatus || 'ok'
      };
    }
    return { state: 'ok', show_banner: false, severity: 'none', expires_at: expRaw, days_left: daysLeft, probe_status: probeStatus || 'ok' };
  }
  return { state: 'ok', show_banner: false, severity: 'none', expires_at: null, days_left: null, probe_status: probeStatus };
}

/**
 * Format an ISO timestamp as MYT (`YYYY-MM-DD HH:mm MYT`) for digest readability.
 */
function formatDigestMytTime_(iso) {
  if (!iso) return 'never';
  var ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return String(iso);
  var d = new Date(ms);
  return formatSheetDate_(d) + ' ' + formatSheetTime_(d).slice(0, 5) + ' MYT';
}

/**
 * Assemble daily digest email subject, plain-text body, and bilingual inline-CSS htmlBody
 * (always sent even on All Clear — Section 5.13 / T41).
 */
function buildDailyDigestEmail_(ctx, dateStr) {
  var cfg = readConfig_(ctx);
  var orders = readTable_(ctx, 'Orders');
  var frozenSkus = getIntegrityFrozenSkus_(ctx);
  var pauseReasons = evaluateLivePauseReasons_(ctx, cfg, orders, frozenSkus);
  var openAlerts = readTable_(ctx, 'Health').filter(function (r) { return r.status === 'open'; });

  var pendingReviews = 0;
  var overdueReviews = 0;
  var paidCount = 0;
  var backlogMs = (cfg.staff_backlog_days || 3) * 86400000;
  for (var i = 0; i < orders.length; i++) {
    var eff = effectiveStatus_(orders[i], ctx.nowMs);
    if (eff === 'payment_submitted') {
      pendingReviews++;
      var refMs = Date.parse(orders[i].last_reviewed_at || orders[i].first_receipt_at || orders[i].created_at);
      if (Number.isFinite(refMs) && (ctx.nowMs - refMs) >= backlogMs) overdueReviews++;
    } else if (eff === 'paid' && !orders[i].closed_at) {
      paidCount++;
    }
  }

  var quotaRemaining = MailApp.getRemainingDailyQuota();
  var dayLabel = dateStr || formatSheetDate_(new Date(ctx.nowMs));
  var isAllClear = openAlerts.length === 0 && pauseReasons.length === 0;
  var statusLabel = isAllClear
    ? 'ALL CLEAR'
    : ('ACTION REQUIRED (' + openAlerts.length + ' open alert(s))');

  var shopStateText = !cfg.shop_open ? 'CLOSED' : (pauseReasons.length > 0 ? 'PAUSED' : 'OPEN');
  var pauseText = pauseReasons.length > 0 ? pauseReasons.join(', ') : 'none';

  var lines = [];
  lines.push('CSV Music Club Store — Daily Digest (' + dayLabel + ')');
  lines.push('Status: ' + statusLabel);
  lines.push('Shop Open: ' + (cfg.shop_open ? 'YES' : 'NO'));
  lines.push('Active Pause Reasons: ' + pauseText);
  lines.push('Pending Payment Reviews: ' + pendingReviews + ' (Overdue 3+ days: ' + overdueReviews + ')');
  lines.push('Paid / Awaiting Pickup: ' + paidCount);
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

  var spreadsheetId = String((ctx.props && ctx.props.SPREADSHEET_ID) || (ctx.book && typeof ctx.book.getId === 'function' ? ctx.book.getId() : '') || '').trim();
  var sheetUrl = spreadsheetId ? ('https://docs.google.com/spreadsheets/d/' + encodeURIComponent(spreadsheetId) + '/edit') : '';
  if (sheetUrl) {
    lines.push('');
    lines.push('Open Store Sheet: ' + sheetUrl);
  }

  var statusBannerHtml = isAllClear
    ? '<div style="margin:14px 0 18px 0;padding:12px 14px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;color:#065f46;font-size:14px;font-weight:700;">✓ 系统一切正常 · ALL CLEAR</div>'
    : '<div style="margin:14px 0 18px 0;padding:12px 14px;background:#fef2f2;border:1px solid #fecaca;border-radius:12px;color:#991b1b;font-size:14px;font-weight:700;">⚠ 需要处理 · ' + escapeHtml_(statusLabel) + '</div>';

  var shopBadgeColor = shopStateText === 'OPEN' ? '#065f46' : (shopStateText === 'PAUSED' ? '#92400e' : '#991b1b');
  var overdueColor = overdueReviews > 0 ? '#991b1b' : '#16181a';

  var alertsHtml = '';
  if (openAlerts.length === 0) {
    alertsHtml = '<div style="padding:10px 12px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;color:#065f46;font-size:13px;">✓ None — All Clear</div>';
  } else {
    var alertItems = [];
    for (var ah = 0; ah < openAlerts.length; ah++) {
      var item = openAlerts[ah];
      var sev = String(item.severity || 'medium').toUpperCase();
      var sevBg = sev === 'CRITICAL' ? '#991b1b' : (sev === 'HIGH' ? '#dc2626' : '#d97706');
      alertItems.push(
        '<div style="padding:10px 12px;margin-bottom:8px;background:#fef2f2;border:1px solid #fecaca;border-radius:10px;">' +
        '<div style="margin-bottom:4px;">' +
        '<span style="display:inline-block;padding:2px 7px;border-radius:6px;background:' + sevBg + ';color:#ffffff;font-size:11px;font-weight:700;margin-right:6px;">' + escapeHtml_(sev) + '</span>' +
        '<span style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;font-weight:700;color:#16181a;">' + escapeHtml_(item.alert_key) + '</span>' +
        (item.target ? (' <span style="font-size:12px;color:#5b5852;">(' + escapeHtml_(item.target) + ')</span>') : '') +
        '</div>' +
        '<div style="font-size:12px;line-height:1.45;color:#7f1d1d;">' + escapeHtml_(item.detail) + '</div>' +
        '</div>'
      );
    }
    alertsHtml = alertItems.join('');
  }

  var jobRows = [
    ['Recovery', formatDigestMytTime_(cfg.last_recovery_run_at)],
    ['Email Reconciler', formatDigestMytTime_(cfg.last_email_reconciler_run_at)],
    ['Command Sweep', formatDigestMytTime_(cfg.last_sweep_run_at)],
    ['Expiry Job', formatDigestMytTime_(cfg.last_expiry_run_at)],
    ['Daily Backup', formatDigestMytTime_(cfg.last_backup_at)],
    ['Retention Clean', formatDigestMytTime_(cfg.last_retention_run_at)],
    ['Previous Digest', formatDigestMytTime_(cfg.last_digest_at)]
  ];
  var jobsHtmlRows = '';
  for (var j = 0; j < jobRows.length; j++) {
    jobsHtmlRows += '<tr>' +
      '<td style="padding:3px 0;color:#5b5852;font-size:12px;">' + escapeHtml_(jobRows[j][0]) + '</td>' +
      '<td style="padding:3px 0;text-align:right;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;color:#16181a;">' + escapeHtml_(jobRows[j][1]) + '</td>' +
      '</tr>';
  }

  var ctaHtml = sheetUrl
    ? '<div style="text-align:center;margin:22px 0 14px 0;">' +
      '<a href="' + escapeHtml_(sheetUrl) + '" style="display:inline-block;background:#1d6e8c;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 28px;border-radius:24px;">打开管理表格 / Open Store Sheet</a>' +
      '</div>' +
      '<p style="margin:10px 0 0 0;font-size:12px;line-height:1.5;color:#5b5852;text-align:center;">' +
      '如果按钮无法点击，请<a href="' + escapeHtml_(sheetUrl) + '" style="color:#1d6e8c;">点击此处打开表格</a> / If the button doesn\'t work, <a href="' + escapeHtml_(sheetUrl) + '" style="color:#1d6e8c;">open the Store Sheet here</a>.' +
      '</p>'
    : '';

  var htmlBody = '' +
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,\'Noto Sans SC\',sans-serif;background:#f4f6f7;padding:24px 12px;color:#16181a;">' +
    '<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dde1e3;border-radius:16px;padding:24px;">' +
    '<div style="font-size:16px;font-weight:700;color:#1d6e8c;margin-bottom:6px;">敦大心语轩音乐坊 · CSV Music Club</div>' +
    '<div style="font-size:18px;font-weight:700;color:#16181a;">每日系统健康报告 · Daily Store Digest</div>' +
    '<div style="font-size:13px;color:#5b5852;margin-top:2px;">' + escapeHtml_(dayLabel) + '</div>' +
    statusBannerHtml +
    '<table style="width:100%;border-collapse:collapse;border-top:1px solid #dde1e3;border-bottom:1px solid #dde1e3;padding:8px 0;">' +
    '<tr><td style="padding:5px 0;color:#5b5852;font-size:13px;">商店状态 / Shop Status</td><td style="padding:5px 0;text-align:right;font-weight:700;font-size:13px;color:' + shopBadgeColor + ';">' + escapeHtml_(shopStateText) + '</td></tr>' +
    '<tr><td style="padding:5px 0;color:#5b5852;font-size:13px;">暂停原因 / Pause Reasons</td><td style="padding:5px 0;text-align:right;font-size:13px;">' + escapeHtml_(pauseText) + '</td></tr>' +
    '<tr><td style="padding:5px 0;color:#5b5852;font-size:13px;">待核对付款 / Pending Reviews</td><td style="padding:5px 0;text-align:right;font-weight:700;font-size:13px;color:' + overdueColor + ';">' + pendingReviews + ' (Overdue 3+d: ' + overdueReviews + ')</td></tr>' +
    '<tr><td style="padding:5px 0;color:#5b5852;font-size:13px;">待取货订单 / Awaiting Pickup</td><td style="padding:5px 0;text-align:right;font-weight:700;font-size:13px;">' + paidCount + '</td></tr>' +
    '<tr><td style="padding:5px 0;color:#5b5852;font-size:13px;">今日剩余邮件配额 / Email Quota</td><td style="padding:5px 0;text-align:right;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;">' + escapeHtml_(String(quotaRemaining)) + '</td></tr>' +
    '</table>' +
    '<div style="margin:18px 0 8px 0;font-size:13px;font-weight:700;color:#16181a;">系统警报 / Open Health Alerts</div>' +
    alertsHtml +
    '<div style="margin:18px 0 8px 0;font-size:13px;font-weight:700;color:#16181a;">定时任务记录 / Last Successful Job Runs</div>' +
    '<table style="width:100%;border-collapse:collapse;border-top:1px solid #dde1e3;border-bottom:1px solid #dde1e3;padding:6px 0;">' +
    jobsHtmlRows +
    '</table>' +
    ctaHtml +
    '</div>' +
    '</div>';

  var subject = isAllClear
    ? ('【敦大心语轩音乐坊】每日健康报告 (' + dayLabel + ') — 一切正常 | Daily Digest — ALL CLEAR')
    : ('【敦大心语轩音乐坊】每日健康报告 (' + dayLabel + ') — 需要处理 | Daily Digest — ACTION REQUIRED (' + openAlerts.length + ' open alert(s))');

  return {
    subject: subject,
    body: lines.join('\n'),
    htmlBody: htmlBody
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

  var dateStr = formatSheetDate_(new Date(ctx.nowMs));
  var eventRef = options.event_ref || dateStr;
  var enq = withScriptLock_({ ctx: ctx }, function (lctx) {
    return enqueueEmail_(lctx, {
      order_id: 'SYSTEM',
      type: 'digest',
      event_ref: eventRef,
      recipient_email: recipient
    });
  });
  if (enq && enq.busy) {
    return { ok: false, error: { code: 'BUSY', message: 'Server is busy; digest enqueue deferred', detail: {} } };
  }

  var procRes = null;
  if (!options.queueOnly && (typeof canCurrentUserSendEmails_ !== 'function' || canCurrentUserSendEmails_(ctx))) {
    procRes = processEmailQueue_(ctx);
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
 * Rotate server_secret by persisting new_secret to ScriptProperties, bumping secret_epoch,
 * logging the rotation, and queueing link_resend for all active non-closed orders (Section 5.6).
 */
function rotateServerSecret_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return rotateServerSecret_(lockedCtx, params);
    });
  }
  var p = params || {};
  var newSecret = typeof p.new_secret === 'string' ? p.new_secret.trim() : '';
  if (!newSecret || newSecret.length < 16) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'new_secret (minimum 16 characters) is required for secret rotation',
        detail: {}
      }
    };
  }

  try {
    var sp = PropertiesService.getScriptProperties();
    if (!sp || typeof sp.setProperty !== 'function') {
      throw new Error('ScriptProperties.setProperty unavailable');
    }
    sp.setProperty('server_secret', newSecret);
  } catch (err) {
    return {
      ok: false,
      error: {
        code: 'SECRET_PERSIST_FAILED',
        message: 'Failed to persist new server_secret: ' + String(err && err.message ? err.message : err),
        detail: {}
      }
    };
  }
  ctx.props.server_secret = newSecret;

  var cfg = readConfig_(ctx);
  var prevEpoch = Number(cfg.secret_epoch) || 1;
  var nextEpoch = prevEpoch + 1;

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
