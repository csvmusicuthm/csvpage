/**
 * @fileoverview Staff Command Protocol (draft -> SUBMIT -> CommandLog capture -> applied/rejected),
 * installable onEdit handler, system-tab ID integrity checks, and sheet protection setup.
 * Authority: handoff-v4.md Sections 5.12, 10 (T33, T34, T37, T40, T55).
 */

var STAFF_COMMAND_TABS_ = ['PaymentEntries', 'AdjustmentRequests', 'Handover', 'Actions'];

var COMMAND_META_COLS_ = {
  row_id: true,
  submit: true,
  result: true,
  command_id: true,
  payload_hash: true
};

/**
 * Extract canonical input payload and SHA-256 hash for a staff command row.
 */
function canonicalCommandPayload_(ctx, tabName, row) {
  var handle = getTabHandle_(ctx, tabName);
  var payload = {};
  for (var i = 0; i < handle.headers.length; i++) {
    var col = handle.headers[i];
    if (COMMAND_META_COLS_[col]) continue;
    payload[col] = row[col] === undefined || row[col] === null ? '' : row[col];
  }
  var json = JSON.stringify(payload);
  var hash = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, json, Utilities.Charset.UTF_8));
  return { payload: payload, json: json, hash: hash };
}

/**
 * Assign stable row_id to any non-empty row on a staff command tab.
 */
function assignMissingRowIds_(ctx, tabName) {
  var rows = readTable_(ctx, tabName);
  var handle = getTabHandle_(ctx, tabName);
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (r.row_id) continue;
    var hasInput = false;
    for (var c = 0; c < handle.headers.length; c++) {
      var col = handle.headers[c];
      if (!COMMAND_META_COLS_[col] && r[col] !== '') {
        hasInput = true;
        break;
      }
    }
    if (hasInput) {
      var newId = generateId_('ROW');
      updateRowCell_(ctx, tabName, r._rowIndex, 'row_id', newId);
      r.row_id = newId;
    }
  }
  return rows;
}

/**
 * Dispatch a captured command payload once under ScriptLock.
 */
function dispatchCapturedCommand_(ctx, tabName, payload) {
  var actor = String(payload.self_reported_by || 'staff').trim() || 'staff';

  if (tabName === 'PaymentEntries') {
    var entryType = String(payload.entry_type || 'payment').trim().toLowerCase();
    var amountSen = Math.round(Number(payload.amount_rm) * 100);
    var allocSen = payload.alloc_amount_rm !== '' ? Math.round(Number(payload.alloc_amount_rm) * 100) : amountSen;
    if (entryType === 'refund') {
      return recordRefund_(ctx, {
        order_id: payload.order_id,
        amount_sen: allocSen,
        dest_id: payload.dest_id,
        bank_reference: payload.bank_reference,
        txn_time: payload.txn_time,
        reason: payload.reason,
        recorded_by: actor
      });
    }
    return recordPayment_(ctx, {
      dest_id: payload.dest_id,
      bank_reference: payload.bank_reference,
      amount_sen: amountSen,
      txn_time: payload.txn_time,
      recorded_by: actor,
      reason: payload.reason,
      allocations: [{ order_id: String(payload.order_id || '').trim(), amount_sen: allocSen }]
    });
  }

  if (tabName === 'AdjustmentRequests') {
    var delta = Number(payload.delta);
    var skuId = String(payload.sku_id || '').trim();
    var reason = String(payload.reason || '').trim();
    if (!skuId || !Number.isInteger(delta) || delta === 0 || !reason) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: 'sku_id, non-zero integer delta, and reason required', detail: {} } };
    }
    return adjustStock_(ctx, {
      type: 'adjust',
      entries: [{ sku_id: skuId, delta: delta, reason: reason }]
    });
  }

  if (tabName === 'Handover') {
    return markCollected_(ctx, {
      order_id: String(payload.order_id || '').trim(),
      pickup_code: String(payload.pickup_code || '').trim(),
      actor: actor
    });
  }

  if (tabName === 'Actions') {
    var act = String(payload.action || '').trim();
    var oid = String(payload.order_id || '').trim();
    var targetVal = String(payload.target_value || '').trim();
    var actReason = String(payload.reason || '').trim();
    switch (act) {
      case 'confirm_payment': return confirmPayment_(ctx, { order_id: oid, actor: actor, reason: actReason });
      case 'reject_receipt': return rejectReceipt_(ctx, { order_id: oid, actor: actor, reason: actReason });
      case 'mark_reviewed': return markReviewed_(ctx, { order_id: oid, actor: actor, note: actReason });
      case 'reinstate':
      case 'reinstate_order':
        return reinstateOrder_(ctx, { order_id: oid, target_status: targetVal || 'pending_payment', actor: actor, reason: actReason });
      case 'cancel':
      case 'cancel_order':
        return committeeCancel_(ctx, { order_id: oid, actor: actor, reason: actReason });
      case 'reissue_link': {
        var rLink = reissueLink_(ctx, { order_id: oid, actor: actor, reason: actReason });
        var linkEmailKey = '';
        if (rLink && rLink.ok && typeof enqueueEmail_ === 'function') {
          var ordForLink = readTable_(ctx, 'Orders').find(function (o) { return o.order_id === oid; });
          if (ordForLink && ordForLink.email_norm) {
            var enqLink = enqueueEmail_(ctx, {
              order_id: oid,
              type: 'link_resend',
              event_ref: generateId_('LR'),
              instructions_version: ordForLink.instructions_version,
              token_version: rLink.data.token_version,
              recipient_email: ordForLink.email_norm
            });
            if (enqLink && enqLink.ok && !enqLink.duplicate) {
              linkEmailKey = enqLink.message_key;
            }
          }
        }
        if (rLink && rLink.ok && rLink.data) {
          return { ok: true, data: { order_id: oid, token_version: rLink.data.token_version, email_message_key: linkEmailKey } };
        }
        return rLink;
      }
      case 'reissue_instructions': return reissueInstructions_(ctx, { order_id: oid, actor: actor, reason: actReason });
      case 'withdraw_destination': return withdrawDestination_(ctx, { dest_id: targetVal, actor: actor, reason: actReason });
      case 'assign_slot': return assignSlot_(ctx, { order_id: oid, slot_id: targetVal, actor: actor, reason: actReason });
      case 'override_flag': return overrideFlag_(ctx, { order_id: oid, flag: targetVal, reason: actReason, actor: actor });
      case 'void_entry': return targetVal.indexOf('TXN-') === 0
        ? voidEntry_(ctx, { txn_id: targetVal, reason: actReason, recorded_by: actor })
        : voidEntry_(ctx, { alloc_id: targetVal, reason: actReason, recorded_by: actor });
      case 'pause': return setPause_(ctx, { kind: targetVal || 'manual_pause', enabled: true, actor: actor, reason: actReason });
      case 'resume': return setPause_(ctx, { kind: targetVal || 'manual_pause', enabled: false, actor: actor, reason: actReason });
      case 'publish':
      case 'publish_changes':
        return publishSnapshot_(ctx);
      case 'sync_photos':
        return { ok: true, data: { sync_photos_requested: true } };
      default: return { ok: false, error: { code: 'INVALID_INPUT', message: 'Unknown action: ' + act, detail: {} } };
    }
  }

  return { ok: false, error: { code: 'INVALID_INPUT', message: 'Unknown command tab', detail: {} } };
}

/**
 * Re-locate row index by row_id (survives whole-table sorting — T34, T55).
 */
function findRowIndexByRowId_(ctx, tabName, rowId) {
  var rows = readTable_(ctx, tabName);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].row_id === rowId) return rows[i]._rowIndex;
  }
  return -1;
}

/**
 * Sweep all 4 staff command tabs under ScriptLock (Section 5.12 / T33, T55).
 * Captures SUBMIT rows into CommandLog, executes once, and ignores draft/already-captured rows.
 */
function sweepCommands_(ctx) {
  if (!ctx.lockHeld) {
    var sweepRes = withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return sweepCommands_(lockedCtx);
    });
    if (sweepRes && sweepRes.ok && sweepRes.data && sweepRes.data.sync_photos_requested && typeof syncPhotos_ === 'function') {
      sweepRes.data.sync_photos_result = syncPhotos_(createExecContext_({ nowMs: ctx.nowMs, spreadsheet: ctx.book }));
    }
    if (sweepRes && sweepRes.ok && sweepRes.data && Array.isArray(sweepRes.data.instant_email_keys) &&
        (typeof isEmailQueueOnly_ !== 'function' || !isEmailQueueOnly_(ctx)) &&
        typeof trySendSingleEmailNow_ === 'function') {
      var emailCtx = createExecContext_({ nowMs: ctx.nowMs, spreadsheet: ctx.book });
      for (var ek = 0; ek < sweepRes.data.instant_email_keys.length; ek++) {
        try {
          trySendSingleEmailNow_(emailCtx, sweepRes.data.instant_email_keys[ek]);
        } catch (_) { /* best-effort instant send; 5-min worker retries */ }
      }
    }
    return sweepRes;
  }

  var existingLogs = readTable_(ctx, 'CommandLog');
  var logByTabRow = {};
  for (var l = 0; l < existingLogs.length; l++) {
    logByTabRow[existingLogs[l].tab_name + ':' + existingLogs[l].row_id] = existingLogs[l];
  }

  var summary = { applied: 0, rejected: 0, tampered: 0, skipped_draft: 0, sync_photos_requested: false, instant_email_keys: [] };

  for (var t = 0; t < STAFF_COMMAND_TABS_.length; t++) {
    var tabName = STAFF_COMMAND_TABS_[t];
    var rows = assignMissingRowIds_(ctx, tabName);

    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!row.row_id) continue;

      var canon = canonicalCommandPayload_(ctx, tabName, row);
      var logKey = tabName + ':' + row.row_id;
      var logged = logByTabRow[logKey];

      if (logged) {
        // CommandLog is authoritative: never re-execute; flag post-processing edits in Health (T33, T55).
        if (logged.status === 'captured') {
          upsertHealth_(ctx, 'cmd_incomplete:' + logKey, 'command_incomplete', 'high', logKey,
            'Command captured in CommandLog without completion (command_id=' + logged.command_id + ')');
        }
        if (logged.payload_hash !== canon.hash) {
          summary.tampered++;
          upsertHealth_(ctx, 'cmd_tamper:' + logKey, 'command_tamper', 'high', logKey,
            'Processed command row modified after capture (command_id=' + logged.command_id + ')');
        }
        continue;
      }

      if (String(row.submit || '').trim().toUpperCase() !== 'SUBMIT') {
        summary.skipped_draft++;
        continue;
      }

      // Capture into CommandLog FIRST, then execute that captured payload once.
      var cmdId = generateId_('CMD');
      var logStartRow = appendRows_(ctx, 'CommandLog', [{
        command_id: cmdId,
        tab_name: tabName,
        row_id: row.row_id,
        payload_json: canon.json,
        payload_hash: canon.hash,
        submitted_at: ctx.nowIso,
        self_reported_by: String(row.self_reported_by || ''),
        status: 'captured',
        result_message: '',
        processed_at: ''
      }]);
      logByTabRow[logKey] = { command_id: cmdId, payload_hash: canon.hash, status: 'captured' };

      var res = dispatchCapturedCommand_(ctx, tabName, canon.payload);
      if (res && res.ok && res.data && res.data.sync_photos_requested) {
        summary.sync_photos_requested = true;
      }
      if (res && res.ok && res.data && res.data.email_message_key) {
        summary.instant_email_keys.push(res.data.email_message_key);
      }
      var status = (res && res.ok) ? 'applied' : 'rejected';
      var msg = (res && res.ok)
        ? 'APPLIED'
        : ('REJECTED: ' + (res && res.error ? (res.error.code + ' - ' + res.error.message) : 'ERROR'));

      if (status === 'applied') summary.applied++;
      else summary.rejected++;

      updateRowFields_(ctx, 'CommandLog', logStartRow, {
        status: status,
        result_message: msg,
        processed_at: ctx.nowIso
      });

      var currentIdx = findRowIndexByRowId_(ctx, tabName, row.row_id);
      if (currentIdx >= 2) {
        updateRowFields_(ctx, tabName, currentIdx, {
          result: msg,
          command_id: cmdId,
          payload_hash: canon.hash
        });
      }
    }
  }

  return { ok: true, data: summary };
}

/**
 * Installable onEdit trigger handler: only runs sweepCommands_ when a single cell
 * in a `submit` column on a staff command tab is set to SUBMIT (T55).
 */
function handleStaffEdit_(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  var tabName = sheet.getName();
  if (STAFF_COMMAND_TABS_.indexOf(tabName) === -1) return;
  if (e.range.getNumRows() !== 1 || e.range.getNumColumns() !== 1) return;
  var ctx = createExecContext_();
  var handle = getTabHandle_(ctx, tabName);
  if (e.range.getColumn() !== handle.colMap.submit + 1) return;
  if (String(e.value || '').trim().toUpperCase() !== 'SUBMIT') return;
  sweepCommands_(ctx);
}

/**
 * Detect missing or duplicate primary IDs on system tabs (Section 5.12 / T34).
 */
function checkSystemTabIntegrity_(ctx) {
  var idCols = {
    Orders: 'order_id',
    OrderLines: 'line_id',
    Operations: 'op_id',
    StockLedger: 'entry_id',
    BankTransactions: 'txn_id',
    Allocations: 'alloc_id',
    Merch: 'sku_id'
  };
  var issues = [];
  var tabs = Object.keys(idCols);
  for (var t = 0; t < tabs.length; t++) {
    var tab = tabs[t];
    var col = idCols[tab];
    var rows = readTable_(ctx, tab);
    var seen = {};
    for (var i = 0; i < rows.length; i++) {
      var id = String(rows[i][col] || '').trim();
      if (!id) {
        issues.push(tab + ':row_' + rows[i]._rowIndex + ':missing_' + col);
      } else if (seen[id]) {
        issues.push(tab + ':duplicate_' + col + ':' + id);
      } else {
        seen[id] = true;
      }
    }
  }
  if (issues.length > 0) {
    upsertHealth_(ctx, 'system_tab_id_integrity', 'integrity', 'critical', 'SystemTabs', issues.join('; '));
  } else {
    clearHealth_(ctx, 'system_tab_id_integrity');
  }
  return { ok: issues.length === 0, issues: issues };
}

/**
 * Apply restricted protections to system tabs and system columns on staff tabs (Section 5.12 / T40).
 * Flags advisory downgrade if executed interactively by the spreadsheet owner.
 */
function applySheetProtections_(ctx) {
  var protectedTabs = [
    'Orders', 'OrderLines', 'Operations', 'StockLedger', 'BankTransactions',
    'Allocations', 'UploadLog', 'EmailLog', 'TransitionLog', 'CommandLog',
    'Snapshots', 'Health'
  ];
  var protectedCount = 0;
  for (var i = 0; i < protectedTabs.length; i++) {
    var handle = getTabHandle_(ctx, protectedTabs[i]);
    if (typeof handle.sheet.protect === 'function') {
      var prot = handle.sheet.protect().setDescription('System tab: ' + protectedTabs[i]);
      prot.setWarningOnly(false);
      if (typeof prot.getEditors === 'function' && typeof prot.removeEditors === 'function') {
        prot.removeEditors(prot.getEditors());
      }
      protectedCount++;
    }
  }

  for (var s = 0; s < STAFF_COMMAND_TABS_.length; s++) {
    var sh = getTabHandle_(ctx, STAFF_COMMAND_TABS_[s]);
    if (typeof sh.sheet.protect === 'function') {
      var maxRows = typeof sh.sheet.getMaxRows === 'function' ? sh.sheet.getMaxRows() : Math.max(sh.sheet.getLastRow(), 1000);
      // Protect system output columns (row_id, result, command_id, payload_hash)
      var sysCols = ['row_id', 'result', 'command_id', 'payload_hash'];
      for (var c = 0; c < sysCols.length; c++) {
        var idx = sh.colMap[sysCols[c]];
        if (idx !== undefined) {
          var range = sh.sheet.getRange(1, idx + 1, maxRows, 1);
          var rp = range.protect().setDescription(STAFF_COMMAND_TABS_[s] + ':' + sysCols[c]);
          rp.setWarningOnly(false);
          if (typeof rp.getEditors === 'function' && typeof rp.removeEditors === 'function') {
            rp.removeEditors(rp.getEditors());
          }
          protectedCount++;
        }
      }
    }
  }

  var ownerEmail = typeof ctx.book.getOwner === 'function' && ctx.book.getOwner() ? ctx.book.getOwner().getEmail() : '';
  var activeEmail = (typeof Session !== 'undefined' && Session.getActiveUser) ? Session.getActiveUser().getEmail() : '';
  var advisoryDowngrade = Boolean(ownerEmail && activeEmail && ownerEmail === activeEmail);

  return { ok: true, data: { protections_applied: protectedCount, advisory_downgrade: advisoryDowngrade } };
}
