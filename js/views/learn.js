// "What is this?" — definitions from the glossary, plus a live line showing what a
// change in that condition would do to the shot you have set up right now.

import { h, fixed, int } from '../ui/dom.js';
import { openSheet } from '../ui/sheet.js';
import { store, activeRifle } from '../store.js';
import { solveState, stationPressure, toScope, scopeUnitLabel, scopeDecimals } from '../calc.js';
import { GLOSSARY } from '../glossary.js';

/** A collapsed "What is X?" panel for the top of an edit sheet. */
export function learnBlock(key) {
  const g = GLOSSARY[key];
  if (!g) return null;
  const body = h('div', { class: 'learn__body' });
  const details = h('details', { class: 'learn' },
    h('summary', { class: 'learn__sum' }, h('span', { class: 'learn__i', 'aria-hidden': 'true' }, 'i'), `What is ${g.term.toLowerCase()}, and why does it matter?`),
    body);
  // filled when opened, so the live line reflects the latest shot
  details.addEventListener('toggle', () => { if (details.open) body.replaceChildren(...learnContent(key)); });
  return details;
}

/** Open a small sheet that explains a readout. `value` is the current reading, if any. */
export function explain(key, value) {
  const g = GLOSSARY[key];
  if (!g) return;
  openSheet({
    title: g.term,
    body: h('div', { class: 'learn learn--sheet' },
      value ? h('p', { class: 'learn__value' }, value) : null,
      ...learnContent(key)),
  });
}

function learnContent(key) {
  const g = GLOSSARY[key];
  const line = hereLine(key);
  return [
    h('p', { class: 'learn__what' }, g.what),
    h('p', { class: 'learn__why' }, h('b', null, 'Why it matters. '), g.why),
    line ? h('p', { class: 'learn__here' }, h('b', null, 'Right now: '), line) : null,
  ];
}

/** What a typical change in this condition does to the current shot, from the solver. */
function hereLine(key) {
  try {
    const s = store.get();
    const rifle = activeRifle(s);
    const d = Number(s.shot.distanceYd);
    const base = solveState(s, rifle).traj?.at(d);
    if (!base) return null;
    const e = s.env;
    const atm = { tempF: Number(e.tempF), pressureInHg: stationPressure(e), humidity: Number(e.humidity), altitudeFt: Number(e.altitudeFt) || 0 };
    // keep the zero where it is, so only the shot sees the change
    const zero = { zeroAtmosphere: rifle.zeroAtmosphere || atm };
    const unit = scopeUnitLabel(rifle);
    const dec = scopeDecimals(rifle);
    const tiny = 0.5 * 10 ** -dec;
    const at = (over) => solveState(s, rifle, { ...zero, ...over }).traj?.at(d);
    const elevChange = (over, label) => {
      const p = at(over);
      if (!p) return null;
      const x = toScope(p.elevMoa - base.elevMoa, rifle);
      if (Math.abs(x) < tiny) return `${label} barely changes elevation at ${int(d)} yd.`;
      return `${label} needs ${fixed(Math.abs(x), dec)} ${unit} ${x > 0 ? 'more' : 'less'} elevation at ${int(d)} yd.`;
    };
    const thinner = { atmosphere: { ...atm, pressureInHg: atm.pressureInHg * 0.9644 } }; // ≈ 1,000 ft higher

    switch (key) {
      case 'temp':
        return elevChange({ atmosphere: { ...atm, tempF: atm.tempF + 10 } }, '10 °F warmer');
      case 'pressure':
        return elevChange({ atmosphere: { ...atm, pressureInHg: atm.pressureInHg - 0.5 } }, '0.5 inHg lower pressure');
      case 'humidity': {
        const up = atm.humidity <= 50;
        return elevChange({ atmosphere: { ...atm, humidity: up ? atm.humidity + 50 : atm.humidity - 50 } }, up ? '50% more humidity' : '50% less humidity');
      }
      case 'altitude':
        return e.pressureType === 'station'
          ? 'you entered station pressure, so altitude on its own changes almost nothing.'
          : elevChange(thinner, 'Shooting 1,000 ft higher');
      case 'da':
      case 'airDensity':
        return elevChange(thinner, 'About 1,000 ft more density altitude');
      case 'angle': {
        const a = Number(s.shot.lookAngleDeg) || 0;
        if (Math.abs(a) >= 1) {
          const flat = at({ lookAngleDeg: 0 });
          if (!flat) return null;
          const x = toScope(flat.elevMoa - base.elevMoa, rifle);
          return `this ${int(Math.abs(a))}° ${a > 0 ? 'uphill' : 'downhill'} shot needs ${fixed(Math.abs(x), dec)} ${unit} less elevation than the same distance on the flat.`;
        }
        return elevChange({ lookAngleDeg: 20 }, 'A 20° uphill or downhill shot');
      }
      case 'wind':
      case 'cross': {
        const one = at({ wind: { speedMph: 1, fromDeg: 90 } });
        const none = at({ wind: { speedMph: 0, fromDeg: 0 } });
        if (!one || !none) return null;
        const x = Math.abs(toScope(one.windMoa - none.windMoa, rifle));
        return `each 1 mph of full-value crosswind moves the bullet ${fixed(x, dec + 1)} ${unit} (${fixed(Math.abs(one.windageIn - none.windageIn), 1)} in) at ${int(d)} yd.`;
      }
      case 'velocity':
        return base.mach < 1 ? 'subsonic at this distance.' : base.mach < 1.2 ? 'transonic at this distance.' : `Mach ${fixed(base.mach, 2)}, comfortably supersonic.`;
      default:
        return null;
    }
  } catch {
    return null;
  }
}
