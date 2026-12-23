// Application state: the parameters being edited, undo/redo history, the shareable URL hash,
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
export function writeHash() {
  const h = toHash();
  const url = h ? '#' + h : location.pathname + location.search;
  if (location.hash.slice(1) !== h) history.replaceState(null, '', url);
}

// ---------------- stored lists ----------------
const uid = () => Math.random().toString(36).slice(2, 10);
/** Repair the damaged fields of a stored entry in place; qty may be absent, else it is a whole number 1..50. */
function repair(x) {
  if (typeof x.name !== 'string') x.name = '';
  if ('qty' in x) x.qty = typeof x.qty === 'number' ? Math.max(1, Math.min(50, Math.round(x.qty) || 1)) : 1;
  if (typeof x.id !== 'string' || !x.id) x.id = uid();
  return x;
}
function stored(key) {
  let items = [];
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    // keep only usable entries; an empty hash is valid (all defaults)
    if (Array.isArray(saved)) items = saved.filter((x) => typeof x?.hash === 'string').map(repair);
  } catch { /* storage blocked or not JSON: start empty */ }
  const save = () => { try { localStorage.setItem(key, JSON.stringify(items)); } catch { /* storage full or blocked */ } };
  return {
    all: () => items,
    add(item) { items.push(item); save(); return item; },
    remove(id) { items = items.filter((x) => x.id !== id); save(); },
    update(id, patch) { const x = items.find((i) => i.id === id); if (x) Object.assign(x, patch); save(); },
    clear() { items = []; save(); },
  };
}
export const favourites = stored('uw-favourites');
export const printList = stored('uw-printlist');
/** A stored configuration: only the non-default values (same as the link). */
export const snapshot = (name) => ({ id: uid(), name, hash: toHash(), at: Date.now() });
