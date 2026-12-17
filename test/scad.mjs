// OpenSCAD parity: renders openscad/underware_opengrid_channel.scad with each case of SCAD_CASES and
// compares volume and bed height with the web app geometry. Slow (about a minute per heavy part).
//   npm run test:scad            all cases
//   npm run test:scad -- hook    only the cases whose name matches the pattern
// Uses the manifold backend of OpenSCAD (same results as the default CGAL one, much faster).
import { createOpenSCAD } from 'openscad-wasm-prebuilt';
import { readFileSync } from 'node:fs';
import { buildPart } from '../web/geometry.js';
import { SCAD_CASES } from './cases.mjs';

const src = readFileSync(new URL('../openscad/underware_opengrid_channel.scad', import.meta.url), 'utf8');
const Module = (await import('../web/vendor/manifold.js')).default;
const wasm = await Module();
wasm.setup();
const only = process.argv[2] ? new RegExp(process.argv[2], 'i') : null;

/** volume and bounding box of an ASCII STL */
function measure(stl) {
  const v = [...stl.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].map((m) => [+m[1], +m[2], +m[3]]);
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  let s = 0;
  for (const p of v) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
  for (let i = 0; i < v.length; i += 3) {
    const [a, b, c] = [v[i], v[i + 1], v[i + 2]];
    s += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return { vol: s, minZ: mn[2], size: mn.map((x, k) => +(mx[k] - x).toFixed(2)) };
}

let fail = 0, run = 0;
for (const [name, defs, params] of SCAD_CASES) {
  if (only && !only.test(name)) continue;
  run++;
  const js = buildPart(wasm, params);
  const jsMinZ = js.printTransform ? 0 : js.bbox.min[2];
  const errs = [];
  const inst = (await createOpenSCAD({ print: () => {}, printErr: (t) => errs.push(t) })).getInstance();
  inst.FS.writeFile('/in.scad', src);
  const args = ['/in.scad', '-o', '/out.stl', '--export-format=asciistl', '--backend=manifold'];
  for (const d of defs) args.push('-D', d);
  try { inst.callMain(args); } catch (e) { errs.push(String(e)); }
  let out = '';
  try { out = inst.FS.readFile('/out.stl', { encoding: 'utf8' }); } catch { /* no output */ }
  const r = measure(out);
  const dv = ((r.vol - js.volume) / js.volume) * 100;
  const ok = out && Math.abs(dv) < 0.2 && Math.abs(r.minZ - jsMinZ) < 1e-3;
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name.padEnd(12)} scad ${r.vol.toFixed(1)}  js ${js.volume.toFixed(1)}  (${dv.toFixed(3)}%)  size ${r.size.join(' x ')}`);
  const warn = errs.filter((e) => /WARNING:|ERROR:/.test(e));
  if (warn.length) console.log('    ' + warn.join('\n    '));
}
console.log(fail ? `\n${fail} of ${run} cases differ` : `\nall ${run} cases match`);
process.exit(fail ? 1 : 0);
