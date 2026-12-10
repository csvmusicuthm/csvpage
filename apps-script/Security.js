/**
 * @fileoverview Security primitives: HMAC-SHA-256 order tokens and pickup codes,
 * constant-time comparison, SHA-256 checkout fingerprinting, Malaysian mobile
 * normalization, SKU aggregation, post-closure link access, and allowlisting.
 * Authority: handoff-v4.md Sections 5.5, 5.6, 5.9; CONTRACT.md.
 */

var PUBLIC_SKU_ALLOWLIST_ = [
  'sku_id', 'item_id', 'collection_id', 'name_zh', 'name_en', 'variant_label',
  'price_sen', 'available', 'sellable', 'description_zh', 'description_en',
  'materials', 'size_guide_key', 'images'
];

var PUBLIC_BUNDLE_ALLOWLIST_ = [
  'bundle_id', 'name_zh', 'name_en', 'description_zh', 'description_en',
  'sort', 'price_sen', 'min_retail_sen', 'savings_sen', 'sellable', 'available',
  'components'
];

/**
 * Convert signed Apps Script byte array to lowercase hex string.
 */
function bytesToHex_(bytes) {
  var out = [];
  for (var i = 0; i < bytes.length; i++) {
    var v = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out.push((v < 16 ? '0' : '') + v.toString(16));
  }
  return out.join('');
}

/**
 * Encode signed Apps Script byte array as unpadded base64url.
 */
function bytesToBase64Url_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

/**
 * Compute HMAC-SHA-256(secret, message) as signed byte array.
 */
function hmacSha256Bytes_(secret, message) {
  if (!secret || typeof secret !== 'string') {
    throw new Error('Missing server_secret');
  }
  return Utilities.computeHmacSha256Signature(String(message), secret);
}

/**
 * Derive buyer order access token: HMAC-SHA-256(server_secret, order_id || token_version).
 * When secret_epoch > 1, includes '||e' + secretEpoch so steward secret rotation revokes prior epochs.
 */
function deriveOrderToken_(orderId, tokenVersion, secret, secretEpoch) {
  var msg = String(orderId) + '||' + String(tokenVersion);
  if (secretEpoch !== undefined && secretEpoch !== null && secretEpoch !== '' && Number(secretEpoch) > 1) {
    msg += '||e' + String(Number(secretEpoch));
  }
  var bytes = hmacSha256Bytes_(secret, msg);
  return bytesToBase64Url_(bytes);
}

/**
 * Constant-time string comparison (never short-circuits on mismatch).
 */
function constantTimeEqual_(a, b) {
  var sa = typeof a === 'string' ? a : '';
  var sb = typeof b === 'string' ? b : '';
  var len = Math.max(sa.length, sb.length);
  var diff = sa.length ^ sb.length;
  for (var i = 0; i < len; i++) {
    var ca = i < sa.length ? sa.charCodeAt(i) : 0;
    var cb = i < sb.length ? sb.charCodeAt(i) : 0;
    diff |= (ca ^ cb);
  }
  return diff === 0 && sa.length > 0;
}

/**
 * Constant-time token verification (T15): always executes HMAC computation
 * even when orderId/tokenVersion is missing so timing cannot enumerate orders.
 */
function verifyOrderToken_(orderId, tokenVersion, suppliedToken, secret, secretEpoch) {
  var validOrder = typeof orderId === 'string' && orderId.length > 0 &&
    tokenVersion !== '' && tokenVersion !== null && tokenVersion !== undefined;
  var targetId = validOrder ? orderId : 'DUMMY-ORDER-ID';
  var targetVer = validOrder ? tokenVersion : 0;
  var expected = deriveOrderToken_(targetId, targetVer, secret, secretEpoch);
  var matches = constantTimeEqual_(expected, typeof suppliedToken === 'string' ? suppliedToken : '');
  return validOrder && matches;
}

/**
 * Derive 6-digit pickup code: HMAC-SHA-256(server_secret, order_id || 'pickup')
 * truncated to 6 decimal digits (Section 5.6 / T15).
 */
function derivePickupCode_(orderId, secret) {
  var bytes = hmacSha256Bytes_(secret, String(orderId) + '||pickup');
  var num = (((bytes[0] & 0xff) << 24) |
             ((bytes[1] & 0xff) << 16) |
             ((bytes[2] & 0xff) << 8) |
             (bytes[3] & 0xff)) >>> 0;
  return String(num % 1000000).padStart(6, '0');
}

/**
 * Normalize email (trim + lowercase) and validate basic syntax.
 */
function normalizeEmail_(raw) {
  if (typeof raw !== 'string') return null;
  var trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Normalize Malaysian mobile numbers to +601x... and reject international numbers (Section 5.6 / T13).
 * Accepts 01x..., 601x..., +601x... (spaces/hyphens/parentheses stripped).
 */
function normalizeMalaysiaPhone_(raw) {
  if (typeof raw !== 'string') return null;
  var compact = raw.trim().replace(/[\s\-()]/g, '');
  if (!compact) return null;

  var national;
  if (compact.indexOf('+60') === 0) {
    national = compact.slice(3);
  } else if (compact.indexOf('60') === 0) {
    national = compact.slice(2);
  } else if (compact.indexOf('0') === 0) {
    national = compact.slice(1);
  } else {
    return null;
  }

  // Malaysian mobile numbers: 11 followed by 8 digits, or 1[02-9] followed by 7 or 8 digits.
  if (!/^(11\d{8}|1[02-9]\d{7,8})$/.test(national)) {
    return null;
  }
  return '+60' + national;
}

/**
 * Aggregate duplicate SKU lines and validate integer qty >= 1 (Section 5.5, 5.6).
 */
function aggregateLines_(rawLines) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) return null;
  var totals = {};
  for (var i = 0; i < rawLines.length; i++) {
    var item = rawLines[i];
    if (!item || typeof item !== 'object') return null;
    var skuId = typeof item.sku_id === 'string' ? item.sku_id.trim() : '';
    var qty = item.qty;
    if (!skuId || typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1) {
      return null;
    }
    totals[skuId] = (totals[skuId] || 0) + qty;
  }
  var keys = Object.keys(totals).sort();
  var out = [];
  for (var k = 0; k < keys.length; k++) {
    out.push({ sku_id: keys[k], qty: totals[keys[k]] });
  }
  return out;
}

/**
 * Strictly structural pre-lock parser for union order.create lines[] (CONTRACT.md §2.2).
 * Supports standalone SKU lines (no `type`) and bundle instances (`type: 'bundle'`).
 */
function parseOrderLinesInput_(rawLines) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) {
    return { ok: false, fields: { lines: 'Valid cart lines required' } };
  }
  var fields = {};
  var standaloneTotals = {};
  var bundles = [];

  for (var i = 0; i < rawLines.length; i++) {
    var item = rawLines[i];
    if (!item || typeof item !== 'object') {
      fields['lines[' + i + ']'] = 'Invalid line entry';
      continue;
    }
    if (item.type === undefined) {
      var skuId = typeof item.sku_id === 'string' ? item.sku_id.trim() : '';
      var qty = item.qty;
      if (!skuId || typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1) {
        fields['lines[' + i + ']'] = 'Valid sku_id and positive integer qty required';
        continue;
      }
      standaloneTotals[skuId] = (standaloneTotals[skuId] || 0) + qty;
    } else if (item.type === 'bundle') {
      var bundleId = typeof item.bundle_id === 'string' ? item.bundle_id.trim() : '';
      var hasErr = false;
      if (!bundleId) {
        fields['lines[' + i + '].bundle_id'] = 'Valid bundle_id required';
        hasErr = true;
      }
      if (!Array.isArray(item.components) || item.components.length === 0) {
        fields['lines[' + i + '].components'] = 'Non-empty components array required';
        hasErr = true;
      }
      if (hasErr) continue;

      var seenCompIdx = {};
      var parsedComps = [];
      var compErr = false;
      for (var c = 0; c < item.components.length; c++) {
        var comp = item.components[c];
        if (!comp || typeof comp !== 'object') {
          compErr = true;
          break;
        }
        var compIdx = comp.component_index;
        var compSku = typeof comp.sku_id === 'string' ? comp.sku_id.trim() : '';
        if (typeof compIdx !== 'number' || !Number.isInteger(compIdx) || compIdx < 1 || !compSku || seenCompIdx[compIdx]) {
          compErr = true;
          break;
        }
        seenCompIdx[compIdx] = true;
        parsedComps.push({ component_index: compIdx, sku_id: compSku });
      }
      if (compErr) {
        fields['lines[' + i + '].components'] = 'Each component requires unique positive integer component_index and sku_id';
        continue;
      }
      parsedComps.sort(function (a, b) { return a.component_index - b.component_index; });
      var sortKey = bundleId + '|' + parsedComps.map(function (pc) {
        return pc.component_index + ':' + pc.sku_id;
      }).join(',');
      bundles.push({
        origIndex: i,
        bundle_id: bundleId,
        components: parsedComps,
        _sortKey: sortKey
      });
    } else {
      fields['lines[' + i + ']'] = 'Unsupported line type';
    }
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, fields: fields };
  }

  var skuKeys = Object.keys(standaloneTotals).sort();
  var standalone = [];
  for (var k = 0; k < skuKeys.length; k++) {
    standalone.push({ sku_id: skuKeys[k], qty: standaloneTotals[skuKeys[k]] });
  }
  bundles.sort(function (a, b) {
    if (a._sortKey < b._sortKey) return -1;
    if (a._sortKey > b._sortKey) return 1;
    return a.origIndex - b.origIndex;
  });

  return { ok: true, standalone: standalone, bundles: bundles };
}

/**
 * Compute canonical SHA-256 checkout fingerprint over { lines, [bundles], contact: { name, whatsapp_norm, email_norm }, slot_id }.
 * Quote fields (quoted_version, quoted_total_sen) are excluded (Section 5.5 / CONTRACT.md).
 */
function computeCheckoutFingerprint_(aggregatedLines, name, whatsappNorm, emailNorm, slotId, canonicalBundles) {
  var payloadObj = {
    lines: aggregatedLines
  };
  if (Array.isArray(canonicalBundles) && canonicalBundles.length > 0) {
    payloadObj.bundles = canonicalBundles.map(function (b) {
      return {
        bundle_id: b.bundle_id,
        components: b.components.map(function (c) {
          return { component_index: c.component_index, sku_id: c.sku_id };
        })
      };
    });
  }
  payloadObj.contact = {
    name: String(name || '').trim(),
    whatsapp_norm: whatsappNorm,
    email_norm: emailNorm
  };
  payloadObj.slot_id = String(slotId || '').trim();

  var canonical = JSON.stringify(payloadObj);
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, canonical, Utilities.Charset.UTF_8);
  return bytesToHex_(digest);
}

/**
 * Check post-closure order link accessibility (Sections 5.6, 5.9 / CONTRACT.md):
 * Accessible if not closed, or now < max(closed_at + 30d, link_extended_until) AND now < closed_at + 90d.
 * Fails closed on malformed timestamps.
 */
function isLinkAccessible_(order, nowMs, config) {
  if (!order) return false;
  if (order.name === '[REDACTED]' || order.email_norm === '[REDACTED]') return false;
  if (!order.closed_at) return true;
  var closedMs = Date.parse(order.closed_at);
  if (!Number.isFinite(closedMs)) return false;

  var postClosureDays = config && Number.isFinite(config.link_post_closure_days) ? config.link_post_closure_days : 30;
  var anonymiseDays = config && Number.isFinite(config.anonymise_after_days) ? config.anonymise_after_days : 90;
  var dayMs = 86400000;

  var anonymiseAt = closedMs + anonymiseDays * dayMs;
  if (nowMs >= anonymiseAt) return false;

  var defaultStop = closedMs + postClosureDays * dayMs;
  var effectiveStop = defaultStop;
  if (order.link_extended_until) {
    var extMs = Date.parse(order.link_extended_until);
    if (Number.isFinite(extMs) && extMs > effectiveStop) {
      effectiveStop = extMs;
    }
  }
  return nowMs < effectiveStop;
}

/**
 * Pick strictly allowlisted fields for public catalogue SKU responses (Section 5.6 / T16).
 */
function pickAllowlistedSku_(rawSku) {
  var out = {};
  for (var i = 0; i < PUBLIC_SKU_ALLOWLIST_.length; i++) {
    var key = PUBLIC_SKU_ALLOWLIST_[i];
    if (Object.prototype.hasOwnProperty.call(rawSku, key)) {
      out[key] = rawSku[key];
    }
  }
  return out;
}

/**
 * Pick strictly allowlisted fields for public catalogue bundle responses (CONTRACT.md §2.1).
 */
function pickAllowlistedBundle_(rawBundle) {
  var out = {};
  for (var i = 0; i < PUBLIC_BUNDLE_ALLOWLIST_.length; i++) {
    var key = PUBLIC_BUNDLE_ALLOWLIST_[i];
    if (key === 'components') {
      var comps = Array.isArray(rawBundle.components) ? rawBundle.components : [];
      out.components = comps.map(function (c) {
        var opts = Array.isArray(c.options) ? c.options : [];
        return {
          component_index: c.component_index,
          item_id: c.item_id,
          label_zh: c.label_zh,
          label_en: c.label_en,
          options: opts.map(function (o) {
            return {
              sku_id: o.sku_id,
              variant_label: o.variant_label,
              unit_price_sen: o.unit_price_sen,
              available: o.available
            };
          })
        };
      });
    } else if (Object.prototype.hasOwnProperty.call(rawBundle, key)) {
      out[key] = rawBundle[key];
    }
  }
  return out;
}
