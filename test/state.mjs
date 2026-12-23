// Start-up checks of web/js/state.js and web/js/controls.js: a damaged link, stored list or stored panel
// state must not stop the page, and must not cost the user the values and entries that are still good.
// A link must not stop it through the grid values either (clampParams in web/geometry/params.js).
// Two open tabs must keep each other's stored items, also through the buttons of web/js/printlist.js.
// newest() of web/js/builder.js gives the newest build; the buttons are not covered here.
// The worker client replaces a worker that broke, web/js/worker.js refuses an invalid part, a failed picture is
// built again, and a 3MF is valid XML whatever the names hold.
import { execFile } from 'node:child_process';
import { registerHooks } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { DEFAULTS, clampParams } from '../web/geometry.js';
import { SHAPES } from '../web/js/parts.js';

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
  const ended = {};
  const ask = (lane, name) => { lanes[lane]({ name }).then((r) => { ended[name] = r; }, () => { ended[name] = 'rejected'; }); };
  return { ask, ended };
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

console.log(fail ? `state: ${fail} of ${cases} checks failed` : `state OK: ${cases} checks`);
process.exit(fail ? 1 : 0);
