(function (root) {
  'use strict';

  var ERROR_CODES = [
    'SHOP_CLOSED',
    'SHOP_PAUSED',
    'PRICE_CHANGED',
    'REQUEST_CONFLICT',
    'UNAVAILABLE',
    'INVALID_INPUT',
    'INVALID_STATE',
    'LIMIT_REACHED',
    'SLOT_FULL',
    'SLOT_INVALID',
    'TOKEN_INVALID',
    'FILE_REJECTED',
    'UPLOAD_LIMIT',
    'BUSY',
    'INTERNAL',
    'OFFLINE'
  ];

  var I18N = {
    zh: {
      brand: '敦大心语轩音乐坊',
      shop: '周边',
      cart: '购物袋',
      menu: '菜单',
      close: '关闭',
      add: '加入购物袋',
      select_size: '请选择尺码',
      shop_closed_btn: '暂不开放',
      shop_paused_btn: '暂停接单',
      checkout: '结账',
      continue_pay: '继续付款',
      pickup_bar: '仅限校内自取 · 请在结账时选择时段',
      only_left: '仅剩 {n} 件',
      sold_out: '售罄',
      size: '尺码',
      size_guide: '尺码表',
      size_col: '尺码',
      chest_col: '胸围 (cm)',
      length_col: '衣长 (cm)',
      notes_col: '备注',
      materials: '材质',
      qty: '数量',
      items: '{n} 件',
      empty_cart: '购物袋是空的',
      empty_cart_sub: '去看看周边吧。',
      stock_dropped: '部分商品库存已更新，请确认数量。',
      name: '姓名',
      whatsapp: 'WhatsApp 号码',
      email: '电邮',
      slot: '取货时段',
      spaces_left: '剩 {n} 位',
      slot_cutoff: '截止 {t}',
      consent: '我已阅读并同意',
      privacy: '隐私声明',
      refund_policy: '退款与换货政策',
      policy_faq_prompt: '有疑问？',
      policy_faq_link: '查看常见问题',
      faq_title: '常见问题',
      faq_subtitle: '关于付款、校内自取与订单查询的常见问题。',
      faq_still_questions: '还有疑问？',
      faq_q_payment: '如何付款？',
      faq_a_payment: '下单后页面会显示 DuitNow QR 及手动转账资料。请转账准确金额，并务必在付款参考栏（Reference）填写您的订单编号，完成后上传 JPG、PNG 或 PDF 付款凭证（不支持 HEIC）。',
      faq_q_hold: '下单后库存会保留多久？',
      faq_a_hold: '下单后系统会为您预留商品 48 小时。请在截止时间前完成转账并上传凭证，逾期未付款的订单将自动过期并释放库存。',
      faq_q_pickup: '如何校内自取？需要出示什么？',
      faq_a_pickup: '本店仅限 UTHM 校内自取，请在结账时选择方便的时间与地点。待财政核实付款、订单状态更新为“可取货”后，按预约时段到场并出示订单页上的 6 位取货码即可领取。',
      faq_q_lost_link: '如何更改取货时段，或找回遗失的订单链接？',
      faq_a_lost_link: '在预约时段截止前，您可直接在订单页点击“更改时段”。若遗失了订单链接，请前往“查找订单”页面输入下单时使用的电邮或马来西亚 WhatsApp 号码，系统会将订单链接重新发至您的电邮。',
      contact_title: '联系我们',
      contact_fallback: '对订单、付款核对或校内自取有疑问？欢迎联系敦大心语轩音乐坊理事会，我们会尽快回复。',
      contact_lost_link: '找不到订单链接？前往查找订单',
      contact_social_note: '也可通过社团官方 Instagram 私信，或联系校内理事 WhatsApp 咨询取货事宜。',
      social_nav_label: '社交媒体与联系方式',
      social_email_label: '发送电邮至 {email}',
      ft_about_heading: '关于敦大心语轩音乐坊',
      ft_help_heading: '帮助',
      ft_orders_heading: '订单',
      ft_pickup_payment: '仅限校内自取 · DuitNow QR · 48h',
      consent_v: '(版本 {v})',
      total: '合计',
      server_quote_note: '结账金额以服务器实时计算为准。',
      confirm_new_quote: '确认新金额并继续',
      find_order: '查找订单',
      find_order_sub: '输入下单时填写的电邮或马来西亚 WhatsApp 号码，若找到符合的订单，我们会把链接发到您的电邮。',
      find_sent: '若找到符合的订单，我们已将订单链接发送至您下单时填写的电邮。',
      recent_orders_title: '本设备最近订单',
      recent_orders_sub: '以下订单记录仅保存在本设备浏览器中，可一键返回查看。',
      recent_open_order: '查看订单',
      recent_pay_now: '前往付款',
      pay_title: '付款',
      pay_exact: '请转账准确金额',
      pay_ref: '付款参考（必填）',
      copy: '复制',
      copied: '已复制',
      pay_noamt: '此二维码不含金额，请自行输入上面的准确金额，并把订单编号填在参考栏。',
      pay_to: '收款人',
      save_qr: '保存二维码图片',
      qr_unavailable: '暂无二维码，请使用下方手动转账资料。',
      bank_fallback: '无法扫码？手动转账',
      bank_help: '如何用银行 App 扫描',
      bank_help_default: '打开马来西亚银行 App（如 MAE / CIMB / Public Bank），选择 Scan / DuitNow QR，导入或扫描上方二维码，再输入准确金额与订单编号。',
      pay_deadline: '请在 {t} 前付款，逾期订单将被释放。',
      upload_receipt: '上传付款凭证',
      upload_later: '稍后上传（前往订单页）',
      view_order_now: '查看订单状态',
      replace_receipt: '重新上传付款凭证',
      compressing_image: '正在压缩图片…',
      uploading_receipt: '正在上传凭证，请稍候…',
      upload_retry: '上传失败，重试',
      receipt_received: '已收到付款凭证，财政将核对。',
      receipt_submitted_redirect: '付款凭证已提交！正在跳转至订单页…',
      order_receipt_received_banner: '已收到付款凭证 — 等待财政核实',
      upload_formats: '支持 JPG、PNG 或 PDF（不支持 HEIC）。',
      save_link: '请保存此页面链接，我们也已把链接发到您的电邮。',
      checking: '正在确认您的订单…',
      retry_check: '重试确认订单',
      o_awaiting_payment: '待付款',
      o_awaiting_verification: '待核对',
      o_paid: '已付款',
      o_ready_for_pickup: '可取货',
      o_needs_new_slot: '需要新取货时段',
      o_collected: '已取货',
      o_expired: '已过期',
      o_cancelled: '已取消',
      o_refund_pending: '退款处理中',
      o_refunded: '已退款',
      pickup_code: '取货码',
      show_code: '取货时请出示此码',
      pickup_code_subtle_note: '仅在付款确认且订单处于可取货状态后，方可凭此取货码领取商品。',
      pickup_code_paid_note: '付款已确认。请先选择新的取货时段，待状态更新为“可取货”后再凭此码领取。',
      needs_new_slot_banner: '您原预约的取货时段已变更或不再开放，请点击下方“更改时段”重新选择校内自取时段。',
      cancel_order: '取消订单',
      request_cancel: '申请取消',
      reschedule: '更改时段',
      confirm_reschedule: '确认更改时段',
      cancel_confirm_title: '确定取消此订单？',
      cancel_confirm_body: '确定取消此订单？系统将立即释放已预留的商品库存。',
      req_cancel_confirm_title: '申请取消订单？',
      req_cancel_confirm_body: '申请取消订单？此订单将标记为待财政审核，不会立即取消。',
      confirm_btn: '确认',
      late_receipt: '订单已过期，但我们收到了您的凭证，财政会人工核对。',
      cancel_requested: '已收到取消申请，等待财政处理。',
      refund_pending_copy: '退款处理中（{amount}）。理事会将人工办理退款并通过电邮通知。',
      refunded_copy: '退款已完成。如有疑问，请查看电邮或联系理事会。',
      refund_title: '退款与换货',
      refund_text: '改变主意或尺码不合，不接受退款或换货。商品有瑕疵或与描述不符，我们会处理。',
      privacy_title: '隐私声明',
      carousel_pause: '暂停轮播',
      carousel_play: '继续轮播',
      carousel_slide: '第 {n} 张',
      carousel_prev: '上一张',
      carousel_next: '下一张',
      not_found_title: '找不到页面',
      not_found_body: '您访问的页面不存在或链接有误。',
      no_slots: '目前暂无可预约的取货时段，请联系理事会。',
      no_items: '目前暂无可购买的商品。',
      e_SHOP_CLOSED: '商店暂未开放。',
      e_SHOP_PAUSED: '商店暂停接单，请稍后再来。',
      shop_closed_notice: '商店目前已关闭。现有订单仍可通过您的订单链接查看。',
      shop_paused_notice: '商店暂时暂停接单。现有订单仍可通过您的订单链接查看。',
      e_PRICE_CHANGED: '价格有更新，请确认新金额后继续。',
      e_UNAVAILABLE: '部分商品库存不足，请调整数量。',
      e_INVALID_INPUT: '请检查标红的栏位。',
      e_INVALID_STATE: '当前订单状态无法执行此操作，请刷新页面查看最新状态。',
      e_LIMIT_REACHED: '已达购买或未结订单上限，请调整数量或联系理事会。',
      e_SLOT_FULL: '该时段已满，请选择其他时段。',
      e_SLOT_INVALID: '该时段已不可选，请重新选择。',
      e_TOKEN_INVALID: '链接无效、已过期或不完整，请使用电邮里的完整链接或前往“查找订单”。',
      e_FILE_REJECTED: '文件无法使用。请上传 JPG、PNG 或 PDF（不支持 HEIC）。',
      e_FILE_TOO_LARGE: '文件过大（上限 2.5 MB），请上传较小的 JPG、PNG 或 PDF。',
      e_UPLOAD_LIMIT: '上传次数已达上限，请联系理事会。',
      e_BUSY: '系统繁忙，正在重试…',
      e_INTERNAL: '出了点问题，请稍后再试。',
      e_OFFLINE: '网络似乎断了，请检查网络后重试。',
      e_REQUEST_CONFLICT: '这笔请求已用于另一份订单，请刷新后重试。',
      phone_bad: '请输入有效的马来西亚手机号（如 012-345 6789）；海外号码请联系理事会。',
      required: '必填',
      email_bad: '请输入有效的电邮地址。',
      consent_req: '请先同意隐私声明。',
      home: '返回商店',
      back: '返回',
      browse_merch: '浏览周边',
      qty_dec: '减少数量',
      qty_inc: '增加数量',
      steps_label: '下单进度',
      step_details: '填写资料',
      step_pay: '付款',
      step_order: '订单',
      pay_step1_title: '1. 扫码转账准确金额',
      pay_step2_title: '2. 上传付款凭证',
      switch_lang: '切换为英文 (EN)',
      price_from: '{p} 起',
      gallery_image: '第 {n} 张商品图',
      carousel_role: '轮播',
      hero_carousel_label: '精选周边轮播',
      cart_with_count: '购物袋（{n} 件）',
      duitnow_qr_alt: 'DuitNow 收款二维码',
      social_open_new_tab: '{name}（在新标签页打开）',
      copy_amount: '复制准确金额',
      copy_ref: '复制付款参考',
      copy_bank: '复制银行转账资料',
      remove_item_named: '移除 {item}',
      qty_dec_named: '减少 {item} 数量',
      qty_inc_named: '增加 {item} 数量',
      find_contact_label: '电邮或 WhatsApp 号码',
      current_slot: '当前时段',
      bundles_heading: '超值组合套装',
      bundle_badge: '组合',
      bundle_save: '省 {amount}',
      bundle_add: '加入组合',
      bundle_select_all: '请选齐所有尺码',
      bundle_includes: '套装包含',
      bundle_retail_was: '原价 {amount}',
      bundle_upsell_title: '升级组合省 {amount}',
      bundle_upsell_cta: '查看组合',
      bundle_option_sold_out: '已无余量'
    },
    en: {
      brand: 'CSV Music',
      shop: 'Shop',
      cart: 'Cart',
      menu: 'Menu',
      close: 'Close',
      add: 'Add to cart',
      select_size: 'Select a size',
      shop_closed_btn: 'Shop closed',
      shop_paused_btn: 'Shop paused',
      checkout: 'Checkout',
      continue_pay: 'Continue to payment',
      pickup_bar: 'Campus pickup only · Choose your slot at checkout',
      only_left: 'Only {n} left',
      sold_out: 'Sold out',
      size: 'Size',
      size_guide: 'Size guide',
      size_col: 'Size',
      chest_col: 'Chest (cm)',
      length_col: 'Length (cm)',
      notes_col: 'Notes',
      materials: 'Materials',
      qty: 'Quantity',
      items: '{n} items',
      empty_cart: 'Your cart is empty',
      empty_cart_sub: 'Have a look at the merch.',
      stock_dropped: 'Stock changed for some items. Please review your quantities.',
      name: 'Name',
      whatsapp: 'WhatsApp number',
      email: 'Email',
      slot: 'Pickup slot',
      spaces_left: '{n} spaces left',
      slot_cutoff: 'Cut-off {t}',
      consent: 'I have read and agree to the',
      privacy: 'Privacy notice',
      refund_policy: 'Refund policy',
      policy_faq_prompt: 'Have questions?',
      policy_faq_link: 'View FAQ',
      faq_title: 'FAQ',
      faq_subtitle: 'Quick answers on payment, campus pickup, and orders.',
      faq_still_questions: 'Still have questions?',
      faq_q_payment: 'How do I pay for my order?',
      faq_a_payment: 'After checkout, you will see our DuitNow QR and manual transfer details. Transfer the exact amount shown, put your Order ID in the payment reference field, and upload your receipt as JPG, PNG, or PDF (HEIC is not supported).',
      faq_q_hold: 'How long is my order held?',
      faq_a_hold: 'Your items are reserved for 48 hours after checkout. Please complete payment and upload your receipt before the deadline shown on your order page, or the order will expire and stock will be released.',
      faq_q_pickup: 'How does campus pickup work?',
      faq_a_pickup: 'All orders are campus pickup only at UTHM. Choose your pickup slot at checkout; once the treasurer confirms payment and your status becomes "Ready for pickup", show your 6-digit pickup code at the pickup point.',
      faq_q_lost_link: 'Can I reschedule pickup, or what if I lost my order link?',
      faq_a_lost_link: 'Before the slot cut-off, you can change your pickup slot directly on your order page. If you lost your order link, open "Find my order" and enter your checkout email or Malaysian WhatsApp number to have your link emailed again.',
      contact_title: 'Contact Us',
      contact_fallback: 'Questions about an order, payment verification, or campus pickup? Reach out to the CSV Music Club committee and we will get back to you.',
      contact_lost_link: 'Lost your order link? Find my order',
      contact_social_note: 'You can also DM us on Instagram or reach our committee on WhatsApp for urgent pickup questions.',
      social_nav_label: 'Social media and contact links',
      social_email_label: 'Email {email}',
      ft_about_heading: 'About CSV Music Club',
      ft_help_heading: 'Help',
      ft_orders_heading: 'Orders',
      ft_pickup_payment: 'Campus pickup only · DuitNow QR · 48h',
      consent_v: '(version {v})',
      total: 'Total',
      server_quote_note: 'Final total is computed by the server at checkout.',
      confirm_new_quote: 'Confirm new total and continue',
      find_order: 'Find my order',
      find_order_sub: "Enter the email or Malaysian WhatsApp number used on your order. If a matching order exists, we'll email your order link.",
      find_sent: "If a matching order exists, we've sent the link to the email address on your order.",
      recent_orders_title: 'Recent Orders on This Device',
      recent_orders_sub: 'Saved only in this browser for quick access.',
      recent_open_order: 'View order',
      recent_pay_now: 'Go to payment',
      pay_title: 'Payment',
      pay_exact: 'Transfer this exact amount',
      pay_ref: 'Payment reference (required)',
      copy: 'Copy',
      copied: 'Copied',
      pay_noamt: 'This QR does not include the amount. Type the exact amount above yourself and put the order ID in the reference field.',
      pay_to: 'Pay to',
      save_qr: 'Save QR image',
      qr_unavailable: 'QR image unavailable. Use the manual transfer details below.',
      bank_fallback: "Can't scan? Transfer manually",
      bank_help: 'How to scan in your banking app',
      bank_help_default: 'Open your Malaysian banking app (e.g. MAE / CIMB / Public Bank), choose Scan / DuitNow QR, import or scan the QR above, and enter the exact amount and order ID reference.',
      pay_deadline: 'Pay before {t} or the order is released.',
      upload_receipt: 'Upload payment receipt',
      upload_later: 'Upload later (go to order page)',
      view_order_now: 'View order now',
      replace_receipt: 'Replace receipt',
      compressing_image: 'Compressing image…',
      uploading_receipt: 'Uploading receipt…',
      upload_retry: 'Upload failed. Retry',
      receipt_received: 'Receipt received. The treasurer will check it.',
      receipt_submitted_redirect: 'Receipt submitted! Taking you to your order…',
      order_receipt_received_banner: 'Receipt received — awaiting treasurer verification',
      upload_formats: 'JPG, PNG, or PDF only (HEIC is not supported).',
      save_link: "Save this page's link. We've also emailed it to you.",
      checking: 'Checking your order…',
      retry_check: 'Retry checking order',
      o_awaiting_payment: 'Awaiting payment',
      o_awaiting_verification: 'Awaiting verification',
      o_paid: 'Paid',
      o_ready_for_pickup: 'Ready for pickup',
      o_needs_new_slot: 'Needs a new pickup slot',
      o_collected: 'Collected',
      o_expired: 'Expired',
      o_cancelled: 'Cancelled',
      o_refund_pending: 'Refund pending',
      o_refunded: 'Refunded',
      pickup_code: 'Pickup code',
      show_code: 'Show this code at pickup',
      pickup_code_subtle_note: 'Pickup is available only once payment is confirmed and your order is ready for pickup.',
      pickup_code_paid_note: 'Payment is confirmed. Choose an open pickup slot first; once your status is Ready for pickup, show this code to collect.',
      needs_new_slot_banner: 'Your previous pickup slot is no longer available. Please tap "Change slot" below to choose a new campus pickup slot.',
      cancel_order: 'Cancel order',
      request_cancel: 'Request cancellation',
      reschedule: 'Change slot',
      confirm_reschedule: 'Confirm slot change',
      cancel_confirm_title: 'Cancel this order?',
      cancel_confirm_body: 'Cancel this order? Your reserved items will be released immediately.',
      req_cancel_confirm_title: 'Request cancellation?',
      req_cancel_confirm_body: 'Request cancellation? Your order will be flagged for the treasurer to review. It is not cancelled immediately.',
      confirm_btn: 'Confirm',
      late_receipt: 'This order expired, but your receipt arrived. The treasurer will review it manually.',
      cancel_requested: 'Cancellation requested. Waiting for the treasurer.',
      refund_pending_copy: 'Refund pending ({amount}). The committee will process your refund manually and notify you by email.',
      refunded_copy: 'Refund completed. Check your email or contact the committee if you have questions.',
      refund_title: 'Refunds and exchanges',
      refund_text: 'No refunds or exchanges for change of mind or wrong size. Defective or wrongly described items will be remedied.',
      privacy_title: 'Privacy notice',
      carousel_pause: 'Pause carousel',
      carousel_play: 'Resume carousel',
      carousel_slide: 'Slide {n}',
      carousel_prev: 'Previous slide',
      carousel_next: 'Next slide',
      not_found_title: 'Page not found',
      not_found_body: 'The page you requested could not be found.',
      no_slots: 'No pickup slots are currently open. Please contact the committee.',
      no_items: 'No items are currently available.',
      e_SHOP_CLOSED: "The shop isn't open right now.",
      e_SHOP_PAUSED: 'The shop has paused orders. Please check back soon.',
      shop_closed_notice: 'Shop is currently closed. Existing orders remain accessible via your order link.',
      shop_paused_notice: 'Shop is temporarily paused. Existing orders remain accessible via your order link.',
      e_PRICE_CHANGED: 'A price changed. Please confirm the new total to continue.',
      e_UNAVAILABLE: 'Some items are no longer available in that quantity. Please adjust.',
      e_INVALID_INPUT: 'Please check the highlighted fields.',
      e_INVALID_STATE: "This action isn't available for your order's current status. Refresh to view the latest status.",
      e_LIMIT_REACHED: 'Purchase or open-order limit reached. Adjust your quantities or contact the committee.',
      e_SLOT_FULL: 'That slot is full. Please pick another.',
      e_SLOT_INVALID: 'That slot is no longer available. Please choose again.',
      e_TOKEN_INVALID: 'This link is invalid or expired. Use the full link from your email or Find my order.',
      e_FILE_REJECTED: "That file can't be used. Upload a JPG, PNG or PDF (HEIC isn't supported).",
      e_FILE_TOO_LARGE: 'That file is too large (max 2.5 MB). Upload a smaller JPG, PNG, or PDF.',
      e_UPLOAD_LIMIT: 'Upload limit reached. Please contact the committee.',
      e_BUSY: 'The system is busy. Retrying…',
      e_INTERNAL: 'Something went wrong. Please try again shortly.',
      e_OFFLINE: 'You seem to be offline. Check your connection and retry.',
      e_REQUEST_CONFLICT: 'This request was already used for a different order. Refresh and try again.',
      phone_bad: 'Enter a valid Malaysian mobile number (e.g. 012-345 6789); international numbers are not supported.',
      required: 'Required',
      email_bad: 'Enter a valid email address.',
      consent_req: 'Please agree to the privacy notice first.',
      home: 'Back to shop',
      back: 'Back',
      browse_merch: 'Browse merch',
      qty_dec: 'Decrease quantity',
      qty_inc: 'Increase quantity',
      steps_label: 'Checkout progress',
      step_details: 'Details',
      step_pay: 'Pay',
      step_order: 'Order',
      pay_step1_title: '1. Transfer exact amount',
      pay_step2_title: '2. Upload receipt',
      switch_lang: 'Switch to Chinese (中文)',
      price_from: 'From {p}',
      gallery_image: 'Product image {n}',
      carousel_role: 'carousel',
      hero_carousel_label: 'Featured merch carousel',
      cart_with_count: 'Cart ({n} items)',
      duitnow_qr_alt: 'DuitNow QR code',
      social_open_new_tab: '{name} (opens in new tab)',
      copy_amount: 'Copy exact amount',
      copy_ref: 'Copy payment reference',
      copy_bank: 'Copy bank transfer details',
      remove_item_named: 'Remove {item}',
      qty_dec_named: 'Decrease quantity of {item}',
      qty_inc_named: 'Increase quantity of {item}',
      find_contact_label: 'Email or WhatsApp number',
      current_slot: 'Current slot',
      bundles_heading: 'Bundle Deals',
      bundle_badge: 'Bundle',
      bundle_save: 'Save {amount}',
      bundle_add: 'Add bundle',
      bundle_select_all: 'Choose all options',
      bundle_includes: 'Includes',
      bundle_retail_was: 'Worth {amount}',
      bundle_upsell_title: 'Upgrade to a bundle & save {amount}',
      bundle_upsell_cta: 'View bundle',
      bundle_option_sold_out: 'Out of stock'
    }
  };

  function interpolate(template, vars) {
    var s = String(template || '');
    if (!vars) return s;
    var keys = Object.keys(vars);
    for (var i = 0; i < keys.length; i++) {
      s = s.split('{' + keys[i] + '}').join(String(vars[keys[i]]));
    }
    return s;
  }

  function t(lang, key, vars, sheetText) {
    var l = lang === 'en' ? 'en' : 'zh';
    if (sheetText && sheetText[key] && typeof sheetText[key][l] === 'string' && sheetText[key][l].trim()) {
      return interpolate(sheetText[key][l], vars);
    }
    var dict = I18N[l] || I18N.en;
    var raw = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : (I18N.en[key] || key);
    return interpolate(raw, vars);
  }

  function formatRM(sen) {
    var n = Number(sen);
    if (!Number.isFinite(n)) n = 0;
    return 'RM ' + (n / 100).toFixed(2);
  }

  var klDateFmt = null;
  var klTimeFmt = null;
  var klEnDateTimeFmt = null;

  function getKlDateFmt() {
    if (!klDateFmt) {
      klDateFmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kuala_Lumpur',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      });
    }
    return klDateFmt;
  }

  function getKlTimeFmt() {
    if (!klTimeFmt) {
      klTimeFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kuala_Lumpur',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
    }
    return klTimeFmt;
  }

  function getKlEnDateTimeFmt() {
    if (!klEnDateTimeFmt) {
      klEnDateTimeFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kuala_Lumpur',
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
    }
    return klEnDateTimeFmt;
  }

  function formatKLTime(iso, lang) {
    if (!iso) return '';
    var ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return String(iso);
    var dt = new Date(ms);
    if (lang === 'zh') {
      try {
        return getKlDateFmt().format(dt) + ' ' + getKlTimeFmt().format(dt) + ' MYT';
      } catch (_) {
        return new Date(ms + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') + ' MYT';
      }
    }
    try {
      return getKlEnDateTimeFmt().format(dt) + ' MYT';
    } catch (_) {
      return new Date(ms + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') + ' MYT';
    }
  }

  function formatSlotDatePart(raw) {
    var s = String(raw || '').trim();
    if (!s || /^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
      var ms = Date.parse(s);
      if (Number.isFinite(ms)) {
        try {
          return getKlDateFmt().format(new Date(ms));
        } catch (_) {
          return new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
        }
      }
    }
    return s;
  }

  function formatSlotTimePart(raw) {
    var s = String(raw || '').trim();
    if (!s || /^\d{2}:\d{2}(:\d{2})?$/.test(s)) return s.slice(0, 5);
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
      var ms = Date.parse(s);
      if (Number.isFinite(ms)) {
        try {
          return getKlTimeFmt().format(new Date(ms));
        } catch (_) {
          return new Date(ms + 8 * 3600000).toISOString().slice(11, 16);
        }
      }
    }
    return s;
  }

  function formatSlotLabel(slot) {
    if (!slot) return '';
    var d = formatSlotDatePart(slot.date);
    var st = formatSlotTimePart(slot.start);
    var en = formatSlotTimePart(slot.end);
    var timeRange = (st && en) ? (st + '–' + en) : (st || en);
    var head = [d, timeRange].filter(Boolean).join(' ');
    return slot.location ? (head ? head + ' · ' + slot.location : String(slot.location)) : head;
  }

  function isValidMalaysiaWhatsApp(raw) {
    if (typeof raw !== 'string') return false;
    var compact = raw.trim().replace(/[\s\-()]/g, '');
    return /^(?:\+?60|0)1(?:1\d{8}|[02-9]\d{7})$/.test(compact);
  }

  var api = {
    ERROR_CODES: ERROR_CODES,
    I18N: I18N,
    t: t,
    formatRM: formatRM,
    formatKLTime: formatKLTime,
    formatSlotLabel: formatSlotLabel,
    isValidMalaysiaWhatsApp: isValidMalaysiaWhatsApp
  };

  if (typeof root !== 'undefined') {
    root.CSVStore = root.CSVStore || {};
    root.CSVStore.I18n = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
