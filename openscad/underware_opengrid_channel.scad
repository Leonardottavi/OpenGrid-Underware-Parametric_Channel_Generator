// Underware for openGrid – parametric channels: straight, ramp (height transition),
// curve/corner (L), T and X.
// Compatible with MakerWorld "Parametric Model Maker" and OpenSCAD desktop (Customizer).
// Same geometry as the web app (web/geometry.js). Units: mm.
// The latches on top of the walls clip onto the Underware snaps mounted in the
// openGrid tiles (pitch 28 mm). Parts are exported with the floor on the bed.

/* [Forma / Shape] */
// Shape of the part
shape = "straight"; // [straight:Dritto / Straight, ramp:Rampa / Ramp (height transition), L:Curva o angolo / Curve or corner, T:Raccordo a T / T junction, X:Incrocio a X / X junction]

/* [Dimensioni / Size] */
// Width in openGrid cells (28 mm each)
width_units = 1; // [1:1:6]
// Straight/ramp: length in openGrid cells
length_units = 2; // [1:1:12]
// Straight/ramp: use a free length in mm instead of cells (latches only in complete cells)
use_free_length = false;
// Straight/ramp: free length (mm)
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

/* [Altezza / Height] */
// Height in mm, or as a multiple of the base height (18.6 mm)
height_mode = "mm"; // [mm:mm, mult:Multipli / Multiples of 18.6 mm]
// Wall height in mm (ramp: start height). Original = 18.6
wall_height = 18.6; // [10:0.1:60]
// Wall height as multiple of 18.6 mm (ramp: start height)
height_mult = 1; // [0.5:0.25:4]
// Ramp: end height in mm
wall_height_end = 37.2; // [10:0.1:80]
// Ramp: end height as multiple of 18.6 mm
height_mult_end = 2; // [0.5:0.25:4]

/* [Spessori / Thickness] */
// Wall thickness (mm). Outer width stays fixed, the inside gets narrower
wall_thickness = 2; // [1.2:0.1:5]
// Floor thickness (mm)
floor_thickness = 2; // [1.2:0.1:5]

/* [Estremità / Ends] */
// Straight/ramp: closed end at the start
cap_start = false;
// Straight/ramp: closed end at the end
cap_end = false;
// Latches that clip onto the snaps
latches = true;

/* [Uscite laterali / Side exits] */
// Straight/ramp: which joints get a side exit
exits_preset = "custom"; // [custom:Personalizzate / Custom, none:Nessuna / None, all:Tutte / All, left:Solo sinistra / Left only, right:Solo destra / Right only]
// Custom: one character per joint from the start, 1 = exit, 0 = wall. Left side (e.g. "0101")
exits_left = "";
// Custom: same for the right side
exits_right = "";
// Wall stub left above the floor at the exits (mm)
open_height = 2.6; // [0:0.1:10]

/* [Hidden] */
BASE_H = 18.6;     // wall height of the original channels
pitch = 28;        // openGrid pitch
edge_gap = 0.8;    // clearance between neighbouring parts
CH = 4;            // outer bottom chamfer
LATCH_HALF = 7.5;
SQ2 = sqrt(2);

S = pitch;
W = width_units;
hw = W * S / 2;
tw = wall_thickness;
tf = floor_thickness;
minH = tf + CH + 1;
is_linear = shape == "straight" || shape == "ramp";
H0 = max(minH, height_mode == "mult" ? height_mult * BASE_H : wall_height);
H1 = shape == "ramp" ? max(minH, height_mode == "mult" ? height_mult_end * BASE_H : wall_height_end) : H0;
H = max(H0, H1);   // built at the tallest height, the ramp lowers the floor
Xo = hw - edge_gap;
Xi = Xo - tw;
tc = (tw + tf) / 2;
ZT = H + 20;
cs_ = is_linear && cap_start;
ce_ = is_linear && cap_end;
r_curve = round(curve_radius);
A = (shape == "L" && r_curve > 0) ? max(1, arm_a) : arm_a;
B = (shape == "L") ? (r_curve > 0 ? max(1, arm_b) : arm_b) : max(1, arm_b);
yc = A * S + hw;   // junction / corner centre

// run = [rot, tx, ty, y0, y1, cap_start, cap_end, ext0, ext1, grid]
st_y0 = cs_ ? edge_gap : 0;
st_y1 = use_free_length ? length_mm : length_units * S - (ce_ ? edge_gap : 0);
R = hw + (r_curve - 1) * S;
runs =
  is_linear ? [[0, 0, 0, st_y0, st_y1, cs_, ce_, 1, 1, 0]]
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

// ramp: floor offset dz(y) = ra + rb*y
is_ramp = shape == "ramp" && abs(H0 - H1) > 1e-6;
rb = is_ramp ? (H0 - H1) / (st_y1 - st_y0) : 0;
ra = is_ramp ? (H - H0) - rb * st_y0 : 0;
SHEAR = [[1, 0, 0, 0], [0, 1, 0, 0], [0, rb, 1, ra], [0, 0, 0, 1]];
rot_x = -atan(rb);                       // print orientation: floor on the bed
inner_chamfer_top = CH - tw + tc * SQ2;
zA = max(CH, inner_chamfer_top) + 0.3;   // top of the floor zone

// side exits: joints between cells
joints = is_linear ? [for (k = [1 : max(1, ceil(st_y1 / S))]) if (k * S + 6.5 < st_y1 && k * S - 6.5 >= st_y0) k * S] : [];
function exit_on(str, i, side) =
  exits_preset == "all" ? true
  : exits_preset == "none" ? false
  : exits_preset == "left" ? side == "L"
  : exits_preset == "right" ? side == "R"
  : (i < len(str) && str[i] == "1");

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

// ---------- assembled parts ----------
module cavities() {
  for (r = runs) place(r) run_cavity(r[3], r[4], r[5], r[6], r[7], r[8]);
  for (a = arcs) arc(a, side_inner(a[2]));
}
module shell() {
  difference() {
    union() {
      for (r = runs) place(r) run_outer(r[3], r[4], r[5], r[6]);
      for (a = arcs) arc(a, side_outer(a[2]));
    }
    cavities();
  }
}
module zbox(z0, z1) { translate([-Xo - 10, st_y0 - 10, z0]) cube([2 * Xo + 20, st_y1 - st_y0 + 20, z1 - z0]); }

// ramp: floor zone sheared along the ramp, walls kept up to the flat latch plane
module ramp_shell() {
  multmatrix(SHEAR) intersection() { shell(); zbox(-1, zA); }
  intersection() {
    shell();
    zbox(zA - 0.5, ZT + 10);
    multmatrix(SHEAR) zbox(zA - 0.5, ZT + 10);
  }
}

module exits() {
  zc = tf + open_height;
  BIG = 1000;
  for (i = [0 : len(joints) - 1]) {
    yk = joints[i];
    win = [[yk - 4.5, zc], [yk + 4.5, zc], [yk + 6.5, zc + 2], [yk + 6.5, BIG], [yk - 6.5, BIG], [yk - 6.5, zc + 2]];
    if (exit_on(exits_left, i, "L")) prismX(win, -Xo - 5, -Xi + 2);
    if (exit_on(exits_right, i, "R")) prismX(win, Xi - 2, Xo + 5);
  }
}

module part() {
  difference() {
    union() {
      if (is_ramp) ramp_shell(); else shell();
      if (latches) difference() {
        for (r = runs) place(r) run_latches(r[3], r[4], r[5], r[6], r[9]);
        cavities();
      }
    }
    if (len(joints) > 0) multmatrix(SHEAR) exits();
  }
}

// ---------- model (ramp: rotated so the floor lies on the bed) ----------
translate([0, 0, -ra * cos(rot_x)]) rotate([rot_x, 0, 0]) part();
