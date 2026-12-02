(function (root) {
  'use strict';

  var TIMEOUTS = {
    MUTATION_MS: 65000,
    READ_MS: 20000
  };
  var BUSY_RETRY_DELAY_MS = 1500;

  function getApiUrl(doc) {
    if (typeof root !== 'undefined' && typeof root.__CSV_API_URL__ === 'string' && root.__CSV_API_URL__.trim()) {
      return root.__CSV_API_URL__.trim();
    }
    var d = doc || (typeof document !== 'undefined' ? document : null);
    if (d && typeof d.querySelector === 'function') {
      var meta = d.querySelector('meta[name="csv-api-url"]');
      if (meta) {
        var c = meta.getAttribute('content');
        if (c && c.trim()) return c.trim();
      }
    }
    return '';
  }

  var api = {
    TIMEOUTS: TIMEOUTS,
    BUSY_RETRY_DELAY_MS: BUSY_RETRY_DELAY_MS,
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
