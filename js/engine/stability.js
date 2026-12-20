// Spin-related corrections a point-mass model cannot derive on its own:
// Miller's gyroscopic stability, Litz's spin drift and crosswind jump.

/**
 * Miller twist-rule gyroscopic stability (Sg) with velocity and air corrections.
 * Returns null when any input needed for it is missing.
 */
export function millerStability({ weightGr, diameterIn, lengthIn, twistIn, mvFps, tempF = 59, pressureInHg = 29.92 }) {
  if (!(weightGr > 0 && diameterIn > 0 && lengthIn > 0 && twistIn > 0)) return null;
  const t = twistIn / diameterIn;  // twist in calibres per turn
  const l = lengthIn / diameterIn; // length in calibres
  let sg = (30 * weightGr) / (t * t * diameterIn ** 3 * l * (1 + l * l));
  sg *= Math.cbrt((mvFps > 0 ? mvFps : 2800) / 2800);
  sg *= ((tempF + 460) / 519) * (29.92 / pressureInHg);
  return sg;
}

/** Litz spin drift in inches (to the twist side) after `tof` seconds. */
export function spinDriftIn(sg, tof) {
  return 1.25 * (sg + 1.2) * Math.pow(Math.max(0, tof), 1.83);
}

/**
 * Litz crosswind aerodynamic jump, MOA of vertical impact shift per mph of
 * crosswind. For a right-hand twist a wind from the right lifts the impact.
 */
export function aeroJumpMoaPerMph(sg, lengthCal) {
  return 0.01 * sg - 0.0024 * lengthCal + 0.032;
}

/**
 * Rough bullet length (in) from weight and diameter, for when a manufacturer
 * does not publish it. Calibrated on Lapua/Sierra jacketed match bullets
 * (lead core ≈ 10.7 g/cm³ filling ≈ 67 % of the bounding cylinder).
 * Monolithic copper bullets are longer: pass density ≈ 8.9.
 */
export function estimateLengthIn(weightGr, diameterIn, density = 10.7, fill = 0.67) {
  if (!(weightGr > 0 && diameterIn > 0)) return null;
  const grams = weightGr * 0.06479891;
  const dCm = diameterIn * 2.54;
  const lenCm = grams / density / (fill * Math.PI * dCm * dCm / 4);
  return lenCm / 2.54;
}

/** Twist rate (in/turn) needed for a target Sg, by inverting the Miller rule. */
export function twistForStability(targetSg, { weightGr, diameterIn, lengthIn, mvFps, tempF = 59, pressureInHg = 29.92 }) {
  const sg1 = millerStability({ weightGr, diameterIn, lengthIn, twistIn: 1, mvFps, tempF, pressureInHg });
  if (!sg1 || !(targetSg > 0)) return null;
  // Sg ∝ 1/twist², so twist = sqrt(sg1 / target)
  return Math.sqrt(sg1 / targetSg);
}
