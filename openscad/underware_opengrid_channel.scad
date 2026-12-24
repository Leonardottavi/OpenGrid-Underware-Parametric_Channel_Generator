// Underware for openGrid – parametric parts, version 3.0.0: straight channel, ramp (height transition),
// reducer (width transition), curve/corner (L), T, X, S/Z offset, Y junction, open T/X/Y/L pieces (whole-cell side
// openings, open corner), extreme X hub, bridge, cable hook, holder (sleeve for a
// power supply or other box) and cable winder (stores cables that are too long).
// Compatible with MakerWorld "Parametric Model Maker" and OpenSCAD desktop (Customizer).
// Same geometry as the web app (web/geometry.js). Units: mm.
// The latches on top of the walls clip onto the Underware snaps mounted in the
// openGrid tiles (pitch 28 mm). Channels are exported with the floor on the bed.
// The snaps themselves are the fixed openGrid interface: they are not generated here.
// Copyright (c) 2026 Lottavi. Licence: CC BY-NC-SA 4.0, https://creativecommons.org/licenses/by-nc-sa/4.0/
// Rebuilt and changed from "Underware for openGrid" by David D
// (https://makerworld.com/en/models/1175037-underware-for-opengrid, CC BY-NC-SA 4.0),
// a remix of "Underware - Ultimate Cable Management System (MB)" by Hands on Katie
// (https://makerworld.com/en/models/545105-underware-ultimate-cable-management-system-mb, CC BY-NC-SA 4.0)
// and of "openGrid - Wall/Desk mounting framework/ecosystem" by David D
// (https://makerworld.com/en/models/1179191-opengrid-wall-desk-mounting-framework-ecosystem, CC BY 4.0).

/* [Shape] */
// Shape of the part
shape = "straight"; // [straight:Straight, ramp:Ramp (height transition), reducer:Reducer (width transition), L:Curve or corner, T:T junction, X:X junction, S:S-Z offset, Y:Y junction, hub:Extreme X hub, bridge:Bridge, hook:Hook, holder:Holder, winder:Cable winder]

/* [Size] */
// Width in openGrid cells (28 mm each; hub: max 3; reducer: the wide end, min 2)
width_units = 1; // [1:1:6]
// Reducer: width of the narrow end in cells, at least one less than width_units
narrow_units = 1; // [1:1:5]
// Reducer: free cells to the left of the narrow end (0 = both left edges in line)
narrow_place = 0; // [0:1:5]
// Straight/ramp/reducer: length in openGrid cells (reducer: max 8, min 2 when both walls slant)
length_units = 2; // [1:1:12]
// Straight/ramp: use a free length in mm instead of cells (latches only in complete cells)
use_free_length = false;
// Straight/ramp: free length (mm)
length_mm = 56; // [10:0.5:336]
// L: curve radius in cells (0 = sharp corner)
curve_radius = 1; // [0:1:4]
// L/S/Y: first arm (cells) · T/X: Y- arm, the entry (origin 0 = centre of the junction)
arm_a = 1; // [0:1:8]
// L: second arm · T/X: X+ arm (cells)
arm_b = 1; // [0:1:8]
// S/Y: arm after the offset · T/X: Y+ arm (cells, 0 = the T ends at the junction)
arm_c = 1; // [0:1:8]
// X: X- arm (cells)
arm_d = 1; // [0:1:8]
// T/X: width of the X+ arm in cells (0 = same as width_units, the width of the Y- arm)
width_right = 0; // [0:1:6]
// T/X: width of the Y+ arm in cells (0 = same as width_units). The junction is as wide as the widest arms
width_end = 0; // [0:1:6]
// X: width of the X- arm in cells (0 = same as width_units)
width_left = 0; // [0:1:6]
// T/X: an arm narrower than the junction sits off its centre by this many half cells (- = towards X-/Y-);
// snapped so the arm's walls stay on the grid (an odd gap in cells allows only odd values, e.g. -1 / 1)
shift_a = 0; // [-5:1:5]
// T/X: same for the X+ arm (- = towards Y-)
shift_b = 0; // [-5:1:5]
// T/X: same for the Y+ arm (- = towards X-)
shift_c = 0; // [-5:1:5]
// X: same for the X- arm (- = towards Y-)
shift_d = 0; // [-5:1:5]

/* [S / Z / Y] */
// Sideways offset (cells)
offset_units = 1; // [1:1:6]
// Length of the offset part (cells; curved paths get longer if needed)
trans_units = 1; // [1:1:12]
// Path of the offset part: curved (S, round Y) or diagonal (Z, straight Y)
path_style = "round"; // [round:Curved (S), straight:Diagonal (Z)]
// S/Z: direction of the offset
offset_dir = "left"; // [left:Left, right:Right]
// Y: branches
y_branches = "left"; // [left:Left, right:Right, both:Both]
// Y: the main channel continues straight (with both branches)
y_main = true;

/* [Height] */
// Height in mm, or as a multiple of the base height (18.6 mm)
height_mode = "mm"; // [mm:mm, mult:Multiples of 18.6 mm]
// Wall height in mm (ramp: start height). Original = 18.6
wall_height = 18.6; // [10:0.1:60]
// Wall height as multiple of 18.6 mm (ramp: start height)
height_mult = 1; // [0.5:0.25:4]
// Ramp: end height in mm
wall_height_end = 37.2; // [10:0.1:60]
// Ramp: end height as multiple of 18.6 mm
height_mult_end = 2; // [0.5:0.25:4]

/* [Thickness] */
// Wall thickness (mm). Outer width stays fixed, the inside gets narrower
wall_thickness = 2; // [1.2:0.1:5]
// Floor thickness (mm)
floor_thickness = 2; // [1.2:0.1:5]

/* [Ends] */
// Straight/ramp: closed end at the start
cap_start = false;
// Straight/ramp: closed end at the end
cap_end = false;
// Latches that clip onto the snaps
latches = true;

/* [Side exits] */
// Which joints get a side exit. Custom: the strings below. Left and Right: straight/ramp only, other shapes read exits_joints
exits_preset = "custom"; // [custom:Custom, none:None, all:All, left:Left only, right:Right only]
// Straight/ramp, Custom: one character per joint from the start, 1 = exit, 0 = wall ("*" = all). Left side (e.g. "0101")
exits_left = "";
// Straight/ramp, Custom: same for the right side
exits_right = "";
// Order as in the web app: runs in layout order, left wall then right wall, along the run; joints at junctions,
// open ends and tight curves are skipped. The Customizer shows only the line directly above the parameter.
// Curve/T/X/S/Y: one character per wall joint, 1 = exit, 0 = wall ("*" = all)
exits_joints = "";
// Wall stub left above the floor at the exits (mm), at most the lower wall height - floor - 2
open_height = 2.6; // [0:0.1:10]

/* [Open pieces] */
// Straight (length in cells): whole-cell side openings, one character per cell, 1 = open ("*" = all). Left side. Open T = "010"
// Curve / corner (L): the cells of arm A from its open end, then those of arm B from the curve; left = outer side
opens_left = "";
// Same for the right side (curve / corner: inner side). Open X = "010" on both sides
opens_right = "";
// T/X/S/Y: whole-cell side openings (wall and clip), one character per wall cell, 1 = open ("*" = all); order as
// in the web app: runs in layout order, left wall then right wall, along the run; only cells with wall all along
opens_cells = "";
// Straight (length in cells): the last cell turns into an open corner (open L)
corner_end = "none"; // [none:None, left:Left, right:Right]

/* [Bridge] */
// Number of crossed channels (cells)
bridge_cross = 1; // [1:1:4]
// Wall height of the crossed channel (mm)
cross_height = 18.6; // [8:0.1:60]
// Only the first half (open side, to put next to a channel)
bridge_half = false;

/* [Hook] */
// Single or double-sided hook
hook_sides = "single"; // [single:Single, double:Double]
// Total width (cells; double: at least 2)
hook_cells = 1; // [1:1:6]
// Cells with a snap slot
hook_mount = 1; // [1:1:6]
// Cable grooves per side
hook_grooves = 1; // [1:1:4]
// Cable opening (mm)
hook_gap = 10; // [3:0.1:58]
// Inner height (mm)
hook_inner = 16; // [6:0.1:60]
// Wall thickness (mm)
hook_wall = 4; // [2:0.1:8]
// Depth along the snap (cells)
hook_depth = 1; // [1:1:3]

/* [Holder] */
// Width of the held object, e.g. a power supply (mm)
holder_width = 90; // [20:0.1:250]
// Use a width in whole openGrid cells instead (outer width = cells x 28 mm)
holder_use_cell_width = false;
// Outer width in cells, with holder_use_cell_width
holder_width_cells = 4; // [1:1:9]
// Thickness of the held object (mm)
holder_height = 40; // [5:0.1:120]
// Clearance around the object (mm)
holder_clear = 0.8; // [0:0.1:3]
// Wall and floor thickness (mm)
holder_wall = 3; // [2:0.1:6]
// Depth along the snap (cells); for long objects print several holders
holder_depth = 1; // [1:1:9]
// Use a free depth in mm instead of cells (the snap slots keep the standard length)
holder_use_free_depth = false;
// Free depth (mm)
holder_depth_mm = 28; // [28:0.1:256]
// Snap slots (0 = as many as fit)
holder_mount = 0; // [0:1:9]
// Snap rails, one digit per column from left to right = snaps on that rail from the open end (top as printed),
// 0 = unused, e.g. "303" = two rails of 3 snaps on the outer columns; empty = use holder_mount (one snap each)
holder_slots = "";
// Floor opened up to the top end (lighter, ventilated, prints without supports)
holder_window = true;
// Width of the floor opening, centred (mm); 0 = automatic (10 mm of floor on each side), at least 3 mm each side
holder_window_width = 0; // [0:0.5:250]
// Length of the floor opening, from its open end (top as printed) downwards (mm); 0 = as long as possible
holder_window_length = 0; // [0:0.5:256]
// End stop: lip at the start (side on the print bed), at the end, or both
holder_stop = "none"; // [none:None, start:Start, end:End, both:Both]
// The stop rises from the floor or hangs from the top plate (board side)
holder_stop_from = "floor"; // [floor:Floor, top:Top plate]
// Stop height into the cavity (mm)
holder_stop_height = 8; // [1:0.1:120]
// Stop thickness along the sleeve (mm)
holder_stop_thick = 3; // [1:0.1:10]

/* [Cable winder] */
// Footprint width in openGrid cells (outer width = cells x 28 mm, other parts fit right next to it)
winder_cells = 3; // [2:1:8]
// Arm length below the plate (mm)
winder_arm = 45; // [15:0.1:80]
// Cable space outside each arm (mm)
winder_pocket = 18; // [8:0.1:100]
// Arm and ledge thickness (mm)
winder_thick = 6; // [4:0.1:12]
// Retaining tip height (mm, 0 = none)
winder_lip = 3; // [0:0.1:10]
// Depth along the snap (cells)
winder_depth = 1; // [1:1:3]
// Snap rails, one digit per column like holder_slots (e.g. "201"); empty = every column, one snap each
winder_slots = "";

/* [Snap slots] */
// Where the snap stops along the depth of a hook. Bottom and top: standard-length slot open at that end.
// Deeper than one cell also centre / mm: the slot opens towards the nearest end (longer).
// Hook one cell deep: bottom or top (centre gives top; mm moves the stop, below 14 open at the bottom). Bottom, turned by half a turn, opens to the other side
slot_position = "top"; // [bottom:Bottom, center:Centre, top:Top, mm:mm]
// Snap centre from the bottom (mm), with slot_position = mm
slot_position_mm = 14; // [0:0.5:112]

/* [Hidden] */
BASE_H = 18.6;     // wall height of the original channels
pitch = 28;        // openGrid pitch
edge_gap = 0.8;    // clearance between neighbouring parts
CH = 4;            // outer bottom chamfer
LATCH_HALF = 7.5;
REDUCER_LAND = 7;  // the wide end of a reducer goes on straight this far into the cell of the slant
SQ2 = sqrt(2);
HOOK_PLATE = 7.4;  // hook plate thickness above the cavity
SLOT_DEPTH = 4.15; SLOT_WB = 10.15; SLOT_WT = 7.65; SLOT_B = 1.212; SLOT_T = 0.438;
HOOK_CHAMFER = 0.6;
BRIDGE_CLEAR = 0.2;
HUB_LATCH_HALF = 5; HUB_LATCH_DIST = 5;
ARC_EPS = 0.02;    // arcs overlap their neighbours by this angle (deg)

function clampi(v, lo, hi) = max(lo, min(hi, round(v)));
function clampf(v, lo, hi) = max(lo, min(hi, v));
// exit and opening strings: one character per place, "*" = all
function bit_on(str, i) = str == "*" || (i < len(str) && str[i] == "1");
// snap slots of hook, holder and winder: stop position along the depth (snap centre) and open end (1 = far end, -1 = z 0)
SLOT_END_MIN = SLOT_WB + 2;
// snap rows of holders and winders: half a cell from the open end, then one per cell (stop keeps 2 mm)
function grid_rows(Dz) = let(z0 = max(Dz - S / 2, Dz / 2), n = max(1, floor((z0 - SLOT_END_MIN) / S + 1e-9) + 1))
  [for (j = [0 : n - 1]) z0 - j * S];
// rail stop: centre of the innermost snap
function digit(c) = let(o = ord(c)) o >= 48 && o <= 57 ? o - 48 : 0;
// rail mask: snaps per column (at most n rows); no rail left = the fallback (one snap per column it marks)
function rail_mask(str, m, n, fallback) =
  let(u = [for (i = [0 : m - 1]) i < len(str) ? min(n, digit(str[i])) : 0])
  max(u) > 0 ? u : [for (b = fallback) b ? 1 : 0];
// rails of a plate of width W: each from the open end down to the stop at its innermost snap
module rails(mask, W, Yt, Dz) {
  zs = grid_rows(Dz); m = len(mask);
  for (i = [0 : m - 1]) if (mask[i] > 0) snap_slots([W / 2 + (i - (m - 1) / 2) * S], Yt, Dz, zs[mask[i] - 1], 1);
}
function slot_range(Dz) = Dz >= 2 * SLOT_END_MIN ? [SLOT_END_MIN, Dz - SLOT_END_MIN] : [Dz / 2, Dz / 2];
function slot_zc(Dz) =
  slot_position == "bottom" ? min(S / 2, Dz / 2) :
  slot_position == "center" ? Dz / 2 :
  slot_position == "mm" ? clampf(slot_position_mm, slot_range(Dz)[0], slot_range(Dz)[1]) :
  max(Dz - S / 2, Dz / 2);
function slot_open(Dz) = slot_position == "bottom" || (slot_position == "mm" && slot_zc(Dz) < Dz / 2 - 1e-9) ? -1 : 1;

S = pitch;
g = edge_gap;
W = shape == "hub" ? clampi(width_units, 1, 3) : shape == "reducer" ? clampi(width_units, 2, 6) : clampi(width_units, 1, 12);
hw = W * S / 2;
tw = wall_thickness;
tf = floor_thickness;
minH = tf + CH + 1;
is_linear = shape == "straight" || shape == "ramp";
is_path = shape == "S" || shape == "Y";
min_mult = ceil(minH / BASE_H * 4) / 4;   // lowest quarter step that clears the floor
function wall_h(mm, mult) = height_mode == "mult" ? clampf(mult, min_mult, 4) * BASE_H : clampf(mm, minH, 80);
H0 = wall_h(wall_height, height_mult);
H1 = shape == "ramp" ? wall_h(wall_height_end, height_mult_end) : H0;
H = max(H0, H1);   // built at the tallest height, the ramp lowers the floor
z_exit = tf + clampf(open_height, 0, min(H0, H1) - tf - 2);   // sill of the side exits: always below the lower wall top
Xo = hw - g;
Xi = Xo - tw;
tc = (tw + tf) / 2;
ZT = H + 20;
kLine = (Xo - CH) - tc * SQ2;          // inner chamfer: x - z = kLine
xa_ = kLine + tf; zb_ = Xi - kLine;    // inner chamfer end points
chamfer_ok = xa_ < Xi && zb_ > tf;
LU = clampi(length_units, 1, 20);
corner = (shape == "straight" && !use_free_length && corner_end != "none") ? corner_end : "none";
cs_ = is_linear && cap_start && !(corner != "none" && LU == 1);
ce_ = is_linear && cap_end && corner == "none";
r_curve = round(curve_radius);
st_path = is_path && path_style == "straight";
A = (shape == "L" && r_curve > 0) || st_path ? max(1, arm_a) : arm_a;
B = (shape == "L" && r_curve > 0) ? max(1, arm_b) : arm_b;
C = st_path ? max(1, arm_c) : arm_c;
yc = A * S + hw;   // junction / corner centre

// ---------- S / Z / Y: offset part ----------
OU = clampi(offset_units, 1, 6);
function off_R(t) = let (dx = OU * S, dy = t * S) dy / (2 * sin(2 * atan2(dx, dy)));
function fix_trans(t) = (t < 12 && off_R(t) < Xo + 0.5) ? fix_trans(t + 1) : t;
TU = (is_path && !st_path) ? fix_trans(clampi(trans_units, 1, 12)) : clampi(trans_units, 1, 12);
o_dx = OU * S; o_dy = TU * S;
o_theta = 2 * atan2(o_dx, o_dy);       // arc angle, round style
o_R = o_dy / (2 * sin(o_theta));       // arc radius of the centre line
o_phi = atan2(o_dx, o_dy);             // diagonal angle, straight style
o_len = sqrt(o_dx * o_dx + o_dy * o_dy);

// segments: ["line", length, heading] (heading 0 = +Y, positive = left) or ["arc", R, turn]
function offset_path(sg) = concat(
  [["line", A * S, 0]],
  st_path ? [["line", o_len, sg * o_phi]] : [["arc", o_R, sg * o_theta], ["arc", o_R, -sg * o_theta]],
  [["line", C * S, 0]]);
paths = shape == "S" ? [offset_path(offset_dir == "left" ? 1 : -1)]
  : shape == "Y" ? concat(
      (y_main || y_branches != "both") ? [[["line", (A + TU + C) * S, 0]]] : [],
      y_branches != "right" ? [offset_path(1)] : [],
      y_branches != "left" ? [offset_path(-1)] : [])
  : [];

function hdir(h) = [-sin(h), cos(h)];
function nonzero(segs) = [for (s = segs) if (!(s[0] == "line" && s[1] < 1e-6)) s];
function arc_end(x, y, h, R, th) = th > 0
  ? let (cx = x - R * cos(h), cy = y - R * sin(h)) [cx + R * cos(h + th), cy + R * sin(h + th), h + th]
  : let (cx = x + R * cos(h), cy = y + R * sin(h)) [cx + R * cos(h + 180 + th), cy + R * sin(h + 180 + th), h + th];
// start state [x, y, heading] of every segment
function walk(segs, i = 0, x = 0, y = 0, h = 0) = i >= len(segs) ? [] :
  let (s = segs[i], n = s[0] == "line" ? let (d = hdir(s[2])) [x + d[0] * s[1], y + d[1] * s[1], s[2]] : arc_end(x, y, h, s[1], s[2]))
  concat([[x, y, h]], walk(segs, i + 1, n[0], n[1], n[2]));
function miter_n(h1, h2) = let (n = hdir(h1) + hdir(h2)) n / norm(n);

// run = [rot, tx, ty, y0, y1, cap_start, cap_end, ext0, ext1, grid, ly0, ly1, cuts, no_latch]
// cuts: world half-planes [nx, ny, d], keep nx*x + ny*y >= d
// w: width in cells of a run that differs from width_units (T/X arms), 0 = width_units; nocap: no latches on its end walls
function mkrun(rot = 0, tx = 0, ty = 0, y0 = 0, y1 = 0, cs = false, ce = false, ext0 = 1, ext1 = 1, grid = 0,
  ly0 = undef, ly1 = undef, cuts = [], nolatch = false, w = 0, nocap = false) =
  [rot, tx, ty, y0, y1, cs, ce, ext0, ext1, grid, is_undef(ly0) ? y0 : ly0, is_undef(ly1) ? y1 : ly1, cuts, nolatch, w, nocap];

function path_runs(segs0, ext) = let (segs = nonzero(segs0), st = walk(segs), n = len(segs))
  [for (i = [0 : 1 : n - 1]) if (segs[i][0] == "line") let (
    s = segs[i], x = st[i][0], y = st[i][1], hh = s[2], d = hdir(hh),
    pv = i > 0 ? segs[i - 1] : undef, nx = i < n - 1 ? segs[i + 1] : undef,
    mprev = !is_undef(pv) && pv[0] == "line" && abs(pv[2] - hh) > 1e-6,
    mnext = !is_undef(nx) && nx[0] == "line" && abs(nx[2] - hh) > 1e-6,
    np = mprev ? miter_n(pv[2], hh) : [0, 1],
    nn = mnext ? miter_n(hh, nx[2]) : [0, 1],
    xe = x + d[0] * s[1], ye = y + d[1] * s[1],
    cuts = concat(mprev ? [[np[0], np[1], np[0] * x + np[1] * y - 1e-3]] : [],
                  mnext ? [[-nn[0], -nn[1], -(nn[0] * xe + nn[1] * ye) - 1e-3]] : []))
    mkrun(rot = hh, tx = x, ty = y, y0 = mprev ? -ext : 0, y1 = s[1] + (mnext ? ext : 0),
      ext0 = (!is_undef(pv) && pv[0] == "arc") ? 0 : 1, ext1 = (!is_undef(nx) && nx[0] == "arc") ? 0 : 1,
      grid = -(x * d[0] + y * d[1]), ly0 = 0, ly1 = s[1], cuts = cuts,
      nolatch = abs(round(hh / 90) * 90 - hh) > 1e-6)];

// arc = [cx, cy, R, start angle, sweep]
function path_arcs(segs0) = let (segs = nonzero(segs0), st = walk(segs))
  [for (i = [0 : 1 : len(segs) - 1]) if (segs[i][0] == "arc") let (x = st[i][0], y = st[i][1], h = st[i][2], R = segs[i][1], th = segs[i][2])
    th > 0 ? [x - R * cos(h), y - R * sin(h), R, h, th] : [x + R * cos(h), y + R * sin(h), R, h + 180 + th, -th]];

// arc at an open end of a path: short straight cavity extension [rot, x, y, y0, y1]
function path_caps(segs0) = let (segs = nonzero(segs0), st = walk(segs), n = len(segs)) concat(
  n > 0 && segs[0][0] == "arc" ? [[0, 0, 0, -1, 0.01]] : [],
  n > 0 && segs[n - 1][0] == "arc" ? let (e = arc_end(st[n - 1][0], st[n - 1][1], st[n - 1][2], segs[n - 1][1], segs[n - 1][2]))
    [[e[2], e[0], e[1], -0.01, 1]] : []);

// ---------- layout ----------
st_y0 = cs_ ? g : 0;
st_y1 = use_free_length ? length_mm : LU * S - (ce_ ? g : 0);
R = hw + (r_curve - 1) * S;
// T / X: width of each arm (cells) and the junction between them
function arm_w(v) = v > 0 ? clampi(v, 1, 6) : W;
wB = arm_w(width_right); wC = arm_w(width_end); wD = shape == "X" ? arm_w(width_left) : 0;
same_w = wB == W && wC == W && (shape != "X" || wD == W);
JX = max(W, wC) * S / 2; JY = max(wB, wD) * S / 2; j_yc = A * S + JY;
// arm offsets in the junction (half cells), snapped onto the grid as in the web app
function snap_sh(v, d) = let (c = max(-d, min(d, round(v)))) (c + d) % 2 == 0 ? c : (c - 1 >= -d ? c - 1 : c + 1);
function sh_mm(v, room) = (shape == "T" || shape == "X") ? snap_sh(v, room) * S / 2 : 0;
shA = sh_mm(shift_a, max(W, wC) - W); shC = sh_mm(shift_c, max(W, wC) - wC);
shB = sh_mm(shift_b, max(wB, wD) - wB); shD = shape == "X" ? sh_mm(shift_d, max(wB, wD) - wD) : 0;
runs =
  is_linear ? (corner == "none" ? [mkrun(y0 = st_y0, y1 = st_y1, cs = cs_, ce = ce_)]
               : (LU - 1) * S > st_y0 + 1e-6 ? [mkrun(y0 = st_y0, y1 = (LU - 1) * S, cs = cs_, ext1 = 0)] : [])
  : (shape == "L" && r_curve > 0) ? concat(
      [mkrun(y1 = A * S, ext1 = 0)],
      B > 0 ? [mkrun(rot = -90, tx = R, ty = A * S + R, y1 = B * S, ext0 = 0)] : [])
  : shape == "L" ? concat(
      [mkrun(y1 = (A + W) * S - g, ce = true)],
      B > 0 ? [mkrun(rot = -90, ty = yc, y1 = hw + B * S, ext0 = 0, grid = hw)] : [])
  : (shape == "T" || shape == "X") && !same_w ? concat(
      // arms of different widths: each reaches the centre of a junction as wide as the widest arms, closed by
      // end walls where an arm is narrower
      [mkrun(tx = shA, y1 = j_yc, ext1 = 0, ly1 = j_yc - JY, w = W)],
      [mkrun(tx = shC, y0 = j_yc, y1 = j_yc + JY + C * S, ext0 = 0, ly0 = j_yc + JY, w = wC)],
      [mkrun(y0 = j_yc - JY + g, y1 = j_yc + JY - g, cs = true, ce = true, grid = j_yc - JY, w = max(W, wC), nocap = true)],
      [mkrun(rot = -90, ty = j_yc + shB, y1 = JX + B * S, ext0 = 0, grid = JX, ly0 = JX, w = wB)],
      shape == "X" ? [mkrun(rot = 90, ty = j_yc + shD, y1 = JX + arm_d * S, ext0 = 0, grid = JX, ly0 = JX, w = wD)] : [])
  : (shape == "T" || shape == "X") ? concat(
      [mkrun(y1 = (A + W + C) * S)],
      [mkrun(rot = -90, ty = yc, y1 = hw + B * S, ext0 = 0, grid = hw)],
      shape == "X" ? [mkrun(rot = 90, ty = yc, y1 = hw + arm_d * S, ext0 = 0, grid = hw)] : [])
  : is_path ? [for (p = paths) each path_runs(p, 2 * Xo + 5)]
  : [];
caps = is_path ? [for (p = paths) each path_caps(p)] : [];
arcs = (shape == "L" && r_curve > 0) ? [[R, A * S, R, 90, 90]]
  : is_path ? [for (p = paths) each path_arcs(p)]
  : [];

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
// curves / T / X / S / Y: every grid joint of a straight run where the wall is really there (wall and no
// cavity at the joint and 4 mm before / after it), same order and tests as wallJoints() in the web app
function rl(r, p) = let (dx = p[0] - r[1], dy = p[1] - r[2]) [dx * cos(r[0]) + dy * sin(r[0]), -dx * sin(r[0]) + dy * cos(r[0])];
function rw(r, x, y) = [r[1] + x * cos(r[0]) - y * sin(r[0]), r[2] + x * sin(r[0]) + y * cos(r[0])];
function r_xo(r) = (r[14] > 0 ? r[14] : W) * S / 2 - g;
function kept(r, p) = len([for (c = r[12]) if (c[0] * p[0] + c[1] * p[1] < c[2] - 1e-6) 1]) == 0;
function in_arc(a, p) = let (an0 = atan2(p[1] - a[1], p[0] - a[0]) - a[3], an = ((an0 % 360) + 360) % 360)
  an <= a[4] + 1e-6 || an >= 360 - 1e-6;
function arc_wall(p) = len([for (a = arcs) let (d = norm([p[0] - a[0], p[1] - a[1]]))
    if (in_arc(a, p) && ((d >= a[2] - Xo - 1e-6 && d <= a[2] - Xo + tw + 1e-6) || (d >= a[2] + Xo - tw - 1e-6 && d <= a[2] + Xo + 1e-6))) 1]) > 0;
function is_wall(p) =
  len([for (r = runs) let (xo = r_xo(r), xi = xo - tw, l = rl(r, p))
    if (abs(l[0]) >= xi - 1e-6 && abs(l[0]) <= xo + 1e-6 && l[1] >= r[3] - 1e-6 && l[1] <= r[4] + 1e-6 && kept(r, p)) 1]) > 0
  || arc_wall(p);
function in_cavity(p) =
  len([for (r = runs) let (xi = r_xo(r) - tw, l = rl(r, p), Yi0 = r[5] ? r[3] + tw : r[3] - r[7], Yi1 = r[6] ? r[4] - tw : r[4] + r[8])
    if (abs(l[0]) < xi - 0.05 && l[1] > Yi0 + 0.05 && l[1] < Yi1 - 0.05 && kept(r, p)) 1]) > 0
  || len([for (a = arcs) let (d = norm([p[0] - a[0], p[1] - a[1]]))
    if (in_arc(a, p) && d > a[2] - Xo + tw + 0.05 && d < a[2] + Xo - tw - 0.05) 1]) > 0
  || len([for (c = caps) let (l = rl(c, p)) if (abs(l[0]) < Xo - tw - 0.05 && l[1] > c[3] && l[1] < c[4]) 1]) > 0;
joint_shape = shape == "L" || shape == "T" || shape == "X" || shape == "S" || shape == "Y";
// candidate = [rot, tx, ty, y, side, xo, xi, world x, world y]
jcand = !joint_shape ? [] : [for (r = runs) if (!r[13]) let (xo = r_xo(r), xi = xo - tw,
    k0 = ceil((r[3] - r[9]) / S - 1e-6), k1 = floor((r[4] - r[9]) / S + 1e-6))
  for (sd = [-1, 1]) for (k = [k0 : 1 : k1]) let (y = r[9] + k * S, xm = sd * (xo - tw / 2))
    if (len([for (yy = [y - 4, y, y + 4]) let (p = rw(r, xm, yy)) if (is_wall(p) && !in_cavity(p)) 1]) == 3)
      let (w = rw(r, sd * xo, y)) [r[0], r[1], r[2], y, sd, xo, xi, w[0], w[1]]];
wjoints = [for (i = [0 : 1 : len(jcand) - 1])
  if (len([for (j = [0 : 1 : i - 1]) if (norm([jcand[j][7] - jcand[i][7], jcand[j][8] - jcand[i][8]]) < 0.5) 1]) == 0) jcand[i]];
// T / X / S / Y: wall cells that can be opened whole (wall and no cavity all along the cell), as wallCells()
// candidate = [rot, tx, ty, yA, yB, side, xo, xi, world x, world y, run index]
function solid(p) = is_wall(p) && !in_cavity(p);
cell_shape = shape == "T" || shape == "X" || shape == "S" || shape == "Y";
wcand = !cell_shape ? [] : [for (ri = [0 : 1 : len(runs) - 1]) let (r = runs[ri]) if (!r[13]) let (xo = r_xo(r),
    k0 = ceil((r[3] - r[9] - g) / S - 1e-6), k1 = floor((r[4] - r[9] + g) / S + 1e-6) - 1)
  for (sd = [-1, 1]) for (k = [k0 : 1 : k1]) let (yA = r[9] + k * S, xm = sd * (xo - tw / 2))
    if (len([for (yy = [yA + 1.5, yA + S / 4, yA + S / 2, yA + 3 * S / 4, yA + S - 1.5]) if (solid(rw(r, xm, yy))) 1]) == 5)
      let (w = rw(r, sd * xo, yA + S / 2)) [r[0], r[1], r[2], yA, yA + S, sd, xo, xo - tw, w[0], w[1], ri]];
wcells = [for (i = [0 : 1 : len(wcand) - 1])
  if (len([for (j = [0 : 1 : i - 1]) if (norm([wcand[j][8] - wcand[i][8], wcand[j][9] - wcand[i][9]]) < 0.5) 1]) == 0) wcand[i]];
wsel = [for (i = [0 : 1 : len(wcells) - 1]) if (bit_on(opens_cells, i)) i];
// consecutive open cells of the same run and side make one opening
function cg_next(a, b) = wcells[b][10] == wcells[a][10] && wcells[b][5] == wcells[a][5] && abs(wcells[b][3] - wcells[a][4]) < 1e-6;
function cg_end(i) = (i + 1 < len(wsel) && cg_next(wsel[i], wsel[i + 1])) ? cg_end(i + 1) : i;
function cgroups(i = 0) = i >= len(wsel) ? [] : let (j = cg_end(i)) concat([[wsel[i], wsel[j]]], cgroups(j + 1));
// opening in the op_geom() format, plus the run's half width
function cell_op(gr) = let (a = wcells[gr[0]], b = wcells[gr[1]], r = runs[a[10]], s = a[5], xo = a[6],
    xm = s * (xo - tw / 2), yA = a[3], yB = b[4], y0 = r[3], y1 = r[4],
    capA = r[5] && yA <= y0 + 1e-6, capB = r[6] && yB >= y1 - 1e-6,
    pA = rw(r, xm, yA - 1.5), pB = rw(r, xm, yB + 1.5),
    openA = !capA && yA <= y0 + 1e-6 && !solid(pA), openB = !capB && yB >= y1 - 1e-6 && !solid(pB),
    plainA = !openA && !capA && arc_wall(pA), plainB = !openB && !capB && arc_wall(pB))
  [s, yA, yB, false, capA, capB, capA ? y0 + tw : (openA ? y0 - 1 : yA), capB ? y1 - tw : (openB ? y1 + 1 : yB),
   !openA && !capA && !plainA, !openB && !capB && !plainB, y0, y1, [r[0], r[1], r[2]], xo];
function jexit_on(i) = exits_preset == "all" ? true : exits_preset == "none" ? false : bit_on(exits_joints, i);
module joint_exits() {
  BIG = 1000;
  for (i = [0 : 1 : len(wjoints) - 1]) if (jexit_on(i)) let (j = wjoints[i], yk = j[3])
    translate([j[1], j[2], 0]) rotate([0, 0, j[0]]) let (
      win = [[yk - 4.5, z_exit], [yk + 4.5, z_exit], [yk + 6.5, z_exit + 2], [yk + 6.5, BIG], [yk - 6.5, BIG], [yk - 6.5, z_exit + 2]])
      if (j[4] < 0) prismX(win, -j[5] - 5, -j[6] + 2); else prismX(win, j[6] - 2, j[5] + 5);
}

function exit_on(str, i, side) =
  exits_preset == "all" ? true
  : exits_preset == "none" ? false
  : exits_preset == "left" ? side == "L"
  : exits_preset == "right" ? side == "R"
  : bit_on(str, i);

// whole-cell openings: intervals of open cells per side, merged with the open corner
nc = (shape == "straight" && !use_free_length) ? LU - (corner != "none" ? 1 : 0) : shape == "L" ? A + B : 0;
function bits(str, n) = [for (i = [0 : 1 : n - 1]) bit_on(str, i)];
function run_end(b, i) = (i + 1 < len(b) && b[i + 1]) ? run_end(b, i + 1) : i;
function intervals(b, i = 0) = i >= len(b) ? [] : !b[i] ? intervals(b, i + 1)
  : let (j = run_end(b, i)) concat([[i, j + 1]], intervals(b, j + 1));
corner_s = corner == "left" ? -1 : 1;
ivL = intervals(bits(opens_left, nc));
ivR = intervals(bits(opens_right, nc));
iv_c = corner_s < 0 ? ivL : ivR;
merge = corner != "none" && len(iv_c) > 0 && iv_c[len(iv_c) - 1][1] == nc;
function side_ops(s, iv) = [for (k = [0 : 1 : len(iv) - 1])
  if (!(merge && s == corner_s && k == len(iv) - 1)) [s, iv[k][0], iv[k][1], false]];
// opening = [side sign, first cell, end cell, is corner]
openings_st = shape != "straight" ? [] : concat(
  corner != "none" ? [[corner_s, merge ? iv_c[len(iv_c) - 1][0] : LU - 1, LU, true]] : [],
  side_ops(-1, ivL), side_ops(1, ivR));

// ---------- helpers ----------
module prismY(pts, ya, yb) { translate([0, yb, 0]) rotate([90, 0, 0]) linear_extrude(yb - ya) polygon(pts); }
module prismX(pts, xa, xb) { translate([xa, 0, 0]) rotate([90, 0, 90]) linear_extrude(xb - xa) polygon(pts); }
module prismZ(pts, za, zb) { translate([0, 0, za]) linear_extrude(zb - za) polygon(pts); }
module box(x0, y0, z0, x1, y1, z1) { translate([x0, y0, z0]) cube([x1 - x0, y1 - y0, z1 - z0]); }
// half-space n·p >= d (n need not be normalised)
module halfspace(n, d) {
  l = norm(n); u = n / l; HB = 3000;
  translate(u * (d / l)) rotate([0, acos(u[2]), atan2(u[1], u[0])]) translate([-HB, -HB, 0]) cube([2 * HB, 2 * HB, HB]);
}
module apply_cuts(cuts, i = 0) {
  if (i >= len(cuts)) children();
  else intersection() { apply_cuts(cuts, i + 1) children(); halfspace([cuts[i][0], cuts[i][1], 0], cuts[i][2]); }
}

function plan_rect(x, ya, yb, c, capA, capB) = concat(
  capA ? [[-x + c, ya], [x - c, ya], [x, ya + c]] : [[-x, ya], [x, ya]],
  capB ? [[x, yb - c], [x - c, yb], [-x + c, yb], [-x, yb - c]] : [[x, yb], [-x, yb]],
  capA ? [[-x, ya + c]] : []
);
function side_outer(c, top = H, xo = undef) = let (x = is_undef(xo) ? Xo : xo)
  [[c - x + CH, 0], [c + x - CH, 0], [c + x, CH], [c + x, top], [c - x, top], [c - x, CH]];
function side_inner_w(c, top, xo) = let (xi = xo - tw, kl = (xo - CH) - tc * SQ2, xa = kl + tf, zb = xi - kl)
  xa < xi && zb > tf
  ? [[c - xa, tf], [c + xa, tf], [c + xi, zb], [c + xi, top], [c - xi, top], [c - xi, zb]]
  : [[c - xi, tf], [c + xi, tf], [c + xi, top], [c - xi, top]];
// half width of a run (outer face), its own width when it has one
function run_xo(r) = r[14] > 0 ? r[14] * S / 2 - g : Xo;
function side_inner(c, top = ZT, xo = undef) = !is_undef(xo) && xo != Xo ? side_inner_w(c, top, xo) : chamfer_ok
  ? [[c - xa_, tf], [c + xa_, tf], [c + Xi, zb_], [c + Xi, top], [c - Xi, top], [c - Xi, zb_]]
  : [[c - Xi, tf], [c + Xi, tf], [c + Xi, top], [c - Xi, top]];

module place(r) { translate([r[1], r[2], 0]) rotate([0, 0, r[0]]) children(); }

// ---------- straight run (local: along +Y, centred on X = 0) ----------
module run_outer(y0, y1, cs, ce, xo = undef) {
  x = is_undef(xo) ? Xo : xo;
  endp = concat(
    cs ? [[y0, CH], [y0 + CH, 0]] : [[y0, 0]],
    ce ? [[y1 - CH, 0], [y1, CH]] : [[y1, 0]],
    [[y1, H], [y0, H]]
  );
  intersection() {
    prismY(side_outer(0, H, x), y0, y1);
    prismX(endp, -x, x);
    prismZ(plan_rect(x, y0, y1, CH, cs, ce), 0, H);
  }
}

module run_cavity(y0, y1, cs, ce, ext0, ext1, xo = undef) {
  xo_ = is_undef(xo) ? Xo : xo; xi = xo_ - tw;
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
    prismY(side_inner(0, ZT, xo_), Yi0, Yi1);
    prismX(endp, -xi - 1, xi + 1);
    prismZ(plan_rect(xi, Yi0, Yi1, ci, cs, ce), tf, ZT);
  }
}

// latch, local: x along the wall, y outwards (0 = outer face)
module latch(half_len = LATCH_HALF) {
  prof = [
    [-tw, H - 0.5], [-0.7, H - 0.5], [-0.7, H + 1.4], [-0.525, H + 1.436], [-0.325, H + 1.936],
    [0, H + 2.4], [0, H + 3.0], [-0.362, H + 3.207], [-0.7, H + 3.4], [-tw, H + 3.4]
  ];
  ramp = [
    [-half_len, H - 1], [half_len, H - 1], [half_len, H + 1.4],
    [half_len - 2, H + 3.4], [-half_len + 2, H + 3.4], [-half_len, H + 1.4]
  ];
  intersection() {
    prismX(prof, -half_len - 1, half_len + 1);
    prismY(ramp, -5, 5);
  }
}

module run_latches(r) {
  y0 = r[3]; y1 = r[4]; cs = r[5] && !r[15]; ce = r[6] && !r[15]; grid = r[9]; ly0 = r[10]; ly1 = r[11];
  xo = run_xo(r); wu = r[14] > 0 ? r[14] : W;
  first = ceil((ly0 - grid) / S - 1);
  last = floor((ly1 - grid) / S);
  for (i = [first : last]) {
    c = grid + (i + 0.5) * S;
    if (c + LATCH_HALF <= ly1 + 1e-6 && c - LATCH_HALF >= ly0 - 1e-6) {
      translate([xo, c, 0]) rotate([0, 0, -90]) latch();
      translate([-xo, c, 0]) rotate([0, 0, 90]) latch();
    }
  }
  for (j = [0 : wu - 1]) {
    c = -wu * S / 2 + (j + 0.5) * S;
    if (ce) translate([c, y1, 0]) latch();
    if (cs) translate([c, y0, 0]) rotate([0, 0, 180]) latch();
  }
}

// ---------- arcs (revolved profiles) ----------
function nfull(r) = 4 * max(16, ceil((2 * PI * r) / 1.6 / 4));
// tiny overlap at both ends so the arc always fuses with its neighbours
module arc(a, pts) {
  translate([a[0], a[1], 0]) rotate([0, 0, a[3] - ARC_EPS]) rotate_extrude(angle = a[4] + 2 * ARC_EPS, $fn = nfull(a[2] + Xo)) polygon(pts);
}

// ---------- open corner at the end (straight) ----------
corner_cx = corner_s * (Xo + g);
corner_a = (LU - 1) * S;
Rw = 2 * Xo + g;
Ri = Rw - tw;
module corner_outer() {
  translate([corner_cx, corner_a, 0]) rotate([0, 0, corner_s < 0 ? 0 : 90])
    rotate_extrude(angle = 90, $fn = nfull(Rw)) polygon([[0, 0], [Rw - CH, 0], [Rw, CH], [Rw, H], [0, H]]);
}
module corner_cavity() {
  translate([corner_cx, corner_a, 0]) rotate([0, 0, corner_s < 0 ? 0 : 80])
    rotate_extrude(angle = 100, $fn = nfull(Rw)) polygon(chamfer_ok
      ? [[0, tf], [Ri - (Xi - xa_), tf], [Ri, zb_], [Ri, ZT], [0, ZT]]
      : [[0, tf], [Ri, tf], [Ri, ZT], [0, ZT]]);
}

// ---------- assembled channel ----------
module cavities() {
  for (r = runs) apply_cuts(r[12]) place(r) run_cavity(r[3], r[4], r[5], r[6], r[7], r[8], run_xo(r));
  for (a = arcs) arc(a, side_inner(a[2]));
  // cavity extensions at open arc ends (so the cavity never ends flush with the outside)
  for (c = caps) translate([c[1], c[2], 0]) rotate([0, 0, c[0]]) prismY(side_inner(0), c[3], c[4]);
  if (corner != "none") corner_cavity();
}
module shell() {
  difference() {
    union() {
      for (r = runs) apply_cuts(r[12]) place(r) run_outer(r[3], r[4], r[5], r[6], run_xo(r));
      for (a = arcs) arc(a, side_outer(a[2]));
      if (corner != "none") corner_outer();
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
  BIG = 1000;
  for (i = [0 : len(joints) - 1]) {
    yk = joints[i];
    win = [[yk - 4.5, z_exit], [yk + 4.5, z_exit], [yk + 6.5, z_exit + 2], [yk + 6.5, BIG], [yk - 6.5, BIG], [yk - 6.5, z_exit + 2]];
    if (exit_on(exits_left, i, "L")) prismX(win, -Xo - 5, -Xi + 2);
    if (exit_on(exits_right, i, "R")) prismX(win, Xi - 2, Xo + 5);
  }
}

// whole-cell openings: material removed / added for each opening, in the local frame of a straight run
// o = [side, yA, yB, corner, capA, capB, cut start, cut end, flare at yA, flare at yB, run y0, run y1, placement]
function op_geom(op) = let (
  s = op[0], yA = op[1] * S, yB = op[2] * S, cor = op[3],
  capA = op[1] == 0 && cs_, capB = !cor && op[2] == LU && ce_,
  ca = capA ? st_y0 + tw : (yA <= st_y0 + 1e-6 ? st_y0 - 1 : yA),
  cb = cor ? corner_a : (capB ? st_y1 - tw : (yB >= st_y1 - 1e-6 ? st_y1 + 1 : yB)))
  [s, yA, yB, cor, capA, capB, ca, cb, yA > st_y0 + 1e-6 && !capA, !cor && yB < st_y1 - 1e-6 && !capB, st_y0, st_y1, [0, 0, 0]];
// curve / corner: openings of one arm (cells [from, to) of the bit lists), local frame of the arm (c0 = first cell
// start, ln = arm length, ost = the arm starts at an open end; else it ends at one). On the outer side of a curve
// the wall end towards the curve stays square (the curved wall goes on there).
function arm_ops(from, to, c0, ln, ost, plc) = [for (sd = [[-1, ivLa(from, to)], [1, ivRa(from, to)]], iv = sd[1]) let (
  s = sd[0], i = iv[0], j = iv[1], yA = c0 + (i - from) * S, yB = c0 + (j - from) * S,
  oA = ost && i == from, oB = !ost && j == to, plain = r_curve > 0 && s < 0)
  [s, yA, yB, false, false, false, oA ? -1 : yA, oB ? ln + 1 : yB,
   !oA && !(plain && !ost && i == from), !oB && !(plain && ost && j == to), 0, ln, plc]];
function sub_bits(b, from, to) = [for (k = [0 : 1 : nc - 1]) k >= from && k < to && b[k]];
function ivLa(from, to) = intervals(sub_bits(bits(opens_left, nc), from, to));
function ivRa(from, to) = intervals(sub_bits(bits(opens_right, nc), from, to));
// (a function: it is called once every value above and below is set)
function all_openings() = shape == "straight" ? [for (op = openings_st) op_geom(op)]
  : shape == "L" ? concat(
      arm_ops(0, A, 0, r_curve > 0 ? A * S : (A + W) * S - g, true, [0, 0, 0]),
      r_curve > 0 ? arm_ops(A, A + B, 0, B * S, false, [-90, R, A * S + R])
                  : arm_ops(A, A + B, hw, hw + B * S, false, [-90, 0, yc]))
  : cell_shape ? [for (gr = cgroups()) cell_op(gr)]
  : [];

module opening_subs(o) {
  s = o[0]; yA = o[1]; cor = o[3]; ca = o[6]; cb = o[7];
  xO = len(o) > 13 ? o[13] : Xo; xA = xa_ + (xO - Xo);   // (o[13]: half width of a narrower / wider run)
  xr = s < 0 ? [-xO - 10, -xA + 0.01] : [xA - 0.01, xO + 10];
  if (cb > ca + 1e-6) box(xr[0], ca, tf, xr[1], cb, ZT + 10);
  // corner alone: 45° chamfer where its floor meets the side channel
  if (cor && corner_a <= yA + 1e-6) {
    u = corner_cx;
    intersection() { box(u - 6, yA, -1, u + 6, yA + 6, 6); halfspace([s, -1, -1], -(g + CH - s * u + yA)); }
  }
}

module flare(s, yc, dir, xO) {
  xI = xO - tw;
  // rf + 0.01 and the cone turned by half a facet: no surfaces that only touch (clean CGAL output)
  rf = tw + g + 0.01; rc = CH + g - 0.3;   // rc < rf + tf: the floor overlaps the wall end
  cx2 = s * (xO + g);
  xx = s < 0 ? [-xO - g, -xI] : [xI, xO + g];
  xf = s < 0 ? [-xO - g, -xO + CH + 0.5] : [xO - CH - 0.5, xO + g];
  intersection() {
    translate([cx2, yc, 0]) cylinder(r = rf, h = H, $fn = 48);
    box(xx[0], dir > 0 ? yc : yc - rf, 0, xx[1], dir > 0 ? yc + rf : yc, H);
  }
  difference() {
    box(xf[0], dir > 0 ? yc : yc - rc, 0, xf[1], dir > 0 ? yc + rc : yc, tf);
    translate([cx2, yc, -1]) rotate([0, 0, 3.75]) cylinder(h = rc + 1, r1 = rc + 1, r2 = 0, $fn = 48);
  }
}

module opening_adds(o) {
  s = o[0]; yA = o[1]; yB = o[2]; cor = o[3]; capA = o[4]; capB = o[5]; y0 = o[10]; y1 = o[11];
  xO = len(o) > 13 ? o[13] : Xo;
  Ya = yA + g; Yb = yB - g;
  tx = s < 0 ? [-xO - g, -xO + CH + 0.5] : [xO - CH - 0.5, xO + g];
  // floor tongue matching the bottom of the channel that continues sideways
  if (!cor) prismX([[Ya + CH, 0], [Yb - CH, 0], [Yb - CH + tf, tf], [Ya + CH - tf, tf]], tx[0], tx[1]);
  else if (corner_a > yA + 1e-6) prismX([[Ya + CH, 0], [corner_a + 1, 0], [corner_a + 1, tf], [Ya + CH - tf, tf]], tx[0], tx[1]);
  // rounded wall ends towards the side channel
  if (o[8]) flare(s, yA, 1, xO);
  if (o[9]) flare(s, yB, -1, xO);
  // end caps reach the side channel's wall
  if (capA) intersection() { box(tx[0], y0, 0, tx[1], y0 + tw, H); halfspace([0, 1, 1], y0 + CH); }
  if (capB) intersection() { box(tx[0], y1 - tw, 0, tx[1], y1, H); halfspace([0, -1, 1], -(y1 - CH)); }
}

module channel_part() {
  ops = all_openings();
  difference() {
    union() {
      difference() {
        union() {
          if (is_ramp) ramp_shell(); else shell();
          if (latches) difference() {
            for (r = runs) if (!r[13]) place(r) run_latches(r);
            cavities();
          }
        }
        for (o = ops) place(o[12]) opening_subs(o);
      }
      for (o = ops) place(o[12]) opening_adds(o);
    }
    if (len(joints) > 0) multmatrix(SHEAR) exits();
    if (len(wjoints) > 0) joint_exits();
  }
}

// ---------- hub: one cell open on all four sides ----------
module hub_part() {
  h = hw;
  Rp = tw + 2.3;                    // corner post radius
  Rc = CH + g;                      // conical chamfer where four channel bottoms meet
  legs = (HUB_LATCH_DIST + tw + 0.3) * SQ2;
  dl = HUB_LATCH_DIST / SQ2;
  intersection() {
    difference() {
      union() {
        box(-h, -h, 0, h, h, tf);
        for (sx = [-1, 1], sy = [-1, 1]) {
          px = sx * h; py = sy * h;
          intersection() { translate([px, py, 0]) cylinder(r = Rp, h = H, $fn = 48); box(-h, -h, -1, h, h, H + 10); }
          // corbel under the latch: from the post up to a triangle at the wall top
          intersection() {
            hull() {
              intersection() { translate([px, py, H - 5]) cylinder(r = Rp, h = 0.01, $fn = 48); box(-h, -h, -1, h, h, H + 10); }
              translate([0, 0, H - 0.01]) linear_extrude(0.01) polygon([[px, py], [px - sx * legs, py], [px, py - sy * legs]]);
            }
            box(-h, -h, -1, h, h, H + 10);
          }
          if (latches) translate([px - sx * dl, py - sy * dl, 0]) rotate([0, 0, atan2(-sx, sy)]) latch(HUB_LATCH_HALF);
        }
      }
      for (sx = [-1, 1], sy = [-1, 1]) {
        px = sx * h; py = sy * h;
        translate([px, py, -1]) cylinder(h = Rc + 1, r1 = Rc + 1, r2 = 0, $fn = 48);
        prismZ([[px, py], [px - sx * 0.8, py], [px, py - sy * 0.8]], -1, H + 10);
      }
    }
    box(-h - 10, -h - 10, 0, h + 10, h + 10, H + 10);
  }
}

// ---------- bridge: dips under crossing channels ----------
NB = clampi(bridge_cross, 1, 4);
Lt = S * (NB + 2);
D = clampf(cross_height, CH + 4, min(60, Lt / 2 - 2));
module bridge_sweep(prof) {
  BIG = 400;
  intersection_for (sg = [[-45, 0, 0], [0, D, -D], [45, Lt - D, -D]])
    translate([0, sg[1], sg[2]]) rotate([sg[0], 0, 0]) prismY(prof, -BIG, BIG);
}
module bridge_part() {
  BIG = 400;
  zc = H - D;   // bottom of the crossed channels
  capZ = zc + CH - BRIDGE_CLEAR * SQ2 - 0.3;
  yEnd = bridge_half ? Lt / 2 : Lt;
  union() {
    difference() {
      intersection() {
        bridge_sweep(side_outer(0, BIG));
        // wall tops: full height at the ends, lowered under the crossed channels
        translate([-Xo - 1, 0, 0]) rotate([90, 0, 90]) linear_extrude(2 * Xo + 2) difference() {
          polygon([[-1, -BIG], [Lt + 1, -BIG], [Lt + 1, H], [-1, H]]);
          for (j = [0 : NB - 1]) let (l = S * (1 + j) + g, r = S * (2 + j) - g)
            offset(delta = BRIDGE_CLEAR) polygon([[l, zc + CH], [l + CH, zc], [r - CH, zc], [r, zc + CH], [r, BIG], [l, BIG]]);
          polygon([[S + g - BRIDGE_CLEAR, capZ], [Lt - S - g + BRIDGE_CLEAR, capZ], [Lt - S - g + BRIDGE_CLEAR, BIG], [S + g - BRIDGE_CLEAR, BIG]]);
        }
        box(-Xo - 1, 0, -BIG, Xo + 1, yEnd, BIG);
      }
      bridge_sweep(side_inner(0, BIG));
    }
    if (latches) for (c = bridge_half ? [S / 2] : [S / 2, Lt - S / 2]) {
      translate([Xo, c, 0]) rotate([0, 0, -90]) latch();
      translate([-Xo, c, 0]) rotate([0, 0, 90]) latch();
    }
  }
}

// ---------- hook ----------
// 2D profile in (x, y): y = 0 under the cables, y = top against the grid; extruded along Z
h_dbl = hook_sides == "double";
h_cells = h_dbl ? max(2, clampi(hook_cells, 1, 6)) : clampi(hook_cells, 1, 6);
h_m0 = clampi(hook_mount, 1, h_cells);
h_mount = (h_dbl && (h_cells - h_m0) % 2 != 0) ? h_m0 + (h_m0 < h_cells ? 1 : -1) : h_m0;
h_t = clampf(hook_wall, 2, 8);
h_inner = clampf(hook_inner, 6, 60);
h_gap = clampf(hook_gap, 3, h_inner - 2);
h_depth = clampi(hook_depth, 1, 3);
h_W = h_cells * S;
h_span = h_dbl ? h_W / 2 - h_t / 2 - h_t : h_W - 2 * h_t;
function fix_g(n) = (n > 1 && h_span / n - h_t < 3) ? fix_g(n - 1) : n;
h_n = fix_g(clampi(hook_grooves, 1, 4));
h_Yp = h_t + h_inner;
h_Yt = h_Yp + HOOK_PLATE;
h_xp0 = h_dbl ? (h_W - h_mount * S) / 2 : h_W - h_mount * S;
h_xp1 = h_dbl ? (h_W + h_mount * S) / 2 : h_W;
function h_lip(xc) = h_Yp - ((xc >= h_xp0 - 1e-6 && xc <= h_xp1 + 1e-6) ? h_gap : min(h_gap, 3));
h_tips = concat([[0, h_lip(h_t / 2)]], h_dbl ? [[h_W - h_t, h_lip(h_W - h_t / 2)]] : []);
h_spans = h_dbl ? [[h_t, h_W / 2 - h_t / 2], [h_W / 2 + h_t / 2, h_W - h_t]] : [[h_t, h_W - h_t]];
h_prongs = [for (sp = h_spans) let (w = (sp[1] - sp[0] - (h_n - 1) * h_t) / h_n)
  for (i = [1 : 1 : h_n - 1]) let (x = sp[0] + i * w + (i - 1) * h_t) [x, h_lip(x + h_t / 2)]];

module hrect(x0, y0, x1, y1) { translate([x0, y0]) square([x1 - x0, y1 - y0]); }
module hcirc(x, y, r) { translate([x, y]) circle(r, $fn = 48); }
// corner piece: square r×r in quadrant (dx,dy) from (x,y) minus the circle of radius r
module hcorner(x, y, dx, dy, r) {
  difference() {
    hrect(min(x, x + dx * r), min(y, y + dy * r), max(x, x + dx * r), max(y, y + dy * r));
    hcirc(x + dx * r, y + dy * r, r);
  }
}
module hook_profile() {
  t = h_t; Wd = h_W; Yp = h_Yp;
  difference() {
    union() {
      hrect(0, 0, Wd, t);
      hrect(h_xp0, Yp, h_xp1, h_Yt);
      if (h_dbl) {
        a = Wd / 2 - t / 2; b = Wd / 2 + t / 2;
        hrect(a, 0, b, Yp);
        hcorner(a, t, -1, 1, 6); hcorner(b, t, 1, 1, 6); hcorner(a, Yp, -1, -1, 6); hcorner(b, Yp, 1, -1, 6);
      } else {
        hrect(Wd - t, 0, Wd, h_Yt);
        hcorner(Wd - t, t, -1, 1, 6); hcorner(Wd - t, Yp, -1, -1, 6);
      }
      for (tp = h_tips) {
        hrect(tp[0], 0, tp[0] + t, tp[1]); hcirc(tp[0] + t / 2, tp[1], t / 2);
        if (tp[0] == 0) hcorner(t, t, 1, 1, 2); else hcorner(tp[0], t, -1, 1, 2);
      }
      for (p = h_prongs) {
        hrect(p[0], 0, p[0] + t, p[1]); hcirc(p[0] + t / 2, p[1], t / 2);
        hcorner(p[0], t, -1, 1, 2); hcorner(p[0] + t, t, 1, 1, 2);
      }
    }
    hcorner(0, 0, 1, 1, 6);
    if (h_dbl) hcorner(Wd, 0, -1, 1, 6); else hcorner(Wd, 0, -1, 1, 10);
    // free plate ends: rounded underside
    hcorner(h_xp0, Yp, 1, 1, 2);
    if (h_dbl) hcorner(h_xp1, Yp, -1, 1, 2);
  }
}
module hook_part() {
  Dz = h_depth * S;
  difference() {
    // body: profile extruded along Z, edges of both end faces chamfered (3 steps of 0.2 mm)
    union() {
      translate([0, 0, HOOK_CHAMFER]) linear_extrude(Dz - 2 * HOOK_CHAMFER) hook_profile();
      for (i = [0 : 2]) for (z = [i * 0.2, Dz - (i + 1) * 0.2])
        translate([0, 0, z]) linear_extrude(0.2) offset(r = -(HOOK_CHAMFER - (i + 0.5) * 0.2), $fn = 48) hook_profile();
    }
    // snap slots: dovetail with a round stop, one per mounted cell
    snap_slots([for (i = [0 : h_mount - 1]) h_xp0 + (i + 0.5) * S], h_Yt, Dz, slot_zc(Dz), slot_open(Dz));
  }
}

// ---------- holder ----------
// Same frame as the hook: profile in XY (Y towards the board, plate on top), extruded along Z.
// Closed sleeve: floor, two walls and the top plate with the snap slots; the object slides in along Z.
HOLDER_RIM = 10; HOLDER_RIM_Z = 6;
ho_t = clampf(holder_wall, 2, 6);
ho_Wi = holder_use_cell_width ? clampi(holder_width_cells, 1, 9) * S - 2 * ho_t
  : clampf(holder_width, 20, 250) + 2 * clampf(holder_clear, 0, 3);
ho_Hi = clampf(holder_height, 5, 120) + clampf(holder_clear, 0, 3);
ho_W = ho_Wi + 2 * ho_t;
ho_Yp = ho_t + ho_Hi;
ho_Yt = ho_Yp + HOOK_PLATE;
ho_max = max(1, floor((ho_W - 2 * SLOT_WB - 2) / S) + 1);
ho_n = clampi(holder_mount, 0, ho_max) == 0 ? ho_max : clampi(holder_mount, 0, ho_max);
ho_i0 = floor((ho_max - ho_n) / 2);
ho_Dz = holder_use_free_depth ? clampf(holder_depth_mm, 28, 256) : clampi(holder_depth, 1, 9) * S;
ho_mask = rail_mask(holder_slots, ho_max, len(grid_rows(ho_Dz)), [for (i = [0 : ho_max - 1]) i >= ho_i0 && i < ho_i0 + ho_n]);
ho_stop = holder_stop == true ? "end" : holder_stop == false ? "none" : holder_stop;
ho_s0 = ho_stop == "start" || ho_stop == "both";
ho_s1 = ho_stop == "end" || ho_stop == "both";
ho_sh = clampf(holder_stop_height, 1, ho_Hi);
ho_th = clampf(holder_stop_thick, 1, min(10, ho_Dz / 2 - 1));

// open = 1: slot from the stop to the far end (z = Dz); -1: to z = 0
module snap_slots(xs, Yt, Dz, zc, open = 1) {
  Ys = Yt - SLOT_DEPTH; y1 = Ys + SLOT_B; y2 = Yt - SLOT_T;
  for (xc = xs) {
    translate([xc, 0, zc]) rotate([-90, 0, 0]) rotate_extrude($fn = 96)
      polygon([[0, Ys], [SLOT_WB, Ys], [SLOT_WB, y1], [SLOT_WT, y2], [SLOT_WT, Yt + 1], [0, Yt + 1]]);
    prismZ([[xc - SLOT_WB, Ys], [xc + SLOT_WB, Ys], [xc + SLOT_WB, y1], [xc + SLOT_WT, y2], [xc + SLOT_WT, Yt + 1],
      [xc - SLOT_WT, Yt + 1], [xc - SLOT_WT, y2], [xc - SLOT_WB, y1]], open > 0 ? zc : -1, open > 0 ? Dz + 1 : zc);
  }
}
module holder_cavity() { offset(r = 1.5, $fn = 48) translate([ho_t + 1.5, ho_t + 1.5]) square([ho_Wi - 3, ho_Hi - 3]); }
// lip = true: cavity cut down by the end-stop band (floor or plate side), corners re-filleted
module holder_profile(lip = false) {
  difference() {
    offset(r = 3, $fn = 48) offset(delta = -3) square([ho_W, ho_Yt]);
    if (!lip) holder_cavity();
    else offset(r = 1.5, $fn = 48) offset(delta = -1.5) difference() {
      holder_cavity();
      if (holder_stop_from == "top") translate([0, ho_Yp - ho_sh]) square([ho_W, ho_Yt]);
      else square([ho_W, ho_t + ho_sh]);
    }
  }
}
module holder_part() {
  Dz = ho_Dz;
  // floor opening, open at the far end (the top when printed): no edge to bridge, so no supports.
  // It starts above the bottom rim (or a thicker floor lip at the start); a floor lip at the far end
  // keeps its band, so there the opening stops below it.
  fl = holder_stop_from != "top";
  zmin = max(HOLDER_RIM_Z, fl && ho_s0 ? ho_th : 0);
  zend = fl && ho_s1 ? Dz - max(HOLDER_RIM_Z, ho_th) : Dz; // the opening ends here (open end or below a floor lip)
  lmax = max(0, zend - zmin);
  z0 = zend - (holder_window_length > 0 ? clampf(holder_window_length, min(10, lmax), lmax) : lmax);
  wx = holder_window_width > 0 ? clampf(holder_window_width, 10, ho_Wi - 6) : ho_Wi - 2 * HOLDER_RIM;
  xw = ho_t + (ho_Wi - wx) / 2; // centred across the floor
  r0 = min(5, wx / 2 - 0.1);
  z1 = fl && ho_s1 ? zend : Dz + r0 + 1;
  wz = z1 - z0;
  r = min(r0, wz / 2 - 0.1);
  zs = ho_s0 ? ho_th : HOOK_CHAMFER; ze = ho_s1 ? Dz - ho_th : Dz - HOOK_CHAMFER;
  difference() {
    union() {
      translate([0, 0, zs]) linear_extrude(ze - zs) holder_profile();
      if (ho_s0) translate([0, 0, HOOK_CHAMFER]) linear_extrude(zs - HOOK_CHAMFER) holder_profile(true);
      if (ho_s1) translate([0, 0, ze]) linear_extrude(Dz - HOOK_CHAMFER - ze) holder_profile(true);
      for (i = [0 : 2]) {
        translate([0, 0, i * 0.2]) linear_extrude(0.2) offset(r = -(HOOK_CHAMFER - (i + 0.5) * 0.2), $fn = 48) holder_profile(ho_s0);
        translate([0, 0, Dz - (i + 1) * 0.2]) linear_extrude(0.2) offset(r = -(HOOK_CHAMFER - (i + 0.5) * 0.2), $fn = 48) holder_profile(ho_s1);
      }
    }
    // one rail per chosen column on the grid of the full set (never at half-pitch positions),
    // open at the far end, round stop at the innermost snap
    rails(ho_mask, ho_W, ho_Yt, Dz);
    if (holder_window && wx >= 10 - 1e-9 && wz > 6)
      translate([0, ho_t + 1, 0]) rotate([90, 0, 0]) linear_extrude(ho_t + 2)
        translate([xw + r, z0 + r]) offset(r = r, $fn = 48) square([wx - 2 * r, wz - 2 * r]);
  }
}

// ---------- cable winder ----------
// Same frame as the hook: a plate on the snaps with two arms hanging down; the spare cable is wound
// around both arms and rests in the pocket outside each arm, held by a ledge with a raised tip.
wi_W = clampi(winder_cells, 2, 8) * S;
wi_ta = clampf(winder_thick, 4, 12);
wi_m = clampf(winder_pocket, 8, max(8, (wi_W - 10) / 2 - wi_ta));
wi_La = clampf(winder_arm, 15, 80);
wi_Yt = wi_La + HOOK_PLATE;
wi_Dz = clampi(winder_depth, 1, 3) * S;
wi_tw = min(4, wi_m / 3);
wi_lip = clampf(winder_lip, 0, 10);
wi_max = max(1, floor((wi_W - 2 * SLOT_WB - 2) / S) + 1);
wi_mask = rail_mask(winder_slots, wi_max, len(grid_rows(wi_Dz)), [for (i = [0 : wi_max - 1]) true]);

module winder_profile() {
  offset(r = 1.5, $fn = 48) offset(r = -1.5, $fn = 48) offset(r = -3, $fn = 48) offset(r = 3, $fn = 48) union() {
    translate([0, wi_La]) square([wi_W, wi_Yt - wi_La]);
    for (mx = [0, 1]) translate([mx * wi_W, 0]) mirror([mx, 0]) {
      translate([wi_m, 0]) square([wi_ta, wi_La + 1]);
      square([wi_m + wi_ta, wi_ta]);
      if (wi_lip > 0) square([wi_tw, wi_ta + wi_lip]);
    }
  }
}
module winder_part() {
  Dz = wi_Dz;
  difference() {
    union() {
      translate([0, 0, HOOK_CHAMFER]) linear_extrude(Dz - 2 * HOOK_CHAMFER) winder_profile();
      for (i = [0 : 2]) for (z = [i * 0.2, Dz - (i + 1) * 0.2])
        translate([0, 0, z]) linear_extrude(0.2) offset(r = -(HOOK_CHAMFER - (i + 0.5) * 0.2), $fn = 48) winder_profile();
    }
    rails(wi_mask, wi_W, wi_Yt, Dz);
  }
}

// ---------- reducer: from one width to another ----------
rd_narrow = clampi(narrow_units, 1, W - 1);
rd_right = W - rd_narrow;                      // the place at the right edge
rd_place = clampi(narrow_place, 0, rd_right);
rd_len = clampi(length_units, rd_place > 0 && rd_place < rd_right ? 2 : 1, 8);
rd_big = 1000;                                 // larger than any part
rd_y0 = (rd_len - 1) * S + REDUCER_LAND;       // the walls are straight up to here, then slanted
rd_y1 = rd_len * S;
// long walls, outer faces: [side, x at the wide end, x at the narrow end]; equal x = a wall that does not move
rd_walls = [[-1, -hw + g, -hw + rd_place * S + g], [1, hw - g, -hw + (rd_place + rd_narrow) * S - g]];
// what lies inside the right wall, seen along it: x = 0 on its outer face
rd_outer = [[-rd_big, 0], [-CH, 0], [0, CH], [0, H], [-rd_big, H]];
rd_inner = chamfer_ok
  ? [[-rd_big, tf], [xa_ - Xo, tf], [-tw, zb_], [-tw, ZT], [-rd_big, ZT]]
  : [[-rd_big, tf], [-tw, tf], [-tw, ZT], [-rd_big, ZT]];
// inside the straight wall of the wide end, and also inside the slanted wall or the straight one of the narrow end
module rd_inside(profile, wall) {
  pts = [for (p = profile) [wall[0] * p[0], p[1]]];
  if (wall[1] == wall[2]) translate([wall[1], 0, 0]) prismY(pts, -rd_big, rd_big);
  else intersection() {
    translate([wall[1], 0, 0]) prismY(pts, -rd_big, rd_big);
    union() {
      translate([wall[2], rd_y1, 0]) rotate([0, 0, atan2(wall[1] - wall[2], rd_y1 - rd_y0)]) prismY(pts, -rd_big, rd_big);
      translate([wall[2], 0, 0]) prismY(pts, -rd_big, rd_big);
    }
  }
}
module rd_between(profile, ya, yb) {
  intersection() {
    rd_inside(profile, rd_walls[0]);
    rd_inside(profile, rd_walls[1]);
    box(-rd_big, ya, -1, rd_big, yb, ZT + 1);
  }
}
module reducer_part() {
  difference() { rd_between(rd_outer, 0, rd_y1); rd_between(rd_inner, -1, rd_y1 + 1); }
  // latches: none beside the slant
  if (latches) for (wall = rd_walls) for (i = [0 : 1 : rd_len - (wall[1] == wall[2] ? 1 : 2)])
    translate([wall[1], (i + 0.5) * S, 0]) rotate([0, 0, wall[0] * -90]) latch();
}

// ---------- model (ramp: rotated so the floor lies on the bed) ----------
if (shape == "winder") winder_part();
else if (shape == "holder") holder_part();
else if (shape == "hook") hook_part();
else if (shape == "bridge") bridge_part();
else if (shape == "hub") hub_part();
else if (shape == "reducer") reducer_part();
else translate([0, 0, -ra * cos(rot_x)]) rotate([rot_x, 0, 0]) channel_part();
