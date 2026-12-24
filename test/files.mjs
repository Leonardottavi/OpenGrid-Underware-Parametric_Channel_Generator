// Reads back what the user takes away: the STL and 3MF files, the plates of the print list, file names and links.
//   - STL: size and count fit; the surface is closed; normals are unit and outward;
//   - 3MF: a readable ZIP with its three parts, in millimetres, with vertex indexes in range;
//   - both hold the part: same signed volume, same box;
//   - plates: every copy lies in the file where the layout has it, turned and not mirrored; several plates are one ZIP
//     with a 3MF for each; copies of one item share an object with its name; a file over the limit is refused;
//   - names: two parts that differ have two names, and a name that says every setting is the one of 2.x;
//   - a link gives back the same part, and a file name is valid on Windows, for every preset and case.
// The readers below are written from the formats, not from web/js/export.js.
// Names of checks: `plates:` needs fileOfPlates and fileOfPlate of web/js/export.js, `name:` the code in a file name.
import { isDeepStrictEqual } from 'node:util';
import { crc32 } from 'node:zlib';
import Module from '../web/vendor/manifold.js';
import { DEFAULTS, SHAPES, buildPart, clampParams, transformMesh } from '../web/geometry.js';
import * as exporter from '../web/js/export.js';
import { fileName } from '../web/js/naming.js';
import { PRESETS, SCAD_CASES } from './cases.mjs';

// state.js reads localStorage while it loads: an empty one, or Node prints a warning
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null } });
const { fromHash, toHash } = await import('../web/js/state.js');

const { meshTo3MF, meshToSTL } = exporter;
/** An export that is missing fails the checks that need it, and no others. */
const need = (name) => { if (!exporter[name]) throw new Error(`no export ${name}`); return exporter[name]; };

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

const utf8 = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
/** Files of a ZIP without compression, in their order: [{ name, bytes }]. */
function readZip(bytes) {
  const dv = view(bytes), end = bytes.length - 22, files = [];
  const text = (at, n) => utf8(bytes.subarray(at, at + n));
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
    files.push({ name, bytes: bytes.subarray(data, data + size) });
    next = data + size;
    at += 46 + nameLen + dv.getUint16(at + 30, true) + dv.getUint16(at + 32, true);
  }
  must(next === start && at === end && dv.getUint32(end + 12, true) === end - start, 'sizes do not add up');
  return files;
}

const ENTITIES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const unescaped = (s) => s?.replace(/&(\w+);/g, (all, name) => ENTITIES[name] ?? all);
/** The placed objects of a 3MF: [{ points, tris, object, name, transform }] in the order of the build. */
function read3MF(bytes) {
  const files = Object.fromEntries(readZip(bytes).map((f) => [f.name, utf8(f.bytes)]));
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
    name: unescaped(attrs('object', s)[0].name),
    points: attrs('vertex', s).map((v) => [v.x, v.y, v.z].map(Number)),
    corners: attrs('triangle', s).map((v) => [v.v1, v.v2, v.v3].map(Number)),
  }]));
  return attrs('item', xml).map(({ objectid, transform }) => {
    must(objects.has(objectid), `no object ${objectid}`);
    const { name, points, corners } = objects.get(objectid), m = (transform ?? '1 0 0 0 1 0 0 0 1 0 0 0').split(' ').map(Number);
    const outside = corners.flat().filter((i) => !(i in points)).length;
    must(!outside, `object ${objectid}: ${outside} vertex indexes out of range`);
    const placed = points.map((p) => [0, 1, 2].map((k) => p[0] * m[k] + p[1] * m[3 + k] + p[2] * m[6 + k] + m[9 + k]));
    return { points: placed, tris: corners.map((c) => c.map((i) => placed[i])), object: objectid, name, transform };
  });
}

// ---------------- the files of some parts ----------------
const wasm = await Module();
wasm.setup();
const parts = ['ramp12', 'ch2', 'l1', 'y1', 'hk1', 'psuFlexi', 'br1'].map((id) => { // the ramp is the one turned for printing
  const r = buildPart(wasm, PRESETS[id]);
  const mesh = transformMesh(r.mesh, r.printTransform);
  const points = Array.from({ length: mesh.vertProperties.length / mesh.numProp }, (_, i) => [...mesh.vertProperties.subarray(i * mesh.numProp, i * mesh.numProp + 3)]);
  return { id, name: `${id} of the list`, mesh, points, volume: r.volume, box: box(points) };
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
    check(objects[0].transform === undefined, `3MF ${part.id}: moved by ${objects[0].transform}`);
    samePart(`3MF ${part.id}`, objects[0].points, objects[0].tris, part);
  });
}

// ---------------- the plates of the print list ----------------
/** How far a part reaches in slanted directions. Box and volume are the same for a turn the wrong way round, these are not. */
const SLANTS = [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [[0.8 * a, 0.3 * b, 0.5], [0.3 * a, 0.8 * b, -0.5]]));
const reach = (points) => SLANTS.map((s) => points.reduce((m, p) => Math.max(m, dot(p, s)), -Infinity));
/** Points of a part as a place has them: turned a quarter counter-clockwise, then its box moved to x, y and z = 0. */
function laid({ points }, { x, y, turned }) {
  const flat = turned ? points.map(([px, py, pz]) => [-py, px, pz]) : points, [min] = box(flat);
  return flat.map((p) => [p[0] - min[0] + x, p[1] - min[1] + y, p[2] - min[2]]);
}
const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
/** What a 3MF does not hold as the plate has it. `list`: the parts by piece. */
function wrongOnPlate(bytes, places, list) {
  const items = read3MF(bytes), faults = [], objectOf = new Map();
  if (items.length !== places.length) faults.push(`${items.length} items for ${places.length} copies`);
  const corners = items.map((item) => box(item.points)[0]);
  for (const place of places) {
    const part = list[place.piece], what = `${part.id} at ${place.x},${place.y}${place.turned ? ' turned' : ''}`, want = laid(part, place), [, to] = box(want);
    // the size in a layout is rounded to 0.01 mm: the front left corner is exact, the far side is not
    const item = items[corners.findIndex((c) => far(c.slice(0, 2), [place.x, place.y]) <= 0.001)];
    if (!item) { faults.push(`${what}: nothing begins there`); continue; }
    const [min, max] = box(item.points), v = volume(item.tris);
    if (Math.abs(min[2]) > 1e-4) faults.push(`${what}: lowest point at z = ${min[2]}`);
    if (far(max, to) > 0.006) faults.push(`${what}: ends at ${max}, not ${to}`);
    if (Math.abs(v - part.volume) > part.volume * 1e-6) faults.push(`${what}: volume ${v.toFixed(3)}, the part has ${part.volume.toFixed(3)}`);
    if (far(reach(item.points), reach(want)) > 0.003) faults.push(`${what}: turned another way, or mirrored`);
    if (item.name !== part.said) faults.push(`${what}: named ${JSON.stringify(item.name)}, not ${JSON.stringify(part.said)}`);
    if ((objectOf.get(place.piece) ?? item.object) !== item.object) faults.push(`${what}: an object of its own`);
    objectOf.set(place.piece, item.object);
  }
  if (new Set(objectOf.values()).size !== objectOf.size) faults.push('two items of the list share an object');
  return faults;
}
/** One line for a plate, with its first faults. */
const samePlate = (what, bytes, places, list) => {
  const faults = wrongOnPlate(bytes, places, list);
  check(!faults.length, `${what}: ${faults.slice(0, 3).join('; ')}`);
};
const inFile = (list) => list.map(({ mesh, name }) => ({ mesh, name }));
/** `copies`: [piece, turned] each, far enough apart, `size` on a plate. */
const onPlates = (copies, size) => copies.reduce((all, [piece, turned], i) => {
  if (i % size === 0) all.push([]);
  all.at(-1).push({ piece, x: 1.27 + (i % 3) * 120.31, y: 2.09 + Math.floor((i % size) / 3) * 130.73, turned });
  return all;
}, []);
const sameBytes = (a, b) => Buffer.compare(a, b) === 0;

// every part two or three times, the second copy turned: 18 on three plates, and some items on two of them
const list = parts.map((p) => ({ ...p, said: p.name }));
const three = onPlates(list.flatMap((_, i) => Array.from({ length: i % 2 ? 2 : 3 }, (__, c) => [i, c === 1])), 6);
reading('plates: several', () => {
  const file = need('fileOfPlates')(three, inFile(list)), entries = readZip(file.bytes), names = entries.map((e) => e.name);
  check(file.name === 'underware-print-list-18parts.zip' && file.mime === 'application/zip', `plates: several are in ${file.name}, ${file.mime}`);
  check(isDeepStrictEqual(names, [1, 2, 3].map((i) => `underware-print-list-18parts-plate-${i}-of-3.3mf`)), `plates: the ZIP holds ${names.join(', ')}`);
  three.forEach((places, i) => reading(`plates: plate ${i + 1} of 3`, () => samePlate(`plates: plate ${i + 1} of 3`, entries[i].bytes, places, list)));
});
reading('plates: one of several alone', () => {
  const file = need('fileOfPlate')(three, 1, inFile(list)), entry = readZip(need('fileOfPlates')(three, inFile(list)).bytes)[1];
  check(file.name === 'underware-print-list-18parts-plate-2-of-3.3mf' && file.mime === 'model/3mf', `plates: one of several is in ${file.name}, ${file.mime}`);
  check(sameBytes(file.bytes, entry.bytes), 'plates: one of several is not the file in the ZIP');
});
reading('plates: only one', () => {
  const one = [three[0]], file = need('fileOfPlates')(one, inFile(list)), alone = need('fileOfPlate')(one, 0, inFile(list));
  check(file.name === 'underware-print-list-6parts.3mf' && file.mime === 'model/3mf', `plates: only one is in ${file.name}, ${file.mime}`);
  samePlate('plates: only one', file.bytes, one[0], list);
  check(alone.name === file.name && sameBytes(alone.bytes, file.bytes), `plates: the button of the only plate gives another file, ${alone.name}`);
});
// names from a project file of somebody else: they stay inside the 3MF, without what XML forbids
const hostile = [['../../CON<b>"', '../../CON<b>"'], ['../../CON<b>"', '../../CON<b>"'], ['A & B\u0001 < C', 'A & B < C']].map(([name, said]) => ({ ...parts[1], name, said }));
reading('plates: names made to harm', () => {
  const two = onPlates([[0, false], [1, false], [0, true], [2, false]], 3), entries = readZip(need('fileOfPlates')(two, inFile(hostile)).bytes), names = entries.map((e) => e.name);
  check(isDeepStrictEqual(names, [1, 2].map((i) => `underware-print-list-4parts-plate-${i}-of-2.3mf`)), `plates: with names made to harm the ZIP holds ${names.join(', ')}`);
  two.forEach((places, i) => samePlate(`plates: names made to harm, plate ${i + 1}`, entries[i].bytes, places, hostile));
});
/** What a call gives under a limit in bytes: 'a file' or 'an error'. */
const under = (fn) => { try { return fn().bytes.length ? 'a file' : 'an empty file'; } catch { return 'an error'; } };
reading('plates: the limit', () => {
  const all = need('fileOfPlates'), single = need('fileOfPlate'), given = inFile(list), one = single(three, 0, given).bytes.length;
  const zip = all(three, given).bytes, sum = readZip(zip).reduce((s, e) => s + e.bytes.length, 0);
  for (const [what, got, want] of [
    ['one plate, a byte below', under(() => single(three, 0, given, one + 1)), 'a file'],
    ['one plate, a byte above', under(() => single(three, 0, given, one - 1)), 'an error'],
    ['the only plate, a byte above', under(() => all([three[0]], given, one - 1)), 'an error'],
    ['several plates, a byte below', under(() => all(three, given, zip.length + 1)), 'a file'],
    ['several plates, a byte above', under(() => all(three, given, sum - 1)), 'an error'],
    ['one plate of those that are too large together', under(() => single(three, 1, given, sum - 1)), 'a file'],
  ]) check(got === want, `plates: the limit, ${what}: ${got}`);
  // a ZIP of this kind counts its files in 16 bits
  const tiny = { name: 'tiny', mesh: { numProp: 3, vertProperties: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), triVerts: new Uint32Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]) } };
  const many = under(() => all(Array.from({ length: 65536 }, () => [{ piece: 0, x: 0, y: 0, turned: false }]), [tiny]));
  check(many === 'an error', `plates: 65536 plates in one ZIP: ${many}`);
});
// a file over the limit must be given up early: all of a large plate as text takes many times the memory of the file
reading('plates: the limit while writing', () => {
  const all = need('fileOfPlates'), single = need('fileOfPlate'), GOES_ON = 'the next object is read';
  let read; // the parts whose points were asked for
  const spied = (mesh, onRead = () => {}) => Array.from({ length: 10 }, (_, i) => ({ name: `${i}`, mesh: { ...mesh, get vertProperties() { read.add(i); onRead(i); return mesh.vertProperties; } } }));
  const run = (fn) => { read = new Set(); try { fn(); return 'a file'; } catch (e) { return e.tooLarge ? 'too large' : e.message; } };
  const large = spied({ numProp: 3, vertProperties: new Float32Array(3000), triVerts: new Uint32Array(3000) });
  const at = (piece) => ({ piece, x: 0, y: 0, turned: false }), ten = large.map((_, i) => at(i));
  read = new Set();
  const one = single([[at(0)]], 0, large).bytes.length;
  let got = run(() => single([ten], 0, large, one));
  check(got === 'too large' && read.size <= 2, `plates: ten objects with room for one: ${got}, ${read.size} of them read`);
  got = run(() => all(ten.map((place) => [place]), large, 2.5 * one));
  check(got === 'too large' && read.size <= 3, `plates: ten plates with room for 2.5: ${got}, ${read.size} of them read`);

  // the limit of the page: the first object says that it has so many bytes, and the few hundred before it count too
  const { encode } = TextEncoder.prototype, two = [at(0), at(1)];
  const parts = spied({ numProp: 3, vertProperties: new Float32Array(9), triVerts: new Uint32Array([0, 1, 2]) }, (i) => { if (i === 1) throw new Error(GOES_ON); });
  try {
    for (const [bytes, want] of [[499_999_000, GOES_ON], [500_000_000, 'too large']]) {
      TextEncoder.prototype.encode = function (s) { return s.includes('<object ') ? { length: bytes } : encode.call(this, s); };
      for (const [what, fn] of [['one plate', () => single([two], 0, parts)], ['the only plate', () => all([two], parts)], ['several plates', () => all([two, two], parts)]]) {
        got = run(fn);
        check(got === want, `plates: no limit given, ${what} with an object of ${bytes} bytes: ${got}, expected: ${want}`);
      }
    }
  } finally { TextEncoder.prototype.encode = encode; }
});

// ---------------- file names ----------------
const CODE = '-[0-9a-z]{6}';
/** The names of 2.x. `CODED`: they did not say which cells are open, and a code follows. */
const NAMES = {
  ch1: 'underware-channel-1x', ch2: 'underware-channel-2x', ch4: 'underware-channel-4x', ch8: 'underware-channel-8x', open4: 'underware-open-4x',
  end1: 'underware-channel-1x-end', end2: 'underware-channel-2x-end', deep: 'underware-channel-2x-h30', wide: 'underware-channel-4x-w2',
  l1: 'underware-1L-curve-1-1', l2: 'underware-2L-curve-1-1', lsharp: 'underware-corner-1-1', t: 'underware-T-junction-1-1-1',
  x: 'underware-X-junction-1-1-1-1', ramp12: 'underware-ramp-3x-1xh-to-2xh',
  red21: 'underware-reducer-2-to-1-2x', red31: 'underware-reducer-3-to-1-2x-p1', s: 'underware-s-left-1x1-1-1', z: 'underware-z-left-1x1-1-1',
  y1: 'underware-round-1y-left-1x1-1-1', y1s: 'underware-straight-1y-left-1x1-1-1', y2: 'underware-round-2y-nomain-1x1-1-1',
  y2s: 'underware-straight-2y-nomain-1x1-1-1', hub: 'underware-extreme-x', oT: 'underware-open-cells-3x', oX: 'underware-open-cells-3x',
  oY: 'underware-open-cells-2x-end', oL: 'underware-open-cells-2x-corner-left', br1: 'underware-bridge-1x-cross18.6',
  br2: 'underware-bridge-2x-cross18.6', brHalf: 'underware-half-bridge-2x-cross18.6', hk1: 'underware-hook-single-1W-1g-gap10',
  hk2: 'underware-hook-single-2W-1g-gap10', hkd2: 'underware-hook-double-2W-2g-gap10', hkd2g: 'underware-hook-double-2W-4g-gap10',
  hkd4g: 'underware-hook-double-4W-4g-gap10-m2', psuFlexi: 'underware-holder-90x40-1d', wind3: 'underware-winder-3W-arm45-p18-1d',
  wind5: 'underware-winder-5W-arm60-p25-1d',
};
const CODED = ['oT', 'oX', 'oY'];
check(isDeepStrictEqual(Object.keys(NAMES), Object.keys(PRESETS)), 'name: a preset without a name here, or a name without a preset');
for (const [id, name] of Object.entries(NAMES)) {
  const got = fileName(PRESETS[id], '3mf');
  check(CODED.includes(id) ? new RegExp(`^${name}${CODE}\\.3mf$`).test(got) : got === `${name}.3mf`, `name: preset ${id} is ${got}`);
}
/** Parts that shared a name in 2.x: [what differs, one, other]. */
const PAIRS = [
  ['pitch', {}, { pitch: 30 }],
  ['gap to the next part', {}, { edgeGap: 1 }],
  ['latches', {}, { latches: false }],
  ['height, second decimal', { wallHeight: 20 }, { wallHeight: 20.04 }],
  ['height, both with a code', { wallHeight: 18.62 }, { wallHeight: 18.64 }],
  ['ramp, start height', { shape: 'ramp', wallHeight: 18.6 }, { shape: 'ramp', wallHeight: 18.64 }],
  ['ramp, end height', { shape: 'ramp', wallHeightEnd: 37.2 }, { shape: 'ramp', wallHeightEnd: 37.24 }],
  ['wall left at the exits', { exitsL: '*', exitsR: '*' }, { exitsL: '*', exitsR: '*', openHeight: 4 }],
  ['exit at another joint', { lengthUnits: 4, exitsL: '100' }, { lengthUnits: 4, exitsL: '010' }],
  ['exit on the other side', { lengthUnits: 4, exitsL: '100' }, { lengthUnits: 4, exitsR: '100' }],
  ['another open cell', { lengthUnits: 3, opensL: '100' }, { lengthUnits: 3, opensL: '010' }],
  ['open cell on the other side', { lengthUnits: 3, opensL: '100' }, { lengthUnits: 3, opensR: '100' }],
  ['closed at the start or at the end', { capStart: true }, { capEnd: true }],
  ['exit in a curve', { shape: 'L', exitsJ: '10' }, { shape: 'L', exitsJ: '01' }],
  ['open cell in a T', { shape: 'T', opensJ: '1000000' }, { shape: 'T', opensJ: '0100000' }],
  ['shift of the first arm', { shape: 'T', widthC: 3, shiftA: -2 }, { shape: 'T', widthC: 3, shiftA: 2 }],
  ['shift of the right arm', { shape: 'X', widthB: 2, widthD: 3, shiftB: 1 }, { shape: 'X', widthB: 2, widthD: 3, shiftB: -1 }],
  ['shift of the end arm', { shape: 'X', widthUnits: 3, widthC: 2, shiftC: 1 }, { shape: 'X', widthUnits: 3, widthC: 2, shiftC: -1 }],
  ['shift of the left arm', { shape: 'X', widthB: 3, widthD: 2, shiftD: 1 }, { shape: 'X', widthB: 3, widthD: 2, shiftD: -1 }],
  ['snap of a hook', { shape: 'hook', hookDepth: 2 }, { shape: 'hook', hookDepth: 2, slotPos: 'bottom' }],
  ['snap of a hook in mm', { shape: 'hook', hookDepth: 2, slotPos: 'mm', slotPosMm: 20 }, { shape: 'hook', hookDepth: 2, slotPos: 'mm', slotPosMm: 30 }],
  ['snap of a hook one cell deep, open to the other end', { shape: 'hook' }, { shape: 'hook', slotPos: 'bottom' }],
  ['snap in the middle of a deeper hook', { shape: 'hook', hookDepth: 2 }, { shape: 'hook', hookDepth: 2, slotPos: 'center' }],
  ['holder, width of the floor opening', { shape: 'holder' }, { shape: 'holder', holderWindowW: 30 }],
  ['holder, length of the floor opening', { shape: 'holder' }, { shape: 'holder', holderWindowL: 12 }],
  ['holder, thickness of the stop', { shape: 'holder', holderDepth: 2, holderStop: 'end' }, { shape: 'holder', holderDepth: 2, holderStop: 'end', holderStopThick: 5 }],
  ['holder, height of the stop', { shape: 'holder', holderStop: 'end' }, { shape: 'holder', holderStop: 'end', holderStopHeight: 8.04 }],
  ['holder, width', { shape: 'holder' }, { shape: 'holder', holderWidth: 90.04 }],
  ['holder, height', { shape: 'holder' }, { shape: 'holder', holderHeight: 40.04 }],
  ['holder, depth', { shape: 'holder', holderDepthMode: 'mm', holderDepthMm: 45 }, { shape: 'holder', holderDepthMode: 'mm', holderDepthMm: 45.04 }],
  ['winder, arm', { shape: 'winder' }, { shape: 'winder', winderArm: 45.04 }],
  ['winder, pocket', { shape: 'winder' }, { shape: 'winder', winderPocket: 18.04 }],
];
for (const [what, one, other] of PAIRS) {
  const [a, b] = [one, other].map((p) => fileName(p, 'stl'));
  check(a !== b, `name: ${what}: both are ${a}`);
}
check(new RegExp(`^underware-channel-4x${CODE}\\.3mf$`).test(fileName({ lengthUnits: 4, latches: false }, '3mf')), `name: without latches it is ${fileName({ lengthUnits: 4, latches: false }, '3mf')}`);
// a setting that does not change the part, or that the name says, adds no code
for (const [what, p, name] of [
  ['a radius left from another shape', { radius: 3 }, 'underware-channel-2x'],
  ['the wall at exits that are not there', { openHeight: 4 }, 'underware-channel-2x'],
  ['a height as a multiple', { heightMode: 'mult', heightMult: 1.25 }, 'underware-channel-2x-1.25xh'],
  ['a place of the snap that is not used', { shape: 'hook', hookDepth: 2, slotPosMm: 20 }, 'underware-hook-single-1W-1g-gap10-d2'],
  ['the snap in the middle of a hook one cell deep', { shape: 'hook', slotPos: 'center' }, 'underware-hook-single-1W-1g-gap10'],
  ['the snap of a hook one cell deep in mm', { shape: 'hook', slotPos: 'mm', slotPosMm: 14 }, 'underware-hook-single-1W-1g-gap10'],
  ['the usual place of the snap in mm', { shape: 'hook', hookDepth: 2, slotPos: 'mm', slotPosMm: 42 }, 'underware-hook-single-1W-1g-gap10-d2'],
  ['the thickness of a stop that is not there', { shape: 'holder', holderStopThick: 5 }, 'underware-holder-90x40-1d'],
  ['the cable of a winder', { shape: 'winder', winderCable: 5 }, 'underware-winder-3W-arm45-p18-1d'],
]) check(fileName(p, 'stl') === `${name}.stl`, `name: ${what} gives ${fileName(p, 'stl')}`);
/** Every reducer there can be, by its widths and place: [wide, narrow, place]. */
const REDUCERS = [2, 3, 4, 5, 6].flatMap((wide) => Array.from({ length: wide - 1 }, (_, i) => i + 1).flatMap((narrow) => Array.from({ length: wide - narrow + 1 }, (_, place) => [wide, narrow, place])));
const reducer = ([widthUnits, narrowUnits, narrowPlace], more) => ({ shape: 'reducer', widthUnits, narrowUnits, narrowPlace, ...more });
for (const [p, name] of [
  [reducer([2, 1, 0]), 'underware-reducer-2-to-1-2x'],
  [reducer([3, 1, 1]), 'underware-reducer-3-to-1-2x-p1'],
  [reducer([3, 1, 2]), 'underware-reducer-3-to-1-2x-right'],
  [reducer([3, 1, 1], { wallHeight: 30 }), 'underware-reducer-3-to-1-2x-p1-h30'],
  [reducer([3, 1, 2], { wallHeight: 30, wallThickness: 3, floorThickness: 3 }), 'underware-reducer-3-to-1-2x-right-h30-t3-3'],
]) check(fileName(p, '3mf') === `${name}.3mf`, `reducer: the name of ${toHash(p)} is ${fileName(p, '3mf')}, not ${name}.3mf`);
{
  const names = REDUCERS.flatMap((sizes) => [2, 3].flatMap((lengthUnits) => [18.6, 30].map((wallHeight) => fileName(reducer(sizes, { lengthUnits, wallHeight }), 'stl'))));
  check(new Set(names).size === 200, `reducer: ${new Set(names).size} names for 200 different parts`);
  const coded = names.filter((name) => !/^underware-reducer-\d-to-\d-\dx/.test(name) || new RegExp(`${CODE}\\.stl$`).test(name));
  check(!coded.length, `reducer: ${coded.length} names do not say all, as ${coded[0]}`);
  const bare = fileName(reducer([2, 1, 0], { latches: false }), '3mf');
  check(new RegExp(`^underware-reducer-2-to-1-2x${CODE}\\.3mf$`).test(bare), `reducer: without latches it is ${bare}`);
}
for (const shape of SHAPES) {
  const [short, long] = [{ shape }, { ...DEFAULTS, shape }].map((p) => fileName(p, 'stl'));
  check(short === long, `name: ${shape} is ${short}, with its defaults written out ${long}`);
}

// ---------------- links, and names on Windows ----------------
const configs = [...Object.entries(PRESETS), ...SCAD_CASES.map(([name, , p]) => [name, p]),
  ['no case sets these', { shape: 'winder', winderCable: 5, pitch: 25, edgeGap: 1 }],
  ...PAIRS.flatMap(([what, ...both]) => both.map((p) => [what, p]))];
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

/** What a link gives: [shape, wide, narrow, place, length]. */
const opened = (link) => { const q = clampParams(fromHash(new URL(`#${link}`, 'http://localhost').hash)); return [q.shape, q.widthUnits, q.narrowUnits, q.narrowPlace, q.lengthUnits].join(); };
{
  const lost = REDUCERS.map((sizes) => [['reducer', ...sizes, 3].join(), opened(toHash(reducer(sizes, { lengthUnits: 3 })))]).filter(([want, got]) => got !== want);
  check(!lost.length, `reducer: ${lost.length} links give another part, as ${lost[0]?.join(' becomes ')}`);
  const link = toHash(reducer([3, 1, 1]));
  check(link === 'shape=reducer&widthUnits=3&narrowPlace=1', `reducer: the link of 3 to 1 in the middle is ${link}`);
}
// a link written by hand is limited: the wide end counts, then the narrow one, the place and the length
for (const [given, want] of [
  ['widthUnits=1&narrowUnits=1&narrowPlace=0&lengthUnits=2', '2,1,0,2'],
  ['widthUnits=3&narrowUnits=1&narrowPlace=1&lengthUnits=1', '3,1,1,2'],
  ['widthUnits=2&narrowUnits=5&narrowPlace=5&lengthUnits=1', '2,1,1,1'],
  ['widthUnits=9&narrowUnits=2&narrowPlace=9&lengthUnits=20', '6,2,4,8'],
]) {
  const first = opened(`shape=reducer&${given}`), again = opened(toHash(fromHash(`shape=reducer&${given}`)));
  check(first === `reducer,${want}` && again === first, `reducer: the link with ${given} gives ${first}, and its own link ${again}`);
}

console.log(fail ? `files: ${fail} of ${checks} checks failed` : `files OK: ${checks} checks`);
process.exit(fail ? 1 : 0);
