// What the things on the plan are called, and problems and choices as sentences. The plan, the panel and what is read
// aloud use the same words. No page here: names go out as text, and the caller writes them as text.
// Columns and rows count from 0 in a project and from 1 for a person.
import { SHAPES } from './parts.js';
import { t } from './i18n.js';
import { num } from './controls.js';

const MOST_NAMES = 4; // in one sentence
const SIDES = { left: 'pjOffLeft', right: 'pjOffRight', top: 'pjOffTop', bottom: 'pjOffBottom' };
const FIT = { width: 'pjInWidth', height: 'pjInHeight', align: 'pjInAlign' };
const WHY = {
  noBefore: 'pjWhyBefore', noAfter: 'pjWhyAfter', wide: 'pjWhyWide', high: 'pjWhyHigh', low: 'pjWhyLow', many: 'pjWhyMany',
  notStraight: 'pjWhyStraight', noCell: 'pjWhyCell', sameSide: 'pjWhySame',
};

export const placeOf = ([column, row]) => ({ c: num(column + 1), r: num(row + 1) });
/** Every reason why a choice at a crossing is not possible, one sentence after the other. */
export const whyText = (why) => why.map((code) => t(WHY[code])).join(' ');

export const routeName = (layout, id) => t('pjRouteN', { n: num(layout.routes.find((r) => r.id === id).number) });
/** A part placed by hand, with a number when there are more of its shape. A part of a route is called by its shape: its
 *  id begins with it. */
export function partName(project, id) {
  const part = project.parts.find((p) => p.id === id);
  if (!part) return t(SHAPES[id.slice(0, id.indexOf('@'))].label);
  const alike = project.parts.filter((p) => p.params.shape === part.params.shape), name = t(SHAPES[part.params.shape].label);
  return alike.length > 1 ? `${name} ${num(alike.indexOf(part) + 1)}` : name;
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
function anyOf(words) {
  return words.length > 1 ? t('pjOr', { a: words.slice(0, -1).join(', '), b: words.at(-1) }) : words[0] ?? '';
}

/** A problem as a sentence: what is wrong, with whom and where. */
export function problemText(project, layout, { kind, routes, parts, at, sides, what, why }) {
  const placed = parts.filter((id) => project.parts.some((p) => p.id === id)).map((id) => partName(project, id));
  const lines = routes.map((id) => routeName(layout, id)), names = [...lines, ...placed], place = placeOf(at);
  if (kind === 'overlap') return names.length > 1 ? t('pjOverlap', { ...pairOf(names), ...place }) : t('pjOverlapSelf', { a: names[0], ...place });
  if (kind === 'board') return t('pjOff', { a: names[0], side: t(SIDES[sides[0]]), ...place });
  if (kind === 'bridge') return t('pjNoBridge', { a: lines[0], why: whyText(why), ...place });
  if (kind === 'turn') return t(what.includes('turn') ? 'pjNoTurn' : 'pjNoCross', { a: listNames(lines), side: anyOf(sides.map((side) => t(SIDES[side]))), ...place });
  if (!what.includes('wall')) return t('pjMismatch', { ...pairOf(names), what: what.map((x) => t(FIT[x])).join(', '), ...place });
  // the part with the open end comes first, then the one with the wall
  const [ends, wall] = parts.map((id) => project.parts.some((p) => p.id === id) && partName(project, id));
  const others = ends ? lines : lines.slice(1), b = wall || listNames(others);
  return b ? t('pjWall', { a: ends || lines[0], b, ...place }) : t('pjWallSelf', { a: lines[0], ...place });
}
