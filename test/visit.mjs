// A part of a project in the editor: the digits of its exits and openings become places in the project, and what the
// project sets is refused.
// Each hole is looked for in the solid that the changed project builds, on the board. It has to be where this file
// says, or where the solid that the editor shows has it. The way back through the module would agree with itself when
// both ways are wrong.
import { isDeepStrictEqual } from 'node:util';
import Module from '../web/vendor/manifold.js';
import { DEFAULTS, buildPart, clampParams } from '../web/geometry.js';
import { derive, prune } from '../web/js/layout.js';

// A module or export that is missing fails the checks that need it, and no others.
const module = await import('../web/js/visit.js').catch((e) => ({ loadError: e.message.split('\n')[0] }));
const need = (name) => { if (!module[name]) throw new Error(module.loadError ?? `no export ${name}`); return module[name]; };
/** Projects are never changed in place: here a write into one throws. */
const freeze = (v) => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };

let fail = 0, cases = 0;
const check = (name, got, want) => {
  cases++;
  let r;
  try { r = got(); } catch (e) { r = `${e?.name}: ${e?.message}`; }
  if (isDeepStrictEqual(r, want)) return;
  fail++;
  console.log(`FAIL ${name}: got ${JSON.stringify(r)}, expected ${JSON.stringify(want)}`);
};

// ---------------- projects ----------------
const project = (routes, more = {}, settings = {}) => freeze({
  name: 'Desk', board: { cols: 12, rows: 9 },
  settings: { width: 1, wallHeight: 18.6, wallThickness: 2, floorThickness: 2, turns: 'round', longest: 8, ...settings },
  routes: routes.map(([points, own], i) => ({ id: 'abcdef'[i], points, ...own })), crossings: [], parts: [], edits: [], ...more,
});
const closeStart = { closeStart: true }, closeEnd = { closeEnd: true };
// one row: down the plan, the reverse of that, and along a row of the plan
const ROW = project([[[[1, 1], [1, 3]], closeStart], [[[3, 1], [3, 3]], closeEnd], [[[5, 1], [7, 1]], closeStart]]);
const [DOWN, REVERSE, ALONG] = ['straight@1,1,0:1,3,none', 'straight@3,1,0:1,3,none', 'straight@5,1,3:1,3,none'];
const TURN = project([[[[1, 1], [1, 5], [6, 5]]]]), CORNER = 'L@1,4,0:1,1,1,1';
const joined = (points, settings) => project([[[[1, 4], [10, 4]]], [points]], {}, settings);
const T = joined([[6, 4], [6, 8]]), X = joined([[6, 1], [6, 8]], { wallThickness: 3.5 });
const OVER = 'straight@5,1,0:1,7,none', BRIDGE = 'bridge@4,4,3:1,1';
const bridged = (edits = [], height = 18.6) => project([[[[1, 4], [10, 4]]], [[[5, 1], [5, 7]], { wallHeight: height }]],
  { crossings: [{ cell: [5, 4], under: 'a', over: 'b', along: 'row' }], edits });
// two widths in line, and the same reducer the other way round: drawn from narrow to wide, and from wide to narrow
const SHARED = [4, 4], NARROW = [[[1, 4], SHARED]], WIDE = [[SHARED, [8, 4]], { width: 2 }];
const REDUCER = 'reducer@4,4,1:2,1,0,1', TURNED = 'reducer@4,7,3:2,1,0,1';
const reduced = (...routes) => project(routes, { edits: [{ part: REDUCER, wallThickness: 3, latches: false }] });
const JOINED = project([NARROW, WIDE, [[[1, 7], [4, 7]], { width: 2, extra: 'left' }], [[[4, 7], [8, 7]]]]);
const placed = (...parts) => project([], { parts: parts.map(([cell, turn, params], i) => ({ id: `p${i + 1}`, cell, turn, params })) });
const S = { shape: 'S', widthUnits: 2, armA: 2, offsetDir: 'right', pathStyle: 'straight' }, RAMP = { shape: 'ramp', lengthUnits: 3 };

// ---------------- a visit ----------------
const partOf = (P, id) => { const p = derive(P).parts.find((x) => x.id === id); if (!p) throw new Error(`no part ${id}`); return p; };
const rowOf = (P, id) => derive(P).rows.find((r) => r.parts.includes(id)).parts;
/** The editor with these parts: every change goes into the project that the one before left. */
function visit(P, ids) {
  const opened = need('openVisit')(P, derive(P), ids);
  const v = {
    project: P, shut: null,
    get view() { return need('visitView')(opened, v.project, derive(v.project)); },
    get shown() { return clampParams(v.view.params); },
    change(patch) {
      const { project: next, shut } = need('visitChange')(opened, v.project, patch);
      v.project = freeze(next);
      v.shut = shut;
      return v;
    },
    /** One press on a switch. The plan of a straight gives the digits of both walls. */
    press(key, index) { return v.change(pressed(v.shown, key, index)); },
  };
  return v;
}
function pressed(q, key, index) {
  if (index >= q[key].length) throw new Error(`${key} has no digit ${index}`);
  const digits = [...q[key]];
  digits[index] = digits[index] === '1' ? '0' : '1';
  const other = { L: 'R', R: 'L' }[key.at(-1)], beside = key.slice(0, -1) + other;
  return { [key]: digits.join(''), ...(other && { [beside]: q[beside] }) };
}
const editsOf = (P) => Object.fromEntries(P.edits.map(({ part, ...edit }) => [part, {
  ...edit, ...Object.fromEntries(['exits', 'opens'].filter((k) => k in edit).map((k) => [k, edit[k].map(String).sort()])),
}]));

// ---------------- holes in solids ----------------
const CELL = 28, wasm = await Module();
wasm.setup();
const { Manifold } = wasm, solids = new Map(), PROBE = Manifold.cube([10, 10, 200], true); // around a point on a cell line, as high as any part
function solid(params) {
  const key = JSON.stringify(clampParams(params));
  if (!solids.has(key)) {
    const mesh = new wasm.Mesh(buildPart(wasm, params).mesh);
    mesh.merge();
    solids.set(key, new Manifold(mesh));
  }
  return solids.get(key);
}
const without = (params) => ({ ...params, exitsL: '', exitsR: '', exitsJ: '', opensL: '', opensR: '', opensJ: '' });
/** Where the walls of a part are cut, in half cells from the upper left corner of the board: 'exit 2,4' at the joint of
 *  two cells, 'open 2,3' in the middle of a cell. An exit right beside an open cell of its wall is not told apart.
 *  Own Y runs down the plan; a quarter turn takes x, y to -y, x. */
function holes(params, { cell, turn }) {
  const q = clampParams(params), across = q.shape === 'T' || q.shape === 'X' ? Math.max(q.widthUnits, q.widthC || q.widthUnits) : q.widthUnits;
  const cut = solid(without(params)).subtract(solid(params)).translate([((across - 1) * CELL) / 2, -CELL / 2, 0])
    .rotate([0, 0, 90 * turn]).translate([(cell[0] + 0.5) * CELL, (cell[1] + 0.5) * CELL, 0]);
  if (cut.isEmpty()) return [];
  const { min, max } = cut.boundingBox(), [x0, y0] = min.map((v) => Math.round((2 * v) / CELL)), [x1, y1] = max.map((v) => Math.round((2 * v) / CELL));
  const open = new Set(), exits = [], isCut = (x, y) => cut.intersect(PROBE.translate([(x * CELL) / 2, (y * CELL) / 2, 0])).volume() > 5; // mm³
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if ((x + y) % 2 && isCut(x, y)) open.add(`${x},${y}`);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const beside = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some((at) => open.has(at.join()));
    if (x % 2 === 0 && y % 2 === 0 && !beside && isCut(x, y)) exits.push(`exit ${x},${y}`);
  }
  return [...exits, ...[...open].map((at) => `open ${at}`)].sort();
}
/** The holes of a part as the project builds it. */
const built = (P, id) => { const part = partOf(P, id); return holes(part.params, part); };

// ---------------- holes at written places ----------------
check('one exit in a row: each part has it at its own place, also the reverse and the part along a row', () => {
  const v = visit(ROW, rowOf(ROW, DOWN)).press('exitsL', 0);
  return [[DOWN, REVERSE, ALONG].map((id) => built(v.project, id)), editsOf(v.project), rowOf(v.project, DOWN).length];
}, [[['exit 2,4'], ['exit 8,6'], ['exit 12,4']], { [DOWN]: { exits: ['-1,2,3'] }, [REVERSE]: { exits: ['1,4,1'] }, [ALONG]: { exits: ['-1,2,3'] } }, 3]);
check('one opening in a row: each part has it at its own place', () => {
  const v = visit(ROW, rowOf(ROW, DOWN)).press('opensR', 0);
  return [DOWN, REVERSE, ALONG].map((id) => built(v.project, id));
}, [['open 4,3'], ['open 6,7'], ['open 11,2']]);
check('one place of a row, the reverse one: seen in its own form, and no other part changes', () => {
  const v = visit(ROW, [REVERSE]).press('exitsL', 0);
  return [DOWN, REVERSE, ALONG].map((id) => built(v.project, id));
}, [[], ['exit 6,4'], []]);
check('ids that do not belong together: only the parts equal to the first one and its reverse are visited and change', () => {
  const P = project([...ROW.routes.slice(0, 2).map(({ points, id, ...own }) => [points, own]), [[[5, 1], [5, 3]], { ...closeStart, wallHeight: 40 }], [[[7, 1], [7, 4]], closeStart]]);
  const ids = [DOWN, 'straight@5,1,0:1,3,none', REVERSE, 'straight@7,1,0:1,4,none'].map((id) => partOf(P, id).id);
  return [need('openVisit')(P, derive(P), ids).ids, editsOf(visit(P, ids).press('exitsL', 0).project)];
}, [[DOWN, REVERSE], { [DOWN]: { exits: ['-1,2,3'] }, [REVERSE]: { exits: ['1,4,1'] } }]);
check('parts that are each other\'s reverse only by their exits: one more, then the first one away', () => {
  const P = project([[[[1, 1], [1, 3]]], [[[3, 1], [3, 3]]]], { edits: [{ part: DOWN, exits: [[-1, 2, 3]] }, { part: REVERSE, exits: [[1, 4, 1]] }] });
  const v = visit(P, rowOf(P, DOWN)), seen = () => [DOWN, REVERSE].map((id) => built(v.project, id));
  return [v.press('exitsL', 1) && seen(), v.press('exitsL', 0) && seen()];
}, [[['exit 2,4', 'exit 2,6'], ['exit 8,4', 'exit 8,6']], [['exit 2,6'], ['exit 8,4']]]);
check('a turn: an exit in the outer wall of its second arm, an opening in the first', () => {
  const v = visit(TURN, [CORNER]).press('exitsJ', 1).press('opensL', 0);
  return [built(v.project, CORNER), editsOf(v.project)];
}, [['exit 4,12', 'open 2,9'], { [CORNER]: { exits: ['1,4,2'], opens: ['-1,1,3'] } }]);

// ---------------- every switch ----------------
/** Each switch alone: the part of the project has the holes of the solid that the editor shows, where the part lies.
 *  Pressed again, the project is the old one. Gives the faults, and how many switches there were. */
function everySwitch(P, ids) {
  const faults = [], first = partOf(P, ids[0]);
  let number = 0;
  for (const key of ['exitsL', 'exitsR', 'exitsJ', 'opensL', 'opensR', 'opensJ']) for (let i = 0; i < clampParams(first.params)[key].length; i++) {
    const v = visit(P, ids), patch = pressed(v.shown, key, i), pictured = { ...v.shown, ...patch };
    number++;
    v.press(key, i);
    for (const id of ids) {
      const part = partOf(P, id), { cell, turn } = part, { capStart, lengthUnits } = clampParams(part.params);
      // the reverse is the solid of the editor from its other end
      const lies = capStart === v.shown.capStart ? part : { cell: turn ? [cell[0] + lengthUnits - 1, cell[1]] : [cell[0], cell[1] + lengthUnits - 1], turn: (turn + 2) % 4 };
      const got = built(v.project, id), want = holes(pictured, lies);
      if (want.length !== 1 || !isDeepStrictEqual(got, want)) faults.push(`${key} ${i} of ${id}: ${got.join(' ') || 'none'}, not ${want.join(' ')}`);
    }
    if (!isDeepStrictEqual(v.press(key, i).project, P)) faults.push(`${key} ${i}: pressed again, the project is another one`);
  }
  return [faults, number];
}
const joint = (P) => derive(P).parts.find((p) => p.params.shape === 'T' || p.params.shape === 'X').id;
for (const [name, P, ids, number] of [
  ['a straight, its reverse and one along a row', ROW, [DOWN, REVERSE, ALONG], 10],
  ['a straight 2 wide', project([[[[3, 1], [3, 3]], { width: 2 }]]), ['straight@2,1,0:2,3,none'], 10],
  ['a turn', TURN, [CORNER], 6], ['a T', T, [joint(T)], 9], ['an X', X, [joint(X)], 16],
  ['a placed ramp', placed([[6, 3], 1, RAMP]), ['p1'], 4], ['two placed S', placed([[2, 2], 0, S], [[8, 5], 3, S]), ['p1', 'p2'], 8],
]) check(`every switch of ${name}: faults, number of switches`, () => everySwitch(P, ids), [[], number]);

// ---------------- what else changes, and what does not ----------------
check('other walls have other exits: each exit stays where it was made', () => {
  const v = visit(TURN, [CORNER]).press('exitsJ', 1), seen = () => [v.shown.exitsJ, built(v.project, CORNER)];
  return [seen(), v.change({ wallThickness: 5 }) && seen(), v.press('exitsJ', 3) && seen(), v.change({ wallThickness: 2 }) && seen(),
    v.press('exitsJ', 0) && seen(), v.change({ wallThickness: 5 }) && seen()];
}, [['01', ['exit 4,12']], ['0010', ['exit 4,12']], ['0011', ['exit 4,10', 'exit 4,12']], ['01', ['exit 4,12']],
  ['11', ['exit 2,10', 'exit 4,12']], ['1011', ['exit 2,10', 'exit 4,10', 'exit 4,12']]]);
check('exits and walls in one change: the digits are those of the part as it was shown', () => {
  const v = visit(TURN, [CORNER]).change({ wallThickness: 5, exitsJ: '01' });
  return [v.shown.exitsJ, built(v.project, CORNER)];
}, ['0010', ['exit 4,12']]);
// a placed part stores digits, not places: thicker walls offer more, so the same digit is another place
for (const [name, turn, params, [exit, open], [kept, opened, other]] of [
  ['S', 0, { shape: 'S' }, [1, 1], ['exit 8,14', 'open 12,11', 'exit 10,12']],
  ['Y', 1, { shape: 'Y', pathStyle: 'straight' }, [2, 2], ['exit 8,8', 'open 9,12', 'exit 8,10']],
]) {
  const P = placed([[5, 5], turn, params]);
  check(`a placed ${name} with other walls: its holes stay, and one that is not offered any more goes for good`, () => {
    const v = visit(P, ['p1']).press('exitsJ', exit).press('opensJ', open), seen = () => built(v.project, 'p1');
    return [seen(), v.change({ wallThickness: 5 }) && seen(), v.press('exitsJ', 0) && seen(), v.change({ wallThickness: 2 }) && seen(), v.change({ wallThickness: 5 }) && seen()];
  }, [[kept, opened], [kept, opened], [kept, other, opened].sort(), [kept, opened], [kept, opened]]);
  check(`a placed ${name}, an exit and the walls in one change: the digits are those of the part as it was shown`, () => {
    const v = visit(P, ['p1']);
    return built(v.change({ wallThickness: 5, ...pressed(v.shown, 'exitsJ', exit) }).project, 'p1');
  }, [kept]);
}
check('a stored place that the part does not offer stays, in the part that has it', () => {
  const P = project([[[[1, 1], [1, 3]]], [[[3, 1], [3, 3]]]], { edits: [{ part: REVERSE, exits: [[5, 9, 1]] }] });
  return editsOf(visit(P, rowOf(P, DOWN)).press('exitsL', 0).project);
}, { [DOWN]: { exits: ['-1,2,3'] }, [REVERSE]: { exits: ['-1,2,3', '5,9,1'] } });
check('openings leave the exits alone, and "all" and "none" are taken as the buttons give them', () => {
  const v = visit(ROW, [DOWN]).change({ exitsL: '*', exitsR: '' }).change({ opensL: '', opensR: '*' });
  return [built(v.project, DOWN), v.change({ exitsL: '', exitsR: '' }) && built(v.project, DOWN)];
}, [['exit 2,4', 'exit 2,6', 'open 4,3', 'open 4,5', 'open 4,7'], ['open 4,3', 'open 4,5', 'open 4,7']]);
check('there and back leaves no edit', () => [
  [ROW, rowOf(ROW, DOWN)], [TURN, [CORNER]], [T, [joint(T)]], [X, [joint(X)]], [bridged([], 40), [BRIDGE]], [placed([[2, 2], 0, S]), ['p1']],
].map(([P, ids]) => {
  const v = visit(P, ids), { wallThickness, floorThickness, latches, exitsL, exitsR, exitsJ, opensL, opensR, opensJ } = v.shown;
  const same = [v.change({ wallThickness, floorThickness, latches, exitsL, exitsR, exitsJ, opensL, opensR, opensJ }).project];
  same.push(v.change({ latches: false }).change({ wallThickness: 4 }).change({ latches: true }).change({ wallThickness }).project);
  return same.every((next) => isDeepStrictEqual(next, P));
}), Array(6).fill(true));
check('thickness and latches reach every part of the row', () => {
  const v = visit(ROW, rowOf(ROW, DOWN)).change({ wallThickness: 3 }).change({ latches: false });
  return [editsOf(v.project), rowOf(v.project, DOWN).length];
}, [Object.fromEntries([DOWN, REVERSE, ALONG].map((id) => [id, { wallThickness: 3, latches: false }])), 3]);
check('a thicker floor that lifts a low wall is no change of the wall height', () => {
  const P = project([[[[1, 1], [1, 3]]]], {}, { wallHeight: 7 }), v = visit(P, [DOWN]).change({ floorThickness: 5 });
  return [editsOf(v.project), v.shown.wallHeight];
}, [{ [DOWN]: { floorThickness: 5 } }, 10]);

// ---------------- over a bridge ----------------
check('an opening over a bridge stays shut and is not stored', () => ['opensL', 'opensR'].map((key) => {
  const P = bridged(), v = visit(P, [OVER]).press(key, 3);
  return [v.shut, isDeepStrictEqual(v.project, P), built(v.project, OVER), v.press(key, 4).shut, built(v.project, OVER)];
}), [[true, true, [], false, ['open 10,11']], [true, true, [], false, ['open 12,11']]]);
check('"all" opens the cells beside the bridge and stores none over it', () => {
  const v = visit(bridged(), [OVER]).change({ opensL: '*', opensR: '*' });
  return [v.shut, built(v.project, OVER), editsOf(v.project)[OVER].opens.filter((place) => place.split(',')[1] === '7')];
}, [true, [10, 12].flatMap((x) => [3, 5, 7, 11, 13, 15].map((y) => `open ${x},${y}`)).sort(), []]);
check('a stored opening over a bridge stays stored', () => {
  const v = visit(bridged([{ part: OVER, opens: [[1, 7, 1]] }]), [OVER]).press('opensR', 4);
  return [v.shut, editsOf(v.project)];
}, [false, { [OVER]: { opens: ['1,7,1', '1,9,1'] } }]);
check('a bridge under the reverse keeps the opening of the whole row shut, seen from the first part', () => {
  const P = project([[[[1, 1], [1, 7]], closeStart], [[[5, 1], [5, 7]], closeEnd], [[[3, 3], [9, 3]]]],
    { crossings: [{ cell: [5, 3], under: 'c', over: 'b', along: 'row' }] });
  const first = 'straight@1,1,0:1,7,none', v = visit(P, rowOf(P, first)), off = [...v.view.shut];
  v.press('opensL', 4);
  return [off.length, off.every((focus) => focus.endsWith('4')), v.shut, isDeepStrictEqual(v.project, P),
    v.press('opensL', 2).shut, built(v.project, first), built(v.project, OVER)];
}, [2, true, true, true, false, ['open 2,7'], ['open 12,11']]);
check('the floor of a bridge: what counts is shown, what was asked for is stored, also after another change', () => {
  const v = visit(bridged([], 40), [BRIDGE]), before = v.view.floorLimit;
  v.change({ floorThickness: 5 }).change({ latches: false });
  return [before, v.view.floorLimit, v.shown.floorThickness, v.view.passage, editsOf(v.project)];
}, [null, 3.06, 3.06, 5, { [BRIDGE]: { floorThickness: 5, latches: false } }]);

// ---------------- what the project sets ----------------
const ROUTE_KEYS = ['wallThickness', 'floorThickness', 'latches', 'exitsL', 'exitsR', 'exitsJ', 'opensL', 'opensR', 'opensJ'];
/** Another value of a parameter that the limits allow, or null. */
function another(q, key) {
  const v = q[key], tries = typeof v === 'boolean' ? [!v] : typeof v === 'number' ? [v + 1, v - 1, v + 2]
    : ['L', 'left', 'right', 'round', 'sharp', 'mm', 'units', 'mult', 'end', 'none', 'both', '1', '2', '11'];
  return tries.find((x) => x !== v && clampParams({ ...q, [key]: x })[key] === x) ?? null;
}
const LOCKED = Object.keys(DEFAULTS).filter((key) => !ROUTE_KEYS.includes(key));
/** The keys that the project sets and that change it all the same, alone or beside a change that is allowed. */
const passed = (P, id) => {
  const { shown } = visit(P, [id]), wrong = [];
  let tried = 0;
  for (const key of LOCKED) {
    const value = another(shown, key);
    if (value === null) continue;
    tried++;
    for (const patch of [{ [key]: value }, { [key]: value, wallThickness: 4 }]) if (!isDeepStrictEqual(visit(P, [id]).change(patch).project, P)) wrong.push(`${id} ${JSON.stringify(patch)}`);
  }
  return tried < 20 ? [`only ${tried} keys tried`] : wrong;
};
check('a part of a route: no other key changes the project, alone or beside a change that is allowed',
  () => [[ROW, DOWN], [TURN, CORNER], [T, joint(T)], [bridged(), BRIDGE]].flatMap(([P, id]) => passed(P, id)), []);
check('a key of the project with the value it has does not stop the change beside it', () => {
  const v = visit(ROW, [DOWN]), { shape, lengthUnits, capStart } = v.shown;
  return editsOf(v.change({ shape, lengthUnits, capStart, wallThickness: 4 }).project);
}, { [DOWN]: { wallThickness: 4 } });
check('a placed part takes other values, but no other shape', () => {
  const P = placed([[2, 2], 1, S]), v = visit(P, ['p1']);
  const refused = [{ shape: 'Y' }, { shape: 'ramp', wallThickness: 4 }].map((patch) => isDeepStrictEqual(visit(P, ['p1']).change(patch).project, P));
  return [refused, v.change({ offsetDir: 'left', wallHeight: 30 }).project.parts, v.project.edits];
}, [[true, true], [{ id: 'p1', cell: [2, 2], turn: 1, params: { shape: 'S', widthUnits: 2, armA: 2, pathStyle: 'straight', wallHeight: 30 } }], []]);
check('what the editor holds fixed', () => {
  const fixed = (P, id, keys) => { const { view } = visit(P, [id]); return keys.filter((key) => view.fixed(key)); };
  return [fixed(ROW, DOWN, LOCKED).length === LOCKED.length, fixed(ROW, DOWN, ROUTE_KEYS.slice(0, 5)),
    fixed(placed([[2, 2], 0, S]), 'p1', ['shape', 'widthUnits', 'wallHeight', 'offsetDir', 'latches', 'exitsJ'])];
}, [true, [], ['shape']]);

// ---------------- a reducer ----------------
check('a reducer: floor, walls and latches reach the part, and the one of its row that runs the other way', () => {
  const change = { floorThickness: 3, wallThickness: 4, latches: false }, v = visit(JOINED, rowOf(JOINED, REDUCER)).change({ floorThickness: 3 }).change({ wallThickness: 4, latches: false });
  const seen = [REDUCER, TURNED].map((id) => { const q = partOf(v.project, id).params; return Object.fromEntries(Object.keys(change).map((key) => [key, q[key]])); });
  return [editsOf(v.project), seen, rowOf(v.project, REDUCER)];
}, [Object.fromEntries([REDUCER, TURNED].map((id) => [id, { floorThickness: 3, wallThickness: 4, latches: false }])), Array(2).fill({ floorThickness: 3, wallThickness: 4, latches: false }), [REDUCER, TURNED]]);
check('a reducer: no other key changes the project, and each is shown as fixed', () => {
  const { view } = visit(JOINED, [REDUCER]);
  return [passed(JOINED, REDUCER), LOCKED.filter((key) => !view.fixed(key)), ['floorThickness', 'wallThickness', 'latches'].filter((key) => view.fixed(key))];
}, [[], [], []]);
check('a reducer: digits for exits and openings, which it does not offer, leave no edit', () => ROUTE_KEYS.slice(3)
  .filter((key) => ['1', '11', '*'].some((digits) => !isDeepStrictEqual(visit(JOINED, [REDUCER]).change({ [key]: digits }).project, JOINED))), []);
const EDITED = () => { const P = reduced(NARROW, WIDE); partOf(P, REDUCER); return P; }; // the part has to be there before
check('a reducer: its edit stays while the same reducer is in the same place', () => [
  ['another route', reduced(NARROW, WIDE, [[[1, 8], [9, 8]]])],
  ['other heights', reduced([NARROW[0], { wallHeight: 25 }], [WIDE[0], { width: 2, wallHeight: 30 }])],
  ['a longer narrow route', reduced([[[0, 4], SHARED]], WIDE)],
].map(([what, P]) => { const { project: next, dropped } = prune(P, EDITED()); return [what, next === P, dropped, partOf(next, REDUCER).params.wallThickness]; }),
['another route', 'other heights', 'a longer narrow route'].map((what) => [what, true, [], 3]));
check('a reducer: its edit goes, and is named, when another reducer is there', () => [
  ['the shared cell', reduced([[[1, 4], [5, 4]]], [[[5, 4], [8, 4]], { width: 2 }])],
  ['a width', reduced(NARROW, [WIDE[0], { width: 3 }])],
  ['the extra cell', reduced(NARROW, [WIDE[0], { width: 2, extra: 'left' }])],
].map(([what, P]) => {
  const { project: next, dropped } = prune(P, EDITED()), others = derive(next).parts.filter((p) => p.params.shape === 'reducer');
  return [what, next.edits, dropped, others.map((p) => [p.id, p.params.wallThickness, p.params.latches])];
}), [['the shared cell', 'reducer@5,4,1:2,1,0,1'], ['a width', 'reducer@5,3,1:3,1,1,2'], ['the extra cell', 'reducer@4,3,1:2,1,1,1']]
  .map(([what, id]) => [what, [], [REDUCER], [[id, undefined, undefined]]]));

console.log(fail ? `visit: ${fail} of ${cases} checks failed` : `visit OK: ${cases} checks`);
process.exit(fail ? 1 : 0);
