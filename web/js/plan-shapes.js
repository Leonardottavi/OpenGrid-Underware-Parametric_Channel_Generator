// One part seen flat, as paths in its own frame in mm: X and Y of a channel, profile X and own Z of an accessory.
// A channel is drawn as the geometry makes it: the outer outline of all its runs and arcs, then the inside of all of them
// on top, so that a T, an X, a Y and every corner open up by themselves.
import { channelLayout, clampParams, hookLayout, partDz, slotZ, snapPlan, snapRails } from '../geometry.js';

const RAD = Math.PI / 180;
const RAIL = 16;          // width of a snap rail
const POST = 2.3;         // the posts of a hub are this much thicker than its walls
const POINT = (p) => `${+p[0].toFixed(3)} ${+p[1].toFixed(3)}`;
// All outlines go round the same way: two that overlap would else cancel each other out.
const closed = (points) => `M${points.map(POINT).join('L')}Z`;
const lineTo = (a, b) => `M${POINT(a)}L${POINT(b)}`;
const box = (x0, y0, x1, y1) => closed([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);

/** The points of a convex outline that keep n·p >= d. */
function cut(points, { n, d }) {
  const over = (p) => n[0] * p[0] + n[1] * p[1] - d;
  return points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length], a = over(p), b = over(q), kept = a >= 0 ? [p] : [];
    return a * b < 0 ? [...kept, [p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]] : kept;
  });
}
/** A stretch of a run from y0 to y1, as wide as `half` on each side. */
function strip(run, half, y0, y1) {
  const cos = Math.cos(run.rot * RAD), sin = Math.sin(run.rot * RAD);
  const points = [[-half, y0], [half, y0], [half, y1], [-half, y1]].map(([x, y]) => [run.tx + x * cos - y * sin, run.ty + x * sin + y * cos]);
  return (run.cuts ?? []).reduce(cut, points);
}
/** The two long sides of a strip and its closed ends: where there is a wall to be seen. */
function wallLines(run, points) {
  const along = [-Math.sin(run.rot * RAD), Math.cos(run.rot * RAD)];
  return points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length], dx = q[0] - p[0], dy = q[1] - p[1];
    const beside = Math.abs(dx * along[1] - dy * along[0]) < 1e-6;
    return beside || (i === 0 && run.capStart) || (i === 2 && run.capEnd) ? [lineTo(p, q)] : [];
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

function channel(q) {
  const wall = [], floor = [], edge = [], tw = q.wallThickness, halfOf = (width) => (width * q.pitch) / 2 - q.edgeGap, half = halfOf(q.widthUnits);
  const layout = q.shape === 'bridge' ? { arcs: [], caps: [], runs: [
    { rot: 0, tx: 0, ty: 0, y0: 0, y1: (q.bridgeCross + 2) * q.pitch, ext0: 1, ext1: 1 }] } : channelLayout(q);
  for (const run of layout.runs) {
    const out = halfOf(run.w ?? q.widthUnits), points = strip(run, out, run.y0, run.y1);
    wall.push(closed(points));
    edge.push(...wallLines(run, points));
    floor.push(closed(strip(run, out - tw, run.capStart ? run.y0 + tw : run.y0 - run.ext0, run.capEnd ? run.y1 - tw : run.y1 + run.ext1)));
  }
  for (const { cx, cy, R, startDeg, sweepDeg } of layout.arcs) {
    wall.push(sector(cx, cy, R - half, R + half, startDeg, sweepDeg));
    floor.push(sector(cx, cy, R - half + tw, R + half - tw, startDeg, sweepDeg));
    edge.push(arcLine(cx, cy, R + half, startDeg, sweepDeg), arcLine(cx, cy, R - half, startDeg, sweepDeg));
  }
  for (const cap of layout.caps) floor.push(closed(strip(cap, half - tw, cap.y0, cap.y1)));
  if (q.cornerEnd !== 'none' && q.shape === 'straight') { // the last cell is a quarter disc that opens to one side
    const side = q.cornerEnd === 'left' ? -1 : 1, start = side < 0 ? 0 : 90, y = (q.lengthUnits - 1) * q.pitch, cx = side * (half + q.edgeGap), r = 2 * half + q.edgeGap;
    wall.push(sector(cx, y, 0, r, start, 90));
    floor.push(sector(cx, y, 0, r - tw, start, 90), box(Math.min(cx, cx + side), y, Math.max(cx, cx + side), y + r - tw));
    edge.push(arcLine(cx, y, r, start, 90));
  }
  return { wall, floor, edge };
}
function hub(q) {
  const h = (q.widthUnits * q.pitch) / 2, r = q.wallThickness + POST, arc = `A${r} ${r} 0 0 0 `;
  const corners = [[[h - r, -h], [h, r - h]], [[h, h - r], [h - r, h]], [[r - h, h], [-h, h - r]], [[-h, r - h], [r - h, -h]]];
  return { wall: [box(-h, -h, h, h)], floor: [`M${corners.map(([a, b]) => `${POINT(a)}${arc}${POINT(b)}`).join('L')}Z`], edge: [] };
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
  return {
    wall: [box(0, 0, width, depth)], floor: [box(2, 2, width - 2, depth - 2)], edge: [box(0, 0, width, depth)],
    rail: rails.map(([x, from, to]) => box(x - RAIL / 2, from, x + RAIL / 2, to)),
  };
}
/** Where the inside of a corner lies, and the way from there into it, for one that is square or closed by a quarter disc. */
function innerCorner(q) {
  const half = (q.widthUnits * q.pitch) / 2;
  if (q.shape === 'L') return { at: [half, q.armA * q.pitch], into: [-1, 1] };
  const side = q.cornerEnd === 'left' ? -1 : 1;
  return { at: [side * half, (q.lengthUnits - 1) * q.pitch], into: [-side, 1] };
}

const known = new Map(), MOST_KNOWN = 1000; // a project has few different parts, but a drag passes by many
/** The paths of a part { wall, floor, edge, rail } and the inside of its corner. `text`: its parameters, written out. */
export function shapeOf(text) {
  let shape = known.get(text);
  if (!shape) {
    const q = clampParams(JSON.parse(text)), make = q.shape === 'hub' ? hub : ['hook', 'holder', 'winder'].includes(q.shape) ? accessory : channel;
    shape = Object.fromEntries(Object.entries(make(q)).map(([key, paths]) => [key, paths.join('')]));
    shape.corner = innerCorner(q);
    if (known.size >= MOST_KNOWN) known.clear();
    known.set(text, shape);
  }
  return shape;
}
