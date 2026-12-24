// The offline copy of the hosted page, in two groups:
//   worker: web/sw.js as it is shipped, with a small list in front, in a stand-in of the worker's world: when a copy
//           counts, what is answered from it and what is not, what happens to a copy that was changed, who takes over when
//   page:   web/js/offline.js with a stand-in of navigator.serviceWorker and a clock set by hand: what First steps says,
//           when a new version is looked for and offered, and what becomes of a press on Reload
// `node test/offline.mjs page` runs one group, without a name both run.
// The files come over real HTTP, and Node's fetch compares the sums as a browser does. The stand-ins are strict: they give
// no more than a browser gives, and where a browser refuses they refuse. Expected values are written out here.
// Not shown here: what the browser does by itself between the events, such as which worker waits, what F5, a second tab or
// Stop load, and its own caches. That needs a real browser (test/browser.mjs).
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import vm from 'node:vm';

const GROUPS = { worker: [], page: [] };
/** A check belongs to the group its name begins with; it runs at the end of this file. */
const check = (name, got, want) => { GROUPS[name.slice(0, name.indexOf(':'))].push({ name, got, want }); };
const fault = (text) => { throw new Error(text); };
/** Something that waits until it is opened. */
function gate() { const g = {}; g.passed = new Promise((open, breakOff) => Object.assign(g, { open, breakOff })); return g; }
/** Let everything run that is due, the ports of messages included. */
const turns = async () => { for (let i = 0; i < 20; i++) await new Promise((done) => { setImmediate(done); }); };

// ================ worker ================

// ---------------- the host ----------------
const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', wasm: 'application/wasm', '3mf': 'model/3mf',
  bin: 'application/octet-stream', // stands for every other name
};
const typeOf = (path) => TYPES[path.slice(path.lastIndexOf('.') + 1)];
/** A version: small files, five without a list, whose content names the version, with bytes that are no text. */
const version = (id, paths = ['assets/snap.3mf', 'index.html', 'js/main.js', 'js/worker.js', 'vendor/engine.wasm']) => ({
  id, files: Object.fromEntries(paths.map((path) => [path, Buffer.from(`${path} of ${id}\r\n\0\xff`, 'latin1')])),
});
const [A, B, C] = ['A', 'B', 'C'].map((id) => version(id));

/** What is uploaded now, what was asked for, and `odd`: another answer for one path. */
const site = { files: {}, log: [], odd: {} };
const upload = (v, odd = {}) => { site.files = v.files; site.odd = odd; };
const server = http.createServer((req, res) => {
  const path = req.url.slice('/tool/'.length), file = path.split('?')[0] || 'index.html';
  site.log.push(`${req.method} ${path}`);
  const send = (body = site.files[file], status = body ? 200 : 404) => {
    res.writeHead(status, { 'Content-Type': typeOf(file) ?? 'text/plain', Vary: 'Origin', 'Cache-Control': 'max-age=600', 'X-Server': '1' });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  if (site.odd[path]) site.odd[path](res, send); else send();
});
let ROOT = null; // address of the app's folder, once the server runs

// ---------------- the world of a worker ----------------
const PREFIX = 'uw-copy:/tool/:';
const HAND = '// ---- the rest is written by hand ----';
const refused = (name, text) => { throw new DOMException(text, name); };

/** One browser: its caches, its windows, and the workers that come and go in it. */
function world() {
  site.log = [];
  const w = {
    stores: new Map(), windows: [], counts: [], claims: 0, unregistered: 0,
    filled: [], // every request given to addAll
    noRoom: false, broken: false, // the storage is full; the storage throws at everything
    onFill: null, onMatch: null, onCount: null, // steps in between
    names: () => [...w.stores.keys()].sort(),
    keep: (name, url, body, headers = {}) => { // written by somebody else, past every rule
      if (!w.stores.has(name)) w.stores.set(name, new Cache(name));
      w.stores.get(name).kept.set(new URL(url, ROOT).href, { status: 200, headers: Object.entries(headers), bytes: Buffer.from(body) });
    },
    lose: (name, url) => w.stores.get(name).kept.delete(new URL(url, ROOT).href) || fault(`${url} is not in ${name}`),
    marked: (id) => !!w.stores.get(PREFIX + id)?.kept.has(`${ROOT}uw-started`),
  };
  const keyOf = (x) => { const url = new URL(x.url ?? x, ROOT); url.hash = ''; return url.href; };

  class Cache {
    kept = new Map();
    constructor(name) { this.name = name; }
    /** All or nothing. It goes on when its cache was deleted meanwhile, and then keeps the files where nobody finds them. */
    async addAll(list) {
      const requests = [...list].map((x) => (x instanceof Request ? x : new Request(new URL(x, ROOT))));
      w.filled.push(...requests);
      if (new Set(requests.map(keyOf)).size < requests.length) refused('InvalidStateError', 'the same request twice');
      await w.onFill?.(this.name);
      const got = await Promise.allSettled(requests.map(async (request) => {
        const r = await fetch(request);
        if (!r.ok || r.status === 206 || r.headers.get('vary') === '*') throw new TypeError(`${request.url}: ${r.status}`);
        return [keyOf(request), { status: r.status, headers: [...r.headers], bytes: Buffer.from(await r.arrayBuffer()) }];
      }));
      const bad = got.find((r) => r.status === 'rejected');
      if (bad) throw bad.reason;
      if (w.noRoom) refused('QuotaExceededError', 'no room');
      for (const { value: [url, kept] } of got) this.kept.set(url, kept);
    }
    async put(request, response) {
      if ((request.method ?? 'GET') !== 'GET' || response.status === 206 || response.headers.get('vary') === '*') throw new TypeError('this cannot be kept');
      const kept = { status: response.status, headers: [...response.headers], bytes: Buffer.from(await response.arrayBuffer()) };
      if (w.noRoom) refused('QuotaExceededError', 'no room');
      this.kept.set(keyOf(request), kept);
    }
    async match(request, { ignoreSearch = false, ignoreVary = false } = {}) {
      if (w.broken) refused('SecurityError', 'the storage refuses');
      const bare = (url) => (ignoreSearch ? url.split('?')[0] : url), url = keyOf(request);
      const found = (request.method ?? 'GET') === 'GET' ? [...this.kept].find(([key]) => bare(key) === bare(url))?.[1] : undefined;
      if (!found || (!ignoreVary && found.headers.some(([name]) => name.toLowerCase() === 'vary'))) return undefined;
      return new Response(found.bytes, { status: found.status, headers: found.headers });
    }
    async keys() { return [...this.kept.keys()].map((url) => new Request(url)); }
  }

  const storage = {
    keys: async () => [...w.stores.keys()],
    open: async (name) => { if (!w.stores.has(name)) w.stores.set(name, new Cache(name)); return w.stores.get(name); },
    delete: async (name) => w.stores.delete(name),
    async match(request, { cacheName, ...options } = {}) {
      let found;
      for (const [name, cache] of [...w.stores]) if (cacheName === undefined || cacheName === name) found ??= await cache.match(request, options);
      return w.onMatch ? w.onMatch(keyOf(request), found) : found;
    },
  };
  const caches = Object.fromEntries(Object.entries(storage).map(([name, fn]) => [name, async (...args) => (w.broken ? refused('SecurityError', 'the storage refuses') : fn(...args))]));

  /** The worker of a version: the shipped file with the list of this version, `tail` standing for other rules. */
  w.worker = (v, tail = '', scope = ROOT) => {
    const on = {}, me = { state: 'new', skipped: 0 };
    const clients = {
      async matchAll({ includeUncontrolled = false, type = 'window' } = {}) {
        w.counts.push(performance.now());
        w.onCount?.(w.counts.length);
        return w.windows.filter((c) => (type === 'window' || type === 'all') && (includeUncontrolled || c.controlled)).map(({ id, url }) => ({ id, url }));
      },
      async claim() { if (!me.state.startsWith('activat')) refused('InvalidStateError', 'only an active worker can claim'); w.claims++; },
    };
    const inside = vm.createContext({
      caches, clients, crypto: { subtle: webcrypto.subtle }, fetch: (...args) => fetch(...args), Request, Response, URL, btoa, setTimeout,
      location: new URL('sw.js', ROOT), registration: { scope, unregister: async () => { w.unregistered++; return true; } },
      skipWaiting: async () => { me.skipped++; },
      addEventListener: (kind, fn) => { (on[kind] ??= []).push(fn); },
    });
    inside.self = vm.runInContext('this', inside);
    vm.runInContext(`const COPY = ${JSON.stringify({ id: v.id, files: Object.fromEntries(Object.entries(v.files).map(([path, bytes]) => [path, sum(bytes)])) })};\n${HAND}\n${byHand}${tail}`, inside, { filename: `sw.js of ${v.id}` });

    /** One event, to the end of everything it waits for. A browser may end a worker that nothing is waited for. */
    async function fire(kind, fields = {}) {
      const waits = [];
      let open = true, pending = 0, answer = null;
      const late = (what) => { if (!open && !pending) refused('InvalidStateError', `${what} after the event was over`); };
      const event = {
        type: kind, ...fields,
        waitUntil(p) { late('waitUntil'); pending++; waits.push(Promise.resolve(p).finally(() => { pending--; })); },
        ...(kind === 'fetch' && { respondWith(p) { if (!open || answer) refused('InvalidStateError', 'respondWith too late or twice'); answer = Promise.resolve(p); answer.catch(() => {}); } }),
      };
      for (const fn of on[kind] ?? []) fn.call(inside.self, event);
      open = false;
      const result = answer ? await answer : 'not answered';
      for (let i = 0; i < waits.length; i++) await waits[i];
      return result;
    }
    me.install = async () => { try { await fire('install'); me.state = 'installed'; return true; } catch { me.state = 'redundant'; return false; } };
    me.activate = async () => { me.state = 'activating'; await fire('activate'); me.state = 'activated'; };
    me.get = async (path, init) => read(await fire('fetch', { request: new Request(new URL(path, ROOT), init), clientId: 'page' }));
    /** The answers to a message; `from` is the id of the page that sends it. */
    me.ask = async (data, { from = 'page', port = true } = {}) => {
      const answers = [], url = w.windows.find((c) => c.id === from)?.url ?? `${new URL(ROOT).origin}/other/`;
      await fire('message', { data: structuredClone(data), source: { id: from, url, type: 'window' }, ports: port ? [{ postMessage: (m) => answers.push(structuredClone(m)), close() {} }] : [] });
      return answers.length > 1 ? answers : answers[0] ?? 'no answer';
    };
    me.started = () => me.ask({ ask: 'started', id: v.id });
    me.isWhole = async () => (await me.ask({ ask: 'state' })).whole;
    return me;
  };
  /** A version that is uploaded, fetched and in use; `mark`: it has also built a part. */
  w.live = async (v, { mark = true } = {}) => {
    upload(v);
    const me = w.worker(v);
    if (!await me.install()) fault(`the copy of ${v.id} was not made`);
    await me.activate();
    if (mark) await me.started();
    site.log = [];
    return me;
  };
  return w;
}

const sum = (bytes) => createHash('sha256').update(bytes).digest('base64');
/** An answer in one line: its bytes, and where it is from: only an answer of the server has the header X-Server. */
async function read(r) {
  if (r === 'not answered') return r;
  const body = Buffer.from(await r.arrayBuffer()).toString('latin1'), from = [...r.headers].map(([name, value]) => `${name}: ${value}`).join(', ');
  return `${r.status} ${body} | ${r.headers.has('x-server') ? 'server' : from}`;
}
const text = (v, path) => `200 ${v.files[path].toString('latin1')} | `;
const copyOf = (v, path) => `${text(v, path)}content-type: ${typeOf(path)}`;
const serverOf = (v, path) => `${text(v, path)}server`;
const FILES = Object.keys(A.files), addressOf = (path) => (path === 'index.html' ? './' : path);
const allOf = (me) => Promise.all(FILES.map((path) => me.get(addressOf(path))));
const copiesOf = (v) => FILES.map((path) => copyOf(v, path));

// ---------------- a copy counts only whole ----------------
check('worker: the first copy: [installed, its cache, whole, what the page gets, what the server was asked], with no mark yet', async () => {
  const w = world(), a = w.worker(A);
  upload(A);
  const done = await a.install(), log = site.log.toSorted();
  site.log = [];
  return [done, w.names(), await a.isWhole(), await allOf(a), log, site.log, w.marked('A')];
}, [true, ['uw-copy:/tool/:A'], true, copiesOf(A), ['GET ', 'GET assets/snap.3mf', 'GET js/main.js', 'GET js/worker.js', 'GET vendor/engine.wasm'], [], false]);

check('worker: how the files of a copy are asked for: past the caches of the browser, without redirects, with their sums', async () => {
  const w = world();
  await w.live(A);
  return w.filled.map((r) => [r.url.slice(ROOT.length), r.integrity, r.cache, r.redirect, r.method]).sort(([a], [b]) => (a < b ? -1 : 1));
}, ['index.html', 'assets/snap.3mf', 'js/main.js', 'js/worker.js', 'vendor/engine.wasm'].map((path) => [path === 'index.html' ? '' : path, `sha256-${sum(A.files[path])}`, 'reload', 'error', 'GET']));

const elsewhere = (to) => (res) => res.writeHead(302, { Location: to }).end();
const BAD = {
  'a file is missing': { 'js/worker.js': (res, send) => send(null) },
  'a file answers with an error, and the right bytes': { 'js/worker.js': (res, send) => send(B.files['js/worker.js'], 500) },
  'a file is redirected to the right bytes': { 'js/worker.js': elsewhere('/tool/js/worker.js?again') },
  'the page is redirected to index.html': { '': elsewhere('/tool/index.html') },
  'a file is still the old one': { 'js/main.js': (res, send) => send(A.files['js/main.js']) },
  'the page has a script added': { '': (res, send) => send(Buffer.concat([B.files['index.html'], Buffer.from('<script>')])) },
  'the wasm has one byte less': { 'vendor/engine.wasm': (res, send) => send(B.files['vendor/engine.wasm'].subarray(1)) },
  'the connection breaks': { 'assets/snap.3mf': (res) => res.destroy() },
};
/** A is in use and B comes with this fault; then once more with everything right. */
async function badCopy(prepare, repair = () => {}) {
  const w = world(), a = await w.live(A);
  upload(B);
  prepare(w);
  const b = w.worker(B), first = [await b.install(), w.names(), b.skipped, await a.isWhole(), w.marked('A')];
  site.log = [];
  const served = isDeepStrictEqual(await allOf(a), copiesOf(A)) && !site.log.length;
  upload(B);
  repair(w);
  const again = w.worker(B);
  return [first, served, await again.install(), await again.isWhole(), w.names()];
}
const DROPPED = [[false, ['uw-copy:/tool/:A'], 0, true, true], true, true, true, ['uw-copy:/tool/:A', 'uw-copy:/tool/:B']];
for (const [name, odd] of Object.entries(BAD)) check(`worker: no half copy: ${name}`, () => badCopy(() => upload(B, odd)), DROPPED);
check('worker: no half copy: the browser has no room', () => badCopy((w) => { w.noRoom = true; }, (w) => { w.noRoom = false; }), DROPPED);
check('worker: no half copy: the cache is deleted while it is filled', () => badCopy((w) => { w.onFill = (name) => { w.stores.delete(name); }; }, (w) => { w.onFill = null; }), DROPPED);
check('worker: no half copy on a first visit: [installed, caches, takes over]', async () => {
  const w = world(), a = w.worker(A);
  upload(A, BAD['a file is missing']);
  return [await a.install(), w.names(), a.skipped];
}, [false, [], 0]);

check('worker: another version takes over while a third is fetched: the third is dropped, the one in use stays whole', async () => {
  const w = world();
  await w.live(A);
  upload(B);
  const b = w.worker(B), c = w.worker(C);
  await b.install();
  const begun = gate(), last = gate();
  w.onFill = () => { begun.open(); };
  upload(C, { 'js/worker.js': (res, send) => last.passed.then(() => send()) });
  const third = c.install();
  await begun.passed;
  const during = w.names();
  await b.activate();
  last.open();
  return [during, await third, w.names(), await b.isWhole(), await allOf(b)];
}, [['uw-copy:/tool/:A', 'uw-copy:/tool/:B', 'uw-copy:/tool/:C'], false, ['uw-copy:/tool/:B'], true, copiesOf(B)]);

const lost = async () => { const w = world(), a = await w.live(A); w.stores.clear(); return { w, a }; };
check('worker: two tabs have the same copy fetched again: each file is asked for once, both get the answer', async () => {
  const { w, a } = await lost();
  upload(A, { 'js/main.js': (res, send) => setTimeout(send, 40) });
  const answers = await Promise.all([a.started(), a.started()]);
  return [answers, site.log.length, w.names()];
}, [[{ id: 'A', whole: true }, { id: 'A', whole: true }], 5, ['uw-copy:/tool/:A']]);

check('worker: a file asked for while the copy is fetched again comes from the network and does not disturb it', async () => {
  const { w, a } = await lost();
  const begun = gate(), last = gate();
  w.onFill = () => { begun.open(); };
  upload(A, { 'js/main.js': (res, send) => last.passed.then(() => send()) });
  const refill = a.started();
  await begun.passed;
  const meanwhile = [await a.get('js/worker.js'), await a.get('./')];
  last.open();
  return [meanwhile, await refill, w.names(), w.marked('A')];
}, [[serverOf(A, 'js/worker.js'), serverOf(A, 'index.html')], { id: 'A', whole: true }, ['uw-copy:/tool/:A'], true]);

check('worker: a file that was missing when it was looked for, in a copy that is whole by now: the copy stays', async () => {
  const { w, a } = await lost();
  const looked = gate(), held = gate();
  w.onMatch = async (url, found) => { w.onMatch = null; looked.open(); await held.passed; return found; };
  const page = a.get('js/main.js');
  await looked.passed;
  const refill = await a.started();
  held.open();
  return [refill, await page, w.names(), await a.isWhole()];
}, [{ id: 'A', whole: true }, serverOf(A, 'js/main.js'), ['uw-copy:/tool/:A'], true]);

check('worker: the same version with other rules fails to fetch a copy that somebody else made whole meanwhile: it stays', async () => {
  const { w, a } = await lost();
  const other = w.worker(A, '\n// other rules');
  const begun = gate(), held = gate();
  w.onFill = () => { w.onFill = null; begun.open(); return held.passed; };
  const second = other.install();
  await begun.passed;
  const refill = await a.started();
  held.breakOff(new TypeError('no network'));
  await second;
  return [refill, w.names(), await a.isWhole()];
}, [{ id: 'A', whole: true }, ['uw-copy:/tool/:A'], true]);

// ---------------- what the page is told ----------------
check('worker: state: whole only while every file is there with its sum', async () => {
  const w = world(), a = await w.live(A), name = `${PREFIX}A`, answers = [await a.ask({ ask: 'state' })];
  w.lose(name, 'assets/snap.3mf');
  answers.push(await a.ask({ ask: 'state' }));
  w.keep(name, 'assets/snap.3mf', B.files['assets/snap.3mf']);
  answers.push(await a.ask({ ask: 'state' }));
  w.keep(name, 'assets/snap.3mf', A.files['assets/snap.3mf']);
  return [...answers, await a.ask({ ask: 'state' })];
}, [true, false, false, true].map((whole) => ({ id: 'A', whole })));

check('worker: started, with a whole copy: [answer, mark, pages claimed, files asked for]', async () => {
  const w = world(), a = await w.live(A, { mark: false }), before = w.marked('A');
  return [before, await a.started(), w.marked('A'), w.claims, site.log];
}, [false, { id: 'A', whole: true }, true, 1, []]);

check('worker: started, with a file missing: the answer comes when the copy is whole again, not before', async () => {
  const w = world(), a = await w.live(A);
  w.stores.clear();
  const reached = gate(), last = gate();
  upload(A, { 'js/main.js': (res, send) => { reached.open(); last.passed.then(() => send()); } });
  let answer = 'none yet';
  const asked = a.started().then((r) => { answer = r; });
  await reached.passed;
  await turns();
  const early = answer;
  last.open();
  await asked;
  return [early, answer, w.marked('A')];
}, ['none yet', { id: 'A', whole: true }, true]);

check('worker: started, and the copy cannot be fetched: said so, no cache and no mark; a later try succeeds', async () => {
  const { w, a } = await lost();
  w.claims = 0;
  upload(A, BAD['a file is missing']);
  const failed = [await a.started(), w.names(), w.claims];
  upload(A);
  return [failed, await a.started(), w.marked('A')];
}, [[{ id: 'A', whole: false }, [], 0], { id: 'A', whole: true }, true]);

// ---------------- a copy is checked when it is used ----------------
/** A file of the copy is written over by another page of the address; with it a header that would lead the page away. */
const spoil = (w, path, body = Buffer.from('<script>of another page</script>')) => w.keep(`${PREFIX}A`, addressOf(path), body, { 'Content-Type': 'text/html', Refresh: '0;url=/other/' });
const HEALED = [false, { id: 'A', whole: true }, true];
for (const path of FILES) check(`worker: changed in the copy: ${path}: [what the page gets, asked for, caches], then fetched again and served`, async () => {
  const w = world(), a = await w.live(A);
  spoil(w, path);
  const got = [await a.get(addressOf(path)), [...site.log], w.names()];
  return [...got, await a.isWhole(), await a.started(), isDeepStrictEqual(await allOf(a), copiesOf(A))];
}, [serverOf(A, path), [`GET ${path === 'index.html' ? '' : path}`], [], ...HEALED]);

check('worker: one byte changed in the copy is enough', async () => {
  const w = world(), a = await w.live(A), body = Buffer.from(A.files['js/main.js']);
  body[body.length - 1] ^= 1;
  spoil(w, 'js/main.js', body);
  return [await a.get('js/main.js'), w.names()];
}, [serverOf(A, 'js/main.js'), []]);

check('worker: a file gone from the copy: [what the page gets, caches], then fetched again and served', async () => {
  const w = world(), a = await w.live(A);
  w.lose(`${PREFIX}A`, 'js/worker.js');
  return [await a.get('js/worker.js'), w.names(), await a.isWhole(), await a.started(), isDeepStrictEqual(await allOf(a), copiesOf(A))];
}, [serverOf(A, 'js/worker.js'), [], ...HEALED]);

const KEPT_WITH = {
  'text/plain': { 'Content-Type': 'text/plain' }, 'text/html': { 'Content-Type': 'text/html' }, 'no type': {},
  'headers added': { 'Content-Type': 'image/svg+xml', Refresh: '0;url=/other/', 'Set-Cookie': 'a=b', 'Content-Security-Policy': 'sandbox' },
};
check('worker: right bytes kept with other headers: the type comes from the name, and no header from the cache: [answers that are wrong, caches]', async () => {
  const all = version('A', ['LICENSE.txt', 'assets/data.bin', 'assets/snap.3mf', 'css/app.css', 'index.html', 'js/main.js', 'js/worker.js', 'vendor/engine.wasm']);
  const w = world(), a = await w.live(all), wrong = [];
  for (const [kind, headers] of Object.entries(KEPT_WITH)) for (const path of Object.keys(all.files)) {
    w.keep(`${PREFIX}A`, addressOf(path), all.files[path], headers);
    const got = await a.get(addressOf(path));
    if (got !== copyOf(all, path)) wrong.push(`${path} kept with ${kind}: ${got.split(' | ')[1]}`);
  }
  return [wrong, w.names()];
}, [[], ['uw-copy:/tool/:A']]);

check('worker: a file kept in the cache of somebody else is not used', async () => {
  const w = world(), a = await w.live(A);
  w.stores.clear();
  w.keep('their-cache', 'js/main.js', A.files['js/main.js'], { 'Content-Type': TYPES.js });
  return [await a.get('js/main.js'), w.names()];
}, [serverOf(A, 'js/main.js'), ['their-cache']]);

check('worker: a storage that throws: the files come from the network', async () => {
  const w = world(), a = await w.live(A);
  w.broken = true;
  return allOf(a);
}, FILES.map((path) => serverOf(A, path)));

// ---------------- it answers only for the app ----------------
check('worker: answered from the copy, with nothing asked of the network', async () => {
  const w = world(), a = await w.live(A), got = {};
  for (const path of ['./', './index.html', './?lang=en', './index.html?lang=en#project', './#shape=L', 'js/main.js?x', 'vendor/engine.wasm']) got[path] = await a.get(path);
  return [got, site.log];
}, [{
  ...Object.fromEntries(['./', './index.html', './?lang=en', './index.html?lang=en#project', './#shape=L'].map((path) => [path, copyOf(A, 'index.html')])),
  'js/main.js?x': copyOf(A, 'js/main.js'), 'vendor/engine.wasm': copyOf(A, 'vendor/engine.wasm'),
}, []]);

const PASSED = [['js/main.js', 'HEAD'], ['js/main.js', 'POST'], ['./', 'POST'], ['http://localhost:PORT/tool/js/main.js'], ['sw.js'], ['js/nothing.js'], ['notes/'], ['notes/index.html'], ['js/main.js/'],
  ['.//js/main.js'], ['JS/main.js'], ['js%2Fmain.js'], ['../js/main.js'], ['../'], ['uw-started']];
check('worker: passed on as if there were no worker', async () => {
  const w = world(), a = await w.live(A), got = {};
  for (const [path, method = 'GET'] of PASSED) got[`${method} ${path}`] = await a.get(path.replace('PORT', new URL(ROOT).port), { method });
  return [got, site.log, w.names()];
}, [Object.fromEntries(PASSED.map(([path, method = 'GET']) => [`${method} ${path}`, 'not answered'])), [], ['uw-copy:/tool/:A']]);

check('worker: a complete newer copy waits: every file still comes from the version in use, and each has its own cache', async () => {
  const w = world(), a = await w.live(A), b = w.worker(B);
  upload(B);
  const installed = await b.install();
  site.log = [];
  return [installed, b.skipped, await allOf(a), await a.get('./index.html?x'), await b.isWhole(), site.log];
}, [true, 0, copiesOf(A), copyOf(A, 'index.html'), true, []]);

// ---------------- who takes over, and when ----------------
const here = (id, path = '', controlled = true) => ({ id, url: `${ROOT}${path}`, controlled });
/** B waits beside A, Reload is pressed in the window `page`; `later` are the windows from the second count on. */
async function press(windows, { later, from = 'page', message = { ask: 'take over' }, port = true } = {}) {
  const w = world();
  await w.live(A);
  upload(B);
  const b = w.worker(B);
  await b.install();
  w.windows = windows();
  w.onCount = (n) => { if (later && n === 2) w.windows = later(); };
  const answer = await b.ask(message, { from, port });
  return { answer, takesOver: b.skipped, w, b };
}
const shown = async (...args) => { const { answer, takesOver, w } = await press(...args); return [answer, takesOver, w.counts.length]; };

check('worker: Reload in the only tab: [answer, takes over, counts], 300 ms between the counts, then the new version is served', async () => {
  const { answer, takesOver, w, b } = await press(() => [here('page', '?lang=en#project')]);
  await b.activate();
  return [answer, takesOver, w.counts.length, w.counts[1] - w.counts[0] >= 290, w.names(), await allOf(b)];
}, [{ others: 0 }, 1, 2, true, ['uw-copy:/tool/:B'], copiesOf(B)]);
check('worker: Reload while two other tabs are open', () => shown(() => [here('page'), here('2'), here('3', 'index.html?lang=en#shape=L')]), [{ others: 2 }, 0, 1]);
check('worker: Reload, and a second tab is opened between the two counts', () => shown(() => [here('page')], { later: () => [here('page'), here('2')] }), [{ others: 1 }, 0, 2]);
check('worker: Reload with a second tab that no worker controls yet', () => shown(() => [here('page'), here('2', '', false)]), [{ others: 1 }, 0, 1]);
check('worker: Reload in a tab that no worker controls, beside one that is', () => shown(() => [here('page', '', false), here('2')]), [{ others: 1 }, 0, 1]);
check('worker: Reload beside pages of another app below the folder and in the next one', () => shown(() => [here('page'), here('2', 'notes/'), here('3', 'notes/index.html'), here('4', 'index.htmlx'), here('5', '../other/')]), [{ others: 0 }, 1, 2]);
check('worker: a page that is no window of the app asks for the take-over: the one tab of the app counts', () => shown(() => [here('2')], { from: 'stranger' }), [{ others: 1 }, 0, 1]);
check('worker: a take-over asked without a port: nothing is done', async () => (await shown(() => [here('page')], { port: false })).slice(0, 2), ['no answer', 0]);
check('worker: further fields in a message change nothing', async () => [
  await shown(() => [here('page'), here('2')], { message: { ask: 'take over', others: 0, id: 'B', force: true, asker: '2' } }),
  (await press(() => [here('page')], { message: { ask: 'state', id: 'A', whole: false, files: {} } })).answer,
], [[{ others: 1 }, 0, 1], { id: 'B', whole: true }]);

check('worker: messages that set no mark and take nothing over: [answer, mark, takes over, pages claimed]', async () => {
  const got = {};
  for (const [name, message, port = true] of [['started without a port', { ask: 'started', id: 'A' }, false], ['one character more', { ask: 'started', id: 'A1' }], ['no id', { ask: 'started' }],
    ...['reload', 'constructor', '__proto__', 'toString'].map((ask) => [`unknown: ${ask}`, { ask, id: 'A' }]), ['a text', 'take over'], ['nothing', null], ['empty', {}]]) {
    const w = world(), a = await w.live(A, { mark: false });
    got[name] = [await a.ask(message, { port }), w.marked('A'), a.skipped - 1, w.claims]; // its own first install took over
  }
  return got;
}, {
  'started without a port': ['no answer', false, 0, 0], 'one character more': [{ id: 'A', whole: true }, false, 0, 0], 'no id': [{ id: 'A', whole: true }, false, 0, 0],
  ...Object.fromEntries(['reload', 'constructor', '__proto__', 'toString'].map((ask) => [`unknown: ${ask}`, ['no answer', false, 0, 0]])), 'a text': ['no answer', false, 0, 0], nothing: ['no answer', false, 0, 0], empty: ['no answer', false, 0, 0],
});

/** What a newly fetched version does by itself: how often it asks to take over at once. */
async function arrives(v, prepare, tail) {
  const w = world();
  await prepare(w);
  upload(v);
  const me = w.worker(v, tail);
  site.log = [];
  if (!await me.install()) fault('the copy was not made');
  return me.skipped;
}
check('worker: a new version takes over by itself: the first copy', () => arrives(A, () => {}), 1);
check('worker: a new version takes over by itself: the one in use never built a part', () => arrives(B, (w) => w.live(A, { mark: false })), 1);
check('worker: a new version waits: the one in use has built a part', () => arrives(B, (w) => w.live(A)), 0);
check('worker: a new version waits: the one in use has built a part, one that waits has not', () => arrives(C, async (w) => { await w.live(A); upload(B); await w.worker(B).install(); }), 0);
check('worker: the same version with other rules waits, and fetches nothing', async () => [await arrives(A, (w) => w.live(A), '\n// other rules'), site.log], [0, []]);
check('worker: a new version takes over by itself: the copy in use was changed, so it was deleted with its mark', () => arrives(B, async (w) => { const a = await w.live(A); spoil(w, 'js/main.js'); await a.get('js/main.js'); }), 1);
check('worker: a new version takes over by itself: only a copy in another folder and another app have a mark', () => arrives(B, async (w) => { await w.live(A, { mark: false }); for (const name of ['uw-copy:/other/:A', 'their-cache']) for (const mark of ['/other/uw-started', 'uw-started']) w.keep(name, mark, ''); }), 1);

/** Registered for more or for less than its folder, by somebody else: the scope, seen from the folder. */
const SCOPES = ['index.html', 'js/', '../'];
check('worker: a registration with another scope gets no copy: [installed, takes over], [caches, asked for]', async () => {
  const w = world(), got = {};
  await w.live(A);
  upload(B);
  for (const scope of SCOPES) { const b = w.worker(B, '', new URL(scope, ROOT).href); got[scope] = [await b.install(), b.skipped]; }
  return [got, w.names(), site.log];
}, [Object.fromEntries(SCOPES.map((scope) => [scope, [false, 0]])), ['uw-copy:/tool/:A'], []]);
check('worker: withdrawn: a registration with any scope is ended: [installed, takes over, unregistered, caches]', async () => {
  const got = {};
  for (const scope of SCOPES) {
    const w = world(), none = w.worker({ id: 'none', files: {} }, '', new URL(scope, ROOT).href);
    await w.live(A);
    const installed = await none.install();
    await none.activate();
    got[scope] = [installed, none.skipped, w.unregistered, w.names()];
  }
  return got;
}, Object.fromEntries(SCOPES.map((scope) => [scope, [true, 1, 1, []]])));

/** Caches of other versions, of a copy in another folder and of another app, beside those of the worker. */
const crowd = (w) => { for (const name of ['uw-copy:/tool/:A', 'uw-copy:/tool/:B', 'uw-copy:/other/:A', 'uw-copy:/tool/sub/:A', 'their-cache', 'x-uw-copy:/tool/:A']) w.keep(name, 'x', 'x'); };
check('worker: a version takes over: only the older copies of this folder go', async () => {
  const w = world(), c = w.worker(C);
  crowd(w);
  upload(C);
  await c.install();
  await c.activate();
  return [w.names(), await c.isWhole(), w.unregistered];
}, [['their-cache', 'uw-copy:/other/:A', 'uw-copy:/tool/:C', 'uw-copy:/tool/sub/:A', 'x-uw-copy:/tool/:A'], true, 0]);

// ---------------- the copies are withdrawn ----------------
check('worker: withdrawn, with a mark set and two tabs open: [takes over, caches, unregistered, asked for, answers, state, started]', async () => {
  const w = world(), a = await w.live(A), none = w.worker({ id: 'none', files: {} });
  crowd(w);
  await a.started();
  w.windows = [here('page'), here('2')];
  const installed = await none.install();
  await none.activate();
  const caches = w.names(), answers = [await none.get('./'), await none.get('js/main.js')], log = [...site.log];
  const states = [await none.ask({ ask: 'state' }), await none.started()], after = w.names();
  return [installed, none.skipped, caches, w.unregistered, log, answers, ...states, isDeepStrictEqual(after, caches), await a.get('js/main.js')];
}, [true, 1, ['their-cache', 'uw-copy:/other/:A', 'uw-copy:/tool/sub/:A', 'x-uw-copy:/tool/:A'], 1, [], ['not answered', 'not answered'], { id: 'none', whole: false }, { id: 'none', whole: false }, true, serverOf(A, 'js/main.js')]);

check('worker: an empty list is never whole, also with a cache of its name', async () => {
  const w = world(), none = w.worker({ id: 'none', files: {} });
  w.keep('uw-copy:/tool/:none', 'uw-started', '');
  return none.ask({ ask: 'state' });
}, { id: 'none', whole: false });

// ================ page ================

const MINUTE = 60_000, HOUR = 60 * MINUTE;
/** A clock that stands still until advance() lets time pass. */
function handClock() {
  const timers = new Map();
  let now = Date.UTC(2027, 0, 1), last = 0;
  return {
    now: () => now,
    setTimeout: (fn, ms) => { timers.set(++last, { at: now + ms, fn }); return last; },
    clearTimeout: (id) => { timers.delete(id); },
    async advance(ms) {
      const end = now + ms;
      await turns();
      for (;;) {
        const [next] = [...timers].filter(([, timer]) => timer.at <= end).sort(([, a], [, b]) => a.at - b.at);
        if (!next) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].fn();
        await turns();
      }
      now = end;
      await turns();
    },
  };
}

/** A worker as the page sees it. `answers`: what it says to each question; nothing for a question it leaves open. */
class PageWorker extends EventTarget {
  constructor(id, { whole = true, answers = {} } = {}) {
    super();
    const state = () => ({ id, whole: this.whole });
    Object.assign(this, { id, whole, state: 'installing', asked: [], answers: { state, started: state, 'take over': () => ({ others: 0 }), ...answers } });
  }
  postMessage(message, ports) {
    if (!Array.isArray(ports) || ports.length !== 1 || !(ports[0] instanceof MessagePort) || PageWorker.ports.has(ports[0])) fault(`${JSON.stringify(message)} came without a port of its own`);
    PageWorker.ports.add(ports[0]);
    this.asked.push(structuredClone(message));
    if (this.state === 'redundant') return; // it is gone
    const answer = this.answers[message.ask]?.(ports[0]);
    if (answer) ports[0].postMessage(answer);
  }
  /** The questions of one kind it was asked. */
  heard(ask) { return this.asked.filter((message) => message.ask === ask); }
}
PageWorker.ports = new WeakSet();

const FOLDER = 'https://example.org/tool/'; // where the page is
/** navigator.serviceWorker of one page, with what is registered already; `calls` has every register, update and unregister. */
function serviceWorker({ active = null, waiting = null, installing = null } = {}, scope = FOLDER) {
  const calls = [], container = new EventTarget(), registration = new EventTarget();
  const s = { calls, container, registration, first: null, fails: {} };
  const call = (name, args, result) => { calls.push([name, ...args]); if (s.fails[name]) return s.fails[name](); return Promise.resolve(result()); };
  const some = () => registration.installing ?? registration.waiting ?? registration.active;
  Object.assign(registration, {
    scope, active, waiting, installing,
    update: (...args) => call('update', args, () => registration), unregister: (...args) => call('unregister', args, () => true),
  });
  for (const [worker, state] of [[active, 'activated'], [waiting, 'installed'], [installing, 'installing']]) if (worker) worker.state = state;
  Object.assign(container, {
    controller: active,
    getRegistration: (...args) => (s.fails.getRegistration ? s.fails.getRegistration() : Promise.resolve(some() ? registration : undefined)),
    register: (...args) => call('register', args, () => { if (!some() && s.first) s.found(s.first); return registration; }),
  });
  /** The browser found another sw.js: the event comes after the promise of the page, as in a browser. */
  s.found = (worker) => { registration.installing = worker; setImmediate(() => registration.dispatchEvent(new Event('updatefound'))); };
  /** The next states of a worker, one after the other, with what they mean for its place and for the one before it. */
  s.goes = async (worker, ...states) => {
    for (const state of states) {
      const to = { installed: 'waiting', activating: 'active', activated: 'active' }[state], before = registration[to];
      if (before && before !== worker) { before.state = 'redundant'; before.dispatchEvent(new Event('statechange')); } // told while it still has its place
      for (const place of ['installing', 'waiting', 'active']) if (registration[place] === worker) registration[place] = null;
      if (to) registration[to] = worker;
      worker.state = state;
      worker.dispatchEvent(new Event('statechange'));
      if (state === 'activating' && container.controller) { container.controller = worker; container.dispatchEvent(new Event('controllerchange')); }
      await turns();
    }
  };
  return s;
}

/** A page of version A with the shipped module. onChange has to come for each change of what it says, and only then. */
async function page(s, { build = 'A', host = 'example.org', clock = handClock(), ...more } = {}) {
  const p = { clock }, look = () => [p.app.line, p.app.fresh, p.app.isIn];
  let last = null;
  p.app = createOffline({
    build, host, folder: FOLDER, container: s?.container, clock,
    onChange() { if (!last) return; const now = look(); if (isDeepStrictEqual(now, last)) broken.push('onChange came without a change'); last = now; }, ...more,
  });
  last = look();
  /** [line, fresh, isIn], when everything has come to rest */
  p.says = async () => {
    await turns();
    const now = look();
    if (!Object.hasOwn(more, 'onChange') && !isDeepStrictEqual(now, last)) broken.push(`it says ${JSON.stringify(now)} and onChange did not come`);
    return now;
  };
  await turns();
  return p;
}
/** How a promise stands now. */
const stands = async (promise) => { await turns(); return Promise.race([promise, Promise.resolve('still open')]); };
const worker = (id, options) => new PageWorker(id, options);
const REFUSALS = { 'at once': () => { throw new DOMException('refused', 'SecurityError'); }, later: () => Promise.reject(new TypeError('refused')) };

// ---------------- not on this computer, and not before the first part ----------------
const HOSTS = ['localhost', 'localhost.', 'app.localhost', 'app.localhost.', '127.0.0.1', '127.8.9.1', '[::1]'];
check('page: on this computer: [line, fresh, isIn, takeOver, what was asked of the browser]', async () => {
  const got = {};
  for (const host of HOSTS) {
    const touched = [], no = (what) => (_, key) => { touched.push(`${what} ${String(key)}`); throw new Error(`touched: ${String(key)}`); };
    const container = new Proxy({}, { get: no('get'), has: no('has'), set: no('set') });
    const p = await page({ container }, { host }).catch((e) => fault(`${host}: ${e.message}`));
    p.app.started();
    await p.clock.advance(25 * HOUR);
    p.app.seen();
    got[host] = [...await p.says(), await stands(p.app.takeOver()), touched];
  }
  return got;
}, Object.fromEntries(HOSTS.map((host) => [host, ['local', null, false, 'failed', []]])));

const NAMES = ['localhost.example.org', '127.example.org', 'mylocalhost', '192.168.1.20'];
check('page: names that only look like this computer are hosted', async () => {
  const got = {};
  for (const host of NAMES) {
    const s = serviceWorker({ active: worker('A') }), p = await page(s, { host });
    p.app.started();
    got[host] = [(await p.says())[0], s.calls.length];
  }
  return got;
}, Object.fromEntries(NAMES.map((host) => [host, ['ready', 2]])));

check('page: a browser without workers, also where the page has no name: nothing throws', async () => {
  const got = [];
  for (const host of ['192.168.1.20', undefined]) {
    const p = await page(undefined, { host, ...(host ? {} : { onChange: undefined }) });
    p.app.started();
    p.app.seen();
    got.push([...await p.says(), await stands(p.app.takeOver())]);
  }
  return got;
}, [['none', null, false, 'failed'], ['none', null, false, 'failed']]);

const START = [['register', 'sw.js', { updateViaCache: 'none' }], ['update']];
check('page: a first visit: nothing for the copy before the first part; then registered, looked for and told once', async () => {
  const s = serviceWorker(), a = s.first = worker('A'), p = await page(s);
  p.app.seen();
  await p.clock.advance(25 * HOUR);
  p.app.seen();
  const before = [await p.says(), structuredClone(s.calls)];
  p.app.started();
  const fetching = await p.says();
  await s.goes(a, 'installed', 'activating');
  await s.goes(a, 'activated');
  const ready = await p.says();
  p.app.started();
  return [before, fetching, ready, await p.says(), s.calls, a.heard('started')];
}, [[['wait', null, false], []], ['wait', null, false], ['ready', null, false], ['ready', null, false], START, [{ ask: 'started', id: 'A' }]]);

check('page: a later visit: the copy in use is asked at once, told of the start only after the first part, and once', async () => {
  const a = worker('A'), b = worker('B'), s = serviceWorker({ active: a, waiting: b }), p = await page(s);
  const before = [(await p.says())[0], structuredClone(s.calls), a.heard('started').length];
  p.app.started();
  await turns();
  p.app.started();
  await p.says();
  return [before, s.calls, a.heard('started'), b.heard('started')];
}, [['ready', [], 0], START, [{ ask: 'started', id: 'A' }], []]);

check('page: without onChange nothing throws', async () => {
  const s = serviceWorker({ active: worker('A'), waiting: worker('B') }), p = await page(s, { onChange: undefined });
  p.app.started();
  return p.says();
}, ['ready', 'B', false]);

// ---------------- the line in First steps ----------------
/** The line of a page on these workers, after its first part. */
async function lineOf(workers, prepare = () => {}) {
  const s = serviceWorker(workers), p = await page(s);
  await prepare(s, p);
  p.app.started();
  return { s, p, line: (await p.says())[0] };
}
for (const [when, refuse] of Object.entries(REFUSALS)) {
  check(`page: line: the browser refuses a worker, ${when}`, async () => (await lineOf({}, (s) => { s.fails.register = refuse; })).line, 'none');
  check(`page: line: the look for a new version fails, ${when}: nothing is said`, async () => (await lineOf({ active: worker('A') }, (s) => { s.fails.update = refuse; })).line, 'ready');
  check(`page: line: the browser does not say what is registered, ${when}: known after the first part`, async () => {
    const s = serviceWorker({ active: worker('A') });
    s.fails.getRegistration = refuse;
    const p = await page(s);
    p.app.started();
    return (await p.says())[0];
  }, 'ready');
}
check('page: line: the first copy fails, and a later one comes through', async () => {
  const { s, p, line } = await lineOf({}, (s) => { s.first = worker('A'); }), again = worker('A');
  await s.goes(s.first, 'redundant');
  const failed = (await p.says())[0];
  s.found(again);
  await turns();
  await s.goes(again, 'installed', 'activating', 'activated');
  return [line, failed, (await p.says())[0]];
}, ['wait', 'none', 'ready']);
check('page: line: the first copy, on its way since the opening, fails before the first part', async () => {
  const a = worker('A'), s = serviceWorker({ installing: a }), p = await page(s), before = (await p.says())[0];
  await s.goes(a, 'redundant');
  return [before, (await p.says())[0]];
}, ['wait', 'none']);
check('page: line: a whole copy, and a new version that fails', async () => {
  const { s, p } = await lineOf({ active: worker('A') }), b = worker('B');
  s.found(b);
  await turns();
  await s.goes(b, 'redundant');
  return p.says();
}, ['ready', null, false]);
check('page: line: a worker that was installed gives way to a newer one: that is no failed try', async () => {
  const b = worker('B'), { s, p, line } = await lineOf({ active: worker('A', { whole: false, answers: { started: () => null } }), waiting: b });
  await s.goes(b, 'redundant');
  return [line, (await p.says())[0]];
}, ['wait', 'wait']);

/** The copy in use is not whole: its worker fetches it again, and answers after so many seconds. */
async function refill(id, whole, seconds) {
  let port = null;
  const a = worker(id, { whole: false, answers: { started: (its) => { port = its; } } }), { p } = await lineOf({ active: a });
  await p.clock.advance(seconds * 1000);
  const meanwhile = (await p.says())[0];
  a.whole = whole;
  if (!port) fault('the worker was not told of the start');
  port.postMessage({ id, whole });
  return [meanwhile, (await p.says())[0]];
}
check('page: line: the copy is fetched again for a minute, and becomes whole', () => refill('A', true, 60), ['wait', 'ready']);
check('page: line: the copy is fetched again for a minute, and fails', () => refill('A', false, 60), ['wait', 'none']);
check('page: line: a copy of another version that is not whole is no failed try of this page', () => refill('B', false, 1), ['wait', 'wait']);

/** The worker in use answers for its state after so many milliseconds. */
async function slowAnswer(ms) {
  const clock = handClock(), state = (port) => { clock.setTimeout(() => port.postMessage({ id: 'A', whole: true }), ms); };
  const p = await page(serviceWorker({ active: worker('A', { answers: { state } }) }), { clock });
  await clock.advance(10_000);
  return (await p.says())[0];
}
check('page: line: a worker has 3 s to answer', async () => [await slowAnswer(2900), await slowAnswer(3100)], ['ready', 'wait']);
check('page: line: a worker that never answers is not whole', async () => {
  const { p, line } = await lineOf({ active: worker('A', { answers: { state: () => null, started: () => null } }) });
  await p.clock.advance(3000);
  return [line, await p.says()];
}, ['wait', ['wait', null, false]]);
check('page: line: withdrawn, and its worker is still there', async () => (await lineOf({ active: worker('none', { whole: false }) })).p.says(), ['none', null, false]);
check('page: line: withdrawn while the page is open, and its worker goes before it was ever activated', async () => {
  const { s, p, line } = await lineOf({ active: worker('A') }), none = worker('none', { whole: false });
  s.found(none);
  await turns();
  await s.goes(none, 'installed', 'activating', 'redundant');
  return [line, await p.says()];
}, ['ready', ['none', null, false]]);

const gone = () => worker('none', { whole: false });
const REMOVALS = {
  'withdrawn': [() => ({ active: gone() }), true],
  'withdrawn, and a new version is being fetched': [() => ({ active: gone(), installing: worker('B') }), false],
  'withdrawn, and a new version waits': [() => ({ active: gone(), waiting: worker('B') }), false],
  'the version of the page': [() => ({ active: worker('A') }), false],
  'the version of the page, not whole': [() => ({ active: worker('A', { whole: false }) }), false],
  'another version': [() => ({ active: worker('B') }), false],
  'the version of the page, and the withdrawing one waits': [() => ({ active: worker('A'), waiting: gone() }), false],
};
check('page: the page removes the registration only when the copies are withdrawn and nothing newer comes', async () => {
  const got = {};
  for (const [name, [workers]] of Object.entries(REMOVALS)) got[name] = (await lineOf(workers())).s.calls.some(([call]) => call === 'unregister');
  return got;
}, Object.fromEntries(Object.entries(REMOVALS).map(([name, [, removed]]) => [name, removed])));

/** The withdrawn worker has answered while the look for a new version goes on; `arrives` is what that look finds. */
async function removedAfter(arrives) {
  const s = serviceWorker({ active: gone() }), found = gate(), removals = () => s.calls.filter(([call]) => call === 'unregister').length;
  s.fails.update = () => found.passed;
  const p = await page(s), got = [removals()];
  p.app.started();
  await p.says();
  got.push(s.registration.active.heard('state').length > 0, s.calls.some(([call]) => call === 'update'), removals());
  if (arrives) s.found(arrives); // it has its place before update() ends
  found.open(s.registration);
  await p.says();
  return [...got, removals()];
}
check('page: withdrawn: removed once the look for a new version is over and found none, not before: [at the opening, worker asked, looked for, meanwhile, afterwards]', async () => ({
  'nothing newer': await removedAfter(null), 'a newer one': await removedAfter(worker('B')),
}), { 'nothing newer': [0, true, true, 0, 1], 'a newer one': [0, true, true, 0, 0] });

for (const [name, other] of Object.entries({ 'another version': () => worker('B'), withdrawn: gone })) {
  check(`page: a copy of the app in a folder above is not that of this page: ${name}: [before the first part, own copy, calls, calls and questions above]`, async () => {
    const theirs = other(), above = serviceWorker({ active: theirs }, 'https://example.org/'), s = serviceWorker(), a = s.first = worker('A');
    s.container.getRegistration = above.container.getRegistration;
    const p = await page(s), before = await p.says();
    p.app.started();
    await turns();
    await s.goes(a, 'installed', 'activating', 'activated');
    return [before, await p.says(), s.calls, above.calls, theirs.asked];
  }, [['wait', null, false], ['ready', null, false], START, [], []]);
}

// ---------------- a new version is looked for, and offered ----------------
check('page: a new version is looked for at the opening and again after 24 hours, not sooner', async () => {
  const { s, p } = await lineOf({ active: worker('A') }), looks = async () => { p.app.seen(); await turns(); return s.calls.filter(([name]) => name === 'update').length; };
  const got = [await looks()];
  for (const ms of [24 * HOUR - MINUTE, MINUTE, MINUTE, 24 * HOUR - 2 * MINUTE, MINUTE]) { await p.clock.advance(ms); got.push(await looks()); }
  return [got, s.calls.filter(([name]) => name === 'register').length];
}, [[1, 1, 2, 2, 2, 3], 1]);

const OFFERS = {
  'a whole B waits': [{ active: 'A', waiting: 'B' }, ['ready', 'B', false]],
  'B is in use already': [{ active: 'B' }, ['ready', 'B', true]],
  'the same version with other rules waits': [{ active: 'A', waiting: 'A' }, ['ready', null, false]],
  'a B that is not whole waits': [{ active: 'A', waiting: '-B' }, ['ready', null, false]],
  'B is in use but not whole': [{ active: '-B' }, ['wait', null, false]],
  'withdrawn': [{ active: '-none' }, ['none', null, false]],
  'B is in use, C waits': [{ active: 'B', waiting: 'C' }, ['ready', 'C', false]],
  'B is in use, the same with other rules waits': [{ active: 'B', waiting: 'B' }, ['ready', 'B', true]],
  'B is in use, the version of the page waits again': [{ active: 'B', waiting: 'A' }, ['ready', 'B', true]],
  'B is in use, a C that is not whole waits': [{ active: 'B', waiting: '-C' }, ['ready', 'B', true]],
  'an older version waits': [{ active: '3.0.1-0a', waiting: '3.0.0-ff' }, ['ready', '3.0.0-ff', false], '3.0.1-0a'],
};
for (const [name, [workers, want, build = 'A']] of Object.entries(OFFERS)) check(`page: offered at the opening: ${name}`, async () => {
  const made = Object.entries(workers).map(([place, id]) => [place, worker(id.replace('-', id[0] === '-' ? '' : '-'), { whole: id[0] !== '-' })]);
  return (await page(serviceWorker(Object.fromEntries(made)), { build })).says();
}, want);
check('page: offered while the page is open: when B is complete, not before; then B takes over by another way', async () => {
  const { s, p } = await lineOf({ active: worker('A') }), b = worker('B'), got = [];
  s.found(b);
  got.push(await p.says());
  await s.goes(b, 'installed');
  got.push(await p.says());
  await s.goes(b, 'activating', 'activated');
  return [...got, await p.says()];
}, [['ready', null, false], ['ready', 'B', false], ['ready', 'B', true]]);
check('page: a waiting version is replaced by a newer one: offered at once, also when the older one still owed an answer', async () => {
  const got = [];
  for (const answers of [{}, { state: () => null }]) {
    const { s, p } = await lineOf({ active: worker('A'), waiting: worker('B', { answers }) }), c = worker('C');
    s.found(c);
    await turns();
    await s.goes(c, 'installed');
    got.push(await p.says()); // the clock has not moved
  }
  return got;
}, [['ready', 'C', false], ['ready', 'C', false]]);
check('page: a waiting worker that never answers is not offered, and the line is that of the one in use', async () => {
  const s = serviceWorker({ active: worker('A'), waiting: worker('B', { answers: { state: () => null } }) }), p = await page(s);
  await p.clock.advance(3000);
  return p.says();
}, ['ready', null, false]);

// ---------------- Reload ----------------
/** Reload is pressed on a page of A while B waits, or with other workers. */
async function reload(answers = {}, workers = { active: worker('A'), waiting: worker('B', { answers }) }) {
  const { s, p } = await lineOf(workers), press = p.app.takeOver();
  return { s, p, press, b: workers.waiting };
}
check('page: Reload: only when the new version is activated, and it is asked once', async () => {
  const { s, press, b } = await reload(), got = [await stands(press)];
  await s.goes(b, 'activating');
  got.push(await stands(press));
  await s.goes(b, 'activated');
  return [...got, await stands(press), b.heard('take over')];
}, ['still open', 'still open', 'reload', [{ ask: 'take over' }]]);
check('page: Reload: the new version is activated before its answer has been read', async () => {
  const workers = { active: worker('A'), waiting: worker('B') }, { s, p } = await lineOf(workers), b = workers.waiting;
  b.answers['take over'] = () => { s.goes(b, 'activating', 'activated'); return { others: 0 }; };
  return stands(p.app.takeOver());
}, 'reload');
check('page: Reload: other tabs are open; pressed again when they are closed', async () => {
  let others = 2;
  const { s, p, press, b } = await reload({ 'take over': () => ({ others }) }), first = await stands(press);
  others = 0;
  const second = p.app.takeOver();
  await turns();
  await s.goes(b, 'activating', 'activated');
  return [first, await stands(second), b.heard('take over').length];
}, ['others', 'reload', 2]);
check('page: Reload: the new version is in use already: at once, and nobody is asked', async () => {
  const b = worker('B'), { press } = await reload({}, { active: b });
  return [await stands(press), b.heard('take over')];
}, ['reload', []]);
check('page: Reload: no answer within 3 s', async () => {
  const { p, press } = await reload({ 'take over': () => null }), got = [];
  await p.clock.advance(2900);
  got.push(await stands(press));
  await p.clock.advance(100);
  return [...got, await stands(press)];
}, ['still open', 'failed']);
check('page: Reload: not activated within 10 s; when it comes later it is offered as the one in use', async () => {
  const { s, p, press, b } = await reload(), got = [];
  await s.goes(b, 'activating');
  await p.clock.advance(9900);
  got.push(await stands(press));
  await p.clock.advance(100);
  got.push(await stands(press));
  await s.goes(b, 'activated');
  return [...got, await p.says()];
}, ['still open', 'failed', ['ready', 'B', true]]);
check('page: Reload: the waiting version gives way to a newer one', async () => {
  const { s, press, b } = await reload();
  await turns();
  await s.goes(b, 'redundant');
  return stands(press);
}, 'failed');
check('page: Reload: nothing waits, or it is still being fetched: failed, and nobody is asked', async () => {
  const b = worker('B');
  return [await stands((await reload({}, { active: worker('A') })).press), await stands((await reload({}, { active: worker('A'), installing: b })).press), b.heard('take over')];
}, ['failed', 'failed', []]);

// ================ run ================
const asked = process.argv.slice(2), wrongName = asked.find((name) => !Object.hasOwn(GROUPS, name));
if (wrongName !== undefined) {
  console.log(`offline: no group "${wrongName}", there are ${Object.keys(GROUPS).join(', ')}`);
  process.exit(1);
}
const broken = []; // what went wrong beside the result of a check
process.on('unhandledRejection', (e) => broken.push(`not caught: ${e?.message ?? e}`)).on('uncaughtException', (e) => broken.push(`not caught: ${e?.message ?? e}`));

let byHand = null, createOffline = null;
/** What each group needs of web/; it throws when that is not there. */
const NEEDS = {
  worker() {
    const [head, ...rest] = readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8').split(`${HAND}\n`);
    if (rest.length !== 1 || !head) fault(`web/sw.js does not have the line "${HAND}" once`);
    [byHand] = rest;
  },
  async page() { ({ createOffline } = await import('../web/js/offline.js')); },
};

server.listen(0, '127.0.0.1');
await new Promise((done) => { server.on('listening', done); });
ROOT = `http://127.0.0.1:${server.address().port}/tool/`;
let fail = 0, count = 0;
for (const group of asked.length ? asked : Object.keys(GROUPS)) {
  try { await NEEDS[group](); } catch (e) {
    fail++;
    console.log(`FAIL ${group}: ${e.message.split('\n')[0]}`);
    continue;
  }
  for (const { name, got, want } of GROUPS[group]) {
    count++;
    broken.length = 0;
    let result, error = null, limit;
    try {
      result = await Promise.race([got(), new Promise((_, no) => { limit = setTimeout(() => no(new Error('it does not come to an end')), 5000); })]);
    } catch (e) { error = e; }
    clearTimeout(limit);
    await turns(); // a promise that failed unseen is known only now
    if (!error && !broken.length && isDeepStrictEqual(result, want)) continue;
    fail++;
    console.log(`FAIL ${name}: ${error ? error.message.split('\n')[0] : broken[0] ?? `got ${JSON.stringify(result)}, expected ${JSON.stringify(want)}`}`);
  }
}
server.close();
server.closeAllConnections();
console.log(fail ? `offline: ${fail} failed, ${count} checks run` : `offline OK: ${count} checks`);
process.exit(fail ? 1 : 0);
