(function (root) {
  'use strict';

  var Config = (typeof root !== 'undefined' && root.CSVStore && root.CSVStore.Config)
    ? root.CSVStore.Config
    : (typeof require === 'function' ? require('./config.js') : null);
  var I18n = (typeof root !== 'undefined' && root.CSVStore && root.CSVStore.I18n)
    ? root.CSVStore.I18n
    : (typeof require === 'function' ? require('./i18n.js') : null);

  var RECENT_ORDERS_KEY = 'csv_recent_orders';
  var MAX_RECENT_ORDERS = 10;
  var RECENT_ORDERS_TTL_MS = 30 * 86400000;

  var ALL_DISPLAY_STATES = [
    'awaiting_payment',
    'awaiting_verification',
    'paid',
    'ready_for_pickup',
    'needs_new_slot',
    'collected',
    'expired',
    'cancelled',
    'refund_pending',
    'refunded'
  ];

  var ACTIVE_PICKUP_STATES = [
    'awaiting_payment',
    'awaiting_verification',
    'paid',
    'needs_new_slot',
    'ready_for_pickup'
  ];

  function isSafePhotoPath(url) {
    return typeof url === 'string' &&
      /^\/photos\/[A-Za-z0-9_.\-]+$/.test(url) &&
      url.indexOf('..') === -1;
  }

  function isSafeLocalImgPath(url) {
    return typeof url === 'string' &&
      /^\/img\/(?:[A-Za-z0-9_-][A-Za-z0-9_.\-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.\-]*$/.test(url) &&
      url.indexOf('..') === -1;
  }

  function isSafeQrDataUrl(url) {
    return typeof url === 'string' && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url);
  }

  function buildPhotoSources(url) {
    if (!isSafePhotoPath(url)) return null;
    var m = url.match(/^(\/photos\/[A-Za-z0-9_-]+?)(?:-(?:600|1200))?\.(jpg|jpeg|png|webp)$/i);
    if (!m) return { webpSrcset: null, fallbackSrc: url };
    var base = m[1];
    return {
      webpSrcset: base + '-600.webp 600w, ' + base + '-1200.webp 1200w',
      fallbackSrc: base + '-1200.jpg'
    };
  }

  var cachedGroupedCat = null;
  var cachedGroupedSig = '';
  var cachedGroupedOut = null;

  function catalogueSkuSignature(catalogue) {
    var skus = catalogue.skus;
    var sig = String(catalogue.version || '') + '|' + skus.length;
    for (var i = 0; i < skus.length; i++) {
      var s = skus[i];
      if (!s) continue;
      sig += '|' + s.sku_id + ':' + s.available + ':' + (s.sellable ? 1 : 0) + ':' + s.price_sen;
    }
    return sig;
  }

  function groupCatalogueItems(catalogue) {
    if (!catalogue || !Array.isArray(catalogue.skus)) return [];
    var sig = catalogueSkuSignature(catalogue);
    if (catalogue === cachedGroupedCat && sig === cachedGroupedSig && cachedGroupedOut) {
      return cachedGroupedOut;
    }
    var colOrder = {};
    var cols = Array.isArray(catalogue.collections) ? catalogue.collections : [];
    for (var c = 0; c < cols.length; c++) {
      colOrder[String(cols[c].collection_id)] = Number(cols[c].sort) || c + 1;
    }

    var map = {};
    var order = [];
    for (var i = 0; i < catalogue.skus.length; i++) {
      var sku = catalogue.skus[i];
      if (!sku || !sku.item_id) continue;
      var itemId = String(sku.item_id);
      if (!map[itemId]) {
        map[itemId] = {
          item_id: itemId,
          collection_id: String(sku.collection_id || ''),
          collection_sort: Object.prototype.hasOwnProperty.call(colOrder, String(sku.collection_id || ''))
            ? colOrder[String(sku.collection_id || '')]
            : 999,
          name_zh: sku.name_zh || '',
          name_en: sku.name_en || '',
          description_zh: sku.description_zh || '',
          description_en: sku.description_en || '',
          materials: sku.materials || '',
          size_guide_key: sku.size_guide_key || '',
          images: Array.isArray(sku.images) ? sku.images.filter(function (im) { return im && isSafePhotoPath(im.url); }) : [],
          variants: []
        };
        order.push(itemId);
      }
      var item = map[itemId];
      if ((!item.images || item.images.length === 0) && Array.isArray(sku.images)) {
        item.images = sku.images.filter(function (im) { return im && isSafePhotoPath(im.url); });
      }
      item.variants.push(sku);
    }

    var out = [];
    for (var k = 0; k < order.length; k++) {
      var grp = map[order[k]];
      var sellableVariants = grp.variants.filter(function (v) { return Boolean(v.sellable) && Number(v.available) > 0; });
      var pricedVariants = grp.variants.filter(function (v) { return typeof v.price_sen === 'number' && v.price_sen > 0; });
      grp.minPriceSen = pricedVariants.length > 0
        ? Math.min.apply(null, pricedVariants.map(function (v) { return v.price_sen; }))
        : 0;
      grp.maxPriceSen = pricedVariants.length > 0
        ? Math.max.apply(null, pricedVariants.map(function (v) { return v.price_sen; }))
        : 0;
      grp.totalAvailable = grp.variants.reduce(function (sum, v) { return sum + (Number(v.available) || 0); }, 0);
      grp.anySellable = sellableVariants.length > 0;
      grp.isSoldOut = !grp.anySellable;

      // Low stock: client-side available > 0 && available <= 5; multi-size shows lowest non-zero size (FRONTEND_ADDENDUM.md §1.3)
      var lowVariants = sellableVariants
        .filter(function (v) { return Number(v.available) > 0 && Number(v.available) <= 5; })
        .sort(function (a, b) { return Number(a.available) - Number(b.available); });
      grp.lowStockTag = (!grp.isSoldOut && lowVariants.length > 0)
        ? {
            available: Number(lowVariants[0].available),
            variant_label: grp.variants.length > 1 ? String(lowVariants[0].variant_label || '') : ''
          }
        : null;
      out.push(grp);
    }
    cachedGroupedCat = catalogue;
    cachedGroupedSig = sig;
    cachedGroupedOut = out;
    return out;
  }

  function buildCarouselItems(catalogue) {
    var items = groupCatalogueItems(catalogue)
      .filter(function (item) { return item.anySellable; })
      .sort(function (a, b) { return a.collection_sort - b.collection_sort; });
    if (items.length < 2) return [];
    return items.slice(0, 4);
  }

  var cachedLocalHeroSrc = null;
  var cachedLocalHeroOut = null;

  function buildHeroSlides(catalogue, heroSlidesOverride) {
    var localList = heroSlidesOverride !== undefined
      ? heroSlidesOverride
      : (Config && Array.isArray(Config.HERO_SLIDES) ? Config.HERO_SLIDES : []);
    if (Array.isArray(localList) && localList.length > 0) {
      if (heroSlidesOverride === undefined && localList === cachedLocalHeroSrc && cachedLocalHeroOut) {
        return cachedLocalHeroOut;
      }
      var validLocal = localList.filter(function (s) {
        return Boolean(s && isSafeLocalImgPath(s.img));
      });
      if (validLocal.length > 0) {
        var mappedLocal = validLocal.map(function (s) {
          var rawHref = typeof s.href === 'string' ? s.href.trim() : '';
          return {
            kind: 'local',
            img: s.img,
            img_mobile: isSafeLocalImgPath(s.img_mobile) ? s.img_mobile : '',
            width: typeof s.width === 'number' && s.width > 0 ? s.width : 0,
            height: typeof s.height === 'number' && s.height > 0 ? s.height : 0,
            mobileWidth: typeof s.mobileWidth === 'number' && s.mobileWidth > 0 ? s.mobileWidth : 0,
            mobileHeight: typeof s.mobileHeight === 'number' && s.mobileHeight > 0 ? s.mobileHeight : 0,
            alt_zh: s.alt_zh || '',
            alt_en: s.alt_en || '',
            eyebrow_zh: s.eyebrow_zh || '',
            eyebrow_en: s.eyebrow_en || '',
            title_zh: s.title_zh || '',
            title_en: s.title_en || '',
            subtitle_zh: s.subtitle_zh || '',
            subtitle_en: s.subtitle_en || '',
            cta_zh: s.cta_zh || '',
            cta_en: s.cta_en || '',
            href: /^#[A-Za-z][A-Za-z0-9_-]*$/.test(rawHref) ? rawHref : '',
            item_id: s.item_id ? String(s.item_id).trim() : ''
          };
        });
        if (heroSlidesOverride === undefined) {
          cachedLocalHeroSrc = localList;
          cachedLocalHeroOut = mappedLocal;
        }
        return mappedLocal;
      }
    }
    var anns = (catalogue && Array.isArray(catalogue.announcements)) ? catalogue.announcements : [];
    var photoAnns = anns.filter(function (a) {
      return Boolean(a && a.photo && isSafePhotoPath(a.photo));
    });
    if (photoAnns.length > 0) {
      return photoAnns.map(function (ann) {
        return {
          kind: 'announcement',
          id: ann.id || '',
          photo: ann.photo,
          title_zh: ann.title_zh || '',
          title_en: ann.title_en || '',
          body_zh: ann.body_zh || '',
          body_en: ann.body_en || ''
        };
      });
    }
    var items = buildCarouselItems(catalogue);
    return items.map(function (it) {
      return {
        kind: 'product',
        item: it
      };
    });
  }

  function parseRoute(pathname) {
    var clean = String(pathname || '/').replace(/\/+$/, '') || '/';
    if (clean === '/' || clean === '/shop') return { page: 'shop', itemId: null };
    if (clean.indexOf('/shop/') === 0) {
      var id = decodeURIComponent(clean.slice(6));
      return id ? { page: 'shop', itemId: id } : { page: 'shop', itemId: null };
    }
    if (clean === '/checkout') return { page: 'checkout', itemId: null };
    if (clean === '/pay') return { page: 'pay', itemId: null };
    if (clean === '/order') return { page: 'order', itemId: null };
    if (clean === '/find') return { page: 'find', itemId: null };
    if (clean === '/policy') return { page: 'policy', itemId: null };
    if (clean === '/faq') return { page: 'faq', itemId: null };
    if (clean === '/contact') return { page: 'contact', itemId: null };
    return { page: 'not_found', itemId: null };
  }

  function parseOrderFragment(hash) {
    var raw = String(hash || '').replace(/^#/, '');
    if (!raw) return null;
    var params = new URLSearchParams(raw);
    var o = params.get('o');
    var t = params.get('t');
    if (o && t) return { orderId: o, token: t };
    return null;
  }

  function parseRecoveryFragment(hash) {
    var raw = String(hash || '').replace(/^#/, '');
    if (!raw) return null;
    var params = new URLSearchParams(raw);
    var r = params.get('r');
    return r || null;
  }

  function buildOrderFragment(orderId, token) {
    return '#o=' + encodeURIComponent(String(orderId || '')) + '&t=' + encodeURIComponent(String(token || ''));
  }

  function getPickupCodeDisplay(order) {
    if (!order || !order.pickup_code) return { mode: 'none', code: null };
    if (order.display_state === 'ready_for_pickup') {
      return { mode: 'prominent', code: String(order.pickup_code) };
    }
    if (ACTIVE_PICKUP_STATES.indexOf(order.display_state) !== -1) {
      return { mode: 'subtle', code: String(order.pickup_code) };
    }
    return { mode: 'none', code: null };
  }

  function getOrderActionVisibility(order) {
    var can = (order && order.can) ? order.can : {};
    return {
      payNow: Boolean(order && order.display_state === 'awaiting_payment'),
      upload: Boolean(can.upload),
      reschedule: Boolean(can.reschedule),
      cancel: Boolean(can.cancel),
      requestCancel: Boolean(can.request_cancel)
    };
  }

  function normalizeRecentOrderEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var orderId = typeof raw.order_id === 'string' ? raw.order_id.trim() : '';
    var tok = typeof raw.token === 'string' ? raw.token.trim() : '';
    if (!orderId || !tok) return null;
    return {
      order_id: orderId,
      token: tok,
      total_rm: raw.total_rm !== undefined && raw.total_rm !== null ? String(raw.total_rm) : '',
      slot_label: typeof raw.slot_label === 'string' ? raw.slot_label : '',
      status: typeof raw.status === 'string' && raw.status ? raw.status : 'awaiting_payment',
      updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : ''
    };
  }

  function loadRecentOrders(win, nowMs) {
    var w = win || root;
    var refNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
    try {
      if (!w || !w.localStorage) return [];
      var raw = w.localStorage.getItem(RECENT_ORDERS_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      var seen = {};
      var out = [];
      var pruned = false;
      for (var i = 0; i < parsed.length; i++) {
        var norm = normalizeRecentOrderEntry(parsed[i]);
        if (!norm || seen[norm.order_id]) {
          pruned = true;
          continue;
        }
        if (norm.updated_at) {
          var ts = Date.parse(norm.updated_at);
          if (Number.isFinite(ts) && (refNow - ts) > RECENT_ORDERS_TTL_MS) {
            pruned = true;
            continue;
          }
        }
        seen[norm.order_id] = true;
        out.push(norm);
        if (out.length >= MAX_RECENT_ORDERS) {
          if (i < parsed.length - 1) pruned = true;
          break;
        }
      }
      if (pruned) {
        if (out.length > 0) w.localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(out));
        else w.localStorage.removeItem(RECENT_ORDERS_KEY);
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  function buildRecentOrderEntry(order, token, nowIso) {
    if (!order || !order.order_id || !token) return null;
    var slotLabel = (I18n && typeof I18n.formatSlotLabel === 'function' && order.slot)
      ? I18n.formatSlotLabel(order.slot)
      : '';
    var totalRm = typeof order.total_sen === 'number'
      ? (order.total_sen / 100).toFixed(2)
      : (order.total_rm !== undefined && order.total_rm !== null ? String(order.total_rm) : '0.00');
    return {
      order_id: String(order.order_id).trim(),
      token: String(token).trim(),
      total_rm: totalRm,
      slot_label: slotLabel,
      status: String(order.display_state || 'awaiting_payment'),
      updated_at: nowIso || new Date().toISOString()
    };
  }

  function saveRecentOrder(entry, win) {
    var w = win || root;
    var norm = normalizeRecentOrderEntry(entry);
    if (!norm) return loadRecentOrders(w);
    var existing = loadRecentOrders(w);
    var prev = null;
    var filtered = [];
    for (var i = 0; i < existing.length; i++) {
      if (existing[i].order_id === norm.order_id) prev = existing[i];
      else filtered.push(existing[i]);
    }
    var merged = {
      order_id: norm.order_id,
      token: norm.token,
      total_rm: norm.total_rm || (prev ? prev.total_rm : ''),
      slot_label: norm.slot_label || (prev ? prev.slot_label : ''),
      status: norm.status || (prev ? prev.status : 'awaiting_payment'),
      updated_at: norm.updated_at || new Date().toISOString()
    };
    var next = [merged].concat(filtered).slice(0, MAX_RECENT_ORDERS);
    try {
      if (w && w.localStorage) {
        w.localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
      }
    } catch (_) { /* ignore storage errors */ }
    return next;
  }

  function removeRecentOrder(orderId, win) {
    var w = win || root;
    var oid = String(orderId || '').trim();
    var next = loadRecentOrders(w).filter(function (x) { return x.order_id !== oid; });
    try {
      if (w && w.localStorage) {
        if (next.length > 0) w.localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
        else w.localStorage.removeItem(RECENT_ORDERS_KEY);
      }
    } catch (_) { /* ignore storage errors */ }
    return next;
  }

  var api = {
    ALL_DISPLAY_STATES: ALL_DISPLAY_STATES,
    ACTIVE_PICKUP_STATES: ACTIVE_PICKUP_STATES,
    RECENT_ORDERS_KEY: RECENT_ORDERS_KEY,
    MAX_RECENT_ORDERS: MAX_RECENT_ORDERS,
    RECENT_ORDERS_TTL_MS: RECENT_ORDERS_TTL_MS,
    isSafePhotoPath: isSafePhotoPath,
    isSafeLocalImgPath: isSafeLocalImgPath,
    isSafeQrDataUrl: isSafeQrDataUrl,
    buildPhotoSources: buildPhotoSources,
    groupCatalogueItems: groupCatalogueItems,
    buildCarouselItems: buildCarouselItems,
    buildHeroSlides: buildHeroSlides,
    parseRoute: parseRoute,
    parseOrderFragment: parseOrderFragment,
    parseRecoveryFragment: parseRecoveryFragment,
    buildOrderFragment: buildOrderFragment,
    getPickupCodeDisplay: getPickupCodeDisplay,
    getOrderActionVisibility: getOrderActionVisibility,
    loadRecentOrders: loadRecentOrders,
    buildRecentOrderEntry: buildRecentOrderEntry,
    saveRecentOrder: saveRecentOrder,
    removeRecentOrder: removeRecentOrder
  };

  if (typeof root !== 'undefined') {
    root.CSVStore = root.CSVStore || {};
    root.CSVStore.State = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
