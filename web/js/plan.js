// The plan of a project: drawing, selecting, moving and placing on the board, by pointer, by finger and by keys.
// It holds the open step, the selection, the cell cursor, the mode and the zoom. All else comes from the project and its
// layout, and a change goes through the planner. While a step is open, the plan shows the project that it would give:
// worked out once for each new cell, and stored once, when the step ends.
import { addPart, addRoute, moveEnd, moveStretch, removePart, removeRoute, routeTo, setPart, setRoute, tryChange } from './project.js';
import { derive } from './layout.js';
import { CELL, createDrawing, routeCells } from './plan-drawing.js';
import { isReducerAt, junctionName, listNames, partName, placeOf, problemText, routeName, shapeName } from './plan-texts.js';
import { num } from './controls.js';
import { arrows, choose, ownTouches, say as write } from './focus.js';
import { t } from './i18n.js';

export { listNames, partName, problemText, routeName } from './plan-texts.js';

const $ = (id) => document.getElementById(id);
const LEAST_CELL = 24, FINGER_CELL = 44, LARGEST_CELL = 96, ZOOM_STEP = 1.5; // px for one cell
const EDGE = 24, EDGE_SPEED = 8;   // px from the edge where a drag scrolls, and px for each frame
const RULER = 26;                  // px that the numbers of columns and rows take
const BAR = 60;                    // px at the bottom for the buttons over the plan, as in the style sheet
const QUIET = 150;                 // ms before the plan speaks
const MANY_CHOICES = 50;           // at crossings of a route: carrying them along at every cell would take too long
const ARROWS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

const NO_MARKS = [];

const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const plus = (a, b) => [a[0] + b[0], a[1] + b[1]];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const between = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const pointOf = (e) => ({ x: e.clientX, y: e.clientY });
/** The cell in the middle of a stretch, the earlier of two. */
const middleOf = ({ from, to }) => from.map((n, i) => n + Math.sign(to[i] - n) * Math.floor(Math.abs(to[i] - n) / 2));
const cellCount = (points) => points.reduce((n, p, i) => (i ? n + Math.abs(p[0] - points[i - 1][0]) + Math.abs(p[1] - points[i - 1][1]) : 1), 0);

/** `change(fn, key)` asks for a change: true when it was made, else it has said why. `locked()`: the project can only be
 *  looked at. `toPlan()`: the plan has to be seen now, because a step begins or it gets the focus. `onSelect()`: the selection,
 *  the mode or the step is another one. */
export function createPlan({ change, locked, toPlan, onSelect }) {
  const svg = $('plan'), scroll = $('planScroll'), view = $('planView'), sheet = $('planSheet');
  const drawing = createDrawing(svg, sheet, { cols: $('planCols'), rows: $('planRows') });
  const modes = $('planMode').querySelectorAll('button'), coarse = matchMedia('(any-pointer: coarse)');
  drawing.resize(FINGER_CELL);
  let project = null, layout = null;
  let mode = 'select', chosen = null, stretchNo = 0, cursor = [0, 0], step = null;
  let taken = null;            // what a press or Enter took last: { place, i }, so that the next one goes on from it
  let looked = null;           // the problem whose sign or sentence was chosen
  let marks = [];              // ids of parts that have the look of a selection and are none
  let size = FINGER_CELL, fit = null; // fit: gives the size again when the window gets another one, until the person zooms

  // ---------------- what is said ----------------
  const waiting = new Map(); // kind -> text; one that waits gives way to a newer one of its kind
  let quiet = 0;
  function say(kind, text) {
    if (!waiting.size) $('planSay').textContent = ''; // the same words would not be read again
    waiting.delete(kind);
    waiting.set(kind, text);
    clearTimeout(quiet);
    quiet = setTimeout(() => {
      const { problems, ...rest } = Object.fromEntries(waiting); // their number comes last
      waiting.clear();
      $('planSay').textContent = [...Object.values(rest), problems].filter(Boolean).map((x) => (/[.!?]$/.test(x) ? x : `${x}.`)).join(' ');
    }, QUIET);
  }
  function nameOf(thing) {
    if (thing.kind === 'route') return routeName(layout, thing.id);
    return thing.kind === 'junction' ? junctionName(junctionAt(thing.cell)) : partName(project, layout, thing.id);
  }
  /** What a cell holds, with its problems. A reducer is named too: nothing else says that the width changes there. */
  function cellText(cell) {
    const things = layout.at(...cell), namesOf = (kind) => things.filter((x) => x.kind === kind).map(nameOf);
    const names = [...namesOf('route'), ...layout.parts.filter((p) => isReducerAt(p, cell)).map((p) => shapeName(p.params)), ...namesOf('part')];
    const wrong = things.filter((x) => x.kind === 'problem').map(({ id }) => t('pjCellProblem', { text: problemText(project, layout, layout.problems.find((p) => p.id === id)) }));
    return t('pjCell', { ...placeOf(cell), what: [names.length ? listNames(names) : t('pjFree'), ...wrong.slice(0, 2)].join(', ') });
  }

  // ---------------- cells ----------------
  const isOnBoard = ([c, r]) => c >= 0 && r >= 0 && c < project.board.cols && r < project.board.rows;
  const onBoard = ([c, r]) => [between(c, 0, project.board.cols - 1), between(r, 0, project.board.rows - 1)];
  /** A point of the screen in units of the drawing: right at every zoom, wherever the plan is scrolled to. */
  function unitsAt({ x, y }) {
    const box = svg.getBoundingClientRect(), { extent } = drawing;
    return [(((x - box.left) / box.width) * extent.width + extent.x) * CELL, (((y - box.top) / box.height) * extent.height + extent.y) * CELL];
  }
  const cellAt = (point) => unitsAt(point).map((n) => Math.floor(n / CELL));

  // ---------------- zoom ----------------
  function setSize(px) {
    size = px;
    drawing.resize(size);
  }
  /** Where the corner of the board is on the screen. */
  function boardAt() {
    const box = sheet.getBoundingClientRect(), { extent } = drawing;
    return [box.left - extent.x * size, box.top - extent.y * size];
  }
  /** There is more or less room around the board now: it stays where it was, as far as the plan can be scrolled. What is
   *  left moves the board: a sheet pushed further than that could hide a part or its sign for good. */
  function holdBoard(from) {
    const [x, y] = minus(boardAt(), from);
    scroll.scrollLeft += x;
    scroll.scrollTop += y;
  }
  const wholeSize = () => Math.min(LARGEST_CELL, (view.clientWidth - 1) / drawing.extent.width, (view.clientHeight - BAR) / drawing.extent.height);
  const openingSize = () => between(wholeSize(), coarse.matches ? FINGER_CELL : LEAST_CELL, LARGEST_CELL);
  /** Another size of the cells. The place under `point` stays there. */
  function zoomTo(px, point = null) {
    const box = scroll.getBoundingClientRect(), at = point ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 }, units = unitsAt(at);
    setSize(between(px, Math.min(wholeSize(), LARGEST_CELL), LARGEST_CELL));
    fit = null;
    const moved = unitsAt(at);
    scroll.scrollLeft += ((units[0] - moved[0]) * size) / CELL;
    scroll.scrollTop += ((units[1] - moved[1]) * size) / CELL;
  }
  function zoomToFit(sizeNow) {
    fit = sizeNow;
    setSize(fit());
  }
  const focusCell = () => cellOf(chosen) ?? cursor;
  function zoomBy(factor) {
    const at = focusCell();
    zoomTo(size * factor);
    centre(at);
  }
  function centre([c, r]) {
    const { extent } = drawing;
    scroll.scrollLeft = (c + 0.5 - extent.x) * size - scroll.clientWidth / 2;
    scroll.scrollTop = (r + 0.5 - extent.y) * size - scroll.clientHeight / 2;
  }
  /** Scroll the plan, and never the page, as far as needed to see a cell. */
  function reveal([c, r]) {
    const { extent } = drawing;
    for (const [side, long, at] of [['scrollLeft', scroll.clientWidth, (c - extent.x) * size], ['scrollTop', scroll.clientHeight - BAR, (r - extent.y) * size]]) {
      if (at < scroll[side] + RULER) scroll[side] = at - RULER;
      else if (at + size > scroll[side] + long - 8) scroll[side] = at + size - long + 8;
    }
  }

  // ---------------- the picture ----------------
  function paint() {
    const seen = step?.project ?? project, isLine = !!step?.line, { extent } = drawing, from = step ? null : boardAt();
    drawing.show(seen, step?.layout ?? layout, !!step);
    if (drawing.extent !== extent && view.clientWidth) holdBoard(from);
    drawing.choose(step ? null : chosen, locked() || mode === 'draw' ? null : { stretch: stretchNo, reach: coarse.matches ? FINGER_CELL : LEAST_CELL }, step ? NO_MARKS : marks);
    drawing.preview(step ? outlineCells() : null, step?.line);
    // where a channel is wider than its line, nothing else shows where another one would join it
    drawing.lines((id) => isLine || (looked?.what.includes('wall') && looked.routes.includes(id)));
    drawCursor();
    drawBars();
  }
  const drawCursor = () => drawing.cursor(step ? (gesture?.moved ? null : onBoard(step.seen)) : document.activeElement === svg ? cursor : null);
  /** The cells of what the open step draws or moves. Without a layout for it, a part shows only where it is held. */
  function outlineCells() {
    if (step.line) return routeCells(step.base, { ...step.route, points: step.line });
    return step.layout.parts.find((p) => p.id === step.partId(step.project))?.cells ?? [step.seen];
  }
  /** The sentence of an open step, in the place of the zoom buttons. While something is dragged there is nothing to press. */
  function drawBars() {
    const isDrawing = step?.kind === 'draw';
    $('planZoom').hidden = !!step;
    $('planStep').hidden = !step;
    if (step) $('planHint').textContent = isDrawing ? t('pjDrawNext', { n: num(cellCount(step.line)) }) : t(step.kind === 'place' ? 'pjPlaceHint' : 'pjMoveHint');
    $('planDone').hidden = !isDrawing || !!gesture;
    $('planCancel').hidden = !!gesture;
    $('planEmpty').hidden = !!step || locked() || project.routes.length + project.parts.length > 0;
    choose(modes, (b) => b.dataset.v === mode);
    svg.classList.toggle('draw', mode === 'draw' && !locked());
    write($('planKeys'), t(mode === 'draw' ? 'pjKeysDraw' : 'pjKeysSelect'));
  }

  // ---------------- a step ----------------
  /** Begin a step: { kind, key, base, cell, turn, follow(points, cell), apply(state), thing(project), … }. `points`: the
   *  line so far, for a route that is drawn or whose end moves; there the way counts. */
  function open(what) {
    step = { base: project, project, layout, seen: what.cell, line: what.points ?? null, next: project, ...what };
    step.mark = markOf({ cell: step.cell, points: step.line, turn: step.turn });
    onSelect();
    return true;
  }
  const markOf = ({ cell, points = null, turn = 0 }) => JSON.stringify([points ?? cell, turn]);
  /** Show what the step gives at a cell, once: the same cell and line again is nothing new, but for a new thing. */
  function show({ cell, points = null, turn = 0 }, isNew = false) {
    const mark = markOf({ cell, points, turn });
    step.seen = cell;
    if (mark === step.mark && !isNew) return false;
    step.mark = mark;
    step.line = points;
    const make = () => step.apply({ cell, points, turn });
    step.next = step.isHeavy ? null : make();
    step.make = make;
    if (step.next && tryChange(step.base, () => step.next).ok) {
      step.project = step.next;
      step.layout = derive(step.next);
    }
    return true;
  }
  /** Take the open step on, through the cells that a fast pointer jumped over. `trial`: only to look, before a press. */
  function go(cells, trial = false) {
    let { points } = step;
    for (const cell of cells) points = step.follow(points, onBoard(cell));
    const cell = step.hold ? step.hold(onBoard(cells.at(-1))) : onBoard(cells.at(-1));
    if (!trial || !step.points) { step.points = points; step.cell = cell; }
    if (show({ cell, points: step.points ? points : step.lineAt?.(cell), turn: step.turn })) paint(); else drawBars();
  }
  /** Back to where the step was before something that is not to count. */
  function restore({ points, cell, turn }) {
    Object.assign(step, { points, cell, turn });
    show({ cell, points: points ?? step.lineAt?.(cell), turn });
    paint();
  }
  function sayStep() {
    if (step.line) say('step', t('pjSayLen', { ...placeOf(step.cell), n: num(cellCount(step.line)) }));
    else say('step', t('pjAt', placeOf(step.cell)));
  }
  function drop() {
    const { kind, cell } = step;
    step = null;
    gesture = null;
    cursor = onBoard(cell);
    if (kind === 'draw') say('step', t('pjSayDropped'));
    else say('step', chosen ? t('pjSelected', { a: nameOf(chosen) }) : cellText(cursor));
  }
  function cancel() {
    if (!step) return false;
    drop();
    paint();
    onSelect();
    return true;
  }
  /** Ask for the change that the step shows. When it is refused the step stays open, to be made smaller or given up. */
  function finish() {
    if (step.points) show({ cell: step.cell, points: step.points, turn: step.turn }); // a trial does not count
    const ending = step, next = step.next ?? step.make();
    step = null; // before the change: the project that comes back is not the one the step began with
    if (!change(() => next, ending.key)) {
      if (locked()) { step = ending; drop(); } else step = ending;
      paint();
      return;
    }
    cursor = onBoard(ending.cell);
    take(ending.thing(project));
    say('step', ending.said(chosen));
    onSelect();
  }

  // ---------------- the steps there are ----------------
  /** Refused at once, with the reason, when not even one more route or part is allowed. */
  function canAdd(make) {
    if (!locked() && tryChange(project, make).ok) return true;
    change(make);
    return false;
  }
  const moved = (cell) => (thing) => t('pjSayMoved', { a: nameOf(thing), ...placeOf(cell()) });
  function beginRoute(cell) {
    const base = project, { board } = base, add = ({ points }) => addRoute(base, { points });
    if (!canAdd(() => add({ points: [cell] }))) return false;
    open({
      kind: 'draw', key: 'draw', cell, points: [cell], route: {}, follow: (points, to) => routeTo(points, to, board),
      apply: add, thing: (p) => ({ kind: 'route', id: p.routes.at(-1).id }),
      said: (thing) => t('pjSayEnd', { a: nameOf(thing), n: num(layout.routes.find((r) => r.id === thing.id).cells) }),
    });
    show({ cell, points: [cell] }, true);
    say('step', t('pjSayStart', placeOf(cell)));
    return true;
  }
  /** What the steps that reshape a route have in common. A line that is back where it was gives the project as it was:
   *  `still` is that line, or false when it lies off the board, where nothing can go back to. */
  function reshape(route, own) {
    const base = project, { id } = route, stays = JSON.stringify(own.still);
    const isHeavy = base.crossings.filter((c) => c.under === id || c.over === id).length > MANY_CHOICES;
    return open({
      key: `reshape:${id}`, route, isHeavy, thing: () => ({ kind: 'route', id }),
      apply: ({ points }) => (JSON.stringify(points) === stays ? base : setRoute(base, id, { points })), said: moved(() => cursor), ...own,
    });
  }
  function beginEnd(which) {
    const route = project.routes.find((r) => r.id === chosen.id), { board } = project, cell = which === 'start' ? route.points[0] : route.points.at(-1);
    return reshape(route, { kind: 'end', cell, points: route.points, still: isOnBoard(cell) && moveEnd(route.points, which, cell, board), follow: (points, to) => moveEnd(points, which, to, board) });
  }
  function beginStretch() {
    const route = project.routes.find((r) => r.id === chosen.id), { board } = project, n = stretchNo, stretch = layout.routes.find((r) => r.id === chosen.id).stretches[n];
    const cell = middleOf(stretch), across = stretch.from[0] === stretch.to[0] ? 0 : 1;
    if (same(stretch.from, stretch.to)) return false; // one cell: there is nothing to move sideways
    const lineAt = (to) => moveStretch(route.points, n, to[across] - cell[across], board);
    return reshape(route, {
      kind: 'stretch', cell, line: isOnBoard(cell) ? lineAt(cell) : route.points, lineAt, still: isOnBoard(cell) && lineAt(cell), follow: () => null,
      hold: (to) => (across ? [cell[0], to[1]] : [to[0], cell[1]]), // sideways only
    });
  }
  function beginMove() {
    const { id, cell, turn } = project.parts.find((p) => p.id === chosen.id), base = project;
    return open({
      kind: 'move', key: `move:${id}`, cell, turn, follow: () => null, partId: () => id, thing: () => ({ kind: 'part', id }), said: moved(() => cursor),
      apply: (to) => setPart(base, id, { cell: to.cell, turn: to.turn }),
    });
  }
  function placePart(params) {
    cancel();
    const base = project, cell = cursor, make = (at) => addPart(base, { cell: at.cell, turn: at.turn, params });
    if (!canAdd(() => make({ cell, turn: 0 }))) return false;
    toPlan();
    open({
      kind: 'place', key: 'place', cell, turn: 0, follow: () => null, apply: make, partId: (p) => p.parts.at(-1).id,
      thing: (p) => ({ kind: 'part', id: p.parts.at(-1).id }), said: (thing) => t('pjSayPlaced', { a: nameOf(thing), ...placeOf(cursor) }),
    });
    show({ cell, turn: 0 }, true);
    paint();
    say('step', t('pjPlaceHint'));
    return true;
  }
  /** Start a step on what is selected, or say why it cannot be changed. */
  function begin(what) {
    cancel();
    if (locked()) { change((p) => p); return false; }
    const begun = what === 'move' ? beginMove() : what === 'stretch' ? beginStretch() : beginEnd(what);
    if (begun) paint();
    return begun;
  }

  // ---------------- selection ----------------
  // { kind: 'route' | 'part', id }, { kind: 'junction', cell } or { kind: 'place', id }: a part made by a route, which can
  // only be looked at here
  const junctionAt = (cell) => layout.junctions.find((j) => same(j.cell, cell));
  function exists(thing) {
    if (thing.kind === 'route') return layout.routes.some((r) => r.id === thing.id);
    if (thing.kind === 'place') return layout.parts.some((p) => p.id === thing.id);
    return thing.kind === 'part' ? project.parts.some((p) => p.id === thing.id) : !!junctionAt(thing.cell);
  }
  function cellOf(thing) {
    if (!thing) return null;
    if (thing.kind === 'route') return project.routes.find((r) => r.id === thing.id).points[0];
    return thing.kind === 'junction' ? thing.cell : layout.parts.find((p) => p.id === thing.id).cell;
  }
  function take(thing, problem = null) {
    if (JSON.stringify(thing) !== JSON.stringify(chosen)) stretchNo = 0;
    chosen = thing;
    looked = problem;
    taken = null;
    paint();
  }
  /** Select from outside the plan. The cursor goes to the cell `at`, or else to the thing unless it is there already.
   *  A list can be older than the plan for a moment: what is gone cannot be selected. */
  function select(thing, at = null, problem = null) {
    cancel();
    if (!exists(thing)) return;
    take(thing, problem);
    const holds = !at && layout.at(...cursor).some((x) => x.kind === thing.kind && x.id === thing.id);
    if (!holds) cursor = onBoard(at ?? cellOf(thing));
    drawCursor();
    reveal(cursor);
    say('select', t('pjSelected', { a: nameOf(thing) }));
    onSelect();
  }
  /** Take the next of the things at a place: the first one, unless the last press or Enter was there too. */
  function takeNext(place, things) {
    const i = taken?.place === place ? (taken.i + 1) % things.length || 0 : 0;
    take(things[i]?.thing ?? null, things[i]?.problem);
    taken = { place, i };
    if (chosen) say('select', t('pjSelected', { a: nameOf(chosen) }));
    if (!chosen || looked) say('cell', cellText(cursor));
    onSelect();
  }
  const asThing = ({ kind, id }) => ({ thing: kind === 'junction' ? { kind, cell: layout.junctions.find((j) => j.id === id).cell } : { kind, id } });
  const takeAt = (cell) => takeNext(String(cell), layout.at(...cell).filter((x) => x.kind !== 'problem').map(asThing));
  /** The first route of a problem, or its first part when no route has it. Of an open end at a wall it is the one with the
   *  end, and where a reducer has no room the route to make longer. */
  function ofProblem(problem) {
    const { routes, parts, what, advice } = problem, isPart = !routes.length || (what.includes('wall') && project.parts.some((p) => p.id === parts[0]));
    return { problem, thing: isPart ? { kind: 'part', id: parts[0] } : { kind: 'route', id: advice?.route ?? routes[0] } };
  }

  function turnChosen() {
    if (step?.turn !== undefined) {
      step.turn = (step.turn + 1) % 4;
      show({ cell: step.cell, turn: step.turn });
      paint();
      say('turn', t('pjSayTurned', { a: partName(step.project, step.layout, step.partId(step.project)), deg: step.turn * 90 }));
      return;
    }
    if (step || chosen?.kind !== 'part') return;
    const { id } = chosen, turn = (project.parts.find((p) => p.id === id).turn + 1) % 4;
    if (change((p) => setPart(p, id, { turn }), `turn:${id}`)) say('turn', t('pjSayTurned', { a: nameOf(chosen), deg: turn * 90 }));
  }
  function moveChosen(by) {
    const { id } = chosen, old = project.parts.find((p) => p.id === id).cell, cell = onBoard(plus(old, by));
    if (same(cell, old)) { say('step', t('pjSayEdge')); return; }
    if (!change((p) => setPart(p, id, { cell }), `move:${id}`)) return;
    cursor = cell;
    drawCursor();
    reveal(cell);
    say('step', t('pjSayMoved', { a: nameOf(chosen), ...placeOf(cell) }));
  }
  function remove() {
    const isNew = step?.kind === 'draw' || step?.kind === 'place'; // then the new thing goes, and what is selected stays
    cancel();
    if (isNew || (chosen?.kind !== 'route' && chosen?.kind !== 'part')) return;
    const { kind, id } = chosen, a = nameOf(chosen);
    if (change((p) => (kind === 'route' ? removeRoute(p, id) : removePart(p, id)), 'delete')) say('step', t('pjSayDeleted', { a }));
  }

  // ---------------- keys ----------------
  function moveCursor(by) {
    if (step) {
      const from = step.cell, to = onBoard(plus(from, by));
      if (same(from, to)) { say('step', t('pjSayEdge')); return; }
      go([to]);
      sayStep();
      reveal(onBoard(step.cell));
      return;
    }
    const to = onBoard(plus(cursor, by));
    say('cell', same(to, cursor) ? t('pjSayEdge') : cellText(to));
    if (same(to, cursor)) return;
    cursor = to;
    taken = null;
    drawCursor();
    reveal(cursor);
  }
  function enter() {
    if (step) finish();
    else if (mode === 'select' || locked()) takeAt(cursor);
    else if (beginRoute(cursor)) paint();
  }
  const KEYS = {
    Enter: (e) => { if (!e.repeat) enter(); },
    ' ': () => {}, // it would scroll the page
    r: turnChosen, R: turnChosen,
    Delete() { if (!step) remove(); },
    Escape() { if (!cancel() && chosen) { take(null); say('cell', cellText(cursor)); onSelect(); } },
  };
  svg.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !project || (gesture && e.key !== 'Escape')) return;
    const by = ARROWS[e.key];
    if (!by && !KEYS[e.key]) return;
    e.preventDefault();
    view.classList.add('keys');
    if (!by) KEYS[e.key](e);
    else if (e.shiftKey && !step && chosen?.kind === 'part') moveChosen(by);
    else moveCursor(by);
  });

  // ---------------- pointers ----------------
  const fingers = new Map();  // pointer id -> where it is
  let gesture = null;         // one pointer that is down: { id, cell, at, moved, … }
  let pinch = false;          // two fingers were down: until all are up nothing is drawn
  let isPressed = false;      // the focus comes from a press, which needs no outline

  function focus() {
    toPlan();
    $('planArea').scrollIntoView({ block: 'nearest' });
    svg.focus({ preventScroll: true });
  }
  function onDown(e) {
    if (!project || (e.pointerType === 'mouse' && e.button !== 0) || fingers.has(e.pointerId)) return;
    isPressed = true;
    svg.focus({ preventScroll: true });
    isPressed = false;
    view.classList.remove('keys');
    fingers.set(e.pointerId, pointOf(e));
    svg.setPointerCapture(e.pointerId);
    if (fingers.size > 1) { beginPinch(); return; }
    if (pinch) return;
    const cell = cellAt(pointOf(e));
    gesture = { id: e.pointerId, at: pointOf(e), cell, moved: false };
    if (step) press(cell);
    else if (mode === 'draw' && !locked()) gesture.isDead = !isOnBoard(cell) || !(gesture.isNew = beginRoute(cell));
    else gesture.grip = gripAt(e, cell);
    if (step) paint();
  }
  /** A press while a step is open takes it to that cell. On the last cell of a route it ends it, as a target ends a move. */
  function press(cell) {
    if (!isOnBoard(cell)) { gesture.isDead = true; return; }
    const { points, turn } = step;
    gesture.before = { points, turn, cell: step.cell };
    gesture.isEnd = step.kind !== 'draw' || same(cell, step.cell);
    go([cell]);
    sayStep();
  }
  /** What a drag that begins here would move: a handle, or the selected part. `by` keeps it from jumping to the pointer. */
  function gripAt(e, cell) {
    if (locked() || !chosen) return null;
    if (chosen.kind === 'part') {
      const part = layout.parts.find((p) => p.id === chosen.id);
      return part.cells.some((c) => same(c, cell)) ? { what: 'move', by: minus(part.cell, cell) } : null;
    }
    const grip = drawing.gripAt(unitsAt(pointOf(e)), reach());
    if (!grip) return null;
    const { stretches } = layout.routes.find((r) => r.id === chosen.id);
    const from = grip.what === 'start' ? stretches[0].from : grip.what === 'end' ? stretches.at(-1).to : middleOf(stretches[grip.stretch]);
    return { ...grip, by: minus(from, cell) };
  }
  /** How far from its middle a mark can be pressed, in units. */
  const reach = () => ((coarse.matches ? FINGER_CELL : LEAST_CELL) / 2 / size) * CELL;

  function onMove(e) {
    const finger = fingers.get(e.pointerId);
    if (pinch) { if (finger) movePinch(e.pointerId, pointOf(e)); return; }
    if (!gesture) { hover(e); return; }
    if (gesture.id !== e.pointerId || gesture.isDead) return;
    gesture.at = pointOf(e);
    scrollAtEdge(); // also inside one cell, which can be wider than the edge
    if (same(cellAt(gesture.at), gesture.cell)) return;
    const passed = e.getCoalescedEvents?.() ?? [];
    drag([...passed.map((one) => cellAt(pointOf(one))), cellAt(gesture.at)]);
  }
  function drag(cells) {
    const { grip } = gesture;
    gesture.cell = cells.at(-1);
    gesture.moved = true;
    if (!step) {
      if (!grip) return;
      if (grip.what === 'stretch') stretchNo = grip.stretch;
      if (!begin(grip.what)) { gesture.isDead = true; return; }
      gesture.isNew = true;
    }
    const before = step.cell, targets = grip ? cells.map((cell) => plus(cell, grip.by)) : cells;
    go(targets.filter((cell, i) => !i || !same(cell, targets[i - 1])));
    if (!same(before, step.cell)) sayStep();
    else if (step.line && !isOnBoard(targets.at(-1))) say('step', t('pjSayEdge'));
  }
  /** With a mouse the next stretch, or what is placed, follows before it is pressed. */
  function hover(e) {
    if (!step || e.pointerType === 'touch') return;
    const cell = cellAt(pointOf(e));
    if (isOnBoard(cell) && !same(cell, step.seen)) go([cell], true);
  }
  function onLeave() {
    if (step?.points && !gesture && !pinch) restore(step);
  }
  function onUp(e) {
    fingers.delete(e.pointerId);
    if (pinch) { pinch = fingers.size > 0; return; }
    if (gesture?.id !== e.pointerId) return;
    const { isDead, moved: hasMoved, isEnd, cell } = gesture;
    gesture = null;
    if (step) { if (!isDead && (hasMoved || isEnd)) finish(); else paint(); }
    else if (!isDead && !hasMoved) pick(unitsAt(pointOf(e)), cell);
  }
  /** Select what a press points at. A mark wins over the cell that it stands on. */
  function pick(at, cell) {
    const mark = drawing.markAt(at, reach());
    if (mark?.problems) {
      const { problems } = mark, place = `sign ${mark.at}`, i = taken?.place === place ? (taken.i + 1) % problems.length : 0;
      cursor = problems[i].at;
      takeNext(place, problems.map(ofProblem));
    } else {
      cursor = onBoard(mark?.junction.cell ?? cell);
      if (mark) { take({ kind: 'junction', cell: mark.junction.cell }); say('select', t('pjSelected', { a: nameOf(chosen) })); onSelect(); } else takeAt(cell);
    }
    drawCursor();
  }
  /** The system took the pointer away: like Escape, nothing is stored. */
  function onLost(e) {
    fingers.delete(e.pointerId);
    if (pinch) { pinch = fingers.size > 0; return; }
    if (gesture?.id !== e.pointerId) return;
    gesture = null;
    if (!cancel()) paint();
  }

  // ---------------- two fingers ----------------
  /** The second finger ends a drag: what it has drawn goes, and a route begun by presses is as it was before. */
  function beginPinch() {
    const old = gesture;
    gesture = null;
    pinch = true;
    if (!step) return;
    if (old?.isNew) cancel(); else if (old?.before) restore(old.before);
    drawBars();
  }
  function movePinch(id, point) {
    const spread = () => {
      const [a, b] = [...fingers.values()];
      return b && { middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, far: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    };
    const before = spread();
    fingers.set(id, point);
    const now = spread();
    if (!before || !now) return;
    zoomTo((size * now.far) / before.far, before.middle);
    scroll.scrollLeft -= now.middle.x - before.middle.x;
    scroll.scrollTop -= now.middle.y - before.middle.y;
  }
  scroll.addEventListener('wheel', (e) => {
    if (!project) return;
    e.preventDefault();
    zoomTo(size * between(Math.exp(-e.deltaY * (e.deltaMode ? 0.06 : 0.002)), 0.5, 2), pointOf(e));
  }, { passive: false });

  /** A drag near the edge scrolls the plan that way, and goes on to the cells that come under the pointer. */
  let scrolling = 0;
  function scrollAtEdge() {
    if (scrolling) return;
    scrolling = requestAnimationFrame(() => {
      scrolling = 0;
      if (!gesture?.moved || !step) return;
      const box = scroll.getBoundingClientRect(), { x, y } = gesture.at, before = [scroll.scrollLeft, scroll.scrollTop];
      const way = (at, lo, hi) => (at < lo + EDGE ? -1 : at > hi - EDGE ? 1 : 0);
      scroll.scrollLeft += way(x, box.left, box.right) * EDGE_SPEED;
      scroll.scrollTop += way(y, box.top, box.bottom) * EDGE_SPEED;
      if (same(before, [scroll.scrollLeft, scroll.scrollTop])) return;
      const cell = cellAt(gesture.at);
      if (!same(cell, gesture.cell)) drag([cell]);
      scrollAtEdge();
    });
  }

  for (const [type, act] of Object.entries({
    pointerdown: onDown, pointermove: onMove, pointerup: onUp, pointercancel: onLost, lostpointercapture: onLost, pointerleave: onLeave,
    mousedown: (e) => e.preventDefault(), // the focus is given above, without the scrolling of the browser
    focus() { view.classList.toggle('keys', !isPressed); if (project) drawCursor(); },
    blur() { view.classList.remove('keys'); if (project) drawCursor(); },
  })) svg.addEventListener(type, act);
  ownTouches(svg);

  // ---------------- buttons ----------------
  function setMode(next) {
    if (next === 'draw' && locked()) { change((p) => p); return; }
    cancel();
    mode = next;
    taken = null;
    if (project) paint();
    onSelect();
  }
  for (const b of modes) b.addEventListener('click', () => setMode(b.dataset.v));
  arrows($('planMode'), () => modes);
  for (const [id, act] of Object.entries({
    planIn: () => zoomBy(ZOOM_STEP), planOut: () => zoomBy(1 / ZOOM_STEP), planFit: () => zoomToFit(wholeSize),
    planDone: () => { finish(); focus(); }, planCancel: () => { cancel(); focus(); },
  })) $(id).addEventListener('click', act);
  new ResizeObserver(() => { if (project && fit && view.clientWidth) zoomToFit(fit); }).observe(view);

  function setName() {
    svg.setAttribute('aria-label', t('pjPlanName', { c: num(project.board.cols), r: num(project.board.rows) }));
  }
  return {
    /** Another project. */
    open(nextProject, nextLayout) {
      project = nextProject; layout = nextLayout;
      step = null; gesture = null; chosen = null; looked = null; taken = null; marks = [];
      cursor = [0, 0];
      mode = project.routes.length + project.parts.length ? 'select' : 'draw';
      setName();
      paint();
      zoomToFit(openingSize);
      scroll.scrollLeft = -drawing.extent.x * size - RULER;
      scroll.scrollTop = -drawing.extent.y * size - RULER;
    },
    /** The same project after a change. The selection stays while its thing exists. */
    draw(nextProject, nextLayout) {
      const count = layout.problems.length;
      if (step && (nextProject !== step.base || locked())) drop();
      if (nextProject !== project) gesture = null; // what it holds can be gone
      project = nextProject; layout = nextLayout;
      if (chosen && !exists(chosen)) take(null);
      if (looked && !layout.problems.some((p) => p.id === looked.id)) looked = null;
      if (chosen?.kind === 'route') stretchNo = Math.min(stretchNo, layout.routes.find((r) => r.id === chosen.id).stretches.length - 1);
      cursor = onBoard(cursor);
      if (layout.problems.length !== count) say('problems', t('pjProblemsN', { n: num(layout.problems.length) }));
      setName();
      paint();
    },
    /** The plan can be seen again: what is selected, or the cursor, is in view. A hidden plan has no size to scroll in. */
    back() {
      paint();
      if (fit) setSize(fit());
      reveal(focusCell());
    },
    /** Something is being drawn, moved or placed. */
    isBusy: () => !!(step || gesture),
    selection: () => chosen,
    select,
    /** What a press on the sign of the problem selects. */
    selectProblem(problem) { select(ofProblem(problem).thing, problem.at, layout.problems.find((p) => p.id === problem.id)); },
    /** Give these parts the look of a selection, in the place of the ones before. Nothing is said. */
    mark(ids) {
      if (ids.length === marks.length && ids.every((id, i) => id === marks[i])) return;
      marks = ids;
      if (project) paint();
    },
    stretch: () => stretchNo,
    setStretch(n) { cancel(); stretchNo = n; paint(); onSelect(); },
    begin(what) { toPlan(); if (begin(what)) { reveal(onBoard(step.cell)); say('step', t('pjMoveHint')); } focus(); },
    place: placePart,
    turn() { toPlan(); if (step && step.turn === undefined) cancel(); turnChosen(); focus(); },
    remove() { toPlan(); remove(); focus(); },
    cancel, focus, say,
  };
}
