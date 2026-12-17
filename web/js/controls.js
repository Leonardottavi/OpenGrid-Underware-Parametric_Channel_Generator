// Control panel generated from the part registry (parts.js).
// renderPanel(root, shape) builds the groups of a shape; update(q) refreshes values, limits and visibility.
import { DEFAULTS } from '../geometry.js';
import { SHAPES } from './parts.js';
import { t, getLang } from './i18n.js';
import { createExits } from './exits.js';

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
const val = (x, q) => (typeof x === 'function' ? x(q) : x);
const tr = (s) => (typeof s === 'string' && s.startsWith('t:') ? t(s.slice(2)) : s);
const num = (x) => (+(+x).toFixed(2)).toLocaleString(getLang() === 'it' ? 'it-IT' : 'en-US');
const groupState = (() => { try { return JSON.parse(localStorage.getItem('uw-groups') || '{}'); } catch { return {}; } })();
const saveGroups = () => { try { localStorage.setItem('uw-groups', JSON.stringify(groupState)); } catch { /* ignore */ } };

export function createPanel(root, { set, hover }) {
  let shape = null;
  let current = null;
  let items = [];   // { c, el, update(q) }
  let groups = [];  // { g, el, note }
  const exits = createExits({ set, hover });

  function control(c) {
    const reset = h('button', { class: 'reset', type: 'button', onclick: () => set({ [c.key]: DEFAULTS[c.key] }) }, '↺');
    const label = h('span', { class: 'lbl' });
    const unit = h('em');
    const head = h('div', { class: 'ctl-head' }, label, unit, reset);
    const el = h('div', { class: `ctl ctl-${c.type}`, 'data-key': c.key });
    let update;

    if (c.type === 'cells' || c.type === 'mm') {
      const range = h('input', { type: 'range', 'aria-label': c.key });
      const out = c.type === 'cells' ? h('output') : null;
      const field = c.type === 'mm' ? h('input', { type: 'number', inputmode: 'decimal', 'aria-label': c.key }) : null;
      range.addEventListener('input', () => set({ [c.key]: +range.value }));
      field?.addEventListener('change', () => field.value !== '' && set({ [c.key]: +field.value }));
      field?.addEventListener('keydown', (e) => { if (e.key === 'Enter') field.blur(); });
      const box = c.type === 'mm' ? h('div', { class: 'numbox' }, field, h('span', {}, 'mm')) : out;
      el.append(head, h('div', { class: 'row' }, range, box));
      update = (q) => {
        const min = val(c.min, q), max = val(c.max, q), step = c.step ?? 1;
        range.min = min; range.max = max; range.step = step;
        range.value = q[c.key];
        range.style.setProperty('--p', `${max > min ? ((q[c.key] - min) / (max - min)) * 100 : 0}%`);
        if (field) {
          field.min = c.numMin ?? min; field.max = c.numMax ?? max; field.step = Math.min(step, 0.1);
          if (document.activeElement !== field) field.value = +(+q[c.key]).toFixed(2);
        }
        if (out) out.textContent = c.fmt ? tr(c.fmt(q, q[c.key])) : `${q[c.key]}×`;
      };
    } else if (c.type === 'seg') {
      const seg = h('div', { class: 'seg', role: 'radiogroup' });
      const btns = c.options.map(([v, key]) => {
        const b = h('button', { type: 'button', role: 'radio', 'data-v': v, onclick: () => set(c.toPatch ? c.toPatch(current, v) : { [c.key]: v }) });
        b.dataset.label = key;
        seg.append(b);
        return b;
      });
      el.append(head, seg);
      update = (q) => {
        for (const b of btns) {
          b.textContent = b.dataset.label === 'mm' ? 'mm' : t(b.dataset.label);
          b.setAttribute('aria-checked', String(b.dataset.v === q[c.key]));
        }
      };
    } else if (c.type === 'check') {
      const box = h('input', { type: 'checkbox', onchange: (e) => set({ [c.key]: e.target.checked }) });
      el.append(h('label', { class: 'switch' }, box, h('span', { class: 'track' }), label));
      update = (q) => { box.checked = !!q[c.key]; };
    } else if (c.type === 'mask') {
      const seg = h('div', { class: 'seg mask', role: 'group' });
      el.append(head, seg);
      update = (q) => {
        const mask = q[c.key];
        if (seg.dataset.mask !== mask) {
          seg.dataset.mask = mask;
          seg.replaceChildren(...[...mask].map((bit, i) => h('button', {
            type: 'button', 'aria-pressed': String(bit === '1'), title: t('slotPos', { n: i + 1 }),
            onclick: () => {
              const cur = current[c.key].split('');
              cur[i] = cur[i] === '1' ? '0' : '1';
              if (cur.includes('1')) set({ [c.key]: cur.join(''), ...c.patch });
            },
          }, `${i + 1}`)));
        }
      };
    } else if (c.type === 'exits') {
      el.append(exits.el);
      update = (q) => exits.update(q);
    }
    if (c.hint) el.append(h('small', { class: 'hint' }));
    const hint = el.querySelector('.hint');

    return {
      c, el,
      update(q) {
        const shown = !c.show || c.show(q);
        el.hidden = !shown;
        if (!shown) return;
        const name = c.label || c.aria ? t(val(c.label || c.aria, q)) : '';
        label.textContent = c.label ? name : '';
        // screen readers: the visible name, or the name of the switch above for unlabeled sliders
        if (name) for (const x of el.querySelectorAll('input, [role=radiogroup]')) x.setAttribute('aria-label', name);
        unit.textContent = c.unit ? t(c.unit) : '';
        head.hidden = !c.label;
        const differs = (c.type === 'cells' || c.type === 'mm') && q[c.key] !== DEFAULTS[c.key];
        reset.hidden = !differs;
        if (differs) reset.title = t('reset', { v: DEFAULTS[c.key] });
        if (hint) hint.textContent = t(c.hint);
        update(q);
      },
    };
  }

  function build(newShape) {
    shape = newShape;
    items = [];
    groups = SHAPES[shape].groups.map((g) => {
      const key = `${shape}:${g.id}`;
      const open = groupState[key] ?? !g.closed;
      const summary = h('summary', {}, h('span', { class: 'gtitle' }), h('span', { class: 'chev', 'aria-hidden': 'true' }));
      const body = h('div', { class: 'gbody' });
      const note = h('small', { class: 'hint note' });
      const el = h('details', { class: 'group', ...(open ? { open: true } : {}) }, summary, body, note);
      el.addEventListener('toggle', () => { groupState[key] = el.open; saveGroups(); });
      for (const c of g.controls) { const it = control(c); items.push(it); body.append(it.el); }
      return { g, el, summary, note };
    });
    root.replaceChildren(...groups.map((x) => x.el));
  }

  return {
    update(q) {
      current = q; // clamped values for the click handlers
      if (q.shape !== shape) build(q.shape);
      for (const gr of groups) {
        gr.el.hidden = gr.g.show ? !gr.g.show(q) : false;
        gr.summary.querySelector('.gtitle').textContent = t(gr.g.title);
        const n = gr.g.note?.(q);
        gr.note.hidden = !n;
        if (n) gr.note.textContent = t(n);
      }
      for (const it of items) it.update(q);
    },
    marker: exits.marker,
  };
}
export { h, num };
