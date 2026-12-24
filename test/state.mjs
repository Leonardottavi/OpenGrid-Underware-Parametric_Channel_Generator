// Start-up checks of web/js/state.js and web/js/controls.js: a damaged link, stored list or stored panel
// state must not stop the page, and must not cost the user the values and entries that are still good.
// A link must not stop it through the grid values either (clampParams in web/geometry/params.js).
// Two open tabs must keep each other's stored items, also through the buttons of web/js/printlist.js.
// newest() of web/js/builder.js gives the newest build; its buttons are in section 12.
// The worker client replaces a worker that broke, web/js/worker.js refuses an invalid part, a failed picture is
// built again, and a 3MF is valid XML whatever the names hold.
// Stop ends a build that takes too long: the client in section 8, the page and the print list in section 12.
// The page works by keyboard and says names: sections 11 and 12, with the document of test/dom.mjs.
import { execFile } from 'node:child_process';
import { registerHooks } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { DEFAULTS, clampParams, describe, snapPatch, snapPlan, wallCells, wallJoints } from '../web/geometry.js';
import { CATEGORIES, SHAPES } from '../web/js/parts.js';
import { openPage } from './dom.mjs';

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
const openTab = () => import(`../web/js/state.js?copy=${++copies}`); // one more tab on the same store
const freshState = (content) => { store = content; return openTab(); };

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

// damaged fields: the entry stays in its place, only the bad field is repaired (one reader for both lists)
const loadList = async (entries) => (await freshState({ 'uw-printlist': typeof entries === 'string' ? entries : JSON.stringify(entries) })).printList;
const OBJ = { toString: 1, valueOf: 1 }; // throws when it is used as text or as a number
const X = { id: 'x', name: 'Kept', hash: 'radius=4', at: 4 }; // no qty: it must stay absent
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

// 4. stored panel state: anything but a plain object counts as nothing saved, and a group toggled
// afterwards is saved. The stub has only what createPanel touches for a bridge and createPrintList: no layout,
// no real queries, but the same query gives the same element again.
class Stub {
  attrs = {}; kids = []; on = {}; found = {}; dataset = {}; style = { setProperty() {} };
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(k, fn) { this.on[k] = fn; }
  append(...kids) { this.kids.push(...kids); }
  replaceChildren(...kids) { this.kids = kids; }
  querySelector(q) { return this.found[q] ??= new Stub(); }
  querySelectorAll() { return []; }
}
globalThis.document = { createElement: () => new Stub(), createElementNS: () => new Stub(), getElementById: () => new Stub() };
/** Build the panel, close the group "shape": [is "shape" open, is "thick" open, what is saved then]. */
const panelFrom = async (content) => {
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

// 5. two open tabs, both loaded before the first change: the second change keeps the first one, and the
// first tab shows both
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
const working = { ...localStorage };
const refuse = () => { throw new Error('refused'); };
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

// 6. buttons of the print list, with another tab open. The page finds "three" through its import map; a picture
// needs WebGL, so here it is the result as text. The worker is a list of jobs answered by hand: null is a part
// without a picture. A job may be sent during the call that asks for it or a moment later: tick() before reading the list.
const REPLACED = { three: new URL('../web/vendor/three.module.min.js', import.meta.url).href, './thumbs.js': 'data:text/javascript,export const thumbnail = String;' };
registerHooks({ resolve: (name, context, next) => next(REPLACED[name] ?? name, context) });
const jobs = [];
let refusals = 0; // how many times "new Worker" throws from now on: never endless, so a client that retries for ever stops
globalThis.Worker = class {
  terminated = false;
  constructor() { if (refusals > 0) { refusals--; throw new Error('refused'); } }
  terminate() { this.terminated = true; }
  postMessage({ id, params }) {
    if (!this.terminated) jobs.push({ worker: this, id, params, reply: (data) => this.onmessage({ data: { id, ...data } }) });
  }
};
const tick = () => new Promise((done) => { setImmediate(done); });
const takeJob = async () => { await tick(); return jobs.shift(); }; // undefined: nothing was sent
const answerJob = async (result, error) => { (await takeJob())?.reply({ result, error }); await tick(); };
const answerAll = async (result, error) => { await tick(); while (jobs.length) await answerJob(result, error); };
const triangle = { mesh: { vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: [0, 1, 2], numProp: 3 } };

store = { 'uw-printlist': JSON.stringify([A, B]) };
const { createPrintList } = await import('../web/js/printlist.js');
const { printList: pageItems } = await import('../web/js/state.js'); // the copy the buttons use
const { t } = await import('../web/js/i18n.js');
const dialog = new Stub();
let file = [new Uint8Array(), ''];
const page = createPrintList(dialog, { onEdit() {}, toast() {}, download: (...args) => { file = args; } });
const otherTab = (await openTab()).printList;
const labelled = (el, label) => (el.attrs?.['aria-label'] === label || el.kids?.includes(label) ? el : el.kids?.map((k) => labelled(k, label)).find(Boolean));
const rowButton = (row, label) => labelled(dialog.querySelector('#listBody').kids[row], label);
const texts = (el) => el.kids?.flatMap(texts) ?? [el];
const onScreen = (name) => texts(dialog.querySelector('#listBody')).includes(name);
const storedQty = () => JSON.parse(store['uw-printlist'])[0].qty;

check('"+" and "−" start from the quantity another tab stored', () => {
  otherTab.update('a', { qty: 10 });
  rowButton(0, '+').on.click();
  const plus = storedQty();
  otherTab.update('a', { qty: 20 });
  rowButton(0, '−').on.click();
  return [plus, storedQty()];
}, [11, 19]);

// "+" on both parts while the second is built: the file keeps the parts of the click, so a total taken after is wrong
await answerAll(null);
const finished = dialog.querySelector('#listDownload').on.click();
await answerJob(triangle);
for (const row of [0, 1]) rowButton(row, '+').on.click();
await answerAll(triangle);
await finished;
check('the file name of a download has the number of parts in the file', () => +file[1].match(/\d+/)[0], new TextDecoder().decode(file[0]).split('<object ').length - 1);

check('"Clear" keeps an item that was not on screen, and shows it: [stored, on screen]', () => {
  otherTab.add({ ...NEW });
  dialog.querySelector('#listClear').on.click();
  return [JSON.parse(store['uw-printlist']), onScreen(NEW.name)];
}, [[NEW], true]);

check('"+" on a part another tab removed: [stored, removed part on screen, other part on screen]', () => {
  otherTab.add({ ...B });
  otherTab.remove('n');
  rowButton(0, '+').on.click();
  return [JSON.parse(store['uw-printlist']), onScreen(NEW.name), onScreen(B.name)];
}, [[B], false, true]);

const shownBefore = onScreen(B.name);
store['uw-printlist'] = '[]';
await dialog.querySelector('#listDownload').on.click();
check('a download of a list another tab emptied takes the old rows away: [on screen before, after]', () => [shownBefore, onScreen(B.name)], [true, false]);

// one download at a time, of the list as it was at the click. The stub ignores "disabled" on a click: read it.
const dl = dialog.querySelector('#listDownload');
const clear = () => dialog.querySelector('#listClear').on.click();
const addOnPage = (item) => { pageItems.add({ ...item }); page.render(); };
addOnPage(A);
addOnPage(B);
check('Download is enabled by parts added after a click on an empty list', () => !dl.disabled, true);

await answerAll(null); // the pictures: the next job is the first part of the download
file = [new Uint8Array(), ''];
const enabledAfter = [];
let download;
for (const [what, act] of [
  ['the click', () => { download = dl.on.click(); }],
  ['"−"', () => rowButton(0, '−').on.click()],
  ['"+"', () => rowButton(1, '+').on.click()],
  ['a part added', () => addOnPage(NEW)], // before Remove, which gives the page a new array
  ['Remove', () => rowButton(1, t('remove')).on.click()],
  ['Clear', clear],
  ['a part added after Clear', () => addOnPage(NEW)],
]) {
  act();
  if (!dl.disabled) enabledAfter.push(what);
}
await answerAll(triangle);
await download;
check('Download stays disabled while a download is prepared: enabled after', () => enabledAfter, []);
check('a download holds the parts and quantities of the click', () => [...new TextDecoder().decode(file[0]).matchAll(/<object [^>]*name="([^"]*)"/g)].map((m) => m[1]),
  ['Elbow (1)', 'Elbow (2)', 'Elbow (3)', 'All defaults']);
check('Download is enabled after a finished download, list with parts', () => !dl.disabled, true);

for (const [what, error, emptied, want] of [
  ['a finished download, list emptied meanwhile', undefined, true, false],
  ['a failed download, list emptied meanwhile', 'no part', true, false],
  ['a failed download, list with parts', 'no part', false, true],
]) {
  clear();
  addOnPage(A);
  const done = dl.on.click();
  if (emptied) clear();
  await answerAll(triangle, error);
  await done;
  check(`Download enabled after ${what}`, () => !dl.disabled, want);
}

clear();
for (const radius of [5, 6, 7]) addOnPage({ ...A, id: `r${radius}`, hash: `radius=${radius}` });
await tick(); // the first picture is being built, the other two wait
const overtaking = dl.on.click();
const order = [];
for (let i = 0; i < 4; i++) {
  const job = await takeJob();
  order.push(job?.params.radius);
  job?.reply({ result: triangle });
}
await answerAll(triangle);
await overtaking;
check('a download is built before the pictures that wait, with none between its parts: radius of the first 4 jobs', () => order, [5, 5, 6, 7]);

const { picture, clearPictures } = await import(`../web/js/gallery.js?copy=${++copies}`); // no pictures yet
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

// 7. newest() of the worker client, in a copy of its own: the result or the error of the newest build. The
// worker answers in the order of the requests, and a request that was replaced is never sent.
await answerAll(null);
const builder = await import(`../web/js/builder.js?copy=${++copies}`);
const request = (lane) => { builder[lane]({}).catch(() => {}); };
/** Ask now; what comes out: the result, { error } or, after a second, "still waiting". */
const askNewest = () => Promise.race([
  (async () => builder.newest())().catch((e) => ({ error: e.message })),
  new Promise((done) => { setTimeout(done, 1000, 'still waiting'); }),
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

// 8. a worker that broke is replaced. Each case has a client of its own; ask() notes under its name how a request ended.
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
/** Answer every job, at most 20 in case they never end; gives the jobs in the order they were sent. */
const serve = async (answer = (job) => job.reply({ result: 'built' })) => {
  const sent = [];
  for (let job; sent.length < 20 && (job = await takeJob());) { sent.push(job); answer(job); }
  await tick();
  return sent;
};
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
  const sent = await serve();
  check(`waiting jobs after ${what}: [ended, sent, workers used, old one among them, old one terminated]`,
    () => [ended, names(sent), new Set(sent.map((job) => job.worker)).size, sent.some((job) => job.worker === lost.worker), lost.worker.terminated],
    [{ running: 'rejected', edited: 'built', picture: 'built' }, ['edited', 'picture'], 1, false, true]);

  const idle = await newClient();
  idle.ask('build', 'alone');
  const last = await takeJob();
  breakIt(last);
  await tick();
  idle.ask('build', 'next');
  const [next] = await serve();
  check(`next request after ${what} with nothing waiting: [ended, on a new worker]`, () => [idle.ended, !!next && next.worker !== last.worker], [{ alone: 'rejected', next: 'built' }, true]);
}

const plain = await newClient();
plain.ask('queue', 'invalid');
const refused = await takeJob();
plain.ask('queue', 'next');
refused.reply({ error: 'invalid mesh' });
const after = await serve();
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
  await serve();
  refusals = 0;
  ask('build', 'later');
  await serve();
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
const started = await serve();
check('a build asked right after a picture is sent first', () => names(started), ['edited', 'picture']);

// stop() ends one job: the one whose promise it gets, or the one that runs now
const checkStop = async (name, got, want) => { const r = await got().catch((e) => `${e.name}: ${e.message}`); check(name, () => r, want); };
await checkStop('stop of a background job that [waits, runs, has ended]: [returned, worker ended by it], then [ended, sent, on a new worker]', async () => {
  const { ask, ended, asked, lanes } = await newClient();
  ask('queue', 'running');
  const { worker } = await takeJob();
  for (const name of ['waiting', 'last']) ask('queue', name);
  const stops = ['waiting', 'running', 'running'].map((name) => [lanes.stop(asked[name]), worker.terminated]);
  const sent = await serve();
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

// 9. the real worker with the real engine: only its "self" is replaced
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

// 10. names in a 3MF: what XML 1.0 forbids is not written, not even as a character reference; the rest stays
const { meshTo3MF } = await import('../web/js/export.js');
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

// 11. focus, keys and names, on web/index.html as test/dom.mjs shows it. Built again for each group of checks.
const { getLang, setLang } = await import('../web/js/i18n.js');
const { favourites } = await import('../web/js/state.js');
const { fileName } = await import('../web/js/naming.js');
const { createGallery } = await import('../web/js/gallery.js');
const { createPanel, num } = await import('../web/js/controls.js');
const focus = await import('../web/js/focus.js').catch(() => ({})); // missing: only the checks that use it fail
const checkLater = async (name, got, want) => {
  const r = await (async () => got())().catch((e) => `${e.name}: ${e.message}`);
  check(name, () => r, want);
};
const $ = (id) => document.getElementById(id);
const label = (el) => el.getAttribute('aria-label');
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
  const p = { root, changes: 0, update(patch) { raw = { ...raw, ...patch }; p.q = clampParams(raw); panel.update(p.q); }, ctl: (key) => root.querySelector(`[data-key=${key}]`) };
  p.update({});
  return p;
};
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
const openList = (items, options) => {
  freshPage();
  store['uw-printlist'] = JSON.stringify(items);
  const list = createPrintList($('listDlg'), { onEdit() {}, toast() {}, download() {}, ...options });
  list.open();
  return list;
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
await checkLater('focus after each part removed: Edit of the part now there, of the last part, the close button', () => {
  openList([A, B, NEW]);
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

await checkLater('name of the list button with [4 parts, none]', () => {
  openList([A, B]);
  const some = label($('listBtn'));
  $('listClear').click();
  return [some, label($('listBtn'))];
}, [t('listBtnN', { n: 4 }), t('list')]);
const unnamed = fileName(fromHash(X.hash), '3mf');
await checkLater('names of the buttons in the rows of the list, the second part without a name', () => {
  openList([A, { ...X, name: '' }]);
  return $('listBody').querySelectorAll('.litem').map((row) => row.querySelectorAll('button').map(label).sort());
}, [A.name, unnamed].map((part) => [`${t('less')}: ${t('quantity')}, ${part}`, `${t('more')}: ${t('quantity')}, ${part}`, `${t('listEdit')}: ${part}`, `${t('remove')}: ${part}`].sort()));

await answerAll(null); // the pictures
for (const [what, answer, download, want] of [
  ['a part cannot be built', { error: 'no part' }, () => {}, () => `${t('errBuild')}${A.name}: no part`],
  ['the engine did not load', { error: 'no engine', fatal: true }, () => {}, () => `${t('errWasm')}no engine`],
  ['the file cannot be saved', { result: triangle }, () => { throw new Error('no file'); }, () => `${t('errBuild')}no file`],
]) {
  await checkLater(`list download when ${what}: [toasts, focus back on the button]`, async () => {
    const toasts = [];
    openList([A], { toast: (...args) => { toasts.push(args); }, download });
    await answerAll(null);
    $('listDownload').focus();
    $('listDownload').click();
    document.nextFrame();
    (await takeJob()).reply(answer);
    await tick();
    return [toasts, document.activeElement === $('listDownload')];
  }, [[[want(), 6000]], true]);
}

// 12. the whole page: web/js/main.js with a view that draws nothing. Time stands still until advance() lets it pass.
REPLACED['./viewer.js'] = `data:text/javascript,${encodeURIComponent(`export const createViewer = () => {
  let mode = 'print';
  return { getMode: () => mode, setMode(m) { mode = m; }, applyTheme() {}, show() {}, marker() {}, frame() {}, setGrid() {}, setDims() {}, screenshot: () => 'data:,' };
};`)}`;
const timers = [], waiting = new Map(); // every delay asked for; the timers still set, a cleared one never fires
let clock = 0;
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
Object.assign(globalThis, {
  window: { addEventListener() {} }, location: { search: '', hash: '', pathname: '/' }, history: { replaceState() {} },
  matchMedia: () => ({ addEventListener() {} }), getComputedStyle: () => ({ colorScheme: 'light' }),
  setTimeout: (fn, ms = 0) => { const id = timers.push(ms); waiting.set(id, { fn, at: clock + ms }); return id; },
  clearTimeout: (id) => { waiting.delete(id); },
});
console.error = () => {}; // main.js reports the failed build below there
store = {};
freshPage();
const appState = await import('../web/js/state.js');
const app = await import('../web/js/main.js').then(() => null, (e) => e);
const onApp = (name, got, want) => checkLater(name, () => { if (app) throw app; return got(); }, want);
const given = []; // the jobs a check has taken
const nextJob = async () => { const job = await takeJob(); if (job) given.push(job); return job; };
/** Answer with a part whose volume in cm³ is its length in cells, so that the figures tell which part they are for. */
const answerPart = (job) => {
  const params = clampParams(job.params);
  job.reply({ result: { ...triangle, params, info: describe(params), size: [1, 1, 1], volume: params.lengthUnits * 1000, numTri: 1, ms: 1 } });
};
const buildApp = async () => { answerPart(await nextJob()); await tick(); };
const files = []; // names of the files handed over
document.addEventListener('click', (e) => { if (e.target.hasAttribute('download')) files.push(e.target.getAttribute('download')); });
/** Start a check with nothing left of the one before, also when that one failed half way. */
const calm = async () => {
  for (const job of given.splice(0)) answerPart(job);
  while (await nextJob()) answerPart(given.pop());
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  document.active = null;
  $('toast').textContent = '';
  files.length = 0;
};
const isShown = (id) => !!$(id)?.shown;
const press = (id, withFocus = true) => {
  if (!isShown(id)) throw new Error(`#${id} is not shown`);
  if (withFocus) $(id).focus();
  $(id).click();
};
/** Key of the message after a stop, '' for none. One text can be the beginning of another: the longer ones first. */
const stopMessage = () => (isShown('stopped') ? ['stoppedOld', 'stoppedFigures', 'stoppedNone'].find((key) => $('stopped').textContent.includes(t(key))) ?? 'another text' : '');
/** The figures: [volume, marked as those of the earlier part]. */
const figures = () => [+$('stats').textContent.match(/(\d+) cm³/)?.[1], $('stats').textContent.includes(t('statsOld'))];
const onStop = async (name, got, want) => { if (!app) await calm(); await onApp(name, got, want); };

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
  appState.set({ lengthUnits: 5 });
  const at = ['undo', 'redo'].map((id) => { $(id).focus(); $(id).click(); return document.activeElement.id; });
  await buildApp();
  await answerAll(null);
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
const clickFile = async (id) => { $(id).focus(); $(id).click(); document.nextFrame(); await tick(); };
await onApp('a file button has the focus again when its file is ready', async () => {
  const at = [];
  for (const id of FILES) { await clickFile(id); at.push(!$(id).disabled && document.activeElement.id); }
  return at;
}, FILES);
await onApp('the error of a file button stays for 6 s: [text, ms]', async () => {
  appState.set({ lengthUnits: 6 });
  await answerJob(undefined, 'no part');
  const said = [];
  for (const id of FILES) { await clickFile(id); said.push([$('toast').textContent === `${t('errBuild')}no part`, timers.at(-1)]); }
  return said;
}, FILES.map(() => [true, 6000]));

// Stop: a build that takes too long is one the test does not answer
const edit = (lengthUnits) => appState.load({ lengthUnits });
const partFile = (lengthUnits, ext = '3mf') => fileName({ ...DEFAULTS, lengthUnits }, ext);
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
    return [stopMessage(), $('live').textContent, figures(), isShown('busy') || isShown('err'), appState.getParams().lengthUnits, job.worker.terminated,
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
  return [before, after, late, [...files]];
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
  return [started, [...got, ...files], figures()];
}, [['', true], [0, 0, partFile(4)], [4, false]]);

for (const [what, prepare, act, length] of [
  ['a changed setting', () => {}, () => appState.set({ lengthUnits: 6 }), 6],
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
  return [offered, page, workers, [...files]];
}, [[true, false, false, true], ['', true], [true, true], [partFile(4)]]);

// Stop in the print list. The pictures of the two parts are there before the download starts.
const PARTS = [{ id: 'p1', name: 'First', hash: 'lengthUnits=11', at: 1 }, { id: 'p2', name: 'Second', hash: 'lengthUnits=12', at: 2 }];
const openParts = async () => {
  appState.printList.remove(...appState.printList.all().map((x) => x.id));
  for (const part of PARTS) appState.printList.add({ ...part });
  $('listBtn').click();
  await answerAll(null);
};
/** The list after a stop: [toast, files, parts unchanged, download possible]. */
const listState = () => [$('toast').textContent, files.length, isDeepStrictEqual(appState.printList.all(), PARTS), !$('listDownload').disabled];

await onStop('Stop on the part while a part of the list runs: list, message on the part, old job ended, lengths built next, file of the click, figures', async () => {
  await openParts();
  $('listDownload').click();
  const { worker } = await nextJob();
  $('listDlg').close();
  edit(4);
  await clickFile('dl3mf');
  for (const lengthUnits of [31, 32]) picture(`behind${lengthUnits}`, { lengthUnits });
  await advance(5000);
  press('stopBtn');
  await tick();
  const list = listState(), page = [stopMessage(), worker.terminated], next = [];
  for (let job; next.length < 9 && (job = await nextJob());) { next.push(job.params.lengthUnits); answerPart(job); }
  await tick();
  return [list, page, next, [...files], figures()];
}, [[t('listEnded'), 0, true, true], ['', true], [4, 31, 32], [partFile(4)], [4, false]]);

await onStop('Stop in the list behind a slow build: [shown after 4999 ms, 5000 ms, Stop], list, slow build goes on, focus, figures of the slow build, jobs left, next download', async () => {
  await openParts();
  edit(5);
  const slow = await nextJob();
  $('listDownload').click();
  const offered = [];
  for (const ms of [4999, 1]) { await advance(ms); offered.push(isShown('listStop')); }
  press('listStop');
  await tick();
  offered.push(isShown('listStop'));
  const list = listState(), goesOn = !slow.worker.terminated, at = document.activeElement.id;
  answerPart(slow);
  await tick();
  const shown = figures(), left = jobs.length;
  $('listDownload').click();
  for (let i = 0; i < PARTS.length; i++) await buildApp();
  return [offered, list, goesOn, at, shown, left, [...files]];
}, [[false, true, false], [t('listStopped', { part: 'First' }), 0, true, true], true, 'listDownload', [5, false], 0, ['underware-print-list-2parts.3mf']]);

await onStop('Stop in the list at its second part: [shown 4999 ms after the click, 5000 ms], list, job ended, jobs left', async () => {
  await openParts();
  $('listDownload').click();
  await advance(3000);
  await buildApp();
  const second = await nextJob();
  const offered = [];
  for (const ms of [1999, 1]) { await advance(ms); offered.push(isShown('listStop')); }
  press('listStop');
  await tick();
  return [offered, listState(), second.worker.terminated, jobs.length];
}, [[false, true], [t('listStopped', { part: 'Second' }), 0, true, true], true, 0]);

const oddName = 'Cable $& $$ 5';
await onStop('Stop in the list at a part whose name has replacement patterns: message', async () => {
  await openParts();
  appState.printList.update('p1', { name: oddName });
  $('listDownload').click();
  await advance(5000);
  press('listStop');
  await tick();
  return $('toast').textContent;
}, t('listStopped').split('{part}').join(oddName));

await onStop('Stop in the list after it was emptied: [download possible, focus on the close button]', async () => {
  await openParts();
  $('listDownload').click();
  await advance(5000);
  $('listClear').click();
  press('listStop');
  await tick();
  return [!$('listDownload').disabled, document.activeElement === $('listDlg').querySelector('[data-close]')];
}, [false, true]);

console.log(fail ? `state: ${fail} of ${cases} checks failed` : `state OK: ${cases} checks`);
process.exit(fail ? 1 : 0);
