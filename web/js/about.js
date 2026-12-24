// What the app says about itself: the row of a new version, the strip of the first visit, and the sheet First steps, which
// has the same row and the line on the network. When a new version is there, and the take-over, is the matter of offline.js;
// whether a project can be lost is that of the planner; who is greeted, that of state.js. Here is what is offered, when it
// may appear, that only one of notice, row and strip is seen, and that Reload loses nothing without saying so.
import { h, icon } from './controls.js';
import { credit } from './credits.js';
import { holdFocus, isPressing, keepFocus, onPress, say, SLIP_MS } from './focus.js';
import { t } from './i18n.js';
import { VERSION } from './version.js';

const $ = (id) => document.getElementById(id);
const LATER = 'uw-later';                  // the version that was put off in this tab
const LOOK_MS = 500, QUIET_MS = 2000;      // between two looks for a quiet moment; without a press or a key before it
const SIGN = 'M20 12a8 8 0 1 1-2.4-5.7L20 8.5M20 4v4.5h-4.5';
const BUTTONS = { reload: 'nvReload', any: 'nvReloadAny', save: 'pjSave', later: 'nvLater', close: 'close' };
// which button takes the focus of one that is gone; the one that gives something up only in the place of Reload, and there it
// has no effect at first
const NEXT = ['save', 'reload', 'close', 'any', 'later'];
const HELLO = { new: 'hiNew', old: 'hiOld' }; // the text of the strip, by who is greeted
const LINES = { local: 'netLocal', ready: 'netReady', none: 'netNone', wait: 'netWait' };

// ---------------- the texts of First steps ----------------
/** Title and content of each part; the line on the network, the news and the credits stand below them, in the page. */
const GUIDE = [
  ['fsPlan', () => list('ol', 'fsPlan1', 'fsPlan2', 'fsPlan3', 'fsPlan4')],
  ['fsPart', () => list('ol', 'fsPart1', 'fsPart2', 'fsPart3')],
  ['fsNeed', () => [list('ul', 'fsNeed1', 'fsNeed2'), h('button', { type: 'button', 'data-v': 'snaps' }, t('pjSnapsFiles'))]],
  ['fsKeys', () => [
    keys('fsAll', [['Ctrl+Z'], 'fsUndo'], [['Ctrl+Y'], 'fsRedo']), h('small', { class: 'hint' }, t('fsCmd')),
    keys('fsInPart', [['G'], 'fsPick'], [['1', '2', '3'], 'fsViews']),
    keys('fsInPlan', [[t('fsArrows')], 'fsMove'], [[t('fsEnter')], 'fsDraw'], [[t('fsEsc')], 'fsDrop'], [[t('fsDel')], 'fsDelete'],
      [[t('fsShift')], 'fsShiftDo'], [['R'], 'fsTurn'], [['G'], 'fsAdd'], [['1', '2', '3'], 'fsIn3d']),
    keys('fsHands', [[t('fsDrag')], 'fsDragDo'], [[t('fsTwo')], 'fsTwoDo'], [[t('fsWheel')], 'fsWheelDo']),
  ].flat()],
  ['fsKept', () => ['fsKept1', 'fsKept2'].map((key) => h('p', {}, marked(key)))],
];
/** A text with the words between stars, which are the names of buttons, in bold. */
const marked = (key) => t(key).split('*').map((piece, i) => (i % 2 ? h('b', {}, piece) : piece));
const list = (tag, ...texts) => h(tag, {}, texts.map((key) => h('li', {}, marked(key))));
/** A group of keys or gestures: each row is [what is pressed, what it does]. */
const keys = (title, ...rows) => [h('h4', {}, marked(title)), h('dl', {}, rows.flatMap(([pressed, does]) => [
  h('dt', {}, pressed.flatMap((key, i) => [i ? ' ' : null, h('kbd', {}, key)])), h('dd', {}, marked(does))]))];

/** `offline`: that of offline.js. `project()` looks at the project as it is now: { project, kept, savedToFile, asked };
 *  `save()` saves it to a file. `areListsKept()`: no change of a list, a favourite, the cables or the plate would be lost.
 *  `isBusy()`: something is going on that only the page knows of. `reload()` keeps the address and
 *  reloads. `onShown()` is called when `isShown()` or `isDue()` has another value. `showSide(side)` is that of the
 *  page, `openSnaps()` shows the files of the snaps, `endIntro()` notes that nobody has to be greeted any more. */
export function createAbout({ offline, project, areListsKept, save, isBusy, onShown, reload, showSide, openSnaps, endIntro }) {
  const dialog = $('helpDlg'), closeBtn = dialog.querySelector('[data-close]');
  // The row and its twin in First steps. `rest` takes the focus when no button is left. `acts`: the buttons shown, null
  // without a row; `since`: when each came to its place in a row that was there already
  const row = { root: $('newVersion'), prefix: 'nv', rest: $('helpBtn'), said: '', acts: null, since: {} };
  const twin = { root: $('helpNew'), prefix: 'nh', rest: closeBtn, said: '', acts: null, since: {} };
  const places = [row, twin], hello = $('hello');

  // why the last Reload did not reload: { of, key, givenUp }, `of` the version it was about, `givenUp` what could be lost at
  // the press, whose button said so
  let answer = null;
  let pending = null;  // a Reload that waits for its answer: { place, v, giveBack }
  let isOn = false;    // the row is shown: it had its quiet moment
  let isDue = false;   // a question of another tab may be asked in Part
  let greeting = null;  // who is to be greeted by the strip, `new` or `old`, until it has ended
  let isGreeting = false; // the strip is shown
  let timer = 0;       // the next look for a quiet moment
  let lastInput = -Infinity;

  // ---------------- Later ----------------
  let later = null, isLaterIn = false; // isLaterIn: said when that version was in use already
  try { later = sessionStorage.getItem(LATER); } catch { /* refused: it holds until the tab reloads */ }
  const isPutOff = () => later === offline.fresh && (isLaterIn || !offline.isIn);
  function putOff() {
    later = offline.fresh;
    isLaterIn = offline.isIn;
    answer = null;
    try { sessionStorage.setItem(LATER, later); } catch { /* as above */ }
    draw();
  }

  // ---------------- what is due ----------------
  const look = () => ({ ...project(), listsKept: areListsKept() });
  const canBeLost = ({ kept, savedToFile }) => !kept && !savedToFile;
  /** What a reload would lose now: the project as it is, or null, and whether a list. */
  const losses = (now) => ({ project: canBeLost(now) ? now.project : null, lists: !now.listsKept });
  /** Can more be lost than was given up at the press? */
  function isMore(now, { project: known, lists }) {
    const loss = losses(now);
    return (loss.project && loss.project !== known) || (loss.lists && !lists);
  }
  /** What is said of a new version, one text or two, and the buttons: for row and sheet alike. */
  function offer(now) {
    if (now.asked) return { keys: ['nvAsk'], acts: [] };
    if (answer?.key === 'nvFail') return { keys: ['nvFail'], acts: ['close'] };
    const loss = losses(now);
    if (answer) return { keys: [answer.key], acts: [loss.project || loss.lists ? 'any' : 'reload', 'later'] };
    if (loss.project) return { keys: ['nvSave', ...(loss.lists ? ['nvListsToo'] : [])], acts: ['save', 'any', 'later'] };
    if (loss.lists) return { keys: ['nvLists', ...(now.kept ? [] : ['nvSaved'])], acts: ['any', 'later'] };
    return { keys: [!now.kept ? 'nvSaved' : offline.isIn ? 'nvInUse' : 'nvReady'], acts: ['reload', 'later'] };
  }

  // ---------------- when row and strip may come ----------------
  /** A notice comes before the row. The one of a project that is not kept does not: the row says that too. */
  const hasNotice = () => !!$('notices').querySelector('[data-notice]:not([data-notice=kept])');
  /** Neither from under the focus nor under a press. */
  const mayGo = (root) => !root.contains(document.activeElement) && !isPressing();
  const note = () => { lastInput = performance.now(); };
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'keyup']) document.addEventListener(type, note, true);
  function isQuiet() {
    const at = document.activeElement;
    return performance.now() - lastInput >= QUIET_MS && !isBusy() && !document.querySelector('dialog[open]') && !hasNotice()
      && !at?.matches('input[type=text], input[type=number], select, textarea') && !$('notices').contains(at)
      && !(matchMedia('(max-width: 760px)').matches && window.scrollY > 0); // there it would push the page down
  }
  function tryAgain() {
    timer = 0;
    draw(isQuiet());
  }

  // ---------------- drawing ----------------
  /** Draw what holds now. `isMoment`: a row or a strip that is due may appear. */
  function draw(isMoment = false) {
    const now = offline.fresh ? look() : null; // first: it can find something new, which is drawn on its own
    say($('helpNet'), t(LINES[offline.line]));
    drawStrip();
    if (pending && !now?.asked) return; // the answer draws it
    const { fresh } = offline;
    if (answer && (answer.of !== fresh || offline.isIn || isMore(now, answer.givenUp))) answer = null; // it must not hide that
    const due = fresh ? offer(now) : null, isWanted = !!due && !now.asked && !isPutOff();
    // one at a time: the row goes for a notice, the strip for both, and what comes waits until it can go
    isOn = isWanted && (isOn ? !(hasNotice() && mayGo(row.root)) : isMoment && (!isGreeting || mayGo(hello)));
    const isBehind = isOn || !!$('notices').querySelector('[data-notice]'); // something comes before the strip
    isGreeting = !!greeting && (isGreeting ? !(isBehind && mayGo(hello)) : isMoment && !isBehind);
    drawStrip();
    fill(row, isOn ? due : null);
    fill(twin, due && { ...due, acts: due.acts.filter((v) => v !== 'later') });
    if (pending) leaveToQuestion();
    clearTimeout(timer);
    const isRowLate = isWanted && (!isOn || hasNotice()), isStripLate = !!greeting && !isOn && isGreeting === isBehind;
    // a question that waited before the version came is no answer to anything the person does now: it waits for its moment too
    isDue = !!fresh && (isDue || !now.asked || isMoment || !!$('notices').querySelector('[data-notice=other]'));
    timer = isRowLate || isStripLate || (fresh && !isDue) ? setTimeout(tryAgain, LOOK_MS) : 0;
    tell();
  }
  function drawStrip() {
    hello.hidden = !isGreeting;
    if (greeting) say(hello.querySelector('p'), t(HELLO[greeting]));
  }
  let told = '';
  function tell() {
    const telling = `${isOn} ${isDue}`;
    if (telling === told) return;
    told = telling;
    onShown();
  }
  /** Each writing is read aloud, so there is none without another text or button. */
  function fill(place, content) {
    const { root, prefix } = place, text = content?.keys.map((key) => t(key)).join(' ');
    const saying = content ? JSON.stringify([text, content.acts.map((v) => t(BUTTONS[v]))]) : '';
    if (place.said === saying) return;
    const before = place.acts, now = performance.now();
    place.said = saying;
    place.acts = content?.acts ?? null;
    place.since = Object.fromEntries((place.acts ?? []).map((v, i) => [v, !before ? -Infinity : before[i] === v ? place.since[v] : now]));
    const button = (v) => {
      const el = h('button', { type: 'button', class: v === 'save' ? 'primary' : null, 'data-v': v, 'data-focus': `${prefix}:${v}` }, t(BUTTONS[v]));
      onPress(el, () => press(place, v));
      return el;
    };
    keepFocus(root, () => root.replaceChildren(...(content ? [h('div', { class: 'notice calm' }, icon(SIGN), h('p', {}, text),
      content.acts.length ? h('div', { class: 'acts' }, content.acts.map(button)) : null)] : [])), () => nextIn(place));
  }
  const buttonIn = ({ root }, v) => root.querySelector(`[data-v=${v}]`);
  const nextIn = (place) => NEXT.map((v) => buttonIn(place, v)).find(Boolean) ?? place.rest;

  // ---------------- the buttons ----------------
  function press(place, v) {
    if (v === 'save') save(); // the project tells when it is in a file, and that is drawn
    else if (v === 'later' || v === 'close') { putOff(); place.rest.focus(); }
    else if (!pending && performance.now() - place.since[v] >= SLIP_MS) takeOver(place, v);
  }
  /** Can something be lost now that was not given up, or does another tab's project wait for an answer? A project given
   *  up stays so when it is changed, and needs no answer. */
  function isAtRisk(givenUp) {
    const now = look(), loss = losses(now);
    return (!!loss.project && !givenUp.project) || (loss.lists && !givenUp.lists) || (now.asked && !givenUp.project);
  }
  async function takeOver(place, v) {
    const givenUp = v === 'any' ? losses(look()) : { project: null, lists: false }; // Reload gives up nothing
    if (isAtRisk(givenUp)) {
      answer = null;
      draw();
      return;
    }
    const mine = { place, v, giveBack: holdFocus(buttonIn(place, v)) };
    pending = mine;
    for (const { root } of places) for (const b of root.querySelectorAll('button')) b.disabled = true;
    const result = await offline.takeOver();
    if (pending !== mine) return; // the question about another tab's project came first
    if (result === 'reload') {
      const at = document.activeElement;
      if (at?.matches('input, select, textarea')) at.blur(); // what is typed there is given now
      if (!isAtRisk(givenUp)) { reload(); return; }
      if (pending !== mine) return;
      answer = null;
    } else {
      const { fresh: of } = offline, isAgain = answer?.of === of;
      answer = { of, givenUp, key: result === 'failed' ? 'nvFail' : isAgain ? 'nvTabsStill' : 'nvTabs' };
    }
    pending = null;
    for (const one of places) one.said = null; // also the same answer is written anew
    draw();
    mine.giveBack(nextIn(place));
  }
  /** The question has taken the place of the buttons while a Reload waits. Only "Reload without saving" goes on. */
  function leaveToQuestion() {
    pending.giveBack(pending.place.rest);
    if (pending.v !== 'any') pending = null;
  }
  for (const root of [row.root, hello]) root.addEventListener('focusout', () => queueMicrotask(draw)); // what comes first may have waited for that

  // ---------------- the strip of the first visit ----------------
  /** Greet a person who is `new`, or `old`: has used 2.x. At the start only, when nothing else is there yet. */
  function greet(kind) {
    greeting = kind;
    isGreeting = true;
    hello.querySelector('[data-v=part]').hidden = kind !== 'new';
    draw();
  }
  /** It was closed or used, or has become needless: gone for good. The caller has a place for the focus. */
  function endStrip() {
    endIntro();
    greeting = null;
    isGreeting = false;
    draw();
  }
  const WAYS = {
    plan() { showSide('project'); ($('pjStart').hidden ? $('plan') : $('pjNewBtn')).focus(); },
    part() { $('partBtn').focus(); $('partBtn').click(); }, // the gallery gives the focus back there
    close() { $('partBtn').focus(); },
  };
  for (const b of hello.querySelectorAll('[data-v]')) onPress(b, () => { endStrip(); WAYS[b.dataset.v](); });

  // ---------------- First steps ----------------
  function drawGuide() {
    $('helpSteps').replaceChildren(...GUIDE.map(([title, content]) => h('section', {}, h('h3', {}, t(title)), content())));
    $('helpNews').replaceChildren(h('h3', {}, t('fsNews', { v: VERSION })), list('ul', 'fsNews1', 'fsNews2', 'fsNews3', 'fsNews4'));
    $('helpCredit').replaceChildren(credit('fsCredit'));
    onPress($('helpSteps').querySelector('[data-v=snaps]'), () => { dialog.close(); openSnaps(); });
  }
  let isBeside = false; // a text selected with the pointer may end beside the sheet, but does not begin there
  dialog.addEventListener('pointerdown', (e) => { isBeside = e.target === dialog; });
  dialog.addEventListener('click', (e) => { if ((isBeside && e.target === dialog) || e.target.closest('[data-close]')) dialog.close(); });
  $('helpBtn').addEventListener('click', () => {
    drawGuide();
    dialog.showModal();
    $('helpBody').scrollTop = 0;
  });

  return { draw: () => draw(), greet, endStrip, isShown: () => isOn, isDue: () => isDue };
}
