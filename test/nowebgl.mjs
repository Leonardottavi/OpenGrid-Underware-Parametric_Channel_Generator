// The page in a browser that cannot show 3D: it still configures, builds and saves a part. The real web/js/viewer.js
// runs, with a three whose renderer throws at once, as without WebGL, or after its canvas was added to the page.
// web/js/main.js loads once in a process, so the second case is this file again, with the argument "late".
import { execFile } from 'node:child_process';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { DEFAULTS, clampParams, describe } from '../web/geometry.js';
import { CATEGORIES, PRESETS, SHAPES } from '../web/js/parts.js';
import { openPage } from './dom.mjs';

const late = process.argv[2] === 'late';
const otherCase = late ? null : new Promise((done) => {
  execFile(process.execPath, [fileURLToPath(import.meta.url), 'late'], (error, stdout, stderr) => { done({ error, text: stdout + stderr }); });
});

let fail = 0, cases = 0;
/** Run one check: an exception is a failure of that check, not of the script. */
const check = async (name, got, want) => {
  cases++;
  const r = await (async () => got())().catch((e) => `${e.name}: ${e.message}`);
  if (!isDeepStrictEqual(r, want)) { fail++; console.log(`FAIL ${late ? 'late failure, ' : ''}${name}: got ${JSON.stringify(r)}, expected ${JSON.stringify(want)}`); }
};

// everything of three but the renderer; the canvas has what the camera controls ask for, so only the planted error is thrown
const REASON = 'no 3D here';
const real = new URL('../web/vendor/three.module.min.js', import.meta.url).href;
const renderer = late
  ? `domElement = Object.assign(document.createElement('canvas'), { getRootNode: () => document }); shadowMap = {};
     setPixelRatio() {} setClearColor() { throw new Error('${REASON}'); }`
  : `constructor() { throw new Error('${REASON}'); }`;
const three = `data:text/javascript,${encodeURIComponent(`export * from '${real}'; export class WebGLRenderer { ${renderer} }`)}`;
registerHooks({ resolve: (name, context, next) => next(name === 'three' ? three : name, context) });

// the worker is a list of jobs answered by hand, and time stands still until advance() lets it pass
const jobs = [];
globalThis.Worker = class {
  terminate() {}
  postMessage({ id, params }) { jobs.push({ params, reply: (data) => this.onmessage({ data: { id, ...data } }) }); }
};
const tick = () => new Promise((done) => { setImmediate(done); });
const takeJob = async () => { await tick(); return jobs.shift(); };
const waiting = new Map(); // the timers still set
let clock = 0, timers = 0;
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
const ITEMS = [{ id: 'a', name: 'Elbow', hash: 'shape=L&radius=2', at: 1 }, { id: 'b', name: 'Cable hook', hash: 'shape=hook', at: 2 }];
const store = { 'uw-printlist': JSON.stringify(ITEMS), 'uw-favourites': JSON.stringify(ITEMS) };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } });
Object.assign(globalThis, {
  window: { addEventListener() {}, devicePixelRatio: 1 }, location: { search: '?lang=en', hash: '', pathname: '/', href: 'http://localhost/?lang=en' }, history: { replaceState() {} },
  matchMedia: () => ({ addEventListener() {} }), getComputedStyle: () => ({ colorScheme: 'light', getPropertyValue: () => '#fff' }),
  ResizeObserver: class { observe() {} }, requestAnimationFrame: () => 1,
  setTimeout: (fn, ms = 0) => { waiting.set(++timers, { fn, at: clock + ms }); return timers; }, clearTimeout: (id) => { waiting.delete(id); },
});
const reported = []; // what the page writes to the console as an error or a warning
console.error = console.warn = (...args) => { reported.push(args.map((x) => x?.message ?? x).join(' ')); };

openPage();
const { t } = await import('../web/js/i18n.js');
const { fileName } = await import('../web/js/naming.js');
const state = await import('../web/js/state.js');
const app = await import('../web/js/main.js').then(() => null, (e) => e);
/** A check of the page: when the page did not start, that is what it reports. */
const onPage = (name, got, want) => check(name, () => { if (app) throw app; return got(); }, want);
const $ = (id) => document.getElementById(id);
const isShown = (id) => !!$(id)?.shown;
const files = [];
document.addEventListener('click', (e) => { if (e.target.hasAttribute('download')) files.push(e.target.getAttribute('download')); });
const answerPart = async () => {
  const job = await takeJob(), params = clampParams(job.params);
  job.reply({ result: {
    params, info: describe(params), size: [1, 1, 1], volume: 7000, numTri: 1, ms: 1, printTransform: null,
    mesh: { vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), triVerts: [0, 1, 2], numProp: 3 },
  } });
  await tick();
};

await onPage('the page starts: [settings there, reason in the console, left in the place of the view]', () => [
  $('controls').children.length > 0, reported.filter((line) => line.includes(REASON)).length, $('canvasWrap').querySelectorAll('canvas, .dimlabels').length,
], [true, 1, 0]);

await onPage('the first part: [jobs, figures, files]', async () => {
  await tick();
  const sent = jobs.length;
  await answerPart();
  for (const id of ['dl3mf', 'dlstl']) { $(id).click(); await tick(); }
  return [sent, $('stats').textContent.includes('7 cm³'), files];
}, [1, true, [fileName(DEFAULTS, '3mf'), fileName(DEFAULTS, 'stl')]]);

await onPage('the message in place of the view, in both languages', () => ['en', 'it'].map((lang) => {
  $('lang').querySelector(`[data-v=${lang}]`).click();
  return isShown('noGl') && ['noGlTitle', 'noGlText'].every((key) => $('noGl').textContent.includes(t(key)));
}), [true, true]);

await onPage('controls of the view that are still shown', () => ['#viewMode', '[data-view]', '#gridBtn', '#dimsBtn', '#shotBtn']
  .filter((selector) => document.querySelectorAll(selector).some((el) => el.shown)), []);

await onPage('keys 1, 2 and 3 do nothing: [jobs, errors in the console]', async () => {
  const before = reported.length;
  for (const key of ['1', '2', '3']) document.body.press(key);
  await tick();
  return [jobs.length, reported.length - before];
}, [0, 0]);

/** What is wrong with the pictures: each entry has its name and the symbol of its shape, no image and no sign of waiting. */
const wrongPictures = (entries, want) => (entries.length === want.length ? [] : [`${entries.length} of ${want.length}`]).concat(want.filter(([name, shape], i) => {
  const el = entries[i];
  return !el?.textContent.includes(name) || !el.querySelectorAll('path').some((path) => path.getAttribute('d') === SHAPES[shape].icon) || el.querySelector('img, .spin');
}).map(([name]) => name));
const saved = [['Elbow', 'L'], ['Cable hook', 'hook']];
/** Answer until nothing is asked for: the parts asked for, and how many jobs there were at once at most. */
const answerAll = async () => {
  const asked = [];
  let most = 0;
  for (await tick(); jobs.length && asked.length < 20; await answerPart()) {
    most = Math.max(most, jobs.length);
    asked.push(clampParams(jobs[0].params));
  }
  return [asked, most];
};
await onPage('symbols in place of pictures: wrong in [each category, favourites, print list], jobs sent for them, [parts not of the open list, one job at a time]', async () => {
  await advance(1500); // the page asks for all pictures of the gallery then
  $('partBtn').click();
  const cards = (tab) => { $(`gtab-${tab}`).click(); return $('galleryBody').querySelectorAll('.card'); };
  const wrong = [
    CATEGORIES.flatMap(({ id }) => wrongPictures(cards(id), PRESETS.filter((p) => p.cat === id).map((p) => [t(p.label), p.params.shape ?? DEFAULTS.shape]))),
    wrongPictures(cards('fav'), saved),
  ];
  $('gallery').close();
  await tick();
  const forPictures = jobs.length;
  $('listBtn').click();
  wrong.push(wrongPictures($('listBody').querySelectorAll('.litem'), saved));
  $('themeBtn').click(); // pictures have the colours of the theme, so the open list asks again
  const [asked, most] = await answerAll(); // the open list can build its parts for the plates
  $('listDlg').close();
  await answerAll(); // the next check takes the next job for its own
  const listed = ITEMS.map(({ hash }) => clampParams(state.fromHash(hash)));
  return [wrong, forPictures, [asked.filter((params) => !listed.some((part) => isDeepStrictEqual(part, params))).length, most <= 1]];
}, [[[], [], []], 0, [0, true]]);

await onPage('signs over the view: generating, a build error, [Stop, the message after it]', async () => {
  state.load({ lengthUnits: 5 });
  await advance(150);
  const signs = [isShown('busy')];
  (await takeJob()).reply({ error: 'no part' });
  await tick();
  signs.push(isShown('err'));
  state.load({ lengthUnits: 6 });
  await takeJob();
  await advance(5000);
  const offered = isShown('stopBtn');
  $('stopBtn').click();
  await tick();
  return [...signs, [offered, isShown('stopped') && $('stopped').textContent.includes(t('stoppedFigures'))]];
}, [true, true, [true, true]]);

console.log(`nowebgl${late ? ', late failure' : ''}${fail ? `: ${fail} of ${cases} checks failed` : ` OK: ${cases} checks`}`);
const other = await otherCase;
if (other) process.stdout.write(other.text);
process.exit(fail || other?.error ? 1 : 0);
