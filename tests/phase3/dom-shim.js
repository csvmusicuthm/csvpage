'use strict';

function createDomShim() {
  class TextNode {
    constructor(text) {
      this.nodeType = 3;
      this.nodeValue = String(text);
    }
    get textContent() { return this.nodeValue; }
    set textContent(v) { this.nodeValue = String(v); }
  }

  class ElementNode {
    constructor(tagName, ns = null) {
      this.nodeType = 1;
      this.tagName = String(tagName).toLowerCase();
      this.namespaceURI = ns;
      this.attrs = {};
      this.children = [];
      this.className = '';
      this.checked = false;
      this.disabled = false;
      this.open = false;
      this.value = '';
    }
    setAttribute(k, v) {
      if (k === 'class') this.className = String(v);
      else this.attrs[k] = String(v);
    }
    getAttribute(k) {
      if (k === 'class') return this.className || null;
      return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
    }
    appendChild(child) {
      if (child) this.children.push(child);
      return child;
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) this.children.splice(idx, 1);
    }
    get firstChild() { return this.children[0] || null; }
    get textContent() {
      return this.children.map((c) => c.textContent).join('');
    }
    set textContent(v) {
      this.children = [new TextNode(v)];
    }
    findAll(pred) {
      const out = [];
      function walk(node) {
        if (node.nodeType === 1) {
          if (pred(node)) out.push(node);
          for (const ch of node.children) walk(ch);
        }
      }
      walk(this);
      return out;
    }
    findOne(pred) {
      return this.findAll(pred)[0] || null;
    }
  }

  return {
    createElement: (tag) => new ElementNode(tag),
    createElementNS: (ns, tag) => new ElementNode(tag, ns),
    createTextNode: (txt) => new TextNode(txt)
  };
}

module.exports = { createDomShim };
