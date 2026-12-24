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
const val = (x, q) => (typeof x === 'function' ? x(q) : x);
const tr = (s) => (typeof s === 'string' && s.startsWith('t:') ? t(s.slice(2)) : s);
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
/** Open a new group as the person left it, or as `open` says the first time, and remember what they do with it. */
export function keepOpen(details, key, open) {
  if (groupState[key] ?? open) details.setAttribute('open', '');
  details.addEventListener('toggle', () => { groupState[key] = details.open; saveGroups(); });
}

/** `shapes` describes the groups as SHAPES in parts.js does, `defaults` has the values that ↺ gives back. A group without a
 *  title is a plain block. A control with `own(q)` follows a value from elsewhere until it has one of its own: it says which
 *  of the two counts, and in place of ↺ a button takes its own value away. `keepField`: Enter gives the value of a number
 *  field and leaves the focus there. */
export function createPanel(root, { set, hover, shapes = SHAPES, defaults = DEFAULTS, keepField = false }) {
  let shape = null;
  let current = null;
  let items = [];   // { c, el, update(q) }
  let groups = [];  // { g, el, title, intro, note }
  const exits = createExits({ set, hover });
  const snaps = createSnaps({ set, hover: (i) => hover(i, 'snap') });
  const arms = createArms({ set });
  const joints = createJoints({ set, hover });
  const wcells = createJoints({ set, hover, mode: 'cells' });

  function control(c) {
    const reset = h('button', {
      class: c.own ? 'follow' : 'reset', type: 'button',
      onclick: () => {
        set({ [c.key]: c.own ? undefined : defaults[c.key] });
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
      range.addEventListener('input', () => set({ [c.key]: +range.value }));
      field?.addEventListener('change', () => { if (field.value !== '') giveValue(field, () => set({ [c.key]: +field.value })); });
      if (!keepField) field?.addEventListener('keydown', (e) => { if (e.key === 'Enter') field.blur(); }); // else the browser sends `change`
      const box = c.type === 'mm' ? h('div', { class: 'numbox' }, field, h('span', {}, 'mm')) : out;
      el.append(head, h('div', { class: 'row' }, range, box));
      const shownValue = (q) => (c.get ? c.get(q) : q[c.key]); // e.g. an automatic one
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
        const b = h('button', { type: 'button', role: 'radio', 'data-v': v, onclick: () => set(c.toPatch ? c.toPatch(current, v) : { [c.key]: v }) });
        b.dataset.label = key;
        seg.append(b);
        return b;
      });
      arrows(seg, () => btns);
      el.append(head, seg);
      update = (q) => {
        for (const b of btns) b.textContent = b.dataset.label === 'mm' ? 'mm' : t(b.dataset.label);
        choose(btns, (b) => b.dataset.v === q[c.key]);
      };
    } else if (c.type === 'check') {
      const box = h('input', { type: 'checkbox', onchange: (e) => set({ [c.key]: e.target.checked }) });
      el.append(h('label', { class: 'switch' }, box, h('span', { class: 'track' }), label));
      update = (q) => { box.checked = !!q[c.key]; };
    } else if (c.type === 'exits') {
      el.append(exits.el);
      update = (q) => exits.update(q);
    } else if (c.type === 'joints') {
      const ed = c.mode === 'cells' ? wcells : joints;
      el.append(ed.el);
      update = (q) => ed.update(q);
    } else if (c.type === 'arms') {
      el.append(arms.el);
      update = (q) => arms.update(q);
    } else if (c.type === 'snaps') {
      el.append(head, snaps.el);
      update = (q) => snaps.update(q);
    }
    const hint = c.hint || c.own ? h('small', { class: 'hint', id: `hint-${c.key}` }) : null;
    if (hint) {
      for (const x of el.querySelectorAll('input, [role=radiogroup], .snaps svg')) x.setAttribute('aria-describedby', hint.id);
      el.append(hint);
    }

    return {
      c, el, settle,
      update(q) {
        const shown = !c.show || c.show(q);
        el.hidden = !shown;
        if (!shown) return;
        const name = c.label || c.aria ? t(val(c.label || c.aria, q)) : '';
        label.textContent = c.label ? name : '';
        const ax = c.label ? val(c.axis, q) : null;
        axis.hidden = !ax;
        if (ax) { axis.textContent = ax; axis.dataset.a = ax; }
        // screen readers: the visible name, or the name of the switch above for unlabeled sliders
        if (name) for (const x of el.querySelectorAll('input, [role=radiogroup]')) x.setAttribute('aria-label', name);
        unit.textContent = c.unit ? t(c.unit) : '';
        head.hidden = !c.label;
        if (c.own) {
          const isOwn = c.own(q);
          reset.hidden = !isOwn;
          reset.textContent = t('pjFollow');
          reset.setAttribute('aria-label', `${t('pjFollow')}: ${name}`);
          say(hint, t(isOwn ? 'pjOwn' : 'pjFollows'));
        } else {
          const differs = (c.type === 'cells' || c.type === 'mm') && q[c.key] !== defaults[c.key];
          reset.hidden = !differs;
          if (differs) { reset.title = t('reset', { v: defaults[c.key] }); reset.setAttribute('aria-label', t('resetName', { name })); }
          if (hint) hint.textContent = t(c.hint);
        }
        update(q);
      },
    };
  }

  function build(newShape) {
    shape = newShape;
    items = [];
    groups = shapes[shape].groups.map((g) => {
      const title = g.title ? h('span', { class: 'gtitle' }) : null;
      const intro = g.intro ? h('small', { class: 'hint' }) : null;
      const body = h('div', { class: 'gbody' }, intro);
      const note = h('small', { class: 'hint note' });
      const el = title ? h('details', { class: 'group' }, h('summary', {}, title, h('span', { class: 'chev', 'aria-hidden': 'true' })), body, note) : h('div', {}, body, note);
      if (title) keepOpen(el, `${shape}:${g.id}`, !g.closed);
      for (const c of g.controls) { const it = control(c); items.push(it); body.append(it.el); }
      return { g, el, title, intro, note };
    });
    root.replaceChildren(...groups.map((x) => x.el));
  }

  return {
    update(q) {
      current = q; // clamped values for the click handlers
      if (q.shape !== shape) build(q.shape);
      for (const gr of groups) {
        gr.el.hidden = gr.g.show ? !gr.g.show(q) : false;
        if (gr.title) gr.title.textContent = t(typeof gr.g.title === 'function' ? gr.g.title(q) : gr.g.title);
        if (gr.intro) gr.intro.textContent = t(gr.g.intro);
        const n = gr.g.note?.(q);
        gr.note.hidden = !n;
        if (n) gr.note.textContent = t(n);
      }
      for (const it of items) it.update(q);
    },
    /** A value was given. A field with the focus is left alone while someone types; now it shows what counts too. */
    settle() { for (const it of items) it.settle?.(); },
  };
}
export { h, num };
