// Parts on print plates, and the snaps a project needs.
//   1. worked examples of the layout: every place, every part that fits no plate and its reasons;
//   2. random lists: inside the edge, outside the kept corner, the gap apart, no copy lost, nothing left without a
//      reason. The boxes are worked out here from the sizes given and the places returned;
//   3. the number of snaps, written out for some parts and counted on built solids for many.
// Expected values are written out here or taken from the solids, never from the modules under test.
// Names of checks: `layout:` needs web/js/plates.js, `snaps:` needs web/js/snap-count.js.
import { isDeepStrictEqual } from 'node:util';
import Module from '../web/vendor/manifold.js';
import { buildPart, clampParams } from '../web/geometry.js';
import { PRESETS } from './cases.mjs';

// A module or export that is missing fails the checks that need it, and no others.
const load = (path) => import(path).catch((e) => ({ loadError: e.message.split('\n')[0] }));
const plates = await load('../web/js/plates.js'), snapCount = await load('../web/js/snap-count.js');
const need = (module, name) => { if (!module[name]) throw new Error(module.loadError ?? `no export ${name}`); return module[name]; };
/** Nothing given to a function is changed: here a write into it throws. */
const freeze = (v) => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };
const layOut = (...given) => need(plates, 'layOut')(...given.map(freeze));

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
/** Whole numbers below n, always the same ones for a seed. */
const random = (seed) => { let s = seed; return (n) => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n; }; };

// ---------------- layout: examples ----------------
/** 'w × d × h, quantity' */
const piece = (text) => { const [w, d, h, qty] = text.split(/[×,]/).map(Number); return { w, d, h, qty }; };
const plate = (width, depth, height = null, corner = null) => ({ width, depth, height, corner });
const CORNER = [18, 28], P1S = plate(256, 256, 250, CORNER);
/** One text for a plate: 'piece x,y' for each part in order, with a t behind the piece when it is turned. */
const written = ({ plates: all, left }) => ({
  plates: all.map((places) => places.map((p) => `${p.piece}${p.turned ? 't' : ''} ${[p.x, p.y].map((v) => +v.toFixed(3))}`).join('  ')),
  left: left.map((l) => `${l.piece}: ${l.qty} ${l.why.join(' ')}`),
});
/** [what it shows, pieces, plate, gap, the plates, what is left] */
const EXAMPLES = [
  ['an empty list', [], plate(250, 250), 6, [], []],
  ['two rows of one depth each, in the middle', ['26.4 × 224 × 22, 3', '55.2 × 55.2 × 22, 2'], plate(250, 250), 6, ['0 18.2,13  0 50.6,13  0 83,13  1 115.4,13  1 176.6,13'], []],
  ['the kept corner', ['100 × 100 × 22, 2', '250 × 26 × 22, 1'], P1S, 6, ['0 21,62  0 127,62  1 3,168'], []],
  ['fits only turned', ['240 × 20 × 22, 1'], plate(210, 250), 6, ['0t 95,5'], []],
  ['turned because it saves a plate', ['60 × 110 × 9, 4'], plate(250, 210), 6, ['0t 12,42  0t 128,42  0t 12,108  0t 128,108'], []],
  ['the reasons', ['240 × 240 × 10, 1', '26.4 × 336 × 300, 2', '256 × 228 × 250, 1'], P1S, 6, ['2 0,28'], ['0: 1 corner', '1: 2 long tall']],
  // borders
  ['as large as the plate', ['250 × 250 × 5, 1'], plate(250, 250), 6, ['0 0,0'], []],
  ['a hundredth wider than the plate', ['250.01 × 250 × 5, 1'], plate(250, 250), 6, [], ['0: 1 long']],
  ['as high as the printer', ['10 × 10 × 180, 1'], plate(180, 180, 180), 6, ['0 85,85'], []],
  ['a hundredth higher than the printer', ['10 × 10 × 180.01, 1'], plate(180, 180, 180), 6, [], ['0: 1 tall']],
  ['a height that is not known', ['10 × 10 × 9000, 1'], plate(180, 180), 6, ['0 85,85'], []],
  ['a part that only the corner stops, without the corner', ['240 × 240 × 10, 1'], plate(256, 256, 250), 6, ['0 8,8'], []],
  ['just beside the corner', ['238 × 240 × 10, 1'], P1S, 6, ['0 18,8'], []],
  ['a hundredth into the corner', ['238.01 × 240 × 10, 1'], P1S, 6, [], ['0: 1 corner']],
  ['not turned when it saves no plate', ['84 × 50 × 9, 7'], plate(180, 180), 6, ['0 3,9  0 93,9  0 3,65  0 93,65  0 3,121  0 93,121', '0 48,65'], []],
  // lists on which the rule and its neighbours differ: order, rows and plates looked at, ways to turn
  ['earlier rows are filled, the longer side along the width', ['150 × 130 × 9, 3', '90 × 20 × 9, 1', '20 × 160 × 9, 4'], P1S, 6,
    ['0 18,11  2t 0,147  2t 0,173  2t 0,199  2t 0,225  1 166,147', '0 53,63', '0 53,63'], []],
  ['earlier plates are filled, the longer side along the depth', ['150 × 150 × 9, 2', '180 × 140 × 9, 4', '110 × 50 × 9, 1'], plate(200, 180), 6,
    ['1t 2,0  2t 148,0', '1t 30,0', '1t 30,0', '1t 30,0', '0 25,15', '0 25,15'], []],
  ['equal parts in the order of the list, the middle rounded down', ['26.41 × 50 × 9, 1', '26.41 × 50 × 9, 1', '26.41 × 50 × 9, 1'], plate(250, 250), 6,
    ['0 79.38,100  1 111.79,100  2 144.2,100'], []],
];
for (const [what, pieces, on, gap, want, left] of EXAMPLES) check(`layout: ${what}`, () => written(layOut(pieces.map(piece), on, gap)), { plates: want, left });

// ---------------- layout: random lists ----------------
const LISTS = 3000, KINDS = ['edge', 'corner', 'gap', 'copies', 'left', 'empty', 'square', 'middle', 'again'];
/** What is wrong with a layout: { kind: text }. Sizes in whole hundredths, as they are given. */
function faultsOf(pieces, on, gap, result) {
  const faults = {}, c = (mm) => Math.round(mm * 100), W = c(on.width), D = c(on.depth), E = 1e-4; // hundredths
  const inside = (w, d) => w <= W && d <= D, clear = (w, d) => inside(w, d) && (!on.corner || W - w >= c(on.corner[0]) || D - d >= c(on.corner[1]));
  const count = pieces.map(() => 0);
  for (const places of result.plates) {
    if (!places.length) faults.empty = 'a plate without a part';
    const boxes = places.map(({ piece: i, x, y, turned }) => {
      const { w, d } = pieces[i];
      count[i]++;
      if (turned && w === d) faults.square = `piece ${i} is turned`;
      return { i, x0: x * 100, y0: y * 100, x1: x * 100 + c(turned ? d : w), y1: y * 100 + c(turned ? w : d) };
    });
    boxes.forEach((a, k) => {
      if (!(a.x0 >= -E && a.y0 >= -E && a.x1 <= W + E && a.y1 <= D + E)) faults.edge = `piece ${a.i} at ${a.x0 / 100},${a.y0 / 100}`;
      if (on.corner && a.x0 < c(on.corner[0]) - E && a.y0 < c(on.corner[1]) - E) faults.corner = `piece ${a.i} at ${a.x0 / 100},${a.y0 / 100}`;
      for (const b of boxes.slice(0, k)) {
        if (Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1) < c(gap) - E) faults.gap = `pieces ${b.i} and ${a.i} at ${a.x0 / 100},${a.y0 / 100}`;
      }
    });
    if (!on.corner && boxes.length) {
      const low = (k) => Math.min(...boxes.map((b) => b[k])), high = (k) => Math.max(...boxes.map((b) => b[k]));
      const off = [W - low('x0') - high('x1'), D - low('y0') - high('y1')];
      if (off.some((v) => Math.abs(v) > 2)) faults.middle = `${off.map((v) => v / 100)} mm more on one side`;
    }
  }
  const left = pieces.flatMap(({ w, d, h, qty }, i) => {
    const ways = [[c(w), c(d)], [c(d), c(w)]], why = [];
    if (!ways.some((s) => clear(...s))) why.push(ways.some((s) => inside(...s)) ? 'corner' : 'long');
    if (on.height !== null && c(h) > c(on.height)) why.push('tall');
    return why.length ? [{ piece: i, qty, why }] : [];
  });
  if (!isDeepStrictEqual(result.left, left)) faults.left = `${short(result.left)}, expected ${short(left)}`;
  for (const l of result.left) count[l.piece] += l.qty;
  const lost = pieces.findIndex(({ qty }, i) => count[i] !== qty);
  if (lost >= 0) faults.copies = `${count[lost]} of ${pieces[lost].qty} copies of piece ${lost}`;
  return faults;
}
let judged;
/** Every random list is laid out once; the first fault of each kind is kept. */
function judge() {
  const rnd = random(20261224), between = (lo, hi) => lo + rnd(hi - lo + 1), size = (lo, hi) => between(lo * 100, hi * 100) / 100, first = {};
  for (let n = 0; n < LISTS; n++) {
    const pieces = Array.from({ length: between(1, 12) }, () => {
      const w = size(5, 255), d = rnd(6) ? size(5, 255) : w;
      return { w, d, h: size(5, 110), qty: rnd(8) ? between(1, 9) : between(10, 50) };
    });
    if (!rnd(4)) pieces.push({ ...pieces[0] }); // two items of one size
    const on = plate(between(100, 400), between(100, 400), rnd(2) ? 100 : null, rnd(2) ? [...CORNER] : null), gap = between(1, 30);
    const result = layOut(pieces, on, gap), faults = faultsOf(pieces, on, gap, result);
    if (!isDeepStrictEqual(layOut(structuredClone(pieces), structuredClone(on), gap), result)) faults.again = 'another result the second time';
    for (const [kind, text] of Object.entries(faults)) first[kind] ??= `list ${n}: ${text}; ${JSON.stringify({ on, gap, pieces })}`;
  }
  return first;
}
for (const kind of KINDS) check(`layout: random lists, ${kind}`, () => (judged ??= judge())[kind] ?? 'no fault', 'no fault');

// ---------------- snaps: examples ----------------
const snapsOf = (params) => need(snapCount, 'snapsOf')(freeze(params));
const channels = (n) => ({ accessories: 0, channels: n }), accessories = (n) => ({ accessories: n, channels: 0 });
for (const [what, params, want] of [
  ['4 long', { lengthUnits: 4 }, channels(4)],
  ['4 long, 2 wide', { lengthUnits: 4, widthUnits: 2 }, channels(8)],
  ['2 long, 3 wide, closed at the end', { widthUnits: 3, capEnd: true }, channels(5)],
  ['3 long, middle cell open on the left', { lengthUnits: 3, opensL: '010' }, channels(3)],
  ['3 long, middle cell open on both sides', { lengthUnits: 3, opensL: '010', opensR: '010' }, channels(2)],
  ['2 long with an open corner', { cornerEnd: 'left' }, channels(1)],
  ['round curve', { shape: 'L' }, channels(2)],
  ['sharp corner', { shape: 'L', radius: 0 }, channels(3)],
  ['T', { shape: 'T' }, channels(4)],
  ['X', { shape: 'X' }, channels(4)],
  ['S', { shape: 'S' }, channels(2)],
  ['bridge', { shape: 'bridge' }, channels(2)],
  ['half bridge', { shape: 'bridge', bridgeHalf: true }, channels(1)],
  ['hub', { shape: 'hub' }, channels(1)],
  ['a reducer 2 to 1, 1 long', { shape: 'reducer', widthUnits: 2, lengthUnits: 1 }, channels(1)],
  ['a reducer 2 to 1, 2 long', { shape: 'reducer', widthUnits: 2 }, channels(3)],
  ['a reducer 3 to 1 in the middle', { shape: 'reducer', widthUnits: 3, narrowPlace: 1 }, channels(2)],
  ['a reducer 5 to 1 on the right, 1 long', { shape: 'reducer', widthUnits: 5, narrowPlace: 4, lengthUnits: 1 }, channels(1)],
  ['a reducer without latches', { shape: 'reducer', widthUnits: 3, latches: false }, channels(0)],
  ['without latches', { lengthUnits: 4, latches: false }, channels(0)],
  ['hook 2 wide with 2 snaps', { shape: 'hook', hookCells: 2, hookMount: 2 }, accessories(2)],
  ['winder 3 wide', { shape: 'winder' }, accessories(3)],
  ['holder 2 deep with rails 102', { shape: 'holder', holderDepth: 2, holderSlots: '102' }, accessories(3)],
]) check(`snaps: ${what}`, () => snapsOf(params), want);

const rows = (...list) => ({ rows: list.map(([number, params]) => ({ params, number })) });
check('snaps: a project with 3 straights and 2 hooks', () => need(snapCount, 'snapsNeeded')(freeze(rows([3, { lengthUnits: 4 }], [2, { shape: 'hook', hookCells: 2, hookMount: 2 }]))), { accessories: 4, channels: 12 });
check('snaps: a project without parts', () => need(snapCount, 'snapsNeeded')(rows()), { accessories: 0, channels: 0 });

// ---------------- snaps: the latches of built solids ----------------
const wasm = await Module();
wasm.setup();
const ACCESSORIES = ['hook', 'holder', 'winder'];
/** Cells that have a latch: a slice above the walls holds nothing but latches, and each lies over one cell. */
function latchCells(params) {
  const q = clampParams(params), { mesh } = buildPart(wasm, params), top = Math.max(q.H0, q.H1), bin = [], keep = (o) => { bin.push(o); return o; };
  const m = new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(mesh.vertProperties), triVerts: new Uint32Array(mesh.triVerts) });
  m.merge();
  try {
    const slice = keep(keep(new wasm.Manifold(m)).intersect(keep(keep(wasm.Manifold.cube([4000, 4000, 1.5], true)).translate([0, 0, top + 1.25]))));
    // x = 0 is the middle of the first arm or of the wider one opposite; y = 0 is its start, for a hub the middle
    const across = ['T', 'X'].includes(q.shape) ? Math.max(q.widthUnits, q.widthC) : q.widthUnits, start = q.shape === 'hub' ? q.widthUnits / 2 : 0;
    return new Set((slice.isEmpty() ? [] : slice.decompose()).map((latch) => {
      const { min, max } = keep(latch).boundingBox();
      return [across / 2, start].map((shift, k) => Math.floor((min[k] + max[k]) / 2 / q.pitch + shift)).join();
    })).size;
  } finally { bin.forEach((o) => o.delete()); }
}
/** The first parts whose number is not the one of the solid. */
const wrongCounts = (list) => list.flatMap((params) => {
  const { channels: said } = snapsOf(params), there = latchCells(params);
  return said === there ? [] : [{ said, there, params }];
}).slice(0, 3);
check('snaps: every channel preset as built', () => wrongCounts(Object.values(PRESETS).filter((p) => !ACCESSORIES.includes(p.shape))), []);
// every pair of widths and every place: 1 and 3 cells long, or 2 and 3 when both walls move. The number of the rule must also be the one of the solid
check('snaps: a reducer of every kind as built', () => {
  const wrong = [];
  for (let wide = 2; wide <= 6; wide++) for (let narrow = 1; narrow < wide; narrow++) for (let place = 0; place <= wide - narrow; place++) {
    const still = place === 0 || place === wide - narrow ? 1 : 0; // walls that do not move
    for (const length of [2 - still, 3]) {
      const params = { shape: 'reducer', widthUnits: wide, narrowUnits: narrow, narrowPlace: place, lengthUnits: length }, want = 2 * (length - 1) + still;
      const { channels: said } = snapsOf(params), there = latchCells(params);
      if (said !== want || there !== want) wrong.push({ said, there, want, params });
    }
  }
  return wrong.slice(0, 3);
}, []);
// The shapes that routes are made of, in whole cells. A Y, an S and a free length are placed by hand, and may differ by a little.
check('snaps: random parts as built', () => {
  const rnd = random(4711), between = (lo, hi) => lo + rnd(hi - lo + 1), bits = (of) => Array.from({ length: 40 }, () => +!rnd(of)).join('');
  return wrongCounts(Array.from({ length: 180 }, (_, i) => ({
    shape: ['straight', 'L', 'T', 'X', 'bridge', 'hub'][i % 6], widthUnits: between(1, 4), lengthUnits: between(1, 6), radius: between(0, 2),
    armA: between(0, 3), armB: between(0, 3), armC: between(0, 3), armD: between(0, 3),
    widthB: rnd(2) && between(1, 4), widthC: rnd(2) && between(1, 4), widthD: rnd(2) && between(1, 4),
    shiftA: between(-3, 3), shiftB: between(-3, 3), shiftC: between(-3, 3), shiftD: between(-3, 3),
    capStart: !rnd(3), capEnd: !rnd(3), cornerEnd: ['none', 'none', 'left', 'right'][rnd(4)], wallThickness: between(12, 40) / 10,
    exitsL: bits(5), exitsR: bits(5), exitsJ: bits(5), opensL: rnd(2) ? bits(3) : '', opensR: rnd(2) ? bits(3) : '', opensJ: rnd(2) ? bits(3) : '',
    bridgeCross: between(1, 4), bridgeHalf: !rnd(2),
  })));
}, []);

console.log(fail ? `plates: ${fail} of ${cases} checks failed` : `plates OK: ${cases} checks`);
process.exit(fail ? 1 : 0);
