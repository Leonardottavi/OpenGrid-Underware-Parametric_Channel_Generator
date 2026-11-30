// Underware for openGrid – parametric channels: straight, curve/corner (L), T and X
// Compatible with MakerWorld "Parametric Model Maker" and OpenSCAD desktop (Customizer).
// Same geometry as the web app (web/geometry.js). Units: mm.
// The flat outer face lies on the bed; the latches on top of the walls clip onto
// the Underware snaps mounted in the openGrid tiles (pitch 28 mm).

/* [Forma / Shape] */
// Shape of the part
shape = "straight"; // [straight:Dritto / Straight, L:Curva o angolo / Curve or corner, T:Raccordo a T / T junction, X:Incrocio a X / X junction]
// Straight only: closed channel or channel with side cable exits at every joint
channel_type = "closed"; // [closed:Chiuso / Closed, open:Aperto / Open (side exits)]

/* [Dimensioni / Size] */
// Width in openGrid cells (28 mm each)
width_units = 1; // [1:1:6]
// Straight: length in openGrid cells
length_units = 2; // [1:1:12]
// Straight: use a free length in mm instead of cells (latches only in complete cells)
use_free_length = false;
// Straight: free length (mm)
length_mm = 56; // [10:0.5:336]
// L: curve radius in cells (0 = sharp corner)
curve_radius = 1; // [0:1:4]
// L/T/X: first arm (cells)
arm_a = 1; // [0:1:8]
// L: second arm · T/X: right branch (cells)
arm_b = 1; // [0:1:8]
// T/X: arm after the junction (cells)
arm_c = 1; // [0:1:8]
// X: left branch (cells)
arm_d = 1; // [1:1:8]
// Wall height (mm). Original = 18.6
wall_height = 18.6; // [10:0.1:60]

/* [Spessori / Thickness] */
// Wall thickness (mm). Outer width stays fixed, the inside gets narrower
wall_thickness = 2; // [1.2:0.1:5]
// Floor thickness (mm)
floor_thickness = 2; // [1.2:0.1:5]

/* [Estremità e aperture / Ends and openings] */
// Straight: closed end at the start
cap_start = false;
// Straight: closed end at the end
cap_end = false;
// Straight open type: side exits on the left
open_left = true;
// Straight open type: side exits on the right
open_right = true;
// Wall stub left above the floor at the exits (mm)
open_height = 2.6; // [0:0.1:10]
// Latches that clip onto the snaps
latches = true;

/* [Hidden] */
pitch = 28;        // openGrid pitch
edge_gap = 0.8;    // clearance between neighbouring parts
CH = 4;            // outer bottom chamfer
LATCH_HALF = 7.5;
SQ2 = sqrt(2);

S = pitch;
W = width_units;
hw = W * S / 2;
H = max(floor_thickness + CH + 1, wall_height);
tw = wall_thickness;
tf = floor_thickness;
Xo = hw - edge_gap;
Xi = Xo - tw;
tc = (tw + tf) / 2;
ZT = H + 20;
is_straight = shape == "straight";
r_curve = round(curve_radius);
A = (shape == "L" && r_curve > 0) ? max(1, arm_a) : arm_a;
B = (shape == "L") ? (r_curve > 0 ? max(1, arm_b) : arm_b) : max(1, arm_b);
yc = A * S + hw;   // junction / corner centre

// run = [rot, tx, ty, y0, y1, cap_start, cap_end, ext0, ext1, grid]
st_y0 = cap_start ? edge_gap : 0;
st_y1 = use_free_length ? length_mm : length_units * S - (cap_end ? edge_gap : 0);
R = hw + (r_curve - 1) * S;
runs =
  is_straight ? [[0, 0, 0, st_y0, st_y1, cap_start, cap_end, 1, 1, 0]]
  : (shape == "L" && r_curve > 0) ? concat(
      [[0, 0, 0, 0, A * S, false, false, 1, 0, 0]],
      B > 0 ? [[-90, R, A * S + R, 0, B * S, false, false, 0, 1, 0]] : [])
  : shape == "L" ? concat(
      [[0, 0, 0, 0, (A + W) * S - edge_gap, false, true, 1, 1, 0]],
      B > 0 ? [[-90, 0, yc, 0, hw + B * S, false, false, 0, 1, hw]] : [])
  : concat(
      [[0, 0, 0, 0, (A + W + arm_c) * S, false, false, 1, 1, 0]],
      [[-90, 0, yc, 0, hw + B * S, false, false, 0, 1, hw]],
      shape == "X" ? [[90, 0, yc, 0, hw + max(1, arm_d) * S, false, false, 0, 1, hw]] : []);
arcs = (shape == "L" && r_curve > 0) ? [[R, A * S, R]] : [];  // [cx, cy, R], swept 90..180°

// ---------- helpers ----------
module prismY(pts, ya, yb) { translate([0, yb, 0]) rotate([90, 0, 0]) linear_extrude(yb - ya) polygon(pts); }
module prismX(pts, xa, xb) { translate([xa, 0, 0]) rotate([90, 0, 90]) linear_extrude(xb - xa) polygon(pts); }
module prismZ(pts, za, zb) { translate([0, 0, za]) linear_extrude(zb - za) polygon(pts); }

function plan_rect(x, ya, yb, c, capA, capB) = concat(
  capA ? [[-x + c, ya], [x - c, ya], [x, ya + c]] : [[-x, ya], [x, ya]],
  capB ? [[x, yb - c], [x - c, yb], [-x + c, yb], [-x, yb - c]] : [[x, yb], [-x, yb]],
  capA ? [[-x, ya + c]] : []
);
function side_outer(c) = [[c - Xo + CH, 0], [c + Xo - CH, 0], [c + Xo, CH], [c + Xo, H], [c - Xo, H], [c - Xo, CH]];
function side_inner(c) =
  let (kLine = (Xo - CH) - tc * SQ2, xa = kLine + tf, zb = Xi - kLine)
  (xa < Xi && zb > tf)
    ? [[c - xa, tf], [c + xa, tf], [c + Xi, zb], [c + Xi, ZT], [c - Xi, ZT], [c - Xi, zb]]
    : [[c - Xi, tf], [c + Xi, tf], [c + Xi, ZT], [c - Xi, ZT]];

module place(r) { translate([r[1], r[2], 0]) rotate([0, 0, r[0]]) children(); }

// ---------- straight run (local: along +Y, centred on X = 0) ----------
module run_outer(y0, y1, cs, ce) {
  endp = concat(
    cs ? [[y0, CH], [y0 + CH, 0]] : [[y0, 0]],
    ce ? [[y1 - CH, 0], [y1, CH]] : [[y1, 0]],
    [[y1, H], [y0, H]]
  );
  intersection() {
    prismY(side_outer(0), y0, y1);
    prismX(endp, -Xo, Xo);
    prismZ(plan_rect(Xo, y0, y1, CH, cs, ce), 0, H);
  }
}

module run_cavity(y0, y1, cs, ce, ext0, ext1) {
  L = y1 - y0;
  Yi0 = cs ? y0 + tw : y0 - ext0;
  Yi1 = ce ? y1 - tw : y1 + ext1;
  ka = (L / 2 - CH) - tc * SQ2;
  ym = (y0 + y1) / 2;
  ya = ka + tf; zb = (L / 2 - tw) - ka;
  ok = ya < L / 2 - tw && zb > tf;
  endp = concat(
    (cs && ok) ? [[Yi0, zb], [ym - ya, tf]] : [[Yi0, tf]],
    (ce && ok) ? [[ym + ya, tf], [Yi1, zb]] : [[Yi1, tf]],
    [[Yi1, ZT], [Yi0, ZT]]
  );
  ci = max(0.01, CH - tw * (2 - SQ2));
  intersection() {
    prismY(side_inner(0), Yi0, Yi1);
    prismX(endp, -Xi - 1, Xi + 1);
    prismZ(plan_rect(Xi, Yi0, Yi1, ci, cs, ce), tf, ZT);
  }
}

// latch, local: x along the wall, y outwards (0 = outer face)
module latch() {
  prof = [
    [-tw, H - 0.5], [-0.7, H - 0.5], [-0.7, H + 1.4], [-0.525, H + 1.436], [-0.325, H + 1.936],
    [0, H + 2.4], [0, H + 3.0], [-0.362, H + 3.207], [-0.7, H + 3.4], [-tw, H + 3.4]
  ];
  ramp = [
    [-LATCH_HALF, H - 1], [LATCH_HALF, H - 1], [LATCH_HALF, H + 1.4],
    [LATCH_HALF - 2, H + 3.4], [-LATCH_HALF + 2, H + 3.4], [-LATCH_HALF, H + 1.4]
  ];
  intersection() {
    prismX(prof, -LATCH_HALF - 1, LATCH_HALF + 1);
    prismY(ramp, -5, 5);
  }
}

module run_latches(y0, y1, cs, ce, grid) {
  first = ceil((y0 - grid) / S - 1);
  last = floor((y1 - grid) / S);
  for (i = [first : last]) {
    c = grid + (i + 0.5) * S;
    if (c + LATCH_HALF <= y1 + 1e-6 && c - LATCH_HALF >= y0 - 1e-6) {
      translate([Xo, c, 0]) rotate([0, 0, -90]) latch();
      translate([-Xo, c, 0]) rotate([0, 0, 90]) latch();
    }
  }
  for (j = [0 : W - 1]) {
    c = -hw + (j + 0.5) * S;
    if (ce) translate([c, y1, 0]) latch();
    if (cs) translate([c, y0, 0]) rotate([0, 0, 180]) latch();
  }
}

// ---------- quarter arc ----------
module arc(a, pts) {
  full = 4 * max(16, ceil((2 * PI * (a[2] + Xo)) / 1.6 / 4));
  translate([a[0], a[1], 0]) rotate([0, 0, 90]) rotate_extrude(angle = 90, $fn = full) polygon(pts);
}

// ---------- side exits (straight, open) ----------
module exits() {
  zc = tf + open_height;
  BIG = 1000;
  for (k = [1 : max(1, ceil(st_y1 / S))]) {
    yk = k * S;
    if (yk + 6.5 < st_y1 && yk - 6.5 >= st_y0) {
      win = [[yk - 4.5, zc], [yk + 4.5, zc], [yk + 6.5, zc + 2], [yk + 6.5, BIG], [yk - 6.5, BIG], [yk - 6.5, zc + 2]];
      if (open_left) prismX(win, -Xo - 5, -Xi + 2);
      if (open_right) prismX(win, Xi - 2, Xo + 5);
    }
  }
}

// ---------- model ----------
difference() {
  union() {
    for (r = runs) place(r) run_outer(r[3], r[4], r[5], r[6]);
    for (a = arcs) arc(a, side_outer(a[2]));
    if (latches) for (r = runs) place(r) run_latches(r[3], r[4], r[5], r[6], r[9]);
  }
  for (r = runs) place(r) run_cavity(r[3], r[4], r[5], r[6], r[7], r[8]);
  for (a = arcs) arc(a, side_inner(a[2]));
  if (is_straight && channel_type == "open") exits();
}
