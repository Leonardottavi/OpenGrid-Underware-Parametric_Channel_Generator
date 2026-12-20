// Descriptive file names for the exported parts (e.g. underware-channel-4x-w2.3mf).
import { armWidth, BASE_HEIGHT, DEFAULTS, clampParams } from '../geometry.js';

export function fileName(params, ext) {
  const q = clampParams(params);
  const len = q.lengthMode === 'mm' ? `${q.lengthMm}mm` : `${q.lengthUnits}x`;
  const h = (v) => (q.heightMode === 'mult' ? `${v / BASE_HEIGHT}xh` : `h${+v.toFixed(1)}`);
  let parts;
  if (q.shape === 'winder') {
    parts = ['underware', 'winder', `${q.winderCells}W`, `arm${+q.winderArm.toFixed(1)}`, `p${+q.winderPocket.toFixed(1)}`, `${q.winderDepth}d`];
    if (/[^1]/.test(q.winderSlots)) parts.push(`s${q.winderSlots}`);
    if (q.winderThick !== DEFAULTS.winderThick) parts.push(`t${q.winderThick}`);
    if (q.winderLip !== DEFAULTS.winderLip) parts.push(`lip${q.winderLip}`);
    return parts.join('-') + '.' + ext;
  }
  if (q.shape === 'holder') {
    parts = ['underware', 'holder', `${q.holderWidthMode === 'cells' ? `${q.holderWidthCells}w` : +q.holderWidth.toFixed(1)}x${+q.holderHeight.toFixed(1)}`,
      q.holderDepthMode === 'mm' ? `${+q.holderDepthMm.toFixed(1)}mm` : `${q.holderDepth}d`];
    if (q.holderStop !== 'none') parts.push(`stop-${q.holderStop}${q.holderStopFrom === 'top' ? '-top' : ''}-${+q.holderStopHeight.toFixed(1)}`);
    if (!q.holderWindow) parts.push('solid');
    if (/[^1]/.test(q.holderSlots)) parts.push(`s${q.holderSlots}`);
    if (q.holderClear !== DEFAULTS.holderClear) parts.push(`c${q.holderClear}`);
    if (q.holderWall !== DEFAULTS.holderWall) parts.push(`t${q.holderWall}`);
    return parts.join('-') + '.' + ext;
  }
  if (q.shape === 'hook') {
    parts = ['underware', 'hook', q.hookSides === 'double' ? 'double' : 'single', `${q.hookCells}W`, `${q.hookGrooves * (q.hookSides === 'double' ? 2 : 1)}g`, `gap${q.hookGap}`];
    if (q.hookMount !== q.hookCells) parts.push(`m${q.hookMount}`);
    if (q.hookDepth > 1) parts.push(`d${q.hookDepth}`);
    if (q.hookInner !== DEFAULTS.hookInner) parts.push(`in${q.hookInner}`);
    if (q.hookWall !== DEFAULTS.hookWall) parts.push(`t${q.hookWall}`);
    return parts.join('-') + '.' + ext;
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
  if (q.widthUnits > 1) parts.push(`w${q.widthUnits}`);
  if (q.wallThickness !== DEFAULTS.wallThickness || q.floorThickness !== DEFAULTS.floorThickness) parts.push(`t${q.wallThickness}-${q.floorThickness}`);
  if (q.capStart || q.capEnd) parts.push(q.capStart && q.capEnd ? 'capped' : 'end');
  if (q.exitsJ && q.exitsJ.includes('1')) parts.push(`exits-${q.exitsJ.split('').filter((b) => b === '1').length}`);
  if (q.opensJ && q.opensJ.includes('1')) parts.push(`open-${q.opensJ.split('').filter((b) => b === '1').length}`);
  return parts.join('-') + '.' + ext;
}
