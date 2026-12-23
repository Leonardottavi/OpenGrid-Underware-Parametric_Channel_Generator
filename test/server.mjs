// Checks of server.js, run as its user runs it: a child process started with --no-open.
//   - it serves the files of the web folder beside it and nothing outside it, also through a link;
//   - it reads PORT strictly, and its search for a free port ends at 65535;
//   - it tells a running copy of the app from another page that mentions it;
//   - it answers on 127.0.0.1 only.
// Containment is tried on a copy of server.js with its own small web folder, never on the project.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

let fail = 0, cases = 0;
const check = (name, got, want) => {
  cases++;
  if (got !== want) { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); }
};

const project = fileURLToPath(new URL('..', import.meta.url));
const work = join(project, '.cypress', 'work');
const dir = mkdtempSync(join(existsSync(work) ? work : join(project, 'test'), 'server-'));
const children = [], occupants = [];

// Prints the port server.js asks for, instead of taking it: a wrong PORT must not bind the real 5178
const NO_BIND = `data:text/javascript,${encodeURIComponent(`
  import net from 'node:net';
  import { writeSync } from 'node:fs';
  net.Server.prototype.listen = (o) => { writeSync(1, 'listens on ' + (o?.port ?? o)); process.exit(0); };`)}`;

/**
 * Start a server.js; `ended` gives its exit code (null when stopped), `url` the port it prints.
 * It is stopped after 20 s, address printed or not, so waiting for `ended` always finishes; `serving` lifts the limit.
 */
function launch(folder, PORT, nodeArgs = []) {
  const env = { ...process.env, PORT };
  if (PORT === undefined) delete env.PORT;
  const child = spawn(process.execPath, [...nodeArgs, join(folder, 'server.js'), '--no-open'], { env, windowsHide: true });
  const run = { out: '', child, limit: setTimeout(() => child.kill(), 20000) }; // 5 s is too short on one busy core
  run.ended = new Promise((done) => child.on('close', (code) => { clearTimeout(run.limit); done(code); }));
  run.url = new Promise((done) => {
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => {
      run.out += d;
      const m = /http:\/\/localhost:(\d+)\//.exec(run.out);
      if (m) done(Number(m[1]));
    });
    run.ended.then(() => done(null));
  });
  children.push(run);
  return run;
}

/** The port of a server.js that has to stay up: no time limit once it prints its address. Stop it before waiting for `ended`. */
async function serving(run) {
  const port = await run.url;
  clearTimeout(run.limit);
  return port;
}

/** GET with the path sent as written: fetch would normalise it. */
const get = (port, path) => new Promise((done) => {
  const req = http.get({ host: '127.0.0.1', port, path, agent: false, timeout: 3000 }, (res) => {
    let body = '';
    res.setEncoding('utf8').on('data', (d) => { body += d; }).on('end', () => done({ status: res.statusCode, type: res.headers['content-type'], body }));
  });
  req.on('timeout', () => req.destroy(new Error('no answer'))).on('error', (e) => done({ status: e.message, body: '' }));
});

const freePort = () => new Promise((done) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
});

/** Another program on a port (0: any free one), answering every request with this page. */
const occupy = (page, port = 0) => new Promise((done, failed) => {
  const s = http.createServer((req, res) => res.end(page));
  s.on('error', failed).listen(port, '127.0.0.1', () => { occupants.push(s); done(s.address().port); });
});

/** A folder link; a junction on Windows, which needs no special right. */
function link(target, path) {
  try { symlinkSync(target, path, 'junction'); return true; } catch (e) { console.log(`SKIP link cases: ${e.message}`); return false; }
}

const SECRET = 'outside the web folder';
const page = readFileSync(join(project, 'web', 'index.html'), 'utf8'); // the real one: server.js must recognise it

async function containment() {
  const web = join(dir, 'web'), other = join(dir, 'web-other');
  for (const d of [join(web, 'sub'), other]) mkdirSync(d, { recursive: true });
  copyFileSync(join(project, 'server.js'), join(dir, 'server.js'));
  writeFileSync(join(web, 'index.html'), page);
  writeFileSync(join(web, 'app.js'), 'script');
  writeFileSync(join(web, 'sub', 'a b.css'), 'style');
  writeFileSync(join(web, '..notes.txt'), 'notes');
  for (const f of [join(other, 'index.html'), join(other, 'secret.txt'), join(dir, 'secret.txt')]) writeFileSync(f, SECRET);
  const linked = link(other, join(web, 'out'));

  const run = launch(dir, String(await freePort()));
  const port = await serving(run);
  if (!port) throw new Error(`server.js did not start: ${run.out}`);

  // inside: as before, with the type
  for (const [path, type, body] of [
    ['/', 'text/html; charset=utf-8', page],
    ['/app.js?v=2', 'text/javascript; charset=utf-8', 'script'],
    ['/sub/a%20b.css', 'text/css; charset=utf-8', 'style'],
    ['/..notes.txt', 'application/octet-stream', 'notes'], // the name starts with two dots, the file is inside
  ]) {
    const r = await get(port, path);
    check(`inside ${path}`, `${r.status} ${r.type} ${r.body === body ? 'its content' : 'other content'}`, `200 ${type} its content`);
  }

  // outside: refused, whatever the status
  for (const path of [
    '/..%2fweb-other/secret.txt', // sibling folder whose name starts with "web"
    '/sub/..%2f..%2fweb-other/secret.txt',
    '/..%5cweb-other%5csecret.txt',
    '//x/..%2fweb-other/secret.txt', // the address may name a host
    'http://x/..%2fweb-other/secret.txt',
    '/..%2fsecret.txt',
    '/..%5csecret.txt',
    '/..\\secret.txt',
    '/../secret.txt',
    '/%2e%2e%2fsecret.txt',
    '/%252e%252e%252fsecret.txt', // decoded once only
    ...(linked ? ['/out/secret.txt', '/out/'] : []), // the second one through the added index.html
  ]) {
    const r = await get(port, path);
    check(`outside ${path}`, r.body.includes(SECRET) ? 'served' : [400, 403, 404].includes(r.status) ? 'refused' : r.status, 'refused');
  }

  // nothing to serve: an answer, and the server stays up
  check('missing file', (await get(port, '/missing.js')).status, 404);
  for (const path of ['/%', '/%E0%A4', '/%00', '//[']) {
    const { status } = await get(port, path);
    check(`malformed ${path}`, status === 400 || status === 404 ? '400 or 404' : status, '400 or 404');
  }
  check('still up after these requests', (await get(port, '/')).status, 200);

  // web itself reached through a link (moved folder, mapped drive): its files are still inside
  if (linked) {
    const moved = join(dir, 'moved');
    mkdirSync(moved);
    copyFileSync(join(project, 'server.js'), join(moved, 'server.js'));
    link(web, join(moved, 'web'));
    const movedPort = await serving(launch(moved, String(await freePort())));
    check('web folder that is a link', (await get(movedPort, '/app.js')).body, 'script');
    // the address leaves the folder, the real file does not: refused before the disk is asked
    check('address outside, file inside', (await get(movedPort, '/..%2f..%2fweb/app.js')).status, 404);
  }
  return port;
}

/** 127.0.0.2 answers when the server listens on every IPv4 address, ::1 when it listens on IPv6. */
const loopbackOnly = (port) => Promise.all(['127.0.0.2', '::1'].map(async (host) => {
  const open = await new Promise((done) => {
    const s = net.connect({ host, port, timeout: 1000 });
    for (const [event, r] of [['connect', true], ['error', false], ['timeout', false]]) s.on(event, () => { s.destroy(); done(r); });
  });
  check(`connection to ${host}`, open ? 'accepted' : 'refused', 'refused');
}));

const portValues = () => Promise.all([
  [undefined, 5178], ['', 5178], ['  ', 5178],
  ['8080', 8080], ['8080 ', 8080], [' 8080', 8080], ['1', 1], ['65535', 65535],
  ...['0', '65536', '-1', '+8080', '8080.0', '1e4', '0x1F90', 'abc', '8080x', 'x8080', '80 80', '8080\nx', '٨٠٨٠'].map((v) => [v, null]),
].map(async ([PORT, want]) => {
  const run = launch(project, PORT, ['--import', NO_BIND]);
  const code = await run.ended;
  // clear: about the port, in "Italian / English" like every message of server.js, and not a stack trace
  const clear = /port/i.test(run.out) && /\S \/ \S/.test(run.out) && !/^\s+at /m.test(run.out);
  check(`PORT ${JSON.stringify(PORT)}`, code === 1 && clear ? 'message, exit 1' : code === 0 ? run.out : `exit ${code}: ${run.out.trim()}`, want ? `listens on ${want}` : 'message, exit 1');
}));

async function lastPort() {
  await occupy('another program', 65535).catch(() => {}); // taken already: as good
  const run = launch(project, '65535');
  const code = await run.ended;
  check('no free port up to 65535', `exit ${code}${run.out.includes('65536') ? ', tried 65536' : ''}${/^\s+at /m.test(run.out) ? ', stack trace' : ''}`, 'exit 1');
}

async function runningCopy(port) {
  const reused = async (name, p) => {
    const run = launch(dir, String(p));
    const url = await run.url;
    if (url !== p) run.child.kill(); // it started a second server
    check(name, `${await run.ended} ${url === p ? 'same port' : 'other port'}`, '0 same port');
  };
  await reused('running copy', port);
  // another version: only the title is sure to be the same
  await reused('running copy of another version', await occupy(/<title>.*<\/title>/.exec(page)[0]));

  const foreign = await occupy('<title>My Underware notes</title><p>Printed with Underware Parametrico.</p>');
  const own = await serving(launch(dir, String(foreign)));
  check('page that only mentions the app', own > foreign && (await get(own, '/')).body === page ? 'next port' : `port ${own - foreign} after it`, 'next port');
}

try {
  const port = await containment();
  await Promise.all([loopbackOnly(port), portValues(), lastPort(), runningCopy(port)]);
} catch (e) {
  fail++;
  console.log(`FAIL the script stopped: ${e.stack}`);
} finally {
  for (const s of occupants) { s.close(); s.closeAllConnections(); }
  for (const { child } of children) child.kill();
  await Promise.all(children.map((r) => r.ended));
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); // removes links, not their targets
}

console.log(fail ? `\n${fail} server checks failed` : `All ${cases} server checks OK`);
process.exit(fail ? 1 : 0);
