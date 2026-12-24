// The list of the offline copy. web/sw.js begins with it: every file of web/ with its SHA-256, and BUILD, the name of
// this state of the files, which stands in web/js/version.js too. Run it after each change in web/:
//   npm run offline                 write both; a second run finds nothing to write
//   npm run offline -- --withdraw   write a web/sw.js that deletes the copies in the browsers, and itself
// `npm test` compares the list with the folder by the same functions.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const SW = 'sw.js', VERSION = 'js/version.js', RUN = 'npm run offline';
const HAND = '// ---- the rest is written by hand ----';
const LEFT_OUT = ['.DS_Store', 'Thumbs.db', 'desktop.ini'];
const NAME = /^[A-Za-z0-9-][A-Za-z0-9._-]*$/; // no . or _ in front, and nothing that means something in an address
const BINARY = /\.(wasm|3mf|stl|step|png)$/; // as in .gitattributes
const BUILD_LINE = /^export const BUILD = '[^']*';\n?/gm;
const WITHDRAWN = { id: 'none', files: {} };
const TO_LF = String.raw`node -e "const f=require('fs');for(const p of process.argv.slice(1))f.writeFileSync(p,f.readFileSync(p,'latin1').replaceAll('\r\n','\n'),'latin1')"`;

const sha = (data, form) => createHash('sha256').update(data).digest(form);
const read = (folder, path) => readFileSync(join(folder, path), 'utf8');
/** A name as it is printed: signs that would act on a terminal are written out. */
const shown = (name) => JSON.stringify(name).replace(/[\p{C}\u2028\u2029]/gu, (sign) => `\\u{${sign.codePointAt(0).toString(16)}}`);
/** What is said of files with CR LF, with the line that repairs them. */
const crProblem = (folder, paths) => `${paths.join(', ')}: lines end with CR LF, and the repository has LF. Repair it, then ${RUN}:\n  ${TO_LF} ${paths.map((path) => `"${join(folder, path).replaceAll('\\', '/')}"`).join(' ')}`;

/** The paths of all files, with /; what cannot be in the list goes to `problems`. */
function pathsIn(folder, problems, below = '') {
  return readdirSync(join(folder, below), { withFileTypes: true }).flatMap((entry) => {
    const path = below + entry.name;
    const isLeftOut = path === SW || LEFT_OUT.includes(entry.name);
    if (isLeftOut && entry.isFile()) return [];
    if (!NAME.test(entry.name)) problems.push(`${shown(path)}: a name has only A-Z, a-z, 0-9, ., _ and -, with no . or _ in front. Rename it, then ${RUN}`);
    else if (isLeftOut) problems.push(`${shown(path)}: only a file can have this name. Rename or delete it, then ${RUN}`);
    else if (entry.isDirectory()) return pathsIn(folder, problems, `${path}/`);
    else if (entry.isFile()) return [path];
    else problems.push(`${shown(path)}: a link, not a file. Put the file itself there, then ${RUN}`);
    return [];
  });
}

/** What the list has to be: BUILD, path -> sum, and the text of js/version.js; all null with a problem. */
export function listOf(folder) {
  const problems = [], paths = pathsIn(folder, problems).sort();
  const data = new Map(paths.map((path) => [path, readFileSync(join(folder, path))]));
  const withCR = paths.filter((path) => !BINARY.test(path) && data.get(path).includes('\r'));
  if (withCR.length) problems.push(crProblem(folder, withCR));

  const text = data.get(VERSION)?.toString() ?? '', versions = [...text.matchAll(/^export const VERSION = '([\w.-]+)';$/gm)];
  if (versions.length !== 1) problems.push(`${VERSION}: needs one line export const VERSION = '…'; then ${RUN}`);
  if ((text.match(/\bconst BUILD\b/g) ?? []).length !== (text.match(BUILD_LINE) ?? []).length || text.match(BUILD_LINE)?.length > 1) {
    problems.push(`${VERSION}: has more than the one line export const BUILD = '…'; delete them, then ${RUN}`);
  }
  if (problems.length) return { problems, id: null, files: null, version: null };

  // BUILD cannot count itself: the sums first without its line, then the line, then the sum of the finished file
  const sums = new Map(paths.map((path) => [path, sha(data.get(path), 'base64')]));
  const bare = text.replace(BUILD_LINE, '').replace(/\n?$/, '\n');
  sums.set(VERSION, sha(bare, 'base64'));
  const id = `${versions[0][1]}-${sha([...sums].map(([path, sum]) => `${path} ${sum}\n`).join(''), 'hex').slice(0, 8)}`;
  const line = `export const BUILD = '${id}';\n`, version = text.match(BUILD_LINE) ? text.replace(BUILD_LINE, line) : bare + line;
  sums.set(VERSION, sha(version, 'base64'));
  return { problems, id, files: Object.fromEntries(sums), version };
}

/** The first half of sw.js, up to and with the line that parts it from the rest. */
export function headOf({ id, files }) {
  const lines = Object.entries(files).map(([path, sum]) => `  '${path}': '${sum}',\n`).join('');
  return `// The offline copy of the hosted page: a service worker, which stays in the browser of everyone who opened the page.
// Once published this file is never moved or deleted: browsers look here for the next version, and without it they keep
// the old one for good. To end the copies, publish what \`${RUN} -- --withdraw\` writes, and leave it there for months.
// This half is written by \`${RUN}\`: all files with their SHA-256.
const COPY = { id: '${id}', files: {${lines && `\n${lines}`}} };
${HAND}
`;
}

/** The two halves of a sw.js. */
function halves(text) {
  const parts = text.split(`\n${HAND}\n`);
  if (parts.length !== 2) throw new Error(`needs the line "${HAND}" once`);
  return parts;
}
/** The list in the text of a sw.js: its first half is run, so a list in a comment does not count. */
export function readCopy(text) {
  const { id, files } = vm.runInNewContext(`${halves(text)[0]}\nCOPY`);
  return { id, files: { ...files } };
}

/** The text of sw.js and what `use` makes of it, or what is wrong with the file. */
function readSw(folder, use) {
  try {
    const text = read(folder, SW);
    return text.includes('\r') ? { problem: crProblem(folder, [SW]) } : { text, made: use(text) };
  } catch (e) { return { problem: `${SW}: ${e.message}. Repair it, then ${RUN}` }; }
}

/** What `npm run offline` would change; nothing when the copies are withdrawn on purpose. */
export function checkList(folder) {
  const { text: sw, made: copy, problem } = readSw(folder, readCopy);
  if (problem) return { problems: [problem], withdrawn: false };
  const isHead = (list) => sw.startsWith(headOf(list));
  if (isHead(WITHDRAWN)) return { problems: [], withdrawn: true };

  const list = listOf(folder), { problems } = list;
  if (problems.length) return { problems, withdrawn: false };
  for (const path of new Set([...Object.keys(list.files), ...Object.keys(copy.files)])) {
    if (!(path in list.files)) problems.push(`${shown(path)}: is in the list and not in the folder: ${RUN}`);
    else if (!(path in copy.files)) problems.push(`${path}: is not in the list: ${RUN}`);
    else if (copy.files[path] !== list.files[path]) problems.push(`${path}: changed since the list was written: ${RUN}`);
  }
  if (!problems.length && (!isHead(list) || read(folder, VERSION) !== list.version)) problems.push(`${SW}, ${VERSION}: not as the command writes them: ${RUN}`);
  return { problems, withdrawn: false };
}

/** Write the list, or with `withdraw` an empty one; only files whose text changes. */
export function writeList(folder, { withdraw = false } = {}) {
  const list = withdraw ? { problems: [], ...WITHDRAWN } : listOf(folder), { problems, id } = list, written = [];
  const { made: [, rest] = [], problem } = readSw(folder, halves);
  if (problem) problems.push(problem);
  if (problems.length) return { problems, id: null, written };
  const write = (path, text) => { if (read(folder, path) !== text) { writeFileSync(join(folder, path), text); written.push(path); } };
  if (!withdraw) write(VERSION, list.version);
  write(SW, headOf(list) + rest);
  return { problems, id, written };
}

if (process.argv[1]?.endsWith('offline-list.mjs')) {
  const args = process.argv.slice(2), withdraw = args.includes('--withdraw');
  const [folder = fileURLToPath(new URL('../web', import.meta.url))] = args.filter((arg) => arg !== '--withdraw');
  // npm keeps an option for itself when the -- in front of it is missing, and only leaves this trace
  const unknown = args.find((arg) => arg.startsWith('-') && arg !== '--withdraw') ?? (process.env.npm_config_withdraw === undefined ? undefined : '--withdraw without -- in front of it');
  const { problems, id, written } = unknown === undefined ? writeList(folder, { withdraw })
    : { problems: [`not understood: ${unknown}. To write the list: ${RUN}; to withdraw the copies: ${RUN} -- --withdraw`] };
  console.log(problems.length ? `offline copy: nothing written\n${problems.join('\n')}` : `offline copy ${withdraw ? 'withdrawn' : id}: ${written.length ? `wrote ${written.join(', ')}` : 'nothing to write'}`);
  process.exitCode = problems.length ? 1 : 0;
}
