// Compares generated parts with the original Underware models (volume + bounding box).
import Module from '../web/vendor/manifold.js';
import { buildChannel, transformMesh, describe, holderLayout, winderLayout, clampParams, SHAPES, partDz, slotZ, slotZRange, snapRowZs, snapPlan, toggleSnap } from '../web/geometry.js';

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
  // offsets, Y junctions, open pieces, hub, bridges, hooks
  ['S left', { shape: 'S' }, 11406.9, [54.4, 84, 22]],
  ['Z left', { shape: 'S', pathStyle: 'straight' }, 10921.3, [54.4, 84, 22]],
  ['Round 1Y left', { shape: 'Y' }, 14696.0, [54.4, 84, 22], 1.5],
  ['Straight 1Y left', { shape: 'Y', pathStyle: 'straight' }, 14249.3, [54.4, 84.1, 22], 1.5],
  ['Round 2Y', { shape: 'Y', yBranches: 'both', yMain: false }, 17161.0, [82.4, 84, 22]],
  ['Straight 2Y', { shape: 'Y', yBranches: 'both', yMain: false, pathStyle: 'straight' }, 16662.4, [82.4, 84, 22]],
  ['Open T', { lengthUnits: 3, opensL: '010' }, 9110.6, [27.2, 84, 22]],
  ['Open X', { lengthUnits: 3, opensL: '010', opensR: '010' }, 8444.2, [28, 84, 22]],
  ['Open Y', { lengthUnits: 2, opensL: '01', opensR: '01', capEnd: true }, 5851.6, [28, 55.2, 22], 1],
  ['Open L left', { lengthUnits: 2, cornerEnd: 'left' }, 5703.8, [27.2, 55.2, 22]],
  // the original hub latches stand 0.2 mm taller -> looser size tolerance
  ['Extreme X (hub)', { shape: 'hub' }, 2901.4, [28, 28, 22.2], 2.5, 0.25],
  ['2x bridge', { shape: 'bridge', bridgeCross: 2 }, 16292.2, [26.4, 112, 40.6]],
  ['Full open bridge', { shape: 'bridge', bridgeCross: 2, bridgeHalf: true }, 8146.1, [26.4, 56, 40.6]],
  ['Hook single 1W', { shape: 'hook' }, 9484.6, [28, 27.4, 28], 1],
  ['Hook single 2W', { shape: 'hook', hookCells: 2, hookMount: 2 }, 16731.3, [56, 27.4, 28], 1],
  ['Hook double 2W', { shape: 'hook', hookCells: 2, hookMount: 2, hookSides: 'double' }, 18394.3, [56, 27.4, 28], 1],
  ['Hook dbl 2W 4g', { shape: 'hook', hookCells: 2, hookMount: 2, hookSides: 'double', hookGrooves: 2 }, 20177.2, [56, 27.4, 28], 1],
  ['Hook dbl 4W 4g', { shape: 'hook', hookCells: 4, hookMount: 2, hookSides: 'double', hookGrooves: 2 }, 27966.8, [112, 27.4, 28], 1],
];

let fail = 0;
for (const [name, p, vol, size, tol = 0.5, sizeTol = 0.15] of cases) {
  const r = buildChannel(wasm, p);
  const s = [0, 1, 2].map((i) => +(r.bbox.max[i] - r.bbox.min[i]).toFixed(3));
  const dv = ((r.volume - vol) / vol) * 100;
  const okSize = s.every((v, i) => Math.abs(v - size[i]) < sizeTol);
  const ok = Math.abs(dv) < tol && okSize && r.status === 'NoError';
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name.padEnd(17)} vol ${r.volume.toFixed(1).padStart(8)} (orig ${vol}, ${dv >= 0 ? '+' : ''}${dv.toFixed(2)}%)  size ${s.join(' x ')}  tri ${r.numTri} status ${r.status}`);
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
  { shape: 'S', offsetDir: 'right', offsetUnits: 2, transUnits: 3, widthUnits: 2 },
  { shape: 'S', pathStyle: 'straight', offsetUnits: 3, transUnits: 2, wallHeight: 30 },
  { shape: 'Y', yBranches: 'both', armA: 0, armC: 2 },
  { shape: 'Y', yBranches: 'right', pathStyle: 'straight', offsetUnits: 2 },
  { lengthUnits: 4, opensL: '*', opensR: '0100', capStart: true },
  { lengthUnits: 3, opensR: '11', cornerEnd: 'right', exitsL: '1' },
  { lengthUnits: 1, cornerEnd: 'left', widthUnits: 2 },
  { shape: 'hub', widthUnits: 2, wallHeight: 30 },
  { shape: 'bridge', bridgeCross: 3, crossHeight: 30, wallThickness: 3 },
  { shape: 'hook', hookCells: 4, hookMount: 1, hookSides: 'double', hookGap: 6, hookInner: 25, hookDepth: 2 },
  { shape: 'hook', hookCells: 3, hookMount: 2, hookGrooves: 3, hookWall: 3 },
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
  // printed: floor flat on the bed -> lowest vertices at z = 0, and at least 4 of them (floor corners)
  const m = transformMesh(r.mesh, r.printTransform);
  const zs = [];
  for (let i = 2; i < m.vertProperties.length; i += m.numProp) zs.push(m.vertProperties[i]);
  const minZ = Math.min(...zs), onBed = zs.filter((z) => Math.abs(z - minZ) < 1e-3).length;
  check(`ramp ${JSON.stringify(p)}`, r.status === 'NoError' && r.genus === 0 && topOk && Math.abs(minZ) < 1e-3 && onBed >= 4,
    `vol ${r.volume.toFixed(1)} genus ${r.genus} mount ${r.size.map((v) => v.toFixed(1)).join(' x ')} bed-verts ${onBed} rotX ${r.printTransform.rotX.toFixed(2)}°`);
}
// holder (sleeve for a power supply): size follows the object, slots fit on the plate
for (const [p, size, slots, genus] of [
  [{ shape: 'holder', holderWidth: 90, holderHeight: 40 }, [97.6, 51.2, 28], 3, 1], // floor opening open at the top: genus 1
  [{ shape: 'holder', holderWidth: 90, holderHeight: 40, holderStop: 'end', holderDepth: 3, holderMount: 2 }, [97.6, 51.2, 84], 2, 2], // floor lip at the top keeps the opening closed
  [{ shape: 'holder', holderStop: 'both', holderStopFrom: 'top', holderStopHeight: 12, holderStopThick: 5, holderDepth: 2 }, [97.6, 51.2, 56], 3, 1],
  [{ shape: 'holder', holderWidth: 30, holderHeight: 12, holderWindow: false, holderWall: 4, holderClear: 0 }, [38, 23.4, 28], 1, 1],
  [{ shape: 'holder', holderWidth: 250, holderHeight: 120 }, [257.6, 131.2, 28], 9, 1],
]) {
  const r = buildChannel(wasm, p);
  const s = r.size.map((v) => +v.toFixed(2));
  const d = describe(p);
  check(`holder ${JSON.stringify(p)}`, r.status === 'NoError' && r.genus === genus && s.every((v, i) => Math.abs(v - size[i]) < 0.01) && d.slots === slots,
    `vol ${r.volume.toFixed(1)} genus ${r.genus} size ${s.join(' x ')} slots ${d.slots}`);
}
{
  const all = holderLayout(clampParams({ shape: 'holder' })).slots;
  const ok = [1, 2, 3].every((n) => holderLayout(clampParams({ shape: 'holder', holderMount: n })).slots.every((x) => all.some((a) => Math.abs(a - x) < 1e-9)));
  check('holder: fewer slots stay on the full-set grid', ok, all.map((x) => x.toFixed(1)).join(', '));
  // floor opening width: wider opening = less material, same outer size; automatic = 10 mm rim each side
  {
    const vol = (w) => buildChannel(wasm, clampParams({ shape: 'holder', holderWindowW: w })).volume;
    const v0 = vol(0), vAuto = vol(71.6), v20 = vol(20), v80 = vol(80);
    check('holder: opening width (auto = 71.6 mm, wider = lighter)', Math.abs(v0 - vAuto) < 1e-6 && v20 > v0 && v80 < v0, [v20, v0, v80].map((v) => v.toFixed(0)).join(' > '));
    const vl = (l) => buildChannel(wasm, clampParams({ shape: 'holder', holderDepth: 3, holderWindowL: l })).volume;
    const l0 = vl(0), lMax = vl(78), l20 = vl(20);
    check('holder: opening length (auto = longest, shorter = heavier)', Math.abs(l0 - lMax) < 1e-6 && l20 > l0, [l20, l0].map((v) => v.toFixed(0)).join(' > '));
  }
  // width in cells: outer width = cells × pitch, slots centred on the cells
  const wc = [1, 2, 4, 9].map((n) => { const L = holderLayout(clampParams({ shape: 'holder', holderWidthMode: 'cells', holderWidthCells: n })); return { n, L }; });
  check('holder: width in cells = cells × 28 mm, slots on cell centres',
    wc.every(({ n, L }) => Math.abs(L.W - n * 28) < 1e-9 && L.slots.every((x) => Math.abs(((x - 14) / 28) - Math.round((x - 14) / 28)) < 1e-9)),
    wc.map(({ L }) => L.W).join(', '));
}
{
  const all = holderLayout(clampParams({ shape: 'holder' })).slots;
  const pick = holderLayout(clampParams({ shape: 'holder', holderSlots: '101' })).slots;
  check('holder: chosen slots 101 = outer positions', pick.length === 2 && pick[0] === all[0] && pick[1] === all[2], pick.join(', '));
  const wide = holderLayout(clampParams({ shape: 'holder', holderWidth: 200, holderSlots: '1000001' }));
  check('holder: wide holder, slots at both ends', wide.slots.length === 2 && Math.abs(wide.slots[1] - wide.slots[0] - 6 * 28) < 1e-9);
  check('holder: empty mask falls back to holderMount', holderLayout(clampParams({ shape: 'holder', holderSlots: '000', holderMount: 1 })).slots[0] === all[1]);
}
{
  const r = buildChannel(wasm, { shape: 'holder', holderDepthMode: 'mm', holderDepthMm: 45 });
  check('holder: free depth 45 mm', r.status === 'NoError' && Math.abs(r.size[2] - 45) < 1e-6, r.size.map((v) => v.toFixed(1)).join(' x '));
  // standard slots: one extra cell of depth adds exactly a full solid cell of profile (no longer slot)
  const v1 = vol({ shape: 'holder', holderWindow: false }), v2 = vol({ shape: 'holder', holderWindow: false, holderDepth: 2 });
  const v3 = vol({ shape: 'holder', holderWindow: false, holderDepth: 3 });
  check('holder: slot length does not grow with depth', Math.abs((v3 - v2) - (v2 - v1)) < 0.5, `${(v2 - v1).toFixed(1)} vs ${(v3 - v2).toFixed(1)}`);
}
check('holder window removes material', vol({ shape: 'holder' }) < vol({ shape: 'holder', holderWindow: false }) - 500);
check('holder stop adds material', vol({ shape: 'holder', holderStop: 'end' }) > vol({ shape: 'holder' }) + 500);
check('holder stop start = end (mirror, no floor opening)', Math.abs(vol({ shape: 'holder', holderWindow: false, holderStop: 'start' }) - vol({ shape: 'holder', holderWindow: false, holderStop: 'end' })) < 0.01);
check('holder legacy stop=true = end', Math.abs(vol({ shape: 'holder', holderStop: true }) - vol({ shape: 'holder', holderStop: 'end' })) < 1e-6);
check('holder taller stop adds material', vol({ shape: 'holder', holderStop: 'end', holderStopHeight: 20 }) > vol({ shape: 'holder', holderStop: 'end' }) + 500);
// cable winder: footprint is a whole number of cells, slots at the cell centres
for (const p of [{}, { winderCells: 2, winderLip: 0 }, { winderCells: 8, winderArm: 80, winderPocket: 30, winderDepth: 3 }, { winderCells: 2, winderThick: 12, winderPocket: 40 }]) {
  const q = { shape: 'winder', ...p };
  const r = buildChannel(wasm, q);
  const d = describe(q);
  const cells = r.params.winderCells;
  const slotsOk = winderLayout(r.params).slots.every((x) => Math.abs(((x - 14) / 28) - Math.round((x - 14) / 28)) < 1e-9);
  check(`winder ${JSON.stringify(p)}`, r.status === 'NoError' && r.genus === 0 && Math.abs(r.size[0] - cells * 28) < 1e-6 && d.slots === cells && slotsOk && d.capacity > 0,
    `vol ${r.volume.toFixed(1)} size ${r.size.map((v) => v.toFixed(1)).join(' x ')} slots ${d.slots} cap ${(d.capacity / 1000).toFixed(2)} m`);
}
check('winder: arms keep 10 mm apart', (() => { const q = clampParams({ shape: 'winder', winderCells: 2, winderPocket: 99 }); return 56 - 2 * (q.winderPocket + q.winderThick) >= 10 - 1e-9; })());
check('winder: chosen slots', describe({ shape: 'winder', winderSlots: '101' }).slots === 2);
// snap slot position along the depth: bottom/top are the standard slot at either end, the middle opens
// towards the nearest end (longer slot), mm positions are kept inside the part
{
  const slotVol = (p) => buildChannel(wasm, p).volume;
  const near = (a, b) => Math.abs(a - b) < 0.05;
  for (const base of [{ shape: 'hook', hookDepth: 2 }]) {
    const top = slotVol(base), bottom = slotVol({ ...base, slotPos: 'bottom' }), center = slotVol({ ...base, slotPos: 'center' });
    check(`slots ${base.shape}: bottom = top, centre longer`, near(top, bottom) && center < top - 10,
      `top ${top.toFixed(1)} bottom ${bottom.toFixed(1)} centre ${center.toFixed(1)}`);
    check(`slots ${base.shape}: mm 14 = bottom`, near(slotVol({ ...base, slotPos: 'mm', slotPosMm: 14 }), bottom));
    const Dz = partDz(clampParams(base));
    check(`slots ${base.shape}: mm at Dz-14 = top`, near(slotVol({ ...base, slotPos: 'mm', slotPosMm: Dz - 14 }), top));
    const r = buildChannel(wasm, { ...base, slotPos: 'mm', slotPosMm: 1 });
    check(`slots ${base.shape}: mm clamped`, r.params.slotPosMm === slotZRange(r.params)[0] && r.genus === buildChannel(wasm, base).genus && r.status === 'NoError');
  }
  check('slots hook, one cell deep: centre and bottom have the volume of top', near(slotVol({ shape: 'hook', slotPos: 'center' }), slotVol({ shape: 'hook' }))
    && near(slotVol({ shape: 'hook', slotPos: 'bottom' }), slotVol({ shape: 'hook' })));
  // in mm the stop still moves by up to 1.85 mm there, and below the middle the slot opens at the bottom
  {
    const { Manifold, Mesh } = wasm;
    /** The end where the slot is open, by the solid: a layer near that end has less material. And the volume. */
    const built = (p) => {
      const { mesh: { numProp, vertProperties, triVerts }, volume } = buildChannel(wasm, { shape: 'hook', ...p });
      const part = new Manifold(new Mesh({ numProp, vertProperties, triVerts }));
      const layer = (z) => { const cube = Manifold.cube([400, 400, 0.4], true), at = cube.translate([0, 0, z]), cut = part.intersect(at), v = cut.volume(); for (const x of [cube, at, cut]) x.delete(); return v; };
      const more = layer(1.5) - layer(26.5);
      part.delete();
      return { open: Math.abs(more) < 1 ? 'neither' : more < 0 ? 'bottom' : 'top', volume };
    };
    const top = built({}), at = (slotPosMm) => built({ slotPos: 'mm', slotPosMm });
    const got = [3, 12.15, 13, 14, 15.85, 30].map((mm) => [mm, at(mm)]), of = new Map(got);
    check('slots hook, one cell deep: the end that is open at 3, 12.15, 13, 14, 15.85 and 30 mm', got.map(([, { open }]) => open).join() === 'bottom,bottom,bottom,top,top,top', got.map(([mm, { open }]) => `${mm} ${open}`).join(', '));
    check('slots hook, one cell deep: 14 mm = top, the others are held between 12.15 and 15.85 mm', top.open === 'top' && near(of.get(14).volume, top.volume)
      && near(of.get(3).volume, of.get(12.15).volume) && near(of.get(30).volume, of.get(15.85).volume) && [12.15, 13, 15.85].every((mm) => !near(of.get(mm).volume, top.volume)),
      `top ${top.volume.toFixed(1)}, ${got.map(([mm, { volume }]) => `${mm} ${volume.toFixed(1)}`).join(', ')}`);
  }
  const sz = slotZ(clampParams({ shape: 'hook', hookDepth: 3, slotPos: 'mm', slotPosMm: 30 }));
  check('slots: mm opens towards the nearest end', sz.zc === 30 && sz.open === -1);
}
// snap rails of holders and winders: snap rows one cell apart from the open end; each column's rail runs from
// the open end down to the stop at its own innermost snap, with its dovetail lips all along
{
  const { Manifold, Mesh } = wasm;
  const zsOf = (p) => snapRowZs(clampParams(p));
  check('rails: snap rows from the open end, one per cell', JSON.stringify(zsOf({ shape: 'holder', holderDepth: 3 })) === '[70,42,14]'
    && zsOf({ shape: 'holder' }).length === 1 && zsOf({ shape: 'holder', holderDepth: 9 }).length === 9
    && JSON.stringify(zsOf({ shape: 'holder', holderDepthMode: 'mm', holderDepthMm: 70 })) === '[56,28]');
  check('rails: lengths clamped to the rows that fit, snap count = sum of the rails',
    clampParams({ shape: 'holder', holderDepth: 2, holderSlots: '919' }).holderSlots === '212'
    && clampParams({ shape: 'holder', holderDepth: 2, holderSlots: '000', holderMount: 1 }).holderSlots === '010'
    && clampParams({ shape: 'winder', winderDepth: 3, winderSlots: 'x2' }).winderSlots === '020'
    && describe({ shape: 'holder', holderDepth: 3 }).slots === 3 && describe({ shape: 'holder', holderDepth: 3, holderSlots: '302' }).slots === 5);
  const tg = (p, i, j) => { const q = clampParams(p); const r = toggleSnap(q, i, j); return r && (r.holderSlots ?? r.winderSlots); };
  check('rails: clicks extend, shorten and remove a rail (one stays)',
    tg({ shape: 'holder', holderDepth: 3, holderSlots: '101' }, 0, 2) === '301' && tg({ shape: 'holder', holderDepth: 3, holderSlots: '301' }, 0, 2) === '201'
    && tg({ shape: 'holder', holderDepth: 3, holderSlots: '101' }, 2, 0) === '100' && tg({ shape: 'holder', holderDepth: 3, holderSlots: '100' }, 0, 0) === null);
  for (const p of [{ shape: 'holder', holderDepth: 3, holderSlots: '302' }, { shape: 'winder', winderDepth: 3, winderSlots: '021' }]) {
    const q = clampParams(p), r = buildChannel(wasm, q), plan = snapPlan(q);
    const part = new Manifold(new Mesh({ numProp: r.mesh.numProp, vertProperties: r.mesh.vertProperties, triVerts: r.mesh.triVerts }));
    const solidAt = (x, y, z) => part.intersect(Manifold.cube([0.4, 0.2, 0.4], true).translate([x, y, z])).volume() > 1e-4;
    const y = plan.Yt - 0.2, ok = [];
    plan.lens.forEach((n, i) => {
      const x = plan.xs[i];
      plan.zs.forEach((z, j) => ok.push(solidAt(x - 8.9, y, z) && solidAt(x + 8.9, y, z) && solidAt(x, plan.Yt - 4, z) === !(j < n)));
      if (n) ok.push(!solidAt(x, plan.Yt - 4, plan.Dz - 0.3) && solidAt(x, plan.Yt - 4, plan.zs[n - 1] - 12.5));
    });
    check(`rails ${p.shape}: each rail runs from the open end to its last snap`, ok.length > 0 && ok.every(Boolean) && r.status === 'NoError', `${ok.filter(Boolean).length}/${ok.length}`);
    part.delete();
  }
}
// switches given as text, as a caller that skips fromHash does: '0', 'false' and '' are off, other text is on
for (const key of ['latches', 'capStart', 'capEnd']) {
  const wrong = [['false', false], ['0', false], ['', false], ['true', true], ['1', true], ['no', true], [false, false], [true, true], [0, false], [1, true]]
    .filter(([value, on]) => !!clampParams({ [key]: value })[key] !== on);
  check(`switch ${key}: text, booleans and numbers`, !wrong.length, wrong.map(([value, on]) => `${JSON.stringify(value)} must be ${on ? 'on' : 'off'}`).join(', '));
}
// reducer: a channel of the same width continues it at each end, and it has a latch wherever a long wall is straight.
// The places of the ends and of the latches are worked out here from the parameters, never asked of the geometry.
{
  const { Manifold, Mesh } = wasm, CELL = 28, GAP = 0.8, NEAR = 0.0005; // NEAR: mm from a joint to a section
  let bin = [];
  const keep = (x) => { bin.push(x); return x; };
  const sweep = () => { for (const x of bin) x.delete(); bin = []; };
  const load = (p) => {
    const r = buildChannel(wasm, p), { numProp, vertProperties, triVerts } = r.mesh;
    return { ...r, solid: new Manifold(new Mesh({ numProp, vertProperties, triVerts })) };
  };
  const box = (from, to) => keep(keep(Manifold.cube(to.map((v, k) => v - from[k]))).translate(from));
  const shared = (a, b) => keep(a.intersect(b)).volume();
  const section = (solid, y) => keep(keep(solid.rotate([90, 0, 0])).slice(y)); // the turn makes y the height
  /** [wide, narrow, place, length] and what else is not as usual -> parameters */
  const params = ([widthUnits, narrowUnits, narrowPlace, lengthUnits], more) => ({ shape: 'reducer', widthUnits, narrowUnits, narrowPlace, lengthUnits, ...more });
  const slants = ([wide, narrow, place]) => ({ left: place > 0, right: place < wide - narrow }); // the long walls that move
  const all = [];
  for (let wide = 2; wide <= 6; wide++) for (let narrow = 1; narrow < wide; narrow++) for (let place = 0; place <= wide - narrow; place++) {
    all.push([wide, narrow, place, place > 0 && place < wide - narrow ? 2 : 1]); // as short as it can be
  }
  const channels = new Map(); // one cell long, by width and thicknesses
  const channel = (widthUnits, more) => {
    const key = JSON.stringify([widthUnits, more]);
    if (!channels.has(key)) channels.set(key, load({ lengthUnits: 1, widthUnits, ...more }).solid);
    return channels.get(key);
  };
  /** Side and cell of each latch: a slice above the walls holds nothing else. */
  const latchesOf = ({ solid, params: q }) => {
    const slice = keep(solid.intersect(box([-500, -500, q.H0 + 0.5], [500, 500, q.H0 + 2]))), out = q.widthUnits * CELL / 2 - GAP;
    return (slice.isEmpty() ? [] : slice.decompose()).map((latch) => {
      const { min, max } = keep(latch).boundingBox(), [x, y] = [0, 1].map((k) => (min[k] + max[k]) / 2), cell = y / CELL - 0.5;
      const good = Math.abs(Math.abs(x) - out) < 4 && Math.abs(cell - Math.round(cell)) < 1e-3;
      return good ? `${x < 0 ? 'left' : 'right'} ${Math.round(cell)}` : `one at ${x.toFixed(1)}, ${y.toFixed(1)}`;
    }).sort().join(', ');
  };
  const latchesWanted = (sizes) => Array.from({ length: sizes[3] }, (_, i) => ['left', 'right'].filter((side) => i < sizes[3] - 1 || !slants(sizes)[side]).map((side) => `${side} ${i}`)).flat().sort().join(', ');

  const faults = { solid: [], 'wide end': [], 'narrow end': [], 'shared volume': [], latches: [] };
  // the last one is the steepest slant in the thickest wall, where a straight piece that is too short shows first
  for (const [sizes, more] of [...all.map((s) => [s, {}]), [[6, 1, 0, 1], { wallThickness: 5, floorThickness: 1.2 }]]) {
    const [wide, narrow, place, length] = sizes, part = load(params(sizes, more)), { solid, bbox: { min, max } } = part;
    const bad = (kind, text) => faults[kind].push(`${wide} to ${narrow}, place ${place}${more.wallThickness ? ', thick wall' : ''}: ${text}`);
    if (part.params.shape !== 'reducer') for (const kind of Object.keys(faults)) bad(kind, `built as ${part.params.shape}`);
    const pieces = solid.decompose().map(keep).length, side = wide * CELL / 2 - GAP;
    if (part.status !== 'NoError' || pieces !== 1) bad('solid', `status ${part.status}, ${pieces} pieces`);
    if (min[0] < -side - 1e-3 || max[0] > side + 1e-3 || min[1] < -1e-3 || max[1] > length * CELL + 1e-3) bad('solid', `reaches from ${min} to ${max}`);
    for (const [kind, width, at, y, inward, limit] of [
      ['wide end', wide, [0, -CELL, 0], 0, 1, 0.01],
      ['narrow end', narrow, [(-wide / 2 + place + narrow / 2) * CELL, length * CELL, 0], length * CELL, -1, 0.25],
    ]) {
      const next = keep(channel(width, more).translate(at)), a = section(solid, y + inward * NEAR), b = section(next, y - inward * NEAR);
      const differ = keep(a.subtract(b)).area() + keep(b.subtract(a)).area(), both = shared(solid, next);
      if (!(differ <= limit) || !(Math.min(a.area(), b.area()) > 1)) bad(kind, `${differ.toFixed(3)} mm² differ, of ${a.area().toFixed(1)} and ${b.area().toFixed(1)}`);
      if (!(both <= 1e-3)) bad('shared volume', `${both.toFixed(4)} mm³ with the channel at the ${kind}`);
    }
    const got = latchesOf(part), want = latchesWanted(sizes);
    if (got !== want) bad('latches', `${got || 'none'}, not ${want}`);
    solid.delete();
    sweep();
  }
  for (const [kind, list] of Object.entries(faults)) check(`reducer: ${kind} of all ${all.length} widths and places`, !list.length, list.length ? `${list.length} wrong: ${list.slice(0, 6).join('; ')}` : '');

  // the opening lies where the place says: a mirrored part has the same volume and the same box
  for (const place of [0, 1, 2]) {
    const part = load(params([3, 1, place, 2])), left = (place - 1.5) * CELL, y = 2 * CELL - 0.05;
    const filled = (x, z) => shared(part.solid, box([x - 0.05, y - 0.01, z - 0.05], [x + 0.05, y + 0.01, z + 0.05])) > 1e-4;
    const got = [filled(left + CELL / 2, 1), filled(left + CELL / 2, 3), filled(left + GAP + 1, 12), filled(left + CELL - GAP - 1, 12)];
    check(`reducer: opening of 3 to 1 at place ${place}`, got.join() === 'true,false,true,true', `floor, above it, left and right wall filled: ${got.join(', ')}`);
    part.solid.delete();
    sweep();
  }
  for (const [sizes, volume, latches, more = {}] of [
    [[2, 1, 0, 1], 4575.7, 1],
    [[2, 1, 0, 2], 9403.9, 3],
    [[2, 1, 1, 2], 9403.9, 3],
    [[3, 1, 1, 2], 12287.4, 2],
    [[6, 1, 0, 1], 11607.4, 1],
    [[6, 2, 1, 3], 57582.3, 4, { wallHeight: 30, wallThickness: 3, floorThickness: 3 }],
  ]) {
    const part = load(params(sizes, more)), got = latchesOf(part), count = got ? got.split(', ').length : 0;
    check(`reducer: ${sizes.join(', ')}${more.wallHeight ? ' thick' : ''}: volume and latches`, Math.abs(part.volume / volume - 1) < 1e-4 && count === latches && got === latchesWanted(sizes),
      `vol ${part.volume.toFixed(1)} (${volume}) latches ${got} (${latches})`);
    part.solid.delete();
    sweep();
  }
  {
    const bare = load(params([3, 1, 0, 2], { latches: false })), got = latchesOf(bare);
    check('reducer: no latches when they are off', bare.params.shape === 'reducer' && !got, `${bare.params.shape}, latches ${got || 'none'}`);
    bare.solid.delete();
    sweep();
  }
  for (const solid of channels.values()) solid.delete();

  const KEYS = ['shape', 'widthUnits', 'narrowUnits', 'narrowPlace', 'lengthUnits'], limited = (p) => { const q = clampParams(p); return KEYS.map((k) => q[k]).join(); };
  for (const [given, want] of [[[1, 1, 0, 2], [2, 1, 0, 2]], [[3, 1, 1, 1], [3, 1, 1, 2]], [[2, 5, 5, 1], [2, 1, 1, 1]], [[9, 2, 9, 20], [6, 2, 4, 8]]]) {
    const got = limited(params(given));
    check(`reducer: ${given.join(', ')} is limited to ${want.join(', ')}`, got === `reducer,${want}`, got);
  }
  for (const [key, low, high] of [['narrowUnits', 1, 5], ['narrowPlace', 0, 5]]) {
    const wrong = [NaN, Infinity, '1e999', '0x3'].map((v) => [v, clampParams({ shape: 'reducer', widthUnits: 6, [key]: v })])
      .filter(([, q]) => q.shape !== 'reducer' || !Number.isInteger(q[key]) || q[key] < low || q[key] > high);
    check(`reducer: ${key} that is no usual number`, !wrong.length, wrong.map(([v, q]) => `${v} gives ${q.shape} with ${q[key]}`).join('; '));
  }
  // of any other shape, and of names that only look like one, nothing of a reducer is left
  const others = [...SHAPES.filter((s) => s !== 'reducer').map((s) => [s, s]), ...['constructor', '__proto__', 'reducer\n'].map((s) => [s, 'straight'])];
  const left = others.map(([shape, want]) => [shape, want, clampParams({ shape, narrowUnits: 3, narrowPlace: 2 })]).filter(([, want, q]) => q.shape !== want || q.narrowUnits !== 1 || q.narrowPlace !== 0);
  check('reducer: another shape has no narrow end', !left.length, left.map(([shape, , q]) => `${JSON.stringify(shape)} gives ${q.shape} with ${q.narrowUnits} and ${q.narrowPlace}`).join('; '));
}
// memory: a build frees every Manifold and CrossSection it was given. Counted on a library of its own, by wrapping
// its functions: only what the outermost call returns counts, so what the library makes and leaks inside does not.
{
  const lib = await Module();
  lib.setup();
  let made = [], depth = 0;
  const isSolid = (x) => x instanceof lib.Manifold, isObject = (x) => isSolid(x) || x instanceof lib.CrossSection;
  const wrap = (owner, name) => {
    const inner = owner[name];
    owner[name] = function (...args) {
      depth++;
      let out;
      try { out = inner.apply(this, args); } finally { depth--; }
      if (!depth) for (const x of [out].flat()) if (isObject(x)) made.push({ x, name, at: new Error().stack.match(/web\/geometry\/\w+\.js:\d+/)?.[0] });
      return out;
    };
  };
  for (const cls of [lib.Manifold, lib.CrossSection]) {
    for (const name of Object.keys(cls)) if (typeof cls[name] === 'function') wrap(cls, name);
    const methods = Object.getPrototypeOf(cls.prototype); // the class behind the constructor that setup() installs
    for (const name of Object.keys(methods)) if (typeof methods[name] === 'function' && !['constructor', 'delete', 'isDeleted'].includes(name)) wrap(methods, name);
  }
  for (const [what, p] of [
    ['plain channel', {}],
    ['ramp', { shape: 'ramp' }],
    ['wide exit with a flare', { lengthUnits: 3, opensL: '010' }],
    ['hub', { shape: 'hub' }],
    ['reducer', { shape: 'reducer', widthUnits: 3, narrowPlace: 1 }],
  ]) {
    made = [];
    buildChannel(lib, p);
    const kept = made.filter(({ x }) => !x.isDeleted()), solids = made.filter(({ x }) => isSolid(x)).length;
    const places = {};
    for (const { x, name, at } of kept) { const k = `${isSolid(x) ? 'Manifold' : 'CrossSection'} of ${name} at ${at}`; places[k] = (places[k] ?? 0) + 1; }
    check(`memory ${what}: every object freed`, solids > 0 && made.length > solids && !kept.length,
      `${solids} Manifold and ${made.length - solids} CrossSection made, ${kept.length} not freed${Object.entries(places).map(([k, n]) => `\n     ${n} ${k}`).join('')}`);
    for (const { x } of kept) x.delete();
  }
}
// wide curves: the build time goes with the triangles, which goes unnoticed on small parts. No time limit: machines differ.
for (const [p, maxTri, volume, size] of [
  [{ shape: 'S', widthUnits: 12 }, 8000, 145517.892, [362.4, 196, 22]],
  [{ shape: 'Y', widthUnits: 6, yBranches: 'both' }, 8000, 77238.743, [222.4, 168, 22]],
]) {
  const r = buildChannel(wasm, p), name = `wide curve ${JSON.stringify(p)}`;
  check(`${name}: same part`, r.status === 'NoError' && r.genus === 0 && Math.abs(r.volume / volume - 1) < 1e-5 && r.size.every((v, i) => Math.abs(v - size[i]) < 1e-3),
    `status ${r.status} genus ${r.genus} vol ${r.volume.toFixed(3)} (${volume}) size ${r.size.map((v) => v.toFixed(3)).join(' x ')}`);
  check(`${name}: fewer than ${maxTri} triangles`, r.numTri < maxTri, `${r.numTri}`);
}
// regression: every preset and OpenSCAD case still matches the recorded baseline
{
  const { allCases, measure, loadBaseline } = await import('./baseline.mjs');
  const base = loadBaseline();
  let bad = 0, n = 0;
  // same cases on both sides: a missing or a left-over entry means nobody compares that part
  const names = allCases().map(([name]) => name), known = new Set(names);
  for (const name of names) if (!Object.hasOwn(base, name)) { bad++; console.log(`FAIL baseline ${name}: not recorded`); }
  for (const name of Object.keys(base)) if (!known.has(name)) { bad++; console.log(`FAIL baseline ${name}: recorded, but no such case`); }
  if (known.size !== names.length) { bad++; console.log('FAIL baseline: two cases share a name'); }
  for (const [name, p] of allCases()) {
    if (!Object.hasOwn(base, name)) continue;
    const m = measure(wasm, p), b = base[name];
    n++;
    if (m.status !== 'NoError' || b.status !== 'NoError' || Math.abs(m.volume - b.volume) > 1e-3 * Math.max(1, b.volume / 1e4) || m.genus !== b.genus || m.size.some((v, i) => Math.abs(v - b.size[i]) > 1e-3)) {
      bad++; console.log(`FAIL baseline ${name}: ${JSON.stringify(m)} vs ${JSON.stringify(b)}`);
    }
  }
  check(`baseline: ${n} parts unchanged`, bad === 0);
}
process.exit(fail ? 1 : 0);
