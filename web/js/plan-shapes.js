// One part seen flat, as paths in its own frame in mm: X and Y of a channel, profile X and own Z of an accessory.
// A channel is drawn as the geometry makes it: the outer outline of all its runs and arcs, then the inside of all of them
// on top, so that a T, an X, a Y and every corner open up by themselves.
import {
  EXIT_HALF, cellOpenings, channelLayout, clampParams, exitJoints, hookLayout, openCells, partDz, reducerWalls, slotZ, snapPlan, snapRails, wallJoints,
} from '../geometry.js';

const RAD = Math.PI / 180;
const RAIL = 16;          // width of a snap rail
const POST = 2.3;         // the posts of a hub are this much thicker than its walls
const POINT = (p) => `${+p[0].toFixed(3)} ${+p[1].toFixed(3)}`;
// All outlines go round the same way: two that overlap would else cancel each other out.
const closed = (points) => `M${points.map(POINT).join('L')}Z`;
const lineTo = (a, b) => `M${POINT(a)}L${POINT(b)}`;
const box = (x0, y0, x1, y1) => closed([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);

/** The points of a convex outline that keep n·p >= d. */
function clip(points, { n, d }) {
  const over = (p) => n[0] * p[0] + n[1] * p[1] - d;
  return points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length], a = over(p), b = over(q), kept = a >= 0 ? [p] : [];
    return a * b < 0 ? [...kept, [p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]] : kept;
  });
}
/** From the frame of a run, where Y goes along it, to that of the part, and back. */
function fromRun({ rot, tx, ty }, [x, y]) {
  const cos = Math.cos(rot * RAD), sin = Math.sin(rot * RAD);
  return [tx + x * cos - y * sin, ty + x * sin + y * cos];
}
function toRun({ rot, tx, ty }, [x, y]) {
  const cos = Math.cos(rot * RAD), sin = Math.sin(rot * RAD);
  return [(x - tx) * cos + (y - ty) * sin, (y - ty) * cos - (x - tx) * sin];
}
/** A stretch of a run from y0 to y1, as wide as `half` on each side. */
function strip(run, half, y0, y1) {
  return (run.cuts ?? []).reduce(clip, [[-half, y0], [half, y0], [half, y1], [-half, y1]].map((p) => fromRun(run, p)));
}
/** The two long sides of a strip and its closed ends, as pairs of points: where there is a wall to be seen. */
function wallLines(run, points) {
  const along = [-Math.sin(run.rot * RAD), Math.cos(run.rot * RAD)];
  return points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length], dx = q[0] - p[0], dy = q[1] - p[1];
    const beside = Math.abs(dx * along[1] - dy * along[0]) < 1e-6;
    return beside || (i === 0 && run.capStart) || (i === 2 && run.capEnd) ? [[p, q]] : [];
  });
}
/** A part of a ring, from one angle on, in degrees. */
function sector(cx, cy, inner, outer, start, sweep) {
  const at = (r, deg) => POINT([cx + r * Math.cos(deg * RAD), cy + r * Math.sin(deg * RAD)]), end = start + sweep;
  const back = inner > 0 ? `L${at(inner, end)}A${inner} ${inner} 0 0 0 ${at(inner, start)}` : `L${POINT([cx, cy])}`;
  return `M${at(outer, start)}A${outer} ${outer} 0 0 1 ${at(outer, end)}${back}Z`;
}
function arcLine(cx, cy, r, start, sweep) {
  const at = (deg) => POINT([cx + r * Math.cos(deg * RAD), cy + r * Math.sin(deg * RAD)]);
  return r > 0 ? `M${at(start)}A${r} ${r} 0 0 1 ${at(start + sweep)}` : '';
}

// ---------------- exits and openings ----------------
const SIDES = [[-1, 'L'], [1, 'R']];
/** Where the walls of a channel are cut, as the geometry says: { exits, opens, corner }, lists of { rot, tx, ty, s, xo, xi,
 *  beside, from, to }. The first three are the frame of a run and `s` is its side; xo and xi are the two faces of the wall.
 *  The cut lies along the wall and goes `beside` mm out of it. Cells side by side are one cut, and the end wall of a closed
 *  end stays. `corner` is the open side of a corner end, which has no wall to cut. */
function cutsOf(q, runs) {
  const xo = (q.widthUnits * q.pitch) / 2 - q.edgeGap, xi = xo - q.wallThickness, isOn = (digits) => (_, i) => digits[i] === '1';
  const joints = SIDES.flatMap(([s, key]) => exitJoints(q).filter(isOn(q[`exits${key}`])).map((y) => ({ ...runs[0], s, xo, xi, y })));
  const cells = [];
  for (const [s, key] of SIDES) for (let i = 0; i < openCells(q); i++) {
    if (q[`opens${key}`][i] !== '1') continue;
    const isArmB = q.shape === 'L' && i >= q.armA, run = isArmB ? runs.at(-1) : runs[0];
    const yA = run.grid + (isArmB ? i - q.armA : i) * q.pitch, yB = yA + q.pitch, last = cells.at(-1);
    if (last?.s === s && last.run === run && last.yB === yA) last.yB = yB; else cells.push({ ...run, run, s, xo, xi, yA, yB });
  }
  for (const cell of cells) Object.assign(cell, { capA: cell.capStart && cell.yA <= cell.y0, capB: cell.capEnd && cell.yB >= cell.y1 });
  const isCorner = q.shape === 'straight' && q.cornerEnd !== 'none' && runs.length > 0;
  return {
    corner: isCorner ? [{ ...runs[0], s: q.cornerEnd === 'left' ? -1 : 1, xo, xi, beside: 0, from: runs[0].y1, to: runs[0].y1 + q.pitch }] : [],
    exits: [...joints, ...wallJoints(q).filter(isOn(q.exitsJ))].map((at) => ({ ...at, beside: 5, from: at.y - EXIT_HALF, to: at.y + EXIT_HALF })),
    opens: [...cells, ...cellOpenings(q)].map((at) => ({
      ...at, beside: 10, from: at.capA ? at.y0 + q.wallThickness : at.yA, to: at.capB ? at.y1 - q.wallThickness : at.yB,
    })),
  };
}
const BEYOND = 0.5; // mm: how far past the end of an exit its wall is looked for
const INSIDE = 2; // mm: a cut begins this far inside the wall
/** How far out of the middle of its run a cut begins and ends. */
const across = ({ xi, xo, beside }) => [xi - INSIDE, xo + beside];
/** Is a point cut away? A cut goes on beside the part's wall, so on a Y it can take that of the branch next to it too. */
const isCutAway = (cuts, p) => cuts.some((cut) => {
  const [x, y] = toRun(cut, p), out = x * cut.s, [first, last] = across(cut);
  return out > first && out < last && y > cut.from && y < cut.to;
});
/** What a cut takes out of a convex outline. */
function takenOut(points, cut) {
  const { s, from, to } = cut, [first, last] = across(cut);
  const sides = [{ n: [s, 0], d: first }, { n: [-s, 0], d: -last }, { n: [0, 1], d: from }, { n: [0, -1], d: -to }];
  return sides.reduce(clip, points.map((p) => toRun(cut, p))).map((p) => fromRun(cut, p));
}
/** A line that goes from t = 0 to 1, in pieces [from, to, is it cut away?]. at(t): a point of it; meets(cut, axis, v):
 *  the t where it can pass a side of a cut, which lies at v on the axis 0, across the wall, or 1, along it. A line meets
 *  the sides across too, where another wall leaves this one. */
function piecesOf(cuts, at, meets) {
  const sidesOf = (cut) => [...across(cut).map((x) => [0, x * cut.s]), [1, cut.from], [1, cut.to]];
  const stops = cuts.flatMap((cut) => sidesOf(cut).flatMap(([axis, v]) => meets(cut, axis, v))).filter((t) => t > 0 && t < 1).sort((a, b) => a - b);
  const pieces = [];
  [...stops, 1].forEach((to, i) => {
    const from = i ? stops[i - 1] : 0, isAway = isCutAway(cuts, at((from + to) / 2)), last = pieces.at(-1);
    if (last?.[2] === isAway) last[1] = to; else pieces.push([from, to, isAway]);
  });
  return pieces;
}
/** The paths of what is left of a straight wall line. */
function lineLeft(cuts, [p, q]) {
  const at = (t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const meets = (cut, axis, v) => { const a = toRun(cut, p)[axis]; return [(v - a) / (toRun(cut, q)[axis] - a)]; };
  return piecesOf(cuts, at, meets).flatMap(([from, to, isAway]) => (isAway ? [] : [lineTo(at(from), at(to))]));
}
/** The pieces of a round wall line, as [first angle, sweep, is it cut away?]. */
function arcPieces(cuts, cx, cy, r, start, sweep) {
  const at = (t) => { const a = (start + sweep * t) * RAD; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const meets = (cut, axis, v) => {
    const far = (v - toRun(cut, [cx, cy])[axis]) / r, a = (axis ? Math.asin(far) : Math.acos(far)) / RAD;
    return [a, axis ? 180 - a : -a].map((deg) => ((((deg + cut.rot - start) % 360) + 360) % 360) / sweep);
  };
  return piecesOf(cuts, at, meets).map(([from, to, isAway]) => [start + sweep * from, sweep * (to - from), isAway]);
}
/** A stroke across the wall at each end of an exit where the wall goes on: not at another cut, nor where a channel leaves. */
function ticks({ exits, opens, corner }, isWall, over) {
  const cuts = [...exits, ...opens, ...corner];
  const goesOn = (exit, y) => { const p = fromRun(exit, [exit.s * (exit.xi + exit.xo) / 2, y]); return isWall(p) && !isCutAway(cuts, p); };
  return exits.flatMap((exit) => [[exit.from, -1], [exit.to, 1]].filter(([y, way]) => goesOn(exit, y + way * BEYOND))
    .map(([y]) => lineTo(fromRun(exit, [exit.s * (exit.xi - INSIDE), y]), fromRun(exit, [exit.s * (exit.xo + over), y]))));
}
/** Is a point in a convex outline, or in a part of a ring? */
const inOutline = (points, [x, y]) => points.length > 2 && points.every(([ax, ay], i) => {
  const [bx, by] = points[(i + 1) % points.length];
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0;
});
function inSector(cx, cy, inner, outer, start, sweep, [x, y]) {
  const far = Math.hypot(x - cx, y - cy), turn = ((Math.atan2(y - cy, x - cx) / RAD - start) % 360 + 360) % 360;
  return far >= inner && far <= outer && turn <= sweep;
}

function channel(q) {
  const wall = [], floor = [], edge = [], tw = q.wallThickness, halfOf = (width) => (width * q.pitch) / 2 - q.edgeGap, half = halfOf(q.widthUnits);
  const layout = q.shape === 'bridge' ? { arcs: [], caps: [], runs: [
    { rot: 0, tx: 0, ty: 0, y0: 0, y1: (q.bridgeCross + 2) * q.pitch, ext0: 1, ext1: 1 }] } : channelLayout(q);
  const found = cutsOf(q, layout.runs), cuts = [...found.exits, ...found.opens];
  // the same outlines twice: as paths, and as questions whether a point is in them
  const inWall = [], inFloor = [], isWall = (p) => inWall.some((has) => has(p)) && !inFloor.some((has) => has(p));
  const addStrip = (paths, tests, points) => { paths.push(closed(points)); tests.push((p) => inOutline(points, p)); };
  const addSector = (paths, tests, ...ring) => { paths.push(sector(...ring)); tests.push((p) => inSector(...ring, p)); };
  /** The two faces of a round channel, or the one of a corner end: their lines, and the floor where a cut takes them away. */
  const round = (cx, cy, r, start, sweep, inner) => {
    for (const [first, long, isAway] of arcPieces(cuts, cx, cy, r, start, sweep)) {
      if (isAway) floor.push(sector(cx, cy, inner ? r : r - tw, inner ? r + tw : r, first, long)); else edge.push(arcLine(cx, cy, r, first, long));
    }
  };
  for (const run of layout.runs) {
    const out = halfOf(run.w ?? q.widthUnits), points = strip(run, out, run.y0, run.y1);
    addStrip(wall, inWall, points);
    edge.push(...wallLines(run, points).flatMap((line) => lineLeft(cuts, line)));
    addStrip(floor, inFloor, strip(run, out - tw, run.capStart ? run.y0 + tw : run.y0 - run.ext0, run.capEnd ? run.y1 - tw : run.y1 + run.ext1));
    for (const cut of cuts) { const taken = takenOut(points, cut); if (taken.length > 2) floor.push(closed(taken)); }
  }
  for (const { cx, cy, R, startDeg, sweepDeg } of layout.arcs) {
    addSector(wall, inWall, cx, cy, R - half, R + half, startDeg, sweepDeg);
    addSector(floor, inFloor, cx, cy, R - half + tw, R + half - tw, startDeg, sweepDeg);
    round(cx, cy, R + half, startDeg, sweepDeg, false);
    round(cx, cy, R - half, startDeg, sweepDeg, true);
  }
  for (const cap of layout.caps) floor.push(closed(strip(cap, half - tw, cap.y0, cap.y1)));
  if (q.cornerEnd !== 'none' && q.shape === 'straight') { // the last cell is a quarter disc that opens to one side
    const side = q.cornerEnd === 'left' ? -1 : 1, start = side < 0 ? 0 : 90, y = (q.lengthUnits - 1) * q.pitch, cx = side * (half + q.edgeGap), r = 2 * half + q.edgeGap;
    addSector(wall, inWall, cx, y, 0, r, start, 90);
    addSector(floor, inFloor, cx, y, 0, r - tw, start, 90);
    floor.push(box(Math.min(cx, cx + side), y, Math.max(cx, cx + side), y + r - tw));
    round(cx, y, r, start, 90, false);
  }
  // for the walls that go on under a bridge: the two ends of each cut, in the middle of the wall
  const gaps = cuts.map((cut) => [cut.from, cut.to].map((y) => fromRun(cut, [cut.s * (cut.xo - tw / 2), y])));
  return { paths: { wall, floor, edge, tick: ticks(found, isWall, q.edgeGap) }, gaps };
}
function hub(q) {
  const h = (q.widthUnits * q.pitch) / 2, r = q.wallThickness + POST, arc = `A${r} ${r} 0 0 0 `;
  const corners = [[[h - r, -h], [h, r - h]], [[h, h - r], [h - r, h]], [[r - h, h], [-h, h - r]], [[-h, r - h], [r - h, -h]]];
  return { paths: { wall: [box(-h, -h, h, h)], floor: [`M${corners.map(([a, b]) => `${POINT(a)}${arc}${POINT(b)}`).join('L')}Z`] }, gaps: [] };
}
const PAST = 1; // mm: the inside of a reducer goes this far past both ends, so that it is open there
/** From the lines of its two long walls. The inner face lies a wall thickness in, and bends earlier than the outer one. */
function reducer(q) {
  const tw = q.wallThickness, end = q.lengthUnits * q.pitch, outer = reducerWalls(q);
  const inner = outer.map(({ s, x0, y0, x1, y1 }) => {
    const earlier = tw * Math.tan(Math.atan2(Math.abs(x1 - x0), y1 - y0) / 2);
    return { x0: x0 - s * tw, y0: y0 - earlier, x1: x1 - s * tw, y1: y1 - earlier };
  });
  const line = ({ x0, y0, x1, y1 }, from, to) => [[x0, from], [x0, y0], [x1, y1], [x1, to]];
  const between = ([left, right], from, to) => closed([...line(right, from, to), ...line(left, from, to).reverse()]);
  return { gaps: [], paths: {
    wall: [between(outer, 0, end)], floor: [between(inner, -PAST, end + PAST)], edge: outer.map((wall) => `M${line(wall, 0, end).map(POINT).join('L')}`),
  } };
}
/** The plate against the board. Its snap rails run out at the end where the snaps go in. */
function accessory(q) {
  const depth = partDz(q);
  let width, rails;
  if (q.shape === 'hook') {
    const { zc, open } = slotZ(q), plate = hookLayout(q);
    width = plate.W;
    rails = plate.slots.map((x) => (open > 0 ? [x, zc - RAIL / 2, depth] : [x, 0, zc + RAIL / 2]));
  } else {
    width = snapPlan(q).W;
    rails = snapRails(q, width).map(({ x, zc }) => [x, zc - RAIL / 2, depth]);
  }
  return { gaps: [], paths: {
    wall: [box(0, 0, width, depth)], floor: [box(2, 2, width - 2, depth - 2)], edge: [box(0, 0, width, depth)],
    rail: rails.map(([x, from, to]) => box(x - RAIL / 2, from, x + RAIL / 2, to)),
  } };
}
/** Where the inside of a corner lies, and the way from there into it, for one that is square or closed by a quarter disc. */
function innerCorner(q) {
  const half = (q.widthUnits * q.pitch) / 2;
  if (q.shape === 'L') return { at: [half, q.armA * q.pitch], into: [-1, 1] };
  const side = q.cornerEnd === 'left' ? -1 : 1;
  return { at: [side * half, (q.lengthUnits - 1) * q.pitch], into: [-side, 1] };
}

const known = new Map(), MOST_KNOWN = 1000; // a project has few different parts, but a drag passes by many
const MAKERS = { hub, reducer, hook: accessory, holder: accessory, winder: accessory }; // all others are channels
/** The paths of a part { wall, floor, edge, rail, tick }, the inside of its corner and the gaps in its walls, each as its two
 *  ends. `text`: its parameters, written out. */
export function shapeOf(text) {
  let shape = known.get(text);
  if (!shape) {
    const q = clampParams(JSON.parse(text)), { paths, gaps } = (MAKERS[q.shape] ?? channel)(q);
    shape = { ...Object.fromEntries(Object.entries(paths).map(([key, list]) => [key, list.join('')])), corner: innerCorner(q), gaps };
    if (known.size >= MOST_KNOWN) known.clear();
    known.set(text, shape);
  }
  return shape;
}
