// Schema checks of the web app: parts registry, presets and translations stay consistent.
//   - every text key used (labels, units, hints, options, groups, shapes, presets, HTML, t('…') calls)
//     exists in both languages, and both languages have the same keys;
//   - every control maps to a parameter with a default, its limits are ordered for every preset,
//     and the defaults and presets are inside the limits (clampParams leaves them as they are).
import { readFileSync, readdirSync } from 'node:fs';
import { STRINGS } from '../web/js/i18n.js';
import { SHAPES, CATEGORIES, PRESETS, ALL_CONTROLS } from '../web/js/parts.js';
import { DEFAULTS, clampParams } from '../web/geometry.js';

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
const val = (x, q) => (typeof x === 'function' ? x(q) : x);

// configurations to evaluate functions of the registry with: defaults of each shape + every preset
const configs = [
  ...Object.keys(SHAPES).map((shape) => clampParams({ ...DEFAULTS, shape })),
  ...Object.keys(SHAPES).map((shape) => clampParams({ ...DEFAULTS, shape, heightMode: 'mult', lengthMode: 'mm', holderDepthMode: 'mm', holderStop: 'both' })),
  ...PRESETS.map((p) => clampParams({ ...DEFAULTS, ...p.params })),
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
    if (c.fmt) { const r = c.fmt(q, q[key]); if (typeof r === 'string' && r.startsWith('t:')) use(r.slice(2), `${key}.fmt`); }
  }
  if (c.unit) use(c.unit, `${key}.unit`);
  if (c.hint) use(c.hint, `${key}.hint`);
  for (const [, label] of c.options ?? []) if (label !== 'mm') use(label, `${key} option`);
  if (c.type === 'exits' || c.type === 'arms') continue; // composite editors: no value of their own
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
for (const m of html.matchAll(/data-i18n(?:-title|-aria|-placeholder)?="([^"]+)"/g)) use(m[1], 'index.html');
const dir = new URL('../web/js/', import.meta.url);
for (const f of readdirSync(dir)) {
  if (!f.endsWith('.js') || f === 'i18n.js') continue;
  const src = readFileSync(new URL(f, dir), 'utf8');
  for (const m of src.matchAll(/\bt\('([A-Za-z0-9]+)'/g)) use(m[1], f);
  // keys passed around as plain strings (stats rows, lookup tables, data-k attributes)
  for (const m of src.matchAll(/['"]([A-Za-z][A-Za-z0-9]+)['"]/g)) if (m[1] in it) used.add(m[1]);
}

// 5. one version everywhere
{
  const { VERSION } = await import('../web/js/version.js');
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  const scad = readFileSync(new URL('../openscad/underware_opengrid_channel.scad', import.meta.url), 'utf8').match(/version (\d+\.\d+\.\d+)/)?.[1];
  check(VERSION === pkg && scad === pkg, `version: package ${pkg}, web ${VERSION}, OpenSCAD ${scad}`);
}

const unused = Object.keys(it).filter((k) => !used.has(k));
console.log(`schema: ${Object.keys(ALL_CONTROLS).length} controls, ${Object.keys(SHAPES).length} shapes, ${PRESETS.length} presets, ${Object.keys(it).length} texts`);
if (unused.length) console.log(`note: ${unused.length} texts not referenced directly: ${unused.join(', ')}`);
console.log(fail ? `${fail} problems` : 'schema OK');
process.exit(fail ? 1 : 0);
