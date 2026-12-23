// Client side of the geometry worker. Two lanes:
//  - build(params): the part being edited; only the newest request matters, older pending ones are dropped;
//  - queue(params): background jobs (gallery thumbnails, print list), run when the main lane is idle.
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let seq = 0;
const waiting = new Map();
let busy = false;
let mainNext = null;          // latest main-lane request not yet sent
let newestBuild = Promise.resolve(null); // promise of the last build() call
const background = [];        // queued background requests

worker.onmessage = ({ data }) => {
  const w = waiting.get(data.id);
  waiting.delete(data.id);
  busy = false;
  if (w) {
    if (data.error) w.reject(Object.assign(new Error(data.error), { fatal: data.fatal }));
    else w.resolve(data.result);
  }
  pump();
};
worker.onerror = (e) => {
  for (const w of waiting.values()) w.reject(new Error(e.message || 'worker error'));
  waiting.clear();
  busy = false;
};

function send(job) {
  busy = true;
  const id = ++seq;
  waiting.set(id, job);
  worker.postMessage({ id, params: job.params });
}
function pump() {
  if (busy) return;
  if (mainNext) { const j = mainNext; mainNext = null; send(j); return; }
  const j = background.shift();
  if (j) send(j);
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

/** Build in the background (after the edited part). */
export function queue(params) {
  return new Promise((resolve, reject) => {
    background.push({ params: structuredClone(params), resolve, reject });
    pump();
  });
}
