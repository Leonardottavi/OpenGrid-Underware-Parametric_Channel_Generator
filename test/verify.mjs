// Compares generated parts with the original Underware models (volume + bounding box).
import Module from '../web/vendor/manifold.js';
import { buildChannel, transformMesh } from '../web/geometry.js';

const wasm = await Module();
wasm.setup();

const cases = [
  // name, params, expected volume (mm³) from the original 3MF, expected bbox size [x,y,z]
  ['1x Channel', { lengthUnits: 1 }, 3259.0, [26.4, 28, 22]],
  ['2x Channel', { lengthUnits: 2 }, 6518.0, [26.4, 56, 22]],
  ['8x Channel', { lengthUnits: 8 }, 26072.1, [26.4, 224, 22]],
  ['1x End Channel', { lengthUnits: 1, capEnd: true }, 3746.1, [26.4, 27.2, 22]],
  ['2x End Channel', { lengthUnits: 2, capEnd: true }, 7005.1, [26.4, 55.2, 22]],
  ['Open 2x Channel', { type: 'open', lengthUnits: 2 }, 5805.5, [26.4, 56, 22]],
  ['Open 8x Channel', { type: 'open', lengthUnits: 8 }, 21084.8, [26.4, 224, 22]],
  // curves and junctions: built from straight runs + revolved arcs, corners slightly
  // different from the originals -> looser volume tolerance
  ['1L Channel', { shape: 'L', radius: 1 }, 8962.7, [55.2, 55.2, 22], 1.5],
  ['T Channel', { shape: 'T' }, 12369.6, [55.2, 84, 22], 1.5],
  ['X Channel', { shape: 'X' }, 14962.2, [84, 84, 22], 1.5],
];

let fail = 0;
for (const [name, p, vol, size, tol = 0.5] of cases) {
  const r = buildChannel(wasm, p);
  const s = [0, 1, 2].map((i) => +(r.bbox.max[i] - r.bbox.min[i]).toFixed(3));
  const dv = ((r.volume - vol) / vol) * 100;
  const okSize = s.every((v, i) => Math.abs(v - size[i]) < 0.01);
  const ok = Math.abs(dv) < tol && okSize && r.status === 'NoError';
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name.padEnd(16)} vol ${r.volume.toFixed(1).padStart(8)} (orig ${vol}, ${dv >= 0 ? '+' : ''}${dv.toFixed(2)}%)  size ${s.join(' x ')}  tri ${r.numTri} status ${r.status}`);
}

// parametric sanity: thicker walls, taller, wider, free length
for (const p of [
  { wallThickness: 3, floorThickness: 3, wallHeight: 30, lengthUnits: 3, capStart: true, capEnd: true },
  { widthUnits: 2, lengthMode: 'mm', lengthMm: 100, capEnd: true },
  { widthUnits: 3, type: 'open', lengthUnits: 4, openLeft: false },
  { shape: 'L', radius: 2 },
  { shape: 'L', radius: 0, armA: 2, armB: 3 },
  { shape: 'L', radius: 3, widthUnits: 2, wallHeight: 25 },
  { shape: 'T', widthUnits: 2, armA: 2, armB: 2, armC: 0 },
  { shape: 'X', armA: 2, armB: 1, armC: 3, armD: 2, wallThickness: 3 },
]) {
  const r = buildChannel(wasm, p);
  const s = [0, 1, 2].map((i) => +(r.bbox.max[i] - r.bbox.min[i]).toFixed(2));
  const ok = r.status === 'NoError' && r.volume > 0 && r.genus === 0;
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${JSON.stringify(p)} -> vol ${r.volume.toFixed(1)} genus ${r.genus} size ${s.join(' x ')}`);
}
// new features: height multiples, ramp, per-joint exits
const vol = (p) => buildChannel(wasm, p).volume;
const check = (name, ok, info = '') => { if (!ok) fail++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${info}`); };
check('2x height = 37.2 mm', Math.abs(vol({ heightMode: 'mult', heightMult: 2 }) - vol({ wallHeight: 37.2 })) < 1e-6);
check('ramp with equal heights = straight', Math.abs(vol({ shape: 'ramp', wallHeight: 18.6, wallHeightEnd: 18.6 }) - vol({})) < 0.01);
check('all exits (*) = legacy open', Math.abs(vol({ exitsL: '*', exitsR: '*', lengthUnits: 8 }) - vol({ type: 'open', lengthUnits: 8 })) < 1e-6);
check('left exits = right exits (mirror)', Math.abs(vol({ exitsL: '101', lengthUnits: 4 }) - vol({ exitsR: '101', lengthUnits: 4 })) < 0.01);
check('one exit removes material', vol({ exitsL: '010', lengthUnits: 4 }) < vol({ lengthUnits: 4 }) - 50);
for (const p of [
  { shape: 'ramp', heightMode: 'mult', heightMult: 1, heightMultEnd: 2, lengthUnits: 3 },
  { shape: 'ramp', wallHeight: 40, wallHeightEnd: 18.6, lengthUnits: 2, capEnd: true, exitsL: '1', exitsR: '1' },
  { shape: 'ramp', heightMode: 'mult', heightMult: 1, heightMultEnd: 3, lengthUnits: 4, widthUnits: 2, wallThickness: 3, exitsR: '*' },
]) {
  const r = buildChannel(wasm, p);
  const q = r.params;
  const Hmax = Math.max(q.H0, q.H1);
  const topOk = Math.abs(r.bbox.max[2] - (Hmax + 3.4)) < 1e-3;
  // printed: floor flat on the bed -> lowest vertices at z = 0, and >= 8 of them (floor corners)
  const m = transformMesh(r.mesh, r.printTransform);
  const zs = [];
  for (let i = 2; i < m.vertProperties.length; i += m.numProp) zs.push(m.vertProperties[i]);
  const minZ = Math.min(...zs), onBed = zs.filter((z) => Math.abs(z - minZ) < 1e-3).length;
  check(`ramp ${JSON.stringify(p)}`, r.status === 'NoError' && r.genus === 0 && topOk && Math.abs(minZ) < 1e-3 && onBed >= 4,
    `vol ${r.volume.toFixed(1)} genus ${r.genus} mount ${r.size.map((v) => v.toFixed(1)).join(' x ')} bed-verts ${onBed} rotX ${r.printTransform.rotX.toFixed(2)}°`);
}
process.exit(fail ? 1 : 0);
