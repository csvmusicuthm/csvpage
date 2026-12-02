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
 * Scheduled 5-minute worker: recovery, command sweep, orphan receipt cleanup,
 * email reconciler + queue processor, destination & tab integrity, and Health.
 */
function triggerSweepAndReconcile() {
  var ctx = createExecContext_();
  var compat = checkSchemaCompatibility_(ctx);
  if (!compat.ok) return compat;

  var rec = runRecovery_(ctx);
  if (rec && rec.ok !== false) setConfigValue_(ctx, 'last_recovery_run_at', ctx.nowIso);

  var sweep = sweepCommands_(ctx);
  if (sweep && sweep.ok) setConfigValue_(ctx, 'last_sweep_run_at', ctx.nowIso);

  reconcileOrphanReceipts_(ctx);

  var emailRec = reconcileEmails_(ctx);
  if (emailRec && emailRec.ok) setConfigValue_(ctx, 'last_email_reconciler_run_at', ctx.nowIso);

  processEmailQueue_(ctx);
  verifyDestinationsIntegrity_(ctx);
  checkSystemTabIntegrity_(ctx);
  evaluateOperationalHealth_(ctx);
  setConfigValue_(ctx, 'last_worker_run_at', ctx.nowIso);

  if (typeof refreshDashboard_ === 'function') {
    try { refreshDashboard_(ctx); } catch (_) { /* non-fatal */ }
  }
  return { ok: true };
}

/**
 * Scheduled 15-minute worker: persist expired pending_payment orders & evaluate closures.
 */
function triggerPersistExpired() {
  var ctx = createExecContext_();
  var compat = checkSchemaCompatibility_(ctx);
  if (!compat.ok) return compat;

  var exp = persistExpiredOrders_(ctx);
  if (exp && exp.ok) setConfigValue_(ctx, 'last_expiry_run_at', ctx.nowIso);
  evaluateOrderClosures_(ctx);
  return { ok: true };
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
 * Scheduled daily 08:00 MYT worker: always-sent committee digest email.
 */
function triggerDailyDigest() {
  var ctx = createExecContext_();
  var compat = checkSchemaCompatibility_(ctx);
  if (!compat.ok) return compat;
  return sendDailyDigest_(ctx);
}

/**
 * Installable onEdit trigger entrypoint for staff command tabs (Section 5.12).
 */
function triggerOnEdit(e) {
  handleStaffEdit_(e);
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
  ScriptApp.newTrigger('triggerDailyBackup').timeBased().everyDays(1).atHour(3).create();
  ScriptApp.newTrigger('triggerRetentionCleanup').timeBased().everyDays(1).atHour(4).create();
  ScriptApp.newTrigger('triggerDailyDigest').timeBased().everyDays(1).atHour(8).create();

  if (c.book) {
    ScriptApp.newTrigger('triggerOnEdit').forSpreadsheet(c.book).onEdit().create();
  }

  return {
    ok: true,
    data: {
      deleted_previous: deleted,
      installed: MANAGED_TRIGGER_HANDLERS_.slice()
    }
  };
}
