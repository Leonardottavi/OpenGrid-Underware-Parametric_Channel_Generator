// Working out the plates of the print list: has each different part built once, one at a time, keeps what was built, and
// lays the parts out. No page and no text: the state says what there is to show.
//   { kind: 'empty' }
//   { kind: 'working', items, done, total }   different parts
//   { kind: 'stopped', items, part }          part: the item it was at
//   { kind: 'engine', items, error }          the engine could not be loaded, which is no fault of a part
//   { kind: 'ready', items, parts, plates: [{ places: [{ piece, x, y, turned }], grams }], grams, placed, total,
//     left: [{ item, qty, why }], failed: [{ item, qty, error }] }
// `items` are copies of the list the state belongs to; item, piece and part are places in it. A state is never changed.
import { DEFAULTS, clampParams, transformMesh } from '../geometry.js';
import { queue, stop } from './builder.js';
import { meshBounds } from './export.js';
import { PLA_DENSITY, layOut } from './plates.js';
import { fromHash } from './state.js';

const MOST_SPARE = 50_000_000; // bytes of meshes that no item needs

const settings = new Map(); // hash -> { params, key }
/** The settings behind a hash, worked out once: { params, key }. Two hashes with one key are the same part. */
export function settingsOf(hash) {
  if (!settings.has(hash)) {
    const params = clampParams(fromHash(hash));
    settings.set(hash, { params, key: JSON.stringify(Object.keys(DEFAULTS).map((k) => params[k])) }); // a link can bring other names
  }
  return settings.get(hash);
}

const hundredths = (mm) => Math.round(mm * 100) / 100;
/** A result of the worker as a part to print: its mesh in printing position, and the size of its box there. */
function printed({ mesh: built, printTransform, volume, outline }) {
  const mesh = transformMesh(built, printTransform), { min, max } = meshBounds(mesh);
  const [w, d, h] = max.map((most, i) => hundredths(most - min[i]));
  return { mesh, w, d, h, volume, outline };
}
const bytesOf = ({ mesh }) => mesh.vertProperties.byteLength + mesh.triVerts.byteLength;
const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);
const copyOf = ({ id, name, hash, qty = 1 }) => ({ id, name, hash, qty });

/** `onState(state)` is called after each change that comes later than the call that led to it. */
export function createPlateWork(onState) {
  const made = new Map(), failed = new Map(); // by key: the built parts, the errors
  let list = null;  // what is worked out: { text, items, keys, parts: key -> params, plate }; null while nothing is asked for
  let asked = null; // the build waited for: { key, promise }. It outlives a change of the list that still needs its part
  let state = { kind: 'empty' };

  /** Have a part built. The answer is kept in any case, and goes on with the list that counts then. */
  function ask(key) {
    const job = { key, promise: queue(list.parts.get(key), true, true) }; // before the pictures that wait
    const over = (error) => {
      if (asked !== job) return; // ended, because no item needs it any more
      asked = null;
      if (!list) return;
      const { items, keys } = list;
      state = error?.stopped ? { kind: 'stopped', items, part: keys.indexOf(key) } : error?.fatal ? { kind: 'engine', items, error } : next();
      onState(state);
    };
    asked = job;
    const fail = (error) => {
      if (!error.stopped && !error.fatal) failed.set(key, error);
      over(error);
    };
    // in one step with the answer: the client sends its next job right after it
    job.promise.then((result) => {
      try { made.set(key, printed(result)); } catch (error) { fail(error); return; } // no mesh to print: a fault of the part
      over();
    }, fail);
  }

  /** The state that comes now. When a part is missing it is asked for, unless a build is out. */
  function next() {
    const { items, parts } = list;
    if (!items.length) return { kind: 'empty' };
    const missing = [...parts.keys()].filter((key) => !made.has(key) && !failed.has(key));
    if (!missing.length) return laidOut();
    if (!asked) ask(missing[0]);
    return { kind: 'working', items, done: parts.size - missing.length, total: parts.size };
  }

  function laidOut() {
    const { items, keys, plate } = list, parts = keys.map((key) => made.get(key) ?? null);
    const pieces = [...items.keys()].filter((i) => parts[i]); // the items that were made: a piece of the layout is one of them
    const { plates, left } = layOut(pieces.map((i) => ({ w: parts[i].w, d: parts[i].d, h: parts[i].h, qty: items[i].qty })), plate, plate.gap);
    const full = plates.map((onIt) => {
      const places = onIt.map((place) => ({ ...place, piece: pieces[place.piece] }));
      const cm3 = sum(places.map(({ piece }) => parts[piece].volume)) / 1000;
      return { places, grams: Math.max(1, Math.round(cm3 * PLA_DENSITY)) };
    });
    return {
      kind: 'ready', items, parts, plates: full,
      grams: sum(full.map(({ grams }) => grams)), // of the figures shown, so that they add up
      placed: sum(full.map(({ places }) => places.length)), total: sum(items.map(({ qty }) => qty)),
      left: left.map(({ piece, qty, why }) => ({ item: pieces[piece], qty, why })),
      failed: items.flatMap(({ qty }, item) => (parts[item] ? [] : [{ item, qty, error: failed.get(keys[item]) }])),
    };
  }

  /** Begin with the list that counts now: a build that it does not need is ended. */
  function begin() {
    if (asked && !list.parts.has(asked.key)) {
      const { promise } = asked;
      asked = null;
      stop(promise);
    }
    return state = next();
  }
  /** Forget the parts that no item needs, all together, once they take too much room. */
  function makeRoom() {
    const spare = [...made].filter(([key]) => !list.parts.has(key));
    if (sum(spare.map(([, part]) => bytesOf(part))) > MOST_SPARE) for (const [key] of spare) made.delete(key);
  }

  return {
    /** The list was opened: parts that failed get another chance, and the next `set` begins anew. */
    open() { failed.clear(); list = null; },
    /** Work out these items on this plate, as getPlate() gives it. The state now; with the same list and plate as before
     *  nothing changes, also after a Stop. */
    set(given, plate) {
      const items = given.map(copyOf), { width, depth, height, corner, gap } = plate;
      const text = JSON.stringify([width, depth, height, corner, gap, items]);
      if (text === list?.text) return state;
      const all = items.map(({ hash }) => settingsOf(hash));
      list = { text, items, keys: all.map(({ key }) => key), parts: new Map(all.map(({ key, params }) => [key, params])), plate };
      makeRoom();
      return begin();
    },
    /** Try again: the failed part with this hash, or without one what is missing after a Stop or without the engine. */
    retry(hash) {
      if (!list) return state;
      if (hash !== undefined) failed.delete(settingsOf(hash).key);
      return begin();
    },
    /** End the build waited for: false when there is none. */
    stop: () => !!asked && !!list && stop(asked.promise),
    /** The list was closed: nothing more is asked for. The build that is out may end, and is kept. */
    close() { list = null; },
    /** A built part { mesh, w, d, h, volume, outline }, or null. */
    part: (hash) => made.get(settingsOf(hash).key) ?? null,
    get state() { return state; },
  };
}
