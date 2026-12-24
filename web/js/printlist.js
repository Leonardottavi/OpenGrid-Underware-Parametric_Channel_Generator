// Print list: collect several configured parts (with quantities), choose the plate, and download them as one 3MF,
// already laid out as wide as that plate.
import { clampParams, transformMesh } from '../geometry.js';
import { t } from './i18n.js';
import { SLOW_MS, buildError, queue, stop } from './builder.js';
import { MOST, fromHash, getPlate, printList, snapshot, toHash } from './state.js';
import { shapeName } from './plan-texts.js';
import { picture, symbol } from './gallery.js';
import { fileName } from './naming.js';
import { meshesTo3MF, meshBounds, arrange } from './export.js';
import { h } from './controls.js';
import { createPlateChoice } from './plate-choice.js';
import { holdFocus, keepFocus, say } from './focus.js';

/** Name of a part of the list, also when it was saved without one. */
const partName = (it) => it.name || fileName(fromHash(it.hash), '3mf');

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
  dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('[data-close]')) dialog.close(); });
  const choice = createPlateChoice(dialog, render);
  dialog.addEventListener('close', () => choice.close());
  let shown = []; // ids on screen: Clear must not remove what another tab added since
  let preparing = false; // a download is being built: a second one must wait
  dialog.querySelector('#listClear').addEventListener('click', () => { printList.remove(...shown); render(); });
  dl.addEventListener('click', downloadAll);
  let asked = null; // the build the download waits for
  let stoppedHere = false; // it was ended by the button of the list, not by the one of the part on screen
  stopBtn.addEventListener('click', () => { stoppedHere = stop(asked); });

  function render() {
    const items = printList.all(), plate = getPlate();
    const n = items.reduce((s, x) => s + (x.qty || 1), 0);
    shown = items.map((x) => x.id);
    badge.hidden = n === 0;
    badge.textContent = n;
    btn.setAttribute('aria-label', n ? t('listBtnN', { n }) : t('list'));
    say(summary, t('listParts', { n }));
    dl.disabled = preparing || n === 0;
    choice.draw(plate);
    // a removed part gives the focus to an Edit button, not to the next Remove: there is no undo
    keepFocus(body, () => drawRows(items), (i) => {
      const rows = body.querySelectorAll('.litem');
      return rows[Math.min(i, rows.length - 1)]?.querySelector('.acts button') ?? dialog.querySelector('[data-close]');
    });
  }

  function drawRows(items) {
    if (!items.length) { body.replaceChildren(h('p', { class: 'empty' }, t('listEmpty'))); return; }
    body.replaceChildren(...items.map((it) => {
      const sign = symbol(fromHash(it.hash));
      const img = sign ? h('div', { class: 'pic' }, sign) : h('img', { alt: '' });
      if (!sign) picture(`fav:${it.hash}`, fromHash(it.hash)).then((u) => { if (u) img.src = u; });
      const qty = h('output', {}, `${it.qty || 1}`);
      const part = partName(it);
      const button = (act, name, text, onclick) => h('button', { type: 'button', 'data-focus': `${act}:${it.id}`, 'aria-label': name, onclick }, text);
      const step = (d) => {
        const now = printList.all().find((x) => x.id === it.id); // another tab may have changed or removed it
        if (now) printList.update(it.id, { qty: Math.max(1, Math.min(MOST, (now.qty || 1) + d)) });
        render();
      };
      return h('div', { class: 'litem' },
        img,
        h('div', {}, h('b', {}, it.name), h('small', {}, fileName(fromHash(it.hash), '3mf')),
          h('div', { class: 'acts' },
            button('edit', `${t('listEdit')}: ${part}`, t('listEdit'), () => { dialog.close(); onEdit(it.hash); }),
            button('remove', `${t('remove')}: ${part}`, t('remove'), () => { printList.remove(it.id); render(); }))),
        h('div', { class: 'qty' },
          button('less', `${t('less')}: ${t('quantity')}, ${part}`, '−', () => step(-1)), qty,
          button('more', `${t('more')}: ${t('quantity')}, ${part}`, '+', () => step(1))));
    }));
  }

  async function downloadAll() {
    render(); // another tab may have changed the list: the file must hold what is on screen
    // changes made from here on are for the next file
    const items = printList.all().map((x) => ({ ...x })), { width, gap } = getPlate();
    if (!items.length) return;
    const giveBack = holdFocus(dl);
    preparing = dl.disabled = true;
    stoppedHere = false;
    const slow = setTimeout(() => { stopBtn.hidden = false; }, SLOW_MS);
    const label = dl.querySelector('span');
    let part = ''; // the one being built, for the message
    try {
      const objects = [];
      let k = 0;
      for (const it of items) {
        label.textContent = t('listBuilding', { n: ++k, m: items.length });
        part = partName(it);
        asked = queue(fromHash(it.hash), true); // before the pictures that wait
        const r = await asked;
        const mesh = transformMesh(r.mesh, r.printTransform);
        for (let i = 0; i < (it.qty || 1); i++) objects.push({ mesh, name: it.qty > 1 ? `${it.name} (${i + 1})` : it.name });
      }
      part = '';
      const places = arrange(objects.map((o) => meshBounds(o.mesh)), width, gap);
      objects.forEach((o, i) => { o.places = [places[i]]; });
      download(meshesTo3MF(objects, 'Underware'), `underware-print-list-${objects.length}parts.3mf`, 'model/3mf');
    } catch (e) {
      toast(!e.stopped ? buildError(e, part) : stoppedHere ? t('listStopped', { part }) : t('listEnded'), 6000);
    } finally {
      clearTimeout(slow);
      const onStop = document.activeElement === stopBtn;
      stopBtn.hidden = true;
      label.textContent = t('listDownload');
      preparing = false;
      dl.disabled = !shown.length;
      if (onStop) (dl.disabled ? dialog.querySelector('[data-close]') : dl).focus(); // disabled: the list was emptied meanwhile
      else giveBack();
    }
  }

  render();
  return { open() { render(); dialog.showModal(); }, render };
}
