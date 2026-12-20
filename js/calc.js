// Glue between the app state and the ballistic engine: builds solver input
// from the active rifle + conditions, caches the trajectory (moving the
// distance ruler never re-solves), and formats corrections for the scope.

import { solveTrajectory, trueMuzzleVelocity, trueBcScale, SolverError } from './engine/solver.js';
import { stationFromSeaLevel, seaLevelFromStation, airState, densityAltitudeFt } from './engine/atmosphere.js';
import { millerStability, estimateLengthIn } from './engine/stability.js';
import { moaToMil } from './engine/units.js';
import { findAmmo, curveById } from './data/ammo.js';
import { activeRifle } from './store.js';

export { SolverError };

/** Station (absolute) pressure in inHg for the current conditions. */
export function stationPressure(env) {
  const p = Number(env.pressureInHg);
  return env.pressureType === 'sealevel' ? stationFromSeaLevel(p, Number(env.altitudeFt) || 0) : p;
}

export function seaLevelPressure(env) {
  const p = Number(env.pressureInHg);
  return env.pressureType === 'sealevel' ? p : seaLevelFromStation(p, Number(env.altitudeFt) || 0);
}

/** Air properties for display (density altitude etc.). */
export function airInfo(env) {
  const air = airState({ tempF: env.tempF, pressureInHg: stationPressure(env), humidity: env.humidity });
  return { ...air, densityAltitudeFt: densityAltitudeFt(air.density) };
}

/** The ammunition entry a rifle uses (library or custom), with display text. */
export function ammoFor(rifle) {
  if (rifle.ammoId && rifle.ammoId !== 'custom') {
    const a = findAmmo(rifle.ammoId);
    if (a) return a;
  }
  const c = rifle.custom || {};
  return {
    id: 'custom',
    maker: 'Custom',
    name: c.name || 'Custom bullet',
    caliber: c.caliber || '',
    kind: 'custom',
    mvFps: null,
    bullet: {
      weightGr: Number(c.weightGr),
      diameterIn: Number(c.diameterIn),
      lengthIn: Number(c.lengthIn) > 0 ? Number(c.lengthIn) : null,
      dragModel: c.dragModel || 'G7',
      bc: Number(c.bc),
    },
    source: `${c.dragModel || 'G7'} BC ${Number(c.bc) > 0 ? Number(c.bc).toFixed(3) : '—'}`,
  };
}

export function ammoLabel(ammo) {
  if (!ammo) return 'No ammunition';
  return ammo.kind === 'custom' ? ammo.name : `${ammo.maker} ${ammo.name}`;
}

/** Drag description for lists: "G7 .326 / .310" or "Doppler Cd curve". */
export function dragLabel(ammo) {
  const b = ammo.bullet;
  if (b.dragModel === 'CUSTOM') return 'Radar Cd curve';
  const bc = (v) => v.toFixed(3).replace(/^0/, '');
  if (Array.isArray(b.bcPoints) && b.bcPoints.length > 1) {
    const hi = b.bcPoints[b.bcPoints.length - 1][1];
    const lo = b.bcPoints[0][1];
    return `${b.dragModel} ${bc(hi)} / ${bc(lo)}`;
  }
  return b.bc > 0 ? `${b.dragModel} ${bc(b.bc)}` : b.dragModel;
}

/** One-line description of where an entry's drag data comes from. */
export function ammoDetail(ammo) {
  const b = ammo.bullet;
  if (b.dragModel === 'CUSTOM') return 'Lapua Doppler-radar drag curve';
  const bc = (v) => v.toFixed(3).replace(/^0/, '');
  if (Array.isArray(b.bcPoints) && b.bcPoints.length > 1) {
    return b.bcPoints.slice().sort((x, y) => y[0] - x[0]).map(([m, v]) => `${b.dragModel} ${bc(v)} @ M${m}`).join(' · ');
  }
  return ammo.source || dragLabel(ammo);
}

function bulletFor(rifle) {
  const ammo = ammoFor(rifle);
  const bullet = { ...ammo.bullet };
  if (bullet.dragModel === 'CUSTOM') {
    bullet.curve = curveById(bullet.curveId);
    if (!bullet.curve) throw new SolverError('Drag curve missing for this bullet.');
  }
  if (Number(rifle.bulletLengthIn) > 0) bullet.lengthIn = Number(rifle.bulletLengthIn);
  return bullet;
}

const finite = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : undefined);

/** Solver input for the active rifle and current conditions. */
export function buildInput(state, rifle = activeRifle(state), overrides = {}) {
  const { env, shot, settings } = state;
  const corr = settings.corrections;
  const lat = corr.coriolis ? finite(env.latitudeDeg) : undefined;
  return {
    bullet: bulletFor(rifle),
    mvFps: Number(rifle.mvFps),
    mvTempSens: Number(rifle.mvTempSens) || 0,
    mvTempRefF: finite(rifle.mvTempRefF) ?? 59,
    sightHeightIn: Number(rifle.sightHeightIn),
    zeroRangeYd: Number(rifle.zeroRangeYd),
    twistIn: Number(rifle.twistIn) || 0,
    twistDir: rifle.twistDir === 'L' ? 'L' : 'R',
    atmosphere: {
      tempF: Number(env.tempF),
      pressureInHg: stationPressure(env),
      humidity: Number(env.humidity),
      altitudeFt: Number(env.altitudeFt) || 0,
    },
    zeroAtmosphere: rifle.zeroAtmosphere || undefined,
    wind: { speedMph: Number(shot.windMph) || 0, fromDeg: Number(shot.windFromDeg) || 0 },
    lookAngleDeg: Number(shot.lookAngleDeg) || 0,
    latitudeDeg: lat,
    azimuthDeg: lat !== undefined ? finite(shot.azimuthDeg) : undefined,
    elevOffsetMoa: Number(rifle.elevOffsetMoa) || 0,
    windOffsetMoa: Number(rifle.windOffsetMoa) || 0,
    targetSpeedMph: Number(shot.targetSpeedMph) || 0,
    bcScale: Number(rifle.bcScale) > 0 ? Number(rifle.bcScale) : 1,
    options: { spinDrift: !!corr.spinDrift, aeroJump: !!corr.aeroJump, coriolis: !!corr.coriolis },
    maxRangeYd: Math.max(Number(settings.maxRangeYd) || 1500, Number(shot.distanceYd) || 0) + 5,
    ...overrides,
  };
}

function cacheKey(state, rifle, extra) {
  const { env, shot, settings } = state;
  return JSON.stringify([
    rifle, env.tempF, env.pressureInHg, env.pressureType, env.humidity, env.altitudeFt, env.latitudeDeg,
    shot.windMph, shot.windFromDeg, shot.lookAngleDeg, shot.targetSpeedMph, shot.azimuthDeg,
    settings.corrections, Math.max(Number(settings.maxRangeYd) || 1500, Number(shot.distanceYd) || 0), extra,
  ]);
}

const cache = new Map();

/**
 * Trajectory for the current state (cached). Returns { traj, error }.
 * `overrides` lets callers solve variants (e.g. a 10 mph full-value wind).
 */
export function solveState(state, rifle = activeRifle(state), overrides = null) {
  const key = cacheKey(state, rifle, overrides);
  const hit = cache.get(key);
  if (hit) return hit;
  let result;
  try {
    result = { traj: solveTrajectory(buildInput(state, rifle, overrides || {})), error: null };
  } catch (e) {
    result = { traj: null, error: e instanceof SolverError ? e.message : (e && e.message) || String(e) };
    if (!(e instanceof SolverError)) console.error(e);
  }
  cache.set(key, result);
  if (cache.size > 24) cache.delete(cache.keys().next().value);
  return result;
}

/** Convert an angle in MOA into the rifle's scope unit. */
export function toScope(moa, rifle) {
  return rifle.scopeUnit === 'mil' ? moaToMil(moa) : moa;
}

export function fromScope(value, rifle) {
  return rifle.scopeUnit === 'mil' ? (value / 1000) * (10800 / Math.PI) : value;
}

export function scopeUnitLabel(rifle) {
  return rifle.scopeUnit === 'mil' ? 'MIL' : 'MOA';
}

/** Decimal places that suit the rifle's turret. */
export function scopeDecimals(rifle) {
  if (rifle.scopeUnit === 'mil') return Number(rifle.clickValue) < 0.1 ? 2 : 1;
  return 2;
}

export function clicks(valueInScopeUnit, rifle) {
  const c = Number(rifle.clickValue);
  if (!(c > 0)) return null;
  return Math.round(Math.abs(valueInScopeUnit) / c);
}

/** Gyroscopic stability of a rifle in the current conditions. */
export function stabilityFor(state, rifle = activeRifle(state)) {
  const ammo = ammoFor(rifle);
  const b = ammo.bullet;
  let lengthIn = Number(rifle.bulletLengthIn) > 0 ? Number(rifle.bulletLengthIn) : Number(b.lengthIn);
  let estimated = false;
  if (!(lengthIn > 0)) {
    lengthIn = estimateLengthIn(b.weightGr, b.diameterIn);
    estimated = true;
  }
  const env = state.env;
  const sg = millerStability({
    weightGr: b.weightGr,
    diameterIn: b.diameterIn,
    lengthIn,
    twistIn: Number(rifle.twistIn),
    mvFps: Number(rifle.mvFps),
    tempF: Number(env.tempF),
    pressureInHg: stationPressure(env),
  });
  return { sg, lengthIn, estimated };
}

export function stabilityVerdict(sg) {
  if (!(sg > 0)) return { level: 'unknown', text: 'Unknown' };
  if (sg < 1) return { level: 'danger', text: 'Unstable' };
  if (sg < 1.4) return { level: 'warn', text: 'Marginal' };
  return { level: 'ok', text: 'Stable' };
}

/**
 * True the rifle from an observed hit. Picks muzzle velocity when the bullet is
 * still well supersonic at that range (MV dominates there) and the BC
 * multiplier once it approaches transonic, which is how ballisticians true.
 */
export function trueRifle(state, rifle, rangeYd, observedScope, mode = 'auto') {
  const observedMoa = fromScope(observedScope, rifle);
  const input = buildInput(state, rifle, { maxRangeYd: rangeYd + 5 });
  // Truing compares pure elevation: leave the constant offset in, since the
  // observed dial includes it.
  const probe = solveTrajectory(input).at(rangeYd);
  if (!probe) throw new SolverError('The bullet does not reach that range.');
  const chosen = mode === 'auto' ? (probe.mach >= 1.5 ? 'mv' : 'bc') : mode;
  if (chosen === 'mv') {
    const mv = trueMuzzleVelocity(input, rangeYd, observedMoa);
    return { mode: 'mv', mvFps: Math.round(mv), predictedMoa: probe.elevMoa, mach: probe.mach };
  }
  const k = trueBcScale(input, rangeYd, observedMoa);
  return { mode: 'bc', bcScale: Math.round(k * 1000) / 1000, predictedMoa: probe.elevMoa, mach: probe.mach };
}
