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

/** One or more objects in a 3MF. objects: [{ mesh, name, offset: [x, y, z] }] (offset = build placement). */
export function meshesTo3MF(objects, title = 'Underware') {
  const parts = [];
  parts.push('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n');
  parts.push(`<metadata name="Title">${esc(title)}</metadata>\n<metadata name="Application">Underware for openGrid - parametric ${VERSION}</metadata>\n<resources>\n`);
  objects.forEach(({ mesh, name }, o) => {
    const { vertProperties: vp, triVerts: tv, numProp: np } = mesh;
    parts.push(`<object id="${o + 1}" name="${esc(name)}" type="model">\n<mesh>\n<vertices>\n`);
    for (let i = 0, n = vp.length / np; i < n; i++) {
      const j = i * np;
      parts.push(`<vertex x="${f(vp[j])}" y="${f(vp[j + 1])}" z="${f(vp[j + 2])}"/>\n`);
    }
    parts.push('</vertices>\n<triangles>\n');
    for (let t = 0; t < tv.length; t += 3) parts.push(`<triangle v1="${tv[t]}" v2="${tv[t + 1]}" v3="${tv[t + 2]}"/>\n`);
    parts.push('</triangles>\n</mesh>\n</object>\n');
  });
  parts.push('</resources>\n<build>\n');
  objects.forEach(({ offset }, o) => {
    const [x, y, z] = offset ?? [0, 0, 0];
    parts.push(offset ? `<item objectid="${o + 1}" transform="1 0 0 0 1 0 0 0 1 ${f(x)} ${f(y)} ${f(z)}"/>\n` : `<item objectid="${o + 1}"/>\n`);
  });
  parts.push('</build>\n</model>\n');

  const enc = new TextEncoder();
  return zipStore([
    ['[Content_Types].xml', enc.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')],
    ['_rels/.rels', enc.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')],
    ['3D/3dmodel.model', enc.encode(parts.join(''))],
  ]);
}
export const meshTo3MF = (mesh, name = 'Underware') => meshesTo3MF([{ mesh, name }], name);

/** Bounding box of a mesh: { min: [x,y,z], max: [x,y,z] } */
export function meshBounds({ vertProperties: vp, numProp: np }) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vp.length; i += np) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], vp[i + k]); max[k] = Math.max(max[k], vp[i + k]); }
  return { min, max };
}

/** Lay parts out in rows on the print bed (gap in mm). Returns one build offset per part. */
export function arrange(bounds, bed = 250, gap = 6) {
  let x = 0, y = 0, row = 0;
  return bounds.map(({ min, max }) => {
    const w = max[0] - min[0], d = max[1] - min[1];
    if (x > 0 && x + w > bed) { x = 0; y += row + gap; row = 0; }
    const off = [x - min[0], y - min[1], -min[2]];
    x += w + gap; row = Math.max(row, d);
    return off;
  });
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
function crc32(d) {
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = CRC_TABLE[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipStore(files) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const nb = enc.encode(name);
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0, true);
    lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
    lh.setUint16(26, nb.length, true); lh.setUint16(28, 0, true);
    chunks.push(new Uint8Array(lh.buffer), nb, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
    ch.setUint16(8, 0, true); ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, nb.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nb);
    offset += 30 + nb.length + data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}
