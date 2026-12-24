// Channels: straight runs, ramps, curves/corners, T, X, S/Z, Y, open pieces, hub, bridge and reducer.
// Channel shapes are composed of straight "runs" (local frame: along +Y, centred on X = 0,
// optionally mitered) and circular arcs. Body = union(outers + latches) - union(cavities),
// so junctions (T, X, Y, sharp corners) open up automatically.
// The "ramp" is a straight run whose wall height changes linearly: the latch plane stays
// flat (it sits on the grid) and the floor slopes; for printing it is rotated so the floor
// lies on the bed (see result.printTransform).
import { armWidth, ARC_EPS, BRIDGE_CLEAR, CH, D2R, EXIT_HALF, HUB_LATCH_DIST, HUB_LATCH_HALF, LATCH_HALF, REDUCER_LAND, SQ2, exitJoints, linear, offsetGeom, pathShape, straightRange } from './params.js';
import { finish, makeLatch } from './kit.js';

// Segments of an arc of outer radius r. revolve() puts all of them into the sweep, not into a full circle, so a
// shorter arc gets fewer: the many slivers of a wide S or Y took the union up to 20 s. A quarter turn has steps of
// 0.4 mm up to r = 41; above that they grow with the square root of r, which keeps the distance to the true arc.
const arcSegments = (r, sweepDeg = 90) => {
  const step = 0.4 * Math.max(1, Math.sqrt(r / 41));
  const quarter = 4 * Math.max(16, Math.ceil(((Math.PI / 2) * r) / step / 4));
  return Math.round(quarter * Math.min(1, sweepDeg / 90));
};

const sameWidths = (q) => ['B', 'C'].concat(q.shape === 'X' ? ['D'] : []).every((a) => armWidth(q, a) === q.widthUnits);

// ---------------- layout: shape -> runs + arcs ----------------
// run: { rot (deg about Z, local +Y -> world), tx, ty, y0, y1, capStart, capEnd,
//        ext0, ext1 (cavity extension past open ends), grid (local Y of a grid line),
//        ly0, ly1 (range for latches), cuts (world half-planes {n:[x,y], d}: keep n·p >= d),
//        noLatch, noCapLatch, w (width in cells when it differs from widthUnits) }
// arc: { cx, cy, R, startDeg, sweepDeg }
function layout(q) {
  const S = q.pitch, hw = q.widthUnits * S / 2, g = q.edgeGap;
  const runs = [], arcs = [], caps = [];
  const run = (o) => runs.push({ rot: 0, tx: 0, ty: 0, capStart: false, capEnd: false, ext0: 1, ext1: 1, grid: 0, ...o });

  if (linear(q.shape)) {
    const { y0, y1 } = straightRange(q);
    if (q.cornerEnd === 'none') run({ y0, y1, capStart: q.capStart, capEnd: q.capEnd });
    else if ((q.lengthUnits - 1) * S > y0 + 1e-6) run({ y0, y1: (q.lengthUnits - 1) * S, capStart: q.capStart, ext1: 0 });
  } else if (q.shape === 'L' && q.radius > 0) {
    const R = hw + (q.radius - 1) * S, yA = q.armA * S;
    run({ y0: 0, y1: yA, ext1: 0 });
    arcs.push({ cx: R, cy: yA, R, startDeg: 90, sweepDeg: 90 });
    if (q.armB > 0) run({ rot: -90, tx: R, ty: yA + R, y0: 0, y1: q.armB * S, ext0: 0 });
  } else if (q.shape === 'L') { // sharp corner
    const yc = q.armA * S + hw;
    run({ y0: 0, y1: (q.armA + q.widthUnits) * S - g, capEnd: true });
    if (q.armB > 0) run({ rot: -90, tx: 0, ty: yc, y0: 0, y1: hw + q.armB * S, ext0: 0, grid: hw });
  } else if ((q.shape === 'T' || q.shape === 'X') && !sameWidths(q)) {
    // arms of different widths: each arm reaches the centre of a junction as wide as the widest arms across
    // (JX) and along (JY), closed by end walls where an arm is narrower; every arm's cavity opens its side
    const wA = q.widthUnits, wB = armWidth(q, 'B'), wC = armWidth(q, 'C'), wD = q.shape === 'X' ? armWidth(q, 'D') : 0;
    const JX = Math.max(wA, wC) * S / 2, JY = Math.max(wB, wD) * S / 2, yc = q.armA * S + JY, yEnd = yc + JY + q.armC * S;
    // an arm narrower than the junction sits where shiftA..D puts it (half cells off the centre)
    const sh = (a) => (q[`shift${a}`] || 0) * S / 2;
    run({ tx: sh('A'), y0: 0, y1: yc, ext1: 0, ly1: yc - JY, w: wA });
    run({ tx: sh('C'), y0: yc, y1: yEnd, ext0: 0, ly0: yc + JY, w: wC });
    run({ y0: yc - JY + g, y1: yc + JY - g, capStart: true, capEnd: true, grid: yc - JY, w: Math.max(wA, wC), noCapLatch: true });
    run({ rot: -90, tx: 0, ty: yc + sh('B'), y0: 0, y1: JX + q.armB * S, ext0: 0, grid: JX, ly0: JX, w: wB });
    if (q.shape === 'X') run({ rot: 90, tx: 0, ty: yc + sh('D'), y0: 0, y1: JX + q.armD * S, ext0: 0, grid: JX, ly0: JX, w: wD });
  } else if (q.shape === 'T' || q.shape === 'X') {
    const yc = q.armA * S + hw;
    run({ y0: 0, y1: (q.armA + q.widthUnits + q.armC) * S });
    run({ rot: -90, tx: 0, ty: yc, y0: 0, y1: hw + q.armB * S, ext0: 0, grid: hw });
    if (q.shape === 'X') run({ rot: 90, tx: 0, ty: yc, y0: 0, y1: hw + q.armD * S, ext0: 0, grid: hw });
  } else if (pathShape(q.shape)) {
    const Xo = hw - g;
    const offsetPath = (sgn) => {
      const o = offsetGeom(q);
      const segs = [{ t: 'line', len: q.armA * S, h: 0 }];
      if (q.pathStyle === 'round') {
        segs.push({ t: 'arc', R: o.R, turn: sgn * o.theta / D2R }, { t: 'arc', R: o.R, turn: -sgn * o.theta / D2R });
      } else {
        segs.push({ t: 'line', len: o.len, h: sgn * o.phi / D2R });
      }
      segs.push({ t: 'line', len: q.armC * S, h: 0 });
      return segs;
    };
    const paths = [];
    if (q.shape === 'S') paths.push(offsetPath(q.offsetDir === 'left' ? 1 : -1));
    else {
      if (q.yMain || q.yBranches !== 'both') paths.push([{ t: 'line', len: (q.armA + q.transUnits + q.armC) * S, h: 0 }]);
      if (q.yBranches !== 'right') paths.push(offsetPath(1));
      if (q.yBranches !== 'left') paths.push(offsetPath(-1));
    }
    for (const segs of paths) walkPath(segs, runs, arcs, caps, 2 * Xo + 5);
  }
  return { runs, arcs, caps };
}

// heading h (deg): 0 = +Y, positive = turning left (towards -X)
const headingDir = (h) => [-Math.sin(h * D2R), Math.cos(h * D2R)];

// Turns a list of segments (lines with absolute heading, arcs with a turn angle) into
// runs (mitered where two lines meet at an angle) and arcs. An arc at an open end of the
// path gets a short straight cavity extension (cap), like the runs.
function walkPath(segs, runs, arcs, caps, ext) {
  let x = 0, y = 0, h = 0, prev = null;
  for (const s of segs) {
    if (s.t === 'line') {
      if (s.len < 1e-6) continue;
      const hh = s.h ?? h;
      const d = headingDir(hh);
      const r = {
        rot: hh, tx: x, ty: y, y0: 0, y1: s.len, ly0: 0, ly1: s.len, capStart: false, capEnd: false,
        ext0: prev === 'arc' ? 0 : 1, ext1: 1, grid: -(x * d[0] + y * d[1]), cuts: [],
        noLatch: Math.abs(Math.round(hh / 90) * 90 - hh) > 1e-6,
      };
      if (prev && prev !== 'arc' && Math.abs(prev.rot - hh) > 1e-6) {
        const dA = headingDir(prev.rot);
        let n = [dA[0] + d[0], dA[1] + d[1]];
        const l = Math.hypot(n[0], n[1]); n = [n[0] / l, n[1] / l];
        const dd = n[0] * x + n[1] * y;
        // tiny overlap so the two pieces always fuse
        prev.cuts.push({ n: [-n[0], -n[1]], d: -dd - 1e-3 }); prev.y1 += ext;
        r.cuts.push({ n, d: dd - 1e-3 }); r.y0 -= ext;
      }
      runs.push(r);
      x += d[0] * s.len; y += d[1] * s.len; h = hh; prev = r;
    } else {
      const th = s.turn, R = s.R, a = h * D2R, x0 = x, y0 = y;
      if (prev && prev !== 'arc') prev.ext1 = 0;
      if (th > 0) { // left turn
        const cx = x - R * Math.cos(a), cy = y - R * Math.sin(a);
        arcs.push({ cx, cy, R, startDeg: h, sweepDeg: th });
        x = cx + R * Math.cos(a + th * D2R); y = cy + R * Math.sin(a + th * D2R);
      } else {      // right turn
        const cx = x + R * Math.cos(a), cy = y + R * Math.sin(a);
        arcs.push({ cx, cy, R, startDeg: h + 180 + th, sweepDeg: -th });
        x = cx + R * Math.cos(a + Math.PI + th * D2R); y = cy + R * Math.sin(a + Math.PI + th * D2R);
      }
      if (prev === null) caps.push({ rot: h, tx: x0, ty: y0, y0: -1, y1: 0.01 });
      h += th; prev = 'arc';
    }
  }
  if (prev === 'arc') caps.push({ rot: h, tx: x, ty: y, y0: -0.01, y1: 1 });
}

// ---------------- side exits on any channel shape ----------------
// Candidate exits are the openGrid joints (cell boundaries) of every straight run, on both sides, where the
// wall really is there: wall material (and no cavity of any piece) at the joint and 4 mm before / after it.
// So joints at a junction opening, an open end, an end wall or on the inside of a tight curve drop out.
// Order: runs in layout order, left side (-X local) then right, along the run; duplicates (two runs that meet
// in line) are kept once. Each: { rot, tx, ty, y (local), s (-1 / 1), xo, xi (run half widths), x, yw (world) }.
const toW = (r, x, y) => {
  const a = r.rot * D2R, c = Math.cos(a), sn = Math.sin(a);
  return [r.tx + x * c - y * sn, r.ty + x * sn + y * c];
};
const toL = (r, p) => {
  const a = r.rot * D2R, c = Math.cos(a), sn = Math.sin(a), dx = p[0] - r.tx, dy = p[1] - r.ty;
  return [dx * c + dy * sn, -dx * sn + dy * c];
};
const inArc = (a, p) => {
  let ang = Math.atan2(p[1] - a.cy, p[0] - a.cx) / D2R - a.startDeg;
  ang = ((ang % 360) + 360) % 360;
  return ang <= a.sweepDeg + 1e-6 || ang >= 360 - 1e-6;
};
/** Runs, arcs and caps of a channel shape (for drawing its plan). */
export function channelLayout(q) { return layout(q); }
// tests on the plan of a shape: is a point in a wall (of a run / of an arc) or in any cavity
function wallProbe(q) {
  const { runs, arcs, caps } = layout(q);
  const S = q.pitch, g = q.edgeGap, tw = q.wallThickness;
  const XO = q.widthUnits * S / 2 - g;
  const half = (r) => { const xo = (r.w || q.widthUnits) * S / 2 - g; return [xo, xo - tw]; };
  const kept = (r, p) => (r.cuts || []).every((c) => c.n[0] * p[0] + c.n[1] * p[1] >= c.d - 1e-6);
  const isWall = (p) => runs.some((r) => {
    const [xo, xi] = half(r), [x, y] = toL(r, p);
    return Math.abs(x) >= xi - 1e-6 && Math.abs(x) <= xo + 1e-6 && y >= r.y0 - 1e-6 && y <= r.y1 + 1e-6 && kept(r, p);
  }) || arcs.some((a) => {
    const d = Math.hypot(p[0] - a.cx, p[1] - a.cy);
    return inArc(a, p) && ((d >= a.R - XO - 1e-6 && d <= a.R - XO + tw + 1e-6) || (d >= a.R + XO - tw - 1e-6 && d <= a.R + XO + 1e-6));
  });
  const inCavity = (p) => runs.some((r) => {
    const [, xi] = half(r), [x, y] = toL(r, p);
    const Yi0 = r.capStart ? r.y0 + tw : r.y0 - r.ext0, Yi1 = r.capEnd ? r.y1 - tw : r.y1 + r.ext1;
    return Math.abs(x) < xi - 0.05 && y > Yi0 + 0.05 && y < Yi1 - 0.05 && kept(r, p);
  }) || arcs.some((a) => {
    const d = Math.hypot(p[0] - a.cx, p[1] - a.cy);
    return inArc(a, p) && d > a.R - XO + tw + 0.05 && d < a.R + XO - tw - 0.05;
  }) || caps.some((c) => {
    const [x, y] = toL(c, p);
    return Math.abs(x) < XO - tw - 0.05 && y > c.y0 && y < c.y1;
  });
  const arcWall = (p) => arcs.some((a) => {
    const d = Math.hypot(p[0] - a.cx, p[1] - a.cy);
    return inArc(a, p) && ((d >= a.R - XO - 1e-6 && d <= a.R - XO + tw + 1e-6) || (d >= a.R + XO - tw - 1e-6 && d <= a.R + XO + 1e-6));
  });
  return { runs, S, tw, half, isWall, inCavity, arcWall, solid: (p) => isWall(p) && !inCavity(p) };
}
export function wallJoints(q) {
  if (!['L', 'T', 'X', 'S', 'Y'].includes(q.shape)) return [];
  const { runs, S, tw, half, isWall, inCavity } = wallProbe(q);
  const out = [];
  for (const r of runs) {
    if (r.noLatch) continue; // slanted runs: not on the grid
    const [xo, xi] = half(r);
    const k0 = Math.ceil((r.y0 - r.grid) / S - 1e-6), k1 = Math.floor((r.y1 - r.grid) / S + 1e-6);
    for (const s of [-1, 1]) {
      const xm = s * (xo - tw / 2);
      for (let k = k0; k <= k1; k++) {
        const y = r.grid + k * S;
        if (![y - 4, y, y + 4].every((yy) => { const p = toW(r, xm, yy); return isWall(p) && !inCavity(p); })) continue;
        const [x, yw] = toW(r, s * xo, y);
        if (out.some((o) => Math.hypot(o.x - x, o.yw - yw) < 0.5)) continue;
        out.push({ rot: r.rot, tx: r.tx, ty: r.ty, y, s, xo, xi, x, yw });
      }
    }
  }
  return out;
}

// ---------------- whole-cell side openings on T, X, S/Z, Y ----------------
// Candidate cells are the openGrid cells of every straight run, on both sides, where the wall is there for
// the whole cell (wall and no cavity from 1.5 mm after its start to 1.5 mm before its end). Same order as the
// joints. Each: { rot, tx, ty, yA, yB (local), s, xo, xi, x, yw (world centre on the outer face), run }.
export const CELL_SHAPES = ['T', 'X', 'S', 'Y'];
export function wallCells(q) {
  if (!CELL_SHAPES.includes(q.shape)) return [];
  const { runs, S, tw, half, solid } = wallProbe(q), g = q.edgeGap;
  const out = [];
  runs.forEach((r, ri) => {
    if (r.noLatch) return;
    const [xo, xi] = half(r);
    // (a cell may start / end up to the edge gap outside the run: end caps sit g inside the cell line)
    const k0 = Math.ceil((r.y0 - r.grid - g) / S - 1e-6), k1 = Math.floor((r.y1 - r.grid + g) / S + 1e-6) - 1;
    for (const s of [-1, 1]) {
      const xm = s * (xo - tw / 2);
      for (let k = k0; k <= k1; k++) {
        const yA = r.grid + k * S, yB = yA + S;
        const ys = [yA + 1.5, yA + S / 4, yA + S / 2, yB - S / 4, yB - 1.5];
        if (!ys.every((yy) => solid(toW(r, xm, yy)))) continue;
        const [x, yw] = toW(r, s * xo, yA + S / 2);
        if (out.some((o) => Math.hypot(o.x - x, o.yw - yw) < 0.5)) continue;
        out.push({ rot: r.rot, tx: r.tx, ty: r.ty, yA, yB, s, xo, xi, x, yw, run: ri });
      }
    }
  });
  return out;
}
/** Openings to cut for the chosen cells (opensJ): runs of consecutive cells merged, with how each end meets
 *  the rest: open channel end, end cap, a curve's wall going on (square end) or more wall (rounded end). */
export function cellOpenings(q) {
  const cells = wallCells(q);
  if (!cells.length || !q.opensJ || !q.opensJ.includes('1')) return [];
  const { runs, tw, solid, arcWall } = wallProbe(q);
  const ops = [];
  cells.forEach((c, i) => {
    if (q.opensJ[i] !== '1') return;
    const prev = ops[ops.length - 1];
    if (prev && prev.run === c.run && prev.s === c.s && Math.abs(prev.yB - c.yA) < 1e-6) { prev.yB = c.yB; return; }
    ops.push({ ...c });
  });
  for (const o of ops) {
    const r = runs[o.run], xm = o.s * (o.xo - tw / 2);
    o.y0 = r.y0; o.y1 = r.y1;
    o.capA = !!r.capStart && o.yA <= r.y0 + 1e-6; o.capB = !!r.capEnd && o.yB >= r.y1 - 1e-6;
    o.openA = !o.capA && o.yA <= r.y0 + 1e-6 && !solid(toW(r, xm, o.yA - 1.5));
    o.openB = !o.capB && o.yB >= r.y1 - 1e-6 && !solid(toW(r, xm, o.yB + 1.5));
    o.plainA = !o.openA && !o.capA && arcWall(toW(r, xm, o.yA - 1.5));
    o.plainB = !o.openB && !o.capB && arcWall(toW(r, xm, o.yB + 1.5));
  }
  return ops;
}

// ---------------- channels ----------------
function channelFrame(q) {
  const H = Math.max(q.H0, q.H1); // build at the tallest height, the ramp lowers the floor
  const tw = q.wallThickness, tf = q.floorThickness;
  const Xo = (q.widthUnits * q.pitch) / 2 - q.edgeGap;
  const Xi = Xo - tw;
  const tc = (tw + tf) / 2;               // offset of the inner chamfer line
  const ZT = H + 20;
  const kLine = (Xo - CH) - tc * SQ2;     // inner chamfer: x - z = kLine
  const xa = kLine + tf, zb = Xi - kLine; // inner chamfer end points
  const chamferOk = xa < Xi && zb > tf;
  const sideOuter = (c = 0, top = H) => [[c - Xo + CH, 0], [c + Xo - CH, 0], [c + Xo, CH], [c + Xo, top], [c - Xo, top], [c - Xo, CH]];
  const sideInner = (c = 0, top = ZT) => (chamferOk
    ? [[c - xa, tf], [c + xa, tf], [c + Xi, zb], [c + Xi, top], [c - Xi, top], [c - Xi, zb]]
    : [[c - Xi, tf], [c + Xi, tf], [c + Xi, top], [c - Xi, top]]);
  return { H, tw, tf, Xo, Xi, tc, ZT, xa, zb, chamferOk, sideOuter, sideInner, innerChamferTop: CH - tw + tc * SQ2 };
}

export function buildChannelPart(k, q) {
  const { Manifold, keep, prismY, prismX, prismZ, place, half, box } = k;
  const F = channelFrame(q);
  const { H, tw, tf, Xo, Xi, tc, ZT, sideOuter, sideInner } = F;
  const S = q.pitch, g = q.edgeGap;
  const BIG = 1000;

  const planRect = (x, ya, yb, c, capA, capB) => {
    const pts = [];
    if (capA) pts.push([-x + c, ya], [x - c, ya], [x, ya + c]); else pts.push([-x, ya], [x, ya]);
    if (capB) pts.push([x, yb - c], [x - c, yb], [-x + c, yb], [-x, yb - c]); else pts.push([x, yb], [-x, yb]);
    if (capA) pts.push([-x, ya + c]);
    return pts;
  };
  const latch = makeLatch(k, H, tw, LATCH_HALF);

  const { runs, arcs, caps } = layout(q);
  const outers = [], cavities = [], latchParts = [];

  // ---------- straight runs ----------
  for (const r of runs) {
    const { y0, y1, capStart, capEnd } = r;
    // arms of their own width (T / X): frame of that width
    const { Xo, Xi, tc, sideOuter, sideInner } = r.w && r.w !== q.widthUnits ? channelFrame({ ...q, widthUnits: r.w }) : F;
    const wu = r.w || q.widthUnits;
    const L = y1 - y0;
    const endOuter = [];
    if (capStart) endOuter.push([y0, CH], [y0 + CH, 0]); else endOuter.push([y0, 0]);
    if (capEnd) endOuter.push([y1 - CH, 0], [y1, CH]); else endOuter.push([y1, 0]);
    endOuter.push([y1, H], [y0, H]);
    const outer = keep(Manifold.intersection([
      prismY(sideOuter(), y0, y1),
      prismX(endOuter, -Xo, Xo),
      prismZ(planRect(Xo, y0, y1, CH, capStart, capEnd), 0, H),
    ]));

    const Yi0 = capStart ? y0 + tw : y0 - r.ext0;
    const Yi1 = capEnd ? y1 - tw : y1 + r.ext1;
    const ka = (L / 2 - CH) - tc * SQ2;
    const ym = (y0 + y1) / 2;
    const ya = ka + tf, zb = (L / 2 - tw) - ka;
    const ok = ya < L / 2 - tw && zb > tf;
    const endInner = [];
    if (capStart && ok) endInner.push([Yi0, zb], [ym - ya, tf]); else endInner.push([Yi0, tf]);
    if (capEnd && ok) endInner.push([ym + ya, tf], [Yi1, zb]); else endInner.push([Yi1, tf]);
    endInner.push([Yi1, ZT], [Yi0, ZT]);
    const ci = Math.max(0.01, CH - tw * (2 - SQ2)); // vertical inner corner chamfer
    const cavity = keep(Manifold.intersection([
      prismY(sideInner(), Yi0, Yi1),
      prismX(endInner, -Xi - 1, Xi + 1),
      prismZ(planRect(Xi, Yi0, Yi1, ci, capStart, capEnd), tf, ZT),
    ]));
    let o = place(outer, r.rot, r.tx, r.ty), c = place(cavity, r.rot, r.tx, r.ty);
    for (const cut of r.cuts ?? []) {
      o = half(o, [cut.n[0], cut.n[1], 0], cut.d);
      c = half(c, [cut.n[0], cut.n[1], 0], cut.d);
    }
    outers.push(o);
    cavities.push(c);

    if (q.latches && !r.noLatch) {
      const ly0 = r.ly0 ?? y0, ly1 = r.ly1 ?? y1;
      const local = [];
      const first = Math.ceil((ly0 - r.grid) / S - 1);
      for (let i = first; ; i++) {
        const c2 = r.grid + (i + 0.5) * S;
        if (c2 + LATCH_HALF > ly1 + 1e-6) break;
        if (c2 - LATCH_HALF < ly0 - 1e-6) continue;
        local.push(place(latch, -90, Xo, c2), place(latch, 90, -Xo, c2));
      }
      for (let j = 0; j < wu && !r.noCapLatch; j++) {
        const c2 = -wu * S / 2 + (j + 0.5) * S;
        if (capEnd) local.push(place(latch, 0, c2, y1));
        if (capStart) local.push(place(latch, 180, c2, y0));
      }
      for (const m of local) latchParts.push(place(m, r.rot, r.tx, r.ty));
    }
  }

  // ---------- arcs (revolved profiles) ----------
  for (const a of arcs) {
    const segments = arcSegments(a.R + Xo, a.sweepDeg);
    // tiny overlap at both ends so the arc always fuses with its neighbours
    const ring = (pts, eps) => place(keep(k.cs(pts).revolve(segments, a.sweepDeg + 2 * eps)), a.startDeg - eps, a.cx, a.cy);
    outers.push(ring(sideOuter(a.R), ARC_EPS));
    cavities.push(ring(sideInner(a.R), ARC_EPS));
  }

  // cavity extensions at open arc ends (so the cavity never ends flush with the outside)
  for (const c of caps) cavities.push(place(prismY(sideInner(), c.y0, c.y1), c.rot, c.tx, c.ty));

  // ---------- open corner at the end (straight) ----------
  const adds = [], subs = [];
  const opening = []; // {s: side sign, a, b, flareA, flareB, capA, capB, ka, kb}
  if (q.cornerEnd !== 'none') {
    const s = q.cornerEnd === 'left' ? -1 : 1;
    const a = (q.lengthUnits - 1) * S;
    const cx = s * (Xo + g), Rw = 2 * Xo + g;
    const segments = arcSegments(Rw);
    const outerProf = [[0, 0], [Rw - CH, 0], [Rw, CH], [Rw, H], [0, H]];
    const Ri = Rw - tw;
    const innerProf = F.chamferOk
      ? [[0, tf], [Ri - (Xi - F.xa), tf], [Ri, F.zb], [Ri, ZT], [0, ZT]]
      : [[0, tf], [Ri, tf], [Ri, ZT], [0, ZT]];
    outers.push(place(keep(k.cs(outerProf).revolve(segments, 90)), s < 0 ? 0 : 90, cx, a));
    cavities.push(place(keep(k.cs(innerProf).revolve(segments, 100)), s < 0 ? 0 : 80, cx, a));
    opening.push({ s, ka: q.lengthUnits - 1, kb: q.lengthUnits, a, b: a + S, corner: true, cx });
  }

  const cavityAll = keep(Manifold.union(cavities));
  let shell = keep(keep(Manifold.union(outers)).subtract(cavityAll));

  // ---------- ramp: lower the floor linearly, keep the latch plane flat ----------
  // floor offset dz(y) = a + b*y  (0 where the part is tallest)
  let shear = null;
  if (q.shape === 'ramp' && Math.abs(q.H0 - q.H1) > 1e-6) {
    const { y0, y1 } = runs[0];
    const b = (q.H0 - q.H1) / (y1 - y0);
    const a = (H - q.H0) - b * y0;
    shear = { a, b, m: [1, 0, 0, 0, 0, 1, b, 0, 0, 0, 1, 0, 0, 0, a, 1] };
    const zA = Math.max(CH, F.innerChamferTop) + 0.3;   // top of the floor zone
    const W = Xo + 10, Y0 = y0 - 10, Y1 = y1 + 10;
    const zbox = (z0, z1) => box(-W, Y0, z0, W, Y1, z1);
    // floor zone (floor + chamfers), sheared down along the ramp
    const floorZone = keep(keep(shell.intersect(zbox(-1, zA))).transform(shear.m));
    // walls: everything above the sheared floor zone (0.5 mm overlap)
    const above = keep(zbox(zA - 0.5, ZT + 10).transform(shear.m));
    const walls = keep(keep(shell.intersect(zbox(zA - 0.5, ZT + 10))).intersect(above));
    shell = keep(Manifold.union([floorZone, walls]));
  }

  // latches over a junction opening are removed by the cavities (drop leftover crumbs)
  let body = shell;
  if (latchParts.length) {
    const cut = keep(keep(Manifold.union(latchParts)).subtract(cavityAll));
    const pieces = cut.decompose().map(keep).filter((m) => m.volume() > 2);
    if (pieces.length) body = keep(Manifold.union([shell, ...pieces]));
  }

  // ---------- whole-cell side openings (straight, curve arms) ----------
  // One opening = a wall stretch [yA, yB] of a straight run (local frame) on side s, with how each end meets
  // the rest: an open channel end (cut through), an end cap, the open corner, or more wall (rounded wall end).
  const wallOpening = (op, out) => {
    const { s, yA, yB, y0, y1 } = op;
    // (op.xo: half width of a run narrower / wider than the channel)
    const Xo = op.xo ?? F.Xo, Xi = Xo - tw, xa = F.xa + (Xo - F.Xo);
    // remove the wall (and the inner chamfer, the latches) above the floor
    const ca = op.capA ? y0 + tw : (op.openA ? y0 - 1 : yA);
    const cb = op.corner ? op.aCorner : (op.capB ? y1 - tw : (op.openB ? y1 + 1 : yB));
    const xr = s < 0 ? [-Xo - 10, -xa + 0.01] : [xa - 0.01, Xo + 10];
    if (cb > ca + 1e-6) out.subs.push(box(xr[0], ca, tf, xr[1], cb, ZT + 10));
    // floor tongue matching the bottom of the channel that continues sideways
    const Ya = yA + g, Yb = yB - g;
    const tx = s < 0 ? [-Xo - g, -Xo + CH + 0.5] : [Xo - CH - 0.5, Xo + g];
    if (!op.corner) {
      out.adds.push(prismX([[Ya + CH, 0], [Yb - CH, 0], [Yb - CH + tf, tf], [Ya + CH - tf, tf]], tx[0], tx[1]));
    } else if (op.aCorner > yA + 1e-6) { // open cells before the corner: tongue runs into the corner floor
      out.adds.push(prismX([[Ya + CH, 0], [op.aCorner + 1, 0], [op.aCorner + 1, tf], [Ya + CH - tf, tf]], tx[0], tx[1]));
    } else { // corner alone: 45° chamfer where its floor meets the side channel
      const u = op.cx;
      out.subs.push(half(box(u - 6, yA, -1, u + 6, yA + 6, 6), [s, -1, -1], -(g + CH - s * u + yA)));
    }
    // rounded wall ends towards the side channel
    // (quarter round wall end + floor corner, minus the cone where the channel bottoms meet)
    // rf + 0.01 and the cone turned by half a facet: no surfaces that only touch (clean output also in OpenSCAD/CGAL)
    const rf = tw + g + 0.01, rc = CH + g - 0.3; // (rc < rf + tf: the floor overlaps the wall end)
    const flare = (yc, dir) => {
      const cx2 = s * (Xo + g);
      let m = keep(keep(keep(k.CrossSection.circle(rf, 48)).extrude(H)).translate([cx2, yc, 0]));
      const xx = s < 0 ? [-Xo - g, -Xi] : [Xi, Xo + g];
      m = keep(m.intersect(box(xx[0], dir > 0 ? yc : yc - rf, 0, xx[1], dir > 0 ? yc + rf : yc, H)));
      const xf = s < 0 ? [-Xo - g, -Xo + CH + 0.5] : [Xo - CH - 0.5, Xo + g];
      const fl = box(xf[0], dir > 0 ? yc : yc - rc, 0, xf[1], dir > 0 ? yc + rc : yc, tf);
      const cone = keep(keep(keep(Manifold.cylinder(rc + 1, rc + 1, 0, 48)).rotate([0, 0, 3.75])).translate([cx2, yc, -1]));
      return keep(Manifold.union([m, keep(fl.subtract(cone))]));
    };
    // (plainA / plainB: square wall end, where the outer wall of a curve goes on)
    if (!op.openA && !op.capA && !op.plainA) out.adds.push(flare(yA, 1));
    if (!op.corner && !op.openB && !op.capB && !op.plainB) out.adds.push(flare(yB, -1));
    // end caps reach the side channel's wall
    const capExt = (ya, yb, chamferAtStart) => {
      const m = box(tx[0], ya, 0, tx[1], yb, H);
      return chamferAtStart ? half(m, [0, 1, 1], ya + CH) : half(m, [0, -1, 1], -(yb - CH));
    };
    if (op.capA) out.adds.push(capExt(y0, y0 + tw, true));
    if (op.capB) out.adds.push(capExt(y1 - tw, y1, false));
  };
  // intervals [i, j) of consecutive open cells in a bit string
  const intervals = (bits, from = 0, to = bits.length) => {
    const out = [];
    for (let i = from; i < to; i++) {
      if (bits[i] !== '1') continue;
      let j = i; while (j + 1 < to && bits[j + 1] === '1') j++;
      out.push([i, j + 1]); i = j;
    }
    return out;
  };
  if (q.shape === 'straight' && q.lengthMode === 'units') {
    const { y0, y1 } = straightRange(q);
    const aCorner = (q.lengthUnits - 1) * S;  // start of the corner cell
    for (const [s, bits] of [[-1, q.opensL], [1, q.opensR]]) {
      for (const [i, j] of intervals(bits)) {
        const corner = q.cornerEnd !== 'none' && j === bits.length && (q.cornerEnd === 'left') === (s < 0);
        if (corner) { // merges with the open corner on the same side
          const op = opening.find((o) => o.corner);
          op.ka = i; op.a = i * S;
        } else {
          opening.push({ s, ka: i, kb: j, a: i * S, b: j * S });
        }
      }
    }
    for (const op of opening) {
      const capA = op.ka === 0 && q.capStart, capB = !op.corner && op.kb === q.lengthUnits && q.capEnd;
      wallOpening({
        s: op.s, yA: op.a, yB: op.b, y0, y1, capA, capB, corner: !!op.corner, aCorner, cx: op.cx,
        openA: !capA && op.a <= y0 + 1e-6, openB: !op.corner && !capB && op.b >= y1 - 1e-6,
      }, { adds, subs });
    }
  } else if (q.shape === 'L') {
    // curve / corner: cells of arm A (from its open end), then of arm B (from the curve); side L = left of travel
    const nA = q.armA, nB = q.armB, hw = q.widthUnits * S / 2;
    const arms = [
      { from: 0, to: nA, rot: 0, tx: 0, ty: 0, c0: 0, y1: nA * S, openStart: true },
      q.radius > 0
        ? { from: nA, to: nA + nB, rot: -90, tx: hw + (q.radius - 1) * S, ty: nA * S + hw + (q.radius - 1) * S, c0: 0, y1: nB * S }
        : { from: nA, to: nA + nB, rot: -90, tx: 0, ty: nA * S + hw, c0: hw, y1: hw + nB * S },
    ];
    for (const arm of arms) {
      for (const [s, bits] of [[-1, q.opensL], [1, q.opensR]]) {
        for (const [i, j] of intervals(bits, arm.from, arm.to)) {
          const yA = arm.c0 + (i - arm.from) * S, yB = arm.c0 + (j - arm.from) * S;
          const out = { adds: [], subs: [] };
          const arc = q.radius > 0 && s < 0; // the outer wall of the curve continues past the arm
          wallOpening({ s, yA, yB, y0: 0, y1: arm.y1, openA: !!arm.openStart && i === arm.from, openB: !arm.openStart && j === arm.to,
            plainA: arc && !arm.openStart && i === arm.from, plainB: arc && arm.openStart && j === arm.to }, out);
          for (const m of out.subs) subs.push(place(m, arm.rot, arm.tx, arm.ty));
          for (const m of out.adds) adds.push(place(m, arm.rot, arm.tx, arm.ty));
        }
      }
    }
  }
  for (const o of cellOpenings(q)) { // T, X, S/Z, Y
    const out = { adds: [], subs: [] };
    wallOpening(o, out);
    for (const m of out.subs) subs.push(place(m, o.rot, o.tx, o.ty));
    for (const m of out.adds) adds.push(place(m, o.rot, o.tx, o.ty));
  }
  if (subs.length) body = keep(body.subtract(keep(Manifold.union(subs))));
  if (adds.length) body = keep(Manifold.union([body, ...adds]));

  // side exit window with 45° chamfered lower corners (as in the originals)
  const zc = tf + q.openHeight, sill = EXIT_HALF - 2;
  const win = (yc) => [[yc - sill, zc], [yc + sill, zc], [yc + EXIT_HALF, zc + 2], [yc + EXIT_HALF, BIG], [yc - EXIT_HALF, BIG], [yc - EXIT_HALF, zc + 2]];

  // ---------- side exits (straight / ramp), chosen per joint ----------
  if (linear(q.shape)) {
    const joints = exitJoints(q);
    const cuts = [];
    joints.forEach((yc, i) => {
      if (q.exitsL[i] === '1') cuts.push(prismX(win(yc), -Xo - 5, -Xi + 2));
      if (q.exitsR[i] === '1') cuts.push(prismX(win(yc), Xi - 2, Xo + 5));
    });
    if (cuts.length) {
      let cut = keep(Manifold.union(cuts));
      if (shear) cut = keep(cut.transform(shear.m));
      body = keep(body.subtract(cut));
    }
  }

  // ---------- side exits on the other channel shapes (any wall joint, see wallJoints) ----------
  if (!linear(q.shape) && q.exitsJ && q.exitsJ.includes('1')) {
    const cuts = [];
    wallJoints(q).forEach((j, i) => {
      if (q.exitsJ[i] !== '1') return;
      const m = j.s < 0 ? prismX(win(j.y), -j.xo - 5, -j.xi + 2) : prismX(win(j.y), j.xi - 2, j.xo + 5);
      cuts.push(place(m, j.rot, j.tx, j.ty));
    });
    if (cuts.length) body = keep(body.subtract(keep(Manifold.union(cuts))));
  }

  // drop zero-volume slivers left where coincident faces meet (e.g. Y without a start arm)
  const pieces = body.decompose().map(keep);
  if (pieces.length > 1) body = keep(Manifold.union(pieces.filter((m) => m.volume() > 1)));

  // print orientation: ramp floor flat on the bed
  let printTransform = null;
  if (shear) {
    const rotX = -Math.atan(shear.b) * 180 / Math.PI;
    const r = keep(body.rotate([rotX, 0, 0]));
    printTransform = { rotX, dz: -r.boundingBox().min[2] };
  }
  return finish(k, body, q, printTransform);
}

// ---------------- hub: one cell open on all four sides ----------------
export function buildHub(k, q) {
  const { Manifold, CrossSection, keep, box, half, place } = k;
  const F = channelFrame(q);
  const { H, tw, tf } = F;
  const L = q.widthUnits * q.pitch, h = L / 2, g = q.edgeGap;
  const Rp = tw + 2.3;              // corner post radius
  const Rc = CH + g;                // conical chamfer where four channel bottoms meet
  const legs = (HUB_LATCH_DIST + tw + 0.3) * SQ2;
  const parts = [box(-h, -h, 0, h, h, tf)];
  const subs = [];
  const latch = q.latches ? makeLatch(k, H, tw, HUB_LATCH_HALF) : null;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const px = sx * h, py = sy * h;
    const inCell = (m) => keep(m.intersect(box(-h, -h, -1, h, h, H + 10)));
    parts.push(inCell(keep(keep(keep(CrossSection.circle(Rp, 48)).extrude(H)).translate([px, py, 0]))));
    // corbel under the latch: from the post up to a triangle at the wall top
    const disc = keep(keep(keep(CrossSection.circle(Rp, 48)).extrude(0.01)).translate([px, py, H - 5]));
    const tri = keep(keep(k.cs([[px, py], [px - sx * legs, py], [px, py - sy * legs]]).extrude(0.01)).translate([0, 0, H - 0.01]));
    parts.push(inCell(keep(Manifold.hull([inCell(disc), tri]))));
    subs.push(keep(keep(Manifold.cylinder(Rc + 1, Rc + 1, 0, 48)).translate([px, py, -1])));
    subs.push(k.prismZ([[px, py], [px - sx * 0.8, py], [px, py - sy * 0.8]], -1, H + 10));
    if (latch) {
      const rot = Math.atan2(-sx, sy) / D2R;
      const dl = HUB_LATCH_DIST / SQ2;
      parts.push(place(latch, rot, px - sx * dl, py - sy * dl));
    }
  }
  let body = keep(Manifold.union(parts));
  body = keep(body.subtract(keep(Manifold.union(subs))));
  return half(body, [0, 0, 1], 0);
}

// ---------------- bridge: dips under crossing channels ----------------
export function buildBridge(k, q) {
  const { Manifold, CrossSection, keep, prismY, prismX, place, box, half } = k;
  const F = channelFrame(q);
  const { H, tw, Xo, sideOuter, sideInner } = F;
  const S = q.pitch, g = q.edgeGap, N = q.bridgeCross;
  const Lt = S * (N + 2), D = q.crossHeight;
  const BIG = 400;
  // the channel profile swept along floor line: down 45°, flat, up 45° (convex -> intersection)
  const segs = [[-45, 0, 0], [0, D, -D], [45, Lt - D, -D]];
  const sweep = (prof) => keep(Manifold.intersection(segs.map(([ang, ys, zs]) =>
    keep(keep(prismY(prof, -BIG, BIG).rotate([ang, 0, 0])).translate([0, ys, zs])))));
  const outer = sweep(sideOuter(0, BIG));
  const cavity = sweep(sideInner(0, BIG));
  // wall tops: full height at the ends, lowered under the crossed channels
  const zc = H - D; // bottom of the crossed channels
  let top = k.cs([[-1, -BIG], [Lt + 1, -BIG], [Lt + 1, H], [-1, H]]);
  const cuts = [];
  for (let j = 0; j < N; j++) {
    const l = S * (1 + j) + g, r = S * (2 + j) - g;
    const ch = k.cs([[l, zc + CH], [l + CH, zc], [r - CH, zc], [r, zc + CH], [r, BIG], [l, BIG]]);
    cuts.push(keep(ch.offset(BRIDGE_CLEAR, 'Miter', 4)));
  }
  const capZ = zc + CH - BRIDGE_CLEAR * SQ2 - 0.3;
  cuts.push(k.cs([[S + g - BRIDGE_CLEAR, capZ], [Lt - S - g + BRIDGE_CLEAR, capZ],
    [Lt - S - g + BRIDGE_CLEAR, BIG], [S + g - BRIDGE_CLEAR, BIG]]));
  top = keep(top.subtract(keep(CrossSection.union(cuts))));
  const yEnd = q.bridgeHalf ? Lt / 2 : Lt;
  let body = keep(Manifold.intersection([outer, prismX(top, -Xo - 1, Xo + 1), box(-Xo - 1, 0, -BIG, Xo + 1, yEnd, BIG)]));
  body = keep(body.subtract(cavity));
  if (q.latches) {
    const latch = makeLatch(k, H, tw, LATCH_HALF);
    const ls = [];
    for (const c of q.bridgeHalf ? [S / 2] : [S / 2, Lt - S / 2]) ls.push(place(latch, -90, Xo, c), place(latch, 90, -Xo, c));
    body = keep(Manifold.union([body, ...ls]));
  }
  return body;
}

// ---------------- reducer: from one width to another ----------------
/** The two long walls, as lines on their outer faces: { s (-1 left, 1 right), x0, y0, x1, y1 }, straight up to (x0, y0), then
 *  slanted to (x1, y1). Cells are added before the gap, so x0 === x1 exactly for a wall that does not move. */
export function reducerWalls(q) {
  const S = q.pitch, g = q.edgeGap, hw = q.widthUnits * S / 2;
  const y0 = (q.lengthUnits - 1) * S + REDUCER_LAND, y1 = q.lengthUnits * S;
  return [
    { s: -1, x0: -hw + g, y0, x1: -hw + q.narrowPlace * S + g, y1 },
    { s: 1, x0: hw - g, y0, x1: -hw + (q.narrowPlace + q.narrowUnits) * S - g, y1 },
  ];
}
export function buildReducer(k, q) {
  const { Manifold, keep, prismY, place, box } = k;
  const { H, tw, tf, Xo, xa, ZT, zb, chamferOk } = channelFrame(q);
  const S = q.pitch, L = q.lengthUnits * S;
  const BIG = 1000; // larger than any part
  const walls = reducerWalls(q);
  // what lies inside the right wall, seen along it: x = 0 on its outer face
  const outer = [[-BIG, 0], [-CH, 0], [0, CH], [0, H], [-BIG, H]];
  const inner = chamferOk
    ? [[-BIG, tf], [xa - Xo, tf], [-tw, zb], [-tw, ZT], [-BIG, ZT]]
    : [[-BIG, tf], [-tw, tf], [-tw, ZT], [-BIG, ZT]];
  // inside the straight wall of the wide end, and also inside the slanted wall or the straight one of the narrow end
  const insideWall = (profile, { s, x0, y0, x1, y1 }) => {
    const swept = prismY(profile.map(([x, z]) => [s * x, z]), -BIG, BIG), wide = place(swept, 0, x0, 0);
    if (x0 === x1) return wide;
    const slanted = place(swept, Math.atan2(x0 - x1, y1 - y0) / D2R, x1, y1), narrow = place(swept, 0, x1, 0);
    return keep(wide.intersect(keep(Manifold.union([slanted, narrow]))));
  };
  const between = (profile, ya, yb) => keep(Manifold.intersection([...walls.map((w) => insideWall(profile, w)), box(-BIG, ya, -1, BIG, yb, ZT + 1)]));
  const body = keep(between(outer, 0, L).subtract(between(inner, -1, L + 1)));
  if (!q.latches) return body;
  const latch = makeLatch(k, H, tw, LATCH_HALF), latches = [];
  for (const { s, x0, x1 } of walls) {
    const cells = q.lengthUnits - (x0 === x1 ? 0 : 1); // none beside the slant
    for (let i = 0; i < cells; i++) latches.push(place(latch, s * -90, x0, (i + 0.5) * S));
  }
  return keep(Manifold.union([body, ...latches]));
}
