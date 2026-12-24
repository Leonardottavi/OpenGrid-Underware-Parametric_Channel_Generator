# Parametric Underware for openGrid

🇮🇹 [Versione italiana](README.md) · [What is new in 2.0](CHANGELOG.md#english)

Parametric generator for every **Underware for openGrid** part — straight channels, ramps,
width reducers, curves/corners (L), T and X junctions, S/Z offsets, Y junctions, open pieces (open T/X/Y/L),
the extreme X hub, bridges, cable hooks, power supply holders and cable winders: pick the sizes, check the 3D preview and export
**3MF** (ready for Bambu Studio) or **STL**.

The geometry was rebuilt from the original models in this folder and verified (`npm test`):
with the preset parameters the generated parts have the same dimensions as the originals and a
very close volume:

| Parts | Volume difference |
|---|---|
| 1x/2x/8x channel, 1x/2x end channel, 2x/8x open channel, 1L curve, S, Z, 2-branch Y, 2x and open bridge | within ±0.25% |
| open T/X/L, hooks (single and double) | within +0.5% |
| T, X | +0.4% / +0.7% (sharp inner corners instead of rounded ones) |
| open Y | −0.6% |
| 1-branch Y (round and straight) | +1.0% (sharp inner corner) |
| extreme X hub | +1.8% (simplified corner posts) |

The original 1x and "half open" bridges are not aligned to the grid (85.2 and 42.6 mm):
the generated ones are exactly a whole number of cells long (84 and 42 mm).

## Parameters

| Parameter | Default | Notes |
|---|---|---|
| Shape | Straight | Straight, Ramp, Reducer, Curve (L), T, X, S/Z, Y, Hub, Bridge, Hook, Holder, Winder |
| Ramp | 1× → 2× | straight run going from one height to another: the latch side stays flat on the grid, the floor slopes. Exported with the floor on the bed |
| Reducer | 2 cells to 1 | straight channel with one end narrower than the other: wide end (2–6 cells), narrow end (1–5), place of the narrow end (left, right or in between) and length (1–8 cells, at least 2 when both walls move). The slant takes the last cell, and only straight walls have clips. No closed ends, exits or open cells: they belong on the channel next to it. Turned half round, it goes from narrow to wide (OpenSCAD: `width_units`, `narrow_units`, `narrow_place`, `length_units`) |
| Curve radius | 1 cell | L only · 0 = sharp corner, 1 = like the original "1L", 2 = wider… |
| Arms | 1 cell | L: two arms · T: start, right, end · X: + left · S/Y: start and end |
| S/Z/Y offset | 1 cell | how many cells the channel moves sideways, and over how many cells (length of the offset part). Curved path (S, round Y) or diagonal (Z, straight Y); S/Z to the left or right |
| Y branches | left | left, right or both; with both you choose whether the main channel continues straight |
| Whole-cell openings | none | straight channels in cells: one side of one or more cells opens completely (open T = middle cell on one side, open X = on both sides, open Y = last cell on both sides with a closed end). Curves (L): any cell of both arms, on the outer or inner side. T, X, S/Z and Y: any whole wall cell of the piece, clip included, on the plan or by clicking the wall in 3D (OpenSCAD: `opens_cells`, one digit per cell in the web app's order) |
| Open corner | none | straight channels in cells: the last cell becomes an open corner to the left or right (open L) |
| Bridge | 1 channel | passes under 1–4 side-by-side channels; height of the crossed channel; "half only" for the open bridge |
| Hook | single 1W | single or double, width in cells, cells mounted on a snap, grooves per side, cable opening, inner height, thickness, depth |
| Holder | 90 × 40 mm | sleeve for power supplies and boxes (e.g. Flexispot): width from the object in mm or in whole cells, length in cells (up to 9) or mm (up to 256), object thickness, clearance, wall thickness, slots picked on the plate, floor open up to the top edge (prints without supports), end stop. For long objects print several holders in a row |
| Winder | 3 cells | plate on the snaps with two arms to wind cables that are too long. Footprint in whole cells (28 mm) so other parts fit next to it: width, arm length and thickness, cable space, retaining tip, depth, chosen slots. Shows the estimated capacity in metres |
| Snap rails | edge row | holders and winders: click the snaps of the grid in the panel or on the plate in 3D; each column's rail runs from the open edge down to the chosen snap (in OpenSCAD one digit per column, e.g. `holder_slots="303"`) |
| Snap slot position | top | hooks only. One cell deep: bottom or top; at the bottom, and turned half round, the hook opens to the other side. Deeper: bottom, centre, top or mm from the bottom. The snap slides in from the nearest end: at the bottom and top the slot has the standard length, in between it is longer |
| Side exits | none | straight and ramp: chosen joint by joint, by clicking the plan in the panel or the walls directly in the 3D preview (shortcuts: none / all / left / right). Curves, T, X, S and Y: at any grid joint where the wall really is there, from the plan of the whole piece or the 3D preview (OpenSCAD: `exits_joints`, one digit per joint in the web app's order) |
| Width | 1 cell | in openGrid cells (28 mm). >1 cell: each wall clips onto the outer snaps |
| T and X arms | 1 cell | X/Y plan with the origin 0 at the centre of the junction: length (0 = the arm ends at the junction, leaving only the opening) and width in cells for every arm (Y− entry, X+, Y+, X−). In the OpenSCAD file `arm_a`/`width_units` (Y−), `arm_b`/`width_right` (X+), `arm_c`/`width_end` (Y+), `arm_d`/`width_left` (X−), 0 = the Y− width; the junction in the middle is as wide as the widest arms and is closed where an arm is narrower. An arm narrower than the junction always stays on the grid and moves left/right (or down/up) with the position arrows; in the OpenSCAD file `shift_a`…`shift_d`, in half cells from the centre |
| Length | 2 cells | straight and ramp: in cells, or free mm (latches only in complete cells) |
| Wall height | 18.6 mm | in mm or as a multiple of the 18.6 mm base height (0.5× … 4×). Latches add 3.4 mm on top |
| Wall thickness | 2 mm | the outer width stays fixed (it must match the snap) |
| Floor thickness | 2 mm | |
| Closed start/end | no | straight only: closed end (= "end channel"), 0.8 mm shorter |
| Latches | yes | one per cell on straight runs, as in the originals (none on curves or diagonal runs) |

The **snaps** (base, grip and compatibility) stay as fixed downloads: they are the interface with
openGrid and with the Underware parts, so they must not change with the parameters. The app offers
them as they are.

## The app

- **Gallery** (button in the middle of the top bar, or key `G`): every part by category —
  Channels, Curves and junctions, Open pieces, Bridges, Accessories — with real 3D pictures, plus your
  **favourites** (☆ saves the current configuration in the browser) and the openGrid snap files.
- **Panel** with collapsible groups, generated from the part description: sliders with a number field
  and unit, a ↺ button to go back to the default value, notes where useful.
- **3D preview** with two views: *Print* (oriented as in the exported file, on the bed grid)
  and *Mounted* (as it hangs under the openGrid board, shown see-through). Size dimensions,
  grid, 3D/front/top views (keys `1` `2` `3`), PNG picture.
- **Undo / Redo** (`Ctrl+Z` / `Ctrl+Y`).
- Bottom bar always visible: size, useful measures, volume and estimated PLA weight, **3MF**, **STL**,
  add to the list and a link to share.
- **Print list**: collect several parts (with quantities), choose the printer or the size of the plate and download them already
  laid out: **one 3MF**, or a ZIP with one 3MF for each plate.
- **Cables**: list the cables you want to lay, and the app says whether they fit and which width and height would be enough, for one part or a whole route of a project (a rule of thumb about space, not about electrical load or heat).
- Geometry is computed in a Web Worker: the interface stays smooth even with heavy parts.
- Light/dark theme, Italian/English, phone layout.

## 1. Desktop app (Windows)

Requires [Node.js](https://nodejs.org) (nothing else to install, works offline).

Double-click **`Avvia Underware.bat`**: the browser opens at `http://localhost:5178`.
Or from a terminal:

```powershell
node server.js
```

> Do not open `web/index.html` by double-clicking it: the geometry engine (WebAssembly) needs a server.

## 2. Publish it online

The **`web/`** folder is a complete static site (libraries included in `web/vendor`).
Upload it to any static host: GitHub Pages, Netlify, Cloudflare Pages, a NAS…
"Copy link" stores the parameters in the URL, so a configuration can be shared.

**Language:** the app is in Italian and English (IT / EN buttons at the top). On first launch it
follows the browser language; force it with `?lang=en` or `?lang=it` in the address.

## 3. MakerWorld (Bambu Lab) – Parametric Model Maker

MakerWorld parametric models use OpenSCAD. The file
**`openscad/underware_opengrid_channel.scad`** contains the same geometry as the web app,
with its parameters in the Customizer (the file is in English only):

1. MakerWorld → *Upload* → *Parametric Model Maker* (or "Customizable model").
2. Upload `underware_opengrid_channel.scad`.
3. The parameters appear as sliders/boxes; Bambu Studio receives the generated model.

The same file works in **OpenSCAD desktop** (Window → Customizer) and contains every shape of the
app. With recent OpenSCAD versions use the **Manifold** backend
(Edit → Preferences → Advanced → Backend): rendering is many times faster.
With the old CGAL backend the warning "may not be a valid 2-manifold" can appear: the exported part is still valid.

## Structure

```
web/
  index.html, css/app.css      interface
  js/main.js                   start-up and wiring
  js/parts.js                  part registry: categories, controls, statistics, presets
  js/controls.js, exits.js     panel generated from the registry, side exit editor
  js/viewer.js, thumbs.js      3D preview and gallery pictures
  js/gallery.js, printlist.js  gallery/favourites and print list
  js/state.js                  parameters, undo/redo, link, favourites and list (localStorage)
  js/worker.js, builder.js     geometry computed in a Web Worker
  js/export.js, naming.js      3MF (also multi-object) and STL, file names
  js/i18n.js                   IT/EN texts
  geometry/                    geometry (manifold-3d): params, kit, channels, accessories
  vendor/, assets/             libraries and snap files
openscad/                      OpenSCAD version for MakerWorld / OpenSCAD desktop
server.js                      local server for the desktop version
test/                          checks (npm test, npm run test:scad)
```

To add a parameter: geometry (`web/geometry/`), control in `web/js/parts.js`, texts in
`web/js/i18n.js` and the same parameter in the OpenSCAD file. `npm test` checks that texts and limits are consistent.

## Verification

```powershell
npm test
```

- compares volume and size of the generated parts with the original 3MF files and checks the part rules;
- compares the reference configurations with the values stored in `test/baseline.json` (unwanted geometry changes);
  after an intended change, update it with `node test/baseline.mjs --write`;
- checks the part registry: every text exists in Italian and English, limits and presets are consistent.

```powershell
npm run test:scad
```

Renders the same configurations with OpenSCAD (WebAssembly) and compares the volumes with the web app.
It is slow (a few minutes): narrow it with a filter, e.g. `npm run test:scad -- hook`.

## Notes

Every part can be made to the left and to the right in the app itself:

| Wanted | How |
|---|---|
| T with the branch to the left | turn the printed T half round. If the arms in line (Y− and Y+) differ in length, width or position, swap them |
| Curve or corner to the left | turn the printed part by a quarter. If "First arm" and "Second arm" differ, swap them |
| S/Z, Y with one branch, open corner | choose left or right in the panel: "Direction", "Branches", "Last cell as an open corner (L)" |
| X with different side arms | swap the X+ arm with the X− arm |
| Exits and open cells on one side only | press the ones on the other wall in the plan |
| Wide corner with a straight arm on one side only | set the other arm to 0. If the corner then has no way out, use a straight channel "Closed at end" and open its last cells, as many as it is wide |
| Hook one cell deep, open to the other side | "Snap slot position" at the bottom, then turn the printed hook half round |

Per-joint side exits are available on every channel part, at each grid joint where the wall is there; for a wider
opening use whole-cell openings or the junction pieces.
