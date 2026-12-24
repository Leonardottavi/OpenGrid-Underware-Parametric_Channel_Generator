// The lists of a project in the panel: what is on the board, what is wrong and what to do about it, and which parts to
// print. Everything on the plan is here too, with buttons. They show the project of the store, never an open step.
// A list can be very long, so each draws a part of its entries. A slider that is dragged draws them all at every step: what
// is asked for each entry is collected once, in a Map or a Set.
import { clampParams } from '../geometry.js';
import { SHAPES } from './parts.js';
import { SIGNS } from './plan-drawing.js';
import { anyOf, listNames, partName, partPlace, placeOf, problemText, routeName, shapeName } from './plan-texts.js';
import { hashOf } from './printlist.js';
import { canOpenWall } from './visit.js';
import { hasPicture, picture, symbol } from './gallery.js';
import { h, icon, keepOpen, num, warning } from './controls.js';
import { keepFocus } from './focus.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const STEP = 50;   // entries drawn at first, and with each "show more"
const QUIET = 300; // ms after the last change before pictures are asked for
const ACCESSORIES = ['hook', 'holder', 'winder'];
const hint = (text) => h('small', { class: 'hint' }, text);

// ---------------- long lists ----------------
const drawn = new Map(); // name of a list -> how many entries it draws
let added = null;        // while "show more" draws a list again: { name, at, el }, the first entry it brings
/** The next drawing of a list begins with its first entries again. */
export const startOver = (name) => drawn.delete(name);
/** The first entries of a list as elements and, when there are more, how many and a button for the next ones. `redraw()`
 *  draws the list again. `least`: this many entries have to be there. */
export function longList(name, items, entry, redraw, least = 0) {
  const count = Math.max(drawn.get(name) ?? STEP, Math.ceil(least / STEP) * STEP), left = items.length - count;
  drawn.set(name, count);
  const entries = items.slice(0, count).map(entry);
  if (added?.name === name) added.el = entries[added.at];
  if (left <= 0) return entries;
  function more() {
    drawn.set(name, count + STEP);
    added = { name, at: count, el: null };
    redraw();
    const { el } = added;
    added = null;
    if (!el) return;
    const first = el.matches('button') ? el : el.querySelector('button, summary') ?? el;
    if (first === el && !el.matches('button')) el.setAttribute('tabindex', '-1'); // only text: it takes the focus to be read
    first.focus();
  }
  return [...entries, hint(t('pjListed', { n: num(count), m: num(items.length) })),
    h('button', { type: 'button', class: 'more', 'data-focus': `more:${name}`, onclick: more }, t('pjShowMore', { n: num(Math.min(STEP, left)) }))];
}

/** `toSelection()` puts the focus on the title of the group Selection, `edit(ids, all)` opens parts in the editor. */
export function createLists({ plan, toSelection, edit }) {
  let project = null, layout = null;
  const groups = { contents: $('pjContents'), problems: $('pjProblemList'), parts: $('pjPartsList') };
  for (const [name, group] of Object.entries(groups)) keepOpen(group, `planner:${name}`, true);

  /** Draw the entries of a group. When the one with the focus is gone the next takes it, or else the title. */
  function fill(name, total, entries) {
    const group = groups[name], body = group.querySelector('.gbody'), kind = document.activeElement?.dataset?.focus?.split(':')[0];
    $(`${group.id}N`).textContent = total ? `(${num(total)})` : '';
    keepFocus(body, () => body.replaceChildren(...entries), (i) => {
      const next = ['more', 'place', 'edit', 'one'].includes(kind) ? null : [...body.querySelectorAll('[data-focus]')].filter((el) => el.dataset.focus.startsWith(`${kind}:`))[i];
      return next ?? group.querySelector('summary');
    });
  }

  // ---------------- what is on the board ----------------
  function drawContents() {
    const chosen = plan.selection(), wrong = new Set(layout.problems.flatMap((p) => [...p.routes, ...p.parts]));
    const cells = new Map(project.parts.map((p) => [p.id, p])), items = [...layout.routes.map((route) => ({ kind: 'route', id: route.id, route })), ...project.parts.map(({ id }) => ({ kind: 'part', id }))];
    const entry = ({ kind, id, route }) => {
      const part = cells.get(id), name = route ? routeName(layout, id) : partName(project, layout, id), isKept = route && Object.values(route.ends).some((end) => end.closed && !end.possible);
      const measure = route ? t('pjRouteInfo', { n: num(route.cells), k: num(route.turns) }) : t('pjAt', placeOf(part.cell));
      return h('div', { class: 'entry' },
        h('button', { type: 'button', 'data-focus': `${kind}:${id}`, 'aria-current': chosen?.kind === kind && chosen.id === id ? 'true' : null, onclick: () => plan.select({ kind, id }) },
          icon(SHAPES[route ? 'L' : part.params.shape].icon), h('span', {}, h('b', {}, name), hint(measure), isKept ? hint(t('pjCloseKept')) : null),
          wrong.has(id) ? h('span', { class: 'wrong' }, warning(), h('span', { class: 'sr' }, t('pjProblems'))) : null),
        h('button', { type: 'button', 'data-focus': `actions:${id}`, 'aria-label': `${t('pjActions')}: ${name}`, onclick() { plan.select({ kind, id }); toSelection(); } }, t('pjActions')));
    };
    const at = chosen ? items.findIndex(({ kind, id }) => kind === chosen.kind && id === chosen.id) : -1; // its row has to be there
    fill('contents', items.length, items.length ? longList('contents', items, entry, drawContents, at + 1) : [hint(t('pjContentsNone'))]);
  }

  // ---------------- what is wrong ----------------
  function drawProblems() {
    const routes = new Map(layout.routes.map((r) => [r.id, r])), points = new Map(project.routes.map((r) => [r.id, r.points])), placed = new Map(project.parts.map((p) => [p.id, p]));
    const parts = new Map(layout.parts.map((p) => [p.id, p]));
    /** What solves an open end at a wall. The one with the end is the first of the parts and of the routes. */
    function remedies({ routes: [id], parts: [first, wall], cells }) {
      const own = placed.get(first), isAtWall = (cell) => cells.some((c) => String(c) === String(cell));
      const canClose = own ? own.params.shape === 'ramp' : [['start', points.get(id)[0]], ['end', points.get(id).at(-1)]].some(([which, cell]) => {
        const { possible, closed } = routes.get(id).ends[which];
        return possible && !closed && isAtWall(cell);
      });
      return [canClose && 'pjFixClose', !own && !placed.has(wall) && 'pjFixDraw',
        canOpenWall(parts.get(first), parts.get(wall), cells) && 'pjFixOpen', own && 'pjFixMove'].filter(Boolean).map((key) => t(key));
    }
    const entry = (problem) => {
      const list = problem.what.includes('wall') ? remedies(problem) : [];
      return h('button', { type: 'button', 'data-focus': `problem:${problem.id}`, onclick: () => plan.selectProblem(problem) },
        icon(SIGNS[problem.kind], '-8 -8 16 16'), h('span', {}, problemText(project, layout, problem),
          list.length ? hint(t('pjFix', { list: anyOf(list) })) : null, problem.why.includes('low') ? hint(t('pjMoreRoom')) : null));
    };
    fill('problems', layout.problems.length, layout.problems.length ? longList('problems', layout.problems, entry, drawProblems) : [hint(t('pjProblemsNone'))]);
  }

  // ---------------- what to print ----------------
  const opened = new Set(); // ids of the rows that are open
  let marking = null;       // the row opened last: its places are marked on the plan
  let openNotes = [];      // for each row drawn: takes over whether the person has it open
  const waiting = new Set(); // pictures to ask for: { box, key, params }
  let quiet = 0, round = 0;

  /** Pictures are built one at a time, after a pause and only while they can be seen: a slider that is dragged would put
   *  hundreds of builds in front of everything else. Drawing one holds up the page for a moment, so a drag on the plan
   *  comes first. */
  function askPictures() {
    const mine = ++round;
    clearTimeout(quiet);
    if (!waiting.size) return;
    quiet = setTimeout(async () => {
      for (const one of [...waiting]) {
        if (mine !== round || !groups.parts.open || groups.parts.closest('[hidden]')) return;
        if (plan.isBusy()) { askPictures(); return; }
        await showPicture(one);
        waiting.delete(one);
      }
    }, QUIET);
  }
  const showPicture = ({ box, key, params }) => picture(key, params).then((url) => box.replaceChildren(...(url ? [h('img', { src: url, alt: '' })] : [])));
  function pictureBox(params) {
    const sign = symbol(params), box = h('div', { class: 'pic' }, sign ?? h('span', { class: 'spin' }));
    if (sign) return box;
    const one = { box, key: `fav:${hashOf(params)}`, params };
    if (hasPicture(one.key)) showPicture(one); else waiting.add(one);
    return box;
  }
  /** Columns and rows of a part as it is at turn 0 and, for a channel, how high its walls are. */
  function sizeOf({ cells, turn }, params) {
    const q = clampParams(params), long = [0, 1].map((axis) => { const all = cells.map((cell) => cell[axis]); return Math.max(...all) - Math.min(...all) + 1; });
    const [columns, rows] = turn % 2 ? [long[1], long[0]] : long, size = `${num(columns)} × ${num(rows)} ${t('cells')}`;
    return ACCESSORIES.includes(q.shape) ? size : `${size} · ${num(Math.max(q.H0, q.H1))} mm`;
  }
  const placeName = (part) => t('pjAt', partPlace(project, part));

  function drawParts() {
    const parts = new Map(), sharp = new Set(), passage = new Map();
    for (const part of layout.parts) {
      parts.set(part.id, part);
      if (part.sharpForRoom) sharp.add(part.rowId);
      if (part.passage !== null) passage.set(part.rowId, part.passage);
    }
    function places(row) {
      const all = row.parts.map((id) => parts.get(id)), names = new Map();
      for (const part of all) names.set(placeName(part), (names.get(placeName(part)) ?? 0) + 1);
      return longList(`places:${row.id}`, all, (part) => {
        const name = placeName(part), who = part.fixed ? listNames(part.from.routes.map((id) => routeName(layout, id))) : partName(project, layout, part.id);
        const text = names.get(name) > 1 ? `${name} · ${who}` : name;
        return h('div', { class: 'place' },
          h('button', { type: 'button', 'data-focus': `place:${part.id}`, onclick: () => plan.select({ kind: part.fixed ? 'place' : 'part', id: part.id }, part.cell) }, text),
          all.length > 1 ? h('button', { type: 'button', 'data-focus': `one:${part.id}`, 'aria-label': `${t('pjEditOne')}: ${text}`, onclick: () => edit([part.id], false) }, t('pjEditOne')) : null);
      }, drawParts);
    }
    const entry = (row) => {
      const { id, params, number } = row, editText = number > 1 ? t('pjEditAll', { n: num(number) }) : t('pjEdit'), details = h('details', { class: 'litem', open: opened.has(id) },
        h('summary', { 'data-focus': `row:${id}` }, pictureBox(params),
          h('div', {}, h('b', {}, shapeName(params)), h('small', {}, sizeOf(parts.get(id), params)),
            passage.has(id) ? hint(t('pjPassage', { n: num(passage.get(id)) })) : null, sharp.has(id) ? hint(t('pjSharpNote')) : null),
          h('span', { class: 'count' }, `× ${num(number)}`), h('span', { class: 'chev', 'aria-hidden': 'true' })),
        h('button', { type: 'button', class: 'edit', 'data-focus': `edit:${id}`, 'aria-label': `${editText}: ${shapeName(params)}`, onclick: () => edit(row.parts, true) }, editText),
        h('div', { class: 'places' }, places(row)));
      const noteOpen = () => {
        if (details.open === opened.has(id)) return; // drawn open, not opened by the person
        if (details.open) { opened.add(id); marking = id; plan.mark(row.parts); } else {
          opened.delete(id);
          if (marking === id) { marking = null; plan.mark([]); }
        }
      };
      details.addEventListener('toggle', noteOpen);
      openNotes.push(noteOpen);
      return details;
    };
    waiting.clear();
    openNotes = [];
    fill('parts', layout.total, layout.total ? [hint(t('pjTotalHint')), ...longList('parts', layout.rows, entry, drawParts)] : [hint(t('pjPartsNone'))]);
    askPictures();
  }
  groups.parts.addEventListener('toggle', askPictures);
  /** Rows that are gone are forgotten, and the parts of the marked one can be others now. */
  function followRows() {
    const rows = new Map(layout.rows.map((row) => [row.id, row]));
    for (const id of opened) if (!rows.has(id)) opened.delete(id);
    if (!rows.has(marking)) marking = null;
    plan.mark(rows.get(marking)?.parts ?? []);
  }

  return {
    draw(nextProject, nextLayout) {
      for (const noteOpen of openNotes) noteOpen(); // the event of a row just opened can come after this
      project = nextProject; layout = nextLayout;
      followRows();
      drawContents();
      drawProblems();
      drawParts();
    },
    /** Something else is selected. */
    drawSelected() { if (project) drawContents(); },
    /** Another project: short lists and closed rows. */
    reset() { drawn.clear(); opened.clear(); marking = null; openNotes = []; },
    toProblems() {
      groups.problems.open = true;
      groups.problems.querySelector('summary').focus();
    },
  };
}
