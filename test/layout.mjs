// The layout: which parts a project of drawn routes needs, where they go, and what cannot be made.
//   1. worked examples of every rule, with parts and problems written out here;
//   2. the same examples as real solids: nothing overlaps, and a cable fits through every bridge;
//   3. where a part lies on the board, placed parts, edits, rows and the cell lookup;
//   4. random projects, judged by their solids and by the drawn lines, not by what the layout says of itself;
//   5. where two widths meet in line: the reducer, and what to do where there is none;
//   6. three hostile files within one second each.
// Expected values and the placing of solids are this file's own. A value or a transform taken from the module under
// test would agree with itself when it is wrong.
// Names of checks: `routes:` needs parts, turns and bridges; `whole:` also needs the other problems, placed parts,
// edits, rows and the lookup; `reducers:` and `advice:` are those of 5.
import { isDeepStrictEqual } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import Module from '../web/vendor/manifold.js';
import { armWidth, buildPart, clampParams, hookLayout, slotZ, snapPlan, snapRails, wallCells, wallJoints } from '../web/geometry.js';
import { isPartId, readProject, writeProject } from '../web/js/project.js';

// A module or export that is missing fails the checks that need it, and no others.
const layout = await import('../web/js/layout.js').catch((e) => ({ loadError: e.message.split('\n')[0] }));
const need = (name) => { if (!layout[name]) throw new Error(layout.loadError ?? `no export ${name}`); return layout[name]; };
/** Projects are never changed in place: here a write into one throws. */
const freeze = (v) => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };
const derive = (project) => need('derive')(freeze(project));
const prune = (project, before) => need('prune')(freeze(project), before && freeze(before));

let fail = 0, cases = 0;
const short = (v) => { const s = typeof v === 'string' ? v : JSON.stringify(v) ?? String(v); return s.length > 900 ? `${s.slice(0, 900)}... (${s.length} characters)` : s; };
/** Run one case: an exception is a failure of that case, not of the script. */
const check = (name, got, want) => {
  cases++;
  let r;
  try { r = got(); } catch (e) { r = `${e?.name}: ${e?.message}`; }
  if (isDeepStrictEqual(r, want)) return;
  fail++;
  console.log(`FAIL ${name}: got ${short(r)}, expected ${short(want)}`);
};

// ---------------- projects ----------------
const START = { width: 1, wallHeight: 18.6, wallThickness: 2, floorThickness: 2, turns: 'round', longest: 8 };
const LETTERS = 'abcdefghij';
/** `routes`: [points, own values] each; their ids are a, b, c in this order. */
const project = (routes, more = {}, settings = {}) => ({
  format: 'underware-project', version: 1, name: 'Desk', board: { cols: 12, rows: 9 }, settings: { ...START, ...settings },
  routes: routes.map(([points, own], i) => ({ id: LETTERS[i], points, ...own })), crossings: [], parts: [], edits: [], ...more,
});
const under = (cell, below, above, along = 'row') => ({ cell, under: below, over: above, along });
const high = (wallHeight) => ({ wallHeight });
const placed = (id, cell, turn, params) => ({ id, cell, turn, params });

// ---------------- expected values, as they are written below ----------------
/** 'straight@1,5,3:3,4,none h30 sharp': the id, then what the id does not say. */
const WORDS = { h: 'wallHeight', cross: 'crossHeight', floor: 'floorThickness', wall: 'wallThickness', passage: 'passage' };
function unfold(text) {
  const [id, ...words] = text.split(' ');
  const [, shape, column, row, turn, measures] = id.match(/^(\w+)@(-?\d+),(-?\d+),(\d):([^~]+)/);
  const n = measures.split(',').map((x) => (Number.isNaN(+x) ? x : +x)), params = { shape };
  // a value that is the usual one is not in `params`
  const put = (key, value, usual) => { if (value !== usual) params[key] = value; };
  put('widthUnits', n[0], 1);
  if (shape === 'straight') { put('lengthUnits', n[1], 2); put('cornerEnd', n[2], 'none'); }
  if (shape === 'L') { put('armA', n[1], 1); put('armB', n[2], 1); put('radius', n[3], 1); }
  if (shape === 'bridge') put('bridgeCross', n[1], 1);
  if (shape === 'reducer') { put('narrowUnits', n[1], 1); put('narrowPlace', n[2], 0); put('lengthUnits', n[3], 2); }
  if (shape === 'T' || shape === 'X') for (let i = 0; i < n.length / 3; i++) {
    const arm = 'ABCD'[i];
    if (i) put(`width${arm}`, n[3 * i], n[0]);
    put(`arm${arm}`, n[3 * i + 1], 1);
    put(`shift${arm}`, n[3 * i + 2], 0);
  }
  let passage = null;
  for (const word of words) {
    const [, name, value] = word.match(/^([a-z]+?)([\d.]+)$/) ?? [], [key, bits] = word.split('=');
    if (name === 'passage') passage = +value;
    else if (name) params[WORDS[name]] = +value;
    else if (bits) params[key] = bits;
    else if (word.startsWith('cap')) params[word] = true;
  }
  return { id, params, turn: +turn, cell: [+column, +row], fixed: true, sharpForRoom: words.includes('sharp'), passage };
}
const tidy = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
const partSeen = ({ id, params, turn, cell, fixed, sharpForRoom, passage }) => ({
  id, params: Object.fromEntries(Object.entries(params).map(([k, v]) => [k, tidy(v)])), turn, cell, fixed, sharpForRoom, passage,
});
/** `routes` as 'ab'; `sides`, `what` and `why` are sets. */
const problem = (kind, routes, at, more = {}) => ({ kind, routes: [...routes], at, sides: [], what: [], why: [], ...more });
const sorted = (list) => [...list].sort();
const problemSeen = (q, want) => ({
  kind: q.kind, routes: q.routes, at: q.at, sides: sorted(q.sides), what: sorted(q.what), why: sorted(q.why),
  ...(want?.parts && { parts: q.parts }), ...(want?.cells && { cells: q.cells }),
});
const block = (x0, y0, x1, y1) => { const out = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y]); return out; };

// ---------------- worked examples ----------------
const A = [[1, 4], [10, 4]], down = (column) => [[column, 1], [column, 7]];
const A5 = { crossings: [under([5, 4], 'a', 'b')] }, A46 = { crossings: [under([4, 4], 'a', 'b'), under([6, 4], 'a', 'c')] };
const LINK = (h) => [[A], [[[5, 3], [5, 5]]], [[[1, 3], [10, 3]], high(h)], [[[1, 5], [10, 5]], high(h)]];
const LOOP = [[[2, 4], [8, 4], [8, 7], [5, 7], [5, 1]]];
const DOWN5 = 'straight@5,1,0:1,7,none', PAST5 = ['straight@1,4,3:1,4,none', 'straight@6,4,3:1,5,none'];
const LONG_A = ['straight@1,4,3:1,8,none', 'straight@9,4,3:1,2,none'];
const NO_BRIDGE = (...why) => problem('bridge', 'ab', [5, 4], { why: sorted(why) });
const HEIGHT = (routes, at, more) => problem('match', routes, at, { what: ['height'], ...more });
const TALL = { board: { cols: 12, rows: 12 } };
const WALL = (routes, at) => problem('match', routes, at, { what: ['wall'] });
const TURN = (at, sides, what = 'turn', more = {}) => problem('turn', 'a', at, { sides: sorted(sides), what: [what], why: ['noCell'], ...more });
/** The bridge of one crossing at (5,4): a low and a high route, with what lies in the row of a. */
const over = (hA, hB, passage) => [
  `${DOWN5}${hB === 18.6 ? '' : ` h${hB}`}`,
  ...['straight@1,4,3:1,3,none', `bridge@4,4,3:1,1${hB === 18.6 ? '' : ` cross${hB}`}${passage ? ` passage${passage}` : ''}`, 'straight@7,4,3:1,4,none']
    .map((t) => (hA === 18.6 ? t : `${t} h${hA}`)),
];

// name, project, parts, problems, and which checks need more than parts, turns and bridges: 'problems' or 'all'
const EXAMPLES = [
  ['one turn', project([[[[1, 1], [1, 5], [6, 5]]]]),
    ['straight@1,1,0:1,3,none', 'L@1,4,0:1,1,1,1', 'straight@3,5,3:1,4,none'], []],
  ['the line moves over by one column', project([[[[3, 1], [3, 4], [4, 4], [4, 7]]]]),
    ['straight@3,1,0:1,2,none', 'straight@3,3,0:1,2,right sharp', 'straight@4,5,2:1,2,right sharp', 'straight@4,6,0:1,2,none'], []],
  ['even width, extra cell on the right', project([[[[3, 1], [3, 4]], { width: 2 }]]), ['straight@2,1,0:2,4,none'], []],
  ['even width, extra cell on the left', project([[[[3, 1], [3, 4]], { width: 2, extra: 'left' }]]), ['straight@3,1,0:2,4,none'], []],
  ['bridge under two neighbours', project([[A], [down(5)], [down(6)]], { crossings: [under([5, 4], 'a', 'b'), under([6, 4], 'a', 'c')] }),
    [DOWN5, 'straight@6,1,0:1,7,none', 'straight@1,4,3:1,3,none', 'bridge@4,4,3:1,2', 'straight@8,4,3:1,3,none'], []],
  ['two routes on the same cells', project([[[[1, 1], [1, 4]]], [[[1, 1], [1, 4]]]]),
    ['straight@1,1,0:1,4,none', 'straight@1,1,0:1,4,none~2'], [problem('overlap', 'ab', [1, 1], { cells: block(1, 1, 1, 4) })], 'problems'],
  ['jog to the left', project([[[[5, 1], [5, 4], [4, 4], [4, 7]]]]),
    ['straight@5,1,0:1,2,none', 'straight@5,3,0:1,2,left sharp', 'straight@4,5,2:1,2,left sharp', 'straight@4,6,0:1,2,none'], []],
  ['wide jog, B missing', project([[[[3, 1], [3, 4], [5, 4], [5, 7]], { width: 2 }]]),
    ['straight@2,1,0:2,3,none', 'straight@4,6,0:2,2,none'],
    [TURN([3, 4], ['right'], 'turn', { cells: block(2, 4, 3, 5) }), TURN([5, 4], ['left'], 'turn', { cells: block(4, 4, 5, 5) })]],
  ['wide jog, A missing', project([[[[5, 1], [5, 4], [3, 4], [3, 7]], { width: 2 }]]),
    ['straight@4,1,0:2,1,none', 'L@4,4,3:2,0,1,0 sharp', 'L@3,3,1:2,0,1,0 sharp', 'straight@2,6,0:2,2,none'], []],
  ['split, drawn upwards', project([[[[1, 8], [1, 2]], { closeStart: true }]], {}, { longest: 3 }),
    ['straight@1,2,0:1,3,none', 'straight@1,5,0:1,3,none', 'straight@1,8,0:1,1,none capEnd'], []],
  ['X without arms', project([[[[4, 1], [4, 4], [6, 4], [6, 7]]], [[[8, 3], [5, 3], [5, 5], [2, 5]]]]),
    ['straight@4,1,0:1,2,none', 'straight@4,3,0:1,2,right sharp', 'straight@6,3,1:1,2,right sharp', 'straight@7,3,3:1,2,none',
      'straight@6,5,2:1,2,right sharp', 'straight@2,5,3:1,2,none', 'straight@4,5,3:1,2,right sharp', 'straight@6,6,0:1,2,none'],
    [TURN([5, 4], ['top', 'right', 'bottom', 'left'], 'crossing', { routes: ['a', 'b'] })]],
  ['T of two widths', project([[A, { width: 3 }], [[[6, 4], [6, 8]], { width: 2, wallHeight: 30 }]]),
    ['straight@1,5,3:3,3,none', 'T@7,3,1:3,1,0,2,1,0,3,1,0', 'straight@8,5,3:3,3,none', 'straight@5,7,0:2,2,none h30'],
    [HEIGHT('ab', [5, 6], { cells: block(5, 6, 6, 7), parts: ['T@7,3,1:3,1,0,2,1,0,3,1,0', 'straight@5,7,0:2,2,none'] })], 'problems'],
  ['T with a shift', project([[[[1, 4], [6, 4]], { width: 3 }], [[[6, 4], [10, 4]], { width: 2 }], [[[6, 4], [6, 8]]]]),
    ['straight@1,5,3:3,4,none', 'T@7,3,1:2,1,1,1,1,0,3,1,0', 'straight@8,5,3:2,3,none', 'straight@6,7,0:1,2,none'], []],
  ['X of two widths', project([[A, high(30)], [[[6, 1], [6, 8]], { width: 2 }]]),
    ['straight@5,1,0:2,2,none', 'X@5,3,0:2,1,0,1,1,0,2,1,0,1,1,0 h30', 'straight@1,4,3:1,3,none h30', 'straight@8,4,3:1,3,none h30', 'straight@5,6,0:2,3,none'],
    [HEIGHT('ab', [5, 2]), HEIGHT('ab', [5, 5])], 'problems'],
  ['one free cell, T and turn', project([[[[1, 2], [8, 2], [8, 8]]], [[[6, 2], [6, 8]]]]),
    ['straight@1,2,3:1,4,none', 'T@6,2,1:1,0,0,1,1,0,1,1,0', 'L@8,3,2:1,1,1,1', 'straight@6,4,0:1,5,none', 'straight@8,4,0:1,5,none'], []],
  ['one free cell, two turns', project([[[[3, 1], [3, 4], [5, 4], [5, 7]]]]),
    ['straight@3,1,0:1,2,none', 'L@3,3,0:1,1,1,1', 'straight@5,5,2:1,2,right sharp', 'straight@5,6,0:1,2,none'], []],
  ['height step', project([[[[1, 4], [5, 4]]], [[[5, 4], [9, 4]], high(30)]]),
    ['straight@1,4,3:1,5,none', 'straight@6,4,3:1,4,none h30'], [HEIGHT('ab', [5, 4], { cells: [[5, 4], [6, 4]] })], 'problems'],
  ['width and height step', project([[[[1, 1], [1, 4]], { width: 2 }], [[[1, 5], [1, 8]], { width: 3, wallHeight: 30 }]]),
    ['straight@0,1,0:2,4,none', 'straight@0,5,0:3,4,none h30'],
    [problem('match', 'ab', [0, 4], { what: ['height', 'width'], cells: [[0, 4], [1, 4], [0, 5], [1, 5], [2, 5]] })], 'problems'],
  ['bridge over one cell between', project([[A], [down(4), high(25)], [down(6)]], A46),
    ['straight@4,1,0:1,7,none h25', 'straight@6,1,0:1,7,none', 'straight@1,4,3:1,2,none', 'bridge@3,4,3:1,3 cross25', 'straight@8,4,3:1,3,none'], []],
  ['bridges over two cells between', project([[A], [down(4)], [down(7)]], { crossings: [under([4, 4], 'a', 'b'), under([7, 4], 'a', 'c')] }),
    ['straight@4,1,0:1,7,none', 'straight@7,1,0:1,7,none', 'straight@1,4,3:1,2,none', 'bridge@3,4,3:1,1', 'bridge@6,4,3:1,1', 'straight@9,4,3:1,2,none'], []],
  ['too high', project([[A], [down(5), high(41)]], A5), [`${DOWN5} h41`, ...PAST5], [NO_BRIDGE('high')]],
  ['two cells wide', project([[A], [down(5), { width: 2 }]], A5),
    ['straight@4,1,0:2,7,none', 'straight@1,4,3:1,3,none', 'straight@6,4,3:1,5,none'], [NO_BRIDGE('wide')]],
  ['turn without a cell', project([[[[1, 1], [2, 1], [2, 2], [3, 2], [3, 3]]]]),
    ['straight@1,1,3:1,2,left sharp', 'straight@3,3,2:1,2,right sharp'], [TURN([2, 2], ['top', 'right'], 'turn', { cells: [[2, 2]] })]],
  ['along the edge', project([[[[0, 0], [11, 0]], { width: 3 }]], {}, { longest: 3 }),
    ['straight@0,1,3:3,3,none', 'straight@3,1,3:3,3,none', 'straight@6,1,3:3,3,none', 'straight@9,1,3:3,3,none'],
    [problem('board', 'a', [0, 0], { sides: ['top'], cells: block(0, -1, 11, -1) })], 'problems'],
  ['two equal routes, different heights', project([[[[1, 1], [1, 4]]], [[[1, 1], [1, 4]], high(30)]], {}, { longest: 1 }),
    [1, 2, 3, 4].flatMap((row) => [`straight@1,${row},0:1,1,none`, `straight@1,${row},0:1,1,none~2 h30`]),
    [problem('overlap', 'ab', [1, 1], { cells: block(1, 1, 1, 4), parts: [1, 2, 3, 4].flatMap((row) => [`straight@1,${row},0:1,1,none`, `straight@1,${row},0:1,1,none~2`]) })], 'problems'],
  ...[['', [[4, 1], [4, 4], [10, 4]], 'noBefore'], [', drawn the other way', [[10, 4], [4, 4], [4, 1]], 'noAfter']].map(([way, points, side]) => [
    `every reason at once${way}`, project([[points], [[[5, 7], [5, 1]], { width: 2, wallHeight: 61 }]], A5),
    ['straight@4,1,0:1,2,none', 'straight@5,1,0:2,7,none h61', 'straight@4,3,0:1,2,right sharp', 'straight@7,4,3:1,4,none'],
    [NO_BRIDGE('wide', 'high', 'low', side)]]),
  ['bridge under a T arm', project(LINK(30), A5),
    ['straight@1,3,3:1,3,none h30', 'T@6,3,1:1,1,0,1,1,0,1,1,0 h30', 'straight@7,3,3:1,4,none h30',
      'straight@1,4,3:1,3,none', 'bridge@4,4,3:1,1 cross30 passage13', 'straight@7,4,3:1,4,none',
      'straight@1,5,3:1,3,none h30', 'T@4,5,3:1,1,0,1,0,0,1,1,0 h30', 'straight@7,5,3:1,4,none h30'], []],
  ['under a T arm of 45 mm', project(LINK(45), A5),
    ['straight@1,3,3:1,3,none h45', 'T@6,3,1:1,1,0,1,1,0,1,1,0 h45', 'straight@7,3,3:1,4,none h45', ...PAST5,
      'straight@1,5,3:1,3,none h45', 'T@4,5,3:1,1,0,1,0,0,1,1,0 h45', 'straight@7,5,3:1,4,none h45'], [NO_BRIDGE('high')]],
  ...[[10, 37.2], [10, 33]].map(([a, b]) => [`too low, ${a} under ${b}`, project([[A, high(a)], [down(5), high(b)]], A5),
    [`${DOWN5} h${b}`, ...PAST5.map((t) => `${t} h${a}`)], [NO_BRIDGE('low')]]),
  ...[[12, 30, 8], [10, 32.8, 5], [18.6, 37.2, 8], [18.6, 36, 8], [37.2, 37.2, 21], [18.6, 18.6]].map(([a, b, passage]) => [
    `cable that passes, ${a} under ${b}`, project([[A, high(a)], [down(5), high(b)]], A5), over(a, b, passage), []]),
  ['nothing chosen, different heights', project([[A], [down(5), high(37.2)]]),
    ['straight@5,1,0:1,2,none h37.2', 'X@5,3,0:1,1,0,1,1,0,1,1,0,1,1,0', 'straight@1,4,3:1,3,none', 'straight@7,4,3:1,4,none', 'straight@5,6,0:1,2,none h37.2'],
    [HEIGHT('ab', [5, 2]), HEIGHT('ab', [5, 5])], 'problems'],
  ['lowest channel', project([[A, high(7)], [down(5), high(8)]], A5), over(7, 8), []],
  ['crosses itself, below in the row', project([LOOP], { crossings: [under([5, 4], 'a', 'a', 'row')] }),
    ['straight@5,1,0:1,5,none', 'straight@2,4,3:1,2,none', 'bridge@4,4,3:1,1', 'L@8,5,2:1,1,1,1', 'L@5,6,0:1,1,1,1', 'L@7,7,3:1,1,1,1'], []],
  ['crosses itself, below in the column', project([LOOP], { crossings: [under([5, 4], 'a', 'a', 'column')] }),
    ['straight@5,1,0:1,2,none', 'bridge@5,3,0:1,1', 'straight@2,4,3:1,5,none', 'L@8,5,2:1,1,1,1', 'L@5,6,0:1,1,1,1', 'L@7,7,3:1,1,1,1'], []],
  ['end at a wall', project([[A], [[[6, 5], [6, 8]]]]), [...LONG_A, 'straight@6,5,0:1,4,none'], [WALL('ba', [6, 5])], 'problems'],
  ['closed end at a wall', project([[A], [[[6, 5], [6, 8]], { closeStart: true }]]), [...LONG_A, 'straight@6,5,0:1,4,none capStart'], []],
  ['drawn on to the line', project([[A], [[[6, 4], [6, 8]]]]),
    ['straight@1,4,3:1,4,none', 'T@7,4,1:1,1,0,1,1,0,1,1,0', 'straight@8,4,3:1,3,none', 'straight@6,6,0:1,3,none'], []],
  ['hub beside a channel', project([[A]], { parts: [placed('p', [5, 5], 0, { shape: 'hub' })] }),
    [...LONG_A, { id: 'p', params: { shape: 'hub' }, turn: 0, cell: [5, 5], fixed: false, sharpForRoom: false, passage: null }], [], 'all'],
  ['end beside a wide channel', project([[A, { width: 3 }], [[[6, 6], [6, 8]]]]),
    ['straight@1,5,3:3,8,none', 'straight@9,5,3:3,2,none', 'straight@6,6,0:1,3,none'], [WALL('ba', [6, 6])], 'problems'],
  ['end inside a wide channel', project([[A, { width: 3 }], [[[6, 5], [6, 8]]]]),
    ['straight@1,5,3:3,8,none', 'straight@9,5,3:3,2,none', 'straight@6,5,0:1,4,none'], [problem('overlap', 'ab', [6, 5], { cells: [[6, 5]] })], 'problems'],
  ['end on the line of a wide channel', project([[A, { width: 3 }], [[[6, 4], [6, 8]]]]),
    ['straight@1,5,3:3,4,none', 'T@7,3,1:3,1,0,1,1,0,3,1,0', 'straight@8,5,3:3,3,none', 'straight@6,7,0:1,2,none'], []],
  ...[['', undefined, []], [' of 30 mm', high(30), [WALL('da', [5, 3])], 'problems']].map(([name, own, problems, whole]) => [
    `end${name} beside a sunk bridge`, project([[A], [down(4)], [down(6)], [[[5, 1], [5, 3]], own]], A46),
    ['straight@4,1,0:1,7,none', `straight@5,1,0:1,3,none${own ? ' h30' : ''}`, 'straight@6,1,0:1,7,none',
      'straight@1,4,3:1,2,none', 'bridge@3,4,3:1,3', 'straight@8,4,3:1,3,none'], problems, whole]),
  ['two bridges in one cell', project([[A], [[[5, 1], [5, 8]]], [[[1, 5], [10, 5]]]], { crossings: [under([5, 4], 'a', 'b'), under([5, 5], 'b', 'c', 'column')] }),
    ['straight@5,1,0:1,3,none', 'straight@1,4,3:1,3,none', 'bridge@4,4,3:1,1', 'bridge@5,4,0:1,1', 'straight@7,4,3:1,4,none',
      'straight@1,5,3:1,8,none', 'straight@9,5,3:1,2,none', 'straight@5,7,0:1,2,none'], [problem('overlap', 'ab', [5, 4], { cells: [[5, 4]] })], 'problems'],
  ['the route below ends at the crossing', project([[[[1, 4], [5, 4]]], [down(5)]], A5), [DOWN5, PAST5[0]], [NO_BRIDGE('notStraight')]],
  ['three lines in one cell', project([[A], [down(5)], [[[5, 4], [5, 8]]]], A5), [DOWN5, PAST5[0], 'straight@5,4,0:1,5,none', PAST5[1]],
    [problem('overlap', 'bc', [5, 4], { cells: block(5, 4, 5, 7) }), NO_BRIDGE('notStraight')], 'problems'],
  ['a route of one cell', project([[[[3, 4]], { width: 2, closeStart: true }]]), ['straight@2,4,0:2,1,none capStart'], []],
  ['the wall opened where the end is', project([[A], [[[6, 5], [6, 8]]]], { edits: [{ part: 'straight@1,4,3:1,8,none', opens: [[-1, 11, 3]] }] }),
    ['straight@1,4,3:1,8,none opensL=00000100', LONG_A[1], 'straight@6,5,0:1,4,none'], [], 'all'],
  ['the other wall opened', project([[A], [[[6, 5], [6, 8]]]], { edits: [{ part: 'straight@1,4,3:1,8,none', opens: [[1, 11, 1]] }] }),
    ['straight@1,4,3:1,8,none opensR=00000100', LONG_A[1], 'straight@6,5,0:1,4,none'], [WALL('ba', [6, 5])], 'all'],
  ['height below floor + 5', project([[A], [down(5), high(8)]], A5, { wallThickness: 5, floorThickness: 5 }), over(18.6, 10).map((t) => `${t} floor5 wall5`), []],
  ['floor of the part above edited', project([[A], [down(5), high(8)]], { ...A5, edits: [{ part: DOWN5, floorThickness: 5 }] }),
    [`${DOWN5} h10 floor5`, ...over(18.6, 10).slice(1)], [], 'all'],
  ['floor of the bridge edited', project([[A], [down(5), high(40)]], { ...A5, edits: [{ part: 'bridge@4,4,3:1,1', floorThickness: 5 }] }),
    [`${DOWN5} h40`, 'straight@1,4,3:1,3,none', 'bridge@4,4,3:1,1 cross40 floor3.06 passage5', 'straight@7,4,3:1,4,none'], [], 'all'],
  ['arm of a ring over a bridge', project([[[[2, 2], [7, 2]], high(40)], [[[5, 3], [5, 7], [11, 7], [11, 0], [5, 0], [5, 3]]], [[[2, 4], [8, 4]], { width: 3 }]], { crossings: [under([5, 4], 'c', 'b')] }),
    ['L@6,0,1:1,1,1,1', 'straight@7,0,3:1,3,none', 'L@11,1,2:1,1,1,1', 'straight@2,2,3:1,2,none h40', 'X@5,2,0:1,0,0,1,1,0,1,1,0,1,1,0 h40',
      'straight@7,2,3:1,1,none h40', 'straight@11,2,0:1,4,none', 'straight@2,5,3:3,2,none', 'bridge@4,5,3:3,1 cross40 passage6', 'straight@7,5,3:3,2,none',
      'straight@5,4,0:1,2,none', 'L@5,6,0:1,1,1,1', 'L@10,7,3:1,1,1,1', 'straight@7,7,3:1,3,none'],
    [HEIGHT('ab', [5, 1]), HEIGHT('ab', [5, 3])], 'problems'],
  ['three routes in line over a bridge', project([[[[1, 3], [10, 3]], { width: 2 }], [[[5, 0], [5, 4]]], [[[5, 4], [5, 9]]], [[[1, 5], [10, 5]]]], { ...TALL, crossings: [under([5, 5], 'd', 'c')] }),
    ['straight@5,0,0:1,2,none', 'X@5,2,0:1,1,0,2,1,0,1,1,0,2,1,0', 'straight@1,4,3:2,3,none', 'straight@7,4,3:2,4,none',
      'straight@1,5,3:1,3,none', 'bridge@4,5,3:1,1', 'straight@7,5,3:1,4,none', 'straight@5,6,0:1,4,none'], []],
  ['wide bridge under two routes in line', project([[[[5, 0], [5, 5]]], [[[5, 5], [5, 10]]], [[[1, 4], [10, 4]], { width: 4 }]], { ...TALL, crossings: [under([5, 4], 'c', 'a')] }),
    ['straight@5,0,0:1,8,none', 'straight@1,6,3:4,3,none', 'bridge@4,6,3:4,1', 'straight@7,6,3:4,4,none', 'straight@5,8,0:1,3,none'], []],
  ['opening over a bridge', project([[A], [down(5)]], { ...A5, edits: [{ part: DOWN5, opens: [[1, 7, 1]] }] }), over(18.6, 18.6), [], 'all'],
  ['openings over and beside a bridge', project([[A], [down(5)]], { ...A5, edits: [{ part: DOWN5, opens: [[1, 7, 1], [1, 11, 1]] }] }),
    [`${DOWN5} opensR=0000010`, ...over(18.6, 18.6).slice(1)], [], 'all'],
  ['bridge beside a wide block', project([[[[0, 3], [10, 3]]], [[[3, 3], [3, 8]], { width: 3 }], [[[2, 0], [2, 8]]]], { crossings: [under([2, 3], 'c', 'a', 'column')] }),
    ['straight@2,0,0:1,2,none', 'bridge@2,2,0:1,1', 'straight@0,3,3:1,1,none', 'T@5,3,1:1,1,0,3,1,0,1,1,0', 'straight@6,3,3:1,5,none',
      'straight@2,5,0:1,4,none', 'straight@2,5,0:3,4,none'], [problem('overlap', 'abc', [2, 3], { cells: block(2, 3, 2, 8) })], 'problems'],
];
const example = (name) => EXAMPLES.find((x) => x[0] === name)[1];

function workedExamples() {
  for (const [name, P, parts, problems, whole] of EXAMPLES) {
    check(`${whole === 'all' ? 'whole' : 'routes'}: ${name}: parts`, () => derive(P).parts.map(partSeen), parts.map((t) => (typeof t === 'string' ? unfold(t) : t)));
    check(`${whole ? 'whole' : 'routes'}: ${name}: problems`, () => derive(P).problems.map((q, i) => problemSeen(q, problems[i])), problems);
  }
}

// ---------------- two widths in line ----------------
const ROOMY = { cols: 16, rows: 14 }, LEFT = { extra: 'left' }, wide = (width, own) => ({ width, ...own });
const reduced = (routes, more) => project(routes, { board: ROOMY, ...more });
const advised = (kind, routes, at, what, advice, more = {}) => ({ ...problem(kind, routes, at, { what: what ? [what] : [], ...more }), advice });
const noRoom = (route, cells) => ({ kind: 'room', route, cells });
const NARROW = [[1, 4], [4, 4]], WIDE = [[4, 4], [8, 4]], TWO = [[1, 5], [4, 5]];
const FROM_A = 'straight@1,4,3:1,3,none | a', HAPPY = 'reducer@4,4,1:2,1,0,1 | ab b>a';
const SHUT_IN = (own) => reduced([[NARROW], [[[4, 4], [5, 4]], wide(3, own)], [[[6, 1], [6, 8]]]]);
const SHUT_IN_PARTS = ['straight@6,1,0:1,8,none | c', 'reducer@5,3,1:3,1,1,2 | ab b>a', FROM_A], SHUT_IN_PROBLEMS = [advised('match', 'bc', [5, 3], 'wall', null)];
const BESIDE_X = reduced([[[[1, 6], [6, 6]]], [[[6, 6], [14, 6]], wide(2)], [[[7, 1], [7, 12]]]]);
const BESIDE_BRIDGE = reduced([[[[1, 6], [5, 6]]], [[[5, 6], [12, 6]], wide(3)], [[[7, 1], [7, 11]]]], { crossings: [under([7, 6], 'b', 'c')] });
const BESIDE_TURN = (own) => reduced([[[[1, 5], [3, 5]]], [[[3, 5], [6, 5], [6, 10]], wide(3, own)]]);
const BESIDE_REDUCER = reduced([[NARROW], [[[4, 4], [6, 4]], wide(3)], [[[6, 4], [10, 4]]]]);
// the wider route is drawn last, so the others have both of its cells and it has no part
const CRAMPED = (own) => reduced([[NARROW], [[[5, 4], [9, 4]], own], [[[4, 4], [5, 4]], wide(3)]]);
const CRAMPED_CORNER = reduced([[NARROW], [[[4, 5], [4, 9]]], [[[4, 4], [4, 5]], wide(2)]]);
const CRAMPED_AT = [advised('match', 'ac', [4, 4], 'width', noRoom('c', 1)), advised('match', 'bc', [5, 4], 'width', noRoom('c', 1))];

// name, project, parts as 'id | the routes it holds', of a reducer also 'wider>narrower', and problems
const REDUCED = [
  ['narrow to wide', reduced([[NARROW], [WIDE, wide(2)]]), [FROM_A, HAPPY, 'straight@5,5,3:2,4,none | b'], []],
  ['the extra cell on the left', reduced([[NARROW], [WIDE, wide(2, LEFT)]]),
    ['reducer@4,3,1:2,1,1,1 | ab b>a', 'straight@5,4,3:2,4,none | b', FROM_A], []],
  ['there and back', reduced([[WIDE, wide(3)], [NARROW], [[[8, 4], [11, 4]]]]),
    ['reducer@5,3,1:3,1,1,2 | ab a>b', 'straight@6,5,3:3,1,none | a', 'reducer@7,5,3:3,1,1,2 | ac a>c', 'straight@1,4,3:1,3,none | b', 'straight@9,4,3:1,3,none | c'], []],
  ['the narrower route turns at once', reduced([[[[4, 4], [5, 4], [5, 5], [3, 5]]], [[[4, 4], [1, 4]], wide(2)]]),
    ['straight@1,4,3:2,2,none | b', 'reducer@3,4,3:2,1,0,1 | b b>a', 'straight@4,4,3:1,2,left sharp | ab', 'straight@3,5,3:1,1,none | a', 'straight@4,5,3:1,2,right sharp | a'], []],
  ['a T gives up its cell', reduced([[NARROW], [[[4, 4], [9, 4]], wide(2)], [[[5, 4], [5, 9]]]]),
    [FROM_A, HAPPY, 'T@6,4,1:2,1,0,1,1,0,2,0,0 | bc', 'straight@7,5,3:2,3,none | b', 'straight@5,7,0:1,3,none | c'], []],
  ['a bridge under the shared cell', reduced([[[[1, 4], [5, 4]]], [[[5, 4], [9, 4]], wide(2)], [[[4, 0], [4, 8]], wide(2, LEFT)]], { crossings: [under([4, 4], 'c', 'a', 'column')] }),
    ['straight@4,0,0:2,3,none | c', 'bridge@4,3,0:2,1 | c', 'straight@1,4,3:1,5,none | ab', 'reducer@6,4,1:2,1,0,1 | b b>a', 'straight@7,5,3:2,3,none | b', 'straight@4,6,0:2,3,none | c'], []],
  ['an X keeps its cell', BESIDE_X,
    ['straight@7,1,0:1,4,none | c', 'X@7,5,0:1,1,0,2,1,0,1,1,0,2,0,0 | bc', 'straight@1,6,3:1,6,none | ab', 'straight@9,7,3:2,6,none | b', 'straight@7,9,0:1,4,none | c'],
    [advised('match', 'abc', [6, 6], 'width', noRoom('b', 1))]],
  ['the narrower route turns up at once', reduced([[[[4, 4], [5, 4], [5, 3], [3, 3]]], [[[4, 4], [1, 4]], wide(2)]]),
    ['straight@1,4,3:2,2,none | b', 'reducer@3,4,3:2,1,0,1 | b b>a', 'straight@3,3,3:1,1,none | a', 'straight@4,3,3:1,2,left sharp | a', 'straight@4,4,3:1,2,right sharp | ab'],
    [advised('overlap', 'ab', [3, 3], null, null)]],
  ['a bridge keeps its cell', BESIDE_BRIDGE,
    ['straight@7,1,0:1,8,none | c', 'bridge@6,7,3:3,1 | b', 'straight@9,7,3:3,4,none | b', 'straight@1,6,3:1,5,none | ab', 'straight@7,9,0:1,3,none | c'],
    [advised('match', 'ab', [6, 5], 'width', noRoom('b', 1))]],
  ['a bridge that cannot be made keeps none', reduced([[[[1, 6], [6, 6]]], [[[6, 6], [12, 6]], wide(2)], [[[7, 1], [7, 11]]]], { crossings: [under([7, 6], 'b', 'c')] }),
    ['straight@7,1,0:1,8,none | c', 'straight@1,6,3:1,5,none | a', 'reducer@6,6,1:2,1,0,1 | ab b>a', 'straight@8,7,3:2,5,none | b', 'straight@7,9,0:1,3,none | c'],
    [advised('bridge', 'bc', [7, 6], null, null, { why: ['noBefore'] })]],
  ['a wide turn, on the side where it needs none', reduced([[[[1, 6], [6, 6]]], [[[6, 6], [7, 6], [7, 0]], wide(2)]]),
    ['straight@7,0,0:2,5,none | b', 'L@7,7,3:2,0,1,0 sharp | b', 'straight@1,6,3:1,5,none | a', 'reducer@6,6,1:2,1,0,1 | ab b>a'], []],
  ['two reducers side by side', reduced([[NARROW], [[[4, 4], [7, 4]], wide(3)], [[[7, 4], [10, 4]]]]),
    ['reducer@5,3,1:3,1,1,2 | ab b>a', 'reducer@6,5,3:3,1,1,2 | bc b>c', FROM_A, 'straight@8,4,3:1,3,none | c'], []],
  ['a reducer that takes the whole route, and a wall behind it', SHUT_IN(), SHUT_IN_PARTS, SHUT_IN_PROBLEMS],
  ['the same, and the end is to be closed', SHUT_IN({ closeEnd: true }), SHUT_IN_PARTS, SHUT_IN_PROBLEMS],
  ['an overlap in place of the match', reduced([[[[1, 6], [6, 6]]], [[[7, 0], [7, 6], [6, 6]], wide(2)]]),
    ['straight@6,0,0:2,4,none | b', 'L@6,6,3:2,0,1,0 sharp | b', 'straight@1,6,3:1,6,none | ab'], [advised('overlap', 'ab', [6, 6], null, null)]],
  ['a wide turn too close', BESIDE_TURN(), ['L@7,7,2:3,1,1,1 | b', 'straight@1,5,3:1,3,none | ab', 'straight@5,8,0:3,3,none | b'],
    [advised('match', 'ab', [4, 4], 'width', noRoom('b', 1))]],
  ['two heights as well', reduced([[NARROW], [WIDE, wide(2, high(30))]]),
    [FROM_A, 'reducer@4,4,1:2,1,0,1 h30 | ab b>a', 'straight@5,5,3:2,4,none h30 | b'], [advised('match', 'ab', [3, 4], 'height', null)]],
  ['room for the first of two', BESIDE_REDUCER,
    ['reducer@5,3,1:3,1,1,2 | ab b>a', 'straight@6,5,3:3,1,none | bc', FROM_A, 'straight@7,4,3:1,4,none | c'], [advised('match', 'bc', [6, 3], 'width', noRoom('b', 1))]],
  ['no part left of the wider route', CRAMPED(), ['straight@1,4,3:1,4,none | ac', 'straight@5,4,3:1,5,none | bc'], CRAMPED_AT],
  ['no part left of the wider route, at a corner', CRAMPED_CORNER, ['straight@1,4,3:1,2,none | a', 'straight@3,4,3:1,2,left sharp | ac', 'straight@4,5,0:1,5,none | bc'],
    [advised('match', 'bc', [4, 5], 'width', noRoom('c', 1))]],
  ['no part left of the wider route, and two heights that meet', CRAMPED(high(30)), ['straight@1,4,3:1,4,none | ac', 'straight@5,4,3:1,5,none h30 | bc'],
    [advised('match', 'abc', [4, 4], 'height', null), ...CRAMPED_AT]],
  ['equal routes in one piece: the one that ends there is the wider', reduced([[NARROW, wide(2)], [[[4, 4], [7, 4]], wide(2)], [[[7, 4], [10, 4]]]]),
    ['straight@1,5,3:2,6,none | ab', 'reducer@7,5,3:2,1,1,1 | bc b>c', 'straight@8,4,3:1,3,none | c'], []],
  ['equal routes in one piece: the one that ends there is the narrower', reduced([[NARROW], [[[4, 4], [7, 4]]], [[[7, 4], [10, 4]], wide(2)]]),
    ['straight@1,4,3:1,6,none | ab', 'reducer@7,4,1:2,1,0,1 | bc c>b', 'straight@8,5,3:2,3,none | c'], []],
];
const byCell = (a, b) => a[1] - b[1] || a[0] - b[0];
/** Cells and open ends of a reducer, from its written name: turned like every part, the wide end at its first cell. */
function reducerCells(id) {
  const [column, row, turn, across, narrow, place, long] = id.match(/-?\d+/g).map(Number), [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][turn];
  const at = (x, y) => [column + x * dx - y * dy + 0, row + x * dy + y * dx + 0], row_ = (from, n, y) => Array.from({ length: n }, (_, i) => at(from + i, y)).sort(byCell);
  const height = id.includes(' h30') ? 30 : 18.6;
  return {
    cells: Array.from({ length: long }, (_, y) => row_(0, across, y)).flat().sort(byCell),
    openings: [{ side: turn, cells: row_(0, across, 0), height, exact: true }, { side: (turn + 2) % 4, cells: row_(place, narrow, long - 1), height, exact: true }].sort((a, b) => a.side - b.side),
  };
}
function unfoldReduced(text) {
  const [part, from] = text.split(' | '), [routes, joined] = from.split(' '), [wider, narrower] = joined?.split('>') ?? [];
  return { ...unfold(part), from: { routes: [...routes], ...(joined && { wider, narrower }) }, ...(joined && reducerCells(part)) };
}
const reducedSeen = (p) => ({ ...partSeen(p), from: p.from, ...(p.params.shape === 'reducer' && { cells: p.cells, openings: p.openings }) });
const advisedSeen = (q, want) => ({ ...problemSeen(q, want), advice: q.advice });
const reducersOf = (P) => derive(P).parts.filter((p) => p.params.shape === 'reducer');

/** The route ends in other cells: the cell that two of them share goes on by n cells into the narrower one. */
function moveShared(P, wider, narrower, n) {
  const [w, s] = [wider, narrower].map((id) => P.routes.find((r) => r.id === id)), ends = (r) => [r.points[0], r.points.at(-1)];
  const at = ends(w).find((p) => ends(s).some((q) => q.join() === p.join())), first = s.points[0].join() === at.join(), next = first ? s.points[1] : s.points.at(-2);
  const to = at.map((v, k) => v + n * Math.sign(next[k] - v));
  return { ...P, routes: P.routes.map((r) => (r === w || r === s ? { ...r, points: r.points.map((p) => (p.join() === at.join() ? to : p)) } : r)) };
}
const joins = (P, wider, narrower) => reducersOf(P).some((p) => p.from.wider === wider && p.from.narrower === narrower);

// ---------------- fields that one example each is enough for ----------------
function exactFields() {
  const free = (possible, closed = false) => ({ closed, possible });
  check('routes: from, cells and openings of a turn, and the route it belongs to', () => {
    const D = derive(project([[[[1, 1], [1, 5], [6, 5]], { closeEnd: true }]])), { from, cells, openings } = D.parts[1];
    return { keys: sorted(Object.keys(D)), total: D.total, from, cells, openings, routes: D.routes };
  }, {
    keys: ['at', 'junctions', 'parts', 'problems', 'routes', 'rows', 'total'], total: 3, from: { routes: ['a'] }, cells: [[1, 4], [1, 5], [2, 5]],
    openings: [{ side: 0, cells: [[1, 4]], height: 18.6, exact: true }, { side: 1, cells: [[2, 5]], height: 18.6, exact: true }],
    routes: [{ id: 'a', number: 1, cells: 10, turns: 1, stretches: [{ from: [1, 1], to: [1, 5] }, { from: [1, 5], to: [6, 5] }], ends: { start: free(true), end: free(true, true) } }],
  });
  check('routes: a junction names every route it joins, a bridge only the one below',
    () => [derive(example('T of two widths')).parts[1].from, derive(example('bridge under two neighbours')).parts[3].from], [{ routes: ['a', 'b'] }, { routes: ['a'] }]);
  check('routes: a part names every route whose line it holds, also where these end inside it', () => {
    const from = (name, ids) => derive(example(name)).parts.filter((p) => ids.includes(p.id)).map((p) => p.from.routes.join(''));
    return [from('three routes in line over a bridge', ['X@5,2,0:1,1,0,2,1,0,1,1,0,2,1,0', 'straight@5,6,0:1,4,none']),
      from('wide bridge under two routes in line', ['straight@5,0,0:1,8,none', 'straight@5,8,0:1,3,none'])];
  }, [['abc', 'c'], ['ab', 'b']]);
  check('routes: the choice when a third line of the cell passes under', () => {
    const three = (below) => derive(project([[A], [[[5, 4], [5, 7]]], [[[5, 1], [5, 7]]]], { crossings: [below] })).junctions[0];
    return [under([5, 4], 'c', 'a', 'column'), under([5, 4], 'a', 'c')].map(three).map((j) => [j.cell, j.kind, j.choice, j.lines.length]);
  }, [[[5, 4], 'crossing', 'other', 3], [[5, 4], 'crossing', 'first', 3]]);
  const yes = (passage = null) => ({ possible: true, why: [], passage }), no = (...why) => ({ possible: false, why, passage: null });
  check('routes: what each choice at a crossing would give', () => derive(example('nothing chosen, different heights')).junctions.map(({ id, ...j }) => j), [{
    cell: [5, 4], kind: 'X', choice: 'joined', lines: [{ route: 'a', along: 'row' }, { route: 'b', along: 'column' }],
    options: { joined: yes(), first: yes(8), second: yes(34) },
  }]);
  check('routes: a crossing with no free cell cannot be joined', () => derive(example('X without arms')).junctions.map((j) => [j.cell, j.kind, j.options.joined]), [[[5, 4], 'X', no('noCell')]]);
  check('routes: a choice where the route below ends', () => {
    const D = derive(example('the route below ends at the crossing'));
    return { junctions: D.junctions.map(({ id, options, ...j }) => ({ ...j, first: options.first, second: options.second })), end: D.routes[0].ends.end };
  }, {
    junctions: [{ cell: [5, 4], kind: 'crossing', choice: 'first', lines: [{ route: 'a', along: null }, { route: 'b', along: 'column' }], first: no('notStraight'), second: no('notStraight') }],
    end: free(false),
  });
  check('routes: three lines, two of them on one side', () => derive(example('three lines in one cell')).junctions[0].options,
    { joined: no('sameSide'), first: no('notStraight'), second: no('notStraight') });
  // two routes in line meet at the edge of a bridge three cells wide: that cell is of the one drawn first
  const upper = [[5, 0], [5, 5]], lower = [[5, 5], [5, 11]], trunk = [[[1, 6], [10, 6]], { width: 3 }];
  for (const [name, routes, [built, why, option]] of [
    ['of 30 mm, drawn first', [[upper, high(30)], [lower]], [[[30, 13]], [], yes(13)]],
    ['of 30 mm, drawn second', [[lower], [upper, high(30)]], [[[18.6, null]], [], yes()]],
    ['3 wide, drawn first', [[upper, { width: 3 }], [lower]], [[], [['wide']], no('wide')]],
    ['3 wide, drawn second', [[lower], [upper, { width: 3 }]], [[[18.6, null]], [], yes()]],
  ]) {
    check(`routes: a route ${name}, ends at the edge of a bridge: [height over it, passage], reasons, the choice before it is made`, () => {
      const seen = (crossings) => derive(project([...routes, trunk], { ...TALL, crossings })), D = seen([under([5, 6], 'c', upper === routes[0][0] ? 'b' : 'a')]);
      return [D.parts.filter((p) => p.params.shape === 'bridge').map((p) => [p.params.crossHeight ?? 18.6, p.passage]),
        D.problems.filter((q) => q.kind === 'bridge').map((q) => q.why), seen([]).junctions.find((j) => j.cell.join() === '5,6').options.second];
    }, [built, why, option]);
  }
  check('routes: the openings that stay shut over a bridge, with an edit and without one', () => [example('opening over a bridge'), project([[A], [down(5)]], A5)]
    .map((P) => derive(P).parts.filter((p) => p.overBridge.length).map((p) => [p.id, p.overBridge.toSorted((a, b) => a[0] - b[0])])),
  Array(2).fill([[DOWN5, [[-1, 7, 3], [1, 7, 1]]]]));
}

// ---------------- solids, moved by this file's own table ----------------
const S = 28, TOP = 3.4; // mm: one cell; board face over wall top
const wasm = await Module();
wasm.setup();
const { CrossSection, Manifold } = wasm;
const solids = new Map();
/** The solid of a part in its own frame. Each different part is built once. */
function solid(params) {
  const key = JSON.stringify(params);
  if (!solids.has(key)) {
    const built = buildPart(wasm, params), mesh = new wasm.Mesh(built.mesh), q = clampParams(params);
    mesh.merge();
    solids.set(key, { body: new Manifold(mesh), status: built.status, q, height: Math.max(q.H0, q.H1) });
  }
  return solids.get(key);
}
/** From the part's own frame to that of its cell (0, 0): its middle at 0, 0 and the board at z = 0. Rows of a 3 x 4 matrix. */
function frame(params) {
  const q = clampParams(params), half = (cells) => (cells * S - S) / 2, deep = -Math.max(q.H0, q.H1) - TOP;
  if (q.shape === 'hub') return [[1, 0, 0, half(q.widthUnits)], [0, 1, 0, half(q.widthUnits)], [0, 0, 1, deep]];
  if (['hook', 'holder', 'winder'].includes(q.shape)) {
    // the lowest column on the plan is the highest x: these parts show their back to the plan
    const at = q.shape === 'hook' ? { x: hookLayout(q).slots.at(-1), z: slotZ(q).zc, plate: hookLayout(q).Yt }
      : { x: snapPlan(q).xs.at(-1), z: snapPlan(q).zs[0], plate: snapPlan(q).Yt };
    return [[-1, 0, 0, at.x], [0, 0, 1, -at.z], [0, 1, 0, -at.plate]];
  }
  const width = q.shape === 'T' || q.shape === 'X' ? Math.max(q.widthUnits, armWidth(q, 'C')) : q.widthUnits;
  return [[1, 0, 0, half(width)], [0, 1, 0, -S / 2], [0, 0, 1, deep]];
}
/** Own frame to board, as 16 numbers by columns. A quarter turn on the plan takes x, y to -y, x. */
function matrix({ cell, turn, params }) {
  let [x, y, z] = frame(params);
  for (let i = 0; i < turn; i++) [x, y] = [y.map((v) => -v), x];
  return [0, 1, 2, 3].flatMap((k) => [
    x[k] + (k === 3 ? (cell[0] + 0.5) * S : 0), y[k] + (k === 3 ? (cell[1] + 0.5) * S : 0), z[k], k === 3 ? 1 : 0]);
}
const onBoard = (part) => solid(part.params).body.transform(matrix(part));
const shared = (a, b) => { const x = a.intersect(b), v = x.volume(); x.delete(); return v; };
const apart = (a, b) => [0, 1].some((k) => a.min[k] > b.max[k] - 0.01 || b.min[k] > a.max[k] - 0.01);
/** Pairs of placed solids that share more than `least` mm³. */
function meeting(bodies, ids, least = 0.05) {
  const boxes = bodies.map((m) => m.boundingBox()), out = [];
  for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
    if (apart(boxes[i], boxes[j])) continue;
    const v = shared(bodies[i], bodies[j]);
    if (v > least) out.push(`${ids[i]} and ${ids[j]} share ${v.toFixed(2)} mm³`);
  }
  return out;
}
const square = ([c, r], inset) => CrossSection.square([S - 2 * inset, S - 2 * inset]).translate([c * S + inset, r * S + inset]);
/** The cells whose inside the placed solid reaches by more than `inset` mm, seen from the plan. */
function reached(body, inset = 0.1) {
  const flat = body.project(), { min, max } = flat.bounds(), cells = block(...min.map((v) => Math.floor(v / S)), ...max.map((v) => Math.floor(v / S)));
  return cells.filter((cell) => flat.intersect(square(cell, inset)).area() > 1e-6);
}
/** A cable of 5 mm, a little thinner, on the floor of a bridge from end to end: down, along the middle, up again. */
function cable(part) {
  const q = clampParams(part.params), length = S * (q.bridgeCross + 2), r = 2.47, lift = q.floorThickness + 0.02 + r, balls = [];
  for (let y = 6; y <= length - 6; y++) {
    const z = Math.max(-y + lift * Math.SQRT2, -q.crossHeight + lift, y - length + lift * Math.SQRT2);
    balls.push(Manifold.sphere(r, 24).translate([0, y, z]));
  }
  return Manifold.union(balls).transform(matrix(part));
}

function exampleSolids() {
  for (const [name, P, , problems, whole] of EXAMPLES) {
    // solids meet where an overlap is reported: only their number of cells is looked at there
    const overlap = problems.some((q) => q.kind === 'overlap');
    check(`${whole === 'all' ? 'whole' : 'routes'}: ${name}: solids`, () => {
      const { parts } = derive(P), bodies = parts.map(onBoard), all = Manifold.union(bodies), bad = overlap ? [] : meeting(bodies, parts.map((p) => p.id));
      parts.forEach((p, i) => {
        const out = bodies[i].project().subtract(CrossSection.union(p.cells.map((c) => square(c, -0.01)))).area();
        if (out > 0.01) bad.push(`${p.id} lies outside its cells`);
        if (p.params.shape !== 'bridge' || overlap) return;
        const v = shared(cable(p), all);
        if (v > 0.01) bad.push(`a cable through ${p.id} meets ${v.toFixed(2)} mm³`);
      });
      return bad;
    }, []);
  }
}

// ---------------- where a part lies ----------------
const MIDDLE = [5, 5];
const S_LEFT = { shape: 'S' }, CORNER = { shape: 'straight', cornerEnd: 'right' }, DEEP = { shape: 'holder', holderDepth: 3 }, HOOK = { shape: 'hook' }, WINDER = { shape: 'winder' };
const near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
/** Is there a wall at a place? Asked with a cube of 2 mm; the two answers are far apart, so in between is a fault. */
const wallAt = (body, at) => { const v = shared(body, Manifold.cube([2, 2, 2], true).translate(at)); return v > 1 ? 'closed' : v < 0.01 ? 'open' : `${v.toFixed(2)} mm³`; };

function placing() {
  check('routes: placement of the 12 shapes in four turns is a true rotation to the right place', () => {
    const wrong = [];
    for (const shape of ['straight', 'ramp', 'L', 'S', 'Y', 'bridge', 'T', 'X', 'hub', 'hook', 'holder', 'winder']) for (const turn of [0, 1, 2, 3]) {
      const part = { cell: MIDDLE, turn, params: { shape } }, m = need('placement')(part, part.params), [a, b, c, , d, e, f, , g, h, i] = m;
      if (!near(m, matrix(part)) || Math.abs(a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e) - 1) > 1e-6) wrong.push(`${shape} at turn ${turn}`);
    }
    return wrong;
  }, []);
  // written cells, because one transform for everything would agree with itself when it is mirrored
  const cells = [
    ['S to the left at turn 0', 0, S_LEFT, [[5, 5], [4, 6], [5, 6], [4, 7]]], ['S to the left at turn 3', 3, S_LEFT, [[5, 5], [6, 5], [6, 6], [7, 6]]],
    ['corner to the right', 0, CORNER, [[5, 5], [5, 6]]], ['holder 3 deep', 0, DEEP, block(4, 3, 8, 5)], ['hook', 0, HOOK, [[5, 5]]], ['winder', 0, WINDER, block(5, 5, 7, 5)],
  ];
  for (const [name, turn, params, want] of cells) {
    const part = { cell: MIDDLE, turn, params };
    check(`routes: cells of the solid of a ${name}, by this file and by placement`,
      () => [reached(onBoard(part)), reached(solid(params).body.transform(need('placement')(part, params)))], [want, want]);
  }
  check('routes: a corner to the right is open to the right on the plan', () => {
    const body = solid(CORNER).body.transform(need('placement')({ cell: MIDDLE, turn: 0, params: CORNER }, CORNER)), z = -TOP - 4;
    return [8.2, -8.2].map((x) => wallAt(body, [5.5 * S + x, 6.5 * S, z])); // the wall is round here, so not at the edge of the cell
  }, ['open', 'closed']);
  // a part on the wall hangs on its snaps when the closed end of its rails is up
  for (const params of [HOOK, DEEP, WINDER]) check(`routes: a ${params.shape} rests on its snaps and cannot slide down`, () => {
    const q = clampParams(params), part = { cell: MIDDLE, turn: 0, params }, [x, y] = frame(params);
    const stops = q.shape === 'hook' ? hookLayout(q).slots.map((sx) => [sx, slotZ(q).zc]) : snapRails(q, snapPlan(q).W).map((r) => [r.x, r.zc]);
    const snaps = Manifold.union(stops.map(([sx, sz]) => {
      const at = [x[0] * sx + x[3] + 5.5 * S, y[2] * sz + y[3] + 5.5 * S];
      return Manifold.union([Manifold.cylinder(1, 9.9, 9.9, 64).translate([...at, -3.98]), Manifold.cylinder(4.13, 7.4, 7.4, 64).translate([...at, -4.13])]);
    }));
    const body = solid(params).body.transform(need('placement')(part, params)), hit = (rows) => shared(body.translate([0, rows, 0]), snaps);
    return { rest: hit(0) <= 0.05, up: hit(-1) <= 0.05, down: hit(1) > 10 };
  }, { rest: true, up: true, down: true });
}

function placedParts() {
  const styles = ['round', 'straight'];
  const list = [
    ...styles.flatMap((pathStyle) => ['left', 'right'].map((offsetDir) => ({ shape: 'S', pathStyle, offsetDir }))),
    ...styles.flatMap((pathStyle) => ['left', 'right', 'both'].map((yBranches) => ({ shape: 'Y', pathStyle, yBranches }))),
    { shape: 'hub', widthUnits: 2 }, { shape: 'ramp', lengthMode: 'mm', lengthMm: 70 }, HOOK, { shape: 'holder' }, DEEP, WINDER,
  ];
  for (const params of list) check(`whole: cells of a placed part are those of its solid: ${JSON.stringify(params)}`, () => [0, 1, 2, 3].flatMap((turn) => {
    const part = placed('p', MIDDLE, turn, params), got = derive(project([], { board: { cols: 12, rows: 12 }, parts: [part] })).parts[0].cells, want = reached(onBoard(part));
    return isDeepStrictEqual(got, want) ? [] : [{ turn, got, want }];
  }), []);
  check('whole: a placed part over a channel at the edge of the board', () => {
    const P = project([[[[0, 0], [0, 5]], { width: 3 }]], { parts: [placed('p', [0, 0], 1, S_LEFT)] });
    return derive(P).problems.map((q) => [q.kind, q.sides, q.routes, q.cells, q.at]);
  }, [
    ['overlap', [], ['a'], [[-1, 0], [0, 0]], [0, 0]], ['board', ['left'], [], [[-2, -1], [-1, -1], [-1, 0]], [0, 0]], ['board', ['left'], ['a'], block(-1, 0, -1, 5), [0, 0]],
  ]);
  check('whole: the open end of a placed part at the wall of another', () => {
    const P = project([], { parts: [placed('p', [6, 4], 3, S_LEFT), placed('q', [6, 2], 0, { shape: 'ramp', lengthMode: 'mm', lengthMm: 40 })] });
    return derive(P).problems.map((q) => [q.kind, q.what, q.routes, q.at]);
  }, [['match', ['wall'], [], [6, 3]]]);
}

// ---------------- rows, edits, lookup ----------------
function rowsAndEdits() {
  const hub = (id, cell, turn) => placed(id, cell, turn, { shape: 'hub' });
  check('whole: equal parts share a row, a reversed straight too', () => {
    const D = derive(project([[[[1, 1], [1, 5], [6, 5]], { closeEnd: true }], [[[8, 1], [8, 4]], { closeStart: true }], [[[10, 1], [10, 4]]]], { parts: [hub('p', [3, 2], 0), hub('q', [5, 2], 1)] }));
    return {
      numbers: D.rows.map((r) => r.number), second: D.rows[1].parts, sum: D.rows.reduce((n, r) => n + r.number, 0) === D.total && D.total === D.parts.length,
      named: D.parts.every((p) => D.rows.find((r) => r.id === p.rowId)?.parts.includes(p.id)),
    };
  }, { numbers: [1, 2, 1, 2, 1], second: ['straight@8,1,0:1,4,none', 'straight@3,5,3:1,4,none'], sum: true, named: true });

  const upper = { part: 'straight@1,1,0:1,3,none', exits: [[1, 2, 1]] }, lower = { part: 'straight@1,4,0:1,3,none', exits: [[-1, 4, 3]] };
  const forms = (...edits) => project([[[[1, 1], [1, 6]], { closeStart: true, closeEnd: true }]], { edits }, { longest: 3 });
  check('whole: one row for two forms of a straight, and the row placed for the second is the second', () => {
    const D = derive(forms(upper, lower)), [row] = D.rows, second = D.parts[1];
    const byRow = solid(row.params).body.transform(need('placement')(second, row.params)), own = onBoard(second), both = shared(byRow, own);
    return [D.rows.length, row.number, second.params.exitsL, byRow.volume() + own.volume() - 2 * both <= 0.05];
  }, [1, 2, '01', true]);
  check('whole: an exit on one of the two makes two rows', () => derive(forms(upper)).rows.map((r) => r.number), [1, 1]);

  // an exit or opening is a place on the wall, whatever its number in this thickness is
  const at = (D, i, [x, y, side]) => {
    const { params } = D.parts[i], { body, q } = solid(params), inward = 0.8 + q.wallThickness / 2, [dx, dy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][side];
    return wallAt(body, [14 * x + dx * inward, 14 * y + dy * inward, q.H0 - 4]);
  };
  for (const [wallThickness, inner] of [[2, 'closed'], [3.3, 'open']]) check(`whole: exits of a sharp turn stay at their place with walls of ${wallThickness} mm`, () => {
    const D = derive(project([[[[1, 1], [1, 3], [3, 3]]]], { edits: [{ part: 'L@1,2,0:1,1,1,0', exits: [[1, 4, 2], [1, 2, 1]] }] }, { turns: 'sharp', wallThickness }));
    return [D.parts[1].id, ...[[1, 4, 2], [1, 2, 1], [-1, 2, 3]].map((p) => at(D, 1, p))];
  }, ['L@1,2,0:1,1,1,0', 'open', inner, 'closed']);
  check('whole: an opening is in the wall that was named', () => ['the wall opened where the end is', 'the other wall opened']
    .map((name) => [[1, 11, 1], [-1, 11, 3]].map((p) => at(derive(example(name)), 0, p))), [['closed', 'open'], ['open', 'closed']]);

  const ID = 'straight@1,1,0:1,5,none', line = (points, own, settings) => project([[points, own]], { edits: [{ part: ID, exits: [[1, 4, 1]], wallThickness: 3, latches: false }] }, settings);
  const FIVE = [[1, 1], [1, 5]], before = line(FIVE);
  check('whole: thickness and latches of an edit', () => { const { wallThickness, latches } = derive(before).parts[0].params; return [wallThickness, latches]; }, [3, false]);
  check('whole: an edit stays while its part does', () => {
    const elsewhere = { ...before, routes: [...before.routes, { id: 'b', points: [[8, 1], [8, 5]] }] };
    return [line(FIVE, {}, { wallHeight: 30 }), line(FIVE, {}, { wallThickness: 4 }), line(FIVE, { closeEnd: true }), elsewhere]
      .map((P) => { const r = prune(P, before); return [r.project === P, r.dropped]; });
  }, Array(4).fill([true, []]));
  check('whole: an edit whose part is gone goes, and is named when it was there before', () => {
    const LONGER = [[1, 1], [1, 6]], drop = (points, was) => { const r = prune(line(points), was); return [r.project.edits, r.dropped]; };
    return [drop(LONGER, before), drop([[1, 0], [1, 5]], before), drop(LONGER, line([[1, 1], [1, 7]])), drop(LONGER, null)];
  }, [[[], [ID]], [[], [ID]], [[], []], [[], []]]);
  check('whole: of two parts with one name each has its own edit, and the second loses it with the first', () => {
    const twice = (part) => project([[[[1, 1], [1, 4]]], [[[1, 1], [1, 4]]]], { edits: [{ part, floorThickness: 3 }] }), floors = (P) => derive(P).parts.map((p) => p.params.floorThickness);
    const two = twice('straight@1,1,0:1,4,none~2'), left = { ...two, routes: two.routes.slice(1) }, r = prune(left, two);
    return [floors(twice('straight@1,1,0:1,4,none')), floors(two), r.dropped, derive(r.project).parts.map((p) => [p.id, p.params])];
  }, [[3, undefined], [undefined, 3], ['straight@1,1,0:1,4,none~2'], [['straight@1,1,0:1,4,none', { shape: 'straight', lengthUnits: 4 }]]]);
  check('whole: a floor that would close the passage is kept in the edit as it was made', () => {
    const P = example('floor of the bridge edited'), r = prune(P, P);
    return [r.project === P, r.project.edits[0].floorThickness];
  }, [true, 5]);

  check('whole: an opening over a bridge is kept in the edit', () => {
    const P = example('opening over a bridge'), r = prune(P, P);
    return [r.project === P, r.dropped, r.project.edits[0].opens];
  }, [true, [], [[1, 7, 1]]]);

  check('whole: what lies in a cell', () => {
    const D = derive(project([[A], [down(5)]], { parts: [hub('p', [2, 2], 0)] })), W = derive(example('end at a wall'));
    return [
      isDeepStrictEqual(D.at(5, 4), [{ kind: 'route', id: 'a' }, { kind: 'route', id: 'b' }, { kind: 'junction', id: D.junctions[0].id }]),
      D.at(2, 2), D.at(0, 0), D.at(-1, 4), isDeepStrictEqual(W.at(6, 5), [{ kind: 'route', id: 'b' }, { kind: 'problem', id: W.problems[0].id }]), W.at(6, 4),
    ];
  }, [true, [{ kind: 'part', id: 'p' }], [], [], true, [{ kind: 'route', id: 'a' }]]);
}

/** Nothing but the project decides: asked twice, from its file, and with other projects in between. */
function projectOnly() {
  const everything = project([[A, { width: 1, closeStart: true }], [down(5), high(25)], [[[8, 4], [8, 7], [10, 7]], { extra: 'left', closeEnd: true }]], {
    ...A5, parts: [placed('p', [2, 6], 1, { shape: 'S' }), placed('q', [0, 0], 0, HOOK)], edits: [{ part: 'bridge@4,4,3:1,1', wallThickness: 3, exits: [[1, 2, 1]] }],
  }, { width: 2, turns: 'sharp', longest: 3 });
  for (const [name, P, whole] of [...EXAMPLES.map(([name, P, , , whole]) => [name, P, whole === 'all']), ['every kind of content', everything, true]])
    check(`${whole ? 'whole' : 'routes'}: ${name}: the same every time`, () => {
      const first = JSON.stringify(derive(P)), copy = () => readProject(writeProject(P)).project;
      derive(example('bridge under a T arm'));
      return [derive(P), derive(copy()), derive(copy())].map((D) => JSON.stringify(D) === first);
    }, [true, true, true]);
}

// ---------------- random projects ----------------
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0], SIDES = [0, 1, 2, 3]; // up, right, down, left
const PROJECTS = 40, SIZE = 14;
/** Each kind has a seed of its own, so the kinds can run in any order and side by side. */
function dice(seed) {
  let s = seed;
  const below = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 65536) % n; };
  return { below, one: (list) => list[below(list.length)], flip: (points) => (below(2) ? points : [...points].reverse()) };
}
const HEIGHTS = [8, 10, 12, 16, 18.6, 22, 25, 30, 34, 37.2, 40, 45];
const ownValues = ({ below, one }, widest = 3) => ({
  ...(below(3) ? {} : { width: 1 + below(widest) }), ...(below(3) ? high(one(HEIGHTS)) : {}), ...(below(2) ? { extra: 'left' } : {}),
  ...(below(4) ? {} : { closeStart: true }), ...(below(4) ? {} : { closeEnd: true }),
});
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const KINDS = {
  /** a few routes anywhere */
  plain: (d) => times(1 + d.below(3), () => {
    const points = [[2 + d.below(10), 2 + d.below(10)]];
    let axis = d.below(2);
    for (let k = 1 + d.below(3); k > 0; k--, axis = 1 - axis) {
      const p = [...points.at(-1)], to = 1 + d.below(12);
      p[axis] = to === p[axis] ? (to === 12 ? 1 : to + 1) : to;
      points.push(p);
    }
    return { points, ...ownValues(d) };
  }),
  /** T and X of mixed widths */
  hub: (d) => {
    const middle = [6 + d.below(3), 6 + d.below(3)], first = d.below(4);
    return times(2 + d.below(3), (i) => {
      const side = (first + i) % 4, long = 4 + d.below(3);
      return { points: d.flip([middle, [middle[0] + DX[side] * long, middle[1] + DY[side] * long]]), ...ownValues(d), width: 1 + d.below(4) };
    });
  },
  /** turns close to each other */
  jog: (d) => {
    const points = [[7, 1]];
    for (let k = 0; k < 5; k++) {
      const [x, y] = points.at(-1);
      const next = k % 2 ? [Math.max(2, Math.min(11, x + d.one([-1, 1]) * (1 + d.below(4)))), y] : [x, Math.min(12, y + 2 + d.below(3))];
      if (next[0] === x && next[1] === y) break;
      points.push(next);
    }
    return [{ points: d.flip(points), ...ownValues(d, 2) }];
  },
  /** bridges under several lanes */
  lanes: (d) => {
    const routes = [{ points: d.flip([[1, 7], [12, 7]]), ...ownValues(d) }];
    for (let column = 2 + d.below(2); column < 12 && routes.length < 6; column += 1 + d.below(4))
      routes.push({ points: d.flip([[column, 2], [column, 12]]), ...high(d.one(HEIGHTS.slice(0, 8))), ...(d.below(9) ? {} : { width: 2 }) });
    return routes;
  },
  /** as under a desk: trunks along it and drops from them */
  desk: (d) => {
    const routes = [], trunks = [];
    for (let row = 1 + d.below(3), n = 1 + d.below(3); n > 0 && row < 11; n--, row += 2 + d.below(4)) {
      routes.push({ points: d.flip([[d.below(3), row], [11 + d.below(3), row]]), ...ownValues(d, 2) });
      trunks.push(row);
    }
    for (let n = 1 + d.below(3); n > 0; n--) {
      const column = 2 + d.below(9), from = d.below(2) ? d.one(trunks) : d.below(2), to = d.below(2) ? d.one(trunks) : 8 + d.below(5);
      if (from !== to) routes.push({ points: d.flip([[column, from], [column, to]]), ...ownValues(d, 2) });
    }
    return routes;
  },
  /** bridges under links between two trunks: the part over the bridge can be higher than the link */
  under: (d) => {
    const height = () => high(d.one([10, 16, 18.6, 25, 30, 37.2, 40, 45])), top = 2 + d.below(2), bottom = top + 2 + d.below(2);
    return [
      { points: [[d.below(2), top], [13, top]], ...height() }, { points: [[13, bottom], [d.below(2), bottom]], ...height() },
      { points: d.flip([[0, top + 1], [13, top + 1]]), ...height() },
      ...[3 + d.below(2), 6 + d.below(3), 11].slice(0, 1 + d.below(3)).map((c) => ({ points: d.flip([[c, top], [c, bottom]]), ...height() })),
    ];
  },
};
/** The cells of a line, one by one. */
function cellsAlong(points) {
  const out = [points[0]];
  for (const [x, y] of points.slice(1)) while (out.at(-1)[0] !== x || out.at(-1)[1] !== y) {
    const [c, r] = out.at(-1);
    out.push([c + Math.sign(x - c), r + Math.sign(y - r)]);
  }
  return out;
}
/** Where the lines run: for each cell the passes through it, [route, place on its line]. */
function drawn(routes) {
  const lines = routes.map((r) => cellsAlong(r.points)), passes = new Map();
  lines.forEach((l, i) => l.forEach((cell, k) => { const key = cell.join(); if (!passes.has(key)) passes.set(key, []); passes.get(key).push([i, k]); }));
  /** row or column for a pass that goes straight on, else null */
  const along = ([i, k]) => { const a = lines[i][k - 1], b = lines[i][k + 1]; return a && b ? (a[0] === b[0] ? 'column' : a[1] === b[1] ? 'row' : null) : null; };
  return { lines, passes, along };
}
function randomProject(kind, d) {
  const mostlyBridges = kind === 'lanes' || kind === 'under';
  let routes = KINDS[kind](d);
  if (d.below(2)) routes.reverse();
  routes = routes.map((r, i) => ({ id: LETTERS[i], ...r }));
  const settings = {
    width: mostlyBridges ? 1 : d.one([1, 1, 2]), wallHeight: d.one([18.6, 25]), wallThickness: d.one([1.2, 2, 3, 5]), floorThickness: d.one([1.2, 2, 3, 5]),
    turns: d.one(['round', 'sharp']), longest: d.one([8, 8, 4, 3]),
  };
  const P = { ...project([], {}, settings), board: { cols: SIZE, rows: SIZE }, routes }, { passes, along } = drawn(routes);
  for (const [key, both] of passes) {
    const ways = both.map(along);
    if (both.length !== 2 || both[0][0] === both[1][0] || !ways[0] || !ways[1] || ways[0] === ways[1]) continue;
    if (!d.below(mostlyBridges ? 9 : 3)) continue;
    const i = mostlyBridges ? ways.indexOf('row') : d.below(2);
    P.crossings.push(under(key.split(',').map(Number), routes[both[i][0]].id, routes[both[1 - i][0]].id, ways[i]));
  }
  return freeze(P);
}
const randomProjects = (kind) => { const d = dice(1 + Object.keys(KINDS).indexOf(kind)); return times(PROJECTS, () => randomProject(kind, d)); };

/** Is the point inside the outline? Holes have the other direction, and any crossing count works for both. */
const inside = (outline, x, y) => {
  let odd = false;
  for (const ring of outline) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
};
const looks = new Map();
/** What the random projects ask of a solid: is it one piece with latches, its outline, and its walls 2 mm below their top. */
function look(params) {
  const key = JSON.stringify(params);
  if (!looks.has(key)) {
    const { body, status, height, q } = solid(params), pieces = body.decompose(), latches = body.trimByPlane([0, 0, 1], height + 2.6);
    const outline = body.project(), walls = body.slice(height - 2);
    looks.set(key, { body, q, sound: status === 'NoError' && pieces.length === 1 && latches.volume() > 1, outline: outline.toPolygons(), walls: walls.toPolygons() });
    for (const x of [...pieces, latches, outline, walls]) x.delete();
  }
  return looks.get(key);
}
const centre = ([c, r]) => [(c + 0.5) * S, (r + 0.5) * S];

/** Evidence from the solids and the drawn lines only. Of the layout it takes id, params, turn, cell and from. */
function faultsOnSolids(P, parts) {
  const faults = [], seen = parts.map((p) => look(p.params)), shapes = seen.map((s) => s.q.shape), { lines, passes } = drawn(P.routes);
  const wide = (r) => r.width ?? P.settings.width;
  const bodies = parts.map(onBoard);
  faults.push(...meeting(bodies, parts.map((p) => p.id)));
  for (const b of bodies) b.delete();

  // back from the board into the part's own frame, where its outlines are
  const own = parts.map((p) => {
    const [x, y] = frame(p.params), [cx, cy] = centre(p.cell);
    return (X, Y) => { let u = X - cx, v = Y - cy; for (let i = 0; i < (4 - p.turn) % 4; i++) [u, v] = [-v, u]; return [u - x[3], v - y[3]]; };
  });
  const covers = (i, what, X, Y) => inside(seen[i][what], ...own[i](X, Y));
  const indexes = parts.map((_, i) => i), wall = (X, Y) => indexes.some((i) => covers(i, 'walls', X, Y));
  const isBridge = (i) => shapes[i] === 'bridge';

  // each cell of each line has one part; the centre alone is not enough, a wide round turn does not touch it
  const reaches = (i, [X, Y]) => { for (let a = -13; a <= 13; a += 6.5) for (let b = -13; b <= 13; b += 6.5) if (covers(i, 'outline', X + a, Y + b)) return true; return false; };
  const passesUnder = new Set(P.crossings.map((x) => `${x.cell}|${x.under}`));
  // round arms wider than one cell cut the corner, so the straight way from cell to cell is not theirs
  const roundCorner = (cell) => {
    if (P.settings.turns !== 'round') return false;
    const arms = passes.get(cell.join()).flatMap(([i, k]) => [lines[i][k - 1], lines[i][k + 1]].filter(Boolean).map((to) => ({ upright: to[0] === cell[0], width: wide(P.routes[i]) })));
    return arms.length === 2 && arms[0].upright !== arms[1].upright && arms.some((a) => a.width > 1);
  };
  lines.forEach((line, r) => line.forEach((cell, k) => {
    const { id } = P.routes[r], here = indexes.filter((i) => reaches(i, centre(cell))), bridges = here.filter(isBridge);
    const crossed = bridges.length === 1 && P.crossings.some((x) => x.under === parts[bridges[0]].from.routes[0]
      && here.some((i) => i !== bridges[0] && parts[i].from.routes.includes(x.over)) && x.cell[x.along === 'row' ? 0 : 1] === cell[x.along === 'row' ? 0 : 1]);
    if (here.length !== (crossed ? 2 : 1)) faults.push(`${here.length} parts in cell ${cell} of ${id}`);
    const next = line[k + 1];
    if (!next || roundCorner(cell) || roundCorner(next) || passesUnder.has(`${cell}|${id}`) || passesUnder.has(`${next}|${id}`)) return;
    const [X, Y] = centre(cell);
    for (let a = 2; a < S - 1; a += 3) if (wall(X + (next[0] - cell[0]) * a, Y + (next[1] - cell[1]) * a)) { faults.push(`a wall between ${cell} and ${next} of ${id}`); break; }
  }));

  // a side that no line uses is closed, and an open end is open
  if (P.routes.some((r) => wide(r) > 1)) return faults;
  for (const [key, through] of passes) {
    const cell = key.split(',').map(Number), [X, Y] = centre(cell), here = indexes.filter((i) => covers(i, 'outline', X, Y));
    if (here.some(isBridge)) continue;
    for (const side of SIDES) {
      const to = `${cell[0] + DX[side]},${cell[1] + DY[side]}`;
      if (through.some(([r, k]) => [lines[r][k - 1], lines[r][k + 1]].some((c) => c?.join() === to))) continue;
      let closed = false;
      for (let a = 1; a < S / 2 && !closed; a += 0.5) closed = wall(X + DX[side] * a, Y + DY[side] * a);
      const [r, k] = through[0], line = lines[r], end = through.length === 1 && line.length > 1 && (k === 0 || k === line.length - 1);
      let open = false;
      if (end) {
        const [bx, by] = k ? line[k - 1] : line[1];
        // only a plain straight can be closed: at another part the end stays open, whatever the route asks
        const straight = here.some((i) => shapes[i] === 'straight' && !(parts[i].params.cornerEnd ?? 'none').match(/left|right/));
        if (bx === cell[0] - DX[side] && by === cell[1] - DY[side]) open = !straight || !P.routes[r][k ? 'closeEnd' : 'closeStart'];
      }
      if (closed === open) faults.push(open ? `the open end at ${key} is shut` : `a hole at ${key}, side ${side}`);
    }
  }
  return faults;
}
/** Bridges under a part that is higher than every route the bridge passes under there. */
function sunkUnderHigher(P, parts) {
  const { floorThickness, wallHeight } = P.settings, routeHeight = (id) => Math.max(P.routes.find((r) => r.id === id).wallHeight ?? wallHeight, floorThickness + 5);
  return parts.filter((p) => {
    const { q } = look(p.params);
    if (q.shape !== 'bridge') return false;
    const [dx, dy] = p.turn % 2 ? [p.turn === 1 ? -1 : 1, 0] : [0, p.turn === 2 ? -1 : 1], cells = times(q.bridgeCross + 2, (i) => `${p.cell[0] + dx * i},${p.cell[1] + dy * i}`);
    return q.crossHeight > Math.max(8, ...P.crossings.filter((x) => x.under === p.from.routes[0] && cells.includes(x.cell.join())).map((x) => routeHeight(x.over)));
  }).length;
}

/** One kind of random project. The answer is plain data, because it can come from another thread. */
function runKind(kind) {
  const out = { faults: [], solidFaults: [], used: 0, higher: 0 };
  randomProjects(kind).forEach((P, n) => {
    const tell = (list, what) => { if (list.length < 3) list.push(`${kind} ${n}: ${what}: ${JSON.stringify([P.routes, P.crossings, P.settings])}`); };
    let D;
    try {
      D = derive(P);
      if (JSON.stringify(derive(JSON.parse(JSON.stringify(P)))) !== JSON.stringify(D)) tell(out.faults, 'another answer for a copy');
      for (const p of D.parts) {
        const q = clampParams(p.params);
        for (const [key, v] of Object.entries(p.params)) if (q[key] !== v) tell(out.faults, `${p.id}: ${key} is ${v}, and ${q[key]} when built`);
        if (!isPartId(p.id)) tell(out.faults, `the id ${p.id}`);
        if (!look(p.params).sound) tell(out.faults, `${p.id} is not one solid with latches`);
      }
    } catch (e) { tell(out.faults, `${e.name}: ${e.message}`); return; }
    if (!D.problems.every((q) => q.kind === 'match' && ['height', 'wall'].includes(q.what.join()))) return;
    out.used++;
    try {
      out.higher += sunkUnderHigher(P, D.parts);
      for (const f of faultsOnSolids(P, D.parts)) tell(out.solidFaults, f);
    } catch (e) { tell(out.solidFaults, `${e.name}: ${e.message}`); }
  });
  return out;
}

// ---------------- random projects with joints, rings, wide bridges, edits and placed parts ----------------
const WIDER = 50, EDITED = 30;
/** Corner points of a line given as cells. */
const cornersOf = (cells) => cells.filter(([x, y], i) => {
  const a = cells[i - 1], b = cells[i + 1];
  return !a || !b || (a[0] === x) !== (x === b[0]);
});
/** A wide channel under lanes or under one side of a ring, and higher channels that cross these next to it. */
function crossroads(d, ring) {
  const width = 1 + d.below(5), row = 6 + d.below(2), edge = Math.floor(width / 2) + 1, height = () => high(d.one([8, 12, 18.6, 18.6, 25, 30, 37.2, 40]));
  const columns = ring ? [4 + d.below(2)] : [3 + d.below(2), 7 + d.below(4)], ends = () => ({ ...(d.below(3) ? {} : { closeStart: true }), ...(d.below(3) ? {} : { closeEnd: true }) });
  const lanes = ring ? [{ points: [[12, 7], [12, 1], [columns[0], 1], [columns[0], 12], [12, 12], [12, 7]], ...height() }]
    : columns.map((c) => ({ points: [[c, 0], [c, 13]], ...height(), ...ends() }));
  const crossed = [row - edge - (d.below(4) ? 0 : 1), row + edge + (d.below(4) ? 0 : 1)].slice(...d.one([[0, 1], [1, 2], [0, 2]]))
    .map((y) => ({ points: d.flip([[1, y], [ring ? 9 : 12, y]]), ...height(), width: 1 + d.below(2) }));
  const trunk = { points: d.flip([[0, row], [ring ? 9 : 13, row]]), width, ...high(d.one([16, 18.6, 25, 30, 37.2])), ...(d.below(2) ? { extra: 'left' } : {}) };
  let routes = d.below(2) ? [...crossed, ...lanes, trunk] : [trunk, ...lanes, ...crossed];
  routes = routes.map((r, i) => ({ id: LETTERS[i], ...r, lane: lanes.some((l) => l.points === r.points), trunk: r.points === trunk.points }));
  const below = routes.find((r) => r.trunk).id, crossings = routes.filter((r) => r.lane).map((r, i) => under([columns[i], row], below, r.id));
  const settings = { wallThickness: d.one([1.2, 2, 3, 5]), floorThickness: d.one([1.2, 2, 3]), turns: d.one(['round', 'sharp']), longest: d.one([8, 4, 3]) };
  if (d.below(2)) { // the same, seen across
    const over = ([x, y]) => [y, x];
    routes = routes.map((r) => ({ ...r, points: r.points.map(over) }));
    crossings.forEach((x) => { x.cell = over(x.cell); x.along = 'column'; });
  }
  return { ...project([], { board: { cols: SIZE, rows: SIZE }, crossings }, settings), routes };
}
/** The same lines in other pieces: a ring starts at another cell, a lane is two routes that end in one cell. */
function inPieces(P, d, ring) {
  const joints = [], crossed = P.crossings.map((x) => x.cell.join()), over = new Map();
  const routes = P.routes.flatMap(({ lane, trunk, ...route }) => {
    if (!lane) return [route];
    const cells = cellsAlong(route.points), at = P.crossings.find((x) => x.over === route.id).cell.join(), middle = cells.findIndex((c) => c.join() === at);
    let k = middle;
    while (crossed.includes(cells[k].join())) k = middle + d.one([-1, 1]) * (1 + d.below(4));
    joints.push(cells[k]);
    if (ring) return [{ ...route, points: cornersOf([...cells.slice(k), ...cells.slice(1, k + 1)]) }];
    const { closeStart, closeEnd, ...own } = route, second = `${route.id}2`;
    if (k < middle) over.set(route.id, second);
    const back = { ...own, id: second, points: cornersOf(cells.slice(k)), ...(closeEnd && { closeEnd }) };
    return [{ ...own, points: cornersOf(cells.slice(0, k + 1)), ...(closeStart && { closeStart }) },
      d.below(2) ? back : { ...own, id: second, points: [...back.points].reverse(), ...(closeEnd && { closeStart: true }) }];
  });
  return { P: { ...P, routes, crossings: P.crossings.map((x) => ({ ...x, over: over.get(x.over) ?? x.over })) }, joints };
}
const plainLines = (P) => ({ ...P, routes: P.routes.map(({ lane, trunk, ...r }) => r) });
const mild = (D) => D.problems.every((q) => q.kind === 'match' && ['height', 'wall'].includes(q.what.join()));
const holdsCell = (cells, cell) => cells.some((c) => c.join() === cell.join());
const freed = (bodies) => bodies.forEach((b) => b.delete());

/** Walls opened, and floors and walls changed: what the edit asks is there, except an open wall over a bridge. */
function editedFaults(P, D, d, count) {
  const faults = [], bridges = D.parts.filter((p) => p.params.shape === 'bridge').flatMap((p) => p.cells), wanted = new Map();
  const edits = D.parts.filter(() => d.below(4)).map((p) => {
    const opens = need('places')(p.params).opens.map((o) => o.place).filter(() => !d.below(3));
    wanted.set(p.id, opens);
    return { part: p.id, ...(d.below(3) ? { floorThickness: d.one([1.2, 3, 5]) } : {}), ...(d.below(2) ? { wallThickness: d.one([1.2, 5]) } : {}), ...(opens.length ? { opens } : {}) };
  });
  const E = derive({ ...P, edits }), bodies = E.parts.map(onBoard), ids = E.parts.map((p) => p.id);
  if (ids.join() !== D.parts.map((p) => p.id).join()) faults.push('an edit changes which parts there are');
  if (!mild(E)) faults.push(`an edit makes a problem: ${short(E.problems)}`);
  // the corner of an opening at the end of a part goes up to 0.2 mm into the next part, a few tenths of a mm³
  faults.push(...meeting(bodies, ids, 0.5).map((f) => `edited: ${f}`));
  E.parts.forEach((p, i) => {
    const edit = edits.find((e) => e.part === p.id), { body, q } = solid(p.params), m = matrix(p);
    if (!edit) return;
    if (edit.floorThickness && p.params.shape !== 'bridge') { count.floors++; if (q.floorThickness !== edit.floorThickness) faults.push(`${p.id} has a floor of ${q.floorThickness}, asked was ${edit.floorThickness}`); }
    if (edit.floorThickness && p.params.shape === 'bridge') {
      count.bridgeFloors++;
      const rope = cable(p), box = rope.boundingBox();
      if (bodies.some((b) => !apart(box, b.boundingBox()) && shared(rope, b) > 0.01)) faults.push(`a cable does not pass ${p.id} with a floor of ${q.floorThickness}`);
      rope.delete();
    }
    for (const [x, y, side] of wanted.get(p.id)) {
      const [dx, dy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][side], inward = 0.8 + q.wallThickness / 2, u = 14 * (x + dx), v = 14 * (y + dy);
      const above = holdsCell(bridges, [0, 1].map((k) => Math.floor((m[k] * u + m[4 + k] * v + m[12 + k]) / S))), want = above ? 'closed' : 'open';
      count[above ? 'openedOver' : 'opened']++;
      const is = wallAt(body, [14 * x + dx * inward, 14 * y + dy * inward, q.H0 - 4]);
      if (is !== want) faults.push(`the wall at ${[x, y, side]} of ${p.id} is ${is}, not ${want}`);
    }
  });
  freed(bodies);
  return faults;
}

/** Lines in pieces give the parts of the lines in one piece, and these are judged by their solids. */
function runPieces(kind, d, tell, count) {
  const ring = kind === 'ring', seen = (D) => ({
    parts: D.parts.map(partSeen), problems: sorted(D.problems.map((q) => JSON.stringify([q.kind, q.at, q.cells, q.what, q.why]))),
  });
  for (let n = 0; n < WIDER; n++) {
    const lines = crossroads(d, ring), whole = freeze(plainLines(lines)), { P, joints } = inPieces(lines, d, ring), say = (what) => tell(n, what, P);
    const W = derive(whole);
    if (!mild(W)) continue;
    const D = derive(P), one = seen(W), many = seen(D);
    count.used++;
    for (const p of W.parts) {
      if (p.params.shape === 'bridge' && p.params.widthUnits >= 4) count.wide++;
      if (['T', 'X'].includes(p.params.shape)) count.joints += joints.filter((c) => holdsCell(p.cells, c)).length;
    }
    if (!isDeepStrictEqual(many, one)) {
      const bodies = D.parts.map(onBoard), hit = meeting(bodies, D.parts.map((p) => p.id));
      freed(bodies);
      say(`not the parts and problems of the same lines in one piece${hit.length ? `; ${hit[0]}` : ''}`);
    } else for (const p of D.parts) for (const r of P.routes) {
      // a route that passes under is left out: its line also runs below parts that do not hold it
      if (P.crossings.some((x) => x.under === r.id)) continue;
      const cells = cellsAlong(r.points).filter((c) => holdsCell(p.cells, c)).length, named = p.from.routes.includes(r.id);
      if (p.params.shape !== 'bridge' && (cells > 1 ? !named : !cells && named)) say(`${p.id} names ${p.from.routes}, and holds ${cells} cells of ${r.id}`);
    }
    for (const f of faultsOnSolids(whole, W.parts)) say(f);
  }
}
function runEdits(d, tell, count) {
  for (let n = 0; n < EDITED; n++) {
    const P = freeze(plainLines(crossroads(d, n % 3 === 0))), D = derive(P);
    if (mild(D) && D.parts.some((p) => p.params.shape === 'bridge')) for (const f of editedFaults(P, D, d, count)) tell(n, f, P);
  }
}
/** A part placed at the end of a route goes on from it; one placed anywhere is an overlap exactly where its solid lies. */
function runPlaced(d, tell, count) {
  for (let n = 0; n < WIDER; n++) {
    const side = d.below(4), long = 3 + d.below(3), start = [7 - DX[side] * long, 7 - DY[side] * long], same = d.below(2), h = d.one([12, 18.6, 30]);
    const next = [7 + DX[side], 7 + DY[side]], turn = [2, 3, 0, 1][side], own = high(same ? h : h + 6);
    const on = d.one([{ shape: 'S', offsetDir: d.one(['left', 'right']) }, { shape: 'ramp', lengthUnits: 2, wallHeightEnd: own.wallHeight }, { shape: 'hub' }, { shape: 'Y' }]);
    const loose = d.one([{ shape: 'S', pathStyle: 'straight' }, { shape: 'S' }, { shape: 'Y', yBranches: 'both' }, { shape: 'hub', widthUnits: 2 }, HOOK, WINDER, { shape: 'holder' }]);
    const across = side % 2 ? [[7 - DX[side], 2], [7 - DX[side], 12]] : [[2, 7 - DY[side]], [12, 7 - DY[side]]];
    const P = freeze({
      ...project([[[start, [7, 7]], high(h)], [across, high(d.one([10, 25]))]], { board: { cols: SIZE, rows: SIZE }, parts: [placed('p', next, turn, { ...on, ...own }), placed('q', [2 + d.below(10), 2 + d.below(10)], d.below(4), loose)] }),
    });
    const D = derive(P), say = (what) => tell(n, `${what}; placed ${JSON.stringify(P.parts)}`, P), bodies = D.parts.map(onBoard), ids = D.parts.map((p) => p.id);
    const overlaps = D.problems.filter((q) => q.kind === 'overlap'), cells = bodies.map((b) => reached(b)), deep = bodies.map((b) => reached(b, 0.2)); // a cell that is only grazed may be left out
    let meets = false;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      if (D.parts[i].fixed && D.parts[j].fixed) continue;
      const both = deep[i].filter((c) => holdsCell(deep[j], c)), said = overlaps.some((q) => q.parts.includes(ids[i]) && q.parts.includes(ids[j]) && both.every((c) => holdsCell(q.cells, c)));
      if (both.length) { meets = true; if (!said) say(`${ids[i]} and ${ids[j]} lie in ${JSON.stringify(both)}, and no overlap says so`); }
    }
    const covered = cells.flat().map(String);
    for (const q of overlaps) for (const c of q.cells) if (covered.filter((x) => x === String(c)).length < 2) say(`an overlap at ${c}, where there is one part at most`);
    if (meets) count.overlapping++;
    else {
      count.beside++;
      for (const f of meeting(bodies, ids)) say(f);
    }
    if (!overlaps.some((q) => q.cells.some((c) => Math.abs(c[0] - 7) + Math.abs(c[1] - 7) < 4))) {
      count.goesOn++;
      const said = D.problems.filter((q) => q.kind === 'match' && holdsCell(q.cells, [7, 7]) && holdsCell(q.cells, next)).map((q) => q.what.join());
      if (said.join() !== (same ? '' : 'height')) say(`the end of the route and the part after it, ${same ? 'of one height' : 'of two heights'}: ${said.join() || 'nothing said'}`);
    }
    freed(bodies);
  }
}
const WIDER_KINDS = ['pieces', 'ring', 'edits', 'placed'];
function runWider(kind) {
  const faults = [], count = { used: 0, joints: 0, wide: 0, floors: 0, bridgeFloors: 0, opened: 0, openedOver: 0, overlapping: 0, beside: 0, goesOn: 0 }, d = dice(101 + WIDER_KINDS.indexOf(kind));
  let all = 0;
  const tell = (n, what, P) => { all++; if (faults.length < 6 && !faults.some((f) => f.startsWith(`${kind} ${n}:`))) faults.push(`${kind} ${n}: ${what}: ${JSON.stringify([P.routes, P.crossings, P.settings])}`); };
  try { if (kind === 'placed') runPlaced(d, tell, count); else if (kind === 'edits') runEdits(d, tell, count); else runPieces(kind, d, tell, count); } catch (e) { faults.push(`${kind}: ${e.stack}`); }
  return { faults, all, count };
}

/** What an option promises is what its choice gives. The examples above say that the promise is right. */
function optionsKept() {
  check('routes: every option of a crossing is what the choice then gives', () => {
    const wrong = [], projects = ['plain', 'lanes', 'desk'].flatMap((kind) => randomProjects(kind).slice(0, 34)).slice(0, 100);
    let asked = 0;
    for (const P of projects) for (const j of derive(P).junctions) {
      const [a, b] = j.lines, key = j.cell.join();
      if (j.lines.length !== 2 || a.route === b.route) continue;
      const others = P.crossings.filter((x) => x.cell.join() !== key), holds = (list) => list.some((c) => c.join() === key);
      for (const [name, below, above] of [['joined'], ['first', a, b], ['second', b, a]]) {
        const D = derive({ ...P, crossings: below ? [...others, under(j.cell, below.route, above.route, below.along ?? 'row')] : others });
        let then;
        if (below) {
          const bridge = D.parts.find((p) => p.params.shape === 'bridge' && p.from.routes[0] === below.route && holds(p.cells));
          const why = D.problems.find((q) => q.kind === 'bridge' && q.routes[0] === below.route && holds(q.cells))?.why;
          then = bridge ? { possible: true, why: [], passage: bridge.passage } : { possible: false, why: sorted(why ?? ['nothing said']), passage: null };
        } else {
          const overlap = D.junctions.find((x) => x.cell.join() === key).kind === 'overlap', stuck = D.problems.some((q) => q.kind === 'turn' && q.what[0] === 'crossing' && q.at.join() === key);
          then = { possible: !overlap && !stuck, why: overlap ? ['sameSide'] : stuck ? ['noCell'] : [], passage: null };
        }
        const said = { ...j.options[name], why: sorted(j.options[name].why) };
        asked++;
        if (!isDeepStrictEqual(said, then) && wrong.length < 3) wrong.push({ name, cell: j.cell, said, then, routes: P.routes, crossings: P.crossings });
      }
    }
    return { wrong, enough: asked >= 300 };
  }, { wrong: [], enough: true });
}

// ---------------- two widths in line: the examples, and their solids ----------------
function twoWidths() {
  for (const [name, P, parts, problems] of REDUCED) {
    check(`reducers: ${name}: parts, their routes and open ends`, () => derive(P).parts.map(reducedSeen), parts.map(unfoldReduced));
    check(`reducers: ${name}: problems`, () => derive(P).problems.map((q, i) => advisedSeen(q, problems[i])), problems);
  }
  check('reducers: nothing else is new in the answer, and the cell where the routes meet is still a line', () => {
    const D = derive(REDUCED[0][1]), [j] = D.junctions, keys = (o) => sorted(Object.keys(o)).join();
    return { shapes: D.parts.map((p) => p.params), D: keys(D), part: keys(D.parts[1]) === keys(D.parts[0]), junction: [keys(j), j.cell, j.kind] };
  }, {
    shapes: [{ shape: 'straight', lengthUnits: 3 }, { shape: 'reducer', widthUnits: 2, lengthUnits: 1 }, { shape: 'straight', widthUnits: 2, lengthUnits: 4 }],
    D: 'at,junctions,parts,problems,routes,rows,total', part: true, junction: ['cell,choice,id,kind,lines,options', [4, 4], 'line'],
  });
  check('reducers: an end that a reducer takes cannot be closed', () => { const { end } = derive(SHUT_IN()).routes[1].ends; return end; }, { closed: false, possible: false });
  check('reducers: one row whichever way they run, and a row of its own for the step on the other side', () => {
    const D = derive(reduced([[[[1, 1], [4, 1]]], [[[4, 1], [8, 1]], wide(2)], [[[1, 5], [4, 5]], wide(2, LEFT)], [[[4, 5], [8, 5]]], [[[1, 8], [4, 8]], wide(2)], [[[4, 8], [8, 8]]]]));
    return D.rows.filter((r) => r.params.shape === 'reducer').map((r) => [r.number, r.parts]);
  }, [[2, ['reducer@4,1,1:2,1,0,1', 'reducer@4,5,3:2,1,0,1']], [1, ['reducer@4,9,3:2,1,1,1']]]);

  const kinds = [
    ['a corner of two widths', reduced([[TWO, wide(2)], [[[4, 5], [4, 9]]]]), advised('match', 'ab', [3, 7], 'width', { kind: 'corner' })],
    ['ends in neighbouring cells', reduced([[TWO, wide(2)], [[[5, 5], [9, 5]]]]), advised('match', 'ab', [4, 5], 'width', { kind: 'end' })],
    ['the extra cell on different sides', reduced([[TWO, wide(2)], [[[4, 5], [9, 5]], wide(2, LEFT)]]), advised('match', 'ab', [5, 4], 'align', { kind: 'extra' })],
    ['the extra cell on different sides, in neighbouring cells', reduced([[TWO, wide(2)], [[[5, 5], [9, 5]], wide(2, LEFT)]]), advised('match', 'ab', [5, 4], 'align', { kind: 'extra' })],
    ['the extra cell on different sides, and two heights', reduced([[TWO, wide(2)], [[[4, 5], [9, 5]], wide(2, { ...LEFT, ...high(30) })]]),
      advised('match', 'ab', [5, 4], null, null, { what: ['align', 'height'] })],
    ['a placed part after a route', reduced([[TWO, wide(2)]], { parts: [placed('p', [5, 5], 3, { shape: 'S' })] }), advised('match', 'a', [4, 5], 'width', null)],
    ['a placed part before a route', reduced([[[[5, 5], [9, 5]], wide(2)]], { parts: [placed('p', [4, 5], 1, { shape: 'S' })] }), advised('match', 'a', [4, 5], 'width', null)],
    ['no room, and two heights', BESIDE_TURN(high(30)), advised('match', 'ab', [4, 4], null, noRoom('b', 1), { what: ['height', 'width'] })],
  ];
  for (const [name, P, want] of kinds) check(`advice: ${name}`, () => derive(P).problems.map((q) => advisedSeen(q)), [want]);
  // moved by the cells that are missing the reducer is there, by one less it is not
  const TWO_SHORT = reduced([[[[1, 6], [6, 6]]], [[[6, 6], [14, 6]], wide(3)], [[[7, 1], [7, 12]]]]);
  for (const [name, P, wider, narrower, cells, said = 1] of [
    ['an X', BESIDE_X, 'b', 'a', 1], ['a bridge', BESIDE_BRIDGE, 'b', 'a', 1], ['a wide turn', BESIDE_TURN(), 'b', 'a', 1], ['another reducer', BESIDE_REDUCER, 'b', 'c', 1],
    ['an X, both walls move', TWO_SHORT, 'b', 'a', 2],
    ['two routes that leave the wider one no part', CRAMPED(), 'c', 'a', 1, 2], ['a corner that leaves it no part', CRAMPED_CORNER, 'c', 'b', 1],
  ]) check(`advice: beside ${name}, the number of cells is right: advice, and is the reducer there by one less, by these`, () => [
    derive(P).problems.map((q) => q.advice), [cells - 1, cells].map((n) => joins(moveShared(P, wider, narrower, n), wider, narrower)),
  ], [Array(said).fill(noRoom(wider, cells)), [false, true]]);
}

function reducerSolids() {
  for (const [name, P, parts, problems] of REDUCED) {
    const number = parts.filter((t) => t.startsWith('reducer')).length;
    if (!number || problems.some((q) => q.kind === 'overlap')) continue;
    check(`reducers: ${name}: solids: reducers, faults`, () => {
      const D = derive(P), bodies = D.parts.map(onBoard), bad = meeting(bodies, D.parts.map((p) => p.id));
      D.parts.forEach((p, i) => {
        if (bodies[i].project().subtract(CrossSection.union(p.cells.map((c) => square(c, -0.01)))).area() > 0.01) bad.push(`${p.id} lies outside its cells`);
        if (!near(need('placement')(p, p.params), matrix(p))) bad.push(`${p.id} is shown at another place`);
      });
      freed(bodies);
      return [D.parts.filter((p) => p.params.shape === 'reducer').length, bad];
    }, [number, []]);
  }
  // A mirrored reducer has the same cells and volume. Where the step must be follows from the drawn points alone.
  check('reducers: the step is on the side that the drawn lines show', () => {
    const wrong = [], J = [7, 7], along = (side, n) => [J[0] + DX[side] * n, J[1] + DY[side] * n];
    for (const ahead of SIDES) for (const width of [2, 3]) for (const own of [{}, LEFT]) for (const back of [false, true]) {
      const points = [J, along(ahead, 5)], P = reduced([[[along(ahead, -4), J]], [back ? points.reverse() : points, wide(width, own)]]);
      const drawnTo = back ? (ahead + 2) % 4 : ahead, extra = (drawnTo + (own === LEFT ? 3 : 1)) % 4, D = derive(P), all = Manifold.union(D.parts.map(onBoard));
      const middle = centre(J), say = (what) => wrong.push(`${what}: ${JSON.stringify(P.routes)}`);
      /** `on` mm along the wider route from the narrow end of the reducer, `out` mm to a side of the narrower channel's middle */
      const point = (on, side, out, z) => [0, 1].map((k) => middle[k] + [DX, DY][k][ahead] * (on - S / 2) + [DX, DY][k][side] * out).concat(z);
      if (D.parts.filter((p) => p.params.shape === 'reducer').length !== 1) say('no reducer');
      const box = Manifold.cube([4, 4, 4], true), floor = -TOP - 18.6 + 2; // just over the floor
      for (let on = -14; on <= 2 * S; on += 3) if (shared(all, box.translate(point(on, extra, 0, floor + 2.5))) > 0.01) { say(`shut ${on} mm from the step`); break; }
      // 6 mm in, the wall of a step is 5 mm outside the narrower channel: 21 mm long, 28 mm wide, 2 mm thick
      for (const side of [(ahead + 1) % 4, (ahead + 3) % 4]) {
        const is = wallAt(all, point(6, side, S / 2 + 5, -TOP - 4)), want = width === 3 || side === extra ? 'closed' : 'open';
        if (is !== want) say(`the wall to side ${side} is ${is}, not ${want}`);
      }
    }
    return wrong.length ? [wrong.length, ...wrong.slice(0, 3)] : [];
  }, []);
}

// ---------------- random joints of two widths ----------------
const JOINTS = 140, CRAMPED_PROJECTS = 500, MEET = [12, 12];
/** The cells across a line at one of its cells, for the direction in which it was drawn. An even width has one more cell
 *  on the right, or on the left when the route says so. */
function acrossAt(route, cell, heading) {
  const half = Math.floor((route.width - 1) / 2), right = (heading + 1) % 4, more = route.width % 2 ? 0 : 1, left = route.extra === 'left';
  const from = -half - (left ? more : 0);
  return times(route.width, (i) => [cell[0] + DX[right] * (from + i), cell[1] + DY[right] * (from + i)]);
}
const sideBetween = (a, b) => SIDES.find((s) => Math.sign(b[0] - a[0]) === DX[s] && Math.sign(b[1] - a[1]) === DY[s]);
/** All cells that the drawn width of a route covers, at a corner those of both arms. */
function bandOfRoute(route) {
  const cells = cellsAlong(route.points);
  return new Set(cells.flatMap((c, i) => [i && sideBetween(cells[i - 1], c), i < cells.length - 1 && sideBetween(c, cells[i + 1])]
    .filter((h, n) => (n ? i < cells.length - 1 : i > 0)).flatMap((h) => acrossAt(route, c, h))).map(String));
}
/** A narrower and a wider route that meet in one cell and go on in line, each with something next to it. */
function jointProject(d) {
  const ahead = d.below(4), width = 2 + d.below(5), narrow = 1 + d.below(d.below(2) ? width - 1 : Math.min(2, width - 1)), extra = () => (d.below(2) ? LEFT : {}), crossings = [], others = [];
  const go = (at, side, n) => [at[0] + DX[side] * n, at[1] + DY[side] * n];
  const arm = (id, side, own, kinds, far) => {
    const kind = d.one(kinds), away = 1 + d.below(far), at = go(MEET, side, away), turned = (side + d.one([1, 3])) % 4, opposite = (turned + 2) % 4, other = id === 'w' ? 'y' : 'z';
    const route = (points, more) => others.push({ id: other, points: d.flip(points), width: 1, ...more }), lane = [go(at, turned, 5), go(at, opposite, 5)];
    let points = [MEET, go(at, side, kind === 'end' || kind === 'joint' ? 0 : 5)];
    // a channel of one cell can turn twice in a row, and the first turn then has only the cell on this side
    if (kind === 'turn') points = own.width === 1 && d.below(3) ? [MEET, at, go(at, turned, 1), go(go(at, turned, 1), side, 4)] : [MEET, at, go(at, turned, 6)];
    if (kind === 'T') route([at, lane[0]], { width: 1 + d.below(2), ...extra() });
    if (kind === 'X') route(lane, { width: 1 + d.below(2), ...extra() });
    if (kind === 'joint') route([at, go(at, side, 5)], { width: own.width === 1 ? 2 : 1 + d.below(own.width - 1), ...extra() });
    if (kind === 'bridge' || kind === 'wide bridge') {
      const below = kind === 'bridge';
      route(lane, below ? {} : { width: 2, ...extra() });
      crossings.push(under(at, below ? id : other, below ? other : id, (side % 2 === 1) === below ? 'row' : 'column'));
    }
    return { kind, away, route: { id, points: d.flip(points), ...own } };
  };
  const w = arm('w', ahead, { width, ...extra() }, ['end', 'turn', 'T', 'X', 'bridge', 'joint'], 6);
  const n = arm('n', (ahead + 2) % 4, { width: narrow, ...extra() }, ['end', 'turn', 'T', 'X', 'bridge', 'wide bridge'], 5);
  const list = [w.route, n.route, ...others], from = d.below(list.length), routes = [...list.slice(from), ...list.slice(0, from)];
  if (d.below(2)) routes.reverse();
  const settings = { turns: d.one(['round', 'sharp']), longest: d.one([8, 3]) };
  return { P: freeze({ ...project([], { board: { cols: 25, rows: 25 }, crossings }, settings), routes }), ahead, w, n };
}
/** What the drawn lines say of the two routes: `k` cells that the reducer needs and where, and how far each is free. */
function drawnRoom({ P, ahead, w, n }) {
  const heading = ({ route: r }) => (r.points[0].join() === MEET.join() ? sideBetween(r.points[0], r.points[1]) : sideBetween(r.points.at(-2), r.points.at(-1)));
  const strip = (arm, i) => acrossAt(arm.route, [MEET[0] + DX[ahead] * i, MEET[1] + DY[ahead] * i], heading(arm)).map(String), wideAt = strip(w, 0), slimAt = strip(n, 0);
  const outer = [wideAt[0], wideAt.at(-1)], k = outer.some((c) => slimAt.includes(c)) ? 1 : 2;
  const foreign = P.routes.filter((r) => r !== w.route && r !== n.route).map(bandOfRoute), hit = (arm, i) => strip(arm, i).some((c) => foreign.some((set) => set.has(c)));
  /** Cells from the shared one on, itself included, that are straight, in no other band and not in a turn. */
  const free = (arm, sign) => {
    const own = arm.route.width, last = arm.kind === 'turn' ? arm.away - Math.floor(own / 2) - 1 : cellsAlong(arm.route.points).length - 1;
    let i = 0;
    while (i <= last && !hit(arm, sign * i) && !hit(w, sign * i)) i++;
    return i;
  };
  return { k, wide: free(w, 1), narrow: free(n, -1), at: (i) => strip(w, i) };
}
/** With both routes of one width there is no reducer: a turn that is lost then too has another reason. */
const lostAnyway = (P) => {
  const { width } = P.routes.find((r) => r.id === 'n');
  return derive({ ...P, routes: P.routes.map((r) => (r.id === 'w' ? { ...r, width } : r)) }).problems.some((q) => q.kind === 'turn' && q.routes.includes('n'));
};
/** Evidence from the drawn lines and the solids: is the reducer where it must be, and is the advice true? */
function runJoints(d) {
  const reducerFaults = [], adviceFaults = [], count = { sure: 0, one: 0, two: 0, solid: 0, room: 0, moved: 0 };
  const kinds = {};
  for (let i = 0; i < JOINTS; i++) {
    const made = jointProject(d), { P, w, n } = made, room = drawnRoom(made), tell = (list, what) => list.push(`joints ${i}: ${what}: ${JSON.stringify([P.routes, P.crossings, P.settings])}`);
    try {
      const D = derive(P), reducers = D.parts.filter((p) => p.params.shape === 'reducer'), own = reducers.find((p) => p.from.wider === 'w' && p.from.narrower === 'n');
      for (const p of reducers) {
        const band = P.routes.find((r) => r.id === p.from.wider), cells = band && bandOfRoute(band);
        if (!cells || p.cells.some((c) => !cells.has(String(c)))) tell(reducerFaults, `${p.id} lies outside the wider route`);
      }
      // free for one cell more than it needs, and the narrower route has a cell besides the shared one: nobody else can want these
      const ended = (arm, cells) => arm.kind === 'end' && cells > arm.away;
      if ((room.wide > room.k || (ended(w, room.wide) && room.wide >= room.k)) && (room.narrow > 1)) {
        count.sure++;
        const want = times(room.k, room.at).flat().sort();
        if (!own || !isDeepStrictEqual(own.cells.map(String).sort(), want)) tell(reducerFaults, `no reducer on ${want.join(' ')}`);
      }
      if (n.route.width === 1 && n.kind === 'turn' && D.problems.some((q) => q.kind === 'turn' && q.routes.includes('n')) && !lostAnyway(P)) tell(reducerFaults, 'the turn of the narrower route is lost');
      const lost = D.problems.some((q) => ['turn', 'overlap'].includes(q.kind)), refused = D.problems.some((q) => q.kind === 'bridge');
      if (!lost && !refused) {
        for (const f of faultsOnSolids(P, D.parts)) tell(reducerFaults, f);
        count.solid++;
        for (const kind of [`wider: ${w.kind}`, `narrower: ${n.kind}`]) kinds[kind] = (kinds[kind] ?? 0) + 1;
        if (own) count[(own.params.lengthUnits ?? 2) === 1 ? 'one' : 'two']++;
      }
      if (own || lost) continue;
      const all = D.problems.map((q) => q.advice).filter((a) => a?.kind === 'room' && a.route === 'w'), [said] = all;
      if (!said) {
        // a refused bridge beside the shared cell is what is reported there
        if (!refused) tell(adviceFaults, 'no reducer, and nothing says how many cells are missing');
        continue;
      }
      count.room++;
      if (room.narrow <= said.cells + 1) continue; // the narrower route is not straight and free for so long
      count.moved++;
      // where both ends of the wider route lack room, the cell that is won can go to the reducer at the other end
      const there = [joins(moveShared(P, 'w', 'n', said.cells - 1), 'w', 'n'), reducersOf(moveShared(P, 'w', 'n', said.cells)).some((p) => p.from.wider === 'w' && (all.length > 1 || p.from.narrower === 'n'))];
      if (there.join() !== 'false,true') tell(adviceFaults, `${said.cells} cells missing; by one less, by these the reducer is there: ${there}`);
    } catch (e) { tell(reducerFaults, `${e.name}: ${e.message}`); tell(adviceFaults, `${e.name}: ${e.message}`); }
  }
  return { reducerFaults: [reducerFaults.length, ...reducerFaults.slice(0, 4)], adviceFaults: [adviceFaults.length, ...adviceFaults.slice(0, 4)], count, kinds };
}
/** A short wide route between two others, in line with one of them at least. Drawn after them it can be left without a
 *  part, and then no open end shows that the widths differ. */
function crampedProject(d) {
  const ahead = d.below(4), width = 2 + d.below(3), go = (at, side, n) => [at[0] + DX[side] * n, at[1] + DY[side] * n], end = go(MEET, ahead, d.one([1, 1, 2, 3]));
  const own = () => ({ width: 1 + d.below(width - 1), ...(d.below(2) ? LEFT : {}), ...(d.below(3) ? {} : high(30)) });
  const w = { id: 'w', points: d.flip([MEET, end]), width, ...(d.below(2) ? LEFT : {}) }, n = { id: 'n', points: d.flip([MEET, go(MEET, ahead, -1 - d.below(4))]), ...own() };
  const beyond = { id: 'y', points: d.flip([end, go(end, d.below(3) ? ahead : (ahead + d.one([1, 3])) % 4, 1 + d.below(4))]), ...own() };
  const routes = d.below(2) ? [n, beyond] : [beyond, n];
  routes.splice(d.below(3) ? 2 : d.below(2), 0, w);
  return freeze({ ...project([], { board: { cols: 25, rows: 25 } }, { turns: d.one(['round', 'sharp']) }), routes });
}
/** Two routes of different width that go on in line have a reducer, or the place is reported. */
function runCramped(d) {
  const faults = [], count = { reducer: 0, room: 0, bare: 0, bareHeight: 0, other: 0 };
  for (let i = 0; i < CRAMPED_PROJECTS; i++) {
    const P = crampedProject(d), w = P.routes.find((r) => r.id === 'w'), tell = (what) => faults.push(`cramped ${i}: ${what}: ${JSON.stringify([P.routes, P.settings.turns])}`);
    try {
      const D = derive(P), bare = !D.parts.some((p) => (p.params.widthUnits ?? 1) === w.width);
      for (const r of P.routes) {
        const cell = w.points.find((p) => r !== w && r.points.some((q) => q.join() === p.join())), away = (route) => sideBetween(cell, route.points.find((p) => p.join() !== cell.join()));
        if (!cell || (away(r) + 2) % 4 !== away(w)) continue; // a corner
        if (D.parts.some((p) => p.from.wider === 'w' && p.from.narrower === r.id)) { count.reducer++; continue; }
        const beside = [cell, ...SIDES.map((s) => [cell[0] + DX[s], cell[1] + DY[s]])], at = D.problems.filter((q) => holdsCell(q.cells, cell));
        if (at.some((q) => q.kind === 'match' && q.what.includes('width') && q.advice?.kind === 'room' && q.advice.route === 'w' && q.routes.includes('w') && q.routes.includes(r.id))) {
          count.room++;
          if (bare) count.bare++;
          if (bare && at.some((q) => q.kind === 'match' && q.what.join() === 'height')) count.bareHeight++;
        } else if (D.problems.some((q) => ['overlap', 'turn', 'bridge'].includes(q.kind) && beside.some((c) => holdsCell(q.cells, c)))) count.other++;
        else tell(`nothing says that ${r.id} and w do not fit at ${cell}`);
      }
    } catch (e) { tell(`${e.name}: ${e.message}`); }
  }
  return { faults: [faults.length, ...faults.slice(0, 4)], count };
}

// ---------------- hostile files ----------------
function hostileFiles() {
  const file = (routes, crossings = []) => JSON.stringify({ ...project([], { board: { cols: 60, rows: 60 }, crossings }, { longest: 1 }), routes });
  const cellsIn = (P) => P.routes.reduce((n, r) => n + cellsAlong(r.points).length, 0);
  /** Reading and deriving on one clock. The best of three runs counts, because other work on the computer can slow one
   *  down; each run reads a new project, so nothing is remembered from the one before. A run in time ends the search. */
  // limit: ms. A second is what the page may take; a file that comes near it on a quiet computer gets twice that here,
  // because this check runs beside other work and has to find a cost that grows out of hand, not a busy moment.
  const timed = (name, text, answer, limit = 1000) => {
    let got;
    check(`routes: ${name}: read and derived within ${limit / 1000} s`, () => {
      need('derive');
      let best = Infinity;
      for (let run = 0; run < 3 && best >= limit; run++) {
        const start = performance.now(), read = readProject(text), D = derive(read.project);
        best = Math.min(best, performance.now() - start);
        got = { read, D };
      }
      return best < limit ? 'in time' : `${Math.round(best)} ms`;
    }, 'in time');
    for (const [prefix, what, look_, expected] of answer) check(`${prefix}: ${name}: ${what}`, () => { if (!got) need('derive'); return look_(got); }, expected);
  };
  const equal = file(times(166, (i) => ({ id: `r${i}`, points: [[0, 30], [59, 30]], width: 6, wallHeight: (100 + i) / 10 })));
  timed('166 wide routes on the same cells', equal, [
    ['routes', 'every part has its own id', ({ read, D }) => [read.clean, D.parts.length, new Set(D.parts.map((p) => p.id)).size], [true, 9960, 9960]],
    ['whole', 'one problem, not one for each pair', ({ D }) => D.problems.slice(0, 3).map((q) => [q.kind, q.cells.length]) /* a wrong rule gives a million */, [['overlap', 360]]],
  ]);
  // one route through every row, so that walking along it to find each crossed cell takes too long
  const rows = times(60, (y) => (y % 2 ? [[59, y], [0, y]] : [[0, y], [59, y]])).flat();
  const columns = times(58, (i) => ({ id: `c${i + 1}`, points: [[i + 1, 0], [i + 1, 59]], width: 6 }));
  const choices = times(1000, (i) => under([1 + (i % 58), 58 - Math.floor(i / 58)], `c${1 + (i % 58)}`, 'z', 'column'));
  timed('1000 choices under one long route', file([{ id: 'z', points: rows, wallHeight: 30 }, ...columns], choices), [
    ['routes', 'read whole', ({ read, D }) => [read.clean, cellsIn(read.project), read.project.crossings.length, D.problems.length < 10000], [true, 7080, 1000, true]],
  ]);
  // as much of everything as fits: a grid, a stack on it, edits of 2000 parts, and large placed parts with every exit and opening
  const line = (id, i, across) => ({ id: `${id}${i}`, points: across ? [[0, 2 * i], [59, 2 * i]] : [[2 * i, 0], [2 * i, 59]], wallHeight: (across ? 10 : 31) + i });
  const stack = times(106, (i) => ({ id: `r${i}`, points: [[0, 30], [59, 30]], width: 6, wallHeight: (100 + i) / 10 }));
  const grid = JSON.parse(file([...times(30, (i) => line('h', i, true)), ...times(30, (i) => line('v', i, false)), ...stack]));
  let full = '';
  check('routes: a grid, a stack, edits and placed parts: made', () => {
    const junctionsFirst = (p) => ('XTL'.includes(p.params.shape) ? 0 : 1), parts = derive(grid).parts.toSorted((a, b) => junctionsFirst(a) - junctionsFirst(b)).slice(0, 2000);
    const edits = parts.map((p, i) => {
      const { exits, opens } = need('places')(p.params), some = (list) => list.slice(0, 26).map((x) => x.place);
      return { part: p.id, exits: some(exits), opens: some(opens), wallThickness: 1.2 + i / 1000, floorThickness: 1.2 + i / 1100 };
    });
    const many = times(300, (i) => {
      const params = { shape: 'Y', yBranches: 'both', widthUnits: 6, armA: 12, armC: 12, transUnits: 12, offsetUnits: 6, wallHeight: (100 + i) / 10 }, q = clampParams(params);
      return placed(`p${i}`, [30, 30], i % 4, { ...params, exitsJ: '1'.repeat(wallJoints(q).length), opensJ: '1'.repeat(wallCells(q).length) });
    });
    full = JSON.stringify({ ...grid, edits, parts: many });
    return [edits.length, many.length];
  }, [2000, 300]);
  timed('a grid, a stack, edits and placed parts', full, [
    ['routes', 'read whole', ({ read }) => [read.clean, read.project.routes.length, read.project.edits.length, read.project.parts.length], [true, 166, 2000, 300]],
  ], 2000);
}

// ---------------- run ----------------
if (!isMainThread) {
  parentPort.postMessage(workerData.map((kind) => [kind, KINDS[kind] ? runKind(kind) : kind === 'joints' ? { ...runJoints(dice(201)), cramped: runCramped(dice(202)) } : runWider(kind)]));
} else {
  const started = performance.now(), lap = (name) => { if (process.argv.includes('--times')) console.log(`${name}: ${Math.round(performance.now() - started)} ms`); };
  workedExamples();
  exactFields();
  twoWidths();
  lap('examples');
  exampleSolids();
  placing();
  placedParts();
  rowsAndEdits();
  projectOnly();
  reducerSolids();
  lap('solids');
  optionsKept();
  lap('options');
  // before the threads start: they would take time from the clock
  hostileFiles();
  lap('hostile');

  // side by side, because building the solids takes most of the time
  const results = {}, groups = [['plain', 'jog'], ['hub', 'desk'], ['lanes', 'under'], ...WIDER_KINDS.map((kind) => [kind]), ['joints']];
  let threadError;
  if (layout.derive) await Promise.all(groups.map((kinds) => new Promise((done) => {
    const w = new Worker(new URL(import.meta.url), { workerData: kinds });
    w.on('message', (list) => Object.assign(results, Object.fromEntries(list)));
    w.on('error', (e) => { threadError = `${e.name}: ${e.message}`; });
    w.on('exit', done);
  })));
  const all = () => { need('derive'); if (threadError) throw new Error(threadError); return Object.keys(KINDS).map((kind) => results[kind]); };
  check('routes: every random project: parts can be built, and the same answer for a copy', () => all().flatMap((r) => r.faults), []);
  check('whole: random projects on solids: lines covered once, openings meet, nothing overlaps', () => all().flatMap((r) => r.solidFaults), []);
  // a layout that complains about everything would leave nothing to look at
  check('whole: enough random projects without problems, and bridges under a part higher than its route', () => {
    const sum = (key) => all().reduce((n, r) => n + r[key], 0), used = sum('used'), higher = sum('higher');
    return used >= 60 && higher >= 10 ? 'enough' : `${used} projects of ${6 * PROJECTS}, ${higher} such bridges`;
  }, 'enough');
  const wider = () => { all(); return WIDER_KINDS.map((kind) => results[kind]); };
  for (const [i, what] of ['lines in pieces', 'rings', 'edits of floors, walls and openings', 'placed parts beside routes'].entries())
    check(`whole: random projects with ${what}, on solids`, () => { const { faults, all: n } = wider()[i]; return n ? [`${n} faults`, ...faults] : faults; }, []);
  check('whole: enough joints in a junction, wide bridges, edits and placed parts among them', () => {
    const few = { used: 40, joints: 20, wide: 15, floors: 40, bridgeFloors: 8, opened: 100, openedOver: 20, overlapping: 10, beside: 10, goesOn: 20 };
    const sum = (key) => wider().reduce((n, r) => n + r.count[key], 0);
    if (process.argv.includes('--times')) console.log(Object.keys(few).map((key) => `${key} ${sum(key)}`).join(', '));
    return Object.keys(few).filter((key) => sum(key) < few[key]).map((key) => `${key}: ${sum(key)}, not ${few[key]}`);
  }, []);
  const joints = () => { all(); return results.joints; };
  check('reducers: random joints of two widths: where the drawn lines leave room there is one, in the band of the wider route, and all solids fit', () => joints().reducerFaults, [0]);
  check('advice: random joints of two widths: without a reducer the missing cells are named, and moving the shared cell by them helps', () => joints().adviceFaults, [0]);
  check('reducers: enough random joints of every kind', () => {
    const { count, kinds } = joints(), few = { sure: 40, one: 20, two: 20, solid: 60, room: 10, moved: 5 };
    const seen = ['end', 'turn', 'T', 'X', 'bridge'].flatMap((kind) => [`wider: ${kind}`, `narrower: ${kind}`]).concat('wider: joint', 'narrower: wide bridge');
    if (process.argv.includes('--times')) console.log(JSON.stringify({ ...count, ...kinds }));
    return [...Object.keys(few).filter((key) => count[key] < few[key]).map((key) => `${key}: ${count[key]}, not ${few[key]}`), ...seen.filter((key) => !(kinds[key] >= 3)).map((key) => `${key}: ${kinds[key] ?? 0}, not 3`)];
  }, []);
  check('advice: random short wide routes between two others: no joint without a reducer is silent', () => joints().cramped.faults, [0]);
  check('advice: enough of these without room, also without a part of the wider route and with two heights', () => {
    const { count } = joints().cramped, few = { reducer: 40, room: 80, bare: 40, bareHeight: 8 };
    if (process.argv.includes('--times')) console.log(JSON.stringify(count));
    return Object.keys(few).filter((key) => count[key] < few[key]).map((key) => `${key}: ${count[key]}, not ${few[key]}`);
  }, []);
  lap('random');

  console.log(fail ? `layout: ${fail} of ${cases} checks failed` : `layout OK: ${cases} checks`);
  process.exit(fail ? 1 : 0);
}
