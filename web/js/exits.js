// Side exits and whole-cell openings of straight channels and ramps: a 2D plan you can click
// (left wall on top, start on the left), quick buttons, and the open corner of the last cell.
// Curves / corners (L): a top view of the piece where every cell of both arms has a wall stretch on the
// outer and the inner side that can be removed.
import { EXIT_HALF, exitJoints, openCells } from '../geometry.js';
import { t } from './i18n.js';
import { arrows, choose, keepPlanFocus, planSwitch } from './focus.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Geometry of the plan, shared with the 3D picking in the viewer. */
export function exitGeom(q) {
  const Xo = (q.widthUnits * q.pitch) / 2 - q.edgeGap;
  const y0 = q.capStart ? q.edgeGap : 0;
  const y1 = q.lengthMode === 'mm' ? q.lengthMm : q.lengthUnits * q.pitch - (q.capEnd ? q.edgeGap : 0);
  return { Xo, Xi: Xo - q.wallThickness, y0, y1, joints: exitJoints(q), cells: openCells(q) };
}
/** Cells of a curve / corner (L) that can be opened: arm A from its open end, then arm B from the curve.
 *  Each cell is a stretch [yA, yB] of its arm's local frame (along +Y, centred on X = 0), placed by rot, tx, ty. */
export function curveGeom(q) {
  const S = q.pitch, hw = q.widthUnits * S / 2, Xo = hw - q.edgeGap, Xi = Xo - q.wallThickness;
  const R = hw + (q.radius - 1) * S;
  const A = { rot: 0, tx: 0, ty: 0, c0: 0, len: q.radius > 0 ? q.armA * S : (q.armA + q.widthUnits) * S - q.edgeGap };
  const B = q.radius > 0 ? { rot: -90, tx: R, ty: q.armA * S + R, c0: 0, len: q.armB * S }
    : { rot: -90, tx: 0, ty: q.armA * S + hw, c0: hw, len: hw + q.armB * S };
  const cells = [];
  for (let i = 0; i < q.armA; i++) cells.push({ ...A, yA: i * S, yB: (i + 1) * S });
  for (let j = 0; j < q.armB; j++) cells.push({ ...B, yA: B.c0 + j * S, yB: B.c0 + (j + 1) * S });
  return { S, Xo, Xi, R, A, B, cells, curve: q.radius > 0, arcY: q.armA * S };
}
/** A point of the part frame in the local frame of an arm (or cell). */
export function toLocal(a, p) {
  const r = -a.rot * Math.PI / 180, x = p.x - a.tx, y = p.y - a.ty;
  return { x: x * Math.cos(r) - y * Math.sin(r), y: x * Math.sin(r) + y * Math.cos(r) };
}
export function toWorld(a, x, y) {
  const r = a.rot * Math.PI / 180;
  return { x: a.tx + x * Math.cos(r) - y * Math.sin(r), y: a.ty + x * Math.sin(r) + y * Math.cos(r) };
}
const flip = (s, i) => { const a = s.split(''); a[i] = a[i] === '1' ? '0' : '1'; return a.join(''); };
export const toggleExit = (q, i, side) => ({ exitsL: side === 'L' ? flip(q.exitsL, i) : q.exitsL, exitsR: side === 'R' ? flip(q.exitsR, i) : q.exitsR });
export const toggleOpen = (q, j, side) => ({ opensL: side === 'L' ? flip(q.opensL, j) : q.opensL, opensR: side === 'R' ? flip(q.opensR, j) : q.opensR });

export function createExits({ set, hover }) {
  let q = null, shut = []; // shut: the `data-focus` of the openings that cannot be switched on
  const el = document.createElement('div');
  el.className = 'exits';
  el.innerHTML = `
    <div class="seg" data-quick="exits" role="group" data-aria="exits">
      <button type="button" data-q="none"></button><button type="button" data-q="all"></button>
      <button type="button" data-q="left"></button><button type="button" data-q="right"></button>
    </div>
    <div class="plan">
      <span class="side" data-side="L"></span>
      <svg role="group"></svg>
      <span class="side" data-side="R"></span>
    </div>
    <small class="hint" id="why-shut" data-k="pjOpenShut" hidden></small>
    <small class="hint" id="hint-exits" data-k="exitsHint"></small>
    <small class="hint" data-k="noJoints" hidden></small>
    <div class="opens">
      <span class="sub" data-k="opens"></span>
      <div class="seg" data-quick="opens" role="group" data-aria="opens">
        <button type="button" data-q="none"></button><button type="button" data-q="mid"></button><button type="button" data-q="all"></button>
      </div>
      <small class="hint" id="hint-opens" data-k="opensHint"></small>
      <span class="sub" data-k="cornerEnd"></span>
      <div class="seg" data-corner role="radiogroup" data-aria="cornerEnd">
        <button type="button" role="radio" data-v="none"></button><button type="button" role="radio" data-v="left"></button><button type="button" role="radio" data-v="right"></button>
      </div>
    </div>`;
  const svg = el.querySelector('svg');
  const corner = el.querySelector('[data-corner]'), corners = corner.querySelectorAll('button');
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
  corner.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (b) set({ cornerEnd: b.dataset.v });
  });
  arrows(corner, () => corners);

  const mk = (tag, attrs, parent = svg) => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent.appendChild(e);
    return e;
  };
  /** A wall stretch to click: joint i or, as 'ex-joint ex-open', the whole cell i. wall: text of its side; box: its rect. */
  const target = (cls, on, box, i, side, wall, parent) => {
    const cell = cls !== 'ex-joint';
    const at = { n: i + 1, side: t(wall) }, key = `${cell ? 'open' : 'exit'}:${side}:${i}`, isShut = shut.includes(key);
    const g = mk('g', { class: `${cls}${on ? ' on' : ''}${isShut ? ' shut' : ''}` }, parent);
    // the tooltip says the state too; on the switch itself it would be read as a description
    mk('title', {}, mk('rect', { ...box, rx: 1.5 }, g)).textContent = isShut ? t('pjOpenShut') : cell
      ? t('cellTip', { ...at, state: t(on ? 'openOn' : 'openOff') }) : t('jointTip', { ...at, state: t(on ? 'exitOn' : 'exitOff') });
    planSwitch(g, {
      key, name: cell ? t('cellName', at) : t('jointName', at), on, off: isShut ? 'why-shut' : null,
      toggle: () => set((cell ? toggleOpen : toggleExit)(q, i, side)),
      enter: () => hover(i, side, cell), leave: () => hover(null),
    });
  };

  // curve / corner: top view (part frame, Y up), arms as straight strips and the curve as a ring
  function drawCurve() {
    const G = curveGeom(q), { Xo, Xi, R, A, B } = G, ext = 7, pad = 3;
    svg.replaceChildren();
    const pts = [];
    for (const a of [A, B]) for (const x of [-Xo - ext, Xo + ext]) for (const y of [0, a.len]) pts.push(toWorld(a, x, y));
    const x0 = Math.min(...pts.map((p) => p.x)) - pad, x1 = Math.max(...pts.map((p) => p.x)) + pad;
    const yb = Math.min(...pts.map((p) => p.y)) - pad, yt = Math.max(...pts.map((p) => p.y)) + pad;
    svg.setAttribute('viewBox', [x0, -yt, x1 - x0, yt - yb].join(' '));
    const root = mk('g', { transform: 'scale(1,-1)' });
    const arm = (a) => mk('g', { transform: `translate(${a.tx} ${a.ty}) rotate(${a.rot})` }, root);
    const ring = (r0, r1, cls) => {
      const n = 32, c = (r, i) => { const t = Math.PI - (i / n) * Math.PI / 2; return `${R + r * Math.cos(t)} ${G.arcY + r * Math.sin(t)}`; };
      const d = [...Array(n + 1).keys()].map((i) => c(r1, i)).concat([...Array(n + 1).keys()].reverse().map((i) => c(Math.max(0, r0), i)));
      mk('path', { d: `M${d.join(' L')} Z`, class: cls }, root);
    };
    for (const a of [A, B]) {
      if (a.len <= 0) continue;
      const g = arm(a);
      mk('rect', { x: -Xo, y: 0, width: 2 * Xo, height: a.len, class: 'ex-floor' }, g);
      mk('rect', { x: -Xo, y: 0, width: Xo - Xi, height: a.len, class: 'ex-wall' }, g);
      mk('rect', { x: Xi, y: 0, width: Xo - Xi, height: a.len, class: 'ex-wall' }, g);
    }
    if (G.curve) { ring(R - Xo, R + Xo, 'ex-floor'); ring(R + Xi, R + Xo, 'ex-wall'); if (R - Xi > 0) ring(R - Xo, R - Xi, 'ex-wall'); }
    G.cells.forEach((c) => { const g = arm(c); for (const y of [c.yA, c.yB]) mk('line', { x1: -Xi, x2: Xi, y1: y, y2: y, class: 'ex-cell' }, g); });
    mk('path', { d: `M0 4 v${Math.min(14, A.len / 2)} m-3 -4 l3 4 l3 -4`, class: 'ex-arrow' }, arm(A));
    G.cells.forEach((c, j) => {
      for (const side of ['L', 'R']) {
        const box = { x: side === 'L' ? -Xo - ext : Xi - 1, y: c.yA + 6, width: Xo - Xi + ext + 1, height: q.pitch - 12 };
        target('ex-joint ex-open', q[`opens${side}`][j] === '1', box, j, side, side === 'L' ? 'sideOuter' : 'sideInner', arm(c));
      }
    });
  }

  function draw() {
    if (q.shape === 'L') { drawCurve(); return; }
    const { Xo, Xi, y0, y1, joints, cells } = exitGeom(q);
    el.querySelector('[data-k="noJoints"]').hidden = joints.length > 0 || cells > 0;
    const pad = 3, ext = 7;
    svg.setAttribute('viewBox', [y0 - pad, -Xo - ext - 1, (y1 - y0) + 2 * pad, 2 * (Xo + ext + 1)].join(' '));
    svg.replaceChildren();
    mk('rect', { x: y0, y: -Xo, width: y1 - y0, height: 2 * Xo, class: 'ex-floor' });
    mk('rect', { x: y0, y: -Xo, width: y1 - y0, height: Xo - Xi, class: 'ex-wall' });
    mk('rect', { x: y0, y: Xi, width: y1 - y0, height: Xo - Xi, class: 'ex-wall' });
    for (let k = 1; k * q.pitch < y1; k++) mk('line', { x1: k * q.pitch, x2: k * q.pitch, y1: -Xi, y2: Xi, class: 'ex-cell' });
    if (q.cornerEnd !== 'none') {
      const sg = q.cornerEnd === 'left' ? -1 : 1, a = (q.lengthUnits - 1) * q.pitch;
      mk('path', { d: `M${a} ${sg * Xi} L${y1} ${sg * Xi} L${y1} ${-sg * Xi}`, class: 'ex-arrow' });
    }
    const onWall = (cls, on, x, width, i, side) => target(cls, on, { x, y: side === 'L' ? -Xo - ext : Xi - 1, width, height: Xo - Xi + ext + 1 },
      i, side, side === 'L' ? 'sideLeft' : 'sideRight');
    for (let j = 0; j < cells; j++) {
      for (const side of ['L', 'R']) onWall('ex-joint ex-open', q[`opens${side}`][j] === '1', j * q.pitch + 8, q.pitch - 16, j, side);
    }
    mk('path', { d: `M${y0 + 4} 0 h${Math.min(18, (y1 - y0) / 3)} m-4 -3 l4 3 l-4 3`, class: 'ex-arrow' });
    joints.forEach((yc, i) => {
      for (const side of ['L', 'R']) {
        const on = q[`exits${side}`][i] === '1';
        onWall('ex-joint', on, yc - EXIT_HALF, 2 * EXIT_HALF, i, side);
      }
    });
  }

  return {
    el,
    update(nq, shutNow = []) {
      q = nq;
      shut = shutNow;
      el.querySelector('#why-shut').hidden = !shut.length;
      for (const b of el.querySelectorAll('[data-q]')) b.textContent = t(quickLabels[b.dataset.q]);
      for (const s of el.querySelectorAll('[data-k]')) s.textContent = t(s.dataset.k);
      for (const s of el.querySelectorAll('[data-aria]')) s.setAttribute('aria-label', t(s.dataset.aria));
      for (const s of el.querySelectorAll('[data-side]')) s.textContent = t(s.dataset.side === 'L' ? 'sideLeft' : 'sideRight');
      const curve = q.shape === 'L';
      el.querySelector('.opens').hidden = !curve && !(q.shape === 'straight' && q.lengthMode === 'units');
      for (const e of el.querySelectorAll('[data-quick="exits"], .plan .side, [data-k="exitsHint"], [data-k="cornerEnd"], [data-corner], [data-k="opens"], [data-quick="opens"] [data-q="mid"]')) e.hidden = curve;
      el.querySelector('[data-k="opensHint"]').textContent = t(curve ? 'opensHintL' : 'opensHint');
      if (curve) el.querySelector('[data-k="noJoints"]').hidden = true;
      svg.classList.toggle('curve', curve);
      svg.setAttribute('aria-label', t(curve ? 'opens' : 'exits'));
      svg.setAttribute('aria-describedby', curve ? 'hint-opens' : 'hint-exits');
      for (const b of corners) b.textContent = t({ none: 'exitsNone', left: 'sideLeft', right: 'sideRight' }[b.dataset.v]);
      choose(corners, (b) => b.dataset.v === q.cornerEnd);
      keepPlanFocus(svg, draw);
    },
  };
}
