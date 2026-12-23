// The regression baseline of test/cases.mjs: `node test/baseline.mjs --write` records it, test/verify.mjs checks it.
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Module from '../web/vendor/manifold.js';
import { buildPart } from '../web/geometry.js';
import { PRESETS, SCAD_CASES } from './cases.mjs';

const file = new URL('./baseline.json', import.meta.url);
export function allCases() {
  return [
    ...Object.entries(PRESETS).map(([k, p]) => [`preset ${k}`, p]),
    ...SCAD_CASES.map(([n, , p]) => [`case ${n}`, p]),
  ];
}
export function measure(wasm, p) {
  const r = buildPart(wasm, p);
  return { volume: +r.volume.toFixed(3), size: r.size.map((v) => +v.toFixed(3)), genus: r.genus, status: r.status };
}
// only as the entry script: verify.mjs imports this file, and its own arguments must never rewrite what it checks
const real = realpathSync.native;
if (process.argv.includes('--write') && process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  const wasm = await Module(); wasm.setup();
  const out = {};
  for (const [n, p] of allCases()) out[n] = measure(wasm, p);
  writeFileSync(file, '{\n' + Object.entries(out).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
  console.log(`baseline: ${Object.keys(out).length} cases written`);
}
export const loadBaseline = () => JSON.parse(readFileSync(file, 'utf8'));
