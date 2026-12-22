/**
 * @fileoverview Money Core: BankTransactions, Allocations, derived numeric balances,
 * duplicate bank-reference protection, Operations-backed crash recovery, and internal
 * staff ledger functions.
 * Authority: handoff-v4.md Sections 5.1, 5.2, 5.4, 7, 10 (T02, T21-T25, T52-T54).
 *
 * All functions here are internal-only and NEVER routed through public doPost (Section 5.6).
 */

var BLOCKING_FLAGS_ = [
  'duplicate_bank_reference',
  'unexplained_mismatch',
  'cancel_requested',
  'exceeding_refund',
  'over_allocated',
  'missing_reference',
  'third_party_payer'
];

/**
 * Build map of op_id -> status from Operations rows.
 */
function getOpsStatusMap_(ops) {
  var map = {};
  for (var i = 0; i < (ops || []).length; i++) {
    map[ops[i].op_id] = ops[i].status;
  }
  return map;
}

/**
 * Filter BankTransactions to effective rows: not voided, and if tagged with op_id, committed.
 */
function getEffectiveTransactions_(txns, opsStatusById) {
  var out = [];
  for (var i = 0; i < (txns || []).length; i++) {
    var t = txns[i];
    if (t.status === 'voided') continue;
    if (t.op_id && opsStatusById && opsStatusById[t.op_id] !== 'committed') continue;
    out.push(t);
  }
  return out;
}

/**
 * Filter Allocations to effective rows: not voided, parent txn active/committed,
 * and if tagged with op_id, committed (Finding #2).
 */
function getEffectiveAllocations_(allocs, txns, opsStatusById) {
  var effectiveTxnIds = {};
  if (txns) {
    var effTxns = getEffectiveTransactions_(txns, opsStatusById);
    for (var t = 0; t < effTxns.length; t++) effectiveTxnIds[effTxns[t].txn_id] = true;
  }
  var out = [];
  for (var i = 0; i < (allocs || []).length; i++) {
    var a = allocs[i];
    if (a.status === 'voided') continue;
    if (a.op_id && opsStatusById && opsStatusById[a.op_id] !== 'committed') continue;
    if (txns && !effectiveTxnIds[a.txn_id]) continue;
    out.push(a);
  }
  return out;
}

/**
 * Group pre-filtered effective allocations by `order_id` for O(1) lookup inside order loops.
 */
function groupAllocationsByOrder_(effectiveAllocs) {
  var map = {};
  for (var i = 0; i < (effectiveAllocs || []).length; i++) {
    var a = effectiveAllocs[i];
    var oid = a.order_id;
    if (!oid) continue;
    if (!map[oid]) map[oid] = [];
    map[oid].push(a);
  }
  return map;
}

/**
 * Derive numeric balances and money label for an order (Section 5.4).
 * Ignores voided allocations, allocations of voided BankTransactions, and
 * uncommitted/voided Operations when `allTxns` / `allOps` are supplied (Finding #2).
 */
function computeOrderBalances_(order, effectiveStatus, allAllocations, allTxns, allOps) {
  var opsMap = allOps ? getOpsStatusMap_(allOps) : null;
  var effectiveAllocs = (allTxns || allOps)
    ? getEffectiveAllocations_(allAllocations, allTxns, opsMap)
    : allAllocations;

  var grossPaid = 0;
  var refunded = 0;
  for (var i = 0; i < effectiveAllocs.length; i++) {
    var a = effectiveAllocs[i];
    if (a.order_id !== order.order_id || a.status === 'voided') continue;
    var amt = Number(a.amount_sen) || 0;
    if (a.type === 'payment') grossPaid += amt;
    else if (a.type === 'refund') refunded += amt;
  }
  var netRetained = grossPaid - refunded;
  var isActiveOrder = effectiveStatus === 'pending_payment' ||
    effectiveStatus === 'payment_submitted' ||
    effectiveStatus === 'paid' ||
    effectiveStatus === 'collected';
  var required = isActiveOrder ? (Number(order.total_sen) || 0) : 0;
  var amountDue = Math.max(0, required - netRetained);
  var refundOwed = Math.max(0, netRetained - required);

  var label = 'unpaid';
  if (!isActiveOrder) {
    if (refundOwed > 0) label = 'refund_owed';
    else if (refunded > 0 && netRetained === 0) label = 'refunded';
  } else {
    if (refundOwed > 0) label = 'overpaid';
    else if (netRetained >= required && required > 0) label = 'paid_in_full';
    else if (netRetained > 0) label = 'partially_paid';
  }

  return {
    gross_paid: grossPaid,
    refunded: refunded,
    net_retained: netRetained,
    required: required,
    amount_due: amountDue,
    refund_owed: refundOwed,
    label: label
  };
}

/**
 * Convenience helper to compute balances using effective (committed, non-voided) money records.
 */
function computeEffectiveOrderBalances_(ctx, order, effectiveStatus) {
  return computeOrderBalances_(
    order,
    effectiveStatus,
    readTable_(ctx, 'Allocations'),
    readTable_(ctx, 'BankTransactions'),
    readTable_(ctx, 'Operations')
  );
}

/**
 * Sum effective (committed, non-voided) allocations for a given bank transaction ID.
 */
function getTxnAllocatedTotal_(allAllocations, txnId, allTxns, allOps) {
  var opsMap = allOps ? getOpsStatusMap_(allOps) : null;
  var eff = (allTxns || allOps)
    ? getEffectiveAllocations_(allAllocations, allTxns, opsMap)
    : allAllocations;
  var sum = 0;
  for (var i = 0; i < eff.length; i++) {
    var a = eff[i];
    if (a.txn_id === txnId && a.status !== 'voided') {
      sum += Number(a.amount_sen) || 0;
    }
  }
  return sum;
}

/**
 * Return unresolved blocking flags on an order.
 */
function getBlockingFlags_(order) {
  var flags = parseFlags_(order.flags);
  var blocking = [];
  for (var i = 0; i < flags.length; i++) {
    if (BLOCKING_FLAGS_.indexOf(flags[i]) !== -1) blocking.push(flags[i]);
  }
  return blocking;
}

/**
 * Add or remove a flag on an Orders row (in-memory + Sheet).
 */
function updateOrderFlag_(ctx, order, flagName, add) {
  var flags = parseFlags_(order.flags);
  var idx = flags.indexOf(flagName);
  if (add && idx === -1) flags.push(flagName);
  else if (!add && idx !== -1) flags.splice(idx, 1);
  else return;
  var serialized = serializeFlags_(flags);
  order.flags = serialized;
  updateRowCell_(ctx, 'Orders', order._rowIndex, 'flags', serialized);
}

/**
 * Record a payment against one or more orders (Sections 5.1, 5.2, 5.4; T02, T21, T22, T25, T52, T53).
 * Backed by Operations + single-cell commit point + crash recovery.
 */
function recordPayment_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return recordPayment_(lockedCtx, params);
    });
  }

  // Recover any prior crashed money ops immediately before duplicate/allocation checks.
  runRecovery_(ctx, { resolveMoneyOpsNow: true });

  var allocSpecs = params.allocations;
  if (!Array.isArray(allocSpecs) || allocSpecs.length === 0) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Allocations required', detail: {} } };
  }

  var orders = readTable_(ctx, 'Orders');
  var ordersById = {};
  for (var i = 0; i < orders.length; i++) ordersById[orders[i].order_id] = orders[i];

  var totalNewAlloc = 0;
  for (var a = 0; a < allocSpecs.length; a++) {
    var spec = allocSpecs[a];
    if (!spec || !ordersById[spec.order_id] || typeof spec.amount_sen !== 'number' || !Number.isInteger(spec.amount_sen) || spec.amount_sen <= 0) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: 'Invalid allocation target or amount', detail: {} } };
    }
    if (ordersById[spec.order_id].closed_at) {
      return { ok: false, error: { code: 'INVALID_STATE', message: 'Closed orders cannot accept new payments (only refunds)', detail: { order_id: spec.order_id } } };
    }
    totalNewAlloc += spec.amount_sen;
  }

  var ops = readTable_(ctx, 'Operations');
  var opsMap = getOpsStatusMap_(ops);
  var txns = readTable_(ctx, 'BankTransactions');
  var allAllocs = readTable_(ctx, 'Allocations');
  var effTxns = getEffectiveTransactions_(txns, opsMap);

  var txnId = params.txn_id ? String(params.txn_id) : '';
  var txnAmountSen = 0;
  var isNewTxn = !txnId;

  if (!isNewTxn) {
    var existingTxn = null;
    for (var t = 0; t < effTxns.length; t++) {
      if (effTxns[t].txn_id === txnId) { existingTxn = effTxns[t]; break; }
    }
    if (!existingTxn) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: 'Active bank transaction not found', detail: {} } };
    }
    txnAmountSen = Number(existingTxn.amount_sen) || 0;
    var alreadyAlloc = getTxnAllocatedTotal_(allAllocs, txnId, txns, ops);
    if (alreadyAlloc + totalNewAlloc > txnAmountSen) {
      return { ok: false, error: { code: 'OVER_ALLOCATED', message: 'Total allocations exceed bank transaction amount', detail: { txn_id: txnId } } };
    }
  } else {
    var destId = String(params.dest_id || '').trim();
    var bankRef = String(params.bank_reference || '').trim();
    txnAmountSen = params.amount_sen;
    if (!destId || !bankRef || typeof txnAmountSen !== 'number' || !Number.isInteger(txnAmountSen) || txnAmountSen <= 0) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: 'dest_id, bank_reference, and positive integer amount_sen required', detail: {} } };
    }
    if (totalNewAlloc > txnAmountSen) {
      return { ok: false, error: { code: 'OVER_ALLOCATED', message: 'Total allocations exceed bank transaction amount', detail: {} } };
    }

    // Unique (dest_id, bank_reference) among effective (committed, non-voided) transactions (T21).
    for (var d = 0; d < effTxns.length; d++) {
      if (effTxns[d].dest_id === destId && effTxns[d].bank_reference === bankRef) {
        for (var f = 0; f < allocSpecs.length; f++) {
          var dupOrd = ordersById[allocSpecs[f].order_id];
          updateOrderFlag_(ctx, dupOrd, 'duplicate_bank_reference', true);
          writeTransition_(ctx, {
            order_id: dupOrd.order_id,
            from_status: dupOrd.status,
            to_status: dupOrd.status,
            actor: params.recorded_by || 'treasurer',
            reason: 'duplicate_bank_reference:' + bankRef
          });
        }
        upsertHealth_(ctx, 'dup_ref:' + destId + ':' + bankRef, 'money', 'high', destId,
          'Duplicate bank reference ' + bankRef + ' on ' + destId);
        return {
          ok: false,
          error: { code: 'DUPLICATE_BANK_REFERENCE', message: 'Duplicate (dest_id, bank_reference) flagged for review', detail: { dest_id: destId, bank_reference: bankRef } }
        };
      }
    }
    txnId = generateId_('TXN');
  }

  // Operations-backed durable commit sequence (Finding #2).
  var opId = generateId_('OP');
  var opRow = {
    op_id: opId,
    type: 'record_payment',
    ref: txnId,
    status: 'prepared',
    expected_lines: allocSpecs.length,
    created_at: ctx.nowIso,
    committed_at: ''
  };
  var opStartRow = appendRows_(ctx, 'Operations', [opRow]);
  maybeCrash_('money_after_op_prepared', { op_id: opId, txn_id: txnId });

  if (isNewTxn) {
    var txnRow = {
      txn_id: txnId,
      dest_id: destId,
      bank_reference: bankRef,
      amount_sen: txnAmountSen,
      txn_time: params.txn_time || ctx.nowIso,
      recorded_by: params.recorded_by || 'treasurer',
      recorded_at: ctx.nowIso,
      status: 'recorded',
      op_id: opId
    };
    appendRows_(ctx, 'BankTransactions', [txnRow]);
    txns.push(txnRow);
    maybeCrash_('money_after_txn_written', { op_id: opId, txn_id: txnId });
  }

  var newAllocRows = [];
  for (var j = 0; j < allocSpecs.length; j++) {
    var row = {
      alloc_id: generateId_('AL'),
      txn_id: txnId,
      order_id: allocSpecs[j].order_id,
      type: 'payment',
      amount_sen: allocSpecs[j].amount_sen,
      status: 'recorded',
      corrects: '',
      reason: params.reason || 'payment_recorded',
      recorded_by: params.recorded_by || 'treasurer',
      recorded_at: ctx.nowIso,
      op_id: opId
    };
    newAllocRows.push(row);
    allAllocs.push(row);
  }
  appendRows_(ctx, 'Allocations', newAllocRows);
  maybeCrash_('money_before_op_commit', { op_id: opId, txn_id: txnId });

  // Single-cell commit point.
  updateRowCell_(ctx, 'Operations', opStartRow, 'status', 'committed');
  updateRowCell_(ctx, 'Operations', opStartRow, 'committed_at', ctx.nowIso);
  opRow.status = 'committed';
  ops.push(opRow);
  maybeCrash_('money_after_op_commit', { op_id: opId, txn_id: txnId });

  // Apply state & flag updates per Section 5.2 (T02, T52, T53).
  var updatedOrders = [];
  for (var u = 0; u < allocSpecs.length; u++) {
    var ord = ordersById[allocSpecs[u].order_id];
    var eff = effectiveStatus_(ord, ctx.nowMs);
    var balances = computeOrderBalances_(ord, eff, allAllocs, txns, ops);
    var patch = { last_reviewed_at: ctx.nowIso };
    var nextStatus = ord.status;

    if (eff === 'pending_payment') {
      nextStatus = 'payment_submitted';
      patch.status = 'payment_submitted';
      updateRowFields_(ctx, 'Orders', ord._rowIndex, patch);
      ord.status = 'payment_submitted';
      writeTransition_(ctx, {
        op_id: opId,
        order_id: ord.order_id,
        from_status: 'pending_payment',
        to_status: 'payment_submitted',
        actor: params.recorded_by || 'treasurer',
        reason: params.reason || 'payment_recorded'
      });
    } else if (eff === 'expired') {
      nextStatus = 'expired';
      if (ord.status !== 'expired') patch.status = 'expired';
      updateRowFields_(ctx, 'Orders', ord._rowIndex, patch);
      ord.status = 'expired';
      updateOrderFlag_(ctx, ord, 'unreconciled_payment', true);
      writeTransition_(ctx, {
        op_id: opId,
        order_id: ord.order_id,
        from_status: 'expired',
        to_status: 'expired',
        actor: params.recorded_by || 'treasurer',
        reason: 'late_payment_recorded_unreconciled'
      });
    } else if (eff === 'cancelled') {
      updateRowFields_(ctx, 'Orders', ord._rowIndex, patch);
      updateOrderFlag_(ctx, ord, 'unreconciled_payment', true);
      writeTransition_(ctx, {
        op_id: opId,
        order_id: ord.order_id,
        from_status: 'cancelled',
        to_status: 'cancelled',
        actor: params.recorded_by || 'treasurer',
        reason: 'payment_recorded_on_cancelled'
      });
    } else {
      updateRowFields_(ctx, 'Orders', ord._rowIndex, patch);
      writeTransition_(ctx, {
        op_id: opId,
        order_id: ord.order_id,
        from_status: eff,
        to_status: eff,
        actor: params.recorded_by || 'treasurer',
        reason: params.reason || 'payment_recorded'
      });
    }

    updateOrderFlag_(ctx, ord, 'refund_owed', balances.refund_owed > 0);
    clearHealth_(ctx, 'review_backlog:' + ord.order_id);
    updatedOrders.push({ order_id: ord.order_id, status: nextStatus, balances: balances });
  }

  invalidateCatalogueResponseCache_();
  return { ok: true, data: { op_id: opId, txn_id: txnId, orders: updatedOrders } };
}

/**
 * Record a refund against any order state (Section 5.4; T23, T24, T53, T54).
 * Validates ALL inputs (including duplicate bank reference) BEFORE mutating any Sheet/flags (Finding #9).
 * Backed by Operations + single-cell commit point + crash recovery (Finding #2).
 */
function recordRefund_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return recordRefund_(lockedCtx, params);
    });
  }

  runRecovery_(ctx, { resolveMoneyOpsNow: true });

  var orderId = String(params.order_id || '').trim();
  var amountSen = params.amount_sen;
  if (!orderId || typeof amountSen !== 'number' || !Number.isInteger(amountSen) || amountSen <= 0) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'order_id and positive integer amount_sen required', detail: {} } };
  }

  var orders = readTable_(ctx, 'Orders');
  var ord = null;
  for (var i = 0; i < orders.length; i++) {
    if (orders[i].order_id === orderId) { ord = orders[i]; break; }
  }
  if (!ord) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };
  }

  var ops = readTable_(ctx, 'Operations');
  var opsMap = getOpsStatusMap_(ops);
  var txns = readTable_(ctx, 'BankTransactions');
  var allAllocs = readTable_(ctx, 'Allocations');
  var effTxns = getEffectiveTransactions_(txns, opsMap);

  var eff = effectiveStatus_(ord, ctx.nowMs);
  var balances = computeOrderBalances_(ord, eff, allAllocs, txns, ops);
  var isExceeding = amountSen > balances.net_retained;

  if (isExceeding && (!params.override_exceeding || !String(params.reason || '').trim())) {
    return {
      ok: false,
      error: { code: 'EXCEEDING_REFUND', message: 'Refund exceeds net retained amount', detail: { net_retained: balances.net_retained } }
    };
  }

  var destId = String(params.dest_id || ord.dest_id || 'REFUND').trim();
  var bankRef = String(params.bank_reference || generateId_('REF')).trim();
  for (var d = 0; d < effTxns.length; d++) {
    if (effTxns[d].dest_id === destId && effTxns[d].bank_reference === bankRef) {
      return { ok: false, error: { code: 'DUPLICATE_BANK_REFERENCE', message: 'Duplicate refund bank reference', detail: {} } };
    }
  }

  // All validations passed — start Operations-backed commit sequence.
  var txnId = generateId_('TXN');
  var opId = generateId_('OP');
  var opRow = {
    op_id: opId,
    type: 'record_refund',
    ref: txnId,
    status: 'prepared',
    expected_lines: 1,
    created_at: ctx.nowIso,
    committed_at: ''
  };
  var opStartRow = appendRows_(ctx, 'Operations', [opRow]);
  maybeCrash_('refund_after_op_prepared', { op_id: opId, txn_id: txnId });

  var txnRow = {
    txn_id: txnId,
    dest_id: destId,
    bank_reference: bankRef,
    amount_sen: amountSen,
    txn_time: params.txn_time || ctx.nowIso,
    recorded_by: params.recorded_by || 'treasurer',
    recorded_at: ctx.nowIso,
    status: 'recorded',
    op_id: opId
  };
  appendRows_(ctx, 'BankTransactions', [txnRow]);
  txns.push(txnRow);
  maybeCrash_('refund_after_txn_written', { op_id: opId, txn_id: txnId });

  var allocRow = {
    alloc_id: generateId_('AL'),
    txn_id: txnId,
    order_id: orderId,
    type: 'refund',
    amount_sen: amountSen,
    status: 'recorded',
    corrects: '',
    reason: params.reason || 'refund_recorded',
    recorded_by: params.recorded_by || 'treasurer',
    recorded_at: ctx.nowIso,
    op_id: opId
  };
  appendRows_(ctx, 'Allocations', [allocRow]);
  allAllocs.push(allocRow);
  maybeCrash_('refund_before_op_commit', { op_id: opId, txn_id: txnId });

  updateRowCell_(ctx, 'Operations', opStartRow, 'status', 'committed');
  updateRowCell_(ctx, 'Operations', opStartRow, 'committed_at', ctx.nowIso);
  opRow.status = 'committed';
  ops.push(opRow);
  maybeCrash_('refund_after_op_commit', { op_id: opId, txn_id: txnId });

  if (isExceeding) updateOrderFlag_(ctx, ord, 'exceeding_refund', true);
  var newBalances = computeOrderBalances_(ord, eff, allAllocs, txns, ops);
  updateOrderFlag_(ctx, ord, 'refund_owed', newBalances.refund_owed > 0);
  updateRowCell_(ctx, 'Orders', ord._rowIndex, 'last_reviewed_at', ctx.nowIso);

  writeTransition_(ctx, {
    op_id: opId,
    order_id: orderId,
    from_status: eff,
    to_status: eff,
    actor: params.recorded_by || 'treasurer',
    reason: 'refund:' + (params.reason || 'recorded')
  });

  if (typeof enqueueEmail_ === 'function') {
    enqueueEmail_(ctx, {
      order_id: orderId,
      type: 'refund_notice',
      event_ref: allocRow.alloc_id,
      instructions_version: ord.instructions_version,
      token_version: ord.token_version,
      recipient_email: ord.email_norm
    });
  }

  return { ok: true, data: { op_id: opId, txn_id: txnId, balances: newBalances } };
}

/**
 * Void an Allocation or BankTransaction (cascading to its allocations), preserving history (Section 5.4).
 */
function voidEntry_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return voidEntry_(lockedCtx, params);
    });
  }
  var reason = String(params.reason || '').trim();
  if (!reason) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Reason is required to void an entry', detail: {} } };
  }

  if (params.alloc_id) {
    var allocs = readTable_(ctx, 'Allocations');
    for (var i = 0; i < allocs.length; i++) {
      if (allocs[i].alloc_id === params.alloc_id) {
        updateRowCell_(ctx, 'Allocations', allocs[i]._rowIndex, 'status', 'voided');
        writeTransition_(ctx, {
          order_id: allocs[i].order_id,
          from_status: 'allocation_recorded',
          to_status: 'allocation_voided',
          actor: params.recorded_by || 'treasurer',
          reason: reason
        });
        return { ok: true, data: { voided_alloc_id: params.alloc_id } };
      }
    }
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Allocation not found', detail: {} } };
  }

  if (params.txn_id) {
    var txns = readTable_(ctx, 'BankTransactions');
    var found = false;
    for (var t = 0; t < txns.length; t++) {
      if (txns[t].txn_id === params.txn_id) {
        updateRowCell_(ctx, 'BankTransactions', txns[t]._rowIndex, 'status', 'voided');
        found = true;
        break;
      }
    }
    if (!found) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: 'BankTransaction not found', detail: {} } };
    }
    maybeCrash_('void_after_txn_voided', { txn_id: params.txn_id });

    var allAllocs = readTable_(ctx, 'Allocations');
    var voidedIdx = 0;
    for (var a = 0; a < allAllocs.length; a++) {
      if (allAllocs[a].txn_id === params.txn_id && allAllocs[a].status !== 'voided') {
        updateRowCell_(ctx, 'Allocations', allAllocs[a]._rowIndex, 'status', 'voided');
        maybeCrash_('void_after_alloc_voided', { txn_id: params.txn_id, index: voidedIdx });
        voidedIdx++;
      }
    }
    writeTransition_(ctx, {
      order_id: '',
      from_status: 'txn_recorded',
      to_status: 'txn_voided',
      actor: params.recorded_by || 'treasurer',
      reason: reason
    });
    return { ok: true, data: { voided_txn_id: params.txn_id } };
  }

  return { ok: false, error: { code: 'INVALID_INPUT', message: 'alloc_id or txn_id required', detail: {} } };
}

/**
 * Override a blocking flag on an order with a required reason (Section 5.4 / T54).
 * Cannot bypass Sigma allocations <= txn amount (`over_allocated`).
 */
function overrideFlag_(ctx, params) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return overrideFlag_(lockedCtx, params);
    });
  }
  var orderId = String(params.order_id || '').trim();
  var flag = String(params.flag || '').trim();
  var reason = String(params.reason || '').trim();
  if (!orderId || !flag || !reason) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'order_id, flag, and reason required', detail: {} } };
  }
  if (flag === 'over_allocated') {
    return { ok: false, error: { code: 'INVALID_STATE', message: 'Cannot override Sigma allocations <= txn amount invariant', detail: {} } };
  }

  var orders = readTable_(ctx, 'Orders');
  var ord = null;
  for (var i = 0; i < orders.length; i++) {
    if (orders[i].order_id === orderId) { ord = orders[i]; break; }
  }
  if (!ord) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Order not found', detail: {} } };
  }

  updateOrderFlag_(ctx, ord, flag, false);
  updateRowCell_(ctx, 'Orders', ord._rowIndex, 'last_reviewed_at', ctx.nowIso);
  writeTransition_(ctx, {
    order_id: orderId,
    from_status: ord.status,
    to_status: ord.status,
    actor: params.actor || 'treasurer',
    reason: 'override_flag:' + flag + ':' + reason
  });
  return { ok: true, data: { order_id: orderId, cleared_flag: flag } };
}
