(function (root) {
  'use strict';

  var Config = (typeof root !== 'undefined' && root.CSVStore && root.CSVStore.Config)
    ? root.CSVStore.Config
    : require('./config.js');
  var I18n = (typeof root !== 'undefined' && root.CSVStore && root.CSVStore.I18n)
    ? root.CSVStore.I18n
    : require('./i18n.js');
  var State = (typeof root !== 'undefined' && root.CSVStore && root.CSVStore.State)
    ? root.CSVStore.State
    : require('./state.js');

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function createDomHelper(doc) {
    function el(tag, attrs) {
      var node = doc.createElement(tag);
      if (attrs) {
        var keys = Object.keys(attrs);
        for (var i = 0; i < keys.length; i++) {
          var k = keys[i];
          var v = attrs[keys[i]];
          if (v === undefined || v === null || v === false) continue;
          if (k === 'className') node.className = String(v);
          else if (k === 'text') node.textContent = String(v);
          else if (k === 'checked') node.checked = Boolean(v);
          else if (k === 'disabled') node.disabled = Boolean(v);
          else if (k === 'open' && tag === 'dialog') node.open = Boolean(v);
          else if (k === 'value') node.value = String(v);
          else if (v === true) node.setAttribute(k, '');
          else node.setAttribute(k, String(v));
        }
      }
      for (var c = 2; c < arguments.length; c++) {
        appendChildSafe(node, arguments[c]);
      }
      return node;
    }

    function appendChildSafe(parent, child) {
      if (child === undefined || child === null || child === false) return;
      if (Array.isArray(child)) {
        for (var i = 0; i < child.length; i++) appendChildSafe(parent, child[i]);
        return;
      }
      if (typeof child === 'string' || typeof child === 'number') {
        parent.appendChild(doc.createTextNode(String(child)));
        return;
      }
      parent.appendChild(child);
    }

    function svgIcon(name) {
      var svg = doc.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      if (name === 'bag') {
        svg.setAttribute('width', '22');
        svg.setAttribute('height', '22');
        var b1 = doc.createElementNS(SVG_NS, 'path');
        b1.setAttribute('d', 'M5 8h14l-1 12H6L5 8z');
        var b2 = doc.createElementNS(SVG_NS, 'path');
        b2.setAttribute('d', 'M9 8a3 3 0 016 0');
        svg.appendChild(b1); svg.appendChild(b2);
      } else if (name === 'pause') {
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('fill', 'currentColor');
        svg.setAttribute('stroke', 'none');
        svg.setAttribute('focusable', 'false');
        svg.setAttribute('data-icon', 'pause');
        var r1 = doc.createElementNS(SVG_NS, 'rect');
        r1.setAttribute('x', '6'); r1.setAttribute('y', '5'); r1.setAttribute('width', '4'); r1.setAttribute('height', '14'); r1.setAttribute('rx', '1');
        var r2 = doc.createElementNS(SVG_NS, 'rect');
        r2.setAttribute('x', '14'); r2.setAttribute('y', '5'); r2.setAttribute('width', '4'); r2.setAttribute('height', '14'); r2.setAttribute('rx', '1');
        svg.appendChild(r1); svg.appendChild(r2);
      } else if (name === 'play') {
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('fill', 'currentColor');
        svg.setAttribute('stroke', 'none');
        svg.setAttribute('focusable', 'false');
        svg.setAttribute('data-icon', 'play');
        var tri = doc.createElementNS(SVG_NS, 'polygon');
        tri.setAttribute('points', '8,5 19,12 8,19');
        svg.appendChild(tri);
      } else if (name === 'instagram') {
        svg.setAttribute('width', '20');
        svg.setAttribute('height', '20');
        svg.setAttribute('focusable', 'false');
        svg.setAttribute('data-icon', 'instagram');
        var igRect = doc.createElementNS(SVG_NS, 'rect');
        igRect.setAttribute('x', '3'); igRect.setAttribute('y', '3'); igRect.setAttribute('width', '18'); igRect.setAttribute('height', '18'); igRect.setAttribute('rx', '5');
        var igCirc = doc.createElementNS(SVG_NS, 'circle');
        igCirc.setAttribute('cx', '12'); igCirc.setAttribute('cy', '12'); igCirc.setAttribute('r', '4');
        var igDot = doc.createElementNS(SVG_NS, 'circle');
        igDot.setAttribute('cx', '17.5'); igDot.setAttribute('cy', '6.5'); igDot.setAttribute('r', '1.2');
        igDot.setAttribute('fill', 'currentColor'); igDot.setAttribute('stroke', 'none');
        svg.appendChild(igRect); svg.appendChild(igCirc); svg.appendChild(igDot);
      } else if (name === 'youtube') {
        svg.setAttribute('width', '20');
        svg.setAttribute('height', '20');
        svg.setAttribute('focusable', 'false');
        svg.setAttribute('data-icon', 'youtube');
        var ytRect = doc.createElementNS(SVG_NS, 'rect');
        ytRect.setAttribute('x', '2.5'); ytRect.setAttribute('y', '5.5'); ytRect.setAttribute('width', '19'); ytRect.setAttribute('height', '13'); ytRect.setAttribute('rx', '4');
        var ytPlay = doc.createElementNS(SVG_NS, 'polygon');
        ytPlay.setAttribute('points', '10,9.5 15.5,12 10,14.5');
        ytPlay.setAttribute('fill', 'currentColor'); ytPlay.setAttribute('stroke', 'none');
        svg.appendChild(ytRect); svg.appendChild(ytPlay);
      } else if (name === 'facebook') {
        svg.setAttribute('width', '20');
        svg.setAttribute('height', '20');
        svg.setAttribute('fill', 'currentColor');
        svg.setAttribute('stroke', 'none');
        svg.setAttribute('focusable', 'false');
        svg.setAttribute('data-icon', 'facebook');
        var fbPath = doc.createElementNS(SVG_NS, 'path');
        fbPath.setAttribute('d', 'M14.5 21v-8h2.6l.4-3h-3V8.2c0-.9.3-1.5 1.6-1.5H17.6V4c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2V10H8.5v3H11v8h3.5z');
        svg.appendChild(fbPath);
      } else if (name === 'tiktok') {
        svg.setAttribute('width', '20');
        svg.setAttribute('height', '20');
        svg.setAttribute('fill', 'currentColor');
        svg.setAttribute('stroke', 'none');
        svg.setAttribute('focusable', 'false');
        svg.setAttribute('data-icon', 'tiktok');
        var ttPath = doc.createElementNS(SVG_NS, 'path');
        ttPath.setAttribute('d', 'M16.6 5.8A4.2 4.2 0 0 1 15 3h-2.6v11.6a2.4 2.4 0 1 1-1.7-2.3V9.6a5 5 0 1 0 4.3 5V8.7a6.6 6.6 0 0 0 3.8 1.2V7.3a4.1 4.1 0 0 1-2.2-1.5z');
        svg.appendChild(ttPath);
      } else if (name === 'mail') {
        svg.setAttribute('width', '20');
        svg.setAttribute('height', '20');
        svg.setAttribute('focusable', 'false');
        svg.setAttribute('data-icon', 'mail');
        var mRect = doc.createElementNS(SVG_NS, 'rect');
        mRect.setAttribute('x', '3'); mRect.setAttribute('y', '5'); mRect.setAttribute('width', '18'); mRect.setAttribute('height', '14'); mRect.setAttribute('rx', '2');
        var mFlap = doc.createElementNS(SVG_NS, 'path');
        mFlap.setAttribute('d', 'M3 7l9 6 9-6');
        svg.appendChild(mRect); svg.appendChild(mFlap);
      } else if (name === 'status-ok') {
        svg.setAttribute('width', '14');
        svg.setAttribute('height', '14');
        svg.setAttribute('focusable', 'false');
        var okPath = doc.createElementNS(SVG_NS, 'path');
        okPath.setAttribute('d', 'M5 13l4 4L19 7');
        svg.appendChild(okPath);
      } else if (name === 'status-warn') {
        svg.setAttribute('width', '14');
        svg.setAttribute('height', '14');
        svg.setAttribute('focusable', 'false');
        var wCirc = doc.createElementNS(SVG_NS, 'circle');
        wCirc.setAttribute('cx', '12'); wCirc.setAttribute('cy', '12'); wCirc.setAttribute('r', '9');
        var wHands = doc.createElementNS(SVG_NS, 'path');
        wHands.setAttribute('d', 'M12 7v5l3 2');
        svg.appendChild(wCirc); svg.appendChild(wHands);
      } else if (name === 'status-err') {
        svg.setAttribute('width', '14');
        svg.setAttribute('height', '14');
        svg.setAttribute('focusable', 'false');
        var eCirc = doc.createElementNS(SVG_NS, 'circle');
        eCirc.setAttribute('cx', '12'); eCirc.setAttribute('cy', '12'); eCirc.setAttribute('r', '9');
        var eLine = doc.createElementNS(SVG_NS, 'path');
        eLine.setAttribute('d', 'M12 8v4M12 16h.01');
        svg.appendChild(eCirc); svg.appendChild(eLine);
      } else if (name === 'status-muted') {
        svg.setAttribute('width', '14');
        svg.setAttribute('height', '14');
        svg.setAttribute('focusable', 'false');
        var xCirc = doc.createElementNS(SVG_NS, 'circle');
        xCirc.setAttribute('cx', '12'); xCirc.setAttribute('cy', '12'); xCirc.setAttribute('r', '9');
        var xLine = doc.createElementNS(SVG_NS, 'path');
        xLine.setAttribute('d', 'M9 9l6 6M15 9l-6 6');
        svg.appendChild(xCirc); svg.appendChild(xLine);
      } else if (name === 'status-done') {
        svg.setAttribute('width', '14');
        svg.setAttribute('height', '14');
        svg.setAttribute('focusable', 'false');
        var dCirc = doc.createElementNS(SVG_NS, 'circle');
        dCirc.setAttribute('cx', '12'); dCirc.setAttribute('cy', '12'); dCirc.setAttribute('r', '9');
        var dPath = doc.createElementNS(SVG_NS, 'path');
        dPath.setAttribute('d', 'M9 12l2 2 4-4');
        svg.appendChild(dCirc); svg.appendChild(dPath);
      } else if (name === 'status-refunded') {
        svg.setAttribute('width', '14');
        svg.setAttribute('height', '14');
        svg.setAttribute('focusable', 'false');
        var rArrow = doc.createElementNS(SVG_NS, 'path');
        rArrow.setAttribute('d', 'M9 14l-4-4 4-4');
        var rCurve = doc.createElementNS(SVG_NS, 'path');
        rCurve.setAttribute('d', 'M5 10h9a5 5 0 010 10h-2');
        svg.appendChild(rArrow); svg.appendChild(rCurve);
      } else {
        svg.setAttribute('width', '22');
        svg.setAttribute('height', '22');
        var m1 = doc.createElementNS(SVG_NS, 'path');
        m1.setAttribute('d', 'M4 7h16M4 12h16M4 17h16');
        svg.appendChild(m1);
      }
      return svg;
    }

    function pictureEl(url, altText, className, eager, sizesAttr, dims) {
      var sources = State.buildPhotoSources(url);
      if (!sources) return null;
      var pic = el('picture', null);
      if (sources.webpSrcset) {
        pic.appendChild(el('source', {
          type: 'image/webp',
          srcset: sources.webpSrcset,
          sizes: sizesAttr || '(min-width: 900px) 280px, (min-width: 640px) 33vw, 50vw'
        }));
      }
      var imgAttrs = {
        src: sources.fallbackSrc,
        alt: altText || '',
        loading: eager ? 'eager' : 'lazy',
        decoding: 'async',
        className: className || ''
      };
      if (dims && dims.width && dims.height) {
        imgAttrs.width = String(dims.width);
        imgAttrs.height = String(dims.height);
      }
      pic.appendChild(el('img', imgAttrs));
      return pic;
    }

    return { el: el, svgIcon: svgIcon, pictureEl: pictureEl };
  }

  function localizedName(obj, lang) {
    if (!obj) return '';
    return lang === 'zh' ? (obj.name_zh || obj.title_zh || obj.name_en || obj.title_en || '') : (obj.name_en || obj.title_en || obj.name_zh || obj.title_zh || '');
  }

  function getCollectionBanner(col) {
    if (!Config || !Config.COLLECTION_BANNERS || !col || !col.collection_id) return null;
    var id = String(col.collection_id);
    return Object.prototype.hasOwnProperty.call(Config.COLLECTION_BANNERS, id)
      ? Config.COLLECTION_BANNERS[id]
      : null;
  }

  function resolveShopStatusMessage(shopState, rawMsg, lang, sheetText) {
    var key = shopState === 'closed' ? 'shop_closed_notice' : 'shop_paused_notice';
    if (sheetText && sheetText[key] && typeof sheetText[key][lang] === 'string' && sheetText[key][lang].trim()) {
      return sheetText[key][lang].trim();
    }
    var msg = typeof rawMsg === 'string' ? rawMsg.trim() : '';
    var defaultEn = (I18n.I18N && I18n.I18N.en && I18n.I18N.en[key]) || '';
    if (!msg || msg === defaultEn) {
      return I18n.t(lang, key, null, sheetText);
    }
    return msg;
  }

  function formatVariantSuffix(label) {
    var s = String(label || '').trim();
    if (!s || s.toLowerCase() === 'std') return '';
    return ' (' + s + ')';
  }

  function parseFaqItems(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) return [];
    var lines = rawText.split(/\r?\n/);
    var items = [];
    var current = null;
    var inAnswer = false;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      var qMatch = line.match(/^(?:Q|问)\s*[:：]\s*(.+)$/i);
      if (qMatch) {
        if (current && current.q && current.a) items.push(current);
        current = { q: qMatch[1].trim(), a: '' };
        inAnswer = false;
        continue;
      }
      var aMatch = line.match(/^(?:A|答)\s*[:：]\s*(.*)$/i);
      if (aMatch && current) {
        var ansPart = aMatch[1].trim();
        current.a = current.a ? (ansPart ? current.a + '\n' + ansPart : current.a) : ansPart;
        inAnswer = true;
        continue;
      }
      if (current && inAnswer) {
        current.a = current.a ? current.a + '\n' + line : line;
      }
    }
    if (current && current.q && current.a) items.push(current);
    return items;
  }

  function getDefaultFaqItems(lang, sheetText) {
    return [
      { q: I18n.t(lang, 'faq_q_payment', null, sheetText), a: I18n.t(lang, 'faq_a_payment', null, sheetText) },
      { q: I18n.t(lang, 'faq_q_hold', null, sheetText), a: I18n.t(lang, 'faq_a_hold', null, sheetText) },
      { q: I18n.t(lang, 'faq_q_pickup', null, sheetText), a: I18n.t(lang, 'faq_a_pickup', null, sheetText) },
      { q: I18n.t(lang, 'faq_q_lost_link', null, sheetText), a: I18n.t(lang, 'faq_a_lost_link', null, sheetText) }
    ];
  }

  function normalizeSocialHref(platform, raw) {
    if (typeof raw !== 'string') return '';
    var val = raw.trim();
    if (!val) return '';
    if (platform === 'email') {
      var addr = val.indexOf('mailto:') === 0 ? val.slice(7).trim() : val;
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr) ? ('mailto:' + addr) : '';
    }
    if (platform === 'instagram' || platform === 'youtube' || platform === 'facebook' || platform === 'tiktok') {
      return /^https?:\/\/\S+$/i.test(val) ? val : '';
    }
    return '';
  }

  function renderFaqBlock(doc, state, opts) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = (state.catalogue && state.catalogue.text) || {};
    var o = opts || {};
    var headingTag = o.headingTag || 'h2';
    var faqEntry = text.faq && typeof text.faq === 'object' ? text.faq : null;
    var raw = '';
    if (faqEntry) {
      if (typeof faqEntry[lang] === 'string' && faqEntry[lang].trim()) {
        raw = faqEntry[lang].trim();
      } else {
        var altLang = lang === 'zh' ? 'en' : 'zh';
        if (typeof faqEntry[altLang] === 'string' && faqEntry[altLang].trim()) {
          raw = faqEntry[altLang].trim();
        }
      }
    }

    var bodyNode;
    if (raw) {
      var parsed = parseFaqItems(raw);
      if (parsed.length > 0) {
        bodyNode = d.el('div', { className: 'faq-list' },
          parsed.map(function (item) {
            return d.el('details', { className: 'faq-item' },
              d.el('summary', { className: 'faq-q', text: item.q }),
              d.el('div', { className: 'details-body faq-a', text: item.a })
            );
          })
        );
      } else if (o.includeTrilingualFallback && faqEntry) {
        var zh = (faqEntry.zh && String(faqEntry.zh).trim()) || '';
        var en = (faqEntry.en && String(faqEntry.en).trim()) || '';
        var ms = (faqEntry.ms && String(faqEntry.ms).trim()) || '';
        bodyNode = d.el('div', { className: 'card stack-sm' },
          zh ? d.el('p', { text: zh }) : null,
          en ? d.el('p', { text: en }) : null,
          ms ? d.el('p', { className: 'muted', text: ms }) : null
        );
      } else {
        var paragraphs = raw.split(/\r?\n/).filter(function (ln) { return Boolean(ln.trim()); });
        bodyNode = d.el('div', { className: 'card stack-sm' },
          paragraphs.map(function (ln) { return d.el('p', { text: ln.trim() }); })
        );
      }
    } else {
      var defaults = getDefaultFaqItems(lang, text);
      bodyNode = d.el('div', { className: 'faq-list' },
        defaults.map(function (item) {
          return d.el('details', { className: 'faq-item' },
            d.el('summary', { className: 'faq-q', text: item.q }),
            d.el('div', { className: 'details-body faq-a', text: item.a })
          );
        })
      );
    }

    return d.el('section', { id: o.id || 'faq', className: 'stack-sm faq-section', 'data-section': 'faq' },
      d.el(headingTag, { text: I18n.t(lang, 'faq_title', null, text) }),
      d.el('p', { className: 'muted small', text: I18n.t(lang, 'faq_subtitle', null, text) }),
      bodyNode
    );
  }

  function renderContactCard(doc, state, opts) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = (state.catalogue && state.catalogue.text) || {};
    var headingTag = (opts && opts.headingTag) || 'h2';
    var supportEmail = (Config && Config.SUPPORT_EMAIL) || 'support.csvmusic@gmail.com';
    var contactBody = (text.contact && typeof text.contact[lang] === 'string' && text.contact[lang].trim())
      ? text.contact[lang].trim()
      : I18n.t(lang, 'contact_fallback', null, text);

    return d.el('section', { id: 'contact', className: 'card stack contact-card', 'data-section': 'contact' },
      d.el(headingTag, { text: I18n.t(lang, 'contact_title', null, text) }),
      d.el('p', { className: 'muted', text: contactBody }),
      d.el('div', { className: 'contact-actions' },
        d.el('a', {
          className: 'btn alt contact-email-btn',
          href: 'mailto:' + supportEmail,
          'aria-label': I18n.t(lang, 'social_email_label', { email: supportEmail }, text)
        }, d.svgIcon('mail'), d.el('span', { text: supportEmail })),
        d.el('a', {
          className: 'contact-find-link',
          href: '/find',
          'data-nav': '/find'
        }, I18n.t(lang, 'contact_lost_link', null, text))
      ),
      d.el('p', { className: 'small muted contact-note', text: I18n.t(lang, 'contact_social_note', null, text) })
    );
  }

  function renderFaqPage(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = (state.catalogue && state.catalogue.text) || {};
    return d.el('div', null,
      renderHeader(doc, state),
      d.el('main', { className: 'faq-page-wrap stack' },
        d.el('div', { className: 'faq-page-back' },
          d.el('a', { className: 'back-link', href: '/', 'data-nav': '/' }, '← ' + I18n.t(lang, 'home', null, text))
        ),
        renderFaqBlock(doc, state, { id: 'faq', headingTag: 'h1' }),
        d.el('p', { className: 'faq-contact-cta muted small' },
          I18n.t(lang, 'faq_still_questions', null, text) + ' ',
          d.el('a', { className: 'faq-contact-link', href: '/contact', 'data-nav': '/contact' }, I18n.t(lang, 'contact_title', null, text))
        )
      ),
      renderFooter(doc, state)
    );
  }

  function renderContactPage(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = (state.catalogue && state.catalogue.text) || {};
    return d.el('div', null,
      renderHeader(doc, state),
      d.el('main', { className: 'contact-page-wrap stack' },
        d.el('div', { className: 'faq-page-back' },
          d.el('a', { className: 'back-link', href: '/', 'data-nav': '/' }, '← ' + I18n.t(lang, 'home', null, text))
        ),
        renderContactCard(doc, state, { headingTag: 'h1' })
      ),
      renderFooter(doc, state)
    );
  }

  function renderErrorBanner(doc, lang, code, customMessage, sheetText) {
    var d = createDomHelper(doc);
    var msg = customMessage || I18n.t(lang, 'e_' + (code || 'INTERNAL'), null, sheetText);
    return d.el('div', { className: 'notice err', role: 'alert', 'data-error-code': code || 'INTERNAL' }, msg);
  }

  function cartCount(cart) {
    return State.computeCartTotals(cart, null).count;
  }

  function cartTotalSen(cart, catalogue) {
    return State.computeCartTotals(cart, catalogue).totalSen;
  }

  function renderHeader(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var sheetText = state.catalogue && state.catalogue.text;
    var count = cartCount(state.cart);

    return d.el('header', { className: 'hdr' },
      d.el('div', { className: 'wrap' },
        d.el('a', { className: 'brand', href: '/', 'data-nav': '/' },
          d.el('span', { className: 'logo', 'aria-hidden': 'true' }),
          d.el('span', { className: 'brand-name', text: I18n.t(lang, 'brand', null, sheetText) })
        ),
        d.el('div', { className: 'hdr-actions' },
          d.el('a', { className: 'hdr-link', href: '/find', 'data-nav': '/find' }, I18n.t(lang, 'find_order', null, sheetText)),
          d.el('button', {
            className: 'ib lang-toggle',
            type: 'button',
            'data-action': 'toggle-lang',
            'aria-label': I18n.t(lang, 'switch_lang', null, sheetText)
          },
            d.el('span', { className: 'lang-opt' + (lang === 'zh' ? ' is-active' : ''), text: '中' }),
            d.el('span', { className: 'lang-opt' + (lang === 'en' ? ' is-active' : ''), text: 'EN' })
          ),
          d.el('button', { className: 'ib', type: 'button', 'data-action': 'open-cart', 'aria-label': count > 0 ? I18n.t(lang, 'cart_with_count', { n: count }, sheetText) : I18n.t(lang, 'cart', null, sheetText) },
            d.svgIcon('bag'),
            count > 0 ? d.el('span', { className: 'badge', text: String(count) }) : null
          ),
          d.el('button', {
            className: 'ib',
            type: 'button',
            'data-action': 'open-menu',
            'aria-label': I18n.t(lang, 'menu', null, sheetText),
            'aria-expanded': state.menuOpen ? 'true' : 'false'
          }, d.svgIcon('menu'))
        )
      )
    );
  }

  function renderFooter(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = (state.catalogue && state.catalogue.text) || {};
    var pickupText = (text.pickup_bar && text.pickup_bar[lang]) || I18n.t(lang, 'ft_pickup_payment', null, text);
    var footerNote = (text.footer_note && text.footer_note[lang]) || '© UTHM CSV Music Club';
    var socialLinks = state.socialLinks || (Config && Config.SOCIAL_LINKS) || {};
    var platforms = [
      { key: 'instagram', icon: 'instagram', label: 'Instagram' },
      { key: 'youtube', icon: 'youtube', label: 'YouTube' },
      { key: 'facebook', icon: 'facebook', label: 'Facebook' },
      { key: 'tiktok', icon: 'tiktok', label: 'TikTok' },
      { key: 'email', icon: 'mail', label: null }
    ];
    var socialNodes = [];
    for (var i = 0; i < platforms.length; i++) {
      var p = platforms[i];
      var href = normalizeSocialHref(p.key, socialLinks[p.key]);
      if (!href) continue;
      var isEmail = p.key === 'email';
      var ariaLabel = isEmail
        ? I18n.t(lang, 'social_email_label', { email: href.slice(7) }, text)
        : I18n.t(lang, 'social_open_new_tab', { name: p.label }, text);
      var attrs = {
        className: 'ft-social-link',
        href: href,
        'data-social': p.key,
        'aria-label': ariaLabel
      };
      if (!isEmail) {
        attrs.target = '_blank';
        attrs.rel = 'noopener noreferrer';
      }
      socialNodes.push(d.el('a', attrs, d.svgIcon(p.icon)));
    }

    function pipeRow(items) {
      var children = [];
      for (var idx = 0; idx < items.length; idx++) {
        if (!items[idx]) continue;
        if (children.length > 0) {
          children.push(d.el('span', { className: 'ft-sep', 'aria-hidden': 'true', text: '|' }));
        }
        children.push(items[idx]);
      }
      return d.el('div', { className: 'ft-link-row' }, children);
    }

    return d.el('footer', { className: 'ft' },
      d.el('div', { className: 'wrap' },
        d.el('div', { className: 'ft-groups' },
          d.el('div', { className: 'ft-group' },
            d.el('div', { className: 'ft-group-title', text: I18n.t(lang, 'ft_about_heading', null, text) }),
            pipeRow([
              d.el('a', { href: '/', 'data-nav': '/' }, I18n.t(lang, 'shop', null, text)),
              d.el('a', { href: '/faq', 'data-nav': '/faq' }, pickupText)
            ])
          ),
          d.el('div', { className: 'ft-group' },
            d.el('div', { className: 'ft-group-title', text: I18n.t(lang, 'ft_help_heading', null, text) }),
            pipeRow([
              d.el('a', { href: '/faq', 'data-nav': '/faq' }, I18n.t(lang, 'faq_title', null, text)),
              d.el('a', { href: '/contact', 'data-nav': '/contact' }, I18n.t(lang, 'contact_title', null, text)),
              d.el('a', { href: '/policy', 'data-nav': '/policy' }, I18n.t(lang, 'refund_policy', null, text)),
              d.el('a', { href: '/policy#privacy', 'data-nav': '/policy#privacy' }, I18n.t(lang, 'privacy', null, text))
            ])
          ),
          d.el('div', { className: 'ft-group' },
            d.el('div', { className: 'ft-group-title', text: I18n.t(lang, 'ft_orders_heading', null, text) }),
            pipeRow([
              d.el('a', { href: '/find', 'data-nav': '/find' }, I18n.t(lang, 'find_order', null, text)),
              d.el('button', { type: 'button', className: 'ft-link-btn', 'data-action': 'open-cart' }, I18n.t(lang, 'cart', null, text))
            ])
          )
        ),
        d.el('div', { className: 'ft-bottom' },
          d.el('div', { className: 'ft-meta', text: footerNote }),
          socialNodes.length > 0
            ? d.el('nav', { className: 'ft-socials', 'aria-label': I18n.t(lang, 'social_nav_label', null, text) }, socialNodes)
            : null
        )
      )
    );
  }

  function renderFlowSteps(d, lang, activeStep, sheetText) {
    var steps = [
      { num: 1, key: 'step_details' },
      { num: 2, key: 'step_pay' },
      { num: 3, key: 'step_order' }
    ];
    return d.el('nav', { className: 'flow-steps', 'aria-label': I18n.t(lang, 'steps_label', null, sheetText) },
      d.el('ol', { className: 'flow-steps-list' },
        steps.map(function (st) {
          var isDone = st.num < activeStep;
          var isActive = st.num === activeStep;
          var cls = 'flow-step' + (isActive ? ' is-active' : '') + (isDone ? ' is-done' : '');
          return d.el('li', {
            className: cls,
            'aria-current': isActive ? 'step' : null
          },
            d.el('span', { className: 'flow-step-num', 'aria-hidden': 'true', text: isDone ? '✓' : String(st.num) }),
            d.el('span', { className: 'flow-step-label', text: I18n.t(lang, st.key, null, sheetText) })
          );
        })
      )
    );
  }

  function renderStatusChip(d, lang, displayState, sheetText) {
    var ds = String(displayState || '');
    var label = State.ALL_DISPLAY_STATES.indexOf(ds) !== -1
      ? I18n.t(lang, 'o_' + ds, null, sheetText)
      : ds;
    var variant = '';
    var iconName = '';
    if (ds === 'paid' || ds === 'ready_for_pickup') {
      variant = ' ok';
      iconName = 'status-ok';
    } else if (ds === 'needs_new_slot') {
      variant = ' action';
      iconName = 'status-err';
    } else if (ds === 'awaiting_payment' || ds === 'awaiting_verification' || ds === 'refund_pending') {
      variant = ' warn';
      iconName = 'status-warn';
    } else if (ds === 'collected') {
      variant = ' done';
      iconName = 'status-done';
    } else if (ds === 'refunded') {
      variant = ' info';
      iconName = 'status-refunded';
    } else if (ds === 'expired') {
      variant = ' err';
      iconName = 'status-err';
    } else if (ds === 'cancelled') {
      variant = ' muted';
      iconName = 'status-muted';
    }
    return d.el('span', { className: 'status-chip' + variant },
      iconName ? d.svgIcon(iconName) : null,
      d.el('span', { text: label })
    );
  }

  function renderMenuDrawer(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = (state.catalogue && state.catalogue.text) || {};

    return d.el('div', null,
      d.el('div', { className: 'scrim', 'data-action': 'close-overlay' }),
      d.el('div', { className: 'menu-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': I18n.t(lang, 'menu', null, text), tabindex: '-1', id: 'menu-dialog' },
        d.el('div', { className: 'row between' },
          d.el('h2', { text: I18n.t(lang, 'menu', null, text) }),
          d.el('button', { className: 'icon-btn', type: 'button', 'data-action': 'close-overlay', 'aria-label': I18n.t(lang, 'close', null, text) }, '✕')
        ),
        d.el('nav', { className: 'menu-nav', 'aria-label': I18n.t(lang, 'menu', null, text) },
          d.el('a', { className: 'menu-item', href: '/', 'data-nav': '/' }, I18n.t(lang, 'shop', null, text)),
          d.el('a', { className: 'menu-item', href: '/find', 'data-nav': '/find' }, I18n.t(lang, 'find_order', null, text)),
          d.el('a', { className: 'menu-item', href: '/faq', 'data-nav': '/faq' }, I18n.t(lang, 'faq_title', null, text)),
          d.el('a', { className: 'menu-item', href: '/contact', 'data-nav': '/contact' }, I18n.t(lang, 'contact_title', null, text)),
          d.el('a', { className: 'menu-item', href: '/policy', 'data-nav': '/policy' }, I18n.t(lang, 'refund_policy', null, text)),
          d.el('a', { className: 'menu-item', href: '/policy#privacy', 'data-nav': '/policy#privacy' }, I18n.t(lang, 'privacy', null, text))
        )
      )
    );
  }

  function renderHeroCarousel(doc, state, cat, text) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var heroSlides = State.buildHeroSlides(cat, state.heroSlides);
    var carouselSection = null;
    var hasVisibleH1 = false;
    if (heroSlides.length > 0) {
      var activeSlide = Math.max(0, Math.min(state.carouselIndex || 0, heroSlides.length - 1));
      var slides = heroSlides.map(function (s, idx) {
        if (s.kind === 'local') {
          var localAlt = String((lang === 'zh' ? (s.alt_zh || s.alt_en) : (s.alt_en || s.alt_zh)) || '').trim();
          var localEyebrow = String((lang === 'zh' ? (s.eyebrow_zh || s.eyebrow_en) : (s.eyebrow_en || s.eyebrow_zh)) || '').trim();
          var localTitle = String((lang === 'zh' ? (s.title_zh || s.title_en) : (s.title_en || s.title_zh)) || '').trim();
          var localSub = String((lang === 'zh' ? (s.subtitle_zh || s.subtitle_en) : (s.subtitle_en || s.subtitle_zh)) || '').trim();
          var localCta = String((lang === 'zh' ? (s.cta_zh || s.cta_en) : (s.cta_en || s.cta_zh)) || '').trim();
          var localImgNode = d.el('img', {
            className: 'slide-img',
            src: s.img,
            alt: localAlt,
            width: s.width > 0 ? String(s.width) : null,
            height: s.height > 0 ? String(s.height) : null,
            loading: idx === 0 ? 'eager' : 'lazy',
            fetchpriority: idx === 0 ? 'high' : null,
            decoding: 'async'
          });
          var localMedia = s.img_mobile
            ? d.el('picture', null,
                d.el('source', {
                  media: '(max-width: 640px)',
                  srcset: s.img_mobile,
                  width: s.mobileWidth > 0 ? String(s.mobileWidth) : null,
                  height: s.mobileHeight > 0 ? String(s.mobileHeight) : null
                }),
                localImgNode
              )
            : localImgNode;
          var capTag = s.item_id ? 'span' : 'div';
          var useH1 = idx === 0 && localTitle && !s.item_id && !hasVisibleH1;
          if (useH1) hasVisibleH1 = true;
          var ctaNode = null;
          if (localCta) {
            if (!s.item_id && s.href) {
              ctaNode = d.el('a', { className: 'hero-cta', href: s.href, 'data-action': 'scroll-anchor' },
                d.el('span', { text: localCta }),
                d.el('span', { className: 'hero-cta-arrow', 'aria-hidden': 'true', text: '→' })
              );
            } else if (s.item_id) {
              ctaNode = d.el('span', { className: 'hero-cta' },
                d.el('span', { text: localCta }),
                d.el('span', { className: 'hero-cta-arrow', 'aria-hidden': 'true', text: '→' })
              );
            }
          }
          var localCaption = (localEyebrow || localTitle || localSub || ctaNode)
            ? d.el(capTag, { className: 'slide-scrim' },
                d.el(capTag, { className: 'slide-inner' },
                  d.el(capTag, { className: 'slide-content' },
                    localEyebrow ? d.el('span', { className: 'slide-eyebrow', text: localEyebrow }) : null,
                    localTitle ? d.el(useH1 ? 'h1' : 'span', { className: 'slide-title', text: localTitle }) : null,
                    localSub ? d.el('span', { className: 'slide-subtitle', text: localSub }) : null,
                    ctaNode
                  )
                )
              )
            : null;
          if (s.item_id) {
            return d.el('button', {
              type: 'button',
              className: 'slide slide-local slide-' + (idx % 4),
              'data-action': 'open-product',
              'data-item-id': s.item_id
            }, localMedia, localCaption);
          }
          return d.el('div', { className: 'slide slide-local slide-' + (idx % 4) }, localMedia, localCaption);
        }
        if (s.kind === 'announcement') {
          var annTitle = String((lang === 'zh' ? (s.title_zh || s.title_en) : (s.title_en || s.title_zh)) || '').trim();
          var annBody = String((lang === 'zh' ? (s.body_zh || s.body_en) : (s.body_en || s.body_zh)) || '').trim();
          var annPic = d.pictureEl(s.photo, annTitle || annBody || '', 'slide-img', idx === 0, '100vw');
          var captionNode = (annTitle || annBody)
            ? d.el('div', { className: 'slide-scrim' },
                d.el('div', { className: 'slide-inner' },
                  d.el('div', { className: 'slide-content' },
                    annTitle ? d.el('span', { className: 'slide-title', text: annTitle }) : null,
                    annBody ? d.el('span', { className: 'slide-subtitle', text: annBody }) : null
                  )
                )
              )
            : null;
          return d.el('div', { className: 'slide slide-announcement slide-' + (idx % 4) }, annPic, captionNode);
        }
        var it = s.item;
        var firstImg = it.images && it.images[0];
        var pTitle = localizedName(it, lang);
        var pPic = firstImg ? d.pictureEl(firstImg.url, pTitle, 'slide-img', idx === 0, '100vw') : null;
        return d.el('button', {
          type: 'button',
          className: 'slide slide-product slide-' + (idx % 4),
          'data-action': 'open-product',
          'data-item-id': it.item_id
        },
          pPic,
          d.el('span', { className: 'slide-scrim' },
            d.el('span', { className: 'slide-inner' },
              d.el('span', { className: 'slide-content' },
                d.el('span', { className: 'slide-title', text: pTitle }),
                d.el('span', { className: 'slide-subtitle', text: formatItemPrice(it, lang, text) })
              )
            )
          )
        );
      });
      var controlsNode = heroSlides.length >= 2
        ? d.el('div', { className: 'carousel-controls' },
            d.el('div', { className: 'carousel-controls-inner' },
              d.el('div', { className: 'dots' },
                heroSlides.map(function (_s, idx) {
                  return d.el('button', {
                    type: 'button',
                    className: 'dot-btn',
                    'data-action': 'carousel-dot',
                    'data-index': String(idx),
                    'aria-label': I18n.t(lang, 'carousel_slide', { n: idx + 1 }, text),
                    'aria-current': idx === activeSlide ? 'true' : 'false'
                  }, d.el('span', { className: 'dot-pip' }));
                })
              ),
              d.el('div', { className: 'carousel-nav' },
                d.el('button', { type: 'button', className: 'carousel-arrow carousel-prev', 'data-action': 'carousel-prev', 'aria-label': I18n.t(lang, 'carousel_prev', null, text) }, '‹'),
                d.el('button', { type: 'button', className: 'carousel-arrow carousel-next', 'data-action': 'carousel-next', 'aria-label': I18n.t(lang, 'carousel_next', null, text) }, '›'),
                d.el('button', {
                  type: 'button',
                  className: 'carousel-pause',
                  'data-action': 'carousel-pause',
                  'aria-label': I18n.t(lang, state.carouselPaused ? 'carousel_play' : 'carousel_pause', null, text),
                  'aria-pressed': state.carouselPaused ? 'true' : 'false'
                }, d.svgIcon(state.carouselPaused ? 'play' : 'pause'))
              )
            )
          )
        : null;
      carouselSection = d.el('section', {
        className: 'carousel-wrap',
        'aria-roledescription': I18n.t(lang, 'carousel_role', null, text),
        'aria-label': I18n.t(lang, 'hero_carousel_label', null, text)
      },
        d.el('div', { className: 'car', id: 'hero-carousel' }, slides),
        controlsNode
      );
    }
    return { section: carouselSection, hasVisibleH1: hasVisibleH1 };
  }

  function renderShopSkeleton(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = (state.catalogue && state.catalogue.text) || {};
    var pickupText = (text.pickup_bar && text.pickup_bar[lang]) || I18n.t(lang, 'pickup_bar', null, text);
    var hero = renderHeroCarousel(doc, state, { announcements: [], skus: [], collections: [] }, text);
    var tiles = [];
    for (var i = 0; i < 4; i++) {
      tiles.push(d.el('div', { className: 'skel-card stack-sm' },
        d.el('div', { className: 'skel skel-tile' }),
        d.el('div', { className: 'skel skel-bar' }),
        d.el('div', { className: 'skel skel-bar-sm' })
      ));
    }
    return d.el('div', null,
      renderHeader(doc, state),
      d.el('main', { className: 'shop-main ends-with-banner', 'aria-busy': 'true' },
        d.el('div', { className: 'pickupbar', text: pickupText }),
        !hero.hasVisibleH1 ? d.el('h1', { className: 'sr-only', text: I18n.t(lang, 'brand', null, text) + ' · ' + I18n.t(lang, 'shop', null, text) }) : null,
        hero.section || d.el('div', { className: 'skel skel-hero', 'aria-hidden': 'true' }),
        d.el('section', { className: 'room skel-room-banner', 'aria-hidden': 'true' },
          d.el('div', { className: 'room-body' },
            d.el('div', { className: 'wrap' },
              d.el('div', { className: 'room-layout' },
                d.el('div', { className: 'room-logo-col' },
                  d.el('div', { className: 'skel skel-logo' })
                ),
                d.el('div', { className: 'room-main' },
                  d.el('div', { className: 'skel skel-banner' }),
                  d.el('div', { className: 'grid' }, tiles)
                )
              )
            )
          )
        )
      ),
      renderFooter(doc, state)
    );
  }

  function formatItemPrice(item, lang, sheetText) {
    if (!item || item.minPriceSen <= 0) return '—';
    var base = I18n.formatRM(item.minPriceSen);
    if (typeof item.maxPriceSen === 'number' && item.maxPriceSen > item.minPriceSen) {
      return I18n.t(lang, 'price_from', { p: base }, sheetText);
    }
    return base;
  }

  function renderProductTile(doc, item, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = state.catalogue && state.catalogue.text;
    var title = localizedName(item, lang);
    var tag = null;
    if (item.isSoldOut) {
      tag = d.el('span', { className: 'tag sold', text: I18n.t(lang, 'sold_out', null, text) });
    } else if (item.lowStockTag) {
      var lowLabel = I18n.t(lang, 'only_left', { n: item.lowStockTag.available }, text);
      if (item.lowStockTag.variant_label) lowLabel += ' · ' + item.lowStockTag.variant_label;
      tag = d.el('span', { className: 'tag low', text: lowLabel });
    }

    var firstImg = item.images && item.images[0];
    var media = firstImg ? d.pictureEl(firstImg.url, lang === 'zh' ? firstImg.alt_zh : firstImg.alt_en, '', false, '(min-width: 900px) 280px, (min-width: 640px) 33vw, 50vw') : null;

    return d.el('button', {
      className: 'tile',
      type: 'button',
      'data-action': 'open-product',
      'data-item-id': item.item_id
    },
      d.el('div', { className: 'art' },
        tag,
        media || (title ? title.charAt(0) : '•')
      ),
      d.el('div', { className: 'pname', text: title }),
      d.el('div', { className: 'price', text: formatItemPrice(item, lang, text) })
    );
  }

  function renderBundleTile(doc, bundle, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var cat = state.catalogue || {};
    var text = cat.text;
    var title = localizedName(bundle, lang);
    var soldOut = !bundle.sellable || !bundle.available;
    var savingsSen = Number(bundle.savings_sen) || 0;
    var tag = null;
    if (soldOut) {
      tag = d.el('span', { className: 'tag sold', text: I18n.t(lang, 'sold_out', null, text) });
    } else if (savingsSen > 0) {
      tag = d.el('span', { className: 'tag save', text: I18n.t(lang, 'bundle_save', { amount: I18n.formatRM(savingsSen) }, text) });
    }

    var imgs = State.buildBundleImages(bundle, cat);
    var artChild;
    if (imgs.length >= 2) {
      artChild = d.el('div', { className: 'bundle-collage' },
        imgs.slice(0, 2).map(function (im) {
          return d.pictureEl(im.url, lang === 'zh' ? im.alt_zh : im.alt_en, '', false, '(min-width: 900px) 150px, 25vw');
        })
      );
    } else if (imgs.length === 1) {
      artChild = d.pictureEl(imgs[0].url, lang === 'zh' ? imgs[0].alt_zh : imgs[0].alt_en, '', false, '(min-width: 900px) 280px, (min-width: 640px) 33vw, 50vw');
    } else {
      artChild = title ? title.charAt(0) : '•';
    }

    return d.el('button', {
      className: 'tile tile-bundle',
      type: 'button',
      'data-action': 'open-bundle',
      'data-bundle-id': bundle.bundle_id
    },
      d.el('div', { className: 'art' },
        tag,
        artChild
      ),
      d.el('div', { className: 'pname', text: title }),
      d.el('div', { className: 'price bundle-price-row' },
        d.el('span', { text: I18n.formatRM(bundle.price_sen) }),
        savingsSen > 0 && bundle.min_retail_sen > bundle.price_sen
          ? d.el('span', { className: 'price-strike small muted', text: I18n.formatRM(bundle.min_retail_sen) })
          : null
      )
    );
  }

  function renderShopHome(doc, state) {
    if (state.catalogueLoading && !state.catalogue) {
      return renderShopSkeleton(doc, state);
    }

    var d = createDomHelper(doc);
    var lang = state.lang;
    var cat = state.catalogue || { collections: [], skus: [], announcements: [], text: {}, shop: { state: 'open' } };
    var text = cat.text || {};
    var pickupText = (text.pickup_bar && text.pickup_bar[lang]) || I18n.t(lang, 'pickup_bar', null, text);

    var anns = Array.isArray(cat.announcements) ? cat.announcements : [];
    var textAnns = anns.filter(function (a) { return !a.photo; });

    var shopState = (cat.shop && cat.shop.state) || 'open';
    var shopBanner = null;
    if (shopState === 'closed' || shopState === 'paused') {
      var shopMsg = resolveShopStatusMessage(shopState, cat.shop && cat.shop.message, lang, text);
      shopBanner = d.el('div', { className: 'notice warn shop-status-banner', role: 'status' },
        d.el('div', { className: 'wrap', text: shopMsg })
      );
    }

    var hero = renderHeroCarousel(doc, state, cat, text);
    var carouselSection = hero.section;
    var hasVisibleH1 = hero.hasVisibleH1;

    var allItems = State.groupCatalogueItems(cat);
    var cols = Array.isArray(cat.collections) ? cat.collections.slice().sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); }) : [];
    var rooms = [];
    var lastRoomHasBanner = false;
    for (var c = 0; c < cols.length; c++) {
      var col = cols[c];
      var colItems = allItems.filter(function (it) { return it.collection_id === col.collection_id; });
      if (colItems.length === 0) continue;
      var bannerCfg = getCollectionBanner(col);
      lastRoomHasBanner = Boolean(bannerCfg);
      var roomCls = 'room';
      if (bannerCfg) roomCls += ' has-banner';
      else if (col.collection_id === 'shiguang') roomCls += ' sg';
      else if (col.collection_id === 'gongming') roomCls += ' gm';

      if (bannerCfg) {
        var colTitle = localizedName(col, lang);
        var logoNode = bannerCfg.logo
          ? d.el('div', { className: 'room-logo-col' },
              d.el('img', {
                className: 'room-logo-img',
                src: bannerCfg.logo,
                alt: '',
                width: bannerCfg.logoWidth ? String(bannerCfg.logoWidth) : null,
                height: bannerCfg.logoHeight ? String(bannerCfg.logoHeight) : null,
                loading: 'lazy',
                decoding: 'async'
              })
            )
          : null;
        rooms.push(d.el('section', { className: roomCls, id: 'col-' + col.collection_id, 'data-banner-collection': col.collection_id },
          d.el('picture', { className: 'room-bg-pic', 'aria-hidden': 'true' },
            d.el('source', {
              media: '(min-width: 900px)',
              srcset: bannerCfg.wide,
              width: bannerCfg.wideWidth ? String(bannerCfg.wideWidth) : null,
              height: bannerCfg.wideHeight ? String(bannerCfg.wideHeight) : null
            }),
            d.el('img', {
              className: 'room-bg-img',
              src: bannerCfg.mobile,
              alt: '',
              width: bannerCfg.mobileWidth ? String(bannerCfg.mobileWidth) : null,
              height: bannerCfg.mobileHeight ? String(bannerCfg.mobileHeight) : null,
              loading: 'lazy',
              decoding: 'async'
            })
          ),
          d.el('div', { className: 'room-body' },
            d.el('div', { className: 'wrap' },
              d.el('div', { className: 'room-layout' },
                logoNode,
                d.el('div', { className: 'room-main' },
                  d.el('h2', { className: 'banner', text: colTitle }),
                  d.el('div', { className: 'grid' }, colItems.map(function (it) { return renderProductTile(doc, it, state); }))
                )
              )
            )
          )
        ));
      } else {
        rooms.push(d.el('section', { className: roomCls, id: 'col-' + col.collection_id },
          d.el('div', { className: 'wrap' },
            d.el('h2', { className: 'banner', text: localizedName(col, lang) }),
            d.el('div', { className: 'grid' }, colItems.map(function (it) { return renderProductTile(doc, it, state); }))
          )
        ));
      }
    }

    var allBundles = Array.isArray(cat.bundles)
      ? cat.bundles.slice().sort(function (a, b) { return (Number(a.sort) || 0) - (Number(b.sort) || 0); })
      : [];
    if (allBundles.length > 0) {
      lastRoomHasBanner = false;
      rooms.push(d.el('section', { className: 'room room-bundles', id: 'col-bundles' },
        d.el('div', { className: 'wrap' },
          d.el('h2', { className: 'banner', text: I18n.t(lang, 'bundles_heading', null, text) }),
          d.el('div', { className: 'grid' }, allBundles.map(function (b) { return renderBundleTile(doc, b, state); }))
        )
      ));
    }

    var count = cartCount(state.cart);
    var total = cartTotalSen(state.cart, cat);
    var stickyBar = count > 0
      ? d.el('div', { className: 'cartbar' },
          d.el('div', { className: 'wrap row between' },
            d.el('b', { text: I18n.t(lang, 'items', { n: count }, text) + ' · ' + I18n.formatRM(total) }),
            d.el('button', { type: 'button', className: 'btn', 'data-action': 'open-cart' }, I18n.t(lang, 'cart', null, text))
          )
        )
      : null;

    var topAnn = textAnns.length > 0
      ? d.el('div', { className: 'sale-banner', text: (lang === 'zh' ? (textAnns[0].title_zh || textAnns[0].body_zh) : (textAnns[0].title_en || textAnns[0].body_en)) })
      : null;

    return d.el('div', null,
      renderHeader(doc, state),
      d.el('main', { className: 'shop-main' + (lastRoomHasBanner ? ' ends-with-banner' : '') },
        d.el('div', { className: 'pickupbar', text: pickupText }),
        topAnn,
        state.catalogueError ? d.el('div', { className: 'wrap' }, renderErrorBanner(doc, lang, state.catalogueError, null, text)) : null,
        shopBanner,
        !hasVisibleH1 ? d.el('h1', { className: 'sr-only', text: I18n.t(lang, 'brand', null, text) + ' · ' + I18n.t(lang, 'shop', null, text) }) : null,
        carouselSection,
        rooms.length > 0 ? rooms : d.el('div', { className: 'wrap muted', text: I18n.t(lang, 'no_items', null, text) })
      ),
      stickyBar,
      renderFooter(doc, state)
    );
  }

  function renderProductSheet(doc, state, item) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var cat = state.catalogue || {};
    var text = cat.text || {};
    var sheet = state.productSheet || { itemId: item.item_id, skuId: null, qty: 1, galleryIndex: 0 };
    var selectedSku = null;
    for (var i = 0; i < item.variants.length; i++) {
      if (item.variants[i].sku_id === sheet.skuId) { selectedSku = item.variants[i]; break; }
    }
    if (!selectedSku && item.variants.length === 1) selectedSku = item.variants[0];

    var shopClosedOrPaused = cat.shop && (cat.shop.state === 'closed' || cat.shop.state === 'paused');
    var unitPrice = selectedSku && typeof selectedSku.price_sen === 'number' ? selectedSku.price_sen : item.minPriceSen;
    var maxQty = selectedSku ? Math.max(0, Number(selectedSku.available) || 0) : item.totalAvailable;
    var qty = Math.max(1, Math.min(sheet.qty || 1, Math.max(1, maxQty)));
    var canAdd = Boolean(selectedSku && selectedSku.sellable && maxQty > 0 && !shopClosedOrPaused);

    var images = item.images && item.images.length > 0 ? item.images : [null];
    var hasMultiImages = images.length > 1;
    var gIdx = Math.max(0, Math.min(sheet.galleryIndex || 0, images.length - 1));
    var slides = images.map(function (im, idx) {
      return d.el('div', { className: 'gallery-slide' },
        im ? d.pictureEl(im.url, lang === 'zh' ? im.alt_zh : im.alt_en, '', idx === 0, '260px') : localizedName(item, lang).charAt(0)
      );
    });
    var gDots = images.length > 1
      ? d.el('div', { className: 'gallery-dots' },
          images.map(function (_im, idx) {
            return d.el('button', {
              type: 'button',
              className: 'dot-btn',
              'data-action': 'gallery-dot',
              'data-index': String(idx),
              'aria-current': idx === gIdx ? 'true' : 'false',
              'aria-label': I18n.t(lang, 'gallery_image', { n: idx + 1 }, text)
            }, d.el('span', { className: 'dot-pip' }));
          })
        )
      : null;

    var sizeSection = null;
    if (item.variants.length > 1 || (item.variants[0] && item.variants[0].variant_label)) {
      var sgRows = (cat.size_guides && item.size_guide_key && Array.isArray(cat.size_guides[item.size_guide_key]))
        ? cat.size_guides[item.size_guide_key]
        : null;
      sizeSection = d.el('div', { className: 'stack-sm' },
        d.el('div', { className: 'row between' },
          d.el('b', { text: I18n.t(lang, 'size', null, text) }),
          sgRows
            ? d.el('button', {
                type: 'button',
                className: 'text-link-btn',
                'data-action': 'toggle-size-guide',
                'aria-expanded': sheet.showSizeGuide ? 'true' : 'false'
              }, I18n.t(lang, 'size_guide', null, text))
            : null
        ),
        d.el('div', { className: 'sizes' },
          item.variants.map(function (v) {
            var out = !v.sellable || Number(v.available) <= 0;
            var low = !out && Number(v.available) <= 5;
            return d.el('button', {
              type: 'button',
              className: 'size',
              disabled: out,
              'data-action': 'select-sku',
              'data-sku-id': v.sku_id,
              'aria-pressed': selectedSku && selectedSku.sku_id === v.sku_id ? 'true' : 'false'
            },
              d.el('span', { text: v.variant_label || v.sku_id }),
              low ? d.el('div', { className: 'small', text: I18n.t(lang, 'only_left', { n: v.available }, text) }) : null
            );
          })
        ),
        (sgRows && sheet.showSizeGuide)
          ? d.el('table', { className: 'size-table' },
              d.el('thead', null,
                d.el('tr', null,
                  d.el('th', { text: I18n.t(lang, 'size_col', null, text) }),
                  d.el('th', { text: I18n.t(lang, 'chest_col', null, text) }),
                  d.el('th', { text: I18n.t(lang, 'length_col', null, text) }),
                  d.el('th', { text: I18n.t(lang, 'notes_col', null, text) })
                )
              ),
              d.el('tbody', null,
                sgRows.map(function (r) {
                  return d.el('tr', null,
                    d.el('td', { text: r.size }),
                    d.el('td', { text: r.chest_cm }),
                    d.el('td', { text: r.length_cm }),
                    d.el('td', { text: lang === 'zh' ? (r.notes_zh || r.notes_en || '') : (r.notes_en || r.notes_zh || '') })
                  );
                })
              )
            )
          : null
      );
    }

    var desc = lang === 'zh' ? (item.description_zh || item.description_en) : (item.description_en || item.description_zh);

    var shopState = cat.shop && cat.shop.state;
    var addBtnLabel;
    if (item.isSoldOut) {
      addBtnLabel = I18n.t(lang, 'sold_out', null, text);
    } else if (shopState === 'closed') {
      addBtnLabel = I18n.t(lang, 'shop_closed_btn', null, text);
    } else if (shopState === 'paused') {
      addBtnLabel = I18n.t(lang, 'shop_paused_btn', null, text);
    } else if (!selectedSku) {
      addBtnLabel = I18n.t(lang, 'select_size', null, text);
    } else if (!selectedSku.sellable || maxQty <= 0) {
      addBtnLabel = I18n.t(lang, 'sold_out', null, text);
    } else {
      addBtnLabel = I18n.t(lang, 'add', null, text);
    }

    var priceMeta = qty > 1 ? (I18n.formatRM(unitPrice) + ' × ' + qty) : '';

    return d.el('div', null,
      d.el('div', { className: 'scrim', 'data-action': 'close-overlay' }),
      d.el('div', { className: 'sheet sheet-product', role: 'dialog', 'aria-modal': 'true', 'aria-label': localizedName(item, lang), tabindex: '-1', id: 'product-dialog' },
        d.el('div', { className: 'sheet-head' },
          d.el('div', { className: 'grab' }),
          d.el('div', { className: 'row between' },
            d.el('h2', { text: localizedName(item, lang) }),
            d.el('button', { type: 'button', className: 'icon-btn', 'data-action': 'close-overlay', 'aria-label': I18n.t(lang, 'close', null, text) }, '✕')
          )
        ),
        d.el('div', { className: 'sheet-body stack' },
          d.el('div', {
            className: 'gallery-track',
            id: 'product-gallery',
            tabindex: hasMultiImages ? '0' : null,
            role: hasMultiImages ? 'region' : null,
            'aria-roledescription': hasMultiImages ? I18n.t(lang, 'carousel_role', null, text) : null,
            'aria-label': localizedName(item, lang)
          }, slides),
          gDots,
          desc ? d.el('p', { className: 'muted', text: desc }) : null,
          item.materials ? d.el('div', { className: 'small muted', text: I18n.t(lang, 'materials', null, text) + ': ' + item.materials }) : null,
          sizeSection,
          (function () {
            var matchingBundles = State.findBundlesForItem(item.item_id, cat);
            if (matchingBundles.length === 0) return null;
            var best = matchingBundles.slice().sort(function (a, b) { return (Number(b.savings_sen) || 0) - (Number(a.savings_sen) || 0); })[0];
            if (!best || !(Number(best.savings_sen) > 0)) return null;
            return d.el('div', { className: 'bundle-upsell row between' },
              d.el('div', { className: 'stack-xs' },
                d.el('b', { className: 'small', text: I18n.t(lang, 'bundle_upsell_title', { amount: I18n.formatRM(best.savings_sen) }, text) }),
                d.el('span', { className: 'small muted', text: localizedName(best, lang) + ' · ' + I18n.formatRM(best.price_sen) })
              ),
              d.el('button', {
                type: 'button',
                className: 'btn alt btn-sm',
                'data-action': 'open-bundle',
                'data-bundle-id': best.bundle_id
              }, I18n.t(lang, 'bundle_upsell_cta', null, text))
            );
          })(),
          d.el('div', { className: 'row between' },
            d.el('b', { text: I18n.t(lang, 'qty', null, text) }),
            d.el('div', { className: 'step' },
              d.el('button', { type: 'button', disabled: qty <= 1, 'data-action': 'product-qty', 'data-delta': '-1', 'aria-label': I18n.t(lang, 'qty_dec', null, text) }, '−'),
              d.el('b', { text: String(qty) }),
              d.el('button', { type: 'button', disabled: maxQty <= 0 || qty >= maxQty, 'data-action': 'product-qty', 'data-delta': '1', 'aria-label': I18n.t(lang, 'qty_inc', null, text) }, '+')
            )
          ),
          sheet.msg ? d.el('div', { className: 'notice warn', role: 'status', text: sheet.msg }) : null
        ),
        d.el('div', { className: 'sheet-foot' },
          d.el('div', { className: 'sheet-foot-price' },
            d.el('b', { className: 'sheet-price', text: I18n.formatRM(unitPrice * qty) }),
            priceMeta ? d.el('span', { className: 'small muted', text: priceMeta }) : null
          ),
          d.el('button', {
            type: 'button',
            className: 'btn sheet-add-btn',
            disabled: !canAdd,
            'data-action': 'add-to-cart'
          }, addBtnLabel)
        )
      )
    );
  }

  function renderBundleSheet(doc, state, bundle) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var cat = state.catalogue || {};
    var text = cat.text || {};
    var sheet = state.bundleSheet || { bundleId: bundle.bundle_id, selections: {}, msg: null };
    var selections = sheet.selections || {};
    var cartCounts = State.getCartSkuCounts(state.cart);
    var pricing = State.computeBundleSelectionPricing(bundle, selections);
    var shopState = cat.shop && cat.shop.state;
    var shopClosedOrPaused = shopState === 'closed' || shopState === 'paused';
    var bundleSoldOut = !bundle.sellable || !bundle.available;
    var canAdd = Boolean(pricing.complete && !bundleSoldOut && !shopClosedOrPaused);

    var title = localizedName(bundle, lang);
    var desc = lang === 'zh' ? (bundle.description_zh || bundle.description_en) : (bundle.description_en || bundle.description_zh);
    var imgs = State.buildBundleImages(bundle, cat);
    var mediaStrip = imgs.length > 0
      ? d.el('div', { className: 'bundle-sheet-media' },
          imgs.map(function (im, idx) {
            return d.el('div', { className: 'bundle-media-item' },
              d.pictureEl(im.url, lang === 'zh' ? im.alt_zh : im.alt_en, '', idx === 0, '180px')
            );
          })
        )
      : null;

    var comps = Array.isArray(bundle.components)
      ? bundle.components.slice().sort(function (a, b) { return (Number(a.component_index) || 0) - (Number(b.component_index) || 0); })
      : [];
    var itemsById = {};
    State.groupCatalogueItems(cat).forEach(function (it) { itemsById[it.item_id] = it; });

    var slotGroups = comps.map(function (comp) {
      var cIdx = String(comp.component_index);
      var itemObj = itemsById[comp.item_id];
      var compTitle = (lang === 'zh' ? (comp.label_zh || comp.label_en) : (comp.label_en || comp.label_zh)) ||
        (itemObj ? localizedName(itemObj, lang) : comp.item_id);
      var chosenSku = selections[cIdx] || '';
      var opts = Array.isArray(comp.options) ? comp.options : [];
      return d.el('div', { className: 'bundle-slot-group stack-sm', 'data-component-index': cIdx },
        d.el('div', { className: 'row between' },
          d.el('b', { text: comp.component_index + '. ' + compTitle }),
          itemObj && compTitle !== localizedName(itemObj, lang)
            ? d.el('span', { className: 'small muted', text: localizedName(itemObj, lang) })
            : null
        ),
        d.el('div', { className: 'sizes' },
          opts.map(function (opt) {
            var remaining = State.getBundleComponentRemaining(bundle, selections, comp.component_index, opt.sku_id, cartCounts);
            var isSelected = chosenSku === opt.sku_id;
            var out = remaining <= 0 && !isSelected;
            var label = (opt.variant_label && opt.variant_label.trim()) ? opt.variant_label : (itemObj ? localizedName(itemObj, lang) : opt.sku_id);
            return d.el('button', {
              type: 'button',
              className: 'size',
              disabled: out,
              'data-action': 'select-bundle-sku',
              'data-component-index': cIdx,
              'data-sku-id': opt.sku_id,
              'aria-pressed': isSelected ? 'true' : 'false'
            },
              d.el('span', { text: label }),
              out
                ? d.el('div', { className: 'small', text: I18n.t(lang, 'bundle_option_sold_out', null, text) })
                : (remaining <= 5 ? d.el('div', { className: 'small', text: I18n.t(lang, 'only_left', { n: remaining }, text) }) : null)
            );
          })
        )
      );
    });

    var addBtnLabel;
    if (bundleSoldOut) addBtnLabel = I18n.t(lang, 'sold_out', null, text);
    else if (shopState === 'closed') addBtnLabel = I18n.t(lang, 'shop_closed_btn', null, text);
    else if (shopState === 'paused') addBtnLabel = I18n.t(lang, 'shop_paused_btn', null, text);
    else if (!pricing.complete) addBtnLabel = I18n.t(lang, 'bundle_select_all', null, text);
    else addBtnLabel = I18n.t(lang, 'bundle_add', null, text);

    return d.el('div', null,
      d.el('div', { className: 'scrim', 'data-action': 'close-overlay' }),
      d.el('div', { className: 'sheet sheet-product sheet-bundle', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1', id: 'bundle-dialog' },
        d.el('div', { className: 'sheet-head' },
          d.el('div', { className: 'grab' }),
          d.el('div', { className: 'row between' },
            d.el('div', { className: 'row' },
              d.el('span', { className: 'bundle-pill', text: I18n.t(lang, 'bundle_badge', null, text) }),
              d.el('h2', { text: title })
            ),
            d.el('button', { type: 'button', className: 'icon-btn', 'data-action': 'close-overlay', 'aria-label': I18n.t(lang, 'close', null, text) }, '✕')
          )
        ),
        d.el('div', { className: 'sheet-body stack' },
          mediaStrip,
          desc ? d.el('p', { className: 'muted', text: desc }) : null,
          d.el('div', { className: 'small muted', text: I18n.t(lang, 'bundle_includes', null, text) }),
          slotGroups,
          sheet.msg ? d.el('div', { className: 'notice warn', role: 'status', text: sheet.msg }) : null
        ),
        d.el('div', { className: 'sheet-foot' },
          d.el('div', { className: 'sheet-foot-price' },
            d.el('b', { className: 'sheet-price', text: I18n.formatRM(pricing.priceSen) }),
            pricing.savingsSen > 0
              ? d.el('span', { className: 'small bundle-save-inline', text: I18n.t(lang, 'bundle_save', { amount: I18n.formatRM(pricing.savingsSen) }, text) + (pricing.retailSen > pricing.priceSen ? ' · ' + I18n.t(lang, 'bundle_retail_was', { amount: I18n.formatRM(pricing.retailSen) }, text) : '') })
              : null
          ),
          d.el('button', {
            type: 'button',
            className: 'btn sheet-add-btn',
            disabled: !canAdd,
            'data-action': 'add-bundle-to-cart'
          }, addBtnLabel)
        )
      )
    );
  }

  function renderCartSheet(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var cat = state.catalogue || { skus: [], bundles: [], text: {} };
    var text = cat.text || {};
    var skusById = {};
    var bundlesById = {};
    var itemImageByItemId = {};
    var skus = Array.isArray(cat.skus) ? cat.skus : [];
    var catBundles = Array.isArray(cat.bundles) ? cat.bundles : [];
    for (var i = 0; i < skus.length; i++) {
      var s = skus[i];
      skusById[s.sku_id] = s;
      if (s.item_id && !itemImageByItemId[s.item_id] && Array.isArray(s.images)) {
        for (var j = 0; j < s.images.length; j++) {
          if (s.images[j] && State.isSafePhotoPath(s.images[j].url)) {
            itemImageByItemId[s.item_id] = s.images[j];
            break;
          }
        }
      }
    }
    for (var b = 0; b < catBundles.length; b++) bundlesById[catBundles[b].bundle_id] = catBundles[b];

    var totals = State.computeCartTotals(state.cart, cat);
    var hasStockWarning = totals.hasStockWarning;
    var skuCounts = totals.skuCounts;

    var lines = (state.cart || []).map(function (line, idx) {
      if (line && line.type === 'bundle') {
        var bObj = bundlesById[line.bundle_id];
        var bTitle = bObj ? localizedName(bObj, lang) : (lang === 'zh' ? (line.name_zh || line.bundle_id) : (line.name_en || line.name_zh || line.bundle_id));
        var bPrice = bObj && typeof bObj.price_sen === 'number' ? bObj.price_sen : (Number(line.price_sen) || 0);
        var bComps = Array.isArray(line.components) ? line.components : [];
        var bRetail = 0;
        var compLabels = bComps.map(function (c) {
          var cs = skusById[c.sku_id];
          bRetail += cs && typeof cs.price_sen === 'number' ? cs.price_sen : (Number(c.unit_price_sen) || 0);
          var baseName = cs ? localizedName(cs, lang) : (c.sku_id || '');
          var vLabel = cs ? cs.variant_label : (c.variant_label || '');
          return baseName + formatVariantSuffix(vLabel);
        });
        var bSavings = Math.max(0, bRetail - bPrice);
        var bImgs = bObj ? State.buildBundleImages(bObj, cat) : [];
        var bThumb = bImgs[0]
          ? d.pictureEl(bImgs[0].url, lang === 'zh' ? (bImgs[0].alt_zh || bTitle) : (bImgs[0].alt_en || bTitle), '', true, '52px', { width: 52, height: 65 })
          : null;

        return d.el('div', { className: 'card cart-line cart-line-bundle' },
          d.el('div', { className: 'cart-thumb' }, bThumb || (bTitle ? bTitle.charAt(0) : '•')),
          d.el('div', { className: 'cart-line-body' },
            d.el('div', { className: 'row between cart-line-top' },
              d.el('div', { className: 'cart-line-info' },
                d.el('div', { className: 'row' },
                  d.el('span', { className: 'bundle-pill', text: I18n.t(lang, 'bundle_badge', null, text) }),
                  d.el('b', { text: bTitle })
                ),
                d.el('div', { className: 'muted small', text: compLabels.join(' · ') }),
                bSavings > 0 ? d.el('div', { className: 'small bundle-save-inline', text: I18n.t(lang, 'bundle_save', { amount: I18n.formatRM(bSavings) }, text) }) : null
              ),
              d.el('button', {
                type: 'button',
                className: 'icon-btn icon-btn-sm icon-btn-danger',
                'data-action': 'remove-cart-line',
                'data-index': String(idx),
                'aria-label': I18n.t(lang, 'remove_item_named', { item: bTitle }, text)
              }, '✕')
            ),
            d.el('div', { className: 'row between cart-line-foot' },
              d.el('span', { className: 'small muted', text: '× 1' }),
              d.el('b', { className: 'cart-line-sub', text: I18n.formatRM(bPrice) })
            )
          )
        );
      }

      var sku = skusById[line.sku_id];
      var unitSen = sku && typeof sku.price_sen === 'number' ? sku.price_sen : (line.unit_price_sen || 0);
      var avail = sku ? Number(sku.available) : 99;
      var aggQty = skuCounts[line.sku_id] || line.qty;
      var title = sku ? localizedName(sku, lang) : (line.name_zh || line.sku_id);
      if (sku) title += formatVariantSuffix(sku.variant_label);
      var firstImg = null;
      if (sku && Array.isArray(sku.images)) {
        for (var k = 0; k < sku.images.length; k++) {
          if (sku.images[k] && State.isSafePhotoPath(sku.images[k].url)) {
            firstImg = sku.images[k];
            break;
          }
        }
      }
      if (!firstImg && sku && sku.item_id && itemImageByItemId[sku.item_id]) {
        firstImg = itemImageByItemId[sku.item_id];
      }
      var thumbMedia = firstImg
        ? d.pictureEl(firstImg.url, lang === 'zh' ? (firstImg.alt_zh || title) : (firstImg.alt_en || title), '', true, '52px', { width: 52, height: 65 })
        : null;

      return d.el('div', { className: 'card cart-line' },
        d.el('div', { className: 'cart-thumb' }, thumbMedia || (title ? title.charAt(0) : '•')),
        d.el('div', { className: 'cart-line-body' },
          d.el('div', { className: 'row between cart-line-top' },
            d.el('div', { className: 'cart-line-info' },
              d.el('b', { text: title }),
              d.el('div', { className: 'muted small', text: I18n.formatRM(unitSen) })
            ),
            d.el('button', {
              type: 'button',
              className: 'icon-btn icon-btn-sm icon-btn-danger',
              'data-action': 'remove-cart-line',
              'data-index': String(idx),
              'aria-label': I18n.t(lang, 'remove_item_named', { item: title }, text)
            }, '✕')
          ),
          d.el('div', { className: 'row between cart-line-foot' },
            d.el('div', { className: 'step step-sm' },
              d.el('button', {
                type: 'button',
                'data-action': 'cart-qty',
                'data-index': String(idx),
                'data-delta': '-1',
                'aria-label': I18n.t(lang, 'qty_dec_named', { item: title }, text)
              }, '−'),
              d.el('b', { text: String(line.qty) }),
              d.el('button', {
                type: 'button',
                disabled: Boolean(sku && (!sku.sellable || aggQty >= avail)),
                'data-action': 'cart-qty',
                'data-index': String(idx),
                'data-delta': '1',
                'aria-label': I18n.t(lang, 'qty_inc_named', { item: title }, text)
              }, '+')
            ),
            d.el('b', { className: 'cart-line-sub', text: I18n.formatRM(unitSen * line.qty) })
          )
        )
      );
    });

    var upsellBundle = State.findCartBundleUpsell(state.cart, cat);
    var upsellNode = upsellBundle
      ? d.el('div', { className: 'bundle-upsell row between' },
          d.el('div', { className: 'stack-xs' },
            d.el('b', { className: 'small', text: I18n.t(lang, 'bundle_upsell_title', { amount: I18n.formatRM(upsellBundle.savings_sen) }, text) }),
            d.el('span', { className: 'small muted', text: localizedName(upsellBundle, lang) + ' · ' + I18n.formatRM(upsellBundle.price_sen) })
          ),
          d.el('button', {
            type: 'button',
            className: 'btn alt btn-sm',
            'data-action': 'open-bundle',
            'data-bundle-id': upsellBundle.bundle_id
          }, I18n.t(lang, 'bundle_upsell_cta', null, text))
        )
      : null;

    return d.el('div', null,
      d.el('div', { className: 'scrim', 'data-action': 'close-overlay' }),
      d.el('div', { className: 'sheet stack', role: 'dialog', 'aria-modal': 'true', 'aria-label': I18n.t(lang, 'cart', null, text), tabindex: '-1', id: 'cart-dialog' },
        d.el('div', { className: 'grab' }),
        d.el('div', { className: 'row between' },
          d.el('h2', { text: I18n.t(lang, 'cart', null, text) }),
          d.el('button', { type: 'button', className: 'icon-btn', 'data-action': 'close-overlay', 'aria-label': I18n.t(lang, 'close', null, text) }, '✕')
        ),
        lines.length > 0
          ? d.el('div', { className: 'stack' },
              hasStockWarning ? d.el('div', { className: 'notice warn', role: 'status', text: I18n.t(lang, 'stock_dropped', null, text) }) : null,
              lines,
              upsellNode,
              d.el('div', { className: 'row between' },
                d.el('b', { text: I18n.t(lang, 'total', null, text) }),
                d.el('b', { className: 'amount-sm', text: I18n.formatRM(totals.totalSen) })
              ),
              d.el('div', { className: 'muted small', text: (text.pickup_bar && text.pickup_bar[lang]) || I18n.t(lang, 'pickup_bar', null, text) }),
              d.el('button', { type: 'button', className: 'btn block', 'data-action': 'go-checkout' }, I18n.t(lang, 'checkout', null, text))
            )
          : d.el('div', { className: 'cart-empty stack' },
              d.el('p', { className: 'muted', text: I18n.t(lang, 'empty_cart', null, text) + ' — ' + I18n.t(lang, 'empty_cart_sub', null, text) }),
              d.el('button', { type: 'button', className: 'btn block', 'data-action': 'close-overlay' }, I18n.t(lang, 'browse_merch', null, text))
            )
      )
    );
  }

  function renderSlotButtons(doc, slots, selectedSlotId, lang, sheetText, opts) {
    var d = createDomHelper(doc);
    var currentSlotId = opts && opts.currentSlotId ? opts.currentSlotId : null;
    if (!slots || slots.length === 0) {
      return d.el('div', { className: 'notice warn', text: I18n.t(lang, 'no_slots', null, sheetText) });
    }
    return d.el('div', { className: 'stack-sm' },
      slots.map(function (s) {
        var left = Number(s.spaces_left) || 0;
        var isCurrent = Boolean(currentSlotId && s.slot_id === currentSlotId);
        var isSelected = !isCurrent && selectedSlotId === s.slot_id;
        var isDisabled = left <= 0 || isCurrent;
        var label = I18n.formatSlotLabel(s);
        var meta = (left > 0 ? I18n.t(lang, 'spaces_left', { n: left }, sheetText) : I18n.t(lang, 'e_SLOT_FULL', null, sheetText)) +
          ' · ' + I18n.t(lang, 'slot_cutoff', { t: I18n.formatKLTime(s.booking_cutoff, lang) }, sheetText) +
          (isCurrent ? ' · ' + I18n.t(lang, 'current_slot', null, sheetText) : '');
        return d.el('button', {
          type: 'button',
          className: 'slot',
          disabled: isDisabled,
          'data-action': 'select-slot',
          'data-slot-id': s.slot_id,
          'aria-pressed': isSelected ? 'true' : 'false'
        },
          d.el('span', { className: 'slot-indicator', 'aria-hidden': 'true', text: isSelected ? '✓' : '' }),
          d.el('span', { className: 'slot-body' },
            d.el('b', { text: label }),
            d.el('span', { className: 'small muted', text: meta })
          )
        );
      })
    );
  }

  function renderCheckout(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var cat = state.catalogue || { slots: [], skus: [], text: {}, policy_version: '2026-10-a' };
    var text = cat.text || {};
    var f = state.form || {};
    var e = state.formErrors || {};
    var skusById = {};
    var bundlesById = {};
    (cat.skus || []).forEach(function (s) { skusById[s.sku_id] = s; });
    (cat.bundles || []).forEach(function (b) { bundlesById[b.bundle_id] = b; });

    var quoteTotal = state.priceChangedQuote ? state.priceChangedQuote.total_sen : cartTotalSen(state.cart, cat);
    var quoteLines = (state.cart || []).map(function (l) {
      if (l && l.type === 'bundle') {
        var bObj = bundlesById[l.bundle_id];
        var bPrice = bObj && typeof bObj.price_sen === 'number' ? bObj.price_sen : (Number(l.price_sen) || 0);
        if (state.priceChangedQuote && Array.isArray(state.priceChangedQuote.bundles)) {
          var qb = state.priceChangedQuote.bundles.find(function (x) { return x.bundle_id === l.bundle_id; });
          if (qb && typeof qb.price_sen === 'number') bPrice = qb.price_sen;
        }
        var bName = bObj ? localizedName(bObj, lang) : (lang === 'zh' ? (l.name_zh || l.bundle_id) : (l.name_en || l.name_zh || l.bundle_id));
        var compText = (l.components || []).map(function (c) {
          var cs = skusById[c.sku_id];
          var nm = cs ? localizedName(cs, lang) : c.sku_id;
          return nm + formatVariantSuffix(cs ? cs.variant_label : c.variant_label);
        }).join(' · ');
        return d.el('div', { className: 'stack-xs' },
          d.el('div', { className: 'row between' },
            d.el('span', null,
              d.el('span', { className: 'bundle-pill', text: I18n.t(lang, 'bundle_badge', null, text) }),
              ' ' + bName
            ),
            d.el('span', { text: I18n.formatRM(bPrice) })
          ),
          compText ? d.el('div', { className: 'small muted', text: compText }) : null
        );
      }
      var sku = skusById[l.sku_id];
      var unitSen = sku && typeof sku.price_sen === 'number' ? sku.price_sen : (l.unit_price_sen || 0);
      if (state.priceChangedQuote && Array.isArray(state.priceChangedQuote.lines)) {
        var found = state.priceChangedQuote.lines.find(function (ql) { return ql.sku_id === l.sku_id; });
        if (found) unitSen = found.unit_price_sen;
      }
      var title = sku ? localizedName(sku, lang) : l.sku_id;
      if (sku) title += formatVariantSuffix(sku.variant_label);
      return d.el('div', { className: 'row between' },
        d.el('span', { text: title + ' × ' + l.qty }),
        d.el('span', { text: I18n.formatRM(unitSen * l.qty) })
      );
    });

    return d.el('div', null,
      renderHeader(doc, state),
      d.el('main', { className: 'flow-wrap stack' },
        d.el('div', { className: 'faq-page-back' },
          d.el('a', { className: 'back-link', href: '/', 'data-nav': '/' }, '← ' + I18n.t(lang, 'home', null, text))
        ),
        renderFlowSteps(d, lang, 1, text),
        d.el('h1', { text: I18n.t(lang, 'checkout', null, text) }),
        e._top ? renderErrorBanner(doc, lang, e._code || 'INVALID_INPUT', e._top, text) : null,
        state.checkoutStatus === 'checking'
          ? d.el('div', { className: 'notice info', role: 'status', text: I18n.t(lang, 'checking', null, text) })
          : null,
        state.checkoutStatus === 'unknown'
          ? d.el('div', { className: 'notice warn stack-sm', role: 'status' },
              d.el('div', { text: I18n.t(lang, 'e_OFFLINE', null, text) }),
              d.el('button', { type: 'button', className: 'btn', 'data-action': 'retry-checkout' }, I18n.t(lang, 'retry_check', null, text))
            )
          : null,
        state.priceChangedQuote
          ? d.el('div', { className: 'notice warn stack-sm', role: 'alert' },
              d.el('div', { text: I18n.t(lang, 'e_PRICE_CHANGED', null, text) + ' (' + I18n.formatRM(state.priceChangedQuote.total_sen) + ')' }),
              d.el('button', { type: 'button', className: 'btn', 'data-action': 'confirm-price-change' }, I18n.t(lang, 'confirm_new_quote', null, text))
            )
          : null,
        d.el('div', null,
          d.el('label', { className: 'f', for: 'chk-name', text: I18n.t(lang, 'name', null, text) }),
          d.el('input', {
            id: 'chk-name',
            type: 'text',
            'data-field': 'name',
            value: f.name || '',
            className: e.name ? 'bad' : '',
            'aria-invalid': e.name ? 'true' : null,
            'aria-describedby': e.name ? 'err-name' : null
          }),
          e.name ? d.el('div', { id: 'err-name', className: 'err', text: e.name }) : null
        ),
        d.el('div', null,
          d.el('label', { className: 'f', for: 'chk-wa', text: I18n.t(lang, 'whatsapp', null, text) }),
          d.el('input', {
            id: 'chk-wa',
            type: 'tel',
            inputmode: 'tel',
            placeholder: '012-345 6789',
            'data-field': 'whatsapp',
            value: f.whatsapp || '',
            className: e.whatsapp ? 'bad' : '',
            'aria-invalid': e.whatsapp ? 'true' : null,
            'aria-describedby': e.whatsapp ? 'err-whatsapp' : null
          }),
          e.whatsapp ? d.el('div', { id: 'err-whatsapp', className: 'err', text: e.whatsapp }) : null
        ),
        d.el('div', null,
          d.el('label', { className: 'f', for: 'chk-email', text: I18n.t(lang, 'email', null, text) }),
          d.el('input', {
            id: 'chk-email',
            type: 'email',
            'data-field': 'email',
            value: f.email || '',
            className: e.email ? 'bad' : '',
            'aria-invalid': e.email ? 'true' : null,
            'aria-describedby': e.email ? 'err-email' : null
          }),
          e.email ? d.el('div', { id: 'err-email', className: 'err', text: e.email }) : null
        ),
        d.el('fieldset', {
          className: 'slot-fieldset',
          'aria-invalid': e.slot_id ? 'true' : null,
          'aria-describedby': e.slot_id ? 'err-slot_id' : null
        },
          d.el('legend', { className: 'f', text: I18n.t(lang, 'slot', null, text) }),
          renderSlotButtons(doc, cat.slots || [], f.slot_id, lang, text),
          e.slot_id ? d.el('div', { id: 'err-slot_id', className: 'err', text: e.slot_id }) : null
        ),
        d.el('div', { className: 'card stack-sm' },
          quoteLines,
          d.el('div', { className: 'row between divider-top' },
            d.el('b', { text: I18n.t(lang, 'total', null, text) }),
            d.el('b', { text: I18n.formatRM(quoteTotal) })
          ),
          d.el('div', { className: 'small muted', text: I18n.t(lang, 'server_quote_note', null, text) })
        ),
        d.el('label', { className: 'consent-row' },
          d.el('input', {
            type: 'checkbox',
            className: 'consent-check',
            'data-field': 'consent',
            checked: Boolean(f.consent),
            'aria-invalid': e.consent ? 'true' : null,
            'aria-describedby': e.consent ? 'err-consent' : null
          }),
          d.el('span', null,
            I18n.t(lang, 'consent', null, text) + ' ',
            d.el('a', { href: '/policy#privacy', 'data-nav': '/policy#privacy' }, I18n.t(lang, 'privacy', null, text)),
            ' ' + I18n.t(lang, 'consent_v', { v: cat.policy_version || '2026-10-a' }, text)
          )
        ),
        e.consent ? d.el('div', { id: 'err-consent', className: 'err', text: e.consent }) : null,
        d.el('button', {
          type: 'button',
          className: 'btn block',
          disabled: state.checkoutStatus === 'checking' || !state.cart || state.cart.length === 0,
          'data-action': 'submit-checkout'
        }, I18n.t(lang, 'continue_pay', null, text))
      ),
      renderFooter(doc, state)
    );
  }

  function renderPayment(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = (state.catalogue && state.catalogue.text) || {};
    var order = state.order;
    if (!order) {
      return d.el('div', null,
        renderHeader(doc, state),
        d.el('main', { className: 'flow-wrap stack' },
          d.el('h1', { text: I18n.t(lang, 'pay_title', null, text) }),
          renderErrorBanner(doc, lang, 'TOKEN_INVALID', null, text),
          d.el('a', { className: 'btn alt', href: '/find', 'data-nav': '/find' }, I18n.t(lang, 'find_order', null, text))
        ),
        renderFooter(doc, state)
      );
    }

    var pay = order.payment || {};
    var dueSen = typeof order.amount_due_sen === 'number' ? order.amount_due_sen : order.total_sen;
    var dueRm = (dueSen / 100).toFixed(2);
    var qrValid = State.isSafeQrDataUrl(pay.qr_data_url);
    var helpText = (text.payment_help_banking_apps && text.payment_help_banking_apps[lang]) || I18n.t(lang, 'bank_help_default', null, text);
    var up = state.uploadState || { status: 'idle', stage: null, progress: 0, errorCode: null };
    var canUpload = order.can && order.can.upload;
    var receiptDone = up.status === 'done' || order.receipt_status === 'received' || order.receipt_status === 'submitted';
    var orderHref = '/order' + State.buildOrderFragment(order.order_id, state.orderToken);

    var uploadBody;
    if (up.status === 'busy') {
      var busyKey = up.stage === 'compressing' ? 'compressing_image' : 'uploading_receipt';
      uploadBody = d.el('div', { className: 'stack-sm' },
        d.el('progress', { className: 'upload-progress', max: '100', value: String(up.progress || 50) }),
        d.el('div', { className: 'small', text: I18n.t(lang, busyKey, null, text) })
      );
    } else if (receiptDone) {
      var okMsg = up.status === 'done'
        ? I18n.t(lang, 'receipt_submitted_redirect', null, text)
        : I18n.t(lang, 'receipt_received', null, text);
      uploadBody = d.el('div', { className: 'stack-sm' },
        d.el('div', { className: 'notice ok', role: 'status', text: '✓ ' + okMsg }),
        d.el('a', { href: orderHref, 'data-nav': '/order', className: 'btn block' }, I18n.t(lang, 'view_order_now', null, text)),
        canUpload ? d.el('button', { type: 'button', className: 'btn alt block', 'data-action': 'trigger-upload' }, I18n.t(lang, 'replace_receipt', null, text)) : null
      );
    } else if (up.status === 'fail') {
      uploadBody = d.el('div', { className: 'stack-sm' },
        renderErrorBanner(doc, lang, up.errorCode || 'FILE_REJECTED', up.errorMessage, text),
        d.el('button', { type: 'button', className: 'btn block', 'data-action': 'trigger-upload' }, I18n.t(lang, 'upload_retry', null, text))
      );
    } else {
      uploadBody = d.el('div', { className: 'stack-sm' },
        d.el('button', { type: 'button', className: 'btn block', disabled: !canUpload, 'data-action': 'trigger-upload' }, I18n.t(lang, 'upload_receipt', null, text)),
        d.el('div', { className: 'small muted', text: I18n.t(lang, 'upload_formats', null, text) })
      );
    }

    return d.el('div', null,
      renderHeader(doc, state),
      d.el('main', { className: 'flow-wrap stack' },
        renderFlowSteps(d, lang, 2, text),
        d.el('h1', { text: I18n.t(lang, 'pay_title', null, text) }),
        d.el('div', { className: 'notice warn', text: I18n.t(lang, 'pay_deadline', { t: I18n.formatKLTime(order.expires_at, lang) }, text) }),
        // Step 1: Exact amount, Reference, DuitNow QR, and manual bank details
        d.el('section', { className: 'card stack pay-step-card' },
          d.el('h2', { className: 'pay-step-title', text: I18n.t(lang, 'pay_step1_title', null, text) }),
          d.el('div', { className: 'stack-sm' },
            d.el('div', { className: 'muted', text: I18n.t(lang, 'pay_exact', null, text) }),
            d.el('div', { className: 'pay-copy-row' },
              d.el('div', { className: 'amount', text: I18n.formatRM(dueSen) }),
              d.el('button', { type: 'button', className: 'copy-btn', 'data-action': 'copy-text', 'data-copy': dueRm, 'aria-label': I18n.t(lang, 'copy_amount', null, text) }, I18n.t(lang, 'copy', null, text))
            )
          ),
          d.el('div', { className: 'stack-sm' },
            d.el('div', { className: 'muted', text: I18n.t(lang, 'pay_ref', null, text) }),
            d.el('div', { className: 'pay-copy-row' },
              d.el('b', { className: 'mono ref-code', text: pay.reference || order.order_id }),
              d.el('button', { type: 'button', className: 'copy-btn', 'data-action': 'copy-text', 'data-copy': pay.reference || order.order_id, 'aria-label': I18n.t(lang, 'copy_ref', null, text) }, I18n.t(lang, 'copy', null, text))
            )
          ),
          d.el('div', { className: 'pay-qr-section stack-sm center-text divider-top' },
            d.el('div', { className: 'qr-box' },
              qrValid
                ? d.el('img', { src: pay.qr_data_url, alt: I18n.t(lang, 'duitnow_qr_alt', null, text) })
                : d.el('span', { text: I18n.t(lang, 'qr_unavailable', null, text) })
            ),
            d.el('div', null,
              d.el('span', { className: 'muted', text: I18n.t(lang, 'pay_to', null, text) + ' ' }),
              d.el('b', { text: pay.recipient_name || '' })
            ),
            d.el('div', { className: 'pay-hint small', text: I18n.t(lang, 'pay_noamt', null, text) }),
            qrValid
              ? d.el('button', { type: 'button', className: 'btn alt', 'data-action': 'save-qr' }, I18n.t(lang, 'save_qr', null, text))
              : null
          ),
          d.el('div', { className: 'pay-accordions stack-sm' },
            d.el('details', { className: 'pay-details' },
              d.el('summary', { text: I18n.t(lang, 'bank_fallback', null, text) }),
              d.el('div', { className: 'details-body pay-copy-row' },
                d.el('span', { className: 'mono', text: pay.fallback_details || '' }),
                pay.fallback_details
                  ? d.el('button', { type: 'button', className: 'copy-btn', 'data-action': 'copy-text', 'data-copy': pay.fallback_details, 'aria-label': I18n.t(lang, 'copy_bank', null, text) }, I18n.t(lang, 'copy', null, text))
                  : null
              )
            ),
            d.el('details', { className: 'pay-details' },
              d.el('summary', { text: I18n.t(lang, 'bank_help', null, text) }),
              d.el('div', { className: 'details-body muted', text: helpText })
            )
          )
        ),
        // Step 2: Upload receipt (never renders receipt preview) + Upload later
        d.el('section', { className: 'card stack pay-step-card' },
          d.el('h2', { className: 'pay-step-title', text: I18n.t(lang, 'pay_step2_title', null, text) }),
          d.el('input', { id: 'receipt-file-input', type: 'file', accept: 'image/jpeg,image/png,application/pdf', className: 'file-input-hidden', tabindex: '-1', 'aria-hidden': 'true' }),
          uploadBody,
          !receiptDone ? d.el('a', { href: orderHref, 'data-nav': '/order', className: 'upload-later-link' }, I18n.t(lang, 'upload_later', null, text)) : null
        ),
        d.el('p', { className: 'small muted center-text pay-save-note', text: I18n.t(lang, 'save_link', null, text) })
      ),
      renderFooter(doc, state)
    );
  }

  function renderOrder(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = (state.catalogue && state.catalogue.text) || {};

    if (state.orderLoading && !state.order) {
      return d.el('div', null,
        renderHeader(doc, state),
        d.el('main', { className: 'flow-wrap stack', 'aria-busy': 'true' },
          d.el('h1', { text: I18n.t(lang, 'step_order', null, text) }),
          d.el('div', { className: 'notice info', role: 'status', text: I18n.t(lang, 'checking', null, text) }),
          d.el('div', { className: 'skel skel-bar' })
        ),
        renderFooter(doc, state)
      );
    }

    if (state.orderError || !state.order) {
      return d.el('div', null,
        renderHeader(doc, state),
        d.el('main', { className: 'flow-wrap stack' },
          d.el('h1', { text: I18n.t(lang, 'step_order', null, text) }),
          renderErrorBanner(doc, lang, state.orderError || 'TOKEN_INVALID', null, text),
          d.el('a', { className: 'btn alt', href: '/find', 'data-nav': '/find' }, I18n.t(lang, 'find_order', null, text))
        ),
        renderFooter(doc, state)
      );
    }

    var o = state.order;
    var flags = Array.isArray(o.flags) ? o.flags : [];
    var pickupInfo = State.getPickupCodeDisplay(o);
    var actions = State.getOrderActionVisibility(o);

    var pickupNode = null;
    if (pickupInfo.mode === 'prominent') {
      pickupNode = d.el('div', { className: 'card pickup-code-card' },
        d.el('div', { className: 'muted', text: I18n.t(lang, 'pickup_code', null, text) }),
        d.el('div', { className: 'pcode mono', text: pickupInfo.code }),
        d.el('div', { className: 'small muted', text: I18n.t(lang, 'show_code', null, text) })
      );
    } else if (pickupInfo.mode === 'subtle') {
      var subtleNoteKey = (o.display_state === 'paid' || o.display_state === 'needs_new_slot')
        ? 'pickup_code_paid_note'
        : 'pickup_code_subtle_note';
      pickupNode = d.el('div', { className: 'pickup-code-subtle' },
        d.el('div', { className: 'row between' },
          d.el('span', { className: 'small muted', text: I18n.t(lang, 'pickup_code', null, text) }),
          d.el('b', { className: 'mono', text: pickupInfo.code })
        ),
        d.el('div', { className: 'small muted', text: I18n.t(lang, subtleNoteKey, null, text) })
      );
    }

    var refundNode = null;
    if (o.display_state === 'refund_pending') {
      refundNode = d.el('div', { className: 'notice warn', text: I18n.t(lang, 'refund_pending_copy', { amount: I18n.formatRM(o.refund_owed_sen || o.total_sen) }, text) });
    } else if (o.display_state === 'refunded') {
      refundNode = d.el('div', { className: 'notice ok', text: I18n.t(lang, 'refunded_copy', null, text) });
    }

    var flagNodes = [];
    if (o.display_state === 'needs_new_slot') {
      flagNodes.push(d.el('div', {
        className: 'notice warn',
        role: 'status',
        'data-banner': 'needs-new-slot',
        text: I18n.t(lang, 'needs_new_slot_banner', null, text)
      }));
    }
    if (o.display_state === 'awaiting_verification' ||
        ((o.receipt_status === 'received' || o.receipt_status === 'submitted') && o.display_state === 'awaiting_payment')) {
      flagNodes.push(d.el('div', {
        className: 'notice ok',
        role: 'status',
        'data-banner': 'receipt-received',
        text: '✓ ' + I18n.t(lang, 'order_receipt_received_banner', null, text)
      }));
    }
    if (o.display_state === 'expired' && flags.indexOf('late_receipt') !== -1) {
      flagNodes.push(d.el('div', { className: 'notice warn', text: I18n.t(lang, 'late_receipt', null, text) }));
    }
    if (flags.indexOf('cancel_requested') !== -1) {
      flagNodes.push(d.el('div', { className: 'notice info', text: I18n.t(lang, 'cancel_requested', null, text) }));
    }

    var slotSummary = o.slot
      ? d.el('div', { className: 'card stack-sm' },
          d.el('b', { text: I18n.t(lang, 'slot', null, text) }),
          d.el('div', { text: I18n.formatSlotLabel(o.slot) })
        )
      : null;

    var grouped = State.groupOrderLinesByBundle(o);
    var lineNodes = [];
    grouped.standaloneLines.forEach(function (ln) {
      var nm = localizedName(ln, lang) + formatVariantSuffix(ln.variant_label);
      lineNodes.push(d.el('div', { className: 'row between' },
        d.el('span', { text: nm + ' × ' + ln.qty }),
        d.el('span', { text: I18n.formatRM((ln.unit_price_sen || 0) * (ln.qty || 1)) })
      ));
    });
    grouped.bundleGroups.forEach(function (grp) {
      var bm = grp.meta;
      var bName = localizedName(bm, lang);
      var bSavings = Number(bm.savings_sen) || 0;
      lineNodes.push(d.el('div', { className: 'bundle-order-group stack-xs', 'data-bundle-instance': bm.bundle_instance_id },
        d.el('div', { className: 'row between' },
          d.el('span', null,
            d.el('span', { className: 'bundle-pill', text: I18n.t(lang, 'bundle_badge', null, text) }),
            ' ',
            d.el('b', { text: bName })
          ),
          d.el('b', { text: I18n.formatRM(bm.price_sen) })
        ),
        bSavings > 0
          ? d.el('div', { className: 'small bundle-save-inline', text: I18n.t(lang, 'bundle_save', { amount: I18n.formatRM(bSavings) }, text) })
          : null,
        d.el('div', { className: 'bundle-order-components stack-xs' },
          grp.lines.map(function (ln) {
            var nm = localizedName(ln, lang) + formatVariantSuffix(ln.variant_label);
            return d.el('div', { className: 'small muted', text: '· ' + nm });
          })
        )
      ));
    });

    var modalNode = null;
    if (state.orderModal === 'reschedule') {
      var slots = (state.catalogue && state.catalogue.slots) || [];
      modalNode = d.el('dialog', {
        id: 'order-modal-dialog',
        className: 'modal-sheet',
        open: true,
        tabindex: '-1',
        'aria-modal': 'true',
        'aria-label': I18n.t(lang, 'reschedule', null, text)
      },
        d.el('div', { className: 'modal-sheet-inner stack' },
          d.el('div', { className: 'row between' },
            d.el('h2', { text: I18n.t(lang, 'reschedule', null, text) }),
            d.el('button', { type: 'button', className: 'icon-btn', 'data-action': 'close-order-modal', 'aria-label': I18n.t(lang, 'close', null, text) }, '✕')
          ),
          renderSlotButtons(doc, slots, state.rescheduleSlotId, lang, text, { currentSlotId: (o.slot && o.slot.slot_id) || null }),
          d.el('button', {
            type: 'button',
            className: 'btn block',
            disabled: !state.rescheduleSlotId,
            'data-action': 'confirm-reschedule'
          }, I18n.t(lang, 'confirm_reschedule', null, text))
        )
      );
    } else if (state.orderModal === 'cancel' || state.orderModal === 'request_cancel') {
      var isReq = state.orderModal === 'request_cancel';
      modalNode = d.el('dialog', {
        id: 'order-modal-dialog',
        className: 'modal-sheet',
        open: true,
        tabindex: '-1',
        'aria-modal': 'true',
        'aria-label': I18n.t(lang, isReq ? 'req_cancel_confirm_title' : 'cancel_confirm_title', null, text)
      },
        d.el('div', { className: 'modal-sheet-inner stack' },
          d.el('h2', { text: I18n.t(lang, isReq ? 'req_cancel_confirm_title' : 'cancel_confirm_title', null, text) }),
          d.el('p', { text: I18n.t(lang, isReq ? 'req_cancel_confirm_body' : 'cancel_confirm_body', null, text) }),
          d.el('div', { className: 'row between' },
            d.el('button', { type: 'button', className: 'btn alt', 'data-action': 'close-order-modal' }, I18n.t(lang, 'back', null, text)),
            d.el('button', { type: 'button', className: 'btn danger', 'data-action': isReq ? 'confirm-request-cancel' : 'confirm-cancel' }, I18n.t(lang, 'confirm_btn', null, text))
          )
        )
      );
    }

    return d.el('div', null,
      renderHeader(doc, state),
      d.el('main', { className: 'flow-wrap stack' },
        renderFlowSteps(d, lang, 3, text),
        d.el('div', { className: 'order-header-row' },
          d.el('h1', { className: 'mono order-heading', text: o.order_id }),
          renderStatusChip(d, lang, o.display_state, text)
        ),
        state.orderActionError ? renderErrorBanner(doc, lang, state.orderActionError, null, text) : null,
        pickupNode,
        refundNode,
        flagNodes,
        d.el('div', { className: 'card stack-sm' },
          lineNodes,
          d.el('div', { className: 'row between divider-top' },
            d.el('b', { text: I18n.t(lang, 'total', null, text) }),
            d.el('b', { text: I18n.formatRM(o.total_sen) })
          )
        ),
        slotSummary,
        actions.payNow
          ? d.el('a', { className: 'btn block', href: '/pay' + State.buildOrderFragment(o.order_id, state.orderToken), 'data-nav': '/pay' },
              I18n.t(lang, 'pay_title', null, text) + ' · ' + I18n.formatRM(o.amount_due_sen !== undefined ? o.amount_due_sen : o.total_sen))
          : null,
        actions.upload && !actions.payNow
          ? d.el('a', { className: 'btn alt block', href: '/pay' + State.buildOrderFragment(o.order_id, state.orderToken), 'data-nav': '/pay' },
              I18n.t(lang, (o.receipt_status === 'submitted' || o.receipt_status === 'received') ? 'replace_receipt' : 'upload_receipt', null, text))
          : null,
        actions.reschedule
          ? d.el('button', { type: 'button', className: 'btn alt block', 'data-action': 'open-reschedule' }, I18n.t(lang, 'reschedule', null, text))
          : null,
        (actions.cancel || actions.requestCancel)
          ? d.el('div', { className: 'order-danger-zone' },
              actions.cancel
                ? d.el('button', { type: 'button', className: 'btn danger-subtle block', 'data-action': 'open-cancel' }, I18n.t(lang, 'cancel_order', null, text))
                : null,
              actions.requestCancel
                ? d.el('button', { type: 'button', className: 'btn danger-subtle block', 'data-action': 'open-request-cancel' }, I18n.t(lang, 'request_cancel', null, text))
                : null
            )
          : null,
        d.el('div', { className: 'small muted', text: (text.policy && text.policy[lang]) || I18n.t(lang, 'refund_text', null, text) }),
        modalNode
      ),
      renderFooter(doc, state)
    );
  }

  function renderFindOrder(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = (state.catalogue && state.catalogue.text) || {};
    var recent = Array.isArray(state.recentOrders) ? state.recentOrders : [];

    var recentCard = null;
    if (recent.length > 0) {
      var recentRows = recent.map(function (item) {
        var targetPath = item.status === 'awaiting_payment' ? '/pay' : '/order';
        var href = targetPath + State.buildOrderFragment(item.order_id, item.token);
        var ctaKey = item.status === 'awaiting_payment' ? 'recent_pay_now' : 'recent_open_order';
        return d.el('div', { className: 'recent-order-row stack-sm', 'data-order-id': item.order_id },
          d.el('div', { className: 'recent-order-head' },
            d.el('b', { className: 'mono', text: item.order_id }),
            renderStatusChip(d, lang, item.status, text)
          ),
          d.el('div', { className: 'recent-order-meta small muted' },
            item.total_rm ? d.el('span', { text: 'RM ' + item.total_rm }) : null,
            item.slot_label ? d.el('span', { text: item.slot_label }) : null
          ),
          d.el('div', { className: 'recent-order-actions' },
            d.el('a', { className: 'btn recent-open-btn', href: href, 'data-nav': href }, I18n.t(lang, ctaKey, null, text))
          )
        );
      });

      recentCard = d.el('section', { className: 'card stack recent-orders-card', 'data-section': 'recent-orders' },
        d.el('div', { className: 'row between' },
          d.el('h2', { text: I18n.t(lang, 'recent_orders_title', null, text) })
        ),
        d.el('div', { className: 'small muted', text: I18n.t(lang, 'recent_orders_sub', null, text) }),
        recentRows
      );
    }

    return d.el('div', null,
      renderHeader(doc, state),
      d.el('main', { className: 'flow-wrap stack' },
        d.el('h1', { text: I18n.t(lang, 'find_order', null, text) }),
        recentCard,
        d.el('p', { className: 'muted', text: I18n.t(lang, 'find_order_sub', null, text) }),
        state.findError ? renderErrorBanner(doc, lang, state.findError, null, text) : null,
        d.el('div', null,
          d.el('label', { className: 'f', for: 'find-contact-input', text: I18n.t(lang, 'find_contact_label', null, text) }),
          d.el('input', {
            id: 'find-contact-input',
            type: 'text',
            'data-field': 'findContact',
            value: state.findContact || '',
            placeholder: I18n.t(lang, 'email', null, text) + ' / WhatsApp',
            'aria-invalid': state.findError ? 'true' : null
          })
        ),
        d.el('button', { type: 'button', className: 'btn block', 'data-action': 'submit-find' }, I18n.t(lang, 'find_order', null, text)),
        state.findSent ? d.el('div', { className: 'notice ok', role: 'status', text: I18n.t(lang, 'find_sent', null, text) }) : null
      ),
      renderFooter(doc, state)
    );
  }

  function renderPolicy(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var cat = state.catalogue || {};
    var text = cat.text || {};

    function trilingualCard(entry, fallbackText) {
      var zh = (entry && entry.zh) || fallbackText || '';
      var en = (entry && entry.en) || fallbackText || '';
      var ms = (entry && entry.ms) || '';
      return d.el('div', { className: 'card stack-sm' },
        zh ? d.el('p', { text: zh }) : null,
        en ? d.el('p', { text: en }) : null,
        ms ? d.el('p', { className: 'muted', text: ms }) : null
      );
    }

    return d.el('div', null,
      renderHeader(doc, state),
      d.el('main', { className: 'flow-wrap stack' },
        d.el('div', { className: 'faq-page-back' },
          d.el('a', { className: 'back-link', href: '/', 'data-nav': '/' }, '← ' + I18n.t(lang, 'home', null, text))
        ),
        d.el('h1', { text: I18n.t(lang, 'refund_title', null, text) }),
        trilingualCard(text.policy, I18n.t(lang, 'refund_text', null, text)),
        d.el('h2', { id: 'privacy', text: I18n.t(lang, 'privacy_title', null, text) + (cat.policy_version ? ' (' + cat.policy_version + ')' : '') }),
        trilingualCard(text.privacy_notice, I18n.t(lang, 'privacy', null, text)),
        d.el('p', { className: 'faq-contact-cta muted small' },
          I18n.t(lang, 'policy_faq_prompt', null, text) + ' ',
          d.el('a', { className: 'faq-contact-link', href: '/faq', 'data-nav': '/faq' }, I18n.t(lang, 'policy_faq_link', null, text))
        )
      ),
      renderFooter(doc, state)
    );
  }

  function renderNotFound(doc, state) {
    var d = createDomHelper(doc);
    var lang = state.lang;
    var text = (state.catalogue && state.catalogue.text) || {};
    return d.el('div', null,
      renderHeader(doc, state),
      d.el('main', { className: 'flow-wrap stack' },
        d.el('h1', { text: I18n.t(lang, 'not_found_title', null, text) }),
        d.el('p', { className: 'muted', text: I18n.t(lang, 'not_found_body', null, text) }),
        d.el('a', { className: 'btn', href: '/', 'data-nav': '/' }, I18n.t(lang, 'home', null, text))
      ),
      renderFooter(doc, state)
    );
  }

  function renderOverlay(doc, state) {
    if (state.menuOpen) return renderMenuDrawer(doc, state);
    if (state.cartOpen) return renderCartSheet(doc, state);
    if (state.bundleSheet && state.catalogue && Array.isArray(state.catalogue.bundles)) {
      var bundle = state.catalogue.bundles.find(function (b) { return b.bundle_id === state.bundleSheet.bundleId; });
      if (bundle) return renderBundleSheet(doc, state, bundle);
    }
    if (state.productSheet && state.catalogue) {
      var items = State.groupCatalogueItems(state.catalogue);
      var item = items.find(function (it) { return it.item_id === state.productSheet.itemId; });
      if (item) return renderProductSheet(doc, state, item);
    }
    return null;
  }

  var api = {
    createDomHelper: createDomHelper,
    getCollectionBanner: getCollectionBanner,
    resolveShopStatusMessage: resolveShopStatusMessage,
    parseFaqItems: parseFaqItems,
    normalizeSocialHref: normalizeSocialHref,
    renderFaqBlock: renderFaqBlock,
    renderContactCard: renderContactCard,
    renderFaqPage: renderFaqPage,
    renderContactPage: renderContactPage,
    renderErrorBanner: renderErrorBanner,
    renderHeader: renderHeader,
    renderFooter: renderFooter,
    renderMenuDrawer: renderMenuDrawer,
    renderShopHome: renderShopHome,
    renderBundleTile: renderBundleTile,
    renderProductSheet: renderProductSheet,
    renderBundleSheet: renderBundleSheet,
    renderCartSheet: renderCartSheet,
    renderCheckout: renderCheckout,
    renderPayment: renderPayment,
    renderOrder: renderOrder,
    renderFindOrder: renderFindOrder,
    renderPolicy: renderPolicy,
    renderNotFound: renderNotFound,
    renderOverlay: renderOverlay
  };

  if (typeof root !== 'undefined') {
    root.CSVStore = root.CSVStore || {};
    root.CSVStore.Render = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
