/**
 * @fileoverview Event-keyed EmailLog queue, reconciler, priority processor,
 * stale-message suppression, and quota-aware sending.
 * Authority: handoff-v4.md Sections 5.6, 5.10, 10 (T29, T30, T38, T42, T57).
 */

var EMAIL_PRIORITIES_ = {
  payment_confirmed: 1,
  order_ack: 2,
  refund_notice: 3,
  slot_changed: 3,
  link_resend: 4,
  reminder: 5,
  digest: 6
};

/**
 * Enqueue an event-keyed email in EmailLog.
 * Unique message_key = order_id + ':' + type + ':' + event_ref prevents duplicates (T30, T57).
 */
function enqueueEmail_(ctx, params) {
  var orderId = String(params.order_id || '').trim();
  var type = String(params.type || '').trim();
  var eventRef = String(params.event_ref || 'default').trim();
  if (!type) return { ok: false, error: { code: 'INVALID_INPUT', message: 'Email type required', detail: {} } };

  var messageKey = orderId + ':' + type + ':' + eventRef;
  var existing = readTable_(ctx, 'EmailLog');
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].message_key === messageKey) {
      return { ok: true, duplicate: true, message_key: messageKey };
    }
  }

  var priority = EMAIL_PRIORITIES_[type] || 6;
  appendRows_(ctx, 'EmailLog', [{
    message_key: messageKey,
    order_id: orderId,
    type: type,
    event_ref: eventRef,
    priority: priority,
    status: 'queued',
    attempts: 0,
    last_error: '',
    queued_at: ctx.nowIso,
    sent_at: '',
    instructions_version: params.instructions_version || '',
    token_version: params.token_version || '',
    recipient_email: params.recipient_email || ''
  }]);

  return { ok: true, duplicate: false, message_key: messageKey };
}

/**
 * Derive required EmailLog rows from current order state (Section 5.10 / T29, T57).
 * Never alters payment or fulfilment status.
 */
function reconcileEmails_(ctx) {
  if (!ctx.lockHeld) {
    return withScriptLock_({ ctx: ctx }, function (lockedCtx) {
      return reconcileEmails_(lockedCtx);
    });
  }
  var cfg = readConfig_(ctx);
  var orders = readTable_(ctx, 'Orders');
  var d3Ms = (cfg.reminder_d3_days || 3) * 86400000;
  var d5Ms = (cfg.reminder_d5_days || 5) * 86400000;
  var enqueued = 0;

  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    if (ord.closed_at) continue;
    var eff = effectiveStatus_(ord, ctx.nowMs);

    if (eff === 'pending_payment' || eff === 'payment_submitted' || eff === 'paid' || eff === 'collected') {
      var rAck = enqueueEmail_(ctx, {
        order_id: ord.order_id,
        type: 'order_ack',
        event_ref: 'initial',
        instructions_version: ord.instructions_version,
        token_version: ord.token_version,
        recipient_email: ord.email_norm
      });
      if (!rAck.duplicate) enqueued++;
    }

    if (eff === 'paid' || eff === 'collected') {
      var rPaid = enqueueEmail_(ctx, {
        order_id: ord.order_id,
        type: 'payment_confirmed',
        event_ref: 'paid',
        instructions_version: ord.instructions_version,
        token_version: ord.token_version,
        recipient_email: ord.email_norm
      });
      if (!rPaid.duplicate) enqueued++;
    }

    if (eff === 'payment_submitted') {
      var refMs = Date.parse(ord.first_receipt_at || ord.last_reviewed_at || ord.created_at);
      if (Number.isFinite(refMs)) {
        if (ctx.nowMs - refMs >= d3Ms) {
          var rD3 = enqueueEmail_(ctx, {
            order_id: ord.order_id,
            type: 'reminder',
            event_ref: 'd3',
            instructions_version: ord.instructions_version,
            token_version: ord.token_version,
            recipient_email: ord.email_norm
          });
          if (!rD3.duplicate) enqueued++;
        }
        if (ctx.nowMs - refMs >= d5Ms) {
          var rD5 = enqueueEmail_(ctx, {
            order_id: ord.order_id,
            type: 'reminder',
            event_ref: 'd5',
            instructions_version: ord.instructions_version,
            token_version: ord.token_version,
            recipient_email: ord.email_norm
          });
          if (!rD5.duplicate) enqueued++;
        }
      }
    }
  }

  return { ok: true, data: { enqueued: enqueued } };
}

/**
 * Build email subject/body from latest order state (regenerates on token/instructions_version change).
 */
function buildEmailContent_(ctx, row, ord, cfg) {
  if (row && row.type === 'digest' && typeof buildDailyDigestEmail_ === 'function') {
    return buildDailyDigestEmail_(ctx, row.event_ref);
  }
  var activeCfg = cfg || readConfig_(ctx);
  var siteOrigin = ctx.props.SITE_ORIGIN || 'https://csvtestpage.pages.dev';
  var token = ord ? deriveOrderToken_(ord.order_id, ord.token_version, ctx.props.server_secret, activeCfg.secret_epoch) : '';
  var link = ord ? (siteOrigin + '/order#o=' + encodeURIComponent(ord.order_id) + '&t=' + encodeURIComponent(token)) : siteOrigin;
  var pickupCode = ord ? derivePickupCode_(ord.order_id, ctx.props.server_secret) : '';
  var dest = (ord && ord.dest_id && typeof findDestination_ === 'function') ? findDestination_(ctx, ord.dest_id) : null;

  var subject = '[CSV Club] Order ' + row.order_id + ' (' + row.type + ')';
  var body = 'Order ID: ' + row.order_id + '\n' +
    'Link: ' + link + '\n' +
    (pickupCode ? ('Pickup code: ' + pickupCode + '\n') : '') +
    (ord ? ('Payment reference: ' + ord.order_id + ' (dest ' + (ord.dest_id || '') + (dest && dest.recipient_name ? (' - ' + dest.recipient_name) : '') + ', instructions v' + ord.instructions_version + ')\n') : '');
  return { subject: subject, body: body };
}

/**
 * Process queued EmailLog rows by priority, suppressing stale messages and
 * respecting MailApp daily quota (Section 5.10 / T42).
 */
function processEmailQueue_(ctx) {
  invalidateRowCache_(ctx);
  var cfg = readConfig_(ctx);
  var queue = readTable_(ctx, 'EmailLog').filter(function (r) { return r.status === 'queued'; });
  queue.sort(function (a, b) {
    var pa = Number(a.priority) || 6;
    var pb = Number(b.priority) || 6;
    if (pa !== pb) return pa - pb;
    return String(a.queued_at).localeCompare(String(b.queued_at));
  });

  var orders = readTable_(ctx, 'Orders');
  var ordersById = {};
  for (var o = 0; o < orders.length; o++) ordersById[orders[o].order_id] = orders[o];

  var remaining = Math.min(MailApp.getRemainingDailyQuota(), cfg.daily_email_quota || 90);
  var sent = 0;
  var suppressed = 0;
  var deferred = 0;

  for (var i = 0; i < queue.length; i++) {
    var row = queue[i];
    var ord = row.order_id ? ordersById[row.order_id] : null;
    var eff = ord ? effectiveStatus_(ord, ctx.nowMs) : '';

    // Stale-message suppression at send time (Section 5.10).
    var shouldSuppress = false;
    if (ord) {
      if (row.type === 'order_ack' && (eff === 'cancelled' || eff === 'expired')) shouldSuppress = true;
      if (row.type === 'reminder' && eff !== 'payment_submitted') shouldSuppress = true;
      if (row.type === 'payment_confirmed' && eff !== 'paid' && eff !== 'collected') shouldSuppress = true;
      if (row.type === 'slot_changed' && (eff === 'cancelled' || eff === 'expired' || eff === 'collected')) shouldSuppress = true;
      if (row.type === 'link_resend' && !isLinkAccessible_(ord, ctx.nowMs, cfg)) shouldSuppress = true;
    }
    if (shouldSuppress) {
      updateRowCell_(ctx, 'EmailLog', row._rowIndex, 'status', 'suppressed');
      suppressed++;
      continue;
    }

    if (remaining <= 0) {
      deferred = queue.length - i;
      upsertHealth_(ctx, 'email_quota_exhausted', 'email', 'high', 'EmailLog',
        'Daily email quota exhausted; ' + deferred + ' messages deferred');
      break;
    }

    var recipient = (ord && ord.email_norm) ? ord.email_norm : row.recipient_email;
    if (!recipient) {
      updateRowFields_(ctx, 'EmailLog', row._rowIndex, { status: 'failed', last_error: 'NO_RECIPIENT' });
      continue;
    }

    // Regenerate content if token_version or instructions_version changed since queueing.
    var content = buildEmailContent_(ctx, row, ord, cfg);
    try {
      MailApp.sendEmail({ to: recipient, subject: content.subject, body: content.body });
      remaining--;
      sent++;
      updateRowFields_(ctx, 'EmailLog', row._rowIndex, {
        status: 'sent',
        attempts: (Number(row.attempts) || 0) + 1,
        sent_at: ctx.nowIso,
        last_error: '',
        instructions_version: ord ? ord.instructions_version : row.instructions_version,
        token_version: ord ? ord.token_version : row.token_version,
        recipient_email: recipient
      });
      clearHealth_(ctx, 'email_send_error:' + row.message_key);
    } catch (err) {
      var errMsg = String(err && err.message ? err.message : 'SEND_FAILED');
      updateRowFields_(ctx, 'EmailLog', row._rowIndex, {
        attempts: (Number(row.attempts) || 0) + 1,
        last_error: errMsg
      });
      upsertHealth_(ctx, 'email_send_error:' + row.message_key, 'email', 'medium', row.order_id || 'EmailLog', errMsg);
    }
  }

  if (deferred === 0) {
    clearHealth_(ctx, 'email_quota_exhausted');
  }
  return { ok: true, data: { sent: sent, suppressed: suppressed, deferred: deferred, quota_remaining: remaining } };
}
