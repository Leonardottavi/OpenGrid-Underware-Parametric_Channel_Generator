// Geometry worker: builds parts off the main thread, so the interface never freezes.
// Request: { id, params }  ->  reply: { id, result } or { id, error }. The mesh arrays are transferred.
// With outline: true in the request, the result also has outline: rings [[x, y], ...] of the part seen from above in
// printing position, holes included, in mm from the front left corner of its box; null when it could not be made.
// An error has fatal: true when the engine could not be loaded. Any reply has broken: true when the engine crashed or
// threw a C++ exception, which arrives as a bare number: this worker is of no more use.
import Module from '../vendor/manifold.js';
import { buildPart, describe, transformMesh } from '../geometry.js';

const ready = Module().then((m) => { m.setup(); return m; });
const isBroken = (e) => typeof e === 'number' || e instanceof WebAssembly.RuntimeError; // its memory can be damaged

const OUTLINE_OFF = 0.3; // mm the outline may be off: it is for a drawing
/** The outline of a finished mesh. */
function outlineOf(wasm, { mesh, printTransform }) {
  const garbage = [], keep = (solid) => { garbage.push(solid); return solid; };
  try {
    const surface = new wasm.Mesh(transformMesh(mesh, printTransform));
    surface.merge();
    const solid = keep(new wasm.Manifold(surface)), { min: [x0, y0] } = solid.boundingBox();
    const rings = keep(keep(solid.project()).simplify(OUTLINE_OFF)).toPolygons();
    return rings.length ? rings.map((ring) => ring.map(([x, y]) => [x - x0, y - y0])) : null;
  } finally {
    for (const solid of garbage) solid.delete();
  }
}

self.onmessage = async ({ data }) => {
  const { id } = data;
  let wasm;
  try {
    wasm = await ready;
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e), fatal: true });
    return;
  }
  try {
    const t0 = performance.now();
    const r = buildPart(wasm, data.params);
    if (r.status !== 'NoError') throw new Error(`invalid mesh (${r.status})`); // it must not reach a print file
    const { vertProperties, triVerts, numProp } = r.mesh;
    const mesh = { vertProperties: new Float32Array(vertProperties), triVerts: new Uint32Array(triVerts), numProp };
    const result = {
      mesh, volume: r.volume, size: r.size, bbox: { min: [...r.bbox.min], max: [...r.bbox.max] },
      numTri: r.numTri, genus: r.genus, status: r.status, printTransform: r.printTransform,
      params: r.params, info: describe(r.params), ms: performance.now() - t0,
    };
    let broken = false;
    if (data.outline) {
      try { result.outline = outlineOf(wasm, result); } catch (e) { result.outline = null; broken = isBroken(e); }
    }
    self.postMessage({ id, result, ...(broken && { broken }) }, [mesh.vertProperties.buffer, mesh.triVerts.buffer]);
  } catch (e) {
    self.postMessage({ id, error: typeof e === 'number' ? `engine exception (${e})` : String(e?.message || e), ...(isBroken(e) && { broken: true }) });
  }
};
