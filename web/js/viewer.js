// 3D preview: the part, the openGrid cell grid, dimension lines and two orientations:
//  - "print": as in the exported file (ramps tilted with the floor on the bed);
//  - "mount": as it hangs under the openGrid board (accessories turned so their plate faces up).
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';

const MOUNT_TURNED = new Set(['hook', 'holder', 'winder']);
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/** manifold mesh -> flat-shaded three.js geometry (+ the indexed one for the edges) */
export function toGeometry(mesh) {
  const { vertProperties: vp, triVerts: tv, numProp: np } = mesh;
  const pos = new Float32Array((vp.length / np) * 3);
  for (let i = 0, j = 0; i < vp.length; i += np, j += 3) { pos[j] = vp[i]; pos[j + 1] = vp[i + 1]; pos[j + 2] = vp[i + 2]; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(tv), 1));
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return { flat, indexed: g };
}

/** Stands in for the viewer where 3D cannot be shown: the same methods, each doing nothing. */
export const noViewer = () => ({
  show() {}, setMode() {}, getMode: () => 'print', setGrid() {}, setDims() {}, frame() {}, marker() {}, applyTheme() {}, screenshot: () => '',
});

export function createViewer(wrap, { onPick, onHover } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  wrap.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 6000);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;

  const hemi = new THREE.HemisphereLight(0xffffff, 0x404a44, 1.5);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  const fill = new THREE.DirectionalLight(0xffffff, 0.55);
  fill.position.set(220, 160, 60);
  scene.add(hemi, sun, sun.target, fill);

  const material = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2 });
  const markerMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false });
  const shadowMat = new THREE.ShadowMaterial({ opacity: 0.18 });
  const boardMat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.32, roughness: 0.8, depthWrite: false, side: THREE.DoubleSide });
  const gridMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.9 });
  const dimMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.9, depthTest: false });

  const modelGroup = new THREE.Group();   // carries the orientation (print / mount)
  scene.add(modelGroup);
  const marker = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), markerMat);
  marker.visible = false;
  modelGroup.add(marker);
  let markerKey = ''; // the marker on screen, '' for none
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
  ground.receiveShadow = true;
  scene.add(ground);
  let meshObj = null, edgeObj = null, gridObj = null, boardObj = null, dimObj = null;
  const labels = document.createElement('div');
  labels.className = 'dimlabels';
  wrap.appendChild(labels);

  let mode = 'print', showGrid = true, showDims = false;
  let current = null; // { result, gridOx }

  function applyTheme() {
    renderer.setClearColor(new THREE.Color(cssVar('--view')));
    material.color.set(cssVar('--model'));
    markerMat.color.set(cssVar('--exit'));
    gridMat.color.set(cssVar('--grid'));
    boardMat.color.set(cssVar('--board'));
    dimMat.color.set(cssVar('--dim'));
    const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
    edgeMat.opacity = dark ? 0.4 : 0.18;
    shadowMat.opacity = dark ? 0.35 : 0.16;
    requestFrame();
  }

  let sized = false;
  function resize() {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return; // hidden: a camera set for no size has no place, and keeps none
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!sized) { sized = true; frame('iso', true); } // a part that came before there was a size
    requestFrame();
  }
  new ResizeObserver(resize).observe(wrap);

  const box = () => new THREE.Box3().setFromObject(meshObj ?? modelGroup);

  function orient() {
    const r = current?.result;
    if (!r) return;
    modelGroup.rotation.set(0, 0, 0);
    modelGroup.position.set(0, 0, 0);
    if (mode === 'print' && r.printTransform) {
      modelGroup.rotation.x = THREE.MathUtils.degToRad(r.printTransform.rotX);
      modelGroup.position.z = r.printTransform.dz;
    } else if (mode === 'mount' && MOUNT_TURNED.has(r.params.shape)) {
      modelGroup.rotation.x = Math.PI / 2; // profile Y (towards the board) -> up
    }
    modelGroup.updateMatrixWorld(true);
    const b = box();
    if (mode === 'mount' && MOUNT_TURNED.has(r.params.shape)) {
      modelGroup.position.z = -b.min.z; modelGroup.updateMatrixWorld(true);
    }
    decorate();
  }

  function decorate() {
    for (const o of [gridObj, boardObj, dimObj]) if (o) { scene.remove(o); o.geometry?.dispose(); o.traverse?.((c) => c.geometry?.dispose()); }
    gridObj = boardObj = dimObj = null;
    const r = current.result, P = r.params.pitch, b = box();
    const ox = current.gridOx;
    const x0 = Math.floor((b.min.x - ox) / P - 2) * P + ox, x1 = Math.ceil((b.max.x - ox) / P + 2) * P + ox;
    const y0 = Math.floor(b.min.y / P - 2) * P, y1 = Math.ceil(b.max.y / P + 2) * P;
    const lines = (z) => {
      const pts = [];
      for (let x = x0; x <= x1 + 1e-6; x += P) pts.push(x, y0, z, x, y1, z);
      for (let y = y0; y <= y1 + 1e-6; y += P) pts.push(x0, y, z, x1, y, z);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      return new THREE.LineSegments(g, gridMat);
    };
    if (mode === 'print') {
      gridObj = lines(-0.05);
      gridObj.visible = showGrid;
      scene.add(gridObj);
      ground.visible = true;
    } else {
      // translucent openGrid board just above the part, with the cell lines on its underside
      const top = b.max.z + 0.6, th = 6.8;
      boardObj = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, th), boardMat);
      slab.position.set((x0 + x1) / 2, (y0 + y1) / 2, top + th / 2);
      boardObj.add(slab, lines(top - 0.02));
      scene.add(boardObj);
      ground.visible = false;
    }
    // soft shadow on the bed
    const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    const span = Math.max(s.x, s.y, 60) * 3;
    ground.scale.set(span, span, 1);
    ground.position.set(c.x, c.y, b.min.z - 0.3);
    sun.position.set(c.x - span * 0.25, c.y - span * 0.4, b.max.z + span * 0.8);
    sun.target.position.copy(c);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -span / 2; sc.right = sc.top = span / 2; sc.near = 1; sc.far = span * 3;
    sc.updateProjectionMatrix();
    buildDims(b);
    requestFrame();
  }

  // dimension lines along three edges of the bounding box, with HTML labels
  let dimLabels = [];
  function buildDims(b) {
    labels.replaceChildren();
    dimLabels = [];
    if (!showDims) return;
    const s = b.getSize(new THREE.Vector3()), o = Math.max(4, Math.max(s.x, s.y, s.z) * 0.06);
    const { min, max } = b;
    const segs = [
      [[min.x, min.y - o, min.z], [max.x, min.y - o, min.z], s.x],
      [[max.x + o, min.y, min.z], [max.x + o, max.y, min.z], s.y],
      [[max.x + o, min.y - o, min.z], [max.x + o, min.y - o, max.z], s.z],
    ];
    const pts = [];
    for (const [a, c, len] of segs) {
      pts.push(...a, ...c);
      const el = document.createElement('span');
      el.textContent = `${+len.toFixed(1)} mm`;
      labels.appendChild(el);
      dimLabels.push({ el, p: new THREE.Vector3((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2) });
    }
    // ticks at the ends
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    dimObj = new THREE.LineSegments(g, dimMat);
    dimObj.renderOrder = 10;
    scene.add(dimObj);
  }
  const v = new THREE.Vector3();
  function placeLabels() {
    if (!dimLabels.length) return;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    for (const { el, p } of dimLabels) {
      v.copy(p).project(camera);
      el.style.transform = `translate(-50%, -50%) translate(${(v.x + 1) / 2 * w}px, ${(1 - v.y) / 2 * h}px)`;
      el.hidden = v.z > 1;
    }
  }

  let framedKey = '';
  function frame(kind = 'iso', force = false) {
    if (!meshObj) return;
    const b = box(), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
    const size = Math.max(sz.x, sz.y, sz.z);
    const key = `${mode}:${Math.round(size / 20)}`;
    if (!force && key === framedKey) return;
    framedKey = key;
    const rad = b.getBoundingSphere(new THREE.Sphere()).radius;
    const fit = Math.min(camera.fov, camera.fov * camera.aspect) / 2;
    const d = rad / Math.sin(THREE.MathUtils.degToRad(fit)) * 1.08 + 10;
    const below = mode === 'mount' ? -1 : 1; // mounted parts are seen from under the desk
    const dirs = { iso: [0.9, -1.1, 0.85 * below], front: [0, -1, 0.0001 * below], top: [0.0001, -0.0001, below] };
    camera.position.copy(c).add(new THREE.Vector3(...dirs[kind]).normalize().multiplyScalar(d));
    controls.target.copy(c);
    controls.update();
  }

  // Drawing on demand: whatever changes the picture calls requestFrame(), and the loop sleeps in between.
  const SETTLE = 60; // updates that spend the damping: 0.88^60 leaves less than a thousandth of it
  let pending = 0, stale = false, settling = 0;
  const wake = () => { pending ||= requestAnimationFrame(loop); };
  function requestFrame() { stale = true; wake(); }
  function settle() { settling = SETTLE; wake(); }
  function loop() {
    pending = 0;
    controls.update(); // emits 'change' if the camera moved
    if (stale) {
      stale = false;
      renderer.render(scene, camera);
      placeLabels();
    }
    if (settling > 0) { settling--; wake(); }
  }
  controls.addEventListener('change', () => { requestFrame(); settle(); });

  // picking (side exits): reports the hit point in the part's own frame
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function hit(ev) {
    if (!meshObj) return null;
    const rc = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const i = raycaster.intersectObject(meshObj, false)[0];
    return i ? modelGroup.worldToLocal(i.point.clone()) : null;
  }
  let downAt = null;
  const el = renderer.domElement;
  // three has rebuilt its own state by now, all but the clear colour
  el.addEventListener('webglcontextrestored', applyTheme);
  el.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
  el.addEventListener('pointermove', (e) => {
    // a drag against a pole emits no 'change' but stores damping, which would hold back the way out
    if (e.buttons) settle();
    else if (onHover) el.style.cursor = onHover(hit(e)) ? 'pointer' : '';
  });
  el.addEventListener('pointerleave', () => onHover?.(null));
  el.addEventListener('pointerup', (e) => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
    const p = hit(e);
    if (p) onPick?.(p);
  });

  applyTheme();
  resize();

  return {
    show(result, gridOx = 0) {
      const { flat, indexed } = toGeometry(result.mesh);
      if (meshObj) { modelGroup.remove(meshObj); meshObj.geometry.dispose(); }
      if (edgeObj) { modelGroup.remove(edgeObj); edgeObj.geometry.dispose(); }
      meshObj = new THREE.Mesh(flat, material);
      meshObj.castShadow = true;
      edgeObj = new THREE.LineSegments(new THREE.EdgesGeometry(indexed, 25), edgeMat);
      indexed.dispose();
      modelGroup.add(meshObj, edgeObj);
      current = { result, gridOx };
      orient();
      frame('iso');
    },
    setMode(m) { mode = m; if (current) { orient(); frame('iso', true); } },
    getMode: () => mode,
    setGrid(on) { showGrid = on; if (gridObj) gridObj.visible = on; requestFrame(); },
    setDims(on) { showDims = on; if (current) decorate(); },
    frame,
    marker(m) {
      const key = m ? [...m.scale, ...m.pos].join() : '';
      if (key === markerKey) return; // every pointer move over the part comes here
      markerKey = key;
      marker.visible = !!m;
      if (m) { marker.scale.set(...m.scale); marker.position.set(...m.pos); }
      requestFrame();
    },
    applyTheme() { applyTheme(); if (current) decorate(); },
    screenshot() {
      renderer.render(scene, camera); // show() only prepares the scene: the canvas can still hold the previous part
      return renderer.domElement.toDataURL('image/png');
    },
  };
}
