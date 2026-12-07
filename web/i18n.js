// UI translations (Italian / English).
// Static text: elements with data-i18n (text), data-i18n-title, data-i18n-aria.

export const STRINGS = {
  it: {
    appTitle: 'Underware Parametrico',
    gChannels: 'Canali', gJunctions: 'Curve e raccordi', gOpen: 'Pezzi aperti', gBridges: 'Ponti', gHooks: 'Ganci',
    pS: 'S sinistra (curva)', pZ: 'Z sinistra (diagonale)', pY1: 'Y curva, 1 ramo', pY1s: 'Y dritta, 1 ramo', pY2: 'Y curva, 2 rami', pY2s: 'Y dritta, 2 rami',
    pHub: 'Incrocio X estremo (hub)', pOT: 'T aperta', pOX: 'X aperta', pOY: 'Y aperta', pOL: 'L aperta',
    pBr1: 'Ponte 1x', pBr2: 'Ponte 2x', pBrHalf: 'Mezzo ponte (aperto)',
    pHk1: 'Gancio singolo 1W', pHk2: 'Gancio singolo 2W', pHkd2: 'Gancio doppio 2W', pHkd2g: 'Gancio doppio 2W, 4 scanalature', pHkd4g: 'Gancio doppio 4W, 4 scanalature',
    shST: 'Spostamento laterale (S / Z)', shYT: 'Raccordo a Y', shHubT: 'Incrocio X estremo: 4 canali nella stessa cella',
    shBridge: 'Ponte', shBridgeT: 'Ponte: passa sotto altri canali', shHook: 'Gancio', shHookT: 'Gancio per cavi',
    offset: 'Spostamento laterale', trans: 'Lunghezza del tratto obliquo', pathStyle: 'Tracciato',
    styleRound: 'curvo (S)', styleStraight: 'diagonale (Z)', offsetDir: 'Direzione',
    dirLeft: 'verso sinistra', dirRight: 'verso destra', yBranches: 'Rami', yBoth: 'Entrambi',
    yMain: 'Il canale principale prosegue dritto',
    bridgeCross: 'Canali scavalcati', crossHeight: 'Altezza del canale scavalcato',
    bridgeHalf: 'Solo metà (lato aperto, da affiancare a un canale)',
    hook: 'Gancio', hookSides: 'Lati', hookSingle: 'singolo', hookDouble: 'doppio', hookCells: 'Larghezza',
    hookMount: 'Celle agganciate allo snap', hookGrooves: 'Scanalature per lato', hookDepth: 'Profondità',
    hookInner: 'Altezza interna', hookGap: 'Apertura per i cavi', hookWall: 'Spessore',
    hookHint: 'La piastra in alto ha le scanalature a coda di rondine che scorrono sullo snap Underware.',
    opens: 'Aperture a cella intera', opensMid: 'Centrali',
    opensHint: 'Clicca la parete al centro di una cella per aprirla del tutto (pezzi T, X, Y aperti).',
    cornerEnd: 'Ultima cella ad angolo aperto (L)',
    cellTip: 'Cella {n} · {side}: {state}', openOn: 'aperta', openOff: 'chiusa',
    stGroove: 'Scanalatura', stGap: 'Apertura', stInner: 'Altezza interna',
    pRamp12: 'Rampa 1× → 2× altezza',
    shRamp: 'Rampa', shRampT: "Rampa: da un'altezza all'altra",
    exits: 'Uscite laterali', exitsNone: 'Nessuna', exitsAll: 'Tutte', exitsLeft: 'Solo sx', exitsRight: 'Solo dx',
    sideLeft: 'Sinistra', sideRight: 'Destra',
    exitsHint: "Clicca una giunzione qui sopra, oppure direttamente su una parete nell'anteprima 3D.",
    noJoints: 'Servono almeno 2 celle per avere giunzioni.',
    jointTip: 'Giunzione {n} · {side}: {state}', exitOn: 'uscita', exitOff: 'parete',
    heightMult: '× altezza base', heightStart: 'Altezza iniziale', height: 'Altezza', heightEnd: 'Altezza finale',
    rampNote: 'La parte con i ganci resta piana sulla griglia: è il fondo a inclinarsi. Si esporta con il fondo sul piatto.',
    stPrint: 'Stampa', printTilt: 'fondo sul piatto, inclinata di {deg}°',
    appSub: 'Canali per openGrid · passo 28 mm',
    theme: 'Cambia tema',
    preset: 'Preset',
    pCustom: '— personalizzato —',
    pCh1: 'Canale 1x', pCh2: 'Canale 2x', pCh4: 'Canale 4x', pCh8: 'Canale 8x',
    pOpen4: 'Canale aperto 4x', pEnd1: 'Terminale 1x', pEnd2: 'Terminale 2x',
    pDeep: 'Canale profondo 2x (30 mm)', pWide: 'Canale largo 2 celle, 4x',
    pL1: 'Curva 1L', pL2: 'Curva 2L', pSharp: 'Angolo vivo', pT: 'Raccordo a T', pX: 'Incrocio a X',
    shape: 'Forma',
    shStraight: 'Dritto', shStraightT: 'Canale dritto',
    shL: 'Curva', shLT: 'Curva o angolo', shTT: 'Raccordo a T', shXT: 'Incrocio a X',
    type: 'Tipo', typeClosed: 'Chiuso', typeOpen: 'Aperto (uscite laterali)',
    size: 'Dimensioni',
    width: 'Larghezza', cellsOG: 'celle openGrid', cells: 'celle',
    radius: 'Raggio curva', radiusHint: 'celle · 0 = angolo vivo', sharp: 'vivo',
    armFirst: 'Primo braccio', armSecond: 'Secondo braccio',
    armStart: 'Braccio iniziale', armRight: 'Braccio destro',
    armEnd: 'Braccio finale', armLeft: 'Braccio sinistro',
    length: 'Lunghezza', freeMm: 'mm liberi',
    mmHint: 'I ganci vengono messi solo nelle celle complete.',
    wallHeight: 'Altezza pareti',
    thickness: 'Spessori', walls: 'Pareti', floor: 'Fondo',
    thickHint: 'La larghezza esterna resta fissa (aggancio allo snap): pareti più spesse riducono lo spazio interno.',
    ends: 'Estremità e aperture',
    capStart: "Chiuso all'inizio", capEnd: 'Chiuso alla fine',
    openLeft: 'Uscite a sinistra', openRight: 'Uscite a destra',
    latches: 'Ganci di aggancio',
    dl3mf: 'Scarica 3MF', dlstl: 'Scarica STL', share: 'Copia link',
    copied: 'Link copiato ✓', copyFail: 'Copia dalla barra indirizzi',
    snaps: 'Snap per openGrid',
    snapsNote: "I canali e i ganci si agganciano agli snap inseriti nella griglia. Gli snap sono l'interfaccia fissa con openGrid: non cambiano con i parametri, per questo restano file da scaricare.",
    vSection: 'Sezione', vTop: 'Alto', grid: 'Griglia',
    busy: 'Generazione…',
    stSize: 'Ingombro', stCable: 'Spazio cavi', stVolume: 'Volume', stWeight: 'Peso PLA',
    triangles: 'triangoli',
    errBuild: 'Errore di generazione: ',
    errWasm: 'Impossibile caricare il motore geometrico (manifold.wasm). Apri l\'app tramite un server (es. "Avvia Underware.bat"), non con doppio clic su index.html. ',
  },
  en: {
    appTitle: 'Parametric Underware',
    gChannels: 'Channels', gJunctions: 'Curves and junctions', gOpen: 'Open pieces', gBridges: 'Bridges', gHooks: 'Hooks',
    pS: 'S left (curved)', pZ: 'Z left (diagonal)', pY1: 'Round Y, 1 branch', pY1s: 'Straight Y, 1 branch', pY2: 'Round Y, 2 branches', pY2s: 'Straight Y, 2 branches',
    pHub: 'Extreme X junction (hub)', pOT: 'Open T', pOX: 'Open X', pOY: 'Open Y', pOL: 'Open L',
    pBr1: '1x bridge', pBr2: '2x bridge', pBrHalf: 'Half bridge (open)',
    pHk1: 'Single hook 1W', pHk2: 'Single hook 2W', pHkd2: 'Double hook 2W', pHkd2g: 'Double hook 2W, 4 grooves', pHkd4g: 'Double hook 4W, 4 grooves',
    shST: 'Side offset (S / Z)', shYT: 'Y junction', shHubT: 'Extreme X junction: 4 channels in the same cell',
    shBridge: 'Bridge', shBridgeT: 'Bridge: passes under other channels', shHook: 'Hook', shHookT: 'Cable hook',
    offset: 'Side offset', trans: 'Length of the offset part', pathStyle: 'Path',
    styleRound: 'curved (S)', styleStraight: 'diagonal (Z)', offsetDir: 'Direction',
    dirLeft: 'to the left', dirRight: 'to the right', yBranches: 'Branches', yBoth: 'Both',
    yMain: 'The main channel continues straight',
    bridgeCross: 'Crossed channels', crossHeight: 'Height of the crossed channel',
    bridgeHalf: 'Half only (open side, to put next to a channel)',
    hook: 'Hook', hookSides: 'Sides', hookSingle: 'single', hookDouble: 'double', hookCells: 'Width',
    hookMount: 'Cells mounted on a snap', hookGrooves: 'Grooves per side', hookDepth: 'Depth',
    hookInner: 'Inner height', hookGap: 'Cable opening', hookWall: 'Thickness',
    hookHint: 'The top plate has the dovetail slots that slide onto the Underware snap.',
    opens: 'Whole-cell openings', opensMid: 'Middle',
    opensHint: 'Click the wall in the middle of a cell to open it completely (open T, X, Y pieces).',
    cornerEnd: 'Last cell as an open corner (L)',
    cellTip: 'Cell {n} · {side}: {state}', openOn: 'open', openOff: 'closed',
    stGroove: 'Groove', stGap: 'Opening', stInner: 'Inner height',
    pRamp12: 'Ramp 1× → 2× height',
    shRamp: 'Ramp', shRampT: 'Ramp: from one height to another',
    exits: 'Side exits', exitsNone: 'None', exitsAll: 'All', exitsLeft: 'Left only', exitsRight: 'Right only',
    sideLeft: 'Left', sideRight: 'Right',
    exitsHint: 'Click a joint above, or click a wall directly in the 3D preview.',
    noJoints: 'At least 2 cells are needed to have joints.',
    jointTip: 'Joint {n} · {side}: {state}', exitOn: 'exit', exitOff: 'wall',
    heightMult: '× base height', heightStart: 'Start height', height: 'Height', heightEnd: 'End height',
    rampNote: 'The latch side stays flat on the grid: the floor slopes. It is exported with the floor on the bed.',
    stPrint: 'Print', printTilt: 'floor on the bed, tilted {deg}°',
    appSub: 'Channels for openGrid · 28 mm pitch',
    theme: 'Toggle theme',
    preset: 'Preset',
    pCustom: '— custom —',
    pCh1: '1x channel', pCh2: '2x channel', pCh4: '4x channel', pCh8: '8x channel',
    pOpen4: '4x open channel', pEnd1: '1x end channel', pEnd2: '2x end channel',
    pDeep: '2x deep channel (30 mm)', pWide: '2-cell wide channel, 4x',
    pL1: '1L curve', pL2: '2L curve', pSharp: 'Sharp corner', pT: 'T junction', pX: 'X junction',
    shape: 'Shape',
    shStraight: 'Straight', shStraightT: 'Straight channel',
    shL: 'Curve', shLT: 'Curve or corner', shTT: 'T junction', shXT: 'X junction',
    type: 'Type', typeClosed: 'Closed', typeOpen: 'Open (side exits)',
    size: 'Size',
    width: 'Width', cellsOG: 'openGrid cells', cells: 'cells',
    radius: 'Curve radius', radiusHint: 'cells · 0 = sharp corner', sharp: 'sharp',
    armFirst: 'First arm', armSecond: 'Second arm',
    armStart: 'Start arm', armRight: 'Right branch',
    armEnd: 'End arm', armLeft: 'Left branch',
    length: 'Length', freeMm: 'free mm',
    mmHint: 'Latches are only placed in complete cells.',
    wallHeight: 'Wall height',
    thickness: 'Thickness', walls: 'Walls', floor: 'Floor',
    thickHint: 'The outer width stays fixed (it must match the snap): thicker walls reduce the inner space.',
    ends: 'Ends and openings',
    capStart: 'Closed at start', capEnd: 'Closed at end',
    openLeft: 'Exits on the left', openRight: 'Exits on the right',
    latches: 'Snap latches',
    dl3mf: 'Download 3MF', dlstl: 'Download STL', share: 'Copy link',
    copied: 'Link copied ✓', copyFail: 'Copy it from the address bar',
    snaps: 'openGrid snaps',
    snapsNote: 'Channels and hooks clip onto the snaps inserted in the grid. The snaps are the fixed interface with openGrid: they do not change with the parameters, so they stay as downloadable files.',
    vSection: 'Section', vTop: 'Top', grid: 'Grid',
    busy: 'Generating…',
    stSize: 'Size', stCable: 'Cable space', stVolume: 'Volume', stWeight: 'PLA weight',
    triangles: 'triangles',
    errBuild: 'Generation error: ',
    errWasm: 'Could not load the geometry engine (manifold.wasm). Open the app through a server (e.g. "Avvia Underware.bat"), not by double-clicking index.html. ',
  },
};

let lang = 'it';

export function detectLang() {
  try {
    const saved = localStorage.getItem('uw-lang');
    if (saved && STRINGS[saved]) return saved;
  } catch { /* storage unavailable */ }
  return (navigator.language || 'en').toLowerCase().startsWith('it') ? 'it' : 'en';
}

export function getLang() { return lang; }

export function t(key, vars) {
  let s = STRINGS[lang][key] ?? STRINGS.it[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  return s;
}

export function setLang(next, persist = true) {
  lang = STRINGS[next] ? next : 'en';
  if (persist) { try { localStorage.setItem('uw-lang', lang); } catch { /* ignore */ } }
  document.documentElement.lang = lang;
  document.title = t('appTitle');
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of document.querySelectorAll('[data-i18n-label]')) el.label = t(el.dataset.i18nLabel);
  for (const el of document.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
}
