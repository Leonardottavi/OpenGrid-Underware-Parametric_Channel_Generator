import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import Module from './vendor/manifold.js';
import { DEFAULTS, BASE_HEIGHT, buildPart, clampParams, describe, exitJoints, transformMesh } from './geometry.js';
import { meshToSTL, meshTo3MF } from './export.js';
import { t, setLang, getLang, detectLang } from './i18n.js';

const $ = (id) => document.getElementById(id);
const PLA_DENSITY = 1.24; // g/cm³
const SVG_NS = 'http://www.w3.org/2000/svg';

const PRESETS = {
  ch1: { lengthUnits: 1 },
  ch2: { lengthUnits: 2 },
  ch4: { lengthUnits: 4 },
  ch8: { lengthUnits: 8 },
  open4: { lengthUnits: 4, exitsL: '*', exitsR: '*' },
  end1: { lengthUnits: 1, capEnd: true },
  end2: { lengthUnits: 2, capEnd: true },
  deep: { lengthUnits: 2, wallHeight: 30 },
  wide: { lengthUnits: 4, widthUnits: 2 },
  l1: { shape: 'L', radius: 1, armA: 1, armB: 1 },
  l2: { shape: 'L', radius: 2, armA: 1, armB: 1 },
  lsharp: { shape: 'L', radius: 0, armA: 1, armB: 1 },
  t: { shape: 'T', armA: 1, armB: 1, armC: 1 },
  x: { shape: 'X', armA: 1, armB: 1, armC: 1, armD: 1 },
  ramp12: { shape: 'ramp', lengthUnits: 3, heightMode: 'mult', heightMult: 1, heightMultEnd: 2 },
};

// ---------------- state ----------------
// keys of older links, still understood (before per-joint exits)
const LEGACY = { type: 'channel', openLeft: true, openRight: true };
let params = { ...DEFAULTS, ...readHash() };
let wasm = null;
let last = null;
const isLinear = (s) => s === 'straight' || s === 'ramp';

// ---------------- theme ----------------
try { const th = localStorage.getItem('uw-theme'); if (th) document.documentElement.dataset.theme = th; } catch { /* storage unavailable */ }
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
const markerMat = new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.45, depthWrite: false });
// the part lives in a group: the group carries the print orientation (ramp)
const modelGroup = new THREE.Group();
scene.add(modelGroup);
let meshObj = null, edgeObj = null, gridObj = null;
const marker = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), markerMat);
marker.visible = false;
modelGroup.add(marker);

function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
function applyThemeColors() {
  renderer.setClearColor(new THREE.Color(cssVar('--view')));
  material.color.set(cssVar('--model'));
  markerMat.color.set(cssVar('--exit'));
  if (gridObj) gridObj.material.color.set(cssVar('--grid'));
  const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
  edgeMat.opacity = dark ? 0.35 : 0.18;
  if (last) renderExitEditor();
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

function worldBox() {
  return new THREE.Box3().setFromObject(meshObj ?? modelGroup);
}

function updateGrid(q) {
  if (gridObj) { scene.remove(gridObj); gridObj.geometry.dispose(); }
  const P = q.pitch;
  const b = worldBox(), ox = (q.widthUnits * P / 2) % P;
  const x0 = Math.floor((b.min.x - ox) / P - 2) * P + ox, x1 = Math.ceil((b.max.x - ox) / P + 2) * P + ox;
  const y0 = Math.floor(b.min.y / P - 2) * P, y1 = Math.ceil(b.max.y / P + 2) * P;
  const pts = [];
  for (let x = x0; x <= x1 + 1e-6; x += P) pts.push(x, y0, -0.05, x, y1, -0.05);
  for (let y = y0; y <= y1 + 1e-6; y += P) pts.push(x0, y, -0.05, x1, y, -0.05);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  gridObj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: cssVar('--grid') }));
  gridObj.visible = $('showGrid').checked;
  scene.add(gridObj);
}

function showMesh(mesh, xf) {
  const { vertProperties: vp, triVerts: tv, numProp: np } = mesh;
  const pos = new Float32Array((vp.length / np) * 3);
  for (let i = 0, j = 0; i < vp.length; i += np, j += 3) { pos[j] = vp[i]; pos[j + 1] = vp[i + 1]; pos[j + 2] = vp[i + 2]; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(tv), 1));
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  if (meshObj) { modelGroup.remove(meshObj); meshObj.geometry.dispose(); }
  if (edgeObj) { modelGroup.remove(edgeObj); edgeObj.geometry.dispose(); }
  meshObj = new THREE.Mesh(ng, material);
  edgeObj = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), edgeMat);
  modelGroup.add(meshObj, edgeObj);
  g.dispose();
  // same transform as the export (rotation about X, then lift onto the bed)
  modelGroup.rotation.set(xf ? THREE.MathUtils.degToRad(xf.rotX) : 0, 0, 0);
  modelGroup.position.set(0, 0, xf ? xf.dz : 0);
  modelGroup.updateMatrixWorld(true);
}

let framedKey = '';
function frameView(kind = 'iso', force = false) {
  if (!last) return;
  const b = worldBox();
  const c = b.getCenter(new THREE.Vector3());
  const sz = b.getSize(new THREE.Vector3());
  const size = Math.max(sz.x, sz.y, sz.z);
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

// ---------------- side exits: geometry helpers ----------------
function exitGeom(q) {
  const Xo = (q.widthUnits * q.pitch) / 2 - q.edgeGap;
  const y0 = q.capStart ? q.edgeGap : 0;
  const y1 = q.lengthMode === 'mm' ? q.lengthMm : q.lengthUnits * q.pitch - (q.capEnd ? q.edgeGap : 0);
  return { Xo, Xi: Xo - q.wallThickness, y0, y1, joints: exitJoints(q) };
}
function toggleExit(i, side) {
  const q = clampParams(params);
  const key = side === 'L' ? 'exitsL' : 'exitsR';
  const s = q[key].split('');
  s[i] = s[i] === '1' ? '0' : '1';
  set({ exitsL: q.exitsL, exitsR: q.exitsR, [key]: s.join('') });
}

// 2D plan editor (left side of the channel on top, start on the left)
function renderExitEditor() {
  const svg = $('exitSvg');
  const q = last?.params ?? clampParams(params);
  if (!isLinear(q.shape)) return;
  const { Xo, Xi, y0, y1, joints } = exitGeom(q);
  $('noJoints').hidden = joints.length > 0;
  const pad = 3, ext = 7;
  const vb = [y0 - pad, -Xo - ext - 1, (y1 - y0) + 2 * pad, 2 * (Xo + ext + 1)];
  svg.setAttribute('viewBox', vb.join(' '));
  svg.replaceChildren();
  const el = (tag, attrs, parent = svg) => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent.appendChild(e);
    return e;
  };
  el('rect', { x: y0, y: -Xo, width: y1 - y0, height: 2 * Xo, class: 'ex-floor' });
  el('rect', { x: y0, y: -Xo, width: y1 - y0, height: Xo - Xi, class: 'ex-wall' });
  el('rect', { x: y0, y: Xi, width: y1 - y0, height: Xo - Xi, class: 'ex-wall' });
  for (let k = 1; k * q.pitch < y1; k++) el('line', { x1: k * q.pitch, x2: k * q.pitch, y1: -Xi, y2: Xi, class: 'ex-cell' });
  // start → end arrow
  el('path', { d: `M${y0 + 4} 0 h${Math.min(18, (y1 - y0) / 3)} m-4 -3 l4 3 l-4 3`, class: 'ex-arrow' });
  joints.forEach((yc, i) => {
    for (const side of ['L', 'R']) {
      const on = (side === 'L' ? q.exitsL : q.exitsR)[i] === '1';
      const g = el('g', {
        class: `ex-joint${on ? ' on' : ''}`, tabindex: '0', role: 'switch', 'aria-checked': String(on),
      });
      const yTop = side === 'L' ? -Xo - ext : Xi - 1;
      el('rect', { x: yc - 6.5, y: yTop, width: 13, height: Xo - Xi + ext + 1, rx: 1.5 }, g);
      const tip = t('jointTip', { n: i + 1, side: t(side === 'L' ? 'sideLeft' : 'sideRight'), state: t(on ? 'exitOn' : 'exitOff') });
      el('title', {}, g).textContent = tip;
      g.setAttribute('aria-label', tip);
      g.addEventListener('click', () => toggleExit(i, side));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleExit(i, side); } });
      g.addEventListener('pointerenter', () => showMarker(i, side));
      g.addEventListener('pointerleave', () => showMarker(null));
    }
  });
}

$('exitQuick').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
  const map = { none: ['', ''], all: ['*', '*'], left: ['*', ''], right: ['', '*'] };
  const [l, r] = map[b.dataset.q];
  set({ exitsL: l, exitsR: r });
}));

// 3D: hover a wall near a joint to highlight it, click to toggle
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let hovered = null;

function showMarker(i, side) {
  const q = last?.params;
  if (i == null || !q || !isLinear(q.shape)) { marker.visible = false; return; }
  const { Xo, Xi, y0, y1, joints } = exitGeom(q);
  const yc = joints[i];
  const Hmax = Math.max(q.H0, q.H1);
  const H = q.H0 + (q.H1 - q.H0) * (yc - y0) / (y1 - y0);
  const zBot = (Hmax - H) + q.floorThickness + q.openHeight;
  const zTop = Hmax + 3.6;
  const w = Xo - Xi + 1.2;
  marker.scale.set(w, 13, zTop - zBot);
  marker.position.set((side === 'L' ? -1 : 1) * (Xo - (Xo - Xi) / 2), yc, (zBot + zTop) / 2);
  marker.visible = true;
}

function pickJoint(ev) {
  const q = last?.params;
  if (!meshObj || !q || !isLinear(q.shape)) return null;
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObject(meshObj, false)[0];
  if (!hit) return null;
  const p = modelGroup.worldToLocal(hit.point.clone());
  const { Xi, joints } = exitGeom(q);
  if (Math.abs(p.x) < Xi - 1.5) return null; // must be on (or near) a wall
  const i = joints.findIndex((yc) => Math.abs(p.y - yc) <= 8);
  return i < 0 ? null : { i, side: p.x < 0 ? 'L' : 'R' };
}

let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.buttons) return;
  hovered = pickJoint(e);
  renderer.domElement.style.cursor = hovered ? 'pointer' : '';
  showMarker(hovered?.i, hovered?.side);
});
renderer.domElement.addEventListener('pointerleave', () => { hovered = null; showMarker(null); });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  const h = pickJoint(e);
  if (h) toggleExit(h.i, h.side);
});

// ---------------- controls binding ----------------
const sliders = ['widthUnits', 'lengthUnits', 'lengthMm', 'wallHeight', 'heightMult', 'wallHeightEnd', 'heightMultEnd',
  'wallThickness', 'floorThickness', 'radius', 'armA', 'armB', 'armC', 'armD'];
const countSliders = new Set(['widthUnits', 'lengthUnits', 'armA', 'armB', 'armC', 'armD']);
const SEGS = [['shape', 'shape'], ['heightMode', 'heightMode'], ['lengthMode', 'lengthMode']];
const checks = ['capStart', 'capEnd', 'latches'];
const fmt = (x, d = 1) => (+x.toFixed(d)).toLocaleString(getLang() === 'it' ? 'it-IT' : 'en-US');

function syncUI() {
  const q = clampParams(params);
  for (const id of sliders) {
    $(id).value = q[id];
    const out = $(id + 'Out');
    if (out) {
      if (countSliders.has(id)) out.textContent = `${q[id]}×`;
      else if (id === 'radius') out.textContent = q[id] ? `${q[id]}` : t('sharp');
      else if (id === 'heightMult' || id === 'heightMultEnd') out.textContent = `${fmt(q[id], 2)}× · ${fmt(q[id] * BASE_HEIGHT)} mm`;
      else out.textContent = q[id];
    }
    if ($(id + 'Num')) $(id + 'Num').value = +(+q[id]).toFixed(2);
  }
  for (const id of checks) $(id).checked = !!q[id];
  for (const [segId, key] of SEGS) {
    $(segId).querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === q[key])));
  }
  const lin = isLinear(q.shape), ramp = q.shape === 'ramp', mult = q.heightMode === 'mult';
  $('rowLength').hidden = !lin;
  $('rowUnits').hidden = !lin || q.lengthMode !== 'units';
  $('rowMm').hidden = !lin || q.lengthMode !== 'mm';
  $('secExits').hidden = !lin;
  $('capOpts').hidden = !lin;
  $('rowRadius').hidden = q.shape !== 'L';
  $('rowArmA').hidden = lin;
  $('rowArmB').hidden = lin;
  $('rowArmC').hidden = !(q.shape === 'T' || q.shape === 'X');
  $('rowArmD').hidden = q.shape !== 'X';
  $('rowHmm').hidden = mult;
  $('rowHmult').hidden = !mult;
  $('rowHEnd').hidden = !ramp;
  $('rowHEndMm').hidden = mult;
  $('rowHEndMult').hidden = !mult;
  $('rampNote').hidden = !ramp;
  $('unitH0').textContent = $('unitH1').textContent = mult ? `× ${fmt(BASE_HEIGHT)} mm` : 'mm';
  $('lblH0').textContent = t(ramp ? 'heightStart' : 'height');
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
  $(segId).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    const patch = { [key]: b.dataset.v };
    // switching height mode keeps the current height as close as possible
    if (key === 'heightMode') {
      const q = clampParams(params);
      if (b.dataset.v === 'mult') {
        patch.heightMult = Math.max(0.5, Math.round((q.H0 / BASE_HEIGHT) * 4) / 4);
        patch.heightMultEnd = Math.max(0.5, Math.round((q.shape === 'ramp' ? q.H1 : q.heightMultEnd * BASE_HEIGHT) / BASE_HEIGHT * 4) / 4);
      } else {
        patch.wallHeight = +q.H0.toFixed(1);
        if (q.shape === 'ramp') patch.wallHeightEnd = +q.H1.toFixed(1);
      }
    }
    set(patch);
  }));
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
    last = buildPart(wasm, params);
    $('err').hidden = true;
  } catch (e) {
    console.error(e);
    $('err').textContent = t('errBuild') + (e.message || e);
    $('err').hidden = false;
    return;
  }
  showMesh(last.mesh, last.printTransform);
  const q = last.params;
  updateGrid(q);
  frameView('iso');
  renderStats(q, performance.now() - t0);
  renderExitEditor();
  if (hovered) showMarker(hovered.i, hovered.side); else marker.visible = false;
  writeHash();
}

let lastMs = 0;
function renderStats(q, ms = lastMs) {
  lastMs = ms;
  const d = describe(q);
  const grams = (last.volume / 1000) * PLA_DENSITY;
  const ramp = q.shape === 'ramp' && q.H0 !== q.H1;
  const cable = ramp ? `${fmt(d.cableHeight[0])}–${fmt(d.cableHeight[1])}` : fmt(d.cableHeight[0]);
  const rows = [
    [t('stSize'), `${fmt(last.size[0])} × ${fmt(last.size[1])} × ${fmt(last.size[2])} mm`],
    [t('stCable'), `${fmt(d.innerWidth)} × ${cable} mm`],
    [t('stVolume'), `${fmt(last.volume / 1000)} cm³`],
    [t('stWeight'), `≈ ${fmt(grams)} g`],
  ];
  if (last.printTransform) rows.push([t('stPrint'), t('printTilt', { deg: fmt(Math.abs(last.printTransform.rotX)) }), true]);
  $('stats').innerHTML = rows.map(([k, v, wide]) => `<div class="stat${wide ? ' span2' : ''}"><span>${k}</span><b>${v}</b></div>`).join('')
    + `<small style="grid-column: span 2">${last.numTri} ${t('triangles')} · ${Math.round(ms)} ms</small>`;
}

// ---------------- export ----------------
function fileName(ext) {
  const q = clampParams(params);
  const len = q.lengthMode === 'mm' ? `${q.lengthMm}mm` : `${q.lengthUnits}x`;
  const h = (v) => (q.heightMode === 'mult' ? `${v / BASE_HEIGHT}xh` : `h${+v.toFixed(1)}`);
  let parts;
  if (q.shape === 'straight') {
    parts = ['underware', q.exitsL.includes('1') || q.exitsR.includes('1') ? 'open' : 'channel', len];
    if (q.H0 !== BASE_HEIGHT) parts.push(h(q.H0));
  } else if (q.shape === 'ramp') {
    parts = ['underware', 'ramp', len, `${h(q.H0)}-to-${h(q.H1)}`];
  } else if (q.shape === 'L') {
    parts = ['underware', q.radius ? `${q.radius}L-curve` : 'corner', `${q.armA}-${q.armB}`];
    if (q.H0 !== BASE_HEIGHT) parts.push(h(q.H0));
  } else {
    const arms = [q.armA, q.armB, q.armC].concat(q.shape === 'X' ? [q.armD] : []);
    parts = ['underware', `${q.shape}-junction`, arms.join('-')];
    if (q.H0 !== BASE_HEIGHT) parts.push(h(q.H0));
  }
  if (q.widthUnits > 1) parts.push(`w${q.widthUnits}`);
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
const printMesh = () => transformMesh(last.mesh, last.printTransform);
$('dlstl').addEventListener('click', () => last && download(meshToSTL(printMesh()), fileName('stl'), 'model/stl'));
$('dl3mf').addEventListener('click', () => last && download(meshTo3MF(printMesh(), fileName('').slice(0, -1)), fileName('3mf'), 'model/3mf'));
$('share').addEventListener('click', async () => {
  writeHash();
  try { await navigator.clipboard.writeText(location.href); $('share').textContent = t('copied'); }
  catch { $('share').textContent = t('copyFail'); }
  setTimeout(() => { $('share').textContent = t('share'); }, 1800);
});

// ---------------- URL hash (shareable settings) ----------------
function writeHash() {
  const q = clampParams(params);
  const isDefault = (k) => DEFAULTS[k] === q[k] || (k.startsWith('exits') && !q[k].includes('1'));
  const diff = Object.keys(DEFAULTS).filter((k) => !isDefault(k)).map((k) => `${k}=${encodeURIComponent(q[k])}`);
  history.replaceState(null, '', diff.length ? '#' + diff.join('&') : location.pathname + location.search);
}
function readHash() {
  const out = {};
  for (const kv of location.hash.slice(1).split('&')) {
    const [k, v] = kv.split('=');
    const d = k in DEFAULTS ? DEFAULTS[k] : LEGACY[k];
    if (d === undefined) continue;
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
  if (last) { renderStats(last.params); renderExitEditor(); }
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
