# Underware Parametrico per openGrid

🇬🇧 [English version](README.en.md)

Generatore parametrico di tutti i pezzi **Underware for openGrid** — canali dritti, rampe, curve/angoli (L),
raccordi a T e X, spostamenti S/Z, raccordi a Y, pezzi aperti (T/X/Y/L aperti), incrocio X estremo (hub),
ponti, ganci per cavi, supporti per alimentatori e avvolgicavo: scegli le misure, vedi l'anteprima 3D ed esporta **3MF** (pronto per Bambu Studio) o **STL**.

La geometria è ricostruita dai modelli originali in questa cartella e verificata (`npm test`):
con i parametri dei preset i pezzi generati hanno le stesse dimensioni degli originali e un volume
molto vicino:

| Pezzi | Differenza di volume |
|---|---|
| canale 1x/2x/8x, terminale 1x/2x, aperto 2x/8x, curva 1L, S, Z, Y a 2 rami, ponte 2x e aperto | entro ±0,25% |
| T/X/L aperte, ganci (singoli e doppi) | entro +0,5% |
| T, X | +0,4% / +0,7% (angoli interni vivi invece che raccordati) |
| Y aperta | −0,6% |
| Y a 1 ramo (curva e dritta) | +1,0% (raccordo interno vivo) |
| incrocio X estremo (hub) | +1,8% (montanti negli angoli semplificati) |

I ponti 1x e "mezzo aperto" originali non sono allineati alla griglia (85,2 e 42,6 mm):
quelli generati sono lunghi esattamente un numero di celle (84 e 42 mm).

## Parametri

| Parametro | Default | Note |
|---|---|---|
| Forma | Dritto | Dritto, Rampa, Curva (L), T, X, S/Z, Y, Hub, Ponte, Gancio, Supporto, Avvolgicavo |
| Rampa | 1× → 2× | tratto dritto che passa da un'altezza a un'altra: il lato con i ganci resta piano sulla griglia, il fondo si inclina. Esportata con il fondo sul piatto |
| Raggio curva | 1 cella | solo L · 0 = angolo vivo, 1 = come "1L", 2 = più ampio… |
| Bracci | 1 cella | L: due bracci · T: iniziale, destro, finale · X: + sinistro · S/Y: iniziale e finale |
| Spostamento S/Z/Y | 1 cella | di quante celle si sposta il canale di lato, e in quante celle (lunghezza del tratto obliquo). Tracciato curvo (S, Y curva) o diagonale (Z, Y dritta); S/Z verso sinistra o destra |
| Rami Y | sinistro | sinistro, destro o entrambi; con entrambi si sceglie se il canale principale prosegue dritto |
| Aperture a cella intera | nessuna | dritti in celle: si apre del tutto il lato di una o più celle (T aperta = cella centrale da un lato, X aperta = da entrambi, Y aperta = ultima cella su due lati e fine chiusa) |
| Angolo aperto | nessuno | dritti in celle: l'ultima cella diventa un angolo aperto a sinistra o destra (L aperta) |
| Ponte | 1 canale | passa sotto 1–4 canali affiancati; altezza del canale scavalcato; "solo metà" per il ponte aperto |
| Gancio | singolo 1W | singolo o doppio, larghezza in celle, celle agganciate allo snap, scanalature per lato, apertura per i cavi, altezza interna, spessore, profondità |
| Supporto | 90 × 40 mm | manicotto per alimentatori e scatole (es. Flexispot): larghezza e spessore dell'oggetto, gioco, spessore pareti, profondità in celle, numero di snap, finestra nel fondo, battuta di fine corsa. Per oggetti lunghi si stampano più supporti in fila |
| Avvolgicavo | 3 celle | piastra sugli snap con due bracci attorno a cui avvolgere i cavi troppo lunghi. Ingombro a celle intere (28 mm) per montare altro accanto: larghezza, lunghezza e spessore dei bracci, spazio per il cavo, dentino di ritenuta, profondità, agganci a scelta. Mostra la capacità stimata in metri |
| Uscite laterali | nessuna | dritti e rampe: si scelgono giunzione per giunzione, cliccando sulla pianta nel pannello o direttamente sulle pareti nell'anteprima 3D (scorciatoie: nessuna / tutte / solo sx / solo dx) |
| Larghezza | 1 cella | in celle openGrid (28 mm). >1 cella: le pareti si agganciano agli snap esterni |
| Lunghezza | 2 celle | dritti e rampe: in celle, oppure mm liberi (ganci solo nelle celle complete) |
| Altezza pareti | 18,6 mm | in mm oppure come multiplo dell'altezza base 18,6 mm (0,5× … 4×). Ganci +3,4 mm sopra |
| Spessore pareti | 2 mm | la larghezza esterna resta fissa (deve combaciare con lo snap) |
| Spessore fondo | 2 mm | |
| Chiuso inizio/fine | no | solo dritti: estremità chiusa (= "end channel"), accorcia di 0,8 mm |
| Ganci di aggancio | sì | uno per cella sui tratti dritti, come gli originali (niente ganci sulle curve né sui tratti obliqui) |

Gli **snap** (base, grip e compatibilità) restano file fissi da scaricare: sono l'interfaccia con openGrid
e con i pezzi Underware, quindi non devono cambiare con i parametri. L'app li offre così come sono.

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

Lo stesso file funziona in **OpenSCAD desktop** (Finestra → Customizer) e contiene tutte le forme
dell'app. Con le versioni recenti di OpenSCAD conviene il motore **Manifold**
(Modifica → Preferenze → Avanzate → Backend): il rendering è molte volte più rapido.
Con il vecchio motore CGAL può comparire l'avviso "may not be a valid 2-manifold": il pezzo esportato è comunque valido.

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

## Note

Per una T o una curva verso sinistra, specchia il pezzo nello slicer.
Le uscite per singola giunzione si scelgono solo su dritti e rampe; sugli altri pezzi
si usano le aperture a cella intera o i raccordi.
