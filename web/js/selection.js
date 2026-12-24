// The group Selection of the panel: what is selected on the plan, and what can be done with it. Everything on the plan that
// is done with a pointer has a button here.
import { setCrossing, setRoute } from './project.js';
import { glyphOf } from './plan-drawing.js';
import { junctionName, listNames, partName, placeOf, routeName, whyText } from './plan-texts.js';
import { h, keepOpen, num } from './controls.js';
import { arrows, choose, keepFocus } from './focus.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const hint = (text, id = null) => h('small', { class: 'hint', id }, text);

function picture(d, box) {
  const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  for (const [k, v] of Object.entries({ class: 'ico', viewBox: box, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}
const tick = () => picture('m5 12 5 5 9-10', '0 0 24 24');
const warning = () => picture('M12 4 2.5 20h19zM12 10v4M12 17h.01', '0 0 24 24');

/** `change(fn, key)` and `locked()` are those of the planner; `now()` gives { project, layout }. */
export function createSelection({ plan, change, locked, now }) {
  const group = $('pjSel'), body = $('pjSelBody');
  keepOpen(group, 'project:selection', true);
  // Off while another tab waits for an answer: a press then says why nothing happens, as each change does.
  const off = () => (locked() ? 'true' : null);
  const button = (key, text, act, more = {}) => h('button', { type: 'button', 'data-focus': `act:${key}`, 'aria-disabled': off(), onclick: act, ...more }, t(text));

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
      h('div', { class: 'acts' }, removeButton()),
    ];
  }
  const removeButton = () => button('delete', 'pjDelete', () => plan.remove(), { class: 'delete' });

  // ---------------- a part placed by hand ----------------
  function part(id) {
    const { project, layout } = now(), { cell } = project.parts.find((p) => p.id === id);
    return [
      h('b', {}, partName(project, id)), hint(`${t('pjAt', placeOf(cell))} · ${t('pjCovers', { n: num(layout.parts.find((p) => p.id === id).cells.length) })}`),
      h('div', { class: 'acts' }, button('turn', 'pjTurn', () => plan.turn()), button('move', 'pjMove', () => plan.begin('move')), removeButton()),
    ];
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
      const names = listNames([...new Set(lines.map((l) => l.route))].map((id) => routeName(now().layout, id)));
      return [h('b', {}, junctionName(junction)), hint(names), kind === 'overlap' ? hint(t('pjWhySame')) : null];
    }
    const [first, second] = lines, under = (a, b) => ({ cell, under: a.route, over: b.route, along: a.along });
    const rows = [['joined', t('pjJoined'), { cell, under: null }], ['first', underText(junction, 0), under(first, second)], ['second', underText(junction, 1), under(second, first)]];
    const buttons = rows.map(([v, text, wanted]) => {
      const { possible, why, passage } = options[v], isOn = choice === v;
      const note = why.length ? whyText(why) : passage === null ? null : t('pjPassage', { n: num(passage) }), id = `why-${v}`;
      return h('button', {
        type: 'button', role: 'radio', 'data-v': v, 'data-focus': `choice:${v}`, 'aria-disabled': possible ? off() : 'true', 'aria-describedby': note && id,
        onclick() { if (!isOn && (possible || locked())) change((p) => setCrossing(p, wanted), 'crossing'); },
      }, picture(glyphOf(v === 'joined' ? { kind: 'X' } : { kind: 'crossing', choice: v, lines }), '-7 -7 14 14'),
      h('span', {}, text, note && hint(note, id)), isOn ? (possible ? tick() : warning()) : null);
    });
    choose(buttons, (b) => b.dataset.v === choice);
    const title = junctionName(junction), group = h('div', { class: 'choices', role: 'radiogroup', 'aria-label': title, 'aria-describedby': 'pjUnderHint' }, buttons);
    arrows(group, () => buttons);
    const isTight = Object.values(options).some(({ why, passage }) => passage !== null || why.includes('low'));
    return [h('b', {}, title), hint(t('pjUnderHint'), 'pjUnderHint'), group, isTight ? hint(t('pjMoreRoom')) : null];
  }

  return {
    /** The group for what is selected now; without a selection it is not there. */
    draw() {
      const chosen = plan.selection();
      const content = () => {
        if (!chosen) return [];
        if (chosen.kind === 'route') return route(chosen.id);
        return chosen.kind === 'part' ? part(chosen.id) : crossing(now().layout.junctions.find((j) => String(j.cell) === String(chosen.cell)));
      };
      keepFocus(body, () => body.replaceChildren(...content().filter(Boolean)), () => $('plan'));
      if (!chosen && group.contains(document.activeElement)) $('plan').focus({ preventScroll: true });
      group.hidden = !chosen;
    },
  };
}
