// Keyed zh/en strings. In production, copy that comes from the Sheet "Text" tab overrides these keys.
// Strings marked // PROPOSED are not in the approved contract; wording is a suggestion for the planning session.
window.I18N={
zh:{
shop:"周边",cart:"购物袋",menu:"菜单",add:"加入购物袋",checkout:"结账",continue_pay:"继续付款",pickup_bar:"仅限校内取货 · [日期、时间、地点]",
sale_banner:"优惠 · 时光钥匙扣 RM 3.00(原价 RM 3.50)· 至 [日期]",
only_left:"仅剩 {n} 件",sold_out:"售罄",sale:"优惠",size:"尺码",size_guide:"尺码表",qty:"数量",
items:"{n} 件",empty_cart:"购物袋是空的",empty_cart_sub:"去看看周边吧。",
name:"姓名",whatsapp:"WhatsApp 号码",email:"电邮",slot:"取货时段",spaces_left:"剩 {n} 位",slot_cutoff:"截止 {t}",
consent:"我已阅读并同意",privacy:"隐私声明",consent_v:"(版本 {v})",
total:"合计",subtotal:"小计",find_order:"查找订单",find_order_sub:"输入电邮或 WhatsApp,我们会把订单链接发给你。",
find_sent:"如果有符合的订单,我们已发送链接。请查看电邮 / WhatsApp。", // PROPOSED
pay_title:"付款",pay_exact:"请转账准确金额",pay_ref:"付款参考(必填)",copy:"复制",copied:"已复制",
pay_noamt:"此二维码不含金额,请自行输入上面的金额,并把订单编号填在参考栏。",
pay_to:"收款人",save_qr:"保存二维码图片",bank_fallback:"无法扫码?手动转账",bank_help:"如何用银行 App 扫描",
pay_deadline:"请在 {t} 前付款,逾期订单将被释放。",upload_receipt:"上传付款截图",upload_later:"稍后上传",
uploading:"上传中…",upload_retry:"上传失败,重试",receipt_received:"已收到付款凭证,财务将核对。",
save_link:"请保存此页面链接,我们也已把链接发到你的电邮。",checking:"正在确认你的订单…",
o_awaiting_payment:"待付款",o_awaiting_verification:"待核对",o_paid:"已付款",o_ready_for_pickup:"可取货",
o_needs_new_slot:"需要新取货时段",o_collected:"已取货",o_expired:"已过期",o_cancelled:"已取消",o_refund_pending:"退款处理中",o_refunded:"已退款",
pickup_code:"取货码",show_code:"取货时请出示此码",cancel_order:"取消订单",request_cancel:"申请取消",reschedule:"更改时段",
late_receipt:"订单已过期,但我们收到了你的凭证,财务会人工核对。", // PROPOSED
cancel_requested:"已收到取消申请,等待处理。", // PROPOSED
refund_title:"退款与换货",refund_text:"改变主意或尺码不合,不接受退款或换货。商品有瑕疵或与描述不符,我们会处理。",
// errors
e_SHOP_CLOSED:"商店暂未开放。",e_SHOP_PAUSED:"商店暂停接单,请稍后再来。",e_PRICE_CHANGED:"价格有更新,请确认新金额后继续。",
e_UNAVAILABLE:"部分商品库存不足,请调整数量。",e_INVALID_INPUT:"请检查标红的栏位。",e_LIMIT_REACHED:"已达购买上限。",
e_SLOT_FULL:"该时段已满,请选择其他时段。",e_SLOT_INVALID:"该时段已不可选,请重新选择。",e_TOKEN_INVALID:"链接无效或不完整,请使用邮件里的完整链接。",
e_NOT_FOUND:"找不到订单,请检查链接。",e_FILE_REJECTED:"文件无法使用。请上传 JPG、PNG 或 PDF(不支持 HEIC)。",e_UPLOAD_LIMIT:"上传次数已达上限,请联系我们。",
e_BUSY:"系统繁忙,正在重试…",e_INTERNAL:"出了点问题,请稍后再试。",e_OFFLINE:"网络似乎断了,请检查网络后重试。",e_REQUEST_CONFLICT:"这笔请求已用于另一份订单,请刷新后重试。",
phone_bad:"请输入马来西亚手机号,如 012-345 6789。",required:"必填",consent_req:"请先同意隐私声明。",
retry:"重试",home:"首页",back:"返回"
},
en:{
shop:"Shop",cart:"Cart",menu:"Menu",add:"Add to cart",checkout:"Checkout",continue_pay:"Continue to payment",
pickup_bar:"Campus pickup only · [Day, time, place]",
sale_banner:"Sale · Keychain RM 3.00 (was RM 3.50) · until [date]",
only_left:"Only {n} left",sold_out:"Sold out",sale:"Sale",size:"Size",size_guide:"Size guide",qty:"Quantity",
items:"{n} items",empty_cart:"Your cart is empty",empty_cart_sub:"Have a look at the merch.",
name:"Name",whatsapp:"WhatsApp number",email:"Email",slot:"Pickup slot",spaces_left:"{n} spaces left",slot_cutoff:"Cut-off {t}",
consent:"I have read and agree to the",privacy:"Privacy notice",consent_v:"(version {v})",
total:"Total",subtotal:"Subtotal",find_order:"Find my order",find_order_sub:"Enter your email or WhatsApp and we'll send your order link.",
find_sent:"If a matching order exists, we've sent the link. Check your email / WhatsApp.",
pay_title:"Payment",pay_exact:"Transfer this exact amount",pay_ref:"Payment reference (required)",copy:"Copy",copied:"Copied",
pay_noamt:"This QR does not include the amount. Type the amount above yourself and put the order ID in the reference field.",
pay_to:"Pay to",save_qr:"Save QR image",bank_fallback:"Can't scan? Transfer manually",bank_help:"How to scan in your banking app",
pay_deadline:"Pay before {t} or the order is released.",upload_receipt:"Upload payment receipt",upload_later:"Upload later",
uploading:"Uploading…",upload_retry:"Upload failed. Retry",receipt_received:"Receipt received. The treasurer will check it.",
save_link:"Save this page's link. We've also emailed it to you.",checking:"Checking your order…",
o_awaiting_payment:"Awaiting payment",o_awaiting_verification:"Awaiting verification",o_paid:"Paid",o_ready_for_pickup:"Ready for pickup",
o_needs_new_slot:"Needs a new pickup slot",o_collected:"Collected",o_expired:"Expired",o_cancelled:"Cancelled",o_refund_pending:"Refund pending",o_refunded:"Refunded",
pickup_code:"Pickup code",show_code:"Show this code at pickup",cancel_order:"Cancel order",request_cancel:"Request cancellation",reschedule:"Change slot",
late_receipt:"This order expired, but your receipt arrived. The treasurer will review it manually.",
cancel_requested:"Cancellation requested. Waiting for the club.",
refund_title:"Refunds and exchanges",refund_text:"No refunds or exchanges for change of mind or wrong size. Defective or wrongly described items will be remedied.",
e_SHOP_CLOSED:"The shop isn't open right now.",e_SHOP_PAUSED:"The shop has paused orders. Please check back soon.",e_PRICE_CHANGED:"A price changed. Please confirm the new total to continue.",
e_UNAVAILABLE:"Some items are no longer available in that quantity. Please adjust.",e_INVALID_INPUT:"Please check the highlighted fields.",e_LIMIT_REACHED:"You've reached the purchase limit.",
e_SLOT_FULL:"That slot is full. Please pick another.",e_SLOT_INVALID:"That slot is no longer available. Please choose again.",e_TOKEN_INVALID:"This link is invalid or incomplete. Use the full link from your email.",
e_NOT_FOUND:"We couldn't find that order. Check the link.",e_FILE_REJECTED:"That file can't be used. Upload a JPG, PNG or PDF (HEIC isn't supported).",e_UPLOAD_LIMIT:"Upload limit reached. Please contact us.",
e_BUSY:"The system is busy. Retrying…",e_INTERNAL:"Something went wrong. Please try again shortly.",e_OFFLINE:"You seem to be offline. Check your connection and retry.",e_REQUEST_CONFLICT:"This request was already used for a different order. Refresh and try again.",
phone_bad:"Enter a Malaysian mobile number, e.g. 012-345 6789.",required:"Required",consent_req:"Please agree to the privacy notice first.",
retry:"Retry",home:"Home",back:"Back"
}};
window.ERROR_CODES=["SHOP_CLOSED","SHOP_PAUSED","PRICE_CHANGED","REQUEST_CONFLICT","UNAVAILABLE","INVALID_INPUT","LIMIT_REACHED","SLOT_FULL","SLOT_INVALID","TOKEN_INVALID","NOT_FOUND","FILE_REJECTED","UPLOAD_LIMIT","BUSY","INTERNAL","OFFLINE"];
window.FIXTURE={
 prices_placeholder:true, // only 时光 prices come from Instagram; the rest are placeholders
 collections:[{id:"shiguang",zh:"时光",en:"Time"},{id:"gongming",zh:"共鸣",en:"Resonance"}],
 items:[
  {id:"sg-shirt",col:"shiguang",zh:"时光衣",en:"Shiguang tee",price:3000,sizes:{M:21,L:23,"2XL":4},desc:{zh:"纯棉 T 恤。[材质待定]",en:"Cotton tee. [Material TBC]"}},
  {id:"sg-tote",col:"shiguang",zh:"时光帆布袋",en:"Shiguang tote",price:1500,stock:97},
  {id:"sg-fan",col:"shiguang",zh:"时光扇子",en:"Shiguang fan",price:300,stock:57},
  {id:"sg-key",col:"shiguang",zh:"时光钥匙扣",en:"Shiguang keychain",price:300,compare:350,stock:18}, // compare = PROPOSED field, not in contract
  {id:"gm-shirt",col:"gongming",zh:"共鸣衣",en:"Gongming tee",price:3500,sizes:{S:5,M:1,L:1},desc:{zh:"[待定]",en:"[TBC]"}},
  {id:"gm-tote",col:"gongming",zh:"共鸣帆布袋",en:"Gongming tote",price:1500,stock:22},
  {id:"gm-pin",col:"gongming",zh:"共鸣别扣",en:"Gongming pin",price:500,stock:17}
 ],
 slots:[
  {id:"s1",label:"[Day 1] 12:00–14:00 · [Place]",left:12,cutoff:"[date] 18:00"},
  {id:"s2",label:"[Day 2] 17:00–19:00 · [Place]",left:2,cutoff:"[date] 18:00"},
  {id:"s3",label:"[Day 3] 12:00–14:00 · [Place]",left:0,cutoff:"[date] 18:00"}
 ],
 payment:{recipient:"[Treasurer name]",bank:"[Bank]",account:"[Account number]"},
 orders:{
  awaiting_payment:{id:"MSH-0042",total:4500,can:{upload:1,cancel:1}},
  awaiting_verification:{id:"MSH-0042",total:4500,can:{cancel:1}},
  paid:{id:"MSH-0042",total:4500,can:{request_cancel:1}},
  ready_for_pickup:{id:"MSH-0042",total:4500,code:"482910",can:{reschedule:1,request_cancel:1}},
  needs_new_slot:{id:"MSH-0042",total:4500,can:{reschedule:1,request_cancel:1}},
  collected:{id:"MSH-0042",total:4500,can:{}},
  expired:{id:"MSH-0042",total:4500,can:{upload:1}},
  cancelled:{id:"MSH-0042",total:4500,can:{}},
  refund_pending:{id:"MSH-0042",total:4500,can:{}},
  refunded:{id:"MSH-0042",total:4500,can:{}}
 },
 lines:[{n:"时光衣 / Shiguang tee (M)",q:1,s:3000},{n:"时光帆布袋 / Shiguang tote",q:1,s:1500}]
};
