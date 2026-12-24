// Application state: the parameters being edited, undo/redo history, the side of the page, the shareable URL hash,
// favourites and the print list (both kept in localStorage).
import { DEFAULTS, clampParams } from '../geometry.js';

// keys of older links, still understood (before per-joint exits)
const LEGACY = { type: 'channel', openLeft: true, openRight: true };
const listeners = new Set();
let params = { ...DEFAULTS };
let past = [], future = [];
let lastPush = 0, lastKeys = '';

export const getParams = () => params;
export const getClamped = () => clampParams(params);
export const onChange = (fn) => listeners.add(fn);
const emit = (why) => { for (const fn of listeners) fn(params, why); };

/** Apply a change. Quick successive edits of the same control merge into one undo step. */
export function set(patch, why = 'edit') {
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
  if (why !== 'start') past.push(params);
  future = [];
  lastKeys = '';
  params = { ...DEFAULTS, ...p };
  emit(why);
}
export function undo() {
  if (!past.length) return;
  future.push(params);
  params = past.pop();
  lastKeys = '';
  emit('history');
}
export function redo() {
  if (!future.length) return;
  past.push(params);
  params = future.pop();
  lastKeys = '';
  emit('history');
}
export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;

// ---------------- URL hash ----------------
/** Only the values that differ from the defaults, e.g. #shape=L&radius=2 */
export function toHash(p = params) {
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
/** The hash of the side shown. */
export const hashText = () => [...(side === 'project' ? ['project'] : []), toHash()].filter(Boolean).join('&');
export function writeHash() {
  const h = hashText();
  const url = h ? '#' + h : location.pathname + location.search;
  if (location.hash.slice(1) !== h) history.replaceState(null, '', url);
}

// ---------------- stored lists ----------------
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
  const read = () => {
    let now;
    try { now = localStorage.getItem(key); } catch { return items; } // storage blocked: the list lives in this page
    // unchanged: keep the list, it may hold items that could not be saved and ids given by repair
    if (now === text) return items;
    text = now; // before parsing, so that damaged text is not read again over items added since
    items = [];
    try {
      const saved = JSON.parse(text);
      // keep only usable entries; an empty hash is valid (all defaults)
      if (Array.isArray(saved)) items = saved.filter((x) => typeof x?.hash === 'string').map(repair);
    } catch { /* not JSON: empty */ }
    return items;
  };
  /** False when the browser did not keep it. */
  const save = () => {
    try {
      const now = JSON.stringify(items); // inside try: it throws on an entry nested too deep
      localStorage.setItem(key, now);
      text = now;
      return true;
    } catch { return false; } // storage full or blocked, or no text: the change stays in this page
  };
  read();
  return {
    all: read,
    add(item) { read().push(item); save(); return item; },
    remove(...ids) { items = read().filter((x) => !ids.includes(x.id)); save(); },
    update(id, patch) { const x = read().find((i) => i.id === id); if (x) Object.assign(x, patch); save(); },
    /** Many items in the place of others, in one write, or nothing at all: false when the browser refuses it. */
    send(added, replacedIds = []) {
      const before = read(), gone = new Set(replacedIds);
      items = [...before.filter((x) => !gone.has(x.id)), ...added];
      if (save()) return true;
      items = before;
      return false;
    },
  };
}
export const favourites = stored('uw-favourites');
export const printList = stored('uw-printlist');
/** A stored configuration: only the non-default values (same as the link). */
export const snapshot = (name, hash = toHash()) => ({ id: uid(), name, hash, at: Date.now() });
