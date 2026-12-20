// Boot: theme, router, views, service worker, wake lock.

import { store } from './store.js';
import { createSolveView } from './views/solve.js';
import { createCardView } from './views/card.js';
import { createRiflesView } from './views/rifles.js';
import { createSettingsView } from './views/settings.js';
import { closeAllSheets, toast } from './ui/sheet.js';
import { autoRefreshConditions } from './actions.js';
import { setHapticsEnabled } from './ui/haptics.js';

setHapticsEnabled(store.get().settings.haptics !== false);

const THEME_COLORS = { night: '#0b0d12', day: '#ecebe6', red: '#000000', blaze: '#050505', 'blaze-light': '#f2f2f2', mint: '#d8f3dc', army: '#16130b', neon: '#ffb83c' };

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// Ask the browser to keep this app's data under storage pressure. Installed
// apps get no prompt; skipped in a browser tab, where some browsers would ask.
if (isStandalone() && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- theme ----------

const lightQuery = matchMedia('(prefers-color-scheme: light)');
function applyTheme() {
  let t = store.get().settings.theme;
  if (t === 'auto') t = lightQuery.matches ? 'day' : 'night';
  if (document.documentElement.dataset.theme !== t) document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && meta.content !== THEME_COLORS[t]) meta.content = THEME_COLORS[t];
}
lightQuery.addEventListener?.('change', applyTheme);

// ---------- offline status ----------

let swState = 'checking';
let updateRequested = false;
function setSwState(next) {
  if (swState === next) return;
  swState = next;
  if (current === 'settings') views.settings.render(store.get());
}
function offlineStatus() {
  if (!('serviceWorker' in navigator)) return 'Not supported in this browser';
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return 'Needs HTTPS';
  return { checking: 'Checking…', ready: 'Ready — works with no signal', installing: 'Downloading for offline…', error: 'Offline cache unavailable' }[swState];
}

// ---------- views & routing ----------

const viewEl = document.getElementById('view');
const factories = {
  solve: createSolveView,
  card: createCardView,
  rifles: createRiflesView,
  settings: () => createSettingsView({ offlineStatus, isStandalone }),
};
const views = {};
let current = null;

function route() {
  const name = (location.hash.replace(/^#\/?/, '').split('/')[0] || 'solve');
  const target = factories[name] ? name : 'solve';
  closeAllSheets();
  if (!views[target]) {
    views[target] = factories[target]();
    viewEl.appendChild(views[target].el);
  }
  for (const [k, v] of Object.entries(views)) v.el.hidden = k !== target;
  current = target;
  views[target].render(store.get());
  if (views[target].show) views[target].show();
  viewEl.scrollTop = 0;
  document.querySelectorAll('.tab').forEach((t) => {
    const on = t.dataset.tab === target;
    t.classList.toggle('is-on', on);
    if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  document.body.dataset.view = target;
}

store.subscribe((state) => {
  setHapticsEnabled(state.settings.haptics !== false);
  applyTheme();
  syncWakeLock();
  if (current && views[current]) views[current].render(state);
});

addEventListener('hashchange', route);

// ---------- wake lock ----------

let wakeLock = null;
let wakeBusy = false;
async function syncWakeLock() {
  const want = store.get().settings.keepAwake && document.visibilityState === 'visible';
  if (!('wakeLock' in navigator) || wakeBusy) return;
  if (want === !!wakeLock) return;
  wakeBusy = true;
  try {
    if (want && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!want && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    wakeLock = null; // not allowed right now (low power mode, no gesture yet…)
  } finally {
    wakeBusy = false;
  }
}
document.addEventListener('visibilitychange', () => {
  syncWakeLock();
  if (document.visibilityState === 'visible' && current) views[current].render(store.get());
});
// Some browsers only grant a wake lock after a user gesture.
addEventListener('pointerup', () => { if (!wakeLock) syncWakeLock(); }, { passive: true });

// ---------- service worker ----------

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) { setSwState('error'); return; }
  // ?nosw — debugging aid: drop the offline cache and run straight from the network
  if (new URLSearchParams(location.search).has('nosw')) {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
    if (window.caches) caches.keys().then((ks) => ks.forEach((k) => caches.delete(k)));
    setSwState('error');
    return;
  }
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const markReady = () => setSwState('ready');
    if (reg.active) markReady(); else setSwState('installing');
    navigator.serviceWorker.ready.then(markReady);
    let waiting = null;
    const offerUpdate = (worker) => {
      waiting = worker;
      toast('An update is ready.', {
        action: 'Reload',
        timeout: 0,
        onAction: () => { updateRequested = true; worker.postMessage({ type: 'SKIP_WAITING' }); },
      });
    };
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(nw);
      });
    });
    document.addEventListener('visibilitychange', () => {
      // An update nobody tapped goes in while the app is out of sight, so it never interrupts a shot.
      if (document.visibilityState === 'hidden' && waiting) {
        updateRequested = true;
        waiting.postMessage({ type: 'SKIP_WAITING' });
        waiting = null;
      }
      // check for updates when the app comes back to the foreground
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => setSwState('error'));

  // Reload only when the user accepted an update (not on the first install).
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !updateRequested) return;
    reloading = true;
    location.reload();
  });
}

// ---------- start ----------

applyTheme();
route();
syncWakeLock();
registerServiceWorker();
setTimeout(checkOldInstall, 1500);

// An icon added while the old full-screen status bar setting was live keeps it, and on
// iOS 26+ that leaves a strip at the bottom. Such an install has the page running under
// the status bar (a top safe-area inset in portrait); a current one starts below it.
function checkOldInstall() {
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (!standalone || innerWidth > innerHeight) return;
  try { if (localStorage.getItem('moa.oldInstallNoted')) return; } catch { return; }
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none';
  document.body.append(probe);
  const top = probe.offsetHeight;
  probe.remove();
  if (top < 20) return;
  toast('This Home Screen icon was added with an older setting that leaves a gap at the bottom. Delete the icon and add it again from Safari.', {
    action: 'OK',
    timeout: 0,
    onAction: () => { try { localStorage.setItem('moa.oldInstallNoted', '1'); } catch { /* private mode */ } },
  });
}

// Pull fresh conditions when it is worth it (see autoRefreshConditions): at
// launch, on returning to the app, when signal comes back, and every few
// minutes while the app stays open on the line.
setTimeout(autoRefreshConditions, 800);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') autoRefreshConditions();
});
setInterval(() => { if (document.visibilityState === 'visible') autoRefreshConditions(); }, 5 * 60e3);
addEventListener('online', () => setTimeout(autoRefreshConditions, 1500));

addEventListener('online', () => document.body.classList.remove('is-offline'));
addEventListener('offline', () => document.body.classList.add('is-offline'));
if (!navigator.onLine) document.body.classList.add('is-offline');
