/**
 * @fileoverview Operations, append-only StockLedger, single-cell commit points,
 * and deterministic crash recovery for stock, money, and order operations.
 * Authority: handoff-v4.md Sections 5.1, 5.4, 5.13, 10 (T05, T08, T19, T46).
 */

/**
 * Helper: repair Orders.status cache to 'collected' if not already set.
 */
function repairOrderCollectedCache_(ctx, ordersOrMap, orderId, opId, committedAt) {
  var ord = null;
  if (Array.isArray(ordersOrMap)) {
    for (var i = 0; i < ordersOrMap.length; i++) {
      if (ordersOrMap[i].order_id === orderId) {
        ord = ordersOrMap[i];
        break;
      }
    }
  } else if (ordersOrMap) {
    ord = ordersOrMap[orderId] || null;
  }
  if (ord && ord.status !== 'collected') {
    var prev = ord.status;
    var colAt = ord.collected_at || committedAt || ctx.nowIso;
    updateRowFields_(ctx, 'Orders', ord._rowIndex, {
      status: 'collected',
      collected_at: colAt
    });
    ord.status = 'collected';
    ord.collected_at = colAt;
    writeTransition_(ctx, {
      op_id: opId,
      order_id: orderId,
      from_status: prev,
      to_status: 'collected',
      actor: 'recovery',
      reason: 'repair_collected_cache'
    });
    return true;
  }
  return false;
}

/**
 * Execute a multi-line stock operation with a single-cell commit point on Operations.status.
 * Runs under ScriptLock; for `collect`, immediately resolves any prior `prepared` op for the
 * same `ref` (ignoring recovery_age_minutes) so rapid retries never double-deduct (Finding #1).
 */
function executeStockOperation_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return executeStockOperation_(lockedCtx, params);
    });
  }
  var type = String(params.type || '').trim();
  var ref = String(params.ref || '').trim();
  var entries = params.entries;
  if (!type || !Array.isArray(entries) || entries.length === 0) {
    throw new Error('Invalid stock operation parameters');
  }

  for (var i = 0; i < entries.length; i++) {
    var e = entries[i];
    if (!e || !e.sku_id || typeof e.delta !== 'number' || !Number.isInteger(e.delta) || e.delta === 0) {
      throw new Error('Invalid StockLedger entry at index ' + i);
    }
  }

  // Section 5.1 + Finding #1: `collect` is allowed once per order (unique (type, ref)).
  if (type === 'collect') {
    var existingOps = readTable_(ctx, 'Operations');
    var allLedger = null;
    var allOrders = null;

    for (var k = 0; k < existingOps.length; k++) {
      var ex = existingOps[k];
      if (ex.type === 'collect' && ex.ref === ref && ex.status === 'committed') {
        return { ok: true, op_id: ex.op_id, already_committed: true };
      }
    }
    for (var p = 0; p < existingOps.length; p++) {
      var prep = existingOps[p];
      if (prep.type === 'collect' && prep.ref === ref && prep.status === 'prepared') {
        if (!allLedger) allLedger = readTable_(ctx, 'StockLedger');
        var prepLines = allLedger.filter(function (row) { return row.op_id === prep.op_id; });
        var exp = Number(prep.expected_lines);
        var validLines = prepLines.length > 0 && prepLines.every(function (x) {
          return Boolean(x.sku_id) && Number.isInteger(Number(x.delta)) && Number(x.delta) !== 0;
        });

        if (!Number.isInteger(exp) || exp <= 0 || prepLines.length > exp || (prepLines.length > 0 && !validLines)) {
          for (var u = 0; u < prepLines.length; u++) {
            if (prepLines[u].sku_id) {
              upsertHealth_(ctx, 'integrity:' + prepLines[u].sku_id, 'integrity', 'critical',
                String(prepLines[u].sku_id), 'Unresolved collect operation ' + prep.op_id);
            }
          }
          upsertHealth_(ctx, 'integrity:op:' + prep.op_id, 'integrity', 'critical', ref,
            'Unresolved prepared collect operation ' + prep.op_id);
          throw new Error('Integrity freeze: unresolved collect operation ' + prep.op_id);
        }

        if (prepLines.length === exp) {
          // Roll forward immediately under lock — zero chance of duplicate deduction.
          updateRowCell_(ctx, 'Operations', prep._rowIndex, 'status', 'committed');
          updateRowCell_(ctx, 'Operations', prep._rowIndex, 'committed_at', ctx.nowIso);
          writeTransition_(ctx, {
            op_id: prep.op_id,
            order_id: ref,
            from_status: 'prepared',
            to_status: 'committed',
            actor: 'recovery',
            reason: 'roll_forward_collect_under_lock'
          });
          if (!allOrders) allOrders = readTable_(ctx, 'Orders');
          repairOrderCollectedCache_(ctx, allOrders, ref, prep.op_id, ctx.nowIso);
          return { ok: true, op_id: prep.op_id, already_committed: true };
        }

        // Incomplete lines: void stale prepared op before creating a fresh one.
        updateRowCell_(ctx, 'Operations', prep._rowIndex, 'status', 'voided');
        writeTransition_(ctx, {
          op_id: prep.op_id,
          order_id: ref,
          from_status: 'prepared',
          to_status: 'voided',
          actor: 'recovery',
          reason: 'void_incomplete_collect_under_lock'
        });
      }
    }
  }

  var opId = generateId_('OP');
  var opStartRow = appendRows_(ctx, 'Operations', [{
    op_id: opId,
    type: type,
    ref: ref,
    status: 'prepared',
    expected_lines: entries.length,
    created_at: ctx.nowIso,
    committed_at: ''
  }]);
  maybeCrash_('after_op_prepared', { op_id: opId, type: type, ref: ref });

  var ledgerRows = [];
  for (var j = 0; j < entries.length; j++) {
    ledgerRows.push({
      entry_id: generateId_('SL'),
      op_id: opId,
      time: ctx.nowIso,
      sku_id: String(entries[j].sku_id),
      delta: entries[j].delta,
      reason: String(entries[j].reason || type)
    });
  }

  if (typeof __P1_CRASH_HOOK__ === 'function') {
    for (var m = 0; m < ledgerRows.length; m++) {
      appendRows_(ctx, 'StockLedger', [ledgerRows[m]]);
      maybeCrash_('after_ledger_line', { op_id: opId, index: m, sku_id: ledgerRows[m].sku_id });
    }
  } else {
    appendRows_(ctx, 'StockLedger', ledgerRows);
  }

  maybeCrash_('before_op_commit', { op_id: opId, type: type, ref: ref });

  // Single-cell commit point (Section 5.1).
  updateRowCell_(ctx, 'Operations', opStartRow, 'status', 'committed');
  updateRowCell_(ctx, 'Operations', opStartRow, 'committed_at', ctx.nowIso);

  maybeCrash_('after_op_commit', { op_id: opId, type: type, ref: ref });
  if (typeof invalidateCatalogueResponseCache_ === 'function') {
    invalidateCatalogueResponseCache_();
  }

  return { ok: true, op_id: opId, already_committed: false };
}

/**
 * Compute physical stock per SKU from committed Operations only (Section 5.1).
 */
function computePhysicalStock_(ctx) {
  var ops = readTable_(ctx, 'Operations');
  var committedOps = {};
  for (var i = 0; i < ops.length; i++) {
    if (ops[i].status === 'committed') {
      committedOps[ops[i].op_id] = true;
    }
  }
  var ledger = readTable_(ctx, 'StockLedger');
  var physical = {};
  for (var j = 0; j < ledger.length; j++) {
    var row = ledger[j];
    if (!committedOps[row.op_id]) continue;
    var delta = Number(row.delta);
    if (!Number.isFinite(delta)) continue;
    var skuId = String(row.sku_id);
    physical[skuId] = (physical[skuId] || 0) + delta;
  }
  return physical;
}

/**
 * Deterministic crash recovery under ScriptLock (Sections 5.1, 5.4, 5.13):
 * 1. Stock ops (`collect`, `adjust`, `opening`): roll forward complete `prepared` ops
 *    (with defense-in-depth check that no other `collect` op for the same ref is already
 *    `committed`), void incomplete ops, raise SKU `integrity` freezes on corrupt ops.
 * 2. Money ops (`record_payment`, `record_refund`): roll forward if txn + all allocations
 *    exist; otherwise void op, allocations, and new BankTransaction.
 * 3. Cascade-void any `recorded` allocations pointing to a `voided` BankTransaction.
 * 4. Reconcile committed `collect` and `record_payment`/`record_refund` ops against `Orders`.
 * 5. Clean orphaned `OrderLines` whose `op_id` has no committed `Orders` header (T05).
 */
function runRecovery_(ctx, opts) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return runRecovery_(lockedCtx, opts);
    });
  }
  var options = opts || {};
  var cfg = readConfig_(ctx);
  var thresholdMs = options.forceAgeZero ? 0 : (cfg.recovery_age_minutes * 60000);

  var ops = readTable_(ctx, 'Operations');
  var ledger = readTable_(ctx, 'StockLedger');
  var orders = readTable_(ctx, 'Orders');
  var orderLines = readTable_(ctx, 'OrderLines');
  var txns = readTable_(ctx, 'BankTransactions');
  var allocs = readTable_(ctx, 'Allocations');

  var ledgerByOp = {};
  for (var l = 0; l < ledger.length; l++) {
    var lRow = ledger[l];
    if (!ledgerByOp[lRow.op_id]) ledgerByOp[lRow.op_id] = [];
    ledgerByOp[lRow.op_id].push(lRow);
  }

  var allocsByOp = {};
  for (var al = 0; al < allocs.length; al++) {
    var aRow = allocs[al];
    if (aRow.op_id) {
      if (!allocsByOp[aRow.op_id]) allocsByOp[aRow.op_id] = [];
      allocsByOp[aRow.op_id].push(aRow);
    }
  }

  var txnsById = {};
  for (var tx = 0; tx < txns.length; tx++) {
    txnsById[txns[tx].txn_id] = txns[tx];
  }

  var ordersById = {};
  var ordersByOpId = {};
  for (var o = 0; o < orders.length; o++) {
    ordersById[orders[o].order_id] = orders[o];
    if (orders[o].op_id) ordersByOpId[orders[o].op_id] = orders[o];
  }

  // Track already-committed collect refs as defense-in-depth against double deduction (Finding #1).
  var committedCollectRefs = {};
  for (var c0 = 0; c0 < ops.length; c0++) {
    if (ops[c0].type === 'collect' && ops[c0].status === 'committed') {
      committedCollectRefs[ops[c0].ref] = true;
    }
  }

  var summary = {
    rolled_forward: 0,
    voided: 0,
    unresolved: 0,
    order_repairs: 0,
    orphan_lines_cleaned: 0,
    cascade_voided_allocs: 0
  };
  var unresolvedSkus = {};

  for (var i = 0; i < ops.length; i++) {
    var op = ops[i];
    if (op.status !== 'prepared') continue;

    var isMoneyOp = op.type === 'record_payment' || op.type === 'record_refund';
    var createdMs = Date.parse(op.created_at);
    var ageMs = Number.isFinite(createdMs) ? (ctx.nowMs - createdMs) : Number.POSITIVE_INFINITY;
    if (!(isMoneyOp && options.resolveMoneyOpsNow) && ageMs < thresholdMs) continue;

    var expected = Number(op.expected_lines);

    if (isMoneyOp) {
      var opAllocs = allocsByOp[op.op_id] || [];
      var parentTxn = txnsById[op.ref] || null;
      var hasActiveTxn = Boolean(parentTxn && parentTxn.status !== 'voided');

      if (!Number.isInteger(expected) || expected <= 0 || opAllocs.length > expected) {
        summary.unresolved++;
        upsertHealth_(ctx, 'integrity:op:' + op.op_id, 'integrity', 'critical', op.ref || op.op_id,
          'Unresolved prepared money operation ' + op.op_id);
        writeTransition_(ctx, {
          op_id: op.op_id, order_id: '', from_status: 'prepared', to_status: 'prepared_unresolved',
          actor: 'recovery', reason: 'money_integrity_freeze'
        });
      } else if (hasActiveTxn && opAllocs.length === expected) {
        updateRowCell_(ctx, 'Operations', op._rowIndex, 'status', 'committed');
        updateRowCell_(ctx, 'Operations', op._rowIndex, 'committed_at', ctx.nowIso);
        op.status = 'committed';
        op.committed_at = ctx.nowIso;
        summary.rolled_forward++;
        writeTransition_(ctx, {
          op_id: op.op_id, order_id: '', from_status: 'prepared', to_status: 'committed',
          actor: 'recovery', reason: 'roll_forward_money_op'
        });
      } else {
        updateRowCell_(ctx, 'Operations', op._rowIndex, 'status', 'voided');
        op.status = 'voided';
        for (var va = 0; va < opAllocs.length; va++) {
          if (opAllocs[va].status !== 'voided') {
            updateRowCell_(ctx, 'Allocations', opAllocs[va]._rowIndex, 'status', 'voided');
            opAllocs[va].status = 'voided';
          }
        }
        if (parentTxn && parentTxn.op_id === op.op_id && parentTxn.status !== 'voided') {
          updateRowCell_(ctx, 'BankTransactions', parentTxn._rowIndex, 'status', 'voided');
          parentTxn.status = 'voided';
        }
        summary.voided++;
        writeTransition_(ctx, {
          op_id: op.op_id, order_id: '', from_status: 'prepared', to_status: 'voided',
          actor: 'recovery', reason: 'void_incomplete_money_op'
        });
      }
      continue;
    }

    // Stock operations: collect, adjust, opening
    var lines = ledgerByOp[op.op_id] || [];
    var allLinesValid = lines.length > 0 && lines.every(function (x) {
      return Boolean(x.sku_id) && Number.isInteger(Number(x.delta)) && Number(x.delta) !== 0;
    });

    if (!Number.isInteger(expected) || expected <= 0 || lines.length > expected || (lines.length > 0 && !allLinesValid)) {
      summary.unresolved++;
      for (var u = 0; u < lines.length; u++) {
        if (lines[u].sku_id) unresolvedSkus[String(lines[u].sku_id)] = op.op_id;
      }
      upsertHealth_(ctx, 'integrity:op:' + op.op_id, 'integrity', 'critical', op.ref || op.op_id,
        'Unresolved prepared operation ' + op.op_id + ' (expected=' + expected + ', actual=' + lines.length + ')');
      writeTransition_(ctx, {
        op_id: op.op_id,
        order_id: op.type === 'collect' ? op.ref : '',
        from_status: 'prepared',
        to_status: 'prepared_unresolved',
        actor: 'recovery',
        reason: 'integrity_freeze'
      });
      continue;
    }

    if (op.type === 'collect' && committedCollectRefs[op.ref]) {
      // Defense-in-depth: another collect op for this order is already committed; void stale duplicate.
      updateRowCell_(ctx, 'Operations', op._rowIndex, 'status', 'voided');
      op.status = 'voided';
      summary.voided++;
      writeTransition_(ctx, {
        op_id: op.op_id,
        order_id: op.ref,
        from_status: 'prepared',
        to_status: 'voided',
        actor: 'recovery',
        reason: 'void_duplicate_collect_op'
      });
      continue;
    }

    if (lines.length === expected) {
      updateRowCell_(ctx, 'Operations', op._rowIndex, 'status', 'committed');
      updateRowCell_(ctx, 'Operations', op._rowIndex, 'committed_at', ctx.nowIso);
      op.status = 'committed';
      op.committed_at = ctx.nowIso;
      if (op.type === 'collect') committedCollectRefs[op.ref] = true;
      summary.rolled_forward++;
      writeTransition_(ctx, {
        op_id: op.op_id,
        order_id: op.type === 'collect' ? op.ref : '',
        from_status: 'prepared',
        to_status: 'committed',
        actor: 'recovery',
        reason: 'roll_forward_complete_lines'
      });
    } else {
      updateRowCell_(ctx, 'Operations', op._rowIndex, 'status', 'voided');
      op.status = 'voided';
      summary.voided++;
      writeTransition_(ctx, {
        op_id: op.op_id,
        order_id: op.type === 'collect' ? op.ref : '',
        from_status: 'prepared',
        to_status: 'voided',
        actor: 'recovery',
        reason: 'void_incomplete_lines'
      });
    }
  }

  // Cascade-void any recorded allocations whose parent BankTransaction is voided (Finding #2).
  for (var ca = 0; ca < allocs.length; ca++) {
    var ar = allocs[ca];
    var pTxn = txnsById[ar.txn_id];
    if (ar.status !== 'voided' && pTxn && pTxn.status === 'voided') {
      updateRowCell_(ctx, 'Allocations', ar._rowIndex, 'status', 'voided');
      ar.status = 'voided';
      summary.cascade_voided_allocs++;
      writeTransition_(ctx, {
        op_id: ar.op_id || '',
        order_id: ar.order_id,
        from_status: 'allocation_recorded',
        to_status: 'allocation_voided',
        actor: 'recovery',
        reason: 'cascade_void_from_voided_txn'
      });
    }
  }

  // Raise per-SKU integrity freeze for unresolved operations; resolve cleared ones.
  var frozenKeys = Object.keys(unresolvedSkus);
  for (var f = 0; f < frozenKeys.length; f++) {
    var sku = frozenKeys[f];
    upsertHealth_(ctx, 'integrity:' + sku, 'integrity', 'critical', sku,
      'Unresolved operation ' + unresolvedSkus[sku]);
  }
  var integrityCleared = false;
  var healthRows = readTable_(ctx, 'Health');
  for (var h = 0; h < healthRows.length; h++) {
    var hr = healthRows[h];
    if (hr.category === 'integrity' && hr.status === 'open' && hr.alert_key.indexOf('integrity:') === 0) {
      var targetSku = hr.target;
      if (targetSku && !unresolvedSkus[targetSku] && hr.alert_key === 'integrity:' + targetSku) {
        clearHealth_(ctx, hr.alert_key);
        integrityCleared = true;
      }
    }
  }

  // Repair Orders.status cache for committed `collect` ops, and reconcile committed money ops.
  var moneyOrderIds = {};
  for (var j = 0; j < ops.length; j++) {
    var cop = ops[j];
    if (cop.type === 'collect' && cop.status === 'committed') {
      if (repairOrderCollectedCache_(ctx, ordersById, cop.ref, cop.op_id, cop.committed_at)) {
        summary.order_repairs++;
      }
    } else if ((cop.type === 'record_payment' || cop.type === 'record_refund') && cop.status === 'committed') {
      var mAllocs = allocsByOp[cop.op_id] || [];
      for (var ma = 0; ma < mAllocs.length; ma++) {
        if (mAllocs[ma].order_id) moneyOrderIds[mAllocs[ma].order_id] = cop.op_id;
      }
    }
  }

  var mOrderKeys = Object.keys(moneyOrderIds);
  if (mOrderKeys.length > 0 && typeof computeOrderBalances_ === 'function' && typeof effectiveStatus_ === 'function') {
    var mEffAllocs = typeof getEffectiveAllocations_ === 'function' && typeof getOpsStatusMap_ === 'function'
      ? getEffectiveAllocations_(allocs, txns, getOpsStatusMap_(ops))
      : allocs;
    var mAllocsByOrder = typeof groupAllocationsByOrder_ === 'function'
      ? groupAllocationsByOrder_(mEffAllocs)
      : null;
    for (var mo = 0; mo < mOrderKeys.length; mo++) {
      var mOrd = ordersById[mOrderKeys[mo]];
      if (!mOrd) continue;
      var mEff = effectiveStatus_(mOrd, ctx.nowMs);
      var mBal = computeOrderBalances_(mOrd, mEff, mAllocsByOrder ? (mAllocsByOrder[mOrd.order_id] || []) : mEffAllocs);
      var mFlags = parseFlags_(mOrd.flags);

      if (mEff === 'pending_payment' && mBal.gross_paid > 0) {
        updateRowFields_(ctx, 'Orders', mOrd._rowIndex, {
          status: 'payment_submitted',
          last_reviewed_at: mOrd.last_reviewed_at || ctx.nowIso
        });
        mOrd.status = 'payment_submitted';
        summary.order_repairs++;
        writeTransition_(ctx, {
          op_id: moneyOrderIds[mOrd.order_id],
          order_id: mOrd.order_id,
          from_status: 'pending_payment',
          to_status: 'payment_submitted',
          actor: 'recovery',
          reason: 'reconcile_committed_payment'
        });
      } else if (mEff === 'expired' && mBal.gross_paid > 0 && mFlags.indexOf('unreconciled_payment') === -1) {
        mFlags.push('unreconciled_payment');
        var serFlags = serializeFlags_(mFlags);
        updateRowFields_(ctx, 'Orders', mOrd._rowIndex, {
          status: 'expired',
          flags: serFlags
        });
        mOrd.status = 'expired';
        mOrd.flags = serFlags;
        summary.order_repairs++;
        writeTransition_(ctx, {
          op_id: moneyOrderIds[mOrd.order_id],
          order_id: mOrd.order_id,
          from_status: 'expired',
          to_status: 'expired',
          actor: 'recovery',
          reason: 'reconcile_committed_late_payment'
        });
      }

      var hasRefundOwed = mFlags.indexOf('refund_owed') !== -1;
      if (mBal.refund_owed > 0 && !hasRefundOwed) {
        mFlags.push('refund_owed');
        var rf1 = serializeFlags_(mFlags);
        updateRowCell_(ctx, 'Orders', mOrd._rowIndex, 'flags', rf1);
        mOrd.flags = rf1;
      } else if (mBal.refund_owed === 0 && hasRefundOwed) {
        mFlags = mFlags.filter(function (x) { return x !== 'refund_owed'; });
        var rf2 = serializeFlags_(mFlags);
        updateRowCell_(ctx, 'Orders', mOrd._rowIndex, 'flags', rf2);
        mOrd.flags = rf2;
      }
    }
  }

  // Clean orphaned OrderLines whose `op_id` has no committed Orders header (Section 5.1 / T05).
  var orphanIndices = [];
  for (var ol = 0; ol < orderLines.length; ol++) {
    var line = orderLines[ol];
    if (!ordersByOpId[line.op_id]) {
      var lineCreatedMs = Date.parse(line.created_at);
      var lineAgeMs = Number.isFinite(lineCreatedMs) ? (ctx.nowMs - lineCreatedMs) : Number.POSITIVE_INFINITY;
      if (lineAgeMs >= thresholdMs) {
        orphanIndices.push(line._rowIndex);
      }
    }
  }
  if (orphanIndices.length > 0) {
    deleteRowsByIndices_(ctx, 'OrderLines', orphanIndices);
    summary.orphan_lines_cleaned = orphanIndices.length;
    writeTransition_(ctx, {
      op_id: '',
      order_id: '',
      from_status: 'orphan_order_lines',
      to_status: 'cleaned',
      actor: 'recovery',
      reason: 'cleaned_' + orphanIndices.length + '_orphan_lines'
    });
  }

  if (summary.rolled_forward > 0 || summary.voided > 0 || summary.unresolved > 0 ||
      summary.order_repairs > 0 || summary.orphan_lines_cleaned > 0 || integrityCleared) {
    if (typeof invalidateCatalogueResponseCache_ === 'function') {
      invalidateCatalogueResponseCache_();
    }
  }

  return summary;
}
