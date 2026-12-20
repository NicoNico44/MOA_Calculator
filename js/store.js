// App state: one plain object, persisted to localStorage, with a tiny
// subscribe/notify loop. Views read `store.get()` and change it through
// `store.update(fn)`; listeners run once per microtask however many updates
// happened in between.

export const STORAGE_KEY = 'moa.state.v1';
export const DEFAULT_DISTANCES = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];

let seq = 0;
export function uid(prefix = 'r') {
  seq += 1;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function defaultCustomBullet() {
  return { name: 'Custom bullet', caliber: '', weightGr: 140, diameterIn: 0.264, lengthIn: null, dragModel: 'G7', bc: 0.3 };
}

/** A rifle profile with sensible defaults (a 6.5 Creedmoor with 140 gr ELD-M). */
export function newRifle(overrides = {}) {
  return {
    id: uid(),
    name: '6.5 Creedmoor',
    ammoId: 'hornady-65cm-140-eldm',
    custom: defaultCustomBullet(),
    mvFps: 2710,
    mvTempSens: 0,        // fps per °F of powder temperature
    mvTempRefF: 59,       // temperature the MV was chronographed at
    zeroRangeYd: 100,
    sightHeightIn: 1.75,
    twistIn: 8,
    twistDir: 'R',
    windOffsetMoa: 0,     // constant windage correction, + right (stored in MOA)
    elevOffsetMoa: 0,     // constant elevation correction, + up (stored in MOA)
    scopeUnit: 'moa',     // 'moa' | 'mil'
    clickValue: 0.25,     // in scopeUnit
    bcScale: 1,           // drag truing multiplier
    bulletLengthIn: null, // overrides the library length (stability)
    zeroAtmosphere: null, // conditions at zeroing; null = same as now
    notes: '',
    ...overrides,
  };
}

/** The profile a fresh install starts with. */
export function defaultRifle() {
  return newRifle({
    name: 'Tikka T3x Lite',
    ammoId: 'sako-65cm-120-powerhead-blade', // Sako Powerhead Blade 120 gr, 6.5 Creedmoor
    mvFps: 2800,
    zeroRangeYd: 100,
    sightHeightIn: 2,
    twistIn: 8,
    twistDir: 'R',
    notes: '6.5 Creedmoor · 1:8" twist · Sako Powerhead Blade 120 gr',
  });
}

export function standardEnv() {
  return {
    tempF: 59,
    pressureInHg: 29.92,
    pressureType: 'station', // 'station' (absolute) | 'sealevel' (weather report)
    humidity: 50,
    altitudeFt: 0,
  };
}

export function defaultState() {
  const r = defaultRifle();
  return {
    v: 1,
    settings: {
      theme: 'auto',            // auto | night | day | red | blaze | blaze-light | mint | army | neon
      showClicks: true,
      corrections: { spinDrift: true, aeroJump: true, coriolis: true },
      keepAwake: true,
      distances: DEFAULT_DISTANCES.slice(),
      maxRangeYd: 1500,
      handed: 'right',          // distance ruler on the right for right thumbs
      windSnapDeg: 15,
      cardStep: 100,
      autoWeather: true,        // refresh conditions on open when online and stale
      haptics: true,            // ticks on rulers, wind clock, keys (iPhone switch trick / Android vibrate)
    },
    rifles: [r],
    activeRifleId: r.id,
    shot: {
      distanceYd: 500,
      windMph: 0,
      windFromDeg: 90,          // clockwise from the target: 90 = from the right (3 o'clock)
      lookAngleDeg: 0,
      targetSpeedMph: 0,        // + = moving right
      azimuthDeg: null,         // true bearing of the shot, for Coriolis and weather wind
    },
    env: {
      ...standardEnv(),
      latitudeDeg: null,
      longitudeDeg: null,
      source: 'standard',       // standard | manual | weather | gps
      updatedAt: null,
      weather: null,            // { windMph, windFromDeg, gustMph, time, elevationFt }
    },
    ui: { installHintDismissed: false },
  };
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** Merge saved (possibly older) data onto the current defaults. */
export function normalizeState(raw) {
  const def = defaultState();
  if (!isObj(raw)) return def;
  const s = {
    ...def,
    ...raw,
    settings: {
      ...def.settings,
      ...(isObj(raw.settings) ? raw.settings : {}),
      corrections: { ...def.settings.corrections, ...(isObj(raw.settings?.corrections) ? raw.settings.corrections : {}) },
    },
    shot: { ...def.shot, ...(isObj(raw.shot) ? raw.shot : {}) },
    env: { ...def.env, ...(isObj(raw.env) ? raw.env : {}) },
    ui: { ...def.ui, ...(isObj(raw.ui) ? raw.ui : {}) },
  };
  if (!Array.isArray(s.settings.distances) || !s.settings.distances.length) s.settings.distances = DEFAULT_DISTANCES.slice();
  s.settings.distances = [...new Set(s.settings.distances.map(Number).filter((d) => d > 0 && d <= 5000))].sort((a, b) => a - b);
  const rifles = Array.isArray(raw.rifles) ? raw.rifles.filter(isObj) : [];
  s.rifles = rifles.length
    ? rifles.map((r) => {
      const base = newRifle();
      return { ...base, ...r, id: r.id || base.id, custom: { ...defaultCustomBullet(), ...(isObj(r.custom) ? r.custom : {}) } };
    })
    : def.rifles;
  if (!s.rifles.some((r) => r.id === s.activeRifleId)) s.activeRifleId = s.rifles[0].id;
  return s;
}

function load() {
  try {
    return normalizeState(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'));
  } catch {
    return defaultState();
  }
}

let state = load();
const listeners = new Set();
let notifyQueued = false;
let saveTimer = 0;
let lastSaveError = null;

function notify() {
  notifyQueued = false;
  for (const fn of [...listeners]) {
    try { fn(state); } catch (e) { console.error(e); }
  }
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    lastSaveError = null;
  } catch (e) {
    lastSaveError = e;
    console.warn('Could not save state', e);
  }
}

export const store = {
  get: () => state,
  /** Mutate the state in place; listeners are notified once per microtask. */
  update(fn, { persist = true } = {}) {
    fn(state);
    if (!notifyQueued) {
      notifyQueued = true;
      queueMicrotask(notify);
    }
    if (persist) {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 300);
    }
  },
  /** Replace the whole state (import / reset). */
  replace(next) {
    state = normalizeState(next);
    save();
    notify();
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  flush: save,
  saveError: () => lastSaveError,
};

export function activeRifle(s = state) {
  return s.rifles.find((r) => r.id === s.activeRifleId) || s.rifles[0];
}

// iOS can suspend a home-screen app without warning: write pending changes
// whenever the page is hidden.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && saveTimer) save();
  });
  addEventListener('pagehide', () => { if (saveTimer) save(); });
}
