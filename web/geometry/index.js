// Underware for openGrid – parametric geometry. Pure module: pass in an initialised manifold-3d instance.
// Coordinates ("mount frame"): Z = up, the latches at the top of the walls clip onto the Underware
// snaps mounted in the openGrid tiles (pitch 28 mm), the outer face of the floor is at the bottom.
import { LATCH_TOP, clampParams, hookSpan } from './params.js';
import { buildBridge, buildChannelPart, buildHub, buildReducer } from './channels.js';
export { CELL_SHAPES, cellOpenings, channelLayout, reducerWalls, wallCells, wallJoints } from './channels.js';
import { buildHolder, buildHook, buildWinder, holderLayout, winderLayout } from './accessories.js';
import { finish, makeKit } from './kit.js';

export { BASE_HEIGHT, EXIT_HALF, SHAPES, DEFAULTS, clampParams, armWidth, armRoom, snapShift, reducerPatch, exitJoints, openCells, holderDz, holderWi, holderWindowW, holderWindowL, holderWindowSpan, holderWindowMax, HOLDER_WIN_MIN, HOLDER_MAX_CELLS, HOLDER_MAX_LEN, holderSlotMask, holderMaxSlots, partDz, snapCols, snapRowZs, snapRails, slotZ, slotZRange } from './params.js';
export { hookLayout, holderLayout, winderLayout, snapPlan, snapPatch, toggleSnap } from './accessories.js';

export function describe(p) {
  const q = p.__clamped ? p : clampParams(p);
  if (q.shape === 'winder') {
    const L = winderLayout(q);
    return { winder: true, turns: L.turns, turnLen: L.turnLen, capacity: L.capacity, slots: L.snaps, pocket: [L.m, L.h] };
  }
  if (q.shape === 'holder') {
    const L = holderLayout(q);
    return { holder: true, inner: [L.Wi, L.Hi], outer: [L.W, L.Yt], slots: L.snaps };
  }
  if (q.shape === 'hook') {
    const n = q.hookGrooves, t = q.hookWall;
    const slot = (hookSpan(q) - (n - 1) * t) / n;
    return { hook: true, gap: q.hookGap, innerHeight: q.hookInner, slotWidth: slot };
  }
  const halfOf = (cells) => (cells * q.pitch) / 2 - q.edgeGap;
  const Xo = halfOf(q.widthUnits), narrowest = q.shape === 'reducer' ? halfOf(q.narrowUnits) : Xo;
  const Hmin = Math.min(q.H0, q.H1), Hmax = Math.max(q.H0, q.H1);
  return {
    outerWidth: 2 * Xo,
    innerWidth: 2 * (narrowest - q.wallThickness),
    heights: [q.H0, q.H1],
    totalHeight: Hmax + (q.latches ? LATCH_TOP : 0),
    cableHeight: [Hmin - q.floorThickness, Hmax - q.floorThickness],
  };
}

export function buildPart(wasm, params) {
  const q = clampParams(params);
  const k = makeKit(wasm);
  try {
    if (q.shape === 'hook') return finish(k, buildHook(k, q), q);
    if (q.shape === 'holder') return finish(k, buildHolder(k, q), q);
    if (q.shape === 'winder') return finish(k, buildWinder(k, q), q);
    if (q.shape === 'bridge') return finish(k, buildBridge(k, q), q);
    if (q.shape === 'reducer') return finish(k, buildReducer(k, q), q);
    if (q.shape === 'hub') return finish(k, buildHub(k, q), q);
    return buildChannelPart(k, q);
  } catch (e) {
    k.free();
    throw e;
  }
}

/** Apply a print transform ({rotX deg, dz}) to a mesh, returning a plain mesh object. */
export function transformMesh(mesh, xf) {
  if (!xf) return mesh;
  const { vertProperties: vp, numProp: np } = mesh;
  const a = xf.rotX * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const out = new Float32Array(vp.length);
  for (let i = 0; i < vp.length; i += np) {
    const y = vp[i + 1], z = vp[i + 2];
    out[i] = vp[i];
    out[i + 1] = y * c - z * s;
    out[i + 2] = y * s + z * c + xf.dz;
    for (let k = 3; k < np; k++) out[i + k] = vp[i + k];
  }
  return { vertProperties: out, triVerts: mesh.triVerts, numProp: np };
}

export const buildChannel = buildPart;
