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
    if (clean.indexOf('/bundle/') === 0) {
      var bid = decodeURIComponent(clean.slice(8));
      return bid ? { page: 'shop', itemId: null, bundleId: bid } : { page: 'shop', itemId: null };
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

  function getCartSkuCounts(cart) {
    var counts = {};
    var list = Array.isArray(cart) ? cart : [];
    for (var i = 0; i < list.length; i++) {
      var entry = list[i];
      if (!entry) continue;
      if (entry.type === 'bundle') {
        var comps = Array.isArray(entry.components) ? entry.components : [];
        for (var j = 0; j < comps.length; j++) {
          var sid = comps[j] && comps[j].sku_id ? String(comps[j].sku_id) : '';
          if (sid) counts[sid] = (counts[sid] || 0) + 1;
        }
      } else if (entry.sku_id) {
        var q = Number(entry.qty) || 0;
        if (q > 0) counts[entry.sku_id] = (counts[entry.sku_id] || 0) + q;
      }
    }
    return counts;
  }

  function getBundleComponentRemaining(bundle, selections, componentIndex, optionSkuId, cartCounts) {
    if (!bundle || !Array.isArray(bundle.components) || !optionSkuId) return 0;
    var optAvail = 0;
    var found = false;
    for (var i = 0; i < bundle.components.length; i++) {
      var comp = bundle.components[i];
      if (!comp || !Array.isArray(comp.options)) continue;
      if (Number(comp.component_index) === Number(componentIndex)) {
        for (var k = 0; k < comp.options.length; k++) {
          if (comp.options[k] && comp.options[k].sku_id === optionSkuId) {
            optAvail = Math.max(0, Number(comp.options[k].available) || 0);
            found = true;
            break;
          }
        }
        break;
      }
    }
    if (!found) return 0;
    var used = (cartCounts && Number(cartCounts[optionSkuId])) || 0;
    var sel = selections || {};
    var selKeys = Object.keys(sel);
    for (var s = 0; s < selKeys.length; s++) {
      if (Number(selKeys[s]) === Number(componentIndex)) continue;
      if (sel[selKeys[s]] === optionSkuId) used += 1;
    }
    return Math.max(0, optAvail - used);
  }

  function getDefaultBundleSelections(bundle, cartCounts) {
    var selections = {};
    if (!bundle || !Array.isArray(bundle.components)) return selections;
    var comps = bundle.components.slice().sort(function (a, b) {
      return (Number(a.component_index) || 0) - (Number(b.component_index) || 0);
    });
    for (var i = 0; i < comps.length; i++) {
      var comp = comps[i];
      var opts = Array.isArray(comp.options) ? comp.options : [];
      if (opts.length === 1 && opts[0] && opts[0].sku_id) {
        var rem = getBundleComponentRemaining(bundle, selections, comp.component_index, opts[0].sku_id, cartCounts);
        if (rem > 0) {
          selections[String(comp.component_index)] = opts[0].sku_id;
        }
      }
    }
    return selections;
  }

  function computeBundleSelectionPricing(bundle, selections) {
    if (!bundle) {
      return { complete: false, priceSen: 0, retailSen: 0, savingsSen: 0, components: [] };
    }
    var priceSen = Number(bundle.price_sen) || 0;
    var comps = Array.isArray(bundle.components)
      ? bundle.components.slice().sort(function (a, b) { return (Number(a.component_index) || 0) - (Number(b.component_index) || 0); })
      : [];
    var sel = selections || {};
    var chosen = [];
    var retailSen = 0;
    var complete = comps.length > 0;
    for (var i = 0; i < comps.length; i++) {
      var comp = comps[i];
      var chosenSkuId = sel[String(comp.component_index)] || sel[comp.component_index] || '';
      var opt = null;
      var opts = Array.isArray(comp.options) ? comp.options : [];
      for (var k = 0; k < opts.length; k++) {
        if (opts[k] && opts[k].sku_id === chosenSkuId) {
          opt = opts[k];
          break;
        }
      }
      if (!opt) {
        complete = false;
      } else {
        retailSen += Number(opt.unit_price_sen) || 0;
        chosen.push({
          component_index: Number(comp.component_index),
          sku_id: opt.sku_id,
          variant_label: opt.variant_label || '',
          unit_price_sen: Number(opt.unit_price_sen) || 0,
          label_zh: comp.label_zh || '',
          label_en: comp.label_en || ''
        });
      }
    }
    if (!complete) {
      var minRetail = Number(bundle.min_retail_sen) || 0;
      var minSavings = Number(bundle.savings_sen);
      if (!Number.isFinite(minSavings)) minSavings = Math.max(0, minRetail - priceSen);
      return {
        complete: false,
        priceSen: priceSen,
        retailSen: minRetail,
        savingsSen: Math.max(0, minSavings),
        components: chosen
      };
    }
    return {
      complete: true,
      priceSen: priceSen,
      retailSen: retailSen,
      savingsSen: Math.max(0, retailSen - priceSen),
      components: chosen
    };
  }

  function buildBundleImages(bundle, catalogue) {
    if (!bundle || !Array.isArray(bundle.components) || !catalogue || !Array.isArray(catalogue.skus)) {
      return [];
    }
    var itemImgMap = {};
    for (var i = 0; i < catalogue.skus.length; i++) {
      var s = catalogue.skus[i];
      if (!s || !s.item_id || itemImgMap[s.item_id]) continue;
      if (Array.isArray(s.images)) {
        for (var j = 0; j < s.images.length; j++) {
          if (s.images[j] && isSafePhotoPath(s.images[j].url)) {
            itemImgMap[s.item_id] = s.images[j];
            break;
          }
        }
      }
    }
    var imgs = [];
    var seenUrl = {};
    for (var c = 0; c < bundle.components.length; c++) {
      var comp = bundle.components[c];
      if (!comp || !comp.item_id) continue;
      var img = itemImgMap[comp.item_id];
      if (img && !seenUrl[img.url]) {
        seenUrl[img.url] = true;
        imgs.push(img);
        if (imgs.length >= 4) break;
      }
    }
    return imgs;
  }

  function computeCartTotals(cart, catalogue) {
    var list = Array.isArray(cart) ? cart : [];
    var skusById = {};
    var bundlesById = {};
    var skus = (catalogue && Array.isArray(catalogue.skus)) ? catalogue.skus : [];
    var bundles = (catalogue && Array.isArray(catalogue.bundles)) ? catalogue.bundles : [];
    for (var i = 0; i < skus.length; i++) skusById[skus[i].sku_id] = skus[i];
    for (var b = 0; b < bundles.length; b++) bundlesById[bundles[b].bundle_id] = bundles[b];

    var skuCounts = getCartSkuCounts(list);
    var count = 0;
    var totalSen = 0;
    var totalSavingsSen = 0;
    var hasStockWarning = false;

    var skuIds = Object.keys(skuCounts);
    for (var k = 0; k < skuIds.length; k++) {
      var sid = skuIds[k];
      var sObj = skusById[sid];
      if (sObj && (!sObj.sellable || skuCounts[sid] > Number(sObj.available))) {
        hasStockWarning = true;
      }
    }

    for (var j = 0; j < list.length; j++) {
      var line = list[j];
      if (!line) continue;
      if (line.type === 'bundle') {
        count += 1;
        var bObj = bundlesById[line.bundle_id];
        var bPrice = bObj && typeof bObj.price_sen === 'number' ? bObj.price_sen : (Number(line.price_sen) || 0);
        totalSen += bPrice;
        var comps = Array.isArray(line.components) ? line.components : [];
        var bRetail = 0;
        for (var ci = 0; ci < comps.length; ci++) {
          var cs = skusById[comps[ci].sku_id];
          bRetail += cs && typeof cs.price_sen === 'number' ? cs.price_sen : (Number(comps[ci].unit_price_sen) || 0);
        }
        if (bRetail > bPrice) totalSavingsSen += (bRetail - bPrice);
        if (catalogue && (!bObj || !bObj.sellable || !bObj.available)) {
          hasStockWarning = true;
        }
      } else {
        var q = Number(line.qty) || 0;
        count += q;
        var s = skusById[line.sku_id];
        var price = s && typeof s.price_sen === 'number' ? s.price_sen : (Number(line.unit_price_sen) || 0);
        totalSen += price * q;
      }
    }

    return {
      count: count,
      totalSen: totalSen,
      totalSavingsSen: totalSavingsSen,
      skuCounts: skuCounts,
      hasStockWarning: hasStockWarning
    };
  }

  function buildOrderCreateLines(cart) {
    var list = Array.isArray(cart) ? cart : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var line = list[i];
      if (!line) continue;
      if (line.type === 'bundle') {
        var comps = Array.isArray(line.components)
          ? line.components.slice().sort(function (a, b) { return (Number(a.component_index) || 0) - (Number(b.component_index) || 0); })
          : [];
        out.push({
          type: 'bundle',
          bundle_id: String(line.bundle_id || ''),
          components: comps.map(function (c) {
            return { component_index: Number(c.component_index), sku_id: String(c.sku_id || '') };
          })
        });
      } else if (line.sku_id && Number(line.qty) > 0) {
        out.push({ sku_id: String(line.sku_id), qty: Number(line.qty) });
      }
    }
    return out;
  }

  function findBundlesForItem(itemId, catalogue) {
    if (!itemId || !catalogue || !Array.isArray(catalogue.bundles)) return [];
    var out = [];
    for (var i = 0; i < catalogue.bundles.length; i++) {
      var b = catalogue.bundles[i];
      if (!b || !b.sellable || !b.available || !Array.isArray(b.components)) continue;
      for (var c = 0; c < b.components.length; c++) {
        if (b.components[c] && b.components[c].item_id === itemId) {
          out.push(b);
          break;
        }
      }
    }
    return out;
  }

  function findCartBundleUpsell(cart, catalogue) {
    if (!Array.isArray(cart) || cart.length === 0 || !catalogue || !Array.isArray(catalogue.bundles) || catalogue.bundles.length === 0) {
      return null;
    }
    var skusById = {};
    var skus = Array.isArray(catalogue.skus) ? catalogue.skus : [];
    for (var i = 0; i < skus.length; i++) skusById[skus[i].sku_id] = skus[i];

    var standaloneItems = {};
    var cartBundleIds = {};
    for (var j = 0; j < cart.length; j++) {
      var l = cart[j];
      if (!l) continue;
      if (l.type === 'bundle') {
        cartBundleIds[l.bundle_id] = true;
      } else if (l.sku_id && skusById[l.sku_id] && skusById[l.sku_id].item_id) {
        standaloneItems[skusById[l.sku_id].item_id] = true;
      }
    }
    if (Object.keys(standaloneItems).length === 0) return null;

    var best = null;
    for (var b = 0; b < catalogue.bundles.length; b++) {
      var cand = catalogue.bundles[b];
      if (!cand || !cand.sellable || !cand.available || cartBundleIds[cand.bundle_id]) continue;
      if (!Array.isArray(cand.components) || !(Number(cand.savings_sen) > 0)) continue;
      var matchesAny = false;
      for (var c = 0; c < cand.components.length; c++) {
        if (cand.components[c] && standaloneItems[cand.components[c].item_id]) {
          matchesAny = true;
          break;
        }
      }
      if (matchesAny && (!best || Number(cand.savings_sen) > Number(best.savings_sen))) {
        best = cand;
      }
    }
    return best;
  }

  function groupOrderLinesByBundle(order) {
    var lines = (order && Array.isArray(order.lines)) ? order.lines : [];
    var bundles = (order && Array.isArray(order.bundles)) ? order.bundles : [];
    var metaByInstance = {};
    var orderOfInstances = [];
    for (var i = 0; i < bundles.length; i++) {
      var bm = bundles[i];
      if (bm && bm.bundle_instance_id) {
        metaByInstance[bm.bundle_instance_id] = bm;
        orderOfInstances.push(bm.bundle_instance_id);
      }
    }
    var groupedLines = {};
    var standaloneLines = [];
    for (var j = 0; j < lines.length; j++) {
      var ln = lines[j];
      if (ln && ln.bundle_instance_id) {
        var instId = String(ln.bundle_instance_id);
        if (!groupedLines[instId]) {
          groupedLines[instId] = [];
          if (orderOfInstances.indexOf(instId) === -1) orderOfInstances.push(instId);
        }
        groupedLines[instId].push(ln);
      } else if (ln) {
        standaloneLines.push(ln);
      }
    }
    var bundleGroups = [];
    for (var g = 0; g < orderOfInstances.length; g++) {
      var id = orderOfInstances[g];
      var grpLines = (groupedLines[id] || []).slice().sort(function (a, b) {
        return (Number(a.component_index) || 0) - (Number(b.component_index) || 0);
      });
      var meta = metaByInstance[id] || {
        bundle_instance_id: id,
        bundle_id: grpLines[0] ? grpLines[0].bundle_id : '',
        name_zh: grpLines[0] ? grpLines[0].bundle_id : id,
        name_en: grpLines[0] ? grpLines[0].bundle_id : id,
        price_sen: grpLines.reduce(function (sum, x) { return sum + (Number(x.unit_price_sen) || 0) * (Number(x.qty) || 1); }, 0),
        retail_sen: 0,
        savings_sen: 0
      };
      bundleGroups.push({ meta: meta, lines: grpLines });
    }
    return { bundleGroups: bundleGroups, standaloneLines: standaloneLines };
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
    removeRecentOrder: removeRecentOrder,
    getCartSkuCounts: getCartSkuCounts,
    getBundleComponentRemaining: getBundleComponentRemaining,
    getDefaultBundleSelections: getDefaultBundleSelections,
    computeBundleSelectionPricing: computeBundleSelectionPricing,
    buildBundleImages: buildBundleImages,
    computeCartTotals: computeCartTotals,
    buildOrderCreateLines: buildOrderCreateLines,
    findBundlesForItem: findBundlesForItem,
    findCartBundleUpsell: findCartBundleUpsell,
    groupOrderLinesByBundle: groupOrderLinesByBundle
  };

  if (typeof root !== 'undefined') {
    root.CSVStore = root.CSVStore || {};
    root.CSVStore.State = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
