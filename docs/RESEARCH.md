# Getting good inputs: research notes

The brief was an iPhone app, outside the App Store, that turns distance, wind, shooting angle, altitude, temperature, humidity and pressure into the MOA to dial. These notes cover which of those inputs matter, where each one can come from on an iPhone, and what the app does about it.

**Short version**

1. **Range and wind move the answer most.** After them, muzzle velocity and BC matter; fix those once by chronographing and truing. Station pressure only matters a lot when it's confused with sea-level pressure. Temperature is moderate. Humidity and altitude hardly matter.
2. **A web app on an iPhone can read** location (with GPS altitude), compass heading and tilt. **It can't read** the barometer, an ambient temperature, the wind, or Bluetooth devices such as rangefinders and Kestrels, because Safari has no Web Bluetooth.
3. **So the app combines three sources:**
   - A weather service for temperature, humidity, station pressure and a wind estimate, at your GPS location and elevation.
   - The phone's sensors for shooting angle and bearing.
   - Fast manual entry (chips, scroll rulers, keypad) for range, observed wind and meter readings.

## 1. Which inputs matter

The tables show the change in the solution from one input error or effect, everything else held at a standard day (59 °F, 29.92 inHg station, 50 % RH). They were computed with this app's solver. **+ elevation** means more come-up; **+ windage** means dial further right.

**Default load: Sako Powerhead Blade 120 gr, 2,800 fps, 100 yd zero, at 600 yd** (16.29 MOA up, 1,451 fps, Mach 1.30)

| Input error or effect | Elevation (MOA) | Windage (MOA) |
|---|---:|---:|
| Range off by 10 yd | +0.52 | 0.00 |
| Wind off by 1 mph (full value) | −0.04 | +0.71 |
| 10 mph wind read as 3:00 when it's really 2:00 | +0.12 | −0.93 |
| Sea-level pressure entered as station, at 5,000 ft | **+1.71** | 0.00 |
| Muzzle velocity off by 25 fps | −0.35 | 0.00 |
| BC 5 % lower than published | +0.59 | −0.02 |
| Temperature +20 °F (air density only) | −0.35 | 0.00 |
| Temperature +20 °F with 1 fps/°F powder sensitivity | −0.62 | 0.00 |
| Shooting angle 10° | −0.29 | 0.00 |
| Sight height off by 0.25 in | −0.20 | 0.00 |
| Station pressure off by 0.30 inHg | −0.11 | 0.00 |
| Humidity 50 % → 100 % | −0.03 | 0.00 |
| Altitude +500 ft, same station pressure | 0.00 | 0.00 |
| Spin drift (right-hand 1:8 twist) | 0.00 | −0.47 |
| Coriolis, 45° N, firing east | −0.14 | −0.14 |

**For comparison: Hornady 140 gr ELD Match, 2,710 fps, at 1,000 yd** (30.57 MOA up, Mach 1.30)

| Input error or effect | Elevation (MOA) | Windage (MOA) |
|---|---:|---:|
| Range off by 10 yd | +0.52 | 0.00 |
| Wind off by 1 mph (full value) | −0.03 | +0.67 |
| Sea-level pressure entered as station, at 5,000 ft | **+2.74** | 0.00 |
| Muzzle velocity off by 25 fps | −0.67 | 0.00 |
| BC 5 % lower than published | +0.95 | −0.03 |
| Temperature +20 °F with 1 fps/°F powder sensitivity | −1.03 | 0.00 |
| Shooting angle 10° | −0.47 | 0.00 |
| Station pressure off by 0.30 inHg | −0.18 | 0.00 |
| Spin drift (right-hand 1:8 twist) | 0.00 | −0.64 |

What the tables say:

- **Wind is the hardest input.** One mph is about 0.7 MOA at these distances: roughly 4.5 in at 600 yd, 7 in at 1,000. Reading the angle wrong by one clock hour costs as much as about 1.3 mph of speed.
- **Range needs to be within a few yards** past 500 yd.
- **MV and BC errors are systematic.** They repeat on every shot until you chronograph and true, then they're gone.
- **The pressure mix-up is the single largest avoidable error.** Weather reports and airports give pressure corrected to sea level. The solver needs the actual (station) pressure where you stand.
- **Humidity and altitude barely matter on their own.** Altitude matters only as a way to convert a sea-level pressure to station pressure.

## 2. Each input: best source and what the app does

### Range

- **Best source:** a laser rangefinder.
- **On a phone:** a web app can't pair with Bluetooth rangefinders (no Web Bluetooth in Safari), so the range is entered by hand: quick-distance chips, the scroll ruler, or the keypad.
- **Watch out:** if your rangefinder shows an angle-compensated "shoot-to" or "horizontal" range, enter that number with the angle left at 0. Entering both the compensated range and the angle counts the angle twice.

### Wind

- **Best source:** what you observe at the range: a handheld meter at the firing line, plus vegetation, mirage and flags downrange.
- **Weather service:** the app can fetch Open-Meteo's current wind (speed, gusts, direction) for your location. Treat it as a starting point. It's a model value for a grid cell several kilometres across, at **10 m height**. Over open ground, wind at rifle height (1–2 m) is usually 20–35 % slower by the log wind profile (factor 0.65–0.77 for grass to low brush). That's why the app offers **Apply ×0.75**. Terrain can channel or block wind in ways no model sees.
- **Direction:** the forecast direction is relative to true north. To turn it into a clock direction the app needs the **shot bearing**. Get it from the phone compass (see "Bearing" below) or type it.
- **In the app:** drag the handle on the wind clock for direction, scroll for speed. Tapping the middle of the clock opens the keypad and 12 clock buttons.

### Shooting angle

- **Best source:** the rangefinder's angle readout, or the phone.
- **On a phone:** the app reads tilt from the motion sensors (DeviceOrientation). iOS only allows this after a tap, which the **Measure with phone** button handles. Two ways to hold it:
  - **Top edge:** lay the phone on the rail or scope, top edge toward the target.
  - **Camera:** hold the phone upright and aim the back camera at the target.
- **Precision needed is low:** a 1° error at 10° moves the solution by about 0.3 %.

### Pressure (station pressure)

- **Best sources, in order:**
  1. A handheld weather meter's **station** reading. Kestrel-type meters show both station pressure and an altitude-corrected "barometric" pressure; use station.
  2. The weather service's **surface pressure**, which is what the app fetches.
  3. A weather report or airport altimeter setting, converted with your altitude.
- **The iPhone does have a barometer, but no web API exposes it.** Core Motion's altimeter is for native apps only.
- **What the app fetches:** Open-Meteo's `surface_pressure`, computed for an elevation the app sends. That's your GPS altitude when the phone reports it within 30 m vertical accuracy, rounded to 10 m. Otherwise it's Open-Meteo's own 90 m terrain model at the rounded location. The stored altitude is always the one the pressure was computed for, so the two stay consistent.
- **Why not always use the terrain model:** the location is rounded to about 1 km for privacy. In hilly country the terrain model at the rounded point can be a few hundred feet off, and 300 ft is about 0.3 inHg.
- **Typing it in:** the pressure editor has a **Station / Sea level** switch. Enter what your source gives and the app converts using your altitude.

### Temperature

- **Best source:** a thermometer or meter in the shade at the firing line. Phones have no ambient temperature sensor; the battery sensor reads the phone, not the air.
- **Weather service:** Open-Meteo's 2 m air temperature is a fine default.
- **Powder temperature:** temperature also changes muzzle velocity if the profile has an MV temperature sensitivity (fps per °F). The app uses air temperature for the powder. Ammo left in the sun or in a hot chamber runs warmer than the air.

### Humidity

The weather service value is plenty. It's the least important input.

### Altitude

- **Sources:** GPS altitude (iOS reports it with a vertical accuracy) or the weather service's terrain elevation. Both are automatic when you tap **Weather**.
- **When it matters:** with station pressure known, the shooter's altitude has no effect (see the table). It matters only when converting a sea-level pressure and for the standard-atmosphere button.

### Bearing and latitude (Coriolis, weather-wind direction)

- **Bearing:** the compass gives a magnetic heading (`webkitCompassHeading` on iOS). The app adds the local magnetic declination from the built-in NOAA World Magnetic Model 2025 to get a true bearing.
- **Accuracy:** expect ±5–10° from a phone compass, worse near the rifle, a vehicle or steel. Take the bearing a few steps away from them.
- **Latitude:** comes from GPS.
- **How much it matters:** Coriolis is small at these ranges (about 0.14 MOA at 600 yd at 45° N) but it is included.

### Muzzle velocity

- **Best source:** a chronograph on **your** rifle. A Doppler unit is easiest, and a 10-shot average is better than 3.
- **Box velocity** comes from the maker's test barrel. Sako lists 875 m/s (2,871 fps) for this load, and the default profile uses 2,800 fps.
- **Temperature sensitivity:** chronograph the same lot on a cold day and a hot day. Divide the velocity change by the temperature change and enter fps/°F, with the temperature the reference MV was taken at.

### Ballistic coefficient and drag

- **Library values:** the makers' published BCs. Hornady publishes G7 values at two speeds, used as a Mach-banded BC. Lapua bullets use Lapua's own Doppler-radar drag curves, which are the best data available.
- **The Sako Powerhead Blade has one published G1 BC (0.348).** A single G1 number tends to over-predict how well a boat-tail bullet holds speed as it slows, so expect to true it at 500–600 yd.
- **Box BCs are often optimistic.** With the single box BC, the 147 gr ELD Match predicts 1.6 MOA less drop at 1,000 yd than Hornady's radar-based 4-DOF data (see the informational lines in `tools/test.sh`).

### Sight height, twist and bullet length

- **Sight height:** measure from the bore centreline to the scope centreline. 2.0 in is typical for a Tikka with medium rings.
- **Twist and bullet length:** these feed the stability factor (Miller) and spin drift (Litz).
- **When the length isn't published,** the app estimates it from weight and calibre assuming a lead-core bullet. Copper bullets such as the Powerhead Blade are longer for their weight, so the real stability factor is a little below the 2.1 shown. That's still comfortably stable in a 1:8 barrel.

## 3. Truing

Published data gets you close; truing gets you on. Shoot a group at a known distance in recorded conditions, then enter the elevation that actually centred it under **Rifles → Truing**:

- **True MV** from a shot while the bullet is still fast (Mach 1.5 or more): about 300–450 yd for the default load. At these speeds the drop depends mostly on velocity.
- **True BC** from a far shot (500–600 yd for the default load, closer to transonic), after the MV is right.
- **Automatic choice:** the app picks the mode from the bullet's Mach number at that distance and shows the corrected value before you save it.

## 4. iPhone web-app platform notes

- **Install:** Safari → Share → Add to Home Screen. Since iOS 26, every site added to the Home Screen opens as a web app by default, with an "Open as Web App" toggle.
- **Offline:** a service worker stores the whole app (38 files, about 0.8 MB) on first launch. Updates download in the background and apply when you tap **Reload**.
- **Storage:** Home Screen web apps keep their own website data, separate from Safari. WebKit's seven-day cap on script-writable storage counts days the web app is actually used. The app also asks for persistent storage, and **Settings → Export** makes a backup file.
- **Screen wake lock:** supported. Apple fixed it for Home Screen web apps in Safari 18.4 (iOS 18.4). "Keep screen awake" in Settings uses it.
- **Sensors a web app gets:** location (with a permission prompt), motion and orientation (permission must be requested from a tap), and a magnetic compass heading.
- **Sensors it doesn't get:** barometer, ambient temperature, Bluetooth, NFC. There are no haptics either, because Safari has no Vibration API.
- **Weather service:** Open-Meteo was chosen because:
  - It needs no API key and allows direct calls from the phone (CORS).
  - It returns surface pressure and accepts an elevation override.
  - It's free for non-commercial use (under 10,000 calls a day).

  Its data is CC BY 4.0, and the app shows "Weather data by Open-Meteo.com" next to it.
- **Privacy:**
  - Coordinates are rounded to 0.01° (about 1 km) and elevation to 10 m before they leave the phone.
  - Requests happen only when you tap Weather, or automatically if Auto-update is on, and auto-update never triggers the first location prompt.
  - Nothing else is sent anywhere.

## 5. Sources

- WebKit: [WebKit features in Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) (Home Screen sites open as web apps by default)
- Apple: [Safari 18.4 release notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes) (Wake Lock fixed for Home Screen web apps); [WebKit bug 254545](https://bugs.webkit.org/show_bug.cgi?id=254545)
- WebKit: [Full third-party cookie blocking and more](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/) (seven-day storage cap, Home Screen web apps)
- MDN: [DeviceOrientationEvent.requestPermission()](https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent/requestPermission_static); W3C Devices and Sensors [discussion of `webkitCompassHeading`](https://lists.w3.org/Archives/Public/public-geolocation/2024Jan/0035.html)
- Open-Meteo: [API terms](https://open-meteo.com/en/terms) and [licence](https://open-meteo.com/en/licence)
- Sako: [Powerhead Blade product data](https://www.sako.global/ammunition/powerhead-blade) (120 gr 6.5 Creedmoor: 875 m/s, BC 0.348)
- Hornady: [ballistic coefficients](https://www.hornady.com/bc) (G7 at Mach 2.25 and 1.75)
- NOAA NCEI: [World Magnetic Model 2025](https://www.ncei.noaa.gov/products/world-magnetic-model)
- Test references: [BallisticCalculator library](https://github.com/gehtsoft-usa/BallisticCalculator1) test data; reference app [ballistic.calculator.app.avalonia](https://github.com/nikolaygekht/ballistic.calculator.app.avalonia)
- Bryan Litz, *Applied Ballistics for Long-Range Shooting* (spin drift and aerodynamic jump formulas); Don Miller, "A New Rule for Estimating Rifling Twist", *Precision Shooting* (2005)
