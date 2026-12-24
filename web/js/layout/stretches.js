// Straight stretches between meetings and ends, the bridges in them, and who gets the free cells.
// Lines, passes and meetings are only looked at, through a `view`, and the caller stores what follows for them. What is
// written here are the bridges, which are made anew each time, and the map of arms that the caller hands over. So a
// crossing can also ask what would be if its lines went another way, with a `view` that answers differently for its cell.
//   end:    { pass, side, meeting }: where a stretch begins or stops; `side` points into the stretch
//   bridge: the crossings of one stretch under which it goes in one part, `first` to `last` along its axis
import { clampParams } from '../../geometry.js';
import { SIDES, axisOf, beside, highSide, keyOf, opposite } from './grid.js';
import { armsOf, bandOf, canBuild, hasArm, headingOn, isStraight, nextPass, runsAlong } from './lines.js';
import { LEAST_PASSAGE, passageOf } from './shapes.js';

const LOWEST_COVERED = 8; // mm, the lowest channel a bridge is made for
const MOST_CROSSED = 4;   // cells
const TINY = 1e-9;

export const drawnView = (passesAt) => ({ at: (key) => passesAt.get(key) ?? [], meeting: (pass) => pass.meeting, over: (pass) => pass.over });

// ---------------- stretches ----------------
/** From a pass to the end of the straight channel on that side, through every joint that continues it. */
function follow(pass, side, view) {
  const passes = [];
  for (;;) {
    pass = nextPass(pass, side);
    passes.push(pass);
    const meeting = view.meeting(pass);
    if (meeting?.merged) {
      pass = meeting.arms[side].pass;
      passes.push(pass);
    } else if (meeting || !hasArm(pass, side)) return { passes, end: { pass, side: opposite(side), meeting } };
  }
}
/** The stretch that begins in a pass and goes right or down. */
function stretchFrom(pass, side, view) {
  const { passes, end } = follow(pass, side, view), axis = axisOf(side), low = { pass, side, meeting: view.meeting(pass) };
  const all = [pass, ...passes];
  // the line drawn first has the cell of a joint, and carries the other line there
  for (const { meeting, pass: own } of [low, end]) if (meeting?.kind === 'joint' && meeting.lead === own) all.push(...meeting.passes.filter((p) => p !== own));
  return { axis, line: pass.line, band: bandOf(pass.line, pass.at[1 - axis], headingOn(pass, side)), low, high: end, passes: all };
}
/** The stretch that a pass sends out on one side. */
export function stretchOn(pass, side, view) {
  if (side === highSide(axisOf(side))) return stretchFrom(pass, side, view);
  const { end } = follow(pass, side, view);
  return stretchFrom(end.pass, end.side, view);
}
/** The stretch that runs through a pass that nothing joins. */
export function stretchThrough(pass, view) {
  const axis = axisOf(pass.ahead), { end } = follow(pass, opposite(highSide(axis)), view);
  return stretchFrom(end.pass, end.side, view);
}
export function stretchesOf(lines, view) {
  const stretches = [];
  for (const { passes } of lines) for (const pass of passes) {
    if (!armsOf(pass).length) { // a route of one cell runs down, with its start above
      const end = (side) => ({ pass, side, meeting: null });
      if (!pass.over) stretches.push({ axis: 1, line: pass.line, band: bandOf(pass.line, pass.at[0], 2), low: end(2), high: end(0), passes: [pass] });
      continue;
    }
    if (pass.meeting ? pass.meeting.merged : isStraight(pass)) continue; // the channel goes on
    for (const side of armsOf(pass)) if (side === highSide(axisOf(side))) stretches.push(stretchFrom(pass, side, view));
  }
  return stretches;
}

// ---------------- bridges ----------------
/** Crossings with at most one cell between them are one bridge. */
function bridgesOf(stretch, view) {
  const { axis, band, line } = stretch;
  const crossings = stretch.passes.filter((p) => view.over(p) && !view.meeting(p) && isStraight(p)).map((pass) => {
    const over = view.over(pass);
    return { pass, over, range: bandOf(over.line, pass.at[axis], over.ahead) };
  }).sort((a, b) => a.range[0] - b.range[0]);
  const bridges = [];
  for (const crossing of crossings) {
    const [first, last] = crossing.range, before = bridges.at(-1);
    if (before && first - before.last <= 2) {
      before.last = Math.max(before.last, last);
      before.crossings.push(crossing);
    } else bridges.push({ axis, band, line, first, last, crossings: [crossing], why: [], part: null });
  }
  return bridges;
}
/** For each cell across the bridge: the pass of the crossing channel that runs over it there, on whichever line that
 *  continues it. Looked up by its cell, because a walk along a long line for each of its crossings takes too long. */
function passesOver({ axis, band }, { pass, over }, view) {
  const across = 1 - axis, list = [{ key: pass.key, pass: over }];
  for (const side of SIDES) {
    if (axisOf(side) !== across) continue;
    let { key, pass: last } = list[0], { line } = over;
    for (let left = Math.abs(band[side === highSide(across) ? 1 : 0] - pass.at[across]); left > 0; left--) {
      const meeting = last && view.meeting(last);
      if (meeting?.merged) line = meeting.arms[side].pass.line;
      key = beside(key, side);
      last = view.at(key).find((p) => p.line === line && runsAlong(p, across));
      list.push({ key, pass: last });
    }
  }
  return list;
}
/** The joint in the cell of a pass, or null. Its cell belongs to the line drawn first. */
const jointAt = (pass, view) => (view.meeting(pass)?.kind === 'joint' ? view.meeting(pass) : null);
/** What makes a bridge impossible, but for the heights. `before` and `after`: is there a cell on its low and high side? */
function reasonsOf(bridge, before, after, view) {
  const { crossings, first, last } = bridge, { pass } = crossings[0], why = [];
  const over = crossings.flatMap((c) => passesOver(bridge, c, view).map((x) => x.pass));
  const [start, end] = pass.ahead === highSide(bridge.axis) ? [before, after] : [after, before]; // as the line was drawn
  // a line may end or join another in line at the edge of the bridge: the channel is still straight across the whole width
  const straight = (p) => p && armsOf(p).every((side) => axisOf(side) !== bridge.axis) && (!view.meeting(p) || jointAt(p, view));
  if (!start) why.push('noBefore');
  if (!end) why.push('noAfter');
  if (over.some((p) => p && (jointAt(p, view)?.lead ?? p).line.width > 1)) why.push('wide');
  if (last - first + 1 > MOST_CROSSED) why.push('many');
  if (!over.every(straight)) why.push('notStraight');
  return why;
}

const limits = new Map();
/** The highest wall that a bridge over so many cells can pass under: what the geometry leaves of a very high one. */
function highestCovered(cells) {
  if (!limits.has(cells)) limits.set(cells, clampParams({ shape: 'bridge', bridgeCross: cells, crossHeight: 1000 }).crossHeight);
  return limits.get(cells);
}
/** The height of what lies over a bridge, and whether it is too much. An arm of a junction or turn has the height of
 *  that part, which can differ from that of the line, also where the arm took the cell of a joint.
 *  `armHeight(crossing, key, axis)`: undefined when no arm is there. `covered`: cell -> the line that is over it. */
export function measureBridge(bridge, view, armHeight, floorThickness) {
  const heights = [];
  bridge.covered = new Map();
  for (const crossing of bridge.crossings) for (const { key, pass } of passesOver(bridge, crossing, view)) {
    if (!pass) continue;
    bridge.covered.set(key, pass.line);
    heights.push(armHeight(crossing, key, 1 - bridge.axis) ?? jointAt(pass, view)?.height ?? pass.line.height);
  }
  const covered = Math.max(LOWEST_COVERED, ...heights), limit = highestCovered(bridge.last - bridge.first + 1);
  bridge.crossHeight = Math.min(covered, limit);
  if (covered > limit) bridge.why.push('high');
  if (passageOf(bridge.line.height, bridge.crossHeight, floorThickness) < LEAST_PASSAGE - TINY) bridge.why.push('low');
}

// ---------------- the free cells ----------------
// Who goes first when only one cell is left between two that want it.
const NOTHING = 0, JUNCTION = 1, TURN = 2, BRIDGE = 3, WIDE_TURN = 4;
function claimOf({ meeting, side }) {
  if (!meeting || meeting.nothing || meeting.kind === 'joint') return NOTHING;
  if (meeting.kind !== 'turn') return JUNCTION;
  // a turn wider than one cell cannot be made without an arm on its second side
  return meeting.lead.line.width > 1 && side === (meeting.first + 1) % 4 ? WIDE_TURN : TURN;
}
/** The last cell, seen from the stretch, that belongs to what is at its end. `out`: -1 for the low end, 1 for the high. */
function edgeOf({ pass, meeting }, axis, out) {
  const at = pass.at[axis];
  if (!meeting) return pass.over ? at : at + out; // a line that ends under another has no part there
  if (meeting.kind === 'joint') return meeting.lead === pass ? at + out : at;
  return meeting.block[axis][out < 0 ? 1 : 0];
}
/** Shares out the cells of one stretch: { bridges, gaps }. A gap is what is free between two owners, `low` and `high`:
 *  an end of the stretch or a bridge. `lowTakes` and `highTakes` tell who gets a cell of it for an arm. */
export function shareOut(stretch, view) {
  const { axis, low, high } = stretch, bridges = bridgesOf(stretch, view);
  const owners = [
    { owner: low, last: edgeOf(low, axis, -1), claim: claimOf(low) },
    ...bridges.map((b) => ({ owner: b, first: b.first, last: b.last, claim: BRIDGE })),
    { owner: high, first: edgeOf(high, axis, 1), claim: claimOf(high) },
  ];
  bridges.forEach((bridge, i) => {
    const before = owners[i], after = owners[i + 2], kept = (x) => (x.claim === WIDE_TURN ? 1 : 0);
    bridge.why = reasonsOf(bridge, bridge.first - before.last - 1 > kept(before), after.first - bridge.last - 1 > kept(after), view);
  });
  for (const o of owners) if (o.owner.why?.length) o.claim = NOTHING;
  const gaps = owners.slice(1).map((b, i) => {
    const a = owners[i], from = a.last + 1, to = b.first - 1, free = to - from + 1;
    const lowTakes = a.claim > 0 && (free > 1 || (free === 1 && a.claim >= b.claim));
    return { low: a.owner, high: b.owner, from, to, lowTakes, highTakes: b.claim > 0 && (free > 1 || (free === 1 && !lowTakes)) };
  });
  return { bridges, gaps };
}

// ---------------- arms ----------------
const armKey = (key, axis) => key * 2 + axis;
/** Notes the height of the arm that a meeting has on one side, for the bridges under it. */
export function noteArm(heights, meeting, side, taken = meeting.taken) {
  if (!taken[side] || !canBuild(meeting, taken)) return;
  const axis = axisOf(side), cell = [...meeting.arms[side].pass.at], high = side === highSide(axis);
  cell[axis] = high ? meeting.block[axis][1] + 1 : meeting.block[axis][0] - 1;
  const key = armKey(keyOf(cell), axis);
  heights.set(key, Math.max(heights.get(key) ?? 0, meeting.height));
}
export const armAt = (heights, key, axis) => heights.get(armKey(key, axis));
