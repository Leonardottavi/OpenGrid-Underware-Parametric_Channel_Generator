# Novità / Changelog

🇮🇹 Italiano · 🇬🇧 [English below](#english)

## 2.0.0

### Nuovi pezzi
- **Supporto** (manicotto per alimentatori e scatole, preset FlexiSpot 90 × 40 mm): larghezza in mm dell'oggetto o in
  celle intere, lunghezza in celle (fino a 9) o in mm (fino a 256 mm),
  agganci scelti posizione per posizione sempre sulla griglia di 28 mm, battuta di fine corsa configurabile
  (lato, dal fondo o dalla piastra, altezza, spessore) raccordata al profilo.
- **Fondo aperto** del supporto: l'apertura arriva fino al bordo superiore di stampa, quindi niente ponti e
  niente supporti di stampa. Larghezza e lunghezza dell'apertura si regolano con due cursori (larghezza
  automatica: 10 mm di fondo per lato, minimo 3 mm; lunghezza misurata dal bordo aperto, di base la massima).
- **Avvolgicavo**: ingombro a celle intere (2–8 × 28 mm) per montare altro accanto, due bracci con
  dentino di ritenuta, stima della capacità in metri.

- **Aperture a cella intera anche sulle curve** (L, anche ad angolo vivo): ogni cella dei due bracci ha un
  tratto di parete sul lato esterno e uno su quello interno che si toglie con un clic, sulla pianta della
  curva nel pannello o direttamente sulla parete nell'anteprima 3D. Lo stesso su T, X, S/Z e Y: ogni cella
  di parete intera si apre del tutto, clip compresa (`opens_cells` in OpenSCAD).

- **T e X con bracci di larghezza diversa**, impostati su una pianta X/Y con l'origine al centro dell'incrocio
  (lunghezza e larghezza per ogni braccio, Y−, X+, Y+, X−, ogni lunghezza anche a 0, e posizione dei bracci più stretti, sempre sulla griglia); l'incrocio al centro si
  allarga quanto i bracci più larghi e si chiude con una parete dove un braccio è più stretto.

- **Uscite laterali su tutte le forme a canale**: curve, angoli vivi, T, X, S/Z e Y hanno la pianta del pezzo
  intero con tutte le giunzioni della griglia dove la parete c'è; un clic (lì o sulla parete in 3D) apre la
  stessa finestra per i cavi dei canali dritti.
- **Assi X / Y / Z su tutti i pezzi**: ogni misura ha un'etichetta colorata con il suo asse (X rossa = larghezza,
  Y verde = lunghezza lungo il percorso o la griglia, Z blu = altezza dalla griglia), come il pezzo montato;
  anche l'ingombro è indicato come X × Y × Z.

### Agganci allo snap
- Scanalature di **lunghezza standard** sui ganci, qualunque sia la profondità.
- **Binari degli agganci** per supporto e avvolgicavo, come le uscite dei canali: la piastra vista dal
  pannello con tutti gli snap della griglia openGrid (colonne × file). Clicchi uno snap, lì o direttamente
  sulla piastra nell'anteprima 3D, e il **binario** di quella colonna arriva dal bordo aperto fino a lui;
  cliccando l'ultimo snap del binario lo accorci o lo togli. Ogni colonna ha la sua lunghezza, così anche i
  pezzi lunghi sono tenuti da più file. Scorciatoie Fila sul bordo / Estremi / Tutti.
- **Posizione degli agganci** del gancio lungo la profondità: in basso, al centro, in alto o in mm.
- Le posizioni restano sulla griglia openGrid anche quando si usano meno agganci.

### Nuova app web
- Interfaccia rifatta: **galleria** per categorie con anteprime 3D reali, pannello a gruppi generato dal
  registro dei pezzi, cursori con campo numerico e unità, ↺ per tornare al valore predefinito.
- Viste **Stampa** e **Montato** (sotto il piano openGrid), quote, viste rapide, immagine PNG.
- **Annulla / Ripeti**, **preferiti**, **lista di stampa** con quantità scaricata come un unico 3MF
  già disposto sul piatto.
- Barra di download sempre visibile con ingombro, volume e peso stimato.
- Calcolo in un Web Worker, tema chiaro/scuro rivisto, impaginazione per smartphone.
- Versione mostrata nell'app e scritta nei 3MF esportati.

### Sotto il cofano
- Geometria divisa in moduli (`web/geometry/`), registro dei pezzi (`web/js/parts.js`).
- Test: baseline di 97 configurazioni, controllo dello schema (testi IT/EN, limiti, preset, versione),
  parità con OpenSCAD (`npm run test:scad`, 60 casi).
- File OpenSCAD per MakerWorld allineato a tutte le novità, scritto solo in inglese.

## 1.0.0

Prima versione: canali dritti, rampe, curve/angoli, T, X, S/Z, Y, pezzi aperti, hub, ponti e ganci,
export 3MF/STL, link condivisibili, italiano/inglese, versione OpenSCAD per MakerWorld.

---

<a id="english"></a>

## 2.0.0 (English)

### New parts
- **Holder** (sleeve for power supplies and boxes, FlexiSpot 90 × 40 mm preset): width from the object in mm or in
  whole cells, length in cells (up to 9) or mm (up to 256 mm),
  snap slots chosen position by position, always on the 28 mm grid, configurable end stop
  (side, from the floor or the plate, height, thickness) blended into the profile.
- **Open floor** on the holder: the opening runs up to the top edge as printed, so nothing to bridge
  and no print supports. Opening width and length have their own sliders (width automatic: 10 mm of
  floor on each side, at least 3 mm; length measured from the open edge, longest by default).
- **Cable winder**: whole-cell footprint (2–8 × 28 mm) so other parts fit next to it, two arms with a
  retaining tip, capacity estimate in metres.

- **Whole-cell openings on curves too** (L, sharp corners included): every cell of both arms has a wall
  stretch on the outer and on the inner side that one click removes, on the plan of the curve in the panel
  or right on the wall in the 3D view. The same on T, X, S/Z and Y: any whole wall cell opens completely,
  clip included (`opens_cells` in OpenSCAD).

- **T and X with arms of different widths**, set on an X/Y plan with the origin at the centre of the junction
  (length and width for every arm, Y−, X+, Y+, X−, every length down to 0, and position of narrower arms, always on the grid); the junction in the middle grows
  as wide as the widest arms and is closed by a wall where an arm is narrower.

- **Side exits on every channel shape**: curves, sharp corners, T, X, S/Z and Y show the plan of the whole piece
  with every grid joint where there is a wall; one click (there or on the wall in 3D) opens the same cable window
  as on the straight channels.
- **X / Y / Z axes on every part**: each size has a coloured tag with its axis (red X = width, green Y = length
  along the run or the grid, blue Z = height off the grid), as the part is mounted; the size is shown as X × Y × Z too.

### Snap slots
- **Standard-length** slots on hooks, whatever the depth.
- **Snap rails** for holders and winders, like the channel side exits: the plate seen from the board with
  every snap of the openGrid grid (columns × rows). Click a snap, there or right on the plate in the 3D
  view, and the **rail** of its column runs from the open edge down to it; clicking the last snap of a rail
  shortens or removes it. Each column has its own length, so long parts hang on several rows.
  Edge row / Ends / All shortcuts.
- **Slot position** of the hook along the depth: bottom, centre, top or mm.
- Positions stay on the openGrid grid even with fewer slots.

### New web app
- Redesigned interface: **gallery** by category with real 3D pictures, grouped panel generated from the
  part registry, sliders with number field and unit, ↺ to restore the default.
- **Print** and **Mounted** views (under the openGrid board), dimensions, quick views, PNG picture.
- **Undo / Redo**, **favourites**, **print list** with quantities downloaded as one 3MF already laid
  out on the bed.
- Download bar always visible with size, volume and estimated weight.
- Geometry computed in a Web Worker, refined light/dark theme, phone layout.
- Version shown in the app and written into exported 3MF files.

### Under the hood
- Geometry split into modules (`web/geometry/`), part registry (`web/js/parts.js`).
- Tests: 97-configuration baseline, schema check (IT/EN texts, limits, presets, version),
  OpenSCAD parity (`npm run test:scad`, 60 cases).
- OpenSCAD file for MakerWorld updated with every change, written in English only.

## 1.0.0

First release: straight channels, ramps, curves/corners, T, X, S/Z, Y, open pieces, hub, bridges and hooks,
3MF/STL export, shareable links, Italian/English, OpenSCAD version for MakerWorld.
