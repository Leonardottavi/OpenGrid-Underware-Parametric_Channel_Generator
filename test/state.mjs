// What the browser keeps, the worker client, focus and names, the page as a whole, and the print list with its plates.
//   base:   a damaged link, stored list or stored panel state does not stop the page, and does not cost the values and
//           entries that are still good; two open tabs keep each other's items; web/js/builder.js replaces a worker that
//           broke, and web/js/worker.js refuses an invalid part; a 3MF is valid XML whatever the names hold; the page works
//           by keyboard, says names, and stops a build that takes too long
//   choice: the plate and the gap that the browser keeps, alone and on the page
//   work:   web/js/plate-work.js alone: which parts are asked for and when, and the plates that come out
//   list:   the print list with plates on the page: what the screen shows is what the file holds, and each wait ends
//   cables: the kept list of cables, alone and on the page: typed values, its answer for the part, a suggestion used
//   address: the hash of the part shown, with every rail of a holder, and links of 2.x
//   strip:  who is greeted at the first visit, and what ends the greeting for good
// `node test/state.mjs base work` runs these groups, without a name all run. What is missing fails the checks that need
// it, by its name. Expected values are written out here; only texts come from web/js/i18n.js, so that their wording is free.
import { execFile } from 'node:child_process';
import { registerHooks } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { DEFAULTS, clampParams, describe, snapPatch, snapPlan, wallCells, wallJoints } from '../web/geometry.js';
import { CATEGORIES, PRESETS, SHAPES } from '../web/js/parts.js';
import { PRESETS as CASES, SCAD_CASES } from './cases.mjs';
import { openPage } from './dom.mjs';

// ---------------- checks ----------------
const GROUPS = { base: [], choice: [], work: [], list: [], cables: [], address: [], strip: [] };
/** Checks that belong together. They run at the end of this file, when their group is asked for. */
const section = (group, run) => { GROUPS[group].push(run); };
let running = '', fail = 0, cases = 0;
const broken = []; // errors of the page that reach nobody: in a browser they are in the console only
process.on('unhandledRejection', (e) => { broken.push(e?.message ?? String(e)); });
const short = (v) => { const s = JSON.stringify(v) ?? String(v); return s.length > 900 ? `${s.slice(0, 900)}... (${s.length} characters)` : s; };
const fault = (text) => { throw new Error(text); };
/** Run one case: an exception is a failure of that case, not of the script. `want` can be a function, for texts of the page. */
const check = (name, got, want) => {
  cases++;
  let r, wanted = want;
  try {
    r = got();
    if (typeof want === 'function') wanted = want();
    if (broken.length) fault(`the page broke: ${broken[0]}`);
  } catch (e) { r = `${e.name}: ${e.message.split('\n')[0]}`; }
  broken.length = 0;
  if (!isDeepStrictEqual(r, wanted)) { fail++; console.log(`FAIL ${running}: ${name}: got ${short(r)}, expected ${typeof wanted === 'function' ? 'another result' : short(wanted)}`); }
};
const checkLater = async (name, got, want) => {
  let r, error = null;
  try { r = await got(); await tick(); } catch (e) { error = e; } // tick: a promise of the page that failed is known only then
  check(name, () => { if (error) throw error; return r; }, want);
};

// ---------------- a browser around the page ----------------
let store = {}, copies = 0;
const writes = []; // the key of every write
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { writes.push(k); store[k] = v; } },
});
const working = { ...localStorage };
const refuse = () => { throw new Error('refused'); };
const openTab = () => import(`../web/js/state.js?copy=${++copies}`); // one more tab on the same store
// state.js reads localStorage while it loads: a fresh copy for each content
const freshState = (content) => { store = content; return openTab(); };

// time stands still until advance() lets it pass
const realTimeout = setTimeout;
const timers = [], waiting = new Map(); // every delay asked for; the timers still set, a cleared one never fires
let clock = 0;
const tick = () => new Promise((done) => { setImmediate(done); });
/** Let ms milliseconds pass: what falls due runs in its order, with the answers it leads to. */
const advance = async (ms) => {
  const end = clock + ms;
  for (;;) {
    const [next] = [...waiting].filter(([, timer]) => timer.at <= end).sort(([, a], [, b]) => a.at - b.at);
    if (!next) break;
    waiting.delete(next[0]);
    clock = next[1].at;
    next[1].fn();
    await tick();
  }
  clock = end;
};
let heard = {}; // the listeners of the window
const onWindow = (type, event = {}) => { for (const fn of heard[type] ?? []) fn({ type, ...event }); };
Object.assign(globalThis, {
  window: { addEventListener(type, fn) { (heard[type] ??= []).push(fn); } }, location: { search: '', hash: '', pathname: '/', href: 'http://localhost/' },
  history: { replaceState(_, title, url) { location.hash = url.includes('#') ? url.slice(url.indexOf('#')) : ''; } },
  ResizeObserver: class { observe() {} unobserve() {} disconnect() {} }, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
  matchMedia: () => ({ addEventListener() {} }), getComputedStyle: () => ({ colorScheme: 'light' }),
  setTimeout: (fn, ms = 0) => { const id = timers.push(ms); waiting.set(id, { fn, at: clock + ms }); return id; },
  clearTimeout: (id) => { waiting.delete(id); },
});
const blobs = [];
URL.createObjectURL = (blob) => `blob:${blobs.push(blob) - 1}`;
URL.revokeObjectURL = () => {};
console.error = () => {}; // the page reports failed builds there

// The page finds "three" through its import map. The view draws nothing, and a picture, which needs WebGL, is the result as
// text. Every page has its own copy of the modules in web/js, by the query of the module that imports them.
const REPLACED = {
  three: new URL('../web/vendor/three.module.min.js', import.meta.url).href,
  './thumbs.js': 'data:text/javascript,export const thumbnail = String;',
  './viewer.js': `data:text/javascript,${encodeURIComponent(`export const createViewer = () => {
    let mode = 'print';
    return { getMode: () => mode, setMode(m) { mode = m; }, applyTheme() {}, show() {}, marker() {}, frame() {}, setGrid() {}, setDims() {}, screenshot: () => 'data:,' };
  };`)}`,
};
registerHooks({ resolve(name, context, next) {
  const found = next(REPLACED[name] ?? name, context), page = context.parentURL?.match(/\?page=\d+$/)?.[0];
  return page && /\/web\/js\/[\w-]+\.js$/.test(found.url) ? { ...found, url: found.url + page } : found;
} });

// The worker is a list of jobs answered by hand. A job may be sent during the call that asks for it or a moment later:
// tick() before reading the list.
const jobs = [];
let refusals = 0; // how many times "new Worker" throws from now on: never endless, so a client that retries for ever stops
globalThis.Worker = class {
  terminated = false;
  constructor() { if (refusals > 0) { refusals--; throw new Error('refused'); } }
  terminate() { this.terminated = true; }
  postMessage({ id, params, outline }) {
    if (!this.terminated) jobs.push({ worker: this, id, params, outline, reply: (data) => this.onmessage({ data: { id, ...data } }) });
  }
};
const takeJob = async () => { await tick(); return jobs.shift(); }; // undefined: nothing was sent
const answerJob = async (result, error) => { (await takeJob())?.reply({ result, error }); await tick(); };
const triangle = { mesh: { vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: [0, 1, 2], numProp: 3 } };

const TILT = { rotX: 90, dz: 3 }; // (x, y, z) goes to (x, -z, y + 3)
const FACES = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
/** A whole part, as the worker gives it: a box that has this size, in mm, once it is turned over for printing. Its volume
 *  is free, so that the figures tell which part they are for: 1 cm³ for each cell of length, or what weighs `grams`. */
const partOf = (raw, { size: [w, d, h] = [20, 20, 10], grams } = {}, outline = false) => {
  const params = clampParams(raw), volume = grams === undefined ? params.lengthUnits * 1000 : grams / 1.24 * 1000;
  const seen = [[0, 0], [w, 0], [w, d], [0, d]]; // from above
  const corners = [-3, h - 3].flatMap((y) => seen.map(([x, back]) => [x - w / 2, y, 7 - back]));
  return {
    mesh: { vertProperties: new Float32Array(corners.flat()), triVerts: new Uint32Array(FACES), numProp: 3 },
    volume, size: [w, h, d], bbox: { min: [-w / 2, -3, 7 - d], max: [w / 2, h - 3, 7] }, numTri: 12, genus: 0, status: 'NoError',
    printTransform: TILT, params, info: describe(params), ms: 1, ...(outline && { outline: [seen] }),
  };
};
let made = {}; // by length in cells: what partOf gets for it, or a text, the error with which this part fails
const answerPart = (job) => {
  const how = made[clampParams(job.params).lengthUnits];
  job.reply(typeof how === 'string' ? { error: how } : { result: partOf(job.params, how, job.outline === true) });
};
/** Answer until nothing is asked for any more, or `reply` to each job: the jobs, in the order they were sent. */
const serve = async (reply = answerPart) => {
  const sent = [];
  for (let job; sent.length < 200 && (job = await takeJob());) { sent.push(job); if (!job.worker.terminated) reply(job); }
  await tick();
  return sent;
};
const lengths = (sent) => sent.map((job) => job.params.lengthUnits);

// ---------------- the page, and the hands of a person ----------------
let pages = 0, t = null, state = null; // of the page that is open: its texts and its web/js/state.js
const ofPage = (name) => import(`../web/js/${name}.js?page=${pages}`);
const $ = (id) => document.getElementById(id);
const need = (id) => $(id) ?? fault(`no #${id}`);
const isShown = (id) => !!$(id)?.shown;
const label = (el) => el.getAttribute('aria-label');
const files = []; // what was handed over: { name, blob }
const fileNames = () => files.map((file) => file.name);
let app = null; // why web/js/main.js did not start, or null
/** A fresh web/index.html, with nothing left of the page before. */
async function newPage(stored) {
  await tick(); // what the page before still had to do
  store = stored;
  pages++;
  heard = {};
  for (const list of [jobs, files, broken]) list.length = 0;
  waiting.clear();
  openPage();
  document.addEventListener('click', (e) => {
    if (e.target.hasAttribute('download')) files.push({ name: e.target.getAttribute('download'), blob: blobs[e.target.getAttribute('href')?.slice(5)] });
  });
  ({ t } = await ofPage('i18n'));
  state = await ofPage('state');
}
/** The whole page: web/js/main.js. */
async function startPage(stored = {}, hash = '') {
  location.hash = hash;
  await newPage(stored);
  app = await ofPage('main').then(() => null, (e) => e);
}
/** The print list without the rest of the page. */
async function openList(items, options) {
  await newPage({ 'uw-printlist': JSON.stringify(items) });
  (await ofPage('i18n')).setLang('it', false);
  const list = (await ofPage('printlist')).createPrintList($('listDlg'), { onEdit() {}, toast() {}, download() {}, ...options });
  list.open();
  return list;
}
const press = (target, withFocus = true) => {
  const el = typeof target === 'string' ? need(target) : target, name = el.id ? `#${el.id}` : el.dataset.focus;
  if (!el.shown) fault(`${name} is not shown`);
  if (el.disabled) fault(`${name} is disabled`);
  if (withFocus) el.focus();
  el.click();
};
const rowButton = (row, text) => $('listBody').querySelectorAll('.litem')[row].querySelectorAll('button').find((b) => b.textContent === text);
const namesInRows = () => $('listBody').querySelectorAll('.litem b').map((b) => b.textContent);

/** What is wrong with a radio group, '' when nothing is: one Tab stop, the chosen option, and Right moves both. */
const radioFault = (group) => {
  const all = group.querySelectorAll('button');
  const read = () => [all.findIndex((b) => b.getAttribute('aria-checked') === 'true'), ...all.keys().filter((i) => all[i].getAttribute('tabindex') !== '-1')].join();
  const first = +read().split(',')[0], next = (first + 1) % all.length;
  if (read() !== `${first},${first}`) return `chosen, Tab stops: ${read()}`;
  all[first].focus();
  all[first].press('ArrowRight');
  return read() === `${next},${next}` && document.activeElement === all[next] ? '' : `chosen, Tab stops after Right: ${read()}`;
};

// the part in the editor, and its Stop
const onApp = (name, got, want) => checkLater(name, () => { if (app) throw app; return got(); }, want);
const given = []; // the jobs a check has taken
const nextJob = async () => { const job = await takeJob(); if (job) given.push(job); return job; };
const buildApp = async () => { answerPart(await nextJob()); await tick(); };
/** Start a check with nothing left of the one before, also when that one failed half way. */
const calm = async () => {
  for (const job of given.splice(0)) answerPart(job);
  await serve();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  document.active = null;
  $('toast').textContent = '';
  files.length = 0;
};
const onStop = async (name, got, want) => { if (!app) await calm(); await onApp(name, got, want); };
/** Key of the message after a stop, '' for none. One text can be the beginning of another: the longer ones first. */
const stopMessage = () => (isShown('stopped') ? ['stoppedOld', 'stoppedFigures', 'stoppedNone'].find((key) => $('stopped').textContent.includes(t(key))) ?? 'another text' : '');
/** The figures: [volume, marked as those of the earlier part]. */
const figures = () => [+$('stats').textContent.match(/(\d+) cm³/)?.[1], $('stats').textContent.includes(t('statsOld'))];
const clickFile = async (id) => { $(id).focus(); $(id).click(); document.nextFrame(); await tick(); };
const edit = (lengthUnits) => state.load({ lengthUnits });

const { fromHash } = await import('../web/js/state.js');
const { fileName } = await import('../web/js/naming.js');
const { meshTo3MF } = await import('../web/js/export.js');
const partFile = (lengthUnits, ext = '3mf') => fileName({ ...DEFAULTS, lengthUnits }, ext);

// entries of the lists
const A = { id: 'a', name: 'Elbow', hash: 'shape=L&radius=2', at: 1, qty: 3 };
const B = { id: 'b', name: 'All defaults', hash: '', at: 2 }; // the default part has an empty hash
const NEW = { id: 'n', name: 'New', hash: 'radius=3', at: 3 };
const X = { id: 'x', name: 'Kept', hash: 'radius=4', at: 4 }; // no qty: it must stay absent
const loadList = async (entries) => (await freshState({ 'uw-printlist': typeof entries === 'string' ? entries : JSON.stringify(entries) })).printList;

// ---------------- base ----------------
// 1. link: a value that cannot be decoded is skipped, the others are kept
section('base', async () => {
  for (const [hash, want] of [
    ['#shape=%&radius=2', { radius: 2 }],
    ['#shape=L&radius=%', { shape: 'L' }], // not radius 0
    ['#radius=2&type=%E0%A4', { radius: 2 }], // key of an older link, truncated character
    ['#shape=%4C&radius=2', { shape: 'L', radius: 2 }],
    ['', {}],
  ]) check(`link "${hash}"`, () => fromHash(hash), want);

  // 2. stored lists: only objects with a text hash are kept, unchanged and in order, also by the next save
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

  // damaged fields: the entry stays in its place, only the bad field is repaired (one reader for both lists)
  const OBJ = { toString: 1, valueOf: 1 }; // throws when it is used as text or as a number
  for (const [what, bad, good] of [
    ['name an object', { name: OBJ }, { name: '' }],
    ['name a number', { name: 7 }, { name: '' }],
    ['name absent', { name: undefined }, { name: '' }],
    ['qty an object', { qty: OBJ }, { qty: 1 }],
    ['qty null', { qty: null }, { qty: 1 }],
    ['qty the text "7"', { qty: '7' }, { qty: 1 }],
    ['qty 0', { qty: 0 }, { qty: 1 }],
    ['qty -5', { qty: -5 }, { qty: 1 }],
    ['qty 51', { qty: 51 }, { qty: 50 }],
  ]) {
    const l = await loadList([A, { ...X, ...bad }, B]);
    check(`printList entry with ${what}`, () => structuredClone(l.all()), [A, { ...X, ...good }, B]);
  }
  // the rounding of 2.5 is free; 1e999 is read as Infinity, which would never finish a download
  const odd = await loadList('[{"id":"f","name":"","hash":"","qty":2.5},{"id":"i","name":"","hash":"","qty":1e999}]');
  check('printList qty 2.5 and 1e999 become whole numbers in range', () => {
    const [f, i] = odd.all().map((x) => x.qty);
    return [f === 2 || f === 3, Number.isInteger(i) && i >= 1 && i <= 50];
  }, [true, true]);

  // ids: absent, empty and not a text are replaced, a good one is not; remove takes away one entry only
  const ids = await loadList([A, ...[undefined, undefined, '', '', null, null, OBJ].map((id, at) => ({ ...X, id, at })), B]);
  check('printList entries with a bad id get different ones', () => {
    const got = ids.all().map((x) => x.id);
    return [got.length, got[0], got.at(-1), new Set(got).size, got.every((id) => typeof id === 'string' && id !== '')];
  }, [9, 'a', 'b', 9, true]);
  check('printList remove of an entry stored without id leaves the others', () => {
    ids.remove(ids.all()[1].id);
    return ids.all().map((x) => x.at);
  }, [1, 1, 2, 3, 4, 5, 6, 2]);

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
});

// 4. stored panel state: anything but a plain object counts as nothing saved, and a group toggled
// afterwards is saved. The stub has only what createPanel touches for a bridge: no layout, no real queries,
// but the same query gives the same element again.
section('base', async () => {
  class Stub {
    attrs = {}; kids = []; on = {}; found = {}; dataset = {}; style = { setProperty() {} };
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener(k, fn) { this.on[k] = fn; }
    append(...kids) { this.kids.push(...kids); }
    replaceChildren(...kids) { this.kids = kids; }
    querySelector(q) { return this.found[q] ??= new Stub(); }
    querySelectorAll() { return []; }
  }
  /** Build the panel, close the group "shape": [is "shape" open, is "thick" open, what is saved then]. */
  const panelFrom = async (content) => {
    globalThis.document = { createElement: () => new Stub(), createElementNS: () => new Stub(), getElementById: () => new Stub() };
    store = { 'uw-groups': content };
    const { createPanel } = await import(`../web/js/controls.js?copy=${++copies}`);
    const root = new Stub();
    createPanel(root, { set() {}, hover() {} }).update(clampParams({ ...DEFAULTS, shape: 'bridge' }));
    const group = (id) => root.kids[SHAPES.bridge.groups.findIndex((g) => g.id === id)];
    const open = ['shape', 'thick'].map((id) => 'open' in group(id).attrs);
    group('shape').open = false;
    group('shape').on.toggle();
    return [...open, JSON.parse(store['uw-groups'])];
  };
  for (const [what, content, want] of [
    ['null', 'null', [true, false, { 'bridge:shape': false }]],
    ['a number', '7', [true, false, { 'bridge:shape': false }]],
    ['a string', '"text"', [true, false, { 'bridge:shape': false }]],
    ['an array', '[]', [true, false, { 'bridge:shape': false }]],
    ['broken JSON', '{broken', [true, false, { 'bridge:shape': false }]],
    ['a good object', '{"bridge:thick":true,"L:ends":true}', [true, true, { 'bridge:thick': true, 'L:ends': true, 'bridge:shape': false }]],
  ]) {
    const got = await panelFrom(content).catch((e) => e);
    check(`panel from uw-groups ${what}`, () => { if (got instanceof Error) throw got; return got; }, want);
  }
});

// 5. two open tabs, both loaded before the first change: the second change keeps the first one, and the
// first tab shows both
section('base', async () => {
  const KEYS = { printList: 'uw-printlist', favourites: 'uw-favourites' };
  for (const [list, what, first, second, want] of [
    ['favourites', 'add, then add', (l) => l.add({ ...NEW }), (l) => l.add({ ...X }), [A, B, NEW, X]],
    ['printList', 'add, then update', (l) => l.add({ ...NEW }), (l) => l.update('a', { qty: 5 }), [{ ...A, qty: 5 }, B, NEW]],
    ['printList', 'add, then remove of two', (l) => l.add({ ...NEW }), (l) => l.remove('a', 'b'), [NEW]],
    ['printList', 'remove, then add', (l) => l.remove('a'), (l) => l.add({ ...NEW }), [B, NEW]],
    ['printList', 'update, then update of another item', (l) => l.update('a', { qty: 5 }), (l) => l.update('b', { qty: 2 }), [{ ...A, qty: 5 }, { ...B, qty: 2 }]],
  ]) {
    const one = (await freshState({ [KEYS[list]]: JSON.stringify([A, B]) }))[list];
    const two = (await openTab())[list];
    check(`${list} in two tabs, ${what}: [stored, shown by the first]`, () => {
      first(one);
      second(two);
      return [JSON.parse(store[KEYS[list]]), one.all()];
    }, [want, want]);
  }
  const adder = await loadList([A, B]);
  const remover = (await openTab()).printList;
  check('printList does not store its own item again after another tab removed it', () => {
    adder.add({ ...NEW });
    remover.remove('n');
    adder.add({ ...X });
    return JSON.parse(store['uw-printlist']);
  }, [A, B, X]);
  const emptied = await loadList([A]);
  check('printList is empty when the stored key is gone', () => { delete store['uw-printlist']; return emptied.all(); }, []);

  // storage that fails: this page keeps its items, and does not erase what another tab saves later
  for (const [what, content, broken, want] of [
    ['writes rejected', [A], { setItem: refuse }, [A, NEW, X]],
    ['writes rejected and damaged text', '[broken', { setItem: refuse }, [NEW, X]],
    ['reads and writes rejected', [A], { getItem: refuse, setItem: refuse }, [A, NEW, X]],
  ]) {
    const l = await loadList(content);
    Object.assign(localStorage, broken);
    check(`printList with ${what} keeps two added items`, () => { l.add({ ...NEW }); l.add({ ...X }); return structuredClone(l.all()); }, want);
    Object.assign(localStorage, working);
    const other = (await openTab()).printList;
    check(`printList after ${what} keeps an item another tab saved`, () => {
      other.add({ ...B, id: 'o' });
      l.add({ ...B, id: 'p' });
      return JSON.parse(store['uw-printlist']).filter((x) => x.id === 'o').length;
    }, 1);
  }

  // an entry that can be read but not written back: JSON.stringify runs out of stack on this depth, JSON.parse does not
  const deep = `{"id":"e","name":"E","hash":"","x":${'{"0":'.repeat(5000)}1${'}'.repeat(5000)}}`;
  for (const [what, change, want] of [
    ['add', (l) => l.add({ ...NEW }), ['a 3', 'e 1', 'n 1']],
    ['update', (l) => l.update('a', { qty: 5 }), ['a 5', 'e 1']],
    ['remove', (l) => l.remove('a'), ['e 1']],
  ]) {
    const l = await loadList([A]);
    const text = `[${JSON.stringify(A)},${deep}]`;
    store['uw-printlist'] = text; // saved by another tab
    check(`printList ${what} with an entry too deep to save: [shown, stored text unchanged]`, () => {
      change(l);
      return [l.all().map((x) => `${x.id} ${x.qty ?? 1}`), store['uw-printlist'] === text];
    }, [want, true]);
  }
});

// 6. buttons of the print list, with another tab open
section('base', async () => {
  const page = await openList([A, B]);
  const { printList: pageItems } = state; // the copy the buttons use
  const otherTab = (await openTab()).printList;
  const storedQty = () => JSON.parse(store['uw-printlist'])[0].qty;
  const onScreen = (name) => namesInRows().includes(name);

  check('"+" and "−" start from the quantity another tab stored', () => {
    otherTab.update('a', { qty: 10 });
    rowButton(0, '+').click();
    const plus = storedQty();
    otherTab.update('a', { qty: 20 });
    rowButton(0, '−').click();
    return [plus, storedQty()];
  }, [11, 19]);

  check('"Clear" keeps an item that was not on screen, and shows it: [stored, on screen]', () => {
    otherTab.add({ ...NEW });
    $('listClear').click();
    return [JSON.parse(store['uw-printlist']), onScreen(NEW.name)];
  }, [[NEW], true]);

  check('"+" on a part another tab removed: [stored, removed part on screen, other part on screen]', () => {
    otherTab.add({ ...B });
    otherTab.remove('n');
    rowButton(0, '+').click();
    return [JSON.parse(store['uw-printlist']), onScreen(NEW.name), onScreen(B.name)];
  }, [[B], false, true]);

  const shownBefore = onScreen(B.name);
  store['uw-printlist'] = '[]';
  $('listDownload').click();
  await tick();
  check('a download of a list another tab emptied takes the old rows away: [on screen before, after]', () => [shownBefore, onScreen(B.name)], [true, false]);

  for (const item of [A, B]) { pageItems.add({ ...item }); page.render(); }
  check('Download is enabled by parts added after a click on an empty list', () => !$('listDownload').disabled, true);

  for (const [what, error] of [
    ['a finished download, list emptied meanwhile', undefined],
    ['a failed download, list emptied meanwhile', 'no part'],
  ]) {
    await openList([A]);
    $('listDownload').click();
    $('listClear').click();
    await serve((job) => job.reply(error ? { error } : { result: partOf(job.params) }));
    check(`Download enabled after ${what}`, () => !$('listDownload').disabled, false);
  }

  const { picture, clearPictures } = await import(`../web/js/gallery.js?copy=${++copies}`); // no pictures yet
  jobs.length = 0;
  const again = async (...answer) => { const url = picture('k', {}); await answerJob(...answer); return url; };
  const urls = [await again(undefined, 'no part'), await again('good'), await again('built twice')];
  check('a picture that failed is built again, a good one is not', () => urls, ['', 'good', 'good']);
  clearPictures(); // a theme change
  picture('k', {});
  clearPictures();
  const newer = picture('k', {});
  await answerJob(undefined, 'no part'); // the older request
  await answerJob('newer');
  const kept = [await newer, await again('built twice')];
  check('a picture stays when an older request for it failed', () => kept, ['newer', 'newer']);
});

// 7. newest() of the worker client, in a copy of its own: the result or the error of the newest build. The
// worker answers in the order of the requests, and a request that was replaced is never sent.
section('base', async () => {
  jobs.length = 0;
  const builder = await import(`../web/js/builder.js?copy=${++copies}`);
  const request = (lane) => { builder[lane]({}).catch(() => {}); };
  /** Ask now; what comes out: the result, { error } or, after a second, "still waiting". */
  const askNewest = () => Promise.race([
    (async () => builder.newest())().catch((e) => ({ error: e.message })),
    new Promise((done) => { realTimeout(done, 1000, 'still waiting'); }),
  ]);
  const checkNewest = async (name, asked, want) => { const got = await Promise.all(asked); check(`newest build ${name}`, () => got, want); };

  request('queue');
  await checkNewest('is null while only a background job was requested', [askNewest()], [null]);
  await answerJob('picture');

  request('build');
  const during = askNewest();
  await answerJob('first');
  request('queue');
  const besideJob = askNewest();
  await answerJob('picture');
  await checkNewest('asked [while it runs, after it with a background job running, after that job]', [during, besideJob, askNewest()], ['first', 'first', 'first']);

  request('build'); // sent, and fails below
  await tick();
  const whileOld = askNewest();
  request('build'); // waits, and is replaced by the next one
  const whileReplaced = askNewest();
  request('build');
  await answerJob(undefined, 'old error');
  request('build'); // arrives while the third one runs
  await answerJob('third');
  await answerJob('last');
  await checkNewest('with newer requests while waiting, asked [before an older one failed, before one was replaced]', [whileOld, whileReplaced], ['last', 'last']);

  request('build');
  const beforeError = askNewest();
  await answerJob(undefined, 'no part');
  await checkNewest('that failed, asked [before, after]', [beforeError, askNewest()], [{ error: 'no part' }, { error: 'no part' }]);
  request('build');
  await answerJob('repaired');
  await checkNewest('after a failed one', [askNewest()], ['repaired']);
});

// 8. a worker that broke is replaced. Each case has a client of its own; ask() notes under its name how a request ended.
section('base', async () => {
  const newClient = async () => {
    jobs.length = 0; // what a failed case left
    const lanes = await import(`../web/js/builder.js?copy=${++copies}`);
    const ended = {}, asked = {};
    const ask = (lane, name) => {
      asked[name] = lanes[lane]({ name });
      asked[name].then((r) => { ended[name] = r; }, (e) => { ended[name] = e.stopped === true ? 'stopped' : 'rejected'; });
    };
    return { ask, ended, asked, lanes };
  };
  const built = (job) => job.reply({ result: 'built' });
  const names = (sent) => sent.map((job) => job.params.name);

  for (const [what, breakIt] of [
    ['onerror', (job) => job.worker.onerror({ message: 'lost' })],
    ['a fatal reply', (job) => job.reply({ error: 'lost', fatal: true })],
    ['a broken reply', (job) => job.reply({ error: 'lost', broken: true })],
  ]) {
    const { ask, ended } = await newClient();
    ask('queue', 'running');
    const lost = await takeJob();
    ask('queue', 'picture');
    ask('build', 'edited');
    breakIt(lost);
    const sent = await serve(built);
    check(`waiting jobs after ${what}: [ended, sent, workers used, old one among them, old one terminated]`,
      () => [ended, names(sent), new Set(sent.map((job) => job.worker)).size, sent.some((job) => job.worker === lost.worker), lost.worker.terminated],
      [{ running: 'rejected', edited: 'built', picture: 'built' }, ['edited', 'picture'], 1, false, true]);

    const idle = await newClient();
    idle.ask('build', 'alone');
    const last = await takeJob();
    breakIt(last);
    await tick();
    idle.ask('build', 'next');
    const [next] = await serve(built);
    check(`next request after ${what} with nothing waiting: [ended, on a new worker]`, () => [idle.ended, !!next && next.worker !== last.worker], [{ alone: 'rejected', next: 'built' }, true]);
  }

  const plain = await newClient();
  plain.ask('queue', 'invalid');
  const refused = await takeJob();
  plain.ask('queue', 'next');
  refused.reply({ error: 'invalid mesh' });
  const after = await serve(built);
  check('a part that cannot be built does not cost the worker: [ended, on the same worker, terminated]', () => [plain.ended, after[0]?.worker === refused.worker, refused.worker.terminated],
    [{ invalid: 'rejected', next: 'built' }, true, false]);

  const late = await newClient();
  late.ask('build', 'old');
  const old = await takeJob();
  late.ask('build', 'new');
  old.worker.onerror({ message: 'lost' });
  const current = await takeJob();
  for (const id of [old.id, current?.id]) {
    for (const data of [{ result: 'late' }, { error: 'late', fatal: true }]) old.worker.onmessage?.({ data: { id, ...data } });
  }
  old.worker.onerror?.({ message: 'late' });
  await tick();
  const meanwhile = { ...late.ended };
  current?.reply({ result: 'built' });
  await tick();
  check('late messages of a replaced worker change nothing: [ended before the answer, after it]', () => [meanwhile, late.ended], [{ old: 'rejected' }, { old: 'rejected', new: 'built' }]);

  for (const [what, times, waiting] of [
    ['once', 1, { edited: 'rejected', picture: 'built' }],
    ['every time', 50, { edited: 'rejected', picture: 'rejected' }],
  ]) {
    const { ask, ended } = await newClient();
    ask('queue', 'running');
    const lost = await takeJob();
    ask('queue', 'picture');
    ask('build', 'edited');
    refusals = times;
    lost.worker.onerror({ message: 'lost' });
    await serve(built);
    refusals = 0;
    ask('build', 'later');
    await serve(built);
    check(`a new worker that cannot start ${what}, then can: how the requests ended`, () => ended, { running: 'rejected', ...waiting, later: 'built' });
  }

  const hopeless = await newClient();
  for (const name of ['a', 'b', 'c']) hopeless.ask('queue', name);
  hopeless.ask('build', 'edited');
  const tried = await serve((job) => job.worker.onerror({ message: 'lost' }));
  check('a worker that always fails gets each job once: [sent, ended]', () => [names(tried).sort(), hopeless.ended],
    [['a', 'b', 'c', 'edited'], { a: 'rejected', b: 'rejected', c: 'rejected', edited: 'rejected' }]);

  const start = await newClient();
  start.ask('queue', 'picture');
  start.ask('build', 'edited');
  const started = await serve(built);
  check('a build asked right after a picture is sent first', () => names(started), ['edited', 'picture']);

  // stop() ends one job: the one whose promise it gets, or the one that runs now
  const checkStop = async (name, got, want) => { const r = await got().catch((e) => `${e.name}: ${e.message}`); check(name, () => r, want); };
  await checkStop('stop of a background job that [waits, runs, has ended]: [returned, worker ended by it], then [ended, sent, on a new worker]', async () => {
    const { ask, ended, asked, lanes } = await newClient();
    ask('queue', 'running');
    const { worker } = await takeJob();
    for (const name of ['waiting', 'last']) ask('queue', name);
    const stops = ['waiting', 'running', 'running'].map((name) => [lanes.stop(asked[name]), worker.terminated]);
    const sent = await serve(built);
    stops.push([lanes.stop(asked.last), sent[0].worker.terminated]);
    return [stops, ended, names(sent), sent[0].worker !== worker];
  }, [[[true, false], [true, true], [false, true], [false, false]], { running: 'stopped', waiting: 'stopped', last: 'built' }, ['last'], true]);
  await checkStop('stop of the job that runs: [returned with none, of an older build, of the newer one, with none left], ended, a late answer included', async () => {
    const { ask, ended, lanes } = await newClient();
    const stops = [lanes.stop()];
    ask('build', 'older');
    const older = await takeJob();
    ask('build', 'newer');
    stops.push(lanes.stop());
    const newer = await takeJob();
    for (const id of [older.id, newer.id]) older.worker.onmessage?.({ data: { id, result: 'late' } });
    stops.push(lanes.stop());
    await tick();
    stops.push(lanes.stop());
    return [stops, ended, await lanes.newest().catch((e) => e.stopped)];
  }, [[false, true, true, false], { older: 'stopped', newer: 'stopped' }, true]);
});

// 9. the real worker with the real engine: only its "self" is replaced
section('base', async () => {
  const replies = [];
  globalThis.self = { postMessage: (data) => { replies.push(data); } };
  await import('../web/js/worker.js');
  /** How the worker answers: [has a result with triangles, has an error text, says it is broken]. */
  const workerSays = async (params) => {
    await self.onmessage({ data: { id: 1, params } });
    const { result, error, broken } = replies.pop() ?? {};
    return [result?.numTri > 0, typeof error === 'string' && error !== '', !!broken];
  };
  // a memory fault of the engine cannot be had at will: it is thrown while the part is built
  const throwing = (error) => ({ get shape() { throw error; } });
  for (const [what, params, want] of [
    ['a good part', {}, [true, false, false]],
    ['a part whose mesh is invalid', { pitch: 20, edgeGap: 5, wallThickness: 5 }, [false, true, false]],
    ['a part that throws', throwing(new Error('no part')), [false, true, false]],
    ['an engine that broke', throwing(new WebAssembly.RuntimeError('memory access out of bounds')), [false, true, true]],
  ]) {
    const got = await workerSays(params);
    check(`worker, ${what}: [result, error, broken]`, () => got, want);
  }
  // the engine throws a C++ exception as a bare number, which says nothing to the user
  await self.onmessage({ data: { id: 1, params: throwing(5324) } });
  const { error: numberText, broken: numberBroke } = replies.pop();
  check('worker, a number thrown by the engine: [error, broken]', () => [numberText, numberBroke], ['engine exception (5324)', true]);
});

// 10. names in a 3MF: what XML 1.0 forbids is not written, not even as a character reference; the rest stays
section('base', async () => {
  const FORBIDDEN = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;
  const bad = [...Array(32).keys(), 0xD800, 0xDFFF, 0xFFFE, 0xFFFF].filter((c) => ![9, 10, 13].includes(c)).map((c) => String.fromCharCode(c));
  const good = '\t\n\r \x7F\u{D7FF}\u{E000}\u{FFFD}\u{10000}\u{10FFFF}é😀';
  const xml = new TextDecoder().decode(meshTo3MF(triangle.mesh, `${bad.join('-')}|${good}`));
  for (const [where, pattern] of [['part name', /<object [^>]*name="([^"]*)"/], ['title', /<metadata name="Title">([^<]*)</]]) {
    check(`3MF ${where}: [forbidden characters, allowed ones kept]`, () => {
      const text = xml.match(pattern)[1].replace(/&#(x?)([\da-f]+);/gi, (_, hex, n) => String.fromCodePoint(parseInt(n, hex ? 16 : 10)));
      return [(text.match(FORBIDDEN) ?? []).length, text.endsWith(`|${good}`)];
    }, [0, true]);
  }
});

// 11. focus, keys and names, on web/index.html as test/dom.mjs shows it. Built again for each group of checks.
section('base', async () => {
  const { getLang, setLang, t } = await import('../web/js/i18n.js');
  const { createGallery } = await import('../web/js/gallery.js');
  const { createPanel, num } = await import('../web/js/controls.js');
  const focus = await import('../web/js/focus.js').catch(() => ({})); // missing: only the checks that use it fail
  const freshPage = () => { openPage(); setLang(getLang(), false); };
  /** One button per text inside #controls; a text is also the data-focus value. */
  const buttonsIn = (root, values) => {
    root.replaceChildren(...values.map((v) => Object.assign(document.createElement('button'), { textContent: v })));
    for (const b of root.children) b.dataset.focus = b.textContent;
    return root.children;
  };

  const before = ['card:x', 'del:a', 'card:"]\\', 'del:b', 'del:c'];
  for (const [what, focused, now, want] of [
    ['finds the same key again', 'card:"]\\', ['del:n', 'card:"]\\', 'card:x'], ['card:"]\\', true, []]],
    ['gives the old position among its kind to the fallback', 'del:b', ['card:x', 'del:a'], ['card:x', true, [1]]],
    ['does nothing without a target', 'del:b', [], ['', undefined, [1]]],
  ]) {
    await checkLater(`keepFocus ${what}: [focused, without scrolling, positions asked]`, () => {
      freshPage();
      const root = $('controls'), asked = [];
      buttonsIn(root, before).find((b) => b.dataset.focus === focused).focus();
      document.focusOptions = undefined;
      focus.keepFocus(root, () => { buttonsIn(root, now); }, (i) => { asked.push(i); return root.children[0]; });
      return [document.activeElement.dataset.focus ?? '', document.focusOptions?.preventScroll, asked];
    }, want);
  }
  await checkLater('keepFocus leaves alone [the focus outside root, an element that stays]', () => {
    freshPage();
    const root = $('controls'), [first] = buttonsIn(root, before);
    const calls = [];
    for (const [el, redraw] of [[$('undo'), () => buttonsIn(root, before)], [first, () => {}]]) {
      if (el === first) root.replaceChildren(first);
      el.focus();
      document.focusOptions = 'not called';
      focus.keepFocus(root, redraw, () => root.children[0]);
      calls.push(document.activeElement === el && document.focusOptions === 'not called');
    }
    return calls;
  }, [true, true]);

  await checkLater('passFocus: focused after [a disabled, b disabled, both disabled, none disabled, focus elsewhere]', () => [
    ['a', true, false], ['b', false, true], ['a', true, true], ['a', false, false], ['c', true, false],
  ].map(([focused, offA, offB]) => {
    freshPage();
    const [a, b, c] = buttonsIn($('controls'), ['a', 'b', 'c']);
    ({ a, b, c })[focused].focus();
    a.disabled = offA; b.disabled = offB;
    focus.passFocus(a, b);
    return document.activeElement.textContent;
  }), ['b', 'a', 'a', 'a', 'c']);

  await checkLater('holdFocus: focused after [the focus was lost, it stayed on the button, the user moved on, the button never had it]', () => [
    ['a', (a) => { document.nextFrame(); a.disabled = false; }],
    ['a', (a) => { a.disabled = false; }],
    ['a', (a, b) => { b.focus(); a.disabled = false; }],
    ['b', (a, b) => { b.blur(); a.disabled = false; }],
  ].map(([focused, meanwhile]) => {
    freshPage();
    const [a, b] = buttonsIn($('controls'), ['a', 'b']);
    ({ a, b })[focused].focus();
    const giveBack = focus.holdFocus(a);
    a.disabled = true;
    meanwhile(a, b);
    giveBack();
    return document.activeElement.dataset.focus ?? 'none';
  }), ['a', 'a', 'b', 'none']);

  await checkLater('choose: [state, tabindex] of three buttons, with the second chosen and with none', () => {
    freshPage();
    const all = buttonsIn($('controls'), ['a', 'b', 'c']);
    const read = (attr) => all.map((b) => `${b.getAttribute(attr)} ${b.getAttribute('tabindex')}`);
    focus.choose(all, (b) => b.textContent === 'b');
    const second = read('aria-checked');
    focus.choose(all, () => false, 'aria-selected');
    return [second, read('aria-selected')];
  }, [['false -1', 'true 0', 'false -1'], ['false 0', 'false -1', 'false -1']]);

  const NONE = [null, false]; // [button clicked, preventDefault() called]
  for (const [what, tabs, rows] of [
    ['a radio group', false, [
      ['b', 'ArrowRight', ['c', true]], ['b', 'ArrowDown', ['c', true]], ['c', 'ArrowRight', ['a', true]],
      ['b', 'ArrowLeft', ['a', true]], ['b', 'ArrowUp', ['a', true]], ['a', 'ArrowUp', ['c', true]],
      ['b', 'Enter', NONE], ['b', 'x', NONE],
      ['b', 'ArrowRight', NONE, { ctrlKey: true }], ['b', 'ArrowRight', NONE, { altKey: true }], ['b', 'ArrowRight', NONE, { metaKey: true }]]],
    ['tabs', true, [
      ['c', 'ArrowRight', ['a', true]], ['a', 'ArrowLeft', ['c', true]], ['b', 'Home', ['a', true]], ['b', 'End', ['c', true]],
      ['b', 'ArrowDown', NONE], ['b', 'ArrowUp', NONE], ['b', 'End', NONE, { ctrlKey: true }]]],
  ]) {
    await checkLater(`arrows in ${what}: [button clicked while it had the focus, key used]`, () => rows.map(([from, key, , init]) => {
      freshPage();
      const group = $('controls'), all = buttonsIn(group, ['a', 'b', 'c']);
      let clicked = null;
      for (const b of all) b.addEventListener('click', () => { clicked = document.activeElement === b ? b.textContent : `${b.textContent} without focus`; });
      focus.arrows(group, () => all, tabs);
      const b = all.find((x) => x.textContent === from);
      b.focus();
      const used = b.press(key, init).defaultPrevented;
      return [clicked, used];
    }), rows.map(([, , want]) => want));
  }

  /** The panel for these settings. It follows its own changes, as in main.js, and counts them. */
  const openPanel = (params) => {
    freshPage();
    let raw = { ...DEFAULTS, ...params };
    const root = $('controls');
    const panel = createPanel(root, { set(patch) { p.changes++; p.update(patch); }, hover() {} });
    const p = { root, changes: 0, update(patch, visit) { raw = { ...raw, ...patch }; p.q = clampParams(raw); panel.update(p.q, visit); }, ctl: (key) => root.querySelector(`[data-key=${key}]`) };
    p.update({});
    return p;
  };
  // a hook one cell deep offers two ends, and shows the one where the slot of the part is open
  const slotButtons = (p) => p.ctl('slotPos').querySelectorAll('[role=radio]'), shownSlot = (p) => slotButtons(p).filter((b) => b.getAttribute('aria-checked') === 'true');
  for (const [what, kept, side] of [
    ['13 mm', { slotPos: 'mm', slotPosMm: 13 }, 'bottom'], ['14 mm', { slotPos: 'mm', slotPosMm: 14 }, 'top'],
    ['15.85 mm', { slotPos: 'mm', slotPosMm: 15.85 }, 'top'], ['the centre', { slotPos: 'center' }, 'top'],
  ]) {
    await checkLater(`slot of a hook one cell deep, kept ${what}: [offered, shown, shown at two cells, written by the button shown]`, () => {
      const p = openPanel({ shape: 'hook', ...kept }), shown = () => shownSlot(p).map((b) => b.dataset.v), first = [slotButtons(p).map((b) => b.dataset.v), shown()];
      p.update({ hookDepth: 2 });
      const deeper = shown();
      p.update({ hookDepth: 1 });
      shownSlot(p)[0].click();
      return [...first, deeper, p.changes, p.q.slotPos];
    }, [['bottom', 'top'], [side], [kept.slotPos], 1, side]);
  }
  await checkLater('buttons taken out of a locked panel and back after it: [state of each, written by a press]', () => {
    const visit = (locked) => ({ params: {}, fixed: (key) => key === 'shape', usual: DEFAULTS, own: () => false, shut: [], floorLimit: null, passage: null, locked });
    const p = openPanel({ shape: 'hook', hookDepth: 2 }), state = () => slotButtons(p).map((b) => `${b.dataset.v} ${b.disabled || b.getAttribute('aria-disabled') === 'true' ? 'off' : 'on'}`);
    p.update({}, visit(true));
    const locked = state();
    p.update({ hookDepth: 1 }, visit(true)); // another tab made it shorter
    p.update({}, visit(false));
    p.update({ hookDepth: 2 }, visit(false));
    const back = state();
    slotButtons(p)[1].click();
    return [locked, back, p.q.slotPos];
  }, [['bottom off', 'center off', 'top off', 'mm off'], ['bottom on', 'center on', 'top on', 'mm on'], 'center']);
  const HOLDER = { shape: 'holder', holderWidthMode: 'cells', holderWidthCells: 3, holderDepth: 2, holderStop: 'start' };
  // every shape, with the settings that show more of the panel
  const PANELS = [...Object.keys(SHAPES).filter((shape) => shape !== 'holder').map((shape) => ({ shape })),
    HOLDER, { ...HOLDER, holderWindow: true, holderDepthMode: 'mm', holderDepthMm: 60 }, { lengthMode: 'mm' }, { heightMode: 'mult' }];
  const visible = (root, selector) => root.querySelectorAll(selector).filter((el) => el.shown);
  /** Look at the visible elements of every panel; gives the wrong ones, each with its panel. */
  const wrongIn = (selector, wrong) => PANELS.flatMap((params) => {
    const p = openPanel(params);
    return visible(p.root, selector).flatMap((el) => {
      const w = el.shown && wrong(el, p); // an earlier one can have changed the panel
      return w ? [`${params.shape ?? 'straight'} ${el.closest('.ctl')?.dataset.key}: ${w}`] : [];
    });
  });

  // the plans: [settings with all targets off, with all on (snaps: some, all), control, name of the drawing, names of the targets]
  const sides = (n, key, left, right) => [...Array(n).keys()].flatMap((i) => [left, right].map((side) => () => t(key, { n: i + 1, side: t(side) })));
  const plainNames = (n, key) => [...Array(n).keys()].map((i) => () => t(key, { n: i + 1 }));
  const crossing = clampParams({ ...DEFAULTS, shape: 'T' });
  const holder = clampParams({ ...DEFAULTS, ...HOLDER });
  const plate = snapPlan(holder);
  const PLANS = {
    exits: [{ lengthUnits: 3 }, { exitsL: '*', exitsR: '*', opensL: '*', opensR: '*' }, 'exits', 'exits',
      [...sides(2, 'jointName', 'sideLeft', 'sideRight'), ...sides(3, 'cellName', 'sideLeft', 'sideRight')]],
    curve: [{ shape: 'L', armA: 2, armB: 1 }, { opensL: '*', opensR: '*' }, 'exits', 'opens', sides(3, 'cellName', 'sideOuter', 'sideInner')],
    joints: [{ shape: 'T' }, { exitsJ: '*' }, 'exitsJ', 'exits', plainNames(wallJoints(crossing).length, 'jointNameN')],
    cells: [{ shape: 'T' }, { opensJ: '*' }, 'opensJ', 'opens', plainNames(wallCells(crossing).length, 'cellNameN')],
    snaps: [{ ...HOLDER, ...snapPatch(holder, () => 1) }, snapPatch(holder, () => 9), 'holderSlots', 'holderMount',
      plate.zs.flatMap((_, r) => plate.xs.map((__, c) => () => t('snapName', { r: r + 1, c: c + 1 })))],
  };
  for (const [what, [off, on, key, name, targets]] of Object.entries(PLANS)) {
    await checkLater(`a key held on a target of the plan "${what}": [changes after Enter, Space, both repeated; keys used]`, () => {
      const p = openPanel(off);
      const press = (k, repeat) => p.ctl(key).querySelectorAll('[role=switch]').at(-1).press(k, { repeat }).defaultPrevented;
      const used = [press('Enter', false), press(' ', false)];
      const once = p.changes;
      used.push(press('Enter', true), press(' ', true));
      return [once, p.changes, used];
    }, [2, 2, [true, true, true, true]]);

    await checkLater(`names of the plan "${what}": [drawing, targets, same after a change of state, states differ]`, () => {
      const p = openPanel(off);
      const read = (get) => p.ctl(key).querySelectorAll('[role=switch]').map(get);
      const drawing = label(p.ctl(key).querySelector('svg'));
      const names1 = read(label), states = read((x) => x.getAttribute('aria-checked'));
      p.update(on);
      return [drawing, [...names1].sort(), isDeepStrictEqual(names1, read(label)), !isDeepStrictEqual(states, read((x) => x.getAttribute('aria-checked')))];
    }, [t(name), targets.map((get) => get()).sort(), true, true]);
  }
  await checkLater('quick-set rows of [exits, openings, joints, cells, snaps]: role and name', () => [
    [PLANS.exits, '[data-quick=exits]'], [PLANS.exits, '[data-quick=opens]'], [PLANS.joints, '.seg'], [PLANS.cells, '.seg'], [PLANS.snaps, '[data-quick]'],
  ].map(([[params, , key], selector]) => {
    const row = openPanel(params).ctl(key).querySelector(selector);
    return [row.getAttribute('role'), label(row)];
  }), ['exits', 'opens', 'exits', 'opens', 'holderMount'].map((key) => ['group', t(key)]));

  await checkLater('radio groups of the panel that do not work by keyboard', () => wrongIn('[role=radiogroup]', radioFault), []);
  await checkLater('open-corner group: [role, name, roles of the buttons]', () => {
    const group = openPanel(PLANS.exits[0]).root.querySelector('[data-corner]');
    return [group.getAttribute('role'), label(group), group.querySelectorAll('button').map((b) => b.getAttribute('role'))];
  }, ['radiogroup', t('cornerEnd'), ['radio', 'radio', 'radio']]);

  await checkLater('reset button: [name, title, first input of the setting focused after it]', () => {
    const p = openPanel({ wallHeight: 30 });
    const reset = p.ctl('wallHeight').querySelector('.reset');
    const said = [label(reset), reset.title];
    reset.focus();
    reset.click();
    document.nextFrame();
    return [...said, document.activeElement === p.ctl('wallHeight').querySelector('input')];
  }, [t('resetName', { name: t('height') }), t('reset', { v: DEFAULTS.wallHeight }), true]);
  await checkLater('sliders whose spoken value is not the one on screen, or is said twice', () => wrongIn('input[type=range]', (range) => {
    const out = range.closest('.ctl').querySelector('output');
    const want = out ? out.textContent : `${num(range.value)} mm`;
    if (range.getAttribute('aria-valuetext') !== want) return `${range.getAttribute('aria-valuetext')}, not ${want}`;
    return out && out.getAttribute('aria-live') !== 'off' ? 'aria-live is not off' : '';
  }), []);

  await checkLater('settings that do not point to their hint', () => wrongIn('.ctl > .hint', (hint) => {
    const ctl = hint.closest('.ctl'), id = `hint-${ctl.dataset.key}`;
    const fields = ctl.querySelectorAll('input, [role=radiogroup], .snaps svg');
    return hint.id === id && fields.every((x) => x.getAttribute('aria-describedby') === id) ? '' : `hint "${hint.id}"`;
  }), []);
  await checkLater('hints of the drawings [exits, curve, joints, cells]', () => ['exits', 'curve', 'joints', 'cells'].map((plan) => {
    const [params, , key] = PLANS[plan];
    const id = openPanel(params).ctl(key).querySelector('svg').getAttribute('aria-describedby');
    return [id, $(id)?.textContent];
  }), [['hint-exits', t('exitsHint')], ['hint-opens', t('opensHintL')], ['hint-exitsJ', t('jointsHint')], ['hint-opensJ', t('cellsHint')]]);

  const STEPPERS = ['length', 'width', 'position'];
  const ARM_NAMES = { A: 'armStart', B: 'armRight', C: 'armEnd', D: 'armLeft' };
  await checkLater('names of the arm steppers', () => openPanel({ shape: 'X' }).root.querySelectorAll('.arm-row[data-arm]').map((row) => row.querySelectorAll('button').map(label)),
    Object.entries(ARM_NAMES).map(([id, arm]) => {
      const across = id === 'A' || id === 'C';
      return [['less', 'armLen'], ['more', 'armLen'], ['less', 'armWid'], ['more', 'armWid'], [across ? 'dirLeft' : 'dirDown', 'armPos'], [across ? 'dirRight' : 'dirUp', 'armPos']]
        .map(([act, what]) => `${t(act)}: ${t(arm)}, ${t(what)}`);
    }));
  // the start arm of a T, 1 cell long; 1 cell wide and free to move because the end arm is 3 wide
  const armSteppers = () => { const p = openPanel({ shape: 'T', widthUnits: 1, widthC: 3 }); return [p, p.root.querySelectorAll('[data-arm=A] .stepper')]; };
  for (const [i, what] of STEPPERS.entries()) {
    await checkLater(`arm ${what}: [the button at its limit gives the focus to the other, writes of an unchanged value]`, () => {
      const [p, all] = armSteppers();
      const [minus, plus] = all[i].querySelectorAll('button');
      if (i === 1) plus.click(); // from its lowest value
      minus.focus();
      for (let n = 0; n < 9 && !minus.disabled; n++) minus.click();
      const passed = minus.disabled && document.activeElement === plus;
      const out = all[i].querySelector('output'), { writes } = out;
      p.update({});
      return [passed, out.writes - writes];
    }, [true, 0]);
  }

  // the gallery and the print list
  /** Open the gallery with these favourites. */
  const openGallery = (tab, items = []) => {
    freshPage();
    store['uw-favourites'] = JSON.stringify(items);
    createGallery($('gallery'), { onPick() {}, currentPreset: () => null }).open(tab);
    return $('galleryBody');
  };
  await checkLater('focus after each favourite deleted: the card now there, the last card, the tab', () => {
    const cards = openGallery('fav', [A, B, NEW]);
    return [1, 1, 0].map((i) => {
      const del = cards.querySelectorAll('.del')[i];
      del.focus();
      del.click();
      const at = document.activeElement;
      return at.matches('button.card') ? at.querySelector('.name').textContent : at.getAttribute('role') === 'tab' ? at.textContent : at.localName;
    });
  }, [NEW.name, A.name, t('catFavourites')]);
  await checkLater('focus after each part removed: Edit of the part now there, of the last part, the close button', async () => {
    await openList([A, B, NEW]);
    return [1, 1, 0].map((i) => {
      const remove = $('listBody').querySelectorAll('.litem')[i].querySelectorAll('button').find((b) => b.textContent === t('remove'));
      remove.focus();
      remove.click();
      const at = document.activeElement;
      const row = at.closest('.litem');
      return row ? `${at.textContent}: ${row.querySelector('b').textContent}` : at.matches('#listDlg [data-close]') ? 'close' : at.localName;
    });
  }, [`${t('listEdit')}: ${NEW.name}`, `${t('listEdit')}: ${A.name}`, 'close']);

  await checkLater('a favourite is a wrapper with two buttons: [wrapper, title and name of the second, controls inside a button]', () => {
    const [wrap] = openGallery('fav', [A]).querySelectorAll('.cardwrap');
    const del = wrap.querySelector('.del');
    return [wrap.localName, wrap.children.map((x) => x.matches('button.card, button.del[type=button]')), del.title, label(del),
      $('gallery').querySelectorAll('button button, button a, button input, button [tabindex]').length];
  }, ['div', [true, true], t('remove'), `${t('remove')}: ${A.name}`, 0]);
  check('other cards have no wrapper: [cards, wrappers]', () => { const cards = openGallery('channels'); return [cards.querySelectorAll('.card').length > 0, cards.querySelectorAll('.cardwrap').length]; }, [true, 0]);

  const TABS = [...CATEGORIES.map((c) => [c.id, c.label]), ['fav', 'catFavourites'], ['snaps', 'catSnaps']];
  const tabName = (i) => t(TABS.at(i)[1]);
  await checkLater('gallery tabs by keyboard: selected, focused and only Tab stop after each key', () => {
    openGallery(TABS[0][0]);
    const tabs = () => $('galleryTabs').querySelectorAll('[role=tab]');
    tabs()[0].focus();
    return ['ArrowRight', 'End', 'ArrowRight', 'ArrowLeft', 'Home', 'ArrowDown'].map((key) => {
      document.activeElement.press(key);
      const selected = tabs().find((b) => b.getAttribute('aria-selected') === 'true');
      const stops = tabs().filter((b) => b.getAttribute('tabindex') !== '-1');
      return document.activeElement === selected && stops.length === 1 && stops[0] === selected ? selected.textContent : `${selected.textContent}, ${stops.length} Tab stops`;
    });
  }, [tabName(1), tabName(-1), tabName(0), tabName(-1), tabName(0), tabName(0)]);
  await checkLater('gallery tabs: [ids, panel of each, role of the panel, its name, name of the tabs]', () => {
    openGallery('fav');
    const tabs = $('galleryTabs').querySelectorAll('[role=tab]');
    return [tabs.map((b) => b.id), [...new Set(tabs.map((b) => b.getAttribute('aria-controls')))], $('galleryBody').getAttribute('role'), $('galleryBody').getAttribute('aria-labelledby'), label($('galleryTabs'))];
  }, [TABS.map(([id]) => `gtab-${id}`), ['galleryBody'], 'tabpanel', 'gtab-fav', t('categories')]);
  await checkLater('names of the snap files', () => openGallery('snaps').querySelectorAll('.files b').map((b) => b.textContent), [t('snapBase'), t('snapGrip'), t('snapCompat')]);

  await checkLater('name of the list button with [4 parts, none]', async () => {
    await openList([A, B]);
    const some = label($('listBtn'));
    $('listClear').click();
    return [some, label($('listBtn'))];
  }, [t('listBtnN', { n: 4 }), t('list')]);
  const unnamed = fileName(fromHash(X.hash), '3mf');
  await checkLater('names of the buttons in the rows of the list, the second part without a name', async () => {
    await openList([A, { ...X, name: '' }]);
    return $('listBody').querySelectorAll('.litem').map((row) => row.querySelectorAll('button').map(label).sort());
  }, [A.name, unnamed].map((part) => [`${t('less')}: ${t('quantity')}, ${part}`, `${t('more')}: ${t('quantity')}, ${part}`, `${t('listEdit')}: ${part}`, `${t('remove')}: ${part}`].sort()));

  for (const [what, answer, download, want] of [
    ['the engine did not load', (job) => job.reply({ error: 'no engine', fatal: true }), () => {}, () => `${t('errWasm')}no engine`],
    ['the file cannot be saved', answerPart, () => { throw new Error('no file'); }, () => `${t('errBuild')}no file`],
  ]) {
    await checkLater(`list download when ${what}: [toasts, focus back on the button]`, async () => {
      const toasts = [];
      await openList([A], { toast: (...args) => { toasts.push(args); }, download });
      press('listDownload');
      document.nextFrame();
      await serve(answer);
      return [toasts, document.activeElement === $('listDownload')];
    }, () => [[[want(), 6000]], true]);
  }
});

// 12. the whole page
section('base', async () => {
  await startPage();

  // before any part exists: main.js loads once, so this comes before the first answer
  await onApp('Stop before the first part: [offered, message, announced, job ended, figures marked]', async () => {
    const job = await nextJob();
    await advance(5000);
    const offered = isShown('stopBtn');
    press('stopBtn');
    await tick();
    return [offered, stopMessage(), $('live').textContent, job.worker.terminated, figures()[1]];
  }, [true, 'stoppedNone', t('stoppedNone'), true, false]);
  if (!app) await calm();

  await onApp('Undo and Redo pass the focus on when they have nothing left to do', async () => {
    state.set({ lengthUnits: 5 });
    const at = ['undo', 'redo'].map((id) => { $(id).focus(); $(id).click(); return document.activeElement.id; });
    await buildApp();
    await serve();
    return at;
  }, ['redo', 'undo']);
  // a held Enter clicks again and again, and a click can hand the focus to another button
  await onApp('a held key works only on the button it was pressed on: [refused there, refused on the next one, on a new press]', () => [' ', 'Enter'].map((key) => {
    const [a, b] = ['undo', 'redo'].map($), refused = (el, repeat) => { el.focus(); return el.press(key, { repeat }).defaultPrevented; };
    refused(a, false);
    return [refused(a, true), refused(b, true), refused(b, false)];
  }), [[false, true, false], [false, true, false]]);
  await onApp('a held key goes on when its button is drawn anew: refused', () => {
    const [a, b] = ['x', 'x'].map((key) => { const el = document.createElement('button'); el.dataset.focus = key; document.body.append(el); return el; });
    a.press('Enter', { repeat: false });
    a.remove();
    const { defaultPrevented } = b.press('Enter', { repeat: true });
    b.remove();
    return defaultPrevented;
  }, false);
  await onApp('language and orientation by keyboard: what is wrong', () => ['lang', 'viewMode'].map((id) => radioFault($(id))), ['', '']);
  const FILES = ['dl3mf', 'dlstl', 'shotBtn'];
  await onApp('a file button has the focus again when its file is ready', async () => {
    const at = [];
    for (const id of FILES) { await clickFile(id); at.push(!$(id).disabled && document.activeElement.id); }
    return at;
  }, FILES);
  await onApp('the error of a file button stays for 6 s: [text, ms]', async () => {
    state.set({ lengthUnits: 6 });
    await answerJob(undefined, 'no part');
    const said = [];
    for (const id of FILES) { await clickFile(id); said.push([$('toast').textContent === `${t('errBuild')}no part`, timers.at(-1)]); }
    return said;
  }, FILES.map(() => [true, 6000]));

  // Stop: a build that takes too long is one the test does not answer
  const stopNewest = async (withFocus) => {
    const job = await nextJob();
    await advance(5000);
    press('stopBtn', withFocus);
    await tick();
    return job;
  };
  await onStop('Stop is offered after 5 seconds: [shown after 4999 ms, 5000 ms, the end of the build, a build that ended at 4999 ms], [line, announced], focus stayed, build goes on', async () => {
    edit(3);
    const { worker } = await nextJob();
    const setting = $('controls').querySelectorAll('button, input').find((el) => el.shown && !el.disabled);
    setting.focus();
    const offered = [];
    for (const ms of [4999, 1]) { await advance(ms); offered.push(isShown('stopBtn')); }
    const said = [$('busy').textContent.includes(t('slowBuild')), ['slowBuild', 'stop'].every((key) => $('live').textContent.includes(t(key)))];
    const calmly = [document.activeElement === setting, !worker.terminated];
    answerPart(given.at(-1));
    await tick();
    offered.push(isShown('stopBtn'));
    edit(4);
    await advance(4999);
    await buildApp();
    await advance(5000);
    offered.push(isShown('stopBtn'));
    return [offered, said, ...calmly];
  }, [[false, true, false, false], [true, true], true, true]);

  await onStop('Stop offered after a failed build: [error shown before 5 seconds, after them], Stop shown, announced', async () => {
    edit(3);
    (await nextJob()).reply({ error: 'no part' });
    await tick();
    edit(4);
    await nextJob();
    const error = [];
    for (const ms of [4999, 1]) { await advance(ms); error.push(isShown('err')); }
    return [error, isShown('stopBtn'), $('live').textContent];
  }, [[true, false], true, `${t('slowBuild')} ${t('stop')}`]);

  for (const [where, withFocus] of [['on it', true], ['on a setting', false]]) {
    await onStop(`Stop pressed with the focus ${where}: [message, announced, figures, busy or error shown, setting kept, job ended, focus]`, async () => {
      edit(3);
      await buildApp();
      edit(4);
      const setting = $('controls').querySelectorAll('button, input').find((el) => el.shown && !el.disabled);
      setting.focus();
      const job = await stopNewest(withFocus);
      const at = document.activeElement;
      return [stopMessage(), $('live').textContent, figures(), isShown('busy') || isShown('err'), state.getParams().lengthUnits, job.worker.terminated,
        at === setting ? 'setting' : at.id];
    }, ['stoppedOld', t('stoppedOld'), [3, true], false, 4, true, withFocus ? 'retryBtn' : 'setting']);
  }

  await onStop('files of a stopped build: [clicks before Stop], [each click after it], late answer, next part', async () => {
    const outcome = (id) => [$('toast').textContent === t('stoppedFile'), timers.at(-1), $(id).disabled, files.length];
    edit(3);
    await buildApp();
    edit(4);
    for (const id of ['dl3mf', 'dlstl']) await clickFile(id);
    const job = await stopNewest();
    const before = ['dl3mf', 'dlstl'].map(outcome), after = [];
    for (const id of FILES) {
      $('toast').textContent = '';
      await clickFile(id);
      after.push(outcome(id));
    }
    answerPart(job);
    await tick();
    const late = [stopMessage(), figures(), files.length];
    edit(5);
    await buildApp();
    for (const id of ['dl3mf', 'dlstl']) await clickFile(id);
    return [before, after, late, [...fileNames()]];
  }, [Array(2).fill([true, 6000, false, 0]), Array(3).fill([true, 6000, false, 0]), ['stoppedOld', [3, true], 0], [partFile(5), partFile(5, 'stl')]]);

  await onStop('Try again: [message gone, on a new worker], [files of the click before Stop, after the new part, of a new click], figures', async () => {
    edit(4);
    await clickFile('dl3mf');
    const { worker } = await stopNewest();
    press('retryBtn');
    const job = await nextJob();
    const started = [stopMessage(), job.worker !== worker], got = [files.length];
    answerPart(job);
    await tick();
    got.push(files.length);
    await clickFile('dl3mf');
    return [started, [...got, ...fileNames()], figures()];
  }, [['', true], [0, 0, partFile(4)], [4, false]]);

  for (const [what, prepare, act, length] of [
    ['a changed setting', () => {}, () => state.set({ lengthUnits: 6 }), 6],
    ['undo', () => edit(7), () => $('undo').click(), 7],
    ['redo', async () => { edit(8); await calm(); $('undo').click(); }, () => $('redo').click(), 8],
    ['a part of the gallery', () => {}, () => { $('partBtn').click(); $('galleryBody').querySelector('.card').click(); }, 1],
  ]) {
    await onStop(`after Stop, ${what} builds: [message before, after], on a new worker, figures`, async () => {
      edit(3);
      await calm();
      await prepare();
      if (what !== 'redo') { await calm(); edit(5); } // for redo, the build that undo asked for is the one stopped
      const { worker } = await stopNewest();
      const messages = [stopMessage()];
      act();
      messages.push(stopMessage());
      const job = await nextJob();
      answerPart(job);
      await tick();
      return [messages, job.worker !== worker, figures()];
    }, [['stoppedOld', ''], true, [length, false]]);
  }

  await onStop('Stop with newer settings waiting: [shown after 5 s of the whole wait, at once after Stop, after 4999 ms, 5000 ms], [message, busy], [old job ended, new worker], file of the click', async () => {
    edit(3);
    const older = await nextJob();
    await advance(3000);
    edit(4);
    await clickFile('dl3mf');
    await advance(2000);
    const offered = [isShown('stopBtn')];
    press('stopBtn');
    offered.push(isShown('stopBtn')); // before anything else can run: a second press would end the newer build
    const newer = await nextJob();
    const page = [stopMessage(), isShown('busy')];
    for (const ms of [4999, 1]) { await advance(ms); offered.push(isShown('stopBtn')); }
    const workers = [older.worker.terminated, newer.worker !== older.worker && !newer.worker.terminated];
    answerPart(newer);
    await tick();
    return [offered, page, workers, [...fileNames()]];
  }, [[true, false, false, true], ['', true], [true, true], [partFile(4)]]);
});

// the language: a word that no language has is never taken for one, also when every object has something of that name
section('base', async () => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  /** Start in a browser of this language: [language of the page, the one chosen in the top bar, texts written as the choice]. */
  const startIn = async (language, search, stored = {}) => {
    const before = writes.length;
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { language } });
    try { location.search = search; await startPage(stored); } finally { location.search = ''; Object.defineProperty(globalThis, 'navigator', own); }
    if (app) throw app;
    const chosen = $('lang').querySelectorAll('button').find((b) => b.getAttribute('aria-checked') === 'true')?.dataset.v;
    return [document.documentElement.lang, chosen, writes.slice(before).includes('uw-lang') ? store['uw-lang'] : null];
  };
  for (const word of ['constructor', '__proto__', 'toString', 'IT']) {
    await checkLater(`the language kept is "${word}": in an Italian browser, in an English one [language, chosen, written]`,
      async () => [await startIn('it-IT', '', { 'uw-lang': word }), await startIn('en-US', '', { 'uw-lang': word })], [['it', 'it', null], ['en', 'en', null]]);
    await checkLater(`?lang=${word}: what differs from another unknown word, in an Italian browser, in an English one; languages that are none`, async () => {
      const seen = [], unknown = [];
      for (const language of ['it-IT', 'en-US']) { seen.push(await startIn(language, `?lang=${word}`)); unknown.push(await startIn(language, '?lang=xx')); }
      return [seen.filter((one, i) => !isDeepStrictEqual(one, unknown[i])), seen.flat().filter((x) => ![null, 'it', 'en'].includes(x))];
    }, [[], []]);
  }
});

// what is said of an item that the browser refuses to keep
section('base', async () => {
  for (const [id, key, added, list] of [['addList', 'uw-printlist', 'listAdded', 'printList'], ['favBtn', 'uw-favourites', 'favSaved', 'favourites']]) {
    await checkLater(`#${id}: what is said when it is kept, when the browser refuses it, when it is kept again; items on the page, items kept`, async () => {
      await startPage();
      if (app) throw app;
      const said = [], add = async () => {
        globalThis.prompt = (question, name) => name;
        try { press(id); } finally { delete globalThis.prompt; }
        await tick();
        said.push(['listAdded', 'favSaved', 'notKept'].filter((text) => $('toast').textContent.includes(t(text))).join());
      };
      const kept = () => [state[list].all().length, JSON.parse(store[key]).length], counts = [];
      await add();
      try {
        localStorage.setItem = (k, v) => (k === key ? refuse() : working.setItem(k, v));
        await add();
        counts.push(kept());
      } finally { Object.assign(localStorage, working); }
      await add();
      return [said, [...counts, kept()]];
    }, [[added, 'notKept', added], [[2, 1], [3, 3]]]);
  }
});

// ---------------- choice ----------------
const START = { id: 'none', width: 250, depth: 250, height: null, corner: null, gap: 6 }; // nobody has chosen
/** [id, name, width, depth, height, corner] */
const PRINTERS = [
  ['a1mini', 'Bambu Lab A1 mini', 180, 180, 180, null], ['a1', 'Bambu Lab A1, P2S', 256, 256, 256, null],
  ['p1s', 'Bambu Lab P1S, X1 Carbon', 256, 256, 250, [18, 28]], ['h2s', 'Bambu Lab H2S', 340, 320, 340, null],
  ['h2d', 'Bambu Lab H2D', 325, 320, 320, null], ['mini', 'Prusa MINI', 180, 180, 180, null], ['mk4s', 'Prusa MK4S', 250, 210, 220, null],
  ['coreone', 'Prusa CORE One', 250, 220, 270, null], ['k1', 'Creality Ender-3 V3, K1', 220, 220, 250, null],
];
const printer = (id, gap = 6) => { const [, , width, depth, height, corner] = PRINTERS.find((p) => p[0] === id); return { id, width, depth, height, corner, gap }; };
const own = (width, depth, height = null, gap = 6) => ({ id: 'own', width, depth, height, corner: null, gap });
/** An export of a module, or a failure with its name. */
const the = (module, name, path) => module[name] ?? fault(`web/js/${path}.js has no ${name}`);
/** A text of the page. A key without a text, or a value the text still waits for, would be found in the page as well. */
const text = (key, values) => {
  const found = t(key, values);
  if (found === key) fault(`no text ${key}`);
  if (/\{\w+\}/.test(found)) fault(`the text ${key} has other values: ${found}`);
  return found;
};

// 13. the kept text: any text gives a plate and a gap that the choice offers, and its good half stays
section('choice', async () => {
  const plates = await import('../web/js/plates.js');
  const A1 = '{"plate":"a1","gap":10}', OWN = (more) => `{"plate":"own",${more}}`, ID = (id) => `{"plate":${id},"gap":10}`;
  const start10 = { ...START, gap: 10 };
  const TEXTS = [
    ...[null, '', 'null', '[]', '7', '{', '"p1s"', 'true', '[{"plate":"p1s"}]'].map((kept) => [`the text ${kept}`, kept, START]),
    ['2 000 000 brackets', '['.repeat(2_000_000), START],
    ['200 characters', A1.padEnd(200), printer('a1', 10)],
    ['201 characters', A1.padEnd(201), START],
    ...['"constructor"', '"__proto__"', '"toString"', '"P1S"', '"p1s "', '["p1s"]', '""', '0', 'null', '{"id":"p1s"}'].map((id) => [`the printer ${id}`, ID(id), start10]),
    ['no printer named', '{"gap":10}', start10],
    ['no printer chosen', '{"plate":"none","gap":10}', start10],
    ['a printer with a size beside it', '{"plate":"mini","width":999,"height":1,"corner":[9,9]}', printer('mini')],
    ...['none', 'constructor', 'OWN'].map((id) => [`the printer ${id} with an own size beside it`, `{"plate":"${id}","width":300,"depth":200,"gap":10}`, start10]),
    ['a size only inside __proto__', OWN('"__proto__":{"width":300,"depth":200},"gap":10'), start10],
    ...['1e999', '99', '99.99', '100.5', '1001', '-300', '"250"', '[300]', 'null', 'true'].flatMap((bad) => [
      [`the width ${bad}`, OWN(`"width":${bad},"depth":200,"gap":10`), start10],
      [`the depth ${bad}`, OWN(`"width":200,"depth":${bad},"gap":10`), start10],
    ]),
    ['no depth', OWN('"width":300,"gap":10'), start10],
    ...['""', 'false', '0', '99', '100.5', '1001', '"200"', '[200]'].map((bad) => [`the height ${bad}`, OWN(`"width":300,"depth":200,"height":${bad},"gap":10`), start10]),
    ...['0', '1e-9', '0.99', '1.5', '31', '-6', '1e999', 'true', '"6"', '[10]', 'null'].map((bad) => [`the gap ${bad}`, `{"plate":"mk4s","gap":${bad}}`, printer('mk4s')]),
  ];
  const ALLOWED = [ // up to the borders
    ...PRINTERS.map(([id]) => [`the printer ${id}`, ID(`"${id}"`), printer(id, 10)]),
    ['the smallest own size', OWN('"width":100,"depth":100,"height":100,"gap":1'), own(100, 100, 100, 1)],
    ['the largest own size', OWN('"width":1000,"depth":1000,"height":1000,"gap":30'), own(1000, 1000, 1000, 30)],
    ['a height of null', OWN('"width":300,"depth":200,"height":null'), own(300, 200)],
    ['no height', OWN('"width":300,"depth":200'), own(300, 200)],
  ];
  const wrongIn = (rows) => rows.map(([what, kept, want]) => [what, structuredClone(the(plates, 'readPlate', 'plates')(kept)), want]).filter(([, got, want]) => !isDeepStrictEqual(got, want));
  check('kept plate, damaged: the texts that are read in another way, [text, got, expected]', () => wrongIn(TEXTS), []);
  check('kept plate, allowed: the texts that are read in another way, [text, got, expected]', () => wrongIn(ALLOWED), []);
});

// 14. chosen, kept, and changed by another tab
section('choice', async () => {
  const get = (tab) => structuredClone(the(tab, 'getPlate', 'state')()), set = (tab, patch) => the(tab, 'setPlate', 'state')(patch);
  const counts = (plate, kept = true) => ({ ...plate, kept });
  const stored = () => JSON.parse(store['uw-plate'] ?? 'null');

  await checkLater('plate, nothing chosen: [plate, reading writes nothing]', async () => {
    const tab = await freshState({}), before = writes.length;
    return [get(tab), get(tab), writes.length - before];
  }, [counts(START), counts(START), 0]);
  await checkLater('plate, a damaged text is read and left as it is: [plate, text, writes]', async () => {
    const tab = await freshState({ 'uw-plate': '{"plate":"constructor","gap":10}' }), before = writes.length;
    return [get(tab), store['uw-plate'], writes.length - before];
  }, [counts({ ...START, gap: 10 }), '{"plate":"constructor","gap":10}', 0]);

  // each step: what is chosen, the plate that counts then, here and in another tab, and the text that is kept
  const STEPS = [
    [{ id: 'p1s' }, printer('p1s'), { plate: 'p1s', gap: 6 }],
    [{ gap: 30 }, printer('p1s', 30), { plate: 'p1s', gap: 30 }],
    [{ id: 'own' }, own(256, 256, 250, 30), { plate: 'own', width: 256, depth: 256, height: 250, gap: 30 }],
    [{ width: 1000, depth: 100 }, own(1000, 100, 250, 30), { plate: 'own', width: 1000, depth: 100, height: 250, gap: 30 }],
    [{ height: null }, own(1000, 100, null, 30), { plate: 'own', width: 1000, depth: 100, height: null, gap: 30 }],
    [{ gap: 1 }, own(1000, 100, null, 1), { plate: 'own', width: 1000, depth: 100, height: null, gap: 1 }],
    [{ id: 'none' }, { ...START, gap: 1 }, { plate: 'none', gap: 1 }],
    [{ depth: 200 }, own(250, 200, null, 1), { plate: 'own', width: 250, depth: 200, height: null, gap: 1 }],
    [{ id: 'mini' }, printer('mini', 1), { plate: 'mini', gap: 1 }],
  ];
  await checkLater('plate, chosen step by step: [taken, here, in another tab, in a tab opened then, kept text]', async () => {
    const tab = await freshState({}), other = await openTab(), got = [];
    for (const [patch] of STEPS) got.push([set(tab, patch), get(tab), get(other), get(await openTab()), stored()]);
    return got;
  }, STEPS.map(([, plate, kept]) => [true, counts(plate), counts(plate), counts(plate), kept]));

  await checkLater('plate, two tabs: the last choice counts in both, with what the other tab chose before', async () => {
    const one = await freshState({}), two = await openTab();
    set(one, { id: 'a1' });
    set(two, { gap: 12 });
    const both = [get(one), get(two)];
    delete store['uw-plate'];
    return [...both, get(one)];
  }, [counts(printer('a1', 12)), counts(printer('a1', 12)), counts(START)]);

  await checkLater('plate, values that are not allowed: taken, or something changed', async () => {
    const tab = await freshState({ 'uw-plate': '{"plate":"own","width":300,"depth":200,"height":null,"gap":10}' }), before = store['uw-plate'], plate = get(tab);
    return [
      ...[99, 100.5, 1001, '250', NaN, Infinity, null, [300]].flatMap((bad) => [{ width: bad }, { depth: bad }]), ...[99, 100.5, 1001, '250', NaN, ''].map((height) => ({ height })),
      ...[0, 31, 1.5, '6', NaN, null].map((gap) => ({ gap })), ...['constructor', '__proto__', 'P1S', ''].map((id) => ({ id })), { width: 400, depth: 99 },
    ].filter((patch) => set(tab, patch) !== false || store['uw-plate'] !== before || !isDeepStrictEqual(get(tab), plate)).map((patch) => short(patch));
  }, []);

  for (const [what, blocked] of [['writes', { setItem: refuse }], ['reads and writes', { getItem: refuse, setItem: refuse }]]) {
    await checkLater(`plate, the browser refuses ${what}: [before a choice], [taken, plate], [one more, plate], then a choice another tab keeps, then one of this tab`, async () => {
      const tab = await freshState({ 'uw-plate': '{"plate":"a1","gap":6}' }), got = [get(tab)];
      try {
        Object.assign(localStorage, blocked);
        got.push([set(tab, { id: 'p1s' }), get(tab)], [set(tab, { gap: 9 }), get(tab)]);
      } finally { Object.assign(localStorage, working); }
      set(await openTab(), { id: 'k1' });
      got.push(get(tab));
      set(tab, { gap: 20 });
      return [...got, get(tab)];
    }, [counts(printer('a1')), [true, counts(printer('p1s'), false)], [true, counts(printer('p1s', 9), false)], counts(printer('k1')), counts(printer('k1', 20))]);
  }
});

// 15. the choice on the page
section('choice', async () => {
  const open = async (stored, hash) => {
    await startPage({ 'uw-printlist': JSON.stringify([A]), ...stored }, hash);
    if (app) throw app;
    $('listBtn').click();
    await tick();
  };
  /** What the line does not say of a plate, and of its printer or that there is none. */
  const unsaid = ({ width: w, depth: d, gap: g }, name = text('plNoPrinter')) => [text('plLine', { w, d }), text('plGapIs', { g }), name].filter((part) => !need('plLine').textContent.includes(part));
  const choose = async (id) => {
    need('plPrinter').value = id;
    $('plPrinter').fire('change');
    await advance(0); // a drawing can wait until a field is left
  };

  await onApp('plate on the page, each printer and none: what the line or the kept text does not say', async () => {
    await open({});
    press('plChange');
    const wrong = unsaid(START);
    for (const [id, name] of [...PRINTERS, ['none']]) {
      await choose(id);
      if ($('plPrinter').value !== id) wrong.push(`${id}: no such option`);
      wrong.push(...unsaid(id === 'none' ? START : printer(id), name));
      if (!isDeepStrictEqual(JSON.parse(store['uw-plate'] ?? 'null'), { plate: id, gap: 6 })) wrong.push(`${id}: kept is ${store['uw-plate']}`);
    }
    return wrong;
  }, []);
  await onApp('plate on the page, chosen in another tab: what the line does not say when the list is opened', async () => {
    await open({});
    $('listDlg').close();
    await tick();
    store['uw-plate'] = '{"plate":"mk4s","gap":9}';
    $('listBtn').click();
    await tick();
    return unsaid(printer('mk4s', 9), 'Prusa MK4S');
  }, []);
  for (const [what, kept] of [['damaged', '{"plate":["p1s"],"gap":"9"}'], ['2 000 000 brackets', '['.repeat(2_000_000)]]) {
    await onApp(`plate on the page, a kept text that is ${what}: [what the line does not say, rows, text left as it was]`, async () => {
      await open({ 'uw-plate': kept });
      return [unsaid(START), namesInRows(), store['uw-plate'] === kept];
    }, [[], [A.name], true]);
  }
  await onApp('plate on the page, an address with a plate in it: [what the line does not say without a choice, with one, kept text]', async () => {
    const hash = '#uw-plate=%7B%22plate%22%3A%22h2s%22%7D&plate=h2s&width=100&depth=100&gap=30&lengthUnits=5';
    await open({}, hash);
    const none = [unsaid(START), store['uw-plate'] ?? null];
    await open({ 'uw-plate': '{"plate":"a1","gap":9}' }, hash);
    return [...none, unsaid(printer('a1', 9), 'Bambu Lab A1, P2S'), store['uw-plate']];
  }, [[], null, [], '{"plate":"a1","gap":9}']);
  await onApp('plate on the page, the browser cannot keep it: [said before, after a choice, what the line does not say, said after a choice that is kept]', async () => {
    await open({});
    press('plChange');
    need('plNoStore');
    const said = [isShown('plNoStore')];
    try {
      localStorage.setItem = refuse;
      await choose('k1');
      said.push(isShown('plNoStore') && $('plNoStore').textContent.includes(text('plNoStore')), unsaid(printer('k1'), 'Creality Ender-3 V3, K1'));
    } finally { Object.assign(localStorage, working); }
    await choose('a1');
    return [...said, isShown('plNoStore')];
  }, [false, true, [], false]);
});

// ---------------- work ----------------
/** An item of the list: a straight channel of so many cells, so that two lengths are two different parts. */
const item = (length, more) => ({ id: `i${length}`, name: `Part ${length}`, hash: `lengthUnits=${length}`, at: length, qty: 1, ...more });
const PLATE = { ...START, kept: true };
const LARGE = [200, 200, 10]; // one on a plate of 250 mm

// 16. working out plates, with the real client and a worker answered by hand
section('work', async () => {
  /** The module on its own, its list open. `parts` as in `made`. */
  const openWork = async (parts = {}) => {
    made = parts;
    await newPage({});
    const { createPlateWork } = await ofPage('plate-work');
    const builder = await ofPage('builder'), heard = [];
    const work = the({ createPlateWork }, 'createPlateWork', 'plate-work')((state) => { heard.push(state); });
    work.open();
    return { work, builder, heard };
  };
  const show = async (what, got, want) => checkLater(what, got, want);
  /** What the plates hold: for each one 'index of the item × copies'. */
  const onPlates = ({ kind, plates }) => plates?.map(({ places }) => [...new Set(places.map((p) => p.piece))].map((piece) => `${piece} × ${places.filter((p) => p.piece === piece).length}`).join(', ')) ?? kind;
  const answer = async () => { const job = await takeJob(); if (!job) fault('no part is asked for'); answerPart(job); await tick(); return job.params.lengthUnits; };
  const said = async (error) => (await ofPage('builder')).buildError(error);

  await show('one part after the other: [state given at once, called back meanwhile], [asked for, at once at most, all with an outline], states heard, plates', async () => {
    const { work, heard } = await openWork({ 12: { size: LARGE } });
    const first = work.set([item(11, { qty: 2 }), item(12), item(13)], PLATE), called = heard.length, asked = [];
    let most = 0;
    for (await tick(); jobs.length && asked.length < 9; await tick()) {
      most = Math.max(most, jobs.length);
      asked.push(jobs[0]);
      answerPart(jobs.shift());
    }
    const progress = heard.filter((s) => s.kind === 'working').map((s) => s.done);
    return [[first.kind, first.done, first.total, called], [lengths(asked), most, asked.every((job) => job.outline === true)],
      progress.every((n, i) => n >= (progress[i - 1] ?? 0) && n < 3), heard.filter((s) => s.kind !== 'working').length, work.state === heard.at(-1), onPlates(work.state)];
  }, [['working', 0, 3, 0], [[11, 12, 13], 1, true], true, 1, true, ['1 × 1, 0 × 2, 2 × 1']]);

  await show('the parts of a ready state: size when printed, volume, outline; items are copies, copies placed of all', async () => {
    const { work } = await openWork({ 11: { size: [30, 50, 12], grams: 12.4 } });
    const list = [item(11, { qty: 3 })];
    work.set(list, PLATE);
    await serve();
    const { items, parts: [part], placed, total } = work.state, { w, d, h, volume, outline } = part, z = part.mesh.vertProperties.filter((_, i) => i % 3 === 2);
    list[0].qty = 9; // web/js/state.js changes its entries in place
    const kept = items.map(({ id, name, hash, qty }) => [id, name, hash, qty]);
    const changed = work.set(list, PLATE);
    return [[w, d, h, Math.round(volume), outline], Math.round((Math.max(...z) - Math.min(...z)) * 1000) / 1000, kept, [placed, total], [changed.kind, changed.placed], jobs.length];
  }, [[30, 50, 12, 10000, [[[0, 0], [30, 0], [30, 50], [0, 50]]]], 12, [['i11', 'Part 11', 'lengthUnits=11', 3]], [3, 3], ['ready', 9], 0]);

  await show('after the part in the editor, before pictures that wait: lengths in the order they are built', async () => {
    const { work, builder } = await openWork(), order = [];
    builder.build({ lengthUnits: 1 });
    await tick();
    builder.queue({ lengthUnits: 2 });
    work.set([item(11), item(12)], PLATE);
    order.push(await answer());
    builder.build({ lengthUnits: 3 }); // while the first part of the list is built
    return [...order, ...lengths(await serve())];
  }, [1, 11, 3, 12, 2]);

  await show('the list changes while a part is built, the old answer comes last: [old build ended], [plates, their items], nothing of the old list heard, plates given once', async () => {
    const { work, heard } = await openWork();
    work.set([item(11), item(12)], PLATE);
    const old = await takeJob();
    work.set([item(12), item(13, { qty: 2 })], PLATE);
    heard.length = 0;
    const ended = old.worker.terminated;
    await tick();
    answerPart(jobs.shift());
    await tick();
    answerPart(old);
    await serve();
    answerPart(old);
    await tick();
    return [ended, onPlates(work.state), work.state.items.map((x) => x.id), heard.every((s) => s.items[0].id === 'i12'), heard.filter((s) => s.kind === 'ready').length];
  }, [true, ['0 × 1, 1 × 2'], ['i12', 'i13'], true, 1]);

  await show('a part that is still wanted is built on: [its worker ended, asked for again], what comes after it, plates of the last change', async () => {
    const { work, heard } = await openWork({ 11: { size: [100, 100, 10] } });
    work.set([item(11), item(12)], PLATE);
    const running = await takeJob();
    work.set([item(13), item(11, { qty: 5 })], printer('a1mini'));
    heard.length = 0;
    await tick();
    const kept = [running.worker.terminated, jobs.length];
    answerPart(running);
    const rest = lengths(await serve());
    return [kept, rest, onPlates(work.state), heard.filter((s) => s.kind === 'ready').length];
  }, [[false, 0], [13], ['1 × 1, 0 × 1', '1 × 1', '1 × 1', '1 × 1', '1 × 1'], 1]);

  await show('with all parts known the plates are there at once: quantity, gap, plate, order, one part less, none; [called back, asked for]', async () => {
    const { work, heard } = await openWork({ 11: { size: [100, 100, 10] }, 12: { size: [90, 90, 10] } });
    const one = item(11, { qty: 4 }), two = item(12);
    work.set([one, two], PLATE);
    await serve();
    heard.length = 0;
    const got = [[[one, { ...two, qty: 2 }], PLATE], [[one], PLATE], [[one], { ...PLATE, gap: 30 }], [[one], { ...PLATE, width: 180 }], [[two, one], PLATE], [[], PLATE]].map((given) => onPlates(work.set(...given)));
    await tick();
    return [got, [heard.length, jobs.length]];
  }, [[['0 × 4', '1 × 2'], ['0 × 4'], ['0 × 4'], ['0 × 2', '0 × 2'], ['1 × 4', '0 × 1'], 'empty'], [0, 0]]);

  await show('links of one part are one build: [different parts, asked for], plates', async () => {
    const { work } = await openWork();
    const links = ['lengthUnits=11', 'lengthUnits=11&shape=straight&radius=1', 'type=channel&lengthUnits=11', 'lengthUnits=11&constructor=1&nonsense=2'];
    const { total } = work.set(links.map((hash, i) => ({ ...item(11), id: `l${i}`, hash })), PLATE);
    return [[total, (await serve()).length], onPlates(work.state)];
  }, [[1, 1], ['0 × 1, 1 × 1, 2 × 1, 3 × 1']]);

  for (const [what, stop] of [['by its own stop', ({ work }) => work.stop()], ['by a Stop elsewhere', ({ builder }) => builder.stop()]]) {
    await show(`stopped ${what}: [ended something, state, item], left behind, [the same list, asked for], [tried again, asked for], plates, stop with nothing to end`, async () => {
      const it = await openWork(), { work } = it, list = [item(11), item(12), item(13)];
      work.set(list, PLATE);
      await answer();
      const job = await takeJob(), ended = stop(it) && job.worker.terminated;
      await tick();
      const state = [ended, work.state.kind, work.state.part], left = jobs.length, same = work.set(list.map((x) => ({ ...x })), { ...PLATE }).kind;
      await tick();
      const quiet = [same, jobs.length], again = work.retry().kind, asked = lengths(await serve());
      return [state, left, quiet, [again, asked], onPlates(work.state), work.stop()];
    }, [[true, 'stopped', 1], 0, ['stopped', 0], ['working', [12, 13]], ['0 × 1, 1 × 1, 2 × 1'], false]);
  }
  await show('stopped, then [the list changes, it is opened again]: state, asked for', async () => {
    const got = [];
    for (const act of [(work) => work.set([item(12), item(13)], PLATE), (work) => { work.open(); return work.set([item(11), item(12)], PLATE); }]) {
      const { work } = await openWork();
      work.set([item(11), item(12)], PLATE);
      await answer();
      await takeJob();
      work.stop();
      await tick();
      got.push([act(work).kind, lengths(await serve())]);
    }
    return got;
  }, [['working', [12, 13]], ['working', [12]]]);

  await show('a part fails and one is too large: [plates, placed, total], left, failed, known parts, [asked for after a new quantity, its Try again, a new opening]', async () => {
    const { work } = await openWork({ 11: 'no part', 12: { size: [300, 20, 300] } });
    const list = [item(11, { qty: 2 }), item(12, { qty: 4 }), item(13, { qty: 3 })], tall = printer('p1s');
    work.set(list, tall);
    await serve();
    const { state: s } = work, asked = [];
    const got = [[onPlates(s), s.placed, s.total], s.left, await Promise.all(s.failed.map(async ({ error, ...more }) => [more, await said(error)])),
      [s.parts.map((part) => part !== null), ['lengthUnits=11', 'lengthUnits=13'].map((hash) => work.part(hash) !== null)]];
    work.set([list[0], list[1], item(13, { qty: 5 })], tall);
    asked.push(lengths(await serve()));
    work.retry(list[0].hash);
    asked.push(lengths(await serve()));
    work.open();
    made = {};
    work.set(list, tall);
    asked.push(lengths(await serve()));
    return [...got, asked, work.state.failed.length];
  }, () => [[['2 × 3'], 3, 9], [{ item: 1, qty: 4, why: ['long', 'tall'] }], [[{ item: 0, qty: 2 }, `${text('errBuild')}no part`]], [[false, true, true], [false, true]], [[], [11], [11]], 0]);

  const lostEngine = { 'an answer': (job) => job.reply({ error: 'no engine', fatal: true }), 'an error event without a message': (job) => job.worker.onerror({}) };
  for (const [what, lose] of Object.entries(lostEngine)) {
    await show(`the engine is not loaded, told by ${what}: [state, says so, parts asked for], the same after a Stop, then with the engine`, async () => {
      const { work } = await openWork(), engine = async () => [work.state.kind, work.state.error && (await said(work.state.error)).startsWith(text('errWasm'))];
      work.set([item(11), item(12)], PLATE);
      const got = [[(await serve(lose)).length, ...await engine()]];
      work.retry();
      await takeJob();
      work.stop();
      await tick();
      work.retry();
      got.push([(await serve(lose)).length, ...await engine()]);
      work.retry();
      return [...got, lengths(await serve()), onPlates(work.state)];
    }, [[1, 'engine', true], [1, 'engine', true], [11, 12], ['0 × 1, 1 × 1']]);
  }
  await show('a worker that breaks at one part does not stop the others: asked for, plates, failed', async () => {
    const { work } = await openWork();
    work.set([item(11), item(12)], PLATE);
    (await takeJob()).worker.onerror({ message: 'lost' });
    return [lengths(await serve()), onPlates(work.state), work.state.failed.map((x) => x.item)];
  }, [[12], ['1 × 1'], [0]]);

  await show('an answer without a mesh is a fault of that part: asked for, plates, failed, said of it, [its Try again, plates]', async () => {
    const { work } = await openWork(), list = [item(11), item(12)];
    work.set(list, PLATE);
    const asked = lengths(await serve((job) => (job.params.lengthUnits === 11 ? job.reply({ result: { ...partOf(job.params), mesh: null } }) : answerPart(job))));
    const { failed = [] } = work.state, got = [asked, onPlates(work.state), failed.map((x) => x.item), (await Promise.all(failed.map((x) => said(x.error)))).every((words) => words.startsWith(text('errBuild')))];
    work.retry(list[0].hash);
    return [...got, [lengths(await serve()), onPlates(work.state)]];
  }, [[11, 12], ['1 × 1'], [0], true, [[11], ['0 × 1, 1 × 1']]]);
  await show('no worker can be started: states heard, says so, sent, then with a worker: [asked for, plates]', async () => {
    let it;
    refusals = 20;
    try {
      it = await openWork();
      it.work.set([item(11), item(12), item(13)], PLATE);
      await serve();
    } finally { refusals = 0; }
    const { work, heard } = it, got = [heard.map((s) => s.kind), !!work.state.error && (await said(work.state.error)).startsWith(text('errWasm')), jobs.length];
    work.retry();
    return [...got, [lengths(await serve()), onPlates(work.state)]];
  }, [['engine'], true, 0, [[11, 12, 13], ['0 × 1, 1 × 1, 2 × 1']]]);
  await show('a job that cannot be sent is a fault of that part, not of the engine: asked for, plates, failed', async () => {
    const { work } = await openWork(), { postMessage } = Worker.prototype;
    try {
      Worker.prototype.postMessage = function (job) { if (job.params.lengthUnits === 11) fault('not sent'); postMessage.call(this, job); };
      work.set([item(11), item(12)], PLATE);
      return [lengths(await serve()), onPlates(work.state), work.state.failed?.map((x) => x.item)];
    } finally { Worker.prototype.postMessage = postMessage; }
  }, [[12], ['1 × 1'], [0]]);

  await show('grams: a plate is rounded once and is at least 1, the total is the sum of the plates', async () => {
    const got = [];
    for (const [parts, list] of [
      [{ 11: { size: LARGE, grams: 10.4 } }, [item(11, { qty: 2 })]],
      [{ 11: { grams: 0.1 } }, [item(11)]],
      [{ 11: { grams: 0.6 }, 12: { grams: 0.7 } }, [item(11), item(12)]],
    ]) {
      const { work } = await openWork(parts);
      work.set(list, PLATE);
      await serve();
      got.push([work.state.plates.map((p) => p.grams), work.state.grams]);
    }
    return got;
  }, [[[10, 10], 20], [[1], 1], [[1], 1]]);

  await show('closed while a part is built: [asked for after its answer, part kept], asked for when opened again, a failure after closing', async () => {
    const { work } = await openWork(), list = [item(11), item(12), item(13)];
    work.set(list, PLATE);
    const running = await takeJob();
    work.close();
    answerPart(running);
    const closed = [(await serve()).length, work.part('lengthUnits=11') !== null];
    work.open();
    work.set(list, PLATE);
    const next = await takeJob();
    work.close();
    next.reply({ error: 'no part' });
    return [closed, next.params.lengthUnits, (await serve()).length];
  }, [[0, true], 12, 0]);

  await show('an emptied list ends the build: [state, build ended, asked for after it]', async () => {
    const { work } = await openWork();
    work.set([item(11), item(12)], PLATE);
    const running = await takeJob(), { kind } = work.set([], PLATE);
    await tick();
    return [kind, running.worker.terminated, jobs.length, work.state.kind];
  }, ['empty', true, 0, 'empty']);
});

// ---------------- list ----------------
// 17. the print list with its plates. Each check has a page of its own, so that no part is known from another one.
section('list', async () => {
  const { itemsOf } = await import('../web/js/printlist.js');
  /** The page with this list, its dialog open. Before that the part in the editor is there, and the pictures of the gallery.
   *  `parts` as in `made`, `plate` the kept text. Gives the parts of the list that were asked for while it was closed. */
  const openPlates = async (items, { parts = {}, plate, lang, closed = false } = {}) => {
    made = parts;
    await startPage({ 'uw-printlist': JSON.stringify(items), ...(plate && { 'uw-plate': plate }), ...(lang && { 'uw-lang': lang }) });
    if (app) throw app;
    await advance(1500);
    const early = lengths(await serve()).filter((length) => length > 10);
    for (const id of ['plSum', 'plOut']) need(id);
    $('toast').textContent = '';
    if (!closed) await openDialog();
    return early;
  };
  const openDialog = async () => { $('listBtn').click(); await tick(); };
  const entry = (key) => need('listDlg').querySelectorAll('[data-focus]').find((el) => el.dataset.focus === key) ?? fault(`no button ${key}`);
  const pressEntry = async (key) => { press(entry(key)); await tick(); };
  const pressDownload = async () => { press('listDownload'); document.nextFrame(); await tick(); };
  const choosePrinter = async (id) => { need('plPrinter').value = id; $('plPrinter').fire('change'); await advance(0); };
  const keptList = () => JSON.parse(store['uw-printlist']);
  const otherTab = async (change) => change((await openTab()).printList);

  /** What stands on the screen: the parts, plates and grams of the sum, the grams of the cards, the download button. */
  const sum = (n, k, g) => text('plSum', { parts: n === 1 ? text('plParts1') : text('listParts', { n }), plates: k === 1 ? text('plPlates1') : text('plPlatesN', { n: k }), g });
  const cards = () => need('plOut').querySelectorAll('.plate');
  const grams = () => cards().map((card) => { const [before, after] = t('plGrams').split('{g}'); return +card.textContent.split(before)[1].split(after)[0]; });
  const button = () => [$('listDownload').textContent.trim(), !$('listDownload').disabled];
  const stops = () => [isShown('plStop'), isShown('listStop')];

  /** The toasts of an action: each text, and whether it stays for 6 seconds. */
  const toasts = async (act) => {
    const toast = $('toast'), { append } = toast, said = [], since = timers.length;
    toast.append = (...kids) => { said.push(kids.join('')); append.call(toast, ...kids); };
    try { await act(); } finally { delete toast.append; }
    return said.map((what) => [what, timers.slice(since).includes(6000)]);
  };
  const said = (key, values) => [[text(key, values), true]];

  const ESCAPED = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&amp;': '&' };
  /** The files in a ZIP that is not compressed, in the order of its directory: [[name, bytes]]. */
  const unzip = (bytes) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), end = bytes.length - 22, found = [];
    let at = view.getUint32(end + 16, true);
    for (let i = 0; i < view.getUint16(end + 10, true); i++) {
      const [size, name, start] = [view.getUint32(at + 24, true), view.getUint16(at + 28, true), view.getUint32(at + 42, true)];
      const data = start + 30 + name + view.getUint16(start + 28, true);
      found.push([new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), bytes.subarray(data, data + size)]);
      at += 46 + name;
    }
    return found;
  };
  /** What a 3MF holds: 'name × copies' for each of its objects. */
  const objectsIn = (bytes) => {
    const xml = new TextDecoder().decode(unzip(bytes).find(([name]) => name.endsWith('.model'))[1]), copies = [...xml.matchAll(/<item objectid="(\d+)"/g)].map((m) => m[1]);
    return [...xml.matchAll(/<object id="(\d+)" name="([^"]*)"/g)].map(([, id, name]) => `${name.replace(/&\w+;/g, (sign) => ESCAPED[sign] ?? sign)} × ${copies.filter((x) => x === id).length}`);
  };
  const bytesOf = async ({ blob }) => new Uint8Array(await blob.arrayBuffer());
  /** The files handed over since the last call: [name, what each plate in it holds]. */
  const handedOver = async () => Promise.all(files.splice(0).map(async (file) => {
    const bytes = await bytesOf(file);
    return [file.name, file.name.endsWith('.zip') ? unzip(bytes).map(([, plate]) => objectsIn(plate)) : [objectsIn(bytes)]];
  }));
  const LIST = 'underware-print-list-';

  await checkLater('plates that are there: [sum, grams of the cards, button], toasts and the file of all, each plate alone has the name and the bytes it has in it', async () => {
    await openPlates([item(11, { qty: 2 }), item(12)], { parts: { 11: { size: LARGE, grams: 10.4 }, 12: { size: LARGE, grams: 20.2 } } });
    await serve();
    const screen = [need('plSum').textContent.includes(sum(3, 3, 40)), grams(), button()];
    const quiet = await toasts(pressDownload), all = unzip(await bytesOf(files[0])), whole = await handedOver(), same = [];
    for (let i = 0; i < 3; i++) {
      await pressEntry(`plate:${i + 1}`);
      const [file] = files.splice(0);
      same.push(file.name === all[i][0] && isDeepStrictEqual([...await bytesOf(file)], [...all[i][1]]));
    }
    return [screen, quiet, whole, all.map(([name]) => name), same];
  }, () => [[true, [10, 10, 20], [text('plAllZip', { k: 3 }), true]], [], [[`${LIST}3parts.zip`, [['Part 11 × 1'], ['Part 11 × 1'], ['Part 12 × 1']]]],
    [1, 2, 3].map((i) => `${LIST}3parts-plate-${i}-of-3.3mf`), [true, true, true]]);

  // [what, list, parts, text of the button, can be pressed, line above the buttons]
  for (const [what, items, parts, words, usable, why] of [
    ['one plate', [item(11, { qty: 2 })], {}, () => text('listDownload'), true, false],
    ['one plate, some missing', [item(11, { qty: 4 }), item(12, { qty: 2 }), item(13)], { 11: { size: [300, 20, 10] }, 13: 'no part' }, () => text('plSome', { n: 2, m: 7 }), true, false],
    ['several plates, some missing', [item(11, { qty: 4 }), item(12, { qty: 2 })], { 11: { size: [300, 20, 10] }, 12: { size: LARGE } }, () => text('plSomeZip', { n: 2, m: 6, k: 2 }), true, false],
    ['nothing on a plate', [item(11), item(12)], { 11: { size: [300, 20, 10] }, 12: 'no part' }, () => text('plAll'), false, true],
    ['an empty list', [], {}, () => text('plAll'), false, null], // the rows say why
  ]) {
    await checkLater(`the download button with ${what}: [text, can be pressed], line above it with the reason`, async () => {
      await openPlates(items, { parts });
      const early = items.length ? isDeepStrictEqual(button(), [text('plAll'), true]) : true; // while the plates are worked out
      await serve();
      return [button(), why === null ? null : isShown('plWhy') && $('plWhy').textContent.includes(text('plNothing')), early];
    }, () => [[words(), usable], why, true]);
  }

  await checkLater('a filled list that is closed asks for nothing, the open one for one part after the other, and pictures share the build: [closed, open], pictures in the rows', async () => {
    const early = await openPlates([item(11), item(12)], { closed: true });
    const { picture } = await ofPage('gallery');
    for (const lengthUnits of [20, 19]) picture(`waits${lengthUnits}`, { lengthUnits });
    await tick(); // the first picture is being built, the other one waits
    await openDialog();
    const order = lengths(await serve());
    return [[early, order], $('listBody').querySelectorAll('.litem img').map((img) => !!(img.src ?? img.getAttribute('src')))];
  }, [[[], [20, 11, 12, 19]], [true, true]]);

  await checkLater('the list is closed while a part is built: [asked for after it, plates when opened again without a new build of it], files', async () => {
    await openPlates([item(11), item(12)]);
    const running = await takeJob();
    $('listDlg').close();
    await tick();
    answerPart(running);
    const closed = lengths(await serve());
    await openDialog();
    return [closed, lengths(await serve()), cards().length, files.length];
  }, [[], [12], 1, 0]);

  // a download waits while something changes. 11 is being built and 12 is not yet: [what, what is done, the file]
  const HALF = { 11: { size: [100, 100, 10] }, 12: { size: [100, 100, 10] } };
  for (const [what, act, file] of [
    ['nothing changes', () => {}, ['2parts.3mf', [['Part 11 × 1', 'Part 12 × 1']]]],
    ['a quantity changes', () => pressEntry('more:i11'), ['3parts.3mf', [['Part 11 × 2', 'Part 12 × 1']]]],
    ['the plate changes', () => choosePrinter('a1mini'), ['2parts.zip', [['Part 11 × 1'], ['Part 12 × 1']]]],
    ['another tab changes the list, and it is drawn', async () => {
      await otherTab((list) => { list.update('i12', { qty: 3 }); list.add(item(13)); });
      await pressEntry('more:i11');
    }, ['6parts.zip', [['Part 11 × 2', 'Part 12 × 2', 'Part 13 × 1'], ['Part 12 × 1']]]],
    ['the part being built is removed', () => pressEntry('remove:i11'), ['1parts.3mf', [['Part 12 × 1']]]],
    ['the dialog is closed', async () => { $('listDlg').close(); await tick(); }, ['2parts.3mf', [['Part 11 × 1', 'Part 12 × 1']]]],
  ]) {
    await checkLater(`a download waits while ${what}: [button meanwhile, files], toasts, the file once, button`, async () => {
      await openPlates([item(11), item(12)], { parts: HALF });
      let wait = [];
      const words = await toasts(async () => {
        await pressDownload();
        await act();
        wait = [$('listDownload').textContent.trim().startsWith(text('plWaiting', { n: '|', m: 2 }).split('|')[0]), $('listDownload').disabled, files.length];
        await serve();
      });
      return [wait, words, await handedOver(), !$('listDownload').disabled];
    }, [[true, true, 0], [], [[`${LIST}${file[0]}`, file[1]]], true]);
  }

  await checkLater('a second download cannot be asked for while one waits: possible after', async () => {
    await openPlates([item(11, { qty: 2 }), item(12)]);
    const possible = [];
    for (const [what, act] of [
      ['the click', pressDownload],
      ['"−"', () => pressEntry('less:i11')],
      ['"+"', () => pressEntry('more:i12')],
      ['a part added', async () => { $('addList').click(); await tick(); }],
      ['Remove', () => pressEntry('remove:i12')],
    ]) {
      await act();
      if (!$('listDownload').disabled) possible.push(what);
    }
    await serve();
    return [possible, files.length];
  }, [[], 1]);

  // the wait ends without a file: [what, parts, what is done, the message]
  const ALONE = { 11: { size: LARGE } };
  for (const [what, parts, act, words] of [
    ['the list is cleared', ALONE, () => press('listClear'), () => said('plNoneFile')],
    ['its last part is removed', ALONE, () => pressEntry('remove:i11'), () => said('plNoneFile')],
    ['another tab empties the list, and it is drawn', ALONE, async () => { store['uw-printlist'] = '[]'; await pressEntry('more:i11'); }, () => said('plNoneFile')],
    ['its only part cannot be made', { 11: 'no part' }, () => {}, () => said('plNoneFile')],
    ['its only part fits the new plate no longer', ALONE, () => choosePrinter('a1mini'), () => said('plNoneFile')],
    ['the engine is not loaded', ALONE, async () => { (await takeJob()).reply({ error: 'no engine', fatal: true }); }, () => [[`${text('errWasm')}no engine`, true]]],
  ]) {
    await checkLater(`a download waits while ${what}: toasts, Stop still shown, then a part is added: [files, button works], its own download`, async () => {
      await openPlates([item(11)], { parts });
      const words2 = await toasts(async () => { await pressDownload(); await act(); await serve(); });
      const stop = stops();
      $('addList').click(); // the part in the editor, 2 cells long
      await serve();
      const later = [files.length, !$('listDownload').disabled];
      if (later[1]) await pressDownload();
      return [words2, stop, later, files.length];
    }, () => [words(), [false, false], [0, true], 1]);
  }

  await checkLater('Clear keeps the focus: with [a download that waits, plates that are there]', async () => {
    const at = [];
    for (const before of [pressDownload, serve]) {
      await openPlates([item(11), item(12)]);
      await before();
      press('listClear');
      document.nextFrame();
      await serve();
      at.push(document.activeElement?.id);
    }
    return at;
  }, ['listClear', 'listClear']);

  await checkLater('a wait ends by itself while its Stop has the focus, [with a file, without one]: [Stop shown, focus in the list on what can be used]', async () => {
    const got = [];
    for (const parts of [{}, { 11: 'no part' }]) {
      await openPlates([item(11)], { parts });
      await pressDownload();
      await advance(5000);
      need('listStop').focus();
      await serve();
      document.nextFrame();
      const at = document.activeElement;
      got.push([isShown('listStop'), !!at?.closest('#listDlg') && at.id !== 'listDlg' && at.shown && !at.disabled]);
    }
    return got;
  }, [[false, true], [false, true]]);

  await checkLater('a part fails while a download waits: toasts, file; how it stands there; its Try again: [asked for, not made any more, button]', async () => {
    await openPlates([item(11, { qty: 2 }), item(12)], { parts: { 11: 'no part', 12: { size: LARGE }, 13: { size: LARGE } } });
    const words = await toasts(async () => { await pressDownload(); await serve(); });
    const out = need('plOut').textContent, shown = [text('plFailTitle'), 'Part 11', `${text('errBuild')}no part`].filter((part) => !out.includes(part));
    if (!need('plSum').textContent.includes(text('plFailN', { n: 2 }))) shown.push('the number in the sum');
    const file = await handedOver();
    made = { 11: { size: LARGE }, 12: { size: LARGE } };
    await pressEntry('retry:left-i11');
    const again = lengths(await serve());
    return [words, file, shown, [again, need('plOut').textContent.includes(text('plFailTitle')), button()]];
  }, () => [said('plFewer', { n: 1, m: 3 }), [[`${LIST}1parts.3mf`, [['Part 12 × 1']]]], [], [[11], false, [text('plAllZip', { k: 3 }), true]]]);

  await checkLater('Stop while a download waits: Stop shown [4999 ms after the opening, 5000 ms], toasts, [files, list as it was, build ended, asked for], what is said, focus, the next download: [asked for, file]', async () => {
    const items = [item(11), item(12, { name: 'Cable $& $$ 5' }), item(13)];
    await openPlates(items);
    await advance(3000);
    await pressDownload();
    answerPart(await takeJob());
    await tick();
    const second = await takeJob(), offered = [];
    for (const ms of [1999, 1]) { await advance(ms); offered.push(stops()); }
    const words = await toasts(async () => { press('listStop'); document.nextFrame(); await tick(); });
    const after = [files.length, isDeepStrictEqual(keptList(), items), second.worker.terminated, jobs.length];
    const there = [text('plStopped'), text('plStoppedAt', { part: 'Cable $& $$ 5' })].filter((part) => !need('plSum').textContent.includes(part));
    const at = document.activeElement.id, ready = button();
    await pressDownload();
    return [offered, words, after, there, at, ready, [lengths(await serve()), await handedOver()]];
  }, () => [[[false, false], [false, true]], said('plNoFile'), [0, true, true, 0], [], 'listDownload', [text('plAll'), true],
    [[12, 13], [[`${LIST}3parts.3mf`, [['Part 11 × 1', 'Cable $& $$ 5 × 1', 'Part 13 × 1']]]]]]);

  await checkLater('Stop without a download: shown [4999 ms, 5000 ms after the opening, with a change in between], [list as changed, build ended, asked for, toasts], focus, Try again: [asked for, plates, Stop]', async () => {
    await openPlates([item(11), item(12)]);
    answerPart(await takeJob());
    const running = await takeJob(), offered = [];
    await advance(3000);
    await pressEntry('more:i12');
    for (const ms of [1999, 1]) { await advance(ms); offered.push(stops()); }
    const slow = need('plSum').textContent.includes(text('plSlow'));
    const words = await toasts(async () => { press('plStop'); await tick(); document.nextFrame(); });
    const after = [keptList().map((x) => x.qty), running.worker.terminated, jobs.length, words], at = document.activeElement.id;
    press('plRetry');
    return [offered, slow, after, at, [lengths(await serve()), cards().length, stops()]];
  }, [[[false, false], [true, false]], true, [[1, 2], true, 0, []], 'plRetry', [[12], 1, [false, false]]]);

  await checkLater('a download asked for after 5 seconds takes Stop over: [before, after the press, when the file is there]', async () => {
    await openPlates([item(11)]);
    await advance(5000);
    const seen = [stops()];
    await pressDownload();
    seen.push(stops());
    await serve();
    await advance(5000);
    return [seen, stops(), files.length];
  }, [[[true, false], [false, true]], [false, false], 1]);

  await checkLater('Stop on the part in the editor while a part of the list is built: toasts, message on the part, build ended, asked for next, files, figures', async () => {
    await openPlates([item(11), item(12)]);
    await pressDownload();
    const running = await takeJob();
    $('listDlg').close();
    edit(4);
    await clickFile('dl3mf');
    await advance(5000);
    const words = await toasts(async () => { press('stopBtn'); await tick(); });
    const page = [stopMessage(), running.worker.terminated], next = lengths(await serve());
    return [words, page, next, fileNames(), figures()];
  }, () => [said('listEnded'), ['', true], [4], [partFile(4)], [4, false]]);

  await checkLater('Stop in the list behind a slow build of the editor: toasts, slow build goes on, focus, its figures, asked for, the next download: [asked for, file]', async () => {
    await openPlates([item(11), item(12)], { closed: true });
    edit(5);
    const slow = await takeJob();
    await openDialog();
    await pressDownload();
    await advance(5000);
    const words = await toasts(async () => { press('listStop'); await tick(); });
    const goesOn = !slow.worker.terminated, at = document.activeElement.id;
    answerPart(slow);
    await tick();
    const got = [words, goesOn, at, figures(), jobs.length];
    await pressDownload();
    return [...got, [lengths(await serve()), fileNames()]];
  }, () => [said('plNoFile'), true, 'listDownload', [5, false], 0, [[11, 12], [`${LIST}2parts.3mf`]]]);

  await checkLater('the list changes when plates are there: at once [no plates, being worked out], download of the old plates; the new part removed while it is built: [build ended, plates at once]; an old answer after it: file', async () => {
    await openPlates([item(11)]);
    await serve();
    await otherTab((list) => list.add(item(12)));
    press(entry('more:i11'));
    const gone = [cards().length, need('plOut').getAttribute('aria-busy')];
    await tick();
    const old = await takeJob();
    press(entry('remove:i12'));
    const back = [cards().length, need('plOut').getAttribute('aria-busy') === 'true', button()];
    await tick();
    answerPart(old);
    await tick();
    await pressDownload();
    return [gone, [old.worker.terminated, back], await handedOver(), jobs.length];
  }, () => [[0, 'true'], [true, [1, false, [text('listDownload'), true]]], [[`${LIST}2parts.3mf`, [['Part 11 × 2']]]], 0]);

  await checkLater('a plate is pressed after another tab changed the list: the plate that is then on the screen; with a part that is not built: [files, old plates shown]', async () => {
    await openPlates([item(11), item(12)], { parts: { 11: { size: LARGE }, 12: { size: LARGE } } });
    await serve();
    await otherTab((list) => list.update('i11', { qty: 2 }));
    await pressEntry('plate:2');
    const now = [await handedOver(), cards().length];
    await otherTab((list) => list.add(item(13)));
    await pressEntry('plate:1');
    return [...now, [files.length, cards().length]];
  }, [[[`${LIST}3parts-plate-2-of-3.3mf`, [['Part 11 × 1']]]], 3, [0, 0]]);

  for (const [what, change, key] of [
    ['a part that is not built', (list) => list.add(item(13)), 'plate:1'],
    ['fewer plates than that', (list) => list.remove('i12'), 'plate:2'],
  ]) {
    await checkLater(`a plate is pressed when the list has ${what}: it says that the plates changed, files`, async () => {
      await openPlates([item(11), item(12)], { parts: { 11: { size: LARGE }, 12: { size: LARGE } } });
      await serve();
      await otherTab(change);
      return [(await toasts(() => pressEntry(key))).map(([words]) => words), files.length];
    }, () => [[text('plChanged')], 0]);
  }

  await checkLater('the focus while a download waits, and when the file is there: [left alone, moved by the person meanwhile]', async () => {
    const seen = [];
    for (const move of [() => {}, () => entry('more:i11').focus()]) {
      await openPlates([item(11)]);
      await pressDownload();
      const during = document.activeElement.id;
      move();
      await serve();
      document.nextFrame();
      seen.push([during, document.activeElement.id || document.activeElement.dataset.focus, files.length]);
    }
    return seen;
  }, [['plSum', 'listDownload', 1], ['plSum', 'more:i11', 1]]);

  await checkLater('the plates change under a press on one: the focus after the press, [then nothing: when they are ready], [then a download that waits: meanwhile, when the file is there]', async () => {
    const at = () => { document.nextFrame(); return document.activeElement.id || document.activeElement.dataset.focus; }, seen = [];
    for (const act of [null, pressDownload]) {
      await openPlates([item(11)]);
      await serve();
      await otherTab((list) => list.add(item(12)));
      await pressEntry('plate:1');
      const places = [at()];
      if (act) { await act(); places.push(at()); }
      await serve();
      seen.push([...places, at(), files.length]);
    }
    return seen;
  }, [['plSum', 'plate:1', 0], ['plSum', 'plSum', 'listDownload', 1]]);

  // in English: Italian writes 2000 without a sign between the digits
  await checkLater('2000 parts: written alike in the head and in the summary', async () => {
    await openPlates(Array.from({ length: 40 }, (_, i) => item(11, { id: `i${i}`, qty: 50 })), { parts: { 11: { size: [2, 2, 2] } }, lang: 'en' });
    await serve();
    const words = text('listParts', { n: '2,000' });
    return [$('listSummary').textContent === words, need('plSum').textContent.includes(words)];
  }, [true, true]);

  // ---- the drawing of a plate: one unit is one millimetre, the front edge at the bottom ----
  /** The parts drawn on a card: { corners, lines: [[from, to]], box: [left, front, right, back] }, in mm from the front left corner of the plate. */
  const drawnOn = (card) => card.querySelectorAll('.parts path').map((path) => {
    const [dx, dy] = path.getAttribute('transform').match(/-?[\d.]+/g).map(Number);
    const rings = path.getAttribute('d').split('Z').filter(Boolean).map((ring) => {
      const numbers = ring.match(/-?[\d.]+/g).map(Number);
      return Array.from({ length: numbers.length / 2 }, (_, i) => [numbers[2 * i] + dx, numbers[2 * i + 1] + dy]);
    });
    const corners = rings.flat();
    return { corners, lines: rings.flatMap((ring) => ring.map((to, i) => [ring.at(i - 1), to])), box: [Math.min, Math.max].flatMap((pick) => [0, 1].map((k) => pick(...corners.map((c) => c[k])))) };
  });
  const sizeOf = ([left, front, right, back]) => [right - left, back - front];
  /** The numbers in the drawing whose middle lies in a box: { text, middle }, the text without the sign of a turn. */
  const numbersIn = (card, [left, front, right, back], depth) => card.querySelectorAll('.drawing text')
    .map((el) => ({ text: el.textContent.replace('↻', '').trim(), middle: [+el.getAttribute('x'), depth - el.getAttribute('y')] }))
    .filter(({ middle: [x, y] }) => x > left && x < right && y > front && y < back);
  /** Whether a line enters the square that reaches `half` to each side of a point. */
  const enters = ([from, to], middle, half) => {
    let [start, end] = [0, 1]; // the piece of the line between the sides of the square
    for (const k of [0, 1]) {
      const way = to[k] - from[k], [a, b] = [middle[k] - half, middle[k] + half].map((side) => side - from[k]);
      if (way === 0) { if (a >= 0 || b <= 0) return false; continue; }
      start = Math.max(start, Math.min(a / way, b / way));
      end = Math.min(end, Math.max(a / way, b / way));
    }
    return start < end;
  };

  // on 280 mm the mouth of a hook has a free square of 12 px: too little for two digits, enough for one
  for (const [side, plate] of [[250], [280, '{"plate":"own","width":280,"depth":280,"height":null,"gap":6}']]) {
    await checkLater(`narrow parts, with the outlines of the engine, a plate of ${side} mm in a drawing of 232 px: [parts drawn, numbers drawn], parts without the number that stands beside their name, or with a line in the 11 px of its letters`, async () => {
      globalThis.self ??= {};
      await import('../web/js/worker.js');
      // [name, link, copies, the two sides of its box in mm, the short one first]
      const kinds = [['Holder', 'shape=holder', 1, [51.2, 97.6]], ['Hook', 'shape=hook', 2, [27.4, 28]], ['Winder', 'shape=winder', 3, [52.3, 83.9]], ['Straight', 'lengthUnits=2', 4, [26.4, 56]]];
      const built = {};
      self.postMessage = ({ result }) => { built[result.params.shape] = result; };
      for (const [, hash] of kinds) await self.onmessage({ data: { id: 1, params: clampParams(fromHash(hash)), outline: true } });
      // the room for a number depends on the size of the drawing: here the one it has on a wide screen, not that of test/dom.mjs
      const El = Object.getPrototypeOf(document.body), { getBoundingClientRect } = El;
      El.getBoundingClientRect = function () { return { ...getBoundingClientRect.call(this), ...(this.closest('.drawing') && { width: 232, height: 232 }) }; };
      try {
        await openPlates(kinds.map(([name, hash, qty], i) => ({ id: `k${i}`, name, hash, at: i, qty })), { plate });
        await serve((job) => job.reply({ result: built[clampParams(job.params).shape] }));
      } finally { El.getBoundingClientRect = getBoundingClientRect; }
      const [card] = cards(), beside = {}, faults = [], drawn = drawnOn(card);
      for (const li of card.querySelectorAll('.on-it li')) beside[li.querySelector('div').textContent.split(' ×')[0]] = li.querySelector('b').textContent;
      for (const { box, lines } of drawn) {
        const sides = sizeOf(box).sort((a, b) => a - b), kind = kinds.find(([, , , want]) => want.every((mm, i) => Math.abs(mm - sides[i]) < 0.5))?.[0];
        const inside = numbersIn(card, box, side), texts = inside.map((number) => number.text);
        if (!kind || texts.length !== 1 || texts[0] !== beside[kind]) faults.push(`${kind ?? sides}: ${texts.join(' and ') || 'none'}, beside it ${beside[kind]}`);
        else if (lines.some((line) => enters(line, inside[0].middle, 5.5 * side / 232))) faults.push(`${kind}: a line in its number`);
      }
      return [[drawn.length, card.querySelectorAll('.drawing text').length], faults];
    }, [[10, 10], []]);
  }

  await checkLater('a part without an outline is drawn as its box, with its number: [as it is, turned]', async () => {
    const seen = [];
    for (const [plate, depth] of [[undefined, 250], ['{"plate":"own","width":100,"depth":200,"height":null,"gap":6}', 200]]) {
      await openPlates([item(11)], { plate });
      await serve((job) => job.reply({ result: { ...partOf(job.params, { size: [150, 40, 10] }), outline: null } }));
      const [card] = cards(), [{ corners, box }] = drawnOn(card), [left, front, right, back] = box;
      const isBox = isDeepStrictEqual(corners.map(String).sort(), [[left, front], [right, front], [right, back], [left, back]].map(String).sort());
      seen.push([sizeOf(box), isBox, numbersIn(card, box, depth).map((number) => number.text)]);
    }
    return seen;
  }, [[[150, 40], true, ['1']], [[40, 150], true, ['1']]]);

  await checkLater('a file that cannot be written, all plates and one: toasts, files, [list and plates as they were, button works], the next download', async () => {
    const items = [item(11), item(12)], { encode } = TextEncoder.prototype;
    await openPlates(items);
    await serve();
    let words;
    try {
      TextEncoder.prototype.encode = () => { throw new RangeError('out of memory'); };
      words = [await toasts(pressDownload), await toasts(() => pressEntry('plate:1'))];
    } finally { TextEncoder.prototype.encode = encode; }
    const after = [files.length, isDeepStrictEqual(keptList(), items), cards().length, button()[1]];
    await pressDownload();
    return [words, after, files.length];
  }, () => [[said('plFileFail'), said('plFileFail')], [0, true, 1, true], 1]);

  await checkLater('a part that does not fit, on its own: what is not said of it, [the name and the bytes of the file of the editor, copies]', async () => {
    await openPlates([item(11, { qty: 4 }), item(12)], { parts: { 11: { size: [300, 20, 10] } } });
    await serve();
    const unsaid = [text('plLeftTitle'), 'Part 11', text('plWhyLong')].filter((part) => !need('plOut').textContent.includes(part));
    if (!need('plSum').textContent.includes(text('plLeftN', { n: 4 }))) unsaid.push('the number in the sum');
    await pressEntry('alone:left-i11');
    await serve();
    $('listDlg').close();
    edit(11);
    await buildApp();
    await clickFile('dl3mf');
    const [alone, editor] = files, [a, b] = await Promise.all(files.map(bytesOf));
    return [unsaid, [alone.name === editor.name && alone.name === partFile(11), isDeepStrictEqual([...a], [...b]), objectsIn(a).length], files.length];
  }, [[], [true, true, 1], 2]);

  const HOSTILE = '../../CON<b>"';
  await checkLater('names made to harm, equal names, more than 50 copies: files, entries, objects of each plate, shown as text', async () => {
    const many = itemsOf({ name: HOSTILE }, { rows: [{ params: { ...DEFAULTS, lengthUnits: 11 }, number: 60 }] });
    const list = [item(14), item(12, { name: HOSTILE }), item(13, { name: HOSTILE }), ...many];
    await openPlates(list, { parts: { 11: { size: [10, 10, 10] }, 12: { size: [100, 100, 10] }, 13: { size: [100, 100, 10] }, 14: { size: [250, 250, 10] } } });
    await serve();
    await pressDownload();
    const entries = unzip(await bytesOf(files[0])).map(([name]) => name), [[name, plates]] = await handedOver(), ofProject = many[0].name;
    return [many.map((x) => x.qty), name, entries, plates.map((objects) => objects.map((s) => s.replace(ofProject, 'project'))), need('plOut').textContent.includes(HOSTILE)];
  }, [[50, 10], `${LIST}63parts.zip`, [1, 2].map((i) => `${LIST}63parts-plate-${i}-of-2.3mf`), [['Part 14 × 1'], [`${HOSTILE} × 1`, `${HOSTILE} × 1`, 'project × 50', 'project × 10']], true]);
});

// ---------------- cables ----------------
const CABLES = 'uw-cables';
const cable = (kind, size, count = 1) => ({ kind, size, count });
const USUAL = { usb: 4.5, network: 7, hdmi: 7.5, displayport: 6, flat: 6.5, round: 8, strip: 10.5 };
const DESK = [cable('round', 8, 2), cable('network', 7), cable('usb', 4.5)], DESK2 = [...DESK.slice(0, 2), cable('usb', 4.5, 2)];
const keptCables = () => JSON.parse(store[CABLES] ?? 'null');

// 18. the kept list alone
section('cables', async () => {
  const get = (tab) => structuredClone(the(tab, 'getCables', 'state')()), set = (tab, list) => the(tab, 'setCables', 'state')(list);
  await checkLater('kept list: a damaged text is read and left as it is: [list, text, writes, the same array each time]', async () => {
    const text = `[{"kind":"USB","size":4.5,"count":1},${JSON.stringify(DESK[0])}]`, tab = await freshState({ [CABLES]: text }), before = writes.length;
    return [get(tab), store[CABLES] === text, writes.length - before, tab.getCables() === tab.getCables()];
  }, [[DESK[0]], true, 0, true]);
  await checkLater('kept list, two tabs: a change is seen in the other one, the last one to write wins, and a list that is gone is empty', async () => {
    const one = await freshState({}), two = await openTab(), got = [get(one), get(two)];
    got.push(set(one, DESK), get(two), set(two, DESK2), get(one), keptCables());
    delete store[CABLES];
    return [...got, get(one)];
  }, [[], [], true, DESK, true, DESK2, DESK2, []]);
  await checkLater('kept list, the browser refuses to write: [taken, the list here, the text], then what another tab keeps', async () => {
    const tab = await freshState({ [CABLES]: JSON.stringify(DESK) }), got = [];
    try {
      localStorage.setItem = refuse;
      got.push(set(tab, DESK2), get(tab), get(tab), keptCables());
    } finally { Object.assign(localStorage, working); }
    set(await openTab(), [DESK[0]]);
    return [...got, get(tab)];
  }, [true, DESK2, DESK2, DESK, [DESK[0]]]);
  await checkLater('kept list, the browser refuses to read and to write: [the list before, taken, the list here], then what another tab keeps', async () => {
    const got = [];
    let tab;
    try {
      Object.assign(localStorage, { getItem: refuse, setItem: refuse });
      tab = await freshState({ [CABLES]: JSON.stringify(DESK) });
      got.push(get(tab), set(tab, DESK2), get(tab));
    } finally { Object.assign(localStorage, working); }
    set(await openTab(), [DESK[0]]);
    return [...got, get(tab)];
  }, [[], true, DESK2, [DESK[0]]]);
  await checkLater('kept list, what nobody could have entered: [taken, text and list as before] for 21 entries, 31 mm, the kinds constructor and USB, 51 of one, 1.5 of one', async () => {
    const text = JSON.stringify(DESK), tab = await freshState({ [CABLES]: text });
    return [Array(21).fill(DESK[0]), ...[cable('usb', 31), cable('constructor', 8), cable('USB', 8), cable('usb', 8, 51), cable('usb', 8, 1.5)].map((bad) => [DESK[0], bad])]
      .map((list) => [set(tab, list), store[CABLES] === text && isDeepStrictEqual(get(tab), DESK)]);
  }, Array(6).fill([false, true]));
});

section('cables', async () => {
  const afterSet = async (list) => { const tab = await freshState({ [CABLES]: JSON.stringify([DESK[0]]) }); return [the(tab, 'setCables', 'state')(list), structuredClone(tab.getCables()), keptCables()]; };
  await checkLater('kept list, values that are written as a good one but are none: those that were taken', async () => {
    const taken = [];
    for (const bad of [...['8', [8], true, 0.996, 30.004, null].map((size) => cable('usb', size)), cable(['usb'], 8), ...['2', [2], true].map((count) => cable('usb', 8, count))]) {
      if (!isDeepStrictEqual(await afterSet([bad]), [false, [DESK[0]], [DESK[0]]])) taken.push(bad);
    }
    return taken;
  }, []);
  await checkLater('kept list: what the caller does later to the array and the entries that it gave changes nothing', async () => {
    const tab = await freshState({}), given = structuredClone(DESK);
    the(tab, 'setCables', 'state')(given);
    given[0].size = 99;
    given.pop();
    return structuredClone(tab.getCables());
  }, DESK);
  await checkLater('a change in a visit reaches the owner of the part with its reason', async () => {
    const tab = await freshState({}), got = [];
    tab.visitPart({}, { change(...given) { got.push(given); } });
    tab.set({ widthUnits: 2 }, 'use');
    tab.set({ widthUnits: 3 });
    return got;
  }, [[{ widthUnits: 2 }, 'use'], [{ widthUnits: 3 }, 'edit']]);
});

// 19. the list and its answer in Part
section('cables', async () => {
  const box = () => document.querySelector('#controls .cables') ?? fault('no list of cables in #controls'), group = () => box().closest('details') ?? fault('the list of cables is in no group');
  const all = (start) => box().querySelectorAll('[data-focus]').filter((el) => el.dataset.focus.startsWith(start));
  const the1 = (key) => all(key).find((el) => el.dataset.focus === key) ?? fault(`no ${key}`);
  const toggle = async () => { const el = group(); el.open = !el.open; el.fire('toggle', { bubbles: false }); await advance(0); };
  const open = async (list, hash = '', more) => {
    await startPage({ 'uw-lang': 'en', ...(list && { [CABLES]: typeof list === 'string' ? list : JSON.stringify(list) }), ...more }, hash);
    if (app) throw app;
    if (!group().open) await toggle();
  };
  const rows = () => all('size:p').map((el, i) => [el.value, all('count:p')[i].value]);
  /** The field `key`, size or count, in the row with this place. */
  const field = (key, row) => all(`${key}:p`)[row] ?? fault(`no ${key} in row ${row}`);
  const choose = async (kind) => { const el = the1('cable:p-kind'); el.focus(); el.value = kind; el.fire('change'); await advance(0); };
  const add = async (kind) => { await choose(kind); press(the1('cable:p-add')); await advance(0); };
  const isOff = async (kind) => { await choose(kind); return the1('cable:p-add').getAttribute('aria-disabled') === 'true'; };
  /** Type and leave the field with Tab. */
  const type = async (el, value) => { el.focus(); el.value = value; el.blur(); el.fire('change'); await advance(0); };
  /** Type, then press something else at once: the browser gives the focus on, sends `change`, and only then the click. */
  const typeAndPress = async (el, value, target) => {
    el.focus();
    el.value = value;
    target.fire('pointerdown');
    target.focus();
    el.fire('change');
    await advance(100);
    if (!target.isConnected) fault('what was pressed is gone before the click');
    target.fire('pointerup');
    target.click();
    await advance(10);
  };
  const answer = () => box().querySelector('.cable-answer') ?? fault('no .cable-answer');
  const sizeText = (w, h) => text('cbSize', { w: w === 1 ? text('cbCells1') : text('cbCellsN', { n: w }), h });
  /** What the answer does not say of this verdict, [key, percent], and of these sizes in their order, [cells, mm, percent]. */
  const unsaid = ([key, p], sizes) => {
    if (!answer().shown) return ['no answer'];
    const buttons = all('use:p'), wanted = [text(key, { p, m: 45 }), ...sizes.flatMap(([w, h, percent]) => [sizeText(w, h), text('cbWould', { p: percent })])];
    return [
      ...wanted.filter((part) => !answer().textContent.includes(part)), ...(buttons.length === sizes.length ? [] : [`${buttons.length} buttons`]),
      ...sizes.filter(([w, h], i) => !buttons[i]?.getAttribute('aria-label')?.includes(sizeText(w, h))).map((size) => `button for ${size}`),
    ];
  };
  const ENOUGH = [['cbOk', 42], []], FULL = [['cbFull', 46], [[2, 18.6, 20], [1, 23.25, 36]]];
  const size = () => { const { widthUnits, wallHeight } = state.getClamped(); return [widthUnits, wallHeight]; };

  const GOOD = JSON.stringify(cable('round', 8, 2)), NINES = Array(19).fill(cable('hdmi', 9));
  for (const [what, kept, shown] of [
    ['an object', '{"kind":"usb"}', []], ['2 000 000 brackets', '['.repeat(2_000_000), []], ['1000 entries', `[${Array(1000).fill(GOOD).join()}]`, []],
    ['kinds and values that nobody could enter', `[{"kind":"constructor","size":8,"count":1},{"kind":"USB","size":8,"count":1},${GOOD},{"kind":"usb","size":1e999,"count":1},{"kind":"<b>","size":8,"count":0}]`, [cable('round', 8, 2)]],
  ]) {
    await checkLater(`kept list that is damaged, ${what}: [rows, text left as it was], kept after Add`, async () => {
      await open(kept);
      const before = [rows(), store[CABLES] === kept];
      await add('strip');
      return [before, keptCables()];
    }, [[shown.map((c) => [String(c.size), String(c.count)]), true], [...shown, cable('strip', 10.5)]]);
  }
  await checkLater('kept list of 21 good entries: rows, [Add is off for a new kind, a press on it changes nothing], [off for a kind with room in its row, kept after a press]', async () => {
    await open([cable('usb', 4.5, 49), ...NINES, cable('flat', 6.5)]);
    const got = [rows().length, [await isOff('strip')]], before = store[CABLES];
    press(the1('cable:p-add'));
    await advance(0);
    got[1].push(store[CABLES] === before && rows().length === 20);
    got.push([await isOff('usb')]);
    press(the1('cable:p-add'));
    await advance(0);
    got[2].push(isDeepStrictEqual(keptCables(), [cable('usb', 4.5, 50), ...NINES]));
    return [...got, await isOff('usb'), rows().length];
  }, [20, [true, true], [false, true], true, 20]);
  await checkLater('the browser refuses to read and to write: the page starts, rows after Add, answer shown, kept text as it was', async () => {
    const kept = JSON.stringify(DESK);
    try {
      Object.assign(localStorage, { getItem: refuse, setItem: refuse });
      await open(kept);
      const before = rows().length;
      await add('usb');
      return [before, rows().length, answer().shown, store[CABLES] === kept];
    } finally { Object.assign(localStorage, working); }
  }, [0, 1, true, true]);
  await checkLater('each kind is added with its usual thickness: kept', async () => {
    await open();
    for (const kind of Object.keys(USUAL)) await add(kind);
    return keptCables();
  }, Object.entries(USUAL).map(([kind, mm]) => cable(kind, mm)));

  await checkLater('four cables, a fifth, a suggestion used, undo: what the answer does not say after each, [cells, mm] each time, kept list, the list after a reload', async () => {
    await open();
    const got = [!answer().shown];
    for (const kind of ['round', 'round', 'network', 'usb']) await add(kind);
    got.push(unsaid(...ENOUGH), keptCables());
    await add('usb');
    got.push(unsaid(...FULL));
    const before = store[CABLES];
    press(the1('use:p1'));
    await advance(0);
    got.push([size(), unsaid(['cbOk', 20], [[2, 13.95, 28]])]);
    press('undo');
    await advance(0);
    got.push([size(), unsaid(...FULL)], store[CABLES] === before, keptCables());
    await open(store[CABLES]);
    return [...got, rows()];
  }, [true, [], DESK, [], [[2, 18.6], []], [[1, 18.6], []], true, DESK2, [['8', '2'], ['7', '1'], ['4.5', '2']]]);
  await checkLater('a suggestion used right after the width slider is a step of its own: [cells, mm] after the slider, used, undone, undone again', async () => {
    await open(DESK2);
    const got = [], slider = document.querySelector('#controls [data-key=widthUnits]').querySelector('input');
    const note = async (act) => { act(); await advance(0); got.push(size()); };
    await note(() => { slider.focus(); slider.value = 3; slider.fire('input'); });
    await note(() => press(the1('use:p1')));
    await note(() => press('undo'));
    await note(() => press('undo'));
    return got;
  }, [[3, 18.6], [2, 18.6], [3, 18.6], [1, 18.6]]);

  await checkLater('a suggestion has the focus while the part changes: the focus after another length, undo and redo by key, [length]', async () => {
    await open([cable('round', 8, 5)]);
    the1('use:p2').focus();
    const got = [], note = async (act) => { act(); await advance(0); document.nextFrame(); const el = document.activeElement; got.push([el.dataset.focus ?? el.localName, state.getClamped().lengthUnits]); };
    await note(() => state.set({ lengthUnits: 5 }));
    await note(() => document.activeElement.press('z', { ctrlKey: true }));
    await note(() => document.activeElement.press('y', { ctrlKey: true }));
    return got;
  }, [['use:p2', 5], ['use:p2', 2], ['use:p2', 5]]);
  await checkLater('the list is in no link, address, favourite or item of the print list: keys that hold it, link and address', async () => {
    await startPage({ 'uw-lang': 'en', [CABLES]: JSON.stringify([cable('displayport', 6.66)]) }, '#lengthUnits=5');
    if (app) throw app;
    globalThis.prompt = (question, name) => name;
    try { press('favBtn'); } finally { delete globalThis.prompt; }
    press('addList');
    await advance(0);
    const holds = (value) => /displayport|6\.66/.test(value);
    return [Object.keys(store).filter((key) => holds(store[key])), JSON.parse(store['uw-favourites']).length, JSON.parse(store['uw-printlist']).length, holds(state.partLink()), state.hashText()];
  }, [[CABLES], 1, 1, false, 'lengthUnits=5']);

  // 20. typed values, given on the way to something else
  await checkLater('a number typed, then a press on Add: both count: kept', async () => {
    await open(DESK2);
    await choose('strip');
    await typeAndPress(field('count', 2), '7', the1('cable:p-add'));
    return keptCables();
  }, [...DESK.slice(0, 2), cable('usb', 4.5, 7), cable('strip', 10.5)]);
  await checkLater('a thickness typed, then a press on Remove of that row: kept, rows', async () => {
    await open(DESK2);
    await typeAndPress(field('size', 1), '9', all('remove:p')[1]);
    return [keptCables(), rows()];
  }, [[DESK2[0], DESK2[2]], [['8', '2'], ['4.5', '2']]]);
  await checkLater('a number typed, then a press on a suggestion for the old one: [cells, mm], what the answer does not say of the new one, kept', async () => {
    await open(DESK2);
    await typeAndPress(field('count', 2), '1', the1('use:p1'));
    return [size(), unsaid(...ENOUGH), keptCables()];
  }, [[1, 18.6], [], DESK]);
  for (const [key, bad, error, good, shown, want] of [
    ['size', '30,5', ['cbBadSize', { a: 1, b: 30, v: 4.5 }], '5,5', '5.5', cable('usb', 5.5, 2)], ['count', '51', ['cbBadCount', { a: 1, b: 50, v: 2 }], '3', '3', cable('usb', 4.5, 3)],
  ]) {
    await checkLater(`${key} ${bad} is refused, ${good} is taken: [text in the field, marked, said, answer and kept list as before], then [text, marked, said], kept`, async () => {
      await open(DESK2);
      const el = field(key, 2), before = store[CABLES], isMarked = () => el.getAttribute('aria-invalid') === 'true', isSaid = () => box().textContent.includes(text(...error));
      await type(el, bad);
      const refused = [el.value, isMarked(), isSaid(), unsaid(...FULL).length === 0 && store[CABLES] === before];
      await type(el, good);
      return [refused, [el.value, isMarked(), isSaid()], keptCables()];
    }, [[bad, true, true, true], [shown, false, false], [...DESK.slice(0, 2), want]]);
  }
  await checkLater('"Other" without a thickness: [rows, kept list and answer as before], rows when another tab wrote a list, rows after closing and opening', async () => {
    await open(DESK2);
    const before = store[CABLES];
    await add('other');
    const got = [[rows(), store[CABLES] === before, unsaid(...FULL)]];
    store[CABLES] = JSON.stringify([DESK[0]]);
    state.set({ lengthUnits: 4 }); // the next drawing of the panel
    await advance(0);
    got.push(rows());
    await toggle();
    await toggle();
    return [...got, rows()];
  }, [[[['8', '2'], ['7', '1'], ['4.5', '2'], ['', '1']], true, []], [['8', '2'], ['', '1']], [['8', '2']]]);
  await checkLater('"Other" gets its thickness: kept', async () => {
    await open([DESK[0]]);
    await add('other');
    await type(field('size', 1), '12');
    return keptCables();
  }, [DESK[0], cable('other', 12)]);
  await checkLater('20 rows, one of them "Other" without a thickness: [Add before it, for a new kind, for "Other"], rows after a press', async () => {
    await open(NINES);
    const got = [await isOff('other')];
    await add('other');
    got.push(await isOff('strip'), await isOff('other'));
    press(the1('cable:p-add'));
    await advance(0);
    return [got, rows().length];
  }, [[false, true, true], 20]);

  await checkLater('open or closed counts for all shapes: [open in a T, closed in a straight after it was closed there], kept', async () => {
    await open(DESK);
    state.load({ shape: 'T' });
    await advance(0);
    const got = [group().open && rows().length === 3];
    await toggle();
    state.load({});
    await advance(0);
    return [...got, group().open, JSON.parse(store['uw-groups'])];
  }, [true, false, { 'part:cables': false }]);
});

// ---------------- address ----------------
const RAILS = { shape: 'holder', holderMount: 1, holderSlots: '111' }, RAILS_HASH = 'shape=holder&holderMount=1&holderSlots=111';
const OLD_HASH = 'shape=holder&holderMount=1'; // what 2.x wrote for it, and for the holder that has only the middle rail
const partShown = () => { const { shape, radius, lengthUnits, exitsL, holderSlots } = state.getClamped(); return { straight: [shape, lengthUnits, exitsL], holder: [shape, holderSlots] }[shape] ?? [shape, radius]; };
const openAt = async (hash) => { await startPage({}, hash); if (app) throw app; await serve(); };

// 20. the address holds the part shown, with every rail, and an address of 2.x means what it meant
section('address', async () => {
  await checkLater('a holder with every rail beside a holderMount that says fewer: after its build, and what a reload opens', async () => {
    await openAt('');
    state.load(RAILS);
    await serve();
    const address = location.hash;
    await openAt(address);
    return [address, partShown()];
  }, [`#${RAILS_HASH}`, ['holder', '111']]);
  await checkLater('such a holder waits while one of a project is visited: in the visit, after it', async () => {
    const tab = await freshState({}), seen = [];
    tab.load(RAILS);
    tab.visitPart({ ...RAILS, holderDepth: 2 }, {});
    seen.push(tab.hashText());
    tab.leavePart();
    return [...seen, tab.hashText()];
  }, [`project&${RAILS_HASH}`, RAILS_HASH]);

  const OLD = [
    ['#shape=L&radius=2', ['L', 2]], [`#${OLD_HASH}`, ['holder', '010']], ['#shape=holder&holderSlots=101', ['holder', '101']], ['#shape=holder', ['holder', '111']],
    ['#type=open&lengthUnits=2', ['straight', 2, '1']], ['', ['straight', 2, '0']],
  ];
  await checkLater('links of 2.x at the start: part', async () => {
    const seen = [];
    for (const [hash] of OLD) { await openAt(hash); seen.push(partShown()); }
    return seen;
  }, OLD.map(([, part]) => part));
  await checkLater('links of 2.x while a holder with every rail is shown: part', async () => {
    const seen = [];
    for (const [hash] of OLD) {
      await openAt('');
      state.load(RAILS);
      await serve();
      location.hash = hash;
      onWindow('hashchange');
      await serve();
      seen.push(partShown());
    }
    return seen;
  }, OLD.map(([, part]) => part));
  // a mode that nobody can choose: a text of a link must not get further than the link
  const saved = async (hash) => {
    await openAt(hash);
    globalThis.prompt = (question, name) => name;
    try { press('favBtn'); } finally { delete globalThis.prompt; }
    press('addList');
    return [state.getClamped().lengthMode, location.hash.slice(1), ...['uw-favourites', 'uw-printlist'].map((key) => JSON.parse(store[key] ?? '[]').map((x) => x.hash).join())];
  };
  for (const [what, mode] of [['another word', 'cm'], ['"MM"', 'MM'], ['"mm" with a space', 'mm '], ['markup', '<img src=x onerror=alert(1)>'], ['100000 characters', 'x'.repeat(100_000)], ['"constructor"', 'constructor'], ['"__proto__"', '__proto__']]) {
    await checkLater(`a link whose lengthMode is ${what}: mode, then the hash in the address, in a favourite and in the print list`,
      () => saved(`#lengthMode=${encodeURIComponent(mode)}&lengthUnits=3`), ['units', ...Array(3).fill('lengthUnits=3')]);
  }
  await checkLater('a link with a lengthMode that there is: the same', async () => [await saved('#lengthMode=mm&lengthMm=100'), await saved('#lengthMode=units&lengthUnits=3')],
    [['mm', ...Array(3).fill('lengthMode=mm&lengthMm=100')], ['units', ...Array(3).fill('lengthUnits=3')]]);
  for (const shape of ['zzz', 'constructor']) {
    await checkLater(`a link with the shape "${shape}" and another setting: part, the gallery opened by its button, cards in it`, async () => {
      await openAt(`#shape=${shape}&wallHeight=33`);
      const { shape: shown, wallHeight } = state.getClamped();
      press('partBtn');
      return [[shown, wallHeight], $('gallery').open, $('galleryBody').querySelectorAll('.card').length > 0];
    }, [['straight', 33], true, true]);
  }
  await checkLater('every preset and every case is written as before: those that are not, a plain holder and winder', async () => {
    const tab = await freshState({}), rows = [...Object.entries(CASES), ...SCAD_CASES.map(([name, , params]) => [name, params]), ...PRESETS.map(({ id, params }) => [id, params])];
    const written = (params) => { tab.load(params); return tab.hashText(); };
    return [rows.filter(([, params]) => written(params) !== tab.toHash(params)).map(([name]) => name), written({ shape: 'holder', holderSlots: '111' }), written({ shape: 'winder', winderSlots: '111' })];
  }, [[], 'shape=holder', 'shape=winder']);
});

// ---------------- strip ----------------
const INTRO = 'uw-intro', FOR_NEW = ['hiNew', 'plan', 'part', 'close'], FOR_OLD = ['hiOld', 'plan', 'close'];
const FROM_2 = { 'uw-theme': 'dark', 'uw-lang': 'it', 'uw-groups': '{}', 'uw-favourites': '[]', 'uw-printlist': '[]' }; // what 2.x left behind
/** The strip: [key of its text, data-v of its buttons], or null when it is not shown. */
function strip() {
  if (!need('hello').shown) return null;
  const said = $('hello').textContent;
  return [['hiNew', 'hiOld'].find((key) => said.includes(text(key))) ?? 'another text', ...$('hello').querySelectorAll('[data-v]').filter((b) => b.shown).map((b) => b.dataset.v)];
}
/** One visit, at `at`, such as '/?lang=en' or '/#shape=L', with what the visits before it left in the browser: [uw-intro, the strip]. */
async function visit(at = '/') {
  const { search, hash } = new URL(at, 'http://localhost');
  location.search = search;
  try { await startPage(store, hash); } finally { location.search = ''; }
  if (app) throw app;
  return [store[INTRO], strip()];
}
/** Several visits, one after the other. */
const visits = async (stored, ...places) => { store = { ...stored }; const seen = []; for (const at of places) seen.push(await visit(at)); return seen; };
const focusAt = () => { document.nextFrame(); const el = document.activeElement; return $('gallery').contains(el) ? 'gallery' : el.id || el.localName; };

// 21. who is greeted, and how: judged once, before the page writes anything
section('strip', async () => {
  for (const [what, stored, places, want] of [
    ['an empty browser', {}, ['/'], [['new', FOR_NEW]]],
    ['an empty browser, with a language in the address', {}, ['/?lang=en'], [['new', FOR_NEW]]],
    ['a list of 2.x and a link to a part, then the plain address', { 'uw-printlist': '[]' }, ['/#shape=L', '/'], [['old', null], ['old', FOR_OLD]]],
    ['an empty browser and a link to a part, then the plain address', {}, ['/#shape=L', '/'], [['new', null], ['new', FOR_NEW]]],
    ['an empty browser and a link to Project, then the plain address', {}, ['/#project', '/'], [['new', null], ['new', FOR_NEW]]],
    ['judged before, and a theme was chosen since', { [INTRO]: 'new', 'uw-theme': 'dark' }, ['/'], [['new', FOR_NEW]]],
    ['ended before', { [INTRO]: 'done' }, ['/'], [['done', null]]],
    ['another text', { [INTRO]: '<b>old</b>' }, ['/', '/'], [['<b>old</b>', null], ['<b>old</b>', null]]],
    ['what came after 2.x is no sign of it', { 'uw-cables': '[]', 'uw-plate': '{}', 'uw-project': 'x' }, ['/'], [['new', FOR_NEW]]],
    ...Object.entries(FROM_2).map(([key, value]) => [`${key} of 2.x`, { [key]: value }, ['/'], [['old', FOR_OLD]]]),
  ]) await checkLater(`${what}: each visit [uw-intro, strip]`, () => visits(stored, ...places), want);

  for (const [what, refused, stored, kind] of [
    ['to write, in an empty browser', ['setItem'], {}, FOR_NEW], ['to write, with a theme of 2.x', ['setItem'], { 'uw-theme': 'dark' }, FOR_OLD],
    ['to read and to write', ['getItem', 'setItem'], { 'uw-theme': 'dark' }, FOR_NEW],
  ]) {
    await checkLater(`the browser refuses ${what}: strip at each of two visits, also after it was closed`, async () => {
      try {
        for (const name of refused) localStorage[name] = refuse;
        const [[, first]] = await visits(stored, '/');
        press($('hello').querySelector('[data-v=close]') ?? fault('no button close in #hello'));
        await tick();
        return [first, strip(), (await visit())[1]];
      } finally { Object.assign(localStorage, working); }
    }, [kind, null, kind]);
  }

  // each way to end it, with the focus afterwards
  const inStrip = (v) => press(need('hello').querySelector(`[data-v=${v}]`) ?? fault(`no button ${v} in #hello`));
  const PROJECT = JSON.stringify({ format: 'underware-project', version: 1, name: 'Desk', board: { cols: 12, rows: 8 }, settings: { width: 1, wallHeight: 18.6, wallThickness: 2, floorThickness: 2, turns: 'round', longest: 8 }, routes: [], crossings: [], parts: [], edits: [] });
  const toProject = () => press(need('side').querySelector('[data-v=project]'));
  for (const [what, end, at, focus, stored] of [
    ['its button for a plan', () => inStrip('plan'), '/', 'pjNewBtn'], ['its button for a plan, with a kept project', () => inStrip('plan'), '/', 'plan', { 'uw-project': PROJECT }],
    ['its button for one part', () => inStrip('part'), '/', 'gallery'], ['its close button', () => inStrip('close'), '/', 'partBtn'],
    ['Project in the top bar', toProject, '/'], ['Project in the top bar, in a visit by a link, where it is not shown', toProject, '/#shape=L'],
    ['the address of Project typed by hand', () => { location.hash = '#project'; onWindow('hashchange'); }, '/'],
  ]) {
    await checkLater(`ended by ${what}: [strip, uw-intro]${focus ? ', focus' : ''}, the next visit`, async () => {
      const [[intro, before]] = await visits({ ...stored }, at);
      if (intro !== 'new' || !before !== (at !== '/')) fault(`before it: ${short([intro, before])}`);
      await end();
      await tick();
      const after = [strip(), store[INTRO]], where = focusAt();
      return [after, ...(focus ? [where] : []), await visit()];
    }, [[null, 'done'], ...(focus ? [focus] : []), ['done', null]]);
  }
  await checkLater('the gallery that it opened is closed: focus', async () => {
    await visits({}, '/');
    inStrip('part');
    if (!need('gallery').open) fault('the gallery is not open');
    $('gallery').close();
    return focusAt();
  }, 'partBtn');
});

// ---------------- the groups asked for ----------------
const asked = process.argv.slice(2), wrongName = asked.find((name) => !Object.hasOwn(GROUPS, name));
if (wrongName !== undefined) {
  console.log(`state: no group "${wrongName}", there are ${Object.keys(GROUPS).join(', ')}`);
  process.exit(1);
}
for (const name of Object.keys(GROUPS).filter((group) => !asked.length || asked.includes(group))) {
  const before = cases;
  running = name;
  for (const run of GROUPS[name]) {
    try { await run(); } catch (e) { check('a part of the group ended early', () => { throw e; }); }
  }
  if (cases === before) { fail++; console.log(`FAIL the group ${name} has no check`); }
}
console.log(fail ? `state: ${fail} of ${cases} checks failed` : `state OK: ${cases} checks`);
process.exit(fail ? 1 : 0);
