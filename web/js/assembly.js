// All parts of a project in 3D, each in its place under the board. To be looked at: nothing here changes the project.
// Column goes to X, row to Y, and the board lies at Z = 0 and above, so every part has the transform that the layout gives it
// and the camera looks up at the parts. Equal parts are built once and drawn as instances of one mesh.
import * as THREE from 'three';
import { DEFAULTS, clampParams } from '../geometry.js';
import { SLOW_MS, queue, stop } from './builder.js';
import { num } from './controls.js';
import { arrows, choose, say } from './focus.js';
import { t } from './i18n.js';
import { placement } from './layout.js';
import { partName, partPlace } from './plan-texts.js';
import * as views from './viewer.js';

const $ = (id) => document.getElementById(id);
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const CELL = DEFAULTS.pitch, BOARD = 6.8;                // mm: a cell, and the thickness of the board
const LINES = -0.3, OUTLINE = -0.5;                      // Z of what is drawn on the board: nearer to it they flicker from far away
const DASHES = 3, DASH = 5.5, THICK = 1.6;               // of the outline of a part that is missing: for each cell, and in mm
const TURN = Math.PI / 12, POLE = 1e-4, ZOOM = 1.25;     // one press of a camera button; how near the camera gets to the poles
const WAIT = 400, AGAIN = 90;                            // ms: a button that is held down begins to repeat, and goes on
const MARGIN = 0.94;                                     // how far to the edge of the picture the project reaches
/** From the project to the camera. At the opening the rows run level. From the top it stands as on
 *  the plan, for which the camera is a little off the centre. */
const VIEWS = { iso: [0, -0.55, -0.8], front: [0, -1, -0.0001], top: [0, -0.0001, -1] };
/** What an arrow does, as a drag that way would: [across, up]. */
const WAYS = { left: [-1, 0], up: [0, 1], down: [0, -1], right: [1, 0] };
/** The sides of a cell: where the next cell lies, and the two ends. */
const SIDES = [[0, -1, 0, 0, 1, 0], [1, 0, 1, 0, 1, 1], [0, 1, 1, 1, 0, 1], [-1, 0, 0, 1, 0, 0]];

/** `view3d`: false when the page knows already that this browser cannot show 3D. */
export function createAssembly({ view3d }) {
  const area = $('asm'), wrap = $('asmWrap'), bar = $('asmBar');
  let stage = null, can3d = view3d;
  let project = null, layout = null, isShown = false;
  let rows = [];             // { text, params, parts: ids, places: a matrix for each, mesh and lines: null until it is ready }
  const solids = new Map();  // text of the limited parameters -> { flat, edges }, for the rows there are
  const failed = new Set();  // texts that could not be built
  let isBuilding = false, isStopped = false, isSlow = false, asked = null;
  let building = '', late = ''; // texts: of the row that is built now, and of the one that was stopped
  let kind = 'iso';          // the fixed view that is shown, null when the camera has been moved from it
  let framed = '';           // the size of the board that the camera was set for

  // ---------------- what is drawn ----------------
  const box = new THREE.Box3(); // the board and the cells of all parts, known before the first part is ready
  const partMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true }); // where one part ends and the next begins
  // like the plan from the side of the parts; from behind, the parts can be seen through it
  const faceMat = new THREE.MeshBasicMaterial();
  const boardMat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.32, roughness: 0.8, depthWrite: false });
  const lineMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 });
  const missingMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  let board = null, outline = null;

  function drop(object) {
    if (!object) return;
    stage.scene.remove(object);
    object.traverse((x) => x.geometry?.dispose());
  }
  function drawBoard({ cols, rows: count }) {
    const wide = cols * CELL, high = count * CELL, ends = [];
    for (let x = 0; x <= cols; x++) ends.push(x * CELL, 0, LINES, x * CELL, high, LINES);
    for (let y = 0; y <= count; y++) ends.push(0, y * CELL, LINES, wide, y * CELL, LINES);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(wide, high, BOARD - 0.2), boardMat), lines = new THREE.BufferGeometry();
    slab.position.set(wide / 2, high / 2, BOARD / 2 + 0.1); // behind the face
    const face = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), faceMat);
    face.position.set(wide / 2, high / 2, 0);
    face.rotation.x = Math.PI; // towards the parts
    lines.setAttribute('position', new THREE.Float32BufferAttribute(ends, 3));
    drop(board);
    board = new THREE.Group();
    board.add(slab, face, new THREE.LineSegments(lines, lineMat));
    stage.scene.add(board);
  }
  /** Dashes around the cells of each part that could not be built, as thin areas: a line would be one pixel wide. */
  function drawOutline() {
    const areas = [];
    for (const { cells } of failedParts()) {
      const own = new Set(cells.map(String));
      for (const [c, r] of cells) for (const [dx, dy, x0, y0, x1, y1] of SIDES) {
        if (own.has(String([c + dx, r + dy]))) continue;
        for (let i = 0; i < DASHES; i++) {
          const at = (i + 0.5) / DASHES, x = (c + x0 + (x1 - x0) * at) * CELL, y = (r + y0 + (y1 - y0) * at) * CELL;
          const [w, h] = dx ? [THICK / 2, DASH / 2] : [DASH / 2, THICK / 2];
          for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) areas.push(x + a * w, y + b * h, OUTLINE);
        }
      }
    }
    drop(outline);
    outline = null;
    if (!areas.length) return;
    outline = new THREE.Mesh(new THREE.BufferGeometry(), missingMat);
    outline.geometry.setAttribute('position', new THREE.Float32BufferAttribute(areas, 3));
    stage.scene.add(outline);
  }
  function drawRow(row) {
    const solid = solids.get(row.text);
    if (!solid) return;
    const { flat, edges } = solid, ends = new Float32Array(edges.array.length * row.places.length), lines = new THREE.BufferGeometry();
    row.mesh = new THREE.InstancedMesh(flat, partMat, row.places.length);
    row.places.forEach((place, i) => {
      row.mesh.instanceMatrix.set(place, i * 16);
      ends.set(edges.clone().applyMatrix4(new THREE.Matrix4().fromArray(place)).array, i * edges.array.length); // lines have no instances
    });
    lines.setAttribute('position', new THREE.BufferAttribute(ends, 3));
    row.lines = new THREE.LineSegments(lines, edgeMat);
    stage.scene.add(row.mesh, row.lines);
  }
  /** The rows of the project as it is now. A solid that is still needed stays, all others go. */
  function drawRows() {
    const parts = new Map(layout.parts.map((part) => [part.id, part]));
    for (const { mesh, lines } of rows) if (mesh) {
      stage.scene.remove(mesh);
      mesh.dispose(); // its matrices; the solid can go on
      drop(lines);
    }
    rows = layout.rows.map(({ params, parts: ids }) => ({
      text: JSON.stringify(clampParams(params)), params, parts: ids, places: ids.map((id) => placement(parts.get(id), params)), mesh: null, lines: null,
    }));
    const needed = new Set(rows.map(({ text }) => text));
    for (const [text, solid] of solids) if (!needed.has(text)) { solid.flat.dispose(); solids.delete(text); }
    for (const text of failed) if (!needed.has(text)) failed.delete(text);
    for (const row of rows) drawRow(row);
    // the plate of an accessory and the top of a channel are at the board, so its origin lies as deep as the part is high
    const deep = rows.reduce((z, { places }) => places.reduce((low, place) => Math.min(low, place[14]), z), 0), { cols, rows: count } = project.board;
    box.min.set(0, 0, deep);
    box.max.set(cols * CELL, count * CELL, BOARD);
    for (const { cells } of layout.parts) for (const [c, r] of cells) {
      box.min.set(Math.min(box.min.x, c * CELL), Math.min(box.min.y, r * CELL), deep);
      box.max.set(Math.max(box.max.x, (c + 1) * CELL), Math.max(box.max.y, (r + 1) * CELL), BOARD);
    }
  }
  function drawColours() {
    stage.background();
    for (const [material, name] of [[partMat, '--model'], [faceMat, '--raised'], [boardMat, '--board'], [lineMat, '--board'], [missingMat, '--danger']]) material.color.set(cssVar(name));
    edgeMat.opacity = views.isDark() ? 0.4 : 0.3; // seen from further away than one part
  }

  // ---------------- building ----------------
  const countOf = (some) => some.reduce((n, { parts }) => n + parts.length, 0);
  const counts = () => ({ n: num(countOf(rows.filter(({ mesh }) => mesh))), m: num(layout.total) });
  function failedParts() {
    const ids = new Set(rows.filter(({ text }) => failed.has(text)).flatMap(({ parts }) => parts));
    return layout.parts.filter(({ id }) => ids.has(id));
  }
  function failText() {
    const parts = failedParts();
    if (parts.length > 3) return t('pjAsmFails', { n: num(parts.length) });
    return parts.map((part) => t('pjAsmFail', { part: partName(project, layout, part.id), ...partPlace(project, part) })).join('\n');
  }
  const slowText = () => `${t('slowBuild')} ${t('stop')}`;
  const hear = (text) => { if (isShown) say($('live'), text); };
  /** Hide a button, or the sign it is in. When it had the focus, that goes to the choice of the view, which is always there. */
  function takeAway(button, sign = button) {
    if (document.activeElement === button) $('viewKind').querySelector('[aria-checked=true]').focus();
    sign.hidden = true;
  }
  /** The texts over the view, and the name of the picture. */
  function drawTexts() {
    stage.renderer.domElement.setAttribute('aria-label', t('pjAsmName', { n: num(layout.total) }));
    $('asmText').textContent = t('pjAsmBusy', counts());
    $('asmStoppedText').textContent = t('pjAsmStopped', counts());
    $('asmErr').textContent = failText();
    $('asmErr').hidden = !failed.size;
    $('asmEmpty').hidden = layout.total > 0;
    $('asmSlow').hidden = !isSlow;
    $('asmBusy').classList.toggle('slow', isSlow);
    if (isSlow) $('asmStop').hidden = false; else takeAway($('asmStop'));
    if (isStopped) $('asmStopped').hidden = false; else takeAway($('asmRetry'), $('asmStopped'));
  }
  /** Build one row. What comes back when no row needs it any more is left. */
  async function buildRow({ text, params }) {
    const isNeeded = () => rows.some((row) => row.text === text);
    building = text;
    asked = queue(params, true); // before the pictures that wait
    const slow = setTimeout(() => { isSlow = true; drawTexts(); hear(slowText()); }, SLOW_MS);
    try {
      const { mesh } = await asked;
      if (isNeeded()) {
        const { flat, indexed } = views.toGeometry(mesh);
        solids.set(text, { flat, edges: new THREE.EdgesGeometry(indexed, 25).attributes.position });
        indexed.dispose();
        for (const row of rows) if (row.text === text) drawRow(row);
      }
    } catch (e) {
      if (!e.stopped) { // one that was stopped elsewhere is only missing
        console.error(e);
        if (isNeeded()) failed.add(text);
        drawOutline();
      }
    }
    clearTimeout(slow);
    asked = null;
    isSlow = false;
    drawTexts();
    stage.requestFrame();
  }
  /** The row to build now. One that was stopped comes last, or it would keep the others back again. */
  function nextRow() {
    if (!isShown || isStopped) return undefined;
    const missing = rows.filter(({ text }) => !solids.has(text) && !failed.has(text));
    return missing.find(({ text }) => text !== late) ?? missing[0];
  }
  /** Build what is missing, one row after the other: after a stop or a change nothing that was asked for before is left. */
  async function build() {
    if (isBuilding || !nextRow()) return;
    isBuilding = true;
    let isLong = false; // only a long wait is announced
    const sign = setTimeout(() => { $('asmBusy').hidden = false; }, 150);
    const voice = setTimeout(() => { isLong = true; hear(t('pjAsmBusy', counts())); }, 1000);
    for (let row = nextRow(); row; row = nextRow()) await buildRow(row);
    clearTimeout(sign);
    clearTimeout(voice);
    isBuilding = false;
    $('asmBusy').hidden = true;
    if (isStopped) return; // that was said at the press
    if (failed.size) hear(failText()); else if (isLong) hear(t('pjAsmReady'));
  }
  $('asmStop').addEventListener('click', () => {
    const hadFocus = document.activeElement === $('asmStop');
    isStopped = true;
    late = building;
    isSlow = false;
    $('asmBusy').hidden = true;
    drawTexts();
    stop(asked);
    hear(t('pjAsmStopped', counts()));
    if (hadFocus) $('asmRetry').focus();
  });
  $('asmRetry').addEventListener('click', (e) => {
    if (e.detail > 1) return; // the second click of a double click on Stop
    isStopped = false;
    tryAgain();
    build();
  });
  function tryAgain() {
    failed.clear();
    drawOutline();
    drawTexts();
    stage.requestFrame();
  }

  // ---------------- camera ----------------
  /** Nothing is left of a drag that still runs out: a press begins where the camera is, and stays where it leads. */
  function halt() {
    const { controls } = stage, { enableDamping } = controls;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = enableDamping;
  }
  function view(next) {
    if (!stage || !isShown) return;
    kind = next;
    halt();
    // the bar can lie over the picture, on a phone on its side over more than half of it
    const seen = wrap.getBoundingClientRect(), covered = Math.max(0, seen.bottom - bar.getBoundingClientRect().top);
    stage.look(box, VIEWS[next], [MARGIN, MARGIN, Math.max(-0.4, MARGIN - (2 * covered) / seen.height)]);
  }
  /** How near and how far the camera sees goes with its distance, so that the whole board is there and nothing flickers. */
  function setDepth() {
    const { camera, controls } = stage, d = camera.position.distanceTo(controls.target);
    camera.near = Math.max(0.5, d / 100);
    camera.far = d + 3 * box.getSize(new THREE.Vector3()).length() / 2;
    camera.updateProjectionMatrix();
  }
  /** Move the camera from where it is: change(offset, target) gets the way from its target to it. */
  function moveCamera(change) {
    const { camera, controls } = stage;
    kind = null;
    halt();
    const offset = camera.position.clone().sub(controls.target);
    change(offset, controls.target);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }
  const zoom = (factor) => moveCamera((offset) => { offset.multiplyScalar(factor); });
  const turn = ([across, up]) => moveCamera((offset) => {
    const d = offset.length(), around = Math.atan2(offset.y, offset.x) - across * TURN;
    const down = Math.min(Math.PI - POLE, Math.max(POLE, Math.acos(offset.z / d) + up * TURN)); // from straight above
    offset.set(Math.sin(down) * Math.cos(around), Math.sin(down) * Math.sin(around), Math.cos(down)).multiplyScalar(d);
  });
  const move = ([across, up]) => moveCamera((offset, target) => {
    const right = new THREE.Vector3(), upwards = new THREE.Vector3();
    stage.camera.matrix.extractBasis(right, upwards, new THREE.Vector3());
    target.addScaledVector(right, -across * CELL).addScaledVector(upwards, -up * CELL);
  });

  // ---------------- buttons of the camera ----------------
  const does = $('asmDoes').querySelectorAll('button');
  let turns = true;
  const setDoes = (what) => { turns = what === 'turn'; choose(does, (b) => b.dataset.v === what); };
  for (const b of does) b.addEventListener('click', () => setDoes(b.dataset.v));
  arrows($('asmDoes'), () => does);
  setDoes('turn');

  let held = 0, hasRepeated = false; // the button under the pointer
  const letGo = () => clearTimeout(held);
  /** A button that goes on while it is held down. The click at the end of that is not one more; a key repeats by itself. */
  function onHold(button, act) {
    const again = () => { hasRepeated = true; act(); if (isShown) held = setTimeout(again, AGAIN); };
    button.addEventListener('pointerdown', (e) => {
      letGo();
      hasRepeated = false;
      if (e.button === 0) held = setTimeout(again, WAIT);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, letGo);
    button.addEventListener('contextmenu', (e) => e.preventDefault()); // a finger that stays asks for it
    button.addEventListener('click', (e) => { if (!hasRepeated || !e.detail) act(); });
  }
  window.addEventListener('blur', letGo); // released over another window, a press ends without an event here
  for (const b of bar.querySelectorAll('[data-view]')) b.addEventListener('click', () => view(b.dataset.view));
  for (const b of bar.querySelectorAll('[data-way]')) onHold(b, () => (turns ? turn : move)(WAYS[b.dataset.way]));
  onHold($('asmOut'), () => zoom(ZOOM));
  onHold($('asmIn'), () => zoom(1 / ZOOM));

  // ---------------- beginning ----------------
  function makeStage() {
    stage = views.createStage(wrap, { onSize: () => { if (kind) view(kind); } });
    const { renderer, controls, sun, fill } = stage, still = matchMedia('(prefers-reduced-motion: reduce)');
    renderer.domElement.setAttribute('role', 'img');
    // the lamp is on the side of the parts, at the upper left of the plan
    sun.position.set(-0.7, -0.9, -1);
    sun.intensity = 2.7;
    fill.position.set(0.9, 0.5, -0.5);
    controls.minDistance = 2 * CELL;
    controls.maxDistance = 1000 * CELL; // or a zoom that goes on would lose the board for good
    controls.addEventListener('change', setDepth);
    controls.addEventListener('start', () => { kind = null; });
    const setDamping = () => { controls.enableDamping = !still.matches; };
    still.addEventListener('change', setDamping);
    setDamping();
  }
  /** The message in the place of the view. It is read aloud when its text changes, so it comes after the box is shown. */
  function showNoGl() {
    area.classList.add('flat');
    wrap.replaceChildren(); // it can fail after its canvas was added
    bar.hidden = true;
    $('asmNoGl').hidden = false;
    setTimeout(() => { say($('asmNoGlTitle'), t('noGlTitle')); say($('asmNoGlText'), t('pjNoGlText')); }, 100);
  }

  return {
    /** Show the project, also after a change of it, of the language or of the theme. */
    show(nextProject, nextLayout) {
      const isOpened = !isShown;
      isShown = true;
      area.hidden = false;
      if (can3d && !stage) try { makeStage(); } catch (e) { console.error(e); can3d = false; stage = null; }
      if (!can3d) { showNoGl(); return; }
      if (nextProject !== project) {
        isStopped = false;
        project = nextProject; layout = nextLayout;
        drawRows();
      }
      if (isOpened && !isStopped) failed.clear();
      const { cols, rows: count } = project.board, size = `${cols} ${count}`;
      if (size !== framed) {
        framed = size;
        drawBoard(project.board);
        view('iso');
      }
      drawOutline();
      drawColours();
      drawTexts();
      build();
      if (isOpened && isSlow) hear(slowText()); // it was not said while the view was hidden
    },
    /** Another view is shown: nothing more is asked for, and what is ready stays. */
    hide() {
      isShown = false;
      area.hidden = true;
    },
    /** 1, 2 and 3 are the fixed views, as in the editor. */
    key(key) { if ('123'.includes(key)) view(['iso', 'front', 'top'][key - 1]); },
  };
}
