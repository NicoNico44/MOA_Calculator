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
    section: 'custom',
    src: 'Entered by you',
    note: '',
  };
}

export function ammoLabel(ammo) {
  if (!ammo) return 'No ammunition';
  return ammo.kind === 'custom' ? ammo.name : `${ammo.maker} ${ammo.name}`;
}

const bc3 = (v) => Number(v).toFixed(3).replace(/^0/, '');
const fpsText = (v) => Math.round(v).toLocaleString('en-US');
const MACH_FPS = 1116.45; // speed of sound in the standard atmosphere

/** Short BC: "G7 .261", "G1 .535–.521" (by speed), "Radar curve". */
export function bcShort(ammo) {
  const b = ammo.bullet;
  if (b.dragModel === 'CUSTOM') return 'Radar curve';
  if (Array.isArray(b.bcPoints) && b.bcPoints.length > 1) {
    const v = b.bcPoints.map((p) => p[1]);
    return `${b.dragModel} ${bc3(Math.max(...v))}–${bc3(Math.min(...v))}`;
  }
  return b.bc > 0 ? `${b.dragModel} ${bc3(b.bc)}` : `${b.dragModel} —`;
}
export const dragLabel = bcShort;

const KIND_SHORT = { factory: 'Factory', bullet: 'Bullet', custom: 'Custom' };

/** One line, the same order for every entry: "140 gr · G7 .261 · 2,675 fps · Factory". */
export function ammoSummary(ammo) {
  const b = ammo.bullet;
  return [
    b.weightGr > 0 ? `${b.weightGr} gr` : null,
    bcShort(ammo),
    ammo.mvFps ? `${fpsText(ammo.mvFps)} fps${ammo.kind === 'factory' ? '' : ' typ.'}` : null,
    KIND_SHORT[ammo.kind] || 'Bullet',
  ].filter(Boolean).join(' · ');
}
export const ammoDetail = ammoSummary;

/** Every BC the maker publishes, in words. */
function bcFull(ammo) {
  const b = ammo.bullet;
  if (b.dragModel === 'CUSTOM') return 'None needed: the bullet’s own measured drag curve';
  if (Array.isArray(b.bcBands) && b.bcBands.length > 1) {
    const n = b.bcBands.length;
    return `G1 ${b.bcBands.map(([from, v], i) => (i === 0 ? `${bc3(v)} above ${fpsText(from)} fps`
      : i === n - 1 ? `${bc3(v)} below ${fpsText(b.bcBands[i - 1][0])} fps`
        : `${bc3(v)} at ${fpsText(from)}–${fpsText(b.bcBands[i - 1][0])} fps`)).join(' · ')}`;
  }
  if (Array.isArray(b.bcPoints) && b.bcPoints.length > 1) {
    return `${b.dragModel} ${b.bcPoints.slice().sort((x, y) => y[0] - x[0])
      .map(([m, v]) => `${bc3(v)} at Mach ${m} (≈${fpsText(m * MACH_FPS)} fps)`).join(' · ')}`;
  }
  const list = [];
  if (b.g7 > 0 || b.dragModel === 'G7') list.push(`G7 ${bc3(b.g7 || b.bc)}`);
  if (b.g1 > 0 || b.dragModel === 'G1') list.push(`G1 ${bc3(b.g1 || b.bc)}`);
  return list.join(' · ') || '—';
}

const MODEL_TEXT = {
  G7: 'G7 (long boat-tail shape)',
  G1: 'G1 (flat-base shape)',
  CUSTOM: 'Doppler-radar drag curve',
};

/** Labelled details in a fixed order: [label, value, glossary key]. */
export function ammoSpecs(ammo) {
  const b = ammo.bullet;
  const mv = ammo.mvFps
    ? (ammo.kind === 'factory' ? `${fpsText(ammo.mvFps)} fps box${ammo.barrelIn ? ` (${ammo.barrelIn}" test barrel)` : ''}` : `≈${fpsText(ammo.mvFps)} fps typical`)
    : 'Not listed: use your chronograph';
  return [
    ['Type', ammo.kind === 'factory' ? 'Factory load' : ammo.kind === 'custom' ? 'Custom bullet' : 'Bullet for handloading', 'ammoType'],
    ['Weight', b.weightGr > 0 ? `${b.weightGr} gr` : '—', 'weight'],
    ['Diameter', b.diameterIn > 0 ? `${bc3(b.diameterIn)} in` : '—', 'diameter'],
    ['BC', bcFull(ammo), 'bc'],
    ['Drag model', MODEL_TEXT[b.dragModel] || b.dragModel, 'dragModel'],
    ['Velocity', mv, 'mvBox'],
    ['Length', b.lengthIn > 0 ? `${Number(b.lengthIn).toFixed(3)} in` : 'Not listed: estimated for stability', 'length'],
    ['Source', [ammo.src, ammo.note].filter(Boolean).join(' · ') || '—', 'source'],
  ];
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
