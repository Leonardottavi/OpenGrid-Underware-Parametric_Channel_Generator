// The layout of a project: which parts its drawn routes need, where every part lies, and what does not fit.
// Parts are never stored. They follow from the project alone, so the plan, the parts list and the 3D view read one
// result. A project is not changed in place, so its layout is remembered for the object. Nothing here knows a page, the
// engine or the storage, and nothing is written to the project.
// The way through is one pass over the files in layout/:
//   grid       cells, sides and quarter turns
//   lines      routes as cells, and what joins or turns in a cell
//   stretches  the straight channel between these, bridges in it, who gets the free cells, and where a reducer lies
//   crossings  what every choice at a crossing would give
//   parts      parts with their names, then the edits stored for those names
//   shapes     one part by itself: cells, open ends, places on its walls, its transform
//   problems   what is covered twice, off the board, does not meet or cannot be made
import { axisOf, byNumber, cellOf, keyOf, pushTo } from './layout/grid.js';
import { bandOf, isStraight, linesOf, meet } from './layout/lines.js';
import { armAt, drawnView, measureBridge, noteArm, settleJoints, shareOut, stretchesOf } from './layout/stretches.js';
import { junctionsOf } from './layout/crossings.js';
import { partsOf } from './layout/parts.js';
import { onBoard, shapeBook } from './layout/shapes.js';
import { problemsOf } from './layout/problems.js';
export { placement, places } from './layout/shapes.js';

/** The lines with everything decided but the parts. */
function netOf(project) {
  const lines = linesOf(project), { passesAt, meetings } = meet(lines, project.crossings), view = drawnView(passesAt), arms = new Map();
  const stretches = stretchesOf(lines, view);
  for (const stretch of stretches) Object.assign(stretch, shareOut(stretch, view));
  for (const { meeting, reducer = null, room = null } of settleJoints(stretches, view)) Object.assign(meeting, { reducer, room });
  for (const { low, high, gaps, bridges } of stretches) {
    if (low.meeting) low.meeting.taken[low.side] = gaps[0].lowTakes;
    if (high.meeting) high.meeting.taken[high.side] = gaps.at(-1).highTakes;
    for (const bridge of bridges) for (const { pass } of bridge.crossings) pass.bridge = bridge;
  }
  for (const meeting of meetings) for (const side of meeting.sides ?? []) noteArm(arms, meeting, side);
  // heights last: a bridge that is refused for them gives its cells back, and no other part changes
  const { floorThickness } = project.settings;
  for (const { bridges } of stretches) for (const bridge of bridges) measureBridge(bridge, view, (crossing, key, axis) => armAt(arms, key, axis), floorThickness);
  return { lines, passesAt, meetings, stretches, view, arms, settings: project.settings };
}

/** Gives a part its cells and open ends on the board. */
function lay(part, shapeOf) {
  const { q, cells, ends, solid } = shapeOf(part.params, !part.placed);
  part.keys = onBoard(cells, part);
  part.openings = ends.map((end) => ({ side: (end.side + part.turn) % 4, keys: onBoard(end.cells, part), height: end.height, exact: end.exact, part }))
    .sort((a, b) => a.side - b.side || a.keys[0] - b.keys[0]);
  part.solid = solid;
  part.q = q; // `params` leaves out what is as usual
  return part;
}

/** Equal parts share a row, built in the form of its first part. */
function rowsOf(parts) {
  const rows = new Map();
  for (const part of parts) {
    if (!rows.has(part.solid)) rows.set(part.solid, { id: part.id, params: part.params, parts: [], number: 0 });
    const row = rows.get(part.solid);
    row.parts.push(part.id);
    row.number++;
    part.rowId = row.id;
  }
  return [...rows.values()];
}

/** The straight pieces of a line, from corner to corner: pairs of passes. A point in the middle of one is no corner. */
function piecesOf({ passes }) {
  const corners = passes.filter((p, i) => i === 0 || i === passes.length - 1 || !isStraight(p));
  return corners.length < 2 ? [[passes[0], passes[0]]] : corners.slice(1).map((to, i) => [corners[i], to]);
}
function routesOf(lines, ends) {
  const possible = new Set(ends.filter((e) => e.plain).map((e) => `${e.line.id} ${e.start}`));
  return lines.map((line) => {
    const pieces = piecesOf(line), end = (key, start) => ({ closed: !!line.route[key], possible: possible.has(`${line.id} ${start}`) });
    return {
      id: line.id, number: line.order + 1, cells: line.passes.length, turns: pieces.length - 1,
      stretches: pieces.map(([from, to]) => ({ from: [...from.at], to: [...to.at] })),
      ends: { start: end('closeStart', true), end: end('closeEnd', false) },
    };
  });
}

/** The cells of the bands of a line, with the blocks at its turns. */
function bandKeys(line) {
  const keys = new Set(), pieces = piecesOf(line).map(([from, to]) => {
    const heading = from.ahead ?? 2, axis = axisOf(heading);
    return { axis, range: [from.at[axis], to.at[axis]].sort(byNumber), band: bandOf(line, from.at[1 - axis], heading) };
  });
  pieces.forEach(({ axis, range, band }, i) => {
    const beside = [pieces[i - 1], pieces[i + 1]].filter(Boolean).map((p) => p.band);
    const first = Math.min(range[0], ...beside.map((b) => b[0])), last = Math.max(range[1], ...beside.map((b) => b[1]));
    for (let a = first; a <= last; a++) for (let b = band[0]; b <= band[1]; b++) keys.add(keyOf(axis ? [b, a] : [a, b]));
  });
  return keys;
}
/** What lies in a cell. The map is made at the first question, because the bands of a heavy project have very many cells. */
function lookup(lines, parts, junctions, problems) {
  let things = null;
  const collect = () => {
    things = new Map();
    const note = (kind, id, keys) => { for (const key of keys) pushTo(things, key, { kind, id }); };
    for (const line of lines) note('route', line.id, bandKeys(line));
    for (const part of parts) if (part.placed) note('part', part.id, part.keys);
    for (const junction of junctions) note('junction', junction.id, [keyOf(junction.cell)]);
    for (const problem of problems) note('problem', problem.id, new Set([...problem.cells, problem.at].map(keyOf)));
  };
  return (column, row) => {
    if (!things) collect();
    return (things.get(keyOf([column, row])) ?? []).map((thing) => ({ ...thing }));
  };
}

/** What a part comes from. Only a reducer names the two routes that it joins, whose shared cell can be in another part. */
function originOf({ placed, lines, reducer }) {
  if (placed) return { placed };
  const routes = lines.map((line) => line.id);
  return reducer ? { routes, wider: reducer.wider.id, narrower: reducer.narrower.id } : { routes };
}
/** A part as the page sees it. `overBridge`: the whole-cell openings, as an edit names them, that have no effect on this
 *  part because a bridge passes under it there. */
const shown = ({ id, rowId, params, turn, cell, keys, lines, placed, reducer, sharpForRoom, passage, overBridge, openings }) => ({
  id, rowId, params, turn, cell: [...cell], cells: keys.map(cellOf), from: originOf({ placed, lines, reducer }),
  sharpForRoom, passage, overBridge,
  openings: openings.map((o) => ({ side: o.side, cells: o.keys.map(cellOf), height: o.height, exact: o.exact })), fixed: !placed,
});

function layoutOf(project) {
  const net = netOf(project), shapeOf = shapeBook(), { parts, ends } = partsOf(net, project, shapeOf);
  for (const { id, params, turn, cell } of project.parts) {
    parts.push({ id, placed: id, params, turn, cell, lines: [], block: null, sharpForRoom: false, bridge: null, reducer: null, passage: null, overBridge: [] });
  }
  for (const part of parts) lay(part, shapeOf);
  parts.sort((a, b) => a.keys[0] - b.keys[0] || (a.id < b.id ? -1 : 1));
  const partsAt = new Map();
  parts.forEach((part, place) => {
    part.place = place;
    for (const key of part.keys) pushTo(partsAt, key, part);
  });
  const rows = rowsOf(parts), junctions = junctionsOf(net.passesAt, net), problems = problemsOf(net, parts, ends, partsAt, project.board);
  return {
    parts: parts.map(shown), rows, routes: routesOf(net.lines, ends), junctions, problems, total: parts.length, at: lookup(net.lines, parts, junctions, problems),
  };
}

const layouts = new WeakMap();
/** The layout of a project, the same object each time it is asked for the same project. */
export function derive(project) {
  let layout = layouts.get(project);
  if (!layout) layouts.set(project, layout = layoutOf(project));
  return layout;
}

/** The project without the edits whose part is gone, and which of these parts `before` had: { project, dropped }.
 *  A drag asks this at every cell, so without edits nothing is derived. */
export function prune(project, before) {
  if (!project.edits.length) return { project, dropped: [] };
  const layout = derive(project), present = new Set(layout.parts.map((p) => p.id)), gone = project.edits.filter((e) => !present.has(e.part));
  if (!gone.length) return { project, dropped: [] };
  const had = new Set(before ? derive(before).parts.map((p) => p.id) : []);
  const pruned = { ...project, edits: project.edits.filter((e) => present.has(e.part)) };
  layouts.set(pruned, layout); // an edit without a part changes nothing
  return { project: pruned, dropped: gone.map((e) => e.part).filter((id) => had.has(id)) };
}
