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

### Agganci allo snap
- Scanalature di **lunghezza standard** su ganci, supporti e avvolgicavo, qualunque sia la profondità.
- **Griglia degli agganci** per supporto e avvolgicavo, come le uscite dei canali: la piastra vista dal
  pannello con una sede per ogni snap della griglia openGrid (colonne × file, una fila per cella); clicchi
  le sedi lì o direttamente sulla piastra nell'anteprima 3D, con scorciatoie Fila sul bordo / Angoli /
  Tutti / Alternati. La fila sul bordo aperto è la scanalatura normale; le altre hanno un **foro
  d'ingresso**: lo snap entra dritto e il pezzo scorre di 14 mm fino alla battuta, così anche i pezzi lunghi
  sono tenuti da più file senza scanalature lunghe.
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

### Snap slots
- **Standard-length** slots on hooks, holders and winders, whatever the depth.
- **Snap grid** for holders and winders, like the channel side exits: the plate seen from the board
  with a seat for every snap of the openGrid grid (columns × rows, one row per cell); click seats there or
  right on the plate in the 3D view, with Edge row / Corners / All / Alternate shortcuts. The row at the
  open edge is the usual slot; the others get an **entry pocket**: the snap goes straight in and the part
  slides 14 mm onto the stops, so long parts hang on several rows without long slots.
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
