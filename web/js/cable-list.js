// The list of cables, and the answer to "how wide for these cables?": which cables go through, whether they fit in what is
// shown, and which size would do. The rule is in cables.js and the kept list in state.js; here are the rows and the texts.
// The page has rows, the storage has entries. A row without a thickness is on the page only, and is not counted.
import { armWidth } from '../geometry.js';
import { COUNTS, FULL, KINDS, MOST, SIZES, addCable, countFrom, partAdvice, sizeFrom } from './cables.js';
import { h, icon, num, tick, warning } from './controls.js';
import { afterLeaving, giveValue, keepFocus, say } from './focus.js';
import { t } from './i18n.js';
import { getCables, setCables } from './state.js';

const NAMES = {
  usb: 'cbUsb', network: 'cbNetwork', hdmi: 'cbHdmi', displayport: 'cbDisplayport', flat: 'cbFlat', round: 'cbRound', strip: 'cbStrip', other: 'cbOther',
};
const SAY_MS = 1000; // from the last change to what is read aloud
const hint = (text) => h('small', { class: 'hint' }, text);

// ---------------- the answer in words ----------------
const sizeText = ({ width, height }) => t('cbSize', { w: width === 1 ? t('cbCells1') : t('cbCellsN', { n: num(width) }), h: num(height) });
function verdictText({ enough, percent, space, why }, thickest) {
  if (enough) return t('cbOk', { p: num(percent), m: num(FULL) });
  if (percent === null) return t('cbNoRoom');
  const most = Math.floor((Math.min(space.width, space.height) - 1) * 10 + 1e-6) / 10; // rounded down: that thick still fits
  const thick = () => (most < SIZES.min ? t('cbNoRoom') : t('cbThick', { s: num(thickest), m: num(most) }));
  return why.map((reason) => (reason === 'full' ? t('cbFull', { p: num(percent), m: num(FULL) }) : thick())).join(' ');
}
/** Which place of a part counts, where it has wider or higher ones too: a key, or null. `q`: limited parameters. */
function decidingPlace(q) {
  if (q.shape === 'T' || q.shape === 'X') return new Set([...(q.shape === 'X' ? 'ABCD' : 'ABC')].map((arm) => armWidth(q, arm))).size > 1 ? 'cbArm' : null;
  if (q.shape === 'ramp') return q.H0 !== q.H1 ? 'cbLow' : null;
  return { reducer: 'cbNarrow', bridge: 'cbUnder' }[q.shape] ?? null;
}
const nothingText = ({ percent, thick }) => (thick ? t('cbNoneThick', { s: num(thick.size), n: num(thick.needs) }) : t('cbNone', { p: num(percent) }));
function exitText({ thickest: passes, all }, thickest) {
  if (!passes) return t('cbExitThick', { s: num(thickest) });
  return all ? null : t('cbExitAll');
}

// ---------------- the list ----------------
/** `side`: the letter of this list in ids and `data-focus`. `title`: the key of its title. `use(suggestion)` sets a size, and
 *  gives true when it was taken. */
export function createCableList({ side, title: titleKey, use }) {
  let what = null;      // what the answer is for: { params, visit }
  let isOpen = false;
  let rows = [];        // { id, kind, size, count, refused }; size null: not typed yet; refused: { size, count }, what was typed and not taken
  let seen = null;      // the kept list that the rows stand for
  let lastId = 0;
  const views = new Map(); // id of a row -> its elements, made once and then written to
  const idOf = (name) => `cable-${side}-${name}`;

  // ---------------- elements ----------------
  const title = h('span');
  const options = KINDS.map(({ id }) => h('option', { value: id }));
  const kind = h('select', { id: idOf('kind'), 'data-focus': `cable:${side}-kind`, onchange: drawAdd }, options);
  const kindLabel = h('label', { for: idOf('kind') });
  const add = h('button', { type: 'button', 'data-focus': `cable:${side}-add`, onclick: addOne });
  const most = h('small', { class: 'hint', id: idOf('most'), role: 'status' });
  const empty = hint(''), usual = hint(''), rule = hint('');
  const list = h('ul');
  const answer = h('div', { class: 'cable-answer', role: 'group', 'aria-labelledby': idOf('verdict'), hidden: true });
  answer.addEventListener('blur', () => answer.removeAttribute('tabindex'));
  const spoken = h('p', { class: 'sr cable-say', role: 'status' });
  const el = h('div', { class: 'cables' }, h('div', { class: 'field' }, kindLabel, h('div', { class: 'cable-add' }, h('span', { class: 'numbox text' }, kind), add), most),
    empty, list, answer, usual, rule, spoken);

  function createRow({ id, refused }) {
    const name = h('span', { class: 'name' });
    const field = (key, inputmode) => {
      const note = h('small', { id: idOf(`${key}${id}`), role: 'status' });
      const input = h('input', { type: 'text', inputmode, autocomplete: 'off', 'data-focus': `${key}:${side}${id}`, 'aria-describedby': note.id });
      if (refused[key]) input.value = refused[key].text;
      input.addEventListener('change', () => giveValue(input, () => {
        take(id, key, input);
        afterLeaving(drawNow);
      }));
      return { input, note };
    };
    const size = field('size', 'decimal'), count = field('count', 'numeric');
    const remove = h('button', { type: 'button', class: 'icon', 'data-focus': `remove:${side}${id}`, onclick: () => removeOne(id) }, icon('M6 6l12 12M18 6 6 18'));
    const li = h('li', {}, name, h('div', { class: 'cable-values' },
      h('span', { class: 'numbox size' }, size.input, h('span', {}, 'mm')), h('span', { class: 'numbox count' }, h('span', { 'aria-hidden': 'true' }, '×'), count.input), remove),
    size.note, count.note);
    return { li, name, remove, size, count };
  }

  // ---------------- changing the list ----------------
  const entriesOf = (some) => some.filter(({ size }) => size !== null).map(({ kind: id, size, count }) => ({ kind: id, size, count }));
  /** Put these rows in the place of the others. False, and nothing changes, when the kept list cannot take them. */
  function commit(next) {
    if (!setCables(entriesOf(next))) return false;
    rows = next;
    seen = getCables();
    return true;
  }
  /** What was typed counts at once, or stays in its field as refused. */
  function take(id, key, input) {
    const row = rows.find((r) => r.id === id), value = (key === 'size' ? sizeFrom : countFrom)(input.value);
    const withRow = (change, error) => rows.map((r) => (r === row ? { ...r, ...change, refused: { ...r.refused, [key]: error } } : r));
    if (value !== null && commit(withRow({ [key]: value }, null))) input.value = num(value);
    else rows = withRow({}, { text: input.value, isFull: value !== null }); // allowed, but another tab has filled the list
  }
  function addOne() {
    const next = addCable(rows, kind.value)?.map((row) => (row.id ? row : { ...row, id: ++lastId, refused: {} }));
    if (!next || !commit(next)) return;
    drawNow();
    if (kind.value === 'other') views.get(lastId).size.input.focus();
  }
  function removeOne(id) {
    commit(rows.filter((row) => row.id !== id));
    drawNow();
    kind.focus();
  }

  // ---------------- drawing ----------------
  /** Another list is kept than the one seen last: new rows, then those that are only here. Gives whether it was so. */
  function readRows() {
    const kept = getCables();
    if (kept === seen) return false;
    seen = kept;
    rows = [...kept.map((entry) => ({ ...entry, id: ++lastId, refused: {} })), ...rows.filter(({ size }) => size === null)];
    return true;
  }
  /** `isAnew`: with new elements for all rows, also when the kept list is the one seen last. */
  function drawNow(isAnew = false) {
    const isRead = readRows(), number = rows.reduce((sum, { size, count }) => sum + (size === null ? 0 : count), 0);
    say(title, number ? `${t(titleKey)} (${num(number)})` : t(titleKey));
    if (!isOpen) return;
    KINDS.forEach(({ id, size }, i) => say(options[i], size === null ? t(NAMES[id]) : `${t(NAMES[id])} · ${num(size)} mm`));
    say(kindLabel, t('cbKind'));
    say(add, t('cbAdd'));
    drawAdd();
    drawRows(isRead || isAnew);
    drawAnswer();
  }
  function drawAdd() {
    say(most, rows.length >= MOST ? t('cbMost', { n: num(MOST) }) : '');
    const isOff = !addCable(rows, kind.value);
    for (const [name, value] of [['aria-disabled', 'true'], ['aria-describedby', most.id]]) if (isOff) add.setAttribute(name, value); else add.removeAttribute(name);
  }
  function drawRows(isAnew) {
    keepFocus(list, () => {
      if (isAnew) {
        views.clear();
        list.replaceChildren();
      }
      for (const [id, { li }] of views) {
        if (rows.some((row) => row.id === id)) continue;
        li.remove();
        views.delete(id);
      }
      for (const row of rows) {
        if (!views.has(row.id)) {
          views.set(row.id, createRow(row));
          list.append(views.get(row.id).li);
        }
        drawRow(row, views.get(row.id));
      }
    }, () => kind);
    list.setAttribute('aria-label', t('cbList'));
    list.hidden = usual.hidden = rule.hidden = !rows.length;
    empty.hidden = !!rows.length;
    say(empty, t('cbEmpty'));
    say(usual, t('cbUsual'));
    say(rule, t('cbRule'));
  }
  function drawRow({ kind: id, size, count, refused }, view) {
    const name = t(NAMES[id]), removeName = `${t('remove')}: ${name}`;
    say(view.name, name);
    view.size.input.setAttribute('aria-label', t('cbSizeOf', { name }));
    view.count.input.setAttribute('aria-label', t('cbCountOf', { name }));
    view.remove.setAttribute('aria-label', removeName);
    view.remove.title = t('remove');
    const limits = ({ min, max }, v) => ({ a: num(min), b: num(max), v: num(v) });
    drawField(view.size, size, refused.size, size === null ? t('cbNeedSize', limits(SIZES)) : t('cbBadSize', limits(SIZES, size)), size === null);
    drawField(view.count, count, refused.count, t('cbBadCount', limits(COUNTS, count)));
  }
  /** `isOwed`: the text stands there also before anything was refused, as a hint. */
  function drawField({ input, note }, value, error, text, isOwed = false) {
    if (!error && input !== document.activeElement) input.value = value === null ? '' : num(value);
    if (error) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    const shown = error?.isFull ? t('cbMost', { n: num(MOST) }) : error || isOwed ? text : '', look = error ? 'warned' : 'hint';
    if (note.textContent === shown && note.className === look) return; // it is read aloud
    note.className = look;
    note.replaceChildren(...(error ? [warning(), h('span', {}, shown)] : [shown]));
  }

  // ---------------- the answer ----------------
  function drawAnswer() {
    const advice = what && partAdvice(what.params, seen);
    const { lines, text } = advice ? answerFor(advice) : { lines: [], text: '' };
    keepFocus(answer, () => {
      answer.hidden = !advice;
      answer.replaceChildren(...lines);
    }, readyForFocus);
    if (!advice && document.activeElement === answer) kind.focus();
    announce(text);
  }
  /** The answer as elements, and as what is read aloud of it. */
  function answerFor({ now, exits, suggestions, largest }) {
    const { params, visit } = what, thickest = Math.max(...seen.map(({ size }) => size));
    const isOnRoute = !!visit?.fixed('widthUnits'); // its size is set on the route, and so are the suggestions
    const verdict = verdictText(now, thickest), place = decidingPlace(params), offered = isOnRoute ? [] : suggestions;
    const nothing = isOnRoute || !largest ? null : nothingText(largest), exit = exits && exitText(exits, thickest);
    return {
      lines: [
        h('p', { class: `verdict${now.enough ? '' : ' bad'}` }, now.enough ? tick() : warning(), h('span', { id: idOf('verdict') }, verdict)),
        place && hint(t(place)),
        ...(offered.length ? [h('p', { class: 'offer', id: idOf('offer') }, t(now.enough ? 'cbSmaller' : 'cbBigger')), h('ul', { 'aria-labelledby': idOf('offer') }, offered.map(suggestionRow))] : []),
        nothing && h('p', {}, nothing),
        exit && hint(exit),
        isOnRoute && hint(t('cbOnRoute')),
      ].filter(Boolean),
      text: [verdict, place && t(place), offered.length ? t('cbSaySuggest', { n: num(offered.length) }) : nothing].filter(Boolean).join(' '),
    };
  }
  function suggestionRow(suggestion, i) {
    const size = sizeText(suggestion), drawnFor = { what, cables: seen };
    return h('li', {}, h('div', {}, h('b', {}, size), hint(t('cbWould', { p: num(suggestion.percent) }))), h('button', {
      type: 'button', 'data-focus': `use:${side}${i + 1}`, 'aria-label': `${t('cbUse')}: ${size}`, 'aria-disabled': what.visit?.locked ? 'true' : null, onclick: () => press(suggestion, drawnFor),
    }, t('cbUse')));
  }
  /** Use a suggestion, unless something has changed since it was drawn: then the new answer is shown and nothing is set. */
  function press(suggestion, drawnFor) {
    const isCurrent = drawnFor.what === what && drawnFor.cables === getCables();
    isQuiet = true; // the focus reads the answer
    if (isCurrent && !use(suggestion)) {
      isQuiet = false;
      return;
    }
    drawNow();
    readyForFocus().focus();
  }
  /** What takes the focus of a button that is gone: the answer, which is then read. */
  function readyForFocus() {
    if (answer.hidden) return kind;
    answer.setAttribute('tabindex', '-1');
    return answer;
  }

  // ---------------- what is read aloud ----------------
  let isQuiet = false; // the next answer is known already, or read by other means
  let noted = '', timer = 0;
  /** Say an answer once, a moment after the last change. */
  function announce(text) {
    if (isQuiet) {
      isQuiet = false;
      hush();
    } else if (text !== noted) {
      clearTimeout(timer);
      timer = setTimeout(() => say(spoken, text), SAY_MS);
    }
    noted = text;
  }
  function hush() {
    clearTimeout(timer);
    say(spoken, '');
  }

  const draw = () => afterLeaving(drawNow);
  return {
    el, title,
    /** The list was opened or closed. What was typed and does not count goes with it. */
    open(on) {
      if (on === isOpen) return;
      isOpen = on;
      rows = rows.filter(({ size }) => size !== null).map((row) => ({ ...row, refused: {} }));
      isQuiet = on;
      if (!on) hush();
      drawNow(on);
    },
    /** The answer is for something else: { params, visit }, limited parameters and what a visit says of them, or null. */
    update(next) {
      what = next;
      draw();
    },
    /** The kept list can have changed elsewhere. */
    draw,
  };
}
