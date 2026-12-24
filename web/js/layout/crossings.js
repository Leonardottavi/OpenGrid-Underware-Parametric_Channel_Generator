// The cells in which two or more lines meet, and what each choice there gives or would give.
// A choice that is not made is worked out on the spot: the lines of the cell are looked at as if they went that way,
// and only the stretches that then run through the cell are shared out anew. Nothing is stored for it.
import { SIDES, axisOf, byNumber, cellOf, highSide } from './grid.js';
import { canBuild, canJoin, isCrossing, isStraight, meetingOf } from './lines.js';
import { shownPassage } from './shapes.js';
import { armAt, measureBridge, noteArm, shareOut, stretchOn, stretchThrough } from './stretches.js';

const REASONS = ['noBefore', 'noAfter', 'wide', 'high', 'low', 'many', 'notStraight', 'noCell', 'sameSide'];
export const inOrder = (why) => REASONS.filter((reason) => why.includes(reason));
const possible = (passage = null) => ({ possible: true, why: [], passage });
const impossible = (...why) => ({ possible: false, why: inOrder(why), passage: null });

/** The plan as it is, but for one cell: `meeting` joins its lines (null: none), and `below` goes under `over`. */
const asIf = (view, key, meeting, below = null, over = null) => ({
  at: view.at,
  meeting: (pass) => (pass.key === key ? meeting : view.meeting(pass)),
  over: (pass) => (pass.key === key ? (pass === below ? over : null) : view.over(pass)),
});

/** `below` under `over`, the two lines of a crossing. */
function bridgeOption(below, over, { view, arms, settings }) {
  const seen = asIf(view, below.key, null, below, over);
  const bridge = shareOut(stretchThrough(below, seen), seen).bridges.find((b) => b.crossings.some((c) => c.pass === below));
  // the line above is one stretch now, so other blocks can get an arm on it; past its ends the arms are those there are
  const above = stretchThrough(over, seen), { gaps } = shareOut(above, seen), armsAbove = new Map();
  for (const [{ meeting, side }, takes] of [[above.low, gaps[0].lowTakes], [above.high, gaps.at(-1).highTakes]]) {
    if (takes) noteArm(armsAbove, meeting, side, meeting.taken.map((was, s) => was || s === side));
  }
  const isOn = (key, axis) => cellOf(key)[axis] >= gaps[0].from && cellOf(key)[axis] <= gaps.at(-1).to;
  measureBridge(bridge, seen, (crossing, key, axis) => armAt(crossing.over === over && isOn(key, axis) ? armsAbove : arms, key, axis), settings.floorThickness);
  return bridge.why.length ? impossible(...bridge.why) : possible(shownPassage(below.line.height, bridge.crossHeight, settings.floorThickness));
}
/** The bridge that is chosen, as it was built. */
const builtOption = ({ bridge }) => (bridge.part ? possible(bridge.part.passage) : impossible(...bridge.why));

function joinedOption(passes, { view }) {
  if (!canJoin(passes)) return impossible('sameSide');
  const meeting = meetingOf(passes);
  if (meeting.kind !== 'X') return possible();
  const seen = asIf(view, passes[0].key, meeting);
  const getsCell = (side) => {
    const { gaps } = shareOut(stretchOn(meeting.arms[side].pass, side, seen), seen);
    return side === highSide(axisOf(side)) ? gaps[0].lowTakes : gaps.at(-1).highTakes;
  };
  return canBuild(meeting, SIDES.map(getsCell)) ? possible() : impossible('noCell');
}

function kindOf(passes, choice) {
  if (choice !== 'joined') return 'crossing';
  if (!canJoin(passes)) return 'overlap';
  const { kind } = meetingOf(passes);
  return kind === 'joint' ? 'line' : kind;
}
/** `world`: { view, arms, settings }, as the layout has them. */
export function junctionsOf(passesAt, world) {
  const keys = [...passesAt.keys()].filter((key) => passesAt.get(key).length > 1).sort(byNumber);
  return keys.map((key) => {
    const passes = passesAt.get(key), below = passes.find((p) => p.over), crossing = isCrossing(passes), cell = cellOf(key);
    const under = (pass, over) => (pass === below ? builtOption(pass) : bridgeOption(pass, over, world));
    const choice = !below ? 'joined' : ['first', 'second'][passes.indexOf(below)] ?? 'other';
    return {
      id: `junction@${cell}`, cell, kind: kindOf(passes, choice), choice,
      lines: passes.map((p) => ({ route: p.line.id, along: isStraight(p) ? (axisOf(p.ahead) ? 'column' : 'row') : null })),
      options: {
        joined: joinedOption(passes, world),
        first: crossing ? under(passes[0], passes[1]) : impossible('notStraight'),
        second: crossing ? under(passes[1], passes[0]) : impossible('notStraight'),
      },
    };
  });
}
