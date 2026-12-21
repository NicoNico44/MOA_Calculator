// Rifle profiles: list, editor (with the ammunition picker) and truing.

import { h, icon, setText, fixed, int, signed, fill } from '../ui/dom.js';
import { openSheet, segmented, toast } from '../ui/sheet.js';
import { editNumber } from '../ui/numberSheet.js';
import { store, activeRifle, newRifle, uid, defaultCustomBullet } from '../store.js';
import {
  ammoFor, ammoLabel, ammoSummary, ammoSpecs, stabilityFor, stabilityVerdict, stationPressure,
  toScope, fromScope, scopeUnitLabel, solveState, trueRifle,
} from '../calc.js';
import { AMMO_LIBRARY, libraryGroups, findAmmo } from '../data/ammo.js';
import { GLOSSARY } from '../glossary.js';
import { estimateLengthIn } from '../engine/stability.js';

// ---------- list screen ----------

export function createRiflesView() {
  const list = h('div', { class: 'rifles' });
  const root = h('div', { class: 'screen page' },
    h('header', { class: 'page__head' },
      h('h1', { class: 'page__title' }, 'Rifles'),
      h('button', { class: 'btn btn--primary btn--sm', type: 'button', onclick: () => openRifleEditor(null) }, icon('plus'), h('span', null, 'New'))),
    list,
    h('p', { class: 'note page__foot' }, 'Tap a rifle to make it active. Chronograph your muzzle velocity and true the profile at distance for the best solutions.'));

  function render(state) {
    list.replaceChildren(...state.rifles.map((r) => {
      const a = ammoFor(r);
      const active = r.id === state.activeRifleId;
      const st = stabilityFor(state, r);
      const v = stabilityVerdict(st.sg);
      return h('article', { class: `rcard ${active ? 'is-active' : ''}` },
        h('button', {
          class: 'rcard__main',
          type: 'button',
          onclick: () => store.update((s) => { s.activeRifleId = r.id; }),
          'aria-pressed': active ? 'true' : 'false',
        },
        h('span', { class: 'rcard__top' }, h('span', { class: 'rcard__name' }, r.name || 'Rifle'), active ? h('span', { class: 'badge badge--ok' }, 'Active') : null),
        h('span', { class: 'rcard__ammo' }, ammoLabel(a)),
        h('span', { class: 'rcard__specs' },
          spec('MV', `${int(r.mvFps)}`, 'fps'),
          spec('Zero', `${int(r.zeroRangeYd)}`, 'yd'),
          spec('Twist', `1:${fixed(Number(r.twistIn), Number(r.twistIn) % 1 ? 2 : 0)}`, r.twistDir === 'L' ? 'L' : 'R'),
          spec('Sg', st.sg ? fixed(st.sg, 2) : '—', '', v.level))),
        h('div', { class: 'rcard__actions' },
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Edit ${r.name}`, onclick: () => openRifleEditor(r.id) }, icon('edit')),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Duplicate ${r.name}`, onclick: () => duplicate(r) }, icon('copy'))));
    }));
  }

  return { el: root, render };
}

function spec(k, v, u, tone = '') {
  return h('span', { class: `spec ${tone ? `spec--${tone}` : ''}` }, h('span', { class: 'micro' }, k), h('b', null, v), u ? h('small', null, u) : null);
}

function duplicate(r) {
  const copy = JSON.parse(JSON.stringify(r));
  copy.id = uid();
  copy.name = `${r.name} copy`;
  store.update((s) => { s.rifles.push(copy); });
  toast('Rifle duplicated.');
}

// ---------- editor ----------

const TWIST_PRESETS = [7, 7.5, 8, 8.5, 9, 10, 11, 12].map((v) => ({ label: `1:${v}`, value: v }));

export function openRifleEditor(id) {
  const state = store.get();
  const existing = id ? state.rifles.find((r) => r.id === id) : null;
  const draft = existing ? JSON.parse(JSON.stringify(existing)) : newRifle({ name: 'New rifle' });
  const isNew = !existing;
  let saved = false;

  const body = h('div', { class: 'editor' });

  function set(fn) {
    fn(draft);
    render();
  }

  function numRow(label, value, unit, opts) {
    return row(label, value, unit, () => editNumber({ title: label, unit, ...opts }), opts.note);
  }

  function render() {
    const s = store.get();
    const a = ammoFor(draft);
    const st = stabilityFor(s, draft);
    const verdict = stabilityVerdict(st.sg);
    const unit = scopeUnitLabel(draft);
    const custom = draft.ammoId === 'custom';
    const c = draft.custom || defaultCustomBullet();

    const nameInput = h('input', {
      class: 'input', type: 'text', value: draft.name, maxlength: '40', placeholder: 'Rifle name', autocomplete: 'off',
      oninput: (e) => { draft.name = e.target.value; },
    });

    fill(body,
      // profile
      h('label', { class: 'field' }, h('span', { class: 'micro' }, 'Name'), nameInput),

      // ammunition
      h('h3', { class: 'section-title' }, 'Ammunition'),
      h('div', { class: 'group' },
        h('button', { class: 'row row--btn row--tall', type: 'button', onclick: () => openAmmoPicker(draft.ammoId, pickAmmo) },
          h('span', { class: 'row__label' }, custom ? 'Custom bullet' : `${a.maker} · ${a.caliber}`, h('span', { class: 'row__title' }, a.name),
            h('span', { class: 'row__note' }, ammoSummary(a))),
          icon('right', 'row__chev')),
        ammoDetails(a),
        custom ? customRows(c) : null,
        numRow('Bullet length', Number(draft.bulletLengthIn) > 0 ? fixed(Number(draft.bulletLengthIn), 3) : (a.bullet.lengthIn ? fixed(a.bullet.lengthIn, 3) : `≈${fixed(estimateLengthIn(a.bullet.weightGr, a.bullet.diameterIn) || 0, 2)}`), 'in', {
          value: Number(draft.bulletLengthIn) || a.bullet.lengthIn || estimateLengthIn(a.bullet.weightGr, a.bullet.diameterIn) || 1,
          min: 0.3, max: 3, step: 0.001, spacing: 8, labelStep: 0.1, majorStep: 0.1, midStep: 0.05,
          label: (v) => fixed(v, 1),
          hint: 'Only used for stability, spin drift and aero jump. Measure a bullet if the maker does not list it.',
          allowEmpty: true, clearLabel: 'Use library / estimate',
          note: draft.bulletLengthIn ? 'Your measurement' : (a.bullet.lengthIn ? 'From the maker' : 'Estimated — measure for better Sg'),
          onSave: (v) => set((d) => { d.bulletLengthIn = v; }),
        })),

      // velocity
      h('h3', { class: 'section-title' }, 'Velocity'),
      h('div', { class: 'group' },
        numRow('Muzzle velocity', int(draft.mvFps), 'fps', {
          value: draft.mvFps, min: 800, max: 4500, step: 1, decimals: 0, spacing: 7, labelStep: 50, majorStep: 50, midStep: 10,
          presets: a.mvFps ? [{ label: `Box ${a.mvFps}`, value: a.mvFps }] : [],
          hint: 'Chronographed velocity from YOUR rifle. The box number is from a test barrel.',
          note: a.mvFps && Math.abs(draft.mvFps - a.mvFps) < 1 ? 'Box velocity — chronograph for accuracy' : 'Your velocity',
          onSave: (v) => set((d) => { d.mvFps = v; }),
        }),
        numRow('Temp sensitivity', fixed(Number(draft.mvTempSens) || 0, 1), 'fps/°F', {
          value: draft.mvTempSens || 0, min: 0, max: 5, step: 0.1, spacing: 14, labelStep: 0.5, majorStep: 1, midStep: 0.5,
          label: (v) => fixed(v, 1),
          presets: [{ label: 'Off', value: 0 }, { label: '0.5', value: 0.5 }, { label: '1.0', value: 1 }, { label: '1.5', value: 1.5 }, { label: '2.0', value: 2 }],
          hint: 'How much MV changes per °F of powder temperature. Temperature-stable powders ≈ 0.2–0.5; others 1–2.',
          note: draft.mvTempSens ? `MV measured at ${int(draft.mvTempRefF)}°F` : 'Off',
          onSave: (v) => set((d) => { d.mvTempSens = v; }),
        }),
        draft.mvTempSens ? numRow('MV measured at', int(draft.mvTempRefF), '°F', {
          value: draft.mvTempRefF, min: -20, max: 120, step: 1, spacing: 12, labelStep: 10, majorStep: 10, midStep: 5,
          presets: [{ label: `Now ${int(s.env.tempF)}°`, value: Math.round(s.env.tempF) }],
          hint: 'Temperature when you chronographed the muzzle velocity.',
          onSave: (v) => set((d) => { d.mvTempRefF = v; }),
        }) : null),

      // zero & sight
      h('h3', { class: 'section-title' }, 'Zero & sight'),
      h('div', { class: 'group' },
        numRow('Zero range', int(draft.zeroRangeYd), 'yd', {
          value: draft.zeroRangeYd, min: 25, max: 600, step: 1, decimals: 0, spacing: 9, labelStep: 25, majorStep: 50, midStep: 5,
          presets: [50, 100, 200, 300].map((v) => ({ label: String(v), value: v })),
          onSave: (v) => set((d) => { d.zeroRangeYd = v; }),
        }),
        numRow('Sight height', fixed(Number(draft.sightHeightIn), 2), 'in', {
          value: draft.sightHeightIn, min: 0.5, max: 4, step: 0.01, spacing: 9, labelStep: 0.25, majorStep: 0.5, midStep: 0.05,
          label: (v) => fixed(v, 2),
          presets: [1.5, 1.75, 2, 2.25, 2.5].map((v) => ({ label: fixed(v, 2), value: v })),
          hint: 'Center of the bore to center of the scope.',
          onSave: (v) => set((d) => { d.sightHeightIn = v; }),
        }),
        h('div', { class: 'row row--stack' },
          h('span', { class: 'row__label' }, 'Zero conditions',
            h('span', { class: 'row__note' }, draft.zeroAtmosphere
              ? `${int(draft.zeroAtmosphere.tempF)}°F · ${fixed(draft.zeroAtmosphere.pressureInHg, 2)} inHg stn · ${int(draft.zeroAtmosphere.altitudeFt)} ft`
              : 'Same as current conditions (fine for a 100 yd zero)')),
          h('div', { class: 'row__btns' },
            h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => set((d) => {
              const e = s.env;
              d.zeroAtmosphere = { tempF: Number(e.tempF), pressureInHg: Math.round(stationPressure(e) * 100) / 100, humidity: Number(e.humidity), altitudeFt: Number(e.altitudeFt) };
            }) }, 'Use current'),
            draft.zeroAtmosphere ? h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => set((d) => { d.zeroAtmosphere = null; }) }, 'Clear') : null))),

      // barrel
      h('h3', { class: 'section-title' }, 'Barrel'),
      h('div', { class: 'group' },
        numRow('Twist rate', `1:${fixed(Number(draft.twistIn), Number(draft.twistIn) % 1 ? 2 : 0)}`, 'in', {
          value: draft.twistIn, min: 5, max: 20, step: 0.25, spacing: 14, labelStep: 1, majorStep: 1, midStep: 0.5,
          label: (v) => String(v),
          presets: TWIST_PRESETS,
          hint: 'Inches per turn (1:8 = 8).',
          onSave: (v) => set((d) => { d.twistIn = v; }),
        }),
        h('div', { class: 'row' }, h('span', { class: 'row__label' }, 'Twist direction'),
          segmented([{ value: 'R', label: 'Right' }, { value: 'L', label: 'Left' }], draft.twistDir, (v) => set((d) => { d.twistDir = v; }), { label: 'Twist direction', small: true })),
        h('div', { class: `row stability stability--${verdict.level}` },
          h('span', { class: 'row__label' }, 'Stability (Miller)', h('span', { class: 'row__note' }, st.estimated ? `Bullet length estimated ${fixed(st.lengthIn, 2)} in` : `Bullet length ${fixed(st.lengthIn, 3)} in`)),
          h('span', { class: 'row__value' }, st.sg ? `Sg ${fixed(st.sg, 2)}` : '—', h('span', { class: 'row__unit' }, verdict.text)))),

      // scope
      h('h3', { class: 'section-title' }, 'Scope'),
      h('div', { class: 'group' },
        h('div', { class: 'row' }, h('span', { class: 'row__label' }, 'Turret units'),
          segmented([{ value: 'moa', label: 'MOA' }, { value: 'mil', label: 'MIL' }], draft.scopeUnit, (v) => set((d) => {
            if (d.scopeUnit === v) return;
            d.scopeUnit = v;
            d.clickValue = v === 'mil' ? 0.1 : 0.25;
          }), { label: 'Turret units', small: true })),
        numRow('Click value', fixed(Number(draft.clickValue), draft.scopeUnit === 'mil' ? 2 : 3).replace(/0$/, ''), unit, {
          value: draft.clickValue,
          min: draft.scopeUnit === 'mil' ? 0.01 : 0.05, max: draft.scopeUnit === 'mil' ? 0.5 : 1, step: draft.scopeUnit === 'mil' ? 0.01 : 0.005, decimals: 3,
          spacing: 12, labelStep: draft.scopeUnit === 'mil' ? 0.05 : 0.125, majorStep: draft.scopeUnit === 'mil' ? 0.1 : 0.25, midStep: draft.scopeUnit === 'mil' ? 0.05 : 0.125,
          label: (v) => String(v),
          presets: draft.scopeUnit === 'mil'
            ? [{ label: '0.1', value: 0.1 }, { label: '0.05', value: 0.05 }, { label: '0.2', value: 0.2 }]
            : [{ label: '¼', value: 0.25 }, { label: '⅛', value: 0.125 }, { label: '½', value: 0.5 }, { label: '1', value: 1 }],
          onSave: (v) => set((d) => { d.clickValue = v; }),
        })),

      // offsets
      h('h3', { class: 'section-title' }, 'Offsets'),
      h('div', { class: 'group' },
        numRow('Windage offset', signed(toScope(Number(draft.windOffsetMoa) || 0, draft), 2), unit, {
          value: toScope(Number(draft.windOffsetMoa) || 0, draft), min: -10, max: 10, step: 0.05, decimals: 2,
          spacing: 12, labelStep: 1, majorStep: 1, midStep: 0.25,
          label: (v) => (v > 0 ? `R${v}` : v < 0 ? `L${-v}` : '0'),
          hint: 'Constant windage added to every solution: + right, − left. Use it if your zero sits off center or to cancel a known bias.',
          note: 'Added to every windage call',
          onSave: (v) => set((d) => { d.windOffsetMoa = fromScope(v, d); }),
        }),
        numRow('Elevation offset', signed(toScope(Number(draft.elevOffsetMoa) || 0, draft), 2), unit, {
          value: toScope(Number(draft.elevOffsetMoa) || 0, draft), min: -10, max: 10, step: 0.05, decimals: 2,
          spacing: 12, labelStep: 1, majorStep: 1, midStep: 0.25,
          label: (v) => String(v),
          hint: 'Constant elevation added to every solution: + up.',
          onSave: (v) => set((d) => { d.elevOffsetMoa = fromScope(v, d); }),
        })),

      // truing
      h('h3', { class: 'section-title' }, 'Truing'),
      truingBlock(s),

      // notes
      h('h3', { class: 'section-title' }, 'Notes'),
      h('textarea', { class: 'input input--area', rows: '3', placeholder: 'Load, lot, scope, dope notes…', oninput: (e) => { draft.notes = e.target.value; } }, draft.notes || ''),

      !isNew && store.get().rifles.length > 1
        ? h('button', { class: 'btn btn--danger btn--block', type: 'button', onclick: remove }, icon('trash'), h('span', null, 'Delete rifle'))
        : null,
    );
  }

  function customRows(c) {
    const upd = (fn) => set((d) => { d.custom = { ...defaultCustomBullet(), ...d.custom }; fn(d.custom); });
    return [
      h('label', { class: 'row row--input' }, h('span', { class: 'row__label' }, 'Bullet name'),
        h('input', { class: 'input input--inline', type: 'text', value: c.name || '', maxlength: '40', oninput: (e) => { draft.custom.name = e.target.value; } })),
      h('label', { class: 'row row--input' }, h('span', { class: 'row__label' }, 'Caliber'),
        h('input', { class: 'input input--inline', type: 'text', value: c.caliber || '', maxlength: '24', placeholder: 'e.g. 6.5 Creedmoor', oninput: (e) => { draft.custom.caliber = e.target.value; } })),
      numRow('Weight', fixed(Number(c.weightGr), 1), 'gr', {
        value: c.weightGr, min: 20, max: 800, step: 0.5, decimals: 1, spacing: 10, labelStep: 10, majorStep: 10, midStep: 5,
        onSave: (v) => upd((b) => { b.weightGr = v; }),
      }),
      numRow('Diameter', fixed(Number(c.diameterIn), 3), 'in', {
        value: c.diameterIn, min: 0.172, max: 0.51, step: 0.001, spacing: 10, labelStep: 0.01, majorStep: 0.05, midStep: 0.005,
        label: (v) => fixed(v, 2),
        presets: [0.224, 0.243, 0.264, 0.277, 0.284, 0.308, 0.338].map((v) => ({ label: fixed(v, 3).replace(/^0/, ''), value: v })),
        onSave: (v) => upd((b) => { b.diameterIn = v; }),
      }),
      h('div', { class: 'row' }, h('span', { class: 'row__label' }, 'Drag model'),
        segmented([{ value: 'G7', label: 'G7' }, { value: 'G1', label: 'G1' }], c.dragModel || 'G7', (v) => upd((b) => { b.dragModel = v; }), { label: 'Drag model', small: true })),
      numRow('Ballistic coefficient', fixed(Number(c.bc), 3), c.dragModel || 'G7', {
        value: c.bc, min: 0.05, max: 1.2, step: 0.001, spacing: 8, labelStep: 0.05, majorStep: 0.05, midStep: 0.01,
        label: (v) => fixed(v, 2),
        hint: 'Use G7 for long, boat-tail match bullets; G1 for flat-base and hunting bullets if that is all the maker gives.',
        onSave: (v) => upd((b) => { b.bc = v; }),
      }),
    ];
  }

  function truingBlock(s) {
    const unit = scopeUnitLabel(draft);
    const tState = { ...s, rifles: s.rifles };
    let rangeYd = Math.max(600, s.shot.distanceYd);
    let observed = null;
    const out = h('div', { class: 'truing__out' });
    const pred = h('span', { class: 'row__value' });
    const obsV = h('span', { class: 'row__value' });
    const rangeV = h('span', { class: 'row__value' });

    function predicted() {
      const { traj } = solveState(tState, draft);
      const p = traj ? traj.at(rangeYd) : null;
      return p ? { v: toScope(p.elevMoa, draft), mach: p.mach } : null;
    }
    function paint() {
      const p = predicted();
      setText(rangeV, `${int(rangeYd)} yd`);
      setText(pred, p ? `${fixed(p.v, 2)} ${unit}` : '—');
      setText(obsV, observed === null ? 'Tap to enter' : `${fixed(observed, 2)} ${unit}`);
      out.replaceChildren();
      if (observed !== null && p) {
        const suggestMv = p.mach >= 1.5;
        out.append(
          h('p', { class: 'note' }, suggestMv
            ? `Bullet is at Mach ${fixed(p.mach, 2)} — true the muzzle velocity here.`
            : `Bullet is at Mach ${fixed(p.mach, 2)} — true the drag (BC) here, after MV is trued at a shorter range.`),
          h('div', { class: 'row__btns' },
            h('button', { class: `btn ${suggestMv ? 'btn--primary' : 'btn--ghost'} btn--sm`, type: 'button', onclick: () => run('mv') }, 'True MV'),
            h('button', { class: `btn ${suggestMv ? 'btn--ghost' : 'btn--primary'} btn--sm`, type: 'button', onclick: () => run('bc') }, 'True BC')));
      }
    }
    function run(mode) {
      try {
        const r = trueRifle(tState, draft, rangeYd, observed, mode);
        if (r.mode === 'mv') {
          set((d) => { d.mvFps = r.mvFps; });
          toast(`Muzzle velocity trued to ${r.mvFps} fps.`);
        } else {
          set((d) => { d.bcScale = r.bcScale; });
          toast(`Drag trued: BC × ${fixed(r.bcScale, 3)}.`);
        }
      } catch (e) {
        toast(e.message || 'Could not true with that data.', { tone: 'warn', timeout: 5000 });
      }
    }

    const block = h('div', { class: 'group truing' },
      h('p', { class: 'note' }, 'Shoot a group at distance, then enter the elevation that actually centered it. Current conditions are used.'),
      h('button', { class: 'row row--btn', type: 'button', onclick: () => editNumber({
        title: 'Truing distance', unit: 'yd', value: rangeYd, min: 100, max: 2500, step: 1, decimals: 0, spacing: 9, labelStep: 50, majorStep: 50, midStep: 10,
        onSave: (v) => { rangeYd = v; paint(); },
      }) }, h('span', { class: 'row__label' }, 'Distance'), rangeV, icon('right', 'row__chev')),
      h('div', { class: 'row' }, h('span', { class: 'row__label' }, 'Predicted elevation'), pred),
      h('button', { class: 'row row--btn', type: 'button', onclick: () => {
        const p = predicted();
        editNumber({
          title: 'Elevation that hit', unit, value: observed ?? (p ? Math.round(p.v * 4) / 4 : 0), min: -5, max: 150, step: draft.scopeUnit === 'mil' ? 0.05 : 0.25, decimals: 2,
          spacing: 14, labelStep: draft.scopeUnit === 'mil' ? 1 : 5, majorStep: draft.scopeUnit === 'mil' ? 1 : 5, midStep: draft.scopeUnit === 'mil' ? 0.5 : 1,
          label: (v) => String(v),
          hint: 'The dialed come-up that centered your group.',
          onSave: (v) => { observed = v; paint(); },
        });
      } }, h('span', { class: 'row__label' }, 'Observed elevation'), obsV, icon('right', 'row__chev')),
      out,
      h('div', { class: 'row' },
        h('span', { class: 'row__label' }, 'Drag scale', h('span', { class: 'row__note' }, Number(draft.bcScale) !== 1 ? 'Trued' : 'As published')),
        h('span', { class: 'row__value' }, `× ${fixed(Number(draft.bcScale) || 1, 3)}`),
        Number(draft.bcScale) !== 1 ? h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => set((d) => { d.bcScale = 1; }) }, 'Reset') : null));
    paint();
    return block;
  }

  function pickAmmo(ammo) {
    set((d) => {
      if (ammo === 'custom') {
        d.ammoId = 'custom';
        return;
      }
      const prev = ammoFor(d);
      d.ammoId = ammo.id;
      if (ammo.mvFps && (!prev.mvFps || Math.abs(d.mvFps - prev.mvFps) < 1 || prev.id !== ammo.id)) d.mvFps = ammo.mvFps;
      if (/^(New rifle|6\.5 Creedmoor)$/.test(d.name) && ammo.caliber && ammo.section !== 'bore') d.name = ammo.caliber;
      d.bulletLengthIn = null;
    });
    if (ammo !== 'custom' && ammo.mvFps) toast(`Velocity set to box ${ammo.mvFps} fps — enter your chronograph reading.`, { timeout: 4500 });
    else if (ammo !== 'custom') toast(`Bullets have no box velocity: keeping ${Math.round(draft.mvFps)} fps. Enter your load’s chronograph reading.`, { timeout: 4500 });
  }

  function remove() {
    if (!confirm(`Delete “${draft.name}”? This cannot be undone.`)) return;
    store.update((s) => {
      s.rifles = s.rifles.filter((r) => r.id !== draft.id);
      if (s.activeRifleId === draft.id) s.activeRifleId = s.rifles[0].id;
    });
    saved = true;
    sheet.close('deleted');
  }

  function commit() {
    if (!draft.name || !draft.name.trim()) draft.name = 'Rifle';
    store.update((s) => {
      const i = s.rifles.findIndex((r) => r.id === draft.id);
      if (i >= 0) s.rifles[i] = draft; else s.rifles.push(draft);
      if (isNew) s.activeRifleId = draft.id;
    });
    saved = true;
  }

  render();
  const sheet = openSheet({
    title: isNew ? 'New rifle' : 'Edit rifle',
    body,
    full: true,
    cancel: true,
    doneLabel: 'Save',
    onClose: (reason) => {
      if (saved || reason === 'cancel') return;
      commit();
      toast(isNew ? 'Rifle added.' : 'Rifle saved.');
    },
  });
}

function row(label, value, unit, onClick, note) {
  return h('button', { class: 'row row--btn', type: 'button', onclick: onClick },
    h('span', { class: 'row__label' }, label, note ? h('span', { class: 'row__note' }, note) : null),
    h('span', { class: 'row__value' }, value, unit ? h('span', { class: 'row__unit' }, unit) : null),
    icon('right', 'row__chev'));
}

// ---------- ammunition details ----------

/** Labelled details for an entry, each with a one-line definition. */
export function specList(ammo) {
  return h('dl', { class: 'spec' }, ...ammoSpecs(ammo).flatMap(([label, value, key]) => [
    h('dt', null, label),
    h('dd', null, h('span', { class: 'spec__v' }, value), GLOSSARY[key] ? h('span', { class: 'spec__def' }, GLOSSARY[key].what) : null),
  ]));
}

/** "Bullet details" panel under the ammunition row in the rifle editor. */
function ammoDetails(ammo) {
  const body = h('div', { class: 'learn__body' });
  const d = h('details', { class: 'learn ammo-details' },
    h('summary', { class: 'learn__sum' }, h('span', { class: 'learn__i', 'aria-hidden': 'true' }, 'i'), 'Bullet details and what they mean'),
    body);
  d.addEventListener('toggle', () => { if (d.open && !body.firstChild) body.appendChild(specList(ammo)); });
  return d;
}

// ---------- ammunition picker ----------

// shorthand people search for
const ALIASES = [
  [/tipped matchking/i, 'tmk'], [/matchking/i, 'smk'], [/eld match/i, 'eldm'], [/accubond long range/i, 'ablr'],
  [/hybrid target/i, 'hybrid'], [/elite hunter/i, 'eol hunting'], [/terminal ascent/i, 'ta'],
];
const SEARCH_LIMIT = 150;

export function openAmmoPicker(currentId, onPick) {
  const search = h('input', { class: 'input input--search', type: 'search', placeholder: 'Search caliber, bullet, maker, weight', autocomplete: 'off', 'aria-label': 'Search ammunition' });
  const list = h('div', { class: 'ammo' });
  const groups = libraryGroups();
  const keyOf = (a) => `${a.section}|${a.caliber}`;
  const current = currentId && currentId !== 'custom' ? findAmmo(currentId) : null;
  const open = new Set(current ? [keyOf(current)] : []);
  const hayOf = new Map();
  const hay = (a) => {
    if (!hayOf.has(a.id)) {
      const extra = ALIASES.filter(([re]) => re.test(a.name)).map(([, t]) => t).join(' ');
      const text = `${a.caliber} ${a.maker} ${a.name} ${a.bullet.weightGr}gr ${extra} ${a.kind}`.toLowerCase();
      hayOf.set(a.id, [text, text.replace(/[^a-z0-9]/g, '')]);
    }
    return hayOf.get(a.id);
  };

  function item(a) {
    const on = a.id === currentId;
    const moreBtn = h('button', { class: 'ammo__more', type: 'button', 'aria-expanded': 'false', 'aria-label': `Details: ${a.maker} ${a.name}` }, icon('right'));
    const row = h('div', { class: `ammo__row ${on ? 'is-on' : ''}` },
      h('button', { class: 'ammo__item', type: 'button', onclick: () => { onPick(a); sheet.close(); } },
        h('span', { class: 'ammo__name' }, `${a.maker} ${a.name}`),
        h('span', { class: 'ammo__meta' }, ammoSummary(a)),
        on ? icon('check', 'ammo__check') : null),
      moreBtn);
    // details open in place, so the list does not jump
    moreBtn.addEventListener('click', () => {
      const panel = row.querySelector('.ammo__spec');
      if (panel) { panel.remove(); moreBtn.setAttribute('aria-expanded', 'false'); row.classList.remove('is-open'); return; }
      row.appendChild(h('div', { class: 'ammo__spec' }, specList(a)));
      moreBtn.setAttribute('aria-expanded', 'true');
      row.classList.add('is-open');
    });
    return row;
  }

  function render() {
    const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const match = (a) => {
      const [text, flat] = hay(a);
      return terms.every((t) => text.includes(t) || (t.replace(/[^a-z0-9]/g, '') && flat.includes(t.replace(/[^a-z0-9]/g, ''))));
    };
    const out = [
      h('button', { class: `ammo__item ammo__item--custom ${currentId === 'custom' ? 'is-on' : ''}`, type: 'button', onclick: () => { onPick('custom'); sheet.close(); } },
        h('span', { class: 'ammo__name' }, 'Custom bullet'),
        h('span', { class: 'ammo__meta' }, 'Enter weight, diameter and a G1/G7 BC')),
    ];
    let section = null;
    let shown = 0;
    let more = false;
    for (const g of groups) {
      const items = terms.length ? g.items.filter(match) : g.items;
      if (!items.length) continue;
      if (g.section !== section) {
        section = g.section;
        out.push(h('div', { class: 'ammo__section' }, section === 'bore' ? 'Bullets for handloading · by diameter' : 'Factory loads & popular bullets · by cartridge'));
      }
      const key = `${g.section}|${g.label}`;
      const isOpen = terms.length > 0 || open.has(key);
      out.push(h('button', {
        class: `ammo__group ${isOpen ? 'is-open' : ''}`, type: 'button', 'aria-expanded': String(isOpen),
        onclick: () => { if (open.has(key)) open.delete(key); else open.add(key); render(); },
      }, h('span', { class: 'ammo__glabel' }, g.label), h('span', { class: 'ammo__count' }, String(items.length)), icon('right', 'ammo__chev')));
      if (!isOpen) continue;
      for (const a of items) {
        if (terms.length && shown >= SEARCH_LIMIT) { more = true; break; }
        out.push(item(a));
        shown++;
      }
    }
    if (more) out.push(h('p', { class: 'note' }, `Showing the first ${SEARCH_LIMIT} matches. Add a maker, weight or caliber to narrow it.`));
    if (out.length === 1 && terms.length) out.push(h('p', { class: 'note' }, 'No match. Use a custom bullet with the maker’s BC.'));
    list.replaceChildren(...out);
  }

  search.addEventListener('input', render);
  render();
  const sheet = openSheet({
    title: 'Ammunition',
    body: h('div', null, h('div', { class: 'ammo__search' }, search),
      h('p', { class: 'note ammo__lead' }, `${AMMO_LIBRARY.length} loads and bullets. Tap a group to open it, › for details.`),
      list),
    full: true,
  });
  if (current) {
    requestAnimationFrame(() => {
      const on = list.querySelector('.ammo__row.is-on');
      if (on) on.scrollIntoView({ block: 'center' });
    });
  }
  return sheet;
}

export { AMMO_LIBRARY };
