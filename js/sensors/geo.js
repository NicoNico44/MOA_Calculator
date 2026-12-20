// Location from the browser's Geolocation API (GPS on iPhone).
// Altitude: iOS reports height above mean sea level from CoreLocation; its
// accuracy is often ±10–30 m, which is fine here because the solver takes
// density from pressure, and altitude only converts sea-level pressure.

export class GeoError extends Error {}

export function getPosition({ timeout = 15000, maximumAge = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    // Safari refuses location on plain-http pages (e.g. a Wi-Fi test address)
    if (globalThis.isSecureContext === false) {
      reject(new GeoError('Location only works when the app is opened from an https:// address.'));
      return;
    }
    if (!('geolocation' in navigator)) {
      reject(new GeoError('Location is not available on this device.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const c = p.coords;
        resolve({
          lat: c.latitude,
          lon: c.longitude,
          accuracyM: c.accuracy,
          altitudeM: Number.isFinite(c.altitude) ? c.altitude : null,
          altitudeAccuracyM: Number.isFinite(c.altitudeAccuracy) ? c.altitudeAccuracy : null,
          time: p.timestamp,
        });
      },
      (err) => {
        const msg = err.code === 1
          ? 'Location permission is off. Allow it in Settings › Privacy & Security › Location Services.'
          : err.code === 3
            ? 'Location timed out. Try again with a clearer view of the sky.'
            : 'Could not get a location fix.';
        reject(new GeoError(msg));
      },
      { enableHighAccuracy: true, timeout, maximumAge },
    );
  });
}
