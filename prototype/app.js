// Plain-JS clickable prototype. Fixtures only: no network. Route = location.hash.
// Prototype routes: #/shop #/checkout #/pay #/order/<state> #/find #/policy #/states  (production uses real paths + #o=&t= fragment)
const F=FIXTURE,$=s=>document.querySelector(s);
let lang=localStorage.getItem?.("lang")||"zh",cart=[{id:"sg-shirt",size:"M",q:1},{id:"sg-tote",q:1}],sheet=null,toast=null,form={},errs={},up={st:"idle",p:0};
const t=(k,v={})=>{let s=(I18N[lang][k]??I18N.en[k]??k);for(const x in v)s=s.replace("{"+x+"}",v[x]);return s};
const rm=s=>"RM "+(s/100).toFixed(2);
const item=id=>F.items.find(i=>i.id===id);
const nm=i=>lang==="zh"?i.zh:i.en;
const stock=(i,sz)=>sz?i.sizes[sz]:i.stock;
const total=()=>cart.reduce((a,l)=>a+item(l.id).price*l.q,0);
const count=()=>cart.reduce((a,l)=>a+l.q,0);
const ic={menu:'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
 bag:'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8a3 3 0 016 0"/></svg>',
 note:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>'};
const route=()=>(location.hash.replace(/^#\/?/,"")||"shop").split("/");
const go=h=>{location.hash="#/"+h};
function header(){return `<header class="hdr"><div class="wrap"><a class="brand" href="#/shop"><span class="logo">${ic.note}</span>CSV Music</a>
<div class="row" style="gap:2px"><a class="ib" href="#/find" style="text-decoration:none;font-size:12px;white-space:nowrap;padding:0 6px">${t("find_order")}</a>
<button class="ib" data-a="lang" aria-label="Language">中/EN</button>
<button class="ib" data-a="cart" aria-label="${t("cart")}">${ic.bag}${count()?`<span class="badge">${count()}</span>`:""}</button>
<a class="ib" href="#/states" aria-label="${t("menu")}">${ic.menu}</a></div></div></header>`}
function footer(){return `<footer class="ft"><div class="wrap"><div class="row"><span class="logo" style="background:var(--bg);color:var(--ink)">${ic.note}</span><b style="font:600 18px var(--font-head)">CSV Music</b></div>
<div class="m" style="margin-top:14px">CONTACT 联系</div><div>WhatsApp · [+60 number]<br>Email · [shared club email]<br>Instagram · @csvmusicuthm</div>
<div style="border:1px solid var(--ink-border);border-radius:14px;padding:12px 14px;margin:16px 0">${t("pickup_bar")}<div class="m">DuitNow · 48h</div></div>
<a href="#/policy">Refund 退换</a><a href="#/policy">Privacy 隐私</a><a href="#/find">${t("find_order")}</a>
<div class="m" style="border-top:1px solid var(--ink-border);padding-top:12px;margin-top:8px">© [Year] UTHM CSV Music Club · [Official-site wording: confirm with advisor]</div></div></footer>`}
function tile(i){const out=i.sizes?Object.values(i.sizes).every(n=>!n):!i.stock;const low=i.sizes?Object.entries(i.sizes).filter(([,n])=>n>0&&n<=5).sort((a,b)=>a[1]-b[1])[0]:(i.stock<=5&&i.stock>0?[0,i.stock]:null);
 const tag=out?`<span class="tag sold">${t("sold_out")}</span>`:i.compare?`<span class="tag">${t("sale")}</span>`:low?`<span class="tag low">${t("only_left",{n:low[1]})}${i.sizes?" · "+low[0]:""}</span>`:"";
 return `<button class="tile" data-a="open" data-id="${i.id}"><div class="art">${tag}${i.zh[0]}</div><div class="pname">${nm(i)}</div><div class="price">${rm(i.price)}${i.compare?`<s>${rm(i.compare)}</s>`:""}</div></button>`}
function shop(){const room=(c,cls)=>`<section class="room ${cls}" id="${c.id}"><div class="wrap"><div class="banner">${lang==="zh"?c.zh:c.en}</div><div class="grid">${F.items.filter(i=>i.col===c.id).map(tile).join("")}</div></div></section>`;
 return `${header()}<div class="pickupbar">${t("pickup_bar")}</div><div class="sale">${t("sale_banner")}</div>
<div class="wrap"><div class="car">${F.items.slice(0,4).map((i,k)=>`<a class="slide" href="#/shop" data-a="open" data-id="${i.id}" style="background:${["#1F4D36","#E26A1B","#1D6E8C","#1C1C1E"][k]}"><b style="font:600 26px var(--font-head)">${nm(i)}</b><span>${rm(i.price)}</span></a>`).join("")}</div><div class="dots"><i></i><i></i><i></i><i></i></div></div>
${room(F.collections[0],"sg")}${room(F.collections[1],"gm")}${count()?`<div class="cartbar"><div class="wrap row between"><b>${t("items",{n:count()})} · ${rm(total())}</b><button class="btn" data-a="cart">${t("cart")}</button></div></div>`:""}${footer()}`}
function productSheet(i){const sz=sheet.size,q=sheet.q||1,max=stock(i,sz)??Infinity;
 return `<div class="scrim" data-a="close"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>
<div class="art" style="aspect-ratio:16/10;background:var(--shiguang-tile);border:1px solid var(--shiguang-border);color:#D9772A">${i.zh[0]}</div>
<h2 style="margin-top:12px">${nm(i)}</h2><div><b>${rm(i.price)}</b>${i.compare?` <s class="muted">${rm(i.compare)}</s>`:""}</div>
<p class="muted">${i.desc?i.desc[lang]:"[Description]"}</p>
${i.sizes?`<div class="row between"><b>${t("size")}</b><a href="#/shop" class="small">${t("size_guide")}</a></div><div class="sizes" style="margin:8px 0 14px">${Object.entries(i.sizes).map(([s,n])=>`<button class="size" data-a="size" data-s="${s}" aria-pressed="${sz===s}" ${n?"":"disabled"}>${s}${n>0&&n<=5?`<br><span class="small">${t("only_left",{n})}</span>`:""}</button>`).join("")}</div>`:""}
<div class="row between" style="margin:12px 0"><b>${t("qty")}</b><div class="step"><button data-a="q" data-d="-1" aria-label="-">−</button><b>${q}</b><button data-a="q" data-d="1" aria-label="+">+</button></div></div>
${sheet.msg?`<div class="notice warn" style="margin-bottom:10px">${sheet.msg}</div>`:""}
<button class="btn block" data-a="addcart" ${i.sizes&&!sz?"disabled":""}>${t("add")} · ${rm(i.price*q)}</button></div>`}
function cartSheet(){return `<div class="scrim" data-a="close"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div><h2>${t("cart")}</h2>
${cart.length?`<div class="stack" style="margin:12px 0">${cart.map((l,k)=>{const i=item(l.id);return `<div class="card row between"><div><b>${nm(i)}${l.size?" ("+l.size+")":""}</b><div class="muted small">${rm(i.price)} × ${l.q}</div></div><div class="row"><b>${rm(i.price*l.q)}</b><button class="copy" data-a="rm" data-k="${k}" aria-label="remove">✕</button></div></div>`}).join("")}</div>
<div class="row between" style="margin-bottom:12px"><b>${t("total")}</b><b class="amount" style="font-size:28px">${rm(total())}</b></div><div class="muted small" style="margin-bottom:12px">${t("pickup_bar")}</div>
<button class="btn block" data-a="tocheckout">${t("checkout")}</button>`:`<p class="muted">${t("empty_cart")}. ${t("empty_cart_sub")}</p>`}</div>`}
function checkout(){const f=form,e=errs;
 return `${header()}<main class="wrap stack" style="max-width:560px;padding-top:24px"><div class="muted small">1 / 3</div><h1>${t("checkout")}</h1>
${e._top?`<div class="notice err" role="alert">${e._top}</div>`:""}
<div><label class="f" for="n">${t("name")}</label><input id="n" type="text" data-f="name" value="${f.name||""}" class="${e.name?"bad":""}">${e.name?`<div class="err">${e.name}</div>`:""}</div>
<div><label class="f" for="w">${t("whatsapp")}</label><input id="w" type="tel" inputmode="tel" placeholder="012-345 6789" data-f="wa" value="${f.wa||""}" class="${e.wa?"bad":""}">${e.wa?`<div class="err">${e.wa}</div>`:""}</div>
<div><label class="f" for="m">${t("email")}</label><input id="m" type="email" data-f="email" value="${f.email||""}" class="${e.email?"bad":""}">${e.email?`<div class="err">${e.email}</div>`:""}</div>
<div><label class="f">${t("slot")}</label><div class="stack" style="gap:8px">${F.slots.map(s=>`<button class="slot" data-a="slot" data-id="${s.id}" aria-pressed="${f.slot===s.id}" ${s.left?"":"disabled"}><span style="flex:1"><b>${s.label}</b><br><span class="small muted">${s.left?t("spaces_left",{n:s.left}):t("e_SLOT_FULL")} · ${t("slot_cutoff",{t:s.cutoff})}</span></span></button>`).join("")}</div>${e.slot?`<div class="err">${e.slot}</div>`:""}</div>
<div class="card">${F.lines.map(l=>`<div class="row between"><span>${l.n} × ${l.q}</span><span>${rm(l.s)}</span></div>`).join("")}<div class="row between" style="border-top:1px solid var(--border);margin-top:8px;padding-top:8px"><b>${t("total")}</b><b>${rm(total()||4500)}</b></div><div class="small muted">Server quote (v4: server recomputes the price)</div></div>
<label class="row" style="min-height:44px"><input type="checkbox" data-f="consent" ${f.consent?"checked":""} style="width:22px;height:22px"> <span>${t("consent")} <a href="#/policy">${t("privacy")}</a> ${t("consent_v",{v:"[v]"})}</span></label>${e.consent?`<div class="err">${e.consent}</div>`:""}
<button class="btn block" data-a="submit">${t("continue_pay")}</button></main>${footer()}`}
function pay(){const o=F.orders.awaiting_payment,p=F.payment;
 return `${header()}<main class="wrap stack" style="max-width:560px;padding-top:24px"><div class="muted small">2 / 3</div><h1>${t("pay_title")}</h1>
<div class="card stack"><div class="muted">${t("pay_exact")}</div><div class="row between"><div class="amount">${rm(o.total)}</div><button class="copy" data-a="copy" data-v="${(o.total/100).toFixed(2)}">${t("copy")}</button></div>
<div class="muted">${t("pay_ref")}</div><div class="row between"><b class="mono" style="font-size:22px">${o.id}</b><button class="copy" data-a="copy" data-v="${o.id}">${t("copy")}</button></div></div>
<div class="card stack" style="text-align:center"><div class="qr">[DuitNow QR image]</div><div class="notice info" style="text-align:left">${t("pay_noamt")}</div><div><span class="muted">${t("pay_to")}</span> <b>${p.recipient}</b></div><button class="btn alt" data-a="saveqr">${t("save_qr")}</button></div>
<details><summary>${t("bank_fallback")}</summary><div style="padding-bottom:14px">${p.bank}<br><span class="mono">${p.account}</span> <button class="copy" data-a="copy" data-v="${p.account}">${t("copy")}</button></div></details>
<details><summary>${t("bank_help")}</summary><div style="padding-bottom:14px" class="muted">[Text key payment_help_banking_apps comes from the Sheet]</div></details>
<div class="notice warn">${t("pay_deadline",{t:"[expires_at, KL time]"})}</div>
<div class="card stack"><b>${t("upload_receipt")}</b>${up.st==="idle"?`<button class="btn block" data-a="upload">${t("upload_receipt")}</button><div class="small muted">JPG / PNG / PDF</div>`:""}
${up.st==="busy"?`<div class="progress"><i style="width:${up.p}%"></i></div><div class="small">${t("uploading")} ${up.p}%</div>`:""}
${up.st==="fail"?`<div class="notice err">${t("e_FILE_REJECTED")}</div><button class="btn block" data-a="upload">${t("upload_retry")}</button>`:""}
${up.st==="done"?`<div class="notice ok">${t("receipt_received")}</div>`:""}
<a href="#/order/awaiting_payment" class="small">${t("upload_later")}</a></div>
<div class="notice info">${t("save_link")}</div></main>${footer()}`}
function order(state){const o=F.orders[state]||F.orders.awaiting_payment,c=o.can;
 const flags=(state==="expired"?`<div class="notice warn">${t("late_receipt")}</div>`:"")+(state==="paid"&&location.search.includes("cr")?`<div class="notice info">${t("cancel_requested")}</div>`:"");
 return `${header()}<main class="wrap stack" style="max-width:560px;padding-top:24px"><div class="row between"><h1 class="mono" style="font-size:28px">${o.id}</h1><span class="status">${t("o_"+state)}</span></div>
${state==="ready_for_pickup"?`<div class="card"><div class="muted" style="text-align:center">${t("pickup_code")}</div><div class="pcode mono">${o.code}</div><div class="small muted" style="text-align:center">${t("show_code")}</div></div>`:""}
${flags}
<div class="card">${F.lines.map(l=>`<div class="row between"><span>${l.n} × ${l.q}</span><span>${rm(l.s)}</span></div>`).join("")}<div class="row between" style="border-top:1px solid var(--border);margin-top:8px;padding-top:8px"><b>${t("total")}</b><b>${rm(o.total)}</b></div></div>
${state==="awaiting_payment"?`<a class="btn" href="#/pay">${t("pay_title")} · ${rm(o.total)}</a>`:""}
${c.upload?`<a class="btn alt" href="#/pay">${t("upload_receipt")}</a>`:""}${c.reschedule?`<button class="btn alt" data-a="resched">${t("reschedule")}</button>`:""}
${c.cancel?`<button class="btn alt" data-a="noop">${t("cancel_order")}</button>`:""}${c.request_cancel?`<button class="btn alt" data-a="noop">${t("request_cancel")}</button>`:""}
<div class="small muted">${t("refund_text")}</div></main>${footer()}`}
function find(){return `${header()}<main class="wrap stack" style="max-width:560px;padding-top:24px"><h1>${t("find_order")}</h1><p class="muted">${t("find_order_sub")}</p>
<input type="text" id="fq" placeholder="${t("email")} / WhatsApp"><button class="btn block" data-a="findsend">${t("find_order")}</button>${form.sent?`<div class="notice ok" role="status">${t("find_sent")}</div>`:""}</main>${footer()}`}
function policy(){return `${header()}<main class="wrap stack" style="max-width:560px;padding-top:24px"><h1>${t("refund_title")}</h1><div class="card">${t("refund_text")}</div><div class="card muted">[Bahasa Melayu version: required for refund + privacy, text from Sheet]</div></main>${footer()}`}
function states(){const tl=lang;return `${header()}<main class="wrap gal"><h1>States gallery</h1><p class="muted">Every state Codex must build. <span class="lbl">PROPOSED</span> = not yet in the approved contract; layout is a suggestion.</p>
<h3>Order display states</h3><div class="row" style="flex-wrap:wrap;gap:8px">${Object.keys(F.orders).map(s=>`<a class="chip" style="display:inline-flex;align-items:center;text-decoration:none" href="#/order/${s}">${t("o_"+s)}</a>`).join("")}</div>
<h3>Error banners <span class="lbl">PROPOSED wording</span></h3><div class="stack">${ERROR_CODES.map(c=>`<div><code>${c}</code><div class="notice err" role="alert">${t("e_"+c)}</div></div>`).join("")}</div>
<h3>Global states</h3><div class="stack"><div class="notice info">${t("checking")}</div><div class="notice warn">${t("e_SHOP_PAUSED")}</div><div class="card"><b>${t("empty_cart")}</b></div>
<div class="grid" style="max-width:340px"><div><div class="skel" style="aspect-ratio:4/5"></div></div><div><div class="skel" style="aspect-ratio:4/5"></div></div></div></div>
<h3>Quick links</h3><div class="row" style="flex-wrap:wrap"><a class="btn alt" href="#/shop">Shop</a><a class="btn alt" href="#/checkout">Checkout</a><a class="btn alt" href="#/pay">Pay</a><a class="btn alt" href="#/find">Find</a><a class="btn alt" href="#/policy">Policy</a></div></main>${footer()}`}
function render(){const r=route();document.documentElement.lang=lang;let h;
 if(r[0]==="checkout")h=checkout();else if(r[0]==="pay")h=pay();else if(r[0]==="order")h=order(r[1]);else if(r[0]==="find")h=find();else if(r[0]==="policy")h=policy();else if(r[0]==="states")h=states();else h=shop();
 $("#app").innerHTML=h;
 $("#overlay").innerHTML=(sheet?.type==="product"?productSheet(item(sheet.id)):sheet?.type==="cart"?cartSheet():"")+(toast?`<div class="toast" role="status">${toast}</div>`:"")}
function flash(m){toast=m;render();setTimeout(()=>{toast=null;render()},1400)}
function submit(){errs={};const f=form;if(!f.name)errs.name=t("required");if(!/^(\+?60|0)1\d{8,9}$/.test((f.wa||"").replace(/[\s-]/g,"")))errs.wa=t("phone_bad");if(!/^\S+@\S+\.\S+$/.test(f.email||""))errs.email=t("required");if(!f.slot)errs.slot=t("required");if(!f.consent)errs.consent=t("consent_req");
 if(Object.keys(errs).length){errs._top=t("e_INVALID_INPUT");render();return}go("pay")}
document.addEventListener("click",e=>{const b=e.target.closest("[data-a]");if(!b)return;const a=b.dataset.a;
 if(a==="lang"){lang=lang==="zh"?"en":"zh";try{localStorage.setItem("lang",lang)}catch{}}
 else if(a==="open"){e.preventDefault();sheet={type:"product",id:b.dataset.id,q:1}}
 else if(a==="close")sheet=null;else if(a==="cart")sheet={type:"cart"};
 else if(a==="size")sheet.size=b.dataset.s;
 else if(a==="q")sheet.q=Math.max(1,(sheet.q||1)+ +b.dataset.d);
 else if(a==="addcart"){const i=item(sheet.id),have=cart.filter(l=>l.id===i.id&&l.size===sheet.size).reduce((x,l)=>x+l.q,0);
  if(have+sheet.q>stock(i,sheet.size)){sheet.msg=t("e_UNAVAILABLE");render();return}cart.push({id:i.id,size:sheet.size,q:sheet.q});sheet=null}
 else if(a==="rm")cart.splice(+b.dataset.k,1);
 else if(a==="tocheckout"){sheet=null;go("checkout")}
 else if(a==="slot")form.slot=b.dataset.id;
 else if(a==="submit"){return submit()}
 else if(a==="copy"){navigator.clipboard?.writeText(b.dataset.v).catch(()=>{});return flash(t("copied"))}
 else if(a==="upload"){up={st:"busy",p:0};const iv=setInterval(()=>{up.p+=20;if(up.p>=100){clearInterval(iv);up.st="done"}render()},250)}
 else if(a==="findsend"){form.sent=true}
 render()});
document.addEventListener("input",e=>{const f=e.target.dataset?.f;if(f)form[f]=e.target.type==="checkbox"?e.target.checked:e.target.value});
document.addEventListener("change",e=>{if(e.target.dataset?.f==="consent")render()});
addEventListener("hashchange",()=>{sheet=null;render();scrollTo(0,0)});render();
