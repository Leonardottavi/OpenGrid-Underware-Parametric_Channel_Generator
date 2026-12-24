// The project: its text format, the reader of that text, and every change of a project.
// No page and no storage here. A project is never changed in place: each change gives a new one, so undo is a
// list of references. A text comes from outside, so the reader copies known fields into new objects, looks only
// at the text's own keys, checks the limits before it builds anything of their size, and never throws.
// The page's changes pass the same readers, so what the app writes reads back without damage.
import { DEFAULTS, clampParams } from '../geometry.js';

const FORMAT = 'underware-project';
// Goes up when a stored value changes its meaning, a default or the order of exits and openings included.
const VERSION = 1;

export const MAX = { bytes: 6e6, text: 2e6, routes: 300, parts: 300, points: 4000, cells: 10000, crossings: 1000, edits: 2000 };
const MAX_PLACES = 200, MAX_NAME = 80, MAX_PARAM = 128, MAX_PART_ID = 40;
const GRID = 60;                          // largest board, in cells each way
const TURNS = ['round', 'sharp'];
const PLACED = ['S', 'Y', 'ramp', 'hub', 'hook', 'holder', 'winder'];

const START_NAME = 'Project';
const START_BOARD = { cols: 12, rows: 8 };
const START = {
  width: DEFAULTS.widthUnits, wallHeight: DEFAULTS.wallHeight, wallThickness: DEFAULTS.wallThickness,
  floorThickness: DEFAULTS.floorThickness, turns: TURNS[0], longest: 8,
};

// ---------------- reading single values ----------------
// `note` is called once for each value that is not used as it was given.
const ignore = () => {};
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Only what the object itself holds: a text can have keys that every object inherits, such as `constructor`. */
const own = (o, key) => (Object.hasOwn(o, key) ? o[key] : undefined);
const near = (v, lo, hi) => Math.max(lo, Math.min(hi, v)) + 0; // + 0: there is no -0 in a project
const isWhole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function noteUnknown(o, known, note) {
  for (const key of Object.keys(o)) if (!known.includes(key)) note();
}
/** A number within its limits, or `other` when it is none. */
function number(v, lo, hi, other, note) {
  if (!Number.isFinite(v)) { note(); return other; }
  const n = near(v, lo, hi);
  if (n !== v) note();
  return n;
}
function whole(v, lo, hi, other, note) {
  if (!Number.isFinite(v)) { note(); return other; }
  const n = near(Math.round(v), lo, hi);
  if (n !== v) note();
  return n;
}
/** Set a field that may be absent; `read` gives undefined for a value that cannot be used. */
function optional(to, from, key, read) {
  const v = own(from, key);
  if (v === undefined) return;
  const got = read(v);
  if (got !== undefined) to[key] = got;
}
/** A field with one value to store. `usual` says what its absence says, so it is not stored and is no fault. */
const choice = (stored, usual, note) => (v) => {
  if (v === stored) return stored;
  if (v !== usual) note();
  return undefined;
};
const thickness = (note) => (v) => number(v, 1.2, 5, undefined, note);
/** The lowest wall is the limit of clampParams, which hangs on the floor. */
const wallHeight = (v, floor, other, note) => number(v, floor + 5, 80, other, note);

function readName(v, note) {
  if (typeof v !== 'string') { note(); return START_NAME; }
  let name = v.replace(/\p{Cc}/gu, '');
  // a cut must not leave half of a character that takes two places
  if (name.length > MAX_NAME) name = name.slice(0, MAX_NAME).replace(/[\uD800-\uDBFF]$/, '');
  name ||= START_NAME;
  if (name !== v) note();
  return name;
}
function readBoard(v, note) {
  const from = isObject(v) ? v : {};
  noteUnknown(from, Object.keys(START_BOARD), note);
  return {
    cols: whole(own(from, 'cols'), 1, GRID, START_BOARD.cols, note),
    rows: whole(own(from, 'rows'), 1, GRID, START_BOARD.rows, note),
  };
}
function readSettings(v, note) {
  const from = isObject(v) ? v : {};
  noteUnknown(from, Object.keys(START), note);
  const floorThickness = number(own(from, 'floorThickness'), 1.2, 5, START.floorThickness, note);
  const turns = own(from, 'turns');
  if (!TURNS.includes(turns)) note();
  return {
    width: whole(own(from, 'width'), 1, 6, START.width, note),
    wallHeight: wallHeight(own(from, 'wallHeight'), floorThickness, START.wallHeight, note),
    wallThickness: number(own(from, 'wallThickness'), 1.2, 5, START.wallThickness, note),
    floorThickness,
    turns: TURNS.includes(turns) ? turns : START.turns,
    longest: whole(own(from, 'longest'), 1, 12, START.longest, note),
  };
}
const isCell = (v) => Array.isArray(v) && v.length === 2 && v.every((n) => isWhole(n, 0, GRID - 1));
const cellOf = ([x, y]) => [x + 0, y + 0];
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

// ---------------- ids ----------------
const isId = (v) => typeof v === 'string' && /^[a-z0-9]{1,16}$/.test(v);
/** Gives ids that are not in `taken`. It goes on counting, because a file can hold very many ids. */
function freeIds(taken, letter) {
  let n = 0;
  return () => { do n++; while (taken.has(letter + n)); return letter + n; };
}
/** The ids of a list in a text: the first entry keeps a repeated one, the others get an id that is nowhere in the
 *  text (`named`: ids that something else in it refers to), so that no reference moves to another thing. */
function idReader(list, letter, named = []) {
  const written = list.map((x) => (isObject(x) ? own(x, 'id') : undefined)).filter(isId);
  const free = freeIds(new Set([...written, ...named]), letter), seen = new Set();
  return (id, note) => {
    if (isId(id) && !seen.has(id)) { seen.add(id); return id; }
    note();
    return free();
  };
}

const NUM = '(?:0|-?[1-9]\\d?)', nums = (n) => Array(n).fill(NUM).join(',');
const PART_ID = new RegExp(`^(?:(?:straight@${NUM},${NUM},[0-3]:${nums(2)},(?:none|left|right))`
  + `|(?:L@${NUM},${NUM},[0-3]:${nums(4)})|(?:T@${NUM},${NUM},[0-3]:${nums(9)})|(?:X@${NUM},${NUM},[0-3]:${nums(12)})`
  + `|(?:bridge@${NUM},${NUM},[0-3]:${nums(2)})|(?:reducer@${NUM},${NUM},[0-3]:${nums(4)}))(?:~(?:[2-9]|[1-9]\\d{1,3}))?$`);
/** The written name of a part made by a route, e.g. straight@3,3,0:1,2,right. Each part has one way to write it,
 *  because an edit is found by this text. */
export const isPartId = (text) => typeof text === 'string' && text.length <= MAX_PART_ID && PART_ID.test(text);

// ---------------- the entries of the four lists ----------------
const ROUTE_KEYS = ['id', 'points', 'width', 'wallHeight', 'extra', 'closeStart', 'closeEnd'];
const CROSSING_KEYS = ['cell', 'under', 'over', 'along'];
const PART_KEYS = ['id', 'cell', 'turn', 'params'];
const EDIT_KEYS = ['part', 'exits', 'opens', 'wallThickness', 'floorThickness', 'latches'];

/** Does the way a, b, c go straight back at b? */
const turnsBack = (a, b, c) => (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0;
/** The points of a route, or null. A line that is no route is not repaired: any repair would be a guess. */
function readPoints(v) {
  if (!Array.isArray(v) || !v.length || !v.every(isCell)) return null;
  for (let i = 1; i < v.length; i++) {
    if ((v[i][0] === v[i - 1][0]) === (v[i][1] === v[i - 1][1])) return null; // slanted, or the same cell again
    if (i > 1 && turnsBack(v[i - 2], v[i - 1], v[i])) return null;
  }
  return v.map(cellOf);
}
const countCells = (points) => points.reduce((n, [x, y], i) => (i ? n + Math.abs(x - points[i - 1][0]) + Math.abs(y - points[i - 1][1]) : 1), 0);

function readRoute(x, id, points, floor, note) {
  const route = { id, points };
  noteUnknown(x, ROUTE_KEYS, note);
  optional(route, x, 'width', (v) => whole(v, 1, 6, undefined, note));
  optional(route, x, 'wallHeight', (v) => wallHeight(v, floor, undefined, note));
  optional(route, x, 'extra', choice('left', 'right', note));
  for (const key of ['closeStart', 'closeEnd']) optional(route, x, key, choice(true, false, note));
  return route;
}

/** What is stored of the parameters of a placed part. Values that say no more than a default are left out by the
 *  same rule as in a link (`toHash` in state.js, which cannot be imported here: it reads the stored lists). One case
 *  is stricter: ones beside a holderMount that says less are a choice, and without them other rails would be built. */
function readParams(from, note) {
  const given = {};
  for (const key of Object.keys(from)) {
    const v = from[key], d = own(DEFAULTS, key);
    const usable = d !== undefined && key !== 'pitch' && key !== 'edgeGap' && typeof v === typeof d
      && (typeof v !== 'number' || Number.isFinite(v)) && (typeof v !== 'string' || v.length <= MAX_PARAM);
    if (usable) given[key] = typeof v === 'number' ? v + 0 : v;
    else note();
  }
  const q = clampParams(given), stored = {};
  const fewer = q.holderMount > 0 && q.holderMount < q.holderSlots.length;
  const zeros = (key, v) => /^(exits|opens)/.test(key) && /^0*$/.test(v);
  const ones = (key, v) => /^(holder|winder)Slots$/.test(key) && /^1*$/.test(v) && !(key === 'holderSlots' && fewer);
  for (const key of Object.keys(DEFAULTS)) {
    if (key === 'pitch' || key === 'edgeGap') continue;
    const usual = (v) => v === DEFAULTS[key] || zeros(key, v) || ones(key, v), v = q[key], left = usual(v);
    if (!left) stored[key] = typeof v === 'number' ? v + 0 : v;
    // a value changed by the limits counts, but not one that said "as usual" and still does
    if (Object.hasOwn(given, key) && given[key] !== v && !(left && usual(given[key]))) note();
  }
  return stored;
}
export const placedParams = (params) => readParams(params, ignore);

const canPlace = (x) => isObject(x) && isCell(own(x, 'cell')) && isObject(own(x, 'params')) && PLACED.includes(own(x.params, 'shape'));
function readPart(x, id, note) {
  noteUnknown(x, PART_KEYS, note);
  return { id, cell: cellOf(x.cell), turn: whole(own(x, 'turn'), 0, 3, 0, note), params: readParams(x.params, note) };
}

/** Places on the walls of a part: [x, y, side], in half cells of the part's own frame. */
function readPlaces(v, note) {
  if (!Array.isArray(v)) { note(); return undefined; }
  const places = [], seen = new Set();
  for (const p of v) {
    const usable = Array.isArray(p) && p.length === 3 && isWhole(p[0], -99, 99) && isWhole(p[1], -99, 99) && isWhole(p[2], 0, 3);
    const place = usable ? p.map((n) => n + 0) : null, key = place?.join();
    if (!place || seen.has(key) || places.length >= MAX_PLACES) { note(); continue; }
    seen.add(key);
    places.push(place);
  }
  return places;
}
function readEdit(x, note) {
  const edit = { part: x.part };
  noteUnknown(x, EDIT_KEYS, note);
  for (const key of ['exits', 'opens']) optional(edit, x, key, (v) => readPlaces(v, note));
  for (const key of ['wallThickness', 'floorThickness']) optional(edit, x, key, thickness(note));
  optional(edit, x, 'latches', choice(false, true, note));
  return edit;
}

// ---------------- crossings ----------------
const cellKey = ([x, y]) => y * GRID + x; // in the order of rows, then columns
const lines = new WeakMap();
/** The cells of a route: key -> how often it passes there and which way. Kept, because routes never change in place.
 *  Only for a route within the limits: this list is as long as the route. */
function cellsOf({ points }) {
  let cells = lines.get(points);
  if (cells) return cells;
  cells = new Map();
  const at = (x, y) => {
    const key = cellKey([x, y]);
    if (!cells.has(key)) cells.set(key, { times: 0, row: false, column: false });
    return cells.get(key);
  };
  let [x, y] = points[0];
  at(x, y).times++;
  if (points.length === 1) at(x, y).column = true; // a route of one cell runs from top to bottom
  for (const [tx, ty] of points.slice(1)) {
    const way = ty === y ? 'row' : 'column';
    at(x, y)[way] = true;
    while (x !== tx || y !== ty) {
      x += Math.sign(tx - x);
      y += Math.sign(ty - y);
      const cell = at(x, y);
      cell.times++;
      cell[way] = true;
    }
  }
  lines.set(points, cells);
  return cells;
}
/** Do two routes share this cell? A route with itself: does it pass there twice? */
const meet = (a, b, key) => (a.id === b.id ? cellsOf(a).get(key)?.times > 1 : cellsOf(a).has(key) && cellsOf(b).has(key));
const pairOf = (c) => [c.under, c.over].sort().join();
const choiceKey = (c) => `${c.cell} ${pairOf(c)}`;

/** The choice at a crossing as it is stored, or null. `routes`: id -> route. */
function readCrossing(x, routes) {
  const cell = own(x, 'cell'), under = own(x, 'under'), over = own(x, 'over'), along = own(x, 'along');
  const a = routes.get(under), b = routes.get(over);
  if (!a || !b || !isCell(cell) || !['row', 'column'].includes(along) || !meet(a, b, cellKey(cell))) return null;
  return { cell: cellOf(cell), under, over, along };
}

/** The choices after `next` took the place of the route with its id in `before` (id -> route): each stays at its cell
 *  while its routes still share it, else goes to the nearest crossing that was not there before, else ends. */
function carryChoices(crossings, before, next) {
  const after = new Map(before).set(next.id, next);
  const moves = (c) => (c.under === next.id || c.over === next.id) && !meet(after.get(c.under), after.get(c.over), cellKey(c.cell));
  const taken = new Map(); // two routes -> the cells where they have a choice
  const take = (c) => { const pair = pairOf(c); taken.set(pair, (taken.get(pair) ?? new Set()).add(cellKey(c.cell))); };
  for (const c of crossings) if (!moves(c)) take(c);
  /** `along` tells how the route below runs, also when that has changed; in a corner it runs both ways. */
  const settle = (c) => {
    const runs = cellsOf(after.get(c.under)).get(cellKey(c.cell));
    return runs[c.along] ? c : { ...c, along: runs.row ? 'row' : 'column' };
  };
  const goOn = (c) => {
    const a = after.get(c.under), b = after.get(c.over), full = taken.get(pairOf(c));
    let best = null;
    for (const key of cellsOf(a).keys()) {
      const cell = [key % GRID, Math.floor(key / GRID)], far = Math.abs(cell[0] - c.cell[0]) + Math.abs(cell[1] - c.cell[1]);
      if (best && (far > best.far || (far === best.far && key > best.key))) continue;
      if (meet(a, b, key) && !full?.has(key) && !meet(before.get(c.under), before.get(c.over), key)) best = { cell, far, key };
    }
    if (!best) return [];
    const moved = { ...c, cell: best.cell };
    take(moved);
    return [settle(moved)];
  };
  return crossings.flatMap((c) => {
    if (c.under !== next.id && c.over !== next.id) return [c];
    return moves(c) ? goOn(c) : [settle(c)];
  });
}

// ---------------- reading and writing the text ----------------
const PROJECT_KEYS = ['format', 'version', 'name', 'board', 'settings', 'routes', 'crossings', 'parts', 'edits'];

/** Reads the text of a file, of the kept copy or of another tab: { error } or { project, damage, clean }. */
export function readProject(text) {
  if (typeof text !== 'string' || text.length > MAX.text) return { error: 'unusable' };
  let file;
  try { file = JSON.parse(text); } catch { return { error: 'unusable' }; }
  if (!isObject(file) || own(file, 'format') !== FORMAT) return { error: 'unusable' };
  const version = own(file, 'version');
  if (!Number.isInteger(version) || version < 1) return { error: 'unusable' };
  // Refused whole: a part of it would lose the rest at the next automatic save.
  if (version > VERSION) return { error: 'newer' };

  const damage = { routes: 0, parts: 0, values: 0 }, note = () => { damage.values++; };
  noteUnknown(file, PROJECT_KEYS, note);
  const [routesIn, crossingsIn, partsIn, editsIn] = ['routes', 'crossings', 'parts', 'edits'].map((key) => {
    const list = own(file, key);
    if (Array.isArray(list)) return list;
    note();
    return [];
  });
  const name = readName(own(file, 'name'), note), board = readBoard(own(file, 'board'), note);
  const settings = readSettings(own(file, 'settings'), note);

  const routes = [], byId = new Map(); // id in the text -> its first route, null when that was left out
  const named = crossingsIn.filter(isObject).flatMap((c) => [own(c, 'under'), own(c, 'over')]).filter(isId);
  const routeId = idReader(routesIn, 'r', named);
  let points = 0, cells = 0;
  for (const x of routesIn) {
    const line = isObject(x) ? readPoints(own(x, 'points')) : null, length = line ? countCells(line) : 0;
    if (!line || routes.length >= MAX.routes || points + line.length > MAX.points || cells + length > MAX.cells) {
      damage.routes++;
      const id = isObject(x) ? own(x, 'id') : undefined;
      if (isId(id) && !byId.has(id)) { routeId(id, ignore); byId.set(id, null); }
      continue;
    }
    const route = readRoute(x, routeId(own(x, 'id'), note), line, settings.floorThickness, note);
    points += line.length;
    cells += length;
    routes.push(route);
    byId.set(route.id, route);
  }

  const crossings = [], chosen = new Set();
  for (const x of crossingsIn) {
    if (isObject(x) && [own(x, 'under'), own(x, 'over')].some((id) => byId.get(id) === null)) continue; // went with its route
    const c = isObject(x) && crossings.length < MAX.crossings ? readCrossing(x, byId) : null;
    if (!c || chosen.has(choiceKey(c))) { note(); continue; }
    noteUnknown(x, CROSSING_KEYS, note);
    chosen.add(choiceKey(c));
    crossings.push(c);
  }

  const parts = [], partId = idReader(partsIn, 'p');
  for (const x of partsIn) {
    if (parts.length < MAX.parts && canPlace(x)) parts.push(readPart(x, partId(own(x, 'id'), note), note));
    else damage.parts++;
  }

  const edits = [], edited = new Set();
  for (const x of editsIn) {
    const part = isObject(x) ? own(x, 'part') : undefined;
    if (!isPartId(part) || edited.has(part) || edits.length >= MAX.edits) { note(); continue; }
    edited.add(part);
    edits.push(readEdit(x, note));
  }
  const project = { name, board, settings, routes, crossings, parts, edits };
  // Repairs and start values can make the text longer than it came. Such a project could be kept, but not opened again.
  if (writeProject(project).length > MAX.text) return { error: 'unusable' };
  return { project, damage, clean: !damage.routes && !damage.parts && !damage.values };
}

/** The size is checked first, so that the text of a huge file is never loaded. */
export async function readProjectFile(file) {
  if (file.size > MAX.bytes) return { error: 'unusable' };
  let text;
  try { text = await file.text(); } catch { return { error: 'unusable' }; } // gone or not readable any more
  return readProject(text);
}

/** The same text in the browser and in a file. */
export function writeProject({ name, board, settings, routes, crossings, parts, edits }) {
  return JSON.stringify({ format: FORMAT, version: VERSION, name, board, settings, routes, crossings, parts, edits });
}
/** Would both be written as the same text? Only what a change made anew is written out for it, because a drag asks
 *  this at every move of the pointer. */
export function sameProject(a, b) {
  const equal = (x, y) => x === y || JSON.stringify(x) === JSON.stringify(y);
  const equalList = (x, y) => x === y || (x.length === y.length && x.every((v, i) => equal(v, y[i])));
  return equal(a.name, b.name) && equal(a.board, b.board) && equal(a.settings, b.settings)
    && ['routes', 'crossings', 'parts', 'edits'].every((key) => equalList(a[key], b[key]));
}

// ---------------- changes ----------------
// The project comes back as it was for a route without usable points, a placed part without a usable shape or cell,
// a crossing that its routes do not have, and an edit whose part id is malformed. Other values are brought within
// their limits or left out, as in a text. The caller gives objects; that is not checked.
export function newProject({ name, cols, rows } = {}) {
  return { name: readName(name, ignore), board: readBoard({ cols, rows }, ignore), settings: { ...START }, routes: [], crossings: [], parts: [], edits: [] };
}
export const setName = (project, text) => ({ ...project, name: readName(text, ignore) });
/** Routes and parts stay as they are, also off the board: a larger board shows them again. */
export const setBoard = (project, patch) => ({ ...project, board: readBoard({ ...project.board, ...patch }, ignore) });
export function setSettings(project, patch) {
  const settings = readSettings({ ...project.settings, ...patch }, ignore);
  // a thicker floor lifts the lowest wall, for the routes with a height of their own too
  const routes = project.routes.map((r) => readRoute(r, r.id, r.points, settings.floorThickness, ignore));
  return { ...project, settings, routes };
}

const replaced = (list, old, next) => list.map((x) => (x === old ? next : x));
const idFor = (list, id, letter) => {
  const taken = new Set(list.map((x) => x.id));
  return isId(id) && !taken.has(id) ? id : freeIds(taken, letter)();
};

export function addRoute(project, route) {
  const points = readPoints(route.points);
  if (!points) return project;
  const id = idFor(project.routes, route.id, 'r');
  return { ...project, routes: [...project.routes, readRoute(route, id, points, project.settings.floorThickness, ignore)] };
}
/** A field that is undefined in the patch is taken away: the route follows the project again. */
export function setRoute(project, id, patch) {
  const old = project.routes.find((r) => r.id === id), points = old && readPoints('points' in patch ? patch.points : old.points);
  if (!points) return project;
  const next = readRoute({ ...old, ...patch }, id, points, project.settings.floorThickness, ignore);
  const byId = new Map(project.routes.map((r) => [r.id, r]));
  const crossings = 'points' in patch ? carryChoices(project.crossings, byId, next) : project.crossings;
  return { ...project, routes: replaced(project.routes, old, next), crossings };
}
export function removeRoute(project, id) {
  return { ...project, routes: project.routes.filter((r) => r.id !== id), crossings: project.crossings.filter((c) => c.under !== id && c.over !== id) };
}

export function addPart(project, part) {
  return canPlace(part) ? { ...project, parts: [...project.parts, readPart(part, idFor(project.parts, part.id, 'p'), ignore)] } : project;
}
export function setPart(project, id, patch) {
  const old = project.parts.find((x) => x.id === id), part = { ...old, ...patch };
  return old && canPlace(part) ? { ...project, parts: replaced(project.parts, old, readPart(part, id, ignore)) } : project;
}
export const removePart = (project, id) => ({ ...project, parts: project.parts.filter((x) => x.id !== id) });

/** What passes under at a crossing. `under: null` joins its routes again. */
export function setCrossing(project, crossing) {
  if (crossing.under === null) return { ...project, crossings: project.crossings.filter((c) => !same(c.cell, crossing.cell)) };
  const next = readCrossing(crossing, new Map(project.routes.map((r) => [r.id, r])));
  if (!next) return project;
  const old = project.crossings.find((c) => choiceKey(c) === choiceKey(next));
  return { ...project, crossings: old ? replaced(project.crossings, old, next) : [...project.crossings, next] };
}
/** The whole edit of one part of a route; null takes it away. */
export function setEdit(project, partId, edit) {
  if (edit === null) return { ...project, edits: project.edits.filter((e) => e.part !== partId) };
  if (!isPartId(partId)) return project;
  const next = readEdit({ ...edit, part: partId }, ignore), old = project.edits.find((e) => e.part === partId);
  return { ...project, edits: old ? replaced(project.edits, old, next) : [...project.edits, next] };
}

/** The first limit that a project goes over. The text comes last, because it has to be written to be measured. */
function overLimit(project) {
  const sum = (count) => project.routes.reduce((n, r) => n + count(r.points), 0);
  const sizes = {
    routes: () => project.routes.length, parts: () => project.parts.length, points: () => sum((p) => p.length), cells: () => sum(countCells),
    crossings: () => project.crossings.length, edits: () => project.edits.length, text: () => writeProject(project).length,
  };
  return Object.keys(sizes).find((limit) => sizes[limit]() > MAX[limit]);
}
export function tryChange(project, fn) {
  const next = fn(project), limit = overLimit(next);
  return limit ? { ok: false, limit, project } : { ok: true, project: next };
}

// ---------------- drawing and reshaping ----------------
/** Go straight on to a cell in line with the end. Going back takes cells away, further back than the last turn
 *  too, so a line never lies over itself forth and back, and has no point inside a straight stretch it makes. */
function go(points, to) {
  const line = [...points];
  while (line.length > 1 && turnsBack(line.at(-2), line.at(-1), to)) line.pop();
  const end = line.at(-1);
  if (same(end, to)) return line;
  const goesOn = line.length > 1 && (line.at(-2)[0] === end[0]) === (end[0] === to[0]);
  return [...(goesOn ? line.slice(0, -1) : line), to];
}
/** The same line with a point at each turn only, and nothing that goes forth and back. */
const straighten = (points) => points.slice(1).reduce(go, [points[0]]);
const onBoard = ([x, y], { cols, rows }) => [near(Math.round(x), 0, cols - 1), near(Math.round(y), 0, rows - 1)];

/** The drawn line after the pointer went to a cell: straight on, or with one turn, along the longer side first. */
export function routeTo(points, cell, board) {
  const [x, y] = points.at(-1), to = onBoard(cell, board);
  const alongRow = [to[0], y], alongColumn = [x, to[1]];
  const corners = Math.abs(to[0] - x) >= Math.abs(to[1] - y) ? [alongRow, alongColumn] : [alongColumn, alongRow];
  // after the board was made smaller a route can end off it: then turn where the board is
  const corner = corners.find((c) => same(c, onBoard(c, board))) ?? corners[0];
  return go(go(points, corner), to);
}
export function moveEnd(points, which, cell, board) {
  const line = straighten(points);
  return which === 'start' ? routeTo(line.reverse(), cell, board).reverse() : routeTo(line, cell, board);
}
/** Move a stretch sideways, at most to the edge of the board. The stretches beside it follow. `index` counts the
 *  stretches from turn to turn, from 0. The points of a route from a file can also lie inside a straight stretch, so
 *  it is not always a place in `points`. */
export function moveStretch(points, index, by, board) {
  const line = straighten(points), a = line[index], b = line[index + 1];
  if (!a || !b) return line;
  const upright = a[0] === b[0];
  const move = ([x, y]) => (upright ? [near(x + by, 0, board.cols - 1), y] : [x, near(y + by, 0, board.rows - 1)]);
  return straighten(line.map((p, i) => (i === index || i === index + 1 ? move(p) : p)));
}
