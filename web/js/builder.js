// Client side of the geometry worker. One job runs at a time, taken from two lanes:
//  - build(params): the part being edited; only the newest request matters, older pending ones are dropped;
//  - queue(params): background jobs (gallery thumbnails, print list), run when the main lane is idle.
// A worker that broke, or whose job was stopped, is replaced when the next job is sent.
import { t } from './i18n.js';

/** Wait, in ms, after which the user is offered to stop a build. No build is ever ended by itself. */
export const SLOW_MS = 5000;

let worker = null;
let seq = 0;
let running = null;           // the job the worker has: { id, params, resolve, reject }, from queue() also { promise, outline }
let mainNext = null;          // latest main-lane request not yet sent
let newestBuild = Promise.resolve(null); // promise of the last build() call
const background = [];        // queued background requests

/** What the user reads when a job failed; part: its name, when the message is not about the part on screen. */
export const buildError = (e, part = '') => (e.stopped ? t('stoppedFile')
  : (e.fatal ? t('errWasm') : t('errBuild') + (part && `${part}: `)) + (e.message || e));

function startWorker() {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  // messages of a replaced worker can still arrive: they say nothing about the job of the new one
  w.onmessage = ({ data }) => { if (w === worker && data.id === running?.id) settle(data); };
  // an exception has a message; without one the script, or one that it imports, did not load
  w.onerror = (e) => { if (w === worker) settle({ error: e.message || 'worker not loaded', fatal: !e.message, broken: true }); };
  return w;
}
// started now, so the engine loads while the page does
try { worker = startWorker(); } catch { /* the first job tries again, and reports it */ }

/** End the running job, if any (a worker can fail before its first one), and go on with the next. */
function settle({ result, error, fatal, broken, stopped }) {
  const job = running;
  running = null;
  if (fatal || broken) { worker.terminate(); worker = null; }
  if (error) job?.reject(Object.assign(new Error(error), { fatal, stopped }));
  else job?.resolve(result);
  queueMicrotask(pump); // after the caller, which may ask for its next job first
}

function send(job) {
  try {
    worker ??= startWorker();
  } catch (e) { // no fault of the part: the next one would fail in the same way
    job.reject(Object.assign(new Error(e.message), { fatal: true }));
    return;
  }
  try {
    job.id = ++seq;
    worker.postMessage({ id: job.id, params: job.params, ...(job.outline && { outline: true }) });
    running = job;
  } catch (e) {
    job.reject(e);
  }
}
function pump() {
  while (!running) { // again only when a job could not be sent
    const job = mainNext ?? background.shift();
    if (!job) return;
    if (job === mainNext) mainNext = null;
    send(job);
  }
}

/** Build the edited part. Resolves with the result, or with null when a newer request replaced it. */
export function build(params) {
  newestBuild = new Promise((resolve, reject) => {
    if (mainNext) mainNext.resolve(null);
    mainNext = { params: structuredClone(params), resolve, reject };
    pump();
  });
  return newestBuild;
}

/** Outcome of the newest build(), also when newer ones arrive while waiting. Null when there was none. */
export async function newest() {
  for (;;) {
    const asked = newestBuild;
    try {
      const r = await asked;
      if (asked === newestBuild) return r;
    } catch (e) {
      if (asked === newestBuild) throw e; // the error of an older build no longer matters
    }
  }
}

/** Build in the background (after the edited part); `first`: before the background jobs already waiting; `outline`: the
 *  result also has the outline of the part, seen from above in printing position. */
export function queue(params, first = false, outline = false) {
  const job = { params: structuredClone(params), outline };
  job.promise = new Promise((resolve, reject) => { Object.assign(job, { resolve, reject }); });
  background[first ? 'unshift' : 'push'](job);
  queueMicrotask(pump); // a build() asked in the same run goes first
  return job.promise;
}

/** End one job, which rejects with an error that has stopped: true. promise: what queue() returned; without it, the
 *  job that runs now, whoever asked for it. False when there was nothing to end. */
export function stop(promise) {
  const at = background.findIndex((job) => job.promise === promise);
  if (at >= 0) {
    background.splice(at, 1)[0].reject(Object.assign(new Error('stopped'), { stopped: true }));
    return true;
  }
  if (!running || (promise && running.promise !== promise)) return false;
  settle({ error: 'stopped', stopped: true, broken: true }); // only the end of the worker interrupts a build
  return true;
}
