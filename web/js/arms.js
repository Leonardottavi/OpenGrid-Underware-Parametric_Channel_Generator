// T / X junction editor as an X/Y plane: origin 0 = centre of the junction, one row per arm with its
// length (cells from the junction edge), width (cells) and, for an arm narrower than the junction, its
// position across it (half cells off the centre, kept on the grid). Y− = the start arm, X+ = right branch,
// Y+ = end arm, X− = left branch (X only).
import { armRoom, armWidth } from '../geometry.js';
import { t } from './i18n.js';
import { passFocus, say } from './focus.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
};

// arm: axis label, text key of its name, length key, direction in the plan, least length
export const ARMS = [
  { id: 'A', axis: 'Y−', name: 'armStart', len: 'armA', dir: [0, -1], min: 0 },
  { id: 'B', axis: 'X+', name: 'armRight', len: 'armB', dir: [1, 0], min: 0 },
  { id: 'C', axis: 'Y+', name: 'armEnd', len: 'armC', dir: [0, 1], min: 0 },
  { id: 'D', axis: 'X−', name: 'armLeft', len: 'armD', dir: [-1, 0], min: 0, xOnly: true },
];
const WKEY = { A: 'widthUnits', B: 'widthB', C: 'widthC', D: 'widthD' };
const LEN_MAX = 8, W_MAX = 6;
const armsOf = (q) => ARMS.filter((a) => !a.xOnly || q.shape === 'X');

/** Patch that sets one arm's width and keeps every other arm as wide as it is now. */
export function widthPatch(q, id, v) {
  const p = {};
  for (const a of armsOf(q)) p[WKEY[a.id]] = armWidth(q, a.id);
  p[WKEY[id]] = v;
  return p;
}

export function createArms({ set }) {
  const svg = svgEl('svg', { class: 'arms-plan', role: 'img' });
  const table = h('div', { class: 'arms-table' });
  const el = h('div', { class: 'arms' }, svg, table);
  let q = null;

  // two buttons around a value; put(d): one step down (-1) or up (1)
  const stepper = (signs, put) => {
    const out = h('output');
    const [minus, plus] = signs.map((s, i) => h('button', { type: 'button', class: 'st', onclick: () => put(i ? 1 : -1) }, s));
    return {
      el: h('div', { class: 'stepper' }, minus, out, plus),
      /** ends: [no lower, no higher]; acts: what each button does; of: the arm and what is changed. */
      update({ text, ends, acts = ['less', 'more'], of, title }) {
        say(out, text);
        [minus, plus].forEach((b, i) => {
          b.disabled = ends[i];
          b.setAttribute('aria-label', `${t(acts[i])}: ${of}`);
          if (title) b.title = title;
        });
        passFocus(minus, plus);
      },
    };
  };

  const half = (s) => (s ? `${s < 0 ? '−' : '+'}${Math.floor(Math.abs(s) / 2) || ''}${Math.abs(s) % 2 ? '½' : ''}` : '0');
  const rows = ARMS.map((a) => {
    const k = `shift${a.id}`, across = a.dir[0] === 0; // Y arms move along X, X arms along Y
    const len = stepper(['−', '+'], (d) => set({ [a.len]: q[a.len] + d }));
    const wid = stepper(['−', '+'], (d) => set(widthPatch(q, a.id, armWidth(q, a.id) + d)));
    // position across the junction: one step = one cell (two half cells), arrows along the axis it moves on
    const pos = stepper(across ? ['←', '→'] : ['↓', '↑'], (d) => set({ [k]: q[k] + 2 * d }));
    const name = h('b', { class: 'axtag', 'data-a': a.axis[0] }, a.axis);
    const row = h('div', { class: 'arm-row', 'data-arm': a.id }, name, len.el, wid.el, pos.el);
    return {
      a, row, name,
      update() {
        const of = (what) => `${t(a.name)}, ${t(what)}`;
        const l = q[a.len], w = armWidth(q, a.id), s = q[k] || 0, room = armRoom(q, a.id);
        len.update({ text: `${l}`, ends: [l <= a.min, l >= LEN_MAX], of: of('armLen') });
        wid.update({ text: `${w}`, ends: [w <= 1, w >= W_MAX], of: of('armWid') });
        pos.update({
          text: room ? half(s) : '—', ends: [s - 2 < -room, s + 2 > room], acts: across ? ['dirLeft', 'dirRight'] : ['dirDown', 'dirUp'],
          of: of('armPos'), title: t(room ? (across ? 'armPosX' : 'armPosY') : 'armPosNone'),
        });
      },
    };
  });
  const head = [h('span'), h('span', { class: 'colh' }), h('span', { class: 'colh' }), h('span', { class: 'colh' })];
  table.append(h('div', { class: 'arm-row arm-head' }, ...head), ...rows.map((r) => r.row));

  function draw() {
    const S = 1; // one cell = 1 unit
    const arms = armsOf(q).map((a) => ({ a, L: q[a.len], w: armWidth(q, a.id), o: (q[`shift${a.id}`] || 0) / 2 }));
    const by = Object.fromEntries(arms.map((x) => [x.a.id, x]));
    // junction half sizes (as in the geometry): along X as wide as Y arms, along Y as wide as X arms
    const JX = Math.max(by.A.w, by.C.w) / 2, JY = Math.max(by.B.w, by.D ? by.D.w : 0) / 2;
    const rects = [{ x0: -JX, x1: JX, y0: -JY, y1: JY, j: true }];
    for (const { a, L, w, o } of arms) {
      if (!L) continue;
      const [dx, dy] = a.dir;
      if (dx) rects.push({ x0: dx > 0 ? JX : -JX - L * S, x1: dx > 0 ? JX + L * S : -JX, y0: o - w / 2, y1: o + w / 2, id: a.id });
      else rects.push({ x0: o - w / 2, x1: o + w / 2, y0: dy > 0 ? JY : -JY - L * S, y1: dy > 0 ? JY + L * S : -JY, id: a.id });
    }
    const ext = Math.max(...rects.flatMap((r) => [-r.x0, r.x1, -r.y0, r.y1])) + 0.9;
    const k = 100 / ext; // scale so the plan fits a 200 × 200 box around the origin
    svg.setAttribute('viewBox', '-112 -112 224 224');
    svg.replaceChildren();
    const g = svgEl('g', { transform: 'scale(1,-1)' });
    g.append(svgEl('line', { x1: -108, y1: 0, x2: 108, y2: 0, class: 'ax' }), svgEl('line', { x1: 0, y1: -108, x2: 0, y2: 108, class: 'ax' }));
    for (const r of rects) {
      g.append(svgEl('rect', { x: r.x0 * k, y: r.y0 * k, width: (r.x1 - r.x0) * k, height: (r.y1 - r.y0) * k, class: r.j ? 'jn' : 'arm', 'data-arm': r.id || '' }));
    }
    g.append(svgEl('circle', { cx: 0, cy: 0, r: 3, class: 'origin' }));
    svg.append(g);
    const label = (x, y, s, cls = 'axl') => { const e = svgEl('text', { x, y, class: cls }); e.textContent = s; svg.append(e); };
    label(104, -4, 'X', 'axn axX'); label(4, -100, 'Y', 'axn axY'); label(5, 12, '0', 'org');
    for (const { a, L, o } of arms) {
      const [dx, dy] = a.dir;
      const far = Math.min(((dx ? JX : JY) + L * S) * k + 9, 104);
      label(dx * far + (dy ? o * k : 0), -dy * far + 4 - (dx ? o * k : 0), a.axis, `axl ax${a.axis[0]}`);
    }
    svg.setAttribute('aria-label', arms.map(({ a, L, w }) => `${a.axis} ${L}×${w}`).join(', '));
  }

  return {
    el,
    update(nq) {
      q = nq;
      head[1].textContent = t('armLen');
      head[2].textContent = t('armWid');
      head[3].textContent = t('armPos');
      for (const r of rows) {
        r.row.hidden = r.a.xOnly && q.shape !== 'X';
        if (r.row.hidden) continue;
        r.name.title = t(`arm${r.a.id}Tip`);
        r.update();
      }
      draw();
    },
  };
}
