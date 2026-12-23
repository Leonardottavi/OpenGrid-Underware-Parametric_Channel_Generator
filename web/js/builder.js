// Client side of the geometry worker. One job runs at a time, taken from two lanes:
//  - build(params): the part being edited; only the newest request matters, older pending ones are dropped;
//  - queue(params): background jobs (gallery thumbnails, print list), run when the main lane is idle.
// A worker that broke is replaced when the next job is sent.
import { t } from './i18n.js';

let worker = null;
let seq = 0;
let running = null;           // the job the worker has: { id, params, resolve, reject }
let mainNext = null;          // latest main-lane request not yet sent
let newestBuild = Promise.resolve(null); // promise of the last build() call
const background = [];        // queued background requests

/** What the user reads when a job failed; part: its name, when the message is not about the part on screen. */
export const buildError = (e, part = '') => (e.fatal ? t('errWasm') : t('errBuild') + (part && `${part}: `)) + (e.message || e);

function startWorker() {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  // messages of a replaced worker can still arrive: they say nothing about the job of the new one
  w.onmessage = ({ data }) => { if (w === worker && data.id === running?.id) settle(data); };
  w.onerror = (e) => { if (w === worker) settle({ error: e.message || 'worker error', broken: true }); };
  return w;
}
// started now, so the engine loads while the page does
try { worker = startWorker(); } catch { /* the first job tries again, and reports it */ }

/** End the running job, if any (a worker can fail before its first one), and go on with the next. */
function settle({ result, error, fatal, broken }) {
  const job = running;
  running = null;
  if (fatal || broken) { worker.terminate(); worker = null; }
  if (error) job?.reject(Object.assign(new Error(error), { fatal }));
  else job?.resolve(result);
  queueMicrotask(pump); // after the caller, which may ask for its next job first
}

function send(job) {
  try {
    worker ??= startWorker();
    job.id = ++seq;
    worker.postMessage({ id: job.id, params: job.params });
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

/** Build in the background (after the edited part); `first`: before the background jobs already waiting. */
export function queue(params, first = false) {
  return new Promise((resolve, reject) => {
    background[first ? 'unshift' : 'push']({ params: structuredClone(params), resolve, reject });
    queueMicrotask(pump); // a build() asked in the same run goes first
  });
}
