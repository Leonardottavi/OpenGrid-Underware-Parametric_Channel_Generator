// Small offscreen renderer for the gallery and print-list pictures (real geometry, transparent background).
import * as THREE from 'three';
import { toGeometry } from './viewer.js';

let renderer, scene, camera, material, edgeMat;
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

function setup() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(360, 270, false);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(28, 360 / 270, 0.5, 6000);
  camera.up.set(0, 0, 1);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445048, 1.7));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(-1, -1.6, 2.4);
  scene.add(sun);
  material = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  edgeMat = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 });
}

/** PNG data URL of a build result, seen from the usual 3/4 view. */
export function thumbnail(result) {
  if (!renderer) setup();
  material.color.set(cssVar('--model'));
  const { flat, indexed } = toGeometry(result.mesh);
  const mesh = new THREE.Mesh(flat, material);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(indexed, 25), edgeMat);
  const group = new THREE.Group();
  group.add(mesh, edges);
  if (result.printTransform) group.rotation.x = THREE.MathUtils.degToRad(result.printTransform.rotX);
  scene.add(group);
  const b = new THREE.Box3().setFromObject(mesh), c = b.getCenter(new THREE.Vector3());
  // fit the bounding sphere in the view
  const r = b.getBoundingSphere(new THREE.Sphere()).radius;
  const d = r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.92;
  camera.position.copy(c).add(new THREE.Vector3(0.95, -1.15, 0.9).normalize().multiplyScalar(d));
  camera.lookAt(c);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(group);
  flat.dispose(); indexed.dispose(); edges.geometry.dispose();
  return url;
}
