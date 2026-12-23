// Start-up checks of web/js/state.js: a damaged link or a damaged stored list must not stop the page,
// and must not cost the user the values and entries that are still good.
import { isDeepStrictEqual } from 'node:util';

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

console.log(fail ? `state: ${fail} of ${cases} checks failed` : `state OK: ${cases} checks`);
process.exit(fail ? 1 : 0);
