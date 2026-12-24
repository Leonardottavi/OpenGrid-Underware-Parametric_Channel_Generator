// One part by itself, from its parameters: where it lies, its cells, its open ends and the places on its walls.
// The part's own cells count from its anchor, cell (0, 0): it has the lowest X and Y of the start opening, or lies under
// one snap of an accessory. At turn 0 the part's Y runs down the plan and its Z into the board.
import {
  DEFAULTS, armWidth, channelLayout, clampParams, exitJoints, hookLayout, openCells, partDz, slotZ, snapPlan, wallCells, wallJoints,
} from '../../geometry.js';
import { PITCH, byNumber, cellOf, cellsIn, faceOf, keyOf, turned } from './grid.js';

const BOARD_FACE = 3.4;   // mm over the wall top: LATCH_TOP of the geometry, which does not export it
const EDGE = 0.1;         // mm: a part that reaches less into a cell does not lie in it
const ARC_STEP = 5;       // degrees
const RAD = Math.PI / 180;
const KEYS = Object.keys(DEFAULTS);

const isAccessory = (shape) => shape === 'hook' || shape === 'holder' || shape === 'winder';
export const isChannel = (shape) => !isAccessory(shape);
/** Cells across the start arm: for a T or X those of the block. */
const acrossStart = (q) => (q.shape === 'T' || q.shape === 'X' ? Math.max(q.widthUnits, armWidth(q, 'C')) : q.widthUnits);

// ---------------- parameters ----------------
/** Only what says more than a default, as in a stored part. */
export function compact(values) {
  const params = { shape: values.shape };
  for (const key of KEYS) {
    const v = values[key];
    if (v === undefined || v === DEFAULTS[key] || (/^(exits|opens)/.test(key) && !v.includes('1'))) continue;
    params[key] = v;
  }
  return params;
}

// ---------------- the cable under a crossing ----------------
export const LEAST_PASSAGE = 5; // mm, the depth of the lowest channel there is
/** The bridge goes down at 45 degrees and is narrowest at the lower edge of the first channel over it. 32.8 mm are a
 *  cell, the gap between two parts and the chamfer of that edge. */
const underEdge = (wallHeight, crossHeight) => (wallHeight - crossHeight + 32.8) / Math.SQRT2;
/** The thickest round cable that can lie on the floor of a bridge, mm. */
export const passageOf = (wallHeight, crossHeight, floor) => Math.min(wallHeight, underEdge(wallHeight, crossHeight)) - floor;
/** The thickest floor over which the least passage is left. */
export const thickestFloor = (wallHeight, crossHeight) => Math.floor((underEdge(wallHeight, crossHeight) - LEAST_PASSAGE) * 100 + 1e-6) / 100;
/** The passage as it is shown: whole mm, or null when the crossing takes nothing away. */
export function shownPassage(wallHeight, crossHeight, floor) {
  const passage = passageOf(wallHeight, crossHeight, floor);
  return passage < wallHeight - floor - 1e-9 ? Math.floor(passage + 1e-9) : null;
}

// ---------------- where a part lies ----------------
/** The plate of an accessory: the snap place over the anchor (lowest column, highest row), its size and its face. */
function plateOf(q) {
  if (q.shape === 'hook') {
    const { W, Yt, slots } = hookLayout(q);
    return { x: slots.at(-1), z: slotZ(q).zc, face: Yt, width: W, depth: partDz(q) };
  }
  const { W, Yt, xs, zs, Dz } = snapPlan(q);
  return { x: xs.at(-1), z: zs[0], face: Yt, width: W, depth: Dz };
}
/** From the part's own frame to that of its anchor, as rows of a matrix: the middle of the cell is 0, 0. */
function frameOf(q) {
  if (isAccessory(q.shape)) { // these show their back to the plan: profile X runs to the left, own Z down
    const { x, z, face } = plateOf(q);
    return [[-1, 0, 0, x], [0, 0, 1, -z], [0, 1, 0, -face]];
  }
  const deep = -Math.max(q.H0, q.H1) - BOARD_FACE, side = ((acrossStart(q) - 1) * PITCH) / 2;
  return [[1, 0, 0, side], [0, 1, 0, q.shape === 'hub' ? side : -PITCH / 2], [0, 0, 1, deep]];
}
/** The same matrix after two quarter turns of the solid about the middle of a straight. */
function reversedFrame([x, y, z], q) {
  const length = q.lengthMode === 'mm' ? q.lengthMm : q.lengthUnits * PITCH;
  return [[-1, 0, 0, x[3]], [0, -1, 0, y[3] + length], z];
}
/** 16 numbers by columns, as Manifold and three.js take them, from the solid of `params` to its place on the board:
 *  column c is X from 28 c to 28 c + 28, the same for rows and Y, and the face of the board is Z = 0. `params` can
 *  also be those of the row of the part, which can be its reverse. */
export function placement(part, params = part.params) {
  const q = clampParams(params);
  let frame = frameOf(q);
  if (params !== part.params && formOf(clampParams(part.params), q) === 'reverse') frame = reversedFrame(frame, q);
  const [x, y, z] = frame, columns = [];
  for (let k = 0; k < 4; k++) {
    const [px, py] = turned([x[k], y[k]], part.turn), move = k === 3 ? PITCH : 0;
    columns.push(px + (part.cell[0] + 0.5) * move, py + (part.cell[1] + 0.5) * move, z[k], k === 3 ? 1 : 0);
  }
  return columns.map((v) => v + 0); // + 0: no -0
}

// ---------------- equal parts ----------------
const textOf = (q) => JSON.stringify(KEYS.map((key) => q[key]));
const hasReverse = (q) => q.shape === 'straight' && q.cornerEnd === 'none';
const backwards = (text) => [...text].reverse().join('');
const reverseOf = (q) => ({
  ...q, capStart: q.capEnd, capEnd: q.capStart, exitsL: backwards(q.exitsR), exitsR: backwards(q.exitsL), opensL: backwards(q.opensR), opensR: backwards(q.opensL),
});
/** How a part is equal to the part `q`, both with limited parameters: 'same', 'reverse', or null when it is another solid. */
export function formOf(own, q) {
  if (textOf(own) === textOf(q)) return 'same';
  return hasReverse(own) && textOf(reverseOf(own)) === textOf(q) ? 'reverse' : null;
}
/** Parts with the same text are the same solid. A straight is also its reverse, turned by 180 degrees. */
function sameSolid(q) {
  const text = textOf(q);
  if (!hasReverse(q)) return text;
  const other = textOf(reverseOf(q));
  return other < text ? other : text;
}

// ---------------- places on the walls ----------------
const half = (mm) => Math.round(mm / (PITCH / 2)) + 0;
/** The place of a wall centre { x, yw, rot, s }: s is the side of a run that is turned by `rot`. */
function placeOf({ x, yw, rot, s }) {
  const dx = Math.round(s * Math.cos(rot * RAD)), dy = Math.round(s * Math.sin(rot * RAD));
  return [half(x), half(yw), dx ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0];
}
/** The cells of an L that can be opened: those of arm A, then those of arm B, on both walls. */
function cornerOpenings(q) {
  const { runs } = channelLayout(q), out = q.widthUnits * PITCH / 2 - q.edgeGap, opens = [];
  for (let index = 0; index < openCells(q); index++) {
    const first = index < q.armA, run = first ? runs[0] : runs.at(-1), cell = first ? index : index - q.armA;
    const y = run.grid + (cell + 0.5) * PITCH, cos = Math.cos(run.rot * RAD), sin = Math.sin(run.rot * RAD);
    for (const [s, key] of [[-1, 'opensL'], [1, 'opensR']]) {
      opens.push({ key, index, place: placeOf({ x: run.tx + s * out * cos - y * sin, yw: run.ty + s * out * sin + y * cos, rot: run.rot, s }) });
    }
  }
  return opens;
}
// Exits and openings are worked out apart, because each takes a walk along all walls of the part.
const isLinear = (q) => q.shape === 'straight' || q.shape === 'ramp';
const onBothWalls = (q, left, right, index, y) => [{ key: left, index, place: [-q.widthUnits, y, 3] }, { key: right, index, place: [q.widthUnits, y, 1] }];
const listed = (key, walls) => walls.map((wall, index) => ({ key, index, place: placeOf(wall) }));
function exitPlaces(q) {
  if (isLinear(q)) return exitJoints(q).flatMap((y, i) => onBothWalls(q, 'exitsL', 'exitsR', i, half(y)));
  return listed('exitsJ', wallJoints(q));
}
function openPlaces(q) {
  if (isLinear(q)) return Array.from({ length: openCells(q) }, (_, i) => onBothWalls(q, 'opensL', 'opensR', i, 2 * i + 1)).flat();
  return q.shape === 'L' ? cornerOpenings(q) : listed('opensJ', wallCells(q));
}
/** Every exit and whole-cell opening that the geometry offers on a part: { exits, opens }, lists of { key, index, place }.
 *  `key` and `index` name the digit in the parameters; a place is [x, y, side], in half cells of the part's own frame. */
export function places(params) {
  const q = clampParams(params);
  return { exits: exitPlaces(q), opens: openPlaces(q) };
}
/** The digits for the places of an edit. A place that the part does not offer has no effect, nor has one of `without`. */
export function digitsFor(q, { exits = [], opens = [] }, without) {
  const digits = {}, note = (wanted, offered) => {
    for (const { key, index, place } of offered) (digits[key] ??= [])[index] = wanted.has(String(place)) ? '1' : '0';
  };
  if (exits.length) note(new Set(exits.map(String)), exitPlaces(q));
  const closed = new Set(without.map(String)), wanted = opens.map(String).filter((place) => !closed.has(place));
  if (wanted.length) note(new Set(wanted), openPlaces(q));
  return Object.fromEntries(Object.entries(digits).map(([key, list]) => [key, list.join('')]));
}
/** The cell on the board that a whole-cell opening opens. */
function openedCell(q, [x, y, side], part) {
  const column = (x + acrossStart(q) - (side === 1 ? 2 : side === 3 ? 0 : 1)) / 2, row = (y - (side === 2 ? 2 : side === 0 ? 0 : 1)) / 2;
  return onBoard([[column, row]], part)[0];
}
/** The places of the whole-cell openings in those cells of the board for which `isOver` holds. */
export const opensOver = (q, part, isOver) => openPlaces(q).map(({ place }) => place).filter((place) => isOver(openedCell(q, place, part)));
const facesOf = new WeakMap();
/** The cell sides on the board at which the wall of a part is open. Worked out when an open end asks, because few do. */
export function openedFaces(part) {
  if (!facesOf.has(part)) {
    const { q, turn } = part, isOpen = ({ key, index }) => q[key][index] === '1';
    const opened = ['opensL', 'opensR', 'opensJ'].some((key) => q[key].includes('1')) ? openPlaces(q).filter(isOpen) : [];
    facesOf.set(part, new Set(opened.map(({ place }) => faceOf(openedCell(q, place, part), (place[2] + turn) % 4))));
  }
  return facesOf.get(part);
}

// ---------------- cells and open ends ----------------
const range = (first, count) => [first, first + count - 1];
/** An open end on one side: `at` is its row (or column) and `across` its first and last column (or row). */
const endOn = (side, at, across, height, exact = true) => ({
  side, cells: side % 2 ? cellsIn([at, at], across) : cellsIn(across, [at, at]), height, exact,
});

function straightOutline(q) {
  const w = q.widthUnits, length = q.lengthMode === 'mm' ? q.lengthMm / PITCH : q.lengthUnits;
  const rows = Math.ceil(length - EDGE / PITCH), exact = Math.abs(length - Math.round(length)) < 1e-6, last = rows - 1, ends = [];
  if (!q.capStart) ends.push(endOn(0, 0, range(0, w), q.H0));
  if (q.cornerEnd === 'right') ends.push(endOn(1, w - 1, [last, last], q.H1));
  else if (q.cornerEnd === 'left') ends.push(endOn(3, 0, [last, last], q.H1));
  else if (!q.capEnd) ends.push(endOn(2, last, range(0, w), q.H1, exact));
  return { cells: cellsIn(range(0, w), range(0, rows)), ends };
}
function bridgeOutline(q) {
  const across = range(0, q.widthUnits), rows = q.bridgeCross + 2;
  return { cells: cellsIn(across, range(0, rows)), ends: [endOn(0, 0, across, q.H0), endOn(2, rows - 1, across, q.H0)] };
}
/** All cells, also those that the slant leaves half empty. */
function reducerOutline(q) {
  const across = range(0, q.widthUnits), last = q.lengthUnits - 1;
  return { cells: cellsIn(across, range(0, q.lengthUnits)), ends: [endOn(0, 0, across, q.H0), endOn(2, last, range(q.narrowPlace, q.narrowUnits), q.H0)] };
}
/** The round turn fills its whole block, like the sharp one. */
function cornerOutline(q) {
  const w = q.widthUnits, across = range(0, w), rows = range(q.armA, w);
  const ends = [endOn(0, 0, across, q.H0)];
  if (q.armB > 0) ends.push(endOn(1, w + q.armB - 1, rows, q.H0));
  return { cells: [...cellsIn(across, range(0, q.armA + w)), ...cellsIn(range(w, q.armB), rows)], ends };
}
function junctionOutline(q) {
  const width = (arm) => (arm === 'D' && q.shape === 'T' ? 0 : armWidth(q, arm));
  const columns = Math.max(width('A'), width('C')), rows = Math.max(width('B'), width('D')), end = q.armA + rows;
  const arm = (name, room, from) => range(from + (room - width(name) + q[`shift${name}`]) / 2, width(name));
  const a = arm('A', columns, 0), b = arm('B', rows, q.armA), c = arm('C', columns, 0);
  const cells = [
    ...cellsIn(range(0, columns), range(q.armA, rows)), ...cellsIn(a, range(0, q.armA)),
    ...cellsIn(range(columns, q.armB), b), ...cellsIn(c, range(end, q.armC)),
  ];
  const ends = [endOn(0, 0, a, q.H0), endOn(1, columns + q.armB - 1, b, q.H0), endOn(2, end + q.armC - 1, c, q.H0)];
  if (q.shape === 'X') {
    const d = arm('D', rows, q.armA);
    cells.push(...cellsIn(range(-q.armD, q.armD), d));
    ends.push(endOn(3, -q.armD, d, q.H0));
  }
  return { cells, ends };
}
function hubOutline(q) {
  const all = range(0, q.widthUnits), last = q.widthUnits - 1;
  return { cells: cellsIn(all, all), ends: [endOn(0, 0, all, q.H0), endOn(1, last, all, q.H0), endOn(2, last, all, q.H0), endOn(3, 0, all, q.H0)] };
}
function plateOutline(q) {
  const { x, z, width, depth } = plateOf(q);
  // from the middle of the anchor to the edges of the plate, in cells
  const spread = (from, to) => [Math.floor(from / PITCH + 0.5 + EDGE / PITCH), Math.ceil(to / PITCH + 0.5 - EDGE / PITCH) - 1];
  return { cells: cellsIn(spread(x - width, x), spread(-z, depth - z)), ends: [] };
}

/** The part of a convex outline on one side of a line: nx x + ny y >= d. */
function clip(points, nx, ny, d) {
  const kept = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], a = nx * p[0] + ny * p[1] - d, b = nx * q[0] + ny * q[1] - d;
    if (a >= 0) kept.push(p);
    if (a * b < 0) kept.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]);
  });
  return kept;
}
/** An S or Y as convex pieces: its straight runs with their cuts, and each few degrees of its arcs. */
function convexPieces(q) {
  const { runs, arcs } = channelLayout(q), out = q.widthUnits * PITCH / 2 - q.edgeGap, pieces = [];
  for (const run of runs) {
    const cos = Math.cos(run.rot * RAD), sin = Math.sin(run.rot * RAD);
    const piece = [[-out, run.y0], [out, run.y0], [out, run.y1], [-out, run.y1]].map(([x, y]) => [run.tx + x * cos - y * sin, run.ty + x * sin + y * cos]);
    pieces.push((run.cuts ?? []).reduce((points, { n, d }) => clip(points, n[0], n[1], d), piece));
  }
  for (const { cx, cy, R, startDeg, sweepDeg } of arcs) {
    const steps = Math.ceil(sweepDeg / ARC_STEP);
    const point = (r, i) => { const a = (startDeg + (sweepDeg * i) / steps) * RAD; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
    for (let i = 0; i < steps; i++) pieces.push([point(R - out, i), point(R + out, i), point(R + out, i + 1), point(R - out, i + 1)]);
  }
  return pieces;
}
/** The cells whose inside a convex piece enters. Exact, because points spread over a cell miss a corner that lies in it. */
function addCells(piece, x0, found) {
  const spread = (axis, from) => {
    const values = piece.map((p) => (p[axis] - from) / PITCH);
    return [Math.floor(Math.min(...values)), Math.floor(Math.max(...values))];
  };
  if (piece.length < 3) return;
  const [c0, c1] = spread(0, x0), [r0, r1] = spread(1, 0);
  for (let column = c0; column <= c1; column++) {
    const left = x0 + column * PITCH, strip = clip(clip(piece, 1, 0, left + EDGE), -1, 0, -(left + PITCH - EDGE));
    for (let row = r0; strip.length > 2 && row <= r1; row++) {
      const key = keyOf([column, row]), top = row * PITCH;
      if (!found.has(key) && clip(clip(strip, 0, 1, top + EDGE), 0, -1, -(top + PITCH - EDGE)).length > 2) found.add(key);
    }
  }
}
function branchOutline(q) {
  const found = new Set(), last = q.armA + q.transUnits + q.armC - 1, w = q.widthUnits, by = q.offsetUnits;
  for (const piece of convexPieces(q)) addCells(piece, (-w * PITCH) / 2, found);
  const ways = q.shape === 'S' ? [q.offsetDir === 'left' ? -by : by]
    : [...(q.yMain || q.yBranches !== 'both' ? [0] : []), ...(q.yBranches !== 'right' ? [-by] : []), ...(q.yBranches !== 'left' ? [by] : [])];
  return { cells: [...found].map(cellOf), ends: [endOn(0, 0, range(0, w), q.H0), ...ways.map((x) => endOn(2, last, range(x, w), q.H0))] };
}
const OUTLINES = {
  straight: straightOutline, ramp: straightOutline, bridge: bridgeOutline, reducer: reducerOutline, L: cornerOutline, T: junctionOutline,
  X: junctionOutline, hub: hubOutline, S: branchOutline, Y: branchOutline, hook: plateOutline, holder: plateOutline, winder: plateOutline,
};

/** What a layout asks about parts, each different one worked out once: that is most of the time of a heavy project.
 *  `fixed`: the parameters are of a part of a route, which the limits do not change. */
export function shapeBook() {
  const known = new Map();
  return (params, fixed) => {
    const text = JSON.stringify(params);
    let shape = known.get(text);
    if (!shape) {
      const q = fixed ? { ...DEFAULTS, ...params } : clampParams(params);
      if (fixed) q.H0 = q.H1 = q.wallHeight;
      shape = { q, ...OUTLINES[q.shape](q), solid: sameSolid(q) };
      known.set(text, shape);
    }
    return shape;
  };
}
/** Own cells of a part as keys on the board, in reading order. */
export function onBoard(cells, { cell, turn }) {
  return cells.map((own) => {
    const [x, y] = turned(own, turn);
    return keyOf([cell[0] + x, cell[1] + y]);
  }).sort(byNumber);
}
