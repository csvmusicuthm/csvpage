(function () {
  'use strict';

  var state = {
    session: null,
    workspace: null,
    tab: 'overview',
    queue: 'awaiting_verification',
    search: '',
    publishBusy: false
  };

  function $(id) { return document.getElementById(id); }

  function clearEl(el) {
    while (el && el.firstChild) el.removeChild(el.firstChild);
  }

  function makeEl(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function formatRM(sen) {
    var n = Number(sen) || 0;
    return 'RM ' + (n / 100).toFixed(2);
  }

  function buildWhatsAppHref(order) {
    var digits = String((order && order.whatsapp_digits) || '').replace(/\D/g, '');
    if (!digits) return '';
    // v1.1 §4: order ID and pickup slot ONLY; never link token or pickup code.
    var msg = 'Hi, regarding CSV Store order ' + String(order.order_id || '');
    if (order.slot_label) msg += ' (' + String(order.slot_label) + ')';
    msg += '.';
    return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(msg);
  }

  function setStatus(text, kind) {
    var box = $('hub-status');
    if (!text) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    box.className = 'adm-notice ' + (kind || 'adm-info');
    box.textContent = text;
    box.hidden = false;
  }

  function renderTokenBanner(gh) {
    var box = $('token-banner');
    if (!gh || !gh.show_banner) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    var msg;
    var cls = 'adm-notice adm-warn';
    if (gh.state === 'expired') {
      cls = 'adm-notice adm-err';
      msg = 'Urgent: GitHub publishing token is expired or revoked (HTTP 401). Renew GITHUB_TOKEN in Apps Script Script Properties.';
    } else if (gh.state === 'missing_header') {
      msg = 'Warning: GitHub token expiry header missing or unparseable (non-expiring token or probe anomaly).';
    } else {
      msg = 'GitHub publishing token expires in ' + String(gh.days_left) + ' day(s) (' + String(gh.expires_at || '') + '). Rotate GITHUB_TOKEN before expiry.';
      if (gh.severity === 'high') cls = 'adm-notice adm-err';
    }
    box.className = cls;
    box.textContent = msg;
    box.hidden = false;
  }

  function renderOverview() {
    var ws = state.workspace;
    if (!ws) return;
    var badge = $('adm-shop-badge');
    badge.hidden = false;
    badge.textContent = ws.shop.state;
    badge.className = 'adm-pill adm-pill-' + String(ws.shop.state || 'closed').toLowerCase();

    var pauseSuffix = ws.shop.pause_reasons && ws.shop.pause_reasons.length > 0
      ? ' · Paused: ' + ws.shop.pause_reasons.join(', ')
      : '';
    $('ov-meta').textContent = 'Snapshot v' + ws.shop.snapshot_version + ' · Schema v' + ws.shop.schema_version + pauseSuffix;

    renderTokenBanner(ws.github_token);

    var kpis = $('ov-kpis');
    clearEl(kpis);
    var cards = [
      ['Net Revenue (non-test)', formatRM(ws.revenue_sen)],
      ['Awaiting Verification', String(ws.counts.awaiting_verification)],
      ['Needs PaymentEntries', String(ws.counts.needs_payment_entry)],
      ['Ready for Pickup', String(ws.counts.ready_for_pickup)],
      ['Refund Owed', String(ws.counts.refund_owed)],
      ['Open Health Alerts', String((ws.open_alerts || []).length)]
    ];
    cards.forEach(function (pair) {
      var c = makeEl('div', 'adm-kpi');
      c.appendChild(makeEl('div', 'adm-muted adm-sm', pair[0]));
      c.appendChild(makeEl('div', 'adm-kpi-val', pair[1]));
      kpis.appendChild(c);
    });

    var alertsEl = $('ov-alerts');
    clearEl(alertsEl);
    var alerts = ws.open_alerts || [];
    if (alerts.length === 0) {
      alertsEl.appendChild(makeEl('div', 'adm-notice adm-ok', 'All clear — zero open Health alerts.'));
    } else {
      alerts.forEach(function (a) {
        var row = makeEl('div', 'adm-notice ' + (a.severity === 'critical' || a.severity === 'high' ? 'adm-err' : 'adm-warn'));
        row.appendChild(makeEl('strong', 'adm-mono', '[' + String(a.severity || 'info').toUpperCase() + '] ' + a.alert_key));
        if (a.target) row.appendChild(makeEl('span', 'adm-muted adm-sm', ' (' + a.target + ')'));
        row.appendChild(makeEl('div', 'adm-sm', a.detail));
        alertsEl.appendChild(row);
      });
    }
  }

  function openReceiptModal(orderId, receipt) {
    var dlg = $('receipt-dialog');
    var body = $('receipt-body');
    clearEl(body);
    $('receipt-title').textContent = 'Receipt — ' + orderId + ' (' + receipt.file_id + ')';

    var baseUrl = '/api/admin/receipt?order_id=' + encodeURIComponent(orderId) + '&file_id=' + encodeURIComponent(receipt.file_id);
    $('receipt-newtab').setAttribute('href', baseUrl);
    $('receipt-download').setAttribute('href', baseUrl + '&download=1');

    if (String(receipt.mime_type || '').toLowerCase() === 'application/pdf') {
      var frame = document.createElement('iframe');
      frame.setAttribute('src', baseUrl);
      frame.setAttribute('title', 'PDF receipt for ' + orderId);
      body.appendChild(frame);
      body.appendChild(makeEl('p', 'adm-muted adm-sm', 'If inline PDF does not render on iOS Safari, use Open in New Tab or Download below.'));
    } else {
      var img = document.createElement('img');
      img.setAttribute('src', baseUrl);
      img.setAttribute('alt', 'Payment receipt for ' + orderId);
      body.appendChild(img);
    }

    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', 'open');
  }

  function renderOrders() {
    var ws = state.workspace;
    var list = $('orders-list');
    clearEl(list);
    if (!ws) return;

    var q = state.search.trim().toLowerCase();
    var filtered = (ws.orders || []).filter(function (o) {
      if (state.queue !== 'all' && (!o.queues || !o.queues[state.queue])) return false;
      if (q) {
        var hay = (String(o.order_id) + ' ' + String(o.name) + ' ' + String(o.slot_label)).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      list.appendChild(makeEl('div', 'adm-card adm-muted', 'No orders in this queue.'));
      return;
    }

    filtered.forEach(function (o) {
      var card = makeEl('article', 'adm-card adm-stack-sm');
      var top = makeEl('div', 'adm-row adm-between adm-wrap-row');
      var headLeft = makeEl('div', 'adm-row');
      headLeft.appendChild(makeEl('strong', 'adm-mono', o.order_id));
      headLeft.appendChild(makeEl('span', 'adm-pill', o.display_state));
      if (o.is_test) headLeft.appendChild(makeEl('span', 'adm-pill', 'TEST'));
      top.appendChild(headLeft);
      top.appendChild(makeEl('strong', null, formatRM(o.total_sen)));
      card.appendChild(top);

      card.appendChild(makeEl('div', 'adm-sm', o.name + (o.slot_label ? ' · ' + o.slot_label : '')));

      if (o.needs_payment_entry) {
        card.appendChild(makeEl('div', 'adm-notice adm-warn adm-sm', 'Treasurer to-do: Receipt uploaded, no payment recorded yet — record in PaymentEntries (Sheets).'));
      }
      if (o.needs_refund_entry) {
        card.appendChild(makeEl('div', 'adm-notice adm-warn adm-sm', 'Treasurer to-do: Refund owed (' + formatRM(o.refund_owed_sen) + ') — record refund in PaymentEntries (Sheets).'));
      }
      if (o.flags && o.flags.length > 0) {
        card.appendChild(makeEl('div', 'adm-muted adm-sm', 'Flags: ' + o.flags.join(', ')));
      }

      var bals = makeEl('div', 'adm-bal-grid adm-sm');
      [
        ['Gross Paid', formatRM(o.gross_paid_sen)],
        ['Net Retained', formatRM(o.net_retained_sen)],
        ['Amount Due', formatRM(o.amount_due_sen)],
        ['Refund Owed', formatRM(o.refund_owed_sen)]
      ].forEach(function (bp) {
        var bItem = makeEl('div');
        bItem.appendChild(makeEl('div', 'adm-muted', bp[0]));
        bItem.appendChild(makeEl('strong', null, bp[1]));
        bals.appendChild(bItem);
      });
      card.appendChild(bals);

      var itemsBox = makeEl('div', 'adm-sm adm-muted');
      itemsBox.textContent = (o.items || []).map(function (it) {
        var lbl = (it.name_en || it.name_zh || it.sku_id) + (it.variant_label ? ' (' + it.variant_label + ')' : '');
        return lbl + ' × ' + it.qty;
      }).join(' · ');
      card.appendChild(itemsBox);

      var actions = makeEl('div', 'adm-row adm-wrap-row');
      (o.receipts || []).forEach(function (rec, idx) {
        var btn = makeEl('button', 'adm-btn adm-btn-alt', 'View Receipt ' + (idx + 1));
        btn.type = 'button';
        btn.addEventListener('click', function () { openReceiptModal(o.order_id, rec); });
        actions.appendChild(btn);
      });
      var waHref = buildWhatsAppHref(o);
      if (waHref) {
        var waLink = makeEl('a', 'adm-btn adm-btn-alt', 'WhatsApp Buyer');
        waLink.setAttribute('href', waHref);
        waLink.setAttribute('target', '_blank');
        waLink.setAttribute('rel', 'noopener noreferrer');
        actions.appendChild(waLink);
      }
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  function renderStock() {
    var ws = state.workspace;
    var tbody = $('stock-tbody');
    clearEl(tbody);
    if (!ws) return;
    (ws.stock || []).forEach(function (s) {
      var tr = document.createElement('tr');
      var flags = [];
      if (s.frozen) flags.push('INTEGRITY_FREEZE');
      if (s.shortage > 0) flags.push('SHORTAGE:' + s.shortage);
      if (!s.active) flags.push('INACTIVE');
      [
        s.sku_id,
        (s.name_en || s.name_zh || '') + (s.variant_label ? ' (' + s.variant_label + ')' : ''),
        s.is_public ? 'Yes' : 'No',
        String(s.physical),
        String(s.reserved),
        String(s.allocated),
        String(s.available),
        flags.join(', ') || '—'
      ].forEach(function (cellText, idx) {
        tr.appendChild(makeEl('td', idx === 0 ? 'adm-mono' : null, cellText));
      });
      tbody.appendChild(tr);
    });
  }

  function renderAll() {
    if (!state.session) {
      $('login-view').hidden = false;
      $('hub-view').hidden = true;
      $('btn-refresh').hidden = true;
      $('btn-logout').hidden = true;
      $('adm-shop-badge').hidden = true;
      $('adm-user-label').textContent = '';
      return;
    }
    $('login-view').hidden = true;
    $('hub-view').hidden = false;
    $('btn-refresh').hidden = false;
    $('btn-logout').hidden = false;
    $('adm-user-label').textContent = state.session.admin_id;
    $('panel-overview').hidden = state.tab !== 'overview';
    $('panel-orders').hidden = state.tab !== 'orders';
    $('panel-stock').hidden = state.tab !== 'stock';
    renderOverview();
    renderOrders();
    renderStock();
  }

  async function loadWorkspace() {
    setStatus('Loading workspace…', 'adm-info');
    try {
      var res = await fetch('/api/admin/workspace', { credentials: 'same-origin' });
      var data = await res.json();
      if (res.status === 401) {
        state.session = null;
        state.workspace = null;
        renderAll();
        return;
      }
      if (!res.ok || !data.ok) {
        setStatus((data && data.error && data.error.message) || 'Failed to load workspace.', 'adm-err');
        return;
      }
      state.workspace = data.data;
      setStatus('', '');
      renderAll();
    } catch (_) {
      setStatus('Network error loading workspace.', 'adm-err');
    }
  }

  async function syncStoreNow() {
    if (state.publishBusy || !state.session) return;
    state.publishBusy = true;
    $('btn-publish').disabled = true;
    setStatus('Publishing shop snapshot…', 'adm-info');
    var cmdId = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
      ? 'pub-' + crypto.randomUUID()
      : 'pub-' + String(Date.now());
    try {
      var res = await fetch('/api/admin/command', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': state.session.csrf
        },
        body: JSON.stringify({ command_id: cmdId, action: 'publish', params: {} })
      });
      var data = await res.json();
      if (res.status === 401) {
        state.session = null;
        renderAll();
        return;
      }
      if (!res.ok || !data.ok) {
        setStatus((data && data.error && data.error.message) || 'Publish failed.', 'adm-err');
      } else {
        setStatus(data.data.result_message || 'Published.', 'adm-ok');
        await loadWorkspace();
      }
    } catch (_) {
      setStatus('Network error while publishing.', 'adm-err');
    } finally {
      state.publishBusy = false;
      $('btn-publish').disabled = false;
    }
  }

  async function init() {
    $('login-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var errEl = $('login-err');
      errEl.hidden = true;
      $('login-submit').disabled = true;
      try {
        var res = await fetch('/api/admin/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            admin_id: $('login-id').value.trim(),
            passcode: $('login-pass').value
          })
        });
        var data = await res.json();
        if (!res.ok || !data.ok) {
          errEl.textContent = (data && data.error && data.error.message) || 'Sign in failed.';
          errEl.hidden = false;
          return;
        }
        $('login-pass').value = '';
        state.session = data.data;
        renderAll();
        await loadWorkspace();
      } catch (_) {
        errEl.textContent = 'Network error during sign in.';
        errEl.hidden = false;
      } finally {
        $('login-submit').disabled = false;
      }
    });

    $('btn-logout').addEventListener('click', async function () {
      if (state.session) {
        try {
          await fetch('/api/admin/logout', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'X-CSRF-Token': state.session.csrf }
          });
        } catch (_) { /* ignore */ }
      }
      state.session = null;
      state.workspace = null;
      renderAll();
    });

    $('btn-refresh').addEventListener('click', loadWorkspace);
    $('btn-publish').addEventListener('click', syncStoreNow);
    $('receipt-close').addEventListener('click', function () {
      var dlg = $('receipt-dialog');
      if (typeof dlg.close === 'function') dlg.close();
      else dlg.removeAttribute('open');
    });

    document.querySelectorAll('.adm-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.tab = btn.getAttribute('data-tab') || 'overview';
        document.querySelectorAll('.adm-tab').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        renderAll();
      });
    });

    document.querySelectorAll('.adm-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.queue = btn.getAttribute('data-queue') || 'all';
        document.querySelectorAll('.adm-chip').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        renderOrders();
      });
    });

    $('order-search').addEventListener('input', function (e) {
      state.search = e.target.value || '';
      renderOrders();
    });

    try {
      var meRes = await fetch('/api/admin/me', { credentials: 'same-origin' });
      var meData = await meRes.json();
      if (meRes.ok && meData.ok) {
        state.session = meData.data;
        renderAll();
        await loadWorkspace();
        return;
      }
    } catch (_) { /* show login */ }
    renderAll();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
