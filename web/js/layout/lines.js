// From routes to lines, and what happens in the cells where lines meet or turn.
//   line:    a route as a list of passes, with its width and wall height
//   pass:    one cell of a line; `back` and `ahead` are the sides by which the line came and goes on, or null.
//            `over` is the pass of the line that this one goes under, by choice; `stuck` when no bridge can be there
//   meeting: a cell where a line turns or lines join. Its *arms* are the sides by which lines leave it, its *block*
//            the cells that the bands of all arms have in common: [columns, rows]
import { clampParams } from '../../geometry.js';
import { SIDES, axisOf, keyOf, opposite, pushTo, signOf } from './grid.js';

const sideTo = (a, b) => (b[0] > a[0] ? 1 : b[0] < a[0] ? 3 : b[1] > a[1] ? 2 : 0);

/** The cells of a drawn line, one by one. */
function cellsAlong(points) {
  const cells = [points[0]];
  for (const to of points.slice(1)) {
    let [column, row] = cells.at(-1);
    while (column !== to[0] || row !== to[1]) {
      column += Math.sign(to[0] - column);
      row += Math.sign(to[1] - row);
      cells.push([column, row]);
    }
  }
  return cells;
}
function lineOf(route, order, settings, lowest) {
  const line = {
    id: route.id, order, route, width: route.width ?? settings.width, height: Math.max(route.wallHeight ?? settings.wallHeight, lowest),
  };
  const cells = cellsAlong(route.points);
  line.passes = cells.map((at, index) => ({
    line, index, at, key: keyOf(at),
    back: index ? sideTo(at, cells[index - 1]) : null, ahead: index < cells.length - 1 ? sideTo(at, cells[index + 1]) : null,
    over: null, stuck: false, meeting: null, bridge: null,
  }));
  return line;
}
export function linesOf({ routes, settings }) {
  // the lowest wall over this floor, as the geometry has it
  const lowest = clampParams({ floorThickness: settings.floorThickness, wallHeight: 0 }).wallHeight;
  return routes.map((route, order) => lineOf(route, order, settings, lowest));
}

// ---------------- one pass ----------------
export const armsOf = (pass) => [pass.back, pass.ahead].filter((side) => side !== null);
export const hasArm = (pass, side) => pass.back === side || pass.ahead === side;
export const isStraight = (pass) => pass.back !== null && pass.ahead !== null && pass.ahead === opposite(pass.back);
/** A route of one cell runs down. */
export const runsAlong = (pass, axis) => (armsOf(pass).length ? armsOf(pass).some((side) => axisOf(side) === axis) : axis === 1);
export const nextPass = (pass, side) => pass.line.passes[pass.index + (side === pass.ahead ? 1 : -1)];
/** Which way the line was drawn, on the side `side` of a pass. */
export const headingOn = (pass, side) => (side === pass.ahead ? side : opposite(side));
export const drawnBefore = (a, b) => a.line.order - b.line.order || a.index - b.index;

/** First and last cell across a line that lies at `at`. An even width has one more cell on the right of the direction
 *  of drawing, or on the left when the route says so. */
export function bandOf(line, at, heading, width = line.width) {
  const half = Math.floor((width - 1) / 2), more = width % 2 ? 0 : 1;
  const extra = signOf((heading + 1) % 4) * (line.route.extra === 'left' ? -1 : 1);
  return extra > 0 ? [at - half, at + half + more] : [at - half - more, at + half];
}

// ---------------- the choice of a bridge ----------------
/** The first stored choice of a cell whose two lines are there: { below, over }, or null. */
function chosenIn(passes, choices) {
  for (const { under, over, along } of choices) {
    const own = passes.filter((p) => p.line.id === under), axis = along === 'row' ? 0 : 1;
    const below = own.find((p) => runsAlong(p, axis)) ?? own[0];
    const above = below && passes.find((p) => p !== below && p.line.id === over);
    if (above) return { below, over: above };
  }
  return null;
}
/** Exactly two lines that pass straight and cross: only then a bridge can be asked for. */
export const isCrossing = (passes) => passes.length === 2 && passes.every(isStraight) && axisOf(passes[0].ahead) !== axisOf(passes[1].ahead);

// ---------------- meetings ----------------
/** Lines join when no two of them leave by the same side; a route of one cell leaves by none and joins nothing. */
export function canJoin(passes) {
  const arms = passes.flatMap(armsOf);
  return passes.every((p) => armsOf(p).length) && new Set(arms).size === arms.length;
}
/** The band that counts for the block, of two arms on one axis: the wider one, then the one drawn first. */
function blockBand(a, b) {
  if (!a || !b) return (a ?? b).band;
  if (a.width !== b.width) return (a.width > b.width ? a : b).band;
  return (drawnBefore(a.pass, b.pass) <= 0 ? a : b).band;
}
/** What passes that join make of their cell; null when one line only goes through or ends. `passes` as drawn. */
export function meetingOf(passes) {
  const sides = SIDES.filter((side) => passes.some((p) => hasArm(p, side)));
  if (sides.length < 2) return null;
  const lead = passes[0], inLine = sides.length === 2 && sides[1] === opposite(sides[0]);
  if (inLine && passes.length === 1) return null;
  const kind = inLine ? 'joint' : ['turn', 'T', 'X'][sides.length - 2];
  const arms = SIDES.map((side) => {
    const pass = passes.find((p) => hasArm(p, side));
    if (!pass) return null;
    const width = (kind === 'turn' ? lead : pass).line.width; // a turn has one width
    return { pass, width, band: bandOf(pass.line, pass.at[1 - axisOf(side)], headingOn(pass, side), width) };
  });
  // `taken`: the sides on which the part of this meeting got a cell for its arm. `reducer`, `room`: of a joint of two
  // widths, what joins them or what is missing for it, as `settleJoints` in stretches.js gives it
  const meeting = {
    kind, passes, lead, arms, sides, at: lead.at, height: lead.line.height, taken: [false, false, false, false], reducer: null, room: null, part: null,
  };
  if (kind === 'joint') {
    const [a, b] = sides.map((side) => arms[side]);
    // one channel that goes on; else the line drawn first has the cell, unless a reducer needs it
    meeting.merged = a.width === b.width && a.band[0] === b.band[0] && a.pass.line.height === b.pass.line.height;
    return meeting;
  }
  meeting.block = [blockBand(arms[0], arms[2]), blockBand(arms[1], arms[3])];
  // of the two open sides of a turn, the second follows the first clockwise
  if (kind === 'turn') meeting.first = sides.find((side) => arms[(side + 1) % 4]);
  if (kind === 'T') {
    const through = arms[0] && arms[2] ? [arms[0], arms[2]] : [arms[1], arms[3]];
    meeting.height = through.map((arm) => arm.pass).sort(drawnBefore)[0].line.height;
  }
  return meeting;
}
/** Is a part made for the meeting when its arms have these cells? A corner needs one, a wide one on its second side. */
export function canBuild(meeting, taken = meeting.taken) {
  if (meeting.nothing || meeting.kind === 'joint') return false;
  if (meeting.kind === 'X') return taken.includes(true);
  if (meeting.kind === 'T') return true;
  const second = (meeting.first + 1) % 4;
  return taken[second] || (meeting.lead.line.width === 1 && taken[meeting.first]);
}

/** A line below that goes straight through a cell where no bridge can be: its channel stops on both sides. */
function stopAt(pass) {
  const axis = axisOf(pass.ahead), at = pass.at[axis], over = pass.over;
  const across = isStraight(over) && axisOf(over.ahead) !== axis;
  const range = across ? bandOf(over.line, at, over.ahead) : [at, at];
  return { kind: 'stop', nothing: true, passes: [pass], lead: pass, at: pass.at, block: [range, range], taken: [false, false, false, false], part: null };
}
/** The columns and rows in which a stuck line has no part. */
export function lostBlock(pass) {
  const { meeting, line, at } = pass;
  if (meeting && meeting.kind !== 'stop') return meeting.block;
  const side = pass.ahead ?? pass.back ?? 2, axis = axisOf(side), heading = pass.ahead ?? opposite(side);
  const band = bandOf(line, at[1 - axis], heading), range = meeting ? meeting.block[axis] : [at[axis], at[axis]];
  return axis ? [band, range] : [range, band];
}

/** Settles every cell: which line goes under, and what joins. Gives the passes by cell and the list of meetings. */
export function meet(lines, crossings) {
  const passesAt = new Map(), choices = new Map(), meetings = [];
  for (const line of lines) for (const pass of line.passes) pushTo(passesAt, pass.key, pass);
  for (const c of crossings) pushTo(choices, keyOf(c.cell), c);
  for (const [key, passes] of passesAt) {
    const choice = passes.length > 1 && choices.has(key) ? chosenIn(passes, choices.get(key)) : null;
    if (choice) {
      choice.below.over = choice.over;
      choice.below.stuck = !isCrossing(passes);
    }
    const groups = passes.length > 1 && !choice && canJoin(passes) ? [passes] : passes.map((p) => [p]);
    for (const group of groups) {
      let meeting = meetingOf(group);
      if (group[0].stuck) {
        if (meeting) meeting.nothing = true;
        else if (isStraight(group[0])) meeting = stopAt(group[0]);
      }
      if (!meeting) continue;
      meetings.push(meeting);
      for (const pass of group) pass.meeting = meeting;
    }
  }
  return { passesAt, meetings };
}
