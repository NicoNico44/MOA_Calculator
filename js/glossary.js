// Plain-language definitions for every input and readout: what it is, and why it
// moves the shot. Shown in the edit sheets ("What is this?") and when a readout
// value is tapped.

export const GLOSSARY = {
  // ---------- conditions ----------
  temp: {
    term: 'Temperature',
    what: 'The air temperature where you are shooting.',
    why: 'Warm air is thinner, so the bullet loses less speed and drops less. Cold air is denser, so it slows sooner and hits lower. Temperature also changes how fast the powder burns: many loads lose or gain 1–2 fps per °F, and that can matter as much as the air itself. Set the powder sensitivity in the rifle profile to include it.',
  },
  pressure: {
    term: 'Barometric pressure',
    what: 'The weight of the air above you. Station pressure is the real reading where you stand. Sea-level pressure is the weather-report number, adjusted as if you were at sea level.',
    why: 'Pressure is the biggest single driver of air density. Lower pressure means thinner air and less drag, so the bullet keeps its speed and drops less. Use station pressure from a Kestrel when you have one; a sea-level reading is converted using your altitude.',
  },
  humidity: {
    term: 'Relative humidity',
    what: 'How much water vapour the air holds, as a percent of the most it could hold at this temperature.',
    why: 'Water vapour is lighter than the air it replaces, so humid air is slightly thinner and the bullet flies a hair flatter. It is the smallest weather effect; a rough guess is fine.',
  },
  altitude: {
    term: 'Altitude',
    what: 'Your height above sea level.',
    why: 'Air thins as you climb, so there is less drag and less drop up high. The app uses altitude to turn a sea-level pressure into the pressure where you stand. If you enter station pressure, that reading already includes your altitude.',
  },
  da: {
    term: 'Density altitude (DA)',
    what: 'The altitude in a standard atmosphere that has the same air density as yours right now. It rolls temperature, pressure and humidity into one number.',
    why: 'Drag depends on air density, so DA is what the bullet actually feels. Higher DA means thinner air, less drag and less drop. A hot day at 2,000 ft can fly like 5,000 ft. Two days with the same DA give the same dope.',
  },
  airDensity: {
    term: 'Air density',
    what: 'How heavy your air is compared with the standard atmosphere (sea level, 59 °F, 29.92 inHg).',
    why: 'Drag rises and falls directly with air density. Under 100% means thinner air and a flatter shot; over 100% means more drop.',
  },
  soundSpeed: {
    term: 'Speed of sound',
    what: 'How fast sound travels in this air. It depends mostly on temperature.',
    why: 'A bullet\'s drag depends on its Mach number: its speed divided by the speed of sound. Near Mach 1 drag changes sharply and flight gets less predictable.',
  },
  angle: {
    term: 'Shooting angle',
    what: 'The incline from you to the target: + uphill, − downhill.',
    why: 'Gravity only acts across the level part of the distance, so on a steep shot, up or down, the bullet hits high if you dial for the full line-of-sight distance. The app corrects for it. It matters little under 10° and a lot past 20°.',
  },
  wind: {
    term: 'Wind',
    what: 'How fast the wind blows and the clock direction it comes from: 3 o\'clock is from your right, 12 is from the target.',
    why: 'Crosswind pushes the bullet sideways, and the push grows fast with distance because the bullet slows and spends longer in the air. A 3 or 9 o\'clock wind has full effect; 1, 5, 7 or 11 o\'clock about half. Wind is the biggest cause of misses at long range.',
  },
  distance: {
    term: 'Distance',
    what: 'The line-of-sight range to the target, as your rangefinder reads it.',
    why: 'Drop and wind drift grow faster than distance: twice as far can mean three to four times the drop. A small ranging error at long range costs far more than the same error up close.',
  },

  // ---------- solution ----------
  elevation: {
    term: 'Elevation',
    what: 'How far to dial or hold up (or down) to hit at this distance. MOA is a minute of angle, 1/60 of a degree: about 1.05 in at 100 yd and 10.5 in at 1,000 yd. Clicks are that amount in your scope\'s turret clicks.',
    why: 'Your scope is zeroed at one distance. Past it the bullet falls below the line of sight, so you tilt the barrel up by this angle.',
  },
  windage: {
    term: 'Windage',
    what: 'How far to dial or hold left or right, with the direction and turret clicks.',
    why: 'It cancels the wind\'s push, plus spin drift and Coriolis when they are switched on in Settings, plus any windage offset in the rifle profile.',
  },
  velocity: {
    term: 'Impact velocity',
    what: 'How fast the bullet is still going when it reaches the target.',
    why: 'A slower bullet drops and drifts more. Below about 1,340 fps (Mach 1.2) it becomes transonic, where some bullets wobble and spread. Hunting bullets also need a minimum impact speed to expand; check the maker\'s rating.',
  },
  energy: {
    term: 'Impact energy',
    what: 'The bullet\'s kinetic energy at the target, in foot-pounds.',
    why: 'A common rule of thumb for hunting: about 1,000 ft·lb for deer-sized game and 1,500 for elk. It does not change where the bullet lands.',
  },
  time: {
    term: 'Time of flight',
    what: 'Seconds from the muzzle to the target.',
    why: 'The longer the bullet is in the air, the more the wind can push it and the farther a moving target travels before it arrives. Lead is worked out from it.',
  },
  drop: {
    term: 'Drop',
    what: 'How far the bullet is below your line of sight at this distance, in inches.',
    why: 'This is what the elevation correction undoes: elevation is the drop turned into an angle.',
  },
  lead: {
    term: 'Lead',
    what: 'How far ahead of a moving target to aim, in the direction it is moving.',
    why: 'The target keeps moving while the bullet flies. Lead is the target\'s speed times the time of flight, turned into an angle.',
  },
  cross: {
    term: 'Crosswind',
    what: 'The part of the wind that blows across the bullet\'s path, in mph. The arrow shows which way it pushes.',
    why: 'Only this part moves the bullet sideways, so it is what drives your windage.',
  },
  head: {
    term: 'Head / tail wind',
    what: 'The part of the wind blowing along the bullet\'s path: a headwind toward you, a tailwind from behind.',
    why: 'A headwind adds a little drag and drop; a tailwind takes a little away. The effect is small, usually a fraction of a MOA even far out.',
  },
  transonic: {
    term: 'Transonic',
    what: 'The bullet has slowed to between Mach 1.0 and 1.2, roughly 1,125–1,350 fps.',
    why: 'Air flow around the bullet turns unsteady. Some bullets wobble and group poorly here, and drag is harder to predict. Confirm your dope at these distances.',
  },
  subsonic: {
    term: 'Subsonic',
    what: 'The bullet is now slower than the speed of sound.',
    why: 'Passing back through the sound barrier often upsets the bullet, and accuracy can fall apart. Treat the solution as rough.',
  },
  sg: {
    term: 'Stability (Sg)',
    what: 'The gyroscopic stability factor: how well your barrel\'s twist spins this bullet steady in this air (Miller formula).',
    why: 'Above 1.4 the bullet is fully stable. Between 1.0 and 1.4 it is marginal: it can lose some BC and accuracy. Under 1.0 it may tumble. Thin, warm air helps; cold, dense air hurts.',
  },
  // ---------- ammunition ----------
  ammoType: {
    term: 'Factory load or bullet',
    what: 'A factory load is loaded ammunition with a box velocity. A bullet is a component for handloading: you supply the velocity.',
    why: 'Box velocities come from a long test barrel, so either way your chronograph number beats the listed one.',
  },
  weight: {
    term: 'Bullet weight',
    what: 'The bullet\'s mass in grains (7,000 grains = 1 lb).',
    why: 'Heavier bullets of the same calibre usually carry a higher BC and keep their speed better, but start slower.',
  },
  diameter: {
    term: 'Diameter',
    what: 'The bullet\'s diameter in inches, e.g. .264 for 6.5 mm or .308 for .30 cal.',
    why: 'Used with weight for sectional density and stability.',
  },
  bc: {
    term: 'Ballistic coefficient (BC)',
    what: 'How well the bullet slips through the air compared with a reference shape. Higher is better.',
    why: 'BC sets how fast the bullet slows down, which drives drop and wind drift far out. Some makers give several BCs for different speeds; the app uses all of them.',
  },
  dragModel: {
    term: 'Drag model (G1 / G7)',
    what: 'The reference shape a BC is measured against: G1 is a flat-base bullet, G7 a long boat-tail like modern match and long-range bullets.',
    why: 'A G7 BC stays truer across speeds for boat-tail bullets, so it predicts long range better. Radar curves skip BC altogether.',
  },
  mvBox: {
    term: 'Box velocity',
    what: 'The maker\'s muzzle velocity, usually from a 24" test barrel.',
    why: 'Your barrel, chamber and temperature will differ, often by 50–100 fps. Chronograph your rifle and enter that in the profile.',
  },
  length: {
    term: 'Bullet length',
    what: 'Overall length of the bullet in inches.',
    why: 'Only used for stability (Sg), spin drift and aero jump. When it is not listed the app estimates it; measuring one gives a better Sg.',
  },
  source: {
    term: 'Source',
    what: 'Who published these figures.',
    why: 'Maker figures are box numbers. The Truing section of the rifle profile corrects them for your rifle at distance.',
  },
  w10: {
    term: '10 mph column',
    what: 'The wind hold for a 10 mph full-value (3 or 9 o\'clock) wind at each distance.',
    why: 'Scale it to the wind you read: half for 5 mph, half again for a 45° wind. It is the quickest way to adjust when the wind changes.',
  },
};
