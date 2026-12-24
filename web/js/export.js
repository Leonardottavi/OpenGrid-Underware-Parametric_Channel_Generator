// STL (binary) and 3MF export for a manifold-3d Mesh ({vertProperties, triVerts, numProp}).
import { VERSION } from './version.js';

export function meshToSTL(mesh) {
  const { vertProperties: vp, triVerts: tv, numProp: np } = mesh;
  const nTri = tv.length / 3;
  const buf = new ArrayBuffer(84 + nTri * 50);
  const dv = new DataView(buf);
  const header = 'Underware for openGrid - parametric';
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i));
  dv.setUint32(80, nTri, true);
  let o = 84;
  for (let t = 0; t < nTri; t++) {
    const p = [0, 1, 2].map((k) => {
      const i = tv[t * 3 + k] * np;
      return [vp[i], vp[i + 1], vp[i + 2]];
    });
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    n = n.map((x) => x / l);
    for (const x of n) { dv.setFloat32(o, x, true); o += 4; }
    for (const q of p) for (const x of q) { dv.setFloat32(o, x, true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}

/** The largest file, in bytes: a browser has to hold it in memory twice. */
const MOST_BYTES = 500_000_000;
const tooLarge = () => Object.assign(new Error('The file is too large'), { tooLarge: true });
const utf8 = new TextEncoder();

/**
 * One or more objects in a 3MF. objects: [{ mesh, name, places }]. places: [{ x, y, turned }], one copy each: the front
 * left corner of its box as laid, mm, and whether it is turned by 90 degrees; it stands on z = 0. An object without
 * places is there once, in its own frame.
 * Each object becomes bytes before the next one is written, and the writing ends as soon as `limit` is passed: all the
 * text of a large plate together takes many times the memory of the file.
 */
export function meshesTo3MF(objects, title = 'Underware', limit = MOST_BYTES) {
  const model = [];
  let size = 0;
  const write = (lines) => {
    const bytes = utf8.encode(lines.join(''));
    size += bytes.length;
    if (size > limit) throw tooLarge();
    model.push(bytes);
  };
  write(['<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n',
    `<metadata name="Title">${esc(title)}</metadata>\n<metadata name="Application">Underware for openGrid - parametric ${VERSION}</metadata>\n<resources>\n`]);
  objects.forEach(({ mesh, name }, o) => write(objectLines(mesh, name, o + 1)));
  write(['</resources>\n<build>\n', ...objects.flatMap(({ mesh, places }, o) => itemLines(mesh, places, o + 1)), '</build>\n</model>\n']);

  return zipStore([
    ['[Content_Types].xml', [utf8.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')]],
    ['_rels/.rels', [utf8.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')]],
    ['3D/3dmodel.model', model],
  ], limit);
}
function objectLines({ vertProperties: vp, triVerts: tv, numProp: np }, name, id) {
  const lines = [`<object id="${id}" name="${esc(name)}" type="model">\n<mesh>\n<vertices>\n`];
  for (let j = 0; j < vp.length; j += np) lines.push(`<vertex x="${f(vp[j])}" y="${f(vp[j + 1])}" z="${f(vp[j + 2])}"/>\n`);
  lines.push('</vertices>\n<triangles>\n');
  for (let t = 0; t < tv.length; t += 3) lines.push(`<triangle v1="${tv[t]}" v2="${tv[t + 1]}" v3="${tv[t + 2]}"/>\n`);
  lines.push('</triangles>\n</mesh>\n</object>\n');
  return lines;
}
/** The build items of an object: its copies share the one mesh. */
function itemLines(mesh, places, id) {
  if (!places) return [`<item objectid="${id}"/>\n`];
  const { min, max } = meshBounds(mesh);
  return places.map(({ x, y, turned }) => {
    // turned counter-clockwise, (px, py) goes to (-py, px): the box then begins at (-max y, min x)
    const [turn, tx, ty] = turned ? ['0 1 0 -1 0 0 0 0 1', x + max[1], y - min[0]] : ['1 0 0 0 1 0 0 0 1', x - min[0], y - min[1]];
    return `<item objectid="${id}" transform="${turn} ${f(tx)} ${f(ty)} ${f(-min[2])}"/>\n`;
  });
}
export const meshTo3MF = (mesh, name = 'Underware') => meshesTo3MF([{ mesh, name }], name);

/** Bounding box of a mesh: { min: [x,y,z], max: [x,y,z] } */
export function meshBounds({ vertProperties: vp, numProp: np }) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vp.length; i += np) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], vp[i + k]); max[k] = Math.max(max[k], vp[i + k]); }
  return { min, max };
}

/** Lay parts out in rows on the print bed (gap in mm). Returns one place per part, as meshesTo3MF takes them. */
export function arrange(bounds, bed = 250, gap = 6) {
  let x = 0, y = 0, row = 0;
  return bounds.map(({ min, max }) => {
    const w = max[0] - min[0], d = max[1] - min[1];
    if (x > 0 && x + w > bed) { x = 0; y += row + gap; row = 0; }
    const place = { x, y, turned: false };
    x += w + gap; row = Math.max(row, d);
    return place;
  });
}

// ---- files of the plates that layOut gives (web/js/plates.js) ----
// parts: [{ mesh, name }] by piece, meshes in printing position. The names of the files are made here and hold no name
// of a part, which can come from somebody else.
const MIME_3MF = 'model/3mf';
const allName = (plates) => `underware-print-list-${plates.reduce((n, places) => n + places.length, 0)}parts`;
const plateName = (plates, index) => (plates.length === 1 ? `${allName(plates)}.3mf` : `${allName(plates)}-plate-${index + 1}-of-${plates.length}.3mf`);

/** The 3MF of one plate: an object for each piece on it, in the order of their first places. */
function plateTo3MF(places, parts, limit) {
  const objects = new Map();
  for (const place of places) {
    if (!objects.has(place.piece)) objects.set(place.piece, { ...parts[place.piece], places: [] });
    objects.get(place.piece).places.push(place);
  }
  return meshesTo3MF([...objects.values()], undefined, limit);
}
/** One plate alone, as it is in the file of all: { name, mime, bytes }. index counts from 0. */
export const fileOfPlate = (plates, index, parts, limit = MOST_BYTES) => (
  { name: plateName(plates, index), mime: MIME_3MF, bytes: plateTo3MF(plates[index], parts, limit) });

/** All plates in one file, { name, mime, bytes }: a 3MF for one plate, a ZIP with a 3MF for each of several.
 *  Over `limit` bytes it throws an error with `tooLarge`. */
export function fileOfPlates(plates, parts, limit = MOST_BYTES) {
  if (plates.length === 1) return fileOfPlate(plates, 0, parts, limit);
  let room = limit; // each plate may take what the ones before it left
  const files = plates.map((places, i) => {
    const bytes = plateTo3MF(places, parts, room);
    room -= bytes.length;
    return [plateName(plates, i), [bytes]];
  });
  return { name: `${allName(plates)}.zip`, mime: 'application/zip', bytes: zipStore(files, limit) };
}

const f = (x) => (Math.round(x * 1e5) / 1e5).toString();
const NOT_XML = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu; // forbidden by XML 1.0, also as a reference
const esc = (s) => String(s).replace(NOT_XML, '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

// ---- minimal ZIP writer (store, no compression) ----
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(chunks) {
  let c = 0xffffffff;
  for (const d of chunks) for (let i = 0; i < d.length; i++) c = CRC_TABLE[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const MOST_FILES = 65_535; // the end record counts them in 16 bits
const sizeOf = (chunks) => chunks.reduce((s, c) => s + c.length, 0);
/** files: [[name, chunks]], the bytes of a file in pieces that follow each other. */
function zipStore(files, limit) {
  if (files.length > MOST_FILES) throw tooLarge();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const nb = utf8.encode(name), size = sizeOf(data);
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0, true);
    lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true);
    lh.setUint16(26, nb.length, true); lh.setUint16(28, 0, true);
    chunks.push(new Uint8Array(lh.buffer), nb, ...data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
    ch.setUint16(8, 0, true); ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
    ch.setUint16(28, nb.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nb);
    offset += 30 + nb.length + size;
  }
  const cdSize = sizeOf(central), total = offset + cdSize + 22;
  if (total > limit) throw tooLarge(); // before the array that holds it all
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}
