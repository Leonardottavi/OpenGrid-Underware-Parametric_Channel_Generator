// Descriptive file names for the exported parts (e.g. underware-channel-4x-w2.3mf).
import { armWidth, BASE_HEIGHT, DEFAULTS, clampParams, slotZ } from '../geometry.js';

/** Lengths are written with one decimal. */
const short = (v) => +v.toFixed(1);

/** The same settings always give the same name. A code follows when the readable name leaves out a setting that changes
 *  the part, so that two different parts do not overwrite each other. */
export function fileName(params, ext) {
  const q = clampParams(params), left = untold(q);
  return `${[...readable(q), ...(left.length ? [codeOf(left)] : [])].join('-')}.${ext}`;
}

/** The words of the name. What they leave out, or round, belongs in `untold`. */
function readable(q) {
  const len = q.lengthMode === 'mm' ? `${q.lengthMm}mm` : `${q.lengthUnits}x`;
  const h = (v) => (q.heightMode === 'mult' ? `${v / BASE_HEIGHT}xh` : `h${short(v)}`);
  let parts;
  if (q.shape === 'winder') {
    parts = ['underware', 'winder', `${q.winderCells}W`, `arm${short(q.winderArm)}`, `p${short(q.winderPocket)}`, `${q.winderDepth}d`];
    if (/[^1]/.test(q.winderSlots)) parts.push(`s${q.winderSlots}`);
    if (q.winderThick !== DEFAULTS.winderThick) parts.push(`t${q.winderThick}`);
    if (q.winderLip !== DEFAULTS.winderLip) parts.push(`lip${q.winderLip}`);
    return parts;
  }
  if (q.shape === 'holder') {
    parts = ['underware', 'holder', `${q.holderWidthMode === 'cells' ? `${q.holderWidthCells}w` : short(q.holderWidth)}x${short(q.holderHeight)}`,
      q.holderDepthMode === 'mm' ? `${short(q.holderDepthMm)}mm` : `${q.holderDepth}d`];
    if (q.holderStop !== 'none') parts.push(`stop-${q.holderStop}${q.holderStopFrom === 'top' ? '-top' : ''}-${short(q.holderStopHeight)}`);
    if (!q.holderWindow) parts.push('solid');
    if (/[^1]/.test(q.holderSlots)) parts.push(`s${q.holderSlots}`);
    if (q.holderClear !== DEFAULTS.holderClear) parts.push(`c${q.holderClear}`);
    if (q.holderWall !== DEFAULTS.holderWall) parts.push(`t${q.holderWall}`);
    return parts;
  }
  if (q.shape === 'hook') {
    parts = ['underware', 'hook', q.hookSides === 'double' ? 'double' : 'single', `${q.hookCells}W`, `${q.hookGrooves * (q.hookSides === 'double' ? 2 : 1)}g`, `gap${q.hookGap}`];
    if (q.hookMount !== q.hookCells) parts.push(`m${q.hookMount}`);
    if (q.hookDepth > 1) parts.push(`d${q.hookDepth}`);
    if (q.hookInner !== DEFAULTS.hookInner) parts.push(`in${q.hookInner}`);
    if (q.hookWall !== DEFAULTS.hookWall) parts.push(`t${q.hookWall}`);
    return parts;
  }
  if (q.shape === 'straight') {
    const open = q.opensL.includes('1') || q.opensR.includes('1') || q.cornerEnd !== 'none';
    parts = ['underware', open ? 'open-cells' : q.exitsL.includes('1') || q.exitsR.includes('1') ? 'open' : 'channel', len];
    if (q.cornerEnd !== 'none') parts.push(`corner-${q.cornerEnd}`);
    if (q.H0 !== BASE_HEIGHT) parts.push(h(q.H0));
  } else if (q.shape === 'S') {
    parts = ['underware', q.pathStyle === 'round' ? 's' : 'z', q.offsetDir, `${q.offsetUnits}x${q.transUnits}`, `${q.armA}-${q.armC}`];
    if (q.H0 !== BASE_HEIGHT) parts.push(h(q.H0));
  } else if (q.shape === 'Y') {
    const nb = q.yBranches === 'both' ? 2 : 1;
    parts = ['underware', q.pathStyle === 'round' ? 'round' : 'straight', `${nb}y`].concat(nb === 1 ? [q.yBranches] : [])
      .concat(q.yMain ? [] : ['nomain'], [`${q.offsetUnits}x${q.transUnits}`, `${q.armA}-${q.armC}`]);
    if (q.H0 !== BASE_HEIGHT) parts.push(h(q.H0));
  } else if (q.shape === 'hub') {
    parts = ['underware', 'extreme-x'];
    if (q.H0 !== BASE_HEIGHT) parts.push(h(q.H0));
  } else if (q.shape === 'bridge') {
    parts = ['underware', q.bridgeHalf ? 'half-bridge' : 'bridge', `${q.bridgeCross}x`, `cross${q.crossHeight}`];
    if (q.H0 !== BASE_HEIGHT) parts.push(h(q.H0));
  } else if (q.shape === 'ramp') {
    parts = ['underware', 'ramp', len, `${h(q.H0)}-to-${h(q.H1)}`];
  } else if (q.shape === 'reducer') {
    const right = q.widthUnits - q.narrowUnits;
    parts = ['underware', 'reducer', q.widthUnits, 'to', q.narrowUnits, len];
    if (q.narrowPlace) parts.push(q.narrowPlace === right ? 'right' : `p${q.narrowPlace}`);
    if (q.H0 !== BASE_HEIGHT) parts.push(h(q.H0));
  } else if (q.shape === 'L') {
    parts = ['underware', q.radius ? `${q.radius}L-curve` : 'corner', `${q.armA}-${q.armB}`];
    if (q.opensL.includes('1') || q.opensR.includes('1')) parts.push(`open-${q.opensL}-${q.opensR}`);
    if (q.H0 !== BASE_HEIGHT) parts.push(h(q.H0));
  } else {
    const arms = [q.armA, q.armB, q.armC].concat(q.shape === 'X' ? [q.armD] : []);
    parts = ['underware', `${q.shape}-junction`, arms.join('-')];
    if (q.widthB || q.widthC || q.widthD) parts.push(`w${['A', 'B', 'C'].concat(q.shape === 'X' ? ['D'] : []).map((k) => armWidth(q, k)).join('-')}`);
    if (q.H0 !== BASE_HEIGHT) parts.push(h(q.H0));
  }
  if (q.widthUnits > 1 && q.shape !== 'reducer') parts.push(`w${q.widthUnits}`);
  if (q.wallThickness !== DEFAULTS.wallThickness || q.floorThickness !== DEFAULTS.floorThickness) parts.push(`t${q.wallThickness}-${q.floorThickness}`);
  if (q.capStart || q.capEnd) parts.push(q.capStart && q.capEnd ? 'capped' : 'end');
  if (q.exitsJ && q.exitsJ.includes('1')) parts.push(`exits-${q.exitsJ.split('').filter((b) => b === '1').length}`);
  if (q.opensJ && q.opensJ.includes('1')) parts.push(`open-${q.opensJ.split('').filter((b) => b === '1').length}`);
  return parts;
}

/** The settings that change the part and are not in its readable name, or not exactly: [[key, value]], always in the same
 *  order. Settings that a shape does not use are empty or 0 after clampParams, or are not asked for here. */
function untold(q) {
  const found = [];
  const add = (...keys) => { for (const k of keys) found.push([k, q[k]]); };
  const unusual = (...keys) => add(...keys.filter((k) => q[k] !== DEFAULTS[k]));
  const rounded = (...keys) => add(...keys.filter((k) => short(q[k]) !== q[k]));
  const some = (k) => q[k].includes('1'), every = (k) => some(k) && !q[k].includes('0');
  const chosen = (...keys) => add(...keys.filter(some));

  unusual('pitch');
  if (q.shape === 'winder') {
    rounded('winderArm', 'winderPocket');
  } else if (q.shape === 'holder') {
    if (q.holderWidthMode === 'mm') rounded('holderWidth');
    if (q.holderDepthMode === 'mm') rounded('holderDepthMm');
    rounded('holderHeight');
    if (q.holderStop !== 'none') { rounded('holderStopHeight'); unusual('holderStopThick'); }
    if (q.holderWindow) unusual('holderWindowW', 'holderWindowL');
  } else if (q.shape === 'hook') {
    const at = slotZ(q), top = slotZ({ ...q, slotPos: 'top' }); // on a short hook several choices are the same place
    if (at.zc !== top.zc || at.open !== top.open) add('slotPos', ...(q.slotPos === 'mm' ? ['slotPosMm'] : []));
  } else {
    unusual('edgeGap', 'latches');
    if (q.heightMode === 'mm') rounded('H0', ...(q.shape === 'ramp' ? ['H1'] : []));
    // "open" says that every joint of a straight has both exits
    const saidOpen = q.shape === 'straight' && q.cornerEnd === 'none' && !some('opensL') && !some('opensR') && every('exitsL') && every('exitsR');
    if (!saidOpen) chosen('exitsL', 'exitsR');
    if (q.shape !== 'L') chosen('opensL', 'opensR'); // an L writes them out
    chosen('exitsJ', 'opensJ');
    if (['exitsL', 'exitsR', 'exitsJ'].some(some)) unusual('openHeight');
    if (q.capStart && !q.capEnd) add('capStart'); // "end" alone is a closed end
    unusual('shiftA', 'shiftB', 'shiftC', 'shiftD');
  }
  return found;
}

/** Six signs for a list of settings: FNV-1a, 32 bits, in base 36. Another hash or order would rename files of the same part. */
function codeOf(settings) {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(JSON.stringify(settings))) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash.toString(36).padStart(6, '0').slice(-6);
}
