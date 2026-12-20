// Drag-coefficient lookup. Tables are interpolated with a monotone piecewise
// cubic (PCHIP, Fritsch–Carlson) so Cd is smooth through the transonic rise
// without the overshoot an ordinary cubic spline would add.

import { DRAG_TABLES } from './dragTables.js';

/**
 * Build Cd(Mach) for a table of points.
 * @param {number[]} mach ascending Mach numbers
 * @param {number[]} cd   drag coefficients
 * @returns {(m: number) => number}
 */
export function makeCurve(mach, cd) {
  const n = mach.length;
  if (n < 2 || cd.length !== n) throw new Error('A drag curve needs at least two matching points');
  const x = Float64Array.from(mach);
  const y = Float64Array.from(cd);
  const h = new Float64Array(n - 1);
  const d = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = x[i + 1] - x[i];
    if (!(h[i] > 0)) throw new Error('Drag curve Mach values must increase');
    d[i] = (y[i + 1] - y[i]) / h[i];
  }
  const m = new Float64Array(n);
  if (n === 2) {
    m[0] = m[1] = d[0];
  } else {
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] === 0 || d[i] === 0 || (d[i - 1] > 0) !== (d[i] > 0)) {
        m[i] = 0;
      } else {
        const w1 = 2 * h[i] + h[i - 1];
        const w2 = h[i] + 2 * h[i - 1];
        m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
    }
    m[0] = endSlope(h[0], h[1], d[0], d[1]);
    m[n - 1] = endSlope(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
  }

  let last = 0; // interval hint: Mach changes slowly between calls
  return function cdAt(M) {
    if (!(M > x[0])) return y[0];
    if (M >= x[n - 1]) return y[n - 1];
    let i = last;
    if (!(M >= x[i] && M < x[i + 1])) {
      if (i + 2 < n && M >= x[i + 1] && M < x[i + 2]) {
        i += 1;
      } else if (i > 0 && M >= x[i - 1] && M < x[i]) {
        i -= 1;
      } else {
        let lo = 0;
        let hi = n - 1;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (x[mid] <= M) lo = mid; else hi = mid;
        }
        i = lo;
      }
      last = i;
    }
    const hh = h[i];
    const t = (M - x[i]) / hh;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * hh * m[i]
      + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * hh * m[i + 1];
  };
}

function endSlope(h0, h1, d0, d1) {
  let s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
  if (Math.sign(s) !== Math.sign(d0)) s = 0;
  else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(s) > Math.abs(3 * d0)) s = 3 * d0;
  return s;
}

const standardCache = new Map();
const customCache = new WeakMap();

/** Cd(Mach) for a standard table id ('G1', 'G7', …). */
export function standardCurve(id) {
  let fn = standardCache.get(id);
  if (!fn) {
    const t = DRAG_TABLES[id];
    if (!t) throw new Error(`Unknown drag model ${id}`);
    fn = makeCurve(t.mach, t.cd);
    standardCache.set(id, fn);
  }
  return fn;
}

/** Cd(Mach) for a custom curve object { mach: [], cd: [] }, memoised per object. */
export function customCurve(curve) {
  let fn = customCache.get(curve);
  if (!fn) {
    fn = makeCurve(curve.mach, curve.cd);
    customCache.set(curve, fn);
  }
  return fn;
}

export const DRAG_MODELS = Object.keys(DRAG_TABLES);
