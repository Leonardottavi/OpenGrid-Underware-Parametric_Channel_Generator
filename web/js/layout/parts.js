// The parts for the meetings, bridges, reducers and free cells of the lines, their names, and the edits stored for those names.
// Heights come last: first every cell has its owner, then parts get their name, then edits change walls and floors, and
// then each bridge gets the height of what lies over it.
import { DEFAULTS, armWidth, clampParams } from '../../geometry.js';
import { SIDES, axisOf, highSide, opposite, pushTo, signOf } from './grid.js';
import { armsOf, canBuild, drawnBefore } from './lines.js';
import { compact, digitsFor, onBoard, opensOver, shownPassage, thickestFloor } from './shapes.js';

const ARMS = ['A', 'B', 'C', 'D'];

/** The anchor of a part whose own rectangle lies on these columns and rows of the plan. */
const anchorOf = ([c0, c1], [r0, r1], turn) => [[c0, r0], [c1, r0], [c1, r1], [c0, r1]][turn];
/** A block made longer by one cell on the given sides. */
function withArms([columns, rows], sides) {
  const block = [[...columns], [...rows]];
  for (const side of sides) block[axisOf(side)][side === highSide(axisOf(side)) ? 1 : 0] += signOf(side);
  return block;
}
/** The channel of a stretch from cell `first` to `last`. At turn 0 a part runs down, at turn 3 to the right. */
function along({ axis, band }, first, last) {
  const turn = axis ? 0 : 3, range = [first, last];
  return { turn, cell: axis ? anchorOf(band, range, turn) : anchorOf(range, band, turn) };
}
/** `passes`: those that the part is made for, and `start` the first of them, which orders the names. `held`: all others
 *  in its cells, also of lines that join there. `lines`: those that the part carries, as drawn. */
function partOf(values, { turn, cell }, passes, held = []) {
  const [start] = [...passes].sort(drawnBefore), lines = [...new Set([...passes, ...held].map((p) => p.line))].sort((a, b) => a.order - b.order);
  return { params: values, turn, cell, lines, start, block: null, sharpForRoom: false, bridge: null, reducer: null, passage: null, overBridge: [] };
}
const passesIn = ({ axis, passes }, first, last) => passes.filter((p) => p.at[axis] >= first && p.at[axis] <= last);

// ---------------- turns and junctions ----------------
/** For each meeting that gets a part: the passes in its block and in the cells of its arms, along each of its lines. */
function heldByMeetings(stretches) {
  const held = new Map();
  for (const stretch of stretches) for (const { meeting, side } of [stretch.low, stretch.high]) {
    if (!meeting || !canBuild(meeting)) continue;
    const [first, last] = withArms(meeting.block, meeting.taken[side] ? [side] : [])[stretch.axis];
    for (const pass of passesIn(stretch, first, last)) pushTo(held, meeting, pass);
  }
  return held;
}
function turnPart(meeting, held, settings) {
  const { first, taken, block } = meeting, second = (first + 1) % 4, width = meeting.lead.line.width, base = { ...settings, wallHeight: meeting.height };
  const make = (values, turn, sides) => partOf({ ...base, ...values }, { turn, cell: anchorOf(...withArms(block, sides), turn) }, meeting.passes, held);
  const corner = { shape: 'straight', lengthUnits: 2 };
  let part;
  if (taken[first] && taken[second]) part = make({ shape: 'L', widthUnits: width, armA: 1, armB: 1, radius: settings.round ? 1 : 0 }, first, [first, second]);
  else if (width > 1) part = make({ shape: 'L', widthUnits: width, armA: 0, armB: 1, radius: 0 }, first, [second]);
  else if (taken[first]) part = make({ ...corner, cornerEnd: 'right' }, first, [first]);
  else part = make({ ...corner, cornerEnd: 'left' }, second, [second]);
  part.sharpForRoom = settings.round && !part.params.radius;
  return part;
}
/** A band moved into the block when it lies partly outside. */
function movedInto([first, last], [from, to]) {
  const by = first < from ? from - first : last > to ? to - last : 0;
  return [first + by, last + by];
}
function junctionPart(meeting, held, settings) {
  const { kind, arms, taken, block } = meeting;
  // the branch of a T is arm B, so its closed side is where an X has arm D
  const turn = kind === 'X' ? 0 : SIDES.find((side) => !arms[(side + 3) % 4]);
  const values = { ...settings, shape: kind, wallHeight: meeting.height, widthUnits: arms[turn].width };
  const names = kind === 'X' ? ARMS : ARMS.slice(0, 3);
  names.forEach((name, i) => {
    const side = (turn + i) % 4, { width, band } = arms[side], across = 1 - axisOf(side), room = block[across];
    values[`arm${name}`] = taken[side] ? 1 : 0;
    if (width !== values.widthUnits) values[`width${name}`] = width;
    const [from, to] = movedInto(band, room), shift = from + to - room[0] - room[1];
    // counted along the part's own X for A and C, which goes to side B, and along its Y, to side C, for B and D
    if (shift) values[`shift${name}`] = shift * signOf((turn + (i % 2 ? 2 : 1)) % 4);
  });
  const through = [turn, opposite(turn)].filter((side) => taken[side]);
  return partOf(values, { turn, cell: anchorOf(...withArms(block, through), turn) }, meeting.passes, held);
}

// ---------------- bridges, reducers and straights ----------------
function bridgePart(bridge, stretch, settings) {
  const { line, first, last, crossHeight } = bridge;
  const values = { ...settings, shape: 'bridge', widthUnits: line.width, wallHeight: line.height, bridgeCross: last - first + 1, crossHeight };
  const part = partOf(values, along(bridge, first - 1, last + 1), bridge.crossings.map((c) => c.pass), passesIn(stretch, first - 1, last + 1));
  part.bridge = bridge;
  return part;
}
/** The reducer lies on the wider line, with its narrow end to the other one. */
function reducerPart(reducer, settings) {
  const { stretch, narrow, side, first, last } = reducer, { axis, band, line } = stretch, turn = opposite(side), range = [first, last];
  // counted along the part's own X, which grows to this side of the plan
  const place = signOf((turn + 1) % 4) > 0 ? narrow.band[0] - band[0] : band[1] - narrow.band[1];
  const values = {
    ...settings, shape: 'reducer', widthUnits: line.width, narrowUnits: narrow.line.width, narrowPlace: place, lengthUnits: last - first + 1, wallHeight: line.height,
  };
  const part = partOf(values, { turn, cell: axis ? anchorOf(band, range, turn) : anchorOf(range, band, turn) }, passesIn(stretch, first, last));
  part.reducer = reducer;
  return part;
}
/** What is left of a gap when the arms are taken off. A cell for something that is not made goes back to the channel. */
function leftOf({ low, high, from, to, lowTakes, highTakes }) {
  const made = (owner) => (owner.crossings ? !owner.why.length : owner.meeting && canBuild(owner.meeting));
  return [lowTakes && made(low) ? from + 1 : from, highTakes && made(high) ? to - 1 : to];
}
const isRouteEnd = (owner) => !!owner.pass && !owner.meeting && !owner.pass.over;
/** Is a route end at the side `out` its start? A route of one cell has its start above. */
const isStart = ({ pass }, out) => (armsOf(pass).length ? pass.index === 0 : out === 0);

/** The straight parts of one gap, from its left or upper end in the longest parts. An end of a route is noted in
 *  `ends` with the part that carries it, which can also be a junction, turn, bridge or reducer that took its cell. */
function straightParts(stretch, gap, project, settings, ends) {
  const { axis, line } = stretch, [from, to] = leftOf(gap), parts = [], outLow = opposite(highSide(axis));
  const { longest } = project.settings;
  for (let first = from; first <= to; first += longest) {
    const last = Math.min(to, first + longest - 1);
    const values = { ...settings, shape: 'straight', widthUnits: line.width, wallHeight: line.height, lengthUnits: last - first + 1 };
    parts.push(partOf(values, along(stretch, first, last), passesIn(stretch, first, last)));
  }
  const settle = (owner, neighbour, out, part, cap) => {
    if (!isRouteEnd(owner)) return;
    const start = isStart(owner, out), { route } = owner.pass.line;
    if (part && route[start ? 'closeStart' : 'closeEnd']) part.params[cap] = true;
    ends.push({ line: owner.pass.line, start, out, plain: !!part, part: part ?? (neighbour.crossings ? neighbour.part : neighbour.meeting?.part) ?? null });
  };
  settle(gap.low, gap.high, outLow, parts[0], 'capStart');
  settle(gap.high, gap.low, highSide(axis), parts.at(-1), 'capEnd');
  return parts;
}

// ---------------- names ----------------
const MEASURES = {
  straight: (q) => [q.widthUnits, q.lengthUnits, q.cornerEnd],
  L: (q) => [q.widthUnits, q.armA, q.armB, q.radius],
  T: (q) => ARMS.slice(0, 3).flatMap((arm) => [armWidth(q, arm), q[`arm${arm}`], q[`shift${arm}`]]),
  X: (q) => ARMS.flatMap((arm) => [armWidth(q, arm), q[`arm${arm}`], q[`shift${arm}`]]),
  bridge: (q) => [q.widthUnits, q.bridgeCross],
  reducer: (q) => [q.widthUnits, q.narrowUnits, q.narrowPlace, q.lengthUnits],
};
/** The written name, which stays while a part opens at the same places. The form is that of `isPartId` in project.js, and
 *  a change of it needs a new version of the project format. Equal names, which only an overlap has, get a number. */
function nameParts(parts) {
  const used = new Map();
  parts.sort((a, b) => drawnBefore(a.start, b.start));
  for (const part of parts) {
    const name = `${part.params.shape}@${part.cell},${part.turn}:${MEASURES[part.params.shape]({ ...DEFAULTS, ...part.params })}`;
    const number = (used.get(name) ?? 0) + 1;
    used.set(name, number);
    part.id = number > 1 ? `${name}~${number}` : name;
  }
}

// ---------------- edits ----------------
/** The wall height that the geometry makes over this floor. */
const liftedWall = ({ wallHeight, floorThickness }) => clampParams({ wallHeight, floorThickness }).wallHeight;
/** The thicknesses of an edit on a part that is no bridge. A thicker floor can lift its wall, never lower it. */
function applyThickness(part, edit) {
  const values = { ...part.params };
  for (const key of ['wallThickness', 'floorThickness', 'latches']) if (key in edit) values[key] = edit[key];
  values.wallHeight = liftedWall(values);
  part.params = compact(values);
}
/** The cells of each line under which a bridge passes: line -> set. */
function cellsOverBridges(parts) {
  const over = new Map();
  for (const { bridge } of parts) for (const [key, line] of bridge?.covered ?? []) {
    if (!over.has(line)) over.set(line, new Set());
    over.get(line).add(key);
  }
  return over;
}
/** The heights of a bridge as built, after all other parts have theirs. Its own floor stops where the cable would not
 *  pass any more; the edit itself stays as it was made. `lifted`: cell -> parts whose edit gave them a higher wall. */
function finishBridge(part, edit, lifted) {
  const { bridge, params: values } = part;
  for (const [key, line] of lifted.size ? bridge.covered : []) for (const above of lifted.get(key) ?? []) {
    if (above.lines.includes(line)) values.crossHeight = Math.max(values.crossHeight, above.params.wallHeight);
  }
  if (edit) {
    if ('wallThickness' in edit) values.wallThickness = edit.wallThickness;
    if ('floorThickness' in edit) values.floorThickness = Math.min(edit.floorThickness, thickestFloor(values.wallHeight, values.crossHeight));
    if ('latches' in edit) values.latches = edit.latches;
    values.wallHeight = liftedWall(values);
  }
  part.passage = shownPassage(values.wallHeight, values.crossHeight, values.floorThickness);
  part.params = compact(values);
}
function finish(parts, edits, shapeOf) {
  const editOf = new Map(edits.map((e) => [e.part, e])), lifted = new Map(), overBridges = cellsOverBridges(parts);
  for (const part of parts) {
    if (part.bridge) continue;
    const edit = editOf.get(part.id), { wallHeight } = part.params;
    if (edit) applyThickness(part, edit); else part.params = compact(part.params);
    const cellsOver = part.lines.map((line) => overBridges.get(line)).filter(Boolean);
    if (!edit && !cellsOver.length) continue;
    const { q, cells } = shapeOf(part.params, true), keys = onBoard(cells, part), isOver = (key) => cellsOver.some((set) => set.has(key));
    // a wall over a bridge stays: without it the two would meet
    if (cellsOver.length && keys.some(isOver)) part.overBridge = opensOver(q, part, isOver);
    if (!edit) continue;
    part.params = compact({ ...part.params, ...digitsFor(q, edit, part.overBridge) });
    if (q.wallHeight > wallHeight) for (const key of keys) pushTo(lifted, key, part);
  }
  for (const part of parts) if (part.bridge) finishBridge(part, editOf.get(part.id), lifted);
}

/** All parts of the routes, and the open and closed ends of these: { parts, ends }. An end is { line, start, out, plain,
 *  part }: `out` is the side it looks to, `plain` says that a straight part has it, so that it can be closed. */
export function partsOf({ meetings, stretches }, project, shapeOf) {
  const { wallThickness, floorThickness, turns } = project.settings, base = { wallThickness, floorThickness }, parts = [], ends = [];
  const add = (owner, part) => { owner.part = part; parts.push(part); }, held = heldByMeetings(stretches), round = turns === 'round';
  for (const meeting of meetings) {
    if (!canBuild(meeting)) continue;
    const part = meeting.kind === 'turn' ? turnPart(meeting, held.get(meeting), { ...base, round }) : junctionPart(meeting, held.get(meeting), base);
    part.block = meeting.block;
    add(meeting, part);
  }
  for (const stretch of stretches) for (const bridge of stretch.bridges) if (!bridge.why.length) add(bridge, bridgePart(bridge, stretch, base));
  // before the straights: a route can end in the last cell of a reducer
  for (const meeting of meetings) if (meeting.reducer) add(meeting, reducerPart(meeting.reducer, base));
  for (const stretch of stretches) for (const gap of stretch.gaps) parts.push(...straightParts(stretch, gap, project, base, ends));
  nameParts(parts);
  finish(parts, project.edits, shapeOf);
  return { parts, ends };
}
