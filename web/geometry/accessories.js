// Accessories that slide onto the Underware snaps: cable hook, holder (sleeve for a power
// supply or other box) and cable winder. All share one frame: profile in XY (Y towards the
// board, plate with the dovetail snap slots on top), extruded along Z.
import { HOLDER_RIM, HOLDER_RIM_Z, HOOK_CHAMFER, HOOK_PLATE, SLOT_WB, holderDz, holderWi, holderWindowW, holderWindowL, holderWindowSpan, HOLDER_WIN_MIN, holderSlotMask, holderMaxSlots, maxSlots, partDz, slotMask, slotXs, slotZ, snapCols, snapRowZs, snapRails, winderRailMask } from './params.js';
import { chamferedExtrude, snapSlots } from './kit.js';

// ---------------- hook ----------------
// 2D profile in (x, y): y = 0 under the cables, y = top against the grid.
export function hookLayout(q) {
  const S = q.pitch, t = q.hookWall, W = q.hookCells * S;
  const Yp = t + q.hookInner, Yt = Yp + HOOK_PLATE;
  const dbl = q.hookSides === 'double';
  const xp0 = dbl ? (W - q.hookMount * S) / 2 : W - q.hookMount * S, xp1 = dbl ? (W + q.hookMount * S) / 2 : W;
  const covered = (x) => x >= xp0 - 1e-6 && x <= xp1 + 1e-6;
  const lipTop = (xc) => Yp - (covered(xc) ? q.hookGap : Math.min(q.hookGap, 3));
  const tips = [{ x: 0, top: lipTop(t / 2) }];
  if (dbl) tips.push({ x: W - t, top: lipTop(W - t / 2) });
  const spans = dbl ? [[t, W / 2 - t / 2], [W / 2 + t / 2, W - t]] : [[t, W - t]];
  const prongs = [];
  const n = q.hookGrooves;
  for (const [c0, c1] of spans) {
    const w = (c1 - c0 - (n - 1) * t) / n;
    for (let i = 1; i < n; i++) {
      const x = c0 + i * w + (i - 1) * t;
      prongs.push({ x, top: lipTop(x + t / 2) });
    }
  }
  const slots = [];
  for (let i = 0; i < q.hookMount; i++) slots.push(xp0 + (i + 0.5) * S);
  return { S, t, W, Yp, Yt, dbl, xp0, xp1, tips, prongs, slots };
}

function hookProfile(k, q) {
  const { CrossSection } = k;
  const { keep } = k;
  const L = hookLayout(q);
  const { t, W, Yp, Yt, dbl, xp0, xp1 } = L;
  const rect = (x0, y0, x1, y1) => keep(keep(CrossSection.square([x1 - x0, y1 - y0])).translate([x0, y0]));
  const circ = (x, y, r) => keep(keep(CrossSection.circle(r, 48)).translate([x, y]));
  // corner piece: square r×r in quadrant (dx,dy) from (x,y) minus the circle of radius r
  const corner = (x, y, dx, dy, r) => keep(rect(Math.min(x, x + dx * r), Math.min(y, y + dy * r), Math.max(x, x + dx * r), Math.max(y, y + dy * r))
    .subtract(circ(x + dx * r, y + dy * r, r)));
  const solid = [rect(0, 0, W, t), rect(xp0, Yp, xp1, Yt)];
  const fill = [], cut = [];
  if (dbl) {
    const a = W / 2 - t / 2, b = W / 2 + t / 2;
    solid.push(rect(a, 0, b, Yp));
    fill.push(corner(a, t, -1, 1, 6), corner(b, t, 1, 1, 6), corner(a, Yp, -1, -1, 6), corner(b, Yp, 1, -1, 6));
    cut.push(corner(0, 0, 1, 1, 6), corner(W, 0, -1, 1, 6));
  } else {
    solid.push(rect(W - t, 0, W, Yt));
    fill.push(corner(W - t, t, -1, 1, 6), corner(W - t, Yp, -1, -1, 6));
    cut.push(corner(0, 0, 1, 1, 6), corner(W, 0, -1, 1, 10));
  }
  for (const tp of L.tips) {
    solid.push(rect(tp.x, 0, tp.x + t, tp.top), circ(tp.x + t / 2, tp.top, t / 2));
    if (tp.x === 0) fill.push(corner(t, t, 1, 1, 2)); else fill.push(corner(tp.x, t, -1, 1, 2));
  }
  for (const p of L.prongs) {
    solid.push(rect(p.x, 0, p.x + t, p.top), circ(p.x + t / 2, p.top, t / 2));
    fill.push(corner(p.x, t, -1, 1, 2), corner(p.x + t, t, 1, 1, 2));
  }
  // free plate ends: rounded underside
  cut.push(corner(xp0, Yp, 1, 1, 2));
  if (dbl) cut.push(corner(xp1, Yp, -1, 1, 2));
  let prof = keep(CrossSection.union([...solid, ...fill]));
  prof = keep(prof.subtract(keep(CrossSection.union(cut))));
  return { prof, L };
}

export function buildHook(k, q) {
  const { Manifold, CrossSection, keep, prismZ } = k;
  const { prof, L } = hookProfile(k, q);
  const Dz = q.hookDepth * q.pitch;
  let body = chamferedExtrude(k, prof, Dz);
  body = keep(body.subtract(snapSlots(k, L.slots, L.Yt, Dz, slotZ(q).zc, slotZ(q).open)));
  return body;
}

// ---------------- holder ----------------
// Same frame as the hook: profile in XY (Y = towards the board, plate on top), extruded along Z.
// A closed sleeve: floor, two walls and the top plate with the snap slots; the object slides in along Z.
export function holderLayout(q) {
  const t = q.holderWall, Wi = holderWi(q), Hi = q.holderHeight + q.holderClear;
  const W = Wi + 2 * t, Yp = t + Hi, Yt = Yp + HOOK_PLATE;
  // slots always sit on the same pitch grid (the full set, centred on the plate);
  // fewer slots = the most central ones of that set, so they never move to half-pitch positions
  const rails = snapRails(q, W);
  return { t, Wi, Hi, W, Yp, Yt, rails, slots: rails.map((r) => r.x), snaps: rails.reduce((a, r) => a + r.n, 0) };
}

export function buildHolder(k, q) {
  const { Manifold, CrossSection, keep, prismZ } = k;
  const L = holderLayout(q);
  const { t, W, Yp, Yt } = L;
  const Dz = holderDz(q);
  const rect = (x0, y0, x1, y1) => keep(keep(CrossSection.square([x1 - x0, y1 - y0])).translate([x0, y0]));
  const rnd = (cs, r) => keep(keep(cs.offset(-r, 'Round', 2, 48)).offset(r, 'Round', 2, 48));
  // outer outline with rounded corners, cavity with small fillets
  const outer = rnd(rect(0, 0, W, Yt), 3);
  const inner = keep(keep(rect(t + 1.5, t + 1.5, W - t - 1.5, Yp - 1.5)).offset(1.5, 'Round', 2, 48));
  const prof = keep(outer.subtract(inner));
  // end stop: same outline as the sleeve, with the cavity cut down by a band from the floor or the plate
  // (cavity corners re-filleted), so the lip blends into the walls and gets the same end chamfer
  const stopAt = (q.holderStop === 'both' ? ['start', 'end'] : q.holderStop === 'none' ? [] : [q.holderStop]);
  const th = q.holderStopThick, sh = Math.min(q.holderStopHeight, L.Hi);
  const band = q.holderStopFrom === 'top' ? rect(0, Yp - sh, W, Yt) : rect(0, 0, W, t + sh);
  const lipProf = stopAt.length ? keep(outer.subtract(rnd(keep(inner.subtract(band)), 1.5))) : prof;
  const body = chamferedExtrude(k, prof, Dz, {
    p0: stopAt.includes('start') ? lipProf : null, z0: th,
    p1: stopAt.includes('end') ? lipProf : null, z1: Dz - th,
  });
  // one rail per chosen column, open at the far end, round stop at its innermost snap
  const cuts = [railCuts(k, L.rails, Yt, Dz)];
  // floor opening, open at the far end (the top when printed): no edge to bridge, so no supports.
  // It starts above the bottom rim (or a thicker floor lip at the start); a floor lip at the far end keeps
  // its band, so there the opening stops below it.
  // Its length is counted down from that open end (holderWindowL).
  const span = holderWindowSpan(q), endLip = span.endLip;
  const w0 = span.end - holderWindowL(q);
  const wx = holderWindowW(q), xw = t + (L.Wi - wx) / 2; // centred across the floor
  const r = Math.min(5, wx / 2 - 0.1);
  const w1 = endLip ? span.end : Dz + r + 1;
  const wz = w1 - w0;
  if (q.holderWindow && wx >= HOLDER_WIN_MIN - 1e-9 && wz > 6) {
    // rounded opening in the floor (drawn in the XZ plane); with endLip the corners at both ends are rounded
    const rr = Math.min(r, wz / 2 - 0.1);
    const wcs = keep(keep(keep(CrossSection.square([wx - 2 * rr, wz - 2 * rr])).translate([xw + rr, w0 + rr])).offset(rr, 'Round', 2, 48));
    cuts.push(keep(keep(keep(wcs.extrude(t + 2)).rotate([90, 0, 0])).translate([0, t + 1, 0])));
  }
  return keep(body.subtract(keep(Manifold.union(cuts))));
}

// ---------- cable winder ----------
// Same frame as the hook: profile in XY (Y towards the board, plate on top at Yt), extruded along Z.
// A plate on the snaps with two arms hanging down; the spare cable is wound around both arms and
// rests in the pocket outside each arm, held by a ledge with a raised tip. The outer width is a whole
// number of cells, so other parts fit right next to it; the cable stays inside that footprint.
export function winderLayout(q) {
  const P = q.pitch, W = q.winderCells * P, ta = q.winderThick, m = q.winderPocket;
  const La = q.winderArm, Yt = La + HOOK_PLATE, Dz = q.winderDepth * P;
  const tw = Math.min(4, m / 3);
  const h = La - ta;                      // free height of the pocket (plate to ledge)
  const d = q.winderCable;
  const turns = Math.floor((m - tw) / d) * Math.floor(h / d); // each turn passes through both pockets
  const turnLen = 2 * (W - 2 * m) + 2 * Dz + Math.PI * d;
  const rails = snapRails(q, W);
  return { W, ta, m, La, Yt, Dz, tw, h, turns, turnLen, capacity: turns * turnLen, rails, slots: rails.map((r) => r.x), snaps: rails.reduce((a, r) => a + r.n, 0) };
}

export function buildWinder(k, q) {
  const { Manifold, CrossSection, keep, prismZ } = k;
  const L = winderLayout(q);
  const { W, ta, m, La, Yt, Dz, tw } = L;
  const rect = (x0, y0, x1, y1) => keep(keep(CrossSection.square([x1 - x0, y1 - y0])).translate([x0, y0]));
  const parts = [rect(0, La, W, Yt)];
  for (const mx of [false, true]) {
    const r = (x0, y0, x1, y1) => (mx ? rect(W - x1, y0, W - x0, y1) : rect(x0, y0, x1, y1));
    parts.push(r(m, 0, m + ta, La + 1), r(0, 0, m + ta, ta));
    if (q.winderLip > 0) parts.push(r(0, 0, tw, ta + q.winderLip));
  }
  let prof = keep(CrossSection.union(parts));
  // fillets in the inner corners, then rounded outer corners
  prof = keep(keep(prof.offset(3, 'Round', 2, 48)).offset(-3, 'Round', 2, 48));
  prof = keep(keep(prof.offset(-1.5, 'Round', 2, 48)).offset(1.5, 'Round', 2, 48));
  const body = chamferedExtrude(k, prof, Dz);
  return keep(body.subtract(railCuts(k, L.rails, Yt, Dz)));
}

// rails: each a slot from the open far end down to the stop at its innermost snap
function railCuts(k, rails, Yt, Dz) {
  return k.keep(k.Manifold.union(rails.map((r) => snapSlots(k, [r.x], Yt, Dz, r.zc, 1))));
}

// ---------- snap plan (panel editor and 3D picking) ----------
/** The snap rails of a holder or winder plate: columns xs across, snap rows zs along the depth (row 0 at the
 *  open end), lens = snaps on each column's rail (0 = unused), plate face Yt and the sizes the editor draws. */
export function snapPlan(q) {
  let W, Yt, mask;
  if (q.shape === 'holder') { ({ W, Yt } = holderLayout(q)); mask = holderSlotMask(q); }
  else if (q.shape === 'winder') { ({ W, Yt } = winderLayout(q)); mask = winderRailMask(q); }
  else return null;
  const m = snapCols(q), P = q.pitch;
  const xs = Array.from({ length: m }, (_, i) => W / 2 + (i - (m - 1) / 2) * P);
  return { W, Dz: partDz(q), Yt, xs, lens: [...mask].map(Number), zs: snapRowZs(q), pitch: P, slotHalf: SLOT_WB, plate: HOOK_PLATE };
}
/** Patch that sets the rails from a function (i column, plan) -> snaps on that rail; null if no rail would be left. */
export function snapPatch(q, len) {
  const plan = snapPlan(q);
  if (!plan) return null;
  const bits = plan.xs.map((_, i) => Math.max(0, Math.min(plan.zs.length, len(i, plan)))).join('');
  if (!/[1-9]/.test(bits)) return null;
  return q.shape === 'holder' ? { holderSlots: bits, holderMount: 0 } : { winderSlots: bits };
}
/** Patch for a click on snap (i column, j row): the rail of column i reaches down to that snap; clicking its
 *  innermost snap shortens it by one (off when it was a single snap; at least one rail stays). */
export function toggleSnap(q, i, j = 0) {
  const plan = snapPlan(q);
  return plan && snapPatch(q, (a, p) => (a !== i ? p.lens[a] : p.lens[a] === j + 1 ? j : j + 1));
}
