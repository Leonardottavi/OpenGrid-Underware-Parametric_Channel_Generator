// Print list: collect several configured parts (with quantities) and download them as one 3MF,
// already laid out on the print bed.
import { transformMesh } from '../geometry.js';
import { t } from './i18n.js';
import { queue } from './builder.js';
import { printList, fromHash } from './state.js';
import { picture } from './gallery.js';
import { fileName } from './naming.js';
import { meshesTo3MF, meshBounds, arrange } from './export.js';
import { h } from './controls.js';

export function createPrintList(dialog, { onEdit, download, toast }) {
  const body = dialog.querySelector('#listBody');
  const summary = dialog.querySelector('#listSummary');
  const badge = document.getElementById('listCount');
  const dl = dialog.querySelector('#listDownload');
  dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('[data-close]')) dialog.close(); });
  let shown = []; // ids on screen: Clear must not remove what another tab added since
  let preparing = false; // a download is being built: a second one must wait
  dialog.querySelector('#listClear').addEventListener('click', () => { printList.remove(...shown); render(); });
  dl.addEventListener('click', downloadAll);

  function render() {
    const items = printList.all();
    const n = items.reduce((s, x) => s + (x.qty || 1), 0);
    shown = items.map((x) => x.id);
    badge.hidden = n === 0;
    badge.textContent = n;
    summary.textContent = t('listParts', { n });
    dl.disabled = preparing || n === 0;
    if (!items.length) { body.replaceChildren(h('p', { class: 'empty' }, t('listEmpty'))); return; }
    body.replaceChildren(...items.map((it) => {
      const img = h('img', { alt: '' });
      picture(`fav:${it.hash}`, fromHash(it.hash)).then((u) => { if (u) img.src = u; });
      const qty = h('output', {}, `${it.qty || 1}`);
      const step = (d) => {
        const now = printList.all().find((x) => x.id === it.id); // another tab may have changed or removed it
        if (now) printList.update(it.id, { qty: Math.max(1, Math.min(50, (now.qty || 1) + d)) });
        render();
      };
      return h('div', { class: 'litem' },
        img,
        h('div', {}, h('b', {}, it.name), h('small', {}, fileName(fromHash(it.hash), '3mf')),
          h('div', { class: 'acts' },
            h('button', { type: 'button', onclick: () => { dialog.close(); onEdit(it.hash); } }, t('listEdit')),
            h('button', { type: 'button', onclick: () => { printList.remove(it.id); render(); } }, t('remove')))),
        h('div', { class: 'qty' },
          h('button', { type: 'button', 'aria-label': '−', onclick: () => step(-1) }, '−'), qty,
          h('button', { type: 'button', 'aria-label': '+', onclick: () => step(1) }, '+')));
    }));
  }

  async function downloadAll() {
    render(); // another tab may have changed the list: the file must hold what is on screen
    const items = printList.all().map((x) => ({ ...x })); // changes made from here on are for the next file
    if (!items.length) return;
    preparing = dl.disabled = true;
    const label = dl.querySelector('span');
    try {
      const objects = [];
      let k = 0;
      for (const it of items) {
        label.textContent = t('listBuilding', { n: ++k, m: items.length });
        const r = await queue(fromHash(it.hash), true); // before the pictures that wait
        const mesh = transformMesh(r.mesh, r.printTransform);
        for (let i = 0; i < (it.qty || 1); i++) objects.push({ mesh, name: it.qty > 1 ? `${it.name} (${i + 1})` : it.name });
      }
      const offsets = arrange(objects.map((o) => meshBounds(o.mesh)));
      objects.forEach((o, i) => { o.offset = offsets[i]; });
      download(meshesTo3MF(objects, 'Underware'), `underware-print-list-${objects.length}parts.3mf`, 'model/3mf');
    } catch (e) {
      toast(String(e.message || e));
    } finally {
      label.textContent = t('listDownload');
      preparing = false;
      dl.disabled = !shown.length;
    }
  }

  render();
  return { open() { render(); dialog.showModal(); }, render };
}
