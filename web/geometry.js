// Underware for openGrid – parametric geometry (channels, junctions, bridges, hooks).
// Pure module: pass in an initialised manifold-3d instance.
// Coordinates ("mount frame"): Z = up, the latches at the top of the walls clip
// onto the Underware snaps mounted in the openGrid tiles (pitch 28 mm), the
// outer face of the floor is at the bottom.
//
// Channel shapes are composed of straight "runs" (local frame: along +Y, centred
// on X = 0, optionally mitered) and circular arcs. Body = union(outers + latches)
// - union(cavities), so junctions (T, X, Y, sharp corners) open up automatically.
//
// The "ramp" shape is a straight run whose wall height changes linearly from
// one end to the other: the latch plane stays flat (it sits on the grid) and
// the floor slopes. For printing it is rotated so the floor lies on the bed
// (see result.printTransform).
//
// Other parts: "hub" (4-way open crossing cell), "bridge" (passes under a
// crossing channel), "hook" (cable hook sliding onto a snap) and "holder" (sleeve for a
// box such as a power supply, sliding onto snaps like the hooks).

export const BASE_HEIGHT = 18.6; // wall height of the original Underware channels
export const SHAPES = ['straight', 'ramp', 'L', 'T', 'X', 'S', 'Y', 'hub', 'bridge', 'hook', 'holder', 'winder'];

export const DEFAULTS = Object.freeze({
  shape: 'straight',     // see SHAPES
  widthUnits: 1,         // width in openGrid cells (28 mm each)
  lengthMode: 'units',   // 'units' | 'mm' (straight / ramp)
  lengthUnits: 2,        // length in openGrid cells (straight / ramp)
  lengthMm: 56,
  armA: 1,               // L/T/X/S/Y: arm before the corner/junction/offset (cells)
  armB: 1,               // L: arm after the curve · T/X: branch to the right
  armC: 1,               // T/X/S/Y: arm after the junction/offset
  armD: 1,               // X: branch to the left
  radius: 1,             // L: 0 = sharp corner, 1..4 = curve radius in cells
  offsetUnits: 1,        // S/Y: sideways offset (cells)
  transUnits: 1,         // S/Y: length of the offset part (cells)
  offsetDir: 'left',     // S: 'left' | 'right'
  pathStyle: 'round',    // S/Y: 'round' (two arcs) | 'straight' (diagonal)
  yBranches: 'left',     // Y: 'left' | 'right' | 'both'
  yMain: true,           // Y: the main channel continues straight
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
  opensL: '',            // straight: whole-cell side openings per cell, '1' = open ('*' = all)
  opensR: '',
  cornerEnd: 'none',     // straight: last cell turns into an open corner: 'none' | 'left' | 'right'
  openHeight: 2.6,       // wall stub left above the floor at the exits
  latches: true,
  bridgeCross: 1,        // bridge: number of crossed channels (cells)
  bridgeHalf: false,     // bridge: print only the first half (open middle)
  crossHeight: 18.6,     // bridge: wall height of the crossed channel (mm)
  hookCells: 1,          // hook: total width (cells)
  hookMount: 1,          // hook: cells with a snap slot
  hookSides: 'single',   // hook: 'single' | 'double'
  hookGrooves: 1,        // hook: cable grooves per side
  hookGap: 10,           // hook: cable opening (mm)
  hookInner: 16,         // hook: inner height (mm)
  hookWall: 4,           // hook: wall thickness (mm)
  hookDepth: 1,          // hook: depth along the snap (cells)
  holderWidth: 90,       // holder: width of the held object (mm)
  holderHeight: 40,      // holder: thickness of the held object (mm)
  holderClear: 0.8,      // holder: clearance around the object (mm)
  holderWall: 3,         // holder: wall / floor thickness (mm)
  holderDepth: 1,        // holder: depth along the snap (cells)
  holderDepthMode: 'cells', // holder: depth in 'cells' (holderDepth) or free 'mm' (holderDepthMm)
  holderDepthMm: 28,     // holder: free depth (mm)
  holderMount: 0,        // holder: snap slots (0 = as many as fit), the most central ones; used when holderSlots is empty
  holderSlots: '',       // holder: which slot positions are used, one 0/1 per position ('' = from holderMount)
  holderWindow: true,    // holder: opening in the floor (lighter, ventilated)
  holderStop: 'none',    // holder: end stop lip: 'none' | 'start' (z = 0) | 'end' (far end) | 'both'
  holderStopFrom: 'floor', // holder: the lip rises from the 'floor' or hangs from the 'top' plate
  holderStopHeight: 8,   // holder: lip height into the cavity (mm)
  holderStopThick: 3,    // holder: lip thickness along the sleeve (mm)
  winderCells: 3,        // winder: footprint width in openGrid cells (outer width = cells × pitch)
  winderArm: 45,         // winder: arm length below the plate (mm)
  winderThick: 6,        // winder: arm and ledge thickness (mm)
  winderPocket: 18,      // winder: width of the cable pocket outside each arm (mm)
  winderLip: 3,          // winder: height of the retaining tip at the end of each ledge (mm)
  winderDepth: 1,        // winder: depth along the snap (cells)
  winderCable: 7,        // winder: cable diameter, only for the capacity estimate (mm)
  winderSlots: '',       // winder: which slot positions are used ('' = all)
  pitch: 28,             // openGrid pitch – do not change for openGrid
  edgeGap: 0.8,          // clearance between neighbouring parts on the grid
});

// Fixed interface dimensions taken from the original models (mm).
const CH = 4;            // outer bottom chamfer
const LATCH_HALF = 7.5;  // half length of a latch along the wall
const LATCH_TOP = 3.4;   // latch height above the wall top
const EXIT_HALF = 6.5;   // half width of a side exit
const SQ2 = Math.SQRT2;
const D2R = Math.PI / 180;
// hook snap slot (dovetail), measured on the original hooks
const HOOK_PLATE = 7.4;  // plate thickness above the inner cavity
const SLOT_DEPTH = 4.15, SLOT_WB = 10.15, SLOT_WT = 7.65, SLOT_B = 1.212, SLOT_T = 0.438;
const HOOK_CHAMFER = 0.6;
// holder: stop lip height, floor window margins
const HOLDER_RIM = 10, HOLDER_RIM_Z = 6;
// bridge: clearance under the crossed channel
const BRIDGE_CLEAR = 0.2;
// hub: corner posts
const HUB_LATCH_HALF = 5, HUB_LATCH_DIST = 5;
// arcs overlap their neighbours by this angle (deg)
const ARC_EPS = 0.02;

const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));
const num = (v, lo, hi, d) => { const n = +v; return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const pick = (v, list) => (list.includes(v) ? v : list[0]);
const linear = (s) => s === 'straight' || s === 'ramp';
const pathShape = (s) => s === 'S' || s === 'Y';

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

/** Number of cells that can get a whole-cell side opening (straight, cell length). */
export function openCells(p) {
  const q = p.__clamped ? p : clampParams(p);
  if (q.shape !== 'straight' || q.lengthMode !== 'units') return 0;
  return q.lengthUnits - (q.cornerEnd !== 'none' ? 1 : 0);
}

function normBits(s, n) {
  if (s === '*') return '1'.repeat(n);
  s = String(s ?? '').replace(/[^01]/g, '');
  return (s + '0'.repeat(n)).slice(0, n);
}

// S / Y: geometry of the offset part (centre line)
function offsetGeom(q) {
  const S = q.pitch;
  const dx = q.offsetUnits * S, dy = q.transUnits * S;
  const theta = 2 * Math.atan2(dx, dy);            // arc angle (rad), round style
  const R = dy / (2 * Math.sin(theta));            // arc radius of the centre line
  const phi = Math.atan2(dx, dy);                  // diagonal angle, straight style
  return { dx, dy, theta, R, phi, len: Math.hypot(dx, dy) };
}

export function clampParams(p) {
  const q = { ...DEFAULTS, ...p };
  // legacy links (before per-joint exits)
  if (q.type === 'open' && !p.exitsL && !p.exitsR) {
    q.exitsL = q.openLeft === false ? '' : '*';
    q.exitsR = q.openRight === false ? '' : '*';
  }
  delete q.type; delete q.openLeft; delete q.openRight;

  q.shape = pick(q.shape, SHAPES);
  q.widthUnits = int(q.widthUnits, 1, 12);
  if (q.shape === 'hub') q.widthUnits = int(q.widthUnits, 1, 3);
  q.lengthUnits = int(q.lengthUnits, 1, 20);
  q.lengthMm = num(q.lengthMm, 10, 560, 56);
  const armMin = q.shape === 'L' && q.radius > 0 ? 1 : 0;
  q.radius = int(q.radius, 0, 6);
  q.armA = int(q.armA, armMin, 12);
  q.armB = int(q.armB, Math.max(armMin, q.shape === 'L' ? 0 : 1), 12);
  q.armC = int(q.armC, 0, 12);
  q.armD = int(q.armD, 1, 12);
  q.offsetDir = pick(q.offsetDir, ['left', 'right']);
  q.pathStyle = pick(q.pathStyle, ['round', 'straight']);
  q.yBranches = pick(q.yBranches, ['left', 'right', 'both']);
  q.yMain = q.yMain !== false && q.yMain !== 'false';
  q.offsetUnits = int(q.offsetUnits, 1, 6);
  q.transUnits = int(q.transUnits, 1, 12);
  if (pathShape(q.shape) && q.pathStyle === 'straight') { q.armA = Math.max(1, q.armA); q.armC = Math.max(1, q.armC); }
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
  if (q.shape !== 'straight' && q.shape !== 'ramp') { q.lengthMode = 'units'; q.capStart = false; q.capEnd = false; }

  // round S/Y: the inner side of the arcs needs some radius -> lengthen the offset part
  const Xo = (q.widthUnits * q.pitch) / 2 - q.edgeGap;
  if (pathShape(q.shape) && q.pathStyle === 'round') {
    while (q.transUnits < 12 && offsetGeom(q).R < Xo + 0.5) q.transUnits++;
  }

  // open corner at the end of a straight channel
  q.cornerEnd = pick(q.cornerEnd, ['none', 'left', 'right']);
  if (q.shape !== 'straight' || q.lengthMode !== 'units') q.cornerEnd = 'none';
  if (q.cornerEnd !== 'none') { q.capEnd = false; if (q.lengthUnits === 1) q.capStart = false; }

  // bridge
  q.bridgeCross = int(q.bridgeCross, 1, 4);
  q.bridgeHalf = q.bridgeHalf === true || q.bridgeHalf === 'true';
  q.crossHeight = num(q.crossHeight, CH + 4, Math.min(60, (q.bridgeCross + 2) * q.pitch / 2 - 2), 18.6);

  // hook
  q.hookCells = int(q.hookCells, 1, 6);
  q.hookMount = int(q.hookMount, 1, q.hookCells);
  q.hookSides = pick(q.hookSides, ['single', 'double']);
  if (q.hookSides === 'double') {
    q.hookCells = Math.max(2, q.hookCells);
    q.hookMount = int(q.hookMount, 1, q.hookCells);
    if ((q.hookCells - q.hookMount) % 2) q.hookMount += q.hookMount < q.hookCells ? 1 : -1;
  }
  q.hookWall = num(q.hookWall, 2, 8, 4);
  q.hookInner = num(q.hookInner, 6, 60, 16);
  q.hookGap = num(q.hookGap, 3, q.hookInner - 2, 10);
  q.hookDepth = int(q.hookDepth, 1, 3);
  q.hookGrooves = int(q.hookGrooves, 1, 4);
  while (q.hookGrooves > 1 && hookSpan(q) / q.hookGrooves - q.hookWall < 3) q.hookGrooves--;

  // holder
  q.holderWidth = num(q.holderWidth, 20, 250, 90);
  q.holderHeight = num(q.holderHeight, 5, 120, 40);
  q.holderClear = num(q.holderClear, 0, 3, 0.8);
  q.holderWall = num(q.holderWall, 2, 6, 3);
  q.holderDepth = int(q.holderDepth, 1, 4);
  q.holderDepthMode = pick(q.holderDepthMode, ['cells', 'mm']);
  q.holderDepthMm = num(q.holderDepthMm, 28, 112, 28);
  q.holderMount = int(q.holderMount, 0, holderMaxSlots(q));
  q.holderSlots = holderSlotMask(q);
  q.holderWindow = q.holderWindow === true || q.holderWindow === 'true';
  // legacy boolean (true = lip at the far end)
  if (q.holderStop === true || q.holderStop === 'true') q.holderStop = 'end';
  if (q.holderStop === false || q.holderStop === 'false') q.holderStop = 'none';
  q.holderStop = pick(q.holderStop, ['none', 'start', 'end', 'both']);
  q.holderStopFrom = pick(q.holderStopFrom, ['floor', 'top']);
  q.holderStopHeight = num(q.holderStopHeight, 1, q.holderHeight + q.holderClear, 8);
  q.holderStopThick = num(q.holderStopThick, 1, Math.min(10, holderDz(q) / 2 - 1), 3);
  q.winderCells = int(q.winderCells, 2, 8);
  q.winderArm = num(q.winderArm, 15, 80, 45);
  q.winderThick = num(q.winderThick, 4, 12, 6);
  // the two arms keep at least 10 mm between them
  q.winderPocket = num(q.winderPocket, 8, Math.max(8, (q.winderCells * q.pitch - 10) / 2 - q.winderThick), 18);
  q.winderLip = num(q.winderLip, 0, 10, 3);
  q.winderDepth = int(q.winderDepth, 1, 3);
  q.winderCable = num(q.winderCable, 2, 15, 7);
  q.winderSlots = slotMask(q.winderSlots, 0, maxSlots(q.winderCells * q.pitch, q.pitch));

  q.__clamped = true;
  const n = exitJoints(q).length;
  q.exitsL = normBits(q.exitsL, n);
  q.exitsR = normBits(q.exitsR, n);
  const nc = openCells(q);
  q.opensL = normBits(q.opensL, nc);
  q.opensR = normBits(q.opensR, nc);
  return q;
}

// holder: outer width and the number of snap slots that fit on its top plate
// holder depth along the snap (mm)
export function holderDz(q) { return q.holderDepthMode === 'mm' ? q.holderDepthMm : q.holderDepth * q.pitch; }
function holderOuter(q) { return q.holderWidth + 2 * q.holderClear + 2 * q.holderWall; }
/** Effective slot mask of a holder: one 0/1 per position of the full set (centred, pitch apart).
 *  An explicit holderSlots with at least one slot wins; otherwise holderMount picks the most central ones. */
export function holderSlotMask(q) { return slotMask(q.holderSlots, q.holderMount, holderMaxSlots(q)); }
export function holderMaxSlots(q) { return maxSlots(holderOuter(q), q.pitch); }
// snap slots that fit on a plate of width W (centred, pitch apart)
function maxSlots(W, pitch) { return Math.max(1, Math.floor((W - 2 * SLOT_WB - 2) / pitch) + 1); }
// slot mask with at least one slot: explicit bits win, otherwise the `mount` most central ones (0 = all)
function slotMask(bits, mount, m) {
  const s = normBits(bits, m);
  if (s.includes('1')) return s;
  const n = Math.min(m, mount || m), i0 = Math.floor((m - n) / 2);
  return Array.from({ length: m }, (_, i) => (i >= i0 && i < i0 + n ? '1' : '0')).join('');
}
// x of the used slots on a plate of width W
function slotXs(W, pitch, mask) {
  const m = mask.length, xs = [];
  for (let i = 0; i < m; i++) if (mask[i] === '1') xs.push(W / 2 + (i - (m - 1) / 2) * pitch);
  return xs;
}

// width of the cable cavity on one side of a hook
function hookSpan(q) {
  const W = q.hookCells * q.pitch, t = q.hookWall;
  return q.hookSides === 'double' ? W / 2 - t / 2 - t : W - 2 * t;
}

export function describe(p) {
  const q = p.__clamped ? p : clampParams(p);
  if (q.shape === 'winder') {
    const L = winderLayout(q);
    return { winder: true, turns: L.turns, turnLen: L.turnLen, capacity: L.capacity, slots: L.slots.length, pocket: [L.m, L.h] };
  }
  if (q.shape === 'holder') {
    const L = holderLayout(q);
    return { holder: true, inner: [L.Wi, L.Hi], outer: [L.W, L.Yt], slots: L.slots.length };
  }
  if (q.shape === 'hook') {
    const n = q.hookGrooves, t = q.hookWall;
    const slot = (hookSpan(q) - (n - 1) * t) / n;
    return { hook: true, gap: q.hookGap, innerHeight: q.hookInner, slotWidth: slot };
  }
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
//        ext0, ext1 (cavity extension past open ends), grid (local Y of a grid line),
//        ly0, ly1 (range for latches), cuts (world half-planes {n:[x,y], d}: keep n·p >= d),
//        noLatch }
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

// ---------------- shared helpers ----------------
function makeKit(wasm) {
  const { Manifold, CrossSection } = wasm;
  const garbage = [];
  const keep = (m) => { garbage.push(m); return m; };
  // polygon -> cross-section, any winding
  const cs = (pts) => {
    let a = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q2 = pts[(i + 1) % pts.length]; a += p[0] * q2[1] - q2[0] * p[1]; }
    return keep(CrossSection.ofPolygons([a < 0 ? [...pts].reverse() : pts]));
  };
  // polygon in (x,z) extruded along Y from ya to yb
  const prismY = (pts, ya, yb) =>
    keep(keep(keep(cs(pts).extrude(yb - ya)).rotate([90, 0, 0])).translate([0, yb, 0]));
  // polygon / cross-section in (y,z) extruded along X from xa to xb
  const prismX = (pts, xa, xb) =>
    keep(keep(keep((Array.isArray(pts) ? cs(pts) : pts).extrude(xb - xa)).rotate([90, 0, 90])).translate([xa, 0, 0]));
  // polygon in (x,y) extruded along Z from za to zb
  const prismZ = (pts, za, zb) =>
    keep(keep((Array.isArray(pts) ? cs(pts) : pts).extrude(zb - za)).translate([0, 0, za]));
  const box = (x0, y0, z0, x1, y1, z1) => keep(keep(Manifold.cube([x1 - x0, y1 - y0, z1 - z0])).translate([x0, y0, z0]));
  const place = (m, rot, tx, ty) => keep(keep(rot ? m.rotate([0, 0, rot]) : m).translate([tx, ty, 0]));
  // keep the part where n·p >= d
  const half = (m, n, d) => {
    const l = Math.hypot(...n);
    return keep(m.trimByPlane(n.map((v) => v / l), d / l));
  };
  const union = (list) => (list.length === 1 ? list[0] : keep(Manifold.union(list)));
  const free = () => { for (const m of garbage) { try { m.delete(); } catch { /* already freed */ } } };
  return { Manifold, CrossSection, keep, cs, prismY, prismX, prismZ, box, place, half, union, free };
}

// latch, local frame: x = s (along the wall), y = u (outwards, 0 = outer face), z
function makeLatch(k, H, tw, halfLen) {
  const prof = [
    [-tw, H - 0.5], [-0.7, H - 0.5], [-0.7, H + 1.4], [-0.525, H + 1.436], [-0.325, H + 1.936],
    [0, H + 2.4], [0, H + 3.0], [-0.362, H + 3.207], [-0.7, H + 3.4], [-tw, H + 3.4],
  ];
  const ramp = [
    [-halfLen, H - 1], [halfLen, H - 1], [halfLen, H + 1.4],
    [halfLen - 2, H + 3.4], [-halfLen + 2, H + 3.4], [-halfLen, H + 1.4],
  ];
  return k.keep(k.Manifold.intersection(k.prismX(prof, -halfLen - 1, halfLen + 1), k.prismY(ramp, -5, 5)));
}

function finish(k, body, q, printTransform = null) {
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
  k.free();
  return result;
}

export function buildPart(wasm, params) {
  const q = clampParams(params);
  const k = makeKit(wasm);
  try {
    if (q.shape === 'hook') return finish(k, buildHook(k, q), q);
    if (q.shape === 'holder') return finish(k, buildHolder(k, q), q);
    if (q.shape === 'winder') return finish(k, buildWinder(k, q), q);
    if (q.shape === 'bridge') return finish(k, buildBridge(k, q), q);
    if (q.shape === 'hub') return finish(k, buildHub(k, q), q);
    return buildChannelPart(k, q);
  } catch (e) {
    k.free();
    throw e;
  }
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

function buildChannelPart(k, q) {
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
      for (let j = 0; j < q.widthUnits; j++) {
        const c2 = -q.widthUnits * S / 2 + (j + 0.5) * S;
        if (capEnd) local.push(place(latch, 0, c2, y1));
        if (capStart) local.push(place(latch, 180, c2, y0));
      }
      for (const m of local) latchParts.push(place(m, r.rot, r.tx, r.ty));
    }
  }

  // ---------- arcs (revolved profiles) ----------
  for (const a of arcs) {
    // full-circle segment count, multiple of 4 so quarter arcs end exactly on the joints
    const full = 4 * Math.max(16, Math.ceil((2 * Math.PI * (a.R + Xo)) / 1.6 / 4));
    // tiny overlap at both ends so the arc always fuses with its neighbours
    const ring = (pts, eps) => place(keep(k.cs(pts).revolve(full, a.sweepDeg + 2 * eps)), a.startDeg - eps, a.cx, a.cy);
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
    const full = 4 * Math.max(16, Math.ceil((2 * Math.PI * Rw) / 1.6 / 4));
    const outerProf = [[0, 0], [Rw - CH, 0], [Rw, CH], [Rw, H], [0, H]];
    const Ri = Rw - tw;
    const innerProf = F.chamferOk
      ? [[0, tf], [Ri - (Xi - F.xa), tf], [Ri, F.zb], [Ri, ZT], [0, ZT]]
      : [[0, tf], [Ri, tf], [Ri, ZT], [0, ZT]];
    outers.push(place(keep(k.cs(outerProf).revolve(full, 90)), s < 0 ? 0 : 90, cx, a));
    cavities.push(place(keep(k.cs(innerProf).revolve(full, 100)), s < 0 ? 0 : 80, cx, a));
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
    const walls = keep(shell.intersect(zbox(zA - 0.5, ZT + 10)).intersect(above));
    shell = keep(Manifold.union([floorZone, walls]));
  }

  // latches over a junction opening are removed by the cavities (drop leftover crumbs)
  let body = shell;
  if (latchParts.length) {
    const cut = keep(keep(Manifold.union(latchParts)).subtract(cavityAll));
    const pieces = cut.decompose().map(keep).filter((m) => m.volume() > 2);
    if (pieces.length) body = keep(Manifold.union([shell, ...pieces]));
  }

  // ---------- whole-cell side openings (straight) ----------
  if (q.shape === 'straight' && q.lengthMode === 'units') {
    const { y0, y1 } = straightRange(q);
    for (const [s, bits] of [[-1, q.opensL], [1, q.opensR]]) {
      for (let i = 0; i < bits.length; i++) {
        if (bits[i] !== '1') continue;
        let j = i; while (j + 1 < bits.length && bits[j + 1] === '1') j++;
        const corner = q.cornerEnd !== 'none' && j === bits.length - 1 && (q.cornerEnd === 'left') === (s < 0);
        if (corner) { // merges with the open corner on the same side
          const op = opening.find((o) => o.corner);
          op.ka = i; op.a = i * S;
        } else {
          opening.push({ s, ka: i, kb: j + 1, a: i * S, b: (j + 1) * S });
        }
        i = j;
      }
    }
    for (const op of opening) {
      const { s } = op;
      const yA = op.a, yB = op.b;
      const aCorner = (q.lengthUnits - 1) * S;  // start of the corner cell
      const capA = op.ka === 0 && q.capStart, capB = !op.corner && op.kb === q.lengthUnits && q.capEnd;
      // remove the wall (and the inner chamfer, the latches) above the floor
      const ca = capA ? y0 + tw : (yA <= y0 + 1e-6 ? y0 - 1 : yA);
      const cb = op.corner ? aCorner : (capB ? y1 - tw : (yB >= y1 - 1e-6 ? y1 + 1 : yB));
      const xr = s < 0 ? [-Xo - 10, -F.xa + 0.01] : [F.xa - 0.01, Xo + 10];
      if (cb > ca + 1e-6) subs.push(box(xr[0], ca, tf, xr[1], cb, ZT + 10));
      // floor tongue matching the bottom of the channel that continues sideways
      const Ya = yA + g, Yb = yB - g;
      const tx = s < 0 ? [-Xo - g, -Xo + CH + 0.5] : [Xo - CH - 0.5, Xo + g];
      if (!op.corner) {
        adds.push(prismX([[Ya + CH, 0], [Yb - CH, 0], [Yb - CH + tf, tf], [Ya + CH - tf, tf]], tx[0], tx[1]));
      } else if (aCorner > yA + 1e-6) { // open cells before the corner: tongue runs into the corner floor
        adds.push(prismX([[Ya + CH, 0], [aCorner + 1, 0], [aCorner + 1, tf], [Ya + CH - tf, tf]], tx[0], tx[1]));
      } else { // corner alone: 45° chamfer where its floor meets the side channel
        const u = op.cx;
        subs.push(half(box(u - 6, yA, -1, u + 6, yA + 6, 6), [s, -1, -1], -(g + CH - s * u + yA)));
      }
      // rounded wall ends towards the side channel
      // (quarter round wall end + floor corner, minus the cone where the channel bottoms meet)
      // rf + 0.01 and the cone turned by half a facet: no surfaces that only touch (clean output also in OpenSCAD/CGAL)
      const rf = tw + g + 0.01, rc = CH + g - 0.3; // (rc < rf + tf: the floor overlaps the wall end)
      const flare = (yc, dir) => {
        const cx2 = s * (Xo + g);
        let m = keep(keep(k.CrossSection.circle(rf, 48).extrude(H)).translate([cx2, yc, 0]));
        const xx = s < 0 ? [-Xo - g, -Xi] : [Xi, Xo + g];
        m = keep(m.intersect(box(xx[0], dir > 0 ? yc : yc - rf, 0, xx[1], dir > 0 ? yc + rf : yc, H)));
        const xf = s < 0 ? [-Xo - g, -Xo + CH + 0.5] : [Xo - CH - 0.5, Xo + g];
        const fl = box(xf[0], dir > 0 ? yc : yc - rc, 0, xf[1], dir > 0 ? yc + rc : yc, tf);
        const cone = keep(keep(keep(Manifold.cylinder(rc + 1, rc + 1, 0, 48)).rotate([0, 0, 3.75])).translate([cx2, yc, -1]));
        return keep(Manifold.union([m, keep(fl.subtract(cone))]));
      };
      if (yA > y0 + 1e-6 && !capA) adds.push(flare(yA, 1));
      if (!op.corner && yB < y1 - 1e-6 && !capB) adds.push(flare(yB, -1));
      // end caps reach the side channel's wall
      const capExt = (ya, yb, chamferAtStart) => {
        const xx = s < 0 ? [-Xo - g, -Xo + CH + 0.5] : [Xo - CH - 0.5, Xo + g];
        const m = box(xx[0], ya, 0, xx[1], yb, H);
        return chamferAtStart ? half(m, [0, 1, 1], ya + CH) : half(m, [0, -1, 1], -(yb - CH));
      };
      if (capA) adds.push(capExt(y0, y0 + tw, true));
      if (capB) adds.push(capExt(y1 - tw, y1, false));
    }
  }
  if (subs.length) body = keep(body.subtract(keep(Manifold.union(subs))));
  if (adds.length) body = keep(Manifold.union([body, ...adds]));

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
function buildHub(k, q) {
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
    parts.push(inCell(keep(keep(CrossSection.circle(Rp, 48).extrude(H)).translate([px, py, 0]))));
    // corbel under the latch: from the post up to a triangle at the wall top
    const disc = keep(keep(CrossSection.circle(Rp, 48).extrude(0.01)).translate([px, py, H - 5]));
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
function buildBridge(k, q) {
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
  let top = keep(CrossSection.ofPolygons([[[-1, -BIG], [Lt + 1, -BIG], [Lt + 1, H], [-1, H]]]));
  const cuts = [];
  for (let j = 0; j < N; j++) {
    const l = S * (1 + j) + g, r = S * (2 + j) - g;
    const ch = keep(CrossSection.ofPolygons([[[l, zc + CH], [l + CH, zc], [r - CH, zc], [r, zc + CH], [r, BIG], [l, BIG]]]));
    cuts.push(keep(ch.offset(BRIDGE_CLEAR, 'Miter', 4)));
  }
  const capZ = zc + CH - BRIDGE_CLEAR * SQ2 - 0.3;
  cuts.push(keep(CrossSection.ofPolygons([[[S + g - BRIDGE_CLEAR, capZ], [Lt - S - g + BRIDGE_CLEAR, capZ],
    [Lt - S - g + BRIDGE_CLEAR, BIG], [S + g - BRIDGE_CLEAR, BIG]]])));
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

// ---------------- hook ----------------
// 2D profile in (x, y): y = 0 under the cables, y = top against the grid.
export function hookLayout(q) {
  const S = q.pitch, t = q.hookWall, W = q.hookCells * S;
  const Yp = t + q.hookInner, Yt = Yp + HOOK_PLATE;
  const dbl = q.hookSides === 'double';
  const xp0 = dbl ? (W - q.hookMount * S) / 2 : W - q.hookMount * S, xp1 = dbl ? (W + q.hookMount * S) / 2 : W;
  const covered = (x) => x >= xp0 - 1e-6 && x <= xp1 + 1e-6;
  const lipTop = (xc) => Yp - (covered(xc) ? q.hookGap : Math.min(q.hookGap, 3));
  const tips = [{ x: 0, top: lipTop(t / 2) }];
  if (dbl) tips.push({ x: W - t, top: lipTop(W - t / 2) });
  const spans = dbl ? [[t, W / 2 - t / 2], [W / 2 + t / 2, W - t]] : [[t, W - t]];
  const prongs = [];
  const n = q.hookGrooves;
  for (const [c0, c1] of spans) {
    const w = (c1 - c0 - (n - 1) * t) / n;
    for (let i = 1; i < n; i++) {
      const x = c0 + i * w + (i - 1) * t;
      prongs.push({ x, top: lipTop(x + t / 2) });
    }
  }
  const slots = [];
  for (let i = 0; i < q.hookMount; i++) slots.push(xp0 + (i + 0.5) * S);
  return { S, t, W, Yp, Yt, dbl, xp0, xp1, tips, prongs, slots };
}

function hookProfile(k, q) {
  const { CrossSection } = k;
  const { keep } = k;
  const L = hookLayout(q);
  const { t, W, Yp, Yt, dbl, xp0, xp1 } = L;
  const rect = (x0, y0, x1, y1) => keep(keep(CrossSection.square([x1 - x0, y1 - y0])).translate([x0, y0]));
  const circ = (x, y, r) => keep(keep(CrossSection.circle(r, 48)).translate([x, y]));
  // corner piece: square r×r in quadrant (dx,dy) from (x,y) minus the circle of radius r
  const corner = (x, y, dx, dy, r) => keep(rect(Math.min(x, x + dx * r), Math.min(y, y + dy * r), Math.max(x, x + dx * r), Math.max(y, y + dy * r))
    .subtract(circ(x + dx * r, y + dy * r, r)));
  const solid = [rect(0, 0, W, t), rect(xp0, Yp, xp1, Yt)];
  const fill = [], cut = [];
  if (dbl) {
    const a = W / 2 - t / 2, b = W / 2 + t / 2;
    solid.push(rect(a, 0, b, Yp));
    fill.push(corner(a, t, -1, 1, 6), corner(b, t, 1, 1, 6), corner(a, Yp, -1, -1, 6), corner(b, Yp, 1, -1, 6));
    cut.push(corner(0, 0, 1, 1, 6), corner(W, 0, -1, 1, 6));
  } else {
    solid.push(rect(W - t, 0, W, Yt));
    fill.push(corner(W - t, t, -1, 1, 6), corner(W - t, Yp, -1, -1, 6));
    cut.push(corner(0, 0, 1, 1, 6), corner(W, 0, -1, 1, 10));
  }
  for (const tp of L.tips) {
    solid.push(rect(tp.x, 0, tp.x + t, tp.top), circ(tp.x + t / 2, tp.top, t / 2));
    if (tp.x === 0) fill.push(corner(t, t, 1, 1, 2)); else fill.push(corner(tp.x, t, -1, 1, 2));
  }
  for (const p of L.prongs) {
    solid.push(rect(p.x, 0, p.x + t, p.top), circ(p.x + t / 2, p.top, t / 2));
    fill.push(corner(p.x, t, -1, 1, 2), corner(p.x + t, t, 1, 1, 2));
  }
  // free plate ends: rounded underside
  cut.push(corner(xp0, Yp, 1, 1, 2));
  if (dbl) cut.push(corner(xp1, Yp, -1, 1, 2));
  let prof = keep(CrossSection.union([...solid, ...fill]));
  prof = keep(prof.subtract(keep(CrossSection.union(cut))));
  return { prof, L };
}

function buildHook(k, q) {
  const { Manifold, CrossSection, keep, prismZ } = k;
  const { prof, L } = hookProfile(k, q);
  const Dz = q.hookDepth * q.pitch;
  // body: profile extruded along Z, edges of both end faces chamfered (3 steps of 0.2 mm)
  const layers = [prismZ(prof, HOOK_CHAMFER, Dz - HOOK_CHAMFER)];
  for (let i = 0; i < 3; i++) {
    const inset = keep(prof.offset(-(HOOK_CHAMFER - (i + 0.5) * 0.2), 'Round', 2, 48));
    layers.push(prismZ(inset, i * 0.2, (i + 1) * 0.2), prismZ(inset, Dz - (i + 1) * 0.2, Dz - i * 0.2));
  }
  let body = keep(Manifold.union(layers));
  body = keep(body.subtract(snapSlots(k, L.slots, L.Yt, Dz, Dz - q.pitch / 2)));
  return body;
}

// snap slots in a top plate at Y = Yt: dovetail along Z, open at the far end, round stop at zc
function snapSlots(k, xs, Yt, Dz, zc) {
  const { Manifold, CrossSection, keep, prismZ } = k;
  const Ys = Yt - SLOT_DEPTH, y1 = Ys + SLOT_B, y2 = Yt - SLOT_T;
  const slots = [];
  for (const xc of xs) {
    const rev = keep(keep(keep(CrossSection.ofPolygons([[[0, Ys], [SLOT_WB, Ys], [SLOT_WB, y1], [SLOT_WT, y2], [SLOT_WT, Yt + 1], [0, Yt + 1]]]))
      .revolve(96)).rotate([-90, 0, 0]));
    slots.push(keep(rev.translate([xc, 0, zc])));
    slots.push(prismZ([[xc - SLOT_WB, Ys], [xc + SLOT_WB, Ys], [xc + SLOT_WB, y1], [xc + SLOT_WT, y2], [xc + SLOT_WT, Yt + 1],
      [xc - SLOT_WT, Yt + 1], [xc - SLOT_WT, y2], [xc - SLOT_WB, y1]], zc, Dz + 1));
  }
  return keep(Manifold.union(slots));
}

// ---------------- holder ----------------
// Same frame as the hook: profile in XY (Y = towards the board, plate on top), extruded along Z.
// A closed sleeve: floor, two walls and the top plate with the snap slots; the object slides in along Z.
export function holderLayout(q) {
  const t = q.holderWall, Wi = q.holderWidth + 2 * q.holderClear, Hi = q.holderHeight + q.holderClear;
  const W = Wi + 2 * t, Yp = t + Hi, Yt = Yp + HOOK_PLATE;
  // slots always sit on the same pitch grid (the full set, centred on the plate);
  // fewer slots = the most central ones of that set, so they never move to half-pitch positions
  const slots = slotXs(W, q.pitch, holderSlotMask(q));
  return { t, Wi, Hi, W, Yp, Yt, slots };
}

function buildHolder(k, q) {
  const { Manifold, CrossSection, keep, prismZ } = k;
  const L = holderLayout(q);
  const { t, W, Yp, Yt } = L;
  const Dz = holderDz(q);
  const rect = (x0, y0, x1, y1) => keep(keep(CrossSection.square([x1 - x0, y1 - y0])).translate([x0, y0]));
  const rnd = (cs, r) => keep(keep(cs.offset(-r, 'Round', 2, 48)).offset(r, 'Round', 2, 48));
  // outer outline with rounded corners, cavity with small fillets
  const outer = rnd(rect(0, 0, W, Yt), 3);
  const inner = keep(keep(rect(t + 1.5, t + 1.5, W - t - 1.5, Yp - 1.5)).offset(1.5, 'Round', 2, 48));
  const prof = keep(outer.subtract(inner));
  // end stop: same outline as the sleeve, with the cavity cut down by a band from the floor or the plate
  // (cavity corners re-filleted), so the lip blends into the walls and gets the same end chamfer
  const stopAt = (q.holderStop === 'both' ? ['start', 'end'] : q.holderStop === 'none' ? [] : [q.holderStop]);
  const th = q.holderStopThick, sh = Math.min(q.holderStopHeight, L.Hi);
  const band = q.holderStopFrom === 'top' ? rect(0, Yp - sh, W, Yt) : rect(0, 0, W, t + sh);
  const lipProf = stopAt.length ? keep(outer.subtract(rnd(keep(inner.subtract(band)), 1.5))) : prof;
  const p0 = stopAt.includes('start') ? lipProf : prof, p1 = stopAt.includes('end') ? lipProf : prof;
  const z0 = stopAt.includes('start') ? th : HOOK_CHAMFER, z1 = stopAt.includes('end') ? Dz - th : Dz - HOOK_CHAMFER;
  const layers = [prismZ(prof, z0, z1)];
  if (z0 > HOOK_CHAMFER) layers.push(prismZ(p0, HOOK_CHAMFER, z0));
  if (z1 < Dz - HOOK_CHAMFER) layers.push(prismZ(p1, z1, Dz - HOOK_CHAMFER));
  for (let i = 0; i < 3; i++) {
    const d = -(HOOK_CHAMFER - (i + 0.5) * 0.2);
    layers.push(prismZ(keep(p0.offset(d, 'Round', 2, 48)), i * 0.2, (i + 1) * 0.2),
      prismZ(keep(p1.offset(d, 'Round', 2, 48)), Dz - (i + 1) * 0.2, Dz - i * 0.2));
  }
  const body = keep(Manifold.union(layers));
  // slots of standard length: round stop half a cell from the open far end, whatever the depth
  const cuts = [snapSlots(k, L.slots, Yt, Dz, Dz - q.pitch / 2)];
  // floor window: same size with or without stops; it only steps back when a floor lip is thicker than the rim
  const fl = q.holderStopFrom === 'floor';
  const w0 = Math.max(HOLDER_RIM_Z, fl && stopAt.includes('start') ? th : 0);
  const w1 = Dz - Math.max(HOLDER_RIM_Z, fl && stopAt.includes('end') ? th : 0);
  const wx = L.Wi - 2 * HOLDER_RIM, wz = w1 - w0;
  if (q.holderWindow && wx > 10 && wz > 6) {
    // rounded window in the floor (drawn in the XZ plane)
    const r = Math.min(5, wz / 2 - 0.1, wx / 2 - 0.1);
    const wcs = keep(keep(keep(CrossSection.square([wx - 2 * r, wz - 2 * r])).translate([t + HOLDER_RIM + r, w0 + r])).offset(r, 'Round', 2, 48));
    cuts.push(keep(keep(keep(wcs.extrude(t + 2)).rotate([90, 0, 0])).translate([0, t + 1, 0])));
  }
  return keep(body.subtract(keep(Manifold.union(cuts))));
}

// ---------- cable winder ----------
// Same frame as the hook: profile in XY (Y towards the board, plate on top at Yt), extruded along Z.
// A plate on the snaps with two arms hanging down; the spare cable is wound around both arms and
// rests in the pocket outside each arm, held by a ledge with a raised tip. The outer width is a whole
// number of cells, so other parts fit right next to it; the cable stays inside that footprint.
export function winderLayout(q) {
  const P = q.pitch, W = q.winderCells * P, ta = q.winderThick, m = q.winderPocket;
  const La = q.winderArm, Yt = La + HOOK_PLATE, Dz = q.winderDepth * P;
  const tw = Math.min(4, m / 3);
  const h = La - ta;                      // free height of the pocket (plate to ledge)
  const d = q.winderCable;
  const turns = Math.floor((m - tw) / d) * Math.floor(h / d); // each turn passes through both pockets
  const turnLen = 2 * (W - 2 * m) + 2 * Dz + Math.PI * d;
  const slots = slotXs(W, P, q.winderSlots);
  return { W, ta, m, La, Yt, Dz, tw, h, turns, turnLen, capacity: turns * turnLen, slots };
}

function buildWinder(k, q) {
  const { Manifold, CrossSection, keep, prismZ } = k;
  const L = winderLayout(q);
  const { W, ta, m, La, Yt, Dz, tw } = L;
  const rect = (x0, y0, x1, y1) => keep(keep(CrossSection.square([x1 - x0, y1 - y0])).translate([x0, y0]));
  const parts = [rect(0, La, W, Yt)];
  for (const mx of [false, true]) {
    const r = (x0, y0, x1, y1) => (mx ? rect(W - x1, y0, W - x0, y1) : rect(x0, y0, x1, y1));
    parts.push(r(m, 0, m + ta, La + 1), r(0, 0, m + ta, ta));
    if (q.winderLip > 0) parts.push(r(0, 0, tw, ta + q.winderLip));
  }
  let prof = keep(CrossSection.union(parts));
  // fillets in the inner corners, then rounded outer corners
  prof = keep(keep(prof.offset(3, 'Round', 2, 48)).offset(-3, 'Round', 2, 48));
  prof = keep(keep(prof.offset(-1.5, 'Round', 2, 48)).offset(1.5, 'Round', 2, 48));
  const layers = [prismZ(prof, HOOK_CHAMFER, Dz - HOOK_CHAMFER)];
  for (let i = 0; i < 3; i++) {
    const inset = keep(prof.offset(-(HOOK_CHAMFER - (i + 0.5) * 0.2), 'Round', 2, 48));
    layers.push(prismZ(inset, i * 0.2, (i + 1) * 0.2), prismZ(inset, Dz - (i + 1) * 0.2, Dz - i * 0.2));
  }
  const body = keep(Manifold.union(layers));
  return keep(body.subtract(snapSlots(k, L.slots, Yt, Dz, Dz - q.pitch / 2))); // standard-length slots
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
