// Is a channel wide enough for these cables, which size would be, and what the list of cables accepts.
// The rule, at the narrowest place: the cables take up at most 45 % of the space, seen as a cross-section, and the
// thickest one is at least 1 mm thinner than the space is wide and high. It is a rule of thumb about space, not about
// electrical load or heat. A smaller size is offered as a saving, and a size that would cost a route a part never is.
// No page, no storage and no clock here: whoever asks for a search says whether it may go on.
import { BASE_HEIGHT, EXIT_HALF, armWidth, channelLayout, clampParams, reducerPatch, wallCells, wallJoints } from '../geometry.js';
import { derive, prune } from './layout.js';
import { passageOf } from './layout/shapes.js';
import { setRoute } from './project.js';

/** What can be added, with its usual thickness in mm: the upper end of what data sheets give. The ids are stored in
 *  browsers: never change one. */
export const KINDS = [
  { id: 'usb', size: 4.5 },
  { id: 'network', size: 7 },
  { id: 'hdmi', size: 7.5 },
  { id: 'displayport', size: 6 },
  { id: 'flat', size: 6.5 }, // counts as a round one as thick as its wider side
  { id: 'round', size: 8 },
  { id: 'strip', size: 10.5 },
  { id: 'other', size: null },
];
/** The thickness of a cable in mm, the number of one kind, and the entries of a list. */
export const SIZES = { min: 1, max: 30 }, COUNTS = { min: 1, max: 50 }, MOST = 20;
/** The share of the space that cables may take up, in whole percent. */
export const FULL = 45;
/** The search for a route: how long after the last change it starts, and how long it may take. */
export const WAIT_MS = 400, SEARCH_MS = 1000;

const PLAY = 1;                          // mm between the thickest cable and the walls
const STEP = BASE_HEIGHT / 4, TOP = 60;  // mm, the wall heights that are tried
const WIDEST = 6;                        // cells
const LEAST_OVER_FLOOR = 5;              // mm of wall, the limit of clampParams
const POST = 2.3;                        // mm of a post of a hub beside its wall: `Rp` in web/geometry/channels.js
const LONGEST = 2000;                    // characters of a kept list: more is damage, and is not even parsed
const TINY = 1e-9;

// ---------------- the list ----------------
const isWithin = (n, { min, max }) => n >= min && n <= max;
const isSize = (n) => Number.isFinite(n) && isWithin(n, SIZES);
const isCount = (n) => Number.isInteger(n) && isWithin(n, COUNTS);
const rounded = (size) => Math.round(size * 100) / 100;

/** The cables that a kept text stands for. The text can be anything, also null; an entry that nobody could have made is
 *  left out, and the others stay. */
export function readCables(text) {
  if (typeof text !== 'string' || text.length > LONGEST) return [];
  let kept;
  try { kept = JSON.parse(text); } catch { return []; }
  if (!Array.isArray(kept)) return [];
  return kept.flatMap((entry) => {
    const { kind, size, count } = entry ?? {};
    return KINDS.find((k) => k.id === kind) && isSize(size) && isCount(count) ? [{ kind, size: rounded(size), count }] : [];
  }).slice(0, MOST);
}
export const writeCables = (cables) => JSON.stringify(cables.map(({ kind, size, count }) => ({ kind, size: rounded(size), count })));

/** A typed thickness, with comma or point, or null when it is not allowed. */
export function sizeFrom(text) {
  const typed = text.trim(), size = /^\d+(?:[.,]\d*)?$/.test(typed) ? Number(typed.replace(',', '.')) : NaN;
  return isSize(size) ? rounded(size) : null;
}
/** A typed number of cables, or null when it is not allowed. */
export function countFrom(text) {
  const typed = text.trim(), count = /^\d+$/.test(typed) ? Number(typed) : NaN;
  return isCount(count) ? count : null;
}
/** The rows with one more cable of a kind, or null when that needs a row more than a list can have. Other fields of a
 *  row stay. A cable without a usual thickness always gets a row of its own. */
export function addCable(rows, kind) {
  const { size } = KINDS.find((k) => k.id === kind);
  const place = size === null ? -1 : rows.findIndex((row) => row.kind === kind && row.size === size && row.count < COUNTS.max);
  if (place >= 0) return rows.map((row, i) => (i === place ? { ...row, count: row.count + 1 } : row));
  return rows.length < MOST ? [...rows, { kind, size, count: 1 }] : null;
}

// ---------------- the rule ----------------
/** What a list comes to: the cross-section of all cables in mm², and the thickest one. */
const loadOf = (cables) => ({
  area: cables.reduce((sum, { size, count }) => sum + count * (Math.PI / 4) * size ** 2, 0),
  thickest: Math.max(...cables.map((c) => c.size)),
});
/** `space`: { width, height } in mm, `area` in mm² when its corners are cut. `share` in percent, not rounded; `side`: the
 *  smaller side of the space. */
function judge({ width, height, area = width * height }, load) {
  const side = Math.min(width, height);
  if (side <= TINY) return { enough: false, percent: null, why: ['thick'], share: Infinity, side };
  const share = (100 * load.area) / area, isFull = share > FULL + TINY, isThick = load.thickest > side - PLAY + TINY;
  const percent = isFull ? Math.max(FULL + 1, Math.round(share)) : Math.round(share); // the limit is never shown as too full
  return { enough: !isFull && !isThick, percent, why: [...(isFull ? ['full'] : []), ...(isThick ? ['thick'] : [])], share, side };
}
const failsThickest = ({ why }) => why.includes('thick');

// ---------------- the space in a part ----------------
// `q`: limited parameters
const ARMS = { T: ['A', 'B', 'C'], X: ['A', 'B', 'C', 'D'] };
const lowerWall = (q) => Math.min(q.H0, q.H1);
/** The cells at the narrowest place of a part, which is what a suggestion sets. */
function narrowestOf(q) {
  if (ARMS[q.shape]) return Math.min(...ARMS[q.shape].map((arm) => armWidth(q, arm)));
  return q.shape === 'reducer' ? q.narrowUnits : q.widthUnits;
}
function spaceOf(q, cells = narrowestOf(q)) {
  const beside = q.shape === 'hub' ? q.wallThickness + POST : q.edgeGap + q.wallThickness;
  return {
    width: cells * q.pitch - 2 * beside,
    height: q.shape === 'bridge' ? passageOf(q.H0, q.crossHeight, q.floorThickness) : lowerWall(q) - q.floorThickness,
  };
}
/** Gives a function (joint) -> is one of the two cells beside it open on its wall? For the shapes with `exitsJ`. */
function besideOpenCell(q) {
  if (q.shape === 'L') {
    const { runs } = channelLayout(q), arms = [{ run: runs[0], from: 0, count: q.armA }, { run: runs.at(-1), from: q.armA, count: q.armB }];
    return ({ rot, y, s }) => {
      const { run, from, count } = arms.find((arm) => arm.run.rot === rot), after = Math.round((y - run.grid) / q.pitch), opens = s < 0 ? q.opensL : q.opensR;
      return [after - 1, after].some((cell) => cell >= 0 && cell < count && opens[from + cell] === '1');
    };
  }
  const opened = wallCells(q).filter((_, i) => q.opensJ[i] === '1');
  return ({ rot, s, x, yw }) => opened.some((cell) => cell.rot === rot && cell.s === s && Math.abs(Math.hypot(cell.x - x, cell.yw - yw) - q.pitch / 2) < 0.5);
}
/** Does a part have a side exit with a wall around it? Beside an open cell, or the open corner of a straight, it has none. */
function hasExit(q) {
  if (q.exitsJ.includes('1')) {
    const isBesideOpen = besideOpenCell(q);
    return wallJoints(q).some((joint, i) => q.exitsJ[i] === '1' && !isBesideOpen(joint));
  }
  return [['left', q.exitsL, q.opensL], ['right', q.exitsR, q.opensR]].some(([side, exits, opens]) => {
    const isOpen = (cell) => opens[cell] === '1' || (q.cornerEnd === side && cell === q.lengthUnits - 1);
    return [...exits].some((digit, i) => digit === '1' && !isOpen(i) && !isOpen(i + 1));
  });
}
/** Do the cables pass the side exits of these parts? All exits are equally wide, so the lowest one decides. */
function exitsOf(parts, load) {
  const heights = parts.filter(hasExit).map((q) => lowerWall(q) - q.floorThickness - q.openHeight);
  if (!heights.length) return null;
  const width = 2 * EXIT_HALF, height = Math.min(...heights), judged = judge({ width, height, area: width * height - 4 }, load);
  return { thickest: !failsThickest(judged), all: judged.enough };
}

// ---------------- the search ----------------
const HEIGHTS = Array.from({ length: Math.floor(TOP / STEP) }, (_, i) => +((i + 1) * STEP).toFixed(2));
const isSameHeight = (a, b) => Math.abs(a - b) < 0.005;

/** The smallest sizes that are enough: { suggestions, blocked, largest }.
 *  `now`: the present size judged; `size`: its { width, height }; `widest`: cells; `floor`: mm.
 *  `tryOut(width, height)` gives { judged, lost, more }: the size judged, the part it would cost or null, and what a
 *  suggestion says besides. It is asked once for each size, and only after `goOn()` said true. */
function search({ now, size, widest, floor, load, tryOut, goOn }) {
  const tried = new Map();
  let isStopped = false;
  const firstGood = (sizes) => {
    for (const [width, height] of sizes) {
      const key = `${width} ${height}`;
      if (!tried.has(key)) {
        isStopped ||= !goOn();
        if (isStopped) return null;
        tried.set(key, { width, height, ...tryOut(width, height) });
      }
      const result = tried.get(key);
      if (result.judged.enough && !result.lost) return result;
    }
    return null;
  };
  // the present height is tried as it is, also where it is a step by all but a rounding. When it is enough, only less helps
  const widths = Array.from({ length: widest }, (_, i) => i + 1).filter((w) => !now.enough || w < size.width);
  const heights = HEIGHTS.filter((h) => h >= floor + LEAST_OVER_FLOOR - TINY).map((h) => (isSameHeight(h, size.height) ? size.height : h))
    .filter((h) => !now.enough || h < size.height);
  const found = [firstGood(widths.map((w) => [w, size.height])), firstGood(heights.map((h) => [size.width, h]))].filter(Boolean);
  if (!found.length && !now.enough) {
    const both = firstGood(heights.flatMap((h) => widths.map((w) => [w, h])));
    if (both) found.push(both);
  }
  if (isStopped) return { suggestions: null, blocked: null, largest: null };

  const suggestions = found.map(({ width, height, judged, more }) => ({ width, height, percent: judged.percent, ...more }));
  if (now.enough || found.length) return { suggestions, blocked: null, largest: null };
  const results = [...tried.values()], blocked = results.find((r) => r.judged.enough)?.lost ?? null;
  return { suggestions, blocked, largest: blocked ? null : largestOf([now, ...results.filter((r) => !r.lost).map((r) => r.judged)], load) };
}
/** The one with the most room, when none is enough. `thick`: the thickest cable alone is in the way. */
function largestOf(all, { thickest }) {
  const { percent, why } = all.reduce((best, judged) => (judged.share < best.share - TINY ? judged : best));
  return { percent, thick: why.includes('full') ? null : { size: thickest, needs: thickest + PLAY } };
}

// ---------------- a part ----------------
/** What makes the narrowest place of a part this wide. */
function widthPatch(q, width) {
  if (q.shape === 'reducer') return reducerPatch(q, 'narrowUnits', width);
  if (!ARMS[q.shape]) return { widthUnits: width };
  const least = narrowestOf(q), patch = {};
  for (const arm of ARMS[q.shape]) {
    const present = armWidth(q, arm), next = present === least ? width : Math.max(present, width);
    if (arm === 'A') patch.widthUnits = next;
    else patch[`width${arm}`] = next === patch.widthUnits ? 0 : next; // 0: as wide as arm A
  }
  return patch;
}
/** What makes the lower end of a part this high; the other end of a ramp gets at least the same. */
function heightPatch(q, height) {
  const at = (end) => (q.heightMode === 'mult' ? { [`heightMult${end}`]: Math.round(height / STEP) / 4 } : { [`wallHeight${end}`]: height });
  if (q.shape !== 'ramp') return at('');
  const [low, high, highWall] = q.H0 <= q.H1 ? ['', 'End', q.H1] : ['End', '', q.H0];
  return { ...at(low), ...(highWall < height && at(high)) };
}
const WIDEST_OF = { hub: 3, reducer: WIDEST - 1 };

/** The whole advice for a part, or null for an empty list. A suggestion has `patch`: what the parameters become. */
export function partAdvice(params, cables) {
  if (!cables.length) return null;
  const q = clampParams(params), size = { width: narrowestOf(q), height: lowerWall(q) }, space = spaceOf(q), load = loadOf(cables), now = judge(space, load);
  const tryOut = (width, height) => {
    const patch = { ...(width !== size.width && widthPatch(q, width)), ...(height !== size.height && heightPatch(q, height)) };
    // from the parameters as given, because that is what a change of the page starts from
    return { judged: judge(spaceOf(clampParams({ ...params, ...patch })), load), lost: null, more: { patch } };
  };
  return {
    now: verdictOf(space, now), exits: exitsOf([q], load),
    ...search({ now, size, widest: WIDEST_OF[q.shape] ?? WIDEST, floor: q.floorThickness, load, tryOut, goOn: () => true }),
  };
}
/** `at`: the part that decides; `raise`: the reducer to raise first. */
const verdictOf = ({ width, height }, { enough, percent, why }, at = null, raise = null) => ({ enough, percent, space: { width, height }, why, at, raise });

// ---------------- a route ----------------
/** Does a route go through this part? A reducer in which it is the narrower one counts, whoever has the shared cell. */
const isPartOf = (id) => ({ from }) => !!from.routes?.includes(id) || from.narrower === id;
function sizeOfRoute({ routes, settings }, id) {
  const route = routes.find((r) => r.id === id);
  return { width: route.width ?? settings.width, height: route.wallHeight ?? settings.wallHeight };
}
/** The parts that a route goes through, by row and then column, with the space it has there: [{ part, q, space, wider }].
 *  `wider`: the other route of a reducer in which this one is the narrower, else null. */
function partsOfRoute(project, id, { width }) {
  return derive(project).parts.filter(isPartOf(id))
    .sort((a, b) => a.cell[1] - b.cell[1] || a.cell[0] - b.cell[0])
    .map((part) => {
      // a turn has one width; in all others it is that of this route, which in such a reducer is the narrow end
      const q = clampParams(part.params), isTurn = q.shape === 'L' || q.cornerEnd !== 'none';
      return { part, q, space: spaceOf(q, isTurn ? undefined : width), wider: part.from.narrower === id ? part.from.wider : null };
    });
}
/** Does `a` decide rather than `b`, which comes before it? */
function isWorse({ judged: a }, { judged: b }) {
  if (failsThickest(a) !== failsThickest(b)) return failsThickest(a);
  if (failsThickest(a) && Math.abs(a.side - b.side) > TINY) return a.side < b.side;
  return a.share > b.share + TINY;
}
/** A route judged at each of its parts: { size, plain, places, worst }. `plain`: the space of its channel without anything
 *  else; `worst`: the place that decides. */
function judgeRoute(project, id, load) {
  const size = sizeOfRoute(project, id), { wallThickness, floorThickness } = project.settings;
  const plain = spaceOf(clampParams({ widthUnits: size.width, wallHeight: size.height, wallThickness, floorThickness }));
  const places = partsOfRoute(project, id, size).map((place) => ({ ...place, judged: judge(place.space, load) }));
  // a route without any part, because its only turn cannot be made, counts as its plain channel
  const worst = places.length ? places.reduce((a, b) => (isWorse(b, a) ? b : a)) : { part: null, space: plain, judged: judge(plain, load) };
  return { size, plain, places, worst };
}

/** The present channel of a route: { now, exits }, or null for an empty list. */
export function routeVerdict(project, routeId, cables) {
  if (!cables.length) return null;
  const load = loadOf(cables), { size, plain, places, worst } = judgeRoute(project, routeId, load), { part, space, judged } = worst;
  const isLess = space.width < plain.width - TINY || space.height < plain.height - TINY;
  // raising this route alone does not help where the reducer is lower than it, or too low for the thickest cable
  const low = places.filter((p) => p.wider !== null && !p.judged.enough && (p.q.H0 < size.height - TINY || load.thickest > p.space.height - PLAY + TINY));
  const raised = low.length ? low.reduce((a, b) => (b.q.H0 < a.q.H0 - TINY ? b : a)) : null;
  return {
    now: verdictOf(space, judged, isLess ? { part: part.id, shape: part.params.shape, cell: [...part.cell] } : null,
      raised && { part: raised.part.id, cell: [...raised.part.cell], route: raised.wider }),
    exits: exitsOf(places.map((p) => p.q), load),
  };
}

/** The sizes for a whole route, or null for an empty list. A suggestion has `problems`, the number of new ones, and
 *  `lost`, the number of stored edits that go with it. `goOn` is asked before each size; once it says false nothing more is
 *  tried, and all three results are null. */
export function routeSuggestions(project, routeId, cables, goOn = () => true) {
  if (!cables.length) return null;
  const load = loadOf(cables), { size, worst } = judgeRoute(project, routeId, load), newIn = comparedWith(project, routeId);
  // only what is said of a size is kept, so its project and layout can go
  const tryOut = (width, wallHeight) => {
    const next = setRoute(project, routeId, { width, wallHeight }), { problems, lost } = newIn(derive(next));
    return { judged: judgeRoute(next, routeId, load).worst.judged, lost, more: { problems, lost: prune(next, project).dropped.length } };
  };
  return search({ now: worst.judged, size, widest: WIDEST, floor: project.settings.floorThickness, load, tryOut, goOn });
}

// ---------------- new problems ----------------
const cellKey = (cell) => cell.join();
/** The crossings whose bridge is asked for and cannot be made: cell -> junction. */
const refusedIn = ({ junctions }) => new Map(junctions.filter((j) => j.choice !== 'joined' && j.options[j.choice]?.possible === false).map((j) => [cellKey(j.cell), j]));
/** Problems with one name count as the same. A turn stays in its cell; others can move with a width. */
const nameOf = ({ kind, at, routes, what }) => (kind === 'turn' ? `${kind} ${at} ${routes}` : `${kind} ${routes} ${what}`);

/** Compares layouts with the present one of a project: gives a function layout -> { problems, lost }, the number of problems
 *  that are not there now, and the first bridge, turn or crossing that the route loses: { kind, at }, or null. */
function comparedWith(project, routeId) {
  const present = derive(project), refusedNow = refusedIn(present), had = new Map(), { cols, rows } = project.board;
  for (const problem of present.problems) had.set(nameOf(problem), (had.get(nameOf(problem)) ?? 0) + 1);
  const hadParts = present.parts.some(isPartOf(routeId));
  const isMissing = ({ kind }) => kind === 'bridge' || kind === 'turn';
  const isLoss = (problem) => isMissing(problem) && problem.routes.includes(routeId);
  // a route can also lie whole in the block of a turn of others
  const ownPoints = new Set(project.routes.find((r) => r.id === routeId).points.map(cellKey));
  const isOver = (problem) => isMissing(problem) && problem.cells.some((cell) => ownPoints.has(cellKey(cell)));
  const lossOf = ({ kind, what }, at) => ({ kind: what.includes('crossing') ? 'crossing' : kind, at: [...at] });
  // the place of a problem is on the board, also when its crossing is not
  const onBoard = ([column, row]) => [Math.min(cols - 1, column), Math.min(rows - 1, row)];
  /** Is a refused crossing one of this bridge? Its cells can also hold one of another bridge beside it. */
  const isHeld = ({ cell, choice, lines }, { routes, at }) => {
    const { route, along } = lines[choice === 'first' ? 0 : 1], [column, row] = onBoard(cell);
    const isInRow = row === at[1], isInColumn = column === at[0];
    return routes.includes(route) && (along === 'row' ? isInRow : along === 'column' ? isInColumn : isInRow || isInColumn);
  };
  return ({ problems, junctions, parts }) => {
    const refused = refusedIn({ junctions }), left = new Map(had);
    let count = 0, lost = null;
    for (const problem of problems) {
      let { at } = problem;
      if (problem.kind === 'bridge') {
        // crossings close together are one bridge with one problem, so the crossings are compared and not the problems
        const gone = problem.cells.map(cellKey).filter((key) => refused.has(key) && !refusedNow.has(key)).map((key) => refused.get(key))
          .filter((junction) => isHeld(junction, problem));
        if (!gone.length) continue;
        at = (gone.find((j) => j.lines.some((line) => line.route === routeId)) ?? gone[0]).cell;
      } else {
        const name = nameOf(problem), known = left.get(name) ?? 0;
        if (known) { left.set(name, known - 1); continue; }
      }
      count++;
      if (!lost && isLoss(problem)) lost = lossOf(problem, at);
    }
    // without any part nothing is left that could be too narrow, also when the problem itself is there already
    if (!lost && hadParts && !parts.some(isPartOf(routeId))) {
      const reason = problems.find(isLoss) ?? problems.find(isOver);
      if (reason) lost = lossOf(reason, reason.at);
    }
    return { problems: count, lost };
  };
}
