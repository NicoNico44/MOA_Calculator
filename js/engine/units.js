// Unit constants and conversions. The engine works internally in feet, seconds,
// grains, inches of mercury and degrees Fahrenheit; everything user-facing goes
// through these helpers.

export const MOA_PER_RAD = 10800 / Math.PI; // true minutes of angle (1.047" @ 100 yd)
export const MIL_PER_RAD = 1000;            // milliradians
export const FT_PER_YD = 3;
export const IN_PER_FT = 12;
export const FPS_PER_MPH = 5280 / 3600;
export const M_PER_FT = 0.3048;
export const M_PER_YD = 0.9144;
export const HPA_PER_INHG = 33.8638866667;
export const GR_PER_LB = 7000;

export const fToC = (f) => (f - 32) * 5 / 9;
export const cToF = (c) => c * 9 / 5 + 32;
export const ftToM = (ft) => ft * M_PER_FT;
export const mToFt = (m) => m / M_PER_FT;
export const ydToM = (yd) => yd * M_PER_YD;
export const mToYd = (m) => m / M_PER_YD;
export const inHgToHpa = (p) => p * HPA_PER_INHG;
export const hpaToInHg = (p) => p / HPA_PER_INHG;
export const mphToFps = (v) => v * FPS_PER_MPH;
export const mphToMps = (v) => v * 0.44704;
export const mpsToMph = (v) => v / 0.44704;
export const kphToMph = (v) => v / 1.609344;
export const mphToKph = (v) => v * 1.609344;

/** Kinetic energy in ft·lbf from bullet weight (gr) and speed (ft/s). */
export const energyFtLb = (weightGr, vFps) => (weightGr * vFps * vFps) / (2 * GR_PER_LB * 32.17405);

export const radToMoa = (rad) => rad * MOA_PER_RAD;
export const radToMil = (rad) => rad * MIL_PER_RAD;
export const moaToMil = (moa) => (moa / MOA_PER_RAD) * MIL_PER_RAD;
export const milToMoa = (mil) => (mil / MIL_PER_RAD) * MOA_PER_RAD;

/** Convert an angle in MOA to the requested angular unit ('moa' | 'mil'). */
export function moaTo(moa, unit) {
  return unit === 'mil' ? moaToMil(moa) : moa;
}

/** Clock-face text for a wind direction in degrees (0 = 12 o'clock, clockwise). */
export function clockText(deg) {
  const d = ((deg % 360) + 360) % 360;
  let totalMin = Math.round((d / 30) * 60 / 5) * 5; // nearest 5 clock-minutes
  let h = Math.floor(totalMin / 60) % 12;
  const m = totalMin % 60;
  if (h === 0) h = 12;
  return `${h}:${String(m).padStart(2, '0')}`;
}
