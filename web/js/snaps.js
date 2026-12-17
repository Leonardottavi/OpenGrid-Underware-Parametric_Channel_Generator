// Snap seat editor of holders and cable winders: the plate seen from the openGrid board, with every seat on
// the 28 mm grid (columns across, rows along the length); click a seat to use it or not, like the side exits
// of the channels. The same toggle is used when clicking the plate in the 3D view (main.js).
import { snapPlan, snapPatch, toggleSnap } from '../geometry.js';
import { t } from './i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// quick choices: (column i, row j, plan) -> seat used
const QUICK = {
  edge: (i, j) => j === 0,
  corners: (i, j, p) => (i === 0 || i === p.xs.length - 1) && (j === 0 || j === p.zs.length - 1),
  all: () => true,
  alternate: (i, j) => (i + j) % 2 === 0,
};
const LABELS = { edge: 'snapsEdge', corners: 'snapsCorners', all: 'snapsAll', alternate: 'snapsAlt' };

export function createSnaps({ set, hover }) {
  let q = null;
  const el = document.createElement('div');
  el.className = 'snaps';
  el.innerHTML = `
    <div class="seg" data-quick>${Object.keys(QUICK).map((k) => `<button type="button" data-q="${k}"></button>`).join('')}</div>
    <svg role="group"></svg>`;
  const svg = el.querySelector('svg');

  el.querySelector('[data-quick]').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    const p = b && q && snapPatch(q, QUICK[b.dataset.q]);
    if (p) set(p);
  });

  function draw() {
    const plan = snapPlan(q);
    const { W, Dz, xs, zs, rows, slotHalf: R, keyR, slide } = plan;
    const Y = (z) => Dz - z; // the open end (z = Dz, top as printed) at the top of the drawing
    const pad = 4;
    svg.setAttribute('viewBox', [-pad, -pad - 5, W + 2 * pad, Dz + 2 * pad + 11].join(' '));
    svg.setAttribute('aria-label', t('holderMount'));
    svg.replaceChildren();
    const mk = (tag, attrs, parent = svg) => {
      const e = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      parent.appendChild(e);
      return e;
    };
    mk('rect', { x: 0, y: 0, width: W, height: Dz, rx: 3, class: 'sn-plate' });
    // openGrid cell lines: half a pitch from the seats, across and along the plate
    const P = plan.pitch;
    for (const x of xs) for (const v of [x - P / 2, x + P / 2]) if (v > 0.5 && v < W - 0.5) mk('line', { x1: v, x2: v, y1: 0, y2: Dz, class: 'sn-grid' });
    for (const z of zs) for (const v of [z - P / 2, z + P / 2]) if (v > 0.5 && v < Dz - 0.5) mk('line', { x1: 0, x2: W, y1: Y(v), y2: Y(v), class: 'sn-grid' });
    mk('text', { x: W / 2, y: -1.8, class: 'sn-cap' }).textContent = `↑ ${t('snapsOpenEnd')}`;
    let n = 0;
    rows.forEach((row, j) => xs.forEach((x, i) => {
      const on = row[i] === '1', z = zs[j], ze = z + slide, out = ze >= Dz - 1e-6;
      n++;
      const tip = t('snapTip', { n: `${j + 1}·${i + 1}`, state: t(on ? 'snapOn' : 'snapOff') });
      const g = mk('g', { class: `sn-slot${on ? ' on' : ''}`, tabindex: '0', role: 'switch', 'aria-checked': String(on), 'aria-label': tip });
      // click area: the grid cell of the seat
      const yc = Y(z), ye = out ? 0 : Y(ze);
      mk('rect', { x: x - P / 2 + 0.6, y: Math.max(0, yc - P / 2) + 0.6, width: P - 1.2, height: Math.min(Dz, yc + P / 2) - Math.max(0, yc - P / 2) - 1.2, rx: 2, class: 'sn-hit' }, g);
      if (on) {
        // seat seen from the board: round stop at z, dovetail towards the open end, entry pocket (or the open end)
        if (!out) mk('circle', { cx: x, cy: ye, r: keyR, class: 'sn-key' }, g);
        mk('path', { d: `M${x - R} ${yc} L${x - R} ${ye} L${x + R} ${ye} L${x + R} ${yc} A${R} ${R} 0 0 1 ${x - R} ${yc} Z` }, g);
      } else mk('circle', { cx: x, cy: yc, r: R * 0.7, class: 'sn-free' }, g);
      mk('circle', { cx: x, cy: yc, r: 2, class: 'sn-dot' }, g);
      mk('title', {}, g).textContent = tip;
      const toggle = () => { const p = toggleSnap(q, i, j); if (p) set(p); };
      g.addEventListener('click', toggle);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      g.addEventListener('pointerenter', () => hover({ i, j }));
      g.addEventListener('pointerleave', () => hover(null));
    }));
    mk('text', { x: W / 2, y: Dz + pad + 3.5, class: 'sn-cap' }).textContent = t('snapsView');
    return n;
  }

  return {
    el,
    update(nq) {
      q = nq;
      const n = draw();
      for (const b of el.querySelectorAll('[data-q]')) {
        b.textContent = t(LABELS[b.dataset.q]);
        b.hidden = n < 2 || (b.dataset.q === 'corners' && n < 3);
      }
    },
  };
}
