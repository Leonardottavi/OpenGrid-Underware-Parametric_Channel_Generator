// Shared helpers on top of manifold-3d: memory-tracked kit, latches, snap slots, result packaging.
import { HOOK_CHAMFER, SLOT_B, SLOT_DEPTH, SLOT_KEY_R, SLOT_KEY_SLIDE, SLOT_T, SLOT_WB, SLOT_WT } from './params.js';

// ---------------- shared helpers ----------------
export function makeKit(wasm) {
  const { Manifold, CrossSection } = wasm;
  const garbage = [];
  const keep = (m) => { garbage.push(m); return m; };
  // polygon -> cross-section, any winding
  const cs = (pts) => {
    let a = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q2 = pts[(i + 1) % pts.length]; a += p[0] * q2[1] - q2[0] * p[1]; }
    return keep(CrossSection.ofPolygons([a < 0 ? [...pts].reverse() : pts]));
  };
  // polygon in (x,z) extruded along Y from ya to yb
  const prismY = (pts, ya, yb) =>
    keep(keep(keep(cs(pts).extrude(yb - ya)).rotate([90, 0, 0])).translate([0, yb, 0]));
  // polygon / cross-section in (y,z) extruded along X from xa to xb
  const prismX = (pts, xa, xb) =>
    keep(keep(keep((Array.isArray(pts) ? cs(pts) : pts).extrude(xb - xa)).rotate([90, 0, 90])).translate([xa, 0, 0]));
  // polygon in (x,y) extruded along Z from za to zb
  const prismZ = (pts, za, zb) =>
    keep(keep((Array.isArray(pts) ? cs(pts) : pts).extrude(zb - za)).translate([0, 0, za]));
  const box = (x0, y0, z0, x1, y1, z1) => keep(keep(Manifold.cube([x1 - x0, y1 - y0, z1 - z0])).translate([x0, y0, z0]));
  const place = (m, rot, tx, ty) => keep(keep(rot ? m.rotate([0, 0, rot]) : m).translate([tx, ty, 0]));
  // keep the part where n·p >= d
  const half = (m, n, d) => {
    const l = Math.hypot(...n);
    return keep(m.trimByPlane(n.map((v) => v / l), d / l));
  };
  const union = (list) => (list.length === 1 ? list[0] : keep(Manifold.union(list)));
  const free = () => { for (const m of garbage) { try { m.delete(); } catch { /* already freed */ } } };
  return { Manifold, CrossSection, keep, cs, prismY, prismX, prismZ, box, place, half, union, free };
}

// latch, local frame: x = s (along the wall), y = u (outwards, 0 = outer face), z
export function makeLatch(k, H, tw, halfLen) {
  const prof = [
    [-tw, H - 0.5], [-0.7, H - 0.5], [-0.7, H + 1.4], [-0.525, H + 1.436], [-0.325, H + 1.936],
    [0, H + 2.4], [0, H + 3.0], [-0.362, H + 3.207], [-0.7, H + 3.4], [-tw, H + 3.4],
  ];
  const ramp = [
    [-halfLen, H - 1], [halfLen, H - 1], [halfLen, H + 1.4],
    [halfLen - 2, H + 3.4], [-halfLen + 2, H + 3.4], [-halfLen, H + 1.4],
  ];
  return k.keep(k.Manifold.intersection(k.prismX(prof, -halfLen - 1, halfLen + 1), k.prismY(ramp, -5, 5)));
}

export function finish(k, body, q, printTransform = null) {
  const mesh = body.getMesh();
  const bbox = body.boundingBox();
  const result = {
    mesh,
    volume: body.volume(),
    bbox,
    size: [0, 1, 2].map((i) => bbox.max[i] - bbox.min[i]),
    numTri: body.numTri(),
    genus: body.genus(),
    status: body.status?.(),
    printTransform,
    params: q,
  };
  k.free();
  return result;
}

// snap slots in a top plate at Y = Yt: dovetail along Z, open at the far end, round stop at zc
// open = 1: the slot runs from the stop to the far end (z = Dz); -1: to z = 0
// snap seats of holders and winders, each with its own dovetail and round stop at z, open towards the far
// end (z = Dz). A seat half a cell from that end is the standard slot running out of the part; a seat further
// in gets an entry pocket SLOT_KEY_SLIDE towards the far end: the snap goes straight in there, then the part
// slides SLOT_KEY_SLIDE until every snap sits against its stop.
export function snapSeats(k, seats, Yt, Dz) {
  const { Manifold, CrossSection, keep, prismZ } = k;
  const Ys = Yt - SLOT_DEPTH, y1 = Ys + SLOT_B, y2 = Yt - SLOT_T;
  const disc = (prof) => keep(keep(keep(CrossSection.ofPolygons([prof])).revolve(96)).rotate([-90, 0, 0]));
  const stop = disc([[0, Ys], [SLOT_WB, Ys], [SLOT_WB, y1], [SLOT_WT, y2], [SLOT_WT, Yt + 1], [0, Yt + 1]]);
  const entry = disc([[0, Ys], [SLOT_KEY_R, Ys], [SLOT_KEY_R, Yt + 1], [0, Yt + 1]]);
  const cuts = [];
  for (const { x, z } of seats) {
    const ze = z + SLOT_KEY_SLIDE, out = ze >= Dz - 1e-6;
    cuts.push(keep(stop.translate([x, 0, z])));
    cuts.push(prismZ([[x - SLOT_WB, Ys], [x + SLOT_WB, Ys], [x + SLOT_WB, y1], [x + SLOT_WT, y2], [x + SLOT_WT, Yt + 1],
      [x - SLOT_WT, Yt + 1], [x - SLOT_WT, y2], [x - SLOT_WB, y1]], z, out ? Dz + 1 : ze));
    if (!out) cuts.push(keep(entry.translate([x, 0, ze])));
  }
  return keep(Manifold.union(cuts));
}

export function snapSlots(k, xs, Yt, Dz, zc, open = 1) {
  const { Manifold, CrossSection, keep, prismZ } = k;
  const Ys = Yt - SLOT_DEPTH, y1 = Ys + SLOT_B, y2 = Yt - SLOT_T;
  const slots = [];
  for (const xc of xs) {
    const rev = keep(keep(keep(CrossSection.ofPolygons([[[0, Ys], [SLOT_WB, Ys], [SLOT_WB, y1], [SLOT_WT, y2], [SLOT_WT, Yt + 1], [0, Yt + 1]]]))
      .revolve(96)).rotate([-90, 0, 0]));
    slots.push(keep(rev.translate([xc, 0, zc])));
    slots.push(prismZ([[xc - SLOT_WB, Ys], [xc + SLOT_WB, Ys], [xc + SLOT_WB, y1], [xc + SLOT_WT, y2], [xc + SLOT_WT, Yt + 1],
      [xc - SLOT_WT, Yt + 1], [xc - SLOT_WT, y2], [xc - SLOT_WB, y1]], open > 0 ? zc : -1, open > 0 ? Dz + 1 : zc));
  }
  return keep(Manifold.union(slots));
}

// Profile (CrossSection in XY) extruded along Z from 0 to Dz, with the edges of both end faces
// chamfered in 3 steps of 0.2 mm. Optional end segments use a different profile:
// ends.p0 from 0 to ends.z0, ends.p1 from ends.z1 to Dz (e.g. the holder's end stops).
export function chamferedExtrude(k, prof, Dz, ends = {}) {
  const { Manifold, keep, prismZ } = k;
  const p0 = ends.p0 ?? prof, p1 = ends.p1 ?? prof;
  const z0 = ends.p0 ? ends.z0 : HOOK_CHAMFER, z1 = ends.p1 ? ends.z1 : Dz - HOOK_CHAMFER;
  const layers = [prismZ(prof, z0, z1)];
  if (z0 > HOOK_CHAMFER) layers.push(prismZ(p0, HOOK_CHAMFER, z0));
  if (z1 < Dz - HOOK_CHAMFER) layers.push(prismZ(p1, z1, Dz - HOOK_CHAMFER));
  for (let i = 0; i < 3; i++) {
    const d = -(HOOK_CHAMFER - (i + 0.5) * 0.2);
    layers.push(prismZ(keep(p0.offset(d, 'Round', 2, 48)), i * 0.2, (i + 1) * 0.2),
      prismZ(keep(p1.offset(d, 'Round', 2, 48)), Dz - (i + 1) * 0.2, Dz - i * 0.2));
  }
  return keep(Manifold.union(layers));
}
