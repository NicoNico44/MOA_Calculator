// Ammunition / bullet library.
//
// Sources (see docs/RESEARCH.md):
//  • Hornady — G7 ballistic coefficients at Mach 2.25 and Mach 1.75 from
//    hornady.com/bc (ICAO atmosphere). Both are used as a Mach-banded BC,
//    which tracks Hornady's radar drag better than one box number.
//  • Federal Gold Medal / Berger — values printed on the maker's product pages.
//  • Lapua — the bullet's own Doppler-radar Cd curve (lapuaDrag.js).
// Muzzle velocities are the advertised box (24" test barrel unless noted) or a
// typical figure for handloads. Your rifle's chronographed velocity always wins:
// the MV lives in the rifle profile.

import { LAPUA_CURVES } from './lapuaDrag.js';

function hornady(id, name, caliber, weightGr, diameterIn, g7at225, g7at175, mvFps, opts = {}) {
  return {
    id: `hornady-${id}`,
    maker: 'Hornady',
    name,
    caliber,
    kind: opts.kind || 'factory',
    mvFps,
    barrelIn: opts.barrelIn || 24,
    bullet: {
      weightGr,
      diameterIn,
      lengthIn: opts.lengthIn || null,
      dragModel: 'G7',
      bc: g7at225,
      bcPoints: [[1.75, g7at175], [2.25, g7at225]],
    },
    source: `Hornady G7 ${g7at225.toFixed(3)} @ Mach 2.25 / ${g7at175.toFixed(3)} @ Mach 1.75${opts.note ? ' · ' + opts.note : ''}`,
  };
}

function single(maker, id, name, caliber, bullet, mvFps, source, kind = 'factory') {
  return { id: `${maker.toLowerCase()}-${id}`, maker, name, caliber, kind, mvFps, barrelIn: 24, bullet, source };
}

function lapua(curveId, caliber, diameterIn, mvFps) {
  const c = LAPUA_CURVES.find((x) => x.id === curveId);
  if (!c) throw new Error(`Missing Lapua curve ${curveId}`);
  return {
    id: c.id,
    maker: 'Lapua',
    name: c.label.replace(/^Lapua /, ''),
    caliber,
    kind: 'bullet',
    mvFps,
    bullet: {
      weightGr: c.weightGr,
      diameterIn,
      lengthIn: c.lengthIn,
      dragModel: 'CUSTOM',
      curveId: c.id,
    },
    source: 'Lapua Doppler radar drag curve',
  };
}

export const AMMO_LIBRARY = [
  // 6.5 Creedmoor
  hornady('65cm-140-eldm', '140 gr ELD Match', '6.5 Creedmoor', 140, 0.264, 0.326, 0.310, 2710),
  hornady('65cm-147-eldm', '147 gr ELD Match', '6.5 Creedmoor', 147, 0.264, 0.351, 0.321, 2695),
  hornady('65cm-143-eldx', '143 gr ELD-X Precision Hunter', '6.5 Creedmoor', 143, 0.264, 0.314, 0.294, 2700),
  hornady('65-120-eldm', '120 gr ELD Match (bullet)', '6.5 Creedmoor', 120, 0.264, 0.245, 0.227, 2900, { kind: 'bullet', note: 'typical 6.5 CM MV' }),
  hornady('65-130-eldm', '130 gr ELD Match (bullet)', '6.5 Creedmoor', 130, 0.264, 0.279, 0.269, 2800, { kind: 'bullet', note: 'typical 6.5 CM MV' }),
  single('Federal', '65cm-130-berger', 'Gold Medal 130 gr Berger AR Hybrid OTM', '6.5 Creedmoor',
    { weightGr: 130, diameterIn: 0.264, lengthIn: null, dragModel: 'G7', bc: 0.287 }, 2825, 'Federal: G7 .287 (G1 .560)'),
  single('Federal', '65cm-140-smk', 'Gold Medal 140 gr Sierra MatchKing', '6.5 Creedmoor',
    { weightGr: 140, diameterIn: 0.264, lengthIn: null, dragModel: 'G7', bc: 0.261 }, 2675, 'Federal: G7 .261 (G1 .535) · GM65CRD1'),
  single('Berger', '65-140-hybrid', '140 gr Hybrid Target (bullet)', '6.5 Creedmoor',
    { weightGr: 140, diameterIn: 0.264, lengthIn: 1.407, dragModel: 'G7', bc: 0.311 }, 2700, 'Berger: G7 .311 (G1 .607) · typical 6.5 CM MV', 'bullet'),
  single('Sako', '65cm-120-powerhead-blade', 'Powerhead Blade 120 gr', '6.5 Creedmoor',
    { weightGr: 120, diameterIn: 0.264, lengthIn: null, dragModel: 'G1', bc: 0.348 }, 2871, 'Sako: G1 .348 · 875 m/s box velocity · lead-free copper'),
  lapua('lapua-scenar-l-136-gr-gb546', '6.5 Creedmoor', 0.264, 2700),
  lapua('lapua-scenar-l-120-gr-gb547', '6.5 Creedmoor', 0.264, 2900),
  lapua('lapua-scenar-139-gr-gb458', '6.5 Creedmoor', 0.264, 2700),
  lapua('lapua-scenar-123-gr-gb489', '6.5 Creedmoor', 0.264, 2800),

  // 6.5 PRC / Grendel
  hornady('65prc-147-eldm', '147 gr ELD Match', '6.5 PRC', 147, 0.264, 0.351, 0.321, 2910),
  hornady('65prc-143-eldx', '143 gr ELD-X Precision Hunter', '6.5 PRC', 143, 0.264, 0.314, 0.294, 2960),
  hornady('65g-123-eldm', '123 gr ELD Match', '6.5 Grendel', 123, 0.264, 0.255, 0.242, 2580),

  // 6mm
  hornady('6cm-108-eldm', '108 gr ELD Match', '6mm Creedmoor', 108, 0.243, 0.270, 0.261, 2960),
  hornady('6cm-103-eldx', '103 gr ELD-X Precision Hunter', '6mm Creedmoor', 103, 0.243, 0.258, 0.251, 3050),
  hornady('6arc-108-eldm', '108 gr ELD Match', '6mm ARC', 108, 0.243, 0.270, 0.261, 2750),
  lapua('lapua-scenar-l-105-gr-gb542', '6mm Creedmoor', 0.243, 2950),
  lapua('lapua-scenar-l-90-gr-gb543', '6mm Creedmoor', 0.243, 3100),

  // .223 / .224
  hornady('223-73-eldm', '73 gr ELD Match', '.223 Remington', 73, 0.224, 0.200, 0.192, 2790),
  hornady('224-88-eldm', '88 gr ELD Match (bullet)', '.22 cal (.224)', 88, 0.224, 0.274, 0.266, 2700, { kind: 'bullet', note: 'needs 1:7 or faster' }),
  single('Federal', '223-69-smk', 'Gold Medal 69 gr Sierra MatchKing', '.223 Remington',
    { weightGr: 69, diameterIn: 0.224, lengthIn: null, dragModel: 'G7', bc: 0.165 }, 2950, 'Federal: G7 .165 (G1 .301)'),
  lapua('lapua-scenar-l-77-gr-gb545', '.223 Remington', 0.224, 2750),
  lapua('lapua-scenar-l-69-gr-gb544', '.223 Remington', 0.224, 2850),

  // .270 / 7mm
  hornady('270-145-eldx', '145 gr ELD-X Precision Hunter', '.270 Winchester', 145, 0.277, 0.270, 0.257, 2970),
  hornady('7prc-180-eldm', '180 gr ELD Match', '7mm PRC', 180, 0.284, 0.391, 0.368, 2975, { note: '1:8.75 twist values' }),
  hornady('7prc-175-eldx', '175 gr ELD-X Precision Hunter', '7mm PRC', 175, 0.284, 0.347, 0.341, 3000),
  hornady('7rm-162-eldx', '162 gr ELD-X Precision Hunter', '7mm Rem Mag', 162, 0.284, 0.318, 0.308, 2940),
  lapua('lapua-scenar-l-180-gr-gb554', '7mm Rem Mag', 0.284, 2900),
  lapua('lapua-scenar-l-150-gr-gb553', '7mm-08 / .284', 0.284, 2850),

  // .308 Winchester
  hornady('308-168-eldm', '168 gr ELD Match', '.308 Winchester', 168, 0.308, 0.263, 0.251, 2700),
  hornady('308-178-eldm', '178 gr ELD Match', '.308 Winchester', 178, 0.308, 0.275, 0.254, 2600),
  hornady('308-178-eldx', '178 gr ELD-X Precision Hunter', '.308 Winchester', 178, 0.308, 0.278, 0.271, 2600),
  single('Federal', '308-175-smk', 'Gold Medal 175 gr Sierra MatchKing', '.308 Winchester',
    { weightGr: 175, diameterIn: 0.308, lengthIn: 1.242, dragModel: 'G7', bc: 0.250 }, 2600, 'Federal: G7 .250 (G1 .505)'),
  single('Federal', '308-168-smk', 'Gold Medal 168 gr Sierra MatchKing', '.308 Winchester',
    { weightGr: 168, diameterIn: 0.308, lengthIn: null, dragModel: 'G7', bc: 0.224 }, 2650, 'Federal: G7 .224 (G1 .462)'),
  lapua('lapua-scenar-l-155-gr-gb552', '.308 Winchester', 0.308, 2900),
  lapua('lapua-scenar-167-gr-gb422', '.308 Winchester', 0.308, 2750),
  lapua('lapua-scenar-l-175-gr-gb550', '.308 Winchester', 0.308, 2650),
  lapua('lapua-scenar-185-gr-gb432', '.308 Winchester', 0.308, 2600),

  // .300 magnums
  hornady('300wm-178-eldx', '178 gr ELD-X Precision Hunter', '.300 Win Mag', 178, 0.308, 0.278, 0.271, 2960),
  hornady('300wm-200-eldx', '200 gr ELD-X Precision Hunter', '.300 Win Mag', 200, 0.308, 0.301, 0.291, 2850),
  single('Federal', '300wm-190-smk', 'Gold Medal 190 gr Sierra MatchKing', '.300 Win Mag',
    { weightGr: 190, diameterIn: 0.308, lengthIn: null, dragModel: 'G7', bc: 0.275 }, 2900, 'Federal: G7 .275 (G1 .533)'),
  lapua('lapua-scenar-l-220-gr-gb551', '.300 Win Mag', 0.308, 2750),
  hornady('300prc-225-eldm', '225 gr ELD Match', '.300 PRC', 225, 0.308, 0.391, 0.362, 2810, { note: '1:10 twist values' }),
  hornady('300prc-212-eldx', '212 gr ELD-X Precision Hunter', '.300 PRC', 212, 0.308, 0.334, 0.324, 2860, { note: '1:10 twist values' }),

  // .338 Lapua Magnum
  hornady('338lm-285-eldm', '285 gr ELD Match', '.338 Lapua Mag', 285, 0.338, 0.417, 0.400, 2745, { barrelIn: 27 }),
  hornady('338-270-eldx', '270 gr ELD-X (bullet)', '.338 Lapua Mag', 270, 0.338, 0.381, 0.372, 2800, { kind: 'bullet', note: 'typical MV' }),
  lapua('lapua-scenar-250-gr-gb488', '.338 Lapua Mag', 0.338, 2950),
  lapua('lapua-lock-base-250-gr-b408', '.338 Lapua Mag', 0.338, 2950),
  lapua('lapua-scenar-300-gr-gb528', '.338 Lapua Mag', 0.338, 2720),
];

export function findAmmo(id) {
  return AMMO_LIBRARY.find((a) => a.id === id) || null;
}

export function curveById(id) {
  return LAPUA_CURVES.find((c) => c.id === id) || null;
}

/** Calibers in library order, for grouping in the picker. */
export function caliberGroups() {
  const groups = new Map();
  for (const a of AMMO_LIBRARY) {
    if (!groups.has(a.caliber)) groups.set(a.caliber, []);
    groups.get(a.caliber).push(a);
  }
  return groups;
}
