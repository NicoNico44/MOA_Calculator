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

//  • Bullets for handloading — the Ammolytics "projectiles" dataset of makers'
//    published specs (bullets.js, MIT licence), plus newer bullets from the
//    makers' own pages (Berger EOL / LR Hybrid, Nosler, Sierra TMK).
//
// Every entry has the same shape, so the app can show it the same way:
//   { id, maker, name, caliber, section, kind, mvFps, barrelIn, src, note,
//     bullet: { weightGr, diameterIn, lengthIn, dragModel, bc, bcPoints?, g1?, g7?, curveId? } }
//   section 'cartridge' = grouped by cartridge (factory loads, popular picks)
//   section 'bore'      = handload bullets grouped by bullet diameter

import { LAPUA_CURVES } from './lapuaDrag.js';
import { BULLET_ROWS } from './bullets.js';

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
    src: 'Hornady (G7 by speed, hornady.com/bc)',
    note: opts.note || '',
  };
}

// `source` reads "Maker: G7 .287 (G1 .560) · extra note"; the G1 in brackets is kept
// alongside, and anything after " · " becomes the note.
function single(maker, id, name, caliber, bullet, mvFps, source, kind = 'factory') {
  const [head, ...rest] = source.split(' · ');
  const g1 = /G1 \.(\d+)/.exec(head);
  const b = { ...bullet };
  if (b.dragModel === 'G7') { b.g7 = b.bc; if (g1 && !b.g1) b.g1 = Number(`0.${g1[1]}`); }
  if (b.dragModel === 'G1') b.g1 = b.bc;
  return {
    id: `${maker.toLowerCase()}-${id}`, maker, name, caliber, kind, mvFps, barrelIn: 24, bullet: b,
    src: head.split(':')[0].trim(), note: rest.join(' · '),
  };
}

// A handload bullet from a maker's own page, grouped by diameter.
function bullet(maker, id, line, diameterIn, weightGr, { g7 = 0, g1 = 0, lengthIn = null, src = maker, note = '' }) {
  return {
    id: `${maker.toLowerCase()}-b-${id}`, maker, name: `${weightGr} gr ${line}`, line, caliber: boreLabel(diameterIn),
    section: 'bore', kind: 'bullet', mvFps: null, barrelIn: null, src, note,
    bullet: { weightGr, diameterIn, lengthIn, dragModel: g7 ? 'G7' : 'G1', bc: g7 || g1, g7: g7 || undefined, g1: g1 || undefined },
  };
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
    src: 'Lapua (Doppler radar)',
    note: '',
  };
}

// bullet diameter → group for handload bullets (nearby diameters share a group)
const BORES = [
  [0.172, '.17 cal (.172)'], [0.204, '.20 cal (.204)'], [0.224, '.22 cal (.224)'], [0.243, '6 mm (.243)'],
  [0.257, '.25 cal (.257)'], [0.264, '6.5 mm (.264)'], [0.277, '.270 cal (.277)'], [0.284, '7 mm (.284)'],
  [0.308, '.30 cal (.308)'], [0.311, '.303 / 7.62×39 (.311)'], [0.323, '8 mm (.323)'], [0.338, '.338 cal (.338)'],
  [0.348, '.348 cal (.348)'], [0.358, '.35 cal (.358)'], [0.366, '9.3 mm (.366)'], [0.375, '.375 cal (.375)'],
  [0.411, '.405 cal (.411)'], [0.416, '.416 cal (.416)'], [0.423, '.423 cal (.423)'], [0.43, '.44 cal (.430)'],
  [0.452, '.45 cal (.452)'], [0.458, '.458 cal (.458)'], [0.474, '.470 cal (.474)'], [0.5, '.50 cal (.500–.510)'],
  [0.505, '.50 cal (.500–.510)'], [0.51, '.50 cal (.500–.510)'],
];
export function boreLabel(d) {
  let best = null;
  for (const [dia, name] of BORES) if (Math.abs(dia - d) <= 0.0045 && (!best || Math.abs(dia - d) < Math.abs(best[0] - d))) best = [dia, name];
  return best ? best[1] : `${String(Math.round(d * 1000) / 1000).replace(/^0/, '')} in`;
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
    { weightGr: 140, diameterIn: 0.264, lengthIn: null, dragModel: 'G7', bc: 0.261 }, 2675, 'Federal: G7 .261 (G1 .535) · Part no. GM65CRD1'),
  single('Federal', '65cm-130-ta', 'Terminal Ascent 130 gr', '6.5 Creedmoor',
    { weightGr: 130, diameterIn: 0.264, lengthIn: null, dragModel: 'G7', bc: 0.263, g1: 0.532 }, 2825, 'Federal · G7 from Federal’s 6.5 PRC listing of the same bullet'),
  single('Federal', '65cm-140-berger', 'Gold Medal 140 gr Berger Hybrid OTM', '6.5 Creedmoor',
    { weightGr: 140, diameterIn: 0.264, lengthIn: 1.407, dragModel: 'G7', bc: 0.311, g1: 0.607 }, 2725, 'Federal · BC from Berger'),
  single('Berger', '65cm-140-hybrid-ammo', 'Hybrid Target 140 gr', '6.5 Creedmoor',
    { weightGr: 140, diameterIn: 0.264, lengthIn: 1.407, dragModel: 'G7', bc: 0.311, g1: 0.607 }, 2750, 'Berger'),
  single('Berger', '65cm-144-lrht-ammo', 'Long Range Hybrid Target 144 gr', '6.5 Creedmoor',
    { weightGr: 144, diameterIn: 0.264, lengthIn: null, dragModel: 'G7', bc: 0.336 }, 2830, 'Berger'),
  single('Berger', '65cm-156-eol-ammo', 'Elite Hunter 156 gr EOL', '6.5 Creedmoor',
    { weightGr: 156, diameterIn: 0.264, lengthIn: null, dragModel: 'G7', bc: 0.347, g1: 0.679 }, 2680, 'Berger · needs 1:8" twist or faster'),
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
  single('Federal', '65prc-130-ta', 'Terminal Ascent 130 gr', '6.5 PRC',
    { weightGr: 130, diameterIn: 0.264, lengthIn: null, dragModel: 'G7', bc: 0.263, g1: 0.532 }, 3000, 'Federal'),
  single('Federal', '65prc-140-berger', 'Gold Medal 140 gr Berger Hybrid OTM', '6.5 PRC',
    { weightGr: 140, diameterIn: 0.264, lengthIn: 1.407, dragModel: 'G7', bc: 0.311, g1: 0.607 }, 2925, 'Federal · BC from Berger'),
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
  single('Federal', '7rm-155-ta', 'Terminal Ascent 155 gr', '7mm Rem Mag',
    { weightGr: 155, diameterIn: 0.284, lengthIn: null, dragModel: 'G1', bc: 0.586 }, 3000, 'Federal: G1 .586'),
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
  single('Federal', '308-175-ta', 'Terminal Ascent 175 gr', '.308 Winchester',
    { weightGr: 175, diameterIn: 0.308, lengthIn: null, dragModel: 'G7', bc: 0.258, g1: 0.520 }, 2600, 'Federal · G7 from a Federal Custom Shop ballistics report'),
  single('Federal', '308-185-berger', 'Gold Medal 185 gr Berger Juggernaut OTM', '.308 Winchester',
    { weightGr: 185, diameterIn: 0.308, lengthIn: null, dragModel: 'G7', bc: 0.284, g1: 0.555 }, 2600, 'Federal · BC from Berger · Federal listings vary on velocity: chronograph it'),
  lapua('lapua-scenar-l-155-gr-gb552', '.308 Winchester', 0.308, 2900),
  lapua('lapua-scenar-167-gr-gb422', '.308 Winchester', 0.308, 2750),
  lapua('lapua-scenar-l-175-gr-gb550', '.308 Winchester', 0.308, 2650),
  lapua('lapua-scenar-185-gr-gb432', '.308 Winchester', 0.308, 2600),

  // .30-06
  hornady('3006-178-eldx', '178 gr ELD-X Precision Hunter', '.30-06 Springfield', 178, 0.308, 0.278, 0.271, 2750),

  // .300 magnums
  hornady('300wm-178-eldx', '178 gr ELD-X Precision Hunter', '.300 Win Mag', 178, 0.308, 0.278, 0.271, 2960),
  hornady('300wm-200-eldx', '200 gr ELD-X Precision Hunter', '.300 Win Mag', 200, 0.308, 0.301, 0.291, 2850),
  single('Federal', '300wm-190-smk', 'Gold Medal 190 gr Sierra MatchKing', '.300 Win Mag',
    { weightGr: 190, diameterIn: 0.308, lengthIn: null, dragModel: 'G7', bc: 0.275 }, 2900, 'Federal: G7 .275 (G1 .533)'),
  single('Federal', '300wm-200-ta', 'Terminal Ascent 200 gr', '.300 Win Mag',
    { weightGr: 200, diameterIn: 0.308, lengthIn: null, dragModel: 'G1', bc: 0.608 }, 2810, 'Federal: G1 .608'),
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

// newer bullets the dataset predates, from the makers' own pages
const NEW_BULLETS = [
  bullet('Berger', '65-144-lrht', 'Long Range Hybrid Target', 0.264, 144, { g7: 0.336, note: 'needs 1:8" twist or faster' }),
  bullet('Berger', '65-156-eol', 'EOL Elite Hunter', 0.264, 156, { g7: 0.347, g1: 0.679, note: 'needs 1:8" twist or faster' }),
  bullet('Berger', '270-170-eol', 'EOL Elite Hunter', 0.277, 170, { g7: 0.339, g1: 0.662, note: 'needs 1:9" twist or faster' }),
  bullet('Berger', '7-195-eol', 'EOL Elite Hunter', 0.284, 195, { g7: 0.387, note: 'needs 1:9" twist or faster' }),
  bullet('Berger', '30-185-jugg', 'Juggernaut Target', 0.308, 185, { g7: 0.284, g1: 0.555 }),
  bullet('Berger', '30-215-hybrid', 'Hybrid Target', 0.308, 215, { g7: 0.354, g1: 0.691, note: 'needs 1:10" twist or faster' }),
  bullet('Berger', '30-245-eol', 'EOL Elite Hunter', 0.308, 245, { g7: 0.413, g1: 0.807, note: 'needs 1:9" twist or faster' }),
  bullet('Nosler', '65-142-ablr', 'AccuBond Long Range', 0.264, 142, { g1: 0.625, src: 'Nosler load data' }),
  bullet('Nosler', '65-140-rdf', 'RDF', 0.264, 140, { g1: 0.658, src: 'Nosler load data' }),
  bullet('Nosler', '7-175-ablr', 'AccuBond Long Range', 0.284, 175, { g1: 0.672 }),
  bullet('Sierra', '7-185-tmk', 'Tipped MatchKing', 0.284, 185, { g7: 0.346, g1: 0.685 }),
];

// "120 gr ELD Match (bullet)" and "ELD Match" name the same bullet
const lineKey = (name) => name.toLowerCase().replace(/\(bullet\)|\d+(\.\d+)? ?gr|gb\d+|[^a-z]/g, '');

function fromRow([maker, sku, diameterIn, weightGr, line, g1, g7, bands]) {
  // Sierra publishes G1 BCs by speed band: one knot per band, at its middle (Mach at 1,116 fps)
  let bcPoints;
  if (bands) {
    bcPoints = bands.map(([from], i) => {
      const to = i === 0 ? from + 600 : bands[i - 1][0];
      return [Math.round(((from + to) / 2 / 1116.45) * 1000) / 1000, bands[i][1]];
    });
  }
  return {
    id: `db-${maker.toLowerCase()}-${String(sku).toLowerCase().replace(/[^a-z0-9]+/g, '')}`,
    maker, name: `${weightGr} gr ${line}`, line, caliber: boreLabel(diameterIn),
    section: 'bore', kind: 'bullet', mvFps: null, barrelIn: null,
    src: `${maker} (via the Ammolytics dataset, 2018)`, note: sku ? `Part no. ${sku}` : '',
    bullet: {
      weightGr, diameterIn, lengthIn: null,
      dragModel: g7 ? 'G7' : 'G1', bc: g7 || g1,
      g7: g7 || undefined, g1: g1 || undefined,
      bcBands: bands || undefined,
      ...(bcPoints && !g7 ? { bcPoints } : {}),
    },
  };
}

for (const a of AMMO_LIBRARY) a.section = a.section || 'cartridge';
const known = new Set(AMMO_LIBRARY.map((a) => `${a.maker}|${a.bullet.diameterIn.toFixed(3)}|${a.bullet.weightGr}|${lineKey(a.name)}`));
for (const b of NEW_BULLETS) {
  known.add(`${b.maker}|${b.bullet.diameterIn.toFixed(3)}|${b.bullet.weightGr}|${lineKey(b.name)}`);
  AMMO_LIBRARY.push(b);
}
for (const row of BULLET_ROWS) {
  const b = fromRow(row);
  const key = `${b.maker}|${b.bullet.diameterIn.toFixed(3)}|${b.bullet.weightGr}|${lineKey(b.line)}`;
  if (known.has(key)) continue; // already listed with better data
  known.add(key);
  AMMO_LIBRARY.push(b);
}

const BY_ID = new Map(AMMO_LIBRARY.map((a) => [a.id, a]));

export function findAmmo(id) {
  return BY_ID.get(id) || null;
}

export function curveById(id) {
  return LAPUA_CURVES.find((c) => c.id === id) || null;
}

/** Groups for the picker: cartridges in library order, then bullets by diameter. */
export function libraryGroups() {
  const groups = new Map();
  const bore = AMMO_LIBRARY.filter((a) => a.section === 'bore')
    .sort((x, y) => x.bullet.diameterIn - y.bullet.diameterIn || x.maker.localeCompare(y.maker) || x.bullet.weightGr - y.bullet.weightGr);
  for (const a of [...AMMO_LIBRARY.filter((x) => x.section !== 'bore'), ...bore]) {
    const key = `${a.section}|${a.caliber}`;
    if (!groups.has(key)) groups.set(key, { section: a.section, label: a.caliber, items: [] });
    groups.get(key).items.push(a);
  }
  return [...groups.values()];
}

/** Calibers in library order (cartridge groups only). */
export function caliberGroups() {
  const groups = new Map();
  for (const a of AMMO_LIBRARY) {
    if (a.section === 'bore') continue;
    if (!groups.has(a.caliber)) groups.set(a.caliber, []);
    groups.get(a.caliber).push(a);
  }
  return groups;
}
