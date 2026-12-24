// The Project side of the page: start box, board, settings, dialogs, files and notices.
// The project, its steps and its kept copy belong to project-store.js: this file asks it for a change and draws what it
// holds. Names come from files and from other tabs, so they go into the page as text only.
import { DEFAULTS } from '../geometry.js';
import { MAX, newProject, readProjectFile, setBoard, setName, setSettings } from './project.js';
import { createStore } from './project-store.js';
import { derive, prune } from './layout.js';
import { ALL_CONTROLS, SHAPES } from './parts.js';
import { createPanel, h, num } from './controls.js';
import { keepFocus, say } from './focus.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const CELL = 28, CROSS = 3;  // the drawing of the board, in its own units
const LARGEST_CELL = 96;     // px on the screen
const LONG = 6000;           // ms for a toast that explains something

// ---------------- texts that depend on the case ----------------
const LIMITS = {
  routes: 'pjLimRoutes', parts: 'pjLimParts', points: 'pjLimPoints', cells: 'pjLimCells', crossings: 'pjLimCrossings', edits: 'pjLimEdits',
};
const limitText = (limit) => (LIMITS[limit] ? t('pjLimit', { n: num(MAX[limit]), what: t(LIMITS[limit]) }) : t('pjLimSize'));
/** The version of another tab, by the reason why it differs: what is said, and the answers as [data-v, text].
 *  One that cannot be read is not offered to go on with, but can be saved before it is replaced. */
const OTHER = {
  changed: ['pjOtherTab', ['other', 'pjUseOther'], ['mine', 'pjKeepThis']],
  damaged: ['pjOtherBad', ['other', 'pjOpenRest'], ['copy', 'pjSaveOther'], ['mine', 'pjKeepThis']],
  newer: ['pjOtherNewer', ['copy', 'pjSaveOther'], ['mine', 'pjKeepThis']],
  unusable: ['pjOtherUnreadable', ['copy', 'pjSaveOther'], ['mine', 'pjKeepThis']],
};
/** The box in place of the board: title and text, without a project and for each kind of kept copy that is not whole. */
const START = {
  none: ['pjStart', 'pjStartText'], damaged: ['pjKeptBad', 'pjKeptPart'], unusable: ['pjKeptBad', 'pjKeptUnreadable'], newer: ['pjKeptNewer', null],
};
const counts = ({ routes, parts, values }) => ({ r: routes, p: parts, v: values });
/** What a part made by a route is called: its id begins with its shape. */
const partName = (id) => t(SHAPES[id.slice(0, id.indexOf('@'))].label);

// ---------------- the settings, described as a shape is in parts.js ----------------
const { widthUnits, wallHeight, wallThickness, floorThickness } = ALL_CONTROLS;
/** The control of a part for the same value of a project: its limits stay, what belongs to a single part goes. */
const setting = (key, from, own) => ({ ...from, key, axis: null, show: null, hint: null, ...own });
const settingsOf = (narrow) => ({ project: { groups: [
  { id: 'settings', title: 'pjSettings', intro: 'pjSettingsHint', closed: narrow, controls: [
    setting('width', widthUnits),
    setting('wallHeight', wallHeight, { label: 'wallHeight' }),
    { key: 'turns', type: 'seg', label: 'pjTurns', options: [['round', 'pjRound'], ['sharp', 'pjSharp']] },
    { key: 'longest', type: 'cells', label: 'pjLongest', unit: 'cells', min: 1, max: 12 },
  ] },
  { id: 'more', title: 'pjMore', intro: 'thickHint', closed: true, controls: [setting('wallThickness', wallThickness), setting('floorThickness', floorThickness)] },
] } });

// ---------------- helpers ----------------
function warning() {
  const sign = h('span', { 'aria-hidden': 'true' });
  sign.innerHTML = '<svg class="ico"><use href="#i-warn"/></svg>';
  return sign;
}
/** One action for one press: a held key repeats, and would save file after file. */
function onPress(button, act) {
  button.addEventListener('keydown', (e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); });
  button.addEventListener('click', act);
}

/** Name, columns and rows of a project, in the dialog for a new one and in that of the one shown. A value counts when
 *  its field is left: `change(fn, key)` gets it, and the field then shows what the project of `get` says. */
function projectFields(prefix, get, change) {
  const name = $(`${prefix}Name`), sides = { cols: $(`${prefix}Cols`), rows: $(`${prefix}Rows`) };
  const drawLength = (key, project) => { $(`${sides[key].id}Cm`).textContent = t('pjCm', { n: num(project.board[key] * DEFAULTS.pitch / 10) }); };
  /** `all`: also the field with the focus, where a person may be typing. */
  const draw = (all = false) => {
    const project = get();
    const put = (field, value) => { if (all || field !== document.activeElement) field.value = value; };
    put(name, project.name);
    for (const key of Object.keys(sides)) { put(sides[key], project.board[key]); drawLength(key, project); }
  };
  const sized = (key) => (project) => (sides[key].value === '' ? project : setBoard(project, { [key]: +sides[key].value }));
  const take = {
    name: () => change((project) => setName(project, name.value.trim() || t('pjDefaultName')), 'name'),
    cols: () => change(sized('cols'), 'board'),
    rows: () => change(sized('rows'), 'board'),
  };
  name.addEventListener('change', () => { take.name(); draw(true); });
  for (const key of Object.keys(sides)) {
    sides[key].addEventListener('change', () => { take[key](); draw(true); });
    sides[key].addEventListener('input', () => drawLength(key, sized(key)(get())));
  }
  return { inputs: [name, sides.cols, sides.rows], draw, takeAll() { for (const one of Object.values(take)) one(); } };
}

/** `toast(text, ms)` and `download(bytes, name, type)` are those of the page; `onState()` is called when steps or the
 *  lock can have changed. */
export function createPlanner({ toast, download, onState }) {
  const store = createStore({ derive, prune });
  const area = $('planArea'), dialogs = ['pjNewDlg', 'pjDlg', 'pjAsk'].map($);
  let shown = false;

  // ---------------- changes: one way in for each kind, so that no button goes round a rule ----------------
  /** Another tab has changed the project and the person has not answered yet: it can be looked at, not changed. */
  const locked = () => store.other !== null;
  const refuse = () => toast(t('pjLocked'), LONG);

  function change(fn, key) {
    const done = store.change(fn, key);
    if (done.waiting) refuse();
    else if (!done.ok) toast(limitText(done.limit), LONG);
    else if (done.dropped.length > 3) toast(t('pjEditsLostN', { n: num(done.dropped.length) }), LONG);
    else if (done.dropped.length) toast(t('pjEditsLost', { part: [...new Set(done.dropped.map(partName))].join(', ') }), LONG);
    if (!done.ok) render(); // a field shows its old value again
    return done.ok;
  }
  function step(go) {
    if (!go() && locked()) refuse();
  }

  /** Put another project in the place of this one. What is not in a file yet can be saved first. */
  async function replace(next, clean) {
    closeDialogs();
    if (locked()) { refuse(); return; }
    if (store.project && !store.savedToFile) {
      const reply = await ask({ title: 'pjUnsaved', text: t('pjUnsavedText'), acts: [['save', 'pjSaveGo'], ['go', 'pjGo'], ['cancel', 'pjCancel']] });
      if (reply === 'cancel') return;
      if (reply === 'save') save();
    }
    if (!store.open(next, { clean }).ok) { refuse(); return; } // another tab stored something just now
    closeDialogs();
    focusPlan();
  }

  // ---------------- dialogs ----------------
  let settle = null; // answers the question that is open
  function closeDialogs() {
    settle?.('cancel');
    for (const dialog of dialogs) dialog.close();
  }
  /** Ask, or tell, and wait for the data-v of the button pressed. Each way to close the dialog is `cancel`. */
  function ask({ title, text, body = [], acts }) {
    closeDialogs();
    $('pjAskTitle').textContent = t(title);
    $('pjAskText').textContent = text;
    $('pjAskBody').hidden = !body.length;
    $('pjAskBody').replaceChildren(...body);
    // the safest button has the focus; without autofocus it would be the one that closes
    $('pjAskActs').replaceChildren(...acts.map(([v, key], i) => h('button', {
      type: 'button', 'data-v': v, class: i === 0 && v !== 'cancel' ? 'primary' : null, autofocus: v === 'cancel', onclick: () => settle?.(v),
    }, t(key))));
    return new Promise((done) => {
      settle = (v) => { settle = null; $('pjAsk').close(); done(v); };
      $('pjAsk').showModal();
    });
  }
  // the event comes later than the closing: by then the next question can be open
  $('pjAsk').addEventListener('close', () => { if (!$('pjAsk').open) settle?.('cancel'); });
  for (const dialog of dialogs) {
    let beside = false; // a text selected with the pointer may end beside the dialog, but does not begin there
    dialog.addEventListener('pointerdown', (e) => { beside = e.target === dialog; });
    dialog.addEventListener('click', (e) => { if ((beside && e.target === dialog) || e.target.closest('[data-close]')) dialog.close(); });
  }

  let draft = newProject(); // the project of the dialog New project
  const newFields = projectFields('pjNew', () => draft, (fn) => { draft = fn(draft); });
  const fields = projectFields('pj', () => store.project, change);
  function startNew() {
    if (locked()) { refuse(); return; }
    closeDialogs();
    draft = newProject({ name: t('pjDefaultName') });
    newFields.draw(true);
    $('pjNewDlg').showModal();
  }
  function create() {
    newFields.takeAll(); // Enter comes before the field says that it has changed
    replace(draft, true);
  }
  for (const input of newFields.inputs) {
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      if (!e.repeat) create(); // the key that opened the dialog can still be held
    });
  }
  function openDetails() {
    fields.draw(true);
    $('pjDlg').showModal();
  }

  // ---------------- files ----------------
  function save() {
    const file = store.saveFile();
    if (file) download(file.text, file.name, 'application/json');
  }
  /** A text as it is, also one that this app cannot read. */
  const saveCopy = (text) => download(text, 'project-copy.underware.json', 'application/json');

  let reading = 0, busyTimer = 0; // the newest file that was chosen
  function stopReading() {
    clearTimeout(busyTimer);
    $('pjBusy').hidden = true;
    return ++reading;
  }
  function chooseFile() {
    if (locked()) refuse(); else $('pjFile').click();
  }
  async function openFile(file) {
    if (!shown) return; // the picker can stay open while the person leaves Project
    const mine = stopReading();
    closeDialogs();
    busyTimer = setTimeout(() => { $('pjBusy').hidden = false; }, 150);
    const { error, project, damage, clean } = await readProjectFile(file);
    if (mine !== reading) return; // a newer file was chosen, or the person has left
    stopReading();
    if (error) {
      await ask({ title: 'pjBadTitle', text: t(error === 'newer' ? 'pjNewerFile' : 'pjBadFile'), acts: [['cancel', 'close']] });
      return;
    }
    if (!clean) {
      const reply = await ask({ title: 'pjPartTitle', text: t('pjPartText', counts(damage)), acts: [['rest', 'pjOpenRest'], ['cancel', 'pjCancel']] });
      if (reply !== 'rest') return;
    }
    await replace(project, clean);
  }

  // ---------------- focus ----------------
  /** The plan area can have the focus only when it is given to it: a press on the board must not take it. */
  function planTarget() {
    area.tabIndex = -1;
    return area;
  }
  const focusPlan = () => planTarget().focus();
  area.addEventListener('blur', () => area.removeAttribute('tabindex'));

  // ---------------- notices ----------------
  // A row is read aloud each time it is written, so each has a place of its own and is written only when it says
  // something else.
  const places = { kept: h('div'), other: h('div') }, said = {};
  $('notices').append(...Object.values(places));
  let seenOther = null, again = false; // again: the other tab went on before the person had answered
  function notice(id, text, acts) {
    const saying = text && JSON.stringify([text, acts.map(([, key]) => t(key))]);
    if (said[id] === saying) return;
    said[id] = saying;
    const row = () => h('div', { class: 'notice', 'data-notice': id }, warning(), h('p', {}, text),
      h('div', { class: 'acts' }, acts.map(([v, key]) => {
        const button = h('button', { type: 'button', 'data-v': v, 'data-focus': `${id}:${v}` }, t(key));
        onPress(button, () => answer(v));
        return button;
      })));
    keepFocus(places[id], () => places[id].replaceChildren(...(text ? [row()] : [])), () => places[id].querySelector('button') ?? planTarget());
  }
  function answer(v) {
    if (v === 'save') save();
    else if (v === 'copy') saveCopy(store.other.text);
    else {
      said.other = undefined; // changed again meanwhile: the same words have to be read again
      if (store.answer(v).ok) focusPlan(); else drawNotices();
    }
  }
  function drawNotices() {
    const { other } = store;
    if (other !== seenOther) { again = !!(other && seenOther); seenOther = other; }
    notice('kept', store.project && !store.kept ? t('pjNoStore') : null, [['save', 'pjSave']]);
    if (!other) { notice('other', null, []); return; }
    const [key, ...acts] = OTHER[other.why];
    notice('other', [again && t('pjOtherAgain'), t(key), other.why === 'damaged' && t('pjKeptPart', counts(other.damage))].filter(Boolean).join(' '), acts);
  }
  function clearNotices() {
    for (const id of Object.keys(places)) notice(id, null, []);
  }

  // ---------------- drawing ----------------
  const panel = createPanel($('pjSettings'), {
    shapes: settingsOf(matchMedia('(max-width: 760px)').matches), defaults: newProject().settings,
    set(patch) {
      const [key] = Object.keys(patch);
      change((project) => setSettings(project, patch), `settings:${key}`);
      drawSettings();
      // the panel leaves the field with the focus alone; this value was given, so what counts now is shown
      const field = document.activeElement;
      if (field?.type === 'number' && $('pjSettings').contains(field)) field.value = +store.project.settings[key].toFixed(2);
    },
  });
  function drawSettings() {
    panel.update({ shape: 'project', ...store.project.settings });
  }
  /** While the question of another tab is open. They stay in the Tab order, and a press says why nothing happens. */
  function drawLock() {
    const off = [...$('pjSettings').querySelectorAll('input, button'), ...fields.inputs, $('pjDlgOpen'), $('pjDlgNew')];
    for (const el of off) if (locked()) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled');
    $('pjLockLine').hidden = !locked();
  }
  function drawBoard({ cols, rows }) {
    const board = $('pjBoard'), width = cols * CELL, height = rows * CELL;
    const upright = Array.from({ length: cols + 1 }, (_, i) => i * CELL), level = Array.from({ length: rows + 1 }, (_, i) => i * CELL);
    board.querySelector('svg').setAttribute('viewBox', `${-CELL} ${-CELL} ${width + 2 * CELL} ${height + 2 * CELL}`);
    board.style.maxWidth = `${(cols + 2) * LARGEST_CELL}px`;
    board.setAttribute('aria-label', t('pjPlanName', { c: cols, r: rows }));
    const edge = board.querySelector('rect');
    edge.setAttribute('width', width);
    edge.setAttribute('height', height);
    board.querySelector('.cells').setAttribute('d', [ // the outline has the lines at the edge
      ...upright.slice(1, -1).map((x) => `M${x} 0v${height}`), ...level.slice(1, -1).map((y) => `M0 ${y}h${width}`)].join(''));
    board.querySelector('.corners').setAttribute('d', upright.flatMap((x) => level.map(
      (y) => `M${x - CROSS} ${y}h${2 * CROSS}M${x} ${y - CROSS}v${2 * CROSS}`)).join(''));
  }
  function drawStart() {
    const { project, blocked } = store, box = $('pjStart');
    const [title, text] = START[blocked?.why ?? 'none'], hadFocus = box.contains(document.activeElement);
    box.hidden = !!project;
    if (project) { if (hadFocus) focusPlan(); return; } // another tab made one
    $('pjStartTitle').textContent = t(title);
    $('pjStartText').textContent = text ? t(text, blocked?.damage ? counts(blocked.damage) : undefined) : '';
    $('pjRestBtn').hidden = !blocked?.project;
    $('pjCopyBtn').hidden = !blocked;
    $('pjNewBtn').classList.toggle('primary', !blocked); // it writes over the copy
  }
  function drawProject(project) {
    $('projName').textContent = project.name;
    $('pjParts').textContent = num(store.layout.total);
    drawBoard(project.board);
    drawSettings();
    fields.draw();
    say($('pjFileState'), t(store.savedToFile ? 'pjFileOk' : 'pjFileOld'));
  }
  /** Everything again, in the language chosen now. */
  function render() {
    if (!shown) return;
    const { project } = store;
    $('projMain').classList.toggle('bare', !project);
    for (const id of ['projBtn', 'pjPanel', 'pjBoard']) $(id).hidden = !project;
    drawStart();
    if (project) drawProject(project);
    drawLock();
    drawNotices();
  }
  store.onChange(() => { render(); onState(); });

  // ---------------- buttons ----------------
  for (const [id, act] of Object.entries({
    projBtn: openDetails, pjNewBtn: startNew, pjDlgNew: startNew, pjNewGo: create, pjOpenBtn: chooseFile, pjDlgOpen: chooseFile,
    pjSave: save, pjDlgSave: save, pjCopyBtn: () => saveCopy(store.blocked.text), pjRestBtn: () => replace(store.blocked.project, false),
  })) onPress($(id), act);
  $('pjFile').addEventListener('change', () => {
    const [file] = $('pjFile').files;
    $('pjFile').value = ''; // else the same file could not be chosen again
    if (file) openFile(file);
  });

  return {
    show() { shown = true; render(); },
    hide() {
      stopReading();
      closeDialogs();
      clearNotices();
      shown = false;
      $('projBtn').hidden = true;
    },
    render,
    undo: () => step(store.undo),
    redo: () => step(store.redo),
    canUndo: () => store.canUndo,
    canRedo: () => store.canRedo,
    locked,
    key() {}, // the board has nothing to press yet
  };
}
