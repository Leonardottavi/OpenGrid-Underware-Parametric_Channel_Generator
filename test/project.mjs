// The project: its text format, drawing and reshaping, the copy kept in the browser, and undo.
//   1. a change of the geometry that would alter stored projects shows against test/format-1.json;
//   2. a damaged or hostile text never stops the reader, and what it cannot use is counted;
//   3. a project comes back whole from its own text, also after every kind of change;
//   4. a drawn or moved line stays a route, and a crossing keeps its choice;
//   5. two tabs, a full storage or a damaged copy lose no work;
//   6. undo and redo restore the whole project.
// Expected values are written out here. Nothing is taken from the modules under test, because a wrong value
// would then agree with itself.
// `node test/project.mjs --record` prints the record of the present geometry and checks nothing. A new record is
// right only together with a new format version, or for a wider limit that alters no stored project.
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import * as geometry from '../web/geometry.js';

const { DEFAULTS, SHAPES, clampParams } = geometry;

// ---------------- the record of format version 1 ----------------
const each = (list, fn) => Object.fromEntries(list.map((k) => [k, fn(k)]));
const CHOICES = {
  lengthMode: ['units', 'mm'], offsetDir: ['left', 'right'], pathStyle: ['round', 'straight'],
  yBranches: ['left', 'right', 'both'], yMain: [true, false], heightMode: ['mm', 'mult'],
  hookSides: ['single', 'double'], holderWidthMode: ['mm', 'cells'], holderDepthMode: ['cells', 'mm'],
  holderStop: ['none', 'start', 'end', 'both'], holderStopFrom: ['floor', 'top'], slotPos: ['top', 'center', 'bottom', 'mm'],
};
const ACCESSORIES = ['hook', 'holder', 'winder'];
/** What stored values mean in this geometry: the lists that bits count along, the limits, and what each choice gives. */
function record() {
  const { exitJoints, openCells, slotZ, snapPlan, snapRails, wallCells, wallJoints } = geometry;
  const clamped = (p) => { const { __clamped, ...q } = clampParams(p); return q; };
  const sample = (shape) => clampParams({ shape, lengthUnits: 4, armA: 2, armB: 2, armC: 2, armD: 2, holderDepth: 3, winderDepth: 3 });
  const numbers = Object.keys(DEFAULTS).filter((k) => typeof DEFAULTS[k] === 'number');
  const extreme = (v) => each(SHAPES, (shape) => clamped({ ...each(numbers, () => v), shape }));
  const chosen = (shape, key, value) => {
    const q = clampParams({ shape, hookDepth: 3, holderDepth: 3, winderDepth: 3, [key]: value });
    return { params: clamped(q), joints: wallJoints(q), cells: wallCells(q), ...(ACCESSORIES.includes(shape) && { snap: slotZ(q) }) };
  };
  const out = {
    version: 1,
    defaults: DEFAULTS,
    walls: each(SHAPES, (s) => { const q = sample(s); return { exits: exitJoints(q), joints: wallJoints(q), cells: wallCells(q), open: openCells(q) }; }),
    rails: {
      ...each(SHAPES, (s) => { const plan = snapPlan(sample(s)); return plan && { xs: plan.xs, zs: plan.zs }; }),
      first: each(['holder', 'winder'], (shape) => snapRails(clampParams({ shape, holderSlots: '100', winderSlots: '100' }), 84)),
    },
    low: extreme(-1e6),
    high: extreme(1e6),
    // parts in which one limit hangs on another value
    linked: [
      { shape: 'S', widthUnits: 2 }, { shape: 'Y', widthUnits: 6 }, { shape: 'hub', floorThickness: 5, wallHeight: 1 },
      { shape: 'winder', winderCells: 2 }, { shape: 'hook', hookGrooves: 4 },
      { shape: 'reducer', widthUnits: 3, narrowPlace: 1, lengthUnits: 1 }, { shape: 'reducer', widthUnits: 2, narrowUnits: 5, narrowPlace: 5 },
    ].map(clamped),
    choices: each(['S', 'Y', 'ramp', ...ACCESSORIES], (shape) => Object.fromEntries(
      Object.entries(CHOICES).flatMap(([key, values]) => values.map((v) => [`${key}=${v}`, chosen(shape, key, v)])))),
  };
  return JSON.parse(JSON.stringify(out)); // as a file holds it: -0 is 0
}
if (process.argv.includes('--record')) {
  // one line for each shape or choice, so that a difference in Git shows which of them moved
  const lines = (v, depth) => {
    if (depth === 0 || v === null || typeof v !== 'object' || Array.isArray(v)) return JSON.stringify(v);
    return `{\n${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}:${lines(x, depth - 1)}`).join(',\n')}\n}`;
  };
  console.log(lines(record(), 3));
  process.exit(0);
}

let fail = 0, cases = 0;
const short = (v) => { const s = typeof v === 'string' ? v : JSON.stringify(v) ?? String(v); return s.length > 700 ? `${s.slice(0, 700)}... (${s.length} characters)` : s; };
/** Names of the values that differ, so that a large project need not be compared by eye. */
const differences = (a, b, at = '') => {
  if (Object.is(a, b)) return [];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return [at || '(all)'];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => differences(a[k], b[k], at ? `${at}.${k}` : k));
};
/** Run one case: an exception is a failure of that case, not of the script. */
const check = (name, got, want) => {
  cases++;
  let r;
  try { r = got(); } catch (e) { r = `${e?.name}: ${e?.message}`; }
  if (isDeepStrictEqual(r, want)) return;
  fail++;
  const where = r && want && typeof r === 'object' && typeof want === 'object' ? ` (differs at ${differences(r, want).slice(0, 5).join(', ')})` : '';
  console.log(`FAIL ${name}: got ${short(r)}, expected ${short(want)}${where}`);
};
// A module that is missing or does not load fails the checks that need it, and no others.
const load = async (path) => { try { return await import(path); } catch (e) { return { loadError: `${e.name}: ${e.message}` }; } };

// state.js, whose link writer is compared below, reads localStorage while it loads
let kept = {};                    // what the browser holds
let refused = () => false;        // which keys the browser refuses to write
let journal = [];                 // every write and removal, in order
const touched = new Set();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k) => (Object.hasOwn(kept, k) ? kept[k] : null),
    setItem(k, v) { touched.add(k); if (refused(k)) throw new Error('storage full'); journal.push(`write ${k}`); kept[k] = String(v); },
    removeItem(k) { touched.add(k); journal.push(`remove ${k}`); delete kept[k]; },
  },
});
const model = await load('../web/js/project.js');
const storage = await load('../web/js/project-store.js');
const { toHash } = await import('../web/js/state.js');
const { derive: layoutOf } = await import('../web/js/layout.js');
check('web/js/project.js loads', () => model.loadError ?? 'loaded', 'loaded');
check('web/js/project-store.js loads', () => storage.loadError ?? 'loaded', 'loaded');

// ---------------- helpers ----------------
const plain = (v) => JSON.parse(JSON.stringify(v)); // a field that is undefined is a field that is not there
/** The project without its header, which only the text needs. */
const body = (project) => { if (!project) return project; const { format, version, ...rest } = plain(project); return rest; };
/** Every change must leave the project it was given as it was: here a write into it throws. */
const freeze = (v) => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };
const text = (file) => JSON.stringify(file);
const open = (file) => { const r = model.readProject(text(file)); if (!r.project) throw new Error(`not read: ${r.error}`); return freeze(r.project); };
const random = (seed) => { let s = seed; return (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 65536) % n; }; };

const START = { width: 1, wallHeight: 18.6, wallThickness: 2, floorThickness: 2, turns: 'round', longest: 8 };
const file = (content = {}) => ({
  format: 'underware-project', version: 1, name: 'Desk', board: { cols: 12, rows: 8 }, settings: { ...START },
  routes: [], crossings: [], parts: [], edits: [], ...content,
});
/** A project with every kind of content, as the app writes it. */
const full = () => file({
  settings: { width: 2, wallHeight: 25, wallThickness: 1.6, floorThickness: 2.4, turns: 'sharp', longest: 6 },
  routes: [
    { id: 'a', points: [[1, 4], [10, 4]], width: 1, closeStart: true },
    { id: 'b', points: [[5, 1], [5, 7]], wallHeight: 37.2 },
    { id: 'c', points: [[7, 1], [7, 3], [10, 3], [10, 7]], extra: 'left', closeEnd: true },
    { id: 'd', points: [[0, 2], [3, 2], [3, 0], [1, 0], [1, 3]] }, // crosses itself at (1,2)
    { id: 'e', points: [[0, 7], [2, 7], [4, 7]] },                 // goes on in the same direction
    { id: 'f', points: [[11, 0]] },
  ],
  crossings: [
    { cell: [1, 2], under: 'd', over: 'd', along: 'column' },
    { cell: [5, 4], under: 'a', over: 'b', along: 'row' },
    { cell: [10, 4], under: 'c', over: 'a', along: 'column' },
  ],
  parts: [
    { id: 's', cell: [8, 5], turn: 1, params: { shape: 'S', offsetUnits: 2, exitsJ: '10' } },
    { id: 'h1', cell: [59, 59], turn: 0, params: { shape: 'holder' } },
    { id: 'h2', cell: [2, 2], turn: 2, params: { shape: 'holder', holderSlots: '010' } },
    { id: 'h3', cell: [2, 2], turn: 3, params: { shape: 'holder', holderMount: 1, holderSlots: '111' } },
    { id: 'k', cell: [6, 6], turn: 0, params: { shape: 'hook', hookGap: 6, hookInner: 8 } },
  ],
  edits: [
    { part: 'L@7,3,1:2,1,1,0~2', opens: [[1, 1, 1]] },
    { part: 'bridge@4,4,3:1,1', floorThickness: 3 },
    { part: 'straight@1,4,3:1,6,none', exits: [[1, 2, 1], [-1, 2, 3]], opens: [[1, 1, 1]], wallThickness: 1.2, floorThickness: 5, latches: false },
  ],
});
/** The full project after a change of its file. */
const changed = (change) => { const f = full(); change(f); return f; };

const pointsOK = (points) => Array.isArray(points) && points.length > 0
  && points.every((p) => p.length === 2 && p.every((v) => Number.isInteger(v) && v >= 0 && v <= 59))
  && points.every((p, i) => i === 0 || (p[0] === points[i - 1][0]) !== (p[1] === points[i - 1][1]))
  && points.every((p, i) => i < 2 || !turnsBack(points[i - 2], points[i - 1], p));
const turnsBack = (a, b, c) => (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0;
const within = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
const whole = (v, lo, hi) => Number.isInteger(v) && within(v, lo, hi);
/** What must hold for every project the reader lets in, whatever the text was. Returns the first fault. */
function faultOf(project) {
  const p = plain(project), s = p.settings;
  if (typeof p.name !== 'string' || p.name.length < 1 || p.name.length > 80 || /\p{Cc}/u.test(p.name)) return 'name';
  if (!whole(p.board.cols, 1, 60) || !whole(p.board.rows, 1, 60)) return 'board';
  const heightOK = (h) => within(h, s.floorThickness + 5, 80);
  if (!whole(s.width, 1, 6) || !whole(s.longest, 1, 12) || !within(s.wallThickness, 1.2, 5) || !within(s.floorThickness, 1.2, 5)
    || !heightOK(s.wallHeight) || !['round', 'sharp'].includes(s.turns)) return 'settings';
  const idsOK = (list) => list.every((x) => /^[a-z0-9]{1,16}$/.test(x.id)) && new Set(list.map((x) => x.id)).size === list.length;
  if (!idsOK(p.routes) || !idsOK(p.parts)) return 'ids';
  for (const r of p.routes) {
    if (!pointsOK(r.points)) return `points of ${r.id}`;
    if ('width' in r && !whole(r.width, 1, 6)) return `width of ${r.id}`;
    if ('wallHeight' in r && !heightOK(r.wallHeight)) return `wall height of ${r.id}`;
  }
  for (const c of p.crossings) if (![c.under, c.over].every((id) => p.routes.some((r) => r.id === id))) return 'crossing without its route';
  for (const x of p.parts) {
    if (!['S', 'Y', 'ramp', 'hub', 'hook', 'holder', 'winder'].includes(x.params.shape)) return `shape of ${x.id}`;
    if (!whole(x.cell[0], 0, 59) || !whole(x.cell[1], 0, 59) || !whole(x.turn, 0, 3)) return `place of ${x.id}`;
    const limited = clampParams(x.params);
    const bad = Object.keys(x.params).find((k) => ['pitch', 'edgeGap'].includes(k) || !Object.hasOwn(DEFAULTS, k) || !Object.is(limited[k], x.params[k]));
    if (bad) return `${bad} of ${x.id}`;
  }
  const again = model.readProject(model.writeProject(project));
  return again.clean && isDeepStrictEqual(body(again.project), body(project)) ? 'none' : 'read again it is another project, or counts as damaged';
}

// ---------------- 1. the recorded meaning of the format version ----------------
const saved = JSON.parse(readFileSync(new URL('format-1.json', import.meta.url), 'utf8'));
check('record: values of the geometry that differ from test/format-1.json, where the version is still the same', () => {
  const list = differences(record(), saved);
  return list.length > 5 ? [...list.slice(0, 5), `and ${list.length - 5} more`] : list;
}, []);
check('record: its version is the one the app writes', () => JSON.parse(model.writeProject(model.newProject({ name: 'Desk', cols: 12, rows: 8 }))).version, saved.version);

// ---------------- 2. damaged and hostile files ----------------
const refusal = (what, content, error) => check(`file refused: ${what}`, () => model.readProject(content), { error });
const PROJECT = text(full());
for (const [what, content] of [
  ['empty text', ''], ['not JSON', 'solid part'], ['cut in the middle', PROJECT.slice(0, -20)], ['an empty object', '{}'],
  ['null', 'null'], ['a list', `[${PROJECT}]`], ['a number', '7'],
  ['a project inside a text', JSON.stringify(PROJECT)], ['a project after a comment', `// project\n${PROJECT}`],
  ['2 000 000 brackets', '['.repeat(1e6) + ']'.repeat(1e6)],
  ['one character over 2 000 000', PROJECT.padEnd(2000001)],
]) refusal(what, content, 'unusable');
for (const mark of ['underware-project2', 'Underware-Project', ' underware-project', 'underware-project ', 'underware-project\n', '', null, 1, ['underware-project']]) {
  refusal(`the mark ${JSON.stringify(mark)}`, text({ ...full(), format: mark }), 'unusable');
}
refusal('no mark', text({ ...full(), format: undefined }), 'unusable');
for (const version of ['"1"', '1.5', '0', '-1', 'true', '[1]', 'null', '1e999', '"2"', '2.5']) {
  refusal(`the version ${version}`, PROJECT.replace('"version":1', `"version":${version}`), 'unusable');
}
refusal('no version', text({ ...full(), version: undefined }), 'unusable');
refusal('a newer version', text({ ...full(), version: 2 }), 'newer');
refusal('a newer version with a list that is a text', text({ format: 'underware-project', version: 2, routes: 'x' }), 'newer');
check('file of exactly 2 000 000 characters is read', () => model.readProject(PROJECT.padEnd(2000000)).clean, true);

// the size comes first: the text of a file that is too large is never asked for
const answer = async (fn) => { try { return await fn(); } catch (e) { return `${e.name}: ${e.message}`; } };
for (const [size, want] of [[6000001, ['unusable', false]], [6000000, [undefined, true]]]) {
  let asked = false;
  const r = await answer(() => model.readProjectFile({ size, text: async () => { asked = true; return PROJECT; } }));
  check(`file of ${size} bytes: [error, text asked for]`, () => (typeof r === 'string' ? r : [r.error, asked]), want);
}

/** One damaged file: its counts [routes, parts, values], and the project that is left. `left` changes the file
 *  into what must remain; without it the damage alone is compared. `spoil` changes the file, or returns a text. */
const damaged = (what, base, spoil, counts, left) => check(`file with ${what}`, () => {
  const f = base();
  const content = spoil(f);
  const r = model.readProject(typeof content === 'string' ? content : text(f));
  if (r.error) return r;
  const { routes, parts, values } = r.damage;
  return [[routes, parts, values], r.clean, faultOf(r.project), left ? body(r.project) : 'not compared'];
}, [counts, counts.every((n) => n === 0), 'none', (() => { if (!left) return 'not compared'; const f = base(); left(f); return body(f); })()]);
const nothing = () => {};
const last = (list) => list[list.length - 1];

damaged('nothing wrong', full, nothing, [0, 0, 0], nothing);
damaged('the mark and version only', () => file({ name: 'Project' }), () => '{"format":"underware-project","version":1}', [0, 0, 13], nothing);
damaged('width 9 and a slanted route', file, (f) => { f.settings.width = 9; f.routes = [{ id: 'a', points: [[1, 1], [2, 2]] }]; }, [1, 0, 1], (f) => { f.settings.width = 6; });
damaged('three faults: a slanted route, a part of shape L, wall height 200', full,
  (f) => { f.routes[4].points = [[0, 7], [2, 6]]; f.parts[4].params = { shape: 'L' }; f.settings.wallHeight = 200; },
  [1, 1, 1], (f) => { f.routes.splice(4, 1); f.parts.pop(); f.settings.wallHeight = 80; });

// an unknown key counts once, wherever it is and whatever it holds
for (const [where, at] of [
  ['the project', (f) => f], ['the board', (f) => f.board], ['the settings', (f) => f.settings], ['a route', (f) => f.routes[0]],
  ['a crossing', (f) => f.crossings[0]], ['a part', (f) => f.parts[0]], ['the parameters of a part', (f) => f.parts[0].params], ['an edit', (f) => f.edits[0]],
]) damaged(`an unknown key in ${where}`, full, (f) => { at(f).colour = { list: [1, 2, 3], more: { x: 1 } }; }, [0, 0, 1], nothing);
for (const key of ['pitch', 'edgeGap']) damaged(`${key} in the parameters of a part`, full, (f) => { f.parts[0].params[key] = 3; }, [0, 0, 1], nothing);
// names that every object has; written into the text, because in a literal __proto__ would set the prototype
const ODD = '"__proto__":{"width":5,"pitch":40},"constructor":1,"__clamped":true,';
damaged('__proto__, constructor and __clamped at the top', full, () => PROJECT.replace('{', `{${ODD}`), [0, 0, 3], nothing);
damaged('__proto__, constructor and __clamped in the parameters of a part', full, () => PROJECT.replace('"params":{', `"params":{${ODD}`), [0, 0, 3], nothing);
check('file with __proto__ changes no other object', () => [{}.width, {}.pitch], [undefined, undefined]);
damaged('a route and a part with the id "constructor"', full, (f) => { f.routes[5].id = 'constructor'; f.parts[1].id = 'constructor'; }, [0, 0, 0],
  (f) => { f.routes[5].id = 'constructor'; f.parts[1].id = 'constructor'; });
damaged('a crossing of a route "constructor" that is not there', full, (f) => { last(f.crossings).over = 'constructor'; }, [0, 0, 1], (f) => { f.crossings.pop(); });

// values: wrong type, outside a limit, missing
for (const [what, spoil, n, left] of [
  ['floor 9 and wall height 8', (f) => Object.assign(f.settings, { floorThickness: 9, wallHeight: 8 }), 2, (f) => Object.assign(f.settings, { floorThickness: 5, wallHeight: 10 })],
  ['a project width of "2"', (f) => { f.settings.width = '2'; }, 1, (f) => { f.settings.width = 1; }],
  ['a project width that is null', (f) => { f.settings.width = null; }, 1, (f) => { f.settings.width = 1; }],
  ['unknown turns', (f) => { f.settings.turns = 'oval'; }, 1, (f) => { f.settings.turns = 'round'; }],
  ['no longest part', (f) => { delete f.settings.longest; }, 1, (f) => { f.settings.longest = 8; }],
  ['a longest part of 13', (f) => { f.settings.longest = 13; }, 1, (f) => { f.settings.longest = 12; }],
  ['no board', (f) => { delete f.board; }, 2, (f) => { f.board = { cols: 12, rows: 8 }; }],
  ['a board that is a text', (f) => { f.board = 'large'; }, 2, (f) => { f.board = { cols: 12, rows: 8 }; }],
  ['no settings', (f) => { delete f.settings; }, 6, (f) => { f.settings = { ...START }; }],
  ['settings that are null', (f) => { f.settings = null; }, 6, (f) => { f.settings = { ...START }; }],
  ['a board of 61 by 0', (f) => { f.board = { cols: 61, rows: 0 }; }, 2, (f) => { f.board = { cols: 60, rows: 1 }; }],
  ['a board 12.4 wide', (f) => { f.board.cols = 12.4; }, 1, nothing],
  ['no name', (f) => { delete f.name; }, 1, (f) => { f.name = 'Project'; }],
  ['a name that is a number', (f) => { f.name = 7; }, 1, (f) => { f.name = 'Project'; }],
  ['an empty name', (f) => { f.name = ''; }, 1, (f) => { f.name = 'Project'; }],
  ['a name of control characters only', (f) => { f.name = '\n\r\t'; }, 1, (f) => { f.name = 'Project'; }],
  ['control characters in the name', (f) => { f.name = 'D\u0000e\ns\r\u007fk\u0085'; }, 1, nothing],
  ['a name of 81 characters', (f) => { f.name = 'n'.repeat(81); }, 1, (f) => { f.name = 'n'.repeat(80); }],
  ['the width of a route a text', (f) => { f.routes[0].width = '3'; }, 1, (f) => { delete f.routes[0].width; }],
  ['the width of a route 7', (f) => { f.routes[0].width = 7; }, 1, (f) => { f.routes[0].width = 6; }],
  ['the wall height of a route 6', (f) => { f.routes[1].wallHeight = 6; }, 1, (f) => { f.routes[1].wallHeight = 7.4; }],
  ['a closed end that is a text', (f) => { f.routes[0].closeStart = 'yes'; }, 1, (f) => { delete f.routes[0].closeStart; }],
  ['the turn of a part 5', (f) => { f.parts[0].turn = 5; }, 1, (f) => { f.parts[0].turn = 3; }],
  ['a parameter of the wrong type', (f) => { f.parts[0].params.offsetUnits = '2'; f.parts[0].params.exitsJ = ''; }, 1, (f) => { f.parts[0].params = { shape: 'S' }; }],
  ['a parameter over its limit', (f) => { f.parts[4].params.hookInner = 100; }, 1, (f) => { f.parts[4].params.hookInner = 60; }],
  ['a hook with hookCells -5', (f) => { f.parts[4].params.hookCells = -5; }, 1, nothing],
  // the text of 128 characters is used and cut to the two exits of the part, the longer one is not looked at
  ['a parameter of 128 characters', (f) => { f.parts[0].params.exitsJ = '01'.padEnd(128, '0'); }, 1, (f) => { f.parts[0].params.exitsJ = '01'; }],
  ['a parameter of 129 characters', (f) => { f.parts[0].params.exitsJ = '01'.padEnd(129, '0'); }, 1, (f) => { delete f.parts[0].params.exitsJ; }],
  ['the floor of an edit 9', (f) => { f.edits[1].floorThickness = 9; }, 1, (f) => { f.edits[1].floorThickness = 5; }],
  ['the wall of an edit a text', (f) => { f.edits[2].wallThickness = '2'; }, 1, (f) => { delete f.edits[2].wallThickness; }],
]) damaged(what, full, spoil, [0, 0, n], left);
damaged('a floor of 9 and wall height 8 in the parameters of a part', full, (f) => { f.parts[0].params = { shape: 'hub', floorThickness: 9, wallHeight: 8 }; }, [0, 0, 2],
  (f) => { f.parts[0].params = { shape: 'hub', floorThickness: 5, wallHeight: 10 }; });
damaged('hookCells 1e999', full, () => PROJECT.replace('"shape":"hook"', '"shape":"hook","hookCells":1e999'), [0, 0, 1], nothing);
damaged('a project width of 1e999', full, () => PROJECT.replace('"width":2', '"width":1e999'), [0, 0, 1], (f) => { f.settings.width = 1; });
damaged('a name with markup and replacement patterns', full, (f) => { f.name = '<img src=x onerror=alert(1)> $& ../..'; }, [0, 0, 0], (f) => { f.name = '<img src=x onerror=alert(1)> $& ../..'; });

// lists: the app writes all four, also when they are empty
for (const key of ['routes', 'crossings', 'parts', 'edits']) {
  // without choices, because a choice needs its routes and would count too
  const base = () => { const f = full(); if (key === 'routes') f.crossings = []; return f; };
  damaged(`${key} missing`, base, (f) => { delete f[key]; }, [0, 0, 1], (f) => { f[key] = []; });
  damaged(`${key} a text`, base, (f) => { f[key] = 'x'; }, [0, 0, 1], (f) => { f[key] = []; });
}

// a route that cannot be used is left out, never guessed
for (const [what, points] of [
  ['slanted', [[0, 7], [2, 6]]], ['that turns straight back', [[0, 0], [5, 0], [2, 0]]], ['with a repeated point', [[0, 7], [0, 7], [2, 7]]],
  ['without points', []], ['with points that are a text', '0,7'], ['with half a cell', [[0, 7], [2.5, 7]]], ['beyond column 59', [[0, 7], [60, 7]]],
  ['before column 0', [[-1, 7], [2, 7]]], ['with a point that is null', [[0, 7], null]], ['with a coordinate that is a text', [[0, 7], ['2', 7]]],
]) damaged(`a route ${what}`, full, (f) => { f.routes[4].points = points; }, [1, 0, 0], (f) => { f.routes.splice(4, 1); });
damaged('a route that is null', full, (f) => { f.routes[4] = null; }, [1, 0, 0], (f) => { f.routes.splice(4, 1); });
damaged('a slanted route that a choice names, with an unknown key inside', full, (f) => { f.routes[2].points[1] = [8, 3]; f.routes[2].colour = 1; }, [1, 0, 0],
  (f) => { f.routes.splice(2, 1); f.crossings.pop(); });
for (const [what, spoil] of [
  ['of shape L', (x) => { x.params = { shape: 'L' }; }], ['without shape', (x) => { delete x.params.shape; }], ['without parameters', (x) => { delete x.params; }],
  ['off every board', (x) => { x.cell = [60, 5]; }], ['without cell', (x) => { delete x.cell; }], ['with a cell that is a text', (x) => { x.cell = '8,5'; }],
]) damaged(`a part ${what}, and an unknown key inside`, full, (f) => { spoil(f.parts[0]); f.parts[0].colour = 1; }, [0, 1, 0], (f) => { f.parts.shift(); });

// a repeated id: the first keeps it, and the new one is not an id that comes later in the file
const LATER = ['a', 'b', 'r', 'p', ''].flatMap((s) => Array.from({ length: 9 }, (_, i) => `${s}${i + 1}`));
for (const [list, entry, other] of [['routes', { points: [[0, 0]] }, 1], ['parts', { cell: [0, 0], turn: 0, params: { shape: 'hub' } }, 0]]) {
  check(`file with a repeated id in ${list}: [counts, ids that stay, a new free id, choices]`, () => {
    const f = full(), first = f[list][0].id, before = f[list].length;
    f[list].splice(1, 0, { ...entry, id: first });
    f[list].push(...LATER.filter((id) => !f[list].some((x) => x.id === id)).map((id) => ({ ...entry, id })));
    const r = model.readProject(text(f)), got = r.project[list].map((x) => x.id), want = f[list].map((x) => x.id);
    return [r.damage, before + other >= 5, isDeepStrictEqual(got.toSpliced(1, 1), want.toSpliced(1, 1)), new Set(got).size === got.length, faultOf(r.project),
      plain(r.project.crossings)];
  }, [{ routes: 0, parts: 0, values: 1 }, true, true, true, 'none', full().crossings]);
}

// an id that is missing or malformed: the entry stays, with a new id that no other one has
for (const [list, at] of [['routes', 4], ['parts', 0]]) for (const id of [undefined, null, 7, '', 'A', 'a-b', 'a\n', 'a'.repeat(17)]) {
  check(`file with the id ${JSON.stringify(id) ?? 'missing'} in ${list}: [counts, fault, the project beside the new id]`, () => {
    const f = full();
    f[list][at].id = id;
    const r = model.readProject(text(f)), left = body(r.project);
    left[list][at].id = full()[list][at].id;
    return [r.damage, faultOf(r.project), left];
  }, [{ routes: 0, parts: 0, values: 1 }, 'none', body(full())]);
}
for (const extra of ['up', 'Left', true, null]) damaged(`the extra cell on the side ${JSON.stringify(extra)}`, full, (f) => { f.routes[2].extra = extra; }, [0, 0, 1], (f) => { delete f.routes[2].extra; });

// a choice at a crossing, and what it needs
for (const [what, spoil] of [
  ['of an unknown route', { cell: [5, 4], under: 'a', over: 'z', along: 'row' }],
  ['at a cell of one route only', { cell: [6, 4], under: 'a', over: 'b', along: 'row' }],
  ['of a route with itself where it passes once', { cell: [6, 4], under: 'a', over: 'a', along: 'row' }],
  ['stored twice', { cell: [5, 4], under: 'a', over: 'b', along: 'row' }],
  ['stored twice, the other way round', { cell: [5, 4], under: 'b', over: 'a', along: 'column' }],
]) damaged(`a choice ${what}`, full, (f) => { f.crossings.push(spoil); }, [0, 0, 1], nothing);

for (const along of ['diagonal', 'Row', null, undefined]) {
  damaged(`a choice whose along is ${JSON.stringify(along) ?? 'missing'}`, full, (f) => { f.crossings[1].along = along; }, [0, 0, 1], (f) => { f.crossings.splice(1, 1); });
}

// edits: the written form of a part, and places on its walls
const PART = 'straight@3,3,0:1,2,right';
for (const [what, id] of [['a leading zero', 'straight@03,3,0:1,2,none'], ['the first number after ~', 'straight@3,3,0:1,2,none~1'], ['a space at the end', 'straight@3,3,0:1,2,none ']]) {
  damaged(`an edit for a part with ${what}`, full, (f) => { f.edits.push({ part: id, floorThickness: 3 }); }, [0, 0, 1], nothing);
}
damaged('an edit without part', full, (f) => { f.edits.push({ floorThickness: 3 }); }, [0, 0, 1], nothing);
damaged('two edits for one part', full, (f) => { f.edits.push({ part: f.edits[1].part, floorThickness: 4 }); }, [0, 0, 1], nothing);
for (const [what, place] of [['[1, 2.5, 1]', [1, 2.5, 1]], ['[1, 2, 4]', [1, 2, 4]], ['[1, 100, 1]', [1, 100, 1]], ['[1, 2, 1] twice', [1, 2, 1]], ['[1, 2]', [1, 2]], ['a text', '1,2,1']]) {
  for (const list of ['exits', 'opens']) {
    damaged(`${list} with ${what}`, () => file({ edits: [{ part: PART, [list]: [[1, 2, 1], [-1, 2, 3]] }] }), (f) => { f.edits[0][list].push(place); }, [0, 0, 1], nothing);
  }
}
check('form of a part id: accepted', () => [
  'straight@3,1,0:1,2,none', PART, 'straight@4,5,2:1,2,left', 'L@1,4,0:1,1,1,1', 'T@7,3,1:2,1,1,1,1,0,3,1,0', 'T@7,3,1:2,1,-1,1,1,0,3,1,0',
  'X@5,3,0:2,1,0,1,1,0,2,1,0,1,1,0', 'bridge@4,4,3:1,2', 'straight@-1,-2,3:2,12,none', `${PART}~2`, `${PART}~10`, `${PART}~9999`,
].filter((id) => model.isPartId(id) !== true), []);
check('form of a part id: refused', () => [
  'straight@03,3,0:1,2,none', 'straight@3,3,00:1,2,none', 'straight@3,3,0:01,2,none', 'straight@-0,3,0:1,2,none', 'straight@+3,3,0:1,2,none', 'straight@3.0,3,0:1,2,none',
  'straight@100,3,0:1,2,none', 'straight@3,3,4:1,2,none', 'straight@3,3,0:1,2', 'straight@3,3,0:1,2,up', 'straight@3,3,0:1,2,none,1', 'Straight@3,3,0:1,2,none', 'xstraight@3,3,0:1,2,none',
  'L@1,4,0:1,1,1', 'T@7,3,1:2,1,1,1,1,0,3,1', 'X@5,3,0:2,1,0,1,1,0,2,1,0', 'bridge@4,4,3:1', 'hub@3,3,0:1', 'S@3,3,0:1,2,none', 'constructor', '',
  ...['~1', '~0', '~02', '~-2', '~10000', '~', ' ', '\n', '\r', '\r\n', '\u2028', '\u2029', '\u0085', '\u0000'].map((end) => PART + end),
  ...[' ', '\n', '\u2028'].map((start) => start + PART), `${PART}\n${PART}`, null, 7, undefined, [PART],
].filter((id) => model.isPartId(id) !== false), []);

// the name of a reducer, which comes in from outside with a file or another tab
const REDUCER = 'reducer@4,4,1:2,1,0,1', NO_REDUCER = 'reducer@4,4,1:1,9,9,0'; // the second has the form, and numbers that no reducer can have
const REDUCER_IDS = [REDUCER, `${REDUCER}~2`, `${REDUCER}~9999`, 'reducer@-1,-2,3:6,2,4,8', NO_REDUCER];
const NOT_REDUCER_IDS = [
  'reducer@04,4,1:2,1,0,1', 'reducer@4,4,01:2,1,0,1', 'reducer@4,4,1:2,1,00,1', 'reducer@4,4,1:2,1,-0,1', 'reducer@-0,4,1:2,1,0,1', 'reducer@+4,4,1:2,1,0,1', 'reducer@4,4,1:+2,1,0,1',
  'reducer@4.0,4,1:2,1,0,1', 'reducer@4,4,1:2,1,0,1.0', 'reducer@100,4,1:2,1,0,1', 'reducer@4,4,4:2,1,0,1', 'reducer@4,4,-1:2,1,0,1', 'reducer@4,4,1:2,1,0', 'reducer@4,4,1:2,1,0,1,1',
  'reducer@4,4,1:2,1,0,none', 'reducer@4,4,1:2,1,,1', 'reducer@4,4,1:', 'reducer@4,4:2,1,0,1', 'Reducer@4,4,1:2,1,0,1', 'xreducer@4,4,1:2,1,0,1', 'reducer', 'reducer@\u0664,4,1:2,1,0,1', 'reducer@4,4,1:\uff12,1,0,1',
  ...['~1', '~0', '~02', '~-2', '~10000', '~', ' ', '\n', '\r', '\r\n', '\u2028', '\u2029', '\u0085', '\u0000'].map((end) => REDUCER + end),
  ...[' ', '\n', '\r', '\r\n', '\u2028', '\u2029', '\u0085'].flatMap((mark) => [mark + REDUCER, REDUCER.replace(':', `:${mark}`), REDUCER.replace('@', `${mark}@`)]),
  `${REDUCER}\n${REDUCER}`, `/* ${REDUCER} */`, `<b>${REDUCER}</b>`, [REDUCER], { toString: () => REDUCER },
];
const withEdit = (part) => file({ edits: [{ part: PART, wallThickness: 3 }, { part, latches: false }, { part: 'bridge@4,4,3:1,2', floorThickness: 3 }] });
check('reducer id: accepted', () => REDUCER_IDS.filter((id) => model.isPartId(id) !== true), []);
check('reducer id: accepted as an edit of a file, and there again when it is written', () => REDUCER_IDS.map((id) => {
  const written = text(withEdit(id)), r = model.readProject(written), again = model.writeProject(r.project);
  return [r.clean, r.project.edits.some((e) => e.part === id), model.writeProject(model.readProject(again).project) === again];
}), REDUCER_IDS.map(() => [true, true, true]));
check('reducer id: accepted as an edit of a change', () => REDUCER_IDS.map((id) => model.setEdit(open(file()), id, { latches: false }).edits), REDUCER_IDS.map((part) => [{ part, latches: false }]));
check('reducer id: refused', () => NOT_REDUCER_IDS.filter((id) => model.isPartId(id) !== false), []);
check('reducer id: refused as an edit of a file, which counts 1 value and keeps the others', () => NOT_REDUCER_IDS.filter((id) => {
  const r = model.readProject(text(withEdit(id)));
  return !isDeepStrictEqual([r.damage, r.project?.edits.map((e) => e.part).sort()], [{ routes: 0, parts: 0, values: 1 }, ['bridge@4,4,3:1,2', PART]]);
}), []);
check('reducer id: refused as an edit of a change, which leaves the project as it was', () => {
  const p = open(withEdit('straight@3,1,0:1,2,none'));
  return NOT_REDUCER_IDS.filter((id) => !isDeepStrictEqual(model.setEdit(p, id, { latches: false }), p));
}, []);
check('reducer id: a reducer cannot be placed by hand: a file counts it as 1 part, a change leaves the project as it was', () => {
  const entry = { id: 'r', cell: [4, 4], turn: 1, params: { shape: 'reducer', widthUnits: 2 } }, f = full(), p = open(full());
  f.parts.splice(1, 0, entry);
  const r = model.readProject(text(f));
  return [r.damage, isDeepStrictEqual(body(r.project), body(full())), isDeepStrictEqual(model.addPart(p, entry), p), isDeepStrictEqual(model.setPart(p, 's', { params: entry.params }), p)];
}, [{ routes: 0, parts: 1, values: 0 }, true, true, true]);
check('reducer id: a file from before the reducer is clean, one of a newer version is refused whole', () => {
  const old = model.readProject(text(full()));
  return [old.clean, isDeepStrictEqual(body(old.project), body(full())), model.readProject(text({ ...withEdit(REDUCER), version: 2 }))];
}, [true, true, { error: 'newer' }]);
check('reducer id: numbers that no reducer can have change nothing in the parts', () => {
  const routes = [{ id: 'a', points: [[1, 4], [4, 4]] }, { id: 'b', points: [[4, 4], [8, 4]], width: 2 }];
  const partsWith = (...ids) => layoutOf(open(file({ routes, edits: ids.map((part) => ({ part, latches: false })) }))).parts.map((p) => [p.id, p.params]);
  return [isDeepStrictEqual(partsWith(NO_REDUCER), partsWith()), isDeepStrictEqual(partsWith(REDUCER), partsWith())];
}, [true, false]);

// a value that says what its absence says is no damage, and is not kept
for (const [what, spoil, left] of [
  ['a parameter at its default', (f) => { f.parts[0].params.armA = 1; f.parts[0].params.wallHeight = 18.6; }, nothing],
  ['a holder with ones only', (f) => { f.parts[1].params.holderSlots = '111'; f.parts[1].params.winderSlots = '111'; }, nothing],
  ['exits and openings of zeros only', (f) => { f.parts[0].params.exitsJ = '00'; f.parts[0].params.opensJ = '0000'; }, (f) => { delete f.parts[0].params.exitsJ; }],
  ['the extra cell on the right', (f) => { f.routes[0].extra = 'right'; }, nothing],
  ['an edit that says its latches are there', (f) => { f.edits[0].latches = true; }, nothing],
  ['ends that say they are open', (f) => { f.routes[1].closeStart = false; f.routes[1].closeEnd = false; }, nothing],
]) damaged(what, full, spoil, [0, 0, 0], left);
damaged('-0 for 0', full, () => PROJECT.replace('[[0,2]', '[[-0,2]').replace('"turn":0', '"turn":-0'), [0, 0, 0], nothing);

// numbers that never end, everywhere but in the version: 7 values of board and settings, 6 routes, 5 parts,
// and in the edits 4 places and 3 thicknesses
const endless = JSON.stringify(full(), (k, v) => (typeof v === 'number' && k !== 'version' ? 'endless' : v)).replaceAll('"endless"', '1e999');
damaged('1e999 in every number', full, () => endless, [6, 5, 14]);
const DEEP = `${'['.repeat(400000)}${']'.repeat(400000)}`; // JSON.parse reads this depth, JSON.stringify cannot write it
damaged('a deep value under an unknown key', full, () => PROJECT.replace('{', `{"colour":${DEEP},`), [0, 0, 1], nothing);
damaged('a deep value as name', full, () => PROJECT.replace('"Desk"', DEEP), [0, 0, 1], (f) => { f.name = 'Project'; });
damaged('a deep value as parameter', full, () => PROJECT.replace('"offsetUnits":2,"exitsJ":"10"', `"offsetUnits":${DEEP}`), [0, 0, 1], (f) => { f.parts[0].params = { shape: 'S' }; });

// limits of the lists: what is over the limit is left out, and an entry after it that fits is still taken
const line = (id, row, cells) => ({ id, points: cells === 1 ? [[0, row]] : [[0, row], [cells - 1, row]] });
const spots = (n) => Array.from({ length: n }, (_, i) => `n${i}`);
/** A line of n points that goes one cell right, one cell down, and so on. */
const stairs = (id, n) => ({ id, points: Array.from({ length: n }, (_, i) => [Math.ceil(i / 2), Math.floor(i / 2)]) });
damaged('301 routes', file, (f) => { f.routes = spots(301).map((id) => line(id, 0, 1)); }, [1, 0, 0], (f) => { f.routes = spots(300).map((id) => line(id, 0, 1)); });
damaged('301 parts', file, (f) => { f.parts = spots(301).map((id) => ({ id, cell: [0, 0], turn: 0, params: { shape: 'hub' } })); }, [0, 1, 0],
  (f) => { f.parts = spots(300).map((id) => ({ id, cell: [0, 0], turn: 0, params: { shape: 'hub' } })); });
const across = (n) => [...spots(166).map((id) => line(id, 30, 60)), ...n];
damaged('167 routes over the whole width', file, (f) => { f.routes = across([line('x', 1, 60)]); }, [1, 0, 0], (f) => { f.routes = across([]); });
damaged('a route of 41 cells after 9960, then one of 40', file, (f) => { f.routes = across([line('x', 1, 41), line('y', 1, 40)]); }, [1, 0, 0], (f) => { f.routes = across([line('y', 1, 40)]); });
const steps = (n) => [...spots(39).map((id) => stairs(id, 100)), stairs('w', 99), ...n];
damaged('a route of 2 points after 3999, then one of 1', file, (f) => { f.routes = steps([line('x', 1, 2), line('y', 1, 1)]); }, [1, 0, 0], (f) => { f.routes = steps([line('y', 1, 1)]); });
const grid = (n) => ({
  routes: [...Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, points: [[0, i], [39, i]] })), ...Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, points: [[i, 0], [i, 29]] }))],
  crossings: Array.from({ length: n }, (_, i) => ({ cell: [i % 40, Math.floor(i / 40)], under: `r${Math.floor(i / 40)}`, over: `c${i % 40}`, along: 'row' })),
});
damaged('1001 choices', file, (f) => { Object.assign(f, grid(1001)); }, [0, 0, 1], (f) => { Object.assign(f, grid(1000)); });
const edits = (n) => Array.from({ length: n }, (_, i) => ({ part: `straight@${i % 60},${Math.floor(i / 60)},0:1,2,none`, latches: false }));
damaged('2001 edits', file, (f) => { f.edits = edits(2001); }, [0, 0, 1], (f) => { f.edits = edits(2000); });
const places = (n) => Array.from({ length: n }, (_, i) => [(i % 199) - 99, Math.floor(i / 199), 1]);
damaged('202 exits in one edit', file, (f) => { f.edits = [{ part: PART, exits: places(202) }]; }, [0, 0, 2], (f) => { f.edits = [{ part: PART, exits: places(200) }]; });

// The limit of characters holds for the project as the app writes it too: a longer one could be kept, but not opened again.
/** A file of exactly 2 000 000 characters that holds this part; edits with many places fill it up. */
const filledUp = (part) => {
  const f = file({ name: 'n', parts: [part] }), names = edits(2000).map((e) => e.part);
  let room = 2000001 - text(f).length; // one more, because the first edit needs no comma
  for (let n = 200; n >= 0;) {
    const edit = { part: names[f.edits.length], exits: places(n) }, size = text(edit).length + 1;
    if (size > room) { n--; continue; }
    f.edits.push(edit);
    room -= size;
  }
  f.name += 'n'.repeat(room);
  return text(f);
};
const HOOK = { id: 'k', cell: [0, 0], turn: 0, params: { shape: 'hook', hookGap: 6, hookInner: 8 } };
check('file of 2 000 000 characters that is written as it is: [its size, clean, size written]', () => {
  const content = filledUp(HOOK), r = model.readProject(content);
  return [content.length, r.clean, r.project && model.writeProject(r.project).length];
}, [2000000, true, 2000000]);
for (const [what, part] of [
  ['undamaged, but written with the gap of its hook', { ...HOOK, params: { shape: 'hook', hookInner: 8 } }],
  ['damaged, and written with the id that is missing', { ...HOOK, id: undefined }],
]) check(`file of 2 000 000 characters, ${what}: [its size, error, project]`, () => {
  const content = filledUp(part), r = model.readProject(content);
  return [content.length, r.error, r.project && `written with ${model.writeProject(r.project).length}`];
}, [2000000, 'unusable', undefined]);

// every value of the full project replaced by values of other kinds: an answer each time, and never a project
// with a value the engine does not expect
check('file with any one value replaced: [answers, first bad one]', () => {
  const paths = [];
  const walk = (v, path) => { if (path.length) paths.push(path); if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], [...path, k]); };
  walk(full(), []);
  let n = 0;
  for (const path of paths) for (const bad of [null, [], {}, '', '__proto__', -1, 2.5, 1e6, true, [[1, 1]]]) {
    const f = full();
    path.slice(0, -1).reduce((o, k) => o[k], f)[last(path)] = bad;
    let fault;
    try {
      const r = model.readProject(text(f));
      fault = r.error ? (['format', 'version'].includes(path[0]) ? 'none' : r.error) : faultOf(r.project);
    } catch (e) { fault = `${e.name}: ${e.message}`; }
    if (fault !== 'none') return [n, `${path.join('.')} = ${JSON.stringify(bad)}: ${fault}`];
    n++;
  }
  return [n > 1000, 'none'];
}, [true, 'none']);

// ---------------- 3. a project comes back from its file ----------------
/** Every kind of change, with what it makes of the full project. The last list checks the way through the store. */
const CHANGES = [
  ['name', (p) => model.setName(p, 'Shelf'), (f) => { f.name = 'Shelf'; }],
  ['a name with a control character', (p) => model.setName(p, 'Sh\nelf'), (f) => { f.name = 'Shelf'; }],
  ['a name without a usable character', (p) => model.setName(p, '\n\t'), (f) => { f.name = 'Project'; }],
  ['board', (p) => model.setBoard(p, { cols: 4, rows: 4 }), (f) => { f.board = { cols: 4, rows: 4 }; }],
  ['a board over the limit', (p) => model.setBoard(p, { cols: 99, rows: 0 }), (f) => { f.board = { cols: 60, rows: 1 }; }],
  ['setting', (p) => model.setSettings(p, { wallHeight: 30, turns: 'round' }), (f) => { Object.assign(f.settings, { wallHeight: 30, turns: 'round' }); }],
  ['a setting over the limit', (p) => model.setSettings(p, { width: 9 }), (f) => { f.settings.width = 6; }],
  ['draw', (p) => model.addRoute(p, { id: 'n', points: [[0, 0], [0, 3]] }), (f) => { f.routes.push({ id: 'n', points: [[0, 0], [0, 3]] }); }],
  ['reshape, with the choice moved', (p) => model.setRoute(p, 'b', { points: [[8, 1], [8, 7]] }), (f) => { f.routes[1].points = [[8, 1], [8, 7]]; f.crossings[1].cell = [8, 4]; }],
  ['own width of a route', (p) => model.setRoute(p, 'b', { width: 3 }), (f) => { f.routes[1].width = 3; }],
  ['a route that follows the project again', (p) => model.setRoute(p, 'a', { width: undefined }), (f) => { delete f.routes[0].width; }],
  ['delete a route', (p) => model.removeRoute(p, 'c'), (f) => { f.routes.splice(2, 1); f.crossings.pop(); }],
  ['choice at a crossing', (p) => model.setCrossing(p, { cell: [10, 4], under: 'a', over: 'c', along: 'row' }), (f) => { f.crossings[2] = { cell: [10, 4], under: 'a', over: 'c', along: 'row' }; }],
  ['a crossing joined again', (p) => model.setCrossing(p, { cell: [5, 4], under: null }), (f) => { f.crossings.splice(1, 1); }],
  ['place', (p) => model.addPart(p, { id: 'n', cell: [0, 0], turn: 0, params: { shape: 'winder' } }), (f) => { f.parts.push({ id: 'n', cell: [0, 0], turn: 0, params: { shape: 'winder' } }); }],
  ['move', (p) => model.setPart(p, 's', { cell: [0, 1] }), (f) => { f.parts[0].cell = [0, 1]; }],
  ['turn', (p) => model.setPart(p, 's', { turn: 2 }), (f) => { f.parts[0].turn = 2; }],
  ['parameters of a part', (p) => model.setPart(p, 'h1', { params: { shape: 'holder', holderWidth: 60 } }), (f) => { f.parts[1].params.holderWidth = 60; }],
  ['delete a part', (p) => model.removePart(p, 'h2'), (f) => { f.parts.splice(2, 1); }],
  ['edit', (p) => model.setEdit(p, 'straight@1,4,3:1,6,none', { exits: [[1, 4, 1]] }), (f) => { f.edits[2] = { part: 'straight@1,4,3:1,6,none', exits: [[1, 4, 1]] }; }],
  ['an edit taken away', (p) => model.setEdit(p, 'bridge@4,4,3:1,1', null), (f) => { f.edits.splice(1, 1); }],
];
const outcome = (expect) => body(changed(expect));

check('round trip: the text holds the project as it was opened', () => JSON.parse(model.writeProject(open(full()))), full());
const back = await answer(() => { const t = model.writeProject(open(full())); return model.readProjectFile({ size: t.length, text: async () => t }); });
check('round trip through a file', () => (typeof back === 'string' ? back : [back.clean, body(back.project)]), [true, body(full())]);
check('round trip of a new project, with its start values', () => JSON.parse(model.writeProject(model.newProject({ name: 'Desk', cols: 12, rows: 8 }))), file());
for (const [what, change, expect] of CHANGES) {
  check(`round trip after a change: ${what}`, () => {
    const p = freeze(change(open(full())));
    const r = model.readProject(model.writeProject(p));
    return [body(p), r.clean, body(r.project)];
  }, [outcome(expect), true, outcome(expect)]);
}
check('round trip after the floor went up under a low wall of the project and of a route', () => {
  const low = file({ settings: { ...START, wallHeight: 8 }, routes: [{ id: 'a', points: [[0, 0]], wallHeight: 7.5 }] });
  const p = freeze(model.setSettings(open(low), { floorThickness: 5 }));
  return [p.settings.floorThickness, p.settings.wallHeight, model.readProject(model.writeProject(p)).clean, faultOf(p)];
}, [5, 10, true, 'none']);
check('an entry added without id gets a free one, at the end of its list', () => {
  let p = open(full());
  for (let i = 0; i < 20; i++) p = freeze(model.addPart(model.addRoute(p, { points: [[0, i % 8]] }), { cell: [0, 0], turn: 0, params: { shape: 'hub' } }));
  return [p.routes.length, plain(last(p.routes).points), p.parts.length, last(p.parts).params.shape, faultOf(p)];
}, [26, [[0, 3]], 25, 'hub', 'none']);

// the parameters of a placed part
const stored = (params) => { const p = plain(model.placedParams(params)); return [p, plain(model.placedParams(p))]; };
const twice = (p) => [p, p];
check('stored: a holder as it starts', () => stored(clampParams({ shape: 'holder' })), twice({ shape: 'holder' }));
check('stored: a holder with the middle rail only', () => stored({ shape: 'holder', holderSlots: '010' }), twice({ shape: 'holder', holderSlots: '010' }));
check('stored: a holder with all rails beside holderMount 1', () => stored({ shape: 'holder', holderSlots: '111', holderMount: 1 }), twice({ shape: 'holder', holderSlots: '111', holderMount: 1 }));
check('stored: a hook lower than its opening', () => stored({ shape: 'hook', hookInner: 8 }), twice({ shape: 'hook', hookGap: 6, hookInner: 8 }));
check('stored: neither pitch nor edgeGap', () => stored({ shape: 'S', pitch: 40, edgeGap: 3 }), twice({ shape: 'S' }));
/** A part placed as given, saved, opened and then edited: the rails or the opening of the part that is built. */
const reopened = (params, patch, key) => {
  const p = model.readProject(model.writeProject(model.addPart(model.newProject({ name: 'Desk', cols: 12, rows: 8 }), { id: 'p', cell: [0, 0], turn: 0, params }))).project;
  return clampParams(model.setPart(p, 'p', { params: { ...p.parts[0].params, ...patch } }).parts[0].params)[key];
};
check('a holder with a snap in every column, 150 mm wide after opening: rails', () => reopened(clampParams({ shape: 'holder' }), { holderWidth: 150 }, 'holderSlots'), '11111');
check('a hook with hookInner 8, 16 after opening: hookGap', () => reopened({ shape: 'hook', hookInner: 8 }, { hookInner: 16 }, 'hookGap'), 6);

// a placed part leaves out what a link leaves out, and is the same part again
check('stored: 400 random parts against the link of the same part, first difference', () => {
  const rnd = random(5);
  for (let n = 0; n < 400; n++) {
    const p = { shape: ['S', 'Y', 'ramp', 'hub', 'hook', 'holder', 'winder'][n % 7] };
    for (const [k, d] of Object.entries(DEFAULTS)) {
      if (['shape', 'pitch', 'edgeGap'].includes(k) || rnd(3)) continue;
      if (CHOICES[k]) p[k] = CHOICES[k][rnd(CHOICES[k].length)];
      else if (typeof d === 'boolean') p[k] = rnd(2) === 1;
      else if (typeof d === 'number') p[k] = [rnd(14), rnd(130), rnd(1000) / 10, d][rnd(4)];
      else p[k] = ['*', '1', '0101', '3021', '111', '1111111'][rnd(6)];
    }
    const q = clampParams(p), s = model.placedParams(p);
    if (!isDeepStrictEqual(clampParams(s), q)) return `another part: ${JSON.stringify(p)}`;
    // the link loses the rails of a holder with ones only beside a holderMount that says less; a project must not
    const apart = /^1+$/.test(q.holderSlots) && q.holderMount > 0 && q.holderMount < q.holderSlots.length ? ['holderSlots'] : [];
    const names = (list) => list.filter((k) => !apart.includes(k)).sort().join();
    if (names(Object.keys(s)) !== names(toHash(q).split('&').map((x) => x.split('=')[0]))) return `${Object.keys(s)} against ${toHash(q)}`;
  }
  return 'none';
}, 'none');

// ---------------- 4. drawing, reshaping and crossings ----------------
const BOARD = { cols: 12, rows: 8 };
/** The cells of a line, in order: two lists of points can draw the same line. */
const cellsOf = (points) => points.slice(1).reduce((out, [x, y]) => {
  let [a, b] = last(out);
  while (a !== x || b !== y) { a += Math.sign(x - a); b += Math.sign(y - b); out.push([a, b]); }
  return out;
}, [points[0]]);
for (const [what, from, cells, want] of [
  ['straight on along a row', [[2, 2]], [[5, 2]], [[2, 2], [5, 2]]],
  ['straight on up a column', [[2, 6]], [[2, 1]], [[2, 6], [2, 1]]],
  ['further in line', [[2, 2], [4, 2]], [[7, 2]], [[2, 2], [7, 2]]],
  ['out of line, more columns than rows', [[2, 2]], [[6, 4]], [[2, 2], [6, 2], [6, 4]]],
  ['out of line, more rows than columns', [[2, 2]], [[4, 6]], [[2, 2], [2, 6], [4, 6]]],
  ['out of line, as many of both', [[2, 2]], [[5, 5]], [[2, 2], [5, 2], [5, 5]]],
  ['a turn after a straight', [[2, 2], [5, 2]], [[7, 5]], [[2, 2], [5, 2], [5, 5], [7, 5]]],
  ['back over the last cells', [[2, 2], [5, 2], [5, 5]], [[5, 3]], [[2, 2], [5, 2], [5, 3]]],
  ['back around a turn, cell by cell', [[2, 2], [5, 2], [5, 4]], [[5, 3], [5, 2], [4, 2]], [[2, 2], [4, 2]]],
  ['back to the first cell', [[2, 2], [4, 2]], [[3, 2], [2, 2]], [[2, 2]]],
  ['back and then down', [[2, 2], [6, 2]], [[4, 4]], [[2, 2], [4, 2], [4, 4]]],
  ['the cell where it ends', [[2, 2], [4, 2]], [[4, 2]], [[2, 2], [4, 2]]],
  ['off the board to the right', [[2, 2]], [[15, 2]], [[2, 2], [11, 2]]],
  ['off the board to the left', [[2, 2]], [[-3, 2]], [[2, 2], [0, 2]]],
  ['off the board over the corner', [[11, 5]], [[20, 20]], [[11, 5], [11, 7]]],
]) check(`drawing: ${what}`, () => cellsOf(cells.reduce((p, c) => freeze(model.routeTo(p, c, BOARD)), freeze(from))), cellsOf(want));

check('an end moved: longer, shorter, with a turn, the start', () => [
  model.moveEnd(freeze([[1, 1], [1, 5], [6, 5]]), 'end', [6, 7], BOARD),
  model.moveEnd(freeze([[1, 1], [1, 5], [6, 5]]), 'end', [3, 5], BOARD),
  model.moveEnd(freeze([[1, 1], [1, 5]]), 'end', [4, 6], BOARD),
  model.moveEnd(freeze([[1, 1], [1, 5], [6, 5]]), 'start', [4, 1], BOARD),
].map(cellsOf), [[[1, 1], [1, 5], [6, 5], [6, 7]], [[1, 1], [1, 5], [3, 5]], [[1, 1], [1, 5], [4, 5], [4, 6]], [[4, 1], [1, 1], [1, 5], [6, 5]]].map(cellsOf));

const JOG = [[3, 1], [3, 4], [6, 4], [6, 7]];
for (const [points, index, by, want] of [
  [JOG, 1, 2, [[3, 1], [3, 6], [6, 6], [6, 7]]],
  [JOG, 1, -3, [[3, 1], [6, 1], [6, 7]]],
  [JOG, 1, 3, [[3, 1], [3, 7], [6, 7]]],
  [JOG, 1, 9, [[3, 1], [3, 7], [6, 7]]],                                  // at most to the edge of the board
  [JOG, 0, 2, [[5, 1], [5, 4], [6, 4], [6, 7]]],                          // the end on it moves too
  [JOG, 2, -2, [[3, 1], [3, 4], [4, 4], [4, 7]]],
  [JOG, 0, 3, [[6, 1], [6, 7]]],                                          // three stretches in one line become one
  [[[1, 5], [1, 1], [3, 1], [3, 7]], 0, 2, [[3, 5], [3, 7]]],             // what would go forth and back is gone
  [[[3, 1], [3, 4]], 0, 2, [[5, 1], [5, 4]]],
  [[[3, 1], [3, 4]], 0, -9, [[0, 1], [0, 4]]],
  [[[3, 1], [3, 4]], 0, 0, [[3, 1], [3, 4]]],
]) check(`stretch ${index} of ${JSON.stringify(points)} moved by ${by}`, () => plain(model.moveStretch(freeze(points), index, by, BOARD)), want);

check('4000 random moves: first line that is no route, or whose other end moved', () => {
  const rnd = random(11), near = (v, max) => Math.max(0, Math.min(max, v)), same = isDeepStrictEqual;
  const strict = (p) => pointsOK(p) && p.every(([x, y]) => x < BOARD.cols && y < BOARD.rows)
    && p.every((q, i) => i < 2 || (q[0] === p[i - 1][0]) !== (p[i - 1][0] === p[i - 2][0])); // a turn at every point
  let p = [[5, 5]];
  for (let n = 0; n < 4000; n++) {
    const before = p, cell = [rnd(18) - 3, rnd(14) - 3], target = [near(cell[0], 11), near(cell[1], 7)], kind = rnd(4);
    const index = rnd(Math.max(1, p.length - 1)), by = rnd(9) - 4;
    let fits;
    if (kind === 0 || p.length === 1) {
      p = model.routeTo(p, cell, BOARD);
      fits = pointsOK(p) && same(p[0], before[0]) && same(last(p), target);
    } else if (kind === 1) {
      const start = rnd(2) === 0;
      p = model.moveEnd(p, start ? 'start' : 'end', cell, BOARD);
      fits = strict(p) && same(start ? last(p) : p[0], start ? last(before) : before[0]) && same(start ? p[0] : last(p), target);
    } else {
      const upright = before[index][0] === before[index + 1][0];
      const moved = (q) => (upright ? [near(q[0] + by, 11), q[1]] : [q[0], near(q[1] + by, 7)]);
      p = model.moveStretch(p, index, by, BOARD);
      fits = strict(p) && same(p[0], index === 0 ? moved(before[0]) : before[0]) && same(last(p), index === before.length - 2 ? moved(last(before)) : last(before));
    }
    if (!fits) return `${JSON.stringify(before)} to ${JSON.stringify(p)}: ${['drawn to', 'end to', 'stretch', 'stretch'][kind]} ${kind < 2 ? cell : [index, by]}`;
    p = plain(p);
    if (p.length > 12) p = [[rnd(12), rnd(8)]];
    // drawing may leave a point inside a straight line, and a stretch is counted between turns
    p = p.filter((q, i) => i === 0 || i === p.length - 1 || (q[0] === p[i - 1][0]) !== (p[i + 1][0] === q[0]));
  }
  return 'none';
}, 'none');

// a choice at a crossing while its routes change; b crosses a at (5,4), c at (2,4)
const crossed = (extra = {}) => open(file({
  routes: [{ id: 'a', points: [[1, 4], [10, 4]] }, { id: 'b', points: [[5, 1], [5, 7]] }, { id: 'c', points: [[2, 1], [2, 7]] }],
  crossings: [{ cell: [2, 4], under: 'c', over: 'a', along: 'column' }, { cell: [5, 4], under: 'a', over: 'b', along: 'row' }], ...extra,
}));
const other = { cell: [2, 4], under: 'c', over: 'a', along: 'column' };
const ab = (cell, along = 'row') => ({ cell, under: 'a', over: 'b', along });
const choices = (p) => plain(p.crossings).sort((x, y) => x.cell[0] - y.cell[0]);
for (const [what, points, want] of [
  ['stays while the routes share its cell, also with a nearer place in the list', [[4, 7], [4, 1], [5, 1], [5, 7]], ab([5, 4])],
  ['goes along when the route moves', [[8, 1], [8, 7]], ab([8, 4])],
  ['goes to the nearest of two new crossings', [[9, 1], [9, 7], [7, 7], [7, 1]], ab([7, 4])],
  ['goes to the nearest one, also when another comes first by column', [[1, 1], [1, 7], [7, 7], [7, 1]], ab([7, 4])],
  ['ends with the last crossing', [[5, 1], [5, 3]], undefined],
]) check(`choice ${what}`, () => choices(model.setRoute(crossed(), 'b', { points })), [other, want].filter(Boolean));
check('choice where the route below now runs down: along follows it', () => {
  const p = crossed({ routes: [{ id: 'a', points: [[1, 4], [10, 4]] }, { id: 'b', points: [[5, 1], [5, 6], [9, 6]] }], crossings: [ab([5, 4])] });
  return choices(model.setRoute(p, 'a', { points: [[7, 3], [7, 7]] }));
}, [ab([7, 6], 'column')]);
check('two choices of the same routes: one stays, the other goes to the crossing without a choice', () => {
  const second = { cell: [8, 4], under: 'b', over: 'a', along: 'column' };
  const p = crossed({ routes: [{ id: 'a', points: [[1, 4], [11, 4]] }, { id: 'b', points: [[5, 1], [5, 6], [8, 6], [8, 1]] }], crossings: [ab([5, 4]), second] });
  return choices(model.setRoute(p, 'b', { points: [[10, 1], [10, 6], [8, 6], [8, 1]] }));
}, [{ cell: [8, 4], under: 'b', over: 'a', along: 'column' }, ab([10, 4])]);
// b crosses a at (5,4) with a choice and at (8,4) without one: a place the routes had before is not a new one
for (const [what, points, want] of [
  ['ends when only a crossing from before is left', [[8, 6], [8, 1]], []],
  ['passes over a nearer crossing from before to a new one', [[10, 1], [10, 6], [8, 6], [8, 1]], [ab([10, 4])]],
]) check(`choice ${what}`, () => {
  const p = crossed({ routes: [{ id: 'a', points: [[1, 4], [11, 4]] }, { id: 'b', points: [[5, 1], [5, 6], [8, 6], [8, 1]] }], crossings: [ab([5, 4])] });
  return choices(model.setRoute(p, 'b', { points }));
}, want);
check('choice of a deleted route goes with it, the others stay', () => choices(model.removeRoute(crossed(), 'b')), [other]);

// ---------------- 5. the kept copy: two tabs, failing storage, damaged text ----------------
const TEXT = 'uw-project', MARK = 'uw-project-saved';
let clock = 0;
Object.defineProperty(performance, 'now', { configurable: true, writable: true, value: () => clock });

// A layout of one part for each route, named as the app names it. Only what the store needs of a layout.
const partsOf = (project) => {
  const seen = new Map();
  return project.routes.map((r) => {
    const id = `straight@${r.points[0]},0:1,${cellsOf(r.points).length},none`, n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    return n === 1 ? id : `${id}~${n}`;
  });
};
let derived = 0;
const derive = (project) => { derived++; return { parts: partsOf(project), project }; };
const prune = (project, before) => {
  const now = partsOf(project), then = partsOf(before), gone = project.edits.filter((e) => !now.includes(e.part)).map((e) => e.part);
  return { project: gone.length ? { ...project, edits: project.edits.filter((e) => now.includes(e.part)) } : project, dropped: gone.filter((id) => then.includes(id)) };
};
/** One tab, or the same tab after a reload: a store on what the browser holds, with a window of its own. */
const openTab = () => {
  const heard = [];
  globalThis.window = { addEventListener: (type, fn) => { if (type === 'storage') heard.push(fn); }, removeEventListener() {} };
  try {
    const store = storage.createStore({ derive, prune });
    return { store, tell: (key = TEXT) => heard.forEach((fn) => fn({ key })) };
  } finally { delete globalThis.window; }
};
const tab = () => openTab().store;
/** A browser that holds this, and nothing refused. */
const browser = (content = {}) => { kept = { ...content }; refused = () => false; journal = []; clock += 10000; };
const rename = (name) => (p) => model.setName(p, name);
const nameOf = (content) => (content == null ? content : JSON.parse(content).name);
/** A project of its own: parts of the test layout, with an edit of the route a. */
const EDITED = 'straight@5,1,0:1,7,none';
const small = (content = {}) => file({ routes: [{ id: 'a', points: [[5, 1], [5, 7]] }, { id: 'b', points: [[1, 4], [10, 4]] }], edits: [{ part: EDITED, floorThickness: 3 }], ...content });
const WAITING = { ok: false, waiting: true };

check('store without a kept project', () => {
  browser();
  const s = tab();
  return [s.project, s.other, s.blocked, s.canUndo, s.canRedo, s.visit, s.undo(), s.redo(), journal];
}, [null, null, null, false, false, null, false, false, []]);
for (const [what, content] of [['kept', undefined], ['that can be opened', text({ ...full(), version: 2 })]]) {
  check(`no project ${what}: a change is refused, there is no file to save, and nothing is written`, () => {
    browser(content ? { [TEXT]: content } : {});
    const s = tab();
    return [s.change(rename('Shelf'), 'name'), s.saveFile(), s.project, kept[TEXT], journal];
  }, [{ ok: false }, null, null, content, []]);
}
check('kept: a new project is written, and is there after a reload', () => {
  browser();
  const s = tab();
  const r = s.open(model.newProject({ name: 'Desk', cols: 12, rows: 8 }), { clean: true });
  const again = tab();
  return [r, s.kept, s.savedToFile, JSON.parse(kept[TEXT]), kept[MARK], body(again.project), again.savedToFile, again.canUndo];
}, [{ ok: true }, true, true, file(), '1', body(file()), true, false]);

for (const [what, change, expect] of CHANGES) {
  check(`kept and undone: ${what}`, () => {
    browser({ [TEXT]: text(full()) });
    // no edit goes here: pruning has cases of its own
    globalThis.window = undefined;
    const s = storage.createStore({ derive, prune: (project) => ({ project, dropped: [] }) });
    delete globalThis.window;
    const seen = [], look = (r) => seen.push(r, body(s.project), isDeepStrictEqual(JSON.parse(kept[TEXT]), plain(JSON.parse(model.writeProject(s.project)))), body(tab().project));
    look(s.change(change, what));
    look(s.undo() !== false);
    look(s.redo() !== false);
    return [...seen, s.canUndo, s.canRedo];
  }, [{ ok: true, dropped: [] }, outcome(expect), true, outcome(expect), true, body(full()), true, body(full()), true, outcome(expect), true, outcome(expect), true, false]);
}
check('a change over a limit: [answer, project, kept text, steps]', () => {
  const at = file({ routes: spots(300).map((id) => line(id, 0, 1)) });
  browser({ [TEXT]: text(at) });
  const s = tab(), before = s.project;
  return [s.change((p) => model.addRoute(p, { points: [[1, 1]] }), 'draw'), s.project === before, kept[TEXT] === text(at), s.canUndo];
}, [{ ok: false, limit: 'routes' }, true, true, false]);
check('the layout is derived when it is read, once for each project', () => {
  browser({ [TEXT]: text(small()) });
  derived = 0;
  const s = tab(), counts = [derived], parts = [];
  for (const change of [null, rename('Shelf')]) {
    if (change) { s.change(change, 'name'); counts.push(derived); }
    parts.push(s.layout.parts.length, s.layout.project === s.project);
    counts.push(derived);
  }
  return [counts, parts];
}, [[0, 1, 1, 2], [2, true, 2, true]]);
check('listeners hear a change, a save, a question and its answer, and see the new values', () => {
  browser({ [TEXT]: text(small()) });
  const { store, tell } = openTab(), heard = [];
  store.onChange(() => heard.push([nameOf(model.writeProject(store.project)), store.savedToFile, store.other?.why ?? null]));
  const seen = (act) => { heard.length = 0; act(); return last(heard); };
  return [seen(() => store.change(rename('Shelf'), 'name')), seen(() => store.saveFile()), seen(() => store.undo()),
    seen(() => { kept[TEXT] = text(file({ name: 'Theirs' })); tell(); }), seen(() => store.answer('other'))];
}, [['Shelf', false, null], ['Shelf', true, null], ['Desk', false, null], ['Desk', false, 'changed'], ['Theirs', false, null]]);

// the mark that the project is in a file
check('saved to a file: [name, text is the kept one, mark, in the page, after a reload]', () => {
  browser({ [TEXT]: model.writeProject(open(small())) });
  const s = tab(), before = s.savedToFile, f = s.saveFile();
  return [before, f.name, f.text === kept[TEXT], kept[MARK], s.savedToFile, tab().savedToFile];
}, [false, 'Desk.underware.json', true, '1', true, true]);
check('saved, then changed or undone: New project has to ask, also after a reload', () => ['change', 'undo'].map((how) => {
  browser({ [TEXT]: text(small()) });
  const s = tab();
  s.change(rename('Shelf'), 'name');
  s.saveFile();
  if (how === 'undo') s.undo(); else s.change(rename('Wall'), 'name');
  return [s.savedToFile, Object.hasOwn(kept, MARK), tab().savedToFile];
}), [[false, false, false], [false, false, false]]);
check('the mark goes before the text is written, and is set after it', () => {
  browser({ [TEXT]: text(small()), [MARK]: '1' });
  const s = tab();
  s.change(rename('Shelf'), 'name');
  const change = [...journal];
  journal = [];
  s.open(open(file()), { clean: true });
  return [change, last(journal), journal.indexOf(`remove ${MARK}`) < journal.indexOf(`write ${TEXT}`)];
}, [[`remove ${MARK}`, `write ${TEXT}`], `write ${MARK}`, true]);
check('opened: a clean file needs no question, the rest of a damaged one does; the steps start afresh', () => [true, false].map((clean) => {
  browser({ [TEXT]: text(small()), [MARK]: '1' });
  const s = tab();
  s.change(rename('Shelf'), 'name');
  s.undo();
  const r = s.open(open(file({ name: 'New' })), { clean });
  return [r, nameOf(kept[TEXT]), s.savedToFile, kept[MARK], s.canUndo, s.canRedo];
}), [[{ ok: true }, 'New', true, '1', false, false], [{ ok: true }, 'New', false, undefined, false, false]]);
check('file name without the characters Windows forbids', () => {
  browser({ [TEXT]: text(small({ name: 'a<>:"/\\|?*z' })) });
  return /^a[^<>:"/\\|?*]*z\.underware\.json$/.test(tab().saveFile().name);
}, true);
check('file name when nothing usable is left of the name', () => {
  browser({ [TEXT]: text(small({ name: '<>:"/\\|?*' })) });
  return tab().saveFile().name;
}, 'project.underware.json');

// storage that refuses. A full one refuses the long text and still takes the short mark
for (const [what, refuse] of [['full, so that only the mark fits', (k) => k === TEXT], ['refusing every write', () => true]]) {
  check(`storage ${what}: the change stays in the page, and nothing says that it is kept or saved`, () => {
    const before = text(small());
    browser({ [TEXT]: before, [MARK]: '1' });
    const s = tab(), seen = [];
    refused = refuse;
    seen.push(s.change(rename('Shelf'), 'name').ok, s.project.name, s.kept, kept[TEXT] === before);
    s.saveFile();
    seen.push(Object.hasOwn(kept, MARK), tab().savedToFile);
    clock += 1000;
    s.change(rename('Wall'), 'name');
    seen.push(s.kept);
    refused = () => false;
    clock += 1000;
    s.change((p) => model.setBoard(p, { cols: 20, rows: 8 }), 'board');
    seen.push(s.kept, body(tab().project).name, s.undo() !== false, s.project.name, nameOf(kept[TEXT]));
    return seen;
  }, [true, 'Shelf', false, true, false, false, false, true, 'Wall', true, 'Wall', 'Wall']);
}
check('storage that is blocked: a project can still be made and changed', () => {
  browser();
  const now = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  try {
    const s = tab();
    return [s.project, s.open(open(small()), { clean: true }).ok, s.change(rename('Shelf'), 'name').ok, s.project.name, s.kept];
  } finally { Object.defineProperty(globalThis, 'localStorage', now); }
}, [null, true, true, 'Shelf', false]);

check('storage too full for the text: no mark after a clean file is opened, nor after "keep this one" of a saved project', () => ['open', 'keep'].map((how) => {
  browser({ [TEXT]: text(small()), [MARK]: '1' });
  const s = tab();
  if (how === 'keep') {
    kept[TEXT] = text(file({ name: 'Theirs' }));
    s.change(rename('Shelf'), 'name');
    s.saveFile();
  }
  refused = (k) => k === TEXT;
  const r = how === 'open' ? s.open(open(file({ name: 'New' })), { clean: true }) : s.answer('mine');
  const again = tab();
  return [r.ok, s.project.name, s.kept, Object.hasOwn(kept, MARK), again.project.name, again.savedToFile];
}), [[true, 'New', false, false, 'Desk', false], [true, 'Desk', false, false, 'Theirs', false]]);
check('storage that takes a text but does not give it back: nothing is written over what may be there', () => ['change', 'open'].map((how) => {
  const theirs = text(file({ name: 'Theirs' })), read = localStorage.getItem;
  const unreadable = () => { localStorage.getItem = () => { throw new Error('not readable'); }; };
  browser({ [TEXT]: text(small()) });
  try {
    if (how === 'open') unreadable(); // from the start of the page
    const s = tab();
    kept[TEXT] = theirs;              // by another tab
    unreadable();
    if (how === 'open') s.open(open(file({ name: 'Shelf' })), { clean: true }); else s.change(rename('Shelf'), 'name');
    const seen = [s.project.name, s.kept];
    s.saveFile();
    return [...seen, kept[TEXT] === theirs, journal.filter((x) => x.startsWith('write'))];
  } finally { localStorage.getItem = read; }
}), [['Shelf', false, true, []], ['Shelf', false, true, []]]);

// a kept copy that cannot be opened as it is
const DAMAGED = text({ ...small(), settings: { ...START, width: 9 } }), NEWER = text({ ...small(), version: 2 }), UNUSABLE = 'not a project';
const REST = body(small({ settings: { ...START, width: 6 } }));
for (const [why, content] of [['damaged', DAMAGED], ['newer', NEWER], ['unusable', UNUSABLE]]) {
  check(`kept copy that is ${why}: nothing is written before the person has chosen`, () => {
    browser({ [TEXT]: content, [MARK]: '1' });
    const { store, tell } = openTab();
    const start = [kept[TEXT] === content, store.project, store.blocked.why, store.blocked.text === content, store.blocked.project !== null, store.other];
    store.undo(); store.redo(); tell('uw-lang'); tell();
    return [...start, store.project, store.blocked?.why, kept[TEXT] === content, journal.filter((x) => x.endsWith(TEXT))];
  }, [true, null, why, true, why === 'damaged', null, null, why, true, []]); // only a damaged one has a rest to open
  check(`kept copy that is ${why}: a new project replaces it`, () => {
    browser({ [TEXT]: content });
    const s = tab();
    return [s.open(open(file({ name: 'New' })), { clean: true }), s.blocked, nameOf(kept[TEXT]), s.savedToFile];
  }, [{ ok: true }, null, 'New', true]);
}
check('kept copy that is damaged: its counts, and "open the rest"', () => {
  browser({ [TEXT]: DAMAGED, [MARK]: '1' });
  const s = tab(), { damage, project } = s.blocked;
  return [damage, body(project), s.open(project, { clean: false }), s.blocked, body(s.project), body(JSON.parse(kept[TEXT])), s.savedToFile, Object.hasOwn(kept, MARK), s.kept];
}, [{ routes: 0, parts: 0, values: 1 }, REST, { ok: true }, null, REST, REST, false, false, true]);

// Two tabs. This one has steps in both directions; then the other changes the project. `told` is with the
// storage event; without it this tab has to notice by itself, before it writes.
const pair = (told, theirs = (s) => s.change(rename('Theirs'), 'name'), prepare = () => {}) => {
  browser({ [TEXT]: text(small()) });
  const mine = openTab();
  for (const name of ['One', 'Two']) { clock += 1000; mine.store.change(rename(name), 'name'); }
  mine.store.undo();
  prepare(mine.store);
  const other = openTab();
  if (typeof theirs === 'string') kept[TEXT] = theirs; else theirs(other.store);
  journal = [];
  if (told) mine.tell();
  return { ...mine, theirs: other.store, tellThem: other.tell };
};
const TRY = [
  ['change', (s) => s.change(rename('Mine'), 'name'), WAITING],
  ['undo', (s) => s.undo(), false],
  ['redo', (s) => s.redo(), false],
  ['New project or Open file', (s) => s.open(open(file({ name: 'New' })), { clean: true }), WAITING],
];
for (const told of [true, false]) {
  const how = told ? 'told by the event' : 'without the event';
  for (const [what, act, want] of TRY) {
    check(`other tab changed the project, ${how}: ${what} is refused and nothing is written`, () => {
      const { store } = pair(told), before = store.project, asked = store.other?.why;
      const r = act(store);
      return [asked, r, store.other?.why, body(store.other.project).name, store.project === before, nameOf(kept[TEXT]), journal, store.canUndo, store.canRedo];
    }, [told ? 'changed' : undefined, want, 'changed', 'Theirs', true, 'Theirs', [], true, true]);
  }
  check(`other tab changed the project, ${how}: an edit in a visit is refused, "keep this one" leaves steps and visit`, () => {
    const { store, tellThem, theirs } = pair(told, undefined, (s) => s.beginVisit({ parts: [EDITED], all: true }));
    const r = store.change((p) => model.setEdit(p, EDITED, { floorThickness: 4 }), 'floor');
    const answered = store.answer('mine');
    const now = [store.other, store.visit, store.project.name, nameOf(kept[TEXT]), kept[MARK], store.canUndo];
    store.endVisit();
    now.push(store.canUndo); // the steps before the visit are there again
    if (told) tellThem(); // and now the other tab is asked
    const them = theirs.change(rename('Again'), 'name');
    return [r, plain(answered), ...now, them, theirs.other.why, nameOf(kept[TEXT])];
  }, [WAITING, { ok: true }, null, { parts: [EDITED], all: true }, 'One', 'One', undefined, false, true, WAITING, 'changed', 'One']);
  for (const inFile of [true, false]) {
    check(`other tab changed the project${inFile ? ' and saved it to a file' : ''}, ${how}: "use the other" takes it, writes nothing and starts afresh`, () => {
      const { store } = pair(told, (s) => { s.change(rename('Theirs'), 'name'); if (inFile) s.saveFile(); }, (s) => s.beginVisit({ parts: [EDITED], all: true }));
      store.change(rename('Mine'), 'name');
      return [store.answer('other'), store.project.name, store.other, store.visit, store.canUndo, store.canRedo, store.savedToFile, journal];
    }, [{ ok: true }, 'Theirs', null, null, false, false, inFile, []]);
  }
  check(`other tab changed the project, ${how}: the older version saved to a file does not make the newer one saved`, () => {
    const { store } = pair(told);
    const f = store.saveFile(), marked = Object.hasOwn(kept, MARK), reloaded = tab();
    const ask = [reloaded.project.name, reloaded.savedToFile];
    store.change(rename('Mine'), 'name');
    store.answer('other');
    return [nameOf(f.text), marked, nameOf(kept[TEXT]), ...ask, store.project.name, store.savedToFile];
  }, ['One', false, 'Theirs', 'Theirs', false, 'Theirs', false]);
  check(`other tab changed and saved, ${how}: this tab keeps its own version, and a reload has to ask`, () => {
    const { store } = pair(told, (s) => { s.change(rename('Theirs'), 'name'); s.saveFile(); });
    store.change(rename('Mine'), 'name');
    store.answer('mine');
    const again = tab();
    return [Object.hasOwn(kept, MARK), again.project.name, again.savedToFile];
  }, [false, 'One', false]);
  check(`other tab went back to the text of this one, ${how}: no question`, () => {
    const { store } = pair(told, (s) => { s.change(rename('Theirs'), 'name'); s.undo(); });
    return [store.other, store.change(rename('Mine'), 'name').ok, nameOf(kept[TEXT])];
  }, [null, true, 'Mine']);
  for (const [why, content] of [['newer', NEWER], ['unusable', UNUSABLE]]) {
    check(`other tab left a text that is ${why}, ${how}: only "keep this one" is offered`, () => {
      const { store } = pair(told, content);
      const r = store.change(rename('Mine'), 'name');
      const seen = [r, store.other.why, store.other.text === content, store.answer('other'), store.other?.why, store.project.name, kept[TEXT] === content];
      return [...seen, store.answer('mine'), store.other, nameOf(kept[TEXT])];
    }, [WAITING, why, true, { ok: false }, why, 'One', true, { ok: true }, null, 'One']);
  }
  check(`other tab left a damaged text, ${how}: the rest of it can be opened, and is then written`, () => {
    const { store } = pair(told, DAMAGED);
    kept[MARK] = '1';
    store.change(rename('Mine'), 'name');
    const { why, damage } = store.other, same = store.other.text === DAMAGED && kept[TEXT] === DAMAGED;
    return [why, damage, same, store.answer('other'), body(store.project), body(JSON.parse(kept[TEXT])), store.savedToFile, Object.hasOwn(kept, MARK), store.canUndo];
  }, ['damaged', { routes: 0, parts: 0, values: 1 }, true, { ok: true }, REST, REST, false, false, false]);
  check(`the kept text was removed, ${how}: no question, and the next change writes the whole project`, () => [TEXT, null].map((key) => {
    const { store, tell } = pair(false, () => { kept = {}; });
    if (told) tell(key);
    const before = [store.other, told ? store.kept : false, store.project.name];
    return [...before, store.change(rename('Mine'), 'name').ok, store.kept, nameOf(kept[TEXT])];
  }), Array(2).fill([null, false, 'One', true, true, 'Mine']));
}
check('the text changes again between the question and the answer: nothing is done, and the newer text is asked about', () => ['mine', 'other'].map((choice) => {
  const { store, theirs } = pair(true);
  clock += 1000;
  theirs.change(rename('Later'), 'name');
  const r = store.answer(choice);
  const now = [r, store.project.name, nameOf(kept[TEXT]), nameOf(store.other.text)];
  return [...now, store.answer(choice), store.project.name, nameOf(kept[TEXT])];
}), [[{ ok: false }, 'One', 'Later', 'Later', { ok: true }, 'One', 'One'], [{ ok: false }, 'One', 'Later', 'Later', { ok: true }, 'Later', 'Later']]);
check('a tab without a project takes what another tab made, and never writes over it', () => [true, false].map((told) => {
  browser();
  const mine = openTab();
  tab().open(open(file({ name: 'Theirs' })), { clean: true });
  if (told) mine.tell();
  else mine.store.open(open(file({ name: 'Mine' })), { clean: true });
  return [mine.store.other, mine.store.project?.name, nameOf(kept[TEXT])];
}), [[null, 'Theirs', 'Theirs'], [null, 'Theirs', 'Theirs']]);

// ---------------- 6. undo and redo ----------------
const start = (content = small()) => { browser({ [TEXT]: text(content) }); return tab(); };
const board = (cols) => (p) => model.setBoard(p, { cols, rows: 8 });
for (const [what, gaps, keys, want] of [
  ['699 ms apart', [699], ['board', 'board'], 1],
  ['701 ms apart', [701], ['board', 'board'], 2],
  ['600 ms apart, counted from the change just before', [600, 600], ['board', 'board', 'board'], 1],
  ['of two things', [10], ['width a', 'width b'], 2],
  ['with another change between them', [10, 10], ['board', 'width', 'board'], 3],
]) check(`changes ${what}: steps`, () => {
  const s = start();
  keys.forEach((key, i) => { if (i) clock += gaps[i - 1]; s.change(board(20 + i), key); });
  let n = 0;
  while (s.undo() !== false && n < 10) n++;
  return [n, body(s.project), s.redo() !== false];
}, [want, body(small()), true]);
check('a change right after undo is a step of its own, and ends the redo steps', () => {
  const s = start();
  s.change(board(20), 'board');
  s.undo();
  s.change(board(30), 'board');
  const after = [s.project.board.cols, s.canUndo, s.canRedo, s.redo()];
  s.undo();
  return [...after, body(s.project)];
}, [30, true, false, false, body(small())]);
for (const [what, same] of [
  ['a board of 61 columns, cut to the 60 it has', (p) => model.setBoard(p, { cols: 61 })],
  ['the same name', rename('Desk')],
  ['an end released where it was', (p) => model.setRoute(p, 'a', { points: model.moveEnd(p.routes[0].points, 'end', [5, 7], p.board) })],
]) check(`a change that changes nothing, ${what}: no step, nothing written, still saved, and redo goes on`, () => {
  const s = start(small({ board: { cols: 60, rows: 8 } }));
  s.change(rename('Shelf'), 'name');
  s.undo();
  s.saveFile();
  journal = [];
  const r = s.change(same, 'same');
  return [r, s.canUndo, s.savedToFile, kept[MARK], [...journal], s.redo() !== false, s.project.name];
}, [{ ok: true, dropped: [] }, false, true, '1', [], true, 'Shelf']);
check('205 changes: 200 steps', () => {
  const s = start();
  for (let i = 1; i <= 205; i++) { clock += 1000; s.change(rename(`n${i}`), 'name'); }
  let n = 0;
  while (s.undo() !== false && n < 300) n++;
  return [n, s.project.name, s.canUndo];
}, [200, 'n5', false]);

// an edit goes with its part, in the same step
check('an edit lost by a reshape is named, and comes back with the same undo', () => {
  const s = start();
  const r = s.change((p) => model.setRoute(p, 'a', { points: [[5, 1], [5, 6]] }), 'reshape');
  const after = plain(s.project.edits);
  s.undo();
  return [r, after, body(s.project), s.canUndo, body(JSON.parse(kept[TEXT]))];
}, [{ ok: true, dropped: [EDITED] }, [], body(small()), false, body(small())]);
check('an edit whose part never was goes with the next change, without a word', () => {
  const s = start(small({ edits: [{ part: EDITED, floorThickness: 3 }, { part: 'straight@9,9,0:1,2,none', latches: false }] }));
  return [s.change(rename('Shelf'), 'name'), plain(s.project.edits)];
}, [{ ok: true, dropped: [] }, [{ part: EDITED, floorThickness: 3 }]]);
check('two equal routes: the edit of the second, then the first is deleted, then undo', () => {
  const twins = file({ routes: [{ id: 'a', points: [[1, 1], [1, 4]] }, { id: 'b', points: [[1, 1], [1, 4]] }] }), second = 'straight@1,1,0:1,4,none~2';
  const s = start(twins);
  s.beginVisit({ parts: [second], all: false });
  s.change((p) => model.setEdit(p, second, { wallThickness: 3 }), 'wall');
  s.endVisit();
  const edited = body(s.project);
  const r = s.change((p) => model.removeRoute(p, 'a'), 'delete a');
  const after = [s.project.routes.length, plain(s.layout.parts), plain(s.project.edits)];
  s.undo();
  return [edited.edits, r, ...after, isDeepStrictEqual(body(s.project), edited)];
}, [[{ part: 'straight@1,1,0:1,4,none~2', wallThickness: 3 }], { ok: true, dropped: ['straight@1,1,0:1,4,none~2'] }, 1, ['straight@1,1,0:1,4,none'], [], true]);

// a visit to the editor is one step, whatever happens in it
const floor = (v) => (p) => model.setEdit(p, EDITED, { floorThickness: v });
const visit = (s, ...values) => { s.beginVisit({ parts: [EDITED], all: false }); for (const v of values) { s.change(floor(v), 'floor'); clock += 1000; } s.endVisit(); };
const withFloor = (v) => body(small({ edits: [{ part: EDITED, floorThickness: v }] }));
check('draw, then a visit with three changes: one undo, one redo', () => {
  const s = start(small({ routes: [], edits: [] }));
  s.change((p) => model.addRoute(p, { id: 'a', points: [[5, 1], [5, 7]] }), 'draw');
  const drawn = body(s.project);
  s.beginVisit({ parts: [EDITED], all: false });
  const during = plain(s.visit);
  for (const [i, edit] of [{ floorThickness: 3 }, { floorThickness: 3, latches: false }, { floorThickness: 4, latches: false }].entries()) {
    clock += 1000;
    s.change((p) => model.setEdit(p, EDITED, edit), `edit ${i}`);
  }
  s.endVisit();
  const all = body(s.project), seen = [during, s.visit, all.edits];
  s.undo();
  seen.push(isDeepStrictEqual(body(s.project), drawn));
  s.redo();
  seen.push(isDeepStrictEqual(body(s.project), all));
  s.undo(); s.undo();
  return [...seen, s.project.routes.length, s.canUndo];
}, [{ parts: [EDITED], all: false }, null, [{ part: EDITED, floorThickness: 4, latches: false }], true, true, 0, false]);
check('undo inside a visit stops at its start, redo goes on in it, and what is left of it is one step', () => {
  const s = start(), seen = [];
  const look = (r) => seen.push([r, s.project.name, s.project.edits[0].floorThickness, s.canUndo, s.canRedo]);
  s.change(rename('Shelf'), 'name');
  s.beginVisit({ parts: [EDITED], all: false });
  look('begin');
  for (const v of [4, 5]) { clock += 1000; s.change(floor(v), 'floor'); }
  look('changed');
  for (const act of ['undo', 'undo', 'undo', 'redo']) look(s[act]() !== false);
  s.endVisit();
  for (const act of ['undo', 'redo', 'undo', 'undo']) { s[act](); seen.push([s.project.name, s.project.edits[0].floorThickness]); }
  return [...seen, body(s.project), s.canUndo];
}, [['begin', 'Shelf', 3, false, false], ['changed', 'Shelf', 5, true, false],
  [true, 'Shelf', 4, true, true], [true, 'Shelf', 3, false, true], [false, 'Shelf', 3, false, true], [true, 'Shelf', 4, true, true],
  ['Shelf', 3], ['Shelf', 4], ['Shelf', 3], ['Desk', 3], body(small()), false]);
check('a visit does not redo what was undone before it, and adds no step when all of it is undone', () => {
  const s = start();
  s.change(rename('Shelf'), 'name');
  clock += 1000;
  s.change(rename('Wall'), 'name');
  s.undo();
  s.beginVisit({ parts: [EDITED], all: false });
  const seen = [s.canRedo, s.redo(), s.project.name];
  s.change(floor(4), 'floor');
  s.undo();
  s.endVisit();
  s.undo();
  return [...seen, body(s.project), s.canUndo];
}, [false, false, 'Shelf', body(small()), false]);
check('two visits with the same control at once are two steps, and so are the changes before and after a visit', () => {
  const s = start(), seen = [];
  const quick = (v) => { s.beginVisit({ parts: [EDITED], all: false }); s.change(floor(v), 'floor'); s.endVisit(); };
  s.change(floor(2), 'floor');
  quick(4);
  quick(5);
  s.change(floor(1.5), 'floor');
  for (let i = 0; i < 4; i++) { s.undo(); seen.push(isDeepStrictEqual(body(s.project), withFloor([5, 4, 2, 3][i]))); }
  return [...seen, s.canUndo];
}, [true, true, true, true, false]);
check('a visit without a change adds no step and keeps the redo steps', () => {
  const s = start();
  s.change(rename('Shelf'), 'name');
  clock += 1000;
  s.change(rename('Wall'), 'name');
  s.undo();
  visit(s);
  const seen = [s.canRedo, s.redo() !== false, s.project.name];
  s.undo(); s.undo();
  return [...seen, body(s.project), s.canUndo];
}, [true, true, 'Wall', body(small()), false]);
check('a reload in the middle of a visit keeps its changes, and the next change is not part of the visit', () => {
  const s = start();
  s.beginVisit({ parts: [EDITED], all: false });
  s.change(floor(4), 'floor');
  const again = tab(), seen = [again.visit, isDeepStrictEqual(body(again.project), withFloor(4)), again.canUndo];
  again.change(floor(5), 'floor');
  clock += 1000;
  again.change(rename('Shelf'), 'name');
  again.undo(); again.undo();
  return [...seen, isDeepStrictEqual(body(again.project), withFloor(4)), again.canUndo];
}, [null, true, false, true, false]);

check('nothing but the project and its mark was written', () => [...touched].filter((k) => k !== TEXT && k !== MARK), []);

console.log(fail ? `project: ${fail} of ${cases} checks failed` : `project OK: ${cases} checks`);
process.exit(fail ? 1 : 0);
