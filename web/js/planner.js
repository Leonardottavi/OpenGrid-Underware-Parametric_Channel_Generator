// The Project side of the page: start box, settings, dialogs, files, notices, the sending to the print list and the visits
// of its parts to the editor. The plan is in plan.js, the 3D view in assembly.js, the group Selection in selection.js, the
// lists in planner-lists.js, and what a change in the editor means in visit.js.
// The project, its steps and its kept copy belong to project-store.js: this file asks it for a change and draws what it
// holds. Names come from files and from other tabs, so they go into the page as text only.
import { DEFAULTS } from '../geometry.js';
import { MAX, newProject, placedParams, readProjectFile, setBoard, setName, setSettings } from './project.js';
import { createStore } from './project-store.js';
import { derive, prune } from './layout.js';
import { createPlan, partName } from './plan.js';
import { placeOf } from './plan-texts.js';
import { createSelection } from './selection.js';
import { createLists, snapsText } from './planner-lists.js';
import { createAssembly } from './assembly.js';
import { itemsOf } from './printlist.js';
import { leavePart, printList, refresh, showPart, visitPart } from './state.js';
import { openVisit, visitChange, visitView } from './visit.js';
import { ALL_CONTROLS, PRESETS } from './parts.js';
import { createPanel, h, icon, longList, num, startOver, warning } from './controls.js';
import { picture, symbol } from './gallery.js';
import { afterLeaving, arrows, choose, isPressing, keepFocus, onPress, passFocus, say, SLIP_MS } from './focus.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const LONG = 6000; // ms for a toast that explains something
const SAY_MS = 100; // a status is read aloud when its text changes, not when it appears with it
const BOARD = 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18'; // the sign of a project, as #i-grid of the page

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

// ---------------- the settings, described as a shape is in parts.js ----------------
const { widthUnits, wallHeight, wallThickness, floorThickness } = ALL_CONTROLS;
/** The control of a part for the same value of a project: its limits stay, what belongs to a single part goes. */
const setting = (key, from, own) => ({ ...from, key, axis: null, show: null, hint: null, ...own });
/** Those that a route can have a value of its own for. */
const ROUTE_CONTROLS = { width: setting('width', widthUnits), wallHeight: setting('wallHeight', wallHeight, { label: 'wallHeight' }) };
const settingsOf = (narrow) => ({ project: { groups: [
  { id: 'settings', title: 'pjSettings', intro: 'pjSettingsHint', closed: narrow, controls: [
    ROUTE_CONTROLS.width, ROUTE_CONTROLS.wallHeight,
    { key: 'turns', type: 'seg', label: 'pjTurns', options: [['round', 'pjRound'], ['sharp', 'pjSharp']] },
    { key: 'longest', type: 'cells', label: 'pjLongest', unit: 'cells', min: 1, max: 12 },
  ] },
  { id: 'more', title: 'pjMore', intro: 'thickHint', closed: true, controls: [setting('wallThickness', wallThickness), setting('floorThickness', floorThickness)] },
] } });

// ---------------- parts to place ----------------
const CHANNELS = ['S', 'Y', 'ramp', 'hub'], ACCESSORIES = ['hook', 'holder', 'winder'];
const presetsOf = (shapes) => shapes.flatMap((shape) => PRESETS.filter((p) => p.params.shape === shape));
/** What a card places. A channel part begins with the measures of the project, and keeps its own after that. */
function startParams({ shape, ...own }, { width, wallHeight: height, wallThickness: walls, floorThickness: floor }) {
  if (ACCESSORIES.includes(shape)) return placedParams({ shape, ...own });
  const measures = { widthUnits: width, wallHeight: height, wallThickness: walls, floorThickness: floor };
  if (shape !== 'ramp') return placedParams({ shape, ...own, ...measures });
  // up to twice the height, as its card shows it
  return placedParams({ shape, lengthUnits: own.lengthUnits, ...measures, heightMode: 'mm', wallHeightEnd: 2 * height });
}

// ---------------- helpers ----------------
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

/** `toast(text, ms)`, `download(bytes, name, type)`, `showSide(side)` and `focusView()` are those of the page.
 *  `showSnaps(closed)` opens the files of the snaps, `openList()` the print list. `view3d`: can this browser show 3D, as far as the page knows?
 *  `onState()` is called when steps or the lock can have changed, `onSent()` when the print list has, `onNotices()` when a
 *  notice was written or taken away. `isRowShown()`: the row of a new version can be seen; `isVersionDue()`: there is one,
 *  also when its row was put off. */
export function createPlanner({ toast, download, showSide, focusView, showSnaps, openList, view3d, onState, onSent, onNotices, isRowShown, isVersionDue }) {
  const store = createStore({ derive, prune });
  const dialogs = ['pjNewDlg', 'pjDlg', 'pjAsk', 'pjAddDlg'].map($);
  let shown = false, isComing = false; // isComing: Project is about to be shown, and draws its notices then
  let isOther = true; // the next project to be drawn is not a change of the one on the plan

  // ---------------- changes: one way in for each kind, so that no button goes round a rule ----------------
  /** Another tab has changed the project and the person has not answered yet: it can be looked at, not changed. */
  const locked = () => store.other !== null;
  const refuse = () => toast(t('pjLocked'), LONG);

  function change(fn, key) {
    const { layout: before } = store, done = store.change(fn, key);
    if (done.waiting) refuse();
    else if (!done.ok) toast(limitText(done.limit), LONG);
    else if (done.dropped.length > 3) toast(t('pjEditsLostN', { n: num(done.dropped.length) }), LONG);
    else if (done.dropped.length) toast(t('pjEditsLost', { part: [...new Set(done.dropped.map((id) => partName(store.project, before, id)))].join(', ') }), LONG);
    if (!done.ok) render(); // a field shows its old value again
    return done.ok;
  }
  /** With a step open on the plan, undo and redo drop that and nothing else. */
  function step(go, said) {
    if (plan.cancel()) return;
    if (go()) plan.say('step', t(said));
    else if (locked()) refuse();
  }
  const plan = createPlan({ change, locked, toPlan: () => showView('plan'), onSelect: () => { if (shown && store.project) { selection.draw(); lists.drawSelected(); } } });
  /** A slider is held, or something is on its way on the plan: whatever holds up the page has to wait. */
  const isBusy = () => isPressing() || plan.isBusy();
  const selection = createSelection({ plan, change, locked, edit, isBusy, now: () => store, controls: ROUTE_CONTROLS });
  const lists = createLists({ plan, toSelection: () => selection.focus(), edit, showSnaps });

  // ---------------- plan or 3D ----------------
  const assembly = createAssembly({ view3d }), kinds = $('viewKind').querySelectorAll('button');
  let kind = 'plan';
  choose(kinds, (b) => b.dataset.v === kind);
  /** Show the plan or the parts in 3D. The plan is where changes are made, so whatever needs it comes here first. */
  function showView(next) {
    if (next === kind) return;
    plan.cancel();
    kind = next;
    const is3d = kind === '3d';
    choose(kinds, (b) => b.dataset.v === kind);
    for (const id of ['planMode', 'pjAdd', 'planView']) $(id).hidden = is3d;
    $('planArea').classList.toggle('solid', is3d);
    if (is3d) assembly.show(store.project, store.layout);
    else {
      assembly.hide();
      if (store.project && !isOther) plan.back();
    }
  }
  for (const b of kinds) b.addEventListener('click', () => showView(b.dataset.v));
  arrows($('viewKind'), () => kinds);

  /** Put another project in the place of this one. What is not in a file yet can be saved first. */
  async function replace(next, clean) {
    closeDialogs();
    if (locked()) { refuse(); return; }
    if (store.project && !store.savedToFile) {
      const reply = await ask({ title: 'pjUnsaved', text: t('pjUnsavedText'), acts: [['save', 'pjSaveGo'], ['go', 'pjGo'], ['cancel', 'pjCancel']] });
      if (reply === 'cancel') return;
      if (reply === 'save') save();
    }
    isOther = true;
    if (!store.open(next, { clean }).ok) { isOther = false; refuse(); return; } // another tab stored something just now
    closeDialogs();
    plan.focus();
  }

  // ---------------- a part in the editor ----------------
  // The store has the project and the steps, state.js the part that is shown, visit.js the way between the two. Every
  // control, key, preset and press in the 3D view ends in `change` of the owner.
  let visit = null, view = null, viewOf = null; // view: what the editor shows, worked out from the project viewOf
  function look() {
    viewOf = store.project;
    view = visitView(visit, viewOf, store.layout);
  }
  const owner = {
    /** `why`: anything but 'edit' is a step of its own, also right after another change of the same values. */
    change(patch, why) {
      const before = store.project;
      let shut = false;
      const isDone = change((project) => {
        const next = visitChange(visit, project, patch);
        ({ shut } = next);
        return next.project;
      }, why === 'edit' ? `edit:${Object.keys(patch).sort().join(',')}` : undefined);
      if (isDone && shut) toast(t('pjOpenShut'), LONG);
      if (store.project === before) refresh(); // else the store has told that there is another one
    },
    undo() { if (!store.undo() && locked()) refuse(); },
    redo() { if (!store.redo() && locked()) refuse(); },
    canUndo: () => store.canUndo,
    canRedo: () => store.canRedo,
  };
  /** Open these parts in the editor. `all`: they are a row. A list can be older than the project for a moment, and its
   *  row can have been parted since: the row that counts is the present one of the first part that is still there. */
  function edit(ids, all) {
    const { project, layout } = store, present = new Map(layout.parts.map((p) => [p.id, p])), first = present.get(ids.find((id) => present.has(id)));
    if (!first) return;
    plan.cancel();
    const opened = openVisit(project, layout, all ? layout.rows.find((row) => row.id === first.rowId).parts : [first.id]);
    store.beginVisit({ parts: opened.ids, all });
    visit = opened;
    look();
    visitPart(view.params, owner);
    showSide('part');
    $('pjBack').focus();
  }
  /** Forgotten here first: a visit that is known here and not in the store was ended by the version of another tab. */
  function endVisit() {
    if (!visit) return;
    visit = view = viewOf = null;
    store.endVisit();
    leavePart();
  }
  /** The store has something new while a part is in the editor. */
  function followVisit() {
    if (!store.visit) { showSide('project'); return; }
    if (store.project === viewOf) refresh(); // another tab waits for an answer, or does no longer
    else { look(); showPart(view.params); }
    drawNotices();
    onState();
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
    $('pjAsk').setAttribute('aria-describedby', ['pjAskText', ...body.filter((el) => el.id).map((el) => el.id)].join(' ')); // read with the title
    // the safest button has the focus; without autofocus it would be the one that closes
    $('pjAskActs').replaceChildren(...acts.map(([v, key], i) => h('button', {
      type: 'button', 'data-v': v, class: i === 0 && v !== 'cancel' ? 'primary' : null, autofocus: v === 'cancel',
      onclick: (e) => { if (!(e.detail > 1)) settle?.(v); }, // a question can follow another in the same dialog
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

  // ---------------- add a part ----------------
  function card({ id, label, params }, isFirst) {
    const sign = symbol(params), box = h('div', { class: 'pic' }, sign ?? h('span', { class: 'spin' }));
    const place = () => {
      if (!plan.place(startParams(params, store.project.settings))) return; // it has said why, and the dialog stays
      $('pjAddDlg').close();
      plan.focus();
    };
    if (!sign) picture(id, params).then((url) => box.replaceChildren(...(url ? [h('img', { src: url, alt: '' })] : [])));
    return h('button', { type: 'button', class: 'card', 'data-focus': `add:${id}`, autofocus: isFirst, onclick: place }, box, h('span', { class: 'name' }, t(label)));
  }
  function openAdd() {
    plan.cancel();
    if (locked()) { refuse(); return; }
    $('pjAddBody').replaceChildren(...[['catChannels', CHANNELS], ['catAccessories', ACCESSORIES]].map(([title, shapes], i) => h('section', { class: 'gsec' },
      h('h3', {}, t(title)), h('div', { class: 'cards' }, presetsOf(shapes).map((preset, k) => card(preset, !i && !k))))));
    $('pjAddDlg').showModal();
  }

  // ---------------- to the print list ----------------
  /** The places without a part, under the sentence that counts them. */
  function missingList(missing) {
    const box = h('div', { class: 'missing', role: 'group', tabindex: '0', 'aria-labelledby': 'pjAskMissing' });
    const draw = () => box.replaceChildren(...longList('missing', missing, ({ at }) => h('p', {}, t('pjAt', placeOf(at))), draw));
    startOver('missing');
    draw();
    return box;
  }
  // What was sent is said above Send, with the way on to the list. It belongs to the project as it was sent: another one,
  // also after a change or a step back, takes it away.
  const sentRow = $('pjSentRow'), sentText = sentRow.querySelector('p');
  let sent = null, sentTimer = 0; // sent: { project, texts, said }, `texts()` in the language of now, `said` what is written
  function showSent(project, texts) {
    closeSent(); // sent again: emptied and written, so that it is read again
    sent = { project, texts, said: null };
    sentRow.hidden = false;
    sentTimer = setTimeout(writeSent, SAY_MS);
  }
  function writeSent() {
    const [text, more] = sent.texts(), said = JSON.stringify([text, more]);
    if (said === sent.said) return;
    sent.said = said;
    sentText.replaceChildren(h('b', {}, text), ...(more ? [h('small', {}, more)] : []));
  }
  function closeSent() {
    clearTimeout(sentTimer);
    if (sentRow.contains(document.activeElement)) ($('pjSend').disabled ? $('pjSave') : $('pjSend')).focus({ preventScroll: true }); // the page stays at the plan
    sent = null;
    sentRow.hidden = true;
    sentText.replaceChildren();
  }

  /** A copy of what is shown at the press goes to the list, all of it or nothing. Its problems and what the list holds
   *  already are said first; only what was there then can be replaced. That the snaps are not in it is said once:
   *  in the question when there is one, or else after the sending. */
  async function send(e) {
    if (e.detail > 1) return; // the second click of a double click would ask what to do with the parts just sent
    const { project, layout } = store, items = itemsOf(project, layout), before = printList.all(), ids = before.map((x) => x.id);
    const { problems, total } = layout, missing = problems.filter(({ kind }) => kind === 'bridge' || kind === 'turn');
    const held = before.reduce((n, x) => n + (x.qty || 1), 0), body = [];
    const snaps = () => { const list = snapsText(layout).map(({ text }) => text).join(' · '); return list && t('pjSnapsSent', { list }); }, noSnaps = snaps();
    if (problems.length) body.push(h('p', {}, t('pjSendProblems', { n: num(problems.length) })));
    if (missing.length) body.push(h('p', { id: 'pjAskMissing' }, t('pjSendMissing', { n: num(missing.length) })), missingList(missing));
    if (held) body.push(h('p', { id: 'pjAskHas' }, t('pjSendHas', { n: num(held) })));
    const isAsked = body.length > 0; // the snaps alone are no reason to ask
    let reply = 'send';
    if (isAsked) {
      if (noSnaps) body.push(h('p', { id: 'pjAskSnaps' }, noSnaps));
      const [first, ...rest] = body;
      reply = await ask({
        title: 'pjSend', text: first.textContent, body: rest,
        acts: [...(held ? [['add', 'pjSendAdd'], ['replace', 'pjSendReplace']] : [['send', 'pjSendDo']]), ['cancel', 'pjCancel']],
      });
    }
    if (reply === 'cancel') return;
    if (!printList.send(items, reply === 'replace' ? ids : [])) {
      closeSent();
      toast(t('pjNotSent'), LONG);
      return;
    }
    onSent();
    showSent(project, () => [t('pjSent', { n: num(total) }), !isAsked && snaps()]);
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

  // ---------------- notices ----------------
  // A row is read aloud each time it is written, so each has a place of its own and is written only when it says
  // something else.
  const places = { kept: h('div'), other: h('div'), visit: h('div') }, said = { kept: null, other: null, visit: null };
  $('notices').append(...Object.values(places));
  let seenOther = null, again = false; // again: the other tab went on before the person had answered
  let askedAt = 0; // when the question of another tab was written
  /** What takes the focus of a notice that is gone. In Part without a visit it is the view. */
  function afterNotice() {
    if (!shown && !visit) { focusView(); return null; }
    return $(visit ? 'pjBack' : kind === '3d' ? 'projBtn' : 'plan');
  }
  /** Gives whether something was written. */
  function notice(id, text, acts = []) {
    const saying = text ? JSON.stringify([text, acts.map(([, key]) => t(key))]) : null;
    if (said[id] === saying) return false;
    said[id] = saying;
    if (id === 'other') askedAt = performance.now();
    const isCalm = id === 'visit'; // the others are about work that can be lost
    const row = () => h('div', { class: `notice${isCalm ? ' calm' : ''}`, 'data-notice': id }, isCalm ? icon(BOARD) : warning(), h('p', {}, text),
      h('div', { class: 'acts' }, acts.map(([v, key]) => {
        const button = h('button', { type: 'button', id: v === 'back' ? 'pjBack' : null, 'data-v': v, 'data-focus': `${id}:${v}` }, t(key));
        onPress(button, () => answer(v));
        return button;
      })));
    keepFocus(places[id], () => places[id].replaceChildren(...(text ? [row()] : [])), () => places[id].querySelector('button') ?? afterNotice());
    return true;
  }
  function answer(v) {
    if (v === 'save') save();
    else if (v === 'copy') saveCopy(store.other.text);
    else if (v === 'back') showSide('project');
    else if (performance.now() - askedAt >= SLIP_MS) { // either gives a project up, and it may lie where Reload was
      said.other = undefined; // nothing equals that: changed again meanwhile, the same words have to be read again
      const before = isOther;
      isOther ||= v === 'other'; // until it is drawn: in Part that is when Project is shown again
      if (!store.answer(v).ok) {
        isOther = before;
        drawNotices();
      } else if (shown) plan.focus(); else focusView();
    }
  }
  /** What may stand there now. In Project and during a visit that is all there is to say, but not that
   *  the browser cannot keep the project beside the row of a new version, which says itself when something would be lost.
   *  A project with nothing on it is told of like any other. In Part without a visit it is only the question of another tab, and only while a
   *  new version is there, which has to wait for the answer. */
  function drawNotices() {
    const { other } = store, name = store.project?.name, isHere = shown || !!visit;
    const isAsked = !!other && (isHere || isVersionDue());
    const written = [
      notice('visit', visit && (visit.ids.length > 1 ? t('pjBanner', { name, n: num(visit.ids.length) }) : t('pjBannerOne', { name })), [['back', 'pjBack']]),
      notice('kept', isHere && store.project && !store.kept && !isRowShown() ? t('pjNoStore') : null, [['save', 'pjSave']]),
    ];
    if ((isAsked || !other) && other !== seenOther) { again = !!(other && seenOther); seenOther = other; }
    if (isAsked) {
      const [key, ...acts] = OTHER[other.why];
      written.push(notice('other', [again && t('pjOtherAgain'), t(key), other.why === 'damaged' && t('pjKeptPart', counts(other.damage))].filter(Boolean).join(' '), acts));
    } else written.push(notice('other', null));
    if (written.includes(true)) onNotices(); // at the end: it can lead here again
  }

  // ---------------- drawing ----------------
  const panel = createPanel($('pjSettings'), {
    shapes: settingsOf(matchMedia('(max-width: 760px)').matches), defaults: newProject().settings, keepField: true,
    set(patch) {
      const [key] = Object.keys(patch);
      change((project) => setSettings(project, patch), `settings:${key}`);
      afterLeaving(() => {
        if (!store.project) return;
        drawSettings();
        panel.settle();
      });
    },
  });
  function drawSettings() {
    panel.update({ shape: 'project', ...store.project.settings });
  }
  /** While the question of another tab is open. They stay in the Tab order, and a press says why nothing happens. */
  function drawLock() {
    const off = [$('planMode').querySelector('[data-v=draw]'), $('pjAdd'), ...$('pjSettings').querySelectorAll('input, button'), ...fields.inputs, $('pjDlgOpen'), $('pjDlgNew')];
    for (const el of off) if (locked()) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled');
    $('pjLockLine').hidden = !locked();
  }
  function drawStart() {
    const { project, blocked } = store, box = $('pjStart');
    const [title, text] = START[blocked?.why ?? 'none'], hadFocus = box.contains(document.activeElement);
    box.hidden = !!project;
    if (project) { if (hadFocus) plan.focus(); return; } // another tab made one
    $('pjStartTitle').textContent = t(title);
    $('pjStartText').textContent = text ? t(text, blocked?.damage ? counts(blocked.damage) : undefined) : '';
    $('pjRestBtn').hidden = !blocked?.project;
    $('pjCopyBtn').hidden = !blocked;
    $('pjNewBtn').classList.toggle('primary', !blocked); // it writes over the copy
  }
  function drawProject(project) {
    $('projName').textContent = project.name;
    $('pjParts').textContent = num(store.layout.total);
    const { length } = store.layout.problems;
    $('pjProblems').replaceChildren(...(length ? [warning(), num(length)] : [t('pjNone')]));
    $('pjSend').disabled = !store.layout.total;
    passFocus($('pjSend'), $('pjSave'));
    selection.draw();
    lists.draw(project, store.layout);
    drawSettings();
    fields.draw();
    say($('pjFileState'), t(store.savedToFile ? 'pjFileOk' : 'pjFileOld'));
  }
  /** What stands around the plan. */
  function drawAround() {
    if (!shown) return;
    if (store.project) drawProject(store.project);
    drawLock();
    drawNotices();
  }
  /** Everything again, in the language chosen now. The plan is never behind the store: a press on it begins with what it
   *  shows. What is around it waits while a field is left. */
  function render() {
    if (!shown) { if (!isComing) drawNotices(); return; }
    const { project } = store;
    $('projMain').classList.toggle('bare', !project);
    for (const id of ['projBtn', 'pjPanel', 'pjPlan']) $(id).hidden = !project;
    drawStart();
    if (!project || isOther) showView('plan');
    if (project && isOther) { lists.reset(); plan.open(project, store.layout); } else if (project) plan.draw(project, store.layout);
    isOther = !project;
    if (kind === '3d') assembly.show(project, store.layout);
    if (sent?.said) writeSent();
    afterLeaving(drawAround);
  }
  store.onChange(() => {
    if (sent && sent.project !== store.project) closeSent();
    if (visit) followVisit(); else { render(); onState(); }
  });

  // ---------------- buttons ----------------
  for (const [id, act] of Object.entries({
    projBtn: openDetails, pjNewBtn: startNew, pjDlgNew: startNew, pjNewGo: create, pjAdd: openAdd, pjOpenBtn: chooseFile, pjDlgOpen: chooseFile,
    pjToProblems: lists.toProblems, pjSend: send, pjSentX: closeSent, pjToList() { closeSent(); openList(); }, pjSave: save, pjDlgSave: save, pjCopyBtn: () => saveCopy(store.blocked.text), pjRestBtn: () => replace(store.blocked.project, false),
  })) onPress($(id), act);
  $('pjFile').addEventListener('change', () => {
    const [file] = $('pjFile').files;
    $('pjFile').value = ''; // else the same file could not be chosen again
    if (file) openFile(file);
  });

  return {
    /** The plan again. What was in the editor is marked there, and the focus is on the plan. */
    show() {
      const from = store.visit; // null when the version of another tab has ended the visit
      isComing = true;
      endVisit();
      isComing = false;
      shown = true;
      if (from) showView('plan');
      render();
      if (!from) return;
      const { parts: [id] } = from, part = store.layout.parts.find((p) => p.id === id);
      if (from.all) plan.mark(from.parts); else plan.select({ kind: part.fixed ? 'place' : 'part', id }, part.cell);
      plan.focus();
    },
    hide() {
      plan.cancel();
      selection.rest();
      assembly.hide();
      stopReading();
      closeDialogs();
      shown = false;
      drawNotices();
      $('projBtn').hidden = true;
    },
    render, drawNotices, save, isBusy, closeSent,
    /** How the project stands, looked at anew: can it be lost now, and does the question of another tab wait? A board with
     *  nothing on it is no loss. `project` is only to compare: a change gives another object. */
    standing() {
      store.look();
      const { project, kept, savedToFile, other } = store, isEmpty = !project || !(project.routes.length || project.parts.length);
      return { project, kept: isEmpty || kept, savedToFile: isEmpty || savedToFile, asked: other !== null };
    },
    undo: () => step(store.undo, 'pjSayUndo'),
    redo: () => step(store.redo, 'pjSayRedo'),
    canUndo: () => store.canUndo,
    canRedo: () => store.canRedo,
    locked,
    /** What the editor shows of a part of the project, or null. */
    visited: () => view && { ...view, locked: locked() },
    /** End a visit and stay in Part, for a part from elsewhere. */
    leaveVisit() {
      if (!visit) return;
      endVisit();
      drawNotices();
    },
    key(e) {
      if ((e.key === 'g' || e.key === 'G') && store.project) $('pjAdd').click();
      else if (kind === '3d') assembly.key(e.key);
    },
  };
}
