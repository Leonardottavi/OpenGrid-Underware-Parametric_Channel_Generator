// What cannot be made or does not fit: two parts in one cell, parts off the board, open ends that differ or face a
// wall, and the bridges, turns and crossings that got no part.
// Every question about a cell goes through a map. Nothing here compares parts in pairs, because a file can stack
// hundreds of routes on the same cells.
import { SIDES, SIDE_NAMES, beside, byNumber, cellOf, cellsIn, faceOf, keyOf, opposite, pushTo } from './grid.js';
import { lostBlock } from './lines.js';
import { inOrder } from './crossings.js';
import { isChannel, openedFaces } from './shapes.js';

const KINDS = ['overlap', 'board', 'match', 'bridge', 'turn'];
const SAME_HEIGHT = 0.05 + 1e-9; // mm

const sortedKeys = (keys) => [...new Set(keys)].sort(byNumber);
/** Ids of lines, in the order drawn. */
const routesOf = (lines) => [...new Set(lines)].sort((a, b) => a.order - b.order).map((line) => line.id);
const inPlace = (parts) => [...new Set(parts)].sort((a, b) => a.place - b.place);
const linesIn = (parts) => parts.flatMap((p) => p.lines);
const blockKeys = (block) => cellsIn(...block).map(keyOf);

// ---------------- cells covered twice ----------------
/** Does one of the two parts go under the other in this cell, where their routes cross? Only a straight part or an arm
 *  leaves room for it. A block does not: it is as wide as the other lines that meet in it. */
function passesUnder(a, b, key) {
  const [part, over] = a.bridge ? [a, b] : [b, a];
  if (!part.bridge || over.bridge || over.placed) return false;
  const { axis, covered } = part.bridge, across = 1 - axis, at = cellOf(key)[across];
  return over.lines.includes(covered.get(key)) && (!over.block || at < over.block[across][0] || at > over.block[across][1]);
}
function doubledCells(partsAt) {
  const doubled = new Set();
  for (const [key, parts] of partsAt) if (parts.length > 1 && !(parts.length === 2 && passesUnder(...parts, key))) doubled.add(key);
  return doubled;
}
/** One problem for all doubled cells that touch along an edge. */
function overlaps(partsAt, doubled, report) {
  const seen = new Set();
  for (const start of doubled) {
    if (seen.has(start)) continue;
    const group = [start], parts = new Set();
    seen.add(start);
    for (const key of group) { // grows while it is read
      for (const part of partsAt.get(key)) parts.add(part);
      for (const side of SIDES) {
        const next = beside(key, side);
        if (doubled.has(next) && !seen.has(next)) { seen.add(next); group.push(next); }
      }
    }
    report('overlap', { routes: routesOf(linesIn([...parts])), parts: inPlace(parts), keys: sortedKeys(group) });
  }
}

// ---------------- off the board ----------------
/** One problem for each side and route, or placed part. A part of several routes counts for the one drawn first. */
function offBoard(parts, { cols, rows }, report) {
  const found = new Map();
  for (const part of parts) for (const key of part.keys) {
    const [column, row] = cellOf(key);
    const side = column < 0 ? 'left' : column >= cols ? 'right' : row < 0 ? 'top' : row >= rows ? 'bottom' : null;
    if (!side) continue;
    const who = `${side} ${part.placed ? 'part' : 'route'} ${part.placed ?? part.lines[0].id}`;
    if (!found.has(who)) found.set(who, { side, first: part, parts: new Set(), keys: [] });
    const entry = found.get(who);
    entry.parts.add(part);
    entry.keys.push(key);
  }
  for (const { side, first, parts: out, keys } of found.values()) {
    report('board', { routes: first.placed ? [] : [first.lines[0].id], parts: inPlace(out), keys: sortedKeys(keys), sides: [side] });
  }
}

// ---------------- open ends ----------------
/** Openings of other parts that face each open end, over an edge that no overlap touches: opening -> set. */
function facing(parts, doubled) {
  const openAt = new Map(), met = new Map(), openings = parts.flatMap((p) => p.openings);
  for (const o of openings) for (const key of o.keys) if (!doubled.has(key)) pushTo(openAt, faceOf(key, o.side), o);
  for (const o of openings) {
    const others = new Set();
    for (const key of o.keys) {
      if (doubled.has(key)) continue;
      for (const other of openAt.get(faceOf(beside(key, o.side), opposite(o.side))) ?? []) if (other.part !== o.part) others.add(other);
    }
    met.set(o, others);
  }
  return met;
}
function differences(a, b) {
  const what = [], sameSize = a.keys.length === b.keys.length;
  if (!sameSize) what.push('width');
  if (Math.abs(a.height - b.height) > SAME_HEIGHT) what.push('height');
  if (!a.exact || !b.exact || (sameSize && !a.keys.every((key) => b.keys.includes(beside(key, a.side))))) what.push('align');
  return what;
}
function mismatches(met, report) {
  for (const [a, others] of met) for (const b of others) {
    if (a.part.place > b.part.place) continue; // each pair once
    const what = differences(a, b), parts = [a.part, b.part];
    if (what.length) report('match', { routes: routesOf(linesIn(parts)), parts, keys: sortedKeys([...a.keys, ...b.keys]), what });
  }
}
/** Is there a wall of this part before an open end that looks into its cell `key` from the side `side`? */
function hasWall(part, key, side, height) {
  if (!isChannel(part.params.shape)) return false;
  if (openedFaces(part).has(faceOf(key, side))) return false; // opened in the editor
  if (!part.bridge) return true;
  // between two channels a bridge lies low, and an end that is no higher than these passes over it
  const { axis, crossings, first, last } = part.bridge, at = cellOf(key)[axis];
  const sunk = at > first && at < last && !crossings.some((c) => c.pass.at[axis] === at);
  return !sunk || height > part.q.crossHeight;
}
function endsAtWalls(ends, met, { partsAt, doubled }, report) {
  for (const { opening, routes } of ends) {
    if (met.get(opening).size) continue;
    const back = opposite(opening.side), walls = [];
    for (const key of opening.keys) {
      const next = beside(key, opening.side);
      if (doubled.has(key) || doubled.has(next)) continue;
      walls.push(...(partsAt.get(next) ?? []).filter((p) => p !== opening.part && hasWall(p, next, back, opening.height)));
    }
    if (!walls.length) continue;
    const [wall] = inPlace(walls);
    report('match', { routes: [...new Set([...routes, ...routesOf(wall.lines)])], parts: [opening.part, wall], keys: opening.keys, what: ['wall'] });
  }
}
/** The open ends that must not stop at a wall: those of routes, whichever part has them, and of a placed S, Y or ramp. */
function openEnds(parts, ends) {
  const found = [];
  for (const { part, out, line } of ends) {
    const opening = part?.openings.find((o) => o.side === out);
    if (opening) found.push({ opening, routes: [line.id] });
  }
  const own = parts.filter((p) => p.placed && ['S', 'Y', 'ramp'].includes(p.params.shape));
  for (const part of own) for (const opening of part.openings) found.push({ opening, routes: [] });
  return found;
}

// ---------------- what got no part ----------------
function failedBridges(stretches, passesAt, report) {
  for (const { bridges } of stretches) for (const { why, crossings, axis, band, first, last } of bridges) {
    if (!why.length) continue;
    const met = [...crossings].sort((a, b) => a.pass.line.order - b.pass.line.order || a.pass.index - b.pass.index), range = [first, last];
    report('bridge', {
      routes: [...new Set([...met.map((c) => c.pass.line.id), ...met.map((c) => c.over.line.id)])],
      keys: blockKeys(axis ? [band, range] : [range, band]),
      at: Math.min(...crossings.map((c) => c.pass.key)), why: inOrder(why),
    });
  }
  // a choice in a cell where no two lines cross
  for (const passes of passesAt.values()) for (const pass of passes) {
    if (pass.stuck) report('bridge', { routes: [...new Set([pass.line.id, pass.over.line.id])], keys: blockKeys(lostBlock(pass)), at: pass.key, why: ['notStraight'] });
  }
}
function failedMeetings(meetings, report) {
  for (const { kind, part, nothing, block, passes, at, first, lead } of meetings) {
    if (part || nothing || kind === 'joint') continue;
    const second = (first + 1) % 4, sides = kind === 'X' ? SIDES : lead.line.width > 1 ? [second] : [first, second];
    report('turn', {
      routes: routesOf(passes.map((p) => p.line)), keys: blockKeys(block), at: keyOf(at), sides: sides.map((side) => SIDE_NAMES[side]),
      what: [kind === 'X' ? 'crossing' : 'turn'], why: ['noCell'],
    });
  }
}

// ---------------- the list ----------------
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const compareProblems = (a, b) => a.near - b.near || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind)
  || compareText(a.routes.join(), b.routes.join()) || compareText(a.parts.join(), b.parts.join()) || compareText(a.sides.join(), b.sides.join());

/** `net`: the lines with their meetings and stretches; `parts` in the order of the layout, each with its `keys` (cells)
 *  and `openings` on the board; `ends`: those of the routes; `partsAt`: cell -> parts. */
export function problemsOf({ passesAt, meetings, stretches }, parts, ends, partsAt, board) {
  const found = [], near = (key) => {
    const [column, row] = cellOf(key);
    return keyOf([Math.max(0, Math.min(board.cols - 1, column)), Math.max(0, Math.min(board.rows - 1, row))]);
  };
  const report = (kind, { routes, parts: involved = [], keys, at = keys[0], sides = [], what = [], why = [] }) => {
    found.push({ kind, routes, parts: involved.map((p) => p.id), keys, near: near(at), sides, what, why });
  };
  const doubled = doubledCells(partsAt), met = facing(parts, doubled);
  overlaps(partsAt, doubled, report);
  offBoard(parts, board, report);
  mismatches(met, report);
  endsAtWalls(openEnds(parts, ends), met, { partsAt, doubled }, report);
  failedBridges(stretches, passesAt, report);
  failedMeetings(meetings, report);

  const used = new Map();
  return found.sort(compareProblems).map(({ kind, routes, parts: ids, keys, near: key, sides, what, why }) => {
    const at = cellOf(key), name = kind === 'overlap' ? `overlap@${cellOf(keys[0])}` : `${kind}@${at}:${[...routes, ...ids].join('+')}`;
    const number = (used.get(name) ?? 0) + 1;
    used.set(name, number);
    return { id: number > 1 ? `${name}~${number}` : name, kind, routes, parts: ids, cells: keys.map(cellOf), at, sides, what, why };
  });
}
