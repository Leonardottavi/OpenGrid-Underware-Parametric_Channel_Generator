// Schema checks of the web app: parts registry, presets and translations stay consistent.
//   - every text key used (labels, units, hints, options, groups, shapes, presets, HTML, t('…') calls)
//     exists in both languages, and both languages have the same keys;
//   - every control maps to a parameter with a default, its limits are ordered for every preset,
//     and the defaults and presets are inside the limits (clampParams leaves them as they are);
//   - facts written by hand in more than one file agree: version, constants, defaults, choices and ranges of
//     the OpenSCAD file, presets of test/cases.mjs, libraries in web/vendor. A known difference is listed with
//     both values and its reason, so a change on either side still fails;
//   - `licence`: the app has one licence, by the same name in every file that says it;
//   - web/css/app.css, by its cascade on small pieces of page: contrast in both themes, focus marks, reduced motion;
//   - `copy list`: the list of the offline copy in web/sw.js has every file of web/ with its sum, and test/offline-list.mjs
//     makes such a list by its rules, tried in a small folder of its own;
//   - `first steps`: a button that First steps or a message names is called so, in both languages.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { STRINGS, setLang } from '../web/js/i18n.js';
import { SHAPES, CATEGORIES, PRESETS, ALL_CONTROLS } from '../web/js/parts.js';
import { DEFAULTS, clampParams } from '../web/geometry.js';
import * as WEB from '../web/geometry/params.js';
import { PRESETS as TEST_PRESETS } from './cases.mjs';
import { openPage } from './dom.mjs';

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log('FAIL ' + msg); } };
const it = STRINGS.it, en = STRINGS.en;

// 1. same keys in both languages, none empty
for (const k of Object.keys(it)) check(k in en, `en missing "${k}"`);
for (const k of Object.keys(en)) check(k in it, `it missing "${k}"`);
for (const [lang, s] of Object.entries(STRINGS)) for (const [k, v] of Object.entries(s)) check(typeof v === 'string' && v.trim(), `${lang}.${k} empty`);

// no key written twice in the same language (the second one would silently win)
{
  const src = readFileSync(new URL('../web/js/i18n.js', import.meta.url), 'utf8');
  const blocks = src.split(/\n  (?=it: \{|en: \{)/).slice(1);
  for (const b of blocks) {
    const seen = new Set();
    for (const m of b.matchAll(/(?:^|[\s,{])([A-Za-z][A-Za-z0-9]*): ['"`]/g)) {
      check(!seen.has(m[1]), `${b.slice(0, 2)}: text "${m[1]}" written twice`);
      seen.add(m[1]);
    }
  }
}
const used = new Set();
const use = (k, where) => { if (k == null) return; used.add(k); check(k in it, `missing text "${k}" (${where})`); };
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const val = (x, q) => (typeof x === 'function' ? x(q) : x);

// configurations to evaluate functions of the registry with: defaults of each shape + every preset, and parts with words or hints of their own
const configs = [
  ...Object.keys(SHAPES).map((shape) => clampParams({ ...DEFAULTS, shape })),
  ...Object.keys(SHAPES).map((shape) => clampParams({ ...DEFAULTS, shape, heightMode: 'mult', lengthMode: 'mm', holderDepthMode: 'mm', holderStop: 'both' })),
  ...PRESETS.map((p) => clampParams({ ...DEFAULTS, ...p.params })),
  ...[0, 1, 5].map((narrowPlace) => clampParams({ shape: 'reducer', widthUnits: 6, narrowPlace })), clampParams({ shape: 'reducer', widthUnits: 3, narrowPlace: 1 }),
  clampParams({ shape: 'hook', hookDepth: 2 }),
];

// 2. registry texts
for (const c of CATEGORIES) { use(c.label, `category ${c.id}`); use(c.desc, `category ${c.id}`); }
for (const [id, s] of Object.entries(SHAPES)) {
  use(s.label, `shape ${id}`); use(s.title, `shape ${id}`);
  check(CATEGORIES.some((c) => c.id === s.cat), `shape ${id}: unknown category ${s.cat}`);
  for (const gr of s.groups) {
    if (typeof gr.title === 'function') for (const q of configs.filter((x) => x.shape === id)) use(gr.title(q), `group ${gr.id}`);
    else use(gr.title, `group ${gr.id}`);
    for (const q of configs.filter((x) => x.shape === id)) use(gr.note?.(q) ?? undefined, `group ${gr.id} note`);
    for (const c of gr.controls) check(c, `shape ${id} group ${gr.id}: unknown control`);
  }
}
for (const [key, c] of Object.entries(ALL_CONTROLS)) {
  for (const q of configs) {
    if (c.label) use(val(c.label, q), `${key}.label`);
    if (c.aria) use(c.aria, `${key}.aria`);
    if (c.hint) use(val(c.hint, q), `${key}.hint`); // null: no hint for this part
    if (c.fmt) { const r = c.fmt(q, q[key]); if (typeof r === 'string' && r.startsWith('t:')) use(r.slice(2), `${key}.fmt`); if (Array.isArray(r)) use(r[0], `${key}.fmt`); } // [key, values]
  }
  if (c.unit) use(c.unit, `${key}.unit`);
  for (const [, label] of c.options ?? []) if (label !== 'mm') use(label, `${key} option`);
  if (c.type === 'exits' || c.type === 'arms' || c.type === 'cables') continue; // composite editors: no value of their own
  check(key in DEFAULTS, `control ${key} has no default`);
}

// 3. limits: ordered, and defaults/presets inside them
for (const [key, c] of Object.entries(ALL_CONTROLS)) {
  if (c.type !== 'cells' && c.type !== 'mm') continue;
  for (const q of configs) {
    const lo = val(c.min, q), hi = val(c.max, q);
    check(lo <= hi, `${key}: min ${lo} > max ${hi} for ${q.shape}`);
  }
  const q = clampParams({ ...DEFAULTS });
  check(q[key] === DEFAULTS[key] || !(c.show?.(q) ?? true), `${key}: default ${DEFAULTS[key]} changed by clampParams (${q[key]})`);
}
const ids = new Set();
for (const p of PRESETS) {
  check(!ids.has(p.id), `preset id ${p.id} repeated`); ids.add(p.id);
  use(p.label, `preset ${p.id}`);
  check(CATEGORIES.some((c) => c.id === p.cat), `preset ${p.id}: unknown category`);
  const q = clampParams({ ...DEFAULTS, ...p.params });
  for (const [k, v] of Object.entries(p.params)) check(k in DEFAULTS, `preset ${p.id}: unknown parameter ${k}`);
  for (const [k, v] of Object.entries(p.params)) {
    if (typeof v === 'number') check(Math.abs(q[k] - v) < 1e-9, `preset ${p.id}: ${k}=${v} clamped to ${q[k]}`);
  }
  // every control shown for the preset is inside its limits
  for (const c of SHAPES[q.shape].groups.flatMap((gr) => gr.controls)) {
    if ((c.type !== 'cells' && c.type !== 'mm') || !(c.show?.(q) ?? true)) continue;
    const lo = val(c.numMin ?? c.min, q), hi = val(c.numMax ?? c.max, q);
    const v = c.get ? c.get(q) : q[c.key]; // the value the slider shows
    check(v >= lo - 1e-9 && v <= hi + 1e-9, `preset ${p.id}: ${c.key}=${v} outside ${lo}..${hi}`);
  }
}

// 4. texts used by the HTML and by the code
const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
for (const m of html.matchAll(/data-i18n(?:-title|-aria|-placeholder|-content)?="([^"]+)"/g)) use(m[1], 'index.html');
const dir = new URL('../web/js/', import.meta.url);
for (const f of readdirSync(dir)) {
  if (!f.endsWith('.js') || f === 'i18n.js') continue;
  const src = readFileSync(new URL(f, dir), 'utf8');
  for (const m of src.matchAll(/\bt\('([A-Za-z0-9]+)'/g)) use(m[1], f);
  // keys passed around as plain strings (stats rows, lookup tables, data-k attributes)
  for (const m of src.matchAll(/['"]([A-Za-z][A-Za-z0-9]+)['"]/g)) if (m[1] in it) used.add(m[1]);
}

const scad = read('openscad/underware_opengrid_channel.scad');

// 5. one version everywhere
{
  const { VERSION } = await import('../web/js/version.js');
  const { version } = JSON.parse(read('package.json')), lock = JSON.parse(read('package-lock.json'));
  const [italian, english, ...more] = read('CHANGELOG.md').split('<a id="english"></a>'), newest = (half) => half?.match(/^## (\d+\.\d+\.\d+)(?=\s|$)/m)?.[1];
  check(english !== undefined && !more.length, 'version: CHANGELOG.md does not have the line <a id="english"></a> once');
  for (const [place, found] of Object.entries({
    'package-lock.json, at the top': lock.version, 'package-lock.json, packages[""]': lock.packages?.['']?.version, 'web/js/version.js': VERSION,
    'the first line of the OpenSCAD file': scad.match(/version (\d+\.\d+\.\d+)/)?.[1],
    'the first heading of CHANGELOG.md in Italian': newest(italian), 'the first heading of CHANGELOG.md in English': newest(english),
  })) check(found === version, `version: ${place}: ${found ?? 'none'}, and package.json says ${version}`);
}

// 5b. one licence everywhere, and the MIT licence of a library is not said of the app
{
  const { license } = JSON.parse(read('package.json')), root = JSON.parse(read('package-lock.json')).packages[''].license;
  const text = read('LICENSE'), name = license.replace('-', ' ').replace(/-(?=\d)/, ' '); // CC-BY-NC-SA-4.0 -> CC BY-NC-SA 4.0
  const part = (file, from, to) => read(file).split(from)[1]?.split(to)[0] ?? '';
  const readmes = { 'README.md': part('README.md', '\n## Licenze\n', '\n## '), 'README.en.md': part('README.en.md', '\n## Licences\n', '\n## ') };
  const claims = {
    LICENSE: text.match(/^This app is licensed under (.+?),/m)?.[1],
    'web/THIRD-PARTY.txt, section 4': part('web/THIRD-PARTY.txt', '\n4. SNAP FILES', '\n5. ').match(/Licence: +(.+)/)?.[1],
    'README.md': readmes['README.md'].match(/L'app è sotto licenza \[([^\]]+)\]/)?.[1],
    'README.en.md': readmes['README.en.md'].match(/The app is under the licence \[([^\]]+)\]/)?.[1],
    'the head of the OpenSCAD file': scad.match(/^\/\/ Copyright .*? Licence: ([^,\r\n]+),/m)?.[1], // the lines below it name those of the designs
  };
  for (const [lang, texts] of Object.entries(STRINGS)) {
    for (const key of ['fsCredit', 'snapsCredit']) claims[`${key}, ${lang}`] = texts[key]?.match(/\[([^\]]+)\]\(licence\)/)?.[1];
  }
  const link = read('web/js/credits.js').match(/^ *licence: '([^']+)'/m)?.[1], address = text.match(/^https:\S+/m)?.[0];
  check(address && link === address, `licence: web/js/credits.js links to ${link ?? 'nothing'}, and LICENSE says ${address ?? 'none'}`);
  check(root === license, `licence: package-lock.json, packages[""]: ${root}, and package.json says ${license}`);
  for (const [place, found] of Object.entries(claims)) check(found === name, `licence: ${place}: ${found ?? 'none'}, and package.json says ${name}`);
  check(read('web/LICENSE.txt') === text, 'licence: web/LICENSE.txt is not the same as LICENSE');
  for (const [file, said] of Object.entries({ 'package.json': license, LICENSE: text, ...readmes })) {
    check(!/\bMIT\b/.test(said.replace('[three.js](https://threejs.org) (MIT)', '')), `licence: ${file} says MIT of the app`);
  }
}

// 6. constants of the two geometries
{
  const NAMES = { BASE_HEIGHT: 'BASE_H' }; // the others have the same name in both files
  const NO_TWIN = { // web constant without an OpenSCAD name: why
    D2R: 'OpenSCAD angles are in degrees',
    HOLDER_MAX_CELLS: 'a slider maximum there, compared with the ranges',
    HOLDER_MAX_LEN: 'a slider maximum there, compared with the ranges',
    LATCH_TOP: 'literal, below', EXIT_HALF: 'literal, below', HOLDER_WIN_MIN: 'literal, below', HOLDER_RIM_MIN: 'literal, below',
  };
  const SCAD_ONLY = { HB: 'size of the cutting blocks, no dimension of a part' };
  const theirs = {};
  // NAME = number, sqrt(number) or NAME + number
  for (const [, name, expr] of scad.matchAll(/(?<=^|; *)([A-Z][A-Z0-9_]+) = ([^;]+);/gm)) {
    const m = expr.match(/^(?:([\d.]+)|sqrt\(([\d.]+)\)|([A-Z_]+) \+ ([\d.]+))$/);
    if (m && (!m[3] || m[3] in theirs)) theirs[name] = m[1] ? +m[1] : m[2] ? Math.sqrt(+m[2]) : theirs[m[3]] + +m[4];
  }
  const ours = Object.entries(WEB).filter(([, v]) => typeof v === 'number');
  const same = (a, b) => Math.abs(a - b) < 1e-9; // false when one is missing
  for (const [k, v] of ours) if (!(k in NO_TWIN)) check(same(v, theirs[NAMES[k] ?? k]), `constant ${k}: web ${v}, OpenSCAD ${theirs[NAMES[k] ?? k]}`);
  for (const k of ['pitch', 'edge_gap']) {
    const v = +scad.match(new RegExp(`^${k} = ([\\d.]+);`, 'm'))?.[1], w = DEFAULTS[k === 'pitch' ? 'pitch' : 'edgeGap'];
    check(same(v, w), `constant ${k}: web ${w}, OpenSCAD ${v}`);
  }
  const back = new Set(ours.map(([k]) => NAMES[k] ?? k));
  for (const k of Object.keys(theirs)) check(back.has(k) || k in SCAD_ONLY, `constant ${k}: only in OpenSCAD`);
  const exit = +read('web/geometry/params.js').match(/EXIT_HALF = ([\d.]+)/)?.[1];
  // copies written as plain numbers, or in web/ as a product with EXIT_HALF: every match in the file must hold the value
  const literal = (what, want, path, re) => {
    const got = [...read(path).matchAll(re)].map((m) => m[1].replace('EXIT_HALF', exit).split('*').reduce((a, b) => a * b, 1));
    check(got.length && got.every((v) => same(v, want)), `${what}: expected ${want} in ${path}, found ${got.join(', ') || 'nothing'}`);
  };
  const SCAD = 'openscad/underware_opengrid_channel.scad';
  literal('LATCH_TOP', WEB.LATCH_TOP, SCAD, /half_len(?: - 2| \+ 2), H \+ ([\d.]+)\]/g);
  literal('HOLDER_WIN_MIN', WEB.HOLDER_WIN_MIN, SCAD, /clampf\(holder_window_width, ([\d.]+),/g);
  literal('HOLDER_WIN_MIN', WEB.HOLDER_WIN_MIN, SCAD, /clampf\(holder_window_length, min\(([\d.]+),/g);
  literal('2 x HOLDER_RIM_MIN', 2 * WEB.HOLDER_RIM_MIN, SCAD, /clampf\(holder_window_width, [\d.]+, ho_Wi - ([\d.]+)\)/g);
  literal('half width of a side exit', exit, SCAD, /k \* S [+-] ([\d.]+)/g);
  literal('half width of a side exit', exit, SCAD, /\[yk [+-] ([\d.]+), BIG\]/g);
  literal('half width of a side exit', exit, 'web/geometry/channels.js', /\[yc [+-] ([^,]+), BIG\]/g);
  literal('half width of a side exit', exit, 'web/js/exits.js', /'ex-joint', on, yc - ([^,]+),/g);
  literal('width of a side exit', 2 * exit, 'web/js/exits.js', /'ex-joint', on, yc - [^,]+, ([^,]+),/g);
  literal('half width of a side exit', exit, 'web/js/joints.js', /y: j\.y - ([^,]+),/g);
  literal('width of a side exit', 2 * exit, 'web/js/joints.js', /y: j\.y - [^,]+, .*?height: ([^,]+),/g);
}

// 7. OpenSCAD Customizer: defaults, choices and ranges
{
  const NAMES = {
    curve_radius: 'radius', width_right: 'widthB', width_end: 'widthC', width_left: 'widthD',
    exits_left: 'exitsL', exits_right: 'exitsR', exits_joints: 'exitsJ', opens_left: 'opensL', opens_right: 'opensR', opens_cells: 'opensJ',
    holder_window_width: 'holderWindowW', holder_window_length: 'holderWindowL', slot_position: 'slotPos', slot_position_mm: 'slotPosMm',
  };
  const SWITCH = { // a checkbox there, a two-way choice here: [web key, value when off, value when on]
    use_free_length: ['lengthMode', 'units', 'mm'], holder_use_cell_width: ['holderWidthMode', 'mm', 'cells'], holder_use_free_depth: ['holderDepthMode', 'cells', 'mm'],
  };
  const SCAD_ONLY = { exits_preset: 'shortcut for the exit strings; the web app writes them out' };
  const WEB_ONLY = { winderCable: 'only for the capacity estimate', pitch: 'constant, above', edgeGap: 'constant, above' };
  // web limits that follow another parameter are read where they are widest
  const WIDE = { radius: 0, bridgeCross: 4, floorThickness: 1.2, hookCells: 6, hookInner: 60, holderWidth: 250, holderHeight: 120, holderClear: 3,
    holderDepthMode: 'mm', holderDepthMm: WEB.HOLDER_MAX_LEN, winderCells: 8, winderThick: 4, hookDepth: 3 };
  // (only the start arm can be 12 cells wide; the others are as wide when their own width is 0)
  const CASE = { armB: { shape: 'L' }, openHeight: { wallHeight: 80 }, narrowUnits: { widthUnits: 6 }, narrowPlace: { widthUnits: 6 }, shiftA: { widthUnits: 1, widthC: 6 },
    shiftB: { widthUnits: 12, widthB: 1 }, shiftC: { widthUnits: 12, widthC: 1 }, shiftD: { widthUnits: 12, widthD: 1 } };
  // Ranges that differ today: [slider, number field, clampParams, OpenSCAD slider, why].
  const LINK = 'a share link may go past the sliders';
  const WIDER = 'past 5 only with a start arm wider than 6 cells, from a share link';
  const FIXED = 'the web maximum follows another parameter, an OpenSCAD slider cannot';
  const KNOWN = {
    widthUnits: ['1..6', '1..6', '1..12', '1..6', LINK],
    lengthUnits: ['1..12', '1..12', '1..20', '1..12', LINK],
    lengthMm: ['10..336', '10..560', '10..560', '10..336', 'longer only when typed'],
    radius: ['0..4', '0..4', '0..6', '0..4', LINK],
    armA: ['0..8', '0..8', '0..12', '0..8', LINK],
    armB: ['0..8', '0..8', '0..12', '0..8', LINK],
    armC: ['0..8', '0..8', '0..12', '0..8', LINK],
    armD: ['0..8', '0..8', '0..12', '0..8', LINK],
    widthB: ['1..6', '1..6', '0..6', '0..6', '0 = as wide as the start arm; the plan shows the resulting width'],
    widthC: ['1..6', '1..6', '0..6', '0..6', 'as widthB'],
    widthD: ['1..6', '1..6', '0..6', '0..6', 'as widthB'],
    wallHeight: ['10..60', '8..80', '6.2..80', '10..60', 'lower and higher only when typed; the lowest is floor + 5'],
    wallHeightEnd: ['10..60', '8..80', '6.2..80', '10..60', 'as wallHeight'],
    openHeight: ['-', '-', '0..76.8', '0..10', 'the limit is the lower wall - floor - 2, a slider cannot follow it; compared by the "stub" cases'],
    holderWindowW: ['10..250', '10..250', '0..250', '0..250', '0 = automatic; the slider shows the resulting width'],
    holderWindowL: ['10..250', '10..250', '0..250', '0..256', FIXED],
    holderStopHeight: ['1..123', '1..123', '1..123', '1..120', FIXED],
    winderPocket: ['8..103', '8..103', '8..103', '8..100', FIXED],
    slotPosMm: ['12.15..71.85', '12.15..71.85', '12.15..71.85', '0..112', FIXED],
    shiftB: ['-', '-', '-11..11', '-5..5', WIDER],
    shiftC: ['-', '-', '-11..11', '-5..5', WIDER],
    shiftD: ['-', '-', '-11..11', '-5..5', WIDER],
  };
  const [, lenMax, wMax] = read('web/js/arms.js').match(/LEN_MAX = (\d+), W_MAX = (\d+)/) ?? [];
  const range = (lo, hi) => `${+(+lo).toFixed(2)}..${+(+hi).toFixed(2)}`;
  const covered = new Set(Object.keys(WEB_ONLY)), listed = new Set();
  let params = 0;
  for (const [, name, raw, note] of scad.split('/* [Hidden] */')[0].matchAll(/^(\w+) = ([^;]+);(?: *\/\/ *\[(.*)\])?/gm)) {
    params++;
    if (name in SCAD_ONLY) continue;
    const def = JSON.parse(raw);
    if (name in SWITCH) {
      const [key, off, on] = SWITCH[name]; covered.add(key);
      check((def ? on : off) === DEFAULTS[key], `default ${name}: OpenSCAD ${def}, web ${key} ${DEFAULTS[key]}`);
      continue;
    }
    const key = NAMES[name] ?? name.replace(/_(\w)/g, (_, c) => c.toUpperCase());
    covered.add(key);
    check(key in DEFAULTS, `OpenSCAD parameter ${name}: no web parameter ${key}`);
    check(def === DEFAULTS[key], `default ${name}: OpenSCAD ${JSON.stringify(def)}, web ${JSON.stringify(DEFAULTS[key])}`);
    const c = ALL_CONTROLS[key];
    if (typeof def === 'string' && note) {
      const theirs = note.split(/, */).map((o) => o.split(':')[0]);
      for (const v of theirs) check(clampParams({ ...DEFAULTS, [key]: v })[key] === v, `choice ${name}="${v}": the web app does not accept it`);
      const ours = key === 'shape' ? WEB.SHAPES : c?.options?.map(([v]) => v);
      if (ours) check([...ours].sort().join() === [...theirs].sort().join(), `choices ${name}: OpenSCAD ${theirs}, web ${ours}`);
    }
    if (typeof def !== 'number') continue;
    const shape = Object.keys(SHAPES).find((s) => SHAPES[s].groups.some((gr) => gr.controls.includes(c))) ?? 'X';
    const cfg = { ...DEFAULTS, ...WIDE, shape, ...CASE[key] }, q = clampParams(cfg);
    const limit = (v) => clampParams({ ...cfg, [key]: v })[key];
    let slider = '-', typed = '-';
    if (c?.max !== undefined) { slider = range(val(c.min, q), val(c.max, q)); typed = range(val(c.numMin ?? c.min, q), val(c.numMax ?? c.max, q)); }
    else if (key === 'armD') slider = typed = range(0, lenMax); // T / X plan (arms.js)
    else if (/^width[BCD]$/.test(key)) slider = typed = range(1, wMax);
    const got = [slider, typed, range(limit(-1e9), limit(1e9)), range(...(note ?? '').split(':').filter((_, i, a) => i === 0 || i === a.length - 1))];
    const agree = new Set(got.filter((x) => x !== '-')).size === 1;
    if (KNOWN[key]) listed.add(key);
    const want = KNOWN[key]?.slice(0, 4);
    check(want ? !agree && want.join() === got.join() : agree,
      `range ${name}: slider ${got[0]}, number field ${got[1]}, clampParams ${got[2]}, OpenSCAD ${got[3]}${want ? ` (listed as ${want.join(', ')})` : ''}`);
  }
  check(params > 0, 'no OpenSCAD parameter found');
  for (const k of Object.keys(DEFAULTS)) check(covered.has(k), `web parameter ${k}: not in the OpenSCAD file`);
  for (const k of Object.keys(KNOWN)) check(listed.has(k), `known range ${k}: no such parameter`);
}

// 8. the presets of the regression baseline are those of the app
{
  const app = Object.fromEntries(PRESETS.map((p) => [p.id, p.params]));
  const text = (o) => o && JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  for (const id of new Set([...Object.keys(app), ...Object.keys(TEST_PRESETS)])) {
    check(text(app[id]) === text(TEST_PRESETS[id]), `preset ${id}: app ${text(app[id])}, test/cases.mjs ${text(TEST_PRESETS[id])}`);
  }
}

// 9. web/vendor holds the locked releases (needs an install; the tests themselves run without one)
{
  const url = (path) => new URL(`../${path}`, import.meta.url);
  const pairs = [...JSON.parse(read('package.json')).scripts.vendor.matchAll(/\['(node_modules\/[^']+)','(web\/vendor\/[^']+)'\]/g)];
  const lock = JSON.parse(read('package-lock.json')).packages;
  // line ends aside: Git stores the text files with LF
  const bytes = (path) => { const b = readFileSync(url(path)); return path.endsWith('.js') ? Buffer.from(b.toString('utf8').replace(/\r\n/g, '\n')) : b; };
  const shipped = readdirSync(url('web/vendor/')).filter((f) => !f.startsWith('.')).map((f) => `web/vendor/${f}`);
  check(pairs.length, 'package.json: no file list in the vendor script');
  for (const f of shipped) check(pairs.some(([, , to]) => to === f), `${f}: not copied by npm run vendor`);
  for (const [, from, to] of pairs) {
    const pkg = from.split('/').slice(0, 2).join('/');
    if (!existsSync(url(`${pkg}/package.json`))) { console.log(`skipped: ${to} not compared, ${pkg} is not installed`); continue; }
    const have = JSON.parse(read(`${pkg}/package.json`)).version;
    check(have === lock[pkg]?.version, `${pkg}: installed ${have}, locked ${lock[pkg]?.version}`);
    check(existsSync(url(from)) && shipped.includes(to) && bytes(from).equals(bytes(to)), `${to} differs from ${from} (${have})`);
  }
}

// 10. one language: the page description, and the names read by a screen reader
const page = openPage();
{
  const meta = page.querySelector('meta[name="description"]');
  check(meta.getAttribute('data-i18n-content') === 'metaDesc', 'index.html: the page description does not follow the language (data-i18n-content="metaDesc")');
  check(it.metaDesc && meta.getAttribute('content') === it.metaDesc, 'index.html: the page description is not the Italian text, as the rest of the page is');

  const probe = page.createElement('meta');
  probe.setAttribute('data-i18n-content', 'appSub');
  page.body.append(probe);
  setLang('en', false);
  check((probe.content ?? probe.getAttribute('content')) === en.appSub, 'setLang does not write the content of an element with data-i18n-content');
  setLang('it', false);

  for (const k of ['language', 'metaDesc', 'viewMode', 'categories', 'listBtnN', 'resetName', 'less', 'more', 'quantity', 'dirDown', 'dirUp',
    'jointName', 'jointNameN', 'cellName', 'cellNameN', 'snapName', 'ready', 'snapBase', 'snapGrip', 'snapCompat']) {
    check(k in it && k in en, `no text "${k}" in both languages`);
  }
}

// 11. the style sheet
{
  // States and :root become attributes, so that test/dom.mjs can match them: a:hover -> a[is-hover]
  const rules = [];
  const parse = (css, media) => {
    for (const [, head, body] of css.matchAll(/([^{}]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
      const at = head.trim();
      if (at.startsWith('@media')) parse(body, at.slice(6));
      if (at.startsWith('@')) continue;
      const decls = body.split(';').filter((d) => d.trim()).map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]);
      for (const one of at.split(',')) {
        const [, sel, pseudo = ''] = one.trim().match(/^(.*?)(?:::([\w-]+))?$/s);
        const plain = (sel || '*').replace(/(?<!:):(?!not\()([\w-]+)/g, '[is-$1]');
        const count = (re) => (plain.match(re) ?? []).length;
        rules.push({ media, sel: plain, pseudo, decls, weight: count(/#/g) * 1e4 + count(/[.[]/g) * 100 + count(/(?<![\w\-.#[:="])[a-z]/g) });
      }
    }
  };
  parse(read('web/css/app.css').replace(/\/\*.*?\*\//gs, ''), '');
  const matches = (el, sel) => {
    const [a, b] = sel.split(/\s*\+\s*/);
    if (!b) return el.matches(a);
    const kin = el.parentElement?.children ?? [], before = kin[kin.indexOf(el) - 1];
    return !!before && el.matches(b) && before.matches(a);
  };
  /** The declarations that win on el; media: the one condition that holds, pseudo: such as after. */
  const style = (el, { media = '', pseudo = '' } = {}) => {
    const won = {};
    for (const r of rules) {
      if (r.pseudo !== pseudo || (r.media && !r.media.split(',').some((m) => m.trim() === `(${media})`)) || !matches(el, r.sel)) continue;
      for (const [prop, text] of r.decls) {
        const value = text.replace(/\s*!important$/, ''), weight = r.weight + (value === text ? 0 : 1e6);
        if (!(won[prop]?.weight > weight)) won[prop] = { value, weight };
      }
    }
    return Object.fromEntries(Object.entries(won).map(([k, v]) => [k, v.value]));
  };
  const root = page.documentElement;
  root.setAttribute('is-root', '');
  /** The element marked with x in a piece of page. */
  const piece = (markup) => { const div = page.createElement('div'); div.innerHTML = markup; page.body.append(div); return div.querySelector('[x]'); };

  // tokens of each theme
  const tokens = (theme, media) => {
    if (theme) root.setAttribute('data-theme', theme); else root.removeAttribute('data-theme');
    return Object.fromEntries(Object.entries(style(root, { media })).filter(([k]) => k.startsWith('--') || k === 'color-scheme'));
  };
  const DARK = 'prefers-color-scheme: dark', light = tokens(), dark = tokens('dark');
  const systemDark = tokens('', DARK), chosenLight = tokens('light', DARK);
  for (const k of new Set([...Object.keys(dark), ...Object.keys(systemDark)])) check(dark[k] === systemDark[k], `${k}: ${dark[k]} in the chosen dark theme, ${systemDark[k]} in that of the system`);
  for (const k of Object.keys(light)) check(chosenLight[k] === light[k], `${k}: ${chosenLight[k]} when light is chosen on a dark system, ${light[k]} otherwise`);

  // contrast (WCAG 2): [what, front, behind, least ratio]; a colour is a token, a hex value or
  // [colour, opacity, colour under it], mixed to whole channel values as on a screen
  const rgb = (c, theme) => {
    if (Array.isArray(c)) { const [top, a, under] = c, low = rgb(under, theme); return rgb(top, theme).map((v, i) => Math.round(v * a + low[i] * (1 - a))); }
    while (/^(var\()?--/.test(c)) c = theme[c.match(/--[\w-]+/)[0]] ?? '';
    const hex = c.match(/^#([\da-f]{6})$/i)?.[1];
    return [0, 2, 4].map((i) => (hex ? parseInt(hex.slice(i, i + 2), 16) : NaN)); // NaN: no such colour, every comparison fails
  };
  const luminance = (c) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b, theme) => { const [lo, hi] = [a, b].map((c) => luminance(rgb(c, theme))).sort((x, y) => x - y); return (hi + 0.05) / (lo + 0.05); };
  const opacity = +style(piece('<path class="ex-wall" x/>')).opacity, wall = (under) => ['--model', opacity, under];
  const toolbar = ['--panel', parseFloat(style(piece('<div class="vt" x></div>')).background.match(/[\d.]+(?=%)/)) / 100, '--model'];
  const plate = ['#7f7f7f', +style(piece('<div class="snaps"><rect class="sn-plate" x/></div>')).fill.match(/[\d.]+(?=\))/), '--panel'];
  const hub = ['--accent', +style(piece('<svg class="arms-plan"><rect class="jn" x/></svg>'))['fill-opacity'], '--panel'];
  const PAIRS = [
    ...['--panel', '--raised', '--sunken', '--accent-soft'].map((b) => ['text', '--accent', b, 4.5]),
    ['text', '--accent-ink', '--accent', 4.5], ['focus ring', '--accent', '--view', 3],
    ...['--panel', '--raised', '--sunken'].map((b) => ['text', '--muted', b, 4.5]), ['text of the view toolbar over the part', '--muted', toolbar, 4.5],
    ...['--panel', '--raised'].map((b) => ['text', '--faint', b, 4.5]), ['dot on the snap plate', '--faint', plate, 3],
    ['text', '--danger', '--panel', 4.5], ['text', '--dim', '--panel', 4.5], ['lines', '--dim', '--view', 3],
    ...['--panel', '--sunken'].flatMap((b) => [['exit', '--exit', b, 3], ['plan wall', wall(b), b, 3]]), ['part', '--model', '--view', 3],
    ...['--panel', '--raised', '#ffffff'].map((b) => ['control', '--control', b, 3]),
    ...['--ax-x', '--ax-y', '--ax-z'].map((b) => ['axis tag', '#ffffff', b, 4.5]),
    ...['--ax-x-text', '--ax-y-text'].map((f) => ['axis letter', f, '--panel', 4.5]), ['0 of the arms plan', '--ink', hub, 4.5],
  ];
  for (const [name, theme] of [['light', light], ['dark', dark]]) {
    for (const [what, front, behind, least] of PAIRS) {
      const r = ratio(front, behind, theme);
      check(r >= least, `contrast, ${name}: ${what}, ${[front, behind].map((c) => (Array.isArray(c) ? c.join(' ') : c)).join(' on ')}: ${r ? r.toFixed(2) : 'a colour is not set'}, needs ${least}`);
    }
  }
  check(html.match(/rel="icon"[^>]*fill='%23([\da-f]{6})'/i)?.[1].toLowerCase() === light['--accent'].slice(1).toLowerCase(), 'index.html: the icon does not have the light --accent');

  // what wins on an element: [what, piece of page, { property: value or pattern }, media and pseudo-element]
  const mark = { stroke: 'var(--ink)', 'stroke-width': '3px', 'stroke-dasharray': 'none', 'vector-effect': 'non-scaling-stroke' };
  const slot = (cls, state) => `<div class="snaps"><svg><g class="sn-slot${cls}" ${state}><rect class="sn-hit" x/></g></svg></div>`;
  const del = (state = '') => `<div class="cardwrap" ${state}><button class="card"></button><button class="del" x></button></div>`;
  const track = (state = '') => `<label class="switch"><input type="checkbox" ${state}/><span class="track" x></span></label>`;
  const arms = (cls) => `<svg class="arms-plan"><text class="${cls}" x>0</text></svg>`;
  const CONTROL = /^(?!.*--line-strong).*var\(--control\)/;
  const WINS = [
    ...['ex-joint', 'ex-joint ex-open', 'ex-joint ex-wcell'].flatMap((c) => [c, `${c} on`]).map((c) => [`focus on .${c.replaceAll(' ', '.')}`, `<g class="${c}" is-focus-visible><rect x/></g>`, mark]),
    ...['', ' on'].map((c) => [`focus on a snap place${c}`, slot(c, 'is-focus-visible'), { ...mark, fill: 'transparent' }]),
    ['pointer on a snap place', slot('', 'is-hover'), { fill: 'var(--accent-soft)' }],
    ['focus on a stepper button, inside the edge that cuts it off', '<div class="stepper"><button class="st" is-focus-visible x></button></div>', { 'outline-offset': '-2px' }],
    ['wrapper of a favourite', '<div class="cardwrap" x></div>', { position: 'relative', display: 'grid' }],
    ['delete button', del(), { position: 'absolute', opacity: '0' }],
    ['delete button, pointer on the card', del('is-hover'), { opacity: '1' }],
    ['delete button, focus in the card', del('is-focus-within'), { opacity: '1' }],
    ['delete button, no hover', del(), { opacity: '1' }, { media: 'hover: none' }],
    ['delete button, touch', del(), { opacity: '1' }, { media: 'any-pointer: coarse' }],
    ['slider track (WebKit)', '<input type="range" x/>', { background: CONTROL }, { pseudo: '-webkit-slider-runnable-track' }],
    ['slider track (Firefox)', '<input type="range" x/>', { background: CONTROL }, { pseudo: '-moz-range-track' }],
    ['switch, off', track(), { background: CONTROL }],
    ['thumb of a switch that is on', track('is-checked'), { background: 'var(--accent-ink)' }, { pseudo: 'after' }],
    ['number field', '<div class="numbox" x></div>', { border: CONTROL }],
    ['letter X of the arms plan', arms('axn axX'), { fill: 'var(--ax-x-text)' }],
    ['letter Y of the arms plan', arms('axn axY'), { fill: 'var(--ax-y-text)' }],
    ['0 of the arms plan', arms('org'), { fill: 'var(--ink)' }],
  ];
  // reduced motion: nothing that moves today may still move
  const calm = { media: 'prefers-reduced-motion: reduce' }, still = { animation: 'none', transition: 'none' };
  for (const [what, markup, pseudo] of [['waiting ring', '<span class="spin" x></span>'], ['dialog', '<dialog class="sheet" open x></dialog>'], ['button', '<button x></button>'],
    ['message', '<div id="toast" x></div>'], ['thumb of a switch', track(), 'after'], ['::before', '<i x></i>', 'before']]) WINS.push([`reduced motion, ${what}`, markup, still, { ...calm, pseudo }]);
  for (const [what, markup, want, where] of WINS) {
    const got = style(piece(markup), where);
    for (const [prop, v] of Object.entries(want)) check(v instanceof RegExp ? v.test(got[prop]) : got[prop] === v, `style, ${what}: ${prop} is ${got[prop] ?? 'not set'}, expected ${v instanceof RegExp ? 'var(--control)' : v}`);
  }
  // --control is for the outline of these controls only: button borders keep their look
  for (const r of rules) {
    if (r.decls.some(([, v]) => v.includes('var(--control)'))) check(/type=range|\.track|\.numbox/.test(r.sel), `style: --control used by ${r.sel}`);
  }
}

// 12. the list of the offline copy
const LIST = await import('./offline-list.mjs').catch((e) => { check(false, `copy list: ${e.message.split('\n')[0]}`); return null; });
if (LIST) {
  const { listOf, headOf, readCopy, checkList, writeList } = LIST;
  const HAND = '// ---- the rest is written by hand ----\n', OWN = "self.addEventListener('install', () => {});\n";
  const VERSION_JS = "// VERSION is written by hand\nexport const VERSION = '3.0.0';\n";
  // in the order of the list: by code unit, so `-` before `/` and `Z` before `m`. The binary file has a CR.
  const SMALL = {
    'index.html': '<title>x</title>\n', 'js-x.txt': 'x\n', 'js/Zed.js': 'export const Z = 1;\n', 'js/main.js': "import './Zed.js';\n", 'js/version.js': VERSION_JS,
    'vendor/engine.wasm': Buffer.from([0, 13, 10, 255]),
  };
  const BUILD = '3.0.0-4ccb3793'; // worked out by hand for these files, with sha256sum
  const project = fileURLToPath(new URL('..', import.meta.url)), dir = mkdtempSync(join(project, 'test', 'copy-'));
  let folders = 0;
  const same = (what, got, want) => check(isDeepStrictEqual(got, want), `copy list: ${what}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  /** One case; what it throws is its failure, and the others go on. */
  const tried = (what, run) => { try { run(); } catch (e) { check(false, `copy list: ${what}: ${e.message.split('\n')[0]}`); } };
  const put = (web, path, body) => { mkdirSync(dirname(join(web, path)), { recursive: true }); writeFileSync(join(web, path), body); };
  const text = (web, path) => readFileSync(join(web, path), 'utf8');
  const change = (path, from, to) => (web) => { if (!text(web, path).includes(from)) throw new Error(`${path} has no ${from}`); put(web, path, text(web, path).replace(from, () => to)); };
  const fill = (web) => { for (const [path, body] of Object.entries(SMALL)) put(web, path, body); };
  /** A small web folder; `listed`: the command has written its list. */
  const folder = (listed = true) => {
    const web = join(dir, String(++folders));
    fill(web);
    put(web, 'sw.js', `const COPY = { id: '3.0.0-00000000', files: { 'index.html': 'old' } };\n${HAND}${OWN}`);
    if (listed) writeList(web);
    return web;
  };
  const copy = (web) => { const { id, files } = readCopy(text(web, 'sw.js')); return { id, files: Object.entries(files) }; };
  const sums = (web, paths) => paths.map((path) => [path, createHash('sha256').update(readFileSync(join(web, path))).digest('base64')]);
  const written = (web) => [text(web, 'sw.js'), text(web, 'js/version.js')];

  try {
    tried('written', () => {
      const web = folder(false), before = written(web), list = listOf(web);
      same('BUILD and the problems of a folder with an old list', [list.id, list.problems, checkList(web).problems.length > 0], [BUILD, [], true]);
      same('looking writes nothing', written(web), before);
      same('files written by the command, then by a second one', [writeList(web).written.toSorted(), writeList(web).written], [['js/version.js', 'sw.js'], []]);
      same('js/version.js', [text(web, 'js/version.js'), list.version], Array(2).fill(`${VERSION_JS}export const BUILD = '${BUILD}';\n`));
      same('the list in sw.js', copy(web), { id: BUILD, files: sums(web, Object.keys(SMALL)) });
      same('sw.js: the list, and the rest as it was', text(web, 'sw.js'), headOf(listOf(web)) + OWN);
      same('the check afterwards', checkList(web), { problems: [], withdrawn: false });
    });

    const CHANGES = {
      'one byte in a script': [change('js/main.js', 'Zed', 'zed'), 'js/main.js'],
      'a comment of js/version.js': [change('js/version.js', 'by hand', 'by Hand'), 'js/version.js'],
      'one byte in the binary file': [(web) => put(web, 'vendor/engine.wasm', Buffer.from([0, 13, 10, 254])), 'vendor/engine.wasm'],
      'a file added': [(web) => put(web, 'js/new.js', '\n'), 'js/new.js'],
      'a file removed': [(web) => rmSync(join(web, 'js/Zed.js')), 'js/Zed.js'],
      'a file renamed': [(web) => renameSync(join(web, 'js/Zed.js'), join(web, 'js/Zod.js')), 'js/Zed.js', 'js/Zod.js'],
      'a sw.js in a folder below': [(web) => put(web, 'js/sw.js', '\n'), 'js/sw.js'],
    };
    for (const [what, [act, ...names]] of Object.entries(CHANGES)) tried(what, () => {
      const web = folder();
      act(web);
      const { problems } = checkList(web);
      same(`${what}: every file is named, and the command`, [names.filter((name) => !problems.some((t) => t.includes(name))), problems.filter((t) => !t.includes('npm run offline'))], [[], []]);
      writeList(web);
      const { id, files } = copy(web);
      same(`${what}: after the command`, [checkList(web).problems, writeList(web).written, id !== BUILD, files], [[], [], true, sums(web, files.map(([path]) => path))]);
      rmSync(join(web, 'js'), { recursive: true });
      fill(web);
      writeList(web);
      same(`${what}: taken back`, copy(web).id, BUILD);
    });
    tried('BUILD changed by hand', () => {
      const web = folder();
      change('js/version.js', BUILD, '3.0.0-00000000')(web);
      const told = checkList(web).problems.some((t) => t.includes('js/version.js') && t.includes('npm run offline'));
      writeList(web);
      same('BUILD changed by hand: told, and put right', [told, text(web, 'js/version.js').includes(`'${BUILD}'`), checkList(web).problems], [true, true, []]);
    });
    tried('the hand-written half of sw.js', () => {
      const web = folder();
      put(web, 'sw.js', `${text(web, 'sw.js')}// other rules\n`);
      same('another rule in sw.js keeps BUILD', [checkList(web).problems, writeList(web).written, copy(web).id], [[], [], BUILD]);
    });
    tried('files that are left out', () => {
      const web = folder();
      for (const path of ['Thumbs.db', 'js/Thumbs.db', '.DS_Store', 'js/desktop.ini']) put(web, path, 'a\r\n');
      same('files of the system are left out', checkList(web), { problems: [], withdrawn: false });
    });

    /** Refused: named by the list and the check, and the command writes nothing. */
    const refused = (what, act, names, silent = []) => tried(what, () => {
      const web = folder();
      if (act(web) === false) return;
      const before = written(web), { problems, id, files, version } = listOf(web), all = problems.join('\n'), told = checkList(web).problems.join('\n');
      const result = writeList(web);
      same(`${what}: refused by name, with nothing written`,
        [names.filter((name) => !all.includes(name) || !told.includes(name)), silent.filter((name) => all.includes(name)), [id, files, version], result.problems.length > 0, isDeepStrictEqual(written(web), before)],
        [[], [], [null, null, null], true, true]);
    });
    for (const name of ['_x.js', '.x', 'a#b.js', 'a b.js', 'a%b.js', 'à.js']) refused(`the name ${name}`, (web) => put(web, `js/${name}`, '\n'), [`js/${name}`]);
    refused('a folder that begins with _', (web) => put(web, '_old/x.js', '\n'), ['_old']);
    refused('CR in two texts', (web) => { put(web, 'js/main.js', 'a\r\nb\n'); put(web, 'index.html', 'a\r\n'); }, ['js/main.js', 'index.html'], ['engine.wasm', 'Zed.js']);
    refused('two lines with BUILD', (web) => put(web, 'js/version.js', `${text(web, 'js/version.js')}export const BUILD = '3.0.0-00000000';\n`), ['js/version.js']);
    refused('no VERSION', (web) => put(web, 'js/version.js', '// nothing\n'), ['js/version.js']);
    refused('a link', (web) => {
      put(dir, 'outside/x.js', '\n');
      try { symlinkSync(join(dir, 'outside'), join(web, 'js', 'linked'), 'junction'); } catch (e) { console.log(`SKIP copy list, a link: ${e.message}`); return false; }
      return true;
    }, ['js/linked']);

    tried('a list in a comment', () => {
      const web = folder(), right = text(web, 'sw.js'), id = (sw) => readCopy(sw).id;
      const old = "// const COPY = { id: 'old', files: {} };\n", now = `/* ${headOf(listOf(web)).replace(HAND, '').replaceAll('*/', '')} */\n`;
      same('an old list in a comment, before and after the line', [id(old + right), id(right + old)], [BUILD, BUILD]);
      put(web, 'sw.js', right + old);
      same('an old list in a comment does not count', checkList(web).problems, []);
      put(web, 'sw.js', `${now}const COPY = { id: 'old', files: {} };\n${HAND}${OWN}${now}`);
      same('the right list in a comment does not count either', checkList(web).problems.length > 0, true);
      const throws = (sw) => { try { readCopy(sw); return false; } catch { return true; } };
      same('sw.js without the line, and without COPY', [throws(right.replace(HAND, '')), throws(HAND + OWN)], [true, true]);
    });

    tried('withdrawn', () => {
      const web = folder(), version = text(web, 'js/version.js');
      writeList(web, { withdraw: true });
      same('withdrawn: an empty list, and nothing to say against it', [copy(web), checkList(web), text(web, 'js/version.js') === version, text(web, 'sw.js').endsWith(HAND + OWN)],
        [{ id: 'none', files: [] }, { problems: [], withdrawn: true }, true, true]);
      writeList(web);
      same('the command without the flag gives the list back', [copy(web), checkList(web).withdrawn], [{ id: BUILD, files: sums(web, Object.keys(SMALL)) }, false]);
    });

    tried('as a command', () => {
      const web = folder(false), run = (...args) => { const r = spawnSync(process.execPath, [join(project, 'test', 'offline-list.mjs'), web, ...args], { encoding: 'utf8', windowsHide: true }); return [r.status, (r.stdout + r.stderr).trim().split('\n').length]; };
      same('as a command: [exit code, lines printed], list', [run(), copy(web).id, run('--withdraw'), copy(web).id], [[0, 1], BUILD, [0, 1], 'none']);
      put(web, 'a b.js', '\n');
      same('as a command, with a name that is refused: exit code', run()[0], 1);
    });
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } // removes links, not their targets

  // the list of the app itself
  tried('web/', () => {
    const { problems, withdrawn } = checkList(fileURLToPath(new URL('../web', import.meta.url)));
    for (const problem of problems) check(false, `copy list: ${problem}`);
    if (withdrawn) console.log('note: the offline copy is withdrawn, web/sw.js has an empty list');
  });
}

// 13. `first steps`: a word that a text gives as the name of a button is the present text of that button. In First steps it
// stands between stars, in the two sentences outside of it between “ and ”. The table is written by hand: the keys of the
// buttons, in the order in which each text names them.
function firstSteps() {
  const STARRED = {
    fsPlan1: ['sideProject', 'pjNew', 'pjCreate'], fsPlan2: ['pjDraw', 'pjProblems'], fsPlan3: ['pjSend', 'pjToList'], fsPlan4: ['plChange', 'plAll'],
    fsPart1: ['sidePart'], fsPart3: ['dl3mf'], fsNeed2: ['pjParts'], fsInPart: ['sidePart'], fsInPlan: ['sideProject'],
    fsDraw: ['pjDraw', 'pjSelect'], fsIn3d: ['pj3d'], fsDragDo: ['pjDraw', 'pjSelect'], fsKept2: ['sideProject', 'pjSave'],
  };
  const QUOTED = { nvSaved: ['pjOpen'], listEmpty: ['pjSend', 'listAdd'] };
  /** What is wrong with the names in the texts of one language. */
  const wrongNames = (texts) => {
    const found = [], between = (key, sign) => [...(texts[key] ?? '').matchAll(sign)].map(([, name]) => name);
    for (const [table, sign] of [[STARRED, /\*([^*]*)\*/g], [QUOTED, /“([^”]*)”/g]]) {
      for (const [key, buttons] of Object.entries(table)) {
        const names = between(key, sign), wanted = buttons.map((button) => texts[button] ?? `no text ${button}`);
        if (!isDeepStrictEqual(names, wanted)) found.push(`${key} names ${JSON.stringify(names)}, and the buttons say ${JSON.stringify(wanted)}`);
      }
    }
    for (const [key, text] of Object.entries(texts)) {
      if (text.replaceAll('*', '').length !== text.length - 2 * (STARRED[key]?.length ?? 0)) found.push(`${key} has another number of stars than the table`);
      if (/^(fs|nv|net)[A-Z]/.test(key) && !Object.hasOwn(QUOTED, key) && /[“”]/.test(text)) found.push(`${key} has a name in quotes and is not in the table`);
    }
    // plAll is what the button says while the plates are worked out
    for (const key of ['listDownload', 'plAllZip']) if (!texts[key].startsWith(texts.plAll)) found.push(`${key} does not begin like plAll, "${texts.plAll}"`);
    return found;
  };
  for (const [lang, texts] of Object.entries(STRINGS)) for (const problem of wrongNames(texts)) check(false, `first steps: ${lang}: ${problem}`);
}
firstSteps();

const unused = Object.keys(it).filter((k) => !used.has(k));
console.log(`schema: ${Object.keys(ALL_CONTROLS).length} controls, ${Object.keys(SHAPES).length} shapes, ${PRESETS.length} presets, ${Object.keys(it).length} texts`);
if (unused.length) console.log(`note: ${unused.length} texts not referenced directly: ${unused.join(', ')}`);
console.log(fail ? `${fail} problems` : 'schema OK');
process.exit(fail ? 1 : 0);
