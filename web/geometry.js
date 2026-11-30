// Underware for openGrid – parametric channel geometry.
// Pure module: pass in an initialised manifold-3d instance.
// Coordinates: Z = up, the flat outer face sits on the print bed (Z = 0).
// The latches at the top of the walls clip onto the Underware snaps mounted
// in the openGrid tiles (pitch 28 mm).
//
// Every shape is composed of straight "runs" (local frame: along +Y, centred
// on X = 0) and quarter-circle arcs. Body = union(outers + latches) - union(cavities),
// so junctions (T, X, sharp corners) open up automatically.

export const DEFAULTS = Object.freeze({
  shape: 'straight',     // 'straight' | 'L' | 'T' | 'X'
  type: 'channel',       // 'channel' | 'open' (side exits; straight only)
  widthUnits: 1,         // width in openGrid cells (28 mm each)
  lengthMode: 'units',   // 'units' | 'mm' (straight only)
  lengthUnits: 2,        // length in openGrid cells (straight only)
  lengthMm: 56,
  armA: 1,               // L/T/X: arm before the corner/junction (cells)
  armB: 1,               // L: arm after the curve · T/X: branch to the right
  armC: 1,               // T/X: arm after the junction
  armD: 1,               // X: branch to the left
  radius: 1,             // L: 0 = sharp corner, 1..4 = curve radius in cells
  wallHeight: 18.6,
  wallThickness: 2,
  floorThickness: 2,
  capStart: false,       // straight only
  capEnd: false,
  openLeft: true,
  openRight: true,
  openHeight: 2.6,
  latches: true,
  pitch: 28,             // openGrid pitch – do not change for openGrid
  edgeGap: 0.8,          // clearance between neighbouring parts on the grid
});

// Fixed interface dimensions taken from the original models (mm).
const CH = 4;            // outer bottom chamfer
const LATCH_HALF = 7.5;  // half length of a latch along the wall
const LATCH_TOP = 3.4;   // latch height above the wall top
const SQ2 = Math.SQRT2;

const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));

export function clampParams(p) {
  const q = { ...DEFAULTS, ...p };
  if (!['straight', 'L', 'T', 'X'].includes(q.shape)) q.shape = 'straight';
  q.widthUnits = int(q.widthUnits, 1, 12);
  q.lengthUnits = int(q.lengthUnits, 1, 20);
  q.lengthMm = Math.max(10, Math.min(560, +q.lengthMm));
  const armMin = q.shape === 'L' && q.radius > 0 ? 1 : 0;
  q.radius = int(q.radius, 0, 6);
  q.armA = int(q.armA, armMin, 12);
  q.armB = int(q.armB, Math.max(armMin, q.shape === 'L' ? 0 : 1), 12);
  q.armC = int(q.armC, 0, 12);
  q.armD = int(q.armD, 1, 12);
  q.wallThickness = Math.max(1.2, Math.min(5, +q.wallThickness));
  q.floorThickness = Math.max(1.2, Math.min(5, +q.floorThickness));
  q.wallHeight = Math.max(q.floorThickness + CH + 1, Math.min(80, +q.wallHeight));
  q.openHeight = Math.max(0, Math.min(q.wallHeight - q.floorThickness - 2, +q.openHeight));
  if (q.shape !== 'straight') { q.type = 'channel'; q.lengthMode = 'units'; q.capStart = false; q.capEnd = false; }
  return q;
}

export function describe(p) {
  const q = clampParams(p);
  const Xo = (q.widthUnits * q.pitch) / 2 - q.edgeGap;
  return {
    outerWidth: 2 * Xo,
    innerWidth: 2 * (Xo - q.wallThickness),
    totalHeight: q.wallHeight + (q.latches ? LATCH_TOP : 0),
    cableHeight: q.wallHeight - q.floorThickness,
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

  if (q.shape === 'straight') {
    const y0 = q.capStart ? g : 0;
    const y1 = q.lengthMode === 'mm' ? q.lengthMm : q.lengthUnits * S - (q.capEnd ? g : 0);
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
  const H = q.wallHeight, tw = q.wallThickness, tf = q.floorThickness;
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

  // cross-section profiles (x across, z up), centred on x = 0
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
  const outers = [], cavities = [], extras = [];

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
      for (const m of local) extras.push(place(m, r.rot, r.tx, r.ty));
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

  let body = keep(keep(Manifold.union([...outers, ...extras])).subtract(keep(Manifold.union(cavities))));

  // ---------- side exits (straight open channel) ----------
  if (q.shape === 'straight' && q.type === 'open') {
    const { y0, y1 } = runs[0];
    const cuts = [];
    const zc = tf + q.openHeight;
    // 13 mm wide window with 45° chamfered lower corners (as in the originals)
    const win = (yc) => [[yc - 4.5, zc], [yc + 4.5, zc], [yc + 6.5, zc + 2], [yc + 6.5, BIG], [yc - 6.5, BIG], [yc - 6.5, zc + 2]];
    for (let k = 1; k * q.pitch < y1 - 6.5; k++) {
      const yc = k * q.pitch;
      if (yc - 6.5 < y0) continue;
      if (q.openLeft) cuts.push(prismX(win(yc), -Xo - 5, -Xi + 2));
      if (q.openRight) cuts.push(prismX(win(yc), Xi - 2, Xo + 5));
    }
    if (cuts.length) body = keep(body.subtract(keep(Manifold.union(cuts))));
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
  };
  for (const m of garbage) { try { m.delete(); } catch { /* already freed */ } }
  return result;
}

export const buildChannel = buildPart;
