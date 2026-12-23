// OpenSCAD parity: renders openscad/underware_opengrid_channel.scad with each case of SCAD_CASES and
// compares volume, bounding box and centre of mass with the web app geometry. An OpenSCAD warning fails the case.
//   npm run test:scad            all cases
//   npm run test:scad -- hook    only the cases whose name matches the pattern
// Uses the manifold backend of OpenSCAD (same results as the default CGAL one, much faster).
import { createOpenSCAD } from 'openscad-wasm-prebuilt';
import { readFileSync } from 'node:fs';
import { buildPart, transformMesh } from '../web/geometry.js';
import { SCAD_CASES } from './cases.mjs';

const src = readFileSync(new URL('../openscad/underware_opengrid_channel.scad', import.meta.url), 'utf8');
const Module = (await import('../web/vendor/manifold.js')).default;
const wasm = await Module();
wasm.setup();
const only = process.argv[2] ? new RegExp(process.argv[2], 'i') : null;

// Allowed differences. A part mirrored left to right keeps its volume and often its box (side exits do not
// change the box), so the centre of mass is compared too: that one moves.
// (arcs are cut into segments differently: up to 0.007 mm on the centre, 0.004 mm on the box of an S with offset 6)
const VOL_PCT = 0.2, BOX_MM = 0.01, CENTRE_MM = 0.01;

const stlPoints = (stl) => [...stl.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].map((m) => [+m[1], +m[2], +m[3]]);
/** The web mesh in the frame OpenSCAD exports. Both sides share origin and axes, except that the .scad file
 *  already turns a ramp to lay its floor on the bed; the web app returns that turn as printTransform. */
function webPoints(js) {
  const { vertProperties: vp, triVerts, numProp: np } = transformMesh(js.mesh, js.printTransform);
  return Array.from(triVerts, (i) => [vp[i * np], vp[i * np + 1], vp[i * np + 2]]);
}
/** volume, box (min x, y, z, max x, y, z) and centre of mass of a closed mesh, three points per triangle */
function measure(v) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity], c = [0, 0, 0];
  let s = 0;
  for (const p of v) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
  for (let i = 0; i < v.length; i += 3) {
    const [a, b, d] = [v[i], v[i + 1], v[i + 2]];
    const t = (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    s += t;
    for (let k = 0; k < 3; k++) c[k] += t * (a[k] + b[k] + d[k]) / 4;
  }
  return { vol: s, box: [...mn, ...mx], centre: c.map((x) => x / s), size: mn.map((x, k) => +(mx[k] - x).toFixed(2)) };
}
const near = (a, b, tol) => a.every((x, i) => Math.abs(x - b[i]) <= tol); // false for NaN and Infinity too
const mm = (a) => `[${a.map((x) => x.toFixed(3)).join(', ')}]`;

let fail = 0, run = 0;
for (const [name, defs, params] of SCAD_CASES) {
  if (only && !only.test(name)) continue;
  run++;
  const js = buildPart(wasm, params);
  const web = measure(webPoints(js));
  const errs = [];
  const inst = (await createOpenSCAD({ print: () => {}, printErr: (t) => errs.push(t) })).getInstance();
  inst.FS.writeFile('/in.scad', src);
  const args = ['/in.scad', '-o', '/out.stl', '--export-format=asciistl', '--backend=manifold'];
  for (const d of defs) args.push('-D', d);
  let code = null;
  try { code = inst.callMain(args); } catch (e) { errs.push(`ERROR: ${e}`); }
  let out = '';
  try { out = inst.FS.readFile('/out.stl', { encoding: 'utf8' }); } catch { /* no output */ }
  const r = measure(stlPoints(out));
  const dv = ((r.vol - js.volume) / js.volume) * 100;
  const why = errs.filter((e) => /WARNING:|ERROR:|DEPRECATED:/.test(e));
  if (code !== 0) why.push(`OpenSCAD exit code ${code}`);
  if (!out) why.push('no output');
  else {
    if (!(Math.abs(dv) < VOL_PCT)) why.push('volume differs');
    if (!near(r.box, web.box, BOX_MM)) why.push(`box differs: scad ${mm(r.box)}  js ${mm(web.box)}`);
    if (!near(r.centre, web.centre, CENTRE_MM)) why.push(`centre of mass differs: scad ${mm(r.centre)}  js ${mm(web.centre)}`);
  }
  const ok = !why.length;
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name.padEnd(12)} scad ${r.vol.toFixed(1)}  js ${js.volume.toFixed(1)}  (${dv.toFixed(3)}%)  size ${r.size.join(' x ')}`);
  if (!ok) console.log('    ' + why.join('\n    '));
}
if (!run) { console.log(`FAIL no case matches ${only ?? 'an empty list'}`); process.exit(1); }
console.log(fail ? `\n${fail} of ${run} cases differ` : `\nall ${run} cases match`);
process.exit(fail ? 1 : 0);
