(function (root) {
  'use strict';

  var TIMEOUTS = {
    MUTATION_MS: 65000,
    READ_MS: 20000
  };
  var BUSY_RETRY_DELAY_MS = 1500;
  var EXEC_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

  var SUPPORT_EMAIL = 'support.csvmusic@gmail.com';

  // Paste your exact club social media URLs below (e.g. 'https://instagram.com/yourhandle').
  // Leave any unused platform as '' to hide its icon in the footer.
  var SOCIAL_LINKS = {
    instagram: 'https://www.instagram.com/csvmusicuthm/',
    youtube: '',
    facebook: 'https://www.facebook.com/csvmusicuthm',
    tiktok: '',
    email: SUPPORT_EMAIL
  };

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

  // Non-empty HERO_SLIDES overrides Sheet Announcements photo slides; set to [] to restore Sheet-managed hero banners.
  var HERO_SLIDES = [
    {
      img: '/img/herobanner/SGHeroBanner_1.webp',
      img_mobile: '/img/herobanner/SGHeroBannerM_1.webp',
      alt_zh: '时光音乐节周边 T 恤正反面穿搭展示',
      alt_en: 'Era Sound merch tee front and back lookbook',
      title_zh: '',
      title_en: '',
      subtitle_zh: '',
      subtitle_en: '',
      item_id: ''
    },
    {
      img: '/img/herobanner/SGHeroBanner_2.webp',
      img_mobile: '/img/herobanner/SGHeroBannerM_3.webp',
      alt_zh: '时光音乐节周边 T 恤楼梯街拍展示',
      alt_en: 'Era Sound merch tee editorial look on stairs',
      title_zh: '',
      title_en: '',
      subtitle_zh: '',
      subtitle_en: '',
      item_id: ''
    },
    {
      img: '/img/herobanner/SGHeroBanner_3.webp',
      img_mobile: '/img/herobanner/SGHeroBannerM_4.webp',
      alt_zh: '时光音乐节周边 T 恤黑白路牌街拍展示',
      alt_en: 'Era Sound merch tee monochrome signpost lookbook',
      title_zh: '',
      title_en: '',
      subtitle_zh: '',
      subtitle_en: '',
      item_id: ''
    }
  ];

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
    SUPPORT_EMAIL: SUPPORT_EMAIL,
    SOCIAL_LINKS: SOCIAL_LINKS,
    COLLECTION_BANNERS: COLLECTION_BANNERS,
    HERO_SLIDES: HERO_SLIDES,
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
