# B-Calc — offline long-range ballistic solver

A home-screen web app (PWA) for iPhone that gives you the **elevation (come-up) and windage to dial**, in MOA or MIL, from your rifle profile, ammunition, distance, wind, shooting angle and atmosphere. No App Store, no account, no ads. After the first launch it works with no signal.

It starts with this rifle profile, which you can edit or add to on the **Rifles** tab:

| | |
|---|---|
| Rifle | Tikka T3x Lite, 6.5 Creedmoor, 1:8" right-hand twist |
| Ammunition | Sako Powerhead Blade 120 gr (lead-free; Sako's G1 BC 0.348) |
| Muzzle velocity | 2,800 fps |
| Sight height | 2.0 in |
| Zero | 100 yd |

## Install on your iPhone

1. Put this folder on any **HTTPS** static host. On GitHub Pages: repository **Settings → Pages → Deploy from a branch → `main` / root**. The `.nojekyll` file is already here.
2. Open the address in **Safari**, tap **Share → Add to Home Screen**. On iOS 26 "Open as Web App" is on by default.
   If an older install shows an empty strip at the bottom, delete the icon and add it again: iOS reads the status-bar setting only when the icon is added.
3. Open it once with signal so it can store itself. After that it runs in airplane mode.

Offline storage needs HTTPS (or `localhost`): opening the files over plain `http://` from another computer on your Wi-Fi works online but won't install offline.

## Using it

- **Distance**: tap a quick-distance chip, scroll the vertical ruler, or tap **Distance** for the keypad. The `+` chip saves the current distance as a quick distance.
- **Wind**: drag the blue handle around the clock to where the wind comes **from** (12 o'clock is the target, 3 o'clock is a full-value wind from the right). Scroll the speed ruler, or tap the middle of the clock for the keypad and clock buttons.
- **Conditions**: the strip shows angle, temperature, pressure, humidity, altitude and density altitude. Tap any value to type or scroll it in. Tap **DA** for everything at once.
- **Weather**: the **Weather** button (top right) uses your location to pull temperature, humidity, station pressure, altitude and wind. With *Settings → Auto-update conditions* on (the default), it also refreshes on its own when the app opens with signal and the last update is over 15 minutes old. It never overwrites values you typed in within the last 3 hours, and it waits for your first tap before it asks for location.
- **Shooting angle**: type it, or tap **Measure with phone** and lay the phone's top edge on the rail (or aim the camera). If your rangefinder gives an angle-compensated "shoot-to" range, enter that range and leave the angle at 0 so the angle isn't applied twice.
- **Moving target**: tap **Lead**.
- **Card**: a printable range card for the current conditions, with impact velocity, transonic and subsonic rows marked, and a guide to what each column means.
- **Learn as you go**: tap any reading (velocity, energy, drop, crosswind, density altitude…) or open "What is this?" in a condition sheet for a plain definition, why it moves the shot, and what a change would do to the shot you have set up.
- **Rifles**: profiles, an ammunition library of nearly 800 factory loads and handload bullets (Hornady, Federal, Berger, Sierra, Nosler, Barnes, Speer, Sako, Lapua) or a custom bullet, scope units and click value, zero conditions, offsets, and **truing**. Every entry shows the same details (weight, diameter, BC, drag model, velocity, length, source), each with a plain definition.
- **Themes**: Night, Day (for sunlight), Red (keeps your night vision), Blaze (black, with the solution on a solid blaze-orange card) and Blaze Light (light, with the solution on a black card in orange). Mint (gradient greens, for daylight), Army (olive and bone) and Neon (a bright sweep of colour under clear glass). Auto follows the phone's light/dark setting.
- **Landscape**: turn the phone sideways and the Solve screen spreads into three columns: readout and conditions, wind clock, and a full-height distance ruler.
- **Quick distances**: the round button after the distance chips saves the current distance (**+**) or removes it when it's already saved (**−**). Settings → Distances lists them all.

## Accuracy

The engine is a 3-DOF point-mass solver with RK4 integration. It uses:

- Standard G1/G7 drag tables, Mach-banded BCs, and Lapua's Doppler-radar drag curves.
- Humid-air density with the standard lapse along the trajectory, and WGS-84 gravity.
- Miller stability, Litz spin drift and aerodynamic jump, and integrated Coriolis.
- Powder-temperature MV sensitivity and moving-target lead.

The test suite (`tools/test.sh`, 45 checks) compares against reference trajectories. Drop is within 0.08 MOA and wind within 0.09 MOA out to 1,000 yd. The one exception is a 10° incline case from Hornady's calculator, which is within 0.23 MOA. Hornady's 4-DOF drop is reproduced within 0.06 MOA, and magnetic declination matches all 100 NOAA test points.

The solver isn't the weak link. Your inputs are. Box BCs and box velocities are often optimistic: with the single box BC, the 147 gr ELD-M ends up **1.6 MOA** off Hornady's radar-based 4-DOF at 1,000 yd. So chronograph your rifle, shoot at distance, and use **Rifles → Truing**. True MV from a shot while the bullet is still fast (Mach ≥ 1.5: about 300–450 yd for the default load), and true BC from a far shot. [docs/RESEARCH.md](docs/RESEARCH.md) explains which inputs matter most and how to get each one.

## Development

No build step and no dependencies: plain ES modules, CSS, and a handwritten service worker.

- **Run locally:** `python3 -m http.server 8000` in this folder, then open <http://localhost:8000>. Add `?nosw` to the URL to bypass and clear the offline cache while editing.
- **Tests:** `tools/test.sh`. It uses the JavaScriptCore shell that ships with macOS, so no Node is needed.
- **After changing any app file, run `python3 tools/build-sw.py`.** It rewrites the offline file list and version in `sw.js`, and installed copies then show "An update is ready."
- **Icons:** `swift tools/make-icons.swift` redraws the PNG icons.

```
index.html            app shell; manifest.webmanifest, sw.js (offline cache)
css/app.css           all styling and the three themes
js/app.js             boot, router, theme, wake lock, service worker, auto weather
js/store.js           saved state (profiles, settings, conditions) in localStorage
js/calc.js            glue between the UI and the engine (units, clicks, truing)
js/actions.js         location + weather refresh, standard atmosphere, weather wind
js/engine/            solver, drag tables, atmosphere, stability, units
js/data/              ammunition library, handload bullets (bullets.js, generated), Lapua drag curves
js/sensors/           GPS, weather (Open-Meteo), level/compass, magnetic declination (WMM2025)
js/ui/                rulers, wind dial, sheets, number keypad, DOM helpers
js/views/             Solve, Card, Rifles, Settings screens and their sheets
tests/                engine tests and reference trajectories
tools/                test runner, service-worker builder, icon generator
docs/RESEARCH.md      research notes: data sources and how to collect inputs
```

## Data and licences

- **Drag tables** (G1, G7 and the other standard models): US Army Ballistic Research Laboratory data, public domain.
- **Ammunition**: the makers' published figures (Hornady G7 BCs at Mach 2.25 and 1.75, Federal, Berger, Nosler, Sierra, Sako). Lapua's Doppler-radar Cd curves were read from the `.drg` files in the reference project's data folder. Those numbers are Lapua's own measurements.
- **Handload bullets**: `js/data/bullets.js` is generated by `tools/import-projectiles.py` from the [Ammolytics projectiles dataset](https://github.com/ammolytics/projectiles) (MIT licence, © 2018 ammolytics): the makers' published diameters, weights and G1/G7 BCs, including Sierra's speed-banded BCs. It dates from 2018; newer bullets were added from the makers' pages.
- **Magnetic declination**: NOAA/BGS World Magnetic Model 2025, public domain.
- **Weather**: [Open-Meteo](https://open-meteo.com/), CC BY 4.0. The credit is shown next to the weather data in the app. Open-Meteo's free API is for non-commercial use (under 10,000 calls a day).
- **Reference project**: [ballistic.calculator.app.avalonia](https://github.com/nikolaygekht/ballistic.calculator.app.avalonia) (GPL-2.0) was read for formulas and data. No code was copied. The reference trajectories in `tests/fixtures` come from the test resources of the [BallisticCalculator](https://github.com/gehtsoft-usa/BallisticCalculator1) library (LGPL) and are used only by the tests.
- If this is ever sold or carries ads, it would need an Open-Meteo paid plan, and the Lapua data should be confirmed with Lapua.

## Disclaimer

Ballistic solutions are predictions. Confirm them with live fire, know your backstop, and follow your local laws.
