// Engine test runner for the JavaScriptCore shell that ships with macOS:
//   tools/test.sh
// (equivalently: jsc -m tests/run.mjs, run from the repository root)
// No Node or npm needed. Fails with a thrown error if any check fails.

/* global read, print */
import { parseFixture, compareFixture } from './reference.mjs';
import { solveTrajectory, trueMuzzleVelocity, localGravity } from '../js/engine/solver.js';
import { millerStability, spinDriftIn } from '../js/engine/stability.js';
import { airState, stationFromSeaLevel, seaLevelFromStation, densityAltitudeFt } from '../js/engine/atmosphere.js';
import { clockText, moaToMil } from '../js/engine/units.js';
import { makeCurve } from '../js/engine/drag.js';
import { magneticDeclination } from '../js/sensors/declination.js';

const out = typeof print === 'function' ? print : console.log;
let failures = 0;
let checks = 0;
const fmt = (v, d = 3) => (Number.isFinite(v) ? v.toFixed(d) : String(v));

function check(name, ok, detail = '') {
  checks++;
  if (!ok) failures++;
  out(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
function near(name, actual, expected, tol) {
  check(name, Math.abs(actual - expected) <= tol, `got ${fmt(actual, 4)}, want ${fmt(expected, 4)} ± ${tol}`);
}

// ---------------------------------------------------------------- unit checks
out('— units & atmosphere');
near('clock 90° = 3:00', 0, clockText(90) === '3:00' ? 0 : 1, 0);
near('clock 45° = 1:30', 0, clockText(45) === '1:30' ? 0 : 1, 0);
near('clock 0° = 12:00', 0, clockText(0) === '12:00' ? 0 : 1, 0);
near('1 MOA in mil', moaToMil(1), 0.290888, 1e-5);
const std = airState({ tempF: 59, pressureInHg: 29.9212598, humidity: 0 });
near('ICAO density ratio = 1', std.densityRatio, 1, 2e-4);
near('ICAO speed of sound (ft/s)', std.soundFps, 1116.45, 0.2);
near('Station pressure at 5000 ft from 29.92 sea level', stationFromSeaLevel(29.92, 5000), 24.89, 0.02);
near('Sea-level round trip', seaLevelFromStation(stationFromSeaLevel(30.11, 6200), 6200), 30.11, 1e-9);
near('Density altitude of ICAO sea level', densityAltitudeFt(1.225), 0, 1);
const hot = airState({ tempF: 95, pressureInHg: stationFromSeaLevel(29.92, 5000), humidity: 30 });
near('Density altitude, 5000 ft / 95°F / 30% RH', densityAltitudeFt(hot.density), 8600, 250);
near('Standard gravity without latitude', localGravity(NaN), 32.17405, 1e-4);

out('— drag interpolation');
const curve = makeCurve([0, 1, 2, 3], [0.2, 0.4, 0.3, 0.25]);
near('passes through nodes', curve(2), 0.3, 1e-12);
check('monotone between rising nodes', curve(0.5) > 0.2 && curve(0.5) < 0.4);
check('no overshoot at the peak', curve(1.2) <= 0.4 + 1e-12 && curve(0.9) <= 0.4 + 1e-12);

out('— stability');
// Reference library test: 220 gr .308, 1.630 in, 1:7 twist, 2600 ft/s, standard air → Sg ≈ 2.78
near('Miller Sg (220 gr .308, 1:7)', millerStability({ weightGr: 220, diameterIn: 0.308, lengthIn: 1.63, twistIn: 7, mvFps: 2600 }), 2.78, 0.03);
near('Litz spin drift @ Sg 1.5, 1.0 s', spinDriftIn(1.5, 1.0), 3.375, 1e-9);

// ---------------------------------------------------------------- references
out('');
out('— reference trajectories (worst error over the table)');
const cases = [
  // name, velocity %, drop MOA, windage MOA — the tolerances the reference library holds itself to.
  // g1_nowind_up is Hornady's 3DOF calculator at a 10° incline; how it treats air density on a
  // climbing shot is unknown, so it gets 0.25 (the level case, same load, matches within 0.1).
  ['g1_nowind', 0.15, 0.10, 0.05],
  ['g1_nowind_up', 0.20, 0.25, 0.05],
  ['g1_twist', 0.15, 0.10, 0.015],
  ['g7_nowind', 0.15, 0.10, 0.05],
  ['g1_wind', 0.15, 0.10, 0.10],
  ['g1_wind_hot', 0.15, 0.10, 0.10],
  ['g1_wind_cold', 0.15, 0.10, 0.05],
  ['be_coriolis_off', 0.5, 0.40, 0.05],
];
for (const [name, velTol, dropTol, windTol] of cases) {
  const fx = parseFixture(read(`tests/fixtures/${name}.txt`));
  const r = compareFixture(fx);
  const ok = r.maxVelPct <= velTol && r.maxDropMoa <= dropTol && r.maxWindMoa <= windTol;
  check(`${name.padEnd(18)}`, ok,
    `vel ${fmt(r.maxVelPct)}% (≤${velTol}) · drop ${fmt(r.maxDropMoa)} MOA (≤${dropTol}) · wind ${fmt(r.maxWindMoa)} MOA (≤${windTol}) · tof ${fmt(r.maxTofPct)}%`);
}

out('');
out('— Hornady 4DOF reproduced with a Mach-banded BC (knots fitted by the reference project)');
const KNOTS = {
  eldm: { dragModel: 'G7', diameterIn: 0.264, bcPoints: [[1.30, 0.312], [1.75, 0.308], [2.30, 0.323]] },
};
for (const [name, knots, velTol, dropTol] of [['b1_eldm', 'eldm', 0.3, 0.10], ['b1_eldm_10kft', 'eldm', 1.0, 0.10]]) {
  const fx = parseFixture(read(`tests/fixtures/${name}.txt`));
  fx.bullet = { ...fx.bullet, ...KNOTS[knots] };
  const r = compareFixture(fx);
  check(`${name.padEnd(18)}`, r.maxVelPct <= velTol && r.maxDropMoa <= dropTol,
    `vel ${fmt(r.maxVelPct)}% (≤${velTol}) · drop ${fmt(r.maxDropMoa)} MOA (≤${dropTol})`);
}

out('');
out('— Coriolis (integrated −2Ω×v; checked for physical consistency, see README)');
{
  const off = compareFixture(parseFixture(read('tests/fixtures/be_coriolis_off.txt')));
  const north = compareFixture(parseFixture(read('tests/fixtures/be_coriolis_north.txt')));
  const east = compareFixture(parseFixture(read('tests/fixtures/be_coriolis_east.txt')));
  const ref = parseFixture(read('tests/fixtures/be_coriolis_off.txt'));
  for (const yd of [1000, 2000]) {
    const i = off.rows.findIndex((r) => r.yd === yd);
    const tof = ref.rows.find((r) => r.yd === yd).tof;
    const closed = 7.2921159e-5 * Math.sin(Math.PI / 4) * yd * 3 * tof * 12; // Ω·sinφ·R·t, constant-speed bound
    const horiz = north.rows[i].wind - off.rows[i].wind;
    const vert = east.rows[i].drop - off.rows[i].drop;
    check(`horizontal deflection @${yd} yd, lat 45°N`, horiz > 0.75 * closed && horiz <= closed,
      `${fmt(horiz, 2)} in right; constant-speed bound ${fmt(closed, 2)} in`);
    check(`Eötvös lift @${yd} yd firing east`, vert > 0 && Math.abs(vert - horiz) < 0.1 * horiz,
      `${fmt(vert, 2)} in up (≈ horizontal at 45°)`);
  }
}

out('');
out('— Published box BC vs Hornady 4DOF (informational: shows why truing matters)');
for (const name of ['b1_eldm', 'b1_eldm_10kft', 'b1_eldx_wind_twist']) {
  const fx = parseFixture(read(`tests/fixtures/${name}.txt`));
  const r = compareFixture(fx);
  const last = r.rows[r.rows.length - 1];
  out(`INFO  ${name.padEnd(18)}  worst: vel ${fmt(r.maxVelPct)}% · drop ${fmt(r.maxDropMoa)} MOA · wind ${fmt(r.maxWindMoa)} MOA`
    + `  | @${last.yd} yd drop ${fmt(last.drop, 1)} vs ${fmt(last.refDrop, 1)} in, v ${fmt(last.v, 0)} vs ${fmt(last.refV, 0)}`);
}

// ---------------------------------------------------------------- behaviour
out('');
out('— solver behaviour');
const base = {
  bullet: { weightGr: 140, diameterIn: 0.264, lengthIn: 1.39, bc: 0.326, dragModel: 'G7' },
  mvFps: 2710, sightHeightIn: 1.75, zeroRangeYd: 100, twistIn: 8, twistDir: 'R',
  atmosphere: { tempF: 59, pressureInHg: 29.92, humidity: 50, altitudeFt: 0 },
  maxRangeYd: 1200,
};
const t0 = solveTrajectory(base);
near('zero range reads ~0 elevation', t0.at(100).elevMoa, 0, 0.01);
check('elevation grows with range', t0.at(600).elevMoa > t0.at(300).elevMoa && t0.at(300).elevMoa > 0);
check('right-hand twist drifts right → hold left', t0.at(1000).windMoa < 0, `wind ${fmt(t0.at(1000).windMoa)} MOA`);
const fromRight = solveTrajectory({ ...base, wind: { speedMph: 10, fromDeg: 90 } });
check('wind from the right → correction right', fromRight.at(600).windMoa > 0.5, `wind ${fmt(fromRight.at(600).windMoa)} MOA`);
const fromLeft = solveTrajectory({ ...base, wind: { speedMph: 10, fromDeg: 270 } });
check('wind from the left → correction left', fromLeft.at(600).windMoa < -0.5, `wind ${fmt(fromLeft.at(600).windMoa)} MOA`);
check('aero jump: wind from right lifts RH bullet (less elevation)', fromRight.at(600).elevMoa < fromLeft.at(600).elevMoa,
  `${fmt(fromRight.at(600).elevMoa)} vs ${fmt(fromLeft.at(600).elevMoa)}`);
const uphill = solveTrajectory({ ...base, lookAngleDeg: 20 });
const downhill = solveTrajectory({ ...base, lookAngleDeg: -20 });
check('incline needs less elevation than level', uphill.at(600).elevMoa < t0.at(600).elevMoa && downhill.at(600).elevMoa < t0.at(600).elevMoa);
const thin = solveTrajectory({ ...base, atmosphere: { tempF: 59, pressureInHg: stationFromSeaLevel(29.92, 8000), humidity: 50, altitudeFt: 8000 } });
check('thin air needs less elevation', thin.at(800).elevMoa < t0.at(800).elevMoa);
const fast = solveTrajectory({ ...base, mvFps: 2810 });
check('faster load needs less elevation', fast.at(800).elevMoa < t0.at(800).elevMoa);
const offs = solveTrajectory({ ...base, windOffsetMoa: 0.25, elevOffsetMoa: -0.1 });
near('windage offset adds directly', offs.at(500).windMoa - t0.at(500).windMoa, 0.25, 1e-9);
const lead = solveTrajectory({ ...base, targetSpeedMph: 3 });
check('moving target lead positive for rightward target', lead.at(300).leadMoa > 0);

// Step-size convergence: the default step must agree with a 6× finer one.
const fine = solveTrajectory({ ...base, stepFt: 0.25, wind: { speedMph: 10, fromDeg: 90 } });
const dEl = Math.abs(fine.at(1000).elevMoa - fromRight.at(1000).elevMoa);
const dWi = Math.abs(fine.at(1000).windMoa - fromRight.at(1000).windMoa);
check('integration converged (1000 yd)', dEl < 0.002 && dWi < 0.002, `Δelev ${dEl.toExponential(2)} Δwind ${dWi.toExponential(2)} MOA`);

// Truing round trip: solve at a "true" MV, then recover it from the elevation.
const trueMv = 2655;
const observed = solveTrajectory({ ...base, mvFps: trueMv }).at(800).elevMoa;
const recovered = trueMuzzleVelocity(base, 800, observed);
near('MV truing recovers velocity', recovered, trueMv, 0.5);

// Speed: a full 2000 yd trajectory should take a few ms.
const tStart = Date.now();
for (let i = 0; i < 20; i++) solveTrajectory({ ...base, maxRangeYd: 2000, wind: { speedMph: i, fromDeg: 90 } });
const ms = (Date.now() - tStart) / 20;
check('solve time (2000 yd)', ms < 25, `${fmt(ms, 2)} ms per trajectory`);

out('');
out('— World Magnetic Model 2025 (NOAA test vectors)');
{
  const rows = read('tests/fixtures/wmm2025_declination.txt').trim().split(/\n/).map((l) => l.trim().split(/\s+/).map(Number));
  let worst = 0;
  for (const [year, altKm, lat, lon, decl] of rows) {
    worst = Math.max(worst, Math.abs(magneticDeclination(lat, lon, altKm, year) - decl));
  }
  check(`declination, ${rows.length} official test points`, worst < 0.006, `worst error ${worst.toFixed(4)}° (values published to 0.01°)`);
}

out('');
out(`${checks - failures}/${checks} checks passed`);
if (failures) throw new Error(`${failures} check(s) failed`);
