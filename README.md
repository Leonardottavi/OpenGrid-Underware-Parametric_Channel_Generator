# Underware Parametrico per openGrid

🇬🇧 [English version](README.en.md) · [Novità della versione 2.0](CHANGELOG.md)

Generatore parametrico di tutti i pezzi **Underware for openGrid** — canali dritti, rampe, riduzioni di larghezza, curve/angoli (L),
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
| Forma | Dritto | Dritto, Rampa, Riduzione, Curva (L), T, X, S/Z, Y, Hub, Ponte, Gancio, Supporto, Avvolgicavo |
| Rampa | 1× → 2× | tratto dritto che passa da un'altezza a un'altra: il lato con i ganci resta piano sulla griglia, il fondo si inclina. Esportata con il fondo sul piatto |
| Riduzione | da 2 a 1 cella | canale dritto con un'estremità più stretta dell'altra: lato largo (2–6 celle), lato stretto (1–5), posto del lato stretto (a sinistra, a destra o in mezzo) e lunghezza (1–8 celle, almeno 2 se si spostano tutte e due le pareti). L'obliquo occupa l'ultima cella e solo le pareti dritte hanno i ganci. Niente estremità chiuse, uscite o celle aperte: si fanno sul canale accanto. Girata di mezzo giro va dallo stretto al largo (OpenSCAD: `width_units`, `narrow_units`, `narrow_place`, `length_units`) |
| Raggio curva | 1 cella | solo L · 0 = angolo vivo, 1 = come "1L", 2 = più ampio… |
| Bracci | 1 cella | L: due bracci · T: iniziale, destro, finale · X: + sinistro · S/Y: iniziale e finale |
| Spostamento S/Z/Y | 1 cella | di quante celle si sposta il canale di lato, e in quante celle (lunghezza del tratto obliquo). Tracciato curvo (S, Y curva) o diagonale (Z, Y dritta); S/Z verso sinistra o destra |
| Rami Y | sinistro | sinistro, destro o entrambi; con entrambi si sceglie se il canale principale prosegue dritto |
| Aperture a cella intera | nessuna | dritti in celle: si apre del tutto il lato di una o più celle (T aperta = cella centrale da un lato, X aperta = da entrambi, Y aperta = ultima cella su due lati e fine chiusa). Curve (L): ogni cella dei due bracci, sul lato esterno o interno. T, X, S/Z e Y: ogni cella di parete intera del pezzo, clip compresa, sulla pianta o cliccando la parete in 3D (OpenSCAD: `opens_cells`, una cifra per cella nell'ordine della web app) |
| Angolo aperto | nessuno | dritti in celle: l'ultima cella diventa un angolo aperto a sinistra o destra (L aperta) |
| Ponte | 1 canale | passa sotto 1–4 canali affiancati; altezza del canale scavalcato; "solo metà" per il ponte aperto |
| Gancio | singolo 1W | singolo o doppio, larghezza in celle, celle agganciate allo snap, scanalature per lato, apertura per i cavi, altezza interna, spessore, profondità |
| Supporto | 90 × 40 mm | manicotto per alimentatori e scatole (es. Flexispot): larghezza in mm dell'oggetto o in celle intere, lunghezza in celle (fino a 9) o in mm (fino a 256), spessore dell'oggetto, gioco, spessore pareti, agganci scelti sulla piastra, fondo aperto fino al bordo superiore (si stampa senza supporti), battuta di fine corsa. Per oggetti lunghi si stampano più supporti in fila |
| Avvolgicavo | 3 celle | piastra sugli snap con due bracci attorno a cui avvolgere i cavi troppo lunghi. Ingombro a celle intere (28 mm) per montare altro accanto: larghezza, lunghezza e spessore dei bracci, spazio per il cavo, dentino di ritenuta, profondità, agganci a scelta. Mostra la capacità stimata in metri |
| Binari agganci | fila sul bordo | supporto e avvolgicavo: clicchi gli snap della griglia nel pannello o sulla piastra in 3D; il binario di ogni colonna va dal bordo aperto fino allo snap scelto (in OpenSCAD una cifra per colonna, es. `holder_slots="303"`) |
| Posizione agganci snap | in alto | solo ganci. Profondi una cella: in basso o in alto; in basso, e girato di mezzo giro, il gancio si apre dall'altro lato. Più profondi: in basso, al centro, in alto o in mm dal basso. Lo snap entra dall'estremità più vicina: in basso e in alto la scanalatura ha la lunghezza standard, nelle posizioni intermedie è più lunga |
| Uscite laterali | nessuna | dritti e rampe: si scelgono giunzione per giunzione, cliccando sulla pianta nel pannello o direttamente sulle pareti nell'anteprima 3D (scorciatoie: nessuna / tutte / solo sx / solo dx). Curve, T, X, S e Y: su ogni giunzione della griglia dove la parete c'è davvero, dalla pianta del pezzo intero o dall'anteprima 3D (OpenSCAD: `exits_joints`, una cifra per giunzione nell'ordine della web app) |
| Larghezza | 1 cella | in celle openGrid (28 mm). >1 cella: le pareti si agganciano agli snap esterni |
| Bracci di T e X | 1 cella | pianta X/Y con l'origine 0 al centro dell'incrocio: per ogni braccio (Y− ingresso, X+, Y+, X−) lunghezza (0 = il braccio finisce sull'incrocio, lasciando solo l'apertura) e larghezza in celle. Nel file OpenSCAD `arm_a`/`width_units` (Y−), `arm_b`/`width_right` (X+), `arm_c`/`width_end` (Y+), `arm_d`/`width_left` (X−), 0 = larghezza di Y−; l'incrocio al centro è largo quanto i bracci più larghi e si chiude dove un braccio è più stretto. Un braccio più stretto dell'incrocio resta sempre sulla griglia e si sposta a sinistra/destra (o in giù/su) con le frecce di posizione; nel file OpenSCAD `shift_a`…`shift_d`, in mezze celle dal centro |
| Lunghezza | 2 celle | dritti e rampe: in celle, oppure mm liberi (ganci solo nelle celle complete) |
| Altezza pareti | 18,6 mm | in mm oppure come multiplo dell'altezza base 18,6 mm (0,5× … 4×). Ganci +3,4 mm sopra |
| Spessore pareti | 2 mm | la larghezza esterna resta fissa (deve combaciare con lo snap) |
| Spessore fondo | 2 mm | |
| Chiuso inizio/fine | no | solo dritti: estremità chiusa (= "end channel"), accorcia di 0,8 mm |
| Ganci di aggancio | sì | uno per cella sui tratti dritti, come gli originali (niente ganci sulle curve né sui tratti obliqui) |

Gli **snap** (base, grip e compatibilità) restano file fissi da scaricare: sono l'interfaccia con openGrid
e con i pezzi Underware, quindi non devono cambiare con i parametri. L'app li offre così come sono.

## L'app

- **Galleria** (pulsante al centro della barra, oppure tasto `G`): tutti i pezzi per categoria —
  Canali, Curve e raccordi, Pezzi aperti, Ponti, Accessori — con anteprime 3D reali, più i tuoi
  **preferiti** (☆ salva la configurazione attuale nel browser) e i file degli snap openGrid.
- **Pannello** a gruppi richiudibili, generato dalla descrizione dei pezzi: cursori con campo numerico
  e unità, pulsante ↺ per tornare al valore predefinito, note dove servono.
- **Anteprima 3D** con due viste: *Stampa* (orientato come nel file esportato, sulla griglia del piatto)
  e *Montato* (com'è appeso sotto il piano openGrid, mostrato in trasparenza). Quote dell'ingombro,
  griglia, viste 3D/fronte/alto (tasti `1` `2` `3`), immagine PNG.
- **Annulla / Ripeti** (`Ctrl+Z` / `Ctrl+Y`).
- Barra in basso sempre visibile: ingombro, misure utili, volume e peso PLA stimato, **3MF**, **STL**,
  aggiunta alla lista e link da condividere.
- **Lista di stampa**: raccogli più pezzi (con quantità), scegli la stampante o la misura del piatto e scaricali già disposti:
  **un solo 3MF**, o uno ZIP con un 3MF per ogni piatto.
- **Cavi**: elenca i cavi da posare e l'app dice se ci stanno e quali larghezza e altezza bastano, per un pezzo o per un intero percorso di un progetto (una regola pratica sullo spazio, non su carico elettrico o calore).
- La geometria è calcolata in un Web Worker: l'interfaccia resta fluida anche con i pezzi pesanti.
- Tema chiaro/scuro, italiano/inglese, impaginazione per smartphone.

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
con i parametri nel Customizer (file interamente in inglese):

1. MakerWorld → *Upload* → *Parametric Model Maker* (o "Customizable model").
2. Carica `underware_opengrid_channel.scad`.
3. I parametri compaiono come cursori/caselle; Bambu Studio riceve il modello generato.

Lo stesso file funziona in **OpenSCAD desktop** (Finestra → Customizer) e contiene tutte le forme
dell'app. Con le versioni recenti di OpenSCAD conviene il motore **Manifold**
(Modifica → Preferenze → Avanzate → Backend): il rendering è molte volte più rapido.
Con il vecchio motore CGAL può comparire l'avviso "may not be a valid 2-manifold": il pezzo esportato è comunque valido.

## Struttura

```
web/
  index.html, css/app.css      interfaccia
  js/main.js                   avvio e collegamenti tra le parti
  js/parts.js                  registro dei pezzi: categorie, controlli, statistiche, preset
  js/controls.js, exits.js     pannello generato dal registro, editor delle uscite
  js/viewer.js, thumbs.js      anteprima 3D e miniature della galleria
  js/gallery.js, printlist.js  galleria/preferiti e lista di stampa
  js/state.js                  parametri, annulla/ripeti, link, preferiti e lista (localStorage)
  js/worker.js, builder.js     calcolo della geometria in un Web Worker
  js/export.js, naming.js      3MF (anche a più oggetti) e STL, nomi dei file
  js/i18n.js                   testi IT/EN
  geometry/                    geometria (manifold-3d): params, kit, channels, accessories
  vendor/, assets/             librerie e file degli snap
openscad/                      versione OpenSCAD per MakerWorld / OpenSCAD desktop
server.js                      server locale per la versione desktop
test/                          verifiche (npm test, npm run test:scad)
```

Per aggiungere un parametro: geometria (`web/geometry/`), controllo in `web/js/parts.js`, testi in
`web/js/i18n.js` e lo stesso parametro nel file OpenSCAD. `npm test` controlla che testi e limiti siano coerenti.

## Verifica

```powershell
npm test
```

- confronta volume e ingombro dei pezzi generati con i 3MF originali e controlla le regole dei pezzi;
- confronta le configurazioni di riferimento con i valori salvati in `test/baseline.json` (eventuali cambi di geometria
  non voluti); dopo una modifica voluta si aggiorna con `node test/baseline.mjs --write`;
- controlla il registro dei pezzi: ogni testo esiste in italiano e inglese, limiti e preset sono coerenti.

```powershell
npm run test:scad
```

Genera con OpenSCAD (WebAssembly) le stesse configurazioni e confronta i volumi con l'app web.
È lento (qualche minuto): si può limitare con un filtro, es. `npm run test:scad -- hook`.

## Note

Ogni pezzo si può fare verso sinistra e verso destra direttamente nell'app:

| Cosa serve | Come si ottiene |
|---|---|
| T con il ramo a sinistra | gira di mezzo giro la T stampata. Se i bracci in linea (Y− e Y+) hanno lunghezza, larghezza o posizione diverse, scambiali |
| Curva o angolo a sinistra | gira il pezzo stampato di un quarto di giro. Se "Primo braccio" e "Secondo braccio" sono diversi, scambiali |
| S/Z, Y a un ramo, angolo aperto | scegli sinistra o destra nel pannello: "Direzione", "Rami", "Ultima cella ad angolo aperto (L)" |
| X con i bracci laterali diversi | scambia il braccio X+ con il braccio X− |
| Uscite e celle aperte da un lato solo | premi sulla pianta quelle dell'altra parete |
| Angolo largo con un braccio dritto da un lato solo | metti a 0 l'altro braccio. Se così l'angolo resta senza uscita, usa un canale dritto "Chiuso alla fine" e aprine le ultime celle, tante quante è largo |
| Gancio profondo una cella, aperto dall'altro lato | "Posizione agganci snap" in basso, poi gira di mezzo giro il gancio stampato |

Le uscite per singola giunzione si scelgono su tutti i canali, a ogni giunzione della griglia dove la parete c'è;
per un passaggio più largo si usano le aperture a cella intera o i raccordi.
