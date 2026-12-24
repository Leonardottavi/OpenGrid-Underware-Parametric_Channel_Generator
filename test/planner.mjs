// The Project side of the page, used as a person uses it: with keys, on web/index.html, with the real web/js/main.js,
// viewer and store. Each check has a page of its own, started again as a reload does.
//   store:  the project store alone, where a mistake would not show on the page
//   side:   Part and Project, each with its own steps, files, and what a damaged copy or a replaced project may cost
//   plan:   drawing, selecting, moving and placing on the plan
//   list:   the journey from an empty board to the print list, and the sending
//   edit:   a part of the project in the editor
//   view:   all parts in 3D, each different one built once
//   cables: the list of cables for a route: when suggestions are searched and when not, one used, and the list in a visit
//   new version: the row of a new version and the same in First steps: when it comes, and that Reload loses nothing unsaid
//   new version and strip: the row, a notice and the strip of the first visit, never two of them at once
// `node test/planner.mjs side "new version"` runs these groups, without a name all run. What is missing in the page fails the
// checks that need it, by its name. Expected values are written out here, not read from the code under test; only texts
// come from web/js/i18n.js, so that their wording is free.
// There is no layout here and no pointer: what a press hits, the Tab order and the look need a browser.
import { registerHooks } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { Matrix4 } from '../web/vendor/three.module.min.js';
import { clampParams, describe } from '../web/geometry.js';
import * as model from '../web/js/project.js';
import { createStore } from '../web/js/project-store.js';
import { openPage } from './dom.mjs';

// ---------------- checks ----------------
const GROUPS = { store: [], side: [], plan: [], list: [], edit: [], view: [], cables: [], 'new version': [], 'new version and strip': [] };
/** A check belongs to the group its name begins with; it runs at the end of this file. */
const check = (name, got, want) => { GROUPS[name.slice(0, name.indexOf(':'))].push({ name, got, want }); };
const fault = (text) => { throw new Error(text); };

// ---------------- a browser around the page ----------------
const tick = () => new Promise((done) => { setImmediate(done); });
const settled = async () => { for (let i = 0; i < 4; i++) await tick(); }; // a file is read in several steps

// time stands still until advance() lets it pass
const timers = new Map();
let clock = 0, lastTimer = 0;
/** Let ms milliseconds pass: what falls due runs in its order, with what it leads to. */
async function advance(ms) {
  const end = clock + ms;
  for (;;) {
    const [next] = [...timers].filter(([, timer]) => timer.at <= end).sort(([, a], [, b]) => a.at - b.at);
    if (!next) break;
    const [id, timer] = next;
    if (timer.every) timers.set(id, { ...timer, at: timer.at + timer.every }); else timers.delete(id);
    clock = timer.at;
    timer.fn();
    await tick();
  }
  clock = end;
  await tick();
}

/** The storage notes the key of every write, and can refuse to write one key, or several. */
const storage = {
  data: {}, writes: [], reads: [], refused: null,
  getItem: (key) => { storage.reads.push(key); return storage.data[key] ?? null; },
  setItem(key, text) {
    if ([storage.refused].flat().includes(key)) throw new Error('storage full');
    storage.writes.push(key);
    storage.data[key] = String(text);
  },
  removeItem(key) { storage.writes.push(key); delete storage.data[key]; },
};
const writesOf = (key) => storage.writes.filter((k) => k === key).length;
let favouriteWrites = 0, starred = 0; // over all pages; those that the star made

let frames = new Map(), observers = [], lastFrame = 0;
/** One frame of a browser: the functions asked for so far, then the elements whose size is another one. */
function frame() {
  document.nextFrame();
  const due = [...frames.values()];
  frames.clear();
  for (const fn of due) fn(clock);
  for (const seen of observers) {
    const contentRect = seen.target.getBoundingClientRect(), size = `${contentRect.width} ${contentRect.height}`;
    if (size === seen.size) continue;
    seen.size = size;
    seen.fn([{ target: seen.target, contentRect }]);
  }
}
/** Enough frames for a new size, the drawing it asks for, and the first steps of a camera that comes to rest. */
const someFrames = () => { for (let i = 0; i < 5; i++) frame(); };

let listeners = {}; // of the window
const onWindow = (type, event = {}) => { for (const fn of listeners[type] ?? []) fn({ type, ...event }); };
let copied = [], files = [], blobs = [];
let reloads = []; // the address at each reload that the page asked for: here nothing else happens then
const address = {
  search: '?lang=en', hash: '', pathname: '/', hostname: 'localhost',
  reload() { reloads.push(address.hash); },
  get href() { return `http://localhost${address.pathname}${address.search}${address.hash}`; },
};

/** Of this tab: it lasts through a reload. A browser can refuse it altogether. */
let session = { data: {}, isRefused: false };
const sessionStore = {
  getItem: (key) => session.data[key] ?? null, setItem(key, text) { session.data[key] = String(text); }, removeItem(key) { delete session.data[key]; },
};
let askedOfWorkers = []; // what the page wanted of navigator.serviceWorker, which is not there to be used on this computer
const noWorkers = new Proxy({}, Object.fromEntries(['get', 'set', 'has', 'ownKeys', 'getPrototypeOf'].map((trap) => [trap, (_, key) => {
  askedOfWorkers.push(String(key ?? trap));
  throw new Error('navigator.serviceWorker is used');
}])));

/** The worker is a list of jobs answered by hand. */
let jobs = [];
class Worker {
  terminated = false;
  terminate() { this.terminated = true; }
  postMessage({ id, params }) { jobs.push({ params, worker: this, reply: (data) => this.onmessage({ data: { id, ...data } }) }); }
}
async function answer(job) {
  const params = clampParams(job.params);
  job.reply({ result: {
    params, info: describe(params), size: [1, 1, 1], volume: 1000, numTri: 1, ms: 1,
    mesh: { vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: [0, 1, 2], numProp: 3 },
  } });
  await tick();
}
/** Answer until nothing is asked for any more. Pictures ask for parts too, so this comes before counting. */
async function answerAll() {
  await tick();
  while (jobs.length) {
    const job = jobs.shift();
    if (!job.worker.terminated) await answer(job);
  }
}

/** What each drawing showed, as it was then: canvas, place of the camera, and where every instance lay. */
let drawn = [];
globalThis.noteDrawing = (canvas, scene, camera) => {
  const instances = [], own = new Matrix4();
  scene.traverseVisible((mesh) => {
    for (let i = 0; mesh.isInstancedMesh && i < mesh.count; i++) {
      mesh.getMatrixAt(i, own);
      instances.push([...own.premultiply(mesh.matrixWorld).elements]);
    }
  });
  drawn.push({ canvas, camera: camera.position.toArray(), instances });
};
const lastDrawing = (id) => drawn.findLast(({ canvas }) => need(id).contains(canvas)) ?? fault(`nothing was drawn in #${id}`);

Object.defineProperty(performance, 'now', { configurable: true, value: () => clock });
Date.now = () => 1.8e12 + clock;
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get: () => (session.isRefused ? fault('refused') : sessionStore) });
for (const [name, value] of Object.entries({
  localStorage: storage, location: address,
  navigator: { language: 'en', serviceWorker: noWorkers, clipboard: { writeText: async (text) => { copied.push(text); } } },
  history: { replaceState(state, title, url) { address.hash = url.includes('#') ? url.slice(url.indexOf('#')).replace(/^#$/, '') : ''; } },
  window: {
    devicePixelRatio: 1, scrollY: 0, addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] ?? []).filter((x) => x !== fn); },
  },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  getComputedStyle: () => ({ colorScheme: 'light', getPropertyValue: () => '#fff' }),
  requestAnimationFrame: (fn) => { frames.set(++lastFrame, fn); return lastFrame; },
  cancelAnimationFrame: (id) => { frames.delete(id); },
  ResizeObserver: class {
    constructor(fn) { this.fn = fn; }
    observe(target) { observers.push({ of: this, fn: this.fn, target, size: '0 0' }); }
    unobserve(target) { observers = observers.filter((x) => x.of !== this || x.target !== target); }
    disconnect() { observers = observers.filter((x) => x.of !== this); }
  },
  setTimeout: (fn, ms = 0) => { timers.set(++lastTimer, { fn, at: clock + ms }); return lastTimer; },
  clearTimeout: (id) => { timers.delete(id); },
  setInterval: (fn, ms) => { timers.set(++lastTimer, { fn, at: clock + ms, every: ms }); return lastTimer; },
  clearInterval: (id) => { timers.delete(id); },
  prompt: (question, text) => text, Worker,
})) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
URL.createObjectURL = (blob) => `blob:${blobs.push(blob) - 1}`;
URL.revokeObjectURL = () => {};
let reported = []; // what the page writes to the console
console.error = console.warn = (...args) => { reported.push(args.map((x) => x?.message ?? x).join(' ')); };
const broken = []; // errors of the page that reach nobody: in a browser they are in the console only
process.on('unhandledRejection', (e) => { broken.push(e?.message ?? String(e)); });

// Every page has its own copy of the modules in web/js, by the query of the module that imports them; the geometry and
// three stay the same. All of three is real but the renderer, which notes what it is given.
const THREE = new URL('../web/vendor/three.module.min.js', import.meta.url).href;
const three = `data:text/javascript,${encodeURIComponent(`export * from '${THREE}';
export class WebGLRenderer {
  domElement = Object.assign(document.createElement('canvas'), { getRootNode: () => document, toDataURL: () => 'data:,' });
  shadowMap = {};
  setPixelRatio() {} setSize() {} setClearColor() {} dispose() {}
  render(scene, camera) { scene.updateMatrixWorld(); noteDrawing(this.domElement, scene, camera); }
}`)}`;
// The list of cables gets a search that is noted, and is the real one of the same page.
const searches = []; // [route, may it go on: at once, after 999 ms, after 1000 ms]
let instead = null;  // what a search gives in place of its result
globalThis.noteSearch = (search, [project, route, cables, goOn]) => {
  const start = clock, goes = [0, 999, 1000].map((ms) => { clock = start + ms; return goOn(); });
  clock = start;
  searches.push([route, ...goes]);
  return instead ?? search(project, route, cables, goOn);
};
const noted = (url) => `data:text/javascript,${encodeURIComponent(`import { routeSuggestions as search } from '${url}';
export * from '${url}';
export const routeSuggestions = (...given) => noteSearch(search, given);`)}`;
// The page's side of the offline copy, played by the check in the pages that ask for it: it sets the values and tells of a
// change with tell(), and answers Reload by hand.
let offline = null;
function standIn(values) {
  const waiting = [], one = {
    line: 'wait', fresh: null, isIn: false, starts: 0, waiting, onChange: null, ...values,
    started: () => { one.starts++; }, seen() {}, takeOver: () => new Promise((done) => { waiting.push(done); }),
  };
  return one;
}
globalThis.giveOffline = ({ onChange }) => Object.assign(offline, { onChange });
const STAND_IN = 'data:text/javascript,export const createOffline = (given) => giveOffline(given);';
registerHooks({ resolve(name, context, next) {
  const found = next(name === 'three' ? three : name, context), page = context.parentURL?.match(/\?page=\d+$/)?.[0];
  if (page && name === './cables.js' && context.parentURL.includes('/web/js/cable-list.js')) return { ...found, url: noted(found.url + page) };
  if (page && offline && name === './offline.js') return { ...found, url: STAND_IN };
  return page && /\/web\/js\/[\w-]+\.js$/.test(found.url) ? { ...found, url: found.url + page } : found;
} });

let pages = 0, t, state; // the texts and the state of the page that is open
/** Open the page. Without `stored` the storage stays as it is, without `hash` the address: both left out is a reload.
 *  `copy`: the first values of the stand-in for the offline copy. `noSession`: the browser refuses sessionStorage. */
async function start({ hash, stored, copy, noSession = false } = {}) {
  await tick(); // what the page before still had to do
  timers.clear();
  frames = new Map(); observers = []; listeners = {}; jobs = []; drawn = []; copied = []; files = []; blobs = []; reported = [];
  searches.length = 0; instead = null;
  favouriteWrites += writesOf('uw-favourites');
  storage.writes = []; storage.reads = []; storage.refused = null;
  if (hash !== undefined || stored) session = { data: {}, isRefused: noSession };
  reloads = []; askedOfWorkers = []; offline = copy ? standIn(copy) : null;
  if (stored) storage.data = { ...stored };
  if (hash !== undefined) address.hash = hash;
  openPage();
  document.addEventListener('click', (e) => {
    if (e.target.hasAttribute('download')) files.push({ name: e.target.getAttribute('download'), blob: blobs[e.target.getAttribute('href')?.slice(5)] });
  });
  const query = `?page=${++pages}`;
  ({ t } = await import(`../web/js/i18n.js${query}`));
  state = await import(`../web/js/state.js${query}`);
  await import(`../web/js/main.js${query}`);
  await tick();
}

// ---------------- the hands and ears of a person ----------------
const $ = (id) => document.getElementById(id);
const need = (id) => $(id) ?? fault(`no #${id}`);
const isShown = (id) => need(id).shown;
/** An entry of a list by its data-focus. Compared here, because an id holds commas. */
const findEntry = (key) => document.querySelectorAll('[data-focus]').find((el) => el.dataset.focus === key);
const entry = (key) => findEntry(key) ?? fault(`no entry ${key}`);
const nameOf = (el) => (el.id ? `#${el.id}` : el.dataset.focus ?? el.dataset.v ?? el.localName);
/** A text of the page. A key without a text, or a value the text still waits for, would be found in the page as well. */
function text(key, values) {
  const found = t(key, values);
  if (found === key) fault(`no text ${key}`);
  if (/\{\w+\}/.test(found)) fault(`the text ${key} has other values: ${found}`);
  return found;
}
/** Does `said` hold a text whose {a} is a name that is free here? */
const saysOf = (said, key, values) => {
  const parts = t(key, values).split('{a}');
  if (parts.length < 2) fault(`no text ${key} with a name`);
  return parts.every((part) => said.includes(part));
};

/** The closed groups around an element, the outermost first. In its summary it is not hidden by its own group. */
function closedAround(el) {
  const closed = [];
  for (let d = el.closest('details'); d; d = d.parentElement?.closest('details')) {
    if (!d.open && !d.children.find((k) => k.localName === 'summary')?.contains(el)) closed.unshift(d);
  }
  return closed;
}
/** Give an element the focus, when a person with a keyboard could: a bare focus() or click() would reach anything. */
function reach(el) {
  const no = (why) => fault(`${nameOf(el)} cannot be used with a key: ${why}`);
  if (!el.shown) no('not shown');
  if (closedAround(el).length) no('its group is closed');
  if (el.disabled) no('disabled');
  if (el.getAttribute('tabindex') === '-1') no('no Tab stop');
  let handled = false;
  for (let up = el; up && up !== document; up = up.parentElement) handled ||= !!up.listeners.keydown?.length;
  if (!el.matches('button, a, input, select, summary') && !(el.hasAttribute('role') && handled)) no('neither a control nor a role with keys');
  el.focus();
  if (document.activeElement !== el) no('it does not take the focus');
  return el;
}
/** Press a key on an element, with what a browser does when the page did not prevent it. */
async function use(target, key = 'Enter') {
  const el = reach(typeof target === 'string' ? need(target) : target), enter = key === 'Enter', space = key === ' ';
  if (!el.press(key).defaultPrevented && document.activeElement === el) {
    if (el.matches('button') ? enter || space : el.matches('a') && enter) el.click();
    else if (el.matches('summary') && (enter || space)) {
      if (!el.fire('click').defaultPrevented) {
        const group = el.parentElement;
        group.open = !group.open;
        group.fire('toggle', { bubbles: false });
      }
    } else if (el.matches('input[type=checkbox]') && space) {
      el.checked = !el.checked;
      for (const type of ['click', 'input', 'change']) el.fire(type);
    }
  }
  await tick();
}
/** Answer the question about the project of another tab, `other` or `mine`: it takes no press in its first second. */
async function answerTab(which) {
  await advance(1100);
  await use(need('notices').querySelector(`[data-v=${which}]`) ?? fault(`no answer ${which} in #notices`));
}
/** Open the groups that hide an element, and give the element. */
async function inView(el) {
  for (const group of closedAround(el)) await use(group.querySelector('summary'));
  return el;
}
const useEntry = async (key) => use(await inView(entry(key)));
/** Type a value and leave the field. */
async function fill(target, value) {
  const el = reach(await inView(typeof target === 'string' ? need(target) : target));
  el.value = value;
  for (const type of ['input', 'change']) el.fire(type);
  await tick();
}
const chosen = (id) => need(id).querySelectorAll('[data-v]').find((b) => b.getAttribute('aria-checked') === 'true')?.dataset.v;
/** Choose in a radio group: only the chosen button is a Tab stop, the arrow keys go on from it. */
async function pick(id, value) {
  const buttons = need(id).querySelectorAll('[data-v]');
  reach(buttons.find((b) => b.getAttribute('aria-checked') === 'true') ?? fault(`nothing is chosen in #${id}`));
  for (let i = 1; i < buttons.length && chosen(id) !== value; i++) {
    document.activeElement.press('ArrowRight');
    await tick();
  }
  if (chosen(id) !== value) fault(`#${id} does not get to ${value} with the arrow keys`);
}
/** Escape where the focus is. A dialog that does not prevent it closes. */
async function escape() {
  const at = document.activeElement, dialog = at.closest('dialog[open]') ?? document.querySelectorAll('dialog[open]').at(-1);
  if (!at.press('Escape').defaultPrevented && dialog?.open && !dialog.fire('cancel', { bubbles: false }).defaultPrevented) dialog.close();
  await tick();
}
/** What is wrong with the place of the focus, '' for nothing. */
function lost() {
  document.nextFrame();
  const el = document.activeElement;
  if (el === document.body) return 'the focus is lost';
  if (!el.shown || closedAround(el).length) return `the focus is on ${nameOf(el)}, which is not shown`;
  const deletes = /^(act:delete|del:|remove:)/.test(el.dataset.focus ?? '') || el.id === 'listClear' || el.textContent.trim() === t('pjDelete');
  return deletes ? `the focus is on ${nameOf(el)}, which deletes` : '';
}
/** What is said while something is done: by the plan after its pause, by the message above Send, and by a toast. */
async function hear(action) {
  const speakers = () => [$('planSay'), $('pjSentRow')?.querySelector('p'), $('toast')].filter(Boolean);
  for (const el of speakers()) el.textContent = '';
  await action();
  await advance(200);
  return speakers().map((el) => el.textContent).join(' ').trim();
}
/** The texts that are written into an element while something is done: each write into a live region is read aloud. */
async function writtenIn(el, action) {
  const heard = [], write = el.append;
  el.append = function (...kids) { write.apply(this, kids); if (this.textContent) heard.push(this.textContent); };
  try { await action(); } finally { delete el.append; }
  return heard;
}
/** Press a key on the plan, which has the focus or fails here. */
async function plan(key, times = 1, init = {}) {
  for (let i = 0; i < times; i++) {
    if (document.activeElement !== need('plan')) fault(`the focus is on ${nameOf(document.activeElement)}, not on the plan`);
    $('plan').press(key, init);
    await tick();
  }
}
const right = (n) => plan('ArrowRight', n), left = (n) => plan('ArrowLeft', n), down = (n) => plan('ArrowDown', n), up = (n) => plan('ArrowUp', n);
const undoKey = () => plan('z', 1, { ctrlKey: true }), redoKey = () => plan('y', 1, { ctrlKey: true });

// ---------------- projects ----------------
const SETTINGS = { width: 1, wallHeight: 18.6, wallThickness: 2, floorThickness: 2, turns: 'round', longest: 8 };
/** `routes`: the points of each; their ids are r1, r2 in this order. */
const project = (routes = [], more = {}, settings = {}) => ({
  format: 'underware-project', version: 1, name: 'Desk', board: { cols: 12, rows: 8 }, settings: { ...SETTINGS, ...settings },
  routes: routes.map((points, i) => ({ id: `r${i + 1}`, points })), crossings: [], parts: [], edits: [], ...more,
});
const BEND = [[1, 1], [1, 5], [6, 5]];
const TURN = project([BEND]);                       // 3 parts, all different
const TWO = project([BEND, [[8, 1], [8, 3]]]);      // the second route is one more of the first part
const TWIN = ['straight@1,1,0:1,3,none', 'straight@8,1,0:1,3,none'];
const CROSS = project([[[1, 4], [10, 4]], [[5, 1], [5, 7]]]);
CROSS.routes[1].width = 2;                          // too wide for the first route to pass under
const MIXED = project([[[7, 1], [7, 4], [8, 4], [8, 7]]], { parts: [
  { id: 'p1', cell: [5, 5], turn: 0, params: { shape: 'S' } }, { id: 'p2', cell: [1, 1], turn: 3, params: { shape: 'S' } },
  { id: 'p3', cell: [9, 1], turn: 0, params: { shape: 'hook' } },
] });                                               // 7 parts in rows of 2, 2, 2 and 1
const LONG = project([[[0, 11], [59, 11]], [[1, 1], [2, 1], [2, 2], [3, 2], [3, 3]]], {
  board: { cols: 60, rows: 12 }, parts: [{ id: 'p1', cell: [10, 3], turn: 0, params: { shape: 'holder', holderMount: 1, holderSlots: '111' } }],
}, { longest: 1 });                                 // 60 equal parts, two corners, a holder, and a turn without room at (2,2)

const keep = (value) => ({ 'uw-project': JSON.stringify(value) });
const keptText = () => storage.data['uw-project'];
const kept = () => JSON.parse(keptText() ?? 'null');
const list = () => JSON.parse(storage.data['uw-printlist'] ?? '[]');
/** Start on the Project side with this project; without one, with nothing kept. */
const open = (value) => start({ hash: '#project', stored: value ? keep(value) : {} });

// ---------------- store ----------------
{
  const EDIT = 'straight@3,3,0:1,2,none', stay = (p) => ({ project: p, dropped: [] });
  let full = model.newProject({ name: 'Desk' });
  full = model.addRoute(full, { points: [[0, 0], [3, 0]] });
  full = model.addRoute(full, { points: [[1, 0], [1, 3]] });
  full = model.setCrossing(full, { cell: [1, 0], under: 'r1', over: 'r2', along: 'row' });
  full = model.addPart(full, { cell: [5, 5], turn: 0, params: { shape: 'hub' } });
  full = model.setEdit(full, EDIT, { latches: false });
  const open = (prune = stay) => {
    storage.data = { 'uw-project': model.writeProject(full) };
    return createStore({ derive: () => null, prune });
  };
  for (const [name, key, take] of [
    ['route', 'routes', (p) => model.removeRoute(p, 'r2')], ['crossing', 'crossings', (p) => model.setCrossing(p, { cell: [1, 0], under: null })],
    ['placed part', 'parts', (p) => model.removePart(p, 'p1')], ['edit', 'edits', (p) => model.setEdit(p, EDIT, null)],
  ]) {
    check(`store: the last ${name} is taken away: [fewer in the page, fewer in the storage, a step]`, () => {
      const store = open(), before = full[key].length;
      store.change(take);
      return [before - store.project[key].length, before - kept()[key].length, store.canUndo];
    }, [1, 1, true]);
  }
  check('store: the version of the other tab is taken while the storage cannot be read: [name, kept]', () => {
    const store = open(), read = storage.getItem;
    storage.data['uw-project'] = model.writeProject(model.newProject({ name: 'Theirs' }));
    store.change((p) => model.setName(p, 'Mine'));
    storage.getItem = () => { throw new Error('blocked'); };
    try { store.answer('other'); } finally { storage.getItem = read; }
    return [store.project.name, store.kept];
  }, ['Theirs', false]);
  check('store: an edit of a part that is not there is no step', () => {
    const store = open((p) => ({ project: { ...p, edits: p.edits.filter((e) => e.part === EDIT) }, dropped: [] }));
    store.change((p) => model.setEdit(p, 'straight@9,9,0:1,2,none', { latches: false }));
    return store.canUndo;
  }, false);
  check('store: a visit that changes something and changes it back by hand is no step', () => {
    const store = open();
    store.beginVisit({ parts: [], all: false });
    for (const name of ['Shelf', 'Desk']) store.change((p) => model.setName(p, name));
    store.endVisit();
    return store.canUndo;
  }, false);
}

// ---------------- side ----------------
const sideShown = () => { need('projMain'); return ['partMain', 'projMain'].filter(isShown).join(); };
/** The part of the Part side: shape, and the radius a link can give. */
const partNow = () => { const { shape, radius } = state.getClamped(); return [shape, radius]; };

for (const [hash, main, side, part] of [
  ['', 'partMain', 'part', ['straight', 1]], ['#shape=L&radius=2', 'partMain', 'part', ['L', 2]], ['#shape=L&project', 'partMain', 'part', ['L', 1]],
  ['#project', 'projMain', 'project', ['straight', 1]], ['#project&shape=L&radius=2', 'projMain', 'project', ['L', 2]],
  // like the mark, but not it
  ['#project=1&shape=L', 'partMain', 'part', ['L', 1]], ['#projects', 'partMain', 'part', ['straight', 1]], ['#Project', 'partMain', 'part', ['straight', 1]],
]) {
  check(`side: start at "${hash}": [shown, chosen, part]`, async () => {
    await start({ hash, stored: keep(TURN) });
    return [sideShown(), chosen('side'), partNow()];
  }, [main, side, part]);
}

check('side: the address follows the side: [Project chosen, a build ends there, Part chosen]', async () => {
  await start({ hash: '#shape=L&radius=2', stored: keep(TURN) });
  const hashes = [], note = () => hashes.push(address.hash);
  await pick('side', 'project');
  note();
  await answerAll();
  note();
  await pick('side', 'part');
  note();
  return hashes;
}, ['#project&shape=L&radius=2', '#project&shape=L&radius=2', '#shape=L&radius=2']);

check('side: the address changed by hand: [shown, shape] for a link and for a project, project untouched', async () => {
  await open(TURN);
  const seen = [], before = keptText();
  for (const hash of ['#shape=T', '#project&shape=T']) {
    address.hash = hash;
    onWindow('hashchange');
    await tick();
    seen.push([sideShown(), partNow()[0]]);
  }
  return [seen, keptText() === before];
}, [[['partMain', 'T'], ['projMain', 'T']], true]);

const rename = async (name) => { await use('projBtn'); await fill('pjName', name); await escape(); };
check('side: each side has its own steps: [undo in Project, after a new name], [name, stored, length] after undo, length after undo in Part, a reload', async () => {
  await start({ hash: '', stored: keep(TURN) });
  await answerAll();
  state.set({ lengthUnits: 5 });
  await pick('side', 'project');
  const can = [!need('undo').disabled];
  await rename('Shelf');
  can.push(!$('undo').disabled && need('projName').textContent.includes('Shelf'));
  await use('undo');
  const undone = [need('projName').textContent.includes('Desk'), kept().name, state.getClamped().lengthUnits];
  await pick('side', 'part');
  await use('undo');
  const length = state.getClamped().lengthUnits;
  await pick('side', 'project');
  await start();
  return [can, undone, length, [sideShown(), need('projName').textContent.includes('Desk')]];
}, [[false, true], [true, 'Desk', 5], 2, ['projMain', true]]);

/** New project, as it is offered: the fields stay as they are. */
const createProject = async (from) => { await use(from); await use('pjNewGo'); };
check('side: from nothing: [start box, project button], [fields], [focus in the plan area, start box, project button], stored', async () => {
  await open();
  const first = [isShown('pjStart'), isShown('projBtn')];
  await use('pjNewBtn');
  const fields = [need('pjNewName').value === text('pjDefaultName'), need('pjNewCols').value, need('pjNewRows').value];
  await use('pjNewGo');
  const { name, ...rest } = kept();
  return [first, fields, [need('planArea').contains(document.activeElement), isShown('pjStart'), isShown('projBtn')], [name === text('pjDefaultName'), rest]];
}, [[true, false], [true, '12', '8'], [true, false, true], [true, (({ name, ...rest }) => rest)(project())]]);

const SLANTED = { ...TURN, routes: [...TURN.routes, { id: 'r2', points: [[8, 1], [9, 3]] }] };
check('side: a damaged kept copy is untouched [at the start, by work in Part, by opening Project], [counts shown], the usable rest, its mark', async () => {
  const damaged = JSON.stringify(SLANTED, null, 1), untouched = []; // spaced as the page never writes it
  const note = () => untouched.push(keptText() === damaged);
  await start({ hash: '', stored: { 'uw-project': damaged } });
  note();
  state.set({ lengthUnits: 4 });
  await answerAll();
  note();
  await pick('side', 'project');
  note();
  const counts = isShown('pjStart') && need('pjStart').textContent.includes(text('pjKeptPart', { r: 1, p: 0, v: 0 }));
  await use('pjRestBtn');
  return [untouched, counts, kept(), storage.data['uw-project-saved']];
}, [[true, true, true], true, TURN, undefined]);
check('side: a kept copy of a newer version: [said, rest offered, copy offered, untouched]', async () => {
  await open({ ...TURN, version: 2 });
  const before = JSON.stringify({ ...TURN, version: 2 });
  return [need('pjStart').textContent.includes(text('pjKeptNewer')), !!$('pjRestBtn')?.shown, isShown('pjCopyBtn'), keptText() === before];
}, [true, false, true, true]);

/** Give the page a file, as the dialog of the browser does. `file`: what is different about it. */
async function chooseFile(value, file) {
  const content = JSON.stringify(value), input = need('pjFile');
  input.files = [{ name: 'a.json', size: content.length, text: async () => content, ...file }];
  input.fire('change');
  await settled();
}
const action = (value) => need('pjAskActs').querySelectorAll('[data-v]').find((b) => b.dataset.v === value && b.shown) ?? fault(`no ${value} in #pjAsk`);
const WAYS = {
  'New project': async () => { await use('projBtn'); await createProject('pjDlgNew'); },
  'Open file': () => chooseFile({ ...TWO, name: 'Other' }),
};
for (const [way, replace] of Object.entries(WAYS)) {
  check(`side: ${way} asks before unsaved work goes: for each answer [asked, old project there, undo there, dialog open, files]`, async () => {
    const seen = {};
    for (const reply of ['cancel', 'escape', 'go', 'save']) {
      await open(TURN);
      await rename('Shelf'); // a step that has to stay, or to go
      const before = keptText();
      await replace();
      const asked = isShown('pjAsk');
      await (reply === 'escape' ? escape() : use(action(reply)));
      await settled();
      const same = keptText() === before && need('projName').textContent.includes('Shelf');
      const saved = await Promise.all(files.map(async ({ name, blob }) => [name, await blob.text() === before]));
      seen[reply] = [asked, same, !need('undo').disabled, isShown('pjAsk'), saved];
    }
    return seen;
  }, {
    cancel: [true, true, true, false, []], escape: [true, true, true, false, []], go: [true, false, false, false, []],
    save: [true, false, false, false, [['Shelf.underware.json', true]]],
  });
  check(`side: ${way} does not ask when the project is in a file: [asked, replaced]`, async () => {
    await start({ hash: '#project', stored: { ...keep(TURN), 'uw-project-saved': '1' } });
    await replace();
    return [isShown('pjAsk'), kept().name !== 'Desk'];
  }, [false, true]);
}
check('side: a file of a newer version: [said, project untouched, project shown]', async () => {
  await open(TURN);
  const before = keptText();
  await chooseFile({ ...TWO, name: 'Other', version: 2 });
  return [isShown('pjAsk') && $('pjAsk').textContent.includes(text('pjNewerFile')), keptText() === before, need('projName').textContent.includes('Desk')];
}, [true, true, true]);

/** A project that is in a file: another one replaces it without a question. */
const openSaved = (value) => start({ hash: '#project', stored: { ...keep(value), 'uw-project-saved': '1' } });
const projectNow = () => [need('projName').textContent, kept().name, storage.data['uw-project-saved']];
check('side: a partly damaged file: [counts shown, untouched meanwhile], after Cancel, after "open the rest": [name, stored, in a file], what is stored', async () => {
  const seen = [];
  for (const reply of ['cancel', 'rest']) {
    await openSaved(TURN);
    await chooseFile({ ...SLANTED, name: 'Other' });
    seen.push([isShown('pjAsk') && $('pjAskText').textContent.includes(text('pjPartText', { r: 1, p: 0, v: 0 })), isDeepStrictEqual(kept(), TURN)]);
    await use(action(reply));
    await settled();
    seen.push(projectNow());
  }
  return [...seen, kept()];
}, [[true, true], ['Desk', 'Desk', '1'], [true, true], ['Other', 'Other', undefined], { ...TURN, name: 'Other' }]);
check('side: a name with markup from a file is a text: [shown as it is, elements made of it]', async () => {
  const name = '<img id="injected" src="x">Desk';
  await openSaved(TURN);
  await chooseFile({ ...TWO, name });
  await use('projBtn'); // the dialog has the name too
  return [need('projName').textContent === name, !!$('injected')];
}, [true, false]);
check('side: a file of 6 000 001 bytes: [said, times its text was asked for], project as before', async () => {
  let asked = 0;
  await openSaved(TURN);
  await chooseFile(null, { size: 6_000_001, text: async () => { asked++; return JSON.stringify({ ...TWO, name: 'Other' }); } });
  return [isShown('pjAsk') && $('pjAskText').textContent.includes(text('pjBadFile')), asked, projectNow()];
}, [true, 0, ['Desk', 'Desk', '1']]);
for (const [when, leaveFirst] of [['while a file is read', false], ['before a file is chosen in the open picker', true]]) {
  check(`side: the person goes to Part ${when}: [side, dialog open], project as before, also back in Project`, async () => {
    let give;
    await openSaved(TURN);
    if (leaveFirst) await pick('side', 'part');
    await chooseFile(null, { text: () => new Promise((done) => { give = () => done(JSON.stringify({ ...TWO, name: 'Other' })); }) });
    if (!leaveFirst) await pick('side', 'part');
    give?.(); // a file that is not taken need not be read
    await settled();
    const left = [sideShown(), $('pjAsk').open], before = kept().name;
    await pick('side', 'project');
    return [left, before, projectNow()];
  }, [['partMain', false], 'Desk', ['Desk', 'Desk', '1']]);
}

const noticed = (key) => isShown('notices') && $('notices').textContent.includes(text(key));
check('side: the notice that the project is not kept: before, after a change that the storage refuses, after one that it takes', async () => {
  await open(TURN);
  const seen = [noticed('pjNoStore')];
  for (const [refused, name] of [['uw-project', 'Shelf'], [null, 'Bench']]) {
    storage.refused = refused;
    await rename(name);
    seen.push(noticed('pjNoStore'));
  }
  return [seen, kept().name];
}, [[false, true, false], 'Bench']);
check('side: the notice that another tab changed the project: before, after, after its version is taken: name', async () => {
  await open(TURN);
  const seen = [noticed('pjOtherTab')];
  storage.data['uw-project'] = JSON.stringify({ ...TWO, name: 'Theirs' });
  onWindow('storage', { key: 'uw-project' });
  await tick();
  seen.push(noticed('pjOtherTab'));
  await answerTab('other');
  return [...seen, noticed('pjOtherTab'), need('projName').textContent];
}, [false, true, false, 'Theirs']);

check('side: what is said of a build in Part: nothing while Project is shown; back in Part, once that it is slow; nothing when it ends in Project', async () => {
  await start({ hash: '#shape=L', stored: keep(TURN) });
  const live = need('live'), slow = `${text('slowBuild')} ${text('stop')}`, said = [];
  const listen = async (action) => { said.push(await writtenIn(live, action)); };
  await pick('side', 'project');
  await listen(() => advance(6000)); // Stop is offered after 5 seconds
  await listen(async () => { await pick('side', 'part'); await advance(6000); });
  await pick('side', 'project');
  await listen(answerAll);
  return isDeepStrictEqual(said, [[], [slow], []]) || said;
}, true);

// a hidden view has no size, and a camera set for no size has no place, not even later
check('side: a part that was built while Project was shown is in view afterwards: the camera has a place, after a start in Project, after a start in Part', async () => {
  const seen = [];
  for (const hash of ['#project&shape=L', '#shape=L']) {
    await start({ hash, stored: keep(TURN) });
    someFrames();
    await pick('side', 'project');
    someFrames();
    await answerAll();
    someFrames();
    await pick('side', 'part');
    drawn = [];
    someFrames();
    seen.push(lastDrawing('partMain').camera.every(Number.isFinite));
  }
  return seen;
}, [true, true]);

check('side: the pictures of the gallery are made while Part is shown: jobs in Part, in Project, in Add part, in Project again, back in Part', async () => {
  // a board without parts: the parts of a project have pictures of their own
  await start({ hash: '#shape=L', stored: keep(project()) });
  await answerAll();
  await advance(2000);
  const waiting = [jobs.length];
  await pick('side', 'project');
  await answer(jobs.shift()); // the one that had begun
  await advance(2000);
  waiting.push(jobs.length);
  await use('pjAdd');
  waiting.push(jobs.length);
  await answerAll();
  await escape();
  await advance(2000);
  waiting.push(jobs.length);
  await pick('side', 'part');
  await advance(2000);
  waiting.push(jobs.length);
  return waiting;
}, [1, 0, 1, 0, 1]);

// ---------------- plan ----------------
const routes = () => kept().routes.map((r) => r.points);
const route = (n) => text('pjRouteN', { n });
const planFocused = () => document.activeElement === $('plan');
/** A project of the person's own, from the box of "No project": the plan has the focus, the cursor is at (0,0). */
const emptyBoard = async () => { await open(); await createProject('pjNewBtn'); };
/** Go to the plan as Tab does, and to a cell from the one the cursor is on. */
async function toCell(column, row, [fromColumn, fromRow] = [0, 0]) {
  reach(need('plan'));
  await (column < fromColumn ? left(fromColumn - column) : right(column - fromColumn));
  await (row < fromRow ? up(fromRow - row) : down(row - fromRow));
}
const drawBend = async () => {
  await right(1); await down(1); await plan('Enter');
  await down(4); await right(5);
};

check('plan: a route is drawn: [said at the start, on the way, at the end], [routes before the end, after], [parts, focus, selected], undo, redo', async () => {
  await emptyBoard();
  await toCell(1, 1);
  const said = [(await hear(() => plan('Enter'))).includes(text('pjSayStart', { c: 2, r: 2 }))];
  said.push((await hear(async () => { await down(4); await right(5); })).includes(text('pjSayLen', { c: 7, r: 6, n: 10 })));
  const stored = [routes()];
  said.push((await hear(() => plan('Enter'))).includes(text('pjSayEnd', { a: route(1), n: 10 })));
  stored.push(routes());
  const after = [/\b3\b/.test(need('pjParts').textContent), planFocused(), isShown('pjSel') && $('pjSel').textContent.includes(route(1))];
  const undone = [(await hear(undoKey)).includes(text('pjSayUndo')), routes()];
  const redone = [(await hear(redoKey)).includes(text('pjSayRedo')), routes()];
  return [said, stored, after, undone, redone];
}, [[true, true, true], [[], [BEND]], [true, true, true], [true, []], [true, [BEND]]]);

for (const [way, remove] of [['the Delete key', () => plan('Delete')], ['the button', () => useEntry('act:delete')]]) {
  check(`plan: a route is selected and deleted with ${way}: [mode, selected, deleted], left, focus on the plan`, async () => {
    await open(TWO);
    const mode = chosen('planMode');
    await toCell(8, 2);
    const selected = (await hear(() => plan('Enter'))).includes(text('pjSelected', { a: route(2) }));
    const deleted = (await hear(remove)).includes(text('pjSayDeleted', { a: route(2) }));
    return [[mode, selected, deleted], kept().routes.map((r) => r.id), planFocused()];
  }, [['select', true, true], ['r1'], true]);
}

/** TURN with its route selected. */
const selectedTurn = async () => { await open(TURN); await toCell(1, 1); await plan('Enter'); };
check('plan: an end is moved: [stored before Enter, focus], after it, after one undo', async () => {
  await selectedTurn();
  await useEntry('act:end');
  await right(2);
  const before = [isDeepStrictEqual(kept(), TURN), planFocused()];
  await plan('Enter');
  const moved = routes();
  await undoKey();
  return [before, moved, isDeepStrictEqual(kept(), TURN)];
}, [[true, true], [[[1, 1], [1, 5], [8, 5]]], true]);
for (const [way, leave] of [['moved there and back', async () => { await left(2); await plan('Enter'); }], ['given up with Escape', () => plan('Escape')]]) {
  check(`plan: an end ${way}: [writes, undo]`, async () => {
    await selectedTurn();
    await useEntry('act:end');
    await right(2);
    await leave();
    return [writesOf('uw-project'), !need('undo').disabled];
  }, [0, false]);
}
check('plan: a stretch is moved sideways, and the one beside it follows', async () => {
  await selectedTurn();
  await useEntry('act:stretch');
  await right(2);
  await plan('Enter');
  return routes();
}, [[[3, 1], [3, 5], [6, 5]]]);

check('plan: a finger on the plan: is it kept from the browser, with a field that had the focus, with the plan that had it; focus after each', async () => {
  await open(TURN);
  const touch = (el) => { reach(el); return [need('plan').fire('touchstart').defaultPrevented, document.activeElement === el]; };
  return [touch(await inView(need('pjSettings').querySelector('[data-key=wallHeight] input[type=number]'))), touch($('plan'))];
}, [[true, false], [true, true]]);
check('plan: an open route is dropped by Escape: [said, writes]; by undo, which undoes nothing else: routes, then again', async () => {
  await open(project());
  await toCell(0, 0);
  await plan('Enter');
  await right(3);
  const dropped = [(await hear(() => plan('Escape'))).includes(text('pjSayDropped')), writesOf('uw-project')];
  await plan('Enter');
  await left(3);
  await plan('Enter');
  await down(3);
  await plan('Enter');
  await right(2);
  await undoKey();
  const first = kept().routes.length;
  await undoKey();
  return [dropped, first, kept().routes.length];
}, [[true, 0], 1, 0]);

check('plan: another stretch chosen while one is being moved ends that move: [still open, writes, chosen], then the other one moves', async () => {
  await selectedTurn();
  await useEntry('act:stretch');
  await right(2);
  await useEntry('stretch:1');
  const ended = [isShown('planStep'), writesOf('uw-project'), need('pjSel').querySelector('output').textContent];
  await useEntry('act:stretch');
  await up(1);
  await plan('Enter');
  return [ended, routes()];
}, [[false, 0, '2 / 2'], [[[1, 1], [1, 4], [6, 4]]]]);
check('plan: Delete in the panel while a new route is open drops that and nothing else: [said, still open, writes], routes', async () => {
  await selectedTurn();
  await pick('planMode', 'draw');
  await toCell(8, 1, [1, 1]);
  await plan('Enter');
  await right(2);
  const said = await hear(() => useEntry('act:delete'));
  return [[said.includes(text('pjSayDropped')), isShown('planStep'), writesOf('uw-project')], routes()];
}, [[true, false, 0], [BEND]]);

/** Send a pointer event to the middle of a cell. Every element has the same size here, so the plan fills its box. */
async function pointer(type, [column, row]) {
  const [x, y, width, height] = need('plan').getAttribute('viewBox').split(' ').map(Number), box = $('plan').getBoundingClientRect();
  $('plan').fire(`pointer${type}`, {
    pointerId: 1, pointerType: 'mouse', button: 0,
    clientX: (((column + 0.5) * 28 - x) / width) * box.width, clientY: (((row + 0.5) * 28 - y) / height) * box.height,
  });
  await tick();
}
for (const [what, cell, make] of [
  ['a handle', [6, 5], async () => { reach(need('plan')); await drawBend(); }],
  ['a placed part', [0, 0], async () => { await use('pjAdd'); await useEntry('add:s'); }],
]) {
  check(`plan: undo while ${what} is held ends the drag: [selected before, after], [routes, parts, still open]`, async () => {
    await open(project());
    await make();
    await plan('Enter');
    await pick('planMode', 'select');
    const isSelected = () => !need('pjSel').textContent.includes(text('pjSelNone')), selected = [isSelected()];
    await pointer('down', cell);
    await undoKey();
    selected.push(isSelected());
    for (const type of ['move', 'up']) await pointer(type, [8, 6]);
    return [selected, [kept().routes, kept().parts, isShown('planStep')]];
  }, [[true, false], [[], [], false]]);
}

check('plan: a part is placed, moved and turned: [dialog closed, focus], [placed, moved, turned are said], stored after each', async () => {
  await open(project());
  await use('pjAdd');
  await useEntry('add:s');
  const after = [!isShown('pjAddDlg'), planFocused()];
  await right(5);
  await down(5);
  await plan('r');
  const said = [saysOf(await hear(() => plan('Enter')), 'pjSayPlaced', { c: 6, r: 6 })], stored = [kept().parts];
  said.push(saysOf(await hear(() => plan('ArrowRight', 1, { shiftKey: true })), 'pjSayMoved', { c: 7, r: 6 }));
  stored.push(kept().parts);
  said.push(saysOf(await hear(() => plan('R')), 'pjSayTurned', { deg: 180 }));
  stored.push(kept().parts);
  return [after, said, stored];
}, [[true, true], [true, true, true], [[[5, 5], 1], [[6, 5], 1], [[6, 5], 2]].map(([cell, turn]) => [{ id: 'p1', cell, turn, params: { shape: 'S' } }])]);
check('plan: a new part has the width and height of the project', async () => {
  await open(project([], {}, { width: 2, wallHeight: 30 }));
  await use('pjAdd');
  await useEntry('add:s');
  await plan('Enter');
  const { shape, widthUnits, wallHeight } = kept().parts[0].params;
  return [shape, widthUnits, wallHeight];
}, ['S', 2, 30]);

/** The text of an element with the texts that describe it. */
const described = (el) => [el, ...(el.getAttribute('aria-describedby') ?? '').split(/\s+/).map($)].map((x) => x?.textContent ?? '').join(' ');
check('plan: the things of a crossing one after the other, then a choice: selected, [refused row: off, reason, choice before, writes], [chosen, focus], stored', async () => {
  await open(CROSS);
  await toCell(5, 4);
  const selected = [];
  for (const name of [route(1), route(2), text('pjCrossing', { c: 6, r: 5 })]) {
    await plan('Enter');
    selected.push(need('pjSel').textContent.includes(name));
  }
  const isChosen = (key) => entry(key).getAttribute('aria-checked') === 'true';
  reach(await inView(entry('choice:joined'))).press('ArrowDown');
  await tick();
  const first = entry('choice:first');
  const refused = [document.activeElement === first, first.getAttribute('aria-disabled'), described(first).includes(text('pjWhyWide')), isChosen('choice:joined'), writesOf('uw-project')];
  first.press('ArrowDown');
  await tick();
  return [selected, refused, [isChosen('choice:second'), document.activeElement === entry('choice:second')], kept().crossings];
}, [[true, true, true], [true, 'true', true, true, 0], [true, true], [{ cell: [5, 4], under: 'r2', over: 'r1', along: 'column' }]]);

/** Numbers of `got` that are not those of `want`, within a thousandth. */
const near = (got, want) => got.length === want.length && got.every((x, i) => Math.abs(x - want[i]) < 1e-3);
check('plan: left is left: [parts drawn], those that lie elsewhere, parts turned or mirrored inside', async () => {
  await open(MIXED);
  need('plan');
  const parts = need('planArea').querySelectorAll('[data-part]');
  const wrong = Object.entries({
    p1: [1, 0, 0, 1, 154, 140], p2: [0, -1, 1, 0, 28, 42], p3: [-1, 0, 0, 1, 280, 28],
    'straight@7,3,0:1,2,right': [1, 0, 0, 1, 210, 84], 'straight@8,5,2:1,2,right': [-1, 0, 0, -1, 238, 168],
  }).flatMap(([id, want]) => {
    const transform = parts.find((g) => g.dataset.part === id)?.getAttribute('transform') ?? 'none';
    return near(transform.replace(/^matrix\(|\)$/g, '').split(/[\s,]+/).map(Number), want) ? [] : [`${id}: ${transform}`];
  });
  const inside = parts.flatMap((g) => g.querySelectorAll('[transform]').filter((el) => !el.closest('.sign')).map(() => g.dataset.part));
  return [new Set(parts.map((g) => g.dataset.part)).size, parts.length, wrong, inside];
}, [7, 7, [], []]);

// ---------------- list ----------------
const dialogName = (dialog) => dialog.getAttribute('aria-label') || (dialog.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => $(id)?.textContent ?? '').join('').trim();
/** The message above Send, '' when it is not shown. */
const sentText = () => (isShown('pjSentRow') ? $('pjSentRow').querySelector('p').textContent : '');
/** Goes from an empty board to the print list. After every step the focus is somewhere useful, and a step that changes
 *  the project or the selection says so. `visit` is what is done between the selection and the next part. */
async function journey({ visit, redo }) {
  const faults = [];
  const step = async (name, act, quiet = false) => {
    const said = await hear(act), where = lost();
    if (!quiet && !said) faults.push(`${name}: nothing is said`);
    if (where) faults.push(`${name}: ${where}`);
    for (const dialog of document.querySelectorAll('dialog[open]')) if (!dialogName(dialog)) faults.push(`${name}: ${nameOf(dialog)} has no name`);
  };
  await open();
  await step('new project', () => use('pjNewBtn'), true);
  await step('create', () => use('pjNewGo'), true);
  for (const id of ['pjPartsList', 'pjSend']) need(id);
  await step('draw', drawBend);
  await step('end the route', () => plan('Enter'));
  await step('Select', () => pick('planMode', 'select'), true);
  await step('select the route', async () => { reach($('plan')); await plan('Enter'); });
  await visit?.(step);
  await step('Add part', () => use('pjAdd'), true);
  await step('choose the hub', () => useEntry('add:hub'), true);
  await step('place it', async () => { await right(3); await up(3); await plan('Enter'); });
  const placed = kept().parts.map(({ cell, params }) => [cell, params.shape]);
  await step('undo', undoKey);
  if (redo) await step('redo', redoKey);
  let asked;
  await step('send', async () => { await use('pjSend'); asked = isShown('pjAsk'); });
  if ($('toast').textContent) faults.push('send: the toast says something too');
  return { faults, placed, asked, said: sentText() };
}
check('list: from an empty board to the print list by keyboard: faults, hub placed, asked, said, quantities', async () => {
  const { faults, placed, asked, said } = await journey({ redo: true });
  return [faults, placed, asked, said.includes(text('pjSent', { n: 4 })), list().map((x) => x.qty)];
}, [[], [[[9, 2], 'hub']], false, true, [1, 1, 1, 1]]);

/** The parts of LONG as links give them back. */
const LONG_PARTS = { straight: { lengthUnits: 1 }, left: { cornerEnd: 'left' }, right: { cornerEnd: 'right' } };
const partOf = ({ hash }) => (hash === 'shape=holder&holderMount=1&holderSlots=111' ? 'holder'
  : Object.keys(LONG_PARTS).find((key) => isDeepStrictEqual(clampParams(state.fromHash(hash)), clampParams(LONG_PARTS[key]))) ?? hash);
const summary = (items) => [
  items.map((x) => `${x.qty} ${partOf(x)}`).sort(), items.every((x) => x.name.startsWith('Desk · ')), new Set(items.map((x) => x.id)).size,
];
/** Press Send and answer the question. */
const send = async (reply) => { await use('pjSend'); await use(action(reply)); await settled(); };
const LONG_ITEMS = ['1 holder', '1 left', '1 right', '10 straight', '50 straight'];
check('list: a sending names what is wrong and is one write: [problems, missing, place], writes after cancel, then [writes, items] when sent, added and replaced, old items left', async () => {
  await open(LONG);
  need('pjSend');
  await use('pjSend');
  const question = need('pjAsk').textContent;
  const named = [text('pjSendProblems', { n: 1 }), text('pjSendMissing', { n: 1 }), text('pjAt', { c: 3, r: 3 })].map((part) => question.includes(part));
  await use(action('cancel'));
  const cancelled = writesOf('uw-printlist'), seen = [];
  let old = [];
  for (const reply of ['send', 'add', 'replace']) {
    old = list().map((x) => x.id);
    const before = writesOf('uw-printlist');
    await send(reply);
    seen.push([writesOf('uw-printlist') - before, ...summary(list())]);
  }
  return [named, cancelled, seen, list().filter((x) => old.includes(x.id)).length];
}, [[true, true, true], 0, [
  [1, LONG_ITEMS, true, 5], [1, [...LONG_ITEMS, ...LONG_ITEMS].sort(), true, 10], [1, LONG_ITEMS, true, 5],
], 0]);

check('list: after Send, and after a second sending, which had to ask: each [message, that the snaps are not in it, toast, way to the list, focus], times it was written then', async () => {
  await open(TURN);
  const noSnaps = t('pjSnapsSent').split('{list}')[0], sent = text('pjSent', { n: 3 });
  const look = () => [sentText().split(sent).length - 1, sentText().split(noSnaps).length - 1, $('toast').textContent, need('pjToList').shown && $('pjToList').textContent.trim() === text('pjToList'), nameOf(document.activeElement)];
  await hear(() => use('pjSend'));
  const first = look(), written = await writtenIn(need('pjSentRow').querySelector('p'), () => hear(() => send('add')));
  return [first, look(), written.length];
}, [[1, 1, '', true, '#pjSend'], [1, 0, '', true, '#pjSend'], 1]);
const toList = async (button) => { await use(button); const isOpen = $('listDlg').open; await escape(); return isOpen; };
for (const [what, act, want] of [
  ['its close button', () => use('pjSentX'), [false, undefined, '#pjSend']], ['its button for the list, which is then closed', () => toList('pjToList'), [false, true, '#pjSend']],
  ['the list button of the top bar, and the list is then closed', () => toList('listBtn'), [false, true, '#listBtn']], ['undo', () => use('undo'), [false, undefined, '#redo']],
  ['a sending that the browser refuses', async () => { storage.refused = 'uw-printlist'; await send('add'); }, [false, undefined, '#pjSend']],
  ['a visit to Part, which leaves it there', async () => { await pick('side', 'part'); await pick('side', 'project'); }, [true, undefined, 'project']],
]) {
  check(`list: the message after Send and ${what}: [still there, list was open, focus]`, async () => {
    await open(TURN);
    await rename('Shelf'); // the only step there is to undo
    await hear(() => use('pjSend'));
    if (!sentText()) fault('there is no message after Send');
    const isOpen = await act();
    await advance(200); // a text that was still to come
    return [isShown('pjSentRow'), isOpen, nameOf(document.activeElement)];
  }, want);
}
check('list: the message after Send, closed by its button: does the focus go to Send without moving the panel', async () => {
  await open(TURN);
  await hear(() => use('pjSend'));
  await use('pjSentX');
  return [nameOf(document.activeElement), document.focusOptions?.preventScroll];
}, ['#pjSend', true]);
check('list: the language is changed after Send: message, that the snaps are not in it, something left of the language before', async () => {
  await open(TURN);
  await hear(() => use('pjSend'));
  const noSnaps = () => t('pjSnapsSent').split('{list}')[0], places = sentText().split(noSnaps())[1] || fault('the places for snaps are not said');
  await pick('lang', 'it');
  await advance(200);
  return [sentText().includes(text('pjSent', { n: 3 })), sentText().includes(noSnaps()), sentText().includes(places)];
}, [true, true, false]);
check('list: a double click on Send: [question, items, writes]; question after one more click later', async () => {
  await open(TURN);
  const click = async (detail) => { reach(need('pjSend')).fire('click', { detail }); await tick(); };
  await click(1);
  await click(2);
  const seen = [isShown('pjAsk'), list().length, writesOf('uw-printlist')];
  if (!seen[0]) { await advance(2000); await click(1); }
  return [seen, isShown('pjAsk')];
}, [[false, 3, 1], true]);
check('list: the second click of a double click on an answer of the question before Send: [question, items] for each answer, after a single click', async () => {
  await open(TURN);
  await use('pjSend');
  await advance(2000);
  await use('pjSend');
  const click = async (value, detail) => { action(value).fire('click', { detail }); await settled(); return [isShown('pjAsk'), list().length]; }, seen = [];
  for (const value of ['add', 'replace', 'cancel']) seen.push(isShown('pjAsk') ? await click(value, 2) : 'no question');
  return [seen, isShown('pjAsk') && await click('add', 1)];
}, [[[true, 3], [true, 3], [true, 3]], [false, 6]]);

const OWN = { id: 'own', name: 'Elbow', hash: 'shape=L&radius=2', qty: 1, at: 1 };
const withList = (value, items) => start({ hash: '#project', stored: { ...keep(value), 'uw-printlist': JSON.stringify(items) } });
for (const [what, id, button, side = 'project'] of [
  ['the question before Send', 'pjAsk', 'pjSend'], ['the project details', 'pjDlg', 'projBtn'], ['First steps', 'helpDlg', 'helpBtn'],
  ['the print list', 'listDlg', 'listBtn'], ['the gallery', 'gallery', 'partBtn', 'part'],
]) {
  check(`list: a press beside ${what}: is it still open after the second click of a double click, after a single click; items in the list`, async () => {
    await withList(TURN, [OWN]);
    await pick('side', side);
    reach(need(button)).fire('click', { detail: 1 });
    await tick();
    if (!isShown(id)) fault(`#${id} is not open`);
    const seen = [];
    for (const detail of [2, 1]) {
      need(id).fire('pointerdown');
      need(id).fire('pointerup');
      need(id).fire('click', { detail });
      await settled();
      seen.push(isShown(id));
    }
    return [...seen, list().length];
  }, [true, false, 1]);
}
check('list: replace leaves what another tab added while the question was open: [the item before, the one of the other tab, items]', async () => {
  await withList(TURN, [OWN]);
  await use('pjSend');
  storage.data['uw-printlist'] = JSON.stringify([OWN, { ...OWN, id: 'theirs' }]);
  onWindow('storage', { key: 'uw-printlist' });
  await use(action('replace'));
  await settled();
  const ids = list().map((x) => x.id);
  return [ids.includes('own'), ids.includes('theirs'), ids.length];
}, [false, true, 4]);
check('list: later changes stay on their side: [items sent, list after a wider project, project after an item is removed, items left]', async () => {
  await open(TURN);
  await use('pjSend');
  const sent = storage.data['uw-printlist'], items = list();
  await fill(need('pjSettings').querySelector('[data-key=width]')?.querySelector('input') ?? fault('no width in #pjSettings'), 2);
  const listStays = kept().settings.width === 2 && storage.data['uw-printlist'] === sent, before = keptText();
  await use('listBtn');
  await useEntry(`remove:${items[0].id}`);
  return [items.length, listStays, keptText() === before, list().length];
}, [3, true, true, 2]);
/** Type a wall height in this group and go to `target`, as Tab or a press does: the value is given while nothing has the
 *  focus, and `target` was chosen before. Gives the height stored, and whether `target` was there until the end of the press. */
async function typeAndGo(group, target, isPress) {
  const field = reach(await inView(document.querySelector(`#${group} [data-key=wallHeight] input[type=number]`) ?? fault(`no wall height in #${group}`)));
  field.value = 30;
  if (isPress) target.fire('pointerdown');
  field.blur();
  field.fire('change');
  const { settings, routes: [first] } = kept(), stored = group === 'pjSel' ? first.wallHeight : settings.wallHeight;
  target.focus();
  if (isPress) await advance(100);
  const stayed = target.isConnected;
  if (isPress) { target.fire('pointerup'); target.click(); }
  await advance(1);
  return [stored, stayed];
}
for (const group of ['pjSel', 'pjSettings']) {
  check(`list: a height typed in #${group}, then Tab and a press on a row: each [stored at once, target stays, focus], then [selected, wall in the parts list]`, async () => {
    const seen = [];
    for (const isPress of [false, true]) {
      await open(TWO);
      await useEntry('route:r1');
      const went = await typeAndGo(group, await inView(entry('route:r2')), isPress);
      seen.push([...went, document.activeElement.dataset.focus]);
    }
    return [...seen, [need('pjSelBody').textContent.includes(route(2)), need('pjPartsList').textContent.includes('30 mm')]];
  }, [[30, true, 'route:r2'], [30, true, 'route:r2'], [true, true]]);
}
check('list: parts that look different have different names: [rows], [items], the name of a place', async () => {
  const jog = project([[[2, 1], [2, 2], [3, 2], [3, 3], [3, 4]], [[6, 1], [6, 2]], [[8, 1], [8, 2]], [[11, 1], [11, 2], [10, 2], [10, 3], [10, 4]]], {}, { turns: 'sharp', longest: 2 });
  jog.routes[2].closeEnd = true;
  await open(jog);
  // the last route is the mirror of the first: its corners do not fit in the place of the others
  const corners = [text('pjToRight', { a: text('pOL') }), text('pjToLeft', { a: text('pOL') })], names = [...corners, text('shStraight'), text('pjClosedOne', { a: text('shStraight') })].sort(), rows = need('pjPartsList').querySelectorAll('summary b').map((b) => b.textContent);
  await use('pjSend');
  const corner = need('pjPartsList').querySelectorAll('details.litem').find((row) => row.querySelector('b').textContent === corners[0]) ?? fault('no open corner in the list');
  await use(corner.querySelector('summary'));
  await use(need('pjPartsList').querySelectorAll('.places button')[0]);
  return [isDeepStrictEqual([...new Set(rows)].sort(), names), isDeepStrictEqual([...new Set(list().map((x) => x.name))].sort(), names.map((name) => `Desk · ${name}`)), need('pjSelBody').querySelector('b').textContent === corners[0]];
}, [true, true, true]);
for (const reply of ['add', 'replace']) {
  check(`list: a list that the browser refuses, after "${reply}": [said, stored as before, items in the dialog, number in the bar]`, async () => {
    await withList(TURN, [OWN]);
    const before = storage.data['uw-printlist'];
    need('pjSend');
    storage.refused = 'uw-printlist';
    await send(reply);
    const said = need('toast').textContent.includes(text('pjNotSent')), number = need('listCount').textContent;
    await use('listBtn');
    return [said, storage.data['uw-printlist'] === before, need('listBody').querySelectorAll('.litem').length, number];
  }, [true, true, 1, '1']);
}

// ---------------- edit ----------------
/** An L in Part with one step, then the project. */
async function openBeside(value) {
  await start({ hash: '#shape=L&radius=2', stored: keep(value) });
  await answerAll();
  state.set({ radius: 3 });
  await answerAll();
  await pick('side', 'project');
  need('pjPartsList');
}
/** Open the row of a part and press the button with this data-focus in it. */
async function visit(row, button) {
  const summary = await inView(entry(`row:${row}`));
  if (!summary.closest('details').open) await use(summary);
  await useEntry(button);
  need('pjBack');
}
const visitTwins = () => visit(TWIN[0], `edit:${TWIN[0]}`);
const inputs = (key) => need('controls').querySelectorAll('[data-key]').filter((el) => el.dataset.key === key && el.shown).flatMap((el) => el.querySelectorAll('input'));
const setWall = (mm) => fill(inputs('wallThickness').find((el) => el.type === 'number') ?? fault('no field for the wall thickness'), mm);
const switchLatches = async () => use(await inView(inputs('latches')[0] ?? fault('no switch for the latches')), ' ');
const THICK = TWIN.map((part) => ({ part, wallThickness: 3 }));
const edits = () => kept().edits.toSorted((a, b) => (a.part < b.part ? -1 : 1));

check('edit: a row: [shown, chosen, notice], stored at once, then both changes; back: [shown, focus on the plan]; undone, done again', async () => {
  await openBeside(TWO);
  await visitTwins();
  const there = [sideShown(), chosen('side'), need('notices').textContent.includes(text('pjBanner', { name: 'Desk', n: 2 }))];
  await setWall(3);
  const first = edits();
  await switchLatches();
  const both = edits();
  await use('pjBack');
  const back = [sideShown(), planFocused()];
  await use('undo');
  const undone = edits();
  await use('redo');
  return [there, first, both, back, undone, isDeepStrictEqual(edits(), both)];
}, [['partMain', 'part', true], THICK, THICK.map((edit) => ({ ...edit, latches: false })), ['projMain', true], [], true]);
/** The gaps in the two long walls of an upright straight on the plan, in mm: [x of the wall, from, to]. */
function wallGaps(id) {
  const el = need('plan').querySelectorAll('[data-part]').find((g) => g.dataset.part === id) ?? fault(`${id} is not drawn`);
  const [a, b, c, d, e, f] = el.getAttribute('transform').match(/-?[\d.]+/g).map(Number), walls = new Map();
  for (const [, ...ends] of el.querySelector('.edge').getAttribute('d').matchAll(/M(\S+) (\S+?)L(\S+) ([^\sM]+)/g)) {
    const [x, y, x2, y2] = ends.map(Number), at = [a * x + c * y + e, a * x2 + c * y2 + e].map((n) => +n.toFixed(2));
    if (at[0] === at[1]) walls.set(at[0], [...(walls.get(at[0]) ?? []), [b * x + d * y + f, b * x2 + d * y2 + f].sort((p, q) => p - q)]);
  }
  return [...walls].flatMap(([x, lines]) => lines.sort((p, q) => p[0] - q[0]).slice(1).map(([to], i) => [x, lines[i][1], to].map((n) => +n.toFixed(2))));
}
check('edit: an exit on a row whose second part is the reverse of the first: gaps in the walls drawn, first and second part; Selection says it', async () => {
  await openBeside(project([], { routes: [{ id: 'r1', points: BEND, closeStart: true }, { id: 'r2', points: [[8, 1], [8, 3]], closeEnd: true }] }));
  await visitTwins();
  await useEntry('exit:L:0');
  await use('pjBack');
  const gaps = TWIN.map(wallGaps);
  await useEntry(`place:${TWIN[1]}`);
  return [...gaps, need('pjSelBody').textContent.includes(text('pjCutsN', { e: 1, o: 0 }))];
}, [[[28.8, 49.5, 62.5]], [[251.2, 77.5, 90.5]], true]);
check('edit: a height typed for the first of two equal routes, then at once the row that was drawn before it: by Tab and by a press, each [height, notice for one part, edits after an exit]', async () => {
  const seen = [], row = 'straight@1,1,0:1,4,none';
  for (const isPress of [false, true]) {
    await openBeside(project([[[1, 1], [1, 4]], [[4, 1], [4, 4]]]));
    await use(await inView(entry(`row:${row}`)));
    await useEntry('route:r1');
    const [height] = await typeAndGo('pjSel', await inView(entry(`edit:${row}`)), isPress);
    if (!isPress) await use(document.activeElement);
    const notice = need('notices').textContent.includes(text('pjBannerOne', { name: 'Desk' }));
    await useEntry('exit:L:0');
    seen.push([height, notice, edits()]);
  }
  return seen;
}, Array(2).fill([30, true, [{ part: 'straight@1,1,0:1,4,none', exits: [[-1, 2, 3]] }]]));
check('edit: one place: notice, stored, rows afterwards', async () => {
  await openBeside(TWO);
  await visit(TWIN[0], `one:${TWIN[1]}`);
  const notice = need('notices').textContent.includes(text('pjBannerOne', { name: 'Desk' }));
  await setWall(3);
  await use('pjBack');
  return [notice, edits(), need('pjPartsList').querySelectorAll('[data-focus]').filter((el) => el.dataset.focus.startsWith('row:')).length];
}, [true, [THICK[1]], 4]);
check('edit: the part of the Part side after a visit: [shape, radius], wall; after undo', async () => {
  await openBeside(TWO);
  await visitTwins();
  await setWall(3);
  await use('pjBack');
  await pick('side', 'part');
  const after = [partNow(), state.getClamped().wallThickness];
  await use('undo');
  return [...after, partNow()];
}, [['L', 3], 2, ['L', 2]]);
check('edit: a change made and taken back by hand: edits, [undo, redo] as before the visit', async () => {
  await openBeside(TWO);
  await pick('planMode', 'draw');
  await toCell(0, 0);
  await plan('Enter');
  await right(2);
  await plan('Enter');
  await undoKey();
  await visitTwins();
  await switchLatches();
  await switchLatches();
  await use('pjBack');
  return [kept().edits, [!need('undo').disabled, !need('redo').disabled]];
}, [[], [false, true]]);
check('edit: a reload during a visit: shown, edits kept, undo, notices', async () => {
  await openBeside(TWO);
  await visitTwins();
  await setWall(3);
  await start();
  return [sideShown(), edits(), !need('undo').disabled, need('notices').textContent.trim()];
}, ['projMain', THICK, false, '']);

check('edit: what the project sets is fixed: controls that are not off, controls that are, gallery opened by G, project untouched', async () => {
  await openBeside(TWO);
  await visitTwins();
  const found = (key) => (inputs(key).length ? inputs(key) : fault(`no control ${key}`));
  const free = ['widthUnits', 'lengthUnits', 'wallHeight', 'capStart', 'capEnd'].filter((key) => !found(key).every((el) => el.disabled));
  const off = ['wallThickness', 'floorThickness', 'latches'].filter((key) => found(key).some((el) => el.disabled));
  const before = keptText();
  document.body.press('g');
  await tick();
  const gallery = need('gallery').open;
  if (gallery) $('gallery').close();
  // every control, key, preset and press in the 3D view ends in one of these two
  state.set({ wallHeight: 40 });
  state.set({ shape: 'X' });
  state.load({ shape: 'L' });
  await tick();
  return [free, off, gallery, keptText() === before];
}, [[], [], false, true]);
check('edit: a part placed by hand changes in all but its shape: project untouched by another shape, stored after another direction', async () => {
  await openBeside(MIXED);
  await visit('p2', 'one:p1');
  const before = keptText();
  state.set({ shape: 'Y' });
  await tick();
  const same = keptText() === before;
  state.set({ offsetDir: 'right' });
  await tick();
  return [same, kept().parts.map((p) => p.params)];
}, [true, [{ shape: 'S', offsetDir: 'right' }, { shape: 'S' }, { shape: 'hook' }]]);

check('edit: link, favourite and list item hold the part shown: [end of the link, "project" in it], favourite, item, project untouched', async () => {
  await openBeside(TWO);
  await visitTwins();
  await setWall(3);
  await answerAll();
  const before = keptText();
  await use('share');
  const link = copied.at(-1) ?? fault('no link was copied');
  await use('favBtn');
  starred += writesOf('uw-favourites');
  await use('addList');
  return [
    [link.slice(link.indexOf('#')), link.includes('project')],
    JSON.parse(storage.data['uw-favourites']).map((x) => x.hash), list().map((x) => x.hash), keptText() === before,
  ];
}, [['#lengthUnits=3&wallThickness=3', false], ['lengthUnits=3&wallThickness=3'], ['lengthUnits=3&wallThickness=3'], true]);

check('edit: the whole journey by keyboard, with a part made thicker on the way: faults, edit stored, asked, said, parts sent', async () => {
  const id = 'straight@3,5,3:1,4,none';
  const { faults, asked, said } = await journey({ visit: async (step) => {
    await step('open a part', () => visit(id, `edit:${id}`), true);
    await step('make it thicker', () => setWall(3), true); // the field says its own value
    await step('go back', () => use('pjBack'), true);
  } });
  return [faults, edits(), asked, said.includes(text('pjSent', { n: 3 })), list().map((x) => x.hash).sort()];
}, [[], [{ part: 'straight@3,5,3:1,4,none', wallThickness: 3 }], false, true, ['lengthUnits=3', 'lengthUnits=4&wallThickness=3', 'shape=L']]);

// ---------------- view ----------------
/** MIXED with all pictures made, those of the gallery too, so that every job from here on is one of the assembled view. */
async function readyForView() {
  await open(MIXED);
  need('viewKind');
  await advance(2000);
  await answerAll();
}
const ROWS = [[2, { shape: 'S' }], [2, {}], [2, { cornerEnd: 'right' }], [1, { shape: 'hook' }]]; // number, parameters
const rowOf = (job) => ROWS.findIndex(([, params]) => isDeepStrictEqual(clampParams(job.params), clampParams(params)));
const nextJob = async () => { await tick(); return jobs.shift() ?? fault('no part is asked for'); };

check('view: one build for each different part, one at a time: rows asked for, [jobs beside each], count after the first, instances, [busy], jobs when opened again', async () => {
  await readyForView();
  await pick('viewKind', '3d');
  const rows = [], beside = [];
  let counted = false;
  for (let i = 0; i < ROWS.length; i++) {
    const job = await nextJob();
    rows.push(rowOf(job));
    beside.push(jobs.length);
    await answer(job);
    await advance(200);
    if (i === 0) counted = need('asmText').textContent.includes(text('pjAsmBusy', { n: ROWS[rows[0]]?.[0], m: 7 }));
  }
  someFrames();
  const seen = [lastDrawing('projMain').instances.length, isShown('asmBusy'), jobs.length];
  await pick('viewKind', 'plan');
  await pick('viewKind', '3d');
  await advance(1000);
  return [rows.sort(), beside, counted, ...seen, jobs.length];
}, [[0, 1, 2, 3], [0, 0, 0, 0], true, 7, false, 0, 0]);

check('view: every part lies where the plan has it: number of parts, those that are missing', async () => {
  await readyForView();
  await pick('viewKind', '3d');
  await answerAll();
  someFrames();
  const { instances } = lastDrawing('projMain');
  const missing = Object.entries({
    p1: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 154, 140, -22, 1],
    p2: [0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 28, 42, -22, 1],
    p3: [-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 280, 28, -27.4, 1],
    'corner at (7,3)': [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 210, 84, -22, 1],
    'corner at (8,5)': [-1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 238, 168, -22, 1],
  }).filter(([, want]) => !instances.some((got) => near(got, want))).map(([name]) => name);
  return [instances.length, missing];
}, [7, []]);

check('view: Stop keeps what is ready: [offered after 4999 ms, 5000 ms], [build ended, said, parts still there, jobs later], rows asked for by Try again, then all', async () => {
  await readyForView();
  await pick('viewKind', '3d');
  const first = await nextJob(), ready = ROWS[rowOf(first)]?.[0];
  await answer(first);
  const second = await nextJob(), offered = [];
  for (const ms of [4999, 1]) { await advance(ms); offered.push(isShown('asmStop')); }
  await use('asmStop');
  await advance(10000);
  someFrames();
  const after = [
    second.worker.terminated, isShown('asmStopped') && $('asmStopped').textContent.includes(text('pjAsmStopped', { n: ready, m: 7 })),
    lastDrawing('projMain').instances.length === ready, jobs.length,
  ];
  await use('asmRetry');
  const again = [];
  for (let i = 1; i < ROWS.length; i++) { const job = await nextJob(); again.push(rowOf(job)); await answer(job); }
  await advance(1000);
  someFrames();
  const missing = ROWS.map((_, i) => i).filter((i) => i !== rowOf(first));
  return [offered, after, isDeepStrictEqual(again.sort(), missing), lastDrawing('projMain').instances.length, jobs.length];
}, [[false, true], [true, true, true, 0], true, 7, 0]);

// ---------------- cables ----------------
const cable = (kind, size, count = 1) => ({ kind, size, count });
const FIVE = [cable('round', 8, 5)];                                          // 68% of a standard channel
const PAIR = project([[[1, 4], [10, 4]], [[1, 5], [10, 5]], [[1, 1], [10, 1]]]); // the first two side by side
const withCables = (value, cables = FIVE, hash = '#project') => start({ hash, stored: { ...keep(value), 'uw-cables': JSON.stringify(cables) } });
const keptCables = () => JSON.parse(storage.data['uw-cables'] ?? 'null');
/** The controls of the list whose data-focus begins like this: `size:r` are the thicknesses in the list of the route. */
const controlsOf = (start) => document.querySelectorAll('[data-focus]').filter((el) => el.dataset.focus.startsWith(start));
const controlOf = (start) => controlsOf(start)[0] ?? fault(`no entry ${start}…`);
const answerOf = (root) => document.querySelector(`${root} .cable-answer`) ?? fault(`no answer in ${root}`);
const sizeText = (w, h) => text('cbSize', { w: w === 1 ? text('cbCells1') : text('cbCellsN', { n: w }), h });
/** The texts that the answer does not show: a key with its values, or a text. */
const unsaid = (root, ...texts) => texts.map((x) => (Array.isArray(x) ? text(...x) : x)).filter((x) => !answerOf(root).shown || !answerOf(root).textContent.includes(x));
const verdict = (key, p) => [key, { p, m: 45 }], would = (p) => ['cbWould', { p }];
/** The list of the first route is open, and what is owed has been searched. */
async function openRoute(value = PAIR, cables = FIVE) {
  await withCables(value, cables);
  await useEntry('route:r1');
  await use('pjByCables');
  await advance(400);
  if (!searches.length) fault('nothing was searched when the list was opened');
  searches.length = 0;
}
/** Searches after an action: [until 399 ms later, until 400 ms, until 3 s]. */
async function searchedAfter(action) {
  searches.length = 0;
  await action();
  const seen = [];
  for (const ms of [399, 1, 2600]) { await advance(ms); seen.push(searches.length); }
  return seen;
}
const valueOf = (key, type) => document.querySelector(`#pjSel [data-key=${key}] input[type=${type}]`) ?? fault(`no ${key} in #pjSel`);
const widen = (width) => fill(valueOf('width', 'range'), width);
const theirs = async (value) => {
  storage.data['uw-project'] = JSON.stringify(value);
  onWindow('storage', { key: 'uw-project' });
  await tick();
};

check('cables: a suggestion for a route is used: [not shown before it, focus on the answer], project, list, project after one undo', async () => {
  await openRoute();
  const missing = unsaid('#pjCables', verdict('cbFull', 68), sizeText(2, 18.6), would(30), ['cbMore1'], sizeText(1, 27.9), would(43));
  await use(entry('use:r1'));
  const focused = document.activeElement === answerOf('#pjCables'), used = kept();
  await use('undo');
  return [[missing, focused], used, keptCables(), isDeepStrictEqual(kept(), PAIR)];
}, [[[], true], { ...PAIR, routes: [{ ...PAIR.routes[0], width: 2, wallHeight: 18.6 }, ...PAIR.routes.slice(1)] }, FIVE, true]);
check('cables: a suggestion for a route is used as soon as it is there after a move of the width slider: widths then, used, after one undo', async () => {
  await openRoute();
  const widths = [], note = () => widths.push(kept().routes[0].width);
  await widen(3);
  note();
  await advance(400);
  await use(entry('use:r1'));
  note();
  await use('undo');
  note();
  return widths;
}, [3, 2, 3]);
check('cables: stored edits that go with a suggestion: [said with a number, at the wider one, at the higher one], edits left after the wider one is used', async () => {
  const edits = ['straight@1,4,3:1,8,none', 'straight@1,5,3:1,8,none', 'straight@9,4,3:1,2,none'].map((part) => ({ part, latches: false }));
  await openRoute({ ...PAIR, edits });
  const start = t('cbEditsGo').split('{n}')[0], rowOf = (key) => entry(key).closest('li')?.textContent ?? fault(`${key} is in no row`);
  const said = [t('cbEditsGo').includes('{n}'), rowOf('use:r1').includes(text('cbEditsGo', { n: 2 })), rowOf('use:r2').includes(start)];
  await use(entry('use:r1'));
  return [said, kept().edits.map((edit) => edit.part)];
}, [[true, true, false], ['straight@1,5,3:1,8,none']]);
check('cables: the question of another tab is open: [said, project as the other tab left it], list after Add', async () => {
  await openRoute();
  await theirs({ ...PAIR, name: 'Theirs' });
  const before = keptText(), said = await hear(() => use(entry('use:r1')));
  await use(entry('cable:r-add')); // the first kind
  return [[said.includes(text('pjLocked')), keptText() === before], keptCables()];
}, [[true, true], [...FIVE, cable('usb', 4.5)]]);

for (const [what, action, route = 'r1'] of [
  ['the list is opened after a change', async () => { await use('pjByCables'); await widen(3); await use('pjByCables'); }],
  ['a thickness is typed', () => fill(controlOf('size:r'), '9')], ['a cable is added', () => use(entry('cable:r-add'))],
  ['the width changes', () => widen(3)], ['the wall height changes', () => fill(valueOf('wallHeight', 'number'), 30)],
  ['the version of another tab is taken', async () => { await theirs({ ...PAIR, name: 'Theirs' }); await answerTab('other'); await useEntry('route:r1'); }],
  ['another route is selected', () => useEntry('route:r2'), 'r2'], ['a suggestion is used', () => use(entry('use:r1'))],
  ['the width changes four times, 100 ms apart', async () => { for (const width of [2, 3, 4, 5]) { await advance(100); await widen(width); } }],
]) {
  check(`cables: ${what}: searches until 399 ms later, 400 ms, 3 s, what was asked`, async () => {
    await openRoute();
    return [await searchedAfter(action), searches];
  }, [[0, 1, 1], [[route, true, true, false]]]);
}
check('cables: the page is drawn again 200 ms after a change: searches 400 ms after the change', async () => {
  await openRoute();
  await widen(3);
  await advance(200);
  await use('themeBtn');
  await advance(200);
  return searches.length;
}, 1);
check('cables: a change is undone, a cable is removed: searches until 399 ms after each, 400 ms, 3 s', async () => {
  await openRoute(PAIR, [...FIVE, cable('usb', 4.5)]);
  await widen(3);
  await advance(400);
  return [await searchedAfter(() => use('undo')), await searchedAfter(() => use(controlOf('remove:r')))];
}, [[0, 1, 1], [0, 1, 1]]);

const closeSelection = () => use(need('pjSel').querySelector('summary'));
for (const [what, action] of [
  ['the list is closed', async () => { await widen(3); await use('pjByCables'); }], ['the group Selection is closed', async () => { await widen(3); await closeSelection(); }],
  ['the list is closed, then the route changes', async () => { await use('pjByCables'); await widen(3); }],
  ['no cable is left', () => use(controlOf('remove:r'))], ['Part is shown', async () => { await widen(3); await pick('side', 'part'); }],
  ['the page is drawn again', async () => { await use('themeBtn'); await pick('lang', 'it'); }],
  ['the route is selected again in the same project', async () => { await useEntry('route:r2'); await useEntry('route:r1'); }],
]) {
  check(`cables: ${what}: no search within 3 s`, async () => {
    await openRoute();
    return searchedAfter(action);
  }, [0, 0, 0]);
}
check('cables: the slider of the width is held: searches within 2 s after three values, then within 400 ms after it is let go, width', async () => {
  await openRoute();
  const slider = valueOf('width', 'range');
  slider.focus();
  slider.fire('pointerdown');
  for (const width of [2, 3, 4]) { slider.value = width; slider.fire('input'); await advance(50); }
  await advance(2000);
  const held = searches.length;
  slider.fire('pointerup');
  slider.fire('change');
  await advance(400);
  return [held, searches.length, kept().routes[0].width];
}, [0, 1, 4]);
check('cables: a part is being placed on the plan: is a search owed, searches within 2 s', async () => {
  await openRoute();
  await widen(3);
  const isOwed = answerOf('#pjCables').getAttribute('aria-busy') === 'true';
  await use('pjAdd');
  await useEntry('add:s');
  await advance(2000);
  return [isOwed, searches.length];
}, [true, 0]);
check('cables: while a search is owed: [not said of the new verdict, busy, project after a press on an old suggestion], after it: [not said, busy]', async () => {
  await openRoute();
  await fill(controlOf('count:r'), '12');
  const seen = [unsaid('#pjCables', verdict('cbFull', 162)), answerOf('#pjCables').getAttribute('aria-busy')];
  findEntry('use:r1')?.click(); // it cannot be seen, and no key gets there: a press that was on its way does
  await tick();
  seen.push(isDeepStrictEqual(kept(), PAIR));
  await advance(400);
  return [seen, [unsaid('#pjCables', verdict('cbFull', 162), sizeText(4, 18.6), would(34)), answerOf('#pjCables').getAttribute('aria-busy')]];
}, [[[], 'true', true], [[], null]]);
check('cables: a search that was stopped: [not shown, "no size is enough", buttons], searches when it is drawn again', async () => {
  await openRoute();
  instead = { suggestions: null, blocked: null, largest: null };
  await fill(controlOf('count:r'), '6');
  await advance(400);
  const none = t('cbNone').split('{p}')[0], shown = [unsaid('#pjCables', verdict('cbFull', 81), ['cbTooLarge']), answerOf('#pjCables').textContent.includes(none), controlsOf('use:r').length];
  return [shown, await searchedAfter(async () => { await use('themeBtn'); await useEntry('route:r1'); })];
}, [[[], false, 0], [0, 0, 0]]);

/** The list in Part, opened when it is closed. */
const openPartList = () => inView(entry('cable:p-kind'));
check('cables: a visit to a part of a route: [not shown, buttons], list after a number is typed, project untouched', async () => {
  const id = 'straight@1,4,3:1,8,none';
  await withCables(project([PAIR.routes[0].points]));
  const before = keptText();
  await visit(id, `edit:${id}`);
  await openPartList();
  const shown = [unsaid('#controls', verdict('cbFull', 68), ['cbOnRoute']), controlsOf('use:p').length];
  await fill(controlOf('count:p'), '2');
  return [shown, keptCables(), keptText() === before];
}, [[[], 0], [cable('round', 8, 2)], true]);
check('cables: a width that is asked for in a visit to a part of a route changes nothing: project, width', async () => {
  const id = 'straight@1,4,3:1,8,none';
  await withCables(project([PAIR.routes[0].points]));
  const before = keptText();
  await visit(id, `edit:${id}`);
  state.set({ widthUnits: 2 });
  await tick();
  return [keptText() === before, state.getClamped().widthUnits];
}, [true, 1]);
check('cables: a visit to a part placed by hand: a suggestion is used right after the width slider: widths then, used, after one undo', async () => {
  await withCables(project([], { parts: [{ id: 'p1', cell: [5, 5], turn: 0, params: { shape: 'S' } }] }));
  await visit('p1', 'edit:p1');
  await openPartList();
  const widths = [], note = () => widths.push(kept().parts[0].params.widthUnits ?? 1);
  await fill(inputs('widthUnits')[0] ?? fault('no width in the editor'), 4);
  note();
  await use(entry('use:p1'));
  note();
  await use('undo');
  note();
  return widths;
}, [4, 2, 4]);
check('cables: a visit to a part placed by hand while the question of another tab is open: a suggestion is pressed: [said, focus, project as the other tab left it]', async () => {
  const value = project([], { parts: [{ id: 'p1', cell: [5, 5], turn: 0, params: { shape: 'S' } }] });
  await withCables(value);
  await visit('p1', 'edit:p1');
  await openPartList();
  await theirs({ ...value, name: 'Theirs' });
  const before = keptText(), said = await hear(() => use(entry('use:p1')));
  document.nextFrame();
  return [said.includes(text('pjLocked')), nameOf(document.activeElement), keptText() === before];
}, [true, 'use:p1', true]);
check('cables: one list for both sides: rows in Part before, after a cable is added for a route, and after one is added in Part, for the route', async () => {
  await withCables(PAIR, FIVE, '');
  await openPartList();
  const rows = [controlsOf('size:p').length];
  await pick('side', 'project');
  await useEntry('route:r1');
  await use('pjByCables');
  await use(entry('cable:r-add'));
  await pick('side', 'part');
  rows.push(controlsOf('size:p').length);
  await fill(entry('cable:p-kind'), 'strip');
  await use(entry('cable:p-add'));
  await pick('side', 'project');
  await useEntry('route:r1');
  return [...rows, controlsOf('size:r').length];
}, [1, 2, 3]);

// what a search and a press on "Use this" look at, each alone: these moments are short, and a person meets them by chance
check('cables: another route is searched after a change, then the first one is selected again: its answer from before the change does not count: searches until 399 ms, 400 ms, 3 s', async () => {
  await openRoute();
  await useEntry('route:r2');
  await advance(400);
  await widen(3);
  await advance(400);
  return searchedAfter(() => useEntry('route:r1'));
}, [0, 1, 1]);
check('cables: a thickness is typed and typed back: searches for the other one, for the first one again, not said of its answer', async () => {
  await openRoute();
  const other = await searchedAfter(() => fill(controlOf('size:r'), '9')), first = await searchedAfter(() => fill(controlOf('size:r'), '8'));
  return [other, first, unsaid('#pjCables', verdict('cbFull', 68), sizeText(2, 18.6), would(30))];
}, [[0, 1, 1], [0, 0, 0], []]);
/** A height is typed for the route and its field is left: the project has it, and the page is drawn a moment later. */
const heightLeft = () => {
  const field = valueOf('wallHeight', 'number');
  field.value = 30;
  field.fire('change');
};
check('cables: a height is given in the moment when a search is due: searches of the project before it, then until 399 ms, 400 ms', async () => {
  await openRoute();
  setTimeout(heightLeft, 400);
  await widen(3);
  await advance(400);
  const seen = [kept().routes[0].wallHeight, searches.length];
  for (const ms of [399, 1]) { await advance(ms); seen.push(searches.length); }
  return seen;
}, [30, 0, 0, 1]);

/** "Use this" as it was drawn, pressed after something else has happened: [the project, the list] changed by the press. */
async function lateUse(happens, key = 'use:r1') {
  const button = entry(key);
  await happens();
  const before = [keptText(), storage.data['uw-cables'], JSON.stringify(state.getClamped())];
  button.click();
  await tick();
  return [keptText(), storage.data['uw-cables'], JSON.stringify(state.getClamped())].map((now, i) => now !== before[i]);
}
for (const [what, happens] of [
  ['another tab has written another list', () => { storage.data['uw-cables'] = JSON.stringify([cable('usb', 4.5)]); }],
  ['a height was typed and is not drawn yet', heightLeft],
  ['another route is selected and searched', async () => { await useEntry('route:r2'); await advance(400); }],
  ['the route was changed and changed back, and its search is owed again', async () => { await widen(3); await advance(400); await use('undo'); }],
  ['the route is deleted', async () => { await useEntry('act:delete'); await advance(400); }],
]) {
  check(`cables: "Use this" is pressed when ${what}: [project, list, part] changed by it`, async () => {
    await openRoute();
    return lateUse(happens);
  }, [false, false, false]);
}
check('cables: "Use this" in Part is pressed when the part is another one: [project, list, part] changed by it', async () => {
  await withCables(PAIR, FIVE, '');
  await openPartList();
  return lateUse(() => { state.set({ lengthUnits: 5 }); }, 'use:p1');
}, [false, false, false]);
check('cables: "Use this" on a project that is as large as it may be: [said, project as before, undo, focus]', async () => {
  // changes of parts that are not there any more go with the next change: until then they make a text of 2 000 000 characters
  const places = Array.from({ length: 200 }, (_, i) => [i % 100, i / 100 | 0, 3]), full = { ...PAIR, edits: [] };
  const change = (n) => ({ part: `straight@${full.edits.length % 60},${full.edits.length / 60 | 0},3:9,9,none`, exits: places.slice(0, n) });
  let room = 2_000_001 - JSON.stringify(full).length; // one more, because the first one needs no comma
  for (let n = 200; n > 0;) {
    const size = JSON.stringify(change(n)).length + 1;
    if (size > room) { n--; continue; }
    full.edits.push(change(n));
    room -= size;
  }
  await openRoute(full);
  const before = keptText(), said = await hear(() => use(entry('use:r1')));
  return [said.includes(text('pjLimSize')), keptText() === before, !need('undo').disabled, nameOf(document.activeElement)];
}, [true, true, false, 'use:r1']);

// ---------------- new version ----------------
// Pages with the stand-in for the offline copy. A row needs a quiet moment, so 2.5 s pass wherever one may come.
const SAYS = ['nvReady', 'nvInUse', 'nvLists', 'nvListsToo', 'nvAsk', 'nvSave', 'nvSaved', 'nvTabs', 'nvTabsStill', 'nvFail'];
const BUTTONS = { reload: 'nvReload', any: 'nvReloadAny', save: 'pjSave', later: 'nvLater', close: 'close' };
const isNamed = (el, key) => [el.textContent.trim(), el.getAttribute('aria-label'), el.title].includes(text(key));
/** What #newVersion or #helpNew says and offers: [key of the text, data-v of each button], or null when nothing is there. Several
 *  texts are given in their order, 'nvLists nvSaved'. */
function rowIn(id) {
  const root = need(id), said = root.textContent;
  if (!root.shown || !said.trim()) return null;
  const found = SAYS.filter((k) => said.includes(t(k))), whole = found.filter((k) => !found.some((other) => other !== k && t(other).includes(t(k))));
  const key = whole.sort((a, b) => said.indexOf(t(a)) - said.indexOf(t(b))).join(' ') || 'another text';
  const buttons = root.querySelectorAll('[data-v]').filter((b) => b.shown);
  return [key, ...buttons.map((b) => (isNamed(b, BUTTONS[b.dataset.v] ?? fault(`a button ${b.dataset.v} in #${id}`)) ? b.dataset.v : `${b.dataset.v} with another name`))];
}
const row = () => rowIn('newVersion'), inSheet = () => rowIn('helpNew');
const READY = ['nvReady', 'reload', 'later'], SAVE = ['nvSave', 'save', 'any', 'later'], LISTS = ['nvLists', 'any', 'later'], BOTH = ['nvSave nvListsToo', 'save', 'any', 'later'];
const buttonIn = (id, v) => need(id).querySelector(`[data-v=${v}]`) ?? fault(`no button ${v} in #${id}`);
const pressIn = (id, v) => use(buttonIn(id, v));
/** The notices that are shown, by data-notice. */
const notices = () => need('notices').querySelectorAll('[data-notice]').filter((el) => el.shown).map((el) => el.dataset.notice);
/** Where the focus is: in the row and in First steps the button by its data-v. */
function focusAt() {
  document.nextFrame();
  const el = document.activeElement, id = ['newVersion', 'helpNew'].find((x) => $(x)?.contains(el));
  if (id) return `${id}:${el.dataset.v}`;
  if (el === $('partMain').querySelector('section.view')) return 'the view';
  return $('helpDlg')?.contains(el) && !need('helpBody').contains(el) && isNamed(el, 'close') ? 'close of First steps' : nameOf(el);
}
/** The focus goes on to another control, and the one that had it hears so, as in a browser. */
async function goOn(target) {
  const from = document.activeElement;
  reach(target);
  from.fire('blur', { bubbles: false, relatedTarget: target });
  from.fire('focusout', { relatedTarget: target });
  await tick();
}

/** The offline copy has other values, and the page is told. */
async function tell(values) {
  Object.assign(offline, values);
  if (!offline.onChange) fault('the page does not want to know of a change of the offline copy');
  offline.onChange();
  await tick();
}
const quiet = () => advance(2500);
/** A page on which everything is built, then a quiet moment. A new version is ready unless `copy` says otherwise. */
async function calmPage({ hash = '#project', stored = keep(TURN), copy = { fresh: 'B' }, noSession } = {}) {
  await start({ hash, stored, copy, noSession });
  need('newVersion');
  await answerAll();
  await quiet();
}
/** The same tab again, as the browser loads it after F5. */
async function reloadTab(copy = { fresh: 'B' }) {
  await start({ copy });
  await answerAll();
  await quiet();
}
/** The take-over that Reload asked for, once, comes to its end. */
async function takenOver(result) {
  document.nextFrame(); // a button that is off has lost the focus by now
  const asked = offline.waiting.splice(0);
  if (asked.length !== 1) fault(`the take-over was asked for ${asked.length} times`);
  asked[0](result);
  await settled();
}

/** The project gets another name as by a field whose value comes late: nothing else happens, and the focus stays. */
async function lateName(name) {
  need('pjName').value = name;
  $('pjName').fire('change');
  await tick();
}
/** The project is changed, and the browser refuses to keep it from now on. */
const lose = async () => { storage.refused = 'uw-project'; await lateName('Shelf'); };
const intoFile = async () => { await lose(); await use('pjSave'); };
const THEIRS = { ...TWO, name: 'Theirs' };
/** Another tab writes its project, and the event that tells of it has not come yet. */
const theirsUnseen = () => { storage.data['uw-project'] = JSON.stringify(THEIRS); };
const nothing = () => {};

// "Reload and the project", each line in both places. Between the press and the answer of the worker something can happen.
for (const [place, id] of [['the row', 'newVersion'], ['First steps, opened in Part,', 'helpNew']]) {
  const isRow = id === 'newVersion', withLater = (...found) => (isRow ? [...found, 'later'] : found);
  const RELOADS = [[0, 1]], STAYS = [[0, 0], withLater('nvSave', 'save', 'any'), `${id}:save`, []];
  const ASKS = [[0, 0], isRow ? null : ['nvAsk'], isRow ? '#helpBtn' : 'close of First steps', ['other']];
  for (const [what, before, button, meanwhile, want] of [
    ['the project is kept', nothing, 'reload', nothing, RELOADS],
    ['the project is kept, and then changed and refused by the browser', nothing, 'reload', lose, STAYS],
    ['the project is kept, and then another tab writes its own', nothing, 'reload', theirsUnseen, ASKS],
    ['the project is only in a file, and is then changed', intoFile, 'reload', () => lateName('Bench'), STAYS],
    ['the project can be lost', lose, 'any', nothing, RELOADS],
    ['the project can be lost, and is then changed', lose, 'any', () => lateName('Bench'), RELOADS],
    ['the project can be lost, and then another tab writes its own', lose, 'any', theirsUnseen, RELOADS],
    ['the project can be lost, and then another tab writes its own and tells so', lose, 'any', () => theirs(THEIRS), RELOADS],
  ]) {
    check(`new version: "${button}" in ${place} when ${what}: reloads [before the answer, after it]${want === RELOADS ? '' : ', then what is there, focus, notices'}`, async () => {
      await calmPage();
      await before();
      if (!isRow) { await pick('side', 'part'); await use('helpBtn'); }
      await quiet();
      await pressIn(id, button);
      await meanwhile();
      const early = reloads.length;
      await takenOver('reload');
      return [[early, reloads.length], ...(want === RELOADS ? [] : [rowIn(id), focusAt(), notices()])];
    }, want);
  }
}
check('new version: another tab has written its project before Reload is pressed, and the page was not told: [take-overs asked for, reloads], row, notices', async () => {
  await calmPage();
  theirsUnseen();
  await pressIn('newVersion', 'reload');
  await settled();
  return [[offline.waiting.length, reloads.length], row(), notices()];
}, [[0, 0], null, ['other']]);
check('new version: the question of another tab comes while Reload waits for its answer: [row, focus] at once, reloads after the answer', async () => {
  await calmPage();
  await pressIn('newVersion', 'reload');
  await theirs(THEIRS);
  const seen = [row(), focusAt()];
  await takenOver('reload');
  return [seen, reloads.length];
}, [[null, '#helpBtn'], 0]);

// the question about another tab's project
for (const side of ['project', 'part']) {
  for (const [reply, isRefused, want] of [['other', false, READY], ['mine', false, READY], ['mine', true, SAVE]]) {
    check(`new version: another tab asks while ${side} is shown, answer "${reply}"${isRefused ? ', which the browser cannot keep' : ''}: [buttons that reload, First steps, notices], focus after the answer, then row and notices`, async () => {
      await calmPage();
      await pick('side', side);
      await quiet();
      await theirs(THEIRS);
      await use('helpBtn');
      const asked = [document.querySelectorAll('[data-v=reload], [data-v=any]').length, inSheet(), notices()];
      await escape();
      if (isRefused) storage.refused = 'uw-project';
      await answerTab(reply);
      const at = focusAt();
      await quiet();
      return [asked, at, row(), notices()];
    }, [[0, ['nvAsk'], ['other']], side === 'part' ? 'the view' : '#plan', want, []]);
  }
}
check('new version: the project of another tab is taken in Part: in Project [name, parts, nothing is selected, undo]', async () => {
  await calmPage();
  await lateName('Shelf');
  await useEntry('route:r1');
  await pick('side', 'part');
  await theirs(THEIRS);
  await answerTab('other');
  await pick('side', 'project');
  return [need('projName').textContent, need('pjParts').textContent, need('pjSelBody').textContent.includes(text('pjSelNone')), !need('undo').disabled];
}, ['Theirs', '4', true, false]);
check('new version: none is there, and another tab writes its project while Part is shown: notices in Part, in Project', async () => {
  await start({ hash: '#project', stored: keep(TURN), copy: {} });
  await pick('side', 'part');
  await theirs(THEIRS);
  const inPart = notices();
  await pick('side', 'project');
  return [inPart, notices()];
}, [[], ['other']]);

for (const [side, which] of [['project', 'mine'], ['part', 'other']]) {
  check(`new version: another tab asks while ${side} is shown, and "${which}" is pressed 0.9 s and 1.1 s after it: each [notices, project stored]`, async () => {
    await calmPage();
    await pick('side', side);
    await theirs(THEIRS);
    const seen = [];
    for (const ms of [900, 200]) {
      await advance(ms);
      need('notices').querySelector(`[data-v=${which}]`)?.click(); // it may be off
      await tick();
      seen.push([notices(), kept().name]);
    }
    return seen;
  }, [[['other'], 'Theirs'], [[], which === 'mine' ? 'Desk' : 'Theirs']]);
}
check('new version: another tab has asked in Part, unseen, when a new version is ready: [notices, row] right after a key, 1.9 s after it, 2.5 s; with First steps open for 6 s, 2.5 s after it', async () => {
  const seen = [], note = () => seen.push([notices(), row()]);
  for (const isOpen of [false, true]) {
    await calmPage({ copy: {} });
    await pick('side', 'part');
    await theirs(THEIRS);
    await quiet();
    if (isOpen) await use('helpBtn'); else document.body.press('Shift');
    await tell({ fresh: 'B' });
    if (isOpen) { await advance(6000); note(); await escape(); await quiet(); note(); continue; }
    note();
    for (const ms of [1900, 600]) { await advance(ms); note(); }
  }
  return seen;
}, [[[], null], [[], null], [['other'], null], [[], null], [['other'], null]]);
check('new version: another tab writes its project while Part is shown, right after a key: notices at once, with a new version that has been there for long, and one that has just come', async () => {
  const seen = [];
  for (const isLong of [true, false]) {
    await calmPage({ copy: isLong ? { fresh: 'B' } : {} });
    await pick('side', 'part');
    await quiet();
    document.body.press('Shift');
    if (!isLong) await tell({ fresh: 'B' });
    await theirs(THEIRS);
    seen.push(notices());
  }
  return seen;
}, [['other'], ['other']]);

// a project that is not kept, and saving it
check('new version: the project is not kept: [notices, row] before, when a new version is ready, after Later', async () => {
  await calmPage({ copy: {} });
  await lose();
  const seen = [[notices(), row()]];
  await tell({ fresh: 'B' });
  await quiet();
  seen.push([notices(), row()]);
  await pressIn('newVersion', 'later');
  return [...seen, [notices(), row()]];
}, [[['kept'], null], [[], SAVE], [['kept'], null]]);
check('new version: a new project that the browser refuses to keep: row while nothing is on its board, when a route is on it', async () => {
  await calmPage({ stored: {} });
  storage.refused = 'uw-project';
  await createProject('pjNewBtn');
  if (!isShown('projBtn') || kept()) fault('there is no project that is not kept');
  await quiet();
  const seen = [row()];
  await drawBend();
  await plan('Enter');
  if (need('pjParts').textContent !== '3') fault('the route is not on the board');
  await quiet();
  return [...seen, row()];
}, [READY, SAVE]);
check('new version: a visit to a part: [notices, row] before, in the visit, there with a project that is not kept, back from it', async () => {
  await calmPage({ stored: keep(TWO) });
  const seen = [], note = async () => { await answerAll(); await quiet(); seen.push([notices().sort(), row()]); };
  await note();
  await visitTwins();
  await note();
  storage.refused = 'uw-project';
  await setWall(3);
  await note();
  await use('pjBack');
  await note();
  return seen;
}, [[[], READY], [['visit'], null], [['kept', 'visit'], null], [[], SAVE]]);
check('new version: Save in the row: [files, row, focus], take-overs asked for by Reload 0.9 s and 1.1 s after it, reloads', async () => {
  await calmPage();
  await lose();
  await quiet();
  await pressIn('newVersion', 'save');
  const seen = [[files.map((file) => file.name), row(), focusAt()]];
  for (const ms of [900, 200]) {
    await advance(ms);
    buttonIn('newVersion', 'reload').click(); // it may be off
    await tick();
    seen.push(offline.waiting.length);
  }
  await takenOver('reload');
  return [...seen, reloads.length];
}, [[['Shelf.underware.json'], ['nvSaved', 'reload', 'later'], 'newVersion:reload'], 0, 1, 1]);
check('new version: a change after saving: row, take-overs asked for by "Reload without saving" 0.9 s and 1.1 s after it', async () => {
  await calmPage();
  await intoFile();
  await quiet();
  const seen = [row()];
  await lateName('Bench');
  seen.push(row());
  for (const ms of [900, 200]) {
    await advance(ms);
    buttonIn('newVersion', 'any').click();
    await tick();
    seen.push(offline.waiting.length);
  }
  return seen;
}, [['nvSaved', 'reload', 'later'], SAVE, 0, 1]);
check('new version: Project was not opened, and a damaged text lies there: row, reloads, times that it was read', async () => {
  await calmPage({ hash: '', stored: { 'uw-project': '{"damaged' } });
  const said = row();
  await pressIn('newVersion', 'reload');
  await takenOver('reload');
  return [said, reloads.length, storage.reads.filter((key) => key === 'uw-project').length];
}, [READY, 1, 0]);

// Later
check('new version: Later: [row, First steps, focus, kept in the tab], [row, First steps] after a reload of the tab, row for a newer version', async () => {
  await calmPage();
  await pressIn('newVersion', 'later');
  const at = focusAt();
  await quiet();
  const look = async () => { await use('helpBtn'); const found = [row(), inSheet()]; await escape(); return found; };
  const first = [...await look(), at, { ...session.data }];
  await reloadTab();
  const again = await look();
  await tell({ fresh: 'C' });
  await quiet();
  return [first, again, row()];
}, [[null, ['nvReady', 'reload'], '#helpBtn', { 'uw-later': 'B' }], [null, ['nvReady', 'reload']], READY]);
check('new version: Later, then the same version has taken over: row, and after Later again', async () => {
  await calmPage();
  await pressIn('newVersion', 'later');
  await tell({ isIn: true });
  await quiet();
  const seen = [row()];
  await pressIn('newVersion', 'later');
  await quiet();
  return [...seen, row()];
}, [['nvInUse', 'reload', 'later'], null]);
check('new version: Later in a browser that refuses sessionStorage: row, and after a reload of the tab', async () => {
  await calmPage({ noSession: true });
  await pressIn('newVersion', 'later');
  await quiet();
  const seen = [row()];
  await reloadTab();
  return [...seen, row()];
}, [null, READY]);

// the answers to Reload
check('new version: other tabs are open: [row, focus], then pressed again in First steps: [First steps, focus, row], for a newer version, reloads', async () => {
  await calmPage();
  await pressIn('newVersion', 'reload');
  await takenOver('others');
  const first = [row(), focusAt()];
  await use('helpBtn');
  await pressIn('helpNew', 'reload');
  await takenOver('others');
  const second = [inSheet(), focusAt(), row()];
  await tell({ fresh: 'C' });
  return [first, second, row(), reloads.length];
}, [[['nvTabs', 'reload', 'later'], 'newVersion:reload'], [['nvTabsStill', 'reload'], 'helpNew:reload', ['nvTabsStill', 'reload', 'later']], READY, 0]);
check('new version: other tabs are open and the project can be lost: row after the first press, after the second, buttons when it is in a file, row when it is changed', async () => {
  await calmPage();
  await lose();
  await quiet();
  const seen = [];
  for (let i = 0; i < 2; i++) {
    await pressIn('newVersion', 'any');
    await takenOver('others');
    seen.push(row());
    await quiet();
  }
  await use('pjSave');
  seen.push(row()?.slice(1));
  await lateName('Bench');
  return [...seen, row()];
}, [['nvTabs', 'any', 'later'], ['nvTabsStill', 'any', 'later'], ['reload', 'later'], SAVE]);
// an answer does not outlive a change that the browser does not keep
for (const [answers, before, button, said] of [
  [['others'], nothing, 'reload', ['nvTabs', 'reload', 'later']], [['others', 'others'], nothing, 'reload', ['nvTabsStill', 'reload', 'later']], [['failed'], nothing, 'reload', ['nvFail', 'close']],
  [['others'], lose, 'any', ['nvTabs', 'any', 'later']], [['others', 'others'], lose, 'any', ['nvTabsStill', 'any', 'later']], [['failed'], lose, 'any', ['nvFail', 'close']],
]) {
  check(`new version: after "${button}" it says ${said[0]}: row then${before === lose ? '' : ', after a change that is kept'}, [row, notices] after one that is not`, async () => {
    await calmPage();
    await before();
    await quiet();
    for (const result of answers) { await pressIn('newVersion', button); await takenOver(result); await quiet(); }
    const seen = [row()];
    if (before !== lose) { await lateName('Bench'); seen.push(row()); storage.refused = 'uw-project'; }
    await lateName('Shelf 2');
    return [...seen, [row(), notices()]];
  }, [said, ...(before === lose ? [] : [said]), [SAVE, []]]);
}
check('new version: it did not take over, and the project is not kept: [row, notices], then after it is closed', async () => {
  await calmPage();
  await lose();
  await quiet();
  await pressIn('newVersion', 'any');
  await takenOver('failed');
  const said = [row(), notices()];
  await pressIn('newVersion', 'close');
  return [said, [row(), notices()]];
}, [[['nvFail', 'close'], []], [null, ['kept']]]);
check('new version: it did not take over, said and closed in First steps: [First steps, focus] then, after it', async () => {
  await calmPage();
  await use('helpBtn');
  await pressIn('helpNew', 'reload');
  await takenOver('failed');
  const said = [inSheet(), focusAt()];
  await pressIn('helpNew', 'close');
  return [said, [inSheet(), focusAt()]];
}, [[['nvFail', 'close'], 'helpNew:close'], [['nvReady', 'reload'], 'close of First steps']]);

// what the browser refused to keep besides the project: each is changed on the page, as a person does it
const KEPT = {
  'uw-printlist': () => use('addList'),
  async 'uw-favourites'() { const before = writesOf('uw-favourites'); await use('favBtn'); starred += writesOf('uw-favourites') - before; },
  async 'uw-cables'() { await openPartList(); await use(entry('cable:p-add')); },
  async 'uw-plate'() {
    await use('listBtn');
    if (!isShown('plChoice')) await use('plChange');
    await fill('plPrinter', $('plPrinter').value === 'a1' ? 'mk4s' : 'a1');
    await escape();
  },
};
for (const [key, change] of Object.entries(KEPT)) {
  check(`new version: the browser refuses to keep ${key}: row before, after it, [First steps], when it has taken a change since`, async () => {
    await calmPage({ hash: '', stored: {} });
    const seen = [row()];
    storage.refused = key;
    await change();
    if (writesOf(key)) fault(`${key} was written`);
    await quiet();
    seen.push(row());
    await use('helpBtn');
    seen.push(inSheet());
    await escape();
    storage.refused = null;
    await change();
    if (!writesOf(key)) fault(`${key} was not written`);
    await quiet();
    return [...seen, row()];
  }, [READY, LISTS, ['nvLists', 'any'], READY]);
}
check('new version: the browser refused the print list, and then another tab writes one: row before, after it', async () => {
  await calmPage({ hash: '', stored: {} });
  storage.refused = 'uw-printlist';
  await KEPT['uw-printlist']();
  await quiet();
  const before = row();
  storage.data['uw-printlist'] = '[]';
  onWindow('storage', { key: 'uw-printlist' });
  await quiet();
  return [before, row()];
}, [LISTS, READY]);
check('new version: it is in use already, and the browser refused the print list: row, reloads after "Reload without saving"', async () => {
  await calmPage({ hash: '', stored: {}, copy: { fresh: 'B', isIn: true } });
  storage.refused = 'uw-printlist';
  await KEPT['uw-printlist']();
  await quiet();
  const said = row();
  await pressIn('newVersion', 'any');
  await takenOver('reload');
  return [said, reloads.length];
}, [LISTS, 1]);
for (const [taken, stillRefused, take, want] of [
  ['the project', 'uw-printlist', () => lateName('Bench'), LISTS], ['the print list', 'uw-project', KEPT['uw-printlist'], SAVE],
]) {
  check(`new version: the browser refused the print list and then the project: row, First steps, row when only ${taken} is taken again`, async () => {
    await calmPage();
    storage.refused = ['uw-printlist', 'uw-project'];
    await pick('side', 'part');
    await KEPT['uw-printlist']();
    await lateName('Shelf');
    await quiet();
    const seen = [row()];
    await use('helpBtn');
    seen.push(inSheet());
    await escape();
    storage.refused = stillRefused;
    await take();
    await quiet();
    return [...seen, row()];
  }, [BOTH, BOTH.slice(0, -1), want]);
}
// "Reload without saving" gives up what could be lost at the press, and nothing that comes later
for (const [place, id] of [['the row', 'newVersion'], ['First steps', 'helpNew']]) {
  const isSheet = id === 'helpNew', both = isSheet ? BOTH.slice(0, -1) : BOTH, asks = [0, isSheet ? ['nvAsk'] : null, isSheet ? 'close of First steps' : '#helpBtn', ['other']];
  for (const [what, meanwhile, want] of [
    ['nothing else is lost', nothing, [1]],
    ['the project is refused while it waits', async () => { storage.refused = ['uw-printlist', 'uw-project']; await lateName('Shelf'); }, [0, both, `${id}:save`, []]],
    ['another tab writes its project while it waits', theirsUnseen, asks], ['another tab writes its project while it waits, and tells so', () => theirs(THEIRS), asks],
  ]) {
    check(`new version: "Reload without saving" in ${place} for a refused print list, and ${what}: reloads${want.length > 1 ? ', what is there, focus, notices' : ''}`, async () => {
      await calmPage();
      await pick('side', 'part');
      storage.refused = 'uw-printlist';
      await KEPT['uw-printlist']();
      await quiet();
      if (id === 'helpNew') await use('helpBtn');
      if (rowIn(id)?.[0] !== 'nvLists') fault(`before it: ${JSON.stringify(rowIn(id))}`);
      await pressIn(id, 'any');
      await meanwhile();
      await takenOver('reload');
      return [reloads.length, ...(want.length > 1 ? [rowIn(id), focusAt(), notices()] : [])];
    }, want);
  }
  check(`new version: "Reload without saving" in ${place} for a project that can be lost, and the print list is refused while it waits: reloads, what is there`, async () => {
    await calmPage();
    await lose();
    if (isSheet) { await pick('side', 'part'); await use('helpBtn'); }
    await quiet();
    await pressIn(id, 'any');
    storage.refused = ['uw-printlist', 'uw-project'];
    state.printList.add(state.snapshot('Straight'));
    await takenOver('reload');
    return [reloads.length, rowIn(id)];
  }, [0, both]);
}
check('new version: "Reload without saving" for a refused print list, when another tab has written its project before the press and the page was not told: [take-overs asked for, reloads], row, notices', async () => {
  await calmPage();
  await pick('side', 'part');
  storage.refused = 'uw-printlist';
  await KEPT['uw-printlist']();
  await quiet();
  theirsUnseen();
  await pressIn('newVersion', 'any');
  await settled();
  return [[offline.waiting.length, reloads.length], row(), notices()];
}, [[0, 0], null, ['other']]);
check('new version: the project is saved to a file while the browser refuses it and the print list: row, First steps', async () => {
  await calmPage();
  storage.refused = ['uw-printlist', 'uw-project'];
  await pick('side', 'part');
  await KEPT['uw-printlist']();
  await pick('side', 'project');
  await lateName('Shelf');
  await use('pjSave');
  await quiet();
  const said = row();
  await use('helpBtn');
  return [said, inSheet()];
}, [['nvLists nvSaved', 'any', 'later'], ['nvLists nvSaved', 'any']]);
check('new version: the browser refuses the print list while Reload waits for its answer: reloads, row, reloads after "Reload without saving"', async () => {
  await calmPage({ hash: '', stored: {} });
  await pressIn('newVersion', 'reload');
  storage.refused = 'uw-printlist';
  await KEPT['uw-printlist']();
  await takenOver('reload');
  const seen = [reloads.length, row()];
  await quiet();
  await pressIn('newVersion', 'any');
  await takenOver('reload');
  return [...seen, reloads.length];
}, [0, LISTS, 1]);
check('new version: a sending from Project is refused: [said, row], reloads after Reload', async () => {
  await calmPage();
  storage.refused = 'uw-printlist';
  const said = await hear(() => use('pjSend'));
  await quiet();
  const seen = [said.includes(text('pjNotSent')), row()];
  await pressIn('newVersion', 'reload');
  await takenOver('reload');
  return [seen, reloads.length];
}, [[true, READY], 1]);
check('new version: it did not take over: [row, reloads], [row, focus] after it is closed, row later, First steps', async () => {
  await calmPage();
  await pressIn('newVersion', 'reload');
  await takenOver('failed');
  const said = [row(), reloads.length];
  await pressIn('newVersion', 'close');
  const closed = [row(), focusAt()];
  await quiet();
  const later = row();
  await use('helpBtn');
  return [said, closed, later, inSheet()];
}, [[['nvFail', 'close'], 0], [null, '#helpBtn'], null, ['nvReady', 'reload']]);
check('new version: it is taken over while its row is shown: row at once, reloads after a press', async () => {
  await calmPage();
  reach(buttonIn('newVersion', 'reload'));
  await tell({ isIn: true });
  const said = [row(), focusAt()];
  await pressIn('newVersion', 'reload');
  await takenOver('reload'); // the stand-in answers by hand; the real one at once
  return [said, reloads.length];
}, [[['nvInUse', 'reload', 'later'], 'newVersion:reload'], 1]);
check('new version: it is taken over while Reload waits for its answer: row then, texts written meanwhile, row when the answer is that it failed', async () => {
  await calmPage();
  await pressIn('newVersion', 'reload');
  const written = await writtenIn(need('newVersion'), () => tell({ isIn: true })), meanwhile = row();
  await takenOver('failed');
  return [meanwhile, written, row()];
}, [READY, [], ['nvInUse', 'reload', 'later']]);
check('new version: a second press while the answer is awaited, in the row and in First steps: take-overs asked for', async () => {
  await calmPage();
  await pressIn('newVersion', 'reload');
  buttonIn('newVersion', 'reload').click();
  await use('helpBtn');
  need('helpNew').querySelector('[data-v=reload]')?.click();
  await settled();
  return offline.waiting.length;
}, 1);
check('new version: the same answer a third time is written anew, to be read aloud again', async () => {
  await calmPage();
  const writes = () => new Map([need('newVersion'), ...need('newVersion').querySelectorAll('*')].filter((el) => el.textContent.includes(text('nvTabsStill'))).map((el) => [el, el.writes]));
  let before;
  for (let i = 0; i < 3; i++) {
    before = writes();
    await pressIn('newVersion', 'reload');
    await takenOver('others');
  }
  return [before.size > 0, [...writes()].some(([el, n]) => n !== before.get(el))];
}, [true, true]);

check('new version: the address at the reload: a length whose part is still being built, in Part; a holder with every rail, in Project', async () => {
  const seen = [];
  for (const [hash, stored, params] of [['', {}, { lengthUnits: 5 }], ['#project', keep(TURN), { shape: 'holder', holderMount: 1, holderSlots: '111' }]]) {
    await calmPage({ hash, stored });
    state.load(params);
    await tick();
    if (!jobs.length) fault('the part is not being built');
    await pressIn('newVersion', 'reload');
    await takenOver('reload');
    seen.push(...reloads);
  }
  return seen;
}, ['#lengthUnits=5', '#project&shape=holder&holderMount=1&holderSlots=111']);

// one at a time, and the focus
for (const [place, id, want] of [['the row', 'newVersion', [null, '#helpBtn']], ['First steps', 'helpNew', [['nvAsk'], 'close of First steps']]]) {
  check(`new version: another tab asks while Reload in ${place} has the focus: [what is there, focus]`, async () => {
    await calmPage();
    if (id === 'helpNew') await use('helpBtn');
    reach(buttonIn(id, 'reload'));
    await theirs(THEIRS);
    return [rowIn(id), focusAt()];
  }, want);
}
/** A notice that no step of these checks leads to: a visit takes the focus with it, and the question comes at once. */
function putNotice() {
  const el = document.createElement('div');
  el.className = 'notice';
  el.dataset.notice = 'put';
  need('notices').append(el);
  return el;
}
check('new version: a notice comes while the row has the focus: row then, when the focus has left it, when the notice has gone', async () => {
  await calmPage();
  reach(buttonIn('newVersion', 'later'));
  const notice = putNotice(), seen = [];
  await tell({});
  await quiet();
  seen.push(row());
  await goOn(need('plan'));
  seen.push(row());
  notice.remove();
  await tell({});
  await quiet();
  return [...seen, row()];
}, [READY, null, READY]);

// the moments at which no row comes: how each begins, and how it ends
const MOMENTS = {
  'a dialog is open': [() => use('pjAdd'), escape],
  'a number field has the focus': [async () => reach(await inView(need('pjSettings').querySelector('[data-key=wallHeight] input[type=number]'))), () => goOn(need('pjSend'))],
  'a route is begun on the plan': [async () => {
    if (chosen('planMode') !== 'draw') await pick('planMode', 'draw');
    reach(need('plan'));
    await plan('Enter');
    if (!isShown('planStep')) fault('no step is open on the plan');
  }, () => plan('Escape')],
  'a part is being built': [async () => { state.set({ lengthUnits: state.getClamped().lengthUnits + 1 }); await tick(); }, answerAll],
  'the pointer is held': [() => { need('planArea').fire('pointerdown'); }, () => { need('planArea').fire('pointerup'); }],
};
check('new version: the row waits for a quiet moment: for each [6 s long, 2.5 s after it, when it begins again]', async () => {
  const seen = {};
  for (const [when, [begin, end]] of Object.entries(MOMENTS)) {
    await calmPage({ copy: {} });
    await begin();
    await tell({ fresh: 'B' });
    await advance(6000);
    const found = [row()];
    await end();
    await quiet();
    found.push(row());
    await begin();
    await quiet();
    seen[when] = [...found, row()];
  }
  return seen;
}, Object.fromEntries(Object.keys(MOMENTS).map((when) => [when, [null, READY, READY]])));
check('new version: keys are pressed, one each second: row meanwhile, 1.9 s after the last one, 2.5 s after it', async () => {
  await calmPage({ copy: {} });
  reach(need('plan'));
  await right(1);
  await tell({ fresh: 'B' });
  const seen = [];
  for (let i = 0; i < 4; i++) { await advance(1000); seen.push(row()); await right(1); }
  for (const ms of [1900, 600]) { await advance(ms); seen.push(row()); }
  return seen;
}, [null, null, null, null, null, READY]);

// First steps, and the real module
check('new version: the line on the network: at the opening, then what is written for each change while First steps is open', async () => {
  await start({ hash: '', stored: {}, copy: {} });
  await use('helpBtn');
  const seen = [need('helpNet').textContent.trim() === text('netWait')];
  for (const [line, key] of [['ready', 'netReady'], ['none', 'netNone'], ['local', 'netLocal'], ['wait', 'netWait']]) {
    const heard = await writtenIn(need('helpNet'), async () => { await tell({ line }); await tell({}); });
    seen.push(isDeepStrictEqual(heard, [text(key)]) || heard);
  }
  return seen;
}, [true, true, true, true, true]);
const onThisComputer = async () => {
  await start({ hash: '', stored: keep(TURN) });
  await answerAll();
  await quiet();
  await pick('side', 'project');
};
check('new version: on this computer nothing is asked of navigator.serviceWorker: after a part was built and Project was opened', async () => {
  await onThisComputer();
  return askedOfWorkers;
}, []);
check('new version: on this computer: the line on the network, row, First steps', async () => {
  await onThisComputer();
  await use('helpBtn');
  return [need('helpNet').textContent.trim() === text('netLocal'), row(), inSheet()];
}, [true, null, null]);
check('new version: the offline copy hears of the start: times before the first part is built, after it', async () => {
  await start({ hash: '', stored: {}, copy: {} });
  await advance(3000);
  const before = offline.starts;
  await answerAll();
  return [before, offline.starts > 0];
}, [0, true]);

// beside it: the same look at what is stored now, before the search for a route
check('new version: another tab writes the list of cables every 100 ms: searches until 399 ms after the last time, 800 ms after it, not said of its answer', async () => {
  await openRoute();
  await fill(controlOf('count:r'), '6');
  for (const count of [7, 8, 9, 10, 11, 12]) {
    await advance(99);
    storage.data['uw-cables'] = JSON.stringify([cable('round', 8, count)]);
    onWindow('storage', { key: 'uw-cables' });
    await advance(1);
  }
  const seen = [];
  for (const ms of [398, 401]) { await advance(ms); seen.push(searches.length); }
  return [...seen, unsaid('#pjCables', verdict('cbFull', 162))];
}, [0, 1, []]);

// ---------------- new version and strip ----------------
/** Which of the three can be seen. */
const together = () => [notices().length > 0 && 'notice', row() && 'row', isShown('hello') && 'strip'].filter(Boolean);
/** Let time pass: were two of them there at once? */
async function twoWithin(ms) {
  let isTwo = false;
  for (let passed = 0; passed < ms; passed += 100) { await advance(100); isTwo ||= together().length > 1; }
  return isTwo;
}
check('new version and strip: a notice, a new version and the strip are due: [seen after 3 s, two at once meanwhile] with all, without the notice, after Later; uw-intro', async () => {
  await start({ hash: '', stored: {}, copy: { fresh: 'B' } });
  need('hello');
  const intro = storage.data['uw-intro'], seen = [];
  const note = async () => { const isTwo = await twoWithin(3000); seen.push([together(), isTwo]); };
  await answerAll();
  const notice = putNotice();
  await tell({});
  await note();
  notice.remove();
  await tell({});
  await note();
  await pressIn('newVersion', 'later');
  await note();
  return [...seen, [intro, storage.data['uw-intro']]];
}, [[['notice'], false], [['row'], false], [['strip'], false], ['new', 'new']]);
check('new version and strip: a new version is ready while the strip has the focus: what is seen then, when the focus has left it', async () => {
  await start({ hash: '', stored: {}, copy: {} });
  reach(buttonIn('hello', 'close'));
  await answerAll();
  await tell({ fresh: 'B' });
  await quiet();
  const seen = [together()];
  await goOn(need('share'));
  await quiet();
  return [...seen, together()];
}, [['strip'], ['row']]);

// ---------------- after all pages ----------------
let projectSeen = false;
const LAST = { name: 'side: favourites are written by the star alone, in all checks of this run: writes beside it', got() {
  if (!projectSeen) fault('no check reached the Project side');
  return favouriteWrites + writesOf('uw-favourites') - starred;
}, want: 0 };

const asked = process.argv.slice(2), names = asked.length ? Object.keys(GROUPS).filter((name) => asked.includes(name)) : Object.keys(GROUPS);
const wrongName = asked.find((name) => !Object.hasOwn(GROUPS, name)), empty = names.find((name) => !GROUPS[name].length);
if (wrongName !== undefined || empty) {
  console.log(wrongName !== undefined ? `planner: no group "${wrongName}", there are ${Object.keys(GROUPS).join(', ')}` : `planner: the group ${empty} has no check`);
  process.exit(1);
}
let fail = 0;
const checks = [...names.flatMap((name) => GROUPS[name]), ...(names.includes('side') ? [LAST] : [])];
for (const { name, got, want } of checks) {
  broken.length = 0;
  let result, error = null;
  try { result = await got(); } catch (e) { error = e; }
  await tick(); // a promise of the page that failed is known only now
  projectSeen ||= !!globalThis.document?.getElementById('projMain')?.shown;
  if (!error && !broken.length && isDeepStrictEqual(result, want)) continue;
  fail++;
  const why = broken.length ? `the page broke: ${broken[0]}` : error ? error.message.split('\n')[0] : `got ${JSON.stringify(result)}, expected ${JSON.stringify(want)}`;
  console.log(`FAIL ${name}: ${why}${reported.length ? ` (console: ${reported.at(-1).split('\n')[0]})` : ''}`);
}
console.log(fail ? `planner: ${fail} of ${checks.length} checks failed` : `planner OK: ${checks.length} checks`);
process.exit(fail ? 1 : 0);
