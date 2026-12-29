/**
 * A very small page for the quick tests: elements, text, and the few calls phone-story-texts.js makes. Not a browser: it says nothing about looks.
 * `page(html)` reads tags with classes and plain attributes only.
 */
class Node {
    constructor() { this.parentNode = null; this.childNodes = []; }
    get parentElement() { return this.parentNode; }
    get nextSibling() { const l = this.parentNode?.childNodes || []; return l[l.indexOf(this) + 1] || null; }
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.top === true; }
    contains(x) { for (let n = x; n; n = n.parentNode) if (n === this) return true; return false; }
    remove() { const l = this.parentNode?.childNodes; if (l) l.splice(l.indexOf(this), 1); this.parentNode = null; }
    insertBefore(n, ref) { n.remove(); const at = ref ? this.childNodes.indexOf(ref) : this.childNodes.length; this.childNodes.splice(at, 0, n); n.parentNode = this; return n; }
    append(...list) { for (const n of list) this.insertBefore(typeof n === 'string' ? new Text(n) : n, null); }
}
class Text extends Node {
    constructor(v) { super(); this.nodeType = 3; this.nodeValue = v; }
    get textContent() { return this.nodeValue; }
    get html() { return this.nodeValue; }
}
export class El extends Node {
    constructor(tag) { super(); this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = {}; this.dataset = {}; this.on = {}; }
    get className() { return this.attrs.class || ''; } set className(v) { this.attrs.class = v; }
    get textContent() { return this.childNodes.map(c => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; if (v) this.append(String(v)); }
    set title(v) { this.attrs.title = v; }
    setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(e, f) { this.on[e] = f; }
    click() { this.on.click?.({ preventDefault() {}, stopPropagation() {} }); }
    matches(sel) { return sel.split(',').some((s) => { const [, tag, cls] = /^\s*([\w]*)(?:\.([\w-]+))?\s*$/.exec(s); return (!tag || tag.toUpperCase() === this.tagName) && (!cls || this.className.split(' ').includes(cls)); }); }
    querySelectorAll(sel) { return this.childNodes.flatMap(c => (c.nodeType === 1 ? [...(c.matches(sel) ? [c] : []), ...c.querySelectorAll(sel)] : [])); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    get html() { return `<${this.tagName.toLowerCase()}>${this.childNodes.map(c => c.html).join('')}</${this.tagName.toLowerCase()}>`; }
}
/** Fills an element from simple HTML. */
export function fill(el, html) {
    el.childNodes = [];
    let at = el;
    for (const m of html.matchAll(/<(\/?)(\w+)(?:\s+class="([^"]*)")?\s*\/?>|([^<]+)/g)) {
        if (m[4] !== undefined) at.append(m[4].replace(/&gt;/g, '>'));
        else if (m[1]) at = at.parentNode;
        else { const n = new El(m[2]); if (m[3]) n.className = m[3]; at.append(n); if (!/^(br|img)$/i.test(m[2])) at = n; }
    }
    return el;
}
export const makeElement = (tag) => new El(tag);
export const makeText = (v) => new Text(v);
