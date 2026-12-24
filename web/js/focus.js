// Keyboard focus, keys and spoken texts: one helper per rule, for the panel, the plan editors and the dialogs.
// No imports, so that every module can use it.

const focusable = (root) => [...root.querySelectorAll('[data-focus]')];
const kindOf = (el) => (el.dataset.focus ?? '').split(':')[0];

/** Redraw the content of root and give the focus back when the focused element was drawn anew: to the one with
 *  the same data-focus value, or else to fallback(i), i = the old position among the elements of its kind
 *  (the text before the first ':'). */
export function keepFocus(root, redraw, fallback) {
  const old = document.activeElement;
  if (!old || !root.contains?.(old)) { redraw(); return; }
  const key = old.dataset.focus;
  const i = focusable(root).filter((el) => kindOf(el) === kindOf(old)).indexOf(old);
  redraw();
  if (old.isConnected) return;
  const el = focusable(root).find((x) => x.dataset.focus === key) ?? fallback?.(i);
  el?.focus({ preventScroll: true });
}

/** keepFocus for the drawing of a plan: a target that is gone gives the focus to the last one, or to the title of its group. */
export function keepPlanFocus(svg, redraw) {
  keepFocus(svg, redraw, () => focusable(svg).at(-1) ?? svg.closest('details')?.querySelector('summary'));
}

/** Make g a target of a plan: a switch for pointer, Enter and Space. The state is only in aria-checked, not in the name.
 *  `off`: the id of the text that says why it cannot be switched. It keeps its Tab stop, and `toggle` has the answer. */
export function planSwitch(g, { key, name, on, toggle, enter, leave, off = null }) {
  g.dataset.focus = key;
  if (off) for (const [k, v] of Object.entries({ 'aria-disabled': 'true', 'aria-describedby': off })) g.setAttribute(k, v);
  for (const [k, v] of Object.entries({ tabindex: '0', role: 'switch', 'aria-checked': String(on), 'aria-label': name })) g.setAttribute(k, v);
  g.addEventListener('click', toggle);
  g.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); // Space would scroll the panel
    if (!e.repeat) toggle(); // a held key would switch on and off
  });
  g.addEventListener('pointerenter', enter);
  g.addEventListener('pointerleave', leave);
}

/** Mark the chosen button of a group and make it the only Tab stop (the first one when none is chosen). */
export function choose(buttons, isOn, attr = 'aria-checked') {
  const all = [...buttons], on = all.findIndex((b) => isOn(b));
  all.forEach((b, i) => {
    b.setAttribute(attr, String(i === on));
    b.setAttribute('tabindex', i === Math.max(on, 0) ? '0' : '-1');
  });
}

/** Arrow keys in a radio group or, with tabs, in a tab list: the next button gets the focus and is chosen at once. */
export function arrows(group, buttons, tabs = false) {
  group.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const all = [...buttons()], i = all.indexOf(document.activeElement);
    if (i < 0) return;
    const to = {
      ArrowRight: i + 1, ArrowLeft: i - 1,
      ...(tabs ? { Home: 0, End: all.length - 1 } : { ArrowDown: i + 1, ArrowUp: i - 1 }),
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const b = all[(to + all.length) % all.length];
    b.focus(); // first: the click can draw the buttons anew, and keepFocus follows the focused one
    b.click();
  });
}

/** A held Enter or Space acts only on the button it was pressed on, or on its new drawing: it repeats, and a click can
 *  hand the focus to a button that does something else. Once per page, before the buttons see the key. */
export function guardHeldKeys() {
  let from = null;
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const b = e.target.closest?.('button');
    if (!e.repeat) from = b;
    else if (b && b !== from && !(b.dataset.focus && b.dataset.focus === from?.dataset.focus)) e.preventDefault();
  }, true);
}

/** The second click of a double click does nothing in a dialog that the first one opened, nor under one that it closed:
 *  neither beside it, which would close it, nor on a button that happens to lie there. It holds only for what listens for
 *  clicks: the plan works on pointer events and still gets the second press. Once per page. */
export function guardDoubleClicks() {
  let where = null; // the dialog of the first click, or null
  document.addEventListener('click', (e) => {
    const dialog = e.target.closest?.('dialog') ?? null;
    if (e.detail > 1 && dialog !== where) { e.preventDefault(); e.stopPropagation(); }
    else if (e.detail !== 0) where = dialog; // 0: by a key or by the page itself
  }, true);
}

/** One action for one press: a held key repeats, and would save file after file. */
export function onPress(button, act) {
  button.addEventListener('keydown', (e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); });
  button.addEventListener('click', act);
}

/** What a finger does on el is the matter of its pointer events alone. Else the browser takes a quick stroke for the start of a
 *  scroll, and the next tap, up to a second later and wherever it is, only stops that. A field that has the focus is left, as
 *  the browser would do. */
export function ownTouches(el) {
  el.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (document.activeElement !== el) document.activeElement?.blur();
  }, { passive: false });
}

/** What appears by itself has no effect for that long, in ms, when it can lie where another button was just pressed. */
export const SLIP_MS = 1000;

/** After both disabled values are set: a button that switched itself off hands the focus to its partner.
 *  The browser takes the focus away only at the next frame, so it can still be read here. */
export function passFocus(a, b) {
  for (const [from, to] of [[a, b], [b, a]]) {
    if (from === document.activeElement && from.disabled && !to.disabled) to.focus();
  }
}

/** Call before button is disabled for a while. The result, called when it is enabled again, gives the focus back, or to
 *  `to` when it stays disabled, unless the user has moved on. `rest`: where the caller lets the focus rest meanwhile. */
export function holdFocus(button, rest = null) {
  const had = document.activeElement === button;
  return (to = button) => {
    const at = document.activeElement;
    if (had && (!at || at === document.body || at === button || at === rest)) to.focus();
  };
}

// ---------------- a field that is left ----------------
// A field gives its value while the focus, or a press, is on the way to something else. An element that is drawn anew just
// then never gets it: the value is stored at once, and what can hold the target is drawn a moment later.
let isLeaving = false, isPressed = false;
const later = []; // drawings that wait
function drawLater() {
  if (!isPressed) for (const draw of later.splice(0)) draw();
}
/** Is a pointer down, anywhere on the page? */
export const isPressing = () => isPressed;
/** Know when a press ends. Once per page, before the first `afterLeaving`. */
export function watchPresses() {
  const end = () => {
    isPressed = false;
    if (later.length) setTimeout(drawLater); // the click comes first
  };
  document.addEventListener('pointerdown', () => { isPressed = true; }, true);
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, end, true);
  window.addEventListener('blur', end); // released over another window, a press ends without an event here
}
/** Give the value of a field, in its `change` event. With Enter the field still has the focus, and nothing has to wait. */
export function giveValue(field, give) {
  isLeaving = document.activeElement !== field;
  try { give(); } finally { isLeaving = false; }
}
/** Draw now, or when a field is being left, as soon as the focus has arrived and the press is over. */
export function afterLeaving(draw) {
  if (!isLeaving) { draw(); return; }
  later.push(draw);
  setTimeout(drawLater);
}

/** Write a text that is read aloud. Every write is, so the same text is not written again. */
export function say(el, text) {
  if (el.textContent !== text) el.textContent = text;
}
