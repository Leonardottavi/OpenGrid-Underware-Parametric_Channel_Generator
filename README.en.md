# Parametric Underware for openGrid

🇮🇹 [Versione italiana](README.md)

Parametric generator for every **Underware for openGrid** part — straight channels, ramps,
curves/corners (L), T and X junctions, S/Z offsets, Y junctions, open pieces (open T/X/Y/L),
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
| Shape | Straight | Straight, Ramp, Curve (L), T, X, S/Z, Y, Hub, Bridge, Hook, Holder, Winder |
| Ramp | 1× → 2× | straight run going from one height to another: the latch side stays flat on the grid, the floor slopes. Exported with the floor on the bed |
| Curve radius | 1 cell | L only · 0 = sharp corner, 1 = like the original "1L", 2 = wider… |
| Arms | 1 cell | L: two arms · T: start, right, end · X: + left · S/Y: start and end |
| S/Z/Y offset | 1 cell | how many cells the channel moves sideways, and over how many cells (length of the offset part). Curved path (S, round Y) or diagonal (Z, straight Y); S/Z to the left or right |
| Y branches | left | left, right or both; with both you choose whether the main channel continues straight |
| Whole-cell openings | none | straight channels in cells: one side of one or more cells opens completely (open T = middle cell on one side, open X = on both sides, open Y = last cell on both sides with a closed end) |
| Open corner | none | straight channels in cells: the last cell becomes an open corner to the left or right (open L) |
| Bridge | 1 channel | passes under 1–4 side-by-side channels; height of the crossed channel; "half only" for the open bridge |
| Hook | single 1W | single or double, width in cells, cells mounted on a snap, grooves per side, cable opening, inner height, thickness, depth |
| Holder | 90 × 40 mm | sleeve for power supplies and boxes (e.g. Flexispot): object width and thickness, clearance, wall thickness, depth in cells, number of snaps, floor window, end stop. For long objects print several holders in a row |
| Winder | 3 cells | plate on the snaps with two arms to wind cables that are too long. Footprint in whole cells (28 mm) so other parts fit next to it: width, arm length and thickness, cable space, retaining tip, depth, chosen slots. Shows the estimated capacity in metres |
| Side exits | none | straight and ramp: chosen joint by joint, by clicking the plan in the panel or the walls directly in the 3D preview (shortcuts: none / all / left / right) |
| Width | 1 cell | in openGrid cells (28 mm). >1 cell: each wall clips onto the outer snaps |
| Length | 2 cells | straight and ramp: in cells, or free mm (latches only in complete cells) |
| Wall height | 18.6 mm | in mm or as a multiple of the 18.6 mm base height (0.5× … 4×). Latches add 3.4 mm on top |
| Wall thickness | 2 mm | the outer width stays fixed (it must match the snap) |
| Floor thickness | 2 mm | |
| Closed start/end | no | straight only: closed end (= "end channel"), 0.8 mm shorter |
| Latches | yes | one per cell on straight runs, as in the originals (none on curves or diagonal runs) |

The **snaps** (base, grip and compatibility) stay as fixed downloads: they are the interface with
openGrid and with the Underware parts, so they must not change with the parameters. The app offers
them as they are.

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
with bilingual parameters in the Customizer:

1. MakerWorld → *Upload* → *Parametric Model Maker* (or "Customizable model").
2. Upload `underware_opengrid_channel.scad`.
3. The parameters appear as sliders/boxes; Bambu Studio receives the generated model.

The same file works in **OpenSCAD desktop** (Window → Customizer) and contains every shape of the
app. With recent OpenSCAD versions use the **Manifold** backend
(Edit → Preferences → Advanced → Backend): rendering is many times faster.
With the old CGAL backend the warning "may not be a valid 2-manifold" can appear: the exported part is still valid.

## Structure

```
web/              static site (index.html, app.js, geometry.js, export.js, i18n.js, vendor/, assets/)
openscad/         OpenSCAD version for MakerWorld / OpenSCAD desktop
server.js         local server for the desktop version
test/verify.mjs   comparison with the original models (npm test)
```

## Verification

```powershell
npm test
```

Compares volume and bounding box of the generated parts with the original 3MF files.

## Notes

For a T or a curve to the left, mirror the part in the slicer.
Per-joint side exits are only available on straight channels and ramps; on the other parts use
whole-cell openings or the junction pieces.
