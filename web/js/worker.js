// Geometry worker: builds parts off the main thread, so the interface never freezes.
// Request: { id, params }  ->  reply: { id, result } or { id, error }. The mesh arrays are transferred.
// An error has fatal: true when the engine could not be loaded, broken: true when it crashed or threw a C++
// exception, which arrives as a bare number: this worker is of no more use.
import Module from '../vendor/manifold.js';
import { buildPart, describe } from '../geometry.js';

const ready = Module().then((m) => { m.setup(); return m; });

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
    self.postMessage({ id, result }, [mesh.vertProperties.buffer, mesh.triVerts.buffer]);
  } catch (e) {
    const thrown = typeof e === 'number';
    const broken = thrown || e instanceof WebAssembly.RuntimeError; // its memory can be damaged
    self.postMessage({ id, error: thrown ? `engine exception (${e})` : String(e?.message || e), ...(broken && { broken }) });
  }
};
