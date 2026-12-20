// Magnetic declination from the World Magnetic Model 2025, so the phone's
// magnetic compass heading (webkitCompassHeading) can be turned into a true
// bearing that matches weather-service wind directions.
// Follows the NOAA WMM technical report / reference C implementation.

import { WMM_EPOCH, WMM_COEFFS } from './wmmCoeffs.js';

const N = 12;
const A_WGS = 6378.137;               // km
const F_WGS = 1 / 298.257223563;
const E2 = F_WGS * (2 - F_WGS);
const R_REF = 6371.2;                  // geomagnetic reference radius, km
const D2R = Math.PI / 180;
const idx = (n, m) => (n * (n + 1)) / 2 + m;

const G = new Float64Array(idx(N, N) + 1);
const H = new Float64Array(idx(N, N) + 1);
const GD = new Float64Array(idx(N, N) + 1);
const HD = new Float64Array(idx(N, N) + 1);
for (const [n, m, g, h, gd, hd] of WMM_COEFFS) {
  const i = idx(n, m);
  G[i] = g; H[i] = h; GD[i] = gd; HD[i] = hd;
}

// Schmidt semi-normalisation factors
const SCHMIDT = new Float64Array(idx(N, N) + 1);
SCHMIDT[0] = 1;
for (let n = 1; n <= N; n++) {
  SCHMIDT[idx(n, 0)] = SCHMIDT[idx(n - 1, 0)] * (2 * n - 1) / n;
  for (let m = 1; m <= n; m++) {
    SCHMIDT[idx(n, m)] = SCHMIDT[idx(n, m - 1)] * Math.sqrt(((n - m + 1) * (m === 1 ? 2 : 1)) / (n + m));
  }
}

/** Decimal year for a Date. */
export function decimalYear(date = new Date()) {
  const y = date.getUTCFullYear();
  const start = Date.UTC(y, 0, 1);
  const end = Date.UTC(y + 1, 0, 1);
  return y + (date.getTime() - start) / (end - start);
}

/**
 * Magnetic declination in degrees (east positive): true = magnetic + declination.
 * @param {number} latDeg geodetic latitude
 * @param {number} lonDeg longitude, east positive
 * @param {number} [altKm] height above the WGS-84 ellipsoid
 * @param {number} [year] decimal year
 */
export function magneticDeclination(latDeg, lonDeg, altKm = 0, year = decimalYear()) {
  if (!Number.isFinite(latDeg) || !Number.isFinite(lonDeg)) return NaN;
  const dt = Math.min(Math.max(year - WMM_EPOCH, -1), 6); // model is valid 2025–2030
  const phi = latDeg * D2R;
  const lam = lonDeg * D2R;

  // geodetic → geocentric spherical
  const sinPhi = Math.sin(phi);
  const rc = A_WGS / Math.sqrt(1 - E2 * sinPhi * sinPhi);
  const p = (rc + altKm) * Math.cos(phi);
  const z = (rc * (1 - E2) + altKm) * sinPhi;
  const r = Math.sqrt(p * p + z * z);
  const phig = Math.asin(z / r);

  // associated Legendre functions (Gauss-normalised, then Schmidt)
  const x = Math.sin(phig);
  const zc = Math.cos(phig);
  const P = new Float64Array(idx(N, N) + 1);
  const dP = new Float64Array(idx(N, N) + 1);
  P[0] = 1;
  for (let n = 1; n <= N; n++) {
    for (let m = 0; m <= n; m++) {
      const i = idx(n, m);
      if (n === m) {
        const i1 = idx(n - 1, m - 1);
        P[i] = zc * P[i1];
        dP[i] = zc * dP[i1] + x * P[i1];
      } else if (n === 1 && m === 0) {
        const i1 = idx(n - 1, m);
        P[i] = x * P[i1];
        dP[i] = x * dP[i1] - zc * P[i1];
      } else {
        const i1 = idx(n - 2, m);
        const i2 = idx(n - 1, m);
        if (m > n - 2) {
          P[i] = x * P[i2];
          dP[i] = x * dP[i2] - zc * P[i2];
        } else {
          const k = ((n - 1) * (n - 1) - m * m) / ((2 * n - 1) * (2 * n - 3));
          P[i] = x * P[i2] - k * P[i1];
          dP[i] = x * dP[i2] - zc * P[i2] - k * dP[i1];
        }
      }
    }
  }
  for (let i = 0; i < P.length; i++) {
    P[i] *= SCHMIDT[i];
    dP[i] = -dP[i] * SCHMIDT[i];
  }

  // field in spherical coordinates
  let bx = 0;
  let by = 0;
  let bz = 0;
  for (let n = 1; n <= N; n++) {
    const rr = Math.pow(R_REF / r, n + 2);
    for (let m = 0; m <= n; m++) {
      const i = idx(n, m);
      const g = G[i] + dt * GD[i];
      const h = H[i] + dt * HD[i];
      const cm = Math.cos(m * lam);
      const sm = Math.sin(m * lam);
      bz -= rr * (g * cm + h * sm) * (n + 1) * P[i];
      by += rr * (g * sm - h * cm) * m * P[i];
      bx -= rr * (g * cm + h * sm) * dP[i];
    }
  }
  const cosPhig = Math.cos(phig);
  if (Math.abs(cosPhig) > 1e-10) by /= cosPhig;

  // rotate to geodetic frame
  const psi = phig - phi;
  const X = bx * Math.cos(psi) - bz * Math.sin(psi);
  const Y = by;
  return Math.atan2(Y, X) / D2R;
}
