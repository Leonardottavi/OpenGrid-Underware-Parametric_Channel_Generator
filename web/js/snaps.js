// Snap rail editor of holders and cable winders: the plate seen from the openGrid board, with every snap of the
// 28 mm grid (columns across, rows along the length). Each column can carry one continuous rail from the open
// end down to the round stop at its innermost snap: click a snap to make the rail of its column reach it, click
// the innermost snap of a rail to shorten it (or remove it). The same click works on the plate in the 3D view.
import { snapPlan, snapPatch, toggleSnap } from '../geometry.js';
import { t } from './i18n.js';
import { keepPlanFocus, planSwitch } from './focus.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// quick choices: (column i, plan) -> snaps on that column's rail
const QUICK = {
  edge: () => 1,
  ends: (i, p) => (i === 0 || i === p.xs.length - 1 ? p.zs.length : 0),
  all: (i, p) => p.zs.length,
};
const LABELS = { edge: 'snapsEdge', ends: 'snapsEnds', all: 'snapsAll' };

export function createSnaps({ set, hover }) {
  let q = null;
  const el = document.createElement('div');
  el.className = 'snaps';
  el.innerHTML = `
    <div class="seg" data-quick role="group">${Object.keys(QUICK).map((k) => `<button type="button" data-q="${k}"></button>`).join('')}</div>
    <svg role="group"></svg>`;
  const svg = el.querySelector('svg'), quick = el.querySelector('[data-quick]');

  quick.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    const p = b && q && snapPatch(q, QUICK[b.dataset.q]);
    if (p) set(p);
  });

  function draw() {
    const plan = snapPlan(q);
    const { W, Dz, xs, zs, lens, slotHalf: R } = plan;
    const Y = (z) => Dz - z; // the open end (z = Dz, top as printed) at the top of the drawing
    const pad = 4;
    svg.setAttribute('viewBox', [-pad, -pad - 5, W + 2 * pad, Dz + 2 * pad + 11].join(' '));
    svg.replaceChildren();
    const mk = (tag, attrs, parent = svg) => {
      const e = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      parent.appendChild(e);
      return e;
    };
    mk('rect', { x: 0, y: 0, width: W, height: Dz, rx: 3, class: 'sn-plate' });
    // openGrid cell lines: half a pitch from the snaps, across and along the plate
    const P = plan.pitch;
    for (const x of xs) for (const v of [x - P / 2, x + P / 2]) if (v > 0.5 && v < W - 0.5) mk('line', { x1: v, x2: v, y1: 0, y2: Dz, class: 'sn-grid' });
    for (const z of zs) for (const v of [z - P / 2, z + P / 2]) if (v > 0.5 && v < Dz - 0.5) mk('line', { x1: 0, x2: W, y1: Y(v), y2: Y(v), class: 'sn-grid' });
    mk('text', { x: W / 2, y: -1.8, class: 'sn-cap' }).textContent = `↑ ${t('snapsOpenEnd')}`;
    // rails: from the open end down to the round stop at the innermost snap of the column
    xs.forEach((x, i) => {
      if (!lens[i]) return;
      const yc = Y(zs[lens[i] - 1]);
      mk('path', { d: `M${x - R} ${yc} L${x - R} 0 L${x + R} 0 L${x + R} ${yc} A${R} ${R} 0 0 1 ${x - R} ${yc} Z`, class: 'sn-rail' });
    });
    zs.forEach((z, j) => xs.forEach((x, i) => {
      const on = j < lens[i], yc = Y(z);
      const tip = t('snapTip', { n: `${j + 1}·${i + 1}`, state: t(on ? 'snapOn' : 'snapOff') });
      const g = mk('g', { class: `sn-slot${on ? ' on' : ''}` });
      const shapes = mk('g', {}, g);
      mk('title', {}, shapes).textContent = tip; // on the switch itself it would be read as a description
      // click area: the grid cell of the snap (the first row reaches the open end)
      const y0 = Math.max(0, yc - P / 2), y1 = Math.min(Dz, yc + P / 2);
      mk('rect', { x: x - P / 2 + 0.6, y: y0 + 0.6, width: P - 1.2, height: y1 - y0 - 1.2, rx: 2, class: 'sn-hit' }, shapes);
      if (!on) mk('circle', { cx: x, cy: yc, r: R * 0.7, class: 'sn-free' }, shapes);
      mk('circle', { cx: x, cy: yc, r: 2, class: 'sn-dot' }, shapes);
      planSwitch(g, {
        key: `snap:${i}:${j}`, name: t('snapName', { r: j + 1, c: i + 1 }), on,
        toggle: () => { const p = toggleSnap(q, i, j); if (p) set(p); },
        enter: () => hover({ i, j }), leave: () => hover(null),
      });
    }));
    mk('text', { x: W / 2, y: Dz + pad + 3.5, class: 'sn-cap' }).textContent = t('snapsView');
  }

  return {
    el,
    update(nq) {
      q = nq;
      const { xs: { length: cols }, zs: { length: rows } } = snapPlan(q);
      keepPlanFocus(svg, draw);
      for (const x of [quick, svg]) x.setAttribute('aria-label', t('holderMount'));
      for (const b of el.querySelectorAll('[data-q]')) {
        b.textContent = t(LABELS[b.dataset.q]);
        const k = b.dataset.q;
        b.hidden = cols * rows < 2 || (k === 'edge' && rows < 2) || (k === 'ends' && cols < 3);
      }
    },
  };
}
