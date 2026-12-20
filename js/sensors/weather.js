// Current conditions from Open-Meteo (free, no key, CORS-enabled).
// We ask for SURFACE pressure — the absolute pressure at the ground — which
// is what drives air density. The sea-level figure a weather report shows is
// corrected to sea level and would be wrong by ~1 inHg per 1000 ft.
//
// Privacy: coordinates are rounded to 0.01° (about 1 km) and the optional
// elevation to 10 m before they leave the phone, and the request only happens
// when the user asks for it.

import { hpaToInHg, mToFt } from '../engine/units.js';

const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';

export class WeatherError extends Error {}

function timeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

/**
 * @param {{lat:number, lon:number, elevationM?:number|null}} where
 * @returns {Promise<{tempF:number, humidity:number, stationInHg:number, seaLevelInHg:number,
 *   windMph:number, windFromDeg:number, gustMph:number, elevationFt:number, time:string}>}
 */
export async function fetchWeather({ lat, lon, elevationM = null }) {
  if (!navigator.onLine) throw new WeatherError('No connection — weather needs the internet. Enter conditions by hand or from a Kestrel.');
  const params = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lon.toFixed(2),
    current: 'temperature_2m,relative_humidity_2m,surface_pressure,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    timezone: 'GMT',
  });
  // Surface pressure is computed for this elevation (default: a 90 m terrain model).
  if (Number.isFinite(elevationM)) params.set('elevation', String(Math.round(elevationM)));
  let res;
  try {
    res = await fetch(`${ENDPOINT}?${params}`, { signal: timeoutSignal(12000), cache: 'no-store' });
  } catch (e) {
    throw new WeatherError(e && e.name === 'TimeoutError' ? 'Weather service timed out.' : 'Could not reach the weather service.');
  }
  if (!res.ok) throw new WeatherError(`Weather service error (${res.status}).`);
  const j = await res.json();
  const c = j && j.current;
  if (!c || !Number.isFinite(c.surface_pressure) || !Number.isFinite(c.temperature_2m)) {
    throw new WeatherError('Weather service returned incomplete data.');
  }
  return {
    tempF: c.temperature_2m,
    humidity: c.relative_humidity_2m,
    stationInHg: hpaToInHg(c.surface_pressure),
    seaLevelInHg: Number.isFinite(c.pressure_msl) ? hpaToInHg(c.pressure_msl) : null,
    windMph: c.wind_speed_10m,
    windFromDeg: c.wind_direction_10m,
    gustMph: c.wind_gusts_10m,
    elevationFt: Number.isFinite(j.elevation) ? mToFt(j.elevation) : null,
    time: c.time,
  };
}
