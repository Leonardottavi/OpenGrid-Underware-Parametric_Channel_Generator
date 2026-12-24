// Part registry: every shape with its category, icon, parameter controls, statistics and presets.
// The control panel is generated from this description (see controls.js), so adding a shape or a
// parameter means editing this file (plus geometry and translations), nothing else.
//
// Control types:
//   cells  – integer slider shown as "N×"             mm    – slider + number field with a unit
//   seg    – segmented buttons (options)               check – checkbox
//   exits  – side exit / opening editor (channels)     joints – exits or cells of curves, T, X, S and Y
//   snaps  – snap positions on the rail                arms  – length, width and position of each arm
//   cables – the list of cables and its answer, handed to the panel
// Optional fields: label and hint (a key, or q => key or null for none), aria (name for screen readers when there is no label),
// unit, min/max (number or q => number), step, numMin/numMax (number field limits when wider than the slider), show(q),
// fmt(q, value) (text, 't:key' or [key, values]), get(q) (value to show, when it is not the stored one),
// usual(q) (start value of a shape with one of its own, for the reset button; undefined: the default),
// toPatch(q, value) (what to set, when it is more than the control's own key; undefined: only that),
// offer(q) (seg: the values that this part can have, when not all options), mode ('cells': the cell plan of joints),
// limited (text for a part of a project whose value counts only as far as {n}).
// A group has a title, controls and maybe show(q), closed, keep (its name among the open and closed groups, when it is one for
// several shapes) and note(q, visit) (key or null; visit: a part of a project is shown).

import { BASE_HEIGHT, holderWindowW, holderWindowL, holderWindowSpan, holderWindowMax, HOLDER_WIN_MIN, holderDz, HOLDER_MAX_CELLS, HOLDER_MAX_LEN, partDz, reducerPatch, slotZ, slotZRange } from '../geometry.js';

const linear = (q) => q.shape === 'straight' || q.shape === 'ramp';
const pathShape = (q) => q.shape === 'S' || q.shape === 'Y';
const is = (...shapes) => (q) => shapes.includes(q.shape);
const junction = is('T', 'X');
const reducer = is('reducer');
const deeperThanCell = (q) => partDz(q) > q.pitch + 1e-9;

/** Where the narrow end of a reducer lies, in words: [key, values]. */
export function placeWord({ widthUnits, narrowUnits, narrowPlace }) {
  const right = widthUnits - narrowUnits;
  if (narrowPlace === 0) return ['redLeft'];
  if (narrowPlace === right) return ['redRight'];
  return narrowPlace * 2 === right ? ['redMiddle'] : ['redCells', { n: narrowPlace }];
}

// ---------------- controls ----------------
// axis: X / Y / Z of the part as it is mounted (X across, Y along the run or the grid, Z = height off the grid);
// shown as a coloured tag before the label, like the T / X plan
const C = {
  widthUnits: { axis: (q) => (q.shape === 'hub' ? 'XY' : 'X'),
    type: 'cells', label: (q) => (reducer(q) ? 'redWide' : 'width'), unit: 'cellsOG', min: (q) => (reducer(q) ? 2 : 1), max: (q) => (q.shape === 'hub' ? 3 : 6), show: (q) => !junction(q),
    usual: (q) => (reducer(q) ? 2 : undefined), toPatch: (q, v) => (reducer(q) ? reducerPatch(q, 'widthUnits', v) : undefined),
  },
  narrowUnits: { axis: 'X', type: 'cells', label: 'redNarrow', unit: 'cellsOG', min: 1, max: 5, hint: 'redWidthHint', toPatch: (q, v) => reducerPatch(q, 'narrowUnits', v) },
  narrowPlace: { axis: 'X', type: 'cells', label: 'redPlace', min: 0, max: (q) => q.widthUnits - q.narrowUnits, fmt: placeWord },
  // T / X: every arm (length and width) on an X/Y plane with the origin in the junction
  arms: { type: 'arms', show: (q) => junction(q), hint: 'armsHint' },
  radius: { type: 'cells', label: 'radius', unit: 'radiusHint', min: 0, max: 4, show: is('L'), fmt: (q, v) => (v ? `${v}` : 't:sharp') },
  armA: { axis: 'Y',
    type: 'cells', label: (q) => (q.shape === 'L' ? 'armFirst' : 'armStart'), unit: 'cells', max: 8,
    min: (q) => ((q.shape === 'L' && q.radius > 0) || (pathShape(q) && q.pathStyle === 'straight') ? 1 : 0),
    show: is('L', 'S', 'Y'),
  },
  armB: { axis: 'X',
    type: 'cells', label: (q) => (q.shape === 'L' ? 'armSecond' : 'armRight'), unit: 'cells', max: 8,
    min: (q) => (q.shape === 'L' && q.radius === 0 ? 0 : 1), show: is('L'),
  },
  armC: { axis: 'Y',
    type: 'cells', label: 'armEnd', unit: 'cells', max: 8,
    min: (q) => (pathShape(q) && q.pathStyle === 'straight' ? 1 : 0), show: is('S', 'Y'),
  },
  pathStyle: { type: 'seg', label: 'pathStyle', show: pathShape, options: [['round', 'styleRound'], ['straight', 'styleStraight']] },
  offsetDir: { axis: 'X', type: 'seg', label: 'offsetDir', show: is('S'), options: [['left', 'dirLeft'], ['right', 'dirRight']] },
  yBranches: { type: 'seg', label: 'yBranches', show: is('Y'), options: [['left', 'sideLeft'], ['right', 'sideRight'], ['both', 'yBoth']] },
  yMain: { type: 'check', label: 'yMain', show: is('Y') },
  offsetUnits: { axis: 'X', type: 'cells', label: 'offset', unit: 'cells', min: 1, max: 6, show: pathShape },
  transUnits: { axis: 'Y', type: 'cells', label: 'trans', unit: 'cells', min: 1, max: 12, show: pathShape },
  bridgeCross: { axis: 'Y', type: 'cells', label: 'bridgeCross', unit: 'cells', min: 1, max: 4 },
  crossHeight: { axis: 'Z', type: 'mm', label: 'crossHeight', min: 8, max: (q) => +Math.min(60, (q.bridgeCross + 2) * q.pitch / 2 - 2).toFixed(1), step: 0.1 },
  bridgeHalf: { type: 'check', label: 'bridgeHalf' },
  lengthMode: { axis: 'Y', type: 'seg', label: 'length', show: linear, options: [['units', 'cells'], ['mm', 'freeMm']] },
  // a straight or ramp has its label in the choice above; both slanted walls of a reducer leave clips only in the cells before
  lengthUnits: { axis: 'Y',
    type: 'cells', label: (q) => (reducer(q) ? 'length' : null), aria: 'length', unit: 'cells', min: (q) => (reducer(q) && q.narrowPlace > 0 && q.narrowPlace < q.widthUnits - q.narrowUnits ? 2 : 1),
    max: (q) => (reducer(q) ? 8 : 12), show: (q) => reducer(q) || (linear(q) && q.lengthMode === 'units'), hint: (q) => (reducer(q) ? 'redLengthHint' : null),
  },
  lengthMm: { type: 'mm', aria: 'length', min: 10, max: 336, numMax: 560, step: 1, show: (q) => linear(q) && q.lengthMode === 'mm', hint: 'mmHint' },
  heightMode: {
    type: 'seg', aria: 'wallHeight', options: [['mm', 'mm'], ['mult', 'heightMult']],
    // switching keeps the current height as close as possible
    toPatch: (q, v) => (v === 'mult'
      ? { heightMode: v, heightMult: Math.max(0.5, Math.round((q.H0 / BASE_HEIGHT) * 4) / 4),
        heightMultEnd: Math.max(0.5, Math.round((q.shape === 'ramp' ? q.H1 : q.heightMultEnd * BASE_HEIGHT) / BASE_HEIGHT * 4) / 4) }
      : { heightMode: v, wallHeight: +q.H0.toFixed(1), ...(q.shape === 'ramp' ? { wallHeightEnd: +q.H1.toFixed(1) } : {}) }),
  },
  wallHeight: { axis: 'Z',
    type: 'mm', label: (q) => (q.shape === 'ramp' ? 'heightStart' : 'height'), min: 10, max: 60, numMin: 8, numMax: 80, step: 0.1,
    show: (q) => q.heightMode !== 'mult',
  },
  heightMult: { axis: 'Z',
    type: 'cells', label: (q) => (q.shape === 'ramp' ? 'heightStart' : 'height'), min: 0.5, max: 4, step: 0.25,
    show: (q) => q.heightMode === 'mult', fmt: (q, v) => `${v}× · ${+(v * BASE_HEIGHT).toFixed(1)} mm`,
  },
  wallHeightEnd: { axis: 'Z', type: 'mm', label: 'heightEnd', min: 10, max: 60, numMin: 8, numMax: 80, step: 0.1, show: (q) => q.shape === 'ramp' && q.heightMode !== 'mult' },
  heightMultEnd: { axis: 'Z',
    type: 'cells', label: 'heightEnd', min: 0.5, max: 4, step: 0.25, show: (q) => q.shape === 'ramp' && q.heightMode === 'mult',
    fmt: (q, v) => `${v}× · ${+(v * BASE_HEIGHT).toFixed(1)} mm`,
  },
  cables: { type: 'cables' },
  exits: { type: 'exits', show: (q) => linear(q) || q.shape === 'L' },
  // curves, T, X, S, Y: exits at any wall joint of the piece
  exitsJ: { type: 'joints', show: is('L', 'T', 'X', 'S', 'Y') },
  // T, X, S, Y: whole-cell openings (wall and clip) at any wall cell of the piece
  opensJ: { type: 'joints', mode: 'cells', show: is('T', 'X', 'S', 'Y') },
  wallThickness: { type: 'mm', label: 'walls', min: 1.2, max: 5, step: 0.1 },
  floorThickness: { type: 'mm', label: 'floor', min: 1.2, max: 5, step: 0.1, hint: 'thickHint', limited: 'pjFloorLimit' },
  capStart: { type: 'check', label: 'capStart', show: linear },
  capEnd: { type: 'check', label: 'capEnd', show: linear },
  latches: { type: 'check', label: 'latches' },

  hookSides: { type: 'seg', label: 'hookSides', options: [['single', 'hookSingle'], ['double', 'hookDouble']] },
  hookCells: { axis: 'X', type: 'cells', label: 'hookCells', unit: 'cells', min: 1, max: 6 },
  hookMount: { axis: 'X', type: 'cells', label: 'hookMount', unit: 'cells', min: 1, max: (q) => q.hookCells },
  hookGrooves: { type: 'cells', label: 'hookGrooves', min: 1, max: 4, fmt: (q, v) => `${v}` },
  hookDepth: { axis: 'Y', type: 'cells', label: 'hookDepth', unit: 'cells', min: 1, max: 3 },
  hookInner: { axis: 'Z', type: 'mm', label: 'hookInner', min: 6, max: 60, step: 0.1 },
  hookGap: { type: 'mm', label: 'hookGap', min: 3, max: (q) => q.hookInner - 2, step: 0.1 },
  hookWall: { type: 'mm', label: 'hookWall', min: 2, max: 8, step: 0.1, hint: 'hookHint' },

  holderWidthMode: { axis: 'X', type: 'seg', label: 'holderWidthLbl', options: [['cells', 'cells'], ['mm', 'objectMm']] },
  holderWidth: { type: 'mm', aria: 'holderWidth', min: 20, max: 250, step: 0.5, show: (q) => q.holderWidthMode !== 'cells' },
  holderWidthCells: { type: 'cells', aria: 'holderWidthLbl', unit: 'cellsOG', min: 1, max: HOLDER_MAX_CELLS, show: (q) => q.holderWidthMode === 'cells', hint: 'holderWidthCellsHint' },
  holderDepthMode: { axis: 'Y', type: 'seg', label: 'holderDepth', options: [['cells', 'cells'], ['mm', 'freeMm']] },
  holderDepth: { type: 'cells', aria: 'holderDepth', unit: 'cellsOG', min: 1, max: HOLDER_MAX_CELLS, show: (q) => q.holderDepthMode !== 'mm' },
  holderDepthMm: { type: 'mm', aria: 'holderDepth', min: 28, max: HOLDER_MAX_LEN, step: 0.5, show: (q) => q.holderDepthMode === 'mm', hint: 'holderDepthHint' },
  holderHeight: { axis: 'Z', type: 'mm', label: 'holderHeight', min: 5, max: 120, step: 0.5 },
  holderClear: { type: 'mm', label: 'holderClear', min: 0, max: 3, step: 0.1 },
  holderWall: { type: 'mm', label: 'holderWall', min: 2, max: 6, step: 0.1 },
  holderSlots: { type: 'snaps', label: 'holderMount', hint: 'holderSlotsHint' },
  holderWindow: { type: 'check', label: 'holderWindow', hint: 'holderWindowHint' },
  holderWindowW: { axis: 'X', type: 'mm', label: 'holderWindowW', min: HOLDER_WIN_MIN, max: holderWindowMax, step: 0.5, get: holderWindowW, show: (q) => q.holderWindow, hint: 'holderWindowWHint' },
  holderWindowL: { axis: 'Y', type: 'mm', label: 'holderWindowL', min: (q) => Math.min(HOLDER_WIN_MIN, holderWindowSpan(q).max), max: (q) => holderWindowSpan(q).max, step: 0.5, get: holderWindowL, show: (q) => q.holderWindow && holderWindowSpan(q).max > HOLDER_WIN_MIN, hint: 'holderWindowLHint' },
  holderStop: { type: 'seg', label: 'holderStop', options: [['none', 'stopNone'], ['start', 'stopStart'], ['end', 'stopEnd'], ['both', 'stopBoth']] },
  holderStopFrom: { type: 'seg', label: 'holderStopFrom', show: (q) => q.holderStop !== 'none', options: [['floor', 'stopFloor'], ['top', 'stopTop']] },
  holderStopHeight: { axis: 'Z', type: 'mm', label: 'holderStopHeight', min: 1, max: (q) => +(q.holderHeight + q.holderClear).toFixed(1), step: 0.5, show: (q) => q.holderStop !== 'none' },
  holderStopThick: { axis: 'Y', type: 'mm', label: 'holderStopThick', min: 1, max: (q) => +Math.min(10, holderDz(q) / 2 - 1).toFixed(1), step: 0.1, show: (q) => q.holderStop !== 'none', hint: 'holderHint' },

  winderCells: { axis: 'X', type: 'cells', label: 'winderCells', unit: 'cells', min: 2, max: 8, hint: 'winderHint' },
  winderArm: { axis: 'Z', type: 'mm', label: 'winderArm', min: 15, max: 80, step: 0.5 },
  winderPocket: { type: 'mm', label: 'winderPocket', min: 8, max: (q) => +Math.max(8, (q.winderCells * q.pitch - 10) / 2 - q.winderThick).toFixed(1), step: 0.5 },
  winderThick: { type: 'mm', label: 'winderThick', min: 4, max: 12, step: 0.1 },
  winderLip: { type: 'mm', label: 'winderLip', min: 0, max: 10, step: 0.5 },
  winderDepth: { axis: 'Y', type: 'cells', label: 'hookDepth', unit: 'cells', min: 1, max: 3 },
  winderCable: { type: 'mm', label: 'winderCable', min: 2, max: 15, step: 0.5 },
  winderSlots: { type: 'snaps', label: 'holderMount', hint: 'holderSlotsHint' },

  // hook: where the snap stops along the depth. One cell deep it has only bottom and top: a kept centre
  // or mm shows the end to which the slot is built open
  slotPos: { axis: 'Y',
    type: 'seg', label: 'slotPlace', hint: (q) => (deeperThanCell(q) ? 'slotPosHint' : 'slotSideHint'),
    offer: (q) => (deeperThanCell(q) ? ['bottom', 'center', 'top', 'mm'] : ['bottom', 'top']),
    get: (q) => (deeperThanCell(q) ? q.slotPos : slotZ(q).open < 0 ? 'bottom' : 'top'),
    options: [['bottom', 'slotBottom'], ['center', 'slotCenter'], ['top', 'slotTop'], ['mm', 'mm']],
    // switching to mm starts from where the snap is now
    toPatch: (q, v) => (v === 'mm' ? { slotPos: v, slotPosMm: +slotZ(q).zc.toFixed(1) } : { slotPos: v }),
  },
  slotPosMm: { axis: 'Y',
    type: 'mm', label: 'slotPosMm', min: (q) => slotZRange(q)[0], max: (q) => slotZRange(q)[1], step: 0.5,
    show: (q) => deeperThanCell(q) && q.slotPos === 'mm',
  },
};
for (const [key, c] of Object.entries(C)) c.key = key;

// ---------------- groups ----------------
const g = (id, title, keys, extra = {}) => ({ id, title, controls: keys.map((k) => C[k]), ...extra });
const CABLES = g('cables', 'cables', ['cables'], { closed: true, keep: 'part:cables' });
const CHANNEL_GROUPS = [
  g('shape', 'size', ['arms', 'widthUnits', 'radius', 'armA', 'armB', 'armC', 'pathStyle', 'offsetDir', 'yBranches', 'yMain',
    'offsetUnits', 'transUnits', 'lengthMode', 'lengthUnits', 'lengthMm'], { note: (q, visit) => (visit ? null : { T: 'otherSideT', L: 'otherSideL' }[q.shape] ?? null) }),
  g('height', 'wallHeight', ['heightMode', 'wallHeight', 'heightMult', 'wallHeightEnd', 'heightMultEnd'], { note: (q) => (q.shape === 'ramp' ? 'rampNote' : null) }),
  CABLES,
  g('joints', 'exits', ['exitsJ'], { show: is('L', 'T', 'X', 'S', 'Y') }),
  g('wcells', 'opens', ['opensJ'], { show: is('T', 'X', 'S', 'Y') }),
  g('exits', (q) => (q.shape === 'L' ? 'opens' : 'exits'), ['exits'], { show: (q) => linear(q) || q.shape === 'L' }),
  g('thick', 'thickness', ['wallThickness', 'floorThickness'], { closed: true }),
  g('ends', 'ends', ['capStart', 'capEnd', 'latches'], { closed: true }),
];
const REDUCER_GROUPS = [
  g('shape', 'size', ['widthUnits', 'narrowUnits', 'narrowPlace', 'lengthUnits'], { note: (q, visit) => (visit ? null : 'redNote') }),
  g('height', 'wallHeight', ['heightMode', 'wallHeight', 'heightMult']),
  CABLES,
  g('thick', 'thickness', ['wallThickness', 'floorThickness'], { closed: true }),
  g('ends', 'ends', ['latches'], { closed: true }),
];
const BRIDGE_GROUPS = [
  g('shape', 'size', ['widthUnits', 'bridgeCross', 'crossHeight', 'bridgeHalf']),
  g('height', 'wallHeight', ['heightMode', 'wallHeight', 'heightMult']),
  CABLES,
  g('thick', 'thickness', ['wallThickness', 'floorThickness'], { closed: true }),
  g('ends', 'ends', ['latches'], { closed: true }),
];

// ---------------- statistics ----------------
// each returns [label key, value] rows; d = describe(q), r = build result, f = number formatter
// X × Y × Z as mounted, like the axis tags: accessories print with their depth (Y mounted) along Z
const sizeRow = (r, f, mounted = false) => {
  const [x, y, z] = mounted ? [r.size[0], r.size[2], r.size[1]] : r.size;
  return ['stSize', `${f(x)} × ${f(y)} × ${f(z)} mm`];
};
function channelStats(q, d, r, f, t) {
  const ramp = q.shape === 'ramp' && q.H0 !== q.H1;
  const cable = ramp ? `${f(d.cableHeight[0])}–${f(d.cableHeight[1])}` : f(d.cableHeight[0]);
  const rows = [sizeRow(r, f), ['stCable', `${f(d.innerWidth)} × ${cable} mm`]];
  if (r.printTransform) rows.push(['stPrint', t('printTilt', { deg: f(Math.abs(r.printTransform.rotX)) }), true]);
  return rows;
}

// ---------------- shapes ----------------
export const SHAPES = {
  straight: { cat: 'channels', label: 'shStraight', title: 'shStraightT', icon: 'M12 3v18', groups: CHANNEL_GROUPS, stats: channelStats },
  ramp: { cat: 'channels', label: 'shRamp', title: 'shRampT', icon: 'M3 19h18V7z', groups: CHANNEL_GROUPS, stats: channelStats },
  reducer: { cat: 'channels', label: 'shReducer', title: 'shReducerT', icon: 'M6 21V3M12 3v5l6 5v8', groups: REDUCER_GROUPS, stats: channelStats },
  L: { cat: 'junctions', label: 'shL', title: 'shLT', icon: 'M6 21v-7a6 6 0 0 1 6-6h9', groups: CHANNEL_GROUPS, stats: channelStats },
  T: { cat: 'junctions', label: 'shT', title: 'shTT', icon: 'M8 3v18M8 12h13', groups: CHANNEL_GROUPS, stats: channelStats },
  X: { cat: 'junctions', label: 'shX', title: 'shXT', icon: 'M12 3v18M3 12h18', groups: CHANNEL_GROUPS, stats: channelStats },
  S: { cat: 'junctions', label: 'shS', title: 'shST', icon: 'M8 21v-4c0-4 8-6 8-10V3', groups: CHANNEL_GROUPS, stats: channelStats },
  Y: { cat: 'junctions', label: 'shY', title: 'shYT', icon: 'M12 21v-8M12 13c0-4-6-5-6-10M12 13c0-4 6-5 6-10', groups: CHANNEL_GROUPS, stats: channelStats },
  hub: { cat: 'junctions', label: 'shHub', title: 'shHubT', icon: 'M7 7h10v10H7zM12 3v4M12 17v4M3 12h4M17 12h4', groups: CHANNEL_GROUPS, stats: channelStats },
  bridge: { cat: 'bridges', label: 'shBridge', title: 'shBridgeT', icon: 'M2 8h5l4 8h2l4-8h5', groups: BRIDGE_GROUPS, stats: channelStats },
  hook: {
    cat: 'accessories', label: 'shHook', title: 'shHookT', icon: 'M20 4v14a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-4M14 4h6',
    groups: [g('hook', 'hook', ['hookSides', 'hookCells', 'hookMount', 'hookGrooves', 'hookDepth', 'hookInner', 'hookGap', 'hookWall', 'slotPos', 'slotPosMm'])],
    stats: (q, d, r, f) => [sizeRow(r, f, true), ['stGroove', `${f(d.slotWidth)} × ${f(d.innerHeight)} mm`], ['stGap', `${f(d.gap)} mm`]],
  },
  holder: {
    cat: 'accessories', label: 'shHolder', title: 'shHolderT', icon: 'M3 5h18M5 5v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V5M8 10h8v5H8z',
    groups: [
      g('object', 'holderObject', ['holderWidthMode', 'holderWidth', 'holderWidthCells', 'holderDepthMode', 'holderDepth', 'holderDepthMm', 'holderHeight', 'holderClear', 'holderWall']),
      g('mount', 'holderMounting', ['holderSlots']),
      g('floor', 'holderFloor', ['holderWindow', 'holderWindowW', 'holderWindowL']),
      g('stop', 'holderStop', ['holderStop', 'holderStopFrom', 'holderStopHeight', 'holderStopThick']),
    ],
    stats: (q, d, r, f) => [sizeRow(r, f, true), ['stHolderIn', `${f(d.inner[0])} × ${f(d.inner[1])} mm`], ['stSnaps', `${d.slots}`]],
  },
  winder: {
    cat: 'accessories', label: 'shWinder', title: 'shWinderT', icon: 'M3 4h18M7 4v14H4M17 4v14h3M5 9c3 2 11 2 14 0M5 13c3 2 11 2 14 0',
    groups: [g('winder', 'winder', ['winderCells', 'winderArm', 'winderPocket', 'winderThick', 'winderLip', 'winderDepth', 'winderSlots', 'winderCable'])],
    stats: (q, d, r, f, t) => [sizeRow(r, f, true), ['stCapacity', `≈ ${f(d.capacity / 1000)} m (${d.turns} ${t('stTurns')})`],
      ['stPocket', `${f(d.pocket[0])} × ${f(d.pocket[1])} mm`], ['stSnaps', `${d.slots}`]],
  },
};

export const CATEGORIES = [
  { id: 'channels', label: 'catChannels', desc: 'catChannelsD' },
  { id: 'junctions', label: 'catJunctions', desc: 'catJunctionsD' },
  { id: 'open', label: 'catOpen', desc: 'catOpenD' },
  { id: 'bridges', label: 'catBridges', desc: 'catBridgesD' },
  { id: 'accessories', label: 'catAccessories', desc: 'catAccessoriesD' },
];

// ---------------- presets (gallery cards) ----------------
// [id, label key, category, params]; ids are kept from the first version (links, tests)
export const PRESETS = [
  ['ch1', 'pCh1', 'channels', { lengthUnits: 1 }],
  ['ch2', 'pCh2', 'channels', { lengthUnits: 2 }],
  ['ch4', 'pCh4', 'channels', { lengthUnits: 4 }],
  ['ch8', 'pCh8', 'channels', { lengthUnits: 8 }],
  ['end1', 'pEnd1', 'channels', { lengthUnits: 1, capEnd: true }],
  ['end2', 'pEnd2', 'channels', { lengthUnits: 2, capEnd: true }],
  ['deep', 'pDeep', 'channels', { lengthUnits: 2, wallHeight: 30 }],
  ['wide', 'pWide', 'channels', { lengthUnits: 4, widthUnits: 2 }],
  ['ramp12', 'pRamp12', 'channels', { shape: 'ramp', lengthUnits: 3, heightMode: 'mult', heightMult: 1, heightMultEnd: 2 }],
  ['red21', 'pRed21', 'channels', { shape: 'reducer', widthUnits: 2 }],
  ['red31', 'pRed31', 'channels', { shape: 'reducer', widthUnits: 3, narrowPlace: 1 }],
  ['l1', 'pL1', 'junctions', { shape: 'L', radius: 1, armA: 1, armB: 1 }],
  ['l2', 'pL2', 'junctions', { shape: 'L', radius: 2, armA: 1, armB: 1 }],
  ['lsharp', 'pSharp', 'junctions', { shape: 'L', radius: 0, armA: 1, armB: 1 }],
  ['t', 'pT', 'junctions', { shape: 'T', armA: 1, armB: 1, armC: 1 }],
  ['x', 'pX', 'junctions', { shape: 'X', armA: 1, armB: 1, armC: 1, armD: 1 }],
  ['s', 'pS', 'junctions', { shape: 'S' }],
  ['z', 'pZ', 'junctions', { shape: 'S', pathStyle: 'straight' }],
  ['y1', 'pY1', 'junctions', { shape: 'Y' }],
  ['y1s', 'pY1s', 'junctions', { shape: 'Y', pathStyle: 'straight' }],
  ['y2', 'pY2', 'junctions', { shape: 'Y', yBranches: 'both', yMain: false }],
  ['y2s', 'pY2s', 'junctions', { shape: 'Y', yBranches: 'both', yMain: false, pathStyle: 'straight' }],
  ['hub', 'pHub', 'junctions', { shape: 'hub' }],
  ['open4', 'pOpen4', 'open', { lengthUnits: 4, exitsL: '*', exitsR: '*' }],
  ['oT', 'pOT', 'open', { lengthUnits: 3, opensL: '010' }],
  ['oX', 'pOX', 'open', { lengthUnits: 3, opensL: '010', opensR: '010' }],
  ['oY', 'pOY', 'open', { lengthUnits: 2, opensL: '01', opensR: '01', capEnd: true }],
  ['oL', 'pOL', 'open', { lengthUnits: 2, cornerEnd: 'left' }],
  ['br1', 'pBr1', 'bridges', { shape: 'bridge', bridgeCross: 1 }],
  ['br2', 'pBr2', 'bridges', { shape: 'bridge', bridgeCross: 2 }],
  ['brHalf', 'pBrHalf', 'bridges', { shape: 'bridge', bridgeCross: 2, bridgeHalf: true }],
  ['hk1', 'pHk1', 'accessories', { shape: 'hook' }],
  ['hk2', 'pHk2', 'accessories', { shape: 'hook', hookCells: 2, hookMount: 2 }],
  ['hkd2', 'pHkd2', 'accessories', { shape: 'hook', hookCells: 2, hookMount: 2, hookSides: 'double' }],
  ['hkd2g', 'pHkd2g', 'accessories', { shape: 'hook', hookCells: 2, hookMount: 2, hookSides: 'double', hookGrooves: 2 }],
  ['hkd4g', 'pHkd4g', 'accessories', { shape: 'hook', hookCells: 4, hookMount: 2, hookSides: 'double', hookGrooves: 2 }],
  ['psuFlexi', 'pPsuFlexi', 'accessories', { shape: 'holder', holderWidth: 90, holderHeight: 40 }],
  ['wind3', 'pWind3', 'accessories', { shape: 'winder' }],
  ['wind5', 'pWind5', 'accessories', { shape: 'winder', winderCells: 5, winderArm: 60, winderPocket: 25 }],
].map(([id, label, cat, params]) => ({ id, label, cat, params }));

// all controls of a shape, flattened (tests, URL handling)
export function shapeControls(shape) {
  return SHAPES[shape].groups.flatMap((gr) => gr.controls);
}
export const ALL_CONTROLS = C;
