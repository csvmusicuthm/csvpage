/**
 * @fileoverview Event-keyed EmailLog queue, reconciler, priority processor,
 * stale-message suppression, bilingual HTML templates, and quota-aware sending.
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
 * Determine whether email sending is strictly queue-only (default: true).
 * Set Script Property EMAIL_QUEUE_ONLY = 'false' (or '0'/'no') to opt into instant send.
 */
function isEmailQueueOnly_(ctx) {
  var raw = ctx && ctx.props && ctx.props.EMAIL_QUEUE_ONLY !== undefined && ctx.props.EMAIL_QUEUE_ONLY !== null
    ? String(ctx.props.EMAIL_QUEUE_ONLY).trim().toLowerCase()
    : '';
  if (!raw) return true;
  return raw !== 'false' && raw !== '0' && raw !== 'no';
}

/**
 * Determine whether the current effective user is allowed to send emails.
 * If Script Property EMAIL_WORKER_EMAIL is set, only a matching effective user may send;
 * if unset, preserves existing behavior.
 */
function canCurrentUserSendEmails_(ctx) {
  var workerEmail = ctx && ctx.props && ctx.props.EMAIL_WORKER_EMAIL !== undefined && ctx.props.EMAIL_WORKER_EMAIL !== null
    ? String(ctx.props.EMAIL_WORKER_EMAIL).trim().toLowerCase()
    : '';
  if (!workerEmail) return true;
  var effectiveEmail = '';
  try {
    if (typeof Session !== 'undefined' && Session && typeof Session.getEffectiveUser === 'function') {
      var user = Session.getEffectiveUser();
      effectiveEmail = user && typeof user.getEmail === 'function'
        ? String(user.getEmail() || '').trim().toLowerCase()
        : '';
    }
  } catch (_) {
    effectiveEmail = '';
  }
  return Boolean(effectiveEmail && effectiveEmail === workerEmail);
}

/**
 * Send an email using the authenticated trigger owner's default address,
 * keeping `name: 'CSV Music Club'` and omitting `noReply` and custom `from`
 * so SPF/DKIM alignment stays intact. Prefers GmailApp with MailApp fallback.
 */
function sendEmailMessage_(recipient, content) {
  var opts = { name: 'CSV Music Club' };
  if (content && content.htmlBody) opts.htmlBody = content.htmlBody;
  if (typeof GmailApp !== 'undefined' && GmailApp && typeof GmailApp.sendEmail === 'function') {
    try {
      GmailApp.sendEmail(recipient, content.subject, content.body, opts);
      return;
    } catch (err) {
      var msg = String(err && err.message ? err.message : err);
      if (!/permission|authoriz|scope|insufficient/i.test(msg)) {
        throw err;
      }
      // If gmail.send scope is not yet authorized, fall back cleanly to MailApp.
    }
  }
  var mailOpts = {
    to: recipient,
    name: 'CSV Music Club',
    subject: content.subject,
    body: content.body
  };
  if (content && content.htmlBody) mailOpts.htmlBody = content.htmlBody;
  MailApp.sendEmail(mailOpts);
}

/**
 * Escape HTML special characters for safe inline email rendering.
 */
function escapeHtml_(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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
 * Enqueue a batch of event-keyed emails in EmailLog with a single read + single append.
 * Preserves message_key uniqueness (T30, T57).
 */
function enqueueEmailsBatch_(ctx, items) {
  if (!items || items.length === 0) {
    return { ok: true, enqueued: 0, queuedKeys: [] };
  }
  var existing = readTable_(ctx, 'EmailLog');
  var seenKeys = {};
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].message_key) seenKeys[existing[i].message_key] = true;
  }

  var rowsToAppend = [];
  var queuedKeys = [];
  for (var j = 0; j < items.length; j++) {
    var params = items[j];
    var orderId = String(params.order_id || '').trim();
    var type = String(params.type || '').trim();
    var eventRef = String(params.event_ref || 'default').trim();
    if (!type) continue;
    var messageKey = orderId + ':' + type + ':' + eventRef;
    if (seenKeys[messageKey]) continue;
    seenKeys[messageKey] = true;
    rowsToAppend.push({
      message_key: messageKey,
      order_id: orderId,
      type: type,
      event_ref: eventRef,
      priority: EMAIL_PRIORITIES_[type] || 6,
      status: 'queued',
      attempts: 0,
      last_error: '',
      queued_at: ctx.nowIso,
      sent_at: '',
      instructions_version: params.instructions_version || '',
      token_version: params.token_version || '',
      recipient_email: params.recipient_email || ''
    });
    queuedKeys.push(messageKey);
  }

  if (rowsToAppend.length > 0) {
    appendRows_(ctx, 'EmailLog', rowsToAppend);
  }
  return { ok: true, enqueued: rowsToAppend.length, queuedKeys: queuedKeys };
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
  var candidates = [];

  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    if (ord.closed_at) continue;
    var eff = effectiveStatus_(ord, ctx.nowMs);

    if (eff === 'pending_payment' || eff === 'payment_submitted' || eff === 'paid' || eff === 'collected') {
      candidates.push({
        order_id: ord.order_id,
        type: 'order_ack',
        event_ref: 'initial',
        instructions_version: ord.instructions_version,
        token_version: ord.token_version,
        recipient_email: ord.email_norm
      });
    }

    if (eff === 'paid' || eff === 'collected') {
      candidates.push({
        order_id: ord.order_id,
        type: 'payment_confirmed',
        event_ref: 'paid',
        instructions_version: ord.instructions_version,
        token_version: ord.token_version,
        recipient_email: ord.email_norm
      });
    }

    if (eff === 'payment_submitted') {
      var refMs = Date.parse(ord.first_receipt_at || ord.last_reviewed_at || ord.created_at);
      if (Number.isFinite(refMs)) {
        if (ctx.nowMs - refMs >= d3Ms) {
          candidates.push({
            order_id: ord.order_id,
            type: 'reminder',
            event_ref: 'd3',
            instructions_version: ord.instructions_version,
            token_version: ord.token_version,
            recipient_email: ord.email_norm
          });
        }
        if (ctx.nowMs - refMs >= d5Ms) {
          candidates.push({
            order_id: ord.order_id,
            type: 'reminder',
            event_ref: 'd5',
            instructions_version: ord.instructions_version,
            token_version: ord.token_version,
            recipient_email: ord.email_norm
          });
        }
      }
    }
  }

  var batchRes = enqueueEmailsBatch_(ctx, candidates);
  return { ok: true, data: { enqueued: batchRes.enqueued } };
}

/**
 * Bilingual subject line for customer-facing order emails.
 */
function getEmailSubject_(row) {
  var orderId = row && row.order_id ? String(row.order_id).trim() : '';
  var type = row && row.type ? String(row.type).trim() : '';
  switch (type) {
    case 'order_ack':
      return '【敦大心语轩音乐坊】订单已收到 ' + orderId + ' | Order Received';
    case 'payment_confirmed':
      return '【敦大心语轩音乐坊】付款已确认，可准备取货 ' + orderId + ' | Payment Confirmed';
    case 'link_resend':
      return '【敦大心语轩音乐坊】您的订单链接 ' + orderId + ' | Your Order Link';
    case 'refund_notice':
      return '【敦大心语轩音乐坊】退款通知 ' + orderId + ' | Refund Notice';
    case 'slot_changed':
      return '【敦大心语轩音乐坊】取货时段更新 ' + orderId + ' | Pickup Slot Updated';
    case 'reminder':
      return '【敦大心语轩音乐坊】订单状态更新 ' + orderId + ' | Order Status Update';
    default:
      return '【敦大心语轩音乐坊】订单通知 ' + orderId + ' | Order Update';
  }
}

/**
 * Format pickup slot label cleanly for email summaries.
 */
function formatEmailSlotLabel_(ctx, ord) {
  if (!ord) return '';
  var slotObj = null;
  if (ord.slot_snapshot) {
    try {
      slotObj = JSON.parse(ord.slot_snapshot);
    } catch (_) {
      slotObj = null;
    }
  }
  if (!slotObj && ord.slot_id && typeof findSlot_ === 'function') {
    slotObj = findSlot_(ctx, ord.slot_id);
  }
  if (!slotObj) return String(ord.slot_id || '').trim();
  var dateStr = formatSheetDate_(slotObj.date);
  var startStr = formatSheetTime_(slotObj.start).slice(0, 5);
  var endStr = formatSheetTime_(slotObj.end).slice(0, 5);
  var timeRange = (startStr && endStr) ? (startStr + '–' + endStr) : (startStr || endStr);
  var head = [dateStr, timeRange].filter(Boolean).join(' ');
  return slotObj.location ? (head ? (head + ' · ' + slotObj.location) : String(slotObj.location)) : head;
}

/**
 * Build compact order summary fields (items, total, pickup slot) for email templates.
 */
function buildOrderEmailSummary_(ctx, ord) {
  if (!ord) return { itemsText: '', totalRm: '', slotLabel: '' };
  var allLines = readTable_(ctx, 'OrderLines');
  var items = [];
  for (var i = 0; i < allLines.length; i++) {
    var ln = allLines[i];
    if (ln.order_id !== ord.order_id) continue;
    if (ord.op_id && ln.op_id && ln.op_id !== ord.op_id) continue;
    var nm = String(ln.name_zh || ln.name_en || ln.sku_id || '').trim();
    if (ln.name_zh && ln.name_en && ln.name_zh !== ln.name_en) {
      nm = ln.name_zh + ' / ' + ln.name_en;
    }
    var variant = String(ln.variant_label || '').trim();
    if (variant && variant.toLowerCase() !== 'std') nm += ' (' + variant + ')';
    items.push(String(ln.qty || 1) + '× ' + nm);
  }
  var totalRm = 'RM ' + ((Number(ord.total_sen) || 0) / 100).toFixed(2);
  var slotLabel = formatEmailSlotLabel_(ctx, ord);
  return {
    itemsText: items.join(', '),
    totalRm: totalRm,
    slotLabel: slotLabel
  };
}

/**
 * Build bilingual email subject, plain-text body, and clean inline-CSS htmlBody
 * from latest order state (regenerates on token/instructions_version change).
 */
function buildEmailContent_(ctx, row, ord, cfg) {
  if (row && row.type === 'digest' && typeof buildDailyDigestEmail_ === 'function') {
    return buildDailyDigestEmail_(ctx, row.event_ref);
  }
  var activeCfg = cfg || readConfig_(ctx);
  var siteOrigin = String(ctx.props.SITE_ORIGIN || 'https://csvtestpage.pages.dev').replace(/\/+$/, '');
  var token = ord ? deriveOrderToken_(ord.order_id, ord.token_version, ctx.props.server_secret, activeCfg.secret_epoch) : '';
  var link = ord ? (siteOrigin + '/order#o=' + encodeURIComponent(ord.order_id) + '&t=' + encodeURIComponent(token)) : siteOrigin;
  var eff = ord ? effectiveStatus_(ord, ctx.nowMs) : '';
  var showPickupCode = Boolean(ord && (eff === 'pending_payment' || eff === 'payment_submitted' || eff === 'paid') && row.type !== 'refund_notice');
  var pickupCode = showPickupCode ? derivePickupCode_(ord.order_id, ctx.props.server_secret) : '';
  var dest = (ord && ord.dest_id && typeof findDestination_ === 'function') ? findDestination_(ctx, ord.dest_id) : null;
  var summary = buildOrderEmailSummary_(ctx, ord);
  var buyerName = (ord && ord.name && ord.name !== '[REDACTED]') ? String(ord.name).trim() : '';

  var subject = getEmailSubject_(row);

  var introZh = '以下是您的订单最新资讯。';
  var introEn = 'Here is the latest update for your order.';
  if (row.type === 'order_ack') {
    introZh = '感谢您的订购！我们已收到您的订单。请点击下方按钮查看付款二维码并上传付款凭证。';
    introEn = 'Thank you for your order! We have received it. Use the button below to view the DuitNow QR and upload your payment receipt.';
  } else if (row.type === 'payment_confirmed') {
    introZh = '您的付款已确认！请在您的取货时段前往摊位，并出示下方 6 位数取货码。';
    introEn = 'Your payment has been confirmed! Please visit our booth during your pickup slot and show the 6-digit pickup code below.';
  } else if (row.type === 'link_resend') {
    introZh = pickupCode
      ? '这是您的专属订单页面链接，点击下方按钮即可查看订单状态与取货码。'
      : '这是您的专属订单页面链接，点击下方按钮即可查看订单状态。';
    introEn = pickupCode
      ? 'Here is your personal order link. Click the button below to view your order status and pickup code.'
      : 'Here is your personal order link. Click the button below to view your order status.';
  } else if (row.type === 'refund_notice') {
    introZh = '我们已记录此订单的退款处理，详情请查看您的订单页面。';
    introEn = 'A refund update has been recorded for your order. Please view your order page for details.';
  } else if (row.type === 'slot_changed') {
    introZh = '您的取货时段有更新，请点击下方按钮查看或重新选择取货时段。';
    introEn = 'There is an update to your pickup slot. Please click below to review or choose a new slot.';
  } else if (row.type === 'reminder') {
    introZh = '您的付款凭证正在核对中，您可随时点击下方按钮查看最新进度。';
    introEn = 'Your payment receipt is still under review. You can check the latest status anytime using the button below.';
  }

  var greetingZh = buyerName ? ('您好，' + buyerName + '：') : '您好：';
  var greetingEn = buyerName ? ('Hi ' + buyerName + ',') : 'Hi there,';

  var textLines = [
    greetingZh + ' ' + greetingEn,
    '',
    introZh,
    introEn,
    '',
    '订单编号 / Order ID: ' + row.order_id
  ];
  if (summary.itemsText) textLines.push('商品 / Items: ' + summary.itemsText);
  if (summary.totalRm) textLines.push('合计 / Total: ' + summary.totalRm);
  if (summary.slotLabel) textLines.push('取货时段 / Pickup Slot: ' + summary.slotLabel);
  if (row.type === 'order_ack' && dest && dest.recipient_name) {
    textLines.push('收款人 / Pay To: ' + dest.recipient_name);
  }
  if (pickupCode) {
    textLines.push('');
    textLines.push('取货码 / Pickup Code: ' + pickupCode);
  }
  textLines.push('');
  textLines.push('查看订单 / View Order: ' + link);

  var payToHtml = (row.type === 'order_ack' && dest && dest.recipient_name)
    ? '<tr><td style="padding:4px 0;color:#5b5852;font-size:13px;">收款人 / Pay To</td><td style="padding:4px 0;text-align:right;font-weight:600;font-size:13px;">' + escapeHtml_(dest.recipient_name) + '</td></tr>'
    : '';
  var itemsHtml = summary.itemsText
    ? '<tr><td style="padding:4px 0;color:#5b5852;font-size:13px;vertical-align:top;">商品 / Items</td><td style="padding:4px 0;text-align:right;font-size:13px;">' + escapeHtml_(summary.itemsText) + '</td></tr>'
    : '';
  var totalHtml = summary.totalRm
    ? '<tr><td style="padding:4px 0;color:#5b5852;font-size:13px;">合计 / Total</td><td style="padding:4px 0;text-align:right;font-weight:700;font-size:14px;">' + escapeHtml_(summary.totalRm) + '</td></tr>'
    : '';
  var slotHtml = summary.slotLabel
    ? '<tr><td style="padding:4px 0;color:#5b5852;font-size:13px;vertical-align:top;">取货时段 / Pickup</td><td style="padding:4px 0;text-align:right;font-size:13px;">' + escapeHtml_(summary.slotLabel) + '</td></tr>'
    : '';
  var pickupHtml = pickupCode
    ? '<div style="margin:18px 0;padding:14px;background:#f4f6f7;border:1px solid #dde1e3;border-radius:12px;text-align:center;">' +
    '<div style="font-size:12px;color:#5b5852;margin-bottom:4px;">取货码 / Pickup Code</div>' +
    '<div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:6px;color:#16181a;">' + escapeHtml_(pickupCode) + '</div>' +
    '</div>'
    : '';

  var htmlBody = '' +
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,\'Noto Sans SC\',sans-serif;background:#f4f6f7;padding:24px 12px;color:#16181a;">' +
    '<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dde1e3;border-radius:16px;padding:24px;">' +
    '<div style="font-size:16px;font-weight:700;color:#1d6e8c;margin-bottom:14px;">敦大心语轩音乐坊 · CSV Music Club</div>' +
    '<p style="margin:0 0 8px 0;font-size:15px;font-weight:600;">' + escapeHtml_(greetingZh) + '</p>' +
    '<p style="margin:0 0 12px 0;font-size:14px;line-height:1.5;color:#16181a;">' + escapeHtml_(introZh) + '</p>' +
    '<p style="margin:0 0 6px 0;font-size:14px;font-weight:600;color:#5b5852;">' + escapeHtml_(greetingEn) + '</p>' +
    '<p style="margin:0 0 18px 0;font-size:13px;line-height:1.5;color:#5b5852;">' + escapeHtml_(introEn) + '</p>' +
    '<table style="width:100%;border-collapse:collapse;border-top:1px solid #dde1e3;border-bottom:1px solid #dde1e3;padding:8px 0;">' +
    '<tr><td style="padding:4px 0;color:#5b5852;font-size:13px;">订单编号 / Order ID</td><td style="padding:4px 0;text-align:right;font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:700;font-size:13px;">' + escapeHtml_(row.order_id) + '</td></tr>' +
    itemsHtml +
    totalHtml +
    slotHtml +
    payToHtml +
    '</table>' +
    pickupHtml +
    '<div style="text-align:center;margin:22px 0 16px 0;">' +
    '<a href="' + escapeHtml_(link) + '" style="display:inline-block;background:#1d6e8c;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 28px;border-radius:24px;">查看订单 / View Order</a>' +
    '</div>' +
    '<p style="margin:14px 0 0 0;font-size:12px;line-height:1.5;color:#5b5852;text-align:center;">' +
    '如果按钮无法点击，请<a href="' + escapeHtml_(link) + '" style="color:#1d6e8c;">点击此处打开订单页</a> / If the button doesn\'t work, <a href="' + escapeHtml_(link) + '" style="color:#1d6e8c;">open your order page here</a>.' +
    '</p>' +
    '</div>' +
    '</div>';

  return { subject: subject, body: textLines.join('\n'), htmlBody: htmlBody };
}

/**
 * Determine whether a queued EmailLog row is stale and should be suppressed at send time (Section 5.10).
 */
function shouldSuppressEmailRow_(row, ord, nowMs, cfg) {
  if (!ord) return false;
  var eff = effectiveStatus_(ord, nowMs);
  if (row.type === 'order_ack' && (eff === 'cancelled' || eff === 'expired')) return true;
  if (row.type === 'reminder' && eff !== 'payment_submitted') return true;
  if (row.type === 'payment_confirmed' && eff !== 'paid' && eff !== 'collected') return true;
  if (row.type === 'slot_changed' && (eff === 'cancelled' || eff === 'expired' || eff === 'collected')) return true;
  if (row.type === 'link_resend' && !isLinkAccessible_(ord, nowMs, cfg)) return true;
  return false;
}

/**
 * Locate an EmailLog row by unique message_key.
 */
function findEmailLogRowByKey_(ctx, messageKey) {
  var rows = readTable_(ctx, 'EmailLog');
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].message_key === messageKey) return rows[i];
  }
  return null;
}

/**
 * Reconcile stale in-flight 'sending' rows (older than recovery_age_minutes)
 * to 'uncertain' under ScriptLock so they are never silently double-sent.
 */
function reconcileStaleSendingEmails_(ctx) {
  var cfg = readConfig_(ctx);
  var ageMs = (cfg.recovery_age_minutes || 2) * 60000;
  var rows = readTable_(ctx, 'EmailLog');
  var reconciled = 0;
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (r.status !== 'sending') continue;
    var rawErr = String(r.last_error || '');
    var tsStr = rawErr.indexOf('sending:') === 0 ? rawErr.slice(8) : '';
    var tsMs = Date.parse(tsStr);
    if (!Number.isFinite(tsMs) || (ctx.nowMs - tsMs) >= ageMs) {
      updateRowFields_(ctx, 'EmailLog', r._rowIndex, {
        status: 'uncertain',
        last_error: 'SEND_INTERRUPTED'
      });
      upsertHealth_(ctx, 'email_send_uncertain:' + r.message_key, 'email', 'medium', r.order_id || 'EmailLog',
        'Email send interrupted mid-flight; verify Gmail Sent before resending');
      reconciled++;
    }
  }
  return reconciled;
}

/**
 * Best-effort instant send for a single newly queued EmailLog row.
 * Atomically claims queued -> sending under ScriptLock, sends outside lock,
 * and finalizes by message_key under ScriptLock. Never throws or fails the caller.
 */
function trySendSingleEmailNow_(ctx, messageKey) {
  if (isEmailQueueOnly_(ctx) || !canCurrentUserSendEmails_(ctx)) {
    return { ok: true, queued_only: true, skipped: true, reason: isEmailQueueOnly_(ctx) ? 'QUEUE_ONLY' : 'EMAIL_WORKER_MISMATCH' };
  }
  if (!messageKey || (ctx && ctx.lockHeld)) {
    return { ok: false, skipped: true, reason: ctx && ctx.lockHeld ? 'LOCK_HELD' : 'NO_KEY' };
  }
  try {
    var quotaRaw = MailApp.getRemainingDailyQuota();
    var claimRes = withScriptLock_({ ctx: ctx }, function (lctx) {
      var cfg = readConfig_(lctx);
      var remaining = Math.min(quotaRaw, cfg.daily_email_quota || 90);
      if (remaining <= 0) {
        return { deferred: true, reason: 'QUOTA_EXHAUSTED' };
      }

      var rows = readTable_(lctx, 'EmailLog');
      var row = null;
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].message_key === messageKey) { row = rows[i]; break; }
      }
      if (!row || row.status !== 'queued') {
        return { skipped: true };
      }

      var ord = null;
      if (row.order_id) {
        var orders = readTable_(lctx, 'Orders');
        for (var o = 0; o < orders.length; o++) {
          if (orders[o].order_id === row.order_id) { ord = orders[o]; break; }
        }
      }

      if (shouldSuppressEmailRow_(row, ord, lctx.nowMs, cfg)) {
        updateRowCell_(lctx, 'EmailLog', row._rowIndex, 'status', 'suppressed');
        return { suppressed: true };
      }

      // Priority guard (Section 5.10): never jump ahead of higher-priority queued emails when quota is tight.
      var rowPrio = Number(row.priority) || 6;
      var higherPrioCount = 0;
      for (var j = 0; j < rows.length; j++) {
        var other = rows[j];
        if (other.message_key === messageKey || other.status !== 'queued') continue;
        if ((Number(other.priority) || 6) < rowPrio) higherPrioCount++;
      }
      if (remaining <= higherPrioCount) {
        return { deferred: true, reason: 'HIGHER_PRIORITY_PENDING' };
      }

      var recipient = (ord && ord.email_norm) ? ord.email_norm : row.recipient_email;
      if (!recipient) {
        return { deferred: true, reason: 'NO_RECIPIENT' };
      }

      updateRowFields_(lctx, 'EmailLog', row._rowIndex, {
        status: 'sending',
        last_error: 'sending:' + lctx.nowIso
      });
      return { claimed: true, row: row, ord: ord, cfg: cfg, recipient: recipient };
    });

    if (claimRes && claimRes.busy) {
      return { ok: false, deferred: true, reason: 'BUSY' };
    }
    if (!claimRes || !claimRes.claimed) {
      if (claimRes && claimRes.skipped) return { ok: true, skipped: true };
      if (claimRes && claimRes.suppressed) return { ok: true, suppressed: true };
      return { ok: false, deferred: true, reason: (claimRes && claimRes.reason) || 'DEFERRED' };
    }

    var content = buildEmailContent_(ctx, claimRes.row, claimRes.ord, claimRes.cfg);

    try {
      sendEmailMessage_(claimRes.recipient, content);
    } catch (sendErr) {
      var errMsg = String(sendErr && sendErr.message ? sendErr.message : 'SEND_FAILED');
      withScriptLock_({ ctx: ctx }, function (lctx) {
        var fresh = findEmailLogRowByKey_(lctx, messageKey);
        if (fresh && fresh.status === 'sending') {
          updateRowFields_(lctx, 'EmailLog', fresh._rowIndex, {
            status: 'queued',
            attempts: (Number(fresh.attempts) || 0) + 1,
            last_error: errMsg
          });
        }
      });
      return { ok: false, deferred: true };
    }

    withScriptLock_({ ctx: ctx }, function (lctx) {
      var fresh = findEmailLogRowByKey_(lctx, messageKey);
      if (fresh) {
        updateRowFields_(lctx, 'EmailLog', fresh._rowIndex, {
          status: 'sent',
          attempts: (Number(fresh.attempts) || 0) + 1,
          sent_at: lctx.nowIso,
          last_error: '',
          instructions_version: claimRes.ord ? claimRes.ord.instructions_version : fresh.instructions_version,
          token_version: claimRes.ord ? claimRes.ord.token_version : fresh.token_version,
          recipient_email: claimRes.recipient
        });
      }
      clearHealth_(lctx, 'email_send_error:' + messageKey);
    });
    return { ok: true, sent: true };
  } catch (_) {
    return { ok: false, deferred: true };
  }
}

/**
 * Process queued EmailLog rows by priority, suppressing stale messages and
 * respecting MailApp daily quota (Section 5.10 / T42).
 * Uses atomic queued -> sending -> sent claims under ScriptLock, sending outside lock.
 */
function processEmailQueue_(ctx) {
  if (!canCurrentUserSendEmails_(ctx)) {
    return { ok: true, data: { sent: 0, suppressed: 0, deferred: 0, skipped: true, reason: 'EMAIL_WORKER_MISMATCH' } };
  }
  var quotaRaw = MailApp.getRemainingDailyQuota();
  var initRes = withScriptLock_({ ctx: ctx }, function (lctx) {
    reconcileStaleSendingEmails_(lctx);
    var cfg = readConfig_(lctx);
    var queue = readTable_(lctx, 'EmailLog').filter(function (r) { return r.status === 'queued'; });
    queue.sort(function (a, b) {
      var pa = Number(a.priority) || 6;
      var pb = Number(b.priority) || 6;
      if (pa !== pb) return pa - pb;
      return String(a.queued_at).localeCompare(String(b.queued_at));
    });
    return {
      cfg: cfg,
      remaining: Math.min(quotaRaw, cfg.daily_email_quota || 90),
      candidateKeys: queue.map(function (r) { return r.message_key; })
    };
  });
  if (initRes && initRes.busy) {
    return { ok: false, busy: true, error: { code: 'BUSY', message: 'Server is busy; email queue deferred', detail: {} } };
  }

  var remaining = initRes.remaining;
  var candidateKeys = initRes.candidateKeys;
  var sent = 0;
  var suppressed = 0;
  var deferred = 0;

  for (var i = 0; i < candidateKeys.length; i++) {
    var key = candidateKeys[i];
    var claim = withScriptLock_({ ctx: ctx }, function (lctx) {
      var cfg = readConfig_(lctx);
      var row = findEmailLogRowByKey_(lctx, key);
      if (!row || row.status !== 'queued') {
        return { skip: true };
      }

      var ord = null;
      if (row.order_id) {
        var orders = readTable_(lctx, 'Orders');
        for (var o = 0; o < orders.length; o++) {
          if (orders[o].order_id === row.order_id) { ord = orders[o]; break; }
        }
      }

      if (shouldSuppressEmailRow_(row, ord, lctx.nowMs, cfg)) {
        updateRowCell_(lctx, 'EmailLog', row._rowIndex, 'status', 'suppressed');
        return { suppressed: true };
      }

      if (remaining <= 0) {
        return { quotaExhausted: true };
      }

      var recipient = (ord && ord.email_norm) ? ord.email_norm : row.recipient_email;
      if (!recipient) {
        updateRowFields_(lctx, 'EmailLog', row._rowIndex, { status: 'failed', last_error: 'NO_RECIPIENT' });
        return { skip: true };
      }

      updateRowFields_(lctx, 'EmailLog', row._rowIndex, {
        status: 'sending',
        last_error: 'sending:' + lctx.nowIso
      });
      return { claimed: true, row: row, ord: ord, cfg: cfg, recipient: recipient };
    });

    if (claim && claim.busy) break;
    if (claim && claim.suppressed) {
      suppressed++;
      continue;
    }
    if (claim && claim.quotaExhausted) {
      withScriptLock_({ ctx: ctx }, function (lctx) {
        var queuedLeft = readTable_(lctx, 'EmailLog').filter(function (r) { return r.status === 'queued'; }).length;
        deferred = queuedLeft > 0 ? queuedLeft : (candidateKeys.length - i);
        upsertHealth_(lctx, 'email_quota_exhausted', 'email', 'high', 'EmailLog',
          'Daily email quota exhausted; ' + deferred + ' messages deferred');
      });
      break;
    }
    if (!claim || !claim.claimed) continue;

    // Regenerate content if token_version or instructions_version changed since queueing.
    var content = buildEmailContent_(ctx, claim.row, claim.ord, claim.cfg);

    try {
      sendEmailMessage_(claim.recipient, content);
      remaining--;
      sent++;
      withScriptLock_({ ctx: ctx }, function (lctx) {
        var fresh = findEmailLogRowByKey_(lctx, key);
        if (fresh) {
          updateRowFields_(lctx, 'EmailLog', fresh._rowIndex, {
            status: 'sent',
            attempts: (Number(fresh.attempts) || 0) + 1,
            sent_at: lctx.nowIso,
            last_error: '',
            instructions_version: claim.ord ? claim.ord.instructions_version : fresh.instructions_version,
            token_version: claim.ord ? claim.ord.token_version : fresh.token_version,
            recipient_email: claim.recipient
          });
          if (fresh.type === 'digest') {
            try {
              setConfigValue_(lctx, 'last_digest_at', lctx.nowIso);
            } catch (_) { /* ignore if Config write is restricted */ }
          }
        }
        clearHealth_(lctx, 'email_send_error:' + key);
      });
    } catch (err) {
      var errMsg = String(err && err.message ? err.message : 'SEND_FAILED');
      withScriptLock_({ ctx: ctx }, function (lctx) {
        var fresh = findEmailLogRowByKey_(lctx, key);
        if (fresh && fresh.status === 'sending') {
          updateRowFields_(lctx, 'EmailLog', fresh._rowIndex, {
            status: 'queued',
            attempts: (Number(fresh.attempts) || 0) + 1,
            last_error: errMsg
          });
        }
        upsertHealth_(lctx, 'email_send_error:' + key, 'email', 'medium', claim.row.order_id || 'EmailLog', errMsg);
      });
    }
  }

  if (deferred === 0) {
    withScriptLock_({ ctx: ctx }, function (lctx) {
      clearHealth_(lctx, 'email_quota_exhausted');
    });
  }
  return { ok: true, data: { sent: sent, suppressed: suppressed, deferred: deferred, quota_remaining: remaining } };
}
