# Parametric Underware for openGrid

🇮🇹 [Versione italiana](README.md) · [What is new in 3.0](CHANGELOG.md#english)

Draw on an openGrid board where the cables run, and the app makes the channels to print, already laid out on plates.
Or choose a single part, set its sizes and download it as **3MF** or **STL**.

![A project: the plan of the board with the routes, the parts and the problems](docs/project-en.png)

## From nothing to a plate

**A whole board**

1. Press **Project** at the top, then **New project**. Enter how many columns and rows your board has and press **Create**.
2. With **Draw** chosen, drag across the cells, from where a cable starts to where it ends. Do this for each route. If **Problems** shows a number, press it: it says what is wrong.
3. Press **Send to print list**, then **Open print list**.
4. Choose your printer with **Change**. If a part does not fit, the list says why, and for a straight channel
   that is too long also what to change. Press **Download all** and open the file in your slicer, the program that
   prepares the print. With several plates it is a ZIP: unpack it, it holds one file for each plate.

**One part**

1. Press **Part** at the top, then the button with the name of the part, and choose a model.
2. Set the sizes: the part in 3D changes at once.
3. Press **Download 3MF** and open the file in the slicer.

Do your cables fit? For one part, list them under **Cables**; in a project, select the route and press
**Choose by cables**. The app says whether there is room and which sizes are enough.

You also need an openGrid board, which the app does not make, and openGrid snaps, which are printed from their own files:
they are in the gallery of the app. In a project, the list **Parts** says how many places there are. How many snaps are
enough has not been tested: try one channel first.

In the app, the button **First steps** (**?**) repeats these steps and lists keys and gestures.

## Start it on your computer

It needs [Node.js](https://nodejs.org) and nothing else.

- **Windows:** double-click **`Avvia Underware.bat`**. The browser opens at `http://localhost:5178`.
- **From a terminal**, in the folder of the project: `node server.js`

Leave the window of the server open while you use the app. Do not open `web/index.html` with a double click: it does not start that way.

Tried with Windows 10, Node 26.14 and Edge 159. Not tried yet with other browsers, older versions of Node, a real phone
or a screen reader.

Nothing of 3.0 has been opened in a slicer or printed yet, and the page has not been tried at a real `https` address.
The OpenSCAD file was checked only with the test program (`npm run test:scad`), not in OpenSCAD desktop or on MakerWorld.

## Without a network

- **On your computer** the app does not use the internet: it opens as long as its server runs.
- **From a hosted page** it is made to open without a network too, after one complete visit. "First steps" says when it is ready.
  When there is a new version, the app says so and changes to it only when you press **Reload**, or after you closed all its tabs.

## Where your work is kept

The project, the favourites and the print list stay in your browser, on that device. The app sends them nowhere.
They belong to the address of the page: at another address, or if the server says that port 5178 is taken and starts on
another one, you do not see them.
The browser can delete them, for example when you clear its data: the safe copy of a project is a file, with **Save to file**.
When it cannot keep the project, or something you add to the list or the favourites, the app says so.
Share a part with **Copy link**: its sizes are in the address.

On a computer used by several people, the hosted page also leaves a copy of the app in the browser.
Deleting the data of the site removes the copy, the project, the favourites and the list.

## What it does not do

- A project is one flat board with routes at right angles. S curves, Y junctions and ramps are placed by hand.
- The snaps are not in the print list: the app counts the places and offers the files.
- The advice on the width for your cables is a rule of thumb about space, not about electrical load or heat.
- Preview and grams are an estimate: trust the slicer.

## Put it online

The **`web/`** folder is a complete site, with nothing to build. Whoever publishes it has to know this:

| Needed | Otherwise |
|---|---|
| an `https` address | the app works, but does not open without a network |
| every file of `web/`, taken from an export of the commit (`git archive`) and not from the working folder, sent as it is: the host must not shorten, convert or add anything | no copy for use without a network, or no new version |
| the files of one version, together; if they are uploaded one by one, `sw.js` last | the new version arrives later |
| the page at the address of the folder, without a redirect; `sw.js` served as JavaScript and not kept by the host longer than the other files | no copy, or new versions come late |
| an address that stays, and `sw.js` always there: never delete or move it | whoever has opened the page keeps the old version for good |
| **an address of its own**, or one where every other page is yours | other pages can read and change favourites, list and project, and even take the place of the app |
| before you give up the address: the file that `npm run offline -- --withdraw` writes, online for months | whoever gets the address next reaches the old browsers |

After each change in `web/` run `npm run offline`, which renews the list of files; `npm test` tells when it is missing.
The language is that of the browser; the buttons **IT** and **EN** at the top change it, and so does `?lang=it` or `?lang=en`
in the address.

## The parts

Straight channels, ramps, width reducers, curves and corners (L), T, X, S/Z offsets, Y junctions, open pieces,
the extreme X hub, bridges, cable hooks, power supply holders and cable winders.

The geometry was rebuilt from the models of
[Underware for openGrid](https://makerworld.com/en/models/1175037-underware-for-opengrid) by David D, a remix of
[Underware – Ultimate Cable Management System (MB)](https://makerworld.com/en/models/545105-underware-ultimate-cable-management-system-mb)
by Hands on Katie and of
[openGrid - Wall/Desk mounting framework/ecosystem](https://makerworld.com/en/models/1179191-opengrid-wall-desk-mounting-framework-ecosystem),
also by David D. Those models are not in this repository, except for the three snap files, unchanged. The values measured
then are in the checks (`npm test`): with the preset parameters the parts have the same dimensions as the originals and a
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

### Parameters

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
| Closed start/end | no | straight and ramp: closed end (= "end channel"), 0.8 mm shorter; with a length in mm only the closed start makes it shorter |
| Latches | yes | one per cell on straight runs, as in the originals (none on curves or diagonal runs) |

The **snaps** (base, grip and compatibility) stay as fixed downloads: they are the interface with
openGrid and with the Underware parts, so they must not change with the parameters. The app offers
them as they are.

### To the left and to the right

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

Per-joint side exits are available on every channel part but the reducer, the hub and the bridge, at each grid joint
where the wall is there; for a wider opening use whole-cell openings or the junction pieces.

## MakerWorld and OpenSCAD

MakerWorld parametric models use OpenSCAD. The file
**`openscad/underware_opengrid_channel.scad`** is made for this and contains the same geometry as the web app,
with its parameters in the Customizer (the file is in English only):

1. MakerWorld → *Upload* → *Parametric Model Maker* (or "Customizable model").
2. Upload `underware_opengrid_channel.scad`.
3. The parameters should appear as sliders/boxes.
4. When you publish it, choose CC BY-NC-SA 4.0 and name the authors.

The same file is also made for **OpenSCAD desktop** (Window → Customizer) and contains every shape of the
app. With recent OpenSCAD versions use the **Manifold** backend
(Edit → Preferences → Advanced → Backend): rendering should be much faster.
With the old CGAL backend the warning "may not be a valid 2-manifold" can appear.

## For those who change the code

`npm test` checks the shape and volume of the parts, exported files, projects, plates, the list of cables, the page and the
copy for use without a network. Nothing has to be installed. After an intended change of the geometry:
`node test/baseline.mjs --write`.

After `npm ci`, `npm run test:scad` compares the parts with those of OpenSCAD (`npm run test:scad -- hook` only some), and
`npm run vendor` copies the libraries into `web/vendor` again.

```
web/
  index.html, css/app.css     the page
  js/main.js, about.js        start-up; First steps and new version
  js/parts.js, controls.js    the part registry and the panel made from it
  js/planner.js, plan.js      the Project side and its plan
  js/project.js, layout.js    the format of a project; from routes to parts
  js/printlist.js, plates.js  the print list and the plates
  js/cables.js                the rule for cables
  js/export.js, naming.js     3MF, STL, ZIP and file names
  js/i18n.js                  Italian and English texts
  geometry/                   the geometry (manifold-3d)
  sw.js, js/offline.js        the copy for use without a network
  vendor/, assets/            libraries and snap files
openscad/                     the same parts for MakerWorld and OpenSCAD
server.js                     the server for your computer
test/                         the checks
```

A new parameter goes into `web/geometry/`, `web/js/parts.js`, `web/js/i18n.js` and the OpenSCAD file.

## Licences

The app is under the licence [CC BY-NC-SA 4.0](LICENSE)
(Creative Commons Attribution - NonCommercial - ShareAlike; [the page of the licence](https://creativecommons.org/licenses/by-nc-sa/4.0/)).
In plain words: you can use it, print the parts and change it, not for commercial purposes. If you pass it on, credit the
authors, say if you changed it and keep the same licence. What counts is the text of the licence, not this summary.

The authors to credit:

- Lottavi for the app;
- David D for [Underware for openGrid](https://makerworld.com/en/models/1175037-underware-for-opengrid),
  where the shapes of the parts and, unchanged, the three snap files come from;
- Hands on Katie for [Underware – Ultimate Cable Management System (MB)](https://makerworld.com/en/models/545105-underware-ultimate-cable-management-system-mb)
  and David D for [openGrid - Wall/Desk mounting framework/ecosystem](https://makerworld.com/en/models/1179191-opengrid-wall-desk-mounting-framework-ecosystem),
  which that design comes from.

The libraries stay under their own licences: [three.js](https://threejs.org) (MIT) and
[manifold](https://github.com/elalish/manifold) (Apache 2.0). [`web/THIRD-PARTY.txt`](web/THIRD-PARTY.txt) says what is the
work of others and holds the licence texts or says where they are.
