// Underware for openGrid – parametric channel geometry.
// Pure module: pass in an initialised manifold-3d instance.
// Coordinates ("mount frame"): Z = up, the latches at the top of the walls clip
// onto the Underware snaps mounted in the openGrid tiles (pitch 28 mm), the
// outer face of the floor is at the bottom.
//
// Every shape is composed of straight "runs" (local frame: along +Y, centred
// on X = 0) and quarter-circle arcs. Body = union(outers + latches) - union(cavities),
// so junctions (T, X, sharp corners) open up automatically.
//
// The "ramp" shape is a straight run whose wall height changes linearly from
// one end to the other: the latch plane stays flat (it sits on the grid) and
// the floor slopes. For printing it is rotated so the floor lies on the bed
// (see result.printTransform).

export const BASE_HEIGHT = 18.6; // wall height of the original Underware channels

export const DEFAULTS = Object.freeze({
  shape: 'straight',     // 'straight' | 'ramp' | 'L' | 'T' | 'X'
  widthUnits: 1,         // width in openGrid cells (28 mm each)
  lengthMode: 'units',   // 'units' | 'mm' (straight / ramp)
  lengthUnits: 2,        // length in openGrid cells (straight / ramp)
  lengthMm: 56,
  armA: 1,               // L/T/X: arm before the corner/junction (cells)
  armB: 1,               // L: arm after the curve · T/X: branch to the right
  armC: 1,               // T/X: arm after the junction
  armD: 1,               // X: branch to the left
  radius: 1,             // L: 0 = sharp corner, 1..4 = curve radius in cells
  heightMode: 'mm',      // 'mm' | 'mult' (multiples of BASE_HEIGHT)
  wallHeight: 18.6,      // mm (start height for the ramp)
  heightMult: 1,
  wallHeightEnd: 37.2,   // ramp: end height (mm)
  heightMultEnd: 2,      // ramp: end height (multiple)
  wallThickness: 2,
  floorThickness: 2,
  capStart: false,       // straight / ramp
  capEnd: false,
  exitsL: '',            // side exits per joint, '1' = exit ('*' = all). L = -X side
  exitsR: '',
  openHeight: 2.6,       // wall stub left above the floor at the exits
  latches: true,
  pitch: 28,             // openGrid pitch – do not change for openGrid
  edgeGap: 0.8,          // clearance between neighbouring parts on the grid
});

// Fixed interface dimensions taken from the original models (mm).
const CH = 4;            // outer bottom chamfer
const LATCH_HALF = 7.5;  // half length of a latch along the wall
const LATCH_TOP = 3.4;   // latch height above the wall top
const EXIT_HALF = 6.5;   // half width of a side exit
const SQ2 = Math.SQRT2;

const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));
const num = (v, lo, hi, d) => { const n = +v; return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const linear = (s) => s === 'straight' || s === 'ramp';

// y range of the single run of a straight/ramp part
function straightRange(q) {
  const y0 = q.capStart ? q.edgeGap : 0;
  const y1 = q.lengthMode === 'mm' ? q.lengthMm : q.lengthUnits * q.pitch - (q.capEnd ? q.edgeGap : 0);
  return { y0, y1 };
}

/** Joints (between openGrid cells) where a side exit can be placed: Y positions. */
export function exitJoints(p) {
  const q = p.__clamped ? p : clampParams(p);
  if (!linear(q.shape)) return [];
  const { y0, y1 } = straightRange(q);
  const out = [];
  for (let k = 1; k * q.pitch + EXIT_HALF < y1; k++) {
    if (k * q.pitch - EXIT_HALF >= y0) out.push(k * q.pitch);
  }
  return out;
}

function normExits(s, n) {
  if (s === '*') return '1'.repeat(n);
  s = String(s ?? '').replace(/[^01]/g, '');
  return (s + '0'.repeat(n)).slice(0, n);
}

export function clampParams(p) {
  const q = { ...DEFAULTS, ...p };
  // legacy links (before per-joint exits)
  if (q.type === 'open' && !p.exitsL && !p.exitsR) {
    q.exitsL = q.openLeft === false ? '' : '*';
    q.exitsR = q.openRight === false ? '' : '*';
  }
  delete q.type; delete q.openLeft; delete q.openRight;

  if (!['straight', 'ramp', 'L', 'T', 'X'].includes(q.shape)) q.shape = 'straight';
  q.widthUnits = int(q.widthUnits, 1, 12);
  q.lengthUnits = int(q.lengthUnits, 1, 20);
  q.lengthMm = num(q.lengthMm, 10, 560, 56);
  const armMin = q.shape === 'L' && q.radius > 0 ? 1 : 0;
  q.radius = int(q.radius, 0, 6);
  q.armA = int(q.armA, armMin, 12);
  q.armB = int(q.armB, Math.max(armMin, q.shape === 'L' ? 0 : 1), 12);
  q.armC = int(q.armC, 0, 12);
  q.armD = int(q.armD, 1, 12);
  q.wallThickness = num(q.wallThickness, 1.2, 5, 2);
  q.floorThickness = num(q.floorThickness, 1.2, 5, 2);
  if (q.heightMode !== 'mult') q.heightMode = 'mm';
  const minH = q.floorThickness + CH + 1;
  const minMult = Math.ceil((minH / BASE_HEIGHT) * 4) / 4;
  q.heightMult = num(q.heightMult, minMult, 4, 1);
  q.heightMultEnd = num(q.heightMultEnd, minMult, 4, 2);
  q.wallHeight = num(q.wallHeight, minH, 80, 18.6);
  q.wallHeightEnd = num(q.wallHeightEnd, minH, 80, 37.2);
  // effective heights at the start (H0) and at the end (H1)
  q.H0 = q.heightMode === 'mult' ? q.heightMult * BASE_HEIGHT : q.wallHeight;
  q.H1 = q.shape === 'ramp' ? (q.heightMode === 'mult' ? q.heightMultEnd * BASE_HEIGHT : q.wallHeightEnd) : q.H0;
  q.openHeight = num(q.openHeight, 0, Math.min(q.H0, q.H1) - q.floorThickness - 2, 2.6);
  if (!linear(q.shape)) { q.lengthMode = 'units'; q.capStart = false; q.capEnd = false; }
  q.__clamped = true;
  const n = exitJoints(q).length;
  q.exitsL = normExits(q.exitsL, n);
  q.exitsR = normExits(q.exitsR, n);
  return q;
}

export function describe(p) {
  const q = p.__clamped ? p : clampParams(p);
  const Xo = (q.widthUnits * q.pitch) / 2 - q.edgeGap;
  const Hmin = Math.min(q.H0, q.H1), Hmax = Math.max(q.H0, q.H1);
  return {
    outerWidth: 2 * Xo,
    innerWidth: 2 * (Xo - q.wallThickness),
    heights: [q.H0, q.H1],
    totalHeight: Hmax + (q.latches ? LATCH_TOP : 0),
    cableHeight: [Hmin - q.floorThickness, Hmax - q.floorThickness],
  };
}

// ---------------- layout: shape -> runs + arcs ----------------
// run: { rot (deg about Z, local +Y -> world), tx, ty, y0, y1, capStart, capEnd,
//        ext0, ext1 (cavity extension past open ends), grid (local Y of a grid line) }
// arc: { cx, cy, R, startDeg, sweepDeg }
function layout(q) {
  const S = q.pitch, hw = q.widthUnits * S / 2, g = q.edgeGap;
  const runs = [], arcs = [];
  const run = (o) => runs.push({ rot: 0, tx: 0, ty: 0, capStart: false, capEnd: false, ext0: 1, ext1: 1, grid: 0, ...o });

  if (linear(q.shape)) {
    const { y0, y1 } = straightRange(q);
    run({ y0, y1, capStart: q.capStart, capEnd: q.capEnd });
  } else if (q.shape === 'L' && q.radius > 0) {
    const R = hw + (q.radius - 1) * S, yA = q.armA * S;
    run({ y0: 0, y1: yA, ext1: 0 });
    arcs.push({ cx: R, cy: yA, R, startDeg: 90, sweepDeg: 90 });
    if (q.armB > 0) run({ rot: -90, tx: R, ty: yA + R, y0: 0, y1: q.armB * S, ext0: 0 });
  } else if (q.shape === 'L') { // sharp corner
    const yc = q.armA * S + hw;
    run({ y0: 0, y1: (q.armA + q.widthUnits) * S - g, capEnd: true });
    if (q.armB > 0) run({ rot: -90, tx: 0, ty: yc, y0: 0, y1: hw + q.armB * S, ext0: 0, grid: hw });
  } else { // T / X
    const yc = q.armA * S + hw;
    run({ y0: 0, y1: (q.armA + q.widthUnits + q.armC) * S });
    run({ rot: -90, tx: 0, ty: yc, y0: 0, y1: hw + q.armB * S, ext0: 0, grid: hw });
    if (q.shape === 'X') run({ rot: 90, tx: 0, ty: yc, y0: 0, y1: hw + q.armD * S, ext0: 0, grid: hw });
  }
  return { runs, arcs };
}

export function buildPart(wasm, params) {
  const { Manifold, CrossSection } = wasm;
  const q = clampParams(params);
  const H = Math.max(q.H0, q.H1); // build at the tallest height, the ramp lowers the floor
  const tw = q.wallThickness, tf = q.floorThickness;
  const Xo = (q.widthUnits * q.pitch) / 2 - q.edgeGap;
  const Xi = Xo - tw;
  const tc = (tw + tf) / 2;               // offset of the inner chamfer line
  const ZT = H + 20;
  const BIG = 1000;
  const garbage = [];
  const keep = (m) => { garbage.push(m); return m; };

  const cs = (pts) => keep(CrossSection.ofPolygons([pts]));
  // polygon in (x,z) extruded along Y from ya to yb
  const prismY = (pts, ya, yb) =>
    keep(keep(keep(cs(pts).extrude(yb - ya)).rotate([90, 0, 0])).translate([0, yb, 0]));
  // polygon in (y,z) extruded along X from xa to xb
  const prismX = (pts, xa, xb) =>
    keep(keep(keep(cs(pts).extrude(xb - xa)).rotate([90, 0, 90])).translate([xa, 0, 0]));
  // polygon in (x,y) extruded along Z from za to zb
  const prismZ = (pts, za, zb) =>
    keep(keep(cs(pts).extrude(zb - za)).translate([0, 0, za]));
  const place = (m, rot, tx, ty) => keep(keep(rot ? m.rotate([0, 0, rot]) : m).translate([tx, ty, 0]));

  // cross-section profiles (x across, z up), centred on x = c
  const innerChamferTop = CH - tw + tc * SQ2;
  const sideOuter = (c = 0) => [[c - Xo + CH, 0], [c + Xo - CH, 0], [c + Xo, CH], [c + Xo, H], [c - Xo, H], [c - Xo, CH]];
  const sideInner = (c = 0) => {
    const kLine = (Xo - CH) - tc * SQ2;   // inner chamfer: x - z = kLine
    const xa = kLine + tf, zb = Xi - kLine;
    return (xa < Xi && zb > tf)
      ? [[c - xa, tf], [c + xa, tf], [c + Xi, zb], [c + Xi, ZT], [c - Xi, ZT], [c - Xi, zb]]
      : [[c - Xi, tf], [c + Xi, tf], [c + Xi, ZT], [c - Xi, ZT]];
  };
  const planRect = (x, ya, yb, c, capA, capB) => {
    const pts = [];
    if (capA) pts.push([-x + c, ya], [x - c, ya], [x, ya + c]); else pts.push([-x, ya], [x, ya]);
    if (capB) pts.push([x, yb - c], [x - c, yb], [-x + c, yb], [-x, yb - c]); else pts.push([x, yb], [-x, yb]);
    if (capA) pts.push([-x, ya + c]);
    return pts;
  };

  // latch, local frame: x = s (along the wall), y = u (outwards, 0 = outer face), z
  const latch = (() => {
    const prof = [
      [-tw, H - 0.5], [-0.7, H - 0.5], [-0.7, H + 1.4], [-0.525, H + 1.436], [-0.325, H + 1.936],
      [0, H + 2.4], [0, H + 3.0], [-0.362, H + 3.207], [-0.7, H + 3.4], [-tw, H + 3.4],
    ];
    const ramp = [
      [-LATCH_HALF, H - 1], [LATCH_HALF, H - 1], [LATCH_HALF, H + 1.4],
      [LATCH_HALF - 2, H + 3.4], [-LATCH_HALF + 2, H + 3.4], [-LATCH_HALF, H + 1.4],
    ];
    return keep(Manifold.intersection(prismX(prof, -LATCH_HALF - 1, LATCH_HALF + 1), prismY(ramp, -5, 5)));
  })();

  const { runs, arcs } = layout(q);
  const outers = [], cavities = [], latchParts = [];

  // ---------- straight runs ----------
  for (const r of runs) {
    const { y0, y1, capStart, capEnd } = r;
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
    outers.push(place(outer, r.rot, r.tx, r.ty));
    cavities.push(place(cavity, r.rot, r.tx, r.ty));

    if (q.latches) {
      const local = [];
      const first = Math.ceil((y0 - r.grid) / q.pitch - 1);
      for (let i = first; ; i++) {
        const c = r.grid + (i + 0.5) * q.pitch;
        if (c + LATCH_HALF > y1 + 1e-6) break;
        if (c - LATCH_HALF < y0 - 1e-6) continue;
        local.push(place(latch, -90, Xo, c), place(latch, 90, -Xo, c));
      }
      for (let j = 0; j < q.widthUnits; j++) {
        const c = -q.widthUnits * q.pitch / 2 + (j + 0.5) * q.pitch;
        if (capEnd) local.push(place(latch, 0, c, y1));
        if (capStart) local.push(place(latch, 180, c, y0));
      }
      for (const m of local) latchParts.push(place(m, r.rot, r.tx, r.ty));
    }
  }

  // ---------- quarter arcs (revolved profiles) ----------
  for (const a of arcs) {
    // full-circle segment count, multiple of 4 so the quarter ends land exactly on the joints
    const full = 4 * Math.max(16, Math.ceil((2 * Math.PI * (a.R + Xo)) / 1.6 / 4));
    const rev = (pts) => keep(cs(pts).revolve(full, a.sweepDeg));
    const ring = (pts) => place(rev(pts), a.startDeg, a.cx, a.cy);
    outers.push(ring(sideOuter(a.R)));
    cavities.push(ring(sideInner(a.R)));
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
    const zA = Math.max(CH, innerChamferTop) + 0.3;   // top of the floor zone
    const W = Xo + 10, Y0 = y0 - 10, Y1 = y1 + 10;
    const box = (z0, z1) => keep(keep(Manifold.cube([2 * W, Y1 - Y0, z1 - z0])).translate([-W, Y0, z0]));
    // floor zone (floor + chamfers), sheared down along the ramp
    const floorZone = keep(keep(shell.intersect(box(-1, zA))).transform(shear.m));
    // walls: everything above the sheared floor zone (0.5 mm overlap)
    const above = keep(box(zA - 0.5, ZT + 10).transform(shear.m));
    const walls = keep(shell.intersect(keep(box(zA - 0.5, ZT + 10))).intersect(above));
    shell = keep(Manifold.union([floorZone, walls]));
  }

  // latches over a junction opening are removed by the cavities
  let body = latchParts.length
    ? keep(Manifold.union([shell, keep(keep(Manifold.union(latchParts)).subtract(cavityAll))]))
    : shell;

  // ---------- side exits (straight / ramp), chosen per joint ----------
  if (linear(q.shape)) {
    const joints = exitJoints(q);
    const cuts = [];
    const zc = tf + q.openHeight;
    // 13 mm wide window with 45° chamfered lower corners (as in the originals)
    const win = (yc) => [[yc - 4.5, zc], [yc + 4.5, zc], [yc + 6.5, zc + 2], [yc + 6.5, BIG], [yc - 6.5, BIG], [yc - 6.5, zc + 2]];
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

  // print orientation: ramp floor flat on the bed
  let printTransform = null;
  if (shear) {
    const rotX = -Math.atan(shear.b) * 180 / Math.PI;
    const r = keep(body.rotate([rotX, 0, 0]));
    printTransform = { rotX, dz: -r.boundingBox().min[2] };
  }

  const mesh = body.getMesh();
  const bbox = body.boundingBox();
  const result = {
    mesh,
    volume: body.volume(),
    bbox,
    size: [0, 1, 2].map((i) => bbox.max[i] - bbox.min[i]),
    numTri: body.numTri(),
    genus: body.genus(),
    status: body.status?.(),
    printTransform,
    params: q,
  };
  for (const m of garbage) { try { m.delete(); } catch { /* already freed */ } }
  return result;
}

/** Apply a print transform ({rotX deg, dz}) to a mesh, returning a plain mesh object. */
export function transformMesh(mesh, xf) {
  if (!xf) return mesh;
  const { vertProperties: vp, numProp: np } = mesh;
  const a = xf.rotX * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const out = new Float32Array(vp.length);
  for (let i = 0; i < vp.length; i += np) {
    const y = vp[i + 1], z = vp[i + 2];
    out[i] = vp[i];
    out[i + 1] = y * c - z * s;
    out[i + 2] = y * s + z * c + xf.dz;
    for (let k = 3; k < np; k++) out[i + k] = vp[i + k];
  }
  return { vertProperties: out, triVerts: mesh.triVerts, numProp: np };
}

export const buildChannel = buildPart;
