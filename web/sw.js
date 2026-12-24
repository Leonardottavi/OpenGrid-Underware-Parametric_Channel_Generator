// The offline copy of the hosted page: a service worker, which stays in the browser of everyone who opened the page.
// Once published this file is never moved or deleted: browsers look here for the next version, and without it they keep
// the old one for good. To end the copies, publish what `npm run offline -- --withdraw` writes, and leave it there for months.
// This half is written by `npm run offline`: all files with their SHA-256.
const COPY = { id: '3.0.0-21460061', files: {
  'LICENSE.txt': 'i6TTn+8tTWen+tcHXTf3o09/KHHyuzui275x2PxrZXU=',
  'THIRD-PARTY.txt': 'l4byie/HkI7No5KO+3k+lvts3sTnXpjq9HZlj00+VDw=',
  'assets/openGrid-Underware-Base-Compatibility-Snap.3mf': '5dD+sGvijY+Ca2GoUsc7Ny+Ea/GzcbrjOaOH8TeFGIs=',
  'assets/opengrid-underware-channel-base-snap.3mf': 'vxD2jTzYqKfTm5xfGrRD2IgLnP5PTUgzgwyyOqlp5zo=',
  'assets/opengrid-underware-channel-grip-snap.3mf': 'mixhdJqCmKLuRWNOBOcxkrCtgrEc+DLJEHv5GRjwzGc=',
  'css/app.css': 'TDYXD6EKVE1JvlWTyr0Ig59Hy3BgStsi+n0Q5dRwK4c=',
  'geometry.js': 'DAXR2ouoTk7GPHwtbdCzAcyRV2vMjNySUcd9K5pOR8c=',
  'geometry/accessories.js': 'zWKOx9LqPMc+ODObWyb/o2qbso0qhePtwlngsHjerjc=',
  'geometry/channels.js': 'LfOxD9sr7Kl8BNSbNBql8u/KsRL+rIQKaY6L/QNQYUo=',
  'geometry/index.js': 'cTCwVcu6pfNncIXUHM2+VaniGRIkdxsRbSLrU5oixTw=',
  'geometry/kit.js': '/PPPadP/X52lBdkAVjQOGcfGcN7+0ftRZNagJJI1jFw=',
  'geometry/params.js': 'K0CPCHJWHYR0VH4MC86G3q1dbmHzSwzXFj/LW0ELUkU=',
  'index.html': 'b8FKATIo6I4frleke7fCTsunrUXYvGxf4Cnb+SbAVdM=',
  'js/about.js': 'eIfEnCl5+GUgSTkLPb8nRTIVZx603oxvZgqgi9f/Y+0=',
  'js/arms.js': 'XH4O+WD35YIIMVPCG4JXxqB8TaAbztO2OnlKf9EGDK8=',
  'js/assembly.js': '0E4R8yTdWNLNq7CO5neGtU5ja9Es9U64fVKwqjOqNT0=',
  'js/builder.js': 'LW/OMGOdpqNH2Y4reZFxhxM9FUb3jynMcqoumdPYaXg=',
  'js/cable-list.js': 'OjXKOFmv2MfSj3pr5cIiOfn0CZjbBXZARgRyobM3pJ4=',
  'js/cables.js': 'DIirePtOL4Ha95tLNjfVyLoEvMSuqPMFZykHxkGsKSQ=',
  'js/controls.js': 'VkUoOBoZbqllhNdplB8MZnBNDh5yzl+WQGzVn25sbiY=',
  'js/credits.js': 'VThIl+X9QQTRD26jERsV2ipHQwM2IrPWy5KE/EfnLvI=',
  'js/exits.js': 'uza0KdoKEv5v3KcSDQGeQ6UVOO/UYvewS5EmPxXq2k0=',
  'js/export.js': 'uM225vPqUnbIiL+5c0jHFzVLbis7iQ6QkPFmjBBJuw4=',
  'js/focus.js': 'Xy/p/AelMTKsyjCygKI7ckcXe9OxlOFqvengvGQWpCs=',
  'js/gallery.js': 'U4+WShbPMypZ3cgs8ZK6G3ADVgI7jBfEXDw5v9LbyHQ=',
  'js/i18n.js': 'PypbmKulCs75wc65wB4V7GaT+LnxNDGXV4tlwdHeIGk=',
  'js/joints.js': 'iv3DkUquBxmGsz+0Ns6FoBh7dGnGIez7cnSmFI19QO4=',
  'js/layout.js': '5i8oc3/RO98TFY7EDjEvF3AdJ60BUKjEEDxBO0DtpoM=',
  'js/layout/crossings.js': 'uRuIGCHa/ieKg0EKKG0CbThVuilZRiVvvRNTeLLQYVM=',
  'js/layout/grid.js': '5gZ8FJzevwmzIxfuvGUkLSQswTqrgr4rod7Sk17x0ds=',
  'js/layout/lines.js': 'a5OkmItEYFq2xKiuycsNwiz2k95Y3zEQiN54xDGsavI=',
  'js/layout/parts.js': 'xA+nvmWu18ddz1Fd+KworwwR1OuqWRJg1S9LN33lRBk=',
  'js/layout/problems.js': 'R1wa+wqSTPTeQFwlQz7hgD+I73RRjNzYS11oi4WsdEA=',
  'js/layout/shapes.js': 'OR/yB/YxQz6FfCr2M0qr0A8e5s+oimhw+JstCxodviU=',
  'js/layout/stretches.js': 'raEzdU69Fk1iZS+xi1rEvYK/ZLEtUEEyEJvtGfgOMSo=',
  'js/main.js': '0dp3NNxYov6C7ZELp/6Rc+1SxWXhbiJhOOewvQiDj7k=',
  'js/naming.js': 'XVUE5nNBhUpspyQ0S0Idy/ImSM9+WF6ZAehOgvuziuY=',
  'js/offline.js': 'ZC7Q/Yvv2Vr5vZulrcK61CpPXWyvEFnHL9csMP8mAPU=',
  'js/parts.js': 'GW5rghKXW/mP3D/3Pu+YI7l4AuhUujyaWtFrz3fcSnY=',
  'js/plan-drawing.js': 'eEAvUiFRNh8/lzFOZmnoT+KwxPBwiS6eYQX+aTt/Sp0=',
  'js/plan-shapes.js': 'WOzPeoa2vPdrrsTyCYlovBLtIT7bVtemiPQL3yCD05A=',
  'js/plan-texts.js': '6IfTdi+ay/7XhVnYuKBgYYbPwX4/4i/Bd7uu656yabo=',
  'js/plan.js': 'M5rlzb0XO35e8pby9Rhge7UhS8Eatr3dN9z8uVl4beU=',
  'js/planner-lists.js': 'LIjWyAOwu5hsqz6BO3LsSGgyyQ8CCdGsa60DxoBvujU=',
  'js/planner.js': 'yumk7FZsP6ZuB2WeEHPYoOM0pm8OWwG6kev0/AdHj0E=',
  'js/plate-choice.js': 'pydf+VuST5a5qjqxT94rmamiuV2jI90i2QzRLtS85t4=',
  'js/plate-view.js': 'lYf082/ac6Qvo69Ev7CcISi3qhyUJpxcFreNKaNN5/U=',
  'js/plate-work.js': 'H59AvQdM+/InYzTRHAyZSMVbw7JIvAYWzmqvGF1XK4E=',
  'js/plates.js': 'aGv3gaeBVTwTTYN2ty36X0Ync3+jV5/SiCZwLTZMPWw=',
  'js/printlist.js': 'o3JHhGgbtjyfJt8l7u5dpXuNQZ/i5BneVv22rrgQ8tM=',
  'js/project-store.js': '/kry47SM0fL6V5C0DisTSdCV52mtI4/S8agkQ6KuQZc=',
  'js/project.js': 'o2y01uz0mjMiUe3gvlSSf3iwJIdTeylEYfRcaW7t7gY=',
  'js/selection.js': 'LWO5eJzAjog+MtgQpWXBT2idqNUYxTBc3fLVxM39xkM=',
  'js/snap-count.js': 'lChWjyPyfvK4qHTlTMQtptIjH7Wa5RuYjdJrTKJK3l0=',
  'js/snaps.js': '2ABHlJsedE/Ep9EGW5UdSi+V2hzbiZCzZIGWeAfH6B4=',
  'js/state.js': 'H91M/JsrgoRTUAprgI5TyEOUqg5Cy3uU+mdptz8Gd5A=',
  'js/thumbs.js': 'vdeCic+ArKsgmgTTbST4YIY6reyiTKAn0QK5BFeLQPU=',
  'js/version.js': 'FVUMKNpA1xLQBn7XbeyoTyQTuFC5lE57xpTpFxZAic0=',
  'js/viewer.js': 'mxPyAnSOfVHkqWKMOWDnx9tlbYxJo3drRZDux0L5S3s=',
  'js/visit.js': 'em+OvTIZgtG1k3VoAZtR7xkhy9o5VZLws9t2s4fkuVg=',
  'js/worker.js': '47B2hMPCKmp3ayOFqjWwVa+vUKgIrsaRLTOwotQj7Hw=',
  'vendor/OrbitControls.js': 'gO+q3qT4pjamX7C9CL/vYvPZOgu5Ti51APIxdsXAf04=',
  'vendor/manifold-3d.LICENSE.txt': 'xx0jnfkXJvxRnG63LTGOxlggYnIysveWIZ6H3PNdCrQ=',
  'vendor/manifold.js': 'yjyKiN9juzCDAT0et/cAvyMhZZT26YolZuNPVdc0HOg=',
  'vendor/manifold.wasm': 'sXJDhwPvct6pg0gamgMo1DqfCeIk9qsJPnu8mfQ3IxQ=',
  'vendor/three.LICENSE.txt': 'TECh72JFC4V8OyqvKUk2MEzVUtll+82dMtTFvPS6RFQ=',
  'vendor/three.module.min.js': 'CP11RdE9LH+2WraRUwqALa/v1jhZZQGFTyZ9D7E8Oec=',
} };
// ---- the rest is written by hand ----
// A person reads each change below before it is published: from then on it runs in the browser of every visitor.
//
// The browser runs this file beside the pages. A new version of it is installed while the old one goes on serving, then
// waits until no tab uses the old one, or until skipWaiting() lets it take over. Each version has one cache with all its
// files, so a page never gets files of two versions. Whatever fails here ends at the network, as without this file.
const PAGE = new URL('./', self.location).href; // the folder of the app; index.html is kept under this address
const PREFIX = `uw-copy:${new URL(PAGE).pathname}:`, NAME = PREFIX + COPY.id; // another folder can have a copy of its own
const STARTED = `${PAGE}uw-started`; // a mark in the cache: this version has built a part in this browser
const SUMS = new Map(Object.entries(COPY.files).map(([path, sum]) => [new URL(path === 'index.html' ? './' : path, PAGE).href, sum]));
const isWithdrawn = !SUMS.size;
const TEXT = '; charset=utf-8';
const TYPES = { html: `text/html${TEXT}`, js: `text/javascript${TEXT}`, css: `text/css${TEXT}`, txt: `text/plain${TEXT}`, wasm: 'application/wasm', '3mf': 'model/3mf' };
/** The type by the end of the name. The kept one is not used: no sum covers it, and a wrong one would break the app for good. */
const typeOf = (url) => TYPES[url === PAGE ? 'html' : url.slice(url.lastIndexOf('.') + 1)] ?? 'application/octet-stream';

const ourCaches = async () => (await caches.keys()).filter((name) => name.startsWith(PREFIX));

/** A file of the copy, or null when it is missing or not the one of the list: other pages of the address can write there. */
async function kept(url) {
  try {
    const found = await caches.match(url, { cacheName: NAME, ignoreVary: true });
    if (!found) return null;
    const bytes = await found.arrayBuffer(), sum = await crypto.subtle.digest('SHA-256', bytes);
    if (btoa(String.fromCharCode(...new Uint8Array(sum))) !== SUMS.get(url)) return null;
    return new Response(bytes, { headers: { 'Content-Type': typeOf(url) } }); // no kept header
  } catch { return null; }
}
const isWhole = async () => !isWithdrawn && (await Promise.all([...SUMS.keys()].map(kept))).every(Boolean);

let filling = null; // whoever asks meanwhile waits for the same one
/** Fetch all files, past the caches of the browser, which compares them with their sums. All of them, or it throws. */
function fill() {
  filling ??= (async () => {
    if (await isWhole()) return;
    try {
      const cache = await caches.open(NAME);
      await cache.addAll([...SUMS].map(([url, sum]) => new Request(url, { integrity: `sha256-${sum}`, cache: 'reload', redirect: 'error' })));
      if (!await isWhole()) throw new Error('the cache was deleted meanwhile'); // by another version that took over
    } catch (e) {
      if (!await isWhole()) await caches.delete(NAME);
      throw e;
    }
  })().finally(() => { filling = null; });
  return filling;
}

self.addEventListener('install', (event) => event.waitUntil((async () => {
  if (!isWithdrawn) {
    // another page can register this file for a part of the folder: that worker would delete the copy under an open tab
    if (self.registration.scope !== PAGE) throw new Error('not registered for its own folder');
    await fill();
    // a version that has built a part is not replaced under the person; one that never did may be broken
    for (const name of await ourCaches()) if (await caches.match(STARTED, { cacheName: name })) return;
  }
  await self.skipWaiting();
})()));

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  try {
    for (const name of await ourCaches()) if (isWithdrawn || name !== NAME) await caches.delete(name);
  } finally {
    if (isWithdrawn) await self.registration.unregister();
  }
})()));

async function answer(url, request) {
  const file = await kept(url);
  if (file) return file;
  // a copy that is not whole goes, so that it is fetched again; but not under a fill, which would fail
  if (!await isWhole() && !filling) await caches.delete(NAME).catch(() => {});
  return fetch(request);
}
self.addEventListener('fetch', (event) => {
  const { origin, pathname } = new URL(event.request.url), address = origin + pathname;
  const url = address === `${PAGE}index.html` ? PAGE : address;
  if (event.request.method === 'GET' && SUMS.has(url)) event.respondWith(answer(url, event.request));
});

/** How many windows of the app are open beside the one that asks. */
async function countOthers(asker) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return windows.filter(({ id, url }) => id !== asker && [PAGE, `${PAGE}index.html`].includes(url.split(/[?#]/)[0])).length;
}

// Questions of the page, answered through the port that comes with them.
const ANSWERS = {
  state: async () => ({ id: COPY.id, whole: await isWhole() }),
  /** The page has built its first part. */
  async started({ id }) {
    if (id !== COPY.id) return ANSWERS.state();
    await fill().catch(() => {});
    const whole = await isWhole();
    if (whole) {
      try {
        await (await caches.open(NAME)).put(STARTED, new Response(''));
        await self.clients.claim();
      } catch { /* the copy is whole all the same */ }
    }
    return { id, whole };
  },
  /** Reload was pressed: take over when no other tab would lose its version. Counted twice, for a tab that is just opening. */
  async 'take over'(_, asker) {
    let others = await countOthers(asker);
    if (!others) {
      await new Promise((done) => { setTimeout(done, 300); });
      others = await countOthers(asker);
    }
    if (!others) self.skipWaiting();
    return { others };
  },
};
self.addEventListener('message', (event) => {
  const [port] = event.ports, ask = event.data?.ask;
  if (port && Object.hasOwn(ANSWERS, ask)) event.waitUntil(ANSWERS[ask](event.data, event.source?.id).then((said) => port.postMessage(said)));
});
