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
      width: 1920,
      height: 760,
      mobileWidth: 1080,
      mobileHeight: 1080,
      alt_zh: '时光音乐节周边 T 恤正反面穿搭展示',
      alt_en: 'Era Sound merch tee front and back lookbook',
      eyebrow_zh: '敦大心语轩音乐坊 · 限量周边',
      eyebrow_en: 'UTHM CSV MUSIC CLUB · MERCH DROP',
      title_zh: '《时光音乐节》官方周边',
      title_en: 'Era Sound Official Merch',
      subtitle_zh: 'Music & Time 系列 T 恤与帆布袋 · 校内限量自取',
      subtitle_en: 'Music & Time tees & totes · Limited campus pickup',
      cta_zh: '立即选购',
      cta_en: 'Shop the drop',
      href: '#col-erasound',
      item_id: ''
    },
    {
      img: '/img/herobanner/SGHeroBanner_2.webp',
      img_mobile: '/img/herobanner/SGHeroBannerM_3.webp',
      width: 1920,
      height: 760,
      mobileWidth: 1080,
      mobileHeight: 1080,
      alt_zh: '时光音乐节周边 T 恤楼梯街拍展示',
      alt_en: 'Era Sound merch tee editorial look on stairs',
      eyebrow_zh: '《时光》穿搭志',
      eyebrow_en: 'ERA SOUND LOOKBOOK',
      title_zh: '把旋律穿在身上',
      title_en: 'Wear the Music & Time',
      subtitle_zh: '透气微纤黑 Tee，左胸金色时光徽章印花',
      subtitle_en: 'Breathable microfiber black tee with gold chest emblem',
      cta_zh: '立即选购',
      cta_en: 'Shop the drop',
      href: '#col-erasound',
      item_id: ''
    },
    {
      img: '/img/herobanner/SGHeroBanner_3.webp',
      img_mobile: '/img/herobanner/SGHeroBannerM_4.webp',
      width: 1920,
      height: 760,
      mobileWidth: 1080,
      mobileHeight: 1080,
      alt_zh: '时光音乐节周边黑 Tee 黑白双人街拍展示',
      alt_en: 'Era Sound black merch tee monochrome duo lookbook',
      eyebrow_zh: '限量现货',
      eyebrow_en: 'LIMITED CAMPUS DROP',
      title_zh: '校内自取 · 48h 预留',
      title_en: 'Campus Pickup · 48h Hold',
      subtitle_zh: 'DuitNow QR 轻松付款，预约校内时段领取',
      subtitle_en: 'Pay with DuitNow QR and collect at your UTHM slot',
      cta_zh: '立即选购',
      cta_en: 'Shop the drop',
      href: '#col-erasound',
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
