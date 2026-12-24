// Gallery: every preset as a card with a picture rendered from its real geometry, grouped by
// category, plus the saved favourites and the fixed openGrid snap files.
import { clampParams } from '../geometry.js';
import { CATEGORIES, PRESETS, SHAPES } from './parts.js';
import { t } from './i18n.js';
import { queue } from './builder.js';
import { thumbnail } from './thumbs.js';
import { favourites, fromHash } from './state.js';
import { h, icon } from './controls.js';
import { arrows, choose, keepFocus } from './focus.js';

let view3d = true;
/** For a browser without 3D, before any picture is asked for: symbols take their place, and nothing is built for them. */
export const withoutPictures = () => { view3d = false; };
/** The symbol of the shape in place of its picture; null when there are pictures. */
export function symbol(params) {
  if (view3d) return null;
  return icon(SHAPES[clampParams(params).shape].icon);
}

const pics = new Map(); // key -> Promise<dataURL>
/** Picture of a configuration, rendered once in the background and cached; '' when it failed or there is no 3D.
 *  `made`: the part when it is built already, its mesh in printing position: then nothing is asked of the worker. */
export function picture(key, params, made = null) {
  if (!view3d) return Promise.resolve('');
  if (!pics.has(key)) {
    const pic = (made ? Promise.resolve(made) : queue(params)).then((r) => (r ? thumbnail(r) : '')).catch(() => {
      if (pics.get(key) === pic) pics.delete(key); // tried again at the next request; a newer picture stays
      return '';
    });
    pics.set(key, pic);
  }
  return pics.get(key);
}
/** Asking for this one starts no build. */
export const hasPicture = (key) => pics.has(key);
export const clearPictures = () => pics.clear();

const SNAP_FILES = [
  ['assets/opengrid-underware-channel-base-snap.3mf', 'snapBase'],
  ['assets/opengrid-underware-channel-grip-snap.3mf', 'snapGrip'],
  ['assets/openGrid-Underware-Base-Compatibility-Snap.3mf', 'snapCompat'],
];

const FILE_MS = 30000, WAIT_MS = 1000; // how long a file may take, and until it is said that it is on its way

/** `toast(text, ms)` gives a function that takes the text away; `download(bytes, name, type)` saves a file. `isLocal()`: the
 *  app runs on this computer. */
export function createGallery(dialog, { onPick, currentPreset, download, toast, isLocal }) {
  const title = dialog.querySelector('#galleryTitle'), intro = dialog.querySelector('#galleryHint');
  const tabs = dialog.querySelector('#galleryTabs');
  const body = dialog.querySelector('#galleryBody');
  let tab = 'channels', isOnly = false, warming = false, whenClosed = null; // isOnly: this category alone, without the way to the others
  // beside the sheet, but not the second click of a double click on the button that opened it
  dialog.addEventListener('click', (e) => { if ((e.target === dialog && !(e.detail > 1)) || e.target.closest('[data-close]')) dialog.close(); });
  dialog.addEventListener('close', () => { whenClosed?.(); whenClosed = null; });
  arrows(tabs, () => tabs.children, true);

  function card(key, label, params, { current, fav } = {}) {
    const sign = symbol(params);
    const img = h('div', { class: 'pic' }, sign ?? h('span', { class: 'spin' }));
    const el = h('button', { type: 'button', class: 'card', 'data-focus': `card:${key}`, 'aria-current': current ? 'true' : null, onclick: () => { dialog.close(); onPick(params); } },
      img, h('span', { class: 'name' }, label));
    if (!sign) picture(key, params).then((url) => { if (url) img.replaceChildren(h('img', { src: url, alt: '' })); else img.replaceChildren(); });
    return !fav ? el : h('div', { class: 'cardwrap' }, el, h('button', {
      type: 'button', class: 'del', 'data-focus': `del:${fav}`, title: t('remove'), 'aria-label': `${t('remove')}: ${label}`,
      onclick: () => { favourites.remove(fav); render(); },
    }, '✕'));
  }

  // ---------------- the snap files ----------------
  // The page fetches them itself: what a browser saves from a link does not come from the offline copy, and it says nothing
  // when the file does not come.
  const loading = new Set(); // the files on their way
  let endWait = null;        // takes the text away that says so
  /** The bytes, or null for whatever is not the whole file, for example the login page of a network. */
  async function fetchFile(href) {
    try {
      const answer = await fetch(href, { signal: AbortSignal.timeout(FILE_MS) });
      const bytes = answer.status === 200 ? new Uint8Array(await answer.arrayBuffer()) : [];
      return bytes[0] === 0x50 && bytes[1] === 0x4B ? bytes : null; // PK: a 3MF is a ZIP
    } catch (e) {
      console.error(e);
      return null;
    }
  }
  async function saveFile(href) {
    if (loading.has(href)) return;
    loading.add(href);
    const timer = setTimeout(() => { endWait = toast(t('snapWait'), FILE_MS); }, WAIT_MS);
    const bytes = await fetchFile(href);
    clearTimeout(timer);
    loading.delete(href);
    if (!loading.size) endWait?.();
    if (bytes) download(bytes, href.split('/').pop(), 'model/3mf');
    else toast(t(isLocal() ? 'snapNoServer' : 'snapNoNet'), 6000);
  }

  // a deleted favourite gives the focus to a card, not to the next delete button: there is no undo
  function render() {
    keepFocus(dialog, draw, (i) => {
      const cards = body.querySelectorAll('.card');
      return cards[Math.min(i, cards.length - 1)] ?? tabs.querySelector('[aria-selected=true]');
    });
  }
  function draw() {
    const cats = [...CATEGORIES.map((c) => [c.id, c.label]), ['fav', 'catFavourites'], ['snaps', 'catSnaps']];
    tabs.replaceChildren(...cats.map(([id, label]) => h('button', {
      type: 'button', role: 'tab', id: `gtab-${id}`, 'aria-controls': body.id, 'data-focus': `tab:${id}`, onclick: () => { tab = id; render(); },
    }, t(label))));
    choose(tabs.children, (b) => b.id === `gtab-${tab}`, 'aria-selected');
    title.dataset.i18n = isOnly ? cats.find(([id]) => id === tab)[1] : 'gallery'; // a change of language reads it too
    title.textContent = t(title.dataset.i18n);
    tabs.hidden = intro.hidden = isOnly;
    body.setAttribute('aria-labelledby', isOnly ? title.id : `gtab-${tab}`);
    const cur = currentPreset();
    if (tab === 'fav') {
      const favs = favourites.all();
      body.replaceChildren(favs.length
        ? h('div', { class: 'cards' }, favs.map((f) => card(`fav:${f.hash}`, f.name, fromHash(f.hash), { fav: f.id })))
        : h('p', { class: 'empty' }, t('favEmpty')));
    } else if (tab === 'snaps') {
      body.replaceChildren(h('section', { class: 'gsec' }, h('p', {}, t('snapsNote')),
        h('div', { class: 'files' }, SNAP_FILES.map(([href, name]) => h('a', {
          href, download: '', 'data-focus': `file:${name}`, onclick: (e) => { e.preventDefault(); saveFile(href); },
        }, h('b', {}, t(name)), h('small', {}, '3MF'))))));
    } else {
      const c = CATEGORIES.find((x) => x.id === tab);
      body.replaceChildren(h('section', { class: 'gsec' }, h('p', {}, t(c.desc)),
        h('div', { class: 'cards' }, PRESETS.filter((p) => p.cat === tab).map((p) => card(p.id, t(p.label), p.params, { current: cur === p.id })))));
    }
  }

  return {
    /** `only`: nothing but this category, for a place where a part cannot be chosen. `closed()` is called once, after closing. */
    open(category, only = false, closed = null) {
      if (category) tab = category;
      isOnly = only;
      whenClosed = closed;
      render();
      dialog.showModal();
    },
    /** Make the pictures before they are asked for, one at a time and only while `isWanted()`. Called again, it goes on. */
    async warm(isWanted) {
      if (warming) return;
      warming = true;
      for (const p of PRESETS) {
        if (!isWanted()) break;
        await picture(p.id, p.params);
      }
      warming = false;
    },
    render,
    /** A snap file is on its way. */
    isLoading: () => loading.size > 0,
  };
}
