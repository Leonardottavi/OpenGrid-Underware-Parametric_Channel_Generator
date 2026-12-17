// Side exits and whole-cell openings of straight channels and ramps: a 2D plan you can click
// (left wall on top, start on the left), quick buttons, and the open corner of the last cell.
import { exitJoints, openCells } from '../geometry.js';
import { t } from './i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Geometry of the plan, shared with the 3D picking in the viewer. */
export function exitGeom(q) {
  const Xo = (q.widthUnits * q.pitch) / 2 - q.edgeGap;
  const y0 = q.capStart ? q.edgeGap : 0;
  const y1 = q.lengthMode === 'mm' ? q.lengthMm : q.lengthUnits * q.pitch - (q.capEnd ? q.edgeGap : 0);
  return { Xo, Xi: Xo - q.wallThickness, y0, y1, joints: exitJoints(q), cells: openCells(q) };
}
const flip = (s, i) => { const a = s.split(''); a[i] = a[i] === '1' ? '0' : '1'; return a.join(''); };
export const toggleExit = (q, i, side) => ({ exitsL: side === 'L' ? flip(q.exitsL, i) : q.exitsL, exitsR: side === 'R' ? flip(q.exitsR, i) : q.exitsR });
export const toggleOpen = (q, j, side) => ({ opensL: side === 'L' ? flip(q.opensL, j) : q.opensL, opensR: side === 'R' ? flip(q.opensR, j) : q.opensR });

export function createExits({ set, hover }) {
  let q = null;
  const el = document.createElement('div');
  el.className = 'exits';
  el.innerHTML = `
    <div class="seg" data-quick="exits">
      <button type="button" data-q="none"></button><button type="button" data-q="all"></button>
      <button type="button" data-q="left"></button><button type="button" data-q="right"></button>
    </div>
    <div class="plan">
      <span class="side" data-side="L"></span>
      <svg role="group"></svg>
      <span class="side" data-side="R"></span>
    </div>
    <small class="hint" data-k="exitsHint"></small>
    <small class="hint" data-k="noJoints" hidden></small>
    <div class="opens">
      <span class="sub" data-k="opens"></span>
      <div class="seg" data-quick="opens">
        <button type="button" data-q="none"></button><button type="button" data-q="mid"></button><button type="button" data-q="all"></button>
      </div>
      <small class="hint" data-k="opensHint"></small>
      <span class="sub" data-k="cornerEnd"></span>
      <div class="seg" data-corner>
        <button type="button" data-v="none"></button><button type="button" data-v="left"></button><button type="button" data-v="right"></button>
      </div>
    </div>`;
  const svg = el.querySelector('svg');
  const quickLabels = { none: 'exitsNone', all: 'exitsAll', left: 'exitsLeft', right: 'exitsRight', mid: 'opensMid' };
  el.querySelector('[data-quick="exits"]').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const [l, r] = { none: ['', ''], all: ['*', '*'], left: ['*', ''], right: ['', '*'] }[b.dataset.q];
    set({ exitsL: l, exitsR: r });
  });
  el.querySelector('[data-quick="opens"]').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const n = openCells(q);
    const mid = '0' + '1'.repeat(Math.max(0, n - 2)) + (n > 1 ? '0' : '');
    const v = { none: '', mid, all: '*' }[b.dataset.q];
    set({ opensL: v, opensR: v });
  });
  el.querySelector('[data-corner]').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (b) set({ cornerEnd: b.dataset.v });
  });

  function draw() {
    const { Xo, Xi, y0, y1, joints, cells } = exitGeom(q);
    el.querySelector('[data-k="noJoints"]').hidden = joints.length > 0 || cells > 0;
    const pad = 3, ext = 7;
    svg.setAttribute('viewBox', [y0 - pad, -Xo - ext - 1, (y1 - y0) + 2 * pad, 2 * (Xo + ext + 1)].join(' '));
    svg.replaceChildren();
    const mk = (tag, attrs, parent = svg) => {
      const e = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      parent.appendChild(e);
      return e;
    };
    mk('rect', { x: y0, y: -Xo, width: y1 - y0, height: 2 * Xo, class: 'ex-floor' });
    mk('rect', { x: y0, y: -Xo, width: y1 - y0, height: Xo - Xi, class: 'ex-wall' });
    mk('rect', { x: y0, y: Xi, width: y1 - y0, height: Xo - Xi, class: 'ex-wall' });
    for (let k = 1; k * q.pitch < y1; k++) mk('line', { x1: k * q.pitch, x2: k * q.pitch, y1: -Xi, y2: Xi, class: 'ex-cell' });
    if (q.cornerEnd !== 'none') {
      const sg = q.cornerEnd === 'left' ? -1 : 1, a = (q.lengthUnits - 1) * q.pitch;
      mk('path', { d: `M${a} ${sg * Xi} L${y1} ${sg * Xi} L${y1} ${-sg * Xi}`, class: 'ex-arrow' });
    }
    const target = (cls, on, x, w, side, tip, toggle, hov) => {
      const g = mk('g', { class: `${cls}${on ? ' on' : ''}`, tabindex: '0', role: 'switch', 'aria-checked': String(on), 'aria-label': tip });
      mk('rect', { x, y: side === 'L' ? -Xo - ext : Xi - 1, width: w, height: Xo - Xi + ext + 1, rx: 1.5 }, g);
      mk('title', {}, g).textContent = tip;
      g.addEventListener('click', toggle);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      g.addEventListener('pointerenter', hov);
      g.addEventListener('pointerleave', () => hover(null));
    };
    for (let j = 0; j < cells; j++) {
      for (const side of ['L', 'R']) {
        const on = (side === 'L' ? q.opensL : q.opensR)[j] === '1';
        const tip = t('cellTip', { n: j + 1, side: t(side === 'L' ? 'sideLeft' : 'sideRight'), state: t(on ? 'openOn' : 'openOff') });
        target('ex-joint ex-open', on, j * q.pitch + 8, q.pitch - 16, side, tip, () => set(toggleOpen(q, j, side)), () => hover(j, side, true));
      }
    }
    mk('path', { d: `M${y0 + 4} 0 h${Math.min(18, (y1 - y0) / 3)} m-4 -3 l4 3 l-4 3`, class: 'ex-arrow' });
    joints.forEach((yc, i) => {
      for (const side of ['L', 'R']) {
        const on = (side === 'L' ? q.exitsL : q.exitsR)[i] === '1';
        const tip = t('jointTip', { n: i + 1, side: t(side === 'L' ? 'sideLeft' : 'sideRight'), state: t(on ? 'exitOn' : 'exitOff') });
        target('ex-joint', on, yc - 6.5, 13, side, tip, () => set(toggleExit(q, i, side)), () => hover(i, side, false));
      }
    });
  }

  return {
    el,
    update(nq) {
      q = nq;
      for (const b of el.querySelectorAll('[data-q]')) b.textContent = t(quickLabels[b.dataset.q]);
      for (const s of el.querySelectorAll('[data-k]')) s.textContent = t(s.dataset.k);
      for (const s of el.querySelectorAll('[data-side]')) s.textContent = t(s.dataset.side === 'L' ? 'sideLeft' : 'sideRight');
      el.querySelector('.opens').hidden = !(q.shape === 'straight' && q.lengthMode === 'units');
      for (const b of el.querySelectorAll('[data-corner] button')) {
        b.textContent = t({ none: 'exitsNone', left: 'sideLeft', right: 'sideRight' }[b.dataset.v]);
        b.setAttribute('aria-checked', String(b.dataset.v === q.cornerEnd));
      }
      draw();
    },
  };
}
