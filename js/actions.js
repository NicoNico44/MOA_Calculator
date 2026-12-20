// Actions shared by several screens: pull conditions from GPS + weather,
// apply the weather wind to the shot, reset to the standard atmosphere.

import { store } from './store.js';
import { getPosition } from './sensors/geo.js';
import { fetchWeather } from './sensors/weather.js';
import { mToFt } from './engine/units.js';
import { standardPressureAt, standardTempAt } from './engine/atmosphere.js';
import { magneticDeclination } from './sensors/declination.js';

let busy = null;
const busyListeners = new Set();

/** Subscribe to "conditions are updating" (true/false), e.g. for a spinner. */
export function onConditionsBusy(fn) {
  busyListeners.add(fn);
  return () => busyListeners.delete(fn);
}
function setBusy(v) {
  for (const fn of busyListeners) {
    try { fn(v); } catch (e) { console.error(e); }
  }
}

/**
 * Locate the phone and fetch current weather. Open-Meteo computes surface
 * (station) pressure for the elevation we send: the phone's GPS altitude when
 * its vertical accuracy is within 30 m (rounded to 10 m), otherwise its own
 * terrain model at the rounded coordinates — which can sit a few hundred feet
 * off in hilly country, since the coordinates are rounded to ~1 km. The stored
 * altitude is always the elevation the pressure belongs to, so the two agree.
 * Resolves to { ok, weather, position, message }.
 */
export function refreshConditions(onStatus = () => {}) {
  if (busy) return busy;
  setBusy(true);
  busy = (async () => {
    onStatus('Locating…');
    const pos = await getPosition();
    const gpsAltOk = Number.isFinite(pos.altitudeM) && Number.isFinite(pos.altitudeAccuracyM) && pos.altitudeAccuracyM <= 30;
    const lat = Math.round(pos.lat * 100) / 100;
    const lon = Math.round(pos.lon * 100) / 100;
    let weather = null;
    let weatherError = null;
    onStatus('Fetching weather…');
    try {
      weather = await fetchWeather({ lat: pos.lat, lon: pos.lon, elevationM: gpsAltOk ? Math.round(pos.altitudeM / 10) * 10 : null });
    } catch (e) {
      weatherError = e.message;
    }
    store.update((s) => {
      const env = s.env;
      env.latitudeDeg = lat;
      env.longitudeDeg = lon;
      if (weather) {
        env.tempF = Math.round(weather.tempF);
        env.humidity = Math.round(weather.humidity);
        env.pressureInHg = Math.round(weather.stationInHg * 100) / 100;
        env.pressureType = 'station';
        const alt = Number.isFinite(weather.elevationFt) ? weather.elevationFt : (gpsAltOk ? mToFt(pos.altitudeM) : null);
        if (Number.isFinite(alt)) env.altitudeFt = Math.round(alt / 10) * 10;
        env.source = 'weather';
        env.weather = {
          windMph: weather.windMph,
          windFromDeg: weather.windFromDeg,
          gustMph: weather.gustMph,
          time: weather.time,
          seaLevelInHg: weather.seaLevelInHg,
        };
      } else {
        if (gpsAltOk) env.altitudeFt = Math.round(mToFt(pos.altitudeM) / 10) * 10;
        env.source = 'gps';
      }
      env.updatedAt = Date.now();
    });
    return { ok: !!weather, weather, position: pos, message: weatherError };
  })();
  busy.then(() => {}, () => {}).finally(() => { busy = null; setBusy(false); });
  return busy;
}

const AUTO_MAX_AGE_MS = 15 * 60e3;   // weather older than this gets refreshed
const MANUAL_HOLD_MS = 3 * 3600e3;   // values typed in by hand are left alone this long

/**
 * Update conditions without a tap, when it is worth it: auto-update is on,
 * there is signal, the last weather is over 15 minutes old, nothing was typed
 * in (or set to standard) in the last 3 hours, and asking for the location
 * can't pop up a prompt the user never asked for (we wait for the first tap).
 * Quiet: on any failure the last values simply stay.
 */
export async function autoRefreshConditions() {
  const s = store.get();
  if (!s.settings.autoWeather || busy || !navigator.onLine) return null;
  const e = s.env;
  const age = e.updatedAt ? Date.now() - e.updatedAt : Infinity;
  if ((e.source === 'manual' || e.source === 'standard') && age < MANUAL_HOLD_MS) return null;
  if (e.source === 'weather' && age < AUTO_MAX_AGE_MS) return null;
  let permission = 'unknown';
  try { permission = (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { /* no Permissions API */ }
  if (permission === 'denied') return null;
  if (permission !== 'granted' && !Number.isFinite(e.latitudeDeg)) return null;
  try {
    return await refreshConditions();
  } catch {
    return null;
  }
}

/** ICAO standard day at the current altitude (dry air). */
export function applyStandardAtmosphere() {
  store.update((s) => {
    const alt = Number(s.env.altitudeFt) || 0;
    s.env.tempF = Math.round(standardTempAt(alt));
    s.env.pressureInHg = Math.round(standardPressureAt(alt) * 100) / 100;
    s.env.pressureType = 'station';
    s.env.humidity = 0;
    s.env.source = 'standard';
    s.env.updatedAt = Date.now();
  });
}

/**
 * Clock direction (0 = from the target) of a TRUE wind direction for a shot
 * fired on a TRUE bearing.
 */
export function relativeWind(windFromTrueDeg, shotBearingTrueDeg) {
  return ((windFromTrueDeg - shotBearingTrueDeg) % 360 + 360) % 360;
}

/** Apply the last weather wind to the shot. Needs the shot bearing for direction. */
export function applyWeatherWind(scale = 1) {
  const s = store.get();
  const w = s.env.weather;
  if (!w) return { ok: false, message: 'No weather wind yet — update conditions first.' };
  const speed = Math.round(w.windMph * scale * 2) / 2;
  const hasBearing = Number.isFinite(s.shot.azimuthDeg) && s.shot.azimuthDeg !== null;
  store.update((st) => {
    st.shot.windMph = Math.min(40, speed);
    if (hasBearing) {
      const rel = relativeWind(w.windFromDeg, st.shot.azimuthDeg);
      const snap = st.settings.windSnapDeg || 15;
      st.shot.windFromDeg = (Math.round(rel / snap) * snap) % 360;
    }
  });
  return {
    ok: true,
    direction: hasBearing,
    message: hasBearing ? 'Weather wind applied.' : 'Speed applied. Set the shot bearing to apply the direction too.',
  };
}

/** Declination (°, east positive) at the stored location, or null. */
export function declinationHere() {
  const { latitudeDeg, longitudeDeg } = store.get().env;
  if (!Number.isFinite(latitudeDeg) || !Number.isFinite(longitudeDeg)) return null;
  return magneticDeclination(latitudeDeg, longitudeDeg, 0);
}
