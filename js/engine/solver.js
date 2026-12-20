// Point-mass (3-DOF) exterior ballistics solver.
//
// Integrates drag + gravity (+ Coriolis) with 4th-order Runge–Kutta in a
// ground-fixed frame: x horizontal downrange, y up, z to the shooter's right.
// The sight is the origin; the bore sits one sight-height below the line of
// sight. Drag uses a standard drag function scaled by the ballistic
// coefficient, or a projectile's own measured Cd curve. Air density and the
// speed of sound follow the standard lapse rate as the bullet climbs or falls.
// Spin drift and crosswind jump (Litz) are added in closed form at output,
// and the rifle is zeroed by solving the same model backwards.

import { standardCurve, customCurve } from './drag.js';
import { airState, densityAltitudeFt, LAPSE_PER_FT, BARO_EXP } from './atmosphere.js';
import { millerStability, spinDriftIn, aeroJumpMoaPerMph, estimateLengthIn } from './stability.js';
import { MOA_PER_RAD, FPS_PER_MPH, energyFtLb } from './units.js';

/** (π/8)·ρ₀/144 with ρ₀ = 0.0764742 lb/ft³: drag in ft/s² for a BC in lb/in². */
const PIR = 2.08551e-4;
const OMEGA = 7.2921159e-5; // Earth rotation, rad/s
const G_STD = 9.80665 / 0.3048;
const DENSITY_EXP = BARO_EXP - 1;
const DEG = Math.PI / 180;

export class SolverError extends Error {}

/** Normal gravity (ft/s²) at a latitude and altitude (WGS-84 / free-air). */
export function localGravity(latDeg, altFt = 0) {
  if (!Number.isFinite(latDeg)) return G_STD;
  const s = Math.sin(latDeg * DEG);
  const s2 = Math.sin(2 * latDeg * DEG);
  const g = 9.780327 * (1 + 0.0053024 * s * s - 0.0000058 * s2 * s2) - 3.086e-6 * altFt * 0.3048;
  return g / 0.3048;
}

/**
 * Drag per unit BC as a function of Mach: Cd(M) / BC(M) in in²/lb.
 * Supports a single BC, a Mach-banded BC (bcPoints: [[mach, bc], …], linear
 * between knots and flat beyond them), or the projectile's own Cd curve.
 */
function dragSetup(bullet) {
  if (!bullet) throw new SolverError('Choose ammunition for this rifle.');
  if (bullet.dragModel === 'CUSTOM') {
    const curve = bullet.curve;
    if (!curve || !curve.mach || curve.mach.length < 2) throw new SolverError('This ammunition has no drag curve.');
    const dRef = curve.refDiameterIn || bullet.diameterIn;
    if (!(bullet.weightGr > 0 && dRef > 0)) throw new SolverError('A drag curve needs the bullet weight and diameter.');
    const cdf = customCurve(curve);
    const inv = (dRef * dRef * 7000) / bullet.weightGr; // 1 / sectional density
    return (M) => cdf(M) * inv;
  }
  const cdf = standardCurve(bullet.dragModel || 'G7');
  const knots = Array.isArray(bullet.bcPoints)
    ? bullet.bcPoints.map(([m, b]) => [Number(m), Number(b)]).filter(([m, b]) => m >= 0 && b > 0).sort((a, b) => a[0] - b[0])
    : [];
  if (knots.length >= 2) {
    const last = knots.length - 1;
    return (M) => {
      let bc;
      if (M <= knots[0][0]) bc = knots[0][1];
      else if (M >= knots[last][0]) bc = knots[last][1];
      else {
        let i = 0;
        while (M > knots[i + 1][0]) i++;
        const f = (M - knots[i][0]) / (knots[i + 1][0] - knots[i][0]);
        bc = knots[i][1] + f * (knots[i + 1][1] - knots[i][1]);
      }
      return cdf(M) / bc;
    };
  }
  if (!(bullet.bc > 0)) throw new SolverError('Ballistic coefficient must be greater than zero.');
  const inv = 1 / bullet.bc;
  return (M) => cdf(M) * inv;
}

/**
 * Integrate one trajectory and sample it every `sampleFt` of line-of-sight
 * distance. Returned y is measured perpendicular to the line of sight.
 */
function fly(c) {
  const { drag, v0, sightFt, look, bore, densityRatio, soundFps, tempK, g, maxFt, sampleFt } = c;
  const yaw = c.yaw || 0;
  const stepFt = c.stepFt || 1.5;
  const lapse = c.lapse !== false;
  const wx = c.wind ? c.wind[0] : 0;
  const wz = c.wind ? c.wind[2] : 0;
  const om = c.omega;
  const ox = om ? om[0] : 0;
  const oy = om ? om[1] : 0;
  const oz = om ? om[2] : 0;

  const cosL = Math.cos(look);
  const sinL = Math.sin(look);
  const n = Math.floor(maxFt / sampleFt + 1e-9) + 1;
  const R = new Float64Array(n);
  const Y = new Float64Array(n);
  const Z = new Float64Array(n);
  const V = new Float64Array(n);
  const T = new Float64Array(n);
  const M = new Float64Array(n);

  let ax = 0;
  let ay = 0;
  let az = 0;
  const acc = (vx, vy, vz, yy) => {
    const rx = vx - wx;
    const rz = vz - wz;
    const vr = Math.sqrt(rx * rx + vy * vy + rz * rz);
    let dr = densityRatio;
    let cs = soundFps;
    if (lapse) {
      const tr = 1 - (LAPSE_PER_FT * yy) / tempK;
      dr *= Math.pow(tr, DENSITY_EXP);
      cs *= Math.sqrt(tr);
    }
    const k = dr * PIR * drag(vr / cs) * vr;
    ax = -k * rx;
    ay = -k * vy - g;
    az = -k * rz;
    if (om) { // Coriolis: a = −2 Ω × v
      ax -= 2 * (oy * vz - oz * vy);
      ay -= 2 * (oz * vx - ox * vz);
      az -= 2 * (ox * vy - oy * vx);
    }
  };

  let x = sightFt * sinL;
  let y = -sightFt * cosL;
  let z = 0;
  const el = look + bore;
  let vx = v0 * Math.cos(el) * Math.cos(yaw);
  let vy = v0 * Math.sin(el);
  let vz = v0 * Math.cos(el) * Math.sin(yaw);
  let t = 0;

  R[0] = 0;
  Y[0] = -x * sinL + y * cosL;
  Z[0] = 0;
  V[0] = v0;
  T[0] = 0;
  M[0] = v0 / soundFps;
  let k = 1;
  let s0 = x * cosL + y * sinL;
  let yl0 = Y[0];
  let z0 = 0;
  let sp0 = v0;
  let t0 = 0;
  let steps = 0;

  while (k < n) {
    const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (sp < 50 || vx < 10 || t > 90 || ++steps > 2e6) break;
    const dt = stepFt / sp;
    const h2 = dt / 2;

    acc(vx, vy, vz, y);
    const a1x = ax, a1y = ay, a1z = az;
    const v2x = vx + a1x * h2, v2y = vy + a1y * h2, v2z = vz + a1z * h2;
    acc(v2x, v2y, v2z, y + vy * h2);
    const a2x = ax, a2y = ay, a2z = az;
    const v3x = vx + a2x * h2, v3y = vy + a2y * h2, v3z = vz + a2z * h2;
    acc(v3x, v3y, v3z, y + v2y * h2);
    const a3x = ax, a3y = ay, a3z = az;
    const v4x = vx + a3x * dt, v4y = vy + a3y * dt, v4z = vz + a3z * dt;
    acc(v4x, v4y, v4z, y + v3y * dt);

    const d6 = dt / 6;
    x += d6 * (vx + 2 * v2x + 2 * v3x + v4x);
    y += d6 * (vy + 2 * v2y + 2 * v3y + v4y);
    z += d6 * (vz + 2 * v2z + 2 * v3z + v4z);
    vx += d6 * (a1x + 2 * a2x + 2 * a3x + ax);
    vy += d6 * (a1y + 2 * a2y + 2 * a3y + ay);
    vz += d6 * (a1z + 2 * a2z + 2 * a3z + az);
    t += dt;

    const s1 = x * cosL + y * sinL;
    const yl1 = -x * sinL + y * cosL;
    const sp1 = Math.sqrt(vx * vx + vy * vy + vz * vz);
    while (k < n && s1 >= k * sampleFt) {
      const S = k * sampleFt;
      const f = (S - s0) / (s1 - s0);
      R[k] = S;
      Y[k] = yl0 + f * (yl1 - yl0);
      Z[k] = z0 + f * (z - z0);
      V[k] = sp0 + f * (sp1 - sp0);
      T[k] = t0 + f * (t - t0);
      M[k] = V[k] / soundFps;
      k++;
    }
    if (yl1 < -30000) break;
    s0 = s1;
    yl0 = yl1;
    z0 = z;
    sp0 = sp1;
    t0 = t;
  }
  return { n: k, sampleFt, R, Y, Z, V, T, M };
}

function num(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

function normalizeAir(a) {
  const src = a || {};
  return {
    tempF: num(src.tempF, 59),
    pressureInHg: num(src.pressureInHg, 29.92),
    humidity: num(src.humidity, 0),
    altitudeFt: num(src.altitudeFt, 0),
  };
}

/**
 * Solve a shot.
 *
 * @param {object} input
 * @param {object} input.bullet  { weightGr, diameterIn, lengthIn?, bc, dragModel: 'G1'|'G7'|…|'CUSTOM', curve? }
 * @param {number} input.mvFps   muzzle velocity at mvTempRefF
 * @param {number} [input.mvTempSens] fps per °F of powder temperature (0 = off)
 * @param {number} [input.mvTempRefF]  temperature the MV was measured at
 * @param {number} input.sightHeightIn
 * @param {number} input.zeroRangeYd
 * @param {number} [input.twistIn]   inches per turn
 * @param {'R'|'L'} [input.twistDir]
 * @param {object} input.atmosphere  { tempF, pressureInHg (station), humidity, altitudeFt }
 * @param {object} [input.zeroAtmosphere] conditions the rifle was zeroed in (default: current)
 * @param {object} [input.wind]  { speedMph, fromDeg } — fromDeg clockwise from the target (90 = from the right)
 * @param {number} [input.lookAngleDeg] line-of-sight incline, + uphill
 * @param {number} [input.latitudeDeg]
 * @param {number} [input.azimuthDeg]  true bearing of the shot
 * @param {number} [input.elevOffsetMoa] constant elevation correction added to every solution
 * @param {number} [input.windOffsetMoa] constant windage correction (+ right)
 * @param {number} [input.targetSpeedMph] crossing target speed (+ moving right)
 * @param {object} [input.options] { spinDrift, aeroJump, coriolis, lapse } (all default true)
 * @param {number} [input.bcScale] multiplies the BC (1 = as published); set by truing
 * @param {number} [input.maxRangeYd]
 */
export function solveTrajectory(input) {
  const bullet = input.bullet;
  const bcScale = num(input.bcScale, 1);
  if (!(bcScale > 0.3 && bcScale < 3)) throw new SolverError('BC scale must be between 0.3 and 3.');
  const dragRaw = dragSetup(bullet);
  const drag = bcScale === 1 ? dragRaw : (M) => dragRaw(M) / bcScale;
  const opt = { spinDrift: true, zeroSpinDrift: true, aeroJump: true, coriolis: true, lapse: true, ...(input.options || {}) };

  const atm = normalizeAir(input.atmosphere);
  const zAtm = input.zeroAtmosphere ? normalizeAir(input.zeroAtmosphere) : atm;
  const air = airState(atm);
  const zAir = input.zeroAtmosphere ? airState(zAtm) : air;

  const sens = num(input.mvTempSens, 0);
  const refT = num(input.mvTempRefF, 59);
  const mv = num(input.mvFps, 0);
  const mvShot = mv + sens * (atm.tempF - refT);
  const mvZero = mv + sens * (zAtm.tempF - refT);
  if (!(mvShot > 100) || !(mvZero > 100)) throw new SolverError('Muzzle velocity is missing or too low.');

  const sightFt = num(input.sightHeightIn, 1.5) / 12;
  const zeroFt = num(input.zeroRangeYd, 100) * 3;
  if (!(zeroFt > 0)) throw new SolverError('Zero range must be greater than zero.');

  const lat = Number.isFinite(input.latitudeDeg) ? input.latitudeDeg : NaN;
  const g = localGravity(lat, atm.altitudeFt);
  const gZero = localGravity(lat, zAtm.altitudeFt);

  const base = { drag, sightFt, lapse: opt.lapse, stepFt: input.stepFt || 1.5 };

  // ---- zero: bore angle that puts the bullet on the line of sight at the zero range
  let bore = Math.atan2(sightFt, zeroFt);
  let tofZero = 0;
  let converged = false;
  for (let i = 0; i < 40; i++) {
    const tr = fly({
      ...base, v0: mvZero, look: 0, bore, g: gZero,
      densityRatio: zAir.densityRatio, soundFps: zAir.soundFps, tempK: zAir.tempK,
      maxFt: zeroFt, sampleFt: zeroFt,
    });
    if (tr.n < 2) throw new SolverError('This load cannot reach the zero range.');
    tofZero = tr.T[1];
    const err = -tr.Y[1];
    if (Math.abs(err) < 1e-6) { converged = true; break; }
    bore += Math.atan2(err, zeroFt);
  }
  if (!converged) throw new SolverError('Could not find a zero for this rifle.');

  // ---- stability and spin effects
  const twistIn = num(input.twistIn, 0);
  const twistSign = input.twistDir === 'L' ? -1 : 1;
  let lengthIn = num(bullet.lengthIn, 0);
  let lengthEstimated = false;
  if (!(lengthIn > 0)) {
    lengthIn = estimateLengthIn(bullet.weightGr, bullet.diameterIn) || 0;
    lengthEstimated = lengthIn > 0;
  }
  const sgArgs = { weightGr: bullet.weightGr, diameterIn: bullet.diameterIn, lengthIn, twistIn };
  const sg = millerStability({ ...sgArgs, mvFps: mvShot, tempF: atm.tempF, pressureInHg: atm.pressureInHg });
  const sgZero = millerStability({ ...sgArgs, mvFps: mvZero, tempF: zAtm.tempF, pressureInHg: zAtm.pressureInHg });
  const spinOn = !!(opt.spinDrift && sg && sgZero);
  // The zero absorbs the spin drift present at the zero range (you dialled it out when zeroing).
  const spinZeroIn = spinOn && opt.zeroSpinDrift ? spinDriftIn(sgZero, tofZero) : 0;

  // ---- wind (relative to the line of fire), Coriolis
  const windMph = Math.max(0, num(input.wind?.speedMph, 0));
  const windFrom = num(input.wind?.fromDeg, 0) * DEG;
  const windFps = windMph * FPS_PER_MPH;
  const wind = windFps > 0 ? [-windFps * Math.cos(windFrom), 0, -windFps * Math.sin(windFrom)] : null;
  const crossMph = windMph * Math.sin(windFrom); // + = from the right
  const headMph = windMph * Math.cos(windFrom);  // + = into the shooter's face

  let omega = null;
  if (opt.coriolis && Number.isFinite(lat)) {
    const la = lat * DEG;
    if (Number.isFinite(input.azimuthDeg)) {
      const az = input.azimuthDeg * DEG;
      omega = [OMEGA * Math.cos(la) * Math.cos(az), OMEGA * Math.sin(la), -OMEGA * Math.cos(la) * Math.sin(az)];
    } else {
      omega = [0, OMEGA * Math.sin(la), 0]; // horizontal deflection only
    }
  }

  const ajMoa = opt.aeroJump && sg && lengthIn > 0 && bullet.diameterIn > 0
    ? aeroJumpMoaPerMph(sg, lengthIn / bullet.diameterIn) * crossMph * twistSign
    : 0;

  const look = num(input.lookAngleDeg, 0) * DEG;
  const maxRangeYd = Math.max(10, num(input.maxRangeYd, 2000));
  const data = fly({
    ...base, v0: mvShot, look, bore, g, wind, omega,
    densityRatio: air.densityRatio, soundFps: air.soundFps, tempK: air.tempK,
    maxFt: maxRangeYd * 3, sampleFt: 3,
  });

  const elevOffset = num(input.elevOffsetMoa, 0);
  const windOffset = num(input.windOffsetMoa, 0);
  const targetFps = num(input.targetSpeedMph, 0) * FPS_PER_MPH;

  let transonicYd = null;
  let subsonicYd = null;
  for (let i = 1; i < data.n; i++) {
    if (transonicYd === null && data.M[i] < 1.2) transonicYd = i;
    if (data.M[i] < 1.0) { subsonicYd = i; break; }
  }

  const meta = {
    mvFps: mvShot,
    mvZeroFps: mvZero,
    zeroAngleMoa: bore * MOA_PER_RAD,
    tofZero,
    sg,
    lengthIn,
    lengthEstimated,
    density: air.density,
    densityRatio: air.densityRatio,
    densityAltitudeFt: densityAltitudeFt(air.density),
    soundFps: air.soundFps,
    gravity: g,
    crossMph,
    headMph,
    aeroJumpMoa: ajMoa,
    spinDriftOn: spinOn,
    coriolisOn: !!omega,
    maxRangeYd: (data.n - 1) * data.sampleFt / 3,
    transonicYd,
    subsonicYd,
  };

  /** Full solution at a line-of-sight range in yards (null if out of reach). */
  function at(rangeYd) {
    const S = rangeYd * 3;
    if (!(S > 0)) return null;
    const fi = S / data.sampleFt;
    let i0 = Math.floor(fi);
    if (i0 > data.n - 1) return null;
    if (i0 === data.n - 1) {
      if (fi - i0 > 1e-9 || data.n < 2) return null;
      i0 = data.n - 2;
    }
    const f = fi - i0;
    const lerp = (A) => A[i0] + f * (A[i0 + 1] - A[i0]);
    let yFt = lerp(data.Y);
    let zFt = lerp(data.Z);
    const v = lerp(data.V);
    const tof = lerp(data.T);
    const mach = lerp(data.M);

    let spinIn = 0;
    if (spinOn) {
      spinIn = twistSign * (spinDriftIn(sg, tof) - spinZeroIn * (S / zeroFt));
      zFt += spinIn / 12;
    }
    if (ajMoa) yFt += Math.tan(ajMoa / MOA_PER_RAD) * S;

    const elevRaw = -Math.atan2(yFt, S) * MOA_PER_RAD;
    const windRaw = -Math.atan2(zFt, S) * MOA_PER_RAD;
    const leadFt = targetFps * tof;
    return {
      rangeYd,
      elevMoa: elevRaw + elevOffset,
      windMoa: windRaw + windOffset,
      dropIn: yFt * 12,
      windageIn: zFt * 12,
      velocityFps: v,
      energyFtLb: energyFtLb(bullet.weightGr, v),
      tofS: tof,
      mach,
      spinDriftIn: spinIn,
      spinDriftMoa: -Math.atan2(spinIn / 12, S) * MOA_PER_RAD,
      aeroJumpMoa: -ajMoa,
      leadIn: leadFt * 12,
      leadMoa: Math.atan2(leadFt, S) * MOA_PER_RAD,
      inchesPerMoa: S * 12 / MOA_PER_RAD,
    };
  }

  return { meta, data, at };
}

/** Solutions for a list of ranges (yards) from a single trajectory. */
export function rangeCard(input, distancesYd) {
  const maxR = Math.max(...distancesYd, 100);
  const tr = solveTrajectory({ ...input, maxRangeYd: maxR + 1 });
  return { meta: tr.meta, rows: distancesYd.map((d) => tr.at(d)) };
}

/**
 * True the muzzle velocity: find the MV (at the profile's reference
 * temperature) that makes the predicted elevation at `rangeYd` equal the
 * correction that actually hit.
 */
export function trueMuzzleVelocity(input, rangeYd, observedElevMoa) {
  const evalAt = (mv) => {
    const tr = solveTrajectory({ ...input, mvFps: mv, maxRangeYd: rangeYd + 1 });
    const s = tr.at(rangeYd);
    if (!s) throw new SolverError('The bullet does not reach that range with this velocity.');
    return s.elevMoa - observedElevMoa;
  };
  let lo = input.mvFps * 0.6;
  let hi = input.mvFps * 1.4;
  let flo = evalAt(lo);
  let fhi = evalAt(hi);
  if (flo * fhi > 0) throw new SolverError('That correction is outside what any reasonable velocity produces.');
  for (let i = 0; i < 60 && hi - lo > 0.05; i++) {
    const mid = (lo + hi) / 2;
    const fm = evalAt(mid);
    if ((fm > 0) === (flo > 0)) { lo = mid; flo = fm; } else { hi = mid; fhi = fm; }
  }
  return (lo + hi) / 2;
}

/**
 * True the drag: find the BC multiplier that makes the predicted elevation at
 * `rangeYd` equal the correction that actually hit. Use at long range, after
 * the muzzle velocity has been trued at a supersonic distance.
 */
export function trueBcScale(input, rangeYd, observedElevMoa) {
  const evalAt = (k) => {
    const tr = solveTrajectory({ ...input, bcScale: k, maxRangeYd: rangeYd + 1 });
    const s = tr.at(rangeYd);
    if (!s) throw new SolverError('The bullet does not reach that range.');
    return s.elevMoa - observedElevMoa;
  };
  let lo = 0.6;
  let hi = 1.6;
  let flo = evalAt(lo);
  const fhi = evalAt(hi);
  if (flo * fhi > 0) throw new SolverError('That correction is outside a plausible BC range.');
  for (let i = 0; i < 60 && hi - lo > 1e-5; i++) {
    const mid = (lo + hi) / 2;
    const fm = evalAt(mid);
    if ((fm > 0) === (flo > 0)) { lo = mid; flo = fm; } else { hi = mid; }
  }
  return (lo + hi) / 2;
}
