// Tiny static server for the desktop version: `node server.js` (or "Avvia Underware.bat").
// Serves ./web on http://localhost:5178 and opens the default browser.
import http from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), 'web');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.3mf': 'model/3mf', '.stl': 'model/stl',
};

const setting = process.env.PORT?.trim() || '5178';
const port = /^[0-9]+$/.test(setting) ? Number(setting) : 0;
if (port < 1 || port > 65535) {
  console.error('PORT non valida: serve un numero intero da 1 a 65535 / invalid PORT: it must be a whole number from 1 to 65535');
  process.exit(1);
}

function checkInside(folder, file) {
  const rel = relative(folder, file);
  if (isAbsolute(rel) || rel.split(sep)[0] === '..') throw new Error('Outside the web folder');
}

// The real path of a file of the web folder, links resolved. Anything outside throws, like a missing file.
// The address is checked before the disk is asked, so that not even the response time tells whether an
// outside file exists; the real path is checked again, because a link in the folder may lead out of it.
async function resolveInside(path) {
  const asked = join(root, path);
  checkInside(root, asked);
  const file = await realpath(asked);
  checkInside(await realpath(root), file);
  return file;
}

const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = await resolveInside(p);
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(404).end('Not found');
  }
});

const openBrowser = (url) => {
  if (process.argv.includes('--no-open')) return;
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd);
};

// Is Underware Parametrico already running on this port? (e.g. a second double-click)
// Recognised by the title in web/index.html, the same in every version.
async function isUnderware(p) {
  try {
    const r = await fetch(`http://127.0.0.1:${p}/`, { signal: AbortSignal.timeout(1500) });
    return (await r.text()).includes('<title>Underware Parametrico</title>');
  } catch { return false; }
}

let tries = 0;
async function start(p) {
  server.once('error', async (err) => {
    if (err.code !== 'EADDRINUSE') {
      console.error(`Errore / error: ${err.message}`);
      process.exit(1);
    }
    if (await isUnderware(p)) {
      const url = `http://localhost:${p}/`;
      console.log(`Underware Parametrico è già avviato / is already running: ${url}`);
      openBrowser(url);
      process.exit(0);
    }
    if (++tries > 20 || p === 65535) {
      console.error(`Nessuna porta libera tra ${port} e ${p} / no free port.`);
      process.exit(1);
    }
    console.log(`Porta ${p} occupata, provo la ${p + 1} / port ${p} in use, trying ${p + 1}`);
    start(p + 1);
  });
  server.listen(p, '127.0.0.1');
}
server.on('listening', () => {
  const url = `http://localhost:${server.address().port}/`;
  console.log(`Underware Parametrico: ${url}  (Ctrl+C per chiudere / to stop)`);
  openBrowser(url);
});
start(port);
