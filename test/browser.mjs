// A real browser without a window, for checks that need one, and a server for the pages it opens. No package is
// needed: Node's own WebSocket speaks to the browser. It takes Edge or Chrome from the places where they are
// installed, or the program named in the variable TEST_BROWSER; with none of them openBrowser() throws.
//
//   import { serve, openBrowser } from './browser.mjs';
//   const site = await serve(), b = await openBrowser(site);
//   try {
//     const tab = await b.tab('?lang=en');                       // the address is relative to site.url
//     await tab.until(`document.getElementById('stats').textContent`); // the first part is built
//     await tab.click('#dl3mf');
//     const { name, bytes } = await b.download();
//   } finally { await b.quit(); await site.close(); }
//
// Whatever does not come within its limit throws and says what was waited for: nothing here waits for a fixed time.
// Each run has its own ports and its own folder, so several can run side by side. The folder goes with the browser,
// also when the script fails or is ended from outside.
//
// `node test/browser.mjs --check` tries all this. It ends with 0, with 1 for a failure, with 3 when no browser is found.
// It is not part of `npm test`, because a PC may have no such browser.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { Socket } from 'node:net';
import { basename, extname, join, parse, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url), project = fileURLToPath(new URL('..', import.meta.url));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Ask `fn` again and again until it gives something true, which is returned. What it throws counts as "not yet". */
export async function until(fn, what, limit = 30000) {
  const end = Date.now() + limit;
  let last;
  do {
    try {
      last = null;
      const got = await fn(Math.max(end - Date.now(), 1));
      if (got) return got;
    } catch (e) {
      if (e.ended) throw e;
      last = e;
    }
    await sleep(40);
  } while (Date.now() < end);
  throw new Error(`not within ${limit} ms: ${what}${last ? ` (${last.message})` : ''}`);
}

// ---------------------------------------------------------------------------------------------------- the server

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.3mf': 'model/3mf', '.stl': 'model/stl',
};

/**
 * Serve a folder, or several: serve({ '/tool/': 'web', '/other/': 'some/folder' }). `url` is the address of the first
 * one under the name app.test, which only the browser opened with this site knows; `local` is the same at localhost.
 * All of these can be changed while it runs:
 *   folders  another folder for a path
 *   cache    the Cache-Control of every file
 *   down     true: no request is answered and open connections are cut, as without a network
 *   rules    by path without the query, '*' for all others: { delay: ms }, { cut: bytes sent before the connection
 *            breaks, 0 for none }, { status, headers, body } instead of the file; they can be combined
 *   log      the addresses asked for, in order, with their query; not those asked while it is down
 */
export async function serve(folders = join(project, 'web'), { cache = 'max-age=600' } = {}) {
  let down = false;
  const site = {
    folders: typeof folders === 'string' ? { '/': folders } : { ...folders }, cache, rules: {}, log: [],
    get down() { return down; },
    set down(on) { down = on; if (on) server.closeAllConnections(); },
    close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }),
  };
  for (const [at, dir] of Object.entries(site.folders)) {
    if (!/^\/(.*\/)?$/.test(at)) throw new Error(`a path to serve begins and ends with /: ${at}`);
    if (!existsSync(dir)) throw new Error(`no such folder: ${resolve(dir)}`);
  }

  async function read(path) {
    const at = Object.keys(site.folders).filter((k) => path.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    if (!at) return null;
    const root = resolve(site.folders[at]), file = resolve(root, `.${sep}${path.slice(at.length)}`);
    return file.startsWith(root + sep) ? readFile(file).catch(() => null) : null;
  }

  const server = http.createServer(async (req, res) => {
    if (down) { req.socket.destroy(); return; }
    site.log.push(req.url);
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const rule = site.rules[path] ?? site.rules['*'] ?? {};
      if (path.endsWith('/')) path += 'index.html';
      if (rule.delay) await sleep(rule.delay);
      if (res.destroyed) return;
      const own = rule.status ?? rule.headers ?? rule.body;
      const data = own === undefined ? await read(path) : Buffer.from(rule.body ?? '');
      const head = { 'Content-Type': types[extname(path).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': site.cache, ...rule.headers };
      if (rule.cut !== undefined) {
        if (!rule.cut || !data) { req.socket.destroy(); return; }
        res.writeHead(rule.status ?? 200, { ...head, 'Content-Length': data.length });
        res.write(data.subarray(0, rule.cut), () => req.socket.destroy());
        return;
      }
      if (!data) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(rule.status ?? 200, head).end(data);
    } catch (e) {
      if (!res.headersSent) res.writeHead(400);
      res.end(e.message);
    }
  });
  await new Promise((done, failed) => { server.once('error', failed); server.listen(0, '127.0.0.1', done); });
  server.unref(); // a script that fails before it can close the server ends all the same
  const { port } = server.address(), first = Object.keys(site.folders)[0];
  return Object.assign(site, { port, url: `http://app.test:${port}${first}`, local: `http://localhost:${port}${first}` });
}

// --------------------------------------------------------------------------------------------------- the browser

/** The browser to use: TEST_BROWSER, else the first one installed, Edge before Chrome. Never one version by its number. */
export function findBrowser() {
  const named = process.env.TEST_BROWSER, none = (text) => Object.assign(new Error(text), { noBrowser: true });
  if (named) {
    if (existsSync(named)) return named;
    throw none(`TEST_BROWSER names no file: ${named}`);
  }
  const places = [];
  if (process.platform === 'win32') {
    const roots = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'].map((k) => process.env[k]).filter(Boolean);
    places.push(...roots.map((r) => join(r, 'Microsoft/Edge/Application/msedge.exe')));
    for (const core of roots.map((r) => join(r, 'Microsoft/EdgeCore')).filter(existsSync)) { // here one folder for each version
      const newest = readdirSync(core).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
      places.push(...newest.map((v) => join(core, v, 'msedge.exe')));
    }
    places.push(...roots.map((r) => join(r, 'Google/Chrome/Application/chrome.exe')));
  } else if (process.platform === 'darwin') {
    places.push(...['Microsoft Edge', 'Google Chrome', 'Chromium'].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`));
  } else {
    const names = ['microsoft-edge', 'google-chrome', 'chromium', 'chromium-browser'];
    places.push(...names.flatMap((n) => (process.env.PATH ?? '').split(':').filter(Boolean).map((d) => join(d, n))));
  }
  const found = places.find((p) => existsSync(p));
  if (!found) throw none('no Edge or Chrome found on this computer: install one, or name its program in the variable TEST_BROWSER');
  return found;
}

const FLAGS = ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--no-proxy-server',
  '--disable-extensions', '--disable-sync', '--disable-component-update', '--disable-background-networking', '--window-size=1280,800'];

// The keeper: a process between script and browser. It makes the folder, starts the browser in it, and when the line
// to the script closes, which happens however the script ends, it ends this browser and deletes this folder. So it needs
// no process number and no path from outside that could mean something else. It is started by a process that ends at
// once, because on Windows whoever stops a script with all its children would otherwise stop the keeper too. The line is
// number 3, because Node closes the input of a process it started as soon as that one ends.
async function keeper(exe, flags) {
  let open = true, code;
  new Socket({ fd: 3 }).on('error', () => {}).on('close', () => { open = false; }).resume();
  process.stdout.on('error', () => {}); // the script may be gone already
  const work = join(project, 'node_modules'); // not in Git, so a folder left behind is not seen as work
  const dir = mkdtempSync(join(existsSync(work) ? work : join(project, 'test'), 'browser-')), profile = join(dir, 'profile');
  const child = spawn(exe, [...flags, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  child.on('error', (e) => { code = e.message; }).on('exit', (c, signal) => { code = `ended with ${c ?? signal}`; });
  const told = { dir };
  try {
    told.address = await until(() => {
      if (code !== undefined || !open) throw Object.assign(new Error(`the browser did not start: ${code ?? 'given up'}`), { ended: true });
      const [port, path] = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n');
      return path && `ws://127.0.0.1:${port}${path}`;
    }, 'the browser starts', 60000);
  } catch (e) { told.error = e.message; }
  console.log(JSON.stringify(told));
  while (open) await sleep(40);
  if (code === undefined) child.kill('SIGKILL');
  while (code === undefined) await sleep(40);
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } // its helpers hold files for a moment
  catch (e) { console.error(`browser: could not delete ${dir}: ${e.message}`); }
}

const MODS = { Alt: 1, Ctrl: 2, Meta: 4, Shift: 8 };
const CODES = { Backspace: 8, Tab: 9, Enter: 13, Escape: 27, ' ': 32, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46 };
// The keys of a US keyboard with two signs: plain, with Shift, name, number. A sign's own code is not its key's number: that of '.' is Delete
const SIGNS = [...'0)1!2@3#4$5%6^7&8*9('.matchAll(/(.)(.)/g)].map(([, a, b]) => [a, b, `Digit${a}`, a.charCodeAt(0)]).concat([
  [';', ':', 'Semicolon', 186], ['=', '+', 'Equal', 187], [',', '<', 'Comma', 188], ['-', '_', 'Minus', 189], ['.', '>', 'Period', 190],
  ['/', '?', 'Slash', 191], ['`', '~', 'Backquote', 192], ['[', '{', 'BracketLeft', 219], ['\\', '|', 'Backslash', 220],
  [']', '}', 'BracketRight', 221], ["'", '"', 'Quote', 222]]);

/** What the browser is told about a key such as 'a', '.', 'Enter', 'Shift+Tab' or 'Ctrl+z'. */
function keyOf(name) {
  let modifiers = 0, key = name;
  for (let m; (m = /^(Alt|Ctrl|Meta|Shift)\+(.+)$/s.exec(key)); key = m[2]) modifiers |= MODS[m[1]];
  if (key === 'Space') key = ' ';
  let code = key === ' ' ? 'Space' : key, number = CODES[key];
  if (/^F([1-9]|1[0-2])$/.test(key)) number = 111 + Number(key.slice(1));
  else if (/^[a-z]$/i.test(key)) {
    if (/[A-Z]/.test(key)) modifiers |= MODS.Shift;
    if (modifiers & MODS.Shift) key = key.toUpperCase();
    code = `Key${key.toUpperCase()}`; number = key.toUpperCase().charCodeAt(0);
  } else if (number === undefined) {
    const sign = SIGNS.find((s) => s[0] === key || s[1] === key);
    if (sign) {
      if (sign[1] === key) modifiers |= MODS.Shift;
      if (modifiers & MODS.Shift) key = sign[1];
      [, , code, number] = sign;
    } else if ([...key].length === 1) { code = ''; number = 0; } // é, €: only the sign itself
    else throw new Error(`unknown key: ${name}`);
  }
  const plain = !(modifiers & ~MODS.Shift);
  const text = !plain ? undefined : key === 'Enter' ? '\r' : [...key].length === 1 ? key : undefined;
  return { key, code, windowsVirtualKeyCode: number, modifiers, text };
}

/**
 * Open a browser with a new profile. With a site its address counts as secure, as https would: workers and copies for
 * use without a network are allowed. Options: `secure: false` for a plain http address, `flags` for the browser (no
 * WebGL: ['--disable-gpu', '--disable-software-rasterizer']), `downloads` for a folder that stays; without it they go
 * with the profile. `dir` is the folder of this run: what a script puts there is deleted with it.
 */
export async function openBrowser(site = null, { secure = true, flags = [], downloads } = {}) {
  if (typeof WebSocket === 'undefined') throw new Error('the browser driver needs Node 22 or later');
  const origin = site && new URL(site.url).origin;
  const all = [...FLAGS, '--host-resolver-rules=MAP app.test 127.0.0.1', ...(origin && secure ? [`--unsafely-treat-insecure-origin-as-secure=${origin}`] : []), ...flags];
  const keep = spawn(process.execPath, [self, '--keeper-start', findBrowser(), ...all], { detached: true, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit', 'pipe'] });
  const line = keep.stdio[3].on('error', () => {});
  const gone = new Promise((done) => { keep.on('close', done).on('error', done); }); // closes when the keeper itself has ended
  const told = await new Promise((done) => {
    let out = '';
    keep.stdout.on('data', (d) => { out += d; if (out.includes('\n')) done(JSON.parse(out)); });
    gone.then(() => done({ error: 'the browser could not be started' }));
  });
  const leave = async () => { line.end(); await gone; };
  if (told.error) { await leave(); throw new Error(told.error); }

  try {
    const ws = new WebSocket(told.address), waiting = new Map(), tabs = new Map(), files = [];
    let count = 0, taken = 0, ended = false;
    const over = () => Object.assign(new Error('the browser has ended'), { ended: true });
    await new Promise((done, failed) => { ws.onopen = done; ws.onerror = () => failed(new Error('the browser does not answer')); });
    ws.onclose = () => { ended = true; for (const w of waiting.values()) w.failed(over()); waiting.clear(); };

    const raw = (method, params = {}, sessionId = undefined, limit = 30000) => new Promise((done, failed) => {
      if (ended) { failed(over()); return; }
      const id = ++count;
      const timer = setTimeout(() => { waiting.delete(id); failed(new Error(`no answer within ${limit} ms: ${method}`)); }, limit);
      waiting.set(id, { done: (v) => { clearTimeout(timer); done(v); }, failed: (e) => { clearTimeout(timer); failed(e); }, method });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) {
        const w = waiting.get(m.id);
        waiting.delete(m.id);
        if (m.error) w?.failed(new Error(`${w.method}: ${m.error.message}`)); else w?.done(m.result);
      } else if (m.method === 'Browser.downloadWillBegin') files.push({ guid: m.params.guid, name: m.params.suggestedFilename, state: 'inProgress' });
      else if (m.method === 'Browser.downloadProgress') Object.assign(files.find((f) => f.guid === m.params.guid) ?? {}, { state: m.params.state });
      else tabs.get(m.sessionId)?.(m.method, m.params);
    };

    const folder = resolve(downloads ?? join(told.dir, 'downloads'));
    mkdirSync(folder, { recursive: true });
    await raw('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: folder, eventsEnabled: true });

    return {
      dir: told.dir,
      /**
       * The next file the page has saved, each one once, in the order they began: { name, path, bytes }. `name` is the
       * one the page gave; in the folder a second file of that name gets a number. Until it is asked for here a file
       * lies there under a name of the browser, which would otherwise write the second over the first.
       */
      async download(limit = 60000) {
        const f = await until(() => files[taken]?.state !== 'inProgress' && files[taken], 'a download', limit);
        taken++;
        if (f.state !== 'completed') throw new Error(`the download was not finished: ${f.name}`);
        const { name, ext } = parse(f.name);
        let path = join(folder, f.name);
        for (let n = 1; existsSync(path); n++) path = join(folder, `${name} (${n})${ext}`);
        renameSync(join(folder, f.guid), path);
        return { name: f.name, path, bytes: new Uint8Array(readFileSync(path)) };
      },
      tab: (url = '') => openTab(raw, tabs, site, url),
      /** End the browser and delete its folder; a script calls it in `finally`. */
      async quit() {
        await leave();
        ws.close();
      },
    };
  } catch (e) { await leave(); throw e; }
}

async function openTab(raw, tabs, site, first) {
  const { targetId } = await raw('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params, limit) => raw(method, params, sessionId, limit);
  const log = [], errors = [];
  let loaded; // the page in the tab: the id of its loading
  tabs.set(sessionId, (method, p) => {
    if (method === 'Page.frameNavigated' && !p.frame.parentId) loaded = p.frame.loaderId;
    if (method === 'Runtime.consoleAPICalled') log.push(`${p.type}: ${p.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (method === 'Log.entryAdded') log.push(`${p.entry.level}: ${p.entry.text} ${p.entry.url ?? ''}`);
    if (method === 'Runtime.exceptionThrown') {
      const text = p.exceptionDetails.exception?.description ?? p.exceptionDetails.text;
      errors.push(text); log.push(`exception: ${text}`);
    }
    if (method === 'Page.javascriptDialogOpening') { // an open question would stop the page and every check of it; a text that is asked for is the one offered
      log.push(`question answered with yes: ${p.type} ${p.message}`);
      send('Page.handleJavaScriptDialog', { accept: true, promptText: p.defaultPrompt }).catch(() => {});
    }
  });
  for (const part of ['Runtime', 'Page', 'Log', 'DOM']) await send(`${part}.enable`);

  const tab = {
    /** What the page wrote to its console, and the exceptions nobody caught. Those inside a worker are not among them. */
    log, errors,
    /** Any command of the DevTools protocol, for what has no name here. */
    send,
    /** Open an address, relative to that of the site. It returns when the page is there, not when it is ready: `until` does. */
    async go(url = '', limit = 30000) {
      const to = site ? new URL(url, site.url).href : url;
      const { errorText, loaderId } = await send('Page.navigate', { url: to }, limit);
      if (errorText) throw new Error(`${to} did not open: ${errorText}`);
      if (loaderId) await until(() => loaded === loaderId, `${to} takes the place of the page before`, limit); // none: only the # changed
    },
    /** Reload, on request past the HTTP cache. Returns when the new page has taken the place of the old one. */
    async reload({ hard = false } = {}, limit = 30000) {
      const before = loaded;
      await send('Page.reload', { ignoreCache: hard });
      await until(() => loaded !== before, 'the page is loaded again', limit);
    },
    async close() {
      await raw('Target.closeTarget', { targetId });
      tabs.delete(sessionId);
    },
    /** Bring the tab to the front. One behind another draws nothing and may not take keys. */
    front: () => send('Page.bringToFront'),

    /** The value of an expression in the page, or of a function called there with `args`; promises are awaited. */
    async run(code, args = [], limit = 30000) {
      const expression = typeof code === 'function' ? `(${code})(${args.map((a) => JSON.stringify(a) ?? 'undefined').join()})` : code;
      const { result, exceptionDetails: bad } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, limit);
      if (bad) throw new Error(`in the page: ${bad.exception?.description ?? bad.exception?.value ?? bad.text}`);
      return result.value;
    },
    /** Wait until an expression, or a function called with `args`, gives something true in the page, and return it. */
    until: (code, limit = 30000, args = []) => until((left) => tab.run(code, args, left), String(code), limit)
      .catch((e) => { throw errors.length ? Object.assign(new Error(`${e.message}\nexceptions of the page: ${errors.join('\n')}`), { ended: e.ended }) : e; }),

    /** The middle of an element, brought into view. Throws when something else lies there, which would get the click. */
    async point(selector) {
      const { x, y, miss } = await tab.run((s) => {
        const el = document.querySelector(s);
        if (!el) return { miss: 'is not in the page' };
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        if (!r.width || !r.height) return { miss: 'is not shown' };
        const hit = document.elementFromPoint(x, y);
        if (el.contains(hit) || hit?.closest('label')?.control === el) return { x, y };
        return { miss: hit ? `lies under ${hit.cloneNode().outerHTML}` : 'is outside the window' };
      }, [selector]);
      if (miss) throw new Error(`${selector} ${miss}`);
      return { x, y };
    },
    async click(selector, times = 1) {
      const at = await tab.point(selector);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
      for (let clickCount = 1; clickCount <= times; clickCount++) {
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', buttons: 0, clickCount });
      }
    },
    /** Touch an element with a finger; first give the tab a size with `touch: true`. */
    async tap(selector) {
      const at = await tab.point(selector);
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
    /** Press a key: 'a', '.', 'Enter', 'Shift+Tab', 'Ctrl+z'. `held` is how often it repeats before it is let go. */
    async key(name, { held = 0 } = {}) {
      const k = keyOf(name);
      for (let i = 0; i <= held; i++) await send('Input.dispatchKeyEvent', { type: k.text ? 'keyDown' : 'rawKeyDown', ...k, autoRepeat: i > 0 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...k, text: undefined });
    },
    /** Type a text into whatever has the focus, sign by sign. */
    async type(text) {
      for (const sign of String(text)) await tab.key(sign === '\n' ? 'Enter' : sign);
    },
    /** Replace what a field holds, as a person does: click, select all, type. The page hears `change` only at Enter or Tab. */
    async fill(selector, text) {
      await tab.click(selector);
      await tab.key('Ctrl+a');
      if (String(text) === '') await tab.key('Delete');
      await tab.type(text);
    },
    /** Choose files in a file field, without its window. */
    async choose(selector, ...paths) {
      const { result } = await send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(selector)})` });
      if (!result.objectId) throw new Error(`${selector} is not in the page`);
      await send('DOM.setFileInputFiles', { files: paths.map((p) => resolve(p)), objectId: result.objectId });
    },

    /** The size of the window; with `touch` it is that of a phone, used with a finger. */
    async size(width, height, { touch = false, scale = 1 } = {}) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: touch });
      await send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
    },
    /** What the system asks for: media({ 'prefers-color-scheme': 'light', 'prefers-reduced-motion': 'reduce' }). */
    media: (wishes) => send('Emulation.setEmulatedMedia', { features: Object.entries(wishes).map(([name, value]) => ({ name, value })) }),
    /** Save a picture of the window as PNG. */
    async shot(path) {
      await tab.front();
      writeFileSync(path, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    },
  };
  if (site || first) await tab.go(first);
  return tab;
}

// ------------------------------------------------------------------------------------------------- its own check

const PAGE = `<!doctype html><title>check</title><meta name="viewport" content="width=device-width"><link rel="icon" href="data:,"><style>body{margin:0;height:3000px}</style>
<input id="n" type="number" step="0.1" value="7"><button id="b">0</button><button id="save">save</button><input id="f" type="file">
<script>
  const keys = [], b = document.getElementById('b');
  document.getElementById('n').addEventListener('keydown', (e) => keys.push(e.key + ' ' + e.code));
  b.onclick = (e) => { b.textContent = Number(b.textContent) + 1; b.dataset.by = e.pointerType; };
  document.getElementById('save').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['saved'])); a.download = 'one.txt'; a.click();
  };
  navigator.serviceWorker?.register('worker.js').then(() => navigator.serviceWorker.ready).then((r) => { window.works = r.active.scriptURL; });
</script>`;

async function selfCheck() {
  let fail = 0, checks = 0;
  const check = (name, got, want = true) => {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); }
  };
  const failure = (promise) => promise.then(() => 'no failure', (e) => e.message);
  const site = await serve(), b = await openBrowser(site);
  try {
    const page = join(b.dir, 'page'), other = join(b.dir, 'other');
    for (const [dir, text] of [[page, PAGE], [other, '<title>other</title>']]) { mkdirSync(dir); writeFileSync(join(dir, 'index.html'), text); }
    writeFileSync(join(page, 'worker.js'), 'self.onfetch = () => {};');
    site.folders['/'] = page;

    const tab = await b.tab();
    check('the worker starts', await tab.until('window.works'), `${site.url}worker.js`);
    check('secure context', await tab.run('isSecureContext'));
    check('log of the server', site.log, ['/', '/worker.js']);
    check('a function with arguments', await tab.run((x, y) => x + y, [2, 3]), 5);

    await tab.fill('#n', '-12.5');
    check('typed into a number field', await tab.run(`document.getElementById('n').value`), '-12.5');
    check('the keys as pressed', await tab.run('keys.slice(-5)'), ['- Minus', '1 Digit1', '2 Digit2', '. Period', '5 Digit5']);
    await tab.key('ArrowUp', { held: 1 });
    check('a held key repeats', await tab.run(`document.getElementById('n').value`), '-12.3');
    await tab.key('Tab');
    await tab.key('Enter');
    check('Tab moves on, Enter presses', await tab.run('[document.activeElement.id, b.textContent]'), ['b', '1']);
    await tab.click('#b', 2);
    check('two clicks', await tab.run('[b.textContent, b.dataset.by]'), ['3', 'mouse']);
    await tab.size(375, 667, { touch: true });
    await tab.tap('#b');
    check('a finger', await tab.until(`b.dataset.by === 'touch' && [innerWidth, matchMedia('(any-pointer: coarse)').matches, b.textContent]`), [375, true, '4']);
    await tab.size(1280, 800);
    check('the mouse again', await tab.run(`[innerWidth, matchMedia('(any-pointer: coarse)').matches]`), [1280, false]);
    for (const theme of ['light', 'dark']) {
      await tab.media({ 'prefers-color-scheme': theme });
      check(theme, await tab.run((t) => matchMedia(`(prefers-color-scheme: ${t})`).matches, [theme]));
    }
    await tab.run(`document.body.insertAdjacentHTML('beforeend', '<div id="lid" style="position:fixed;inset:0"></div>')`);
    check('a covered button is not clicked', await failure(tab.click('#b')), '#b lies under <div id="lid" style="position:fixed;inset:0"></div>');
    await tab.run(`document.getElementById('lid').remove()`);

    for (const name of ['one.txt', 'one (1).txt']) {
      await tab.click('#save');
      const f = await b.download();
      check(`download ${name}`, [f.name, basename(f.path), new TextDecoder().decode(f.bytes)], ['one.txt', name, 'saved']);
    }
    check('questions are answered with yes, and with the text that is offered', await tab.run(`[confirm('sure?'), prompt('name?', 'Desk "1"'), prompt('name?')]`), [true, 'Desk "1"', '']);
    await tab.choose('#f', join(page, 'worker.js'));
    check('a chosen file', await tab.run(`document.getElementById('f').files[0].name`), 'worker.js');

    check('a limit ends the wait', /^not within 200 ms: window\.never/.test(await failure(tab.until('window.never', 200))));
    await tab.run(`setTimeout(() => { throw new Error('on purpose'); })`);
    await until(() => tab.errors.length, 'the exception');
    check('an exception of the page', tab.errors[0].split('\n')[0], 'Error: on purpose');

    const get = (path) => tab.run((p) => fetch(p, { cache: 'no-store' }).then((r) => r.text().then((t) => `${r.status} ${t}`), () => 'failed').catch(() => 'cut'), [path]);
    site.rules = { '/own': { status: 503, body: 'own' }, '/worker.js': { cut: 4 }, '/late': { delay: 300, body: 'late' } };
    check('another answer', await get('/own'), '503 own');
    check('an answer cut off', await get('/worker.js'), 'cut');
    const t = Date.now();
    check('an answer that is late', [await get('/late'), Date.now() - t >= 290], ['200 late', true]);
    check('a missing file', await get('/none'), '404 Not found');
    check('nothing outside the folder', await get('/..%2Fother%2Findex.html'), '404 Not found');
    site.rules = {};
    site.down = true;
    check('no network', [await get('/'), /did not open/.test(await failure(tab.go('?x')))], ['failed', true]);
    site.down = false;
    site.folders['/'] = other;
    await tab.go('?y');
    await tab.reload({ hard: true });
    check('another folder', await tab.until('document.title'), 'other');
    check('localhost', await tab.go(site.local).then(() => tab.run('location.hostname')), 'localhost');
    await tab.close();
  } finally { await b.quit(); await site.close(); }
  check('nothing is left', existsSync(b.dir), false);

  // a script that is ended from outside cannot tidy up any more
  const code = `const { openBrowser } = await import(${JSON.stringify(import.meta.url)}); console.log((await openBrowser()).dir); setInterval(() => {}, 1000);`;
  const script = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  const dir = await new Promise((done) => { script.stdout.on('data', (d) => done(String(d).trim())); script.on('exit', () => done('')); });
  check('the other script has a browser', dir !== '' && existsSync(dir));
  script.kill('SIGKILL');
  check('nothing is left of a script that was ended', await failure(until(() => !existsSync(dir), 'its folder goes')), 'no failure');

  console.log(fail ? `browser: ${fail} of ${checks} checks failed` : `browser OK: ${checks} checks`);
  return fail ? 1 : 0;
}

// only as the entry script, never for the script that imports this file
const real = realpathSync.native;
if (process.argv[1] && existsSync(process.argv[1]) && real(process.argv[1]) === real(self)) {
  const [what, exe, ...flags] = process.argv.slice(2);
  if (what === '--keeper-start') spawn(process.execPath, [self, '--keeper', exe, ...flags], { detached: true, stdio: ['ignore', 'inherit', 'inherit', 3], windowsHide: true }).unref();
  else if (what === '--keeper') await keeper(exe, flags);
  else if (what === '--check') {
    try { process.exitCode = await selfCheck(); }
    catch (e) { console.error(e.noBrowser ? `browser: ${e.message}` : e); process.exitCode = e.noBrowser ? 3 : 1; }
  } else { console.error('usage: node test/browser.mjs --check'); process.exitCode = 2; }
}
