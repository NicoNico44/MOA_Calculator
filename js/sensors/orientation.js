// Phone as inclinometer and compass.
//
// iOS requires DeviceOrientationEvent.requestPermission() from a tap, over
// HTTPS. Angles follow the W3C model (alpha Z, beta X', gamma Y'' intrinsic):
//  • top edge toward the target (flat on the scope, or on its side against the
//    rail): elevation of the device's y axis = asin(sin β)
//  • back camera toward the target (phone upright): elevation of −z =
//    asin(−cos β · cos γ)
// webkitCompassHeading is a MAGNETIC heading; add the declination for true.

const DEG = Math.PI / 180;

export function orientationSupported() {
  return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
}

/** False on a plain-http page: iOS only gives motion and compass data over https. */
export function sensorsAllowed() {
  return globalThis.isSecureContext !== false;
}

/** Must be called synchronously inside a click/tap handler on iOS. */
export async function requestOrientation() {
  if (!orientationSupported() || !sensorsAllowed()) return false;
  const DOE = window.DeviceOrientationEvent;
  if (typeof DOE.requestPermission === 'function') {
    try {
      return (await DOE.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

export function pitchDeg(beta, gamma, mode = 'edge') {
  const b = beta * DEG;
  const g = gamma * DEG;
  const v = mode === 'camera' ? -Math.cos(b) * Math.cos(g) : Math.sin(b);
  return Math.asin(Math.max(-1, Math.min(1, v))) / DEG;
}

/**
 * Listen to orientation; calls back with smoothed pitch/heading.
 * iOS gives both from 'deviceorientation' (heading = webkitCompassHeading);
 * Chrome on Android sends the compass on 'deviceorientationabsolute'.
 * @returns {() => void} stop function
 */
export function watchOrientation(cb, { mode = 'edge', smoothing = 0.18 } = {}) {
  let pitch = null;
  let hx = null;
  let hy = null;
  let heading = null;
  let accuracy = null;

  const smoothHeading = (deg) => {
    // smooth on the unit circle so 359° → 1° does not swing through 180°
    const x = Math.cos(deg * DEG);
    const y = Math.sin(deg * DEG);
    hx = hx == null ? x : hx + smoothing * (x - hx);
    hy = hy == null ? y : hy + smoothing * (y - hy);
    heading = ((Math.atan2(hy, hx) / DEG) + 360) % 360;
  };

  const onRelative = (e) => {
    if (e.beta == null || e.gamma == null) return;
    const p = pitchDeg(e.beta, e.gamma, typeof mode === 'function' ? mode() : mode);
    pitch = pitch == null ? p : pitch + smoothing * (p - pitch);
    if (Number.isFinite(e.webkitCompassHeading)) {
      smoothHeading(e.webkitCompassHeading);
      accuracy = Number.isFinite(e.webkitCompassAccuracy) ? e.webkitCompassAccuracy : null;
    } else if (e.absolute && Number.isFinite(e.alpha)) {
      smoothHeading((360 - e.alpha) % 360);
    }
    cb({ pitch, heading, accuracy, beta: e.beta, gamma: e.gamma });
  };
  const onAbsolute = (e) => {
    if (Number.isFinite(e.alpha)) smoothHeading((360 - e.alpha) % 360);
  };

  window.addEventListener('deviceorientation', onRelative);
  window.addEventListener('deviceorientationabsolute', onAbsolute);
  return () => {
    window.removeEventListener('deviceorientation', onRelative);
    window.removeEventListener('deviceorientationabsolute', onAbsolute);
  };
}
