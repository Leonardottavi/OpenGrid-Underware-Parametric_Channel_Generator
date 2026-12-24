// Application state: the parameters being edited, undo/redo history, the side of the page, the shareable URL hash, who is
// greeted at the first visit, favourites, the print list, its plate, and the list of cables (all five kept in localStorage).
import { DEFAULTS, clampParams } from '../geometry.js';
import { readCables, writeCables } from './cables.js';
import { readPlate } from './plates.js';

// keys of older links, still understood (before per-joint exits)
const LEGACY = { type: 'channel', openLeft: true, openRight: true };
const listeners = new Set();
let params = { ...DEFAULTS };
let past = [], future = [];
let lastPush = 0, lastKeys = '';
let visited = null; // a part of the project in the editor: { params, owner }; `params` and its steps wait meanwhile

export const getParams = () => visited?.params ?? params;
export const getClamped = () => clampParams(getParams());
export const onChange = (fn) => listeners.add(fn);
const emit = (why) => { for (const fn of listeners) fn(getParams(), why); };

/** Apply a change. Quick successive edits of the same control merge into one undo step. */
export function set(patch, why = 'edit') {
  if (visited) { visited.owner.change(patch, why); return; }
  const keys = Object.keys(patch).sort().join(',');
  const now = performance.now();
  if (why !== 'edit' || keys !== lastKeys || now - lastPush > 700) {
    past.push(params);
    if (past.length > 200) past.shift();
    future = [];
  }
  lastPush = now; lastKeys = keys;
  params = { ...params, ...patch };
  emit(why);
}
/** Replace everything (preset, favourite, link): starts from the defaults. */
export function load(p, why = 'load') {
  if (visited) { refresh(); return; } // another part is no change of the visited one
  if (why !== 'start') past.push(params);
  future = [];
  lastKeys = '';
  params = { ...DEFAULTS, ...p };
  emit(why);
}
export function undo() {
  if (visited) { visited.owner.undo(); return; }
  if (!past.length) return;
  future.push(params);
  params = past.pop();
  lastKeys = '';
  emit('history');
}
export function redo() {
  if (visited) { visited.owner.redo(); return; }
  if (!future.length) return;
  past.push(params);
  params = future.pop();
  lastKeys = '';
  emit('history');
}
export const canUndo = () => (visited ? visited.owner.canUndo() : past.length > 0);
export const canRedo = () => (visited ? visited.owner.canRedo() : future.length > 0);

// ---------------- a part of the project in the editor ----------------
/** Show a part that belongs to someone else. `owner` { change(patch, why), undo(), redo(), canUndo(), canRedo() } gets every
 *  change that is asked for, and answers with `showPart` or `refresh`. */
export function visitPart(visitedParams, owner) {
  visited = { params: visitedParams, owner };
  emit('visit');
}
/** The visited part has other values now. */
export function showPart(visitedParams) {
  visited.params = visitedParams;
  emit('visit');
}
/** Draw the panel from what counts: a control has moved by itself, or can be used no longer. Nothing has to be built. */
export const refresh = () => emit('same');
/** The part that waited is back, with its steps. */
export function leavePart() {
  visited = null;
  emit('visit');
}
export const visiting = () => visited !== null;
/** The visit that goes on, or null. Only to compare: a later one is another object. */
export const currentVisit = () => visited;

// ---------------- URL hash ----------------
/** Only the values that differ from the defaults, e.g. #shape=L&radius=2 */
export function toHash(p = getParams()) {
  const q = clampParams(p);
  const isDefault = (k) => DEFAULTS[k] === q[k] || (/^(exits|opens)/.test(k) && !q[k].includes('1'))
    || (/^(holder|winder)Slots$/.test(k) && /^1*$/.test(q[k])); // one snap on every column = default
  return Object.keys(DEFAULTS).filter((k) => !isDefault(k)).map((k) => `${k}=${encodeURIComponent(q[k])}`).join('&');
}
export function fromHash(hash) {
  const out = {};
  for (const kv of hash.replace(/^#/, '').split('&')) {
    const [k, v] = kv.split('=');
    const d = k in DEFAULTS ? DEFAULTS[k] : LEGACY[k];
    if (d === undefined) continue;
    let s;
    try { s = decodeURIComponent(v ?? ''); } catch { continue; } // damaged link: skip this value, keep the others
    out[k] = typeof d === 'boolean' ? s === 'true' : typeof d === 'number' ? +s : s;
  }
  return out;
}

/** The hash of a part, for the address, links to copy, favourites and the print list. `toHash` leaves out rails that are all
 *  there, and beside a holderMount that says less they would not come back: then they are written out. */
export function hashOf(p = getParams()) {
  const hash = toHash(p), { holderSlots } = clampParams(p);
  return clampParams(fromHash(hash)).holderSlots === holderSlots ? hash : `${hash}&holderSlots=${holderSlots}`;
}

// The side of the page is marked in front: #project&shape=L shows Project, and the Part side has the L.
let side = 'part';
export const getSide = () => side;
export function setSide(next) {
  side = next;
  writeHash();
}
/** Which side a hash asks for, and the settings of the part behind it. */
export function readHash(hash) {
  const [first, ...rest] = hash.replace(/^#/, '').split('&'), project = first === 'project';
  return { project, part: (project ? rest : [first, ...rest]).join('&') };
}
/** The hash of the side shown. A visited part belongs to the project: a reload finds the plan, and the part that waits. */
export const hashText = () => [...(side === 'project' || visited ? ['project'] : []), hashOf(params)].filter(Boolean).join('&');
export function writeHash() {
  const h = hashText();
  const url = h ? '#' + h : location.pathname + location.search;
  if (location.hash.slice(1) !== h) history.replaceState(null, '', url);
}
/** The link that opens a part, by its hash. The address says more while a part of the project is shown. */
export const partLink = (hash = toHash()) => location.href.split('#')[0] + (hash && `#${hash}`);

// ---------------- the first visit ----------------
const INTRO = 'uw-intro';
const FROM_2 = ['uw-theme', 'uw-lang', 'uw-groups', 'uw-favourites', 'uw-printlist']; // what 2.x can have left behind
/** Who is here: `new`, `old` for someone who has used 2.x, `done` when the greeting has ended. Judged at the first start and
 *  kept, so it has to be asked before anything else is written. */
export function startIntro() {
  let kind;
  try {
    const saved = localStorage.getItem(INTRO);
    if (saved !== null) return saved === 'new' || saved === 'old' ? saved : 'done';
    kind = FROM_2.some((key) => localStorage.getItem(key) !== null) ? 'old' : 'new';
  } catch { return 'new'; } // storage blocked: nobody can be known again
  try { localStorage.setItem(INTRO, kind); } catch { /* storage full: judged again at the next start */ }
  return kind;
}
/** The greeting has ended, in this browser, for good. */
export function endIntro() {
  if (startIntro() === 'done') return;
  try { localStorage.setItem(INTRO, 'done'); } catch { /* storage full or blocked: it comes again at the next start */ }
}

// ---------------- stored lists ----------------
// A change that the browser refused lives in this page only, and a reload loses it. Each list, the cables and the plate know
// whether they have one: not after a later write that was taken, nor when another tab's version has come in its place.
const keptListeners = new Set();
let wereKept = true;
/** Is everything stored that was changed in lists, favourites, cables and plate? */
export const areListsKept = () => [printList, favourites].every((list) => list.isKept()) && areCablesKept() && getPlate().kept;
/** `fn` is called when `areListsKept` has another value: after a write, here or in another tab. */
export const onListsKept = (fn) => { keptListeners.add(fn); };
function tellKept() {
  const now = areListsKept();
  if (now === wereKept) return;
  wereKept = now;
  for (const fn of keptListeners) fn();
}
globalThis.window?.addEventListener('storage', tellKept); // what another tab stored comes in the place of what was refused

export const MOST = 50; // of one item of the print list
const uid = () => Math.random().toString(36).slice(2, 10);
/** Repair the damaged fields of a stored entry in place; qty may be absent, else it is a whole number 1..MOST. */
function repair(x) {
  if (typeof x.name !== 'string') x.name = '';
  if ('qty' in x) x.qty = typeof x.qty === 'number' ? Math.max(1, Math.min(MOST, Math.round(x.qty) || 1)) : 1;
  if (typeof x.id !== 'string' || !x.id) x.id = uid();
  return x;
}
/** A list in localStorage. Other tabs change it too, so every method starts from what is stored now. */
function stored(key) {
  let items = [], text = null; // text: what was last read or written, null = nothing stored
  let isKept = true;
  const read = () => {
    let now;
    try { now = localStorage.getItem(key); } catch { return items; } // storage blocked: the list lives in this page
    // unchanged: keep the list, it may hold items that could not be saved and ids given by repair
    if (now === text) return items;
    text = now; // before parsing, so that damaged text is not read again over items added since
    items = [];
    isKept = true;
    try {
      const saved = JSON.parse(text);
      // keep only usable entries; an empty hash is valid (all defaults)
      if (Array.isArray(saved)) items = saved.filter((x) => typeof x?.hash === 'string').map(repair);
    } catch { /* not JSON: empty */ }
    return items;
  };
  /** False when the browser did not keep it. */
  const write = () => {
    try {
      const now = JSON.stringify(items); // inside try: it throws on an entry nested too deep
      localStorage.setItem(key, now);
      text = now;
      return true;
    } catch { return false; } // storage full or blocked, or no text: the change stays in this page
  };
  const save = () => { isKept = write(); tellKept(); };
  read();
  return {
    all: read,
    isKept() { read(); return isKept; },
    add(item) { read().push(item); save(); return item; },
    remove(...ids) { items = read().filter((x) => !ids.includes(x.id)); save(); },
    update(id, patch) { const x = read().find((i) => i.id === id); if (x) Object.assign(x, patch); save(); },
    /** Many items in the place of others, in one write, or nothing at all: false when the browser refuses it. */
    send(added, replacedIds = []) {
      const before = read(), gone = new Set(replacedIds);
      items = [...before.filter((x) => !gone.has(x.id)), ...added];
      if (!write()) { items = before; return false; } // nothing has changed, so nothing more can be lost
      isKept = true;
      tellKept();
      return true;
    },
  };
}
export const favourites = stored('uw-favourites');
export const printList = stored('uw-printlist');
/** A stored configuration: only the non-default values (same as the link). */
export const snapshot = (name, hash = toHash()) => ({ id: uid(), name, hash, at: Date.now() });

// ---------------- the plate of the print list ----------------
const PLATE = 'uw-plate';
let plate = readPlate(null), plateText = null; // plateText: what was last read or written, null = nothing stored
let isKept = true; // false while a choice counts that the browser refused
/** The choice that counts now: { id, width, depth, height, corner, gap, kept }. Other tabs change it too. */
export function getPlate() {
  let now = plateText;
  try { now = localStorage.getItem(PLATE); } catch { /* storage blocked: the choice lives in this page */ }
  if (now !== plateText) {
    plateText = now;
    plate = readPlate(now);
    isKept = true;
  }
  return { ...plate, kept: isKept };
}
/** Choose { id }, or { width, depth, height } or some of them for a plate of one's own, or { gap }. A printer decides the
 *  size, whatever is beside it; `own` begins with the size in use. False, and nothing changes, when a value is not
 *  allowed; true when it was taken, also when the browser did not keep it. */
export function setPlate(patch) {
  if (!Object.keys(patch).length) return true;
  const SIZE = ['width', 'depth', 'height'], ownSize = SIZE.some((k) => k in patch) && { id: 'own' };
  const { id, gap, ...wish } = { ...getPlate(), ...ownSize, ...patch };
  const size = id === 'own' ? Object.fromEntries(SIZE.map((k) => [k, wish[k]])) : {};
  const text = JSON.stringify({ plate: id, ...size, gap }), next = readPlate(text);
  // allowed is what the reader gives back as it was asked for
  if (!Object.entries({ id, ...size, gap }).every(([k, v]) => next[k] === v)) return false;
  plate = next;
  try {
    localStorage.setItem(PLATE, text);
    plateText = text;
    isKept = true;
  } catch { isKept = false; } // storage full or blocked
  tellKept();
  return true;
}

// ---------------- the list of cables ----------------
const CABLES = 'uw-cables';
let cables = readCables(null), cablesText = null; // cablesText: what was last read or written, null = nothing stored
let isListKept = true; // false while a list counts that the browser refused
const areCablesKept = () => { getCables(); return isListKept; };
/** The list that counts now: [{ kind, size, count }], the same array until it is another list. Never change it. Other tabs
 *  change the list too. */
export function getCables() {
  let now = cablesText;
  try { now = localStorage.getItem(CABLES); } catch { /* storage blocked: the list lives in this page */ }
  if (now !== cablesText) {
    cablesText = now;
    cables = readCables(now);
    isListKept = true;
  }
  return cables;
}
/** Put a whole list in the place of the other. False, and nothing changes, when an entry is not allowed or there are too
 *  many; true when it was taken, also when the browser did not keep it. */
export function setCables(list) {
  // read before anything is rounded, so that only what is allowed as it stands is taken
  const next = readCables(JSON.stringify(list.map(({ kind, size, count }) => ({ kind, size, count }))));
  if (next.length !== list.length) return false;
  const text = writeCables(next);
  getCables(); // what another tab wrote until now is known, so that it does not come back after a refused write
  cables = next;
  try {
    localStorage.setItem(CABLES, text);
    cablesText = text;
    isListKept = true;
  } catch { isListKept = false; } // storage full or blocked: the list lives in this page
  tellKept();
  return true;
}
