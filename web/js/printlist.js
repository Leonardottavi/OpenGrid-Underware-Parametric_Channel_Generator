// Print list: collect several configured parts (with quantities), choose the plate, and download what lies on the plates:
// all of them, one, or a part that fits none on its own. A file holds what is on the screen.
import { clampParams } from '../geometry.js';
import { t } from './i18n.js';
import { SLOW_MS, buildError } from './builder.js';
import { MOST, fromHash, getPlate, printList, snapshot, toHash } from './state.js';
import { shapeName } from './plan-texts.js';
import { hasPicture, picture, symbol } from './gallery.js';
import { fileOfPart, fileOfPlate, fileOfPlates } from './export.js';
import { h, longList, num, startOver } from './controls.js';
import { createPlateChoice } from './plate-choice.js';
import { createPlateView, fileNameOf, partName } from './plate-view.js';
import { createPlateWork, settingsOf } from './plate-work.js';
import { holdFocus, keepFocus, say } from './focus.js';

/** The link of a part. A link leaves out rails that are all there, and beside a holderMount that says less they would not
 *  come back: then they are written out. */
export function hashOf(params) {
  const hash = toHash(params), { holderSlots } = clampParams(params);
  return clampParams(fromHash(hash)).holderSlots === holderSlots ? hash : `${hash}&holderSlots=${holderSlots}`;
}
/** What a project becomes in the list: one item for each different part, or several when there are more than one can hold. */
export function itemsOf(project, layout) {
  return layout.rows.flatMap(({ params, number }) => {
    const name = `${project.name} · ${shapeName(params)}`, hash = hashOf(params);
    return Array.from({ length: Math.ceil(number / MOST) }, (_, i) => ({ ...snapshot(name, hash), qty: Math.min(MOST, number - i * MOST) }));
  });
}

export function createPrintList(dialog, { onEdit, download, toast }) {
  const body = dialog.querySelector('#listBody');
  const summary = dialog.querySelector('#listSummary');
  const badge = document.getElementById('listCount');
  const btn = document.getElementById('listBtn');
  const dl = dialog.querySelector('#listDownload');
  const stopBtn = dialog.querySelector('#listStop');
  const closeBtn = dialog.querySelector('[data-close]');
  const why = dialog.querySelector('#plWhy');
  const sum = dialog.querySelector('#plSum');
  const choice = createPlateChoice(dialog, render);
  const work = createPlateWork(follow);
  const view = createPlateView(dialog, { stop: () => work.stop(), retry, edit, alone: downloadPart, plate: downloadPlate });
  let shown = []; // ids on screen: Clear must not remove what another tab added since
  let now = null; // what is worked out: { state, plate }; null while nobody asks for plates
  let waiting = null; // a download waits for the plates: gives the focus back when that ends
  let stoppedHere = false; // the wait was ended by the button of the list, not by the one of the part on screen
  let clock = 0, slow = false; // Stop is offered when the plates are worked on for long, whatever changes meanwhile

  dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('[data-close]')) dialog.close(); });
  dialog.addEventListener('close', () => {
    choice.close();
    if (dialog.open) return; // the event comes late: it is open again
    view.close();
    if (!waiting) rest();
  });
  dialog.querySelector('#listClear').addEventListener('click', () => { printList.remove(...shown); render(); });
  dl.addEventListener('click', (e) => { if (!(e.detail > 1)) downloadAll(); }); // the second click of a double click on Stop lands here
  stopBtn.addEventListener('click', () => { stoppedHere = work.stop(); });

  /** Draw the list as it is stored now. Its plates are worked out only while someone sees them or waits for a file. */
  function render() {
    const items = printList.all(), plate = getPlate();
    const n = items.reduce((s, x) => s + (x.qty || 1), 0);
    shown = items.map((x) => x.id);
    badge.hidden = n === 0;
    badge.textContent = n;
    btn.setAttribute('aria-label', n ? t('listBtnN', { n }) : t('list'));
    say(summary, t('listParts', { n: num(n) }));
    choice.draw(plate);
    // a removed part gives the focus to an Edit button, not to the next Remove: there is no undo
    keepFocus(body, () => drawRows(items), (i) => {
      const rows = body.querySelectorAll('.litem');
      return rows[Math.min(i, rows.length - 1)]?.querySelector('.acts button') ?? closeBtn;
    });
    if (!dialog.open && !waiting) return;
    follow(work.set(items, plate), plate);
  }

  // ---------------- rows ----------------
  let blank = []; // boxes that wait for their picture, and it for its part: { box, hash }
  function drawRows(items) {
    blank = [];
    if (!items.length) { body.replaceChildren(h('p', { class: 'empty' }, t('listEmpty'))); return; }
    body.replaceChildren(...longList('rows', items, row, render));
  }
  function row(it) {
    const sign = symbol(settingsOf(it.hash).params);
    const box = h('div', { class: 'pic' }, sign);
    if (!sign) blank.push({ box, hash: it.hash });
    const qty = h('output', {}, `${it.qty || 1}`);
    const part = partName(it);
    const button = (act, name, text, onclick) => h('button', { type: 'button', 'data-focus': `${act}:${it.id}`, 'aria-label': name, onclick }, text);
    const step = (d) => {
      const stored = printList.all().find((x) => x.id === it.id); // another tab may have changed or removed it
      if (stored) printList.update(it.id, { qty: Math.max(1, Math.min(MOST, (stored.qty || 1) + d)) });
      render();
    };
    return h('div', { class: 'litem' },
      box,
      h('div', {}, h('b', {}, part), h('small', {}, fileNameOf(it.hash)),
        h('div', { class: 'acts' },
          button('edit', `${t('listEdit')}: ${part}`, t('listEdit'), () => edit(it.hash)),
          button('remove', `${t('remove')}: ${part}`, t('remove'), () => { printList.remove(it.id); render(); }))),
      h('div', { class: 'qty' },
        button('less', `${t('less')}: ${t('quantity')}, ${part}`, '−', () => step(-1)), qty,
        button('more', `${t('more')}: ${t('quantity')}, ${part}`, '+', () => step(1))));
  }
  function edit(hash) {
    dialog.close();
    onEdit(hash);
  }
  let morePictures = 0;
  /** Fill the pictures whose part is built: they need no build of their own. Making one takes some milliseconds, so the
   *  page gets a turn before the next. */
  function drawPictures() {
    clearTimeout(morePictures);
    if (!dialog.open) return;
    let isMade = false, isMore = false;
    blank = blank.filter(({ box, hash }) => {
      const key = `fav:${hash}`, part = work.part(hash);
      if (!hasPicture(key)) {
        if (part && isMade) isMore = true;
        if (!part || isMade) return true;
        isMade = true;
      }
      picture(key, settingsOf(hash).params, part).then((url) => { if (url) box.replaceChildren(h('img', { src: url, alt: '' })); });
      return false;
    });
    if (isMore) morePictures = setTimeout(drawPictures);
  }

  // ---------------- plates ----------------
  /** Every state of the plates reaches the page here, and here a download that waits comes to its end. */
  function follow(state, plate = now.plate) {
    now = { state, plate };
    if (state.kind !== 'working') restClock();
    else if (!clock) clock = setTimeout(() => { slow = true; follow(now.state); }, SLOW_MS);
    const giveBack = state.kind === 'working' ? null : waiting;
    if (giveBack) waiting = null; // before the file, so that a fault there cannot leave it open
    const hadStop = document.activeElement === stopBtn;
    stopBtn.hidden = !waiting || !slow;
    drawDownload(state);
    if (dialog.open) view.draw(state, { slow, waiting: !!waiting, plate });
    drawPictures();
    if (!giveBack) return;
    const next = dl.disabled ? closeBtn : dl;
    if (hadStop) next.focus(); else giveBack(next);
    endWait(state);
    if (!dialog.open) rest();
  }
  function restClock() {
    clearTimeout(clock);
    clock = 0;
    slow = false;
  }
  /** Nobody asks for plates any more. */
  function rest() {
    work.close();
    restClock();
    now = null;
    blank = [];
  }
  function drawDownload(state) {
    const { kind } = state, isEmpty = kind === 'empty', isNone = kind === 'ready' && !state.placed;
    dl.querySelector('span').textContent = waiting ? t('plWaiting', { n: num(state.done + 1), m: num(state.total) }) : downloadText(state);
    dl.disabled = !!waiting || isEmpty || isNone;
    if (!waiting && dl.disabled && document.activeElement === dl) closeBtn.focus(); // another tab emptied the list
    why.hidden = !isEmpty && !isNone;
    why.textContent = isEmpty ? t('plEmpty') : isNone ? t('plNothing') : '';
    if (why.hidden) dl.removeAttribute('aria-describedby'); else dl.setAttribute('aria-describedby', why.id);
  }
  function downloadText({ kind, plates, placed, total }) {
    if (kind !== 'ready' || !placed) return t('plAll');
    const k = num(plates.length), some = { n: num(placed), m: num(total), k };
    if (placed < total) return t(plates.length > 1 ? 'plSomeZip' : 'plSome', some);
    return plates.length > 1 ? t('plAllZip', { k }) : t('listDownload');
  }
  /** Try again: the failed part with this hash, or what is missing. */
  function retry(hash) {
    render(); // another tab may have changed the list
    follow(work.retry(hash));
  }

  // ---------------- files ----------------
  // Before each one the list is drawn as it is stored now: the file must hold what is then on the screen.
  /** Hand over the file that `make()` gives; false when there is none, and then it was said why. */
  function handOver(make) {
    let file;
    try { file = make(); } catch (e) {
      console.error(e);
      toast(t('plFileFail'), 6000);
      return false;
    }
    try { download(file.bytes, file.name, file.mime); } catch (e) {
      console.error(e);
      toast(buildError(e), 6000);
      return false;
    }
    return true;
  }
  const placesOf = ({ plates }) => plates.map(({ places }) => places);
  const objectsOf = ({ items, parts }) => items.map((it, i) => ({ mesh: parts[i]?.mesh, name: partName(it) }));
  /** All plates of a state that is no longer worked on, or a message. */
  function giveAll(state) {
    if (state.placed) return handOver(() => fileOfPlates(placesOf(state), objectsOf(state)));
    toast(t('plNoneFile'), 6000);
    return false;
  }
  function downloadAll() {
    render();
    const { state } = now;
    if (state.kind === 'ready' || state.kind === 'empty') { giveAll(state); return; }
    waiting = holdFocus(dl, sum);
    if (document.activeElement === dl) view.toSum({ preventScroll: true });
    stoppedHere = false;
    follow(state.kind === 'working' ? state : work.retry());
  }
  function endWait(state) {
    if (state.kind === 'stopped') toast(t(stoppedHere ? 'plNoFile' : 'listEnded'), 6000);
    else if (state.kind === 'engine') toast(buildError(state.error), 6000);
    else if (giveAll(state) && state.placed < state.total) toast(t('plFewer', { n: num(state.placed), m: num(state.total) }), 6000);
  }
  function downloadPlate(n) {
    render();
    const { state } = now;
    if (state.kind === 'ready' && n <= state.plates.length) handOver(() => fileOfPlate(placesOf(state), n - 1, objectsOf(state)));
    else toast(t('plChanged'), 6000);
  }
  /** One copy of a part, as the editor gives it. */
  function downloadPart({ hash }) {
    render();
    const part = work.part(hash);
    if (part) handOver(() => fileOfPart(part.mesh, settingsOf(hash).params, '3mf'));
  }

  render();
  return {
    open() {
      dialog.showModal();
      startOver('rows');
      view.open();
      work.open();
      render();
    },
    render,
  };
}
