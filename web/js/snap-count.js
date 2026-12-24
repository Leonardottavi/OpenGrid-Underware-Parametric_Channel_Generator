// How many places for snaps a part has, from its parameters alone. It is asked for every row at each step of a slider,
// so no solid is built.
import { channelLayout, clampParams, hookLayout, reducerWalls, snapPlan, wallCells } from '../geometry.js';

const LATCH_HALF = 7.5;                 // mm along the wall: LATCH_HALF of the geometry, which does not export it
const ALONG = [-7, -3.5, 0, 3.5, 7];    // mm: where a latch is looked at, from its middle
const RAD = Math.PI / 180, TINY = 1e-6;

/** Places for snaps of one part: { accessories, channels }. Of a channel these are the cells with at least one latch. */
export function snapsOf(params) {
  const q = clampParams(params);
  if (q.shape === 'hook') return { accessories: hookLayout(q).slots.length, channels: 0 };
  if (q.shape === 'holder' || q.shape === 'winder') return { accessories: snapPlan(q).lens.reduce((sum, n) => sum + n, 0), channels: 0 };
  return { accessories: 0, channels: q.latches ? channelCells(q) : 0 };
}

let known = new Map(); // parameters as text -> what snapsOf gives, for the rows of the last layout
/** The sums over the rows of a project layout, each times its number. A step of a slider leaves most rows as they were, and
 *  a large part takes about a millisecond, so only new ones are worked out. */
export function snapsNeeded({ rows }) {
  const sum = { accessories: 0, channels: 0 }, now = new Map();
  for (const { params, number } of rows) {
    const text = JSON.stringify(params), one = known.get(text) ?? snapsOf(params);
    now.set(text, one);
    sum.accessories += number * one.accessories;
    sum.channels += number * one.channels;
  }
  known = now;
  return sum;
}

function channelCells(q) {
  const wide = q.widthUnits > 1;
  if (q.shape === 'hub') return wide ? 4 : 1; // a latch at each corner
  if (q.shape === 'bridge') return (wide ? 2 : 1) * (q.bridgeHalf ? 1 : 2); // latches on both walls, at the ends only
  // each long wall has its own cells, with a latch where it is straight
  if (q.shape === 'reducer') return reducerWalls(q).reduce((sum, { x0, x1 }) => sum + q.lengthUnits - (x0 === x1 ? 0 : 1), 0);
  return cellsWithLatch(q).size;
}

// ---------------- latches of the straight runs ----------------
// The geometry (buildChannelPart) puts a latch in the middle of each cell along both walls of a run and on each cell of
// a closed end, then takes away those over a hollow and those of opened cells. Here the same is done on the plan.
// latch: { x, y, out: [dx, dy] } in the frame of its run: the middle on the outer face of the wall, and the way out.

/** The cells, as text, that have a latch on the finished part. Two latches that face each other can share one. */
function cellsWithLatch(q) {
  const { runs, arcs, caps } = channelLayout(q), cells = new Set();
  const isHollow = hollowOf(q, runs, arcs, caps), isOpened = openedOf(q), offLine = startOffLine(q);
  runs.forEach((run, index) => {
    if (run.noLatch) return;
    for (const { x, y, out: [dx, dy] } of [...wallLatches(q, run, index), ...capLatches(q, run)]) {
      const inWall = (along) => toWorld(run, x - dx * (q.wallThickness / 2) + dy * along, y - dy * (q.wallThickness / 2) + dx * along);
      if (ALONG.every((along) => isHollow(inWall(along))) || isOpened(toWorld(run, x, y))) continue;
      const [cx, cy] = toWorld(run, x - dx, y - dy); // 1 mm inside the wall
      cells.add(`${Math.floor(cx / q.pitch + offLine)},${Math.floor(cy / q.pitch)}`);
    }
  });
  return cells;
}
/** x = 0 is the middle of the start: half a cell off the lines of the board when that is an odd number of cells wide. */
const startOffLine = (q) => ((['T', 'X'].includes(q.shape) ? Math.max(q.widthUnits, q.widthC) : q.widthUnits) % 2) / 2;

const halfWidth = (q, run) => ((run.w || q.widthUnits) * q.pitch) / 2 - q.edgeGap;

function wallLatches(q, run, index) {
  const low = run.ly0 ?? run.y0, high = run.ly1 ?? run.y1, found = [];
  for (let k = Math.floor((low - run.grid) / q.pitch); ; k++) {
    const y = run.grid + (k + 0.5) * q.pitch;
    if (y + LATCH_HALF > high + TINY) return found;
    if (y - LATCH_HALF < low - TINY) continue;
    for (const [side, bits] of [[-1, q.opensL], [1, q.opensR]]) {
      if (bits[openCell(q, index, k)] !== '1') found.push({ x: side * halfWidth(q, run), y, out: [side, 0] });
    }
  }
}
/** The place in opensL and opensR of cell k of a run. An L counts the cells of arm A, then those of arm B, and the cells
 *  of a run that lie in its corner are none of them. */
function openCell(q, index, k) {
  if (q.shape !== 'L') return k;
  if (index === 0) return k < q.armA ? k : -1;
  return k < 0 ? -1 : q.armA + k;
}
function capLatches(q, run) {
  if (run.noCapLatch) return [];
  const width = run.w || q.widthUnits;
  return Array.from({ length: width }, (_, j) => (j + 0.5 - width / 2) * q.pitch).flatMap((x) => [
    ...(run.capStart ? [{ x, y: run.y0, out: [0, -1] }] : []),
    ...(run.capEnd ? [{ x, y: run.y1, out: [0, 1] }] : []),
  ]);
}

/** Is a latch at this point over a cell opened by opensJ? Two runs can share a wall, so the place says it. */
function openedOf(q) {
  const opened = q.opensJ.includes('1') ? wallCells(q).filter((_, i) => q.opensJ[i] === '1') : [];
  return ([x, y]) => opened.some((cell) => Math.hypot(cell.x - x, cell.yw - y) < 0.5);
}

/** Is a point in the hollow of the channel? */
function hollowOf(q, runs, arcs, caps) {
  const wall = q.wallThickness, inner = halfWidth(q, {}) - wall;
  const inRun = (run, p) => {
    const [x, y] = toLocal(run, p);
    return Math.abs(x) < halfWidth(q, run) - wall
      && y > (run.capStart ? run.y0 + wall : run.y0 - run.ext0) && y < (run.capEnd ? run.y1 - wall : run.y1 + run.ext1)
      && (run.cuts ?? []).every(({ n, d }) => n[0] * p[0] + n[1] * p[1] >= d);
  };
  const inArc = ({ cx, cy, R, startDeg, sweepDeg }, [x, y]) => {
    const turn = (Math.atan2(y - cy, x - cx) / RAD - startDeg) % 360;
    return (turn + 360) % 360 <= sweepDeg && Math.abs(Math.hypot(x - cx, y - cy) - R) < inner;
  };
  const inCap = (cap, p) => { const [x, y] = toLocal(cap, p); return Math.abs(x) < inner && y > cap.y0 && y < cap.y1; };
  return (p) => runs.some((run) => inRun(run, p)) || arcs.some((arc) => inArc(arc, p)) || caps.some((cap) => inCap(cap, p));
}

// ---------------- frames ----------------
function toWorld({ rot, tx, ty }, x, y) {
  const c = Math.cos(rot * RAD), s = Math.sin(rot * RAD);
  return [tx + x * c - y * s, ty + x * s + y * c];
}
function toLocal({ rot, tx, ty }, [px, py]) {
  const c = Math.cos(rot * RAD), s = Math.sin(rot * RAD), dx = px - tx, dy = py - ty;
  return [dx * c + dy * s, dy * c - dx * s];
}
