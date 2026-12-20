// Air model: density from station pressure, temperature and humidity (moist
// air as a mix of dry air and water vapour), speed of sound from the virtual
// temperature, and the ICAO standard atmosphere for pressure/altitude work.

export const STD_TEMP_F = 59;                 // 15 °C
export const STD_PRESSURE_INHG = 29.9212598;  // 1013.25 hPa
export const STD_DENSITY = 1.2250;            // kg/m³, ICAO sea level, dry air

const PA_PER_INHG = 3386.38866667;
const RD = 287.05287;      // J/(kg·K), dry air
const RV = 461.495;        // J/(kg·K), water vapour
const LAPSE = 0.0065;      // K/m, ICAO troposphere
const G0 = 9.80665;
const T0 = 288.15;
/** Exponent of the barometric formula, g/(R·L) ≈ 5.25588. */
export const BARO_EXP = G0 / (RD * LAPSE);
/** Temperature lapse per foot, K/ft. */
export const LAPSE_PER_FT = LAPSE * 0.3048;

/** Saturation vapour pressure over water (Pa), Arden Buck (1996). */
export function saturationVaporPressurePa(tC) {
  return 611.21 * Math.exp((18.678 - tC / 234.5) * (tC / (257.14 + tC)));
}

/**
 * State of the air at the shooter.
 * @param {{tempF:number, pressureInHg:number, humidity?:number}} a
 *   pressureInHg is STATION (absolute) pressure; humidity is relative, 0–100 %.
 */
export function airState({ tempF, pressureInHg, humidity = 0 }) {
  const tC = (tempF - 32) * 5 / 9;
  const tK = tC + 273.15;
  const p = pressureInHg * PA_PER_INHG;
  const rh = Math.min(100, Math.max(0, Number.isFinite(humidity) ? humidity : 0)) / 100;
  const e = Math.min(rh * saturationVaporPressurePa(tC), 0.99 * p);
  const density = (p - e) / (RD * tK) + e / (RV * tK);
  const tv = tK / (1 - (e / p) * (1 - RD / RV)); // virtual temperature
  const soundMs = Math.sqrt(1.4 * RD * tv);
  return {
    tempK: tK,
    pressurePa: p,
    vaporPa: e,
    density,
    densityRatio: density / STD_DENSITY,
    soundFps: soundMs / 0.3048,
  };
}

/** Station pressure from a sea-level-corrected (weather report) reading. */
export function stationFromSeaLevel(seaLevelInHg, altitudeFt) {
  const hM = altitudeFt * 0.3048;
  return seaLevelInHg * Math.pow(1 - (LAPSE * hM) / T0, BARO_EXP);
}

/** Sea-level-corrected pressure from a station reading. */
export function seaLevelFromStation(stationInHg, altitudeFt) {
  const hM = altitudeFt * 0.3048;
  return stationInHg / Math.pow(1 - (LAPSE * hM) / T0, BARO_EXP);
}

/** Standard-atmosphere pressure (inHg) at an altitude. */
export function standardPressureAt(altitudeFt) {
  return stationFromSeaLevel(STD_PRESSURE_INHG, altitudeFt);
}

/** Standard-atmosphere temperature (°F) at an altitude. */
export function standardTempAt(altitudeFt) {
  const tK = T0 - LAPSE * altitudeFt * 0.3048;
  return (tK - 273.15) * 9 / 5 + 32;
}

/** Altitude (ft) in the ICAO standard atmosphere that has this air density. */
export function densityAltitudeFt(density) {
  const ratio = density / STD_DENSITY;
  const hM = (T0 / LAPSE) * (1 - Math.pow(ratio, 1 / (BARO_EXP - 1)));
  return hM / 0.3048;
}
