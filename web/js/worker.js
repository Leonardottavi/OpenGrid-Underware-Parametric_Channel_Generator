// Geometry worker: builds parts off the main thread, so the interface never freezes.
// Request: { id, params }  ->  reply: { id, result } or { id, error }. The mesh arrays are transferred.
import Module from '../vendor/manifold.js';
import { buildPart, describe } from '../geometry.js';

const ready = Module().then((m) => { m.setup(); return m; });

self.onmessage = async ({ data: { id, params } }) => {
  let wasm;
  try {
    wasm = await ready;
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e), fatal: true });
    return;
  }
  try {
    const t0 = performance.now();
    const r = buildPart(wasm, params);
    const { vertProperties, triVerts, numProp } = r.mesh;
    const mesh = { vertProperties: new Float32Array(vertProperties), triVerts: new Uint32Array(triVerts), numProp };
    const result = {
      mesh, volume: r.volume, size: r.size, bbox: { min: [...r.bbox.min], max: [...r.bbox.max] },
      numTri: r.numTri, genus: r.genus, status: r.status, printTransform: r.printTransform,
      params: r.params, info: describe(r.params), ms: performance.now() - t0,
    };
    self.postMessage({ id, result }, [mesh.vertProperties.buffer, mesh.triVerts.buffer]);
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) });
  }
};
