// A small document for the checks of the page: elements, focus, bubbling events, simple selectors, and web/index.html
// as the page. No layout, one size for whatever is shown, no style. An unknown selector throws instead of finding nothing.
import { readFileSync } from 'node:fs';

const CONTROLS = 'button, input, select, a, summary'; // they take the focus without a tabindex
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const SIMPLE = /([\w-]+|\*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]|:not\(([^()]*)\)/y;
/** One selector without spaces, such as button.card[type=button]:not([hidden]). */
function matchesOne(el, selector) {
  let at = 0;
  while (at < selector.length) {
    SIMPLE.lastIndex = at;
    const m = SIMPLE.exec(selector);
    if (!m) throw new Error(`test/dom.mjs does not know the selector ${selector}`);
    at = SIMPLE.lastIndex;
    const [, tag, id, cls, attr, v1, v2, v3, not] = m;
    const value = v1 ?? v2 ?? v3;
    const ok = tag ? tag === '*' || tag === el.localName
      : id ? el.id === id
      : cls ? el.classList.contains(cls)
      : attr ? el.hasAttribute(attr) && (value === undefined || el.getAttribute(attr) === value)
      : !el.matches(not);
    if (!ok) return false;
  }
  return true;
}
/** steps: selectors and '>' from left to right; the last one is for el itself. */
function matchesPath(el, steps) {
  if (!matchesOne(el, steps.at(-1))) return false;
  if (steps.length === 1) return true;
  const child = steps.at(-2) === '>', before = steps.slice(0, child ? -2 : -1);
  for (let up = el.parentElement; up; up = child ? null : up.parentElement) if (matchesPath(up, before)) return true;
  return false;
}

const isCapture = (options) => options === true || !!options?.capture;
class El {
  constructor(tag) { this.localName = tag; }
  attrs = {}; kids = []; parentElement = null; listeners = {}; captures = {}; style = { setProperty() {} };
  writes = 0; // how many times the content was set

  // attributes, and the properties that mirror them
  getAttribute(k) { return this.attrs[k] ?? null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  toggleAttribute(k, on = !this.hasAttribute(k)) { if (on) this.setAttribute(k, ''); else this.removeAttribute(k); return on; }
  get tagName() { return this.localName.toUpperCase(); }
  get tabIndex() { return +(this.getAttribute('tabindex') ?? (this.matches(CONTROLS) ? 0 : -1)); }
  set tabIndex(v) { this.setAttribute('tabindex', v); }
  // an input has a value of its own: its attribute until one is set, and always a text. A select has the value of the
  // chosen option, the first one until one is chosen, and '' after a value that none of its options has
  get value() {
    if (this.localName !== 'select') return this.typed ?? this.getAttribute('value') ?? (this.localName === 'input' ? '' : undefined);
    const values = this.querySelectorAll('option').map((o) => o.getAttribute('value') ?? o.textContent);
    return values.includes(this.typed ?? values[0]) ? this.typed ?? values[0] : '';
  }
  set value(v) { this.typed = String(v); }
  /** badInput is true only when a check sets it: text in a number field, which reads as empty. */
  get validity() { return this.localName === 'input' ? this.ownValidity ??= { badInput: false } : undefined; }
  dataset = new Proxy({}, {
    get: (_, k) => this.attrs[`data-${kebab(k)}`],
    set: (_, k, v) => { this.setAttribute(`data-${kebab(k)}`, v); return true; },
    has: (_, k) => this.hasAttribute(`data-${kebab(k)}`),
    deleteProperty: (_, k) => { this.removeAttribute(`data-${kebab(k)}`); return true; },
  });
  classList = {
    all: () => (this.attrs.class ?? '').split(/\s+/).filter(Boolean),
    contains: (c) => this.classList.all().includes(c),
    toggle: (c, on = !this.classList.contains(c)) => { this.className = [...this.classList.all().filter((x) => x !== c), ...(on ? [c] : [])].join(' '); return on; },
    add: (c) => { this.classList.toggle(c, true); },
    remove: (c) => { this.classList.toggle(c, false); },
  };

  // tree
  get children() { return this.kids.filter((k) => k instanceof El); }
  get isConnected() { return document.contains(this); }
  contains(el) { for (; el; el = el.parentElement) if (el === this) return true; return false; }
  append(...kids) {
    this.writes++;
    for (const k of kids) {
      if (k instanceof El) { k.remove(); k.parentElement = this; }
      this.kids.push(k instanceof El ? k : String(k));
    }
  }
  appendChild(el) { this.append(el); return el; }
  replaceChildren(...kids) { for (const k of this.children) k.parentElement = null; this.kids = []; this.append(...kids); }
  remove() { if (this.parentElement) { this.parentElement.kids = this.parentElement.kids.filter((k) => k !== this); this.parentElement = null; } }
  get textContent() { return this.kids.map((k) => (k instanceof El ? k.textContent : k)).join(''); }
  set textContent(s) { this.replaceChildren(s); }
  set innerHTML(html) {
    this.replaceChildren();
    let at = this;
    for (const [, end, tag, attrs, text] of html.matchAll(/<!.*?>|<(\/?)([\w-]+)((?:"[^"]*"|'[^']*'|[^"'>])*)>|([^<]+)/g)) {
      if (text?.trim()) at.append(text);
      if (!tag) continue;
      if (end) { at = at.parentElement; continue; }
      const el = new El(tag);
      for (const [, k, v1, v2] of attrs.matchAll(/([^\s=/"']+)(?:="([^"]*)"|='([^']*)')?/g)) el.setAttribute(k, v1 ?? v2 ?? '');
      at.append(el);
      if (!attrs.endsWith('/') && !['meta', 'link', 'input', 'img', 'br'].includes(tag)) at = el;
    }
  }
  matches(selector) {
    return selector.split(/,(?![^(]*\))/).some((s) => matchesPath(this, s.trim().split(/\s*(>)\s*|\s+(?![^[]*\])/).filter(Boolean)));
  }
  closest(selector) { for (let el = this; el; el = el.parentElement) if (el.matches(selector)) return el; return null; }
  querySelectorAll(selector) { return this.children.flatMap((k) => [...(k.matches(selector) ? [k] : []), ...k.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }

  // events
  addEventListener(type, fn, options) { ((isCapture(options) ? this.captures : this.listeners)[type] ??= []).push(fn); }
  removeEventListener(type, fn, options) {
    const from = isCapture(options) ? this.captures : this.listeners;
    from[type] = (from[type] ?? []).filter((x) => x !== fn);
  }
  /** Send an event: from the document down to the listeners that capture, then up to the others, unless `init` says
   *  bubbles: false. Gives the event, to read defaultPrevented. */
  fire(type, init = {}) {
    let stopped = false, stoppedNow = false;
    const e = {
      type, target: this, defaultPrevented: false, preventDefault() { e.defaultPrevented = true; }, stopPropagation() { stopped = true; },
      stopImmediatePropagation() { stopped = stoppedNow = true; }, ...init,
    };
    const up = [];
    for (let el = this; el; el = el.parentElement) up.push(el);
    for (const [path, kind] of [[up.toReversed(), 'captures'], [init.bubbles === false ? [this] : up, 'listeners']]) {
      for (const el of path) {
        if (stopped) return e;
        e.currentTarget = el;
        for (const fn of [...el[kind][type] ?? []]) if (!stoppedNow) fn(e);
      }
    }
    return e;
  }
  /** As a key or the page itself does it: 0 clicks of a pointer. */
  click() { if (!this.disabled) this.fire('click', { detail: 0 }); }
  press(key, init) { return this.fire('keydown', { key, repeat: false, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...init }); }

  // focus: as in a browser, nothing happens on an element that cannot have it
  get shown() { return this.isConnected && !this.closest('[hidden], dialog:not([open])'); }
  focus(options) {
    if (!this.shown || this.disabled || !(this.hasAttribute('tabindex') || this.matches(CONTROLS))) return;
    document.active = this;
    document.focusOptions = options;
  }
  blur() { if (document.active === this) document.active = null; }
  /** The focus goes into the dialog, and back when it closes, if the element from before can still have it. */
  showModal() {
    this.focusBefore = document.activeElement;
    this.open = true;
    const inside = this.querySelectorAll(`[autofocus], ${CONTROLS}, [tabindex]`).filter((el) => el.shown && !el.disabled);
    (inside.find((el) => el.hasAttribute('autofocus')) ?? inside[0])?.focus();
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.focusBefore?.focus();
    queueMicrotask(() => this.fire('close', { bubbles: false }));
  }

  // size and place: the same for every element that is shown, nothing for the others
  scrollLeft = 0; scrollTop = 0;
  get clientWidth() { return this.shown ? 800 : 0; }
  get clientHeight() { return this.shown ? 600 : 0; }
  getBoundingClientRect() {
    const width = this.clientWidth, height = this.clientHeight;
    return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height };
  }
  scrollIntoView() {}
  scrollTo() {}
  setPointerCapture() {}
  releasePointerCapture() {}
}
for (const [prop, attr] of [['id', 'id'], ['title', 'title'], ['type', 'type'], ['className', 'class']]) {
  Object.defineProperty(El.prototype, prop, { get() { return this.getAttribute(attr) ?? ''; }, set(v) { this.setAttribute(attr, v); } });
}
for (const prop of ['hidden', 'disabled', 'open']) {
  Object.defineProperty(El.prototype, prop, { get() { return this.hasAttribute(prop); }, set(v) { this.toggleAttribute(prop, !!v); } });
}

class Page extends El {
  active = null;
  get documentElement() { return this.children[0]; }
  get body() { return this.querySelector('body'); }
  get activeElement() { return this.active?.isConnected ? this.active : this.body; }
  createElement(tag) { return new El(tag); }
  createElementNS(_, tag) { return new El(tag); }
  getElementById(id) { return this.querySelectorAll('[id]').find((el) => el.id === id) ?? null; }
  /** What a browser does at the next frame: a disabled or hidden element loses the focus. */
  nextFrame() { if (this.active && (this.active.disabled || !this.active.shown)) this.active = null; }
}

const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
/** Make a fresh copy of web/index.html the global document. */
export function openPage() {
  globalThis.document = new Page('#document');
  document.innerHTML = html;
  return document;
}
