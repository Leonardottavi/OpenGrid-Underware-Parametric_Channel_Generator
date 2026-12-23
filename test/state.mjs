// Start-up checks of web/js/state.js: a damaged link or a damaged stored list must not stop the page,
// and must not cost the user the values and entries that are still good. A link must not stop it through
// the grid values either (clampParams in web/geometry/params.js).
import { execFile } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { clampParams } from '../web/geometry.js';

let fail = 0, cases = 0;
/** Run one case: an exception is a failure of that case, not of the script. */
const check = (name, got, want) => {
  cases++;
  let r;
  try { r = got(); } catch (e) { r = `${e.name}: ${e.message}`; }
  if (!isDeepStrictEqual(r, want)) { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(r)}, expected ${JSON.stringify(want)}`); }
};

// state.js reads localStorage while it loads: give it a store, and load a fresh copy for each content
let store = {}, copies = 0;
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
});
const freshState = (content) => { store = content; return import(`../web/js/state.js?copy=${++copies}`); };

// 1. link: a value that cannot be decoded is skipped, the others are kept
const { fromHash } = await freshState({});
for (const [hash, want] of [
  ['#shape=%&radius=2', { radius: 2 }],
  ['#shape=L&radius=%', { shape: 'L' }], // not radius 0
  ['#radius=2&type=%E0%A4', { radius: 2 }], // key of an older link, truncated character
  ['#shape=%4C&radius=2', { shape: 'L', radius: 2 }],
  ['', {}],
]) check(`link "${hash}"`, () => fromHash(hash), want);

// 2. stored lists: only objects with a text hash are kept, unchanged and in order, also by the next save
const A = { id: 'a', name: 'Elbow', hash: 'shape=L&radius=2', at: 1, qty: 3 };
const B = { id: 'b', name: 'All defaults', hash: '', at: 2 }; // the default part has an empty hash
const NEW = { id: 'n', name: 'New', hash: 'radius=3', at: 3 };
for (const [key, list] of [['uw-printlist', 'printList'], ['uw-favourites', 'favourites']]) {
  for (const [what, content, want] of [
    ['an object', '{}', []],
    ['null', 'null', []],
    ['a string', '"text"', []],
    ['a number', '7', []],
    ['broken JSON', '[broken', []],
    ['a good list', JSON.stringify([A, B]), [A, B]],
    ['good and bad entries', JSON.stringify([null, A, {}, 'text', 7, [], { ...A, hash: 5 }, { ...A, hash: null }, B]), [A, B]],
  ]) {
    const state = await freshState({ [key]: content });
    check(`${list} from ${what}`, () => structuredClone(state[list].all()), want);
    check(`${list} from ${what}, saved after add`, () => { state[list].add({ ...NEW }); return JSON.parse(store[key]); }, [...want, NEW]);
  }
}

// 3. grid values of a link: pitch 20..50 and edgeGap 0..5, not finite = default
const fromLink = (hash) => clampParams(fromHash(hash));
for (const [key, rows] of [
  ['pitch', [['19.9', 20], ['-28', 20], ['50.1', 50], ['20', 20], ['35.5', 35.5], ['50', 50], ['abc', 28], ['1e999', 28]]],
  ['edgeGap', [['-0.1', 0], ['5.1', 5], ['0', 0], ['2.5', 2.5], ['5', 5], ['abc', 0.8], ['1e999', 0.8]]],
]) for (const [v, want] of rows) check(`link "#${key}=${v}"`, () => fromLink(`#${key}=${v}`)[key], want);

// limited before the first use: a value that depends on them is the one of the limit
check('length of the offset part, S with edgeGap -100 (as with 0)', () => fromLink('#shape=S&edgeGap=-100').transUnits, 2);
check('height of the crossed channel, bridge with pitch 10 (as with 20)', () => fromLink('#shape=bridge&pitch=10').crossHeight, 18.6);

// a failure here hangs or runs out of memory: one child process per link, all at once, with little time and heap
const url = (path) => JSON.stringify(new URL(path, import.meta.url).href);
const CHILD = `import { fromHash } from ${url('../web/js/state.js')};
import { clampParams } from ${url('../web/geometry.js')};
const q = clampParams(fromHash(process.argv[1]));
console.log(JSON.stringify([q.pitch, q.edgeGap]));`;
const inChild = (hash) => new Promise((done) => {
  execFile(process.execPath, ['--max-old-space-size=64', '--input-type=module', '-e', CHILD, hash], { timeout: 5000 }, (e, out, err) => {
    if (!e) done(JSON.parse(out));
    else done(e.killed ? 'no answer in 5 s' : err.match(/^\w*Error: .*|heap out of memory/m)?.[0].trim() ?? `exit code ${e.code}`);
  });
});
const hostile = [
  ['#pitch=0', [20, 0.8]],
  ['#pitch=1e-6', [20, 0.8]],
  ['#capEnd=true&edgeGap=-1e999', [28, 0.8]],
  ['#shape=T&edgeGap=1e9', [28, 5]],
  ['#shape=S&edgeGap=1e9', [28, 5]],
];
const answers = await Promise.all(hostile.map(([hash]) => inChild(hash)));
hostile.forEach(([hash, want], i) => check(`link "${hash}" answers [pitch, edgeGap]`, () => answers[i], want));

console.log(fail ? `state: ${fail} of ${cases} checks failed` : `state OK: ${cases} checks`);
process.exit(fail ? 1 : 0);
