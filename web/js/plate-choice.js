// The plate of the print list: the line that says which one counts, and the choice of printer, own size and gap under it.
// Everything in it is in web/index.html and is never drawn anew, so no focus is lost. Knows neither the list nor its parts.
import { t } from './i18n.js';
import { getPlate, setPlate } from './state.js';
import { GAPS, PRINTERS, SIDES } from './plates.js';
import { h, num, warning } from './controls.js';
import { afterLeaving, giveValue } from './focus.js';

/** `onChange()` is called when a choice was taken, and answers with `draw`. */
export function createPlateChoice(dialog, onChange) {
  const $ = (id) => dialog.querySelector(`#${id}`);
  const change = $('plChange'), choice = $('plChoice'), printer = $('plPrinter');
  const size = (key, id) => ({ key, el: $(id), error: $(`${id}Bad`), limits: SIDES, text: 'plBadSize' });
  const fields = [size('width', 'plWidth'), size('depth', 'plDepth'), size('height', 'plHeight'),
    { key: 'gap', el: $('plGap'), error: $('plGapBad'), limits: GAPS, text: 'plBadGap' }];
  const refused = new Set(); // the fields that keep a value which was not taken

  const ownPick = printer.querySelector('[value=own]'); // the last one, after the printers
  printer.append(...PRINTERS.map(({ id, name, width, depth }) => h('option', { value: id }, `${name} · ${width} × ${depth} mm`)), ownPick);
  for (const { el, limits } of fields) Object.assign(el, { min: limits.min, max: limits.max });

  // ---------------- drawing ----------------
  const fill = ({ key, el }, plate) => { el.value = plate[key] ?? ''; };
  function drawErrors() {
    for (const field of fields) {
      const { el, error, limits: { min: a, max: b } } = field, text = refused.has(field) ? t(field.text, { a, b }) : '';
      if (text) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
      if (error.textContent !== text) error.replaceChildren(...(text ? [warning(), h('span', {}, text)] : [])); // it is read aloud
    }
  }
  function draw(plate) {
    const { id, width, depth, height, corner, gap, kept } = plate, own = id === 'own';
    const from = own ? t('plOwn') : PRINTERS.find((p) => p.id === id)?.name ?? t('plNoPrinter');
    const high = height !== null ? t('plHeightIs', { h: num(height) }) : own ? t('plHeightNone') : null;
    $('plSize').textContent = t('plLine', { w: num(width), d: num(depth) });
    $('plMore').textContent = [from, high, t('plGapIs', { g: num(gap) })].filter(Boolean).join(' · ');
    $('plNoStore').hidden = kept;
    printer.value = id;
    const note = corner ? t('plCornerNote', { w: num(corner[0]), d: num(corner[1]) }) : id === 'h2d' ? t('plNozzleNote') : '';
    $('plNote').textContent = note;
    $('plNote').hidden = !note;
    $('plOwn').hidden = !own;
    for (const field of fields) if (field.el !== document.activeElement && !refused.has(field)) fill(field, plate);
    drawErrors();
  }

  // ---------------- choosing ----------------
  // A press can be on its way to a button below: what moves or draws that button waits for it, also an error text.
  printer.addEventListener('change', () => giveValue(printer, () => {
    if (!setPlate({ id: printer.value })) return;
    refused.clear();
    afterLeaving(onChange);
  }));
  for (const field of fields) {
    const { key, el } = field;
    const give = () => giveValue(el, () => {
      // text that is no number reads as empty, and an empty height is allowed
      const value = el.value === '' ? null : +el.value;
      if (el.validity.badInput || !setPlate({ [key]: value })) {
        refused.add(field);
        afterLeaving(drawErrors);
        return;
      }
      refused.delete(field);
      fill(field, getPlate()); // as the number that counts: 0250 is 250
      afterLeaving(onChange);
    });
    el.addEventListener('change', give);
    // from empty to text that is no number, or back, is no change for the browser
    const giveEmpty = () => { if (el.value === '' && (el.validity.badInput || refused.has(field))) give(); };
    el.addEventListener('blur', giveEmpty);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') giveEmpty(); });
  }

  // ---------------- opening and closing ----------------
  function show(on) {
    choice.hidden = !on;
    change.setAttribute('aria-expanded', String(on));
  }
  /** The values that count, in place of what was typed and not given yet, or not taken. */
  function reset() {
    const plate = getPlate();
    refused.clear();
    for (const field of fields) fill(field, plate);
    drawErrors();
  }
  function close() {
    reset();
    show(false);
  }
  function leave() {
    change.focus(); // first: a hidden field would leave the focus on the page
    close();
  }
  change.addEventListener('click', () => { if (choice.hidden) show(true); else leave(); });
  $('plClose').addEventListener('click', leave);
  choice.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault(); // the next one closes the list
    reset(); // before the focus goes, or the field gives what was typed
    leave();
  });

  return { draw, close };
}
