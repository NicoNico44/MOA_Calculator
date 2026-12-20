// Sheets for the shot inputs: conditions, angle (with the phone level),
// bearing (with the compass), wind, moving target, distance and rifle choice.

import { h, icon, setText, fixed, int, ago, signed, fill } from '../ui/dom.js';
import { tapHaptic } from '../ui/haptics.js';
import { openSheet, segmented, toast } from '../ui/sheet.js';
import { editNumber } from '../ui/numberSheet.js';
import { store, activeRifle } from '../store.js';
import { airInfo, stationPressure, seaLevelPressure, ammoFor, ammoLabel } from '../calc.js';
import { stationFromSeaLevel, seaLevelFromStation } from '../engine/atmosphere.js';
import { clockText } from '../engine/units.js';
import { refreshConditions, applyStandardAtmosphere, applyWeatherWind, declinationHere, relativeWind } from '../actions.js';
import { requestOrientation, watchOrientation, orientationSupported, sensorsAllowed } from '../sensors/orientation.js';

const HTTPS_ONLY = 'Motion and compass only work when the app is opened from an https:// address.';
import { openRifleEditor } from './rifles.js';
import { learnBlock, explain } from './learn.js';

const env = () => store.get().env;
const shot = () => store.get().shot;

function setEnv(fn) {
  store.update((s) => { fn(s.env); s.env.source = 'manual'; s.env.updatedAt = Date.now(); });
}

// ---------- single values ----------

export function editTemperature() {
  editNumber({
    title: 'Temperature',
    value: env().tempF,
    unit: '°F',
    min: -40, max: 130, step: 1,
    spacing: 12, labelStep: 10, majorStep: 10, midStep: 5,
    presets: [{ label: '0°', value: 0 }, { label: '32°', value: 32 }, { label: '59° std', value: 59 }, { label: '80°', value: 80 }, { label: '100°', value: 100 }],
    hint: 'Air temperature at the firing line. Also sets powder temperature for MV sensitivity.',
    learn: learnBlock('temp'),
    onSave: (v) => setEnv((e) => { e.tempF = v; }),
  });
}

export function editHumidity() {
  editNumber({
    title: 'Relative humidity',
    value: env().humidity,
    unit: '%',
    min: 0, max: 100, step: 1,
    spacing: 12, labelStep: 10, majorStep: 10, midStep: 5,
    presets: [0, 25, 50, 75, 100].map((v) => ({ label: `${v}%`, value: v })),
    hint: 'Humid air is lighter than dry air. Effect is small: a few inches at 1000 yd.',
    learn: learnBlock('humidity'),
    onSave: (v) => setEnv((e) => { e.humidity = v; }),
  });
}

export function editAltitude() {
  editNumber({
    title: 'Altitude',
    value: env().altitudeFt,
    unit: 'ft',
    min: -1500, max: 15000, step: 10, decimals: 0,
    spacing: 10, labelStep: 100, majorStep: 100, midStep: 50,
    label: (v) => int(v),
    format: (v) => int(v),
    presets: [0, 1000, 2500, 5000, 7500, 10000].map((v) => ({ label: int(v), value: v })),
    hint: env().pressureType === 'sealevel'
      ? 'Converts your sea-level pressure to station pressure — keep it accurate.'
      : 'With station pressure, altitude only fine-tunes gravity. Density comes from pressure and temperature.',
    learn: learnBlock('altitude'),
    onSave: (v) => setEnv((e) => { e.altitudeFt = v; }),
  });
}

export function editPressure() {
  const e0 = env();
  let type = e0.pressureType === 'sealevel' ? 'sealevel' : 'station';
  const equiv = h('div', { class: 'num__equiv' });
  const paintEquiv = (v) => {
    const alt = Number(env().altitudeFt) || 0;
    if (!Number.isFinite(v)) { setText(equiv, ''); return; }
    setText(equiv, type === 'sealevel'
      ? `= ${fixed(stationFromSeaLevel(v, alt), 2)} inHg station at ${int(alt)} ft`
      : `= ${fixed(seaLevelFromStation(v, alt), 2)} inHg sea-level at ${int(alt)} ft`);
  };
  editNumber({
    title: 'Pressure',
    value: e0.pressureInHg,
    unit: 'inHg',
    min: 15, max: 32.5, step: 0.01,
    spacing: 8, labelStep: 0.1, majorStep: 0.1, midStep: 0.05,
    label: (v) => fixed(v, 1),
    presets: [{ label: '29.92 std', value: 29.92 }],
    hint: 'STATION is the absolute pressure where you stand (Kestrel “station”). SEA LEVEL is the weather-report value; it is converted with your altitude.',
    learn: learnBlock('pressure'),
    onInput: paintEquiv,
    extra: (api) => {
      const seg = segmented([{ value: 'station', label: 'Station' }, { value: 'sealevel', label: 'Sea level' }], type, (next) => {
        if (next === type) return;
        const alt = Number(env().altitudeFt) || 0;
        const v = api.value;
        type = next;
        if (Number.isFinite(v)) api.setValue(next === 'sealevel' ? seaLevelFromStation(v, alt) : stationFromSeaLevel(v, alt));
        paintEquiv(api.value);
      }, { label: 'Pressure type' });
      return h('div', { class: 'num__extra' }, seg, equiv);
    },
    onSave: (v) => setEnv((e) => { e.pressureInHg = v; e.pressureType = type; }),
  });
}

// ---------- full conditions sheet ----------

function infoRow(label, value, unit, onClick, note) {
  const inner = [
    h('span', { class: 'row__label' }, label, note ? h('span', { class: 'row__note' }, note) : null),
    h('span', { class: 'row__value' }, value, unit ? h('span', { class: 'row__unit' }, unit) : null),
  ];
  return onClick
    ? h('button', { class: 'row row--btn', type: 'button', onclick: onClick }, ...inner, icon('right', 'row__chev'))
    : h('div', { class: 'row' }, ...inner);
}

export function openEnvSheet() {
  const status = h('div', { class: 'env__status' });
  const content = h('div', { class: 'env' });
  const daLearn = learnBlock('da'); // kept across re-renders so it stays open
  const updateBtn = h('button', { class: 'btn btn--primary btn--block', type: 'button', onclick: doUpdate },
    icon('pin'), h('span', null, 'Update from location + weather'));

  async function doUpdate() {
    updateBtn.disabled = true;
    try {
      const r = await refreshConditions((m) => setText(status, m));
      setText(status, r.ok ? 'Updated from Open-Meteo.' : `Location updated. ${r.message || ''}`);
    } catch (err) {
      setText(status, err.message || 'Could not update conditions.');
    } finally {
      updateBtn.disabled = false;
    }
  }

  function render() {
    const s = store.get();
    const e = s.env;
    const air = airInfo(e);
    const sourceText = {
      weather: 'Weather (Open-Meteo)', gps: 'GPS', manual: 'Entered by hand', standard: 'Standard atmosphere',
    }[e.source] || 'Entered by hand';
    const decl = declinationHere();
    const w = e.weather;
    const bearing = s.shot.azimuthDeg;
    fill(content,
      h('div', { class: 'group' },
        infoRow('Temperature', int(e.tempF), '°F', editTemperature),
        infoRow('Pressure', fixed(Number(e.pressureInHg), 2), 'inHg', editPressure, e.pressureType === 'sealevel' ? 'Sea level (weather report)' : 'Station (absolute)'),
        infoRow('Humidity', int(e.humidity), '%', editHumidity),
        infoRow('Altitude', int(e.altitudeFt), 'ft', editAltitude)),
      h('p', { class: 'micro env__source' },
        // Open-Meteo's CC BY 4.0 licence asks for this credit beside the data.
        e.source === 'weather'
          ? h('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener' }, 'Weather data by Open-Meteo.com')
          : sourceText,
        e.updatedAt ? (ago(e.updatedAt) === 'now' ? ' · just now' : ` · ${ago(e.updatedAt)} ago`) : null),
      h('div', { class: 'readings' },
        reading('Density altitude', int(air.densityAltitudeFt), 'ft', 'da'),
        reading('Air density', fixed(air.densityRatio * 100, 1), '% std', 'airDensity'),
        reading('Station', fixed(stationPressure(e), 2), 'inHg', 'pressure'),
        reading('Sea level', fixed(seaLevelPressure(e), 2), 'inHg', 'pressure'),
        reading('Speed of sound', int(air.soundFps), 'fps', 'soundSpeed'),
        reading('Density', fixed(air.density, 3), 'kg/m³', 'airDensity')),
      daLearn,
      h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => { applyStandardAtmosphere(); toast('Standard atmosphere at this altitude.'); } },
        'Standard atmosphere at this altitude'),
      h('h3', { class: 'section-title' }, 'Location & bearing'),
      h('div', { class: 'group' },
        infoRow('Latitude / longitude',
          Number.isFinite(e.latitudeDeg) ? `${fixed(e.latitudeDeg, 2)}, ${fixed(e.longitudeDeg, 2)}` : 'Not set', '', null,
          s.settings.corrections.coriolis ? 'Used for Coriolis and declination' : 'Coriolis is off in Settings'),
        infoRow('Shot bearing (true)', Number.isFinite(bearing) ? `${int(bearing)}°` : 'Not set', '', openBearingSheet,
          decl !== null ? `Magnetic declination ${signed(decl, 1)}°` : 'Adds Coriolis vertical and weather-wind direction')),
      w ? h('h3', { class: 'section-title' }, 'Weather wind') : null,
      w ? h('div', { class: 'group' },
        infoRow(`${fixed(w.windMph, 0)} mph from ${int(w.windFromDeg)}°`, `gusts ${fixed(w.gustMph, 0)}`, 'mph', null,
          Number.isFinite(bearing) ? `≈ ${clockText(relativeWind(w.windFromDeg, bearing))} o’clock on this bearing · measured 10 m up` : 'Measured 10 m above ground — usually more than at the bench'),
        h('div', { class: 'row row--actions' },
          h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { const r = applyWeatherWind(1); toast(r.message); } }, 'Apply'),
          h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { const r = applyWeatherWind(0.75); toast(`${r.message} (×0.75 for shooting height)`); } }, 'Apply ×0.75'))) : null,
    );
  }

  function reading(label, value, unit, key) {
    return h('button', { class: 'reading', type: 'button', onclick: () => explain(key, `${value} ${unit}`), 'aria-label': `${label} ${value} ${unit}. What is this?` },
      h('span', { class: 'micro' }, label), h('span', { class: 'reading__v' }, value, h('span', { class: 'reading__u' }, unit)));
  }

  render();
  const unsub = store.subscribe(render);
  openSheet({
    title: 'Conditions',
    body: h('div', null, updateBtn, status, content),
    full: true,
    onClose: unsub,
  });
}

// ---------- angle (inclinometer) ----------

export function openAngleSheet() {
  editNumber({
    title: 'Shooting angle',
    tone: 'angle',
    value: shot().lookAngleDeg,
    unit: '°',
    min: -60, max: 60, step: 0.5, decimals: 1,
    spacing: 12, labelStep: 5, majorStep: 5, midStep: 1,
    label: (v) => String(v),
    format: (v) => fixed(v, 1),
    presets: [-30, -15, 0, 15, 30].map((v) => ({ label: `${v > 0 ? '+' : ''}${v}°`, value: v })),
    hint: 'Line of sight to the target: + uphill, − downhill. Both hit high on a level-zeroed rifle.',
    learn: learnBlock('angle'),
    extra: (api) => levelPanel((deg) => api.setValue(Math.round(deg * 2) / 2), api),
    onSave: (v) => store.update((s) => { s.shot.lookAngleDeg = v; }),
  });
}

function levelPanel(onUse, api) {
  let stop = null;
  let mode = 'edge';
  let last = null;
  const live = h('span', { class: 'level__v' }, '—');
  const bubble = h('div', { class: 'level__bubble' });
  const useBtn = h('button', { class: 'btn btn--primary', type: 'button', disabled: true, onclick: () => { if (last !== null) onUse(last); } }, 'Use reading');
  const startBtn = h('button', { class: 'btn btn--ghost', type: 'button', onclick: start }, icon('level'), h('span', null, 'Measure with phone'));
  const modeSeg = segmented([{ value: 'edge', label: 'Top edge' }, { value: 'camera', label: 'Camera' }], mode, (m) => { mode = m; }, { label: 'Sighting method', small: true });
  const help = h('p', { class: 'note' }, 'Top edge: lay the phone on the scope or along the rail, top toward the target. Camera: hold it upright and point the back camera at the target.');
  const panel = h('div', { class: 'level' }, h('div', { class: 'level__row' }, startBtn, modeSeg), help);

  function start() {
    // requestPermission must run inside this tap on iOS
    requestOrientation().then((ok) => {
      if (!ok) {
        toast(!sensorsAllowed() ? HTTPS_ONLY
          : orientationSupported() ? 'Motion access was not allowed. iOS asks again after the app restarts.'
          : 'This device has no motion sensors.', { tone: 'warn', timeout: 5000 });
        return;
      }
      startBtn.replaceWith(h('div', { class: 'level__live' }, h('div', { class: 'level__gauge' }, bubble), live, useBtn));
      stop = watchOrientation((o) => {
        if (o.pitch === null) return;
        last = o.pitch;
        setText(live, `${o.pitch >= 0 ? '+' : ''}${fixed(o.pitch, 1)}°`);
        bubble.style.transform = `translateY(${Math.max(-40, Math.min(40, -o.pitch))}px)`;
        useBtn.disabled = false;
      }, { mode: () => mode });
    });
  }

  api.addCleanup(() => { if (stop) stop(); });
  return panel;
}

// ---------- bearing (compass) ----------

export function openBearingSheet() {
  const cur = shot().azimuthDeg;
  editNumber({
    title: 'Shot bearing',
    value: Number.isFinite(cur) ? cur : 0,
    unit: '° true',
    min: 0, max: 359, step: 1,
    spacing: 10, labelStep: 10, majorStep: 30, midStep: 5,
    label: (v) => ({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[v] ?? String(v)),
    presets: [{ label: 'N', value: 0 }, { label: 'E', value: 90 }, { label: 'S', value: 180 }, { label: 'W', value: 270 }],
    hint: 'True bearing from you to the target. Enables the vertical Coriolis term and turns weather wind into a clock direction.',
    allowEmpty: true,
    clearLabel: 'Clear bearing',
    extra: (api) => compassPanel((deg) => api.setValue(Math.round(deg) % 360), api),
    onSave: (v) => store.update((s) => { s.shot.azimuthDeg = v; }),
  });
}

function compassPanel(onUse, api) {
  let stop = null;
  let last = null;
  const decl = declinationHere();
  const live = h('span', { class: 'level__v' }, '—');
  const acc = h('span', { class: 'micro' }, '');
  const useBtn = h('button', { class: 'btn btn--primary', type: 'button', disabled: true, onclick: () => { if (last !== null) onUse(last); } }, 'Use heading');
  const startBtn = h('button', { class: 'btn btn--ghost', type: 'button', onclick: start }, icon('compass'), h('span', null, 'Measure with compass'));
  const note = h('p', { class: 'note' }, decl === null
    ? 'Lay the phone flat, top toward the target. Without a location the heading stays magnetic — update conditions first for true north.'
    : `Lay the phone flat, top toward the target. Declination here: ${signed(decl, 1)}° (WMM2025), applied automatically.`);
  const panel = h('div', { class: 'level' }, startBtn, note);

  function start() {
    requestOrientation().then((ok) => {
      if (!ok) { toast(sensorsAllowed() ? 'Compass access was not allowed.' : HTTPS_ONLY, { tone: 'warn', timeout: 5000 }); return; }
      startBtn.replaceWith(h('div', { class: 'level__live' }, live, acc, useBtn));
      stop = watchOrientation((o) => {
        if (o.heading === null) { setText(live, 'No compass'); return; }
        const t = decl === null ? o.heading : (o.heading + decl + 360) % 360;
        last = t;
        setText(live, `${int(t)}°${decl === null ? ' mag' : ''}`);
        setText(acc, Number.isFinite(o.accuracy) ? `±${int(o.accuracy)}°` : '');
        useBtn.disabled = false;
      });
    });
  }
  api.addCleanup(() => { if (stop) stop(); });
  return panel;
}

// ---------- wind ----------

export function openWindSheet() {
  editNumber({
    title: 'Wind',
    tone: 'wind',
    value: shot().windMph,
    unit: 'mph',
    min: 0, max: 40, step: 0.5, decimals: 1,
    spacing: 14, labelStep: 1, majorStep: 1, midStep: 0,
    label: (v) => String(v),
    format: (v) => fixed(v, 1),
    presets: [0, 2.5, 5, 7.5, 10, 15, 20].map((v) => ({ label: String(v), value: v })),
    hint: 'Average wind speed across the range. Set the direction on the clock below.',
    learn: learnBlock('wind'),
    extra: () => {
      const grid = h('div', { class: 'clockgrid', role: 'radiogroup', 'aria-label': 'Wind direction' });
      const paint = () => {
        const cur = shot().windFromDeg;
        for (const b of grid.children) b.classList.toggle('is-on', Number(b.dataset.deg) === cur);
      };
      for (let hr = 1; hr <= 12; hr++) {
        const deg = (hr % 12) * 30;
        const b = h('button', {
          class: 'clockgrid__btn',
          type: 'button',
          style: { '--a': `${deg}deg` },
          onclick: () => { store.update((s) => { s.shot.windFromDeg = deg; }); paint(); },
        }, String(hr));
        b.dataset.deg = String(deg);
        grid.appendChild(b);
      }
      grid.querySelectorAll('button').forEach(tapHaptic);
      grid.appendChild(h('div', { class: 'clockgrid__center' }, h('span', { class: 'micro' }, 'From')));
      paint();
      const w = env().weather;
      return h('div', { class: 'num__extra' }, grid,
        w ? h('button', {
          class: 'btn btn--ghost btn--block',
          type: 'button',
          onclick: () => { const r = applyWeatherWind(1); toast(r.message); paint(); },
        }, icon('wind'), h('span', null, `Use weather: ${fixed(w.windMph, 0)} mph from ${int(w.windFromDeg)}°`)) : null);
    },
    onSave: (v) => store.update((s) => { s.shot.windMph = v; }),
  });
}

// ---------- moving target ----------

export function openTargetSheet() {
  const cur = shot().targetSpeedMph || 0;
  let dir = cur < 0 ? -1 : 1;
  editNumber({
    title: 'Moving target',
    value: Math.abs(cur),
    unit: 'mph',
    min: 0, max: 30, step: 0.5, decimals: 1,
    spacing: 14, labelStep: 1, majorStep: 5, midStep: 1,
    label: (v) => String(v),
    format: (v) => fixed(v, 1),
    presets: [{ label: 'Off', value: 0 }, { label: '2 walk', value: 2 }, { label: '3', value: 3 }, { label: '5', value: 5 }, { label: '8 trot', value: 8 }, { label: '15 run', value: 15 }],
    hint: 'Crossing speed of the target. Lead is the hold in the direction it moves.',
    learn: learnBlock('lead'),
    extra: () => h('div', { class: 'num__extra' }, segmented(
      [{ value: -1, label: '◂ Moving left' }, { value: 1, label: 'Moving right ▸' }], dir, (v) => { dir = v; }, { label: 'Target direction' })),
    onSave: (v) => store.update((s) => { s.shot.targetSpeedMph = v ? dir * v : 0; }),
  });
}

// ---------- distance ----------

export function openDistanceSheet() {
  const s0 = store.get();
  editNumber({
    title: 'Distance',
    value: s0.shot.distanceYd,
    unit: 'yd',
    min: 25, max: Math.max(3000, s0.settings.maxRangeYd), step: 1, decimals: 0,
    spacing: 9, labelStep: 50, majorStep: 50, midStep: 10,
    label: (v) => String(v),
    presets: s0.settings.distances.slice(0, 12).map((v) => ({ label: String(v), value: v })),
    hint: 'Line-of-sight distance from your rangefinder.',
    learn: learnBlock('distance'),
    extra: (api) => h('div', { class: 'num__extra' }, h('button', {
      class: 'btn btn--ghost btn--block',
      type: 'button',
      onclick: () => {
        const v = api.value;
        if (!Number.isFinite(v)) return;
        store.update((st) => {
          st.settings.distances = [...new Set([...st.settings.distances, Math.round(v)])].sort((a, b) => a - b);
        });
        toast(`${Math.round(v)} yd saved to quick distances.`);
      },
    }, icon('plus'), h('span', null, 'Save as quick distance'))),
    onSave: (v) => store.update((st) => {
      st.shot.distanceYd = v;
      if (v > st.settings.maxRangeYd) st.settings.maxRangeYd = Math.ceil(v / 100) * 100;
    }),
  });
}

// ---------- rifle switcher ----------

export function openRiflePicker() {
  const s = store.get();
  const list = h('div', { class: 'pick' },
    s.rifles.map((r) => {
      const a = ammoFor(r);
      return h('button', {
        class: `pick__item ${r.id === s.activeRifleId ? 'is-on' : ''}`,
        type: 'button',
        onclick: () => { store.update((st) => { st.activeRifleId = r.id; }); sheet.close(); },
      },
      h('span', { class: 'pick__label' }, r.name || 'Rifle'),
      h('span', { class: 'pick__detail' }, `${ammoLabel(a)} · ${int(r.mvFps)} fps · ${int(r.zeroRangeYd)} yd zero`),
      r.id === s.activeRifleId ? icon('check', 'pick__check') : null);
    }));
  const actions = h('div', { class: 'sheet-actions' },
    h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { sheet.close(); openRifleEditor(activeRifle().id); } }, icon('edit'), h('span', null, 'Edit current')),
    h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { sheet.close(); openRifleEditor(null); } }, icon('plus'), h('span', null, 'New rifle')));
  const sheet = openSheet({ title: 'Rifle', body: h('div', null, list, actions) });
}
