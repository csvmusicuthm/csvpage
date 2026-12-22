/**
 * @fileoverview Installable trigger entrypoints and idempotent trigger installer
 * for background workers, expiry persistence, daily backup, retention cleanup,
 * daily digest, and staff command onEdit.
 * Authority: handoff-v4.md Sections 5.9, 5.10, 5.12, 5.13.
 */

var MANAGED_TRIGGER_HANDLERS_ = [
  'triggerSweepAndReconcile',
  'triggerPersistExpired',
  'triggerDailyBackup',
  'triggerRetentionCleanup',
  'triggerDailyDigest',
  'triggerOnEdit'
];

/**
 * Persist a Config key/value under ScriptLock.
 */
function setConfigValueLocked_(ctx, key, value) {
  return withScriptLock_({ ctx: ctx }, function (lctx) {
    setConfigValue_(lctx, key, value);
    return { ok: true };
  });
}

/**
 * Persist multiple Config key/values under one ScriptLock acquisition.
 */
function setConfigValuesLocked_(ctx, pairs) {
  if (!pairs || Object.keys(pairs).length === 0) return { ok: true };
  return withScriptLock_({ ctx: ctx }, function (lctx) {
    setConfigValues_(lctx, pairs);
    return { ok: true };
  });
}

/**
 * Execute an isolated trigger step; logs failures to Health under ScriptLock
 * so a transient Drive/GitHub/Mail failure never aborts subsequent steps.
 */
function safeTriggerStep_(ctx, stepName, fn) {
  var alertKey = 'trigger_step_error:' + stepName;
  try {
    var res = fn();
    if (res && res.busy) {
      withScriptLock_({ ctx: ctx }, function (lctx) {
        upsertHealth_(lctx, alertKey, 'worker', 'medium', stepName, 'Step returned BUSY');
      });
      return { ok: false, busy: true };
    }
    if (res && res.ok === false) {
      var errText = res.error && res.error.message ? res.error.message : (res.error && res.error.code ? res.error.code : 'STEP_FAILED');
      withScriptLock_({ ctx: ctx }, function (lctx) {
        upsertHealth_(lctx, alertKey, 'worker', 'high', stepName, errText);
      });
      return { ok: false, result: res };
    }
    if (hasOpenHealthAlert_(ctx, alertKey)) {
      withScriptLock_({ ctx: ctx }, function (lctx) {
        clearHealth_(lctx, alertKey);
      });
    }
    return { ok: true, result: res };
  } catch (err) {
    var msg = String(err && err.message ? err.message : 'STEP_THREW');
    try {
      withScriptLock_({ ctx: ctx }, function (lctx) {
        upsertHealth_(lctx, alertKey, 'worker', 'high', stepName, msg);
      });
    } catch (_) { /* avoid masking isolation */ }
    return { ok: false, error: msg };
  }
}

/**
 * Scheduled 5-minute worker: recovery, command sweep, orphan receipt cleanup,
 * photo publisher, email reconciler + queue processor, destination & tab integrity,
 * Health evaluation, and Dashboard refresh.
 */
function triggerSweepAndReconcile() {
  var ctx = createExecContext_();
  var compat = checkSchemaCompatibility_(ctx);
  if (!compat.ok) return compat;

  var steps = {};

  var heartbeats = {};

  var recStep = safeTriggerStep_(ctx, 'runRecovery', function () {
    return runRecovery_(ctx);
  });
  steps.runRecovery = recStep.ok;
  if (recStep.ok) heartbeats.last_recovery_run_at = ctx.nowIso;

  var sweepStep = safeTriggerStep_(ctx, 'sweepCommands', function () {
    return sweepCommands_(ctx);
  });
  steps.sweepCommands = sweepStep.ok;
  if (sweepStep.ok) heartbeats.last_sweep_run_at = ctx.nowIso;

  var orphanStep = safeTriggerStep_(ctx, 'reconcileOrphanReceipts', function () {
    return reconcileOrphanReceipts_(ctx);
  });
  steps.reconcileOrphanReceipts = orphanStep.ok;

  if (ctx.props.GITHUB_REPO && ctx.props.GITHUB_TOKEN && ctx.props.PHOTO_STAGING_FOLDER_ID && typeof syncPhotos_ === 'function') {
    var photoStep = safeTriggerStep_(ctx, 'syncPhotos', function () {
      return syncPhotos_(ctx);
    });
    steps.syncPhotos = photoStep.ok;
  } else {
    steps.syncPhotos = 'skipped_unconfigured';
  }

  var emailRecStep = safeTriggerStep_(ctx, 'reconcileEmails', function () {
    return reconcileEmails_(ctx);
  });
  steps.reconcileEmails = emailRecStep.ok;
  if (emailRecStep.ok) heartbeats.last_email_reconciler_run_at = ctx.nowIso;

  if (typeof canCurrentUserSendEmails_ !== 'function' || canCurrentUserSendEmails_(ctx)) {
    var emailProcStep = safeTriggerStep_(ctx, 'processEmailQueue', function () {
      return processEmailQueue_(ctx);
    });
    steps.processEmailQueue = emailProcStep.ok;
  } else {
    steps.processEmailQueue = 'skipped_non_worker';
  }

  var destStep = safeTriggerStep_(ctx, 'verifyDestinationsIntegrity', function () {
    return withScriptLock_({ ctx: ctx }, function (lctx) {
      return verifyDestinationsIntegrity_(lctx);
    });
  });
  steps.verifyDestinationsIntegrity = destStep.ok;

  var tabStep = safeTriggerStep_(ctx, 'checkSystemTabIntegrity', function () {
    return withScriptLock_({ ctx: ctx }, function (lctx) {
      return checkSystemTabIntegrity_(lctx);
    });
  });
  steps.checkSystemTabIntegrity = tabStep.ok;

  if (recStep.ok && emailRecStep.ok) {
    heartbeats.last_worker_run_at = ctx.nowIso;
  }
  // Persist all heartbeat timestamps in a single lock BEFORE evaluateOperationalHealth_
  // so staleness checks observe fresh worker timestamps with at most one cache invalidation.
  if (Object.keys(heartbeats).length > 0) {
    setConfigValuesLocked_(ctx, heartbeats);
  }

  var healthStep = safeTriggerStep_(ctx, 'evaluateOperationalHealth', function () {
    return evaluateOperationalHealth_(ctx);
  });
  steps.evaluateOperationalHealth = healthStep.ok;

  if (typeof refreshDashboard_ === 'function') {
    var dashStep = safeTriggerStep_(ctx, 'refreshDashboard', function () {
      return refreshDashboard_(ctx);
    });
    steps.refreshDashboard = dashStep.ok;
  }

  return {
    ok: recStep.ok && emailRecStep.ok,
    steps: steps
  };
}

/**
 * Scheduled 15-minute worker: persist expired pending_payment orders & evaluate closures.
 */
function triggerPersistExpired() {
  var ctx = createExecContext_();
  var compat = checkSchemaCompatibility_(ctx);
  if (!compat.ok) return compat;

  var expStep = safeTriggerStep_(ctx, 'persistExpiredOrders', function () {
    return persistExpiredOrders_(ctx);
  });
  if (expStep.ok) setConfigValueLocked_(ctx, 'last_expiry_run_at', ctx.nowIso);

  var closeStep = safeTriggerStep_(ctx, 'evaluateOrderClosures', function () {
    return evaluateOrderClosures_(ctx);
  });
  return { ok: expStep.ok && closeStep.ok };
}

/**
 * Scheduled daily 03:00 MYT worker: dated Sheet backup with 28-copy cap.
 */
function triggerDailyBackup() {
  var ctx = createExecContext_();
  var compat = checkSchemaCompatibility_(ctx);
  if (!compat.ok) return compat;
  return runDailyBackup_(ctx);
}

/**
 * Scheduled daily 04:00 MYT worker: 90-day post-closure retention & anonymisation.
 */
function triggerRetentionCleanup() {
  var ctx = createExecContext_();
  var compat = checkSchemaCompatibility_(ctx);
  if (!compat.ok) return compat;
  return runRetentionCleanup_(ctx);
}

/**
 * Scheduled daily 08:00 MYT worker: GitHub token expiry probe (outside ScriptLock)
 * followed by always-sent committee digest email.
 */
function triggerDailyDigest() {
  var ctx = createExecContext_();
  var compat = checkSchemaCompatibility_(ctx);
  if (!compat.ok) return compat;
  if (typeof probeGithubTokenExpiry_ === 'function') {
    safeTriggerStep_(ctx, 'probeGithubTokenExpiry', function () {
      return probeGithubTokenExpiry_(ctx);
    });
  }
  return sendDailyDigest_(ctx);
}

/**
 * Optional standalone worker trigger for dedicated EMAIL_WORKER_EMAIL account.
 */
function triggerProcessEmailQueue() {
  var ctx = createExecContext_();
  if (typeof canCurrentUserSendEmails_ === 'function' && !canCurrentUserSendEmails_(ctx)) {
    return { ok: true, data: { sent: 0, suppressed: 0, deferred: 0, skipped: true, reason: 'EMAIL_WORKER_MISMATCH' } };
  }
  var compat = checkSchemaCompatibility_(ctx);
  if (!compat.ok) return compat;
  return processEmailQueue_(ctx);
}

/**
 * Installable onEdit trigger entrypoint for staff command tabs (Section 5.12).
 */
function triggerOnEdit(e) {
  var ctx = createExecContext_();
  var compat = checkSchemaCompatibility_(ctx);
  if (!compat.ok) return compat;
  handleStaffEdit_(e);
  return { ok: true };
}

/**
 * Helper: configure a daily time-based trigger in Asia/Kuala_Lumpur (MYT).
 */
function createDailyMytTrigger_(handlerName, hour) {
  var b = ScriptApp.newTrigger(handlerName).timeBased().everyDays(1).atHour(hour);
  if (typeof b.inTimezone === 'function') {
    b = b.inTimezone('Asia/Kuala_Lumpur');
  }
  b.create();
}

/**
 * Idempotently install all required installable triggers owned by the club account.
 * Run once by the club account after deployment/restore/rollback.
 */
function installTriggers_(ctx) {
  var c = ctx || createExecContext_();
  var existing = ScriptApp.getProjectTriggers();
  var deleted = 0;
  for (var i = 0; i < existing.length; i++) {
    var fn = existing[i].getHandlerFunction();
    if (MANAGED_TRIGGER_HANDLERS_.indexOf(fn) !== -1) {
      ScriptApp.deleteTrigger(existing[i]);
      deleted++;
    }
  }

  ScriptApp.newTrigger('triggerSweepAndReconcile').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('triggerPersistExpired').timeBased().everyMinutes(15).create();
  createDailyMytTrigger_('triggerDailyBackup', 3);
  createDailyMytTrigger_('triggerRetentionCleanup', 4);
  createDailyMytTrigger_('triggerDailyDigest', 8);

  var installed = [
    'triggerSweepAndReconcile',
    'triggerPersistExpired',
    'triggerDailyBackup',
    'triggerRetentionCleanup',
    'triggerDailyDigest'
  ];

  if (c.book) {
    ScriptApp.newTrigger('triggerOnEdit').forSpreadsheet(c.book).onEdit().create();
    installed.push('triggerOnEdit');
  }

  return {
    ok: true,
    data: {
      deleted_previous: deleted,
      installed: installed
    }
  };
}

/**
 * Public entrypoint for the Apps Script editor Run dropdown to install all triggers.
 */
function setupAllTriggers() {
  return installTriggers_();
}
