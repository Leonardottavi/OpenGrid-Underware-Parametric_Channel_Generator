// The project shown, its undo steps and the copy kept in the browser. Nothing else writes these.
// Another tab can change the kept copy at any time, and two projects cannot be merged. So the stored text is
// compared with the one last read or written before each write; a difference writes nothing and asks (`other`).
import { readProject, sameProject, tryChange, writeProject } from './project.js';

const TEXT = 'uw-project', MARK = 'uw-project-saved'; // the mark: the stored text is in a file, or new and untouched
const JOIN_MS = 700, MAX_STEPS = 200;
const REFUSED = { ok: false }, WAITING = { ok: false, waiting: true };

/** null = nothing stored, undefined = the browser does not let us look. */
function stored(key) {
  try { return localStorage.getItem(key); } catch { return undefined; }
}
/** `<name>.underware.json` without the characters Windows forbids. */
function fileName(name) {
  const usable = name.replace(/[<>:"/\\|?*\p{Cc}]/gu, '');
  return `${/[^\s.]/.test(usable) ? usable : 'project'}.underware.json`;
}

/** `derive(project)` gives the layout. `prune(project, before)` gives { project, dropped }: the project without the
 *  edits whose part is gone, and which of those parts were there before. */
export function createStore({ derive, prune }) {
  const listeners = new Set();
  let project = null, layout = null, layoutOf = null;
  let savedToFile = false, kept = true, other = null, blocked = null;
  let known = null;                 // the stored text as last read or written here
  let past = [], future = [];       // whole projects
  let visit = null, outside = null; // outside: the project and the steps from before the visit
  let lastKey, lastTime = 0;

  // ---------------- the kept copy ----------------
  function startAfresh() {
    past = []; future = [];
    visit = null; outside = null;
    lastKey = undefined;
  }
  /** Show what is stored, as at the start of the page. A text that is not whole blocks until the person has chosen. */
  function load(text) {
    const read = text === null ? null : readProject(text);
    known = text;
    project = read?.clean ? read.project : null;
    blocked = read && !read.clean ? question(text, read) : null;
    savedToFile = project !== null && stored(MARK) === '1';
    kept = true;
    startAfresh();
  }
  const question = (text, { error, project: usable = null, damage = null, clean }) => (
    { why: error ?? (clean ? 'changed' : 'damaged'), text, project: usable, damage });

  /** Has another tab changed the stored text? With a project shown here that is a question; without one its text is
   *  taken. True when the caller may not go on. */
  function interrupted() {
    const now = stored(TEXT);
    if (now === undefined) return other !== null;
    if (!project) {
      if (now === known) return false;
      load(now);
      return now !== null;
    }
    if (now === known) other = null; // the other tab went back to the text of this one
    else if (now === null) { known = null; other = null; kept = false; } // cleared: writing loses nothing
    else if (now === writeProject(project)) { known = now; other = null; kept = true; }
    else if (other?.text !== now) other = question(now, readProject(now));
    return other !== null;
  }
  /** Write the project. The mark goes first and comes back last, so a failure in between asks once too often.
   *  A stored text that cannot be read is not written over: it can be the unseen work of another tab. */
  function keep() {
    if (stored(TEXT) === undefined) { kept = false; return; }
    try {
      const text = writeProject(project);
      localStorage.removeItem(MARK);
      localStorage.setItem(TEXT, text);
      known = text;
      kept = true;
    } catch { kept = false; return; } // full or blocked: the project lives in this page, and `kept` says so
    if (savedToFile) setMark();
  }
  function setMark() {
    try { localStorage.setItem(MARK, '1'); } catch { /* without the mark the page asks once too often */ }
  }
  function replace(next, inFile) {
    project = next;
    savedToFile = inFile;
    other = null; blocked = null;
    startAfresh();
  }

  // ---------------- changes and steps ----------------
  function change(fn, key) {
    if (!project) return REFUSED;
    if (interrupted()) return WAITING;
    const tried = tryChange(project, fn);
    if (!tried.ok) return { ok: false, limit: tried.limit };
    if (sameProject(tried.project, project)) return { ok: true, dropped: [] }; // before prune, which needs a layout
    const { project: next, dropped } = prune(tried.project, project);
    if (sameProject(next, project)) return { ok: true, dropped };
    const now = performance.now();
    if (key === undefined || key !== lastKey || now - lastTime > JOIN_MS) {
      past.push(project);
      if (past.length > MAX_STEPS) past.shift();
      future = [];
    }
    lastKey = key; lastTime = now;
    show(next);
    return { ok: true, dropped };
  }
  function show(next) {
    project = next;
    savedToFile = false;
    keep();
  }
  /** Undo or redo: the last project of one list is shown, the present one goes to the other list. */
  function step(from, to) {
    if (!from.length || interrupted()) return false;
    to.push(project);
    lastKey = undefined;
    show(from.pop());
    return true;
  }

  /** A visit to the editor has steps of its own, and is one step when it ends. */
  function beginVisit({ parts, all }) {
    if (!project) return;
    endVisit();
    visit = { parts: [...parts], all: !!all };
    outside = { project, past, future };
    past = []; future = [];
    lastKey = undefined;
  }
  function endVisit() {
    if (!visit) return;
    const before = outside;
    visit = null; outside = null;
    ({ past, future } = before);
    lastKey = undefined;
    if (sameProject(project, before.project)) return;
    past.push(before.project);
    if (past.length > MAX_STEPS) past.shift();
    future = [];
  }

  // ---------------- replacing the project, files and the question ----------------
  function open(next, { clean }) {
    if (interrupted()) return WAITING;
    replace(next, clean);
    keep();
    return { ok: true };
  }
  function answer(which) {
    if (!other) return REFUSED;
    const asked = other;
    interrupted();
    if (other !== asked) return REFUSED; // changed again: the person has not seen this text
    if (which === 'mine') {
      other = null;
      known = asked.text; // answered: also when this write is refused, the next one may replace that text
      keep();
      return { ok: true };
    }
    if (which !== 'other' || !asked.project) return REFUSED;
    known = asked.text;
    kept = stored(TEXT) === known; // false when it cannot be read just now
    replace(asked.project, asked.why === 'changed' && stored(MARK) === '1');
    if (asked.why === 'damaged') keep();
    return { ok: true };
  }
  function saveFile() {
    if (!project) return null;
    const text = writeProject(project);
    savedToFile = true;
    if (stored(TEXT) === text) setMark(); // never for a text of another tab, or an older one that could not be replaced
    return { name: fileName(project.name), text };
  }

  // ---------------- what the page sees ----------------
  const values = () => [project, savedToFile, kept, other, blocked, past.length > 0, future.length > 0, visit];
  /** Runs an action, then tells the listeners once if any value is another one. */
  const telling = (action) => (...args) => {
    const before = values(), result = action(...args);
    if (values().some((v, i) => v !== before[i])) for (const fn of listeners) fn();
    return result;
  };

  load(stored(TEXT) ?? null);
  const listen = telling(interrupted);
  // key null: the whole storage was cleared. The text itself comes from the storage, not from the event.
  globalThis.window?.addEventListener('storage', (e) => { if (e.key === TEXT || e.key === null) listen(); });

  return {
    get project() { return project; },
    /** Derived when it is read: a project that is too heavy must not hold up the rest of the app. */
    get layout() {
      if (project !== layoutOf) { layout = project && derive(project); layoutOf = project; }
      return layout;
    },
    get savedToFile() { return savedToFile; },
    get kept() { return kept; },
    get other() { return other; },
    get blocked() { return blocked; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    get visit() { return visit; },
    change: telling(change),
    undo: telling(() => step(past, future)),
    redo: telling(() => step(future, past)),
    open: telling(open),
    answer: telling(answer),
    beginVisit: telling(beginVisit),
    endVisit: telling(endVisit),
    saveFile: telling(saveFile),
    /** For whoever has to know what is stored now: another tab may have written, and the event that tells of it comes later. */
    look: telling(interrupted),
    onChange: (fn) => { listeners.add(fn); },
  };
}
