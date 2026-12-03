(function (root) {
  'use strict';

  var Config = (typeof root !== 'undefined' && root.CSVStore && root.CSVStore.Config)
    ? root.CSVStore.Config
    : (typeof require === 'function' ? require('./config.js') : null);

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

  function groupCatalogueItems(catalogue) {
    if (!catalogue || !Array.isArray(catalogue.skus)) return [];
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
    return out;
  }

  function buildCarouselItems(catalogue) {
    var items = groupCatalogueItems(catalogue)
      .filter(function (item) { return item.anySellable; })
      .sort(function (a, b) { return a.collection_sort - b.collection_sort; });
    if (items.length < 2) return [];
    return items.slice(0, 4);
  }

  function buildHeroSlides(catalogue, heroSlidesOverride) {
    var localList = heroSlidesOverride !== undefined
      ? heroSlidesOverride
      : (Config && Array.isArray(Config.HERO_SLIDES) ? Config.HERO_SLIDES : []);
    if (Array.isArray(localList) && localList.length > 0) {
      var validLocal = localList.filter(function (s) {
        return Boolean(s && isSafeLocalImgPath(s.img));
      });
      if (validLocal.length > 0) {
        return validLocal.map(function (s) {
          return {
            kind: 'local',
            img: s.img,
            img_mobile: isSafeLocalImgPath(s.img_mobile) ? s.img_mobile : '',
            alt_zh: s.alt_zh || '',
            alt_en: s.alt_en || '',
            title_zh: s.title_zh || '',
            title_en: s.title_en || '',
            subtitle_zh: s.subtitle_zh || '',
            subtitle_en: s.subtitle_en || '',
            item_id: s.item_id ? String(s.item_id).trim() : ''
          };
        });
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

  var api = {
    ALL_DISPLAY_STATES: ALL_DISPLAY_STATES,
    ACTIVE_PICKUP_STATES: ACTIVE_PICKUP_STATES,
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
    getOrderActionVisibility: getOrderActionVisibility
  };

  if (typeof root !== 'undefined') {
    root.CSVStore = root.CSVStore || {};
    root.CSVStore.State = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
