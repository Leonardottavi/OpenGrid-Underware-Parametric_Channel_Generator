# Parametric Underware for openGrid

🇮🇹 [Versione italiana](README.md)

Parametric generator for **Underware for openGrid** channels — straight, curves/corners (L),
T junctions and X junctions: pick width, arm lengths, height and thicknesses, check the 3D
preview and export **3MF** (ready for Bambu Studio) or **STL**.

The geometry was rebuilt from the original models in this folder and verified: with the default
parameters the generated parts match the originals (same dimensions, volume within 0.05%):
1x/2x/8x channel, 1x/2x end channel, 2x/8x open channel, 1L curve.
T and X have sharp inner corners instead of rounded ones (volume +0.4% / +0.7%).

## Parameters

| Parameter | Default | Notes |
|---|---|---|
| Shape | Straight | Straight, Ramp, Curve (L), T, X |
| Ramp | 1× → 2× | straight run going from one height to another: the latch side stays flat on the grid, the floor slopes. Exported with the floor on the bed |
| Curve radius | 1 cell | L only · 0 = sharp corner, 1 = like the original "1L", 2 = wider… |
| Arms | 1 cell | L: two arms · T: start, right, end · X: + left |
| Side exits | none | straight and ramp: chosen joint by joint, by clicking the plan in the panel or the walls directly in the 3D preview (shortcuts: none / all / left / right) |
| Width | 1 cell | in openGrid cells (28 mm). >1 cell: each wall clips onto the outer snaps |
| Length | 2 cells | straight and ramp: in cells, or free mm (latches only in complete cells) |
| Wall height | 18.6 mm | in mm or as a multiple of the 18.6 mm base height (0.5× … 4×). Latches add 3.4 mm on top |
| Wall thickness | 2 mm | the outer width stays fixed (it must match the snap) |
| Floor thickness | 2 mm | |
| Closed start/end | no | straight only: closed end (= "end channel"), 0.8 mm shorter |
| Latches | yes | one per cell on straight runs, as in the originals (none on curves) |

The **snaps** that go into the openGrid tiles do not change: the app offers them for download as they are.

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

The same file works in **OpenSCAD desktop** (Window → Customizer).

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

## Not parametric yet

Y splits, S and Z curves, side exits on L/T/X, bridges and hooks are only available as the
original files in their folders. For a T or a curve to the left, mirror the part in the slicer.
