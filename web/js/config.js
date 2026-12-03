(function (root) {
  'use strict';

  var TIMEOUTS = {
    MUTATION_MS: 65000,
    READ_MS: 20000
  };
  var BUSY_RETRY_DELAY_MS = 1500;
  var EXEC_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

  var COLLECTION_BANNERS = {
    erasound: {
      mobile: '/img/banners/erasound-mobile.png',
      wide: '/img/banners/erasound-wide.png',
      logo: '/img/banners/erasound-logo.png',
      mobileWidth: 1080,
      mobileHeight: 1080,
      wideWidth: 2400,
      wideHeight: 800,
      logoWidth: 560,
      logoHeight: 572
    }
  };

  function isValidExecUrl(url) {
    return typeof url === 'string' && EXEC_URL_RE.test(url.trim());
  }

  function getApiUrl(doc) {
    if (typeof root !== 'undefined' && typeof root.__CSV_API_URL__ === 'string' && root.__CSV_API_URL__.trim()) {
      var override = root.__CSV_API_URL__.trim();
      return isValidExecUrl(override) ? override : '';
    }
    var d = doc || (typeof document !== 'undefined' ? document : null);
    if (d && typeof d.querySelector === 'function') {
      var meta = d.querySelector('meta[name="csv-api-url"]');
      if (meta) {
        var c = meta.getAttribute('content');
        if (c && isValidExecUrl(c)) return c.trim();
      }
    }
    return '';
  }

  var api = {
    TIMEOUTS: TIMEOUTS,
    BUSY_RETRY_DELAY_MS: BUSY_RETRY_DELAY_MS,
    EXEC_URL_RE: EXEC_URL_RE,
    COLLECTION_BANNERS: COLLECTION_BANNERS,
    isValidExecUrl: isValidExecUrl,
    getApiUrl: getApiUrl
  };

  if (typeof root !== 'undefined') {
    root.CSVStore = root.CSVStore || {};
    root.CSVStore.Config = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
