// Underware Parametrico – application entry: wires state, panel, worker, 3D view, gallery and print list.
import { DEFAULTS, transformMesh, snapPlan, toggleSnap } from '../geometry.js';
import * as state from './state.js';
import { SHAPES, CATEGORIES, PRESETS } from './parts.js';
import { createPanel, h } from './controls.js';
import { createCableList } from './cable-list.js';
import * as views from './viewer.js';
import { exitGeom, toggleExit, toggleOpen, curveGeom, toLocal, toWorld } from './exits.js';
import { toggleCell, toggleJoint } from './joints.js';
import { CELL_SHAPES, EXIT_HALF, wallCells, wallJoints } from '../geometry.js';
import { SLOW_MS, build, buildError, newest, stop } from './builder.js';
import { createGallery, clearPictures, withoutPictures } from './gallery.js';
import { createPrintList } from './printlist.js';
import { createPlanner } from './planner.js';
import { fileName } from './naming.js';
import { fileOfPart } from './export.js';
import { t, setLang, getLang, detectLang } from './i18n.js';
import { arrows, choose, guardDoubleClicks, guardHeldKeys, holdFocus, isPressing, passFocus, say, watchPresses } from './focus.js';
import { PLA_DENSITY } from './plates.js';
import { createOffline } from './offline.js';
import { createAbout } from './about.js';
import { BUILD, VERSION } from './version.js';

const $ = (id) => document.getElementById(id);
$('appVersion').textContent = `v${VERSION}`;
let last = null;          // last build result
const isLinear = (s) => s === 'straight' || s === 'ramp';
const fmt = (x, d = 1) => (+(+x).toFixed(d)).toLocaleString(getLang() === 'it' ? 'it-IT' : 'en-US');

// ---------------- language and theme ----------------
const intro = state.startIntro(); // first: a language in the address is kept, and would look like that of an earlier visit
const urlLang = new URLSearchParams(location.search).get('lang');
setLang(urlLang || detectLang(), !!urlLang);
try { const th = localStorage.getItem('uw-theme'); if (th) document.documentElement.dataset.theme = th; } catch { /* storage unavailable */ }
const isDark = () => getComputedStyle(document.documentElement).colorScheme.includes('dark');
function themeIcon() { $('themeBtn').querySelector('use').setAttribute('href', isDark() ? '#i-sun' : '#i-moon'); }
$('themeBtn').addEventListener('click', () => {
  const next = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('uw-theme', next); } catch { /* ignore */ }
  onTheme();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', onTheme);
function onTheme() {
  themeIcon();
  viewer.applyTheme();
  clearPictures(); // they have the colours of the theme; a closed dialog asks for new ones when it opens
  if ($('gallery').open) gallery.render();
  if ($('listDlg').open) list.render();
  planner?.render();
}

// ---------------- toast ----------------
let toastTimer = 0;
/** What the buttons at the lower end take away there, in px from the edge of the window: a toast stands above them. */
function heightBelow(host) {
  const isPage = host === document.body;
  if (isPage && !matchMedia('(max-width: 760px)').matches) return 0; // there the dock is beside the view
  const foot = isPage ? $(state.getSide() === 'project' ? 'projMain' : 'partMain').querySelector('.dock') : host.querySelector('.list-foot');
  const { height, top } = foot?.getBoundingClientRect() ?? { height: 0 };
  return height ? Math.max(0, window.innerHeight - top) : 0;
}
/** Gives a function that takes this text away before its time; it does nothing to a later one. */
function toast(msg, ms = 1900) {
  const el = $('toast');
  // outside an open dialog it is behind the backdrop, and not read aloud
  const host = document.querySelector('dialog[open]') ?? document.body;
  if (el.parentElement !== host) host.append(el);
  el.style.setProperty('--over', `${heightBelow(host)}px`);
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  const mine = toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  return () => { if (toastTimer === mine) el.classList.remove('show'); };
}

// ---------------- 3D view ----------------
// wall stretch of a curve / corner under the pointer: the cell of an arm, outer (L) or inner (R) wall
function curveCellAt(p) {
  const q = last?.params;
  const G = curveGeom(q);
  for (let j = 0; j < G.cells.length; j++) {
    const c = G.cells[j], l = toLocal(c, p);
    if (l.y >= c.yA && l.y <= c.yB && Math.abs(l.x) >= G.Xi - 1.5 && Math.abs(l.x) <= G.Xo + 8) return { i: j, side: l.x < 0 ? 'L' : 'R', cell: true };
  }
  return null;
}
// wall joint of a curve / T / X / S / Y near the pointer (on the wall, within half an exit window along it)
const JOINT_SHAPES = ['L', 'T', 'X', 'S', 'Y'];
function wallJointAt(q, p) {
  const js = wallJoints(q);
  // (where whole cells can be opened too, only the exit window itself picks the joint)
  let best = -1, bd = CELL_SHAPES.includes(q.shape) ? EXIT_HALF : 9;
  js.forEach((j, i) => { const d = Math.hypot(p.x - j.x, p.y - j.yw); if (d < bd) { bd = d; best = i; } });
  return best >= 0 ? { i: best, side: 'joint' } : null;
}
// wall cell of a T / X / S / Y under the pointer (on the wall, within the cell along it)
function wallCellAt(q, p) {
  const i = wallCells(q).findIndex((c) => {
    const l = toLocal(c, p);
    return l.y >= c.yA && l.y <= c.yB && c.s * l.x >= c.xi - 1.5 && c.s * l.x <= c.xo + 8;
  });
  return i >= 0 ? { i, side: 'wcell' } : null;
}
function jointAt(p) {
  const q = last?.params;
  if (p && q && JOINT_SHAPES.includes(q.shape)) {
    const j = wallJointAt(q, p);
    if (j) return j;
    if (CELL_SHAPES.includes(q.shape)) return wallCellAt(q, p);
    if (q.shape !== 'L') return null;
  }
  if (p && q?.shape === 'L') return curveCellAt(p);
  if (!p || !q || !isLinear(q.shape)) return null;
  const { Xi, joints, cells } = exitGeom(q);
  if (Math.abs(p.x) < Xi - 1.5) return null; // must be on (or near) a wall
  const side = p.x < 0 ? 'L' : 'R';
  const i = joints.findIndex((yc) => Math.abs(p.y - yc) <= 8);
  if (i >= 0) return { i, side };
  const j = Math.floor(p.y / q.pitch);
  return j >= 0 && j < cells ? { i: j, side, cell: true } : null;
}
// snap of a holder / winder under the pointer: on the plate (either face or inside a rail), the grid cell
// (column within half a pitch across, row by the cell along the depth; the first row reaches the open end)
function snapAt(p) {
  const plan = last && snapPlan(last.params);
  if (!p || !plan) return null;
  if (p.y < plan.Yt - plan.plate - 0.5 || p.y > plan.Yt + 0.5) return null; // anywhere on the plate
  const i = plan.xs.findIndex((x) => Math.abs(p.x - x) <= plan.pitch / 2);
  const j = plan.zs.findIndex((z) => p.z >= z - plan.pitch / 2 && p.z <= z + plan.pitch / 2 + (z === plan.zs[0] ? 1e3 : 0));
  return i >= 0 && j >= 0 ? { i, j } : null;
}
function snapMarker(s) {
  const plan = last && snapPlan(last.params);
  if (!s || !plan) { viewer.marker(null); return; }
  const z0 = Math.max(0, plan.zs[s.j] - plan.pitch / 2), z1 = Math.min(plan.Dz, plan.zs[s.j] + plan.pitch / 2);
  viewer.marker({ scale: [plan.pitch - 4, plan.plate + 1.2, z1 - z0 - 3], pos: [plan.xs[s.i], plan.Yt - plan.plate / 2, (z0 + z1) / 2] });
}
function curveMarker(q, j, side) {
  const G = curveGeom(q), c = G.cells[j];
  if (!c) { viewer.marker(null); return; }
  const H = Math.max(q.H0, q.H1), zBot = q.floorThickness, zTop = H + 3.6;
  const ctr = toWorld(c, (side === 'L' ? -1 : 1) * (G.Xo - (G.Xo - G.Xi) / 2), (c.yA + c.yB) / 2);
  const along = q.pitch - 16, across = G.Xo - G.Xi + 1.2, alongY = c.rot === 0;
  viewer.marker({ scale: [alongY ? across : along, alongY ? along : across, zTop - zBot], pos: [ctr.x, ctr.y, (zBot + zTop) / 2] });
}
function jointMarker(q, i) {
  const j = wallJoints(q)[i];
  if (!j) { viewer.marker(null); return; }
  const H = Math.max(q.H0, q.H1), zBot = q.floorThickness + q.openHeight, zTop = H + 3.6;
  const ctr = toWorld(j, j.s * (j.xo - (j.xo - j.xi) / 2), j.y);
  const across = j.xo - j.xi + 1.2, alongY = Math.abs(Math.sin(j.rot * Math.PI / 180)) < 0.5;
  const along = 2 * EXIT_HALF;
  viewer.marker({ scale: [alongY ? across : along, alongY ? along : across, zTop - zBot], pos: [ctr.x, ctr.y, (zBot + zTop) / 2] });
}
function wallCellMarker(q, i) {
  const c = wallCells(q)[i];
  if (!c) { viewer.marker(null); return; }
  const H = Math.max(q.H0, q.H1), zBot = q.floorThickness, zTop = H + 3.6;
  const ctr = toWorld(c, c.s * (c.xo - (c.xo - c.xi) / 2), (c.yA + c.yB) / 2);
  const along = c.yB - c.yA - 4, across = c.xo - c.xi + 1.2, alongY = Math.abs(Math.sin(c.rot * Math.PI / 180)) < 0.5;
  viewer.marker({ scale: [alongY ? across : along, alongY ? along : across, zTop - zBot], pos: [ctr.x, ctr.y, (zBot + zTop) / 2] });
}
function marker(i, side, cell = false) {
  if (side === 'snap') { snapMarker(i); return; }
  const q = last?.params;
  if (side === 'joint') { if (i == null || !q) viewer.marker(null); else jointMarker(q, i); return; }
  if (side === 'wcell') { if (i == null || !q) viewer.marker(null); else wallCellMarker(q, i); return; }
  if (i != null && q?.shape === 'L') { curveMarker(q, i, side); return; }
  if (i == null || !q || !isLinear(q.shape)) { viewer.marker(null); return; }
  const { Xo, Xi, y0, y1, joints } = exitGeom(q);
  const yc = cell ? (i + 0.5) * q.pitch : joints[i];
  const Hmax = Math.max(q.H0, q.H1);
  const H = q.H0 + (q.H1 - q.H0) * (yc - y0) / (y1 - y0);
  const zBot = (Hmax - H) + q.floorThickness + q.openHeight, zTop = Hmax + 3.6;
  viewer.marker({
    scale: [Xo - Xi + 1.2, cell ? q.pitch - 16 : 2 * EXIT_HALF, zTop - zBot],
    pos: [(side === 'L' ? -1 : 1) * (Xo - (Xo - Xi) / 2), yc, (zBot + zTop) / 2],
  });
}
const viewArea = $('partMain').querySelector('.view');
/** Focus for a button of the view that goes away. Only then can the view have it: a click on the part must not. */
function focusView() {
  viewArea.tabIndex = -1;
  viewArea.focus();
}
viewArea.addEventListener('blur', () => viewArea.removeAttribute('tabindex'));
let viewer, view3d = true; // false: this browser cannot show 3D, and the page works without
const picking = {
  onHover(p) {
    const si = snapAt(p);
    if (si != null) { snapMarker(si); return true; }
    const j = jointAt(p); marker(j?.i, j?.side, j?.cell); return !!j;
  },
  onPick(p) {
    if (state.toHash(last?.params) !== state.toHash()) return; // still the picture of another part, or of other settings
    const si = snapAt(p);
    if (si != null) { const patch = toggleSnap(last.params, si.i, si.j); if (patch) state.set(patch); return; }
    const j = jointAt(p);
    if (j) state.set(j.side === 'joint' ? toggleJoint(last.params, j.i) : j.side === 'wcell' ? toggleCell(last.params, j.i) : (j.cell ? toggleOpen : toggleExit)(last.params, j.i, j.side));
  },
};
try {
  viewer = views.createViewer($('canvasWrap'), picking);
} catch (e) { // whatever the reason, the settings and the files do not need the view
  console.error(e);
  view3d = false;
  viewer = views.noViewer();
  withoutPictures();
  $('canvasWrap').replaceChildren(); // it can fail after its canvas was added
  viewArea.classList.add('flat');
  for (const bar of viewArea.querySelectorAll('.vt')) bar.hidden = true;
  $('noGl').hidden = false;
  setTimeout(tellNoGl, 300); // a status is read aloud when its text changes, not when the page loads with it
}
function tellNoGl() {
  say($('noGlTitle'), t('noGlTitle'));
  say($('noGlText'), t('noGlText'));
}
const canvas = $('canvasWrap').querySelector('canvas'); // none without 3D
canvas?.setAttribute('role', 'img');
themeIcon();

// x of an openGrid cell line, so the drawn grid matches where the part sits on the board
function gridOx(r) {
  const q = r.params, P = q.pitch;
  if (q.shape === 'holder') return ((r.size[0] - q.holderSlots.length * P) / 2 % P + P) % P;
  if (q.shape === 'hook' || q.shape === 'winder') return 0;
  return (q.widthUnits * P / 2) % P;
}

// ---------------- Part and Project ----------------
const sideBtns = $('side').querySelectorAll('button');
let planner = null; // made when Project is first shown: work in Part must not read a kept project
const steps = () => (state.getSide() === 'project' ? planner : state);
function showSide(side) {
  if (side === state.getSide()) return;
  const project = side === 'project';
  if (project && isUp) about.endStrip(); // the way was found; a visit that begins there has not shown the strip yet
  if (project) {
    planner ??= createPlanner({
      toast, download, showSide, focusView, view3d, showSnaps: (closed) => gallery.open('snaps', true, closed), openList: () => list.open(), onSent: () => list.render(),
      onState() { syncBar(); about.draw(); }, onNotices: () => about.draw(), isRowShown: () => about.isShown(), isVersionDue: () => about.isDue(),
    });
  }
  state.setSide(side);
  for (const id of ['partMain', 'partBtn', 'favBtn']) $(id).hidden = project;
  $('projMain').hidden = !project;
  if (project) planner.show(); else { planner.hide(); warmLater(); cables.draw(); } // the list can have changed in Project
  if (!project && !$('stopBtn').hidden) say($('live'), slowText()); // it was not said while Part was hidden
  syncBar();
}
/** What the top bar shows of the side in use. */
function syncBar() {
  const side = state.getSide(), undo = $('undo'), redo = $('redo');
  choose(sideBtns, (b) => b.dataset.v === side);
  undo.disabled = !steps().canUndo();
  redo.disabled = !steps().canRedo();
  for (const b of [undo, redo]) {
    if ((side === 'project' || state.visiting()) && planner.locked()) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
  }
  passFocus(undo, redo);
}
for (const b of sideBtns) b.addEventListener('click', () => showSide(b.dataset.v));
arrows($('side'), () => sideBtns);

// The dock covers the end of what scrolls where the screen is small: the style has to know how high the one shown is.
const docks = [...document.querySelectorAll('.dock')];
const dockSize = new ResizeObserver(() => {
  const height = Math.max(...docks.map((dock) => dock.getBoundingClientRect().height)); // one of them is hidden
  document.documentElement.style.setProperty('--dock', height ? `${Math.ceil(height) + 12}px` : '');
});
for (const dock of docks) dockSize.observe(dock);

// ---------------- panel ----------------
const cables = createCableList({
  side: 'p', title: 'cables',
  use({ patch }) {
    const before = state.getParams();
    state.set(patch, 'use'); // no 'edit', so it is a step of its own, also right after a slider
    if (state.visiting()) panel.settle();
    return state.getParams() !== before;
  },
});
const panel = createPanel($('controls'), {
  set(patch) {
    state.set(patch);
    if (state.visiting()) panel.settle(); // the project can have refused the value, or limited it
  },
  hover: marker, cables,
});

// id of the preset the current settings match exactly, if any
function currentPreset() {
  const hsh = state.toHash();
  return PRESETS.find((p) => state.toHash({ ...DEFAULTS, ...p.params }) === hsh)?.id ?? null;
}

function partHeader(q) {
  const s = SHAPES[q.shape];
  const pid = currentPreset();
  const preset = PRESETS.find((p) => p.id === pid);
  $('partIcon').setAttribute('d', s.icon);
  $('partCat').textContent = t(CATEGORIES.find((c) => c.id === (preset?.cat ?? s.cat)).label);
  $('partName').textContent = preset ? t(preset.label) : `${t(s.label)} · ${t('customPart').toLowerCase()}`;
  canvas?.setAttribute('aria-label', t('viewName', { name: partLabel() }));
}

function renderStats() {
  if (!last) return;
  const q = last.params, d = last.info, s = SHAPES[q.shape];
  const rows = s.stats(q, d, last, fmt, t);
  rows.push(['stVolume', `${fmt(last.volume / 1000)} cm³`], ['stWeight', `≈ ${fmt((last.volume / 1000) * PLA_DENSITY)} g`]);
  $('stats').classList.toggle('old', stopped);
  const wide = rows.filter((r) => r[2]);
  const main = rows.filter((r) => !r[2]);
  $('stats').replaceChildren(
    ...(stopped ? [h('small', {}, t('statsOld'))] : []),
    ...[...main, ...wide].map(([k, v, w]) => h('div', { class: `stat${w ? ' wide' : ''}` }, h('span', {}, t(k)), h('b', { title: v }, v))),
    h('small', {}, `${last.numTri.toLocaleString()} ${t('triangles')} · ${Math.round(last.ms)} ms`),
  );
}

const langBtns = $('lang').querySelectorAll('button'), modeBtns = $('viewMode').querySelectorAll('button');
function syncUI() {
  const q = state.getClamped(), partBtn = $('partBtn');
  panel.update(q, planner?.visited());
  partHeader(q);
  // the shape of a part of the project stays: the button only says what is shown
  if (state.visiting()) partBtn.setAttribute('aria-disabled', 'true'); else partBtn.removeAttribute('aria-disabled');
  partBtn.title = state.visiting() ? '' : t('changePart');
  syncBar();
  choose(langBtns, (b) => b.dataset.v === getLang());
  choose(modeBtns, (b) => b.dataset.v === viewer.getMode());
}

// ---------------- build ----------------
let buildFault = null;    // error of the last build: its text follows the language
/** Show the error of the last build, or none; said: what a screen reader hears when there is none. */
function showFault(e, said = '') {
  buildFault = e;
  $('err').hidden = !e;
  if (e) $('err').textContent = buildError(e);
  say($('live'), e ? buildError(e) : said);
}
let stopped = false;      // the newest build was stopped: the view and the figures are those of the part before it
function showStopped() {
  stopped = true;
  const text = t(!last ? 'stoppedNone' : view3d ? 'stoppedOld' : 'stoppedFigures');
  $('stoppedText').textContent = text;
  $('stopped').hidden = false;
  showFault(null, text);
  renderStats();
}
function clearStopped() {
  if (!stopped) return;
  stopped = false;
  if (document.activeElement === $('retryBtn')) focusView();
  $('stopped').hidden = true;
  renderStats();
}
let busyTimer = 0;
// a busy stretch goes from the first rebuild until the newest one settles; only a long one is announced
let busy = false, announced = false, announceTimer = 0;
let runs = 0; // the busy sign, the error and the message after a stop belong to the newest run
let slowTimer = 0;
function showStop(on) {
  $('slowText').hidden = $('stopBtn').hidden = !on;
  $('busy').classList.toggle('slow', on);
}
const slowText = () => `${t('slowBuild')} ${t('stop')}`;
/** What a screen reader hears of a build that goes on or ends well: nothing while Part, and its Stop, are hidden. */
const heard = (text) => (state.getSide() === 'part' ? text : '');
/** Offer Stop when the wait that begins now gets long. */
function offerStop() {
  slowTimer = setTimeout(() => {
    $('busy').hidden = false;
    showStop(true);
    showFault(null, heard(slowText())); // the error of the build before would cover the button
  }, SLOW_MS);
}
async function rebuild() {
  const run = ++runs, passage = planner?.visited()?.passage ?? null;
  clearStopped();
  clearTimeout(busyTimer);
  busyTimer = setTimeout(() => { $('busy').hidden = false; }, 150);
  if (!busy) {
    busy = true;
    announced = false;
    announceTimer = setTimeout(() => { announced = true; say($('live'), heard(t('busy'))); }, 1000);
    offerStop();
  }
  try {
    const r = await build(state.getParams());
    if (!r) return; // replaced by a newer request
    // under what crosses a bridge there is less room for cables than between its walls
    last = passage === null ? r : { ...r, info: { ...r.info, cableHeight: [passage, passage] } };
    viewer.show(r, gridOx(r));
    renderStats();
    state.writeHash();
    showFault(null, run === runs && announced ? heard(t('ready')) : '');
    if (isUp) offline.started();
  } catch (e) {
    if (!e.stopped) console.error(e);
    if (run !== runs) return;
    if (e.stopped) showStopped(); else showFault(e);
  } finally {
    if (run === runs) {
      clearTimeout(busyTimer);
      clearTimeout(announceTimer);
      clearTimeout(slowTimer);
      busy = false;
      if (!$('stopBtn').hidden && document.activeElement === $('stopBtn')) focusView();
      showStop(false);
      $('busy').hidden = true;
    }
  }
}
$('stopBtn').addEventListener('click', async () => {
  const hadFocus = document.activeElement === $('stopBtn');
  showStop(false); // before stop(): a second press would end the build that comes next
  stop();
  await null; // when it was the newest build, its run has ended by now
  if (busy) { // newer settings waited: they have a wait of their own
    say($('live'), t('busy'));
    offerStop();
  }
  if (hadFocus) { if (busy) focusView(); else $('retryBtn').focus(); }
});
// the second click of a double click on Stop lands here
$('retryBtn').addEventListener('click', (e) => { if (!(e.detail > 1)) rebuild(); });
state.onChange((_, why) => { syncUI(); if (why !== 'same') rebuild(); });

// ---------------- offline copy ----------------
let isUp = false; // this file has run to its end: a version that breaks off before must not count as one that works
const offline = createOffline({
  build: BUILD,
  host: location.hostname,
  folder: new URL('./', location.href).href,
  container: (() => { try { return navigator.serviceWorker; } catch { return undefined; } })(), // a browser may refuse it
  clock: { now: () => Date.now(), setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id) },
  onChange: () => about.draw(),
});
/** A page that stays open looks for a new version too; offline.js knows when it is time. */
function seen() { if (document.visibilityState === 'visible') offline.seen(); }
document.addEventListener('visibilitychange', seen);
setInterval(seen, 60 * 60 * 1000);

// ---------------- export ----------------
function saveLink(href, name) {
  const a = h('a', { href, download: name });
  document.body.appendChild(a); a.click(); a.remove();
}
function download(bytes, name, mime) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  saveLink(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
// `last` can be older than the settings on the panel, so a file waits for the newest build. When a visit has begun or
// ended meanwhile, that is the build of another part: neither its file nor its error is what was asked for.
function fileBtn(id, save) {
  $(id).addEventListener('click', async () => {
    const giveBack = holdFocus($(id));
    $(id).disabled = true; // one file per click, also when the build is slow
    const asked = state.currentVisit(), isSamePart = () => state.currentVisit() === asked;
    try {
      const r = await newest();
      if (!isSamePart()) toast(t('fileLeft'), 6000);
      else if (r) save(r);
    } catch (e) {
      toast(isSamePart() ? buildError(e) : t('fileLeft'), 6000);
    } finally {
      $(id).disabled = false;
      giveBack();
    }
  });
}
for (const ext of ['stl', '3mf']) {
  fileBtn(`dl${ext}`, (r) => {
    const { name, mime, bytes } = fileOfPart(transformMesh(r.mesh, r.printTransform), r.params, ext);
    download(bytes, name, mime);
  });
}
fileBtn('shotBtn', (r) => saveLink(viewer.screenshot(), fileName(r.params, 'png')));
$('share').addEventListener('click', async () => {
  state.writeHash();
  try { await navigator.clipboard.writeText(state.partLink(state.hashOf())); toast(t('copied')); } catch { toast(t('copyFail')); }
});
const partLabel = () => $('partName').textContent;

// ---------------- favourites, print list, gallery ----------------
/** Open a part of the print list in the editor, which is on the Part side. */
function editPart(hash) {
  planner?.leaveVisit(); // before the part comes, which would be taken for a change of the visited one
  state.load(state.fromHash(hash));
  showSide('part');
}
const gallery = createGallery($('gallery'), { onPick: (p) => state.load(p), currentPreset, download, toast, isLocal: () => offline.line === 'local' });
let warmTimer = 0;
/** Pictures of the gallery, made after the part on screen. Not in Project: drawing one takes the page long enough to
 *  make a drag on the plan stutter. */
function warmLater() {
  clearTimeout(warmTimer);
  warmTimer = setTimeout(() => gallery.warm(() => state.getSide() === 'part'), 1500);
}
const list = createPrintList($('listDlg'), { onEdit: editPart, download, toast });
$('partBtn').addEventListener('click', () => {
  if (state.visiting()) state.set({}); // changes nothing, and says so when it is because of another tab
  else gallery.open(PRESETS.find((p) => p.id === currentPreset())?.cat ?? SHAPES[state.getClamped().shape].cat);
});
/** Say that `list` took something, or that it holds it only as long as the page is open. */
function sayAdded(list, key) {
  if (list.isKept()) toast(t(key)); else toast(t('notKept'), 6000);
}
$('listBtn').addEventListener('click', () => { planner?.closeSent(); list.open(); });
$('addList').addEventListener('click', () => { state.printList.add({ ...state.snapshot(partLabel(), state.hashOf()), qty: 1 }); list.render(); sayAdded(state.printList, 'listAdded'); });
$('favBtn').addEventListener('click', () => {
  const name = prompt(t('favName'), partLabel());
  if (!name) return;
  state.favourites.add(state.snapshot(name.trim(), state.hashOf()));
  sayAdded(state.favourites, 'favSaved');
});

// ---------------- new version, strip and First steps ----------------
const about = createAbout({
  offline,
  project: () => planner?.standing() ?? { project: null, kept: true, savedToFile: true, asked: false }, // never opened: nothing can be lost
  areListsKept: state.areListsKept,
  save: () => planner.save(),
  // pictures, plates and the 3D view of a project go on for minutes, and nobody waits for them
  isBusy: () => busy || state.visiting() || isPressing() || !!planner?.isBusy() || list.isWaiting() || gallery.isLoading(),
  onShown: () => planner?.drawNotices(),
  reload() {
    state.writeHash(); // otherwise written after a build: a change that is still being built would be lost
    location.reload();
  },
  showSide, openSnaps: () => gallery.open('snaps', true), endIntro: state.endIntro,
});
state.onListsKept(() => about.draw());

// ---------------- view toolbar ----------------
for (const b of modeBtns) b.addEventListener('click', () => { viewer.setMode(b.dataset.v); syncUI(); });
arrows($('viewMode'), () => modeBtns);
for (const b of viewArea.querySelectorAll('[data-view]')) b.addEventListener('click', () => viewer.frame(b.dataset.view, true));
function toggleBtn(id, fn) {
  $(id).addEventListener('click', () => {
    const on = $(id).getAttribute('aria-pressed') !== 'true';
    $(id).setAttribute('aria-pressed', String(on));
    fn(on);
  });
}
toggleBtn('gridBtn', (on) => viewer.setGrid(on));
toggleBtn('dimsBtn', (on) => viewer.setDims(on));

// ---------------- history and keyboard ----------------
guardHeldKeys();
guardDoubleClicks();
watchPresses();
$('undo').addEventListener('click', () => steps().undo());
$('redo').addEventListener('click', () => steps().redo());
document.addEventListener('keydown', (e) => {
  const typing = e.target.closest?.('input[type=number], input[type=text], textarea');
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey && !typing) { e.preventDefault(); steps().undo(); }
    else if ((k === 'y' || (k === 'z' && e.shiftKey)) && !typing) { e.preventDefault(); steps().redo(); }
    return;
  }
  const choosing = e.target.closest?.('select'); // a letter there chooses an option
  if (typing || choosing || e.altKey || document.querySelector('dialog[open]')) return;
  if (state.getSide() === 'project') planner.key(e);
  else if (e.key === 'g' || e.key === 'G') $('partBtn').click();
  else if (e.key === '1') viewer.frame('iso', true);
  else if (e.key === '2') viewer.frame('front', true);
  else if (e.key === '3') viewer.frame('top', true);
});

// ---------------- language ----------------
/** The messages of the view again, in the language chosen now. */
function showOutcome() {
  if (!view3d) tellNoGl();
  if (stopped) showStopped(); else showFault(buildFault);
}
for (const b of langBtns) {
  b.addEventListener('click', () => { setLang(b.dataset.v); syncUI(); renderStats(); list.render(); showOutcome(); planner?.render(); about.draw(); });
}
arrows($('lang'), () => langBtns);

// ---------------- start ----------------
// The part comes first, then the side: showing a side writes the hash, and a part still in it would be lost.
// pasted/edited links: apply the settings in the new hash
window.addEventListener('hashchange', () => {
  const { hash } = location;
  if (hash.slice(1) === state.hashText()) return;
  const { project, part } = state.readHash(hash);
  planner?.leaveVisit();
  if (part !== state.hashOf()) state.load(state.fromHash(hash), 'link');
  showSide(project ? 'project' : 'part');
});
const { hash } = location;
state.load(state.fromHash(hash), 'start');
if (state.readHash(hash).project) showSide('project');
warmLater();
if (!hash && intro !== 'done') about.greet(intro); else about.draw();
isUp = true;
$('noStart')?.remove(); // stays the last statement: the page tells of a start that does not come to its end
