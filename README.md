# Underware Parametrico per openGrid

🇬🇧 [English version](README.en.md) · [Novità della versione 3.0](CHANGELOG.md)

Disegni su una board openGrid dove passano i cavi, e l'app prepara i canali da stampare, già disposti sui piatti.
Oppure scegli un pezzo solo, ne regoli le misure e lo scarichi in **3MF** o **STL**.

![Un progetto: la pianta della board con i percorsi, i pezzi e i problemi](docs/project-it.png)

## Dal niente al piatto

**Una board intera**

1. Premi **Progetto** in alto, poi **Nuovo progetto**. Scrivi quante colonne e righe ha la tua board e premi **Crea**.
2. Con **Disegna** scelto, trascina sulle celle, da dove parte un cavo a dove arriva. Fai così per ogni percorso. Se **Problemi** mostra un numero, premilo: dice che cosa non va.
3. Premi **Manda alla lista di stampa**, poi **Apri la lista di stampa**.
4. Con **Cambia** scegli la tua stampante. Se un pezzo non ci sta, la lista dice perché, e per un canale
   dritto troppo lungo anche che cosa cambiare. Premi **Scarica tutto** e apri il file nel tuo slicer, il programma che
   prepara la stampa. Con più piatti è uno ZIP: estrailo, contiene un file per ogni piatto.

**Un pezzo solo**

1. Premi **Pezzo** in alto, poi il pulsante con il nome del pezzo, e scegli un modello.
2. Regola le misure: il pezzo in 3D cambia subito.
3. Premi **Scarica 3MF** e apri il file nello slicer.

Vuoi sapere se i cavi ci stanno? In un pezzo elencali sotto **Cavi**; in un progetto scegli il percorso e premi
**Scegli in base ai cavi**. L'app dice se c'è spazio e quali misure bastano.

Servono anche una board openGrid, che l'app non prepara, e gli snap openGrid, che si stampano dai loro file: sono nella
galleria dell'app. In un progetto, l'elenco **Pezzi** dice quanti posti ci sono. Quanti snap bastano non è stato provato:
prova prima con un canale.

Nell'app, il pulsante **Primi passi** (**?**) ripete questi passi ed elenca tasti e gesti.

## Avviarla sul computer

Serve [Node.js](https://nodejs.org), nient'altro.

- **Windows:** doppio clic su **`Avvia Underware.bat`**. Si apre il browser su `http://localhost:5178`.
- **Da terminale**, nella cartella del progetto: `node server.js`

Lascia aperta la finestra del server mentre usi l'app. Non aprire `web/index.html` con un doppio clic: così non parte.

Provata con Windows 10, Node 26.14 ed Edge 159. Non ancora provata con altri browser, versioni di Node più vecchie,
un telefono vero o un lettore di schermo.

Della 3.0 niente è ancora stato aperto in uno slicer o stampato, e la pagina non è stata provata a un vero indirizzo
`https`. Il file OpenSCAD è stato controllato solo con il programma dei test (`npm run test:scad`), non in OpenSCAD
desktop né su MakerWorld.

## Senza rete

- **Sul computer** l'app non usa internet: si apre finché il suo server è avviato.
- **Da una pagina pubblicata** è fatta per aprirsi anche senza rete, dopo una visita completa. "Primi passi" dice quando è pronta.
  Quando c'è una versione nuova, l'app lo dice e passa a quella solo se premi **Ricarica**, o dopo che hai chiuso tutte
  le sue schede.

## Dove resta il lavoro

Progetto, preferiti e lista di stampa restano nel tuo browser, su quel dispositivo. L'app non li manda da nessuna parte.
Valgono per l'indirizzo della pagina: a un altro indirizzo, o se il server dice che la porta 5178 è occupata e parte su
un'altra, non li vedi.
Il browser può cancellarli, per esempio quando svuoti i suoi dati: la copia sicura di un progetto è un file, con **Salva su file**.
Se non riesce a conservare il progetto, o un'aggiunta alla lista o ai preferiti, l'app lo dice.
Un pezzo si condivide con **Copia link**: le misure sono nell'indirizzo.

Su un computer usato da più persone, la pagina pubblicata lascia nel browser anche una copia dell'app.
Se cancelli i dati del sito vanno via la copia, il progetto, i preferiti e la lista.

## Che cosa non fa

- Un progetto è una sola board piana, con percorsi ad angolo retto. Curve S, raccordi Y e rampe si mettono a mano.
- Gli snap non sono nella lista di stampa: l'app conta i posti e dà i file.
- Il consiglio sulla larghezza per i cavi è una regola pratica sullo spazio, non su carico elettrico o calore.
- L'anteprima e i grammi sono una stima: fa fede lo slicer.

## Metterla online

La cartella **`web/`** è un sito completo, senza niente da compilare. Chi la pubblica deve sapere questo:

| Serve | Altrimenti |
|---|---|
| un indirizzo `https` | l'app funziona, ma non si apre senza rete |
| tutti i file di `web/`, presi da un'esportazione del commit (`git archive`) e non dalla cartella di lavoro, consegnati come sono: l'host non deve accorciarli, convertirli o aggiungere niente | nessuna copia senza rete, o nessuna versione nuova |
| i file di una sola versione, insieme; se si caricano uno alla volta, `sw.js` per ultimo | la versione nuova arriva più tardi |
| la pagina all'indirizzo della cartella, senza reindirizzamenti; `sw.js` servito come JavaScript e non tenuto in memoria dall'host più a lungo degli altri file | nessuna copia, o versioni nuove in ritardo |
| un indirizzo che resta, e `sw.js` sempre lì: non va mai cancellato o spostato | chi ha già aperto la pagina tiene per sempre la versione vecchia |
| **un indirizzo tutto suo**, o dove ogni altra pagina è tua | le altre pagine possono leggere e cambiare preferiti, lista e progetto, e perfino prendere il posto dell'app |
| prima di lasciare l'indirizzo: il file che scrive `npm run offline -- --withdraw`, online per mesi | chi avrà poi l'indirizzo raggiunge i vecchi browser |

Dopo ogni modifica in `web/` va eseguito `npm run offline`, che rinnova l'elenco dei file; `npm test` avvisa se manca.
La lingua è quella del browser; la cambiano i pulsanti **IT** e **EN** in alto, o `?lang=it` e `?lang=en` nell'indirizzo.

## I pezzi

Canali dritti, rampe, riduzioni di larghezza, curve e angoli (L), T, X, spostamenti S/Z, raccordi a Y, pezzi aperti,
incrocio X estremo (hub), ponti, ganci per cavi, supporti per alimentatori e avvolgicavo.

La geometria è stata ricostruita dai modelli di
[Underware for openGrid](https://makerworld.com/en/models/1175037-underware-for-opengrid) di David D, che è un remix di
[Underware – Ultimate Cable Management System (MB)](https://makerworld.com/en/models/545105-underware-ultimate-cable-management-system-mb)
di Hands on Katie e di
[openGrid - Wall/Desk mounting framework/ecosystem](https://makerworld.com/en/models/1179191-opengrid-wall-desk-mounting-framework-ecosystem),
dello stesso David D. Quei modelli non sono in questa raccolta, tranne i tre file degli snap, invariati. I valori misurati
allora sono nei controlli (`npm test`): con i parametri dei preset i pezzi hanno le stesse dimensioni degli originali e un
volume molto vicino:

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

### Parametri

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
| Chiuso inizio/fine | no | dritti e rampe: estremità chiusa (= "end channel"), accorcia di 0,8 mm; con la lunghezza in mm accorcia solo l'inizio chiuso |
| Ganci di aggancio | sì | uno per cella sui tratti dritti, come gli originali (niente ganci sulle curve né sui tratti obliqui) |

Gli **snap** (base, grip e compatibilità) restano file fissi da scaricare: sono l'interfaccia con openGrid
e con i pezzi Underware, quindi non devono cambiare con i parametri. L'app li offre così come sono.

### A sinistra e a destra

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

Le uscite per singola giunzione si scelgono su tutti i canali tranne la riduzione, l'hub e il ponte, a ogni
giunzione della griglia dove la parete c'è; per un passaggio più largo si usano le aperture a cella intera o i raccordi.

## MakerWorld e OpenSCAD

Su MakerWorld i modelli parametrici usano OpenSCAD. Il file
**`openscad/underware_opengrid_channel.scad`** è fatto per questo e contiene la stessa geometria dell'app web
con i parametri nel Customizer (file interamente in inglese):

1. MakerWorld → *Upload* → *Parametric Model Maker* (o "Customizable model").
2. Carica `underware_opengrid_channel.scad`.
3. I parametri dovrebbero comparire come cursori/caselle.
4. Quando lo pubblichi, scegli CC BY-NC-SA 4.0 e cita gli autori.

Lo stesso file è fatto anche per **OpenSCAD desktop** (Finestra → Customizer) e contiene tutte le forme
dell'app. Con le versioni recenti di OpenSCAD conviene il motore **Manifold**
(Modifica → Preferenze → Avanzate → Backend): il rendering dovrebbe essere molto più rapido.
Con il vecchio motore CGAL può comparire l'avviso "may not be a valid 2-manifold".

## Per chi modifica il codice

`npm test` controlla forma e volume dei pezzi, file esportati, progetti, piatti, lista dei cavi, pagina e copia senza rete.
Non serve installare niente. Dopo un cambio voluto della geometria: `node test/baseline.mjs --write`.

Dopo `npm ci`, `npm run test:scad` confronta i pezzi con quelli di OpenSCAD (`npm run test:scad -- hook` solo alcuni) e
`npm run vendor` copia di nuovo le librerie in `web/vendor`.

```
web/
  index.html, css/app.css     la pagina
  js/main.js, about.js        avvio; Primi passi e nuova versione
  js/parts.js, controls.js    il registro dei pezzi e il pannello che ne nasce
  js/planner.js, plan.js      il lato Progetto e la sua pianta
  js/project.js, layout.js    il formato di un progetto; dai percorsi ai pezzi
  js/printlist.js, plates.js  la lista di stampa e i piatti
  js/cables.js                la regola per i cavi
  js/export.js, naming.js     3MF, STL, ZIP e nomi dei file
  js/i18n.js                  testi in italiano e inglese
  geometry/                   la geometria (manifold-3d)
  sw.js, js/offline.js        la copia per aprirla senza rete
  vendor/, assets/            librerie e file degli snap
openscad/                     gli stessi pezzi per MakerWorld e OpenSCAD
server.js                     il server per il computer
test/                         i controlli
```

Un parametro nuovo va in `web/geometry/`, in `web/js/parts.js`, in `web/js/i18n.js` e nel file OpenSCAD.

## Licenze

L'app è sotto licenza [CC BY-NC-SA 4.0](LICENSE)
(Creative Commons Attribuzione - Non commerciale - Condividi allo stesso modo; [la pagina della licenza](https://creativecommons.org/licenses/by-nc-sa/4.0/)).
In parole semplici: puoi usarla, stampare i pezzi e cambiarla, non per scopi commerciali. Se la passi ad altri, cita gli
autori, di' se l'hai cambiata e tieni la stessa licenza. Vale il testo della licenza, non questo riassunto.

Gli autori da citare:

- Lottavi per l'app;
- David D per [Underware for openGrid](https://makerworld.com/en/models/1175037-underware-for-opengrid),
  da cui vengono le forme dei pezzi e, invariati, i tre file degli snap;
- Hands on Katie per [Underware – Ultimate Cable Management System (MB)](https://makerworld.com/en/models/545105-underware-ultimate-cable-management-system-mb)
  e David D per [openGrid - Wall/Desk mounting framework/ecosystem](https://makerworld.com/en/models/1179191-opengrid-wall-desk-mounting-framework-ecosystem),
  da cui viene quel progetto.

Le librerie restano sotto la loro licenza: [three.js](https://threejs.org) (MIT) e
[manifold](https://github.com/elalish/manifold) (Apache 2.0). [`web/THIRD-PARTY.txt`](web/THIRD-PARTY.txt) dice che cosa è
di altri e porta i testi delle licenze o dice dove sono.
