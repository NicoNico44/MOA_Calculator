// Reference-trajectory validation. Fixtures in ./fixtures come from the test
// suite of the open-source BallisticCalculator library (gehtsoft-usa,
// LGPL-2.1), which collected them from JBM, Hornady's calculators and
// Ballistic Explorer. Each fixture lists inputs, then rows of
// range;drop;…;windage;…;velocity;mach;energy;tof.
//
// Their wind direction is 0° = tailwind, 90° = from the right; this app uses
// 0° = from the target, 90° = from the right, so ours = 180° − theirs.
// Their windage is left-positive; ours is right-positive.

import { solveTrajectory } from '../js/engine/solver.js';
import { MOA_PER_RAD } from '../js/engine/units.js';

const n = (s) => parseFloat(String(s).replace(/[^0-9.+\-eE]/g, ''));

export function parseFixture(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fx = { rows: [] };
  for (const line of lines) {
    const c = line.split(';');
    switch (c[0]) {
      case 'ammo': {
        const m = c[1].match(/^([0-9.]+)(G\d)$/);
        fx.bullet = { bc: n(m[1]), dragModel: m[2], weightGr: n(c[2]) };
        fx.mvFps = n(c[3]);
        if (c.length >= 6) { fx.bullet.diameterIn = n(c[4]); fx.bullet.lengthIn = n(c[5]); }
        break;
      }
      case 'rifle':
        fx.sightHeightIn = n(c[1]);
        fx.zeroRangeYd = n(c[2]);
        if (c.length >= 5) { fx.twistIn = n(c[3]); fx.twistDir = c[4] === 'left' ? 'L' : 'R'; }
        break;
      case 'wind':
        fx.wind = { speedMph: n(c[1]), fromDeg: (180 - n(c[2]) + 360) % 360 };
        break;
      case 'atmosphere':
        fx.atmosphere = { tempF: n(c[1]), humidity: n(c[2]), pressureInHg: n(c[3]), altitudeFt: n(c[4]) };
        break;
      case 'shot':
        fx.lookAngleDeg = n(c[1]);
        if (c[3]) fx.azimuthDeg = n(c[3]);
        if (c[4]) fx.latitudeDeg = n(c[4]);
        break;
      default:
        if (/^\d/.test(c[0])) {
          fx.rows.push({ yd: n(c[0]), dropIn: n(c[1]), windIn: -n(c[3]), v: n(c[5]), tof: n(c[8]) });
        }
    }
  }
  return fx;
}

/**
 * Compare the solver against a fixture.
 * @returns {{maxDropMoa:number, maxWindMoa:number, maxVelPct:number, maxTofPct:number, worst:object, rows:Array}}
 */
export function compareFixture(fx, options = {}) {
  const maxYd = Math.max(...fx.rows.map((r) => r.yd));
  const tr = solveTrajectory({
    bullet: fx.bullet,
    mvFps: fx.mvFps,
    sightHeightIn: fx.sightHeightIn,
    zeroRangeYd: fx.zeroRangeYd,
    twistIn: fx.twistIn,
    twistDir: fx.twistDir,
    atmosphere: fx.atmosphere,
    wind: fx.wind,
    lookAngleDeg: fx.lookAngleDeg,
    latitudeDeg: fx.latitudeDeg,
    azimuthDeg: fx.azimuthDeg,
    maxRangeYd: maxYd + 1,
    options: { zeroSpinDrift: false, aeroJump: false, ...options },
  });
  let maxDropMoa = 0;
  let maxWindMoa = 0;
  let maxVelPct = 0;
  let maxTofPct = 0;
  const rows = [];
  for (const r of fx.rows) {
    if (r.yd === 0) continue;
    const s = tr.at(r.yd);
    if (!s) { rows.push({ yd: r.yd, missing: true }); maxDropMoa = Infinity; continue; }
    const inPerMoa = (r.yd * 36) / MOA_PER_RAD;
    const dDrop = (s.dropIn - r.dropIn) / inPerMoa;
    const dWind = (s.windageIn - r.windIn) / inPerMoa;
    const dVel = ((s.velocityFps - r.v) / r.v) * 100;
    const dTof = r.tof > 0 ? ((s.tofS - r.tof) / r.tof) * 100 : 0;
    rows.push({ yd: r.yd, drop: s.dropIn, refDrop: r.dropIn, dDrop, wind: s.windageIn, refWind: r.windIn, dWind, v: s.velocityFps, refV: r.v, dVel, dTof });
    maxDropMoa = Math.max(maxDropMoa, Math.abs(dDrop));
    maxWindMoa = Math.max(maxWindMoa, Math.abs(dWind));
    maxVelPct = Math.max(maxVelPct, Math.abs(dVel));
    maxTofPct = Math.max(maxTofPct, Math.abs(dTof));
  }
  return { maxDropMoa, maxWindMoa, maxVelPct, maxTofPct, rows, meta: tr.meta };
}
