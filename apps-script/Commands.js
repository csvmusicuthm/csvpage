/**
 * @fileoverview Staff Command Protocol (draft -> SUBMIT -> CommandLog capture -> applied/rejected),
 * installable onEdit handler, system-tab ID integrity checks, and sheet protection setup.
 * Authority: handoff-v4.md Sections 5.12, 10 (T33, T34, T37, T40, T55).
 */

var STAFF_COMMAND_TABS_ = ['PaymentEntries', 'AdjustmentRequests', 'Handover', 'Actions'];

var WORKER_EDITABLE_TABS_ = {
  EmailLog: true,
  Health: true,
  Config: true,
  Dashboard: true
};

var BOOL_ENUM_ = ['TRUE', 'FALSE'];

var PHOTOS_STATUS_ENUM_ = ['staged', 'approved', 'published', 'failed', 'removed'];

var ACTIONS_ENUM_ = [
  'confirm_payment', 'reject_receipt', 'mark_reviewed',
  'reinstate', 'reinstate_order', 'cancel', 'cancel_order',
  'reissue_link', 'reissue_instructions', 'withdraw_destination',
  'assign_slot', 'override_flag', 'void_entry',
  'pause', 'resume', 'publish', 'publish_changes', 'sync_photos'
];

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
        typeof isEmailQueueOnly_ === 'function' && !isEmailQueueOnly_(ctx) &&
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
    Merch: 'sku_id',
    Slots: 'slot_id'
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
 * Idempotent: reuses/replaces existing protections instead of stacking duplicates, and
 * whitelists EMAIL_WORKER_EMAIL on worker-required tabs when configured.
 * Flags advisory downgrade if executed interactively by the spreadsheet owner.
 */
function applySheetProtections_(ctx) {
  var protectedTabs = [
    'Orders', 'OrderLines', 'Operations', 'StockLedger', 'BankTransactions',
    'Allocations', 'UploadLog', 'EmailLog', 'TransitionLog', 'CommandLog',
    'Snapshots', 'Health', 'Config', 'PaymentDestinations'
  ];
  var workerEmail = ctx && ctx.props && ctx.props.EMAIL_WORKER_EMAIL
    ? String(ctx.props.EMAIL_WORKER_EMAIL).trim()
    : '';
  var workerFullSweep = Boolean(
    ctx && ctx.props && String(ctx.props.EMAIL_WORKER_FULL_SWEEP || '').trim().toLowerCase() === 'true'
  );
  var sheetProtType = (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.ProtectionType && SpreadsheetApp.ProtectionType.SHEET)
    ? SpreadsheetApp.ProtectionType.SHEET
    : 'SHEET';
  var rangeProtType = (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.ProtectionType && SpreadsheetApp.ProtectionType.RANGE)
    ? SpreadsheetApp.ProtectionType.RANGE
    : 'RANGE';

  var protectedCount = 0;
  for (var i = 0; i < protectedTabs.length; i++) {
    var tabName = protectedTabs[i];
    var handle = getTabHandle_(ctx, tabName);
    if (typeof handle.sheet.protect === 'function') {
      var existingSheetProts = typeof handle.sheet.getProtections === 'function'
        ? handle.sheet.getProtections(sheetProtType)
        : [];
      var prot;
      if (existingSheetProts && existingSheetProts.length > 0) {
        prot = existingSheetProts[0];
        for (var d = 1; d < existingSheetProts.length; d++) {
          if (typeof existingSheetProts[d].remove === 'function') existingSheetProts[d].remove();
        }
      } else {
        prot = handle.sheet.protect();
      }
      prot.setDescription('System tab: ' + tabName);
      prot.setWarningOnly(false);
      if (typeof prot.getEditors === 'function' && typeof prot.removeEditors === 'function') {
        prot.removeEditors(prot.getEditors());
      }
      if (workerEmail && (WORKER_EDITABLE_TABS_[tabName] || workerFullSweep) && typeof prot.addEditor === 'function') {
        prot.addEditor(workerEmail);
      }
      protectedCount++;
    }
  }

  var dashSheet = ctx && ctx.book && typeof ctx.book.getSheetByName === 'function'
    ? ctx.book.getSheetByName('Dashboard')
    : null;
  if (dashSheet && typeof protectDashboardSheet_ === 'function') {
    protectDashboardSheet_(dashSheet, ctx);
    protectedCount++;
  }

  for (var s = 0; s < STAFF_COMMAND_TABS_.length; s++) {
    var cmdTab = STAFF_COMMAND_TABS_[s];
    var sh = getTabHandle_(ctx, cmdTab);
    if (typeof sh.sheet.protect === 'function') {
      var maxRows = typeof sh.sheet.getMaxRows === 'function' ? sh.sheet.getMaxRows() : Math.max(sh.sheet.getLastRow(), 1000);
      var existingRangeProts = typeof sh.sheet.getProtections === 'function'
        ? sh.sheet.getProtections(rangeProtType)
        : [];
      // Protect system output columns (row_id, result, command_id, payload_hash)
      var sysCols = ['row_id', 'result', 'command_id', 'payload_hash'];
      for (var c = 0; c < sysCols.length; c++) {
        var idx = sh.colMap[sysCols[c]];
        if (idx !== undefined) {
          var desc = cmdTab + ':' + sysCols[c];
          for (var rpIdx = 0; rpIdx < existingRangeProts.length; rpIdx++) {
            var oldRp = existingRangeProts[rpIdx];
            if (typeof oldRp.getDescription === 'function' && oldRp.getDescription() === desc && typeof oldRp.remove === 'function') {
              oldRp.remove();
            }
          }
          var range = sh.sheet.getRange(1, idx + 1, maxRows, 1);
          var rp = range.protect().setDescription(desc);
          rp.setWarningOnly(false);
          if (typeof rp.getEditors === 'function' && typeof rp.removeEditors === 'function') {
            rp.removeEditors(rp.getEditors());
          }
          if (workerEmail && workerFullSweep && typeof rp.addEditor === 'function') {
            rp.addEditor(workerEmail);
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

/**
 * Idempotently apply Google Sheets DataValidation dropdowns, plain-text ('@') formats,
 * and Row-1 header notes across all Blue (staff draft) and Amber (staff command) tabs.
 */
function applySheetValidations_(ctx) {
  var c = ctx || createExecContext_();

  var listSpecs = {
    Merch: {
      is_public: { values: BOOL_ENUM_ },
      active: { values: BOOL_ENUM_ }
    },
    Collections: {
      active: { values: BOOL_ENUM_ }
    },
    Announcements: {
      active: { values: BOOL_ENUM_ }
    },
    Slots: {
      status: { values: ['open', 'cancelled'], helpText: 'Use open or cancelled (do not use closed)' }
    },
    Photos: {
      model_permission: { values: BOOL_ENUM_ },
      approved: { values: BOOL_ENUM_ },
      status: { values: PHOTOS_STATUS_ENUM_ }
    },
    PaymentEntries: {
      submit: { values: ['SUBMIT'] },
      entry_type: { values: ['payment', 'refund'] }
    },
    AdjustmentRequests: {
      submit: { values: ['SUBMIT'] }
    },
    Handover: {
      submit: { values: ['SUBMIT'] }
    },
    Actions: {
      submit: { values: ['SUBMIT'] },
      action: { values: ACTIONS_ENUM_ }
    }
  };

  var fkSpecs = {
    Merch: {
      collection_id: { tab: 'Collections', col: 'collection_id', allowInvalid: false },
      size_guide_key: { tab: 'SizeGuides', col: 'guide_key', allowInvalid: true }
    },
    Announcements: {
      photo_ref: { tab: 'Photos', col: 'file_id', allowInvalid: false }
    },
    Photos: {
      replaces: { tab: 'Photos', col: 'file_id', allowInvalid: false }
    },
    PaymentEntries: {
      dest_id: { tab: 'PaymentDestinations', col: 'dest_id', allowInvalid: false },
      order_id: { tab: 'Orders', col: 'order_id', allowInvalid: false }
    },
    AdjustmentRequests: {
      sku_id: { tab: 'Merch', col: 'sku_id', allowInvalid: false }
    },
    Handover: {
      order_id: { tab: 'Orders', col: 'order_id', allowInvalid: false }
    },
    Actions: {
      order_id: { tab: 'Orders', col: 'order_id', allowInvalid: false }
    }
  };

  var textFormatCols = {
    Merch: ['sku_id', 'item_id', 'collection_id', 'size_guide_key'],
    Collections: ['collection_id'],
    Announcements: ['id', 'photo_ref', 'show_from', 'show_until'],
    Slots: ['slot_id', 'date', 'start', 'end', 'booking_cutoff'],
    Photos: ['file_id', 'target', 'replaces'],
    Text: ['key'],
    SizeGuides: ['guide_key', 'size_label'],
    PaymentEntries: ['dest_id', 'bank_reference', 'txn_time', 'order_id', 'reason'],
    AdjustmentRequests: ['sku_id', 'reason'],
    Handover: ['order_id', 'pickup_code'],
    Actions: ['order_id', 'target_value', 'reason']
  };

  var headerNotes = {
    Merch: {
      sku_id: 'Unique SKU ID (plain text, e.g. SG-TEE-M)',
      collection_id: 'Must match a collection_id in Collections',
      price_rm: 'Positive RM price (e.g. 45 or 45.00)',
      size_guide_key: 'Optional; matches guide_key in SizeGuides',
      is_public: 'TRUE or FALSE (理事服 must stay FALSE)',
      active: 'TRUE or FALSE'
    },
    Collections: {
      collection_id: 'Unique collection ID (plain text, e.g. erasound)',
      active: 'TRUE or FALSE'
    },
    Announcements: {
      photo_ref: 'Optional; file_id of a published & approved row in Photos',
      show_from: 'Optional ISO-8601 start (inclusive): YYYY-MM-DDTHH:MM:SS+08:00',
      show_until: 'Optional ISO-8601 end (exclusive): YYYY-MM-DDTHH:MM:SS+08:00',
      active: 'TRUE or FALSE'
    },
    Slots: {
      slot_id: 'Unique pickup slot ID (plain text, e.g. S1)',
      date: 'Pickup date in MYT: YYYY-MM-DD (e.g. 2026-12-10)',
      start: 'Start time (24h MYT): HH:MM (e.g. 18:00)',
      end: 'End time (24h MYT): HH:MM (e.g. 20:00)',
      capacity_orders: 'Positive integer max orders for this slot (e.g. 20)',
      booking_cutoff: 'ISO-8601 cutoff timestamp: YYYY-MM-DDTHH:MM:SS+08:00',
      status: 'open or cancelled (never use close/closed)',
      version: 'Positive integer; auto-incremented on material slot edits'
    },
    Photos: {
      file_id: 'Google Drive file ID (plain text; 3-200 chars A-Za-z0-9_-)',
      target: 'sku:<sku_id> (e.g. sku:SG-TEE-M) or announcement',
      model_permission: 'TRUE or FALSE; required to publish (never inherited via replaces)',
      approved: 'TRUE or FALSE',
      replaces: 'Optional; prior Photos.file_id (carries over alt text only)',
      status: 'staged, approved, published, failed, or removed'
    },
    Text: {
      key: 'Text key (required: policy, privacy_notice; optional: faq, pickup_bar, contact, footer_note, shop_closed_notice, shop_paused_notice)'
    },
    SizeGuides: {
      guide_key: 'Guide key referenced by Merch.size_guide_key (e.g. tee)',
      size_label: 'Size label (plain text, e.g. S, M, L, XL)'
    },
    PaymentEntries: {
      submit: 'Leave blank while drafting; select SUBMIT to process',
      dest_id: 'Must match a dest_id in PaymentDestinations',
      bank_reference: 'Exact bank reference as plain text (preserves leading zeros)',
      amount_rm: 'Positive bank transfer amount in RM (e.g. 45.00)',
      txn_time: 'Optional ISO-8601 timestamp: YYYY-MM-DDTHH:MM:SS+08:00',
      order_id: 'Must match an order_id in Orders',
      alloc_amount_rm: 'Optional RM allocated to this order (defaults to amount_rm)',
      entry_type: 'payment or refund (defaults to payment if blank)'
    },
    AdjustmentRequests: {
      submit: 'Leave blank while drafting; select SUBMIT to process',
      sku_id: 'Must match a sku_id in Merch',
      delta: 'Non-zero integer stock change (e.g. 10 or -2)'
    },
    Handover: {
      submit: 'Leave blank while drafting; select SUBMIT to process',
      order_id: 'Must match an order_id in Orders',
      pickup_code: '6-digit pickup code as plain text (preserves leading zeros)'
    },
    Actions: {
      submit: 'Leave blank while drafting; select SUBMIT to process',
      action: 'Allowed staff command name (select from dropdown)',
      order_id: 'Target order_id in Orders (leave blank for shop-level actions)',
      target_value: 'Action-specific target (slot_id, flag name, pending_payment/paid, dest_id, TXN-/AL- ID, or manual_pause/abuse_pause)'
    }
  };

  var targetTabs = [
    'Merch', 'Collections', 'Announcements', 'Slots', 'Photos', 'Text', 'SizeGuides',
    'PaymentEntries', 'AdjustmentRequests', 'Handover', 'Actions'
  ];

  var validationsApplied = 0;
  var textFormatsApplied = 0;
  var notesApplied = 0;
  var hasNewDataValidation = typeof SpreadsheetApp !== 'undefined' &&
    SpreadsheetApp &&
    typeof SpreadsheetApp.newDataValidation === 'function';

  for (var t = 0; t < targetTabs.length; t++) {
    var tabName = targetTabs[t];
    var handle = getTabHandle_(c, tabName);
    var maxRows = typeof handle.sheet.getMaxRows === 'function'
      ? handle.sheet.getMaxRows()
      : Math.max(handle.sheet.getLastRow(), 1000);
    var dataRows = Math.max(maxRows - 1, 1);

    var lists = listSpecs[tabName] || {};
    var listCols = Object.keys(lists);
    for (var l = 0; l < listCols.length; l++) {
      var lCol = listCols[l];
      var lIdx = handle.colMap[lCol];
      if (lIdx === undefined || !hasNewDataValidation) continue;
      var lSpec = lists[lCol];
      var lRange = handle.sheet.getRange(2, lIdx + 1, dataRows, 1);
      if (lRange && typeof lRange.setDataValidation === 'function') {
        var builder = SpreadsheetApp.newDataValidation()
          .requireValueInList(lSpec.values, true)
          .setAllowInvalid(false);
        if (lSpec.helpText && typeof builder.setHelpText === 'function') {
          builder.setHelpText(lSpec.helpText);
        }
        lRange.setDataValidation(builder.build());
        validationsApplied++;
      }
    }

    var fks = fkSpecs[tabName] || {};
    var fkCols = Object.keys(fks);
    for (var f = 0; f < fkCols.length; f++) {
      var fCol = fkCols[f];
      var fIdx = handle.colMap[fCol];
      if (fIdx === undefined || !hasNewDataValidation) continue;
      var fSpec = fks[fCol];
      var targetHandle = getTabHandle_(c, fSpec.tab);
      var targetColIdx = targetHandle.colMap[fSpec.col];
      if (targetColIdx === undefined) continue;
      var targetMaxRows = typeof targetHandle.sheet.getMaxRows === 'function'
        ? targetHandle.sheet.getMaxRows()
        : Math.max(targetHandle.sheet.getLastRow(), 1000);
      var targetDataRows = Math.max(targetMaxRows - 1, 1);
      var targetRange = targetHandle.sheet.getRange(2, targetColIdx + 1, targetDataRows, 1);
      var srcRange = handle.sheet.getRange(2, fIdx + 1, dataRows, 1);
      if (srcRange && typeof srcRange.setDataValidation === 'function') {
        var fkRule = SpreadsheetApp.newDataValidation()
          .requireValueInRange(targetRange, true)
          .setAllowInvalid(Boolean(fSpec.allowInvalid))
          .build();
        srcRange.setDataValidation(fkRule);
        validationsApplied++;
      }
    }

    var fmtCols = textFormatCols[tabName] || [];
    for (var fc = 0; fc < fmtCols.length; fc++) {
      var fmtIdx = handle.colMap[fmtCols[fc]];
      if (fmtIdx === undefined) continue;
      var fmtRange = handle.sheet.getRange(2, fmtIdx + 1, dataRows, 1);
      if (fmtRange && typeof fmtRange.setNumberFormat === 'function') {
        fmtRange.setNumberFormat('@');
        textFormatsApplied++;
      }
    }

    var notes = headerNotes[tabName] || {};
    var noteCols = Object.keys(notes);
    for (var n = 0; n < noteCols.length; n++) {
      var nIdx = handle.colMap[noteCols[n]];
      if (nIdx === undefined) continue;
      var hdrCell = handle.sheet.getRange(1, nIdx + 1, 1, 1);
      if (hdrCell && typeof hdrCell.setNote === 'function') {
        hdrCell.setNote(notes[noteCols[n]]);
        notesApplied++;
      }
    }
  }

  return {
    ok: true,
    data: {
      validations_applied: validationsApplied,
      text_formats_applied: textFormatsApplied,
      notes_applied: notesApplied,
      tabs_configured: targetTabs.length
    }
  };
}
