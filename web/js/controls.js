// Control panel generated from the part registry (parts.js).
// createPanel builds the groups of a shape; update(q) refreshes values, limits and visibility.
import { DEFAULTS } from '../geometry.js';
import { SHAPES } from './parts.js';
import { t, getLang } from './i18n.js';
import { createExits } from './exits.js';
import { createSnaps } from './snaps.js';
import { createArms } from './arms.js';
import { createJoints } from './joints.js';
import { arrows, choose, giveValue, say } from './focus.js';

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k);
  return e;
};
/** A line drawing of a symbol, for the eye only. */
export function icon(d, box = '0 0 24 24') {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  for (const [k, v] of Object.entries({ class: 'ico', viewBox: box, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}
export const warning = () => icon('M12 4 2.5 20h19zM12 10v4M12 17h.01');
export const tick = () => icon('m5 12 5 5 9-10');
const val = (x, q) => (typeof x === 'function' ? x(q) : x);
/** What `fmt` of a control gives, as text: 't:key', [key, values], or the text itself. */
const tr = (s) => (Array.isArray(s) ? t(...s) : typeof s === 'string' && s.startsWith('t:') ? t(s.slice(2)) : s);
const num = (x) => (+(+x).toFixed(2)).toLocaleString(getLang() === 'it' ? 'it-IT' : 'en-US');
// open/closed groups; anything but a plain object counts as nothing saved
const groupState = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem('uw-groups') || '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
  } catch { /* storage blocked or not JSON */ }
  return {};
})();
const saveGroups = () => { try { localStorage.setItem('uw-groups', JSON.stringify(groupState)); } catch { /* ignore */ } };
/** Is this open, as the person left it? `first`: the answer before they have touched it. */
export const keptOpen = (key, first) => !!(groupState[key] ?? first);
export function keepIsOpen(key, on) {
  groupState[key] = on;
  saveGroups();
}
/** Open a new group as the person left it, or as `open` says the first time, and remember what they do with it. */
export function keepOpen(details, key, open) {
  if (keptOpen(key, open)) details.setAttribute('open', '');
  details.addEventListener('toggle', () => keepIsOpen(key, details.open));
}

// ---------------- long lists ----------------
const drawn = new Map(); // name of a list -> how many entries it draws
let added = null;        // while "show more" draws a list again: { name, at, el }, the first entry it brings
/** The next drawing of these lists, or without names of all, begins with their first entries again. */
export function startOver(...names) {
  if (!names.length) drawn.clear();
  for (const name of names) drawn.delete(name);
}
/** The first entries of a list as elements and, when there are more, how many and a button for the next ones. `redraw()`
 *  draws the list again. `least`: this many entries have to be there. `step`: entries drawn at first, and added each time. */
export function longList(name, items, entry, redraw, least = 0, step = 50) {
  const count = Math.max(drawn.get(name) ?? step, Math.ceil(least / step) * step), left = items.length - count;
  drawn.set(name, count);
  const entries = items.slice(0, count).map(entry);
  if (added?.name === name) added.el = entries[added.at];
  if (left <= 0) return entries;
  function more() {
    drawn.set(name, count + step);
    added = { name, at: count, el: null };
    redraw();
    const { el } = added;
    added = null;
    if (!el) return;
    const first = el.matches('button') ? el : el.querySelector('button, summary') ?? el;
    if (first === el && !el.matches('button')) el.setAttribute('tabindex', '-1'); // only text: it takes the focus to be read
    first.focus();
  }
  return [...entries, h('small', { class: 'hint' }, t('pjListed', { n: num(count), m: num(items.length) })),
    h('button', { type: 'button', class: 'more', 'data-focus': `more:${name}`, onclick: more }, t('pjShowMore', { n: num(Math.min(step, left)) }))];
}

/** `shapes` describes the groups as SHAPES in parts.js does, `defaults` has the values that ↺ gives back. A group without a
 *  title is a plain block. A control with `own(q)` follows a value from elsewhere until it has one of its own: it says which
 *  of the two counts, and in place of ↺ a button takes its own value away. `keepField`: Enter gives the value of a number
 *  field and leaves the focus there. `cables`: the list of cable-list.js, for the control of that type. It is one for all
 *  shapes, moves into the group of the shape shown, and writes the title of that group. */
export function createPanel(root, { set, hover, shapes = SHAPES, defaults = DEFAULTS, keepField = false, cables = null }) {
  let shape = null;
  let current = null;
  let shown = null; // the part of a project in the editor, as visitView in visit.js gives it, and whether it is `locked`
  let off = [];     // what is disabled because the project sets it
  let items = [];   // { c, el, update(q) }
  let groups = [];  // { g, el, title, intro, fixed, note, hasCables }
  const exits = createExits({ set, hover });
  const snaps = createSnaps({ set, hover: (i) => hover(i, 'snap') });
  const arms = createArms({ set });
  const joints = createJoints({ set, hover });
  const wcells = createJoints({ set, hover, mode: 'cells' });

  /** `fixed`: the note of the group about values that the project sets. */
  function control(c, fixed) {
    const shownValue = (q) => (c.get ? c.get(q) : q[c.key]); // e.g. an automatic one
    const give = (v) => set(c.toPatch?.(current, v) ?? { [c.key]: v });
    /** The value that ↺ gives back: that of the shape, or else that of the panel. */
    const startValue = (q) => c.usual?.(q) ?? (shown?.usual ?? defaults)[c.key];
    const reset = h('button', {
      class: c.own ? 'follow' : 'reset', type: 'button',
      onclick: () => {
        if (c.own) set({ [c.key]: undefined }); else give(startValue(current));
        if (reset.hidden) el.querySelector('input').focus(); // back at its default, the button is gone
      },
    }, c.own ? '' : '↺');
    const label = h('span', { class: 'lbl' });
    const axis = h('b', { class: 'axtag', 'aria-hidden': 'true' });
    const unit = h('em');
    const head = h('div', { class: 'ctl-head' }, axis, label, unit, reset);
    const el = h('div', { class: `ctl ctl-${c.type}`, 'data-key': c.key });
    let update, settle;

    if (c.type === 'cells' || c.type === 'mm') {
      const range = h('input', { type: 'range', 'aria-label': c.key });
      const out = c.type === 'cells' ? h('output', { 'aria-live': 'off' }) : null;
      const field = c.type === 'mm' ? h('input', { type: 'number', inputmode: 'decimal', 'aria-label': c.key }) : null;
      range.addEventListener('input', () => give(+range.value));
      field?.addEventListener('change', () => { if (field.value !== '') giveValue(field, () => give(+field.value)); });
      if (!keepField) field?.addEventListener('keydown', (e) => { if (e.key === 'Enter') field.blur(); }); // else the browser sends `change`
      const box = c.type === 'mm' ? h('div', { class: 'numbox' }, field, h('span', {}, 'mm')) : out;
      el.append(head, h('div', { class: 'row' }, range, box));
      const fill = (v) => { field.value = +(+v).toFixed(2); };
      if (field) settle = () => fill(shownValue(current));
      update = (q) => {
        const min = val(c.min, q), max = val(c.max, q), step = c.step ?? 1;
        range.min = min; range.max = max; range.step = step;
        const v = shownValue(q);
        range.value = v;
        range.style.setProperty('--p', `${max > min ? ((v - min) / (max - min)) * 100 : 0}%`);
        if (field) {
          field.min = c.numMin ?? min; field.max = c.numMax ?? max; field.step = Math.min(step, 0.1);
          if (document.activeElement !== field) fill(v);
        }
        if (out) out.textContent = c.fmt ? tr(c.fmt(q, v)) : `${v}×`;
        range.setAttribute('aria-valuetext', out ? out.textContent : `${num(v)} mm`);
      };
    } else if (c.type === 'seg') {
      const seg = h('div', { class: 'seg', role: 'radiogroup' });
      const btns = c.options.map(([v, key]) => {
        const b = h('button', { type: 'button', role: 'radio', 'data-v': v, onclick: () => give(v) });
        b.dataset.label = key;
        seg.append(b);
        return b;
      });
      let offered = btns;
      arrows(seg, () => offered);
      el.append(head, seg);
      update = (q) => {
        for (const b of btns) b.textContent = b.dataset.label === 'mm' ? 'mm' : t(b.dataset.label);
        const isOn = (b) => b.dataset.v === shownValue(q);
        const values = c.offer?.(q), now = values ? btns.filter((b) => values.includes(b.dataset.v)) : btns;
        if (now.length !== offered.length) { // undo can do this while a button has the focus
          const hadFocus = seg.contains(document.activeElement);
          for (const b of offered) if (!now.includes(b)) b.removeAttribute('aria-disabled'); // out of the page, the end of a lock would miss it
          seg.replaceChildren(...(offered = now));
          if (hadFocus) offered.find(isOn).focus();
        }
        choose(offered, isOn);
      };
    } else if (c.type === 'check') {
      const box = h('input', { type: 'checkbox', onchange: (e) => set({ [c.key]: e.target.checked }) });
      el.append(h('label', { class: 'switch' }, box, h('span', { class: 'track' }), label));
      update = (q) => { box.checked = !!q[c.key]; };
    } else if (c.type === 'exits') {
      el.append(exits.el);
      update = (q) => exits.update(q, shown?.shut);
    } else if (c.type === 'joints') {
      const ed = c.mode === 'cells' ? wcells : joints;
      el.append(ed.el);
      update = (q) => ed.update(q, shown?.shut);
    } else if (c.type === 'arms') {
      el.append(arms.el);
      update = (q) => arms.update(q);
    } else if (c.type === 'snaps') {
      el.append(head, snaps.el);
      update = (q) => snaps.update(q);
    } else if (c.type === 'cables') {
      if (cables) el.append(cables.el);
      update = (q) => cables?.update({ params: q, visit: shown });
    }
    const hint = c.hint || c.own ? h('small', { class: 'hint', id: `hint-${c.key}` }) : null;
    if (hint) el.append(hint);
    const limit = c.limited ? h('small', { class: 'limit', id: `limit-${c.key}`, role: 'status' }) : null; // there before its text, to be read aloud
    if (limit) el.append(limit);
    /** The texts that belong to the control, for a screen reader. */
    function describe(isFixed) {
      const ids = [hint?.textContent && hint, limit?.textContent && limit, isFixed && fixed].filter(Boolean).map((x) => x.id).join(' ');
      for (const x of el.querySelectorAll('input, [role=radiogroup], .snaps svg, .stepper button')) if (ids) x.setAttribute('aria-describedby', ids); else x.removeAttribute('aria-describedby');
    }
    /** What the project sets can be seen and not changed: all of the control, or the open corner in the plan of a straight. */
    function fix(q) {
      const isExits = c.type === 'exits', isFixed = !!shown?.fixed(isExits ? 'exitsL' : c.key);
      const inside = isFixed ? 'input, button' : isExits && q.shape === 'straight' && shown?.fixed('cornerEnd') ? '[data-corner] button' : null;
      el.className = `ctl ctl-${c.type}${isFixed ? ' fixed' : ''}`;
      if (inside) {
        const found = [...el.querySelectorAll(inside)];
        for (const x of found) x.disabled = true;
        off.push(...found);
        fixed.hidden = false;
      }
      describe(!!inside);
    }

    return {
      c, el, settle,
      update(q) {
        const isShown = !c.show || c.show(q);
        el.hidden = !isShown;
        if (!isShown) return;
        const titleKey = val(c.label, q), nameKey = titleKey || c.aria, name = nameKey ? t(nameKey) : '';
        label.textContent = titleKey ? name : '';
        const ax = titleKey ? val(c.axis, q) : null;
        axis.hidden = !ax;
        if (ax) { axis.textContent = ax; axis.dataset.a = ax; }
        // screen readers: the visible name, or the name of the switch above for unlabeled sliders
        if (name) for (const x of el.querySelectorAll('input, [role=radiogroup]')) x.setAttribute('aria-label', name);
        unit.textContent = c.unit ? t(c.unit) : '';
        head.hidden = !titleKey;
        if (c.own) {
          const isOwn = c.own(q);
          reset.hidden = !isOwn;
          reset.textContent = t('pjFollow');
          reset.setAttribute('aria-label', `${t('pjFollow')}: ${name}`);
          say(hint, t(isOwn ? 'pjOwn' : 'pjFollows'));
        } else {
          const start = startValue(q);
          const differs = (c.type === 'cells' || c.type === 'mm') && (shown ? !shown.fixed(c.key) && shown.own(c.key) : q[c.key] !== start);
          reset.hidden = !differs;
          if (differs) { reset.title = t('reset', { v: start }); reset.setAttribute('aria-label', t('resetName', { name })); }
          if (hint) {
            const key = val(c.hint, q);
            hint.hidden = !key;
            hint.textContent = key ? t(key) : '';
          }
        }
        if (limit) say(limit, shown?.floorLimit ? t(c.limited, { n: num(shown.floorLimit) }) : '');
        update(q);
        if (c.type !== 'cables') fix(q); // the list does not belong to the project, and has texts of its own
      },
    };
  }

  /** Another tab waits for an answer: everything keeps its Tab stop, and a press says why nothing happens. */
  function drawLock(wasLocked) {
    if (!shown?.locked && !wasLocked) return;
    for (const x of root.querySelectorAll(shown?.locked ? 'input, button, [role=switch]' : 'input, button')) { // the switches of a plan are new
      if (x.closest('.cables')) continue; // it knows itself what is off
      if (shown?.locked) x.setAttribute('aria-disabled', 'true'); else x.removeAttribute('aria-disabled');
    }
  }

  function build(newShape) {
    const focused = document.activeElement;
    shape = newShape;
    items = [];
    groups = shapes[shape].groups.map((g) => {
      const hasCables = !!cables && g.controls.some((c) => c.type === 'cables');
      const title = g.title ? h('span', { class: 'gtitle' }, hasCables ? cables.title : null) : null;
      const intro = g.intro ? h('small', { class: 'hint' }) : null;
      const fixed = h('small', { class: 'hint', id: `fixed-${g.id}`, hidden: true });
      const body = h('div', { class: 'gbody' }, intro, fixed);
      const note = h('small', { class: 'hint note' });
      const el = title ? h('details', { class: 'group' }, h('summary', {}, title, h('span', { class: 'chev', 'aria-hidden': 'true' })), body, note) : h('div', {}, body, note);
      if (title) keepOpen(el, g.keep ?? `${shape}:${g.id}`, !g.closed);
      if (hasCables) el.addEventListener('toggle', () => { if (el.isConnected) cables.open(el.open); }); // it can come after the shape has gone
      for (const c of g.controls) { const it = control(c, fixed); items.push(it); body.append(it.el); }
      return { g, el, title, intro, fixed, note, hasCables };
    });
    root.replaceChildren(...groups.map((x) => x.el));
    if (cables?.el.contains(focused)) focused.focus({ preventScroll: true }); // the same element, in another place
  }

  return {
    /** `visit`: a part of a project is in the editor, and some of its values cannot be changed here. */
    update(q, visit = null) {
      const wasLocked = !!shown?.locked;
      current = q; // clamped values for the click handlers
      shown = visit;
      for (const x of off) x.disabled = false; // before the controls are drawn: some switch buttons off by themselves
      off = [];
      const isBuilt = q.shape !== shape, hadFocus = isBuilt && root.contains?.(document.activeElement);
      if (isBuilt) build(q.shape);
      for (const gr of groups) {
        gr.el.hidden = gr.g.show ? !gr.g.show(q) : false;
        if (gr.title && !gr.hasCables) gr.title.textContent = t(typeof gr.g.title === 'function' ? gr.g.title(q) : gr.g.title);
        if (gr.intro) gr.intro.textContent = t(gr.g.intro);
        gr.fixed.textContent = t('pjFixed');
        gr.fixed.hidden = true;
        const n = gr.g.note?.(q, visit);
        gr.note.hidden = !n;
        if (n) gr.note.textContent = t(n);
      }
      for (const it of items) it.update(q);
      if (isBuilt) cables?.open(!!groups.find((gr) => gr.hasCables)?.el.open); // after it knows this part
      drawLock(wasLocked);
      // undo can bring back another shape while a control has the focus, and that control is gone
      if (hadFocus && !root.contains(document.activeElement)) groups.find((gr) => gr.title && !gr.el.hidden)?.el.querySelector('summary').focus({ preventScroll: true });
    },
    /** A value was given. A field with the focus is left alone while someone types; now it shows what counts too. */
    settle() { for (const it of items) it.settle?.(); },
  };
}
export { h, num };
