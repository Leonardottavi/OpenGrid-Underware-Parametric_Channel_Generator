// The page's side of the offline copy, which web/sw.js keeps: is there a copy, is there a new version, and the take-over
// at Reload. It knows no page and no text: `line`, `fresh` and `isIn` say what holds, and onChange() comes when one of
// them has changed.
const DAY = 24 * 60 * 60 * 1000;
const ANSWER = 3000, TAKE_OVER = 10000; // how long a worker may take

/** Only the app itself is meant to run here, from the disk: a copy would show old files after a change. */
const isThisComputer = (host) => /^(localhost|.*\.localhost|127(\.\d+){3}|\[::1\])\.?$/.test(host);

/**
 * build: BUILD of this page; host: its location.hostname; folder: the address of its folder, with / at the end;
 * container: navigator.serviceWorker, or undefined; clock: { now, setTimeout, clearTimeout }.
 */
export function createOffline({ build, host, folder, container, clock, onChange }) {
  const app = {
    line: 'wait',  // 'local': this computer; 'ready': opens without a network; 'none': no copy; 'wait': not known yet
    fresh: null,   // BUILD of a complete other version
    isIn: false,   // that version is in use already, and only this page is still the old one
    started() {}, seen() {}, takeOver: async () => 'failed',
  };
  if (isThisComputer(host)) return { ...app, line: 'local' };
  if (!container) return { ...app, line: 'none' };

  let registration = null;
  let hasStarted = false, hasFailed = false; // hasFailed: a try to get a copy, since the page was opened
  let checked = null, isChecking = false;    // when a new version was last looked for, and whether that goes on
  let told = null;                           // the worker that knows that this page has started

  /** Ask a worker; null when it does not answer in time, or is gone. Without a limit it may take as long as it needs. */
  const ask = (worker, message, limit) => new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    let timer;
    const end = (answer) => { clock.clearTimeout(timer); worker.removeEventListener('statechange', see); port1.close(); done(answer); }; // closes port2 with it
    const see = () => { if (worker.state === 'redundant') end(null); };
    port1.onmessage = (e) => end(e.data);
    if (limit) timer = clock.setTimeout(() => end(null), limit);
    worker.addEventListener('statechange', see);
    try { worker.postMessage(message, [port2]); } catch { end(null); }
    see();
  });

  const workers = () => [registration?.installing, registration?.waiting, registration?.active].filter(Boolean);
  const watched = new WeakSet();
  function watch(worker) {
    if (watched.has(worker)) return;
    watched.add(worker);
    let { state } = worker;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && state === 'installing') hasFailed = true; // its files could not all be fetched
      ({ state } = worker);
      look();
    });
  }

  /** The first part was built: the worker marks its version as one that works, and mends its copy if it has to. */
  async function tell() {
    const worker = registration?.active;
    if (!hasStarted || worker?.state !== 'activated' || worker === told) return;
    told = worker;
    const answer = await ask(worker, { ask: 'started', id: build });
    if (answer?.id === build && !answer.whole) hasFailed = true;
    look();
  }

  let isLooking = false, again = false;
  /** See how things stand now. One look at a time; what changes meanwhile is seen by the next. */
  async function look() {
    workers().forEach(watch);
    tell();
    again = true;
    if (isLooking) return;
    isLooking = true;
    while (again) {
      again = false;
      const [next, now] = await Promise.all([registration?.waiting, registration?.active].map((worker) => worker && ask(worker, { ask: 'state' }, ANSWER)));
      if (again) continue; // these answers are old already
      const isWithdrawn = now?.id === 'none', isGone = hasStarted && registration && !workers().length; // it has removed itself
      const mayArrive = checked === null || isChecking || registration?.installing || registration?.waiting; // a newer version
      if (isWithdrawn && !mayArrive) remove();
      const isOther = (copy) => !!copy?.whole && copy.id !== build;
      const waits = isOther(next) && next.id !== now?.id;
      show({
        line: now?.whole ? 'ready' : hasFailed || isWithdrawn || isGone ? 'none' : 'wait',
        fresh: waits ? next.id : isOther(now) ? now.id : null,
        isIn: !waits && isOther(now),
      });
    }
    isLooking = false;
  }
  /** The copies were withdrawn. The worker removes itself, but beside another open tab register() brings it back, and it
   *  would stay for good. */
  async function remove() {
    try { await registration.unregister(); } catch { /* at the next opening */ }
  }
  function show(found) {
    if (Object.keys(found).every((key) => app[key] === found[key])) return;
    Object.assign(app, found);
    onChange?.();
  }

  function use(found) {
    if (found && found !== registration) {
      registration = found;
      registration.addEventListener('updatefound', look);
    }
    look();
  }
  /** Look for a new version at the host. That it fails, without a network for example, is nothing to tell. */
  async function check() {
    checked = clock.now();
    isChecking = true;
    try { await registration.update(); } catch { /* the next look */ }
    isChecking = false;
    look();
  }

  async function register() {
    try {
      use(await container.register('sw.js', { updateViaCache: 'none' }));
    } catch {
      hasFailed = true;
      look();
      return;
    }
    check();
  }

  /** The first part was built, on a page that came to the end of its start: nothing is fetched for the copy before. */
  app.started = () => {
    if (hasStarted) return;
    hasStarted = true;
    register();
  };
  /** The page is visible: a day after the last look it is time for another. */
  app.seen = () => { if (checked !== null && clock.now() - checked >= DAY) check(); };

  /** 'activated' within the time, or not. */
  const takesOver = (worker) => new Promise((done) => {
    const end = (result) => { clock.clearTimeout(timer); worker.removeEventListener('statechange', see); done(result); };
    const see = () => { if (worker.state === 'activated') end('reload'); else if (worker.state === 'redundant') end('failed'); };
    const timer = clock.setTimeout(() => end('failed'), TAKE_OVER);
    worker.addEventListener('statechange', see);
    see();
  });
  /** Reload was pressed. 'reload': the page may reload and is then the new version; 'others': other tabs are open. */
  app.takeOver = async () => {
    if (app.isIn) return 'reload';
    const worker = registration?.waiting;
    if (!worker) return 'failed';
    const answer = await ask(worker, { ask: 'take over' }, ANSWER);
    if (!answer) return 'failed';
    return answer.others ? 'others' : takesOver(worker);
  };

  container.addEventListener('controllerchange', look);
  (async () => {
    try {
      const found = await container.getRegistration();
      if (found?.scope === folder) use(found); // it can be that of another copy of the app, in a folder above
    } catch { /* known after started() */ }
  })();
  return app;
}
