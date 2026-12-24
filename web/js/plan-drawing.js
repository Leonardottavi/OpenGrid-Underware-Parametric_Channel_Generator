// The picture of the plan: board, parts, marks, problems, selection, preview and cursor, each in a layer of its own.
// It is told what to show and listens to nothing. Everything about a part comes from the layout; here it only becomes
// lines. One cell is 28 units, which are mm. A size in px stays the same at every zoom: thin lines do not scale, and signs
// stand in a group that the style sheet scales back.
import { placement } from './layout.js';
import { bandOf } from './layout/lines.js';
import { shapeOf } from './plan-shapes.js';
import { SHAPES } from './parts.js';

const NS = 'http://www.w3.org/2000/svg';
export const CELL = 28;
const CROSS = 3, MARGIN = 2;     // units; cells around the board
const SMALL_CELL = 20;           // px: below it a badge would hide what it stands on
const TICK_CELL = 14;           // px: below it the ends of an exit have no ticks
const MANY_NUMBERS = 24;         // px: from here on every column and row has its number
const SIGN = 22;                 // px, signs that are closer become one
const PATTERN_KINDS = ['overlap', 'board', 'match', 'bridge', 'turn'];
/** What is drawn in a badge or a sign, for a middle at 0, 0. */
export const GLYPHS = {
  turn: 'M-4 5V0A4 4 0 0 1 0-4H5', line: 'M-5 0H5', T: 'M-5-3H5M0-3V5', X: 'M-5 0H5M0-5V5', overlap: 'M-2.5-5V5M2.5-5V5',
  underRow: 'M-6 0H6M0-6V-3M0 3V6', underColumn: 'M0-6V6M-6 0H-3M3 0H6',
};
/** The same for the sign of a problem, by its kind. */
export const SIGNS = {
  overlap: 'M-5-5H2V2H-5ZM-2-2H5V5H-2Z', board: 'M0-5H-5V5H5V0M0 0 5.5-5.5M2-5.5H5.5V-2', match: 'M-5-2H5M-5 2H5M3-6-3 6',
  bridge: 'M-5 4V0A5 5 0 0 1-1.8-4.6M1.8-4.6A5 5 0 0 1 5 0V4', turn: 'M-4 6V0H2M-1-3 2 0-1 3M5.5-5V5',
};
const PATTERNS = {
  overlap: 'M-1 9 9-1M-1-1 9 9', board: 'M-1 9 9-1M-1 1 1-1M7 9 9 7', match: 'M2 4h2.4M6 0h2.4M6 8h2.4', bridge: 'M4 0V8', turn: 'M0 6 4 2 8 6',
};
/** The glyph of a junction. The line on top is the one that passes under: it is nearer to the person. */
export function glyphOf({ kind, choice, lines }) {
  if (kind !== 'crossing') return GLYPHS[kind];
  return lines[choice === 'second' ? 1 : 0]?.along === 'column' ? GLYPHS.underColumn : GLYPHS.underRow;
}

function mk(tag, attrs = {}, parent = null) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent?.append(el);
  return el;
}
const middle = ([column, row]) => [(column + 0.5) * CELL, (row + 0.5) * CELL];
const pathThrough = (points) => `M${points.map((p) => middle(p).join(' ')).join('L')}`;
const cellBoxes = (cells) => cells.map(([c, r]) => `M${c * CELL} ${r * CELL}h${CELL}v${CELL}h${-CELL}z`).join('');

// ---------------- outlines of cells ----------------
const WIDE = 4096; // more than there are columns, so that a corner is one number
const cornerKey = (x, y) => (y + 512) * WIDE + x + 512;
const STEPS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // clockwise on the plan
/** The outline of a set of cells as closed lines with a point at each corner only, so that dashes run on. */
export function outlineOf(cells) {
  const inside = new Set(cells.map(([c, r]) => cornerKey(c, r))), from = new Map();
  const has = (c, r) => inside.has(cornerKey(c, r));
  const note = (x, y, way) => { const key = cornerKey(x, y); from.set(key, [...(from.get(key) ?? []), way]); };
  for (const key of inside) {
    const c = (key % WIDE) - 512, r = Math.floor(key / WIDE) - 512;
    if (!has(c, r - 1)) note(c, r, 0);
    if (!has(c + 1, r)) note(c + 1, r, 1);
    if (!has(c, r + 1)) note(c + 1, r + 1, 2);
    if (!has(c - 1, r)) note(c, r + 1, 3);
  }
  const loops = [];
  for (const [start, ways] of from) {
    while (ways.length) {
      let x = (start % WIDE) - 512, y = Math.floor(start / WIDE) - 512, way = ways.shift();
      const points = [[x, y]];
      for (;;) {
        x += STEPS[way][0]; y += STEPS[way][1];
        const next = from.get(cornerKey(x, y));
        if (!next?.length) break; // back at the start
        const turn = [way + 1, way, way + 3].map((w) => w % 4).find((w) => next.includes(w)) ?? next[0]; // two areas that touch at a corner stay two
        next.splice(next.indexOf(turn), 1);
        if (turn !== way) points.push([x, y]);
        way = turn;
      }
      loops.push(`M${points.map(([px, py]) => `${px * CELL} ${py * CELL}`).join('L')}Z`);
    }
  }
  return loops.join('');
}
/** The cells that a route covers: the band of each stretch, with the blocks at its turns. */
export function routeCells({ settings }, route) {
  const inLine = (a, b, c) => (a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1]);
  const points = route.points.filter((p, i, all) => !i || i === all.length - 1 || !inLine(all[i - 1], p, all[i + 1]));
  const line = { width: route.width ?? settings.width, route }, cells = new Map();
  const pieces = (points.length > 1 ? points.slice(1).map((to, i) => [points[i], to]) : [[points[0], points[0]]]).map(([a, b]) => {
    const axis = a[1] === b[1] && a[0] !== b[0] ? 0 : 1, heading = axis ? (b[1] < a[1] ? 0 : 2) : b[0] > a[0] ? 1 : 3;
    return { axis, ends: [a[axis], b[axis]], band: bandOf(line, a[1 - axis], heading) };
  });
  pieces.forEach(({ axis, ends, band }, i) => {
    const reach = [...ends, ...(pieces[i - 1]?.band ?? []), ...(pieces[i + 1]?.band ?? [])];
    for (let along = Math.min(...reach); along <= Math.max(...reach); along++) {
      for (let across = band[0]; across <= band[1]; across++) {
        const cell = axis ? [across, along] : [along, across];
        cells.set(String(cell), cell);
      }
    }
  });
  return [...cells.values()];
}

/** `svg` is the drawing and `sheet` the box around it, which has its size and the numbers of columns and rows. */
export function createDrawing(svg, sheet, rulers) {
  const layer = (name) => mk('g', { class: `pl-${name}`, 'aria-hidden': 'true' }, svg);
  const line = (parent, cls) => mk('path', { class: cls }, parent);

  const defs = mk('defs', {}, svg);
  const patterns = PATTERN_KINDS.map((kind) => {
    const pattern = mk('pattern', { id: `pl-${kind}`, width: 8, height: 8, patternUnits: 'userSpaceOnUse' }, defs);
    mk('path', { class: 'pattern', d: PATTERNS[kind] }, pattern);
    return pattern;
  });
  const board = layer('board'), ground = mk('rect', { x: 0, y: 0 }, board), hairlines = line(board, 'cells'), crosses = line(board, 'crosses');
  const channels = layer('channels'), borders = line(layer('borders'), 'border');
  const placed = layer('placed'), bridges = layer('bridges');
  const over = layer('over'), covered = line(over, 'covered'), bridgeBorders = line(over, 'border'), dotted = line(over, 'dotted');
  const drawnLines = line(layer('lines'), 'drawn');
  const badges = layer('badges'), problems = layer('problems'), selection = layer('selection'), preview = layer('preview'), cursor = layer('cursor');
  const areas = PATTERN_KINDS.map((kind) => [kind, mk('path', { class: 'area', style: `fill: url(#pl-${kind})` }, problems), line(problems, `rim ${kind}`)]);
  const bars = line(problems, 'bar'), outline = line(selection, 'chosen'), handles = mk('g', {}, selection), signs = mk('g', {}, selection);
  const ghost = line(preview, 'ghost'), way = line(preview, 'way'), first = mk('g', {}, preview);
  const corners = [line(cursor, 'under'), line(cursor, 'corner')];

  let size = 0, extent = { x: 0, y: 0, width: 0, height: 0 }, boardKey = '';
  let shown = null, project = null;     // the layout that is drawn, and its project
  let chosen = null, grips = null;      // what is selected, and where its handles are
  let marked = { ids: [], of: null, d: '' }; // parts that look selected, and their outlines in one layout
  let marks = [];                       // badges and signs that can be pressed: { at, junction } or { at, problems }
  const drawn = new Map();              // part id -> { key, el, on, gaps }

  /** A group whose content is in px, with its middle on a point of the plan. */
  function sign([x, y], cls, parent) {
    const g = mk('g', { class: `sign ${cls}`, transform: `translate(${x} ${y})` }, parent);
    return mk('g', { class: 'px' }, g);
  }

  // ---------------- board and size ----------------
  function drawBoard({ cols, rows }) {
    if (boardKey === `${cols} ${rows}`) return;
    boardKey = `${cols} ${rows}`;
    const width = cols * CELL, height = rows * CELL;
    const upright = Array.from({ length: cols + 1 }, (_, i) => i * CELL), level = Array.from({ length: rows + 1 }, (_, i) => i * CELL);
    ground.setAttribute('width', width);
    ground.setAttribute('height', height);
    hairlines.setAttribute('d', [ // the outline has the lines at the edge
      ...upright.slice(1, -1).map((x) => `M${x} 0v${height}`), ...level.slice(1, -1).map((y) => `M0 ${y}h${width}`)].join(''));
    crosses.setAttribute('d', upright.flatMap((x) => level.map((y) => `M${x - CROSS} ${y}h${2 * CROSS}M${x} ${y - CROSS}v${2 * CROSS}`)).join(''));
    for (const [ruler, count] of [[rulers.cols, cols], [rulers.rows, rows]]) {
      ruler.replaceChildren(...Array.from({ length: count }, (_, i) => {
        const number = document.createElement('span');
        number.textContent = String(i + 1);
        number.style.setProperty('--at', i);
        if (i && (i + 1) % 5) number.className = 'between';
        return number;
      }));
    }
  }
  /** The board with two cells around it, or more where something lies further out. */
  function fitExtent({ cols, rows }, layout) {
    let x0 = -MARGIN, y0 = -MARGIN, x1 = cols + MARGIN, y1 = rows + MARGIN;
    for (const { kind, cells } of layout.problems) {
      if (kind !== 'board') continue;
      for (const [c, r] of cells) { x0 = Math.min(x0, c - 1); y0 = Math.min(y0, r - 1); x1 = Math.max(x1, c + 2); y1 = Math.max(y1, r + 2); }
    }
    const next = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    if (Object.keys(next).every((k) => next[k] === extent[k])) return;
    extent = next;
    svg.setAttribute('viewBox', [x0, y0, next.width, next.height].map((n) => n * CELL).join(' '));
    for (const [name, n] of [['--left', -x0], ['--top', -y0], ['--wide', next.width], ['--high', next.height]]) sheet.style.setProperty(name, n);
  }
  /** px for one cell. The parts stay as they are drawn; only what is measured in px is placed anew. */
  function resize(px) {
    size = px;
    sheet.style.setProperty('--cell', `${px}px`);
    sheet.style.setProperty('--unit', CELL / px); // units in one px
    sheet.classList.toggle('small', px < SMALL_CELL);
    sheet.classList.toggle('tiny', px < TICK_CELL);
    sheet.classList.toggle('few', px < MANY_NUMBERS);
    for (const pattern of patterns) pattern.setAttribute('patternTransform', `scale(${CELL / px})`);
    if (shown) { drawSigns(); drawHandles(); }
  }

  // ---------------- parts ----------------
  /** From a part's own plane to the plan. The three numbers of its depth are left out. */
  function planOf(part) {
    const m = placement(part), deep = ['hook', 'holder', 'winder'].includes(part.params.shape) ? 8 : 4;
    return [m[0], m[1], m[deep], m[deep + 1], m[12], m[13]];
  }
  const onPlan = ([a, b, c, d, e, f], [x, y]) => [a * x + c * y + e, b * x + d * y + f];
  /** The symbol of a placed part in the middle of its cells, turned back upright. */
  function drawIcon(part, [a, b, c, d, e, f], parent) {
    const columns = part.cells.map((cell) => cell[0]), rows = part.cells.map((cell) => cell[1]);
    const x = ((Math.min(...columns) + Math.max(...columns) + 1) / 2) * CELL - e, y = ((Math.min(...rows) + Math.max(...rows) + 1) / 2) * CELL - f;
    const g = mk('g', { class: 'sign icon', transform: `matrix(${[a, c, b, d, a * x + b * y, c * x + d * y].join()})` }, parent), px = mk('g', { class: 'px' }, g);
    mk('circle', { r: 12 }, px);
    mk('path', { d: SHAPES[part.params.shape].icon, class: 'glyph', transform: 'scale(.62) translate(-12 -12)' }, px);
  }
  function drawPart(part, shape) {
    const plan = planOf(part), el = mk('g', { 'data-part': part.id, class: 'part', transform: `matrix(${plan.join()})` });
    for (const name of ['wall', 'edge', 'floor', 'rail', 'tick']) if (shape[name]) mk('path', { class: name, d: shape[name] }, el);
    if (!part.fixed) drawIcon(part, plan, el);
    return el;
  }
  /** A part that is as it was keeps its element, so a drag draws what changed and not the whole board. */
  function drawParts(layout) {
    const gone = new Map(drawn);
    for (const part of layout.parts) {
      const text = JSON.stringify(part.params), key = `${part.cell} ${part.turn} ${text}`, old = drawn.get(part.id);
      gone.delete(part.id);
      if (old?.key === key) continue;
      old?.el.remove();
      const shape = shapeOf(text), el = drawPart(part, shape);
      drawn.set(part.id, { key, el, on: false, gaps: shape.gaps.map((ends) => ends.map((p) => onPlan(planOf(part), p))) });
      (part.params.shape === 'bridge' ? bridges : part.fixed ? channels : placed).append(el);
    }
    for (const [id, { el }] of gone) { el.remove(); drawn.delete(id); }
  }
  /** A line where two open ends face each other. Those of a bridge lie on top of it. */
  function drawBorders(layout) {
    const faceKey = ([c, r], side) => cornerKey(c, r) * 4 + side, open = new Map(), under = [], above = [];
    for (const part of layout.parts) for (const { side, cells } of part.openings) {
      if (side === 0 || side === 3) for (const cell of cells) open.set(faceKey(cell, side), part);
    }
    for (const part of layout.parts) for (const { side, cells } of part.openings) {
      if (side === 0 || side === 3) continue;
      const step = side === 1 ? [1, 0] : [0, 1];
      const met = cells.map(([c, r]) => [c + step[0], r + step[1]]).filter((cell) => open.has(faceKey(cell, side === 1 ? 3 : 0)));
      if (!met.length) continue;
      const [c, r] = met[0], long = met.length * CELL - 5, isBridge = [part, open.get(faceKey(met[0], side === 1 ? 3 : 0))].some((p) => p.params.shape === 'bridge');
      (isBridge ? above : under).push(side === 1 ? `M${c * CELL} ${r * CELL + 2.5}v${long}` : `M${c * CELL + 2.5} ${r * CELL}h${long}`);
    }
    borders.setAttribute('d', under.join(''));
    bridgeBorders.setAttribute('d', above.join(''));
  }
  /** The walls that a bridge hides go on as dashes, with the gaps of their exits. */
  function drawCovered(layout) {
    const paths = [], over = layout.parts.filter((p) => p.params.shape === 'bridge'), hidden = new Map(); // cell -> gaps of the part in it
    if (over.length) for (const { id, params, cells } of layout.parts) if (params.shape !== 'bridge') for (const cell of cells) hidden.set(String(cell), drawn.get(id).gaps);
    for (const { cells, turn } of over) for (const cell of cells) {
      const gaps = hidden.get(String(cell));
      if (!gaps) continue;
      const along = turn % 2, across = 1 - along, from = cell[along] * CELL, to = from + CELL; // 0 for X, 1 for Y
      for (const inset of [1.8, CELL - 1.8]) {
        const wall = cell[across] * CELL + inset, dash = (a, b) => { if (b > a) paths.push(along ? `M${wall} ${a}v${b - a}` : `M${a} ${wall}h${b - a}`); };
        const cuts = gaps.filter((ends) => ends.every((p) => Math.abs(p[across] - wall) < 3)).map((ends) => ends.map((p) => p[along]).sort((a, b) => a - b));
        let at = from;
        for (const [a, b] of cuts.sort((m, n) => m[0] - n[0])) { dash(at, Math.min(a, to)); at = Math.max(at, b); }
        dash(at, to);
      }
    }
    covered.setAttribute('d', paths.join(''));
  }

  // ---------------- badges and signs ----------------
  function drawSharp(layout) {
    for (const part of layout.parts) {
      if (!part.sharpForRoom) continue;
      const plan = planOf(part), { at, into } = shapeOf(JSON.stringify(part.params)).corner, [x, y] = onPlan(plan, at);
      const [dx, dy] = [plan[0] * into[0] + plan[2] * into[1], plan[1] * into[0] + plan[3] * into[1]].map((n) => Math.sign(n) * 9);
      mk('path', { class: 'sharp', d: `M0 0H${dx}L0 ${dy}Z` }, sign([x, y], 'inner', badges));
    }
  }
  const placeOf = (problem) => (problem.kind === 'board' ? problem.cells[0] : problem.at);
  /** Problems by the sign they stand under: those closer than a sign is wide are together. */
  function signGroups() {
    const groups = [], near = new Map(), reach = Math.ceil(SIGN / size) - 1;
    for (const problem of shown.problems) {
      const [c, r] = placeOf(problem);
      let group = null;
      for (let dy = -reach; dy <= reach && !group; dy++) for (let dx = -reach; dx <= reach && !group; dx++) {
        if (Math.hypot(dx, dy) * size < SIGN) group = near.get(cornerKey(c + dx, r + dy));
      }
      if (group) { group.problems.push(problem); continue; }
      group = { at: middle([c, r]), problems: [problem] };
      groups.push(group);
      near.set(cornerKey(c, r), group);
    }
    return groups;
  }
  function drawSigns() {
    marks = [];
    badges.replaceChildren();
    drawSharp(shown);
    const taken = new Set(shown.problems.filter((p) => p.kind === 'bridge' || p.kind === 'turn').map((p) => String(p.at)));
    const held = new Set(grips?.list.filter((g) => g.cell).map((g) => String(g.cell))); // an end of the selected route takes the place of the badge
    for (const junction of shown.junctions) {
      const isChosen = chosen?.kind === 'junction' && String(chosen.cell) === String(junction.cell);
      if (taken.has(String(junction.cell)) || held.has(String(junction.cell)) || (!isChosen && (size < SMALL_CELL || junction.kind === 'overlap'))) continue;
      const at = middle(junction.cell), px = sign(at, 'badge', badges);
      mk('circle', { r: 10 }, px);
      mk('path', { class: 'glyph', d: glyphOf(junction) }, px);
      marks.push({ at, junction });
    }
    signs.replaceChildren();
    for (const group of signGroups()) {
      if (grips?.list.some((g) => Math.hypot(g.at[0] - group.at[0], g.at[1] - group.at[1]) * (size / CELL) < SIGN)) group.at = [group.at[0] + CELL / 2, group.at[1] - CELL / 2]; // beside the handle, not under it
      const px = sign(group.at, 'warn', signs), [{ kind }] = group.problems;
      mk('circle', { r: 11 }, px);
      if (group.problems.length === 1) mk('path', { class: 'glyph', d: SIGNS[kind] }, px);
      else mk('text', { y: 4 }, px).textContent = String(group.problems.length);
      marks.push(group);
    }
  }
  function drawProblems(layout) {
    for (const [kind, area, rim] of areas) {
      const of = layout.problems.filter((p) => p.kind === kind);
      area.setAttribute('d', of.map((p) => cellBoxes(p.cells)).join(''));
      rim.setAttribute('d', of.map((p) => outlineOf(p.cells)).join(''));
    }
    bars.setAttribute('d', layout.problems.filter((p) => p.kind === 'turn').flatMap(({ cells, sides }) => {
      const columns = cells.map((cell) => cell[0]), rows = cells.map((cell) => cell[1]);
      const x0 = Math.min(...columns) * CELL, x1 = (Math.max(...columns) + 1) * CELL, y0 = Math.min(...rows) * CELL, y1 = (Math.max(...rows) + 1) * CELL;
      const edges = { top: `M${x0} ${y0}H${x1}`, right: `M${x1} ${y0}V${y1}`, bottom: `M${x0} ${y1}H${x1}`, left: `M${x0} ${y0}V${y1}` };
      return sides.map((side) => edges[side]);
    }).join(''));
  }

  // ---------------- selection ----------------
  function chosenCells() {
    if (chosen.kind === 'route') return routeCells(project, project.routes.find((r) => r.id === chosen.id));
    if (chosen.kind === 'part' || chosen.kind === 'place') return shown.parts.find((p) => p.id === chosen.id).cells;
    return [chosen.cell];
  }
  /** The outlines of the marked parts, each by itself. They are worked out again only when the parts are others. */
  function outlineMarked(ids) {
    if (marked.ids !== ids || marked.of !== shown) {
      const isIn = new Set(ids);
      marked = { ids, of: shown, d: ids.length ? shown.parts.filter((p) => isIn.has(p.id)).map((p) => outlineOf(p.cells)).join('') : '' };
    }
    return marked.d;
  }
  /** Places of the handles: the ends first, because they win over a stretch that is too close to be hit apart. */
  function drawHandles() {
    handles.replaceChildren();
    grips?.list.splice(0);
    if (!grips) return;
    const { stretches } = shown.routes.find((r) => r.id === chosen.id), single = stretches[0], isCell = stretches.length === 1 && String(single.from) === String(single.to);
    const ends = [['start', single.from, -7], ['end', stretches.at(-1).to, 7]].map(([what, cell, by]) => {
      const [x, y] = middle(cell);
      return { what, cell, at: [x, y + (isCell ? by : 0)] }; // both ends of one cell: one above the other
    });
    const isFree = (at) => grips.list.every((g) => Math.hypot(g.at[0] - at[0], g.at[1] - at[1]) * (size / CELL) >= grips.reach);
    grips.list.push(...ends);
    if (!isCell) stretches.forEach(({ from, to }, i) => {
      const [a, b] = [middle(from), middle(to)], at = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (!isFree(at)) return;
      grips.list.push({ what: 'stretch', at, stretch: i });
      const long = 20, wide = i === grips.stretch ? 12 : 6, [w, h] = a[1] === b[1] ? [long, wide] : [wide, long];
      mk('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: 2 }, sign(at, 'grip', handles));
    });
    mk('circle', { r: 7 }, sign(ends[0].at, 'grip', handles));
    mk('rect', { x: -7, y: -7, width: 14, height: 14 }, sign(ends[1].at, 'grip', handles));
  }

  return {
    get extent() { return extent; },
    resize,
    /** The board and its parts. `keepExtent` while something is dragged: the drawing must not move under the pointer. */
    show(nextProject, layout, keepExtent) {
      if (!keepExtent) fitExtent(nextProject.board, layout);
      if (layout === shown && nextProject === project) return;
      const isNew = layout !== shown;
      project = nextProject; shown = layout;
      drawBoard(project.board);
      if (!isNew) return;
      drawParts(layout);
      drawBorders(layout);
      drawCovered(layout);
      drawProblems(layout);
      dotted.setAttribute('d', layout.parts.filter((p) => !p.fixed).map((p) => outlineOf(p.cells)).join(''));
    },
    /** What is selected, and the ids of the parts that only look so. `handlesOf`: null, or the stretch chosen of the route
     *  and how close to a handle a press may be, in px. */
    choose(thing, handlesOf, marks) {
      chosen = thing;
      grips = thing?.kind === 'route' && handlesOf ? { ...handlesOf, list: [] } : null;
      const also = new Set(marks), isChosen = !thing || thing.kind === 'junction' ? () => false
        : thing.kind === 'route' ? (p) => p.from.routes?.includes(thing.id) ?? false : (p) => p.id === thing.id;
      for (const part of shown.parts) {
        const entry = drawn.get(part.id), on = isChosen(part) || also.has(part.id);
        if (entry.on === on) continue;
        entry.on = on;
        entry.el.setAttribute('class', on ? 'part on' : 'part');
      }
      outline.setAttribute('d', (thing ? outlineOf(chosenCells()) : '') + outlineMarked(marks));
      drawHandles();
      drawSigns();
    },
    /** The outline of what is being drawn or moved: its cells and, for a route, its line. */
    preview(cells, points) {
      ghost.setAttribute('d', cells ? outlineOf(cells) : '');
      way.setAttribute('d', points?.length > 1 ? pathThrough(points) : '');
      first.replaceChildren();
      if (points) mk('circle', { r: 5, class: 'dot' }, sign(middle(points[0]), 'begin', first));
    },
    /** The drawn lines of the routes with these ids that are wider than one cell: others join only there. */
    lines(ids) {
      const wide = project.routes.filter((r) => (r.width ?? project.settings.width) > 1 && ids(r.id));
      drawnLines.setAttribute('d', wide.map((r) => (r.points.length > 1 ? pathThrough(r.points) : '')).join(''));
    },
    cursor(cell) {
      const arm = 8, d = cell ? [[0, 0, 1, 1], [1, 0, -1, 1], [0, 1, 1, -1], [1, 1, -1, -1]].map(([x, y, h, v]) => (
        `M${(cell[0] + x) * CELL + h * arm} ${(cell[1] + y) * CELL}h${-h * arm}v${v * arm}`)).join('') : '';
      for (const path of corners) path.setAttribute('d', d);
    },
    /** The badge or sign closest to a point, both in units; a sign lies over a badge. */
    markAt: (at, reach) => closest(marks, at, reach),
    gripAt: (at, reach) => closest(grips?.list ?? [], at, reach),
  };
}
/** The last of the closest entries within reach. */
function closest(list, [x, y], reach) {
  let best = null, far = reach;
  for (const entry of list) {
    const d = Math.hypot(entry.at[0] - x, entry.at[1] - y);
    if (d <= far) { best = entry; far = d; }
  }
  return best;
}
