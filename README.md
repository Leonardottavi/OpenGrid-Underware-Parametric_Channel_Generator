# Underware Parametrico per openGrid

🇬🇧 [English version](README.en.md)

Generatore parametrico dei canali **Underware for openGrid** — dritti, curve/angoli (L),
raccordi a T e incroci a X: scegli larghezza, lunghezze, altezza e spessori, vedi l'anteprima 3D ed esporta **3MF** (pronto per Bambu Studio) o **STL**.

La geometria è ricostruita dai modelli originali in questa cartella e verificata:
con i parametri di default i pezzi generati coincidono con gli originali
(stesse dimensioni, volume entro lo 0,05%): canale 1x/2x/8x, terminale 1x/2x, aperto 2x/8x, curva 1L.
T e X hanno gli angoli interni vivi invece che raccordati (volume +0,4% / +0,7%).

## Parametri

| Parametro | Default | Note |
|---|---|---|
| Forma | Dritto | Dritto, Rampa, Curva (L), T, X |
| Rampa | 1× → 2× | tratto dritto che passa da un'altezza a un'altra: il lato con i ganci resta piano sulla griglia, il fondo si inclina. Esportata con il fondo sul piatto |
| Raggio curva | 1 cella | solo L · 0 = angolo vivo, 1 = come "1L", 2 = più ampio… |
| Bracci | 1 cella | L: due bracci · T: iniziale, destro, finale · X: + sinistro |
| Uscite laterali | nessuna | dritti e rampe: si scelgono giunzione per giunzione, cliccando sulla pianta nel pannello o direttamente sulle pareti nell'anteprima 3D (scorciatoie: nessuna / tutte / solo sx / solo dx) |
| Larghezza | 1 cella | in celle openGrid (28 mm). >1 cella: le pareti si agganciano agli snap esterni |
| Lunghezza | 2 celle | dritti e rampe: in celle, oppure mm liberi (ganci solo nelle celle complete) |
| Altezza pareti | 18,6 mm | in mm oppure come multiplo dell'altezza base 18,6 mm (0,5× … 4×). Ganci +3,4 mm sopra |
| Spessore pareti | 2 mm | la larghezza esterna resta fissa (deve combaciare con lo snap) |
| Spessore fondo | 2 mm | |
| Chiuso inizio/fine | no | solo dritti: estremità chiusa (= "end channel"), accorcia di 0,8 mm |
| Ganci | sì | uno per cella sui tratti dritti, come gli originali (niente ganci sulle curve) |

Gli **snap** che vanno nella griglia openGrid non cambiano: l'app li offre da scaricare così come sono.

## 1. App desktop (Windows)

Serve [Node.js](https://nodejs.org) (nessuna altra installazione, funziona offline).

Doppio clic su **`Avvia Underware.bat`**: si apre il browser su `http://localhost:5178`.
Oppure da terminale:

```powershell
node server.js
```

> Non aprire `web/index.html` con doppio clic: il motore geometrico (WebAssembly) richiede un server.

## 2. Pubblicarla online

La cartella **`web/`** è un sito statico completo (librerie incluse in `web/vendor`).
Caricala su qualsiasi hosting statico: GitHub Pages, Netlify, Cloudflare Pages, un NAS…
Il link "Copia link" salva i parametri nell'URL, quindi una configurazione si può condividere.

**Lingua:** l'app è in italiano e inglese (pulsanti IT / EN in alto). Al primo avvio usa la lingua
del browser; si può forzare con `?lang=en` o `?lang=it` nell'indirizzo.

## 3. MakerWorld (Bambu Lab) – Parametric Model Maker

Su MakerWorld i modelli parametrici usano OpenSCAD. Il file
**`openscad/underware_opengrid_channel.scad`** contiene la stessa geometria dell'app web
con i parametri nel Customizer:

1. MakerWorld → *Upload* → *Parametric Model Maker* (o "Customizable model").
2. Carica `underware_opengrid_channel.scad`.
3. I parametri compaiono come cursori/caselle; Bambu Studio riceve il modello generato.

Lo stesso file funziona in **OpenSCAD desktop** (Finestra → Customizer).

## Struttura

```
web/              sito statico (index.html, app.js, geometry.js, export.js, i18n.js, vendor/, assets/)
openscad/         versione OpenSCAD per MakerWorld / OpenSCAD desktop
server.js         server locale per la versione desktop
test/verify.mjs   confronto con i modelli originali (npm test)
```

## Verifica

```powershell
npm test
```

Confronta volume e ingombro dei pezzi generati con i 3MF originali.

## Non ancora parametrici

Diramazioni Y, curve a S e Z, uscite laterali su L/T/X, ponti e ganci sono disponibili
solo come file originali nelle rispettive cartelle.
Per una T o una curva verso sinistra, specchia il pezzo nello slicer.
