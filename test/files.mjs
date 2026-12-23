// Reads back what the user takes away: the STL and 3MF files, the layout of the print list, file names and links.
//   - STL: size and count fit; the surface is closed; normals are unit and outward;
//   - 3MF: a readable ZIP with its three parts, in millimetres, with vertex indexes in range;
//   - both hold the part: same signed volume, same box;
//   - print list: the placed parts do not overlap, stand on z = 0 and are not negative in x and y;
//   - a link gives back the same part, and a file name is valid on Windows, for every preset and case.
// The readers below are written from the formats, not from web/js/export.js.
import { isDeepStrictEqual } from 'node:util';
import { crc32 } from 'node:zlib';
import Module from '../web/vendor/manifold.js';
import { buildPart, clampParams, transformMesh } from '../web/geometry.js';
import { arrange, meshBounds, meshesTo3MF, meshTo3MF, meshToSTL } from '../web/js/export.js';
import { fileName } from '../web/js/naming.js';
import { PRESETS, SCAD_CASES } from './cases.mjs';

// state.js reads localStorage while it loads: an empty one, or Node prints a warning
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null } });
const { fromHash, toHash } = await import('../web/js/state.js');

let fail = 0, checks = 0;
const check = (ok, msg) => { checks++; if (!ok) { fail++; console.log('FAIL ' + msg); } };
/** A file that cannot be read is one failure, not the end of the script. */
const reading = (what, fn) => { try { fn(); } catch (e) { check(false, `${what}: ${e.message}`); } };
const must = (ok, msg) => { if (!ok) throw new Error(msg); };

// ---------------- readers ----------------
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Signed volume of triangles [[a, b, c]]: positive when they face outward. Seen from a point outside the part and off
 *  its faces: from the origin, a triangle missing in the bottom (z = 0) would change nothing. */
const EYE = [101, 211, 307];
const volume = (tris) => tris.reduce((s, tri) => { const [a, b, c] = tri.map((p) => sub(p, EYE)); return s + dot(a, cross(b, c)) / 6; }, 0);
const box = (points) => [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => points.reduce((m, p) => pick(m, p[k]), pick())));
const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function readSTL(bytes) {
  must(bytes.length >= 84, `only ${bytes.length} bytes`);
  must(new TextDecoder().decode(bytes.subarray(0, 5)) !== 'solid', 'starts like a text STL');
  const dv = view(bytes), n = dv.getUint32(80, true);
  must(bytes.length === 84 + 50 * n, `${bytes.length} bytes for ${n} triangles`);
  return Array.from({ length: n }, (_, t) => {
    const [normal, ...tri] = [0, 1, 2, 3].map((v) => [0, 1, 2].map((k) => dv.getFloat32(84 + 50 * t + 12 * v + 4 * k, true)));
    return { normal, tri };
  });
}

/** Files of a ZIP without compression: { name: text }. */
function readZip(bytes) {
  const dv = view(bytes), end = bytes.length - 22, files = {};
  const text = (at, n) => new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(at, at + n));
  must(end >= 0 && dv.getUint32(end, true) === 0x06054b50, 'no end record');
  const count = dv.getUint16(end + 10, true), start = dv.getUint32(end + 16, true);
  let at = start, next = 0; // next: where the coming entry must begin
  for (let i = 0; i < count; i++) {
    must(dv.getUint32(at, true) === 0x02014b50, `directory entry ${i} not found`);
    const [crc, packed, size] = [16, 20, 24].map((o) => dv.getUint32(at + o, true));
    const nameLen = dv.getUint16(at + 28, true), local = dv.getUint32(at + 42, true), name = text(at + 46, nameLen);
    must(local === next && dv.getUint32(local, true) === 0x04034b50, `${name}: not at offset ${local}`);
    must(dv.getUint16(at + 10, true) === 0 && dv.getUint16(local + 8, true) === 0 && packed === size, `${name}: not stored plain`);
    must(isDeepStrictEqual([14, 18, 22].map((o) => dv.getUint32(local + o, true)), [crc, packed, size]) && text(local + 30, dv.getUint16(local + 26, true)) === name, `${name}: its two headers differ`);
    const data = local + 30 + nameLen + dv.getUint16(local + 28, true);
    must(crc32(bytes.subarray(data, data + size)) === crc, `${name}: wrong CRC`);
    files[name] = text(data, size);
    next = data + size;
    at += 46 + nameLen + dv.getUint16(at + 30, true) + dv.getUint16(at + 32, true);
  }
  must(next === start && at === end && dv.getUint32(end + 12, true) === end - start, 'sizes do not add up');
  return files;
}

/** The placed objects of a 3MF: [{ points, tris }] in the order of the build. */
function read3MF(bytes) {
  const files = readZip(bytes);
  const attrs = (tag, s) => [...s.matchAll(new RegExp(`<${tag}\\s([^>]*?)/?>`, 'g'))].map((m) => Object.fromEntries([...m[1].matchAll(/([\w:]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])));
  // the way in, as a slicer takes it: the relationship of this type names the model, wherever it is
  const start = attrs('Relationship', files['_rels/.rels'] ?? '').find((r) => r.Type === 'http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel')?.Target;
  const xml = files[start?.replace(/^\//, '')];
  must(xml, `no model at ${start}`);
  const type = attrs('Default', files['[Content_Types].xml'] ?? '').find((d) => d.Extension === start.split('.').at(-1))?.ContentType;
  must(type === 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml', `content type of the model is ${type}`);
  const model = attrs('model', xml)[0];
  must(model?.xmlns === 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02', `namespace is ${model?.xmlns}`);
  must(model.unit === 'millimeter', `unit is ${model.unit}`);
  const objects = new Map([...xml.matchAll(/<object\s[\s\S]*?<\/object>/g)].map(([s]) => [attrs('object', s)[0].id, {
    points: attrs('vertex', s).map((v) => [v.x, v.y, v.z].map(Number)),
    corners: attrs('triangle', s).map((v) => [v.v1, v.v2, v.v3].map(Number)),
  }]));
  return attrs('item', xml).map(({ objectid, transform = '1 0 0 0 1 0 0 0 1 0 0 0' }) => {
    must(objects.has(objectid), `no object ${objectid}`);
    const { points, corners } = objects.get(objectid), m = transform.split(' ').map(Number);
    const outside = corners.flat().filter((i) => !(i in points)).length;
    must(!outside, `object ${objectid}: ${outside} vertex indexes out of range`);
    const placed = points.map((p) => [0, 1, 2].map((k) => p[0] * m[k] + p[1] * m[3 + k] + p[2] * m[6 + k] + m[9 + k]));
    return { points: placed, tris: corners.map((c) => c.map((i) => placed[i])) };
  });
}

// ---------------- the files of some parts ----------------
const wasm = await Module();
wasm.setup();
const parts = ['ramp12', 'ch2', 'l1', 'y1', 'hk1', 'psuFlexi', 'br1'].map((id) => { // the ramp is the one turned for printing
  const r = buildPart(wasm, PRESETS[id]);
  const mesh = transformMesh(r.mesh, r.printTransform);
  const points = Array.from({ length: mesh.vertProperties.length / mesh.numProp }, (_, i) => [...mesh.vertProperties.subarray(i * mesh.numProp, i * mesh.numProp + 3)]);
  return { id, mesh, volume: r.volume, box: box(points) };
});

/** The file holds the part: volume to one part in a million, box to 0.0001 mm. */
function samePart(what, points, tris, part) {
  const v = volume(tris), b = box(points);
  check(Math.abs(v - part.volume) <= part.volume * 1e-6, `${what}: volume ${v.toFixed(3)}, the part has ${part.volume.toFixed(3)}`);
  check(b.flat().every((x, i) => Math.abs(x - part.box.flat()[i]) <= 1e-4), `${what}: box ${JSON.stringify(b)}, the part has ${JSON.stringify(part.box)}`);
}

for (const part of parts) {
  reading(`STL ${part.id}`, () => {
    const facets = readSTL(meshToSTL(part.mesh)), tris = facets.map((f) => f.tri);
    samePart(`STL ${part.id}`, tris.flat(), tris, part);
    // Closed: every edge is used as often in one direction as in the other. More than once is allowed: an STL has no
    // indexes, and vertices closer than its numbers can tell fall together, which leaves triangles without an area.
    const edges = new Map();
    for (const tri of tris) tri.forEach((p, i) => { const e = `${p}>${tri[(i + 1) % 3]}`; edges.set(e, (edges.get(e) ?? 0) + 1); });
    const bad = [...edges].filter(([e, n]) => edges.get(e.split('>').reverse().join('>')) !== n).length;
    check(!bad, `STL ${part.id}: ${bad} of ${edges.size} edges open`);
    let wrong = 0;
    for (const { normal, tri: [a, b, c] } of facets) {
      const n = cross(sub(b, a), sub(c, a)), l = Math.hypot(...n);
      if (l === 0) continue; // no area, no direction
      if (Math.abs(Math.hypot(...normal) - 1) > 1e-5 || dot(normal, n) < 0.9999 * l) wrong++;
    }
    check(!wrong, `STL ${part.id}: ${wrong} of ${facets.length} normals not unit and outward`);
  });
  reading(`3MF ${part.id}`, () => {
    const objects = read3MF(meshTo3MF(part.mesh, part.id));
    must(objects.length === 1, `${objects.length} objects`);
    samePart(`3MF ${part.id}`, objects[0].points, objects[0].tris, part);
  });
}

// ---------------- the print list: every part twice, more than one row ----------------
reading('print list', () => {
  const list = [...parts, ...parts];
  const offsets = arrange(list.map((p) => meshBounds(p.mesh)));
  const boxes = read3MF(meshesTo3MF(list.map(({ mesh, id }, i) => ({ mesh, name: id, offset: offsets[i] })))).map((o) => box(o.points));
  must(boxes.length === list.length, `${boxes.length} objects for ${list.length} parts`);
  boxes.forEach(([min, max], i) => {
    const what = `print list, ${list[i].id} (${i + 1})`;
    check(Math.abs(min[2]) <= 1e-4, `${what}: lowest point at z = ${min[2]}`);
    check(min[0] >= -1e-4 && min[1] >= -1e-4, `${what}: starts at x ${min[0]}, y ${min[1]}`);
    check(max[0] <= 250 || min[0] <= 1e-4, `${what}: ends at x ${max[0]}, on a bed of 250`); // a wider part has a row of its own
    boxes.slice(0, i).forEach(([lo, hi], j) => check([0, 1].some((k) => max[k] <= lo[k] || hi[k] <= min[k]), `${what}: overlaps ${list[j].id} (${j + 1})`));
  });
});

// ---------------- links and file names ----------------
const configs = [...Object.entries(PRESETS), ...SCAD_CASES.map(([name, , p]) => [name, p]),
  ['no case sets these', { shape: 'winder', winderCable: 5, pitch: 25, edgeGap: 1 }]];
for (const [name, p] of configs) {
  const { hash } = new URL(`#${toHash(p)}`, 'http://localhost'); // as the address bar gives it back
  const want = clampParams(p), got = clampParams(fromHash(hash));
  const differ = Object.keys({ ...want, ...got }).filter((k) => !Object.is(want[k], got[k]));
  check(!differ.length, `link ${name}: ${hash} changes ${differ.map((k) => `${k} ${want[k]} to ${got[k]}`).join(', ')}`);
  for (const ext of ['stl', '3mf']) {
    const file = fileName(p, ext);
    check(/^[^<>:"/\\|?*\x00-\x1f]+$/.test(file) && !/^(con|prn|aux|nul|com\d|lpt\d)\./i.test(file) && file.length <= 255 && file.endsWith(`.${ext}`) && file.length > ext.length + 1, `file name ${name}: ${file}`);
  }
}

console.log(fail ? `files: ${fail} of ${checks} checks failed` : `files OK: ${checks} checks`);
process.exit(fail ? 1 : 0);
