# Novità / Changelog

🇮🇹 Italiano · 🇬🇧 [English below](#english)

## 3.0.0

### Pianifica una board intera
- Il nuovo lato **Progetto**: disegni i percorsi dei cavi sulla pianta della board, con il dito, il mouse o la tastiera, e
  l'app li divide in canali, curve, T, X e ponti. Ganci, supporti e altri pezzi si mettono a mano.
- Dice che cosa non va, e dove: pezzi sovrapposti, curve senza spazio, aperture che non combaciano.
- Mostra tutto l'insieme **in 3D**, montato sulla board. Ogni pezzo si può aprire e cambiare: uscite, celle aperte, spessori.
- Il progetto resta nel browser e si salva in un file, da riaprire quando vuoi.

### Stampa
- La lista di stampa mostra **i piatti**: scegli la stampante o scrivi le misure del piatto, e vedi dove va ogni pezzo,
  con copie e grammi. Quello che non ci sta è detto per nome.
- Scarichi tutto, un piatto o un pezzo solo. Più piatti arrivano in uno ZIP, con un 3MF per ogni piatto.
- Un progetto conta i **posti per gli snap** e ne apre i file.

### Pezzi e cavi
- **Riduzione**: un canale più largo da una parte e più stretto dall'altra. In un progetto unisce da sola percorsi di larghezza diversa.
- **Cavi**: elenchi i cavi da posare, in un pezzo o in un percorso intero, e l'app dice se ci stanno e quali misure bastano.
  È una regola pratica sullo spazio.
- Il gancio profondo una cella può aprirsi anche dall'altro lato.

### Usarla
- **Senza rete**: una pagina pubblicata è fatta per aprirsi anche senza rete, dopo una visita. Una versione nuova si annuncia e aspetta che tu prema Ricarica.
- **Primi passi**: come arrivare al primo piatto, i tasti, i gesti e dove resta il lavoro.
- Si usa tutta **da tastiera**, e la pagina è stata rivista per lo schermo di un telefono.
- La vista dall'alto mostra i pezzi dritti, non più in diagonale.
- Insieme all'app ci sono i testi delle licenze delle librerie che usa.
- La licenza dell'app ora è **CC BY-NC-SA 4.0** (la 2.x portava la MIT), e gli autori dei modelli di partenza sono citati: David D e Hands on Katie.

### Corretto rispetto alla 2.0
- I file scaricati contengono sempre il pezzo che si vede.
- Due schede aperte non si cancellano più a vicenda lista e preferiti.
- Se il browser non riesce a conservare quello che aggiungi alla lista o ai preferiti, l'app lo dice.
- Un link o una lista danneggiati non bloccano più la pagina.
- Un calcolo lento si può fermare, e le curve larghe si calcolano molto più in fretta.
- Senza grafica 3D la pagina funziona lo stesso: misure e file ci sono.
- L'indirizzo di un supporto conserva tutti i binari scelti.

### Se vieni dalla 2.x
- Link, preferiti e lista di stampa si aprono come prima.
- Alcuni file hanno un nome nuovo, con un breve codice in fondo: T, X e Y aperte, e i pezzi con impostazioni che il
  vecchio nome non diceva. Due pezzi diversi non hanno più lo stesso nome di file.
- Nel 3MF della lista le copie uguali sono un oggetto solo: un'impostazione data a quell'oggetto nello slicer dovrebbe valere per tutte.

### Limiti noti
- Su un angolo vivo (L) con uscite scelte, cambiare lo spessore delle pareti può spostare un'uscita su un'altra parete:
  controllala dopo il cambio. In un progetto non succede.
- Se la porta 5178 è occupata, l'app parte su un'altra, e lì non si vedono preferiti, lista e progetto. Libera la porta e riavviala.
- Un consiglio per un problema a volte non basta da solo, soprattutto con percorsi larghi che sfiorano una parete.
- Da tastiera la vista 3D di un pezzo ha tre posizioni fisse. Su un canale lungo le uscite nella pianta sono più strette di
  un dito: premi la parete in 3D. I tasti singoli (G, 1, 2, 3, R) non si possono spegnere.
- **Non ancora provato:** i file in uno slicer, qualunque stampa della 3.0, anche con cavi veri, una pagina a un vero
  indirizzo `https`, il file OpenSCAD in OpenSCAD desktop e su MakerWorld, un telefono vero, un lettore di schermo,
  browser diversi da Edge.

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

## 3.0.0 (English)

### Plan a whole board
- The new **Project** side: draw the routes of the cables on the plan of the board, by finger, mouse or keyboard, and the app
  divides them into channels, curves, T, X and bridges. Hooks, holders and other parts are placed by hand.
- It says what is wrong, and where: parts that overlap, turns without room, openings that do not match.
- It shows the whole **in 3D**, mounted on the board. Each part can be opened and changed: exits, open cells, thickness.
- The project stays in the browser and can be saved to a file, to open again whenever you like.

### Printing
- The print list shows **the plates**: choose the printer or type the size of the plate, and see where each part goes, with
  copies and grams. What does not fit is named.
- Download everything, one plate or one part. Several plates come in a ZIP, with one 3MF for each plate.
- A project counts the **places for snaps** and opens their files.

### Parts and cables
- **Reducer**: a channel that is wider at one end than at the other. In a project it joins routes of different width by itself.
- **Cables**: list the cables you want to lay, in one part or along a whole route, and the app says whether they fit and
  which sizes are enough. It is a rule of thumb about space.
- The hook one cell deep can also open to the other side.

### Using it
- **Without a network**: a hosted page is made to open without a network too, after one visit. A new version is announced and waits until you press Reload.
- **First steps**: how to get to the first plate, the keys, the gestures and where your work is kept.
- All of it can be used **by keyboard**, and the page was gone over for the screen of a phone.
- The view from the top shows the parts upright, no longer across a corner.
- The licence texts of the libraries it uses come with the app.
- The licence of the app is now **CC BY-NC-SA 4.0** (2.x carried MIT), and the authors of the original designs are named: David D and Hands on Katie.

### Put right since 2.0
- Downloaded files always hold the part you see.
- Two open tabs no longer erase each other's list and favourites.
- When the browser cannot keep what you add to the list or the favourites, the app says so.
- A damaged link or list no longer stops the page.
- A slow build can be stopped, and wide curves are built much faster.
- Without 3D graphics the page still works: sizes and files are there.
- The address of a holder keeps all the rails you chose.

### Coming from 2.x
- Links, favourites and the print list open as before.
- Some files have a new name, with a short code at the end: the open T, X and Y, and parts with settings that the old
  name left out. Two different parts no longer have the same file name.
- In the 3MF of the list equal copies are one object: a setting given to that object in the slicer should count for all of them.

### Known limits
- On a sharp corner (L) with chosen exits, another wall thickness can move an exit to another wall: check it after the change.
  It does not happen in a project.
- If port 5178 is taken, the app starts on another one, and there favourites, list and project are not seen. Free the port and start it again.
- The advice for a problem is sometimes not enough by itself, mostly with wide routes that graze a wall.
- By keyboard the 3D view of a part has three fixed positions. On a long channel the exits in the plan are narrower than a
  finger: press the wall in 3D. The single keys (G, 1, 2, 3, R) cannot be turned off.
- **Not tried yet:** the files in a slicer, any print of 3.0, with real cables too, a page at a real `https` address,
  the OpenSCAD file in OpenSCAD desktop and on MakerWorld, a real phone, a screen reader, browsers other than Edge.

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
