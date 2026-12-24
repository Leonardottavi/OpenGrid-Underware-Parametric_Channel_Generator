// Parameters: defaults, limits (clampParams) and the small layout helpers shared by the shapes.
import { wallCells, wallJoints } from './channels.js'; // (cycle: used at call time only)

export const BASE_HEIGHT = 18.6; // wall height of the original Underware channels
export const SHAPES = ['straight', 'ramp', 'reducer', 'L', 'T', 'X', 'S', 'Y', 'hub', 'bridge', 'hook', 'holder', 'winder'];

export const DEFAULTS = Object.freeze({
  shape: 'straight',     // see SHAPES
  widthUnits: 1,         // width in openGrid cells (28 mm each); reducer: of the wide end, at least 2
  lengthMode: 'units',   // 'units' | 'mm' (straight / ramp)
  lengthUnits: 2,        // length in openGrid cells (straight / ramp / reducer)
  lengthMm: 56,
  armA: 1,               // L/T/X/S/Y: arm before the corner/junction/offset (cells)
  armB: 1,               // L: arm after the curve · T/X: branch to the right
  armC: 1,               // T/X/S/Y: arm after the junction/offset
  armD: 1,               // X: branch to the left
  widthB: 0,             // T / X: width (cells) of the right branch, 0 = same as widthUnits (the start arm)
  widthC: 0,             // T / X: width of the end arm, 0 = same
  widthD: 0,             // X: width of the left branch, 0 = same
  shiftA: 0, shiftB: 0, shiftC: 0, shiftD: 0, // T / X: arm narrower than the junction, offset of its centre
                         // from the junction centre in half cells (− = X−/Y−), snapped so its walls sit on the grid
  narrowUnits: 1,        // reducer: width of the narrow end (cells), less than widthUnits
  narrowPlace: 0,        // reducer: free cells to the left of the narrow end, 0 = both left edges in line
  radius: 1,             // L: 0 = sharp corner, 1..6 = curve radius in cells (the panel offers up to 4)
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
  exitsJ: '',            // curve, T, X, S, Y: side exits per wall joint (see wallJoints), '1' = exit ('*' = all)
  opensJ: '',            // T, X, S, Y: whole-cell side openings per wall cell (see wallCells), '1' = open ('*' = all)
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
  holderWidth: 90,       // holder: width of the held object (mm), with holderWidthMode = 'mm'
  holderWidthMode: 'mm', // holder: width from the object ('mm') or as whole openGrid 'cells' (outer width)
  holderWidthCells: 4,   // holder: outer width in cells (× pitch) with holderWidthMode = 'cells'
  holderHeight: 40,      // holder: thickness of the held object (mm)
  holderClear: 0.8,      // holder: clearance around the object (mm)
  holderWall: 3,         // holder: wall / floor thickness (mm)
  holderDepth: 1,        // holder: depth along the snap (cells)
  holderDepthMode: 'cells', // holder: depth in 'cells' (holderDepth) or free 'mm' (holderDepthMm)
  holderDepthMm: 28,     // holder: free depth (mm)
  holderMount: 0,        // holder: snap slots (0 = as many as fit), the most central ones; used when holderSlots is empty
  holderSlots: '',       // holder: snap rails, one digit per column = snaps on that rail from the open end (0 = unused; '' = from holderMount)
  holderWindow: true,    // holder: floor opened up to the far end (lighter, ventilated, printable without supports)
  holderWindowW: 0,      // holder: width of the floor opening (mm), 0 = automatic (HOLDER_RIM on each side)
  holderWindowL: 0,      // holder: length of the floor opening from its open end (mm), 0 = as long as possible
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
  winderSlots: '',       // winder: snap rails, one digit per column like holderSlots ('' = all, one snap each)
  slotPos: 'top',        // hook: where the snap stops along the depth: 'bottom' | 'center' | 'top' | 'mm'
  slotPosMm: 14,         // hook: snap centre from the bottom (z = 0) when slotPos = 'mm'
  pitch: 28,             // openGrid pitch – do not change for openGrid
  edgeGap: 0.8,          // clearance between neighbouring parts on the grid
});

// Fixed interface dimensions taken from the original models (mm).
export const CH = 4;            // outer bottom chamfer
export const LATCH_HALF = 7.5;  // half length of a latch along the wall
export const LATCH_TOP = 3.4;   // latch height above the wall top
export const EXIT_HALF = 6.5;   // half width of a side exit
export const REDUCER_LAND = 7;  // the wide end goes on straight this far into the cell of the slant. Inner faces bend up to 6.2 mm earlier
export const SQ2 = Math.SQRT2;
export const D2R = Math.PI / 180;
// hook snap slot (dovetail), measured on the original hooks
export const HOOK_PLATE = 7.4;  // plate thickness above the inner cavity
export const SLOT_DEPTH = 4.15, SLOT_WB = 10.15, SLOT_WT = 7.65, SLOT_B = 1.212, SLOT_T = 0.438;
export const HOOK_CHAMFER = 0.6;
// holder: stop lip height, floor window margins
export const HOLDER_RIM = 10, HOLDER_RIM_Z = 6;
// floor opening width: at least HOLDER_WIN_MIN, leaving at least HOLDER_RIM_MIN of floor on each side
export const HOLDER_WIN_MIN = 10, HOLDER_RIM_MIN = 3;
// bridge: clearance under the crossed channel
export const BRIDGE_CLEAR = 0.2;
// hub: corner posts
export const HUB_LATCH_HALF = 5, HUB_LATCH_DIST = 5;
// arcs overlap their neighbours by this angle (deg)
export const ARC_EPS = 0.02;

const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));
const num = (v, lo, hi, d) => { const n = +v; return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
// a direct caller may give a switch as text, and the text 'false' would count as true (links arrive as booleans: fromHash)
const flag = (v) => (typeof v === 'string' ? !['', '0', 'false'].includes(v) : !!v);
const pick = (v, list) => (list.includes(v) ? v : list[0]);
export const linear = (s) => s === 'straight' || s === 'ramp';
export const pathShape = (s) => s === 'S' || s === 'Y';

// y range of the single run of a straight/ramp part
export function straightRange(q) {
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

/** Width (cells) of an arm of a T / X: 'A' (start, = widthUnits), 'B' (right), 'C' (end), 'D' (left). */
export function armWidth(q, arm) { return arm === 'A' ? q.widthUnits : (q[`width${arm}`] || q.widthUnits); }
/** T / X: free room (cells) of an arm inside the junction, across the arm (0 = as wide as the junction). */
export function armRoom(q, arm) {
  const w = (a) => (q.shape === 'X' || a !== 'D' ? armWidth(q, a) : 0);
  return (arm === 'A' || arm === 'C' ? Math.max(w('A'), w('C')) : Math.max(w('B'), w('D'))) - armWidth(q, arm);
}
/** Snaps an arm offset (half cells) into the junction so the arm's walls sit on grid lines. */
export function snapShift(s, d) {
  s = Math.max(-d, Math.min(d, Math.round(+s || 0)));
  if ((s + d) % 2) s = s - 1 >= -d ? s - 1 : s + 1;
  return s;
}
/** Both widths and the place of a reducer when one width (`key`: 'widthUnits' or 'narrowUnits') becomes v. The other one
 *  follows, one cell away, when the pair would be impossible, and a narrow end at the right edge stays there. */
export function reducerPatch(q, key, v) {
  const isWide = key === 'widthUnits', given = isWide ? int(v, 2, 6) : int(v, 1, 5);
  const widthUnits = isWide ? given : Math.max(q.widthUnits, given + 1), narrowUnits = isWide ? Math.min(q.narrowUnits, given - 1) : given;
  const right = widthUnits - narrowUnits, wasRight = q.narrowPlace === q.widthUnits - q.narrowUnits; // that is never 0
  return { widthUnits, narrowUnits, narrowPlace: wasRight ? right : Math.min(q.narrowPlace, right) };
}
/** Number of cells that can get a whole-cell side opening (straight with cell length, curve arms). */
export function openCells(p) {
  const q = p.__clamped ? p : clampParams(p);
  if (q.shape === 'L') return q.armA + q.armB; // curve / corner: cells of arm A, then of arm B
  if (q.shape !== 'straight' || q.lengthMode !== 'units') return 0;
  return q.lengthUnits - (q.cornerEnd !== 'none' ? 1 : 0);
}

function normBits(s, n) {
  if (s === '*') return '1'.repeat(n);
  s = String(s ?? '').replace(/[^01]/g, '');
  return (s + '0'.repeat(n)).slice(0, n);
}

// S / Y: geometry of the offset part (centre line)
export function offsetGeom(q) {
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

  // no control sets these two, but a link can: extreme values would stop or freeze the page
  q.pitch = num(q.pitch, 20, 50, DEFAULTS.pitch);
  q.edgeGap = num(q.edgeGap, 0, 5, DEFAULTS.edgeGap);
  q.shape = pick(q.shape, SHAPES);
  for (const k of ['latches', 'capStart', 'capEnd']) q[k] = flag(q[k]);
  q.widthUnits = int(q.widthUnits, 1, 12);
  if (q.shape === 'hub') q.widthUnits = int(q.widthUnits, 1, 3);
  q.lengthMode = pick(q.lengthMode, ['units', 'mm']);
  q.lengthUnits = int(q.lengthUnits, 1, 20);
  q.lengthMm = num(q.lengthMm, 10, 560, 56);
  if (q.shape === 'reducer') { // in this order: the wide end counts first
    q.widthUnits = int(q.widthUnits, 2, 6);
    q.narrowUnits = int(q.narrowUnits, 1, q.widthUnits - 1);
    const right = q.widthUnits - q.narrowUnits; // the place at the right edge
    q.narrowPlace = int(q.narrowPlace, 0, right);
    // with a slant on both sides only the cells before it have straight walls, for the latches
    q.lengthUnits = int(q.lengthUnits, q.narrowPlace > 0 && q.narrowPlace < right ? 2 : 1, 8);
  } else {
    q.narrowUnits = DEFAULTS.narrowUnits; q.narrowPlace = DEFAULTS.narrowPlace;
  }
  const armMin = q.shape === 'L' && q.radius > 0 ? 1 : 0;
  q.radius = int(q.radius, 0, 6);
  q.armA = int(q.armA, armMin, 12);
  q.armB = int(q.armB, armMin, 12);
  q.armC = int(q.armC, 0, 12);
  q.armD = int(q.armD, 0, 12);
  for (const k of ['widthB', 'widthC', 'widthD']) q[k] = +q[k] > 0 ? int(q[k], 1, 6) : 0;
  for (const a of ['A', 'B', 'C', 'D']) {
    const k = `shift${a}`;
    q[k] = (q.shape === 'T' || q.shape === 'X') && (q.shape === 'X' || a !== 'D') ? snapShift(q[k], armRoom(q, a)) : 0;
  }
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
  q.holderWidthMode = pick(q.holderWidthMode, ['mm', 'cells']);
  q.holderWidthCells = int(q.holderWidthCells, 1, HOLDER_MAX_CELLS);
  q.holderDepth = int(q.holderDepth, 1, HOLDER_MAX_CELLS);
  q.holderDepthMode = pick(q.holderDepthMode, ['cells', 'mm']);
  q.holderDepthMm = num(q.holderDepthMm, 28, HOLDER_MAX_LEN, 28);
  q.holderMount = int(q.holderMount, 0, holderMaxSlots(q));
  q.holderSlots = holderSlotMask(q);
  q.holderWindow = q.holderWindow === true || q.holderWindow === 'true';
  q.holderWindowW = +q.holderWindowW > 0 ? num(q.holderWindowW, HOLDER_WIN_MIN, holderWindowMax(q), 0) : 0;
  // legacy boolean (true = lip at the far end)
  if (q.holderStop === true || q.holderStop === 'true') q.holderStop = 'end';
  if (q.holderStop === false || q.holderStop === 'false') q.holderStop = 'none';
  q.holderStop = pick(q.holderStop, ['none', 'start', 'end', 'both']);
  q.holderStopFrom = pick(q.holderStopFrom, ['floor', 'top']);
  q.holderStopHeight = num(q.holderStopHeight, 1, q.holderHeight + q.holderClear, 8);
  q.holderStopThick = num(q.holderStopThick, 1, Math.min(10, holderDz(q) / 2 - 1), 3);
  q.holderWindowL = +q.holderWindowL > 0 ? num(q.holderWindowL, Math.min(HOLDER_WIN_MIN, holderWindowSpan(q).max), holderWindowSpan(q).max, 0) : 0;
  q.winderCells = int(q.winderCells, 2, 8);
  q.winderArm = num(q.winderArm, 15, 80, 45);
  q.winderThick = num(q.winderThick, 4, 12, 6);
  // the two arms keep at least 10 mm between them
  q.winderPocket = num(q.winderPocket, 8, Math.max(8, (q.winderCells * q.pitch - 10) / 2 - q.winderThick), 18);
  q.winderLip = num(q.winderLip, 0, 10, 3);
  q.winderDepth = int(q.winderDepth, 1, 3);
  q.winderCable = num(q.winderCable, 2, 15, 7);
  q.winderSlots = winderRailMask(q);
  q.slotPos = pick(q.slotPos, ['top', 'center', 'bottom', 'mm']);
  q.slotPosMm = num(q.slotPosMm, 0, 1000, 14);
  if (q.shape === 'hook' || q.shape === 'holder' || q.shape === 'winder') {
    const [lo, hi] = slotZRange(q);
    q.slotPosMm = Math.min(hi, Math.max(lo, q.slotPosMm));
  }

  q.__clamped = true;
  const n = exitJoints(q).length;
  q.exitsL = normBits(q.exitsL, n);
  q.exitsR = normBits(q.exitsR, n);
  const nc = openCells(q);
  q.opensL = normBits(q.opensL, nc);
  q.opensR = normBits(q.opensR, nc);
  q.exitsJ = normBits(q.exitsJ, wallJoints(q).length);
  q.opensJ = normBits(q.opensJ, wallCells(q).length);
  return q;
}

// holder: outer width and the number of snap slots that fit on its top plate
// holder depth along the snap (mm)
// depth along the snap (mm) of the accessories
export function partDz(q) {
  if (q.shape === 'holder') return holderDz(q);
  return (q.shape === 'winder' ? q.winderDepth : q.hookDepth) * q.pitch;
}
// snap centre limits along the depth: the round stop keeps at least 2 mm of wall at the closed end
export const SLOT_END_MIN = +(SLOT_WB + 2).toFixed(2);
export function slotZRange(q) {
  const Dz = partDz(q);
  return Dz >= 2 * SLOT_END_MIN ? [SLOT_END_MIN, +(Dz - SLOT_END_MIN).toFixed(2)] : [Dz / 2, Dz / 2];
}
/** Where the snap slots stop (zc, snap centre) and which end they open to (+1 far end, -1 z = 0).
 *  The slot is always the standard length from the stop to the open end when the stop sits at
 *  half a cell from that end; in the middle it opens towards the nearest end. */
export function slotZ(q) {
  const Dz = partDz(q), P = q.pitch;
  if (q.slotPos === 'bottom') return { zc: Math.min(P / 2, Dz / 2), open: -1 };
  if (q.slotPos === 'center') return { zc: Dz / 2, open: 1 };
  if (q.slotPos === 'mm') {
    const [lo, hi] = slotZRange(q), zc = Math.min(hi, Math.max(lo, q.slotPosMm));
    return { zc, open: zc < Dz / 2 - 1e-9 ? -1 : 1 };
  }
  return { zc: Math.max(Dz - P / 2, Dz / 2), open: 1 };
}
// ---------- snap rails of holders and winders ----------
// Columns: the slot positions across the plate (centred, one pitch apart). Each chosen column is one continuous
// rail from the open far end (top as printed) down to a round stop: all its snaps slide in from that end.
// Snap rows sit half a cell from the open end, then one per cell, while the stop keeps 2 mm of wall; both
// follow the openGrid pitch, so every snap of the rail sits on a snap of the board.
export function snapCols(q) {
  return q.shape === 'holder' ? holderMaxSlots(q) : maxSlots(q.winderCells * q.pitch, q.pitch);
}
export function snapRowZs(q) {
  const Dz = partDz(q), P = q.pitch, z0 = Math.max(Dz - P / 2, Dz / 2);
  const n = Math.max(1, Math.floor((z0 - SLOT_END_MIN) / P + 1e-9) + 1);
  return Array.from({ length: n }, (_, j) => +(z0 - j * P).toFixed(4));
}
/** Rail mask: one digit per column = snaps on that rail (0 = unused), at most the rows that fit; with no rail
 *  left, the `mount` most central columns get one snap each (0 = all). */
export function railMask(s, mount, m, n) {
  const d = Array.from({ length: m }, (_, i) => Math.min(n, +(/[0-9]/.test(String(s ?? '')[i]) ? String(s)[i] : 0)));
  if (d.some((v) => v > 0)) return d.join('');
  return slotMask('', mount, m);
}
// (rows counted for that shape, so the choice survives switching parts)
export function winderRailMask(q) { const w = { ...q, shape: 'winder' }; return railMask(q.winderSlots, 0, snapCols(w), snapRowZs(w).length); }
/** Rails of a holder / winder plate of width W: { i, x, n (snaps), zc (stop = centre of the innermost snap) }. */
export function snapRails(q, W) {
  const mask = q.shape === 'holder' ? holderSlotMask(q) : winderRailMask(q), m = mask.length, zs = snapRowZs(q), out = [];
  for (let i = 0; i < m; i++) if (+mask[i] > 0) out.push({ i, x: W / 2 + (i - (m - 1) / 2) * q.pitch, n: +mask[i], zc: zs[+mask[i] - 1] });
  return out;
}
export const HOLDER_MAX_CELLS = 9, HOLDER_MAX_LEN = 256; // up to a 256 mm print bed
export function holderDz(q) { return q.holderDepthMode === 'mm' ? q.holderDepthMm : q.holderDepth * q.pitch; }
/** Inner width of the holder: object width + clearance, or what is left inside whole cells. */
export function holderWi(q) {
  return q.holderWidthMode === 'cells' ? q.holderWidthCells * q.pitch - 2 * q.holderWall : q.holderWidth + 2 * q.holderClear;
}
/** Floor opening width: holderWindowW, or automatic (HOLDER_RIM on each side). */
export function holderWindowW(q) { return q.holderWindowW > 0 ? q.holderWindowW : holderWi(q) - 2 * HOLDER_RIM; }
/** Floor opening along the depth: it ends at `end` (the open top end, or below a floor lip there) and
 *  can start as low as `start` (bottom rim or a floor lip at the start); max = longest opening. */
export function holderWindowSpan(q) {
  const Dz = holderDz(q), fl = q.holderStopFrom === 'floor', th = q.holderStopThick;
  const s0 = q.holderStop === 'start' || q.holderStop === 'both', s1 = q.holderStop === 'end' || q.holderStop === 'both';
  const start = Math.max(HOLDER_RIM_Z, fl && s0 ? th : 0), end = fl && s1 ? Dz - Math.max(HOLDER_RIM_Z, th) : Dz;
  return { start, end, endLip: fl && s1, max: +Math.max(0, end - start).toFixed(2) };
}
/** Floor opening length: holderWindowL, or as long as possible. */
export function holderWindowL(q) { const s = holderWindowSpan(q); return q.holderWindowL > 0 ? Math.min(q.holderWindowL, s.max) : s.max; }
export function holderWindowMax(q) { return +(holderWi(q) - 2 * HOLDER_RIM_MIN).toFixed(2); }
function holderOuter(q) { return holderWi(q) + 2 * q.holderWall; }
/** Effective rail mask of a holder: one digit per position of the full set (centred, pitch apart) = snaps on
 *  that rail. An explicit holderSlots with at least one rail wins; otherwise holderMount picks the most central ones. */
export function holderSlotMask(q) { return railMask(q.holderSlots, q.holderMount, holderMaxSlots(q), snapRowZs({ ...q, shape: 'holder' }).length); }
export function holderMaxSlots(q) { return maxSlots(holderOuter(q), q.pitch); }
// snap slots that fit on a plate of width W (centred, pitch apart)
export function maxSlots(W, pitch) { return Math.max(1, Math.floor((W - 2 * SLOT_WB - 2) / pitch) + 1); }
// slot mask with at least one slot: explicit bits win, otherwise the `mount` most central ones (0 = all)
export function slotMask(bits, mount, m) {
  const s = normBits(bits, m);
  if (s.includes('1')) return s;
  const n = Math.min(m, mount || m), i0 = Math.floor((m - n) / 2);
  return Array.from({ length: m }, (_, i) => (i >= i0 && i < i0 + n ? '1' : '0')).join('');
}
// x of the used slots on a plate of width W
export function slotXs(W, pitch, mask) {
  const m = mask.length, xs = [];
  for (let i = 0; i < m; i++) if (mask[i] === '1') xs.push(W / 2 + (i - (m - 1) / 2) * pitch);
  return xs;
}

// width of the cable cavity on one side of a hook
export function hookSpan(q) {
  const W = q.hookCells * q.pitch, t = q.hookWall;
  return q.hookSides === 'double' ? W / 2 - t / 2 - t : W - 2 * t;
}
