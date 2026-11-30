import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import Module from './vendor/manifold.js';
import { DEFAULTS, buildChannel, clampParams, describe } from './geometry.js';
import { meshToSTL, meshTo3MF } from './export.js';
import { t, setLang, getLang, detectLang } from './i18n.js';

const $ = (id) => document.getElementById(id);
const PLA_DENSITY = 1.24; // g/cm³

const PRESETS = {
  ch1: { type: 'channel', lengthUnits: 1 },
  ch2: { type: 'channel', lengthUnits: 2 },
  ch4: { type: 'channel', lengthUnits: 4 },
  ch8: { type: 'channel', lengthUnits: 8 },
  open4: { type: 'open', lengthUnits: 4 },
  end1: { type: 'channel', lengthUnits: 1, capEnd: true },
  end2: { type: 'channel', lengthUnits: 2, capEnd: true },
  deep: { type: 'channel', lengthUnits: 2, wallHeight: 30 },
  wide: { type: 'channel', lengthUnits: 4, widthUnits: 2 },
  l1: { shape: 'L', radius: 1, armA: 1, armB: 1 },
  l2: { shape: 'L', radius: 2, armA: 1, armB: 1 },
  lsharp: { shape: 'L', radius: 0, armA: 1, armB: 1 },
  t: { shape: 'T', armA: 1, armB: 1, armC: 1 },
  x: { shape: 'X', armA: 1, armB: 1, armC: 1, armD: 1 },
};

// ---------------- state ----------------
let params = { ...DEFAULTS, ...readHash() };
let wasm = null;
let last = null;

// ---------------- theme ----------------
try { const t = localStorage.getItem('uw-theme'); if (t) document.documentElement.dataset.theme = t; } catch { /* storage unavailable */ }
$('themeBtn').addEventListener('click', () => {
  const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
  const next = dark ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('uw-theme', next); } catch { /* ignore */ }
  applyThemeColors();
});

// ---------------- three.js view ----------------
const wrap = $('canvasWrap');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
wrap.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 5000);
camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

scene.add(new THREE.HemisphereLight(0xffffff, 0x445544, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(-120, -200, 300);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xffffff, 0.6);
fill.position.set(200, 150, 80);
scene.add(fill);

const material = new THREE.MeshStandardMaterial({ color: 0x2f9e74, roughness: 0.55, metalness: 0.05, flatShading: true });
const edgeMat = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18 });
let meshObj = null, edgeObj = null, gridObj = null;

function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
function applyThemeColors() {
  renderer.setClearColor(new THREE.Color(cssVar('--view')));
  material.color.set(cssVar('--model'));
  if (gridObj) gridObj.material.color.set(cssVar('--grid'));
  const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
  edgeMat.opacity = dark ? 0.35 : 0.18;
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyThemeColors);

function resize() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(wrap);

(function loop() {
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
})();

function updateGrid(q) {
  if (gridObj) { scene.remove(gridObj); gridObj.geometry.dispose(); }
  const P = q.pitch;
  const b = last.bbox, ox = (q.widthUnits * P / 2) % P;
  const x0 = Math.floor((b.min[0] - ox) / P - 2) * P + ox, x1 = Math.ceil((b.max[0] - ox) / P + 2) * P + ox;
  const y0 = Math.floor(b.min[1] / P - 2) * P, y1 = Math.ceil(b.max[1] / P + 2) * P;
  const pts = [];
  for (let x = x0; x <= x1 + 1e-6; x += P) pts.push(x, y0, -0.05, x, y1, -0.05);
  for (let y = y0; y <= y1 + 1e-6; y += P) pts.push(x0, y, -0.05, x1, y, -0.05);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  gridObj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: cssVar('--grid') }));
  gridObj.visible = $('showGrid').checked;
  scene.add(gridObj);
}

function showMesh(mesh) {
  const { vertProperties: vp, triVerts: tv, numProp: np } = mesh;
  const pos = new Float32Array((vp.length / np) * 3);
  for (let i = 0, j = 0; i < vp.length; i += np, j += 3) { pos[j] = vp[i]; pos[j + 1] = vp[i + 1]; pos[j + 2] = vp[i + 2]; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(tv), 1));
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  if (meshObj) { scene.remove(meshObj); meshObj.geometry.dispose(); }
  if (edgeObj) { scene.remove(edgeObj); edgeObj.geometry.dispose(); }
  meshObj = new THREE.Mesh(ng, material);
  edgeObj = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), edgeMat);
  scene.add(meshObj, edgeObj);
  g.dispose();
}

let framedKey = '';
function frameView(kind = 'iso', force = false) {
  if (!last) return;
  const b = last.bbox;
  const c = new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
  const size = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  const key = `${Math.round(size / 20)}`;
  if (!force && key === framedKey) return;
  framedKey = key;
  const d = size * 1.9 + 40;
  const dirs = {
    iso: new THREE.Vector3(0.9, -1.1, 0.9),
    front: new THREE.Vector3(0, -1, 0.0001),
    top: new THREE.Vector3(0.0001, -0.0001, 1),
  };
  camera.position.copy(c).add(dirs[kind].normalize().multiplyScalar(d));
  controls.target.copy(c);
  controls.update();
}
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => frameView(b.dataset.view, true)));
$('showGrid').addEventListener('change', (e) => { if (gridObj) gridObj.visible = e.target.checked; });

// ---------------- controls binding ----------------
const sliders = ['widthUnits', 'lengthUnits', 'lengthMm', 'wallHeight', 'wallThickness', 'floorThickness', 'radius', 'armA', 'armB', 'armC', 'armD'];
const countSliders = new Set(['widthUnits', 'lengthUnits', 'armA', 'armB', 'armC', 'armD']);
const SEGS = [['shape', 'shape'], ['type', 'type'], ['lengthMode', 'lengthMode']];
const checks = ['capStart', 'capEnd', 'openLeft', 'openRight', 'latches'];

function syncUI() {
  const q = clampParams(params);
  for (const id of sliders) {
    $(id).value = q[id];
    if ($(id + 'Out')) $(id + 'Out').textContent = countSliders.has(id) ? `${q[id]}×` : id === 'radius' ? (q[id] ? `${q[id]}` : t('sharp')) : q[id];
    if ($(id + 'Num')) $(id + 'Num').value = +(+q[id]).toFixed(2);
  }
  for (const id of checks) $(id).checked = !!q[id];
  for (const [segId, key] of SEGS) {
    $(segId).querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === q[key])));
  }
  const straight = q.shape === 'straight';
  $('rowLength').hidden = !straight;
  $('rowUnits').hidden = !straight || q.lengthMode !== 'units';
  $('rowMm').hidden = !straight || q.lengthMode !== 'mm';
  $('secType').hidden = !straight;
  $('capOpts').hidden = !straight;
  $('openOpts').hidden = !straight || q.type !== 'open';
  $('rowRadius').hidden = q.shape !== 'L';
  $('rowArmA').hidden = straight;
  $('rowArmB').hidden = straight;
  $('rowArmC').hidden = !(q.shape === 'T' || q.shape === 'X');
  $('rowArmD').hidden = q.shape !== 'X';
  $('lblArmA').textContent = t(q.shape === 'L' ? 'armFirst' : 'armStart');
  $('lblArmB').textContent = t(q.shape === 'L' ? 'armSecond' : 'armRight');
  $('lang').querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === getLang())));
  $('armA').min = q.shape === 'L' && q.radius > 0 ? 1 : 0;
  $('armB').min = q.shape === 'L' && q.radius === 0 ? 0 : 1;
}

function set(patch, fromPreset = false) {
  params = { ...params, ...patch };
  if (!fromPreset) $('preset').value = '';
  syncUI();
  schedule();
}

for (const id of sliders) {
  $(id).addEventListener('input', (e) => set({ [id]: +e.target.value }));
  if ($(id + 'Num')) $(id + 'Num').addEventListener('change', (e) => set({ [id]: +e.target.value }));
}
for (const id of checks) $(id).addEventListener('change', (e) => set({ [id]: e.target.checked }));
for (const [segId, key] of SEGS) {
  $(segId).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => set({ [key]: b.dataset.v })));
}
$('preset').addEventListener('change', (e) => {
  if (!e.target.value) return;
  set({ ...DEFAULTS, ...PRESETS[e.target.value] }, true);
});

// ---------------- build ----------------
let timer = 0;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(rebuild, 60);
}

function rebuild() {
  if (!wasm) return;
  const t0 = performance.now();
  try {
    last = buildChannel(wasm, params);
    $('err').hidden = true;
  } catch (e) {
    console.error(e);
    $('err').textContent = t('errBuild') + (e.message || e);
    $('err').hidden = false;
    return;
  }
  showMesh(last.mesh);
  const q = clampParams(params);
  updateGrid(q);
  frameView('iso');
  renderStats(q, performance.now() - t0);
  writeHash();
}

let lastMs = 0;
function renderStats(q, ms = lastMs) {
  lastMs = ms;
  const d = describe(q);
  const grams = (last.volume / 1000) * PLA_DENSITY;
  const fmt = (x) => (Math.round(x * 10) / 10).toLocaleString(getLang() === 'it' ? 'it-IT' : 'en-US');
  $('stats').innerHTML = [
    [t('stSize'), `${fmt(last.size[0])} × ${fmt(last.size[1])} × ${fmt(last.size[2])} mm`],
    [t('stCable'), `${fmt(d.innerWidth)} × ${fmt(d.cableHeight)} mm`],
    [t('stVolume'), `${fmt(last.volume / 1000)} cm³`],
    [t('stWeight'), `≈ ${fmt(grams)} g`],
  ].map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('')
    + `<small style="grid-column: span 2">${last.numTri} ${t('triangles')} · ${Math.round(ms)} ms</small>`;
}

// ---------------- export ----------------
function fileName(ext) {
  const q = clampParams(params);
  let parts;
  if (q.shape === 'straight') {
    const len = q.lengthMode === 'mm' ? `${q.lengthMm}mm` : `${q.lengthUnits}x`;
    parts = ['underware', q.type === 'open' ? 'open' : 'channel', len];
  } else if (q.shape === 'L') {
    parts = ['underware', q.radius ? `${q.radius}L-curve` : 'corner', `${q.armA}-${q.armB}`];
  } else {
    const arms = [q.armA, q.armB, q.armC].concat(q.shape === 'X' ? [q.armD] : []);
    parts = ['underware', `${q.shape}-junction`, arms.join('-')];
  }
  if (q.widthUnits > 1) parts.push(`w${q.widthUnits}`);
  if (q.wallHeight !== DEFAULTS.wallHeight) parts.push(`h${q.wallHeight}`);
  if (q.wallThickness !== DEFAULTS.wallThickness || q.floorThickness !== DEFAULTS.floorThickness) parts.push(`t${q.wallThickness}-${q.floorThickness}`);
  if (q.capStart || q.capEnd) parts.push(q.capStart && q.capEnd ? 'capped' : 'end');
  return parts.join('-') + '.' + ext;
}
function download(bytes, name, mime) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
$('dlstl').addEventListener('click', () => last && download(meshToSTL(last.mesh), fileName('stl'), 'model/stl'));
$('dl3mf').addEventListener('click', () => last && download(meshTo3MF(last.mesh, fileName('').slice(0, -1)), fileName('3mf'), 'model/3mf'));
$('share').addEventListener('click', async () => {
  writeHash();
  try { await navigator.clipboard.writeText(location.href); $('share').textContent = t('copied'); }
  catch { $('share').textContent = t('copyFail'); }
  setTimeout(() => { $('share').textContent = t('share'); }, 1800);
});

// ---------------- URL hash (shareable settings) ----------------
function writeHash() {
  const q = clampParams(params);
  const diff = Object.entries(q).filter(([k, v]) => DEFAULTS[k] !== v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  history.replaceState(null, '', diff.length ? '#' + diff.join('&') : location.pathname + location.search);
}
function readHash() {
  const out = {};
  for (const kv of location.hash.slice(1).split('&')) {
    const [k, v] = kv.split('=');
    if (!(k in DEFAULTS)) continue;
    const d = DEFAULTS[k];
    const s = decodeURIComponent(v ?? '');
    out[k] = typeof d === 'boolean' ? s === 'true' : typeof d === 'number' ? +s : s;
  }
  return out;
}

// ---------------- start ----------------
// language: ?lang=en / ?lang=it in the URL, otherwise saved choice or browser language
const urlLang = new URLSearchParams(location.search).get('lang');
setLang(urlLang || detectLang(), !!urlLang);
$('lang').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
  setLang(b.dataset.v);
  syncUI();
  if (last) renderStats(clampParams(params));
}));
syncUI();
applyThemeColors();
resize();
$('busy').hidden = false;
Module().then((m) => {
  m.setup();
  wasm = m;
  $('busy').hidden = true;
  if (location.hash) $('preset').value = '';
  rebuild();
}).catch((e) => {
  $('busy').hidden = true;
  $('err').textContent = t('errWasm') + e;
  $('err').hidden = false;
});

// pasted/edited links: apply the settings in the new hash
window.addEventListener('hashchange', () => {
  params = { ...DEFAULTS, ...readHash() };
  $('preset').value = '';
  syncUI();
  schedule();
});
