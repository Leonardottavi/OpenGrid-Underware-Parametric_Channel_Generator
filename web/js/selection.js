// The group Selection of the panel: what is selected on the plan, and what can be done with it. Everything on the plan that
// is done with a pointer has a button here.
import { clampParams } from '../geometry.js';
import { setCrossing, setRoute } from './project.js';
import { glyphOf } from './plan-drawing.js';
import { junctionName, listNames, partName, partPlace, placeOf, reducerAt, routeName, shapeName, whyText } from './plan-texts.js';
import { createCableList } from './cable-list.js';
import { createPanel, h, icon, keepIsOpen, keepOpen, keptOpen, longList, num, tick, warning } from './controls.js';
import { afterLeaving, arrows, choose, keepFocus } from './focus.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const hint = (text, id = null) => h('small', { class: 'hint', id }, text);

/** `change(fn, key)`, `locked()` and `edit(ids, all)` are those of the planner; `now()` gives { project, layout }.
 *  `isBusy()`: is something being dragged or placed? Then no search for cables may hold up the page.
 *  `controls`: those of the project settings `width` and `wallHeight`, of which a route can have values of its own. */
export function createSelection({ plan, change, locked, edit, isBusy, now, controls }) {
  const group = $('pjSel'), title = group.querySelector('summary');
  // the two values and the cables stand between what is drawn again: a slider that is replaced while it is dragged would stop
  const [head, between, foot] = [1, 2, 3].map(() => h('div', { class: 'flat' })), [width, wallHeight, byCables] = [1, 2, 3].map(() => h('div'));
  const body = $('pjSelBody');
  body.append(head, width, between, wallHeight, byCables, foot);
  keepOpen(group, 'project:selection', true);
  // Off while another tab waits for an answer: a press then says why nothing happens, as each change does.
  const off = () => (locked() ? 'true' : null);
  const button = (key, text, act, more = {}) => h('button', { type: 'button', 'data-focus': `act:${key}`, 'aria-disabled': off(), onclick: act, ...more }, t(text));

  /** Opens a part in the editor, also while another tab waits: there it can be looked at too. */
  const editButton = (key, text, id) => button(key, text, () => edit([id], false), { 'aria-disabled': null });

  // ---------------- a route ----------------
  function stretchChooser(count) {
    const n = plan.stretch();
    const go = (by, name, sign) => h('button', {
      type: 'button', class: 'st', 'data-focus': `stretch:${by}`, 'aria-label': t(name), disabled: n + by < 0 || n + by >= count, onclick: () => plan.setStretch(n + by),
    }, sign);
    return h('div', { class: 'stepper', role: 'group', 'aria-label': t('pjStretch') },
      go(-1, 'pjStretchPrev', '←'), h('output', {}, `${num(n + 1)} / ${num(count)}`), go(1, 'pjStretchNext', '→'));
  }
  /** The choice stays on when its straight part has gone, and can then only be taken back. */
  function endSwitch(id, which, key, text, { closed, possible }) {
    const isOff = locked() || (!possible && !closed), why = possible ? null : hint(t(closed ? 'pjCloseKept' : 'pjCloseWhy'), `why-${key}`);
    const box = h('input', { type: 'checkbox', 'data-focus': `close:${which}`, 'aria-disabled': isOff ? 'true' : null, 'aria-describedby': why?.id });
    box.checked = closed;
    box.addEventListener('click', (e) => {
      if (!isOff) return;
      e.preventDefault();
      if (locked()) change((p) => p);
    });
    box.addEventListener('change', () => change((p) => setRoute(p, id, { [key]: box.checked || undefined }), `close:${id}`));
    return h('div', {}, h('label', { class: 'switch' }, box, h('span', { class: 'track' }), t(text)), why);
  }
  function route(id) {
    const { layout } = now(), { cells, turns, stretches, ends } = layout.routes.find((r) => r.id === id), isCell = cells === 1;
    return [
      h('b', {}, routeName(layout, id)), hint(t('pjRouteInfo', { n: num(cells), k: num(turns) })),
      h('div', { class: 'acts' }, button('start', 'pjMoveStart', () => plan.begin('start')), button('end', 'pjMoveEnd', () => plan.begin('end'))),
      isCell ? null : h('div', { class: 'acts' }, stretches.length > 1 ? stretchChooser(stretches.length) : null, button('stretch', 'pjMoveStretch', () => plan.begin('stretch'))),
      endSwitch(id, 'start', 'closeStart', 'pjCloseStart', ends.start), endSwitch(id, 'end', 'closeEnd', 'pjCloseEnd', ends.end),
    ];
  }
  /** A value of the route selected. It is its own until the person goes back to the project, also when the two are equal. */
  function ownPanel(root, key, name) {
    const panel = createPanel(root, {
      keepField: true,
      shapes: { route: { groups: [{ id: key, controls: [{ ...controls[key], own: (q) => q.isOwn }] }] } },
      set(patch) {
        const { id } = plan.selection();
        change((p) => setRoute(p, id, patch), `${name}:${id}`);
        afterLeaving(panel.settle);
      },
    });
    return (route) => {
      root.hidden = !route;
      if (!route) return;
      panel.update({ shape: 'route', [key]: route[key] ?? now().project.settings[key], isOwn: route[key] !== undefined });
      for (const el of root.querySelectorAll('input, button')) if (locked()) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled');
    };
  }
  const drawValues = [ownPanel(width, 'width', 'width'), ownPanel(wallHeight, 'wallHeight', 'height')];
  // ---------------- the cables of a route ----------------
  const CABLES = 'project:cables';
  const cables = createCableList({
    side: 'r', title: 'pjByCables', route: { isBusy, project: () => now().project },
    use: ({ width: cells, height }, { route: id }) => change((p) => setRoute(p, id, { width: cells, wallHeight: height })), // no key: a step of its own
  });
  const cablesBox = h('div', { id: 'pjCables' }, cables.el);
  const cablesButton = h('button', { type: 'button', id: 'pjByCables', 'aria-controls': 'pjCables', onclick() {
    keepIsOpen(CABLES, !keptOpen(CABLES, false));
    openCables();
  } }, cables.title, h('span', { class: 'chev', 'aria-hidden': 'true' }));
  byCables.append(cablesButton, cablesBox);
  /** In a closed group nobody sees the list, so there it counts as closed. */
  function openCables() {
    const isOpen = keptOpen(CABLES, false);
    cablesButton.setAttribute('aria-expanded', String(isOpen));
    cablesBox.hidden = !isOpen;
    cables.open(isOpen && group.open);
  }
  group.addEventListener('toggle', openCables);
  openCables();
  function drawCables(id) {
    byCables.hidden = id === null;
    const { project, layout } = now();
    cables.update(id === null ? null : { project, layout, route: id, locked: locked() });
  }

  /** The side of the extra cell, where the width is even. */
  function sideButton({ id, width: own, extra }) {
    if ((own ?? now().project.settings.width) % 2) return [];
    const isLeft = extra === 'left';
    return [h('div', { class: 'acts' }, button('extra', 'pjOtherSide', () => change((p) => setRoute(p, id, { extra: isLeft ? undefined : 'left' }), `extra:${id}`), { 'aria-pressed': String(isLeft) }))];
  }
  function crossingsOf(id) {
    const met = now().layout.junctions.filter(({ kind, lines }) => (kind === 'X' || kind === 'crossing') && lines.some((l) => l.route === id));
    const entry = (junction) => h('button', { type: 'button', 'data-focus': `cross:${junction.id}`, onclick() {
      plan.select({ kind: 'junction', cell: junction.cell });
      const rows = [...head.querySelectorAll('[role=radio]')];
      (rows.find((b) => b.getAttribute('aria-checked') === 'true') ?? rows[0])?.focus();
    } }, junctionName(junction));
    return met.length ? [h('div', { class: 'crossings' }, longList('crossings', met, entry, draw))] : [];
  }
  const removeButton = () => button('delete', 'pjDelete', () => plan.remove(), { class: 'delete' });

  /** How many exits and open cells a part has, when it has some. */
  function cutsHint({ params }) {
    const q = clampParams(params), count = (...keys) => keys.reduce((n, key) => n + q[key].replaceAll('0', '').length, 0);
    const e = count('exitsL', 'exitsR', 'exitsJ'), o = count('opensL', 'opensR', 'opensJ');
    return e || o ? hint(t('pjCutsN', { e: num(e), o: num(o) })) : null;
  }

  // ---------------- a part placed by hand ----------------
  function part(id) {
    const { project, layout } = now(), { cell } = project.parts.find((p) => p.id === id), laid = layout.parts.find((p) => p.id === id);
    return [
      h('b', {}, partName(project, layout, id)), hint(`${t('pjAt', placeOf(cell))} · ${t('pjCovers', { n: num(laid.cells.length) })}`), cutsHint(laid),
      h('div', { class: 'acts' }, button('turn', 'pjTurn', () => plan.turn()), button('move', 'pjMove', () => plan.begin('move')), editButton('edit', 'pjEdit', id), removeButton()),
    ];
  }

  // ---------------- a part made by a route ----------------
  function place(id) {
    const { project, layout } = now(), laid = layout.parts.find((p) => p.id === id);
    return [h('b', {}, partName(project, layout, id)), hint(t('pjAt', partPlace(project, laid))), cutsHint(laid),
      h('div', { class: 'acts' }, editButton('one', 'pjEditOne', id))];
  }

  // ---------------- a junction ----------------
  /** Who passes under. Where a route crosses itself its name would say nothing, so the text tells its two stretches apart. */
  function underText({ lines }, i) {
    const { layout } = now(), [a, b] = lines;
    if (a.route !== b.route) return t('pjUnder', { a: routeName(layout, lines[i].route) });
    if (a.along && b.along && a.along !== b.along) return t(lines[i].along === 'row' ? 'pjUnderRow' : 'pjUnderCol');
    return t(i ? 'pjUnderSecond' : 'pjUnderFirst');
  }
  function crossing(junction) {
    const { cell, kind, choice, lines, options } = junction, isChoice = kind === 'X' || kind === 'crossing';
    if (!isChoice) {
      const { layout } = now(), names = listNames([...new Set(lines.map((l) => l.route))].map((id) => routeName(layout, id)));
      const reducer = kind === 'line' ? reducerAt(layout, junction) : null;
      return [h('b', {}, junctionName(junction)), hint(names), reducer && hint(shapeName(reducer.params)), kind === 'overlap' ? hint(t('pjWhySame')) : null];
    }
    const [first, second] = lines, under = (a, b) => ({ cell, under: a.route, over: b.route, along: a.along });
    /** The project can have changed since this was drawn: what is possible is asked again at the press. */
    const isPossible = (v) => !!now().layout.junctions.find((j) => j.id === junction.id)?.options?.[v]?.possible;
    const rows = [['joined', t('pjJoined'), { cell, under: null }], ['first', underText(junction, 0), under(first, second)], ['second', underText(junction, 1), under(second, first)]];
    const buttons = rows.map(([v, text, wanted]) => {
      const { possible, why, passage } = options[v], isOn = choice === v;
      const note = why.length ? whyText(why) : passage === null ? null : t('pjPassage', { n: num(passage) }), id = `why-${v}`;
      return h('button', {
        type: 'button', role: 'radio', 'data-v': v, 'data-focus': `choice:${v}`, 'aria-disabled': possible ? off() : 'true', 'aria-describedby': note && id,
        onclick() { if (!isOn && (locked() || (possible && isPossible(v)))) change((p) => setCrossing(p, wanted), 'crossing'); },
      }, icon(glyphOf(v === 'joined' ? { kind: 'X' } : { kind: 'crossing', choice: v, lines }), '-7 -7 14 14'),
      h('span', {}, text, note && hint(note, id)), isOn ? (possible ? tick() : warning()) : null);
    });
    choose(buttons, (b) => b.dataset.v === choice);
    const title = junctionName(junction), group = h('div', { class: 'choices', role: 'radiogroup', 'aria-label': title, 'aria-describedby': 'pjUnderHint' }, buttons);
    arrows(group, () => buttons);
    const isTight = Object.values(options).some(({ why, passage }) => passage !== null || why.includes('low'));
    return [h('b', {}, title), hint(t('pjUnderHint'), 'pjUnderHint'), group, isTight ? hint(t('pjMoreRoom')) : null];
  }

  function content() {
    const chosen = plan.selection();
    if (!chosen) return [hint(t('pjSelNone'))];
    if (chosen.kind === 'junction') return crossing(now().layout.junctions.find((j) => String(j.cell) === String(chosen.cell)));
    return { route, part, place }[chosen.kind](chosen.id);
  }
  /** The group for what is selected now. While the plan is not shown it cannot take the focus. */
  function draw() {
    const home = $('planView').hidden ? title : $('plan');
    const chosen = plan.selection(), chosenRoute = chosen?.kind === 'route' ? now().project.routes.find((r) => r.id === chosen.id) : null;
    const isMore = document.activeElement?.dataset?.focus?.startsWith('more:');
    const held = [width, wallHeight, byCables].find((root) => root.contains(document.activeElement)); // never drawn anew, only hidden
    keepFocus(body, () => {
      head.replaceChildren(...content().filter(Boolean));
      for (const drawValue of drawValues) drawValue(chosenRoute);
      between.replaceChildren(...(chosenRoute ? [hint(t('pjWidthOn')), ...sideButton(chosenRoute)] : []));
      drawCables(chosenRoute?.id ?? null);
      foot.replaceChildren(...(chosenRoute ? [...crossingsOf(chosen.id), h('div', { class: 'acts' }, removeButton())] : []));
    }, () => (isMore ? title : home));
    if (held?.hidden) home.focus({ preventScroll: true });
  }
  return {
    draw,
    /** Project is left, or a part of it is in the editor: nothing is searched until the next drawing. */
    rest() { cables.update(null); },
    /** Open the group and put the focus on its title. */
    focus() {
      group.open = true;
      title.focus();
    },
  };
}
