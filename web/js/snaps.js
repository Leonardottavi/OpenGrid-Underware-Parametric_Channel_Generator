// Snap slot editor of holders and cable winders: the plate seen from above (from the openGrid board),
// with every possible slot on the 28 mm grid; click a slot to use it or not, like the side exits of
// the channels. The same toggle is used when clicking the plate in the 3D view (main.js).
import { snapPlan, toggleSnap } from '../geometry.js';
import { t } from './i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function createSnaps({ set, hover }) {
  let q = null;
  const el = document.createElement('div');
  el.className = 'snaps';
  el.innerHTML = `
    <div class="seg" data-quick>
      <button type="button" data-q="all"></button><button type="button" data-q="ends"></button><button type="button" data-q="mid"></button>
    </div>
    <svg role="group"></svg>`;
  const svg = el.querySelector('svg');
  svg.setAttribute('aria-label', t('holderMount'));
  const labels = { all: 'snapsAll', ends: 'snapsEnds', mid: 'snapsMid' };

  el.querySelector('[data-quick]').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !q) return;
    const plan = snapPlan(q), m = plan.mask.length;
    const on = {
      all: () => true,
      ends: (i) => i === 0 || i === m - 1,
      mid: (i) => (m % 2 ? i === (m - 1) / 2 : i === m / 2 - 1 || i === m / 2),
    }[b.dataset.q];
    const mask = Array.from({ length: m }, (_, i) => (on(i) ? '1' : '0')).join('');
    set({ [plan.key]: mask, ...(q.shape === 'holder' ? { holderMount: 0 } : {}) });
  });

  function draw() {
    const plan = snapPlan(q);
    const { W, Dz, xs, mask, zc, open, pitch: P, slotHalf: R } = plan;
    const Y = (z) => Dz - z; // z = Dz ("top" end) at the top of the drawing
    const pad = 4;
    svg.setAttribute('viewBox', [-pad, -pad, W + 2 * pad, Dz + 2 * pad + 6].join(' '));
    svg.replaceChildren();
    const mk = (tag, attrs, parent = svg) => {
      const e = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      parent.appendChild(e);
      return e;
    };
    mk('rect', { x: 0, y: 0, width: W, height: Dz, rx: 3, class: 'sn-plate' });
    // openGrid cells: lines half a pitch from each slot position, across and along the plate
    const gx = new Set();
    for (const x of xs) for (const v of [x - P / 2, x + P / 2]) if (v > 0.5 && v < W - 0.5) gx.add(+v.toFixed(3));
    for (const x of gx) mk('line', { x1: x, x2: x, y1: 0, y2: Dz, class: 'sn-grid' });
    for (let z = zc - P / 2 - Math.floor((zc - P / 2) / P) * P; z < Dz - 0.5; z += P) {
      if (z > 0.5) mk('line', { x1: 0, x2: W, y1: Y(z), y2: Y(z), class: 'sn-grid' });
    }
    xs.forEach((x, i) => {
      const on = mask[i] === '1';
      const tip = t('snapTip', { n: i + 1, state: t(on ? 'snapOn' : 'snapOff') });
      const g = mk('g', { class: `sn-slot${on ? ' on' : ''}`, tabindex: '0', role: 'switch', 'aria-checked': String(on), 'aria-label': tip });
      // slot seen from above: round stop at zc, straight to the open end
      const zEnd = open > 0 ? Dz : 0, yc = Y(zc), ye = Y(zEnd);
      mk('path', { d: `M${x - R} ${yc} L${x - R} ${ye} L${x + R} ${ye} L${x + R} ${yc} A${R} ${R} 0 0 ${open > 0 ? 1 : 0} ${x - R} ${yc} Z` }, g);
      mk('text', { x, y: yc + (open > 0 ? -R / 2 : R / 2) + 1.6, class: 'sn-num' }, g).textContent = `${i + 1}`;
      mk('title', {}, g).textContent = tip;
      const toggle = () => { const p = toggleSnap(q, i); if (p) set(p); };
      g.addEventListener('click', toggle);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      g.addEventListener('pointerenter', () => hover(i));
      g.addEventListener('pointerleave', () => hover(null));
    });
    mk('text', { x: W / 2, y: Dz + pad + 3, class: 'sn-cap' }).textContent = t('snapsView');
  }

  return {
    el,
    update(nq) {
      q = nq;
      for (const b of el.querySelectorAll('[data-q]')) b.textContent = t(labels[b.dataset.q]);
      draw();
    },
  };
}
