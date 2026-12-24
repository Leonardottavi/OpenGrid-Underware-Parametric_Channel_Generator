// What the things on the plan are called, and problems and choices as sentences. The plan, the panel and what is read
// aloud use the same words. No page here: names go out as text, and the caller writes them as text.
// Columns and rows count from 0 in a project and from 1 for a person.
import { clampParams } from '../geometry.js';
import { SHAPES, placeWord } from './parts.js';
import { getLang, t } from './i18n.js';
import { num } from './controls.js';

const MOST_NAMES = 4; // in one sentence
const SIDES = { left: 'pjOffLeft', right: 'pjOffRight', top: 'pjOffTop', bottom: 'pjOffBottom' };
const FIT = { width: 'pjInWidth', height: 'pjInHeight', align: 'pjInAlign' };
const WHY = {
  noBefore: 'pjWhyBefore', noAfter: 'pjWhyAfter', wide: 'pjWhyWide', high: 'pjWhyHigh', low: 'pjWhyLow', many: 'pjWhyMany',
  notStraight: 'pjWhyStraight', noCell: 'pjWhyCell', sameSide: 'pjWhySame',
};

export const placeOf = ([column, row]) => ({ c: num(column + 1), r: num(row + 1) });
/** The place of a part. One that begins off the board gets the nearest cell of it: only those have a number on the plan. */
export function partPlace({ board }, { cell: [column, row] }) {
  return placeOf([Math.max(0, Math.min(board.cols - 1, column)), Math.max(0, Math.min(board.rows - 1, row))]);
}
/** Every reason why a choice at a crossing is not possible, one sentence after the other. */
export const whyText = (why) => why.map((code) => t(WHY[code])).join(' ');

export const routeName = (layout, id) => t('pjRouteN', { n: num(layout.routes.find((r) => r.id === id).number) });
/** What a person sees in a part: a straight that ends in an open corner is no straight, a closed end is said, and so is
 *  the side, as the editor calls it: the mirrored part has the same size and does not fit in its place. */
export function shapeName(params) {
  const q = clampParams(params), { shape, radius, cornerEnd, offsetDir, yBranches, capStart, capEnd } = q;
  if (shape === 'reducer') return t('redName', { a: num(q.widthUnits), b: num(q.narrowUnits), place: t(...placeWord(q)) });
  const plain = t(cornerEnd !== 'none' ? 'pOL' : shape === 'L' && !radius ? 'pSharp' : SHAPES[shape].label);
  const side = shape === 'S' ? offsetDir : shape === 'Y' ? yBranches : cornerEnd;
  const name = side === 'left' ? t('pjToLeft', { a: plain }) : side === 'right' ? t('pjToRight', { a: plain }) : plain;
  return capStart || capEnd ? t(capStart && capEnd ? 'pjClosedBoth' : 'pjClosedOne', { a: name }) : name;
}
const placed = new WeakMap(); // parts placed by hand -> { lang, names }: a list asks for the name of each of them
/** The names of the parts placed by hand, by id. Where several have the same name, each has a number. */
function placedNames(parts) {
  const known = placed.get(parts), lang = getLang();
  if (known?.lang === lang) return known.names;
  const alike = new Map(), names = new Map();
  for (const { id, params } of parts) {
    const name = shapeName(params);
    if (alike.has(name)) alike.get(name).push(id); else alike.set(name, [id]);
  }
  for (const [name, ids] of alike) ids.forEach((id, i) => names.set(id, ids.length > 1 ? `${name} ${num(i + 1)}` : name));
  placed.set(parts, { lang, names });
  return names;
}
/** The name of a part in the project or its layout. */
export const partName = (project, layout, id) => placedNames(project.parts).get(id) ?? shapeName(layout.parts.find((p) => p.id === id).params);

const isSame = (a, b) => a[0] === b[0] && a[1] === b[1];
export const isReducerAt = ({ params, cells }, cell) => params.shape === 'reducer' && cells.some((c) => isSame(c, cell));
/** The reducer between the two routes of a junction, or undefined: it has the cell of the junction, or lies beside it. */
export function reducerAt(layout, { cell, lines }) {
  const ids = lines.map((line) => line.route), near = ([c, r]) => Math.abs(c - cell[0]) + Math.abs(r - cell[1]) === 1;
  const own = layout.parts.filter(({ from }) => from.wider !== undefined && ids.includes(from.wider) && ids.includes(from.narrower));
  return own.find((part) => isReducerAt(part, cell)) ?? own.find((part) => part.cells.some(near));
}

/** What stands over a junction: whether something can be chosen there, or joins, or not. */
export function junctionName({ kind, cell }) {
  return t(kind === 'overlap' ? 'pjNoJoin' : kind === 'X' || kind === 'crossing' ? 'pjCrossing' : 'pjJunction', placeOf(cell));
}

/** Four names at most, and how many others there are. */
const shortened = (names) => (names.length > MOST_NAMES ? [...names.slice(0, MOST_NAMES - 1), t('pjOthers', { n: num(names.length - MOST_NAMES + 1) })] : names);
export const listNames = (names) => shortened(names).join(', ');
/** For a sentence about {a} and {b}: the last name is {b}. */
function pairOf(names) {
  const short = shortened(names);
  return { a: short.slice(0, -1).join(', ') || short[0], b: short.at(-1) };
}
/** "at the top, on the left or on the right": any one of them will do. */
export function anyOf(words) {
  return words.length > 1 ? t('pjOr', { a: words.slice(0, -1).join(', '), b: words.at(-1) }) : words[0] ?? '';
}

/** A problem as a sentence: what is wrong, with whom and where. */
export function problemText(project, layout, { kind, routes, parts, at, sides, what, why }) {
  const placed = parts.filter((id) => project.parts.some((p) => p.id === id)).map((id) => partName(project, layout, id));
  const lines = routes.map((id) => routeName(layout, id)), names = [...lines, ...placed], place = placeOf(at);
  if (kind === 'overlap') return names.length > 1 ? t('pjOverlap', { ...pairOf(names), ...place }) : t('pjOverlapSelf', { a: names[0], ...place });
  if (kind === 'board') return t('pjOff', { a: names[0], side: t(SIDES[sides[0]]), ...place });
  if (kind === 'bridge') return t('pjNoBridge', { a: lines[0], why: whyText(why), ...place });
  if (kind === 'turn') return t(what.includes('turn') ? 'pjNoTurn' : 'pjNoCross', { a: listNames(lines), side: anyOf(sides.map((side) => t(SIDES[side]))), ...place });
  if (!what.includes('wall')) return t('pjMismatch', { ...pairOf(names), what: what.map((x) => t(FIT[x])).join(', '), ...place });
  // the part with the open end comes first, then the one with the wall
  const [ends, wall] = parts.map((id) => project.parts.some((p) => p.id === id) && partName(project, layout, id));
  const others = ends ? lines : lines.slice(1), b = wall || listNames(others);
  return b ? t('pjWall', { a: ends || lines[0], b, ...place }) : t('pjWallSelf', { a: lines[0], ...place });
}
/** The cell of the later drawn route next to the junction in which it ends. */
function nextCell(layout, { cell, lines }) {
  const { stretches } = layout.routes.find((r) => r.id === lines[1].route), first = stretches[0], to = isSame(first.from, cell) ? first.to : stretches.at(-1).from;
  return cell.map((n, axis) => n + Math.sign(to[axis] - n));
}
const FIXES = { corner: 'pjFixCorner', end: 'pjFixEnds', extra: 'pjFixExtra' };
/** What would help where two widths do not fit, or null. */
export function adviceText({ routes, settings }, layout, { advice, cells }) {
  if (!advice) return null;
  const { kind, route, cells: missing } = advice;
  if (kind !== 'room') return t('pjFix', { list: t(FIXES[kind]) });
  // The wider route can meet others at both ends. Its problem lies in the cell where the two meet, alone or with the next
  // one on the route that does not have that cell, and no reducer is there. Routes of one width need none.
  const widthOf = (id) => routes.find((r) => r.id === id).width ?? settings.width, has = (cell) => cells.some((c) => isSame(c, cell));
  const joints = layout.junctions.filter(({ kind, lines, cell }) => kind === 'line' && has(cell) && lines.some((l) => l.route === route) && lines.some((l) => widthOf(l.route) !== widthOf(route)));
  const joint = joints.find((j) => (cells.length === 1 || has(nextCell(layout, j))) && !reducerAt(layout, j)) ?? joints[0];
  const narrower = joint.lines.find((l) => l.route !== route).route;
  return t(missing === 1 ? 'pjNoRoom1' : 'pjNoRoomN', { a: routeName(layout, route), b: routeName(layout, narrower), n: num(missing) });
}
