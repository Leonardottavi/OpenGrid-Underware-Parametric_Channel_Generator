// Side exits of curves, T, X, S and Y: a top view of the whole piece (X to the right, Y up) with every
// openGrid joint where the wall can get an exit window, as on the straight channels. Click to toggle.
// In 'cells' mode (T, X, S, Y) the targets are the wall cells that can be opened whole (clip included).
import { EXIT_HALF, channelLayout, wallCells, wallJoints } from '../geometry.js';
import { t } from './i18n.js';
import { keepPlanFocus, planSwitch } from './focus.js';

const NS = 'http://www.w3.org/2000/svg';
const flip = (s, i) => { const a = s.split(''); a[i] = a[i] === '1' ? '0' : '1'; return a.join(''); };
export const toggleJoint = (q, i) => ({ exitsJ: flip(q.exitsJ, i) });
export const toggleCell = (q, i) => ({ opensJ: flip(q.opensJ, i) });

export function createJoints({ set, hover, mode = 'joints' }) {
  const cells = mode === 'cells', key = cells ? 'opensJ' : 'exitsJ';
  let q = null, shut = []; // shut: the `data-focus` of the openings that cannot be switched on
  const el = document.createElement('div');
  el.className = 'exits joints';
  el.innerHTML = `
    <div class="seg" role="group"><button type="button" data-q="none"></button><button type="button" data-q="all"></button></div>
    <svg role="group" class="curve" aria-describedby="hint-${key}"></svg>
    <small class="hint" id="why-${key}" data-k="pjOpenShut" hidden></small>
    <small class="hint" id="hint-${key}" data-k="${cells ? 'cellsHint' : 'jointsHint'}"></small>
    <small class="hint" data-k="${cells ? 'noCells' : 'noJoints'}" data-none hidden></small>`;
  const svg = el.querySelector('svg');
  el.querySelector('.seg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]');
    if (b && q) set({ [key]: (b.dataset.q === 'all' ? '1' : '0').repeat(q[key].length) });
  });

  const mk = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent.appendChild(e);
    return e;
  };

  function draw() {
    const { runs, arcs } = channelLayout(q);
    const joints = cells ? wallCells(q) : wallJoints(q);
    const S = q.pitch, g = q.edgeGap, tw = q.wallThickness, XO = q.widthUnits * S / 2 - g;
    const half = (r) => (r.w || q.widthUnits) * S / 2 - g;
    svg.replaceChildren();
    // bounds
    const pts = [];
    const tw2 = (r, x, y) => { const a = r.rot * Math.PI / 180; return [r.tx + x * Math.cos(a) - y * Math.sin(a), r.ty + x * Math.sin(a) + y * Math.cos(a)]; };
    for (const r of runs) for (const x of [-half(r), half(r)]) for (const y of [r.y0, r.y1]) pts.push(tw2(r, x, y));
    for (const a of arcs) for (let i = 0; i <= 8; i++) {
      const th = (a.startDeg + a.sweepDeg * i / 8) * Math.PI / 180;
      pts.push([a.cx + (a.R + XO) * Math.cos(th), a.cy + (a.R + XO) * Math.sin(th)]);
    }
    const pad = 6;
    const x0 = Math.min(...pts.map((p) => p[0])) - pad, x1 = Math.max(...pts.map((p) => p[0])) + pad;
    const y0 = Math.min(...pts.map((p) => p[1])) - pad, y1 = Math.max(...pts.map((p) => p[1])) + pad;
    svg.setAttribute('viewBox', [x0, -y1, x1 - x0, y1 - y0].join(' '));
    const root = mk('g', { transform: 'scale(1,-1)' }, svg);
    const frame = (r) => mk('g', { transform: `translate(${r.tx} ${r.ty}) rotate(${r.rot})` }, root);
    const ring = (a, r0, r1, cls) => {
      const n = Math.max(8, Math.ceil(a.sweepDeg / 4));
      const c = (r, i) => { const th = (a.startDeg + a.sweepDeg * i / n) * Math.PI / 180; return `${a.cx + r * Math.cos(th)} ${a.cy + r * Math.sin(th)}`; };
      const d = [...Array(n + 1).keys()].map((i) => c(r1, i)).concat([...Array(n + 1).keys()].reverse().map((i) => c(Math.max(0, r0), i)));
      mk('path', { d: `M${d.join(' L')} Z`, class: cls }, root);
    };
    for (const r of runs) {
      const xo = half(r), f = frame(r), len = r.y1 - r.y0;
      mk('rect', { x: -xo, y: r.y0, width: 2 * xo, height: len, class: 'ex-floor' }, f);
    }
    for (const a of arcs) ring(a, a.R - XO, a.R + XO, 'ex-floor');
    for (const r of runs) {
      const xo = half(r), f = frame(r), len = r.y1 - r.y0;
      mk('rect', { x: -xo, y: r.y0, width: tw, height: len, class: 'ex-wall' }, f);
      mk('rect', { x: xo - tw, y: r.y0, width: tw, height: len, class: 'ex-wall' }, f);
    }
    for (const a of arcs) { ring(a, a.R + XO - tw, a.R + XO, 'ex-wall'); if (a.R - XO + tw > 0) ring(a, a.R - XO, a.R - XO + tw, 'ex-wall'); }
    joints.forEach((j, i) => {
      const on = q[key][i] === '1', name = `${cells ? 'wcell' : 'joint'}:${i}`, isShut = shut.includes(name);
      const tip = isShut ? t('pjOpenShut') : cells ? t('cellTipN', { n: i + 1, state: t(on ? 'openOn' : 'openOff') }) : t('jointTipN', { n: i + 1, state: t(on ? 'exitOn' : 'exitOff') });
      const gEl = mk('g', { class: `ex-joint${cells ? ' ex-wcell' : ''}${on ? ' on' : ''}${isShut ? ' shut' : ''}` }, frame(j));
      const rect = cells ? mk('rect', { x: j.s < 0 ? -j.xo - 3 : j.xi - 1, y: j.yA + 3, width: j.xo - j.xi + 4, height: j.yB - j.yA - 6, rx: 1.5 }, gEl)
        : mk('rect', { x: j.s < 0 ? -j.xo - 3 : j.xi - 1, y: j.y - EXIT_HALF, width: j.xo - j.xi + 4, height: 2 * EXIT_HALF, rx: 1.5 }, gEl);
      mk('title', {}, rect).textContent = tip; // on the switch itself it would be read as a description
      planSwitch(gEl, {
        key: name, name: cells ? t('cellNameN', { n: i + 1 }) : t('jointNameN', { n: i + 1 }), on, off: isShut ? `why-${key}` : null,
        toggle: () => set((cells ? toggleCell : toggleJoint)(q, i)),
        enter: () => hover(i, cells ? 'wcell' : 'joint'), leave: () => hover(null),
      });
    });
    el.querySelector('[data-none]').hidden = joints.length > 0;
  }

  return {
    el,
    update(nq, shutNow = []) {
      q = nq;
      shut = shutNow;
      el.querySelector(`#why-${key}`).hidden = !cells || !shut.length;
      for (const b of el.querySelectorAll('[data-q]')) b.textContent = t(b.dataset.q === 'all' ? 'exitsAll' : 'exitsNone');
      for (const h of el.querySelectorAll('[data-k]')) h.textContent = t(h.dataset.k);
      for (const x of [el.querySelector('.seg'), svg]) x.setAttribute('aria-label', t(cells ? 'opens' : 'exits'));
      keepPlanFocus(svg, draw);
    },
  };
}
