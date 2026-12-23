// Gallery: every preset as a card with a picture rendered from its real geometry, grouped by
// category, plus the saved favourites and the fixed openGrid snap files.
import { CATEGORIES, PRESETS } from './parts.js';
import { t } from './i18n.js';
import { queue } from './builder.js';
import { thumbnail } from './thumbs.js';
import { favourites, fromHash } from './state.js';
import { h } from './controls.js';

const pics = new Map(); // key -> Promise<dataURL>
/** Picture of a configuration, rendered once in the background and cached; '' when it failed. */
export function picture(key, params) {
  if (!pics.has(key)) {
    const pic = queue(params).then((r) => (r ? thumbnail(r) : '')).catch(() => {
      if (pics.get(key) === pic) pics.delete(key); // tried again at the next request; a newer picture stays
      return '';
    });
    pics.set(key, pic);
  }
  return pics.get(key);
}
export const clearPictures = () => pics.clear();

const SNAP_FILES = [
  ['assets/opengrid-underware-channel-base-snap.3mf', 'Base snap'],
  ['assets/opengrid-underware-channel-grip-snap.3mf', 'Grip snap'],
  ['assets/openGrid-Underware-Base-Compatibility-Snap.3mf', 'Compatibility snap'],
];

export function createGallery(dialog, { onPick, currentPreset }) {
  const tabs = dialog.querySelector('#galleryTabs');
  const body = dialog.querySelector('#galleryBody');
  let tab = 'channels';
  dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('[data-close]')) dialog.close(); });

  function card(key, label, params, { current, onDelete } = {}) {
    const img = h('div', { class: 'pic' }, h('span', { class: 'spin' }));
    const el = h('button', { type: 'button', class: 'card', 'aria-current': current ? 'true' : null, onclick: () => { dialog.close(); onPick(params); } },
      img, h('span', { class: 'name' }, label));
    if (onDelete) {
      el.append(h('span', {
        class: 'del', role: 'button', tabindex: '0', title: t('remove'),
        onclick: (e) => { e.stopPropagation(); onDelete(); },
      }, '✕'));
    }
    picture(key, params).then((url) => { if (url) img.replaceChildren(h('img', { src: url, alt: '' })); else img.replaceChildren(); });
    return el;
  }

  function render() {
    const cats = [...CATEGORIES.map((c) => [c.id, c.label]), ['fav', 'catFavourites'], ['snaps', 'catSnaps']];
    tabs.replaceChildren(...cats.map(([id, label]) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(id === tab), onclick: () => { tab = id; render(); },
    }, t(label))));
    const cur = currentPreset();
    if (tab === 'fav') {
      const favs = favourites.all();
      body.replaceChildren(favs.length
        ? h('div', { class: 'cards' }, favs.map((f) => card(`fav:${f.hash}`, f.name, fromHash(f.hash), { onDelete: () => { favourites.remove(f.id); render(); } })))
        : h('p', { class: 'empty' }, t('favEmpty')));
    } else if (tab === 'snaps') {
      body.replaceChildren(h('section', { class: 'gsec' }, h('p', {}, t('snapsNote')),
        h('div', { class: 'files' }, SNAP_FILES.map(([href, name]) => h('a', { href, download: '' }, h('b', {}, name), h('small', {}, '3MF'))))));
    } else {
      const c = CATEGORIES.find((x) => x.id === tab);
      body.replaceChildren(h('section', { class: 'gsec' }, h('p', {}, t(c.desc)),
        h('div', { class: 'cards' }, PRESETS.filter((p) => p.cat === tab).map((p) => card(p.id, t(p.label), p.params, { current: cur === p.id })))));
    }
  }

  return {
    open(category) {
      if (category) tab = category;
      render();
      dialog.showModal();
    },
    warm() { for (const p of PRESETS) picture(p.id, p.params); },
    render,
  };
}
