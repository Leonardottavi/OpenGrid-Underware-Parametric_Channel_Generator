// The plates of the print list on the page: the summary or what stands in its place, what is on no plate and why, a drawing
// of each plate, and what is read aloud of them. Everything is drawn from the state of plate-work.js; nothing is built here.
import { buildError } from './builder.js';
import { h, longList, num, startOver, warning } from './controls.js';
import { keepFocus, say } from './focus.js';
import { getLang, t } from './i18n.js';
import { fileName } from './naming.js';
import { listNames } from './plan-texts.js';
import { settingsOf } from './plate-work.js';

const SIGN_MS = 150;   // before the sign that the plates are worked out
const SPEAK_MS = 1000; // after the last change, so that several presses of + are one message
const FIRST = 10;      // plates, kinds on a plate and entries drawn at first, and with each "show more"
const WHY = { long: 'plWhyLong', corner: 'plWhyCorner', tall: 'plWhyTall' };

const fileNames = new Map(); // by hash
/** The 3MF name of a part of the list. */
export function fileNameOf(hash) {
  if (!fileNames.has(hash)) fileNames.set(hash, fileName(settingsOf(hash).params, '3mf'));
  return fileNames.get(hash);
}
/** Name of a part of the list, on the page and in the files, also when it was saved without one. */
export const partName = ({ name, hash }) => name || fileNameOf(hash);

const copies = (list) => list.reduce((n, { qty }) => n + qty, 0);
const times = (n) => `× ${num(n)}`;
/** Sizes in mm, rounded up to one decimal: a part of 180.04 mm must not read 180 beside a plate of 180. */
const sizes = (...mm) => mm.map((x) => num(Math.ceil(Math.round(x * 100) / 10) / 10)).join(' × ');

// ---------------- the drawing of a plate ----------------
// One unit is one millimetre. The front edge is at the bottom: the parts are in a group that is turned over once, and the
// numbers stand outside it, or they would be mirrored.
const USUAL = 232;     // px, the longer side of a drawing where the window has room for it
const ROOM = 14;       // px that a number of two digits needs, and the sign of a turn beside a number
const LETTERS = 11;    // px, their size: no line may cross a square of it around the middle of a number. One digit needs no more
const LINES = 24;      // across an outline, in search of room for its number
const mk = (tag, attrs, ...kids) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};

/** The parts on a plate by item: item -> { number, qty, turned }, numbered as they first come. */
function kindsOn(places) {
  const kinds = new Map();
  for (const { piece, turned } of places) {
    if (!kinds.has(piece)) kinds.set(piece, { number: kinds.size + 1, qty: 0, turned: 0 });
    const kind = kinds.get(piece);
    kind.qty++;
    if (turned) kind.turned++;
  }
  return kinds;
}

/** { box, fit() }: the drawing, and what writes its numbers for the size it has on the page now. */
function drawing({ width, depth, corner }, parts, places, kinds) {
  const edge = Math.max(width, depth) / USUAL, wide = width + 2 * edge, high = depth + 2 * edge; // with the outline of the plate
  const shapes = places.map(({ piece, x, y, turned }) => mk('path', { d: lookOf(parts[piece], turned).d, transform: `translate(${x} ${y})` }));
  const numbers = mk('g', {});
  const box = h('div', {}, mk('svg', { viewBox: `${-edge} ${-edge} ${wide} ${high}` }, // it has its size before the browser draws what is in it
    mk('g', { transform: `matrix(1 0 0 -1 0 ${depth})` }, mk('path', { class: 'bed', d: `M0 0H${width}V${depth}H0Z` }), ...(corner ? [hatched(corner, 5 * edge)] : []), mk('g', { class: 'parts' }, ...shapes)),
    numbers));
  box.style.setProperty('--shape', `${width} / ${depth}`);
  let unit = 0; // mm in a pixel
  const numberOf = ({ piece, x, y, turned }) => {
    const { number } = kinds.get(piece), need = Math.max(ROOM, 7 * `${number}`.length);
    const spot = lookOf(parts[piece], turned).spots.find(({ across, along, clear }) => clear / unit >= LETTERS && (number < 10 || (across / unit >= need && along / unit >= ROOM)));
    if (!spot) return []; // the text beside the drawing has everything
    return [mk('text', { x: x + spot.x, y: depth - y - spot.y }, turned && spot.across / unit >= need + ROOM ? `${number} ↻` : `${number}`)];
  };
  return {
    box,
    fit() {
      const size = box.getBoundingClientRect(), now = Math.max(wide / size.width, high / size.height);
      if (now === unit || !Number.isFinite(now)) return; // the same, or not on the screen
      unit = now;
      box.style.setProperty('--unit', unit);
      numbers.replaceChildren(...places.flatMap(numberOf));
    },
  };
}
/** The corner that is kept free, front left, with a slanted line every `step`. */
function hatched([w, d], step) {
  let lines = `M0 0H${w}V${d}H0Z`;
  for (let c = step; c < w + d; c += step) lines += `M${Math.max(0, c - d)} ${Math.min(c, d)}L${Math.min(c, w)} ${Math.max(0, c - w)}`;
  return mk('path', { class: 'corner', d: lines });
}

const looks = new WeakMap(); // built part -> how it is drawn [as it is, turned]
/** The path of a part as it lies, from the front left corner of its box, and the places for its number: the best one in the
 *  part, then the best one in what its box leaves free, such as the inside of a frame. No other part comes there. */
function lookOf(part, turned) {
  if (!looks.has(part)) looks.set(part, []);
  const both = looks.get(part);
  return both[+turned] ??= (() => {
    const { w, d, outline } = part, seen = outline ?? [[[0, 0], [w, 0], [w, d], [0, d]]];
    const rings = turned ? seen.map((ring) => ring.map(([x, y]) => [d - y, x])) : seen; // a quarter turn counter-clockwise, as in the file
    const path = rings.map((ring) => `M${ring.map((point) => point.map((mm) => +mm.toFixed(2)).join(' ')).join('L')}Z`).join('');
    const [across, along] = turned ? [d, w] : [w, d], frame = [[0, 0], [across, 0], [across, along], [0, along]];
    return { d: path, spots: [rings, [...rings, frame]].map((area) => spotIn(area, [across, along])) };
  })();
}
/** The stretches of a line that are inside the outline, where the axis `axis` has the value `at`: [[from, to]]. */
function stretches(rings, axis, at) {
  const cuts = [];
  for (const ring of rings) {
    ring.forEach((b, i) => {
      const a = ring.at(i - 1);
      if ((a[axis] > at) !== (b[axis] > at)) cuts.push(a[1 - axis] + (at - a[axis]) / (b[axis] - a[axis]) * (b[1 - axis] - a[1 - axis]));
    });
  }
  cuts.sort((a, b) => a - b);
  return Array.from({ length: cuts.length >> 1 }, (_, i) => cuts.slice(2 * i, 2 * i + 2));
}
/** The side of the largest square around a point that no line of the outline crosses. */
function clearAt(rings, x, y) {
  let least = Infinity;
  for (const ring of rings) {
    ring.forEach(([bx, by], i) => {
      const [ax, ay] = ring.at(i - 1), px = ax - x, py = ay - y, dx = bx - ax, dy = by - ay;
      // the nearest point of a side is an end of it, or lies level with the point or on a diagonal through it
      for (const at of [0, 1, -px / dx, -py / dy, (py - px) / (dx - dy), -(px + py) / (dx + dy)]) {
        if (at >= 0 && at <= 1) least = Math.min(least, Math.max(Math.abs(px + at * dx), Math.abs(py + at * dy)));
      }
    });
  }
  return 2 * least;
}
/** The place with the most room around it, the nearest to the middle when several are alike:
 *  { x, y, across, along, clear }, the free width and depth there and the side of the free square. The middle of the box of a curve is outside the part. */
function spotIn(rings, [w, d]) {
  let best = { x: w / 2, y: d / 2, across: 0, along: 0, clear: 0 }, most = -1, off = 0;
  for (let i = 0; i < LINES; i++) {
    const y = (i + 0.5) / LINES * d;
    for (const [from, to] of stretches(rings, 1, y)) {
      const x = (from + to) / 2, [front, end] = stretches(rings, 0, x).find(([a, b]) => a <= y && y <= b) ?? [y, y];
      const across = to - from, along = end - front, clear = clearAt(rings, x, y), room = Math.round(clear / 2), away = Math.hypot(x - w / 2, y - d / 2);
      if (room < most || (room === most && away >= off)) continue;
      best = { x, y, across, along, clear };
      most = room;
      off = away;
    }
  }
  return best;
}

// ---------------- the page ----------------
/** `act` = { stop(), retry(hash), edit(hash), alone(item), plate(n) }: what the buttons ask for. */
export function createPlateView(dialog, act) {
  const $ = (id) => dialog.querySelector(`#${id}`);
  const sum = $('plSum'), spin = sum.querySelector('.spin'), text = $('plSumText'), more = $('plSumMore');
  const stopBtn = $('plStop'), retryBtn = $('plRetry'), out = $('plOut'), live = $('plLive');
  let shown = null; // what is on the screen: { state, slow, waiting, plate, lang }; null while the list is closed

  /** Draw a state. `plate`: the one it was worked out for; `slow`: Stop is offered; `waiting`: a download waits for the
   *  plates, and Stop is beside its button. */
  function draw(state, { slow, waiting, plate }) {
    const before = shown, lang = getLang();
    shown = { state, slow, waiting, plate, lang };
    drawSum();
    if (state !== before?.state || lang !== before.lang) drawOut();
    listen(before);
  }
  /** The list was closed. */
  function close() {
    for (const timer of [sign, settling]) clearTimeout(timer);
    sign = settling = 0;
    hasSign = false;
    shown = back = null;
    live.textContent = text.textContent = more.textContent = '';
    for (const el of [spin, stopBtn, retryBtn]) el.hidden = true;
    for (const el of [sum, out]) keepHeight(el, false);
    out.removeAttribute('aria-busy');
    out.replaceChildren();
  }

  /** While the plates are worked out both places keep the height they had, or everything below would jump. */
  const kept = new Set();
  function keepHeight(el, on) {
    if (on === kept.has(el)) return;
    if (on) kept.add(el); else kept.delete(el);
    el.style.minHeight = on ? `${el.getBoundingClientRect().height}px` : '';
  }
  /** The summary can hold the focus when a button that had it is gone. */
  function toSum(options) {
    sum.tabIndex = -1;
    sum.focus(options);
  }
  sum.addEventListener('blur', () => sum.removeAttribute('tabindex'));

  // ---------------- the summary, or what stands in its place ----------------
  let sign = 0, hasSign = false; // the sign that the plates are worked out waits, or is there
  function drawSum() {
    const { state, slow, waiting } = shown, isBusy = state.kind === 'working', at = document.activeElement;
    keepHeight(sum, isBusy);
    if (!isBusy) {
      clearTimeout(sign);
      sign = 0;
      hasSign = false;
    } else if (!sign) sign = setTimeout(() => { hasSign = true; drawSum(); }, SIGN_MS);
    const isBlank = isBusy && !hasSign;
    spin.hidden = !isBusy || isBlank;
    text.textContent = isBlank ? '' : sumText(state);
    more.textContent = isBlank ? '' : moreText(state, slow);
    stopBtn.hidden = !isBusy || !slow || waiting;
    retryBtn.hidden = !['stopped', 'engine'].includes(state.kind);
    if (at === stopBtn && stopBtn.hidden && !retryBtn.hidden) retryBtn.focus();
    else if ([stopBtn, retryBtn].includes(at) && at.hidden) toSum();
  }
  function sumText(state) {
    if (state.kind === 'empty') return '';
    if (state.kind === 'working') return t('plWorking', { n: num(state.done + 1), m: num(state.total) });
    if (state.kind !== 'ready') return t('plStopped');
    const { plates, placed, grams } = state, left = copies(state.left), failed = copies(state.failed);
    return [
      !placed ? t('plNothing') : t('plSum', {
        parts: placed === 1 ? t('plParts1') : t('listParts', { n: num(placed) }),
        plates: plates.length === 1 ? t('plPlates1') : t('plPlatesN', { n: num(plates.length) }), g: num(grams),
      }),
      left && (left === 1 ? t('plLeft1') : t('plLeftN', { n: num(left) })),
      failed && (failed === 1 ? t('plFail1') : t('plFailN', { n: num(failed) })),
    ].filter(Boolean).join(' ');
  }
  function moreText({ kind, items, part, error }, slow) {
    if (kind === 'stopped') return t('plStoppedAt', { part: partName(items[part]) });
    return kind === 'engine' ? buildError(error) : kind === 'working' && slow ? t('plSlow') : '';
  }
  stopBtn.addEventListener('click', () => act.stop());
  retryBtn.addEventListener('click', (e) => {
    if (e.detail > 1) return; // the second click of a double click on Stop lands here
    toSum();
    act.retry();
  });

  // ---------------- what is on no plate, and the plates ----------------
  let back = null; // the button that had the focus when the plates were taken away: its data-focus
  const find = (key) => [...out.querySelectorAll('[data-focus]')].find((el) => el.dataset.focus === key);
  const lastPlate = () => [...out.querySelectorAll('.plate .get')].at(-1);
  function drawOut() {
    const { state } = shown, isBusy = state.kind === 'working', at = document.activeElement;
    if (state.kind !== 'ready') {
      if (out.contains(at)) {
        back = at.dataset.focus ?? null;
        toSum({ preventScroll: true });
      }
      if (!isBusy) back = null;
      keepHeight(out, isBusy);
      if (isBusy) out.setAttribute('aria-busy', 'true'); else out.removeAttribute('aria-busy');
      out.replaceChildren(); // so that no key, press or reader reaches an old plate
      return;
    }
    out.removeAttribute('aria-busy');
    const isPlate = (back ?? at?.dataset?.focus)?.startsWith('plate:');
    drawn = [];
    keepFocus(out, () => out.replaceChildren(...leftGroup(), ...failedGroup(), ...plateGroup()), () => {
      const next = isPlate && lastPlate();
      if (!next) toSum({ preventScroll: true });
      return next || null;
    });
    if (back && at === sum) (find(back) ?? (isPlate ? lastPlate() : null))?.focus({ preventScroll: true }); // who moved on is left alone
    back = null;
    keepHeight(out, false);
    fitAll();
  }
  let drawn = []; // the drawings on the page
  const fitAll = () => { for (const { fit } of drawn) fit(); };
  window.addEventListener('resize', fitAll);
  const lists = new Set(); // their names
  /** A long list as `tag`, with what follows it when there are more entries. */
  function listed(tag, attrs, name, items, entry) {
    lists.add(name);
    const all = longList(name, items, entry, drawOut, 0, FIRST), entries = all.filter((el) => el.localName === 'li');
    return [h(tag, attrs, entries), ...all.slice(entries.length)];
  }
  const button = (key, name, words, onclick) => h('button', { type: 'button', 'data-focus': key, 'aria-label': `${words}: ${name}`, onclick }, words);
  const misfit = ({ item, qty }, lines, second) => {
    const it = shown.state.items[item], name = partName(it);
    return h('li', { class: 'misfit' }, warning(), h('div', {},
      h('b', {}, name, h('span', {}, ` ${times(qty)}`)), lines.map((line) => h('p', {}, line)),
      h('div', { class: 'acts' }, button(`edit:left-${it.id}`, name, t('listEdit'), () => act.edit(it.hash)), second(it, name))));
  };

  function leftGroup() {
    const { state: { items, parts, left }, plate: { width, depth, height } } = shown;
    if (!left.length) return [];
    const flat = left.some(({ why }) => why.includes('long') || why.includes('corner')); // a diagonal could help
    const entry = (one) => {
      const { w, d, h: high } = parts[one.item], { shape } = settingsOf(items[one.item].hash).params;
      return misfit(one, [
        t('plSizes', { part: sizes(w, d, high), plate: sizes(width, depth, ...(height === null ? [] : [height])) }),
        ...one.why.map((code) => t(WHY[code])),
        ...(shape === 'straight' && one.why.includes('long') ? [t('plHelpStraight')] : []),
      ], (it, name) => button(`alone:left-${it.id}`, name, t('plAlone'), () => act.alone(it)));
    };
    return [h('h3', {}, t('plLeftTitle')), h('small', { class: 'hint' }, [flat && t('plDiagonal'), t('plAloneHint')].filter(Boolean).join(' ')),
      ...listed('ul', { class: 'misfits' }, 'left', left, entry)];
  }
  function failedGroup() {
    const { failed } = shown.state;
    if (!failed.length) return [];
    const entry = (one) => misfit(one, [buildError(one.error)], (it, name) => button(`retry:left-${it.id}`, name, t('retry'), () => {
      toSum(); // this entry goes
      act.retry(it.hash);
    }));
    return [h('h3', {}, t('plFailTitle')), ...listed('ul', { class: 'misfits' }, 'failed', failed, entry)];
  }
  function plateGroup() {
    const { state: { plates }, plate: { corner } } = shown;
    if (!plates.length) return [];
    let n = 0;
    const entry = ({ places, grams }) => {
      const number = ++n, name = t('plPlateN', { n: num(number), m: num(plates.length) }), kinds = kindsOn(places);
      const plan = drawing(shown.plate, shown.state.parts, places, kinds);
      drawn.push(plan);
      return h('li', { class: 'plate' },
        h('div', { class: 'head' }, h('h4', {}, name), h('span', {}, t('plGrams', { g: num(grams) })),
          h('button', { type: 'button', class: 'get', 'data-focus': `plate:${number}`, 'aria-label': `${t('plGet')}: ${name}`, onclick: () => act.plate(number) }, t('plGet'))),
        h('div', { class: 'drawing', 'aria-hidden': 'true' }, plan.box, h('small', {}, t('vFront'))),
        h('div', { class: 'on-it' }, listed('ul', {}, `plate-${number}`, [...kinds], kindEntry),
          corner ? h('p', {}, t('plCorner', { w: num(corner[0]), d: num(corner[1]) })) : null));
    };
    return [h('h3', {}, t('plTitle')), h('small', { class: 'hint' }, t('plHints')), ...listed('ol', { class: 'plates' }, 'plates', plates, entry)];
  }
  const kindEntry = ([piece, { number, qty, turned }]) => h('li', {}, h('b', { 'aria-hidden': 'true' }, `${number}`),
    h('div', {}, `${partName(shown.state.items[piece])} ${times(qty)}`, turned ? h('small', {}, t('plTurnedN', { n: num(turned) })) : null));

  // ---------------- what is read aloud ----------------
  let settling = 0;  // a change was made less than a second ago
  let said = '';     // the result read last. Opened again, the list does not say it once more
  let hasSaid = { busy: false, slow: false }; // while the plates are worked out, each only once
  function listen(before) {
    const { state } = shown, isBusy = state.kind === 'working', wasBusy = before?.state.kind === 'working';
    if (isBusy && !wasBusy) hasSaid = { busy: false, slow: false };
    if (state.items !== before?.state.items || (isBusy && !wasBusy)) {
      if (before) said = '';
      live.textContent = ''; // the same words are read again after a change
      clearTimeout(settling);
      settling = setTimeout(() => { settling = 0; speak(); }, SPEAK_MS);
    }
    speak();
  }
  function speak() {
    const { state, slow } = shown;
    if (state.kind === 'working') {
      const key = slow ? 'slow' : 'busy';
      if (hasSaid[key] || (settling && !slow)) return;
      hasSaid[key] = true;
      say(live, slow ? `${t('plSlow')} ${t('stop')}` : t('plSayBusy'));
      return;
    }
    if (settling && state.kind === 'ready') return;
    clearTimeout(settling);
    settling = 0;
    const words = resultText(state);
    if (words === said) return;
    said = words;
    say(live, words);
  }
  function resultText(state) {
    const names = (list) => listNames(list.map(({ item }) => partName(state.items[item]))), { left = [], failed = [] } = state;
    return [sumText(state), moreText(state), left.length && t('plSayLeft', { list: names(left) }), failed.length && t('plSayFail', { list: names(failed) })].filter(Boolean).join(' ');
  }

  return {
    /** The list is opened: its long lists are short again. */
    open() { if (lists.size) startOver(...lists); },
    draw, close,
    /** The summary takes the focus of an element outside the plates: no plate gets it afterwards. */
    toSum(options) {
      back = null;
      toSum(options);
    },
  };
}
