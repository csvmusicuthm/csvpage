(function (root) {
  'use strict';

  var Config = (root.CSVStore && root.CSVStore.Config) || require('./config.js');
  var I18n = (root.CSVStore && root.CSVStore.I18n) || require('./i18n.js');
  var State = (root.CSVStore && root.CSVStore.State) || require('./state.js');
  var Api = (root.CSVStore && root.CSVStore.Api) || require('./api.js');
  var Render = (root.CSVStore && root.CSVStore.Render) || require('./render.js');

  var CART_KEY = 'csv_cart_v1';
  var LANG_KEY = 'csv_lang_v1';
  var CAROUSEL_AUTOPLAY_MS = 5000;

  var state = {
    lang: 'zh',
    route: State.parseRoute(root.location ? root.location.pathname : '/'),
    catalogue: null,
    catalogueLoading: true,
    catalogueError: null,
    cart: [],
    cartOpen: false,
    menuOpen: false,
    productSheet: null,
    carouselIndex: 0,
    carouselPaused: false,
    form: { name: '', whatsapp: '', email: '', slot_id: '', consent: false },
    formErrors: {},
    requestId: null,
    priceChangedQuote: null,
    checkoutStatus: 'idle',
    order: null,
    orderToken: null,
    orderLoading: false,
    orderError: null,
    orderActionError: null,
    orderModal: null,
    rescheduleSlotId: null,
    uploadState: { status: 'idle', stage: null, progress: 0, errorCode: null, errorMessage: null },
    findContact: '',
    findSent: false,
    findError: null,
    recentOrders: []
  };

  var lastFocusedEl = null;
  var uploadRedirectTimer = null;
  var carouselTimer = null;
  var carouselScrollDebounce = null;
  var carouselResizeDebounce = null;
  var carouselInteracting = false;
  var isComposing = false;
  var deferredRender = false;

  function prefersReducedMotion() {
    return Boolean(typeof root.matchMedia === 'function' && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function stopCarouselAutoplay() {
    if (carouselTimer) {
      clearInterval(carouselTimer);
      carouselTimer = null;
    }
  }

  function getHeroSlideCount() {
    return State.buildHeroSlides(state.catalogue, state.heroSlides).length;
  }

  function updateCarouselDots(activeIdx) {
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
    var dots = document.querySelectorAll('.carousel-wrap .dot-btn');
    for (var i = 0; i < dots.length; i++) {
      var idx = Number(dots[i].getAttribute('data-index'));
      dots[i].setAttribute('aria-current', idx === activeIdx ? 'true' : 'false');
    }
  }

  function goToCarouselSlide(index, smooth) {
    var total = getHeroSlideCount();
    if (total === 0) return;
    var nextIdx = ((Number(index) || 0) % total + total) % total;
    state.carouselIndex = nextIdx;
    updateCarouselDots(nextIdx);
    var track = typeof document !== 'undefined' && typeof document.getElementById === 'function'
      ? document.getElementById('hero-carousel')
      : null;
    if (!track) return;
    var width = track.clientWidth || 0;
    if (width > 0 && typeof track.scrollTo === 'function') {
      track.scrollTo({ left: nextIdx * width, behavior: (smooth && !prefersReducedMotion()) ? 'smooth' : 'auto' });
    } else if (track.children && track.children[nextIdx] && typeof track.children[nextIdx].scrollIntoView === 'function') {
      track.children[nextIdx].scrollIntoView({ behavior: (smooth && !prefersReducedMotion()) ? 'smooth' : 'auto', inline: 'start', block: 'nearest' });
    }
  }

  function shouldAutoplayCarousel() {
    if (state.carouselPaused || carouselInteracting || prefersReducedMotion()) return false;
    if (state.route.page !== 'shop' || state.cartOpen || state.menuOpen || state.productSheet) return false;
    if (typeof document === 'undefined' || document.hidden) return false;
    if (typeof document.getElementById !== 'function' || !document.getElementById('hero-carousel')) return false;
    return getHeroSlideCount() >= 2;
  }

  function syncCarouselAutoplay() {
    stopCarouselAutoplay();
    if (shouldAutoplayCarousel() && CAROUSEL_AUTOPLAY_MS > 0) {
      carouselTimer = setInterval(function () {
        if (!shouldAutoplayCarousel()) {
          stopCarouselAutoplay();
          return;
        }
        goToCarouselSlide(state.carouselIndex + 1, true);
      }, CAROUSEL_AUTOPLAY_MS);
    }
  }

  function bindHeroCarousel() {
    stopCarouselAutoplay();
    carouselInteracting = false;
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    var track = document.getElementById('hero-carousel');
    if (!track) return;

    var total = getHeroSlideCount();
    if (total > 0) {
      state.carouselIndex = Math.max(0, Math.min(state.carouselIndex || 0, total - 1));
      updateCarouselDots(state.carouselIndex);
      if (track.clientWidth > 0) {
        track.scrollLeft = state.carouselIndex * track.clientWidth;
      }
    }

    if (typeof track.addEventListener === 'function') {
      track.addEventListener('scroll', function () {
        if (carouselScrollDebounce) clearTimeout(carouselScrollDebounce);
        carouselScrollDebounce = setTimeout(function () {
          carouselScrollDebounce = null;
          var count = getHeroSlideCount();
          if (count === 0 || !track.clientWidth) return;
          var idx = Math.max(0, Math.min(Math.round(track.scrollLeft / track.clientWidth), count - 1));
          if (idx !== state.carouselIndex) {
            state.carouselIndex = idx;
            updateCarouselDots(idx);
          }
          syncCarouselAutoplay();
        }, 80);
      }, { passive: true });
    }

    var wrap = typeof track.closest === 'function' ? track.closest('.carousel-wrap') : null;
    if (wrap && typeof wrap.addEventListener === 'function') {
      var pauseHover = function () { carouselInteracting = true; stopCarouselAutoplay(); };
      var resumeHover = function () { carouselInteracting = false; syncCarouselAutoplay(); };
      wrap.addEventListener('mouseenter', pauseHover);
      wrap.addEventListener('mouseleave', resumeHover);
      wrap.addEventListener('touchstart', pauseHover, { passive: true });
      wrap.addEventListener('touchend', resumeHover, { passive: true });
      wrap.addEventListener('touchcancel', resumeHover, { passive: true });
      wrap.addEventListener('focusin', pauseHover);
      wrap.addEventListener('focusout', resumeHover);
    }

    syncCarouselAutoplay();
  }

  function cancelUploadRedirect() {
    if (uploadRedirectTimer) {
      clearTimeout(uploadRedirectTimer);
      uploadRedirectTimer = null;
    }
  }

  function persistRecentOrder(order, token) {
    if (!order || !order.order_id || !token) return;
    var entry = State.buildRecentOrderEntry(order, token);
    if (!entry) return;
    state.recentOrders = State.saveRecentOrder(entry, root);
  }

  function loadInitialPrefs() {
    try {
      var savedLang = root.localStorage.getItem(LANG_KEY);
      if (savedLang === 'zh' || savedLang === 'en') state.lang = savedLang;
      var savedCart = root.localStorage.getItem(CART_KEY);
      if (savedCart) {
        var parsed = JSON.parse(savedCart);
        if (Array.isArray(parsed)) state.cart = parsed;
      }
      var apiUrl = typeof document !== 'undefined' ? Config.getApiUrl(document) : '';
      var cachedCat = Api.loadCachedCatalogue(root, apiUrl);
      if (cachedCat) {
        state.catalogue = cachedCat;
        state.catalogueLoading = false;
      }
      state.recentOrders = State.loadRecentOrders(root);
    } catch (_) { /* ignore storage errors */ }
  }

  function saveCart() {
    try {
      root.localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
    } catch (_) { /* ignore */ }
  }

  function clearNode(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  function showToast(msg) {
    var region = document.getElementById('toast-region');
    if (!region) return;
    clearNode(region);
    var div = document.createElement('div');
    div.className = 'toast';
    div.textContent = msg;
    region.appendChild(div);
    setTimeout(function () { clearNode(region); }, 1800);
  }

  function isTextEntryElement(el) {
    if (!el || !el.tagName) return false;
    var tag = String(el.tagName).toUpperCase();
    if (tag === 'TEXTAREA') return true;
    if (tag !== 'INPUT') return false;
    var t = String((el.getAttribute && el.getAttribute('type')) || el.type || 'text').toLowerCase();
    return t !== 'checkbox' && t !== 'radio' && t !== 'button' && t !== 'submit' && t !== 'reset' && t !== 'file' && t !== 'hidden';
  }

  function isEditableInputFocused() {
    if (typeof document === 'undefined' || !document.activeElement) return false;
    var active = document.activeElement;
    if (!isTextEntryElement(active)) return false;
    return Boolean(active.getAttribute && active.getAttribute('data-field'));
  }

  function captureActiveInputState(appEl) {
    if (typeof document === 'undefined' || !document.activeElement || !appEl) return null;
    var active = document.activeElement;
    if (!isTextEntryElement(active)) return null;
    var insideApp = typeof appEl.contains === 'function' ? appEl.contains(active) : true;
    if (!insideApp) return null;
    var id = active.id || (active.getAttribute && active.getAttribute('id')) || '';
    var dataField = (active.getAttribute && active.getAttribute('data-field')) || '';
    if (!id && !dataField) return null;
    var selStart = typeof active.selectionStart === 'number' ? active.selectionStart : null;
    var selEnd = typeof active.selectionEnd === 'number' ? active.selectionEnd : null;
    return { id: id, dataField: dataField, selectionStart: selStart, selectionEnd: selEnd };
  }

  function restoreActiveInputState(appEl, snap) {
    if (!snap || !appEl || typeof appEl.querySelector !== 'function') return;
    var target = snap.id ? appEl.querySelector('#' + snap.id) : null;
    if (!target && snap.dataField) {
      target = appEl.querySelector('[data-field="' + snap.dataField + '"]');
    }
    if (!target) return;
    if (typeof target.focus === 'function') {
      try {
        target.focus({ preventScroll: true });
      } catch (_) {
        try { target.focus(); } catch (__) { /* ignore */ }
      }
    }
    if (snap.selectionStart !== null && typeof target.setSelectionRange === 'function') {
      try {
        target.setSelectionRange(snap.selectionStart, snap.selectionEnd !== null ? snap.selectionEnd : snap.selectionStart);
      } catch (_) { /* input types like email may not support setSelectionRange */ }
    }
  }

  function captureOverlayState(overlayEl) {
    if (!overlayEl || typeof overlayEl.querySelector !== 'function') return null;
    var dlg = overlayEl.querySelector('[role="dialog"]');
    if (!dlg) return null;
    var dialogId = dlg.id || (dlg.getAttribute && dlg.getAttribute('id')) || '';
    var bodyEl = overlayEl.querySelector('.sheet-body');
    var bodyScrollTop = bodyEl && typeof bodyEl.scrollTop === 'number' ? bodyEl.scrollTop : 0;
    var activeControl = null;
    if (typeof document !== 'undefined' && document.activeElement) {
      var active = document.activeElement;
      var insideOverlay = typeof overlayEl.contains === 'function' ? overlayEl.contains(active) : true;
      if (insideOverlay && active.getAttribute) {
        var action = active.getAttribute('data-action');
        if (action) {
          activeControl = {
            action: action,
            skuId: active.getAttribute('data-sku-id') || null,
            delta: active.getAttribute('data-delta') || null,
            index: active.getAttribute('data-index') || null
          };
        }
      }
    }
    return { dialogId: dialogId, bodyScrollTop: bodyScrollTop, activeControl: activeControl };
  }

  function findMatchingOverlayControl(overlayEl, ctrl) {
    if (!overlayEl || !ctrl || !ctrl.action) return null;
    if (typeof overlayEl.querySelectorAll === 'function') {
      var candidates = overlayEl.querySelectorAll('[data-action]');
      for (var i = 0; i < candidates.length; i++) {
        var el = candidates[i];
        if (!el || !el.getAttribute) continue;
        if (el.getAttribute('data-action') !== ctrl.action) continue;
        if (ctrl.skuId !== null && ctrl.skuId !== undefined && el.getAttribute('data-sku-id') !== String(ctrl.skuId)) continue;
        if (ctrl.delta !== null && ctrl.delta !== undefined && el.getAttribute('data-delta') !== String(ctrl.delta)) continue;
        if (ctrl.index !== null && ctrl.index !== undefined && el.getAttribute('data-index') !== String(ctrl.index)) continue;
        return el;
      }
    }
    if (typeof overlayEl.querySelector === 'function') {
      var sel = '[data-action="' + ctrl.action + '"]';
      if (ctrl.skuId !== null && ctrl.skuId !== undefined) sel += '[data-sku-id="' + ctrl.skuId + '"]';
      if (ctrl.delta !== null && ctrl.delta !== undefined) sel += '[data-delta="' + ctrl.delta + '"]';
      if (ctrl.index !== null && ctrl.index !== undefined) sel += '[data-index="' + ctrl.index + '"]';
      return overlayEl.querySelector(sel);
    }
    return null;
  }

  function hasAvailableSlot(catalogue, slotId) {
    if (!slotId || !catalogue || !Array.isArray(catalogue.slots)) return false;
    for (var i = 0; i < catalogue.slots.length; i++) {
      var sl = catalogue.slots[i];
      if (sl && sl.slot_id === slotId && (Number(sl.spaces_left) || 0) > 0) {
        return true;
      }
    }
    return false;
  }

  function pruneStaleSelectedSlots(catalogue) {
    var changed = false;
    if (state.form && state.form.slot_id && !hasAvailableSlot(catalogue, state.form.slot_id)) {
      state.form.slot_id = '';
      changed = true;
    }
    if (state.rescheduleSlotId && !hasAvailableSlot(catalogue, state.rescheduleSlotId)) {
      state.rescheduleSlotId = null;
      changed = true;
    }
    return changed;
  }

  function render(opts) {
    deferredRender = false;
    document.documentElement.lang = state.lang;
    var appEl = document.getElementById('app');
    var overlayEl = document.getElementById('overlay');
    if (!appEl) return;

    var focusSnap = captureActiveInputState(appEl);
    var overlaySnap = overlayEl ? captureOverlayState(overlayEl) : null;

    clearNode(appEl);
    var pageNode;
    var p = state.route.page;
    if (p === 'checkout') pageNode = Render.renderCheckout(document, state);
    else if (p === 'pay') pageNode = Render.renderPayment(document, state);
    else if (p === 'order') pageNode = Render.renderOrder(document, state);
    else if (p === 'find') pageNode = Render.renderFindOrder(document, state);
    else if (p === 'policy') pageNode = Render.renderPolicy(document, state);
    else if (p === 'faq') pageNode = Render.renderFaqPage(document, state);
    else if (p === 'contact') pageNode = Render.renderContactPage(document, state);
    else if (p === 'not_found') pageNode = Render.renderNotFound(document, state);
    else pageNode = Render.renderShopHome(document, state);
    appEl.appendChild(pageNode);

    var overlayTookFocus = false;
    if (overlayEl) {
      clearNode(overlayEl);
      var ov = Render.renderOverlay(document, state);
      if (ov) {
        overlayEl.appendChild(ov);
        var dlg = overlayEl.querySelector('[role="dialog"]');
        var dlgId = dlg ? (dlg.id || (dlg.getAttribute && dlg.getAttribute('id')) || '') : '';
        var sameDialog = Boolean(dlg && overlaySnap && overlaySnap.dialogId && dlgId === overlaySnap.dialogId);
        if (sameDialog) {
          var nextBody = overlayEl.querySelector('.sheet-body');
          if (nextBody && typeof overlaySnap.bodyScrollTop === 'number') {
            nextBody.scrollTop = overlaySnap.bodyScrollTop;
          }
          var desiredControl = (opts && opts.focusControl) ? opts.focusControl : overlaySnap.activeControl;
          var focusTarget = findMatchingOverlayControl(overlayEl, desiredControl) || dlg;
          if (focusTarget && typeof focusTarget.focus === 'function') {
            try {
              focusTarget.focus({ preventScroll: true });
            } catch (_) {
              try { focusTarget.focus(); } catch (__) { /* ignore */ }
            }
            overlayTookFocus = true;
          }
          if (nextBody && typeof overlaySnap.bodyScrollTop === 'number') {
            nextBody.scrollTop = overlaySnap.bodyScrollTop;
          }
        } else if (dlg && typeof dlg.focus === 'function') {
          dlg.focus();
          overlayTookFocus = true;
        }
      }
    }

    if (!overlayTookFocus) {
      restoreActiveInputState(appEl, focusSnap);
    }

    bindHeroCarousel();
  }

  function scrollToHashAnchor(fragment) {
    if (!fragment || !/^#[A-Za-z][A-Za-z0-9_-]*$/.test(fragment)) return false;
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return false;
    var targetEl = document.getElementById(fragment.slice(1));
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      return true;
    }
    return false;
  }

  function navigate(path, fragment, opts) {
    cancelUploadRedirect();
    if (opts && opts.order) state.order = opts.order;
    if (opts && opts.token) state.orderToken = opts.token;
    var url = path + (fragment || '');
    try {
      if (root.history && typeof root.history.pushState === 'function') {
        root.history.pushState(null, '', url);
      }
    } catch (_) {
      root.location.href = url;
      return;
    }
    state.route = State.parseRoute(path);
    syncRouteState();
    render();
    if (!scrollToHashAnchor(fragment) && typeof root.scrollTo === 'function') {
      root.scrollTo(0, 0);
    }
  }

  function closeOverlays() {
    state.cartOpen = false;
    state.menuOpen = false;
    state.productSheet = null;
    if (state.route.page === 'shop' && state.route.itemId) {
      try { root.history.replaceState(null, '', '/'); } catch (_) { /* ignore */ }
      state.route = { page: 'shop', itemId: null };
    }
    render();
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
      lastFocusedEl = null;
    }
  }

  async function loadCatalogue() {
    var apiUrl = Config.getApiUrl(document);
    if (!apiUrl) {
      state.catalogueLoading = false;
      return;
    }
    if (!state.catalogue) {
      var cachedCat = Api.loadCachedCatalogue(root, apiUrl);
      if (cachedCat) {
        state.catalogue = cachedCat;
        state.catalogueLoading = false;
        pruneStaleSelectedSlots(state.catalogue);
        render();
      } else {
        state.catalogueLoading = true;
        render();
      }
    }
    var hadCatalogue = Boolean(state.catalogue);
    var hadError = Boolean(state.catalogueError);
    var prevJson = state.catalogue ? JSON.stringify(state.catalogue) : '';
    var res = await Api.fetchCatalogue(apiUrl);
    state.catalogueLoading = false;
    if (res.ok) {
      var nextJson = JSON.stringify(res.data);
      state.catalogue = res.data;
      state.catalogueError = null;
      var slotsPruned = pruneStaleSelectedSlots(state.catalogue);
      Api.saveCachedCatalogue(res.data, root, apiUrl);
      if (!hadCatalogue || hadError || nextJson !== prevJson || slotsPruned) {
        if (hadCatalogue && (isComposing || ((state.route.page === 'checkout' || state.route.page === 'find') && isEditableInputFocused()))) {
          deferredRender = true;
        } else {
          render();
        }
      }
    } else if (!state.catalogue) {
      state.catalogueError = (res.error && res.error.code) || 'INTERNAL';
      render();
    }
  }

  async function loadOrderFromFragment() {
    var creds = State.parseOrderFragment(root.location ? root.location.hash : '');
    if (!creds) {
      state.orderError = 'TOKEN_INVALID';
      state.order = null;
      render();
      return;
    }
    if (state.order && state.order.order_id === creds.orderId && state.orderToken === creds.token) {
      persistRecentOrder(state.order, creds.token);
      state.orderError = null;
      state.orderLoading = false;
      render();
      return;
    }
    state.orderToken = creds.token;
    var apiUrl = Config.getApiUrl(document);
    if (!apiUrl) return;
    state.orderLoading = true;
    state.orderError = null;
    render();
    var res = await Api.getOrder(apiUrl, creds.orderId, creds.token);
    state.orderLoading = false;
    if (res.ok) {
      state.order = res.data.order;
      persistRecentOrder(res.data.order, creds.token);
      state.orderError = null;
    } else {
      state.orderError = (res.error && res.error.code) || 'TOKEN_INVALID';
      if (state.orderError === 'TOKEN_INVALID') {
        state.recentOrders = State.removeRecentOrder(creds.orderId, root);
      }
    }
    render();
  }

  function syncRouteState() {
    if (state.route.page === 'shop' && state.route.itemId) {
      state.productSheet = { itemId: state.route.itemId, skuId: null, qty: 1, galleryIndex: 0 };
    } else if (state.route.page === 'order' || state.route.page === 'pay') {
      loadOrderFromFragment();
    } else if (state.route.page === 'find') {
      state.recentOrders = State.loadRecentOrders(root);
    } else if (state.route.page === 'checkout') {
      var rec = Api.loadCheckoutRecovery(root);
      if (rec && rec.request_id) state.requestId = rec.request_id;
    }
  }

  function validateCheckoutForm() {
    var errs = {};
    var f = state.form;
    var text = state.catalogue && state.catalogue.text;
    if (!String(f.name || '').trim()) errs.name = I18n.t(state.lang, 'required', null, text);
    if (!I18n.isValidMalaysiaWhatsApp(String(f.whatsapp || ''))) errs.whatsapp = I18n.t(state.lang, 'phone_bad', null, text);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(f.email || '').trim())) errs.email = I18n.t(state.lang, 'email_bad', null, text);
    if (!f.slot_id) errs.slot_id = I18n.t(state.lang, 'required', null, text);
    if (!f.consent) errs.consent = I18n.t(state.lang, 'consent_req', null, text);
    if (Object.keys(errs).length > 0) {
      errs._code = 'INVALID_INPUT';
      errs._top = I18n.t(state.lang, 'e_INVALID_INPUT', null, text);
    }
    return errs;
  }

  async function submitCheckout(isReconfirm) {
    var errs = validateCheckoutForm();
    if (Object.keys(errs).length > 0) {
      state.formErrors = errs;
      render();
      return;
    }
    state.formErrors = {};
    var apiUrl = Config.getApiUrl(document);
    if (!apiUrl || !state.catalogue) return;

    if (!state.requestId) state.requestId = Api.generateRequestId();
    Api.saveCheckoutRecovery(state.requestId, null, root);

    var quotedVersion = isReconfirm && state.priceChangedQuote ? state.priceChangedQuote.version : state.catalogue.version;
    var quotedTotal = isReconfirm && state.priceChangedQuote
      ? state.priceChangedQuote.total_sen
      : state.cart.reduce(function (sum, l) {
          var s = (state.catalogue.skus || []).find(function (x) { return x.sku_id === l.sku_id; });
          return sum + (s ? s.price_sen : 0) * l.qty;
        }, 0);

    state.checkoutStatus = 'checking';
    render();

    var res = await Api.createOrder(apiUrl, {
      request_id: state.requestId,
      quoted_version: quotedVersion,
      quoted_total_sen: quotedTotal,
      lines: state.cart.map(function (l) { return { sku_id: l.sku_id, qty: l.qty }; }),
      name: state.form.name.trim(),
      whatsapp: state.form.whatsapp.trim(),
      email: state.form.email.trim(),
      slot_id: state.form.slot_id,
      consent_policy_version: state.catalogue.policy_version
    }, {
      onBusyRetry: function () {
        state.checkoutStatus = 'checking';
        render();
      }
    });

    if (res.ok) {
      state.checkoutStatus = 'idle';
      state.priceChangedQuote = null;
      state.uploadState = { status: 'idle', stage: null, progress: 0, errorCode: null, errorMessage: null };
      state.order = res.data.order;
      state.orderToken = res.data.token;
      persistRecentOrder(res.data.order, res.data.token);
      state.cart = [];
      saveCart();
      Api.clearCheckoutRecovery(root);
      Api.clearCachedCatalogue(root);
      loadCatalogue();
      state.requestId = null;
      navigate('/pay', State.buildOrderFragment(res.data.order.order_id, res.data.token), {
        order: res.data.order,
        token: res.data.token
      });
      return;
    }

    if (res.unknownOutcome) {
      state.checkoutStatus = 'unknown';
      render();
      return;
    }

    state.checkoutStatus = 'idle';
    var code = (res.error && res.error.code) || 'INTERNAL';
    if (code === 'PRICE_CHANGED' && res.error.detail) {
      state.priceChangedQuote = res.error.detail;
    } else {
      state.formErrors = { _code: code, _top: I18n.t(state.lang, 'e_' + code, null, state.catalogue.text) };
    }
    render();
  }

  async function handleReceiptFileChange(file) {
    if (!file || !state.order || !state.orderToken) return;
    cancelUploadRedirect();
    var nameLower = String(file.name || '').toLowerCase();
    var isPdf = String(file.type || '').toLowerCase() === 'application/pdf' || /\.pdf$/.test(nameLower);
    state.uploadState = { status: 'busy', stage: isPdf ? 'uploading' : 'compressing', progress: 25, errorCode: null, errorMessage: null };
    render();

    var prep = await Api.prepareReceiptFile(file, {
      onStage: function (st) {
        state.uploadState = { status: 'busy', stage: st, progress: 35, errorCode: null, errorMessage: null };
        render();
      }
    });
    if (!prep.ok) {
      var errMsg = prep.reason === 'SIZE_EXCEEDED'
        ? I18n.t(state.lang, 'e_FILE_TOO_LARGE', null, state.catalogue && state.catalogue.text)
        : null;
      state.uploadState = { status: 'fail', stage: null, progress: 0, errorCode: 'FILE_REJECTED', errorMessage: errMsg };
      render();
      return;
    }
    state.uploadState = { status: 'busy', stage: 'uploading', progress: 65, errorCode: null, errorMessage: null };
    render();
    var res = await Api.uploadReceipt(Config.getApiUrl(document), {
      order_id: state.order.order_id,
      token: state.orderToken,
      mime_type: prep.mime_type,
      file_base64: prep.file_base64
    });
    if (res.ok) {
      state.order = res.data.order;
      persistRecentOrder(res.data.order, state.orderToken);
      state.uploadState = { status: 'done', stage: 'done', progress: 100, errorCode: null, errorMessage: null };
      render();
      uploadRedirectTimer = setTimeout(function () {
        uploadRedirectTimer = null;
        if (state.route.page === 'pay' && state.order && state.orderToken) {
          navigate('/order', State.buildOrderFragment(state.order.order_id, state.orderToken), {
            order: state.order,
            token: state.orderToken
          });
        }
      }, 1200);
      return;
    } else {
      state.uploadState = {
        status: 'fail',
        stage: null,
        progress: 0,
        errorCode: (res.error && res.error.code) || 'INTERNAL',
        errorMessage: null
      };
    }
    render();
  }

  document.addEventListener('click', function (e) {
    var nav = e.target.closest('[data-nav]');
    if (nav) {
      e.preventDefault();
      state.menuOpen = false;
      state.cartOpen = false;
      state.productSheet = null;
      var href = nav.getAttribute('href') || nav.getAttribute('data-nav') || '/';
      var hashIdx = href.indexOf('#');
      var path = hashIdx !== -1 ? href.slice(0, hashIdx) : href;
      var frag = hashIdx !== -1 ? href.slice(hashIdx) : '';
      navigate(path || '/', frag);
      return;
    }

    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var act = btn.getAttribute('data-action');

    if (act === 'toggle-lang') {
      state.lang = state.lang === 'zh' ? 'en' : 'zh';
      try { root.localStorage.setItem(LANG_KEY, state.lang); } catch (_) { /* ignore */ }
      render();
    } else if (act === 'open-cart') {
      lastFocusedEl = btn;
      state.cartOpen = true;
      render();
    } else if (act === 'open-menu') {
      lastFocusedEl = btn;
      state.menuOpen = true;
      render();
    } else if (act === 'close-overlay') {
      closeOverlays();
    } else if (act === 'scroll-anchor') {
      e.preventDefault();
      var anchorHref = btn.getAttribute('href') || '';
      if (!scrollToHashAnchor(anchorHref) && typeof document !== 'undefined' && typeof document.querySelector === 'function') {
        var firstRoom = document.querySelector('.room');
        if (firstRoom && typeof firstRoom.scrollIntoView === 'function') {
          firstRoom.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
        }
      }
    } else if (act === 'open-product') {
      lastFocusedEl = btn;
      var itemId = btn.getAttribute('data-item-id');
      state.productSheet = { itemId: itemId, skuId: null, qty: 1, galleryIndex: 0 };
      try { root.history.pushState(null, '', '/shop/' + encodeURIComponent(itemId)); } catch (_) { /* ignore */ }
      state.route = { page: 'shop', itemId: itemId };
      render();
    } else if (act === 'gallery-dot' && state.productSheet) {
      state.productSheet.galleryIndex = Number(btn.getAttribute('data-index')) || 0;
      render();
      var galTrack = document.getElementById('product-gallery');
      if (galTrack && galTrack.children[state.productSheet.galleryIndex] && typeof galTrack.children[state.productSheet.galleryIndex].scrollIntoView === 'function') {
        galTrack.children[state.productSheet.galleryIndex].scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
      }
    } else if (act === 'select-sku' && state.productSheet) {
      var skuId = btn.getAttribute('data-sku-id');
      state.productSheet.skuId = skuId;
      state.productSheet.msg = null;
      render({ focusControl: { action: 'select-sku', skuId: skuId } });
    } else if (act === 'toggle-size-guide' && state.productSheet) {
      state.productSheet.showSizeGuide = !state.productSheet.showSizeGuide;
      render({ focusControl: { action: 'toggle-size-guide' } });
    } else if (act === 'product-qty' && state.productSheet) {
      var deltaRaw = btn.getAttribute('data-delta');
      var delta = Number(deltaRaw) || 0;
      state.productSheet.qty = Math.max(1, (state.productSheet.qty || 1) + delta);
      render({ focusControl: { action: 'product-qty', delta: String(deltaRaw) } });
    } else if (act === 'add-to-cart' && state.productSheet && state.catalogue) {
      var items = State.groupCatalogueItems(state.catalogue);
      var item = items.find(function (it) { return it.item_id === state.productSheet.itemId; });
      if (!item) return;
      var sku = item.variants.find(function (v) { return v.sku_id === state.productSheet.skuId; }) || (item.variants.length === 1 ? item.variants[0] : null);
      if (!sku) return;
      var existing = state.cart.find(function (l) { return l.sku_id === sku.sku_id; });
      var have = existing ? existing.qty : 0;
      if (have + state.productSheet.qty > Number(sku.available)) {
        state.productSheet.msg = I18n.t(state.lang, 'e_UNAVAILABLE', null, state.catalogue.text);
        render();
        return;
      }
      if (existing) existing.qty += state.productSheet.qty;
      else state.cart.push({ sku_id: sku.sku_id, qty: state.productSheet.qty, unit_price_sen: sku.price_sen });
      saveCart();
      closeOverlays();
    } else if (act === 'cart-qty') {
      var qIdx = Number(btn.getAttribute('data-index'));
      var qDelta = Number(btn.getAttribute('data-delta')) || 0;
      if (qIdx >= 0 && qIdx < state.cart.length && qDelta !== 0) {
        var nextQty = (Number(state.cart[qIdx].qty) || 1) + qDelta;
        if (nextQty <= 0) {
          state.cart.splice(qIdx, 1);
          saveCart();
          render();
          return;
        }
        if (qDelta > 0) {
          var qSkus = (state.catalogue && Array.isArray(state.catalogue.skus)) ? state.catalogue.skus : [];
          var qSku = qSkus.find(function (s) { return s.sku_id === state.cart[qIdx].sku_id; });
          if (qSku && (!qSku.sellable || nextQty > Number(qSku.available))) {
            showToast(I18n.t(state.lang, 'e_UNAVAILABLE', null, state.catalogue && state.catalogue.text));
            render();
            return;
          }
        }
        state.cart[qIdx].qty = nextQty;
        saveCart();
        render({ focusControl: { action: 'cart-qty', index: String(qIdx), delta: String(qDelta) } });
      }
    } else if (act === 'remove-cart-line') {
      var idx = Number(btn.getAttribute('data-index'));
      if (idx >= 0) {
        state.cart.splice(idx, 1);
        saveCart();
        render();
      }
    } else if (act === 'go-checkout') {
      state.cartOpen = false;
      navigate('/checkout');
    } else if (act === 'select-slot') {
      if (state.orderModal === 'reschedule') {
        state.rescheduleSlotId = btn.getAttribute('data-slot-id');
      } else {
        state.form.slot_id = btn.getAttribute('data-slot-id');
      }
      render();
    } else if (act === 'submit-checkout' || act === 'retry-checkout') {
      submitCheckout(false);
    } else if (act === 'confirm-price-change') {
      submitCheckout(true);
    } else if (act === 'copy-text') {
      var val = btn.getAttribute('data-copy') || '';
      if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
        root.navigator.clipboard.writeText(val).catch(function () {});
      }
      showToast(I18n.t(state.lang, 'copied', null, state.catalogue && state.catalogue.text));
    } else if (act === 'save-qr' && state.order && state.order.payment && State.isSafeQrDataUrl(state.order.payment.qr_data_url)) {
      var a = document.createElement('a');
      a.href = state.order.payment.qr_data_url;
      a.download = (state.order.order_id || 'duitnow') + '-qr.png';
      a.click();
    } else if (act === 'trigger-upload') {
      var inp = document.getElementById('receipt-file-input');
      if (inp) inp.click();
    } else if (act === 'open-reschedule') {
      state.orderModal = 'reschedule';
      state.rescheduleSlotId = null;
      render();
    } else if (act === 'open-cancel') {
      state.orderModal = 'cancel';
      render();
    } else if (act === 'open-request-cancel') {
      state.orderModal = 'request_cancel';
      render();
    } else if (act === 'close-order-modal') {
      state.orderModal = null;
      render();
    } else if (act === 'confirm-reschedule' && state.order && state.orderToken && state.rescheduleSlotId) {
      Api.rescheduleOrder(Config.getApiUrl(document), state.order.order_id, state.orderToken, state.rescheduleSlotId).then(function (r) {
        state.orderModal = null;
        if (r.ok) { state.order = r.data.order; persistRecentOrder(r.data.order, state.orderToken); Api.clearCachedCatalogue(root); loadCatalogue(); state.orderActionError = null; }
        else state.orderActionError = (r.error && r.error.code) || 'INTERNAL';
        render();
      });
    } else if (act === 'confirm-cancel' && state.order && state.orderToken) {
      Api.cancelOrder(Config.getApiUrl(document), state.order.order_id, state.orderToken).then(function (r) {
        state.orderModal = null;
        if (r.ok) { state.order = r.data.order; persistRecentOrder(r.data.order, state.orderToken); Api.clearCachedCatalogue(root); loadCatalogue(); state.orderActionError = null; }
        else state.orderActionError = (r.error && r.error.code) || 'INTERNAL';
        render();
      });
    } else if (act === 'confirm-request-cancel' && state.order && state.orderToken) {
      Api.requestCancelOrder(Config.getApiUrl(document), state.order.order_id, state.orderToken).then(function (r) {
        state.orderModal = null;
        if (r.ok) { state.order = r.data.order; persistRecentOrder(r.data.order, state.orderToken); state.orderActionError = null; }
        else state.orderActionError = (r.error && r.error.code) || 'INTERNAL';
        render();
      });
    } else if (act === 'submit-find') {
      var apiUrl = Config.getApiUrl(document);
      if (!String(state.findContact || '').trim()) {
        state.findError = 'INVALID_INPUT';
        render();
        return;
      }
      state.findError = null;
      if (apiUrl) {
        Api.findOrder(apiUrl, state.findContact.trim()).then(function (r) {
          if (r.ok) state.findSent = true;
          else state.findError = (r.error && r.error.code) || 'INTERNAL';
          render();
        });
      } else {
        state.findSent = true;
        render();
      }
    } else if (act === 'carousel-pause') {
      state.carouselPaused = !state.carouselPaused;
      carouselInteracting = false;
      btn.setAttribute('aria-pressed', state.carouselPaused ? 'true' : 'false');
      btn.setAttribute('aria-label', I18n.t(state.lang, state.carouselPaused ? 'carousel_play' : 'carousel_pause', null, state.catalogue && state.catalogue.text));
      clearNode(btn);
      btn.appendChild(Render.createDomHelper(document).svgIcon(state.carouselPaused ? 'play' : 'pause'));
      syncCarouselAutoplay();
    } else if (act === 'carousel-prev' || act === 'carousel-next' || act === 'carousel-dot') {
      var slideCount = getHeroSlideCount();
      if (slideCount > 0) {
        var targetIdx = act === 'carousel-dot'
          ? (Number(btn.getAttribute('data-index')) || 0)
          : (act === 'carousel-prev' ? state.carouselIndex - 1 : state.carouselIndex + 1);
        goToCarouselSlide(targetIdx, true);
        syncCarouselAutoplay();
      }
    }
  });

  document.addEventListener('input', function (e) {
    var field = e.target.getAttribute('data-field');
    if (!field) return;
    if (field === 'findContact') state.findContact = e.target.value;
    else state.form[field] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  });

  document.addEventListener('change', function (e) {
    if (e.target.id === 'receipt-file-input' && e.target.files && e.target.files[0]) {
      var selectedFile = e.target.files[0];
      e.target.value = '';
      handleReceiptFileChange(selectedFile);
      return;
    }
    var field = e.target.getAttribute('data-field');
    if (field === 'consent') {
      state.form.consent = e.target.checked;
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (state.orderModal) { state.orderModal = null; render(); }
      else if (state.cartOpen || state.menuOpen || state.productSheet) closeOverlays();
    } else if (state.productSheet && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      var gal = document.getElementById('product-gallery');
      if (gal && (document.activeElement === gal || gal.contains(document.activeElement))) {
        var count = gal.children.length || 1;
        state.productSheet.galleryIndex = e.key === 'ArrowRight'
          ? (state.productSheet.galleryIndex + 1) % count
          : (state.productSheet.galleryIndex - 1 + count) % count;
        render();
      }
    }
  });

  root.addEventListener('popstate', function () {
    cancelUploadRedirect();
    state.route = State.parseRoute(root.location ? root.location.pathname : '/');
    syncRouteState();
    render();
    if (root.location && root.location.hash) scrollToHashAnchor(root.location.hash);
  });

  if (typeof root.addEventListener === 'function') {
    root.addEventListener('hashchange', function () {
      syncRouteState();
    });
    root.addEventListener('resize', function () {
      if (carouselResizeDebounce) clearTimeout(carouselResizeDebounce);
      carouselResizeDebounce = setTimeout(function () {
        carouselResizeDebounce = null;
        if (state.route.page === 'shop' && typeof document !== 'undefined' && typeof document.getElementById === 'function' && document.getElementById('hero-carousel')) {
          goToCarouselSlide(state.carouselIndex, false);
        }
      }, 100);
    });
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('error', function (e) {
      if (e.target && e.target.classList && e.target.classList.contains('room-bg-img')) {
        e.target.classList.add('is-broken');
      }
    }, true);
    document.addEventListener('load', function (e) {
      if (e.target && e.target.classList && e.target.classList.contains('room-bg-img')) {
        e.target.classList.remove('is-broken');
      }
    }, true);
    document.addEventListener('visibilitychange', syncCarouselAutoplay);
    document.addEventListener('compositionstart', function () {
      isComposing = true;
    });
    document.addEventListener('compositionend', function () {
      isComposing = false;
      if (deferredRender && !isEditableInputFocused()) {
        deferredRender = false;
        render();
      }
    });
    document.addEventListener('focusout', function () {
      if (!deferredRender) return;
      setTimeout(function () {
        if (deferredRender && !isComposing && !isEditableInputFocused()) {
          deferredRender = false;
          render();
        }
      }, 0);
    });
  }

  if (typeof root.matchMedia === 'function') {
    var rmMq = root.matchMedia('(prefers-reduced-motion: reduce)');
    if (typeof rmMq.addEventListener === 'function') rmMq.addEventListener('change', syncCarouselAutoplay);
    else if (typeof rmMq.addListener === 'function') rmMq.addListener(syncCarouselAutoplay);
  }

  if (typeof document !== 'undefined' && typeof document.getElementById === 'function' && document.getElementById('app')) {
    loadInitialPrefs();
    syncRouteState();
    render();
    if (root.location && root.location.hash) scrollToHashAnchor(root.location.hash);
    loadCatalogue();
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      CAROUSEL_AUTOPLAY_MS: CAROUSEL_AUTOPLAY_MS,
      state: state,
      loadInitialPrefs: loadInitialPrefs,
      persistRecentOrder: persistRecentOrder,
      loadCatalogue: loadCatalogue,
      loadOrderFromFragment: loadOrderFromFragment,
      navigate: navigate,
      render: render,
      pruneStaleSelectedSlots: pruneStaleSelectedSlots,
      submitCheckout: submitCheckout,
      handleReceiptFileChange: handleReceiptFileChange,
      cancelUploadRedirect: cancelUploadRedirect,
      goToCarouselSlide: goToCarouselSlide,
      stopCarouselAutoplay: stopCarouselAutoplay,
      shouldAutoplayCarousel: shouldAutoplayCarousel,
      bindHeroCarousel: bindHeroCarousel
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
