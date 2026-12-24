// The lines that name the authors and the licences. The text of such a line is in i18n.js: [words](place) is a link there.
import { h } from './controls.js';
import { t } from './i18n.js';

const PLACES = {
  licence: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  design: 'https://makerworld.com/en/models/1175037-underware-for-opengrid',
  original: 'https://makerworld.com/en/models/545105-underware-ultimate-cable-management-system-mb',
  others: 'THIRD-PARTY.txt',
};

/** A line of credit. Its links open in a new tab: the work in this one stays as it is. */
export const credit = (key) => h('p', { class: 'credit' }, t(key).split(/(\[[^\]]+\]\(\w+\))/).map((piece) => {
  const [, words, place] = piece.match(/^\[(.+)\]\((\w+)\)$/) ?? [];
  return place ? h('a', { href: PLACES[place], target: '_blank', rel: 'noopener noreferrer', 'data-focus': `credit:${place}` }, words) : piece;
}));
