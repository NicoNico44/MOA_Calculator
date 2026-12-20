// Range card: the whole trajectory in a table for the current conditions,
// plus a 10 mph full-value wind column for holding off when the wind changes.

import { h, icon, setText, fixed, int } from '../ui/dom.js';
import { segmented } from '../ui/sheet.js';
import { store, activeRifle } from '../store.js';
import { solveState, ammoFor, ammoLabel, toScope, scopeUnitLabel, scopeDecimals, clicks, airInfo } from '../calc.js';
import { clockText } from '../engine/units.js';
import { GLOSSARY } from '../glossary.js';

export function createCardView() {
  const context = h('div', { class: 'card__ctx' });
  const table = h('table', { class: 'dope' });
  const wrap = h('div', { class: 'dope-wrap' }, table);
  const stepSeg = segmented(
    [{ value: 25, label: '25' }, { value: 50, label: '50' }, { value: 100, label: '100' }, { value: 'saved', label: 'Saved' }],
    store.get().settings.cardStep,
    (v) => store.update((s) => { s.settings.cardStep = v; }),
    { label: 'Row interval', small: true });

  const root = h('div', { class: 'screen page card' },
    h('header', { class: 'page__head' },
      h('h1', { class: 'page__title' }, 'Range card'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Print range card', onclick: () => window.print() }, icon('print'))),
    context,
    h('div', { class: 'card__controls' }, h('span', { class: 'micro' }, 'Every'), stepSeg, h('span', { class: 'micro' }, 'yd')),
    wrap,
    h('p', { class: 'note page__foot' }, 'Tap a row to load that distance. Rows turn amber when the bullet goes transonic (Mach 1.2) and red when it goes subsonic — expect more spread there.'),
    legend());

  function distances(state) {
    const step = state.settings.cardStep;
    const max = state.settings.maxRangeYd;
    if (step === 'saved') return state.settings.distances.filter((d) => d <= Math.max(max, ...state.settings.distances));
    const out = [];
    for (let d = step; d <= max + 1e-9; d += step) out.push(d);
    return out;
  }

  function render(state) {
    const rifle = activeRifle(state);
    const ammo = ammoFor(rifle);
    const { shot, env } = state;
    const unit = scopeUnitLabel(rifle);
    const dec = scopeDecimals(rifle);
    stepSeg.set(state.settings.cardStep);

    const air = airInfo(env);
    context.replaceChildren(
      h('div', { class: 'card__rifle' }, h('b', null, rifle.name), h('span', null, ` · ${ammoLabel(ammo)} · ${int(rifle.mvFps)} fps · ${int(rifle.zeroRangeYd)} yd zero`)),
      h('div', { class: 'card__cond' },
        chip(`${int(env.tempF)}°F`), chip(`${fixed(Number(env.pressureInHg), 2)} ${env.pressureType === 'sealevel' ? 'SL' : 'stn'}`),
        chip(`${int(env.humidity)}%`), chip(`DA ${int(air.densityAltitudeFt)} ft`),
        chip(`${fixed(shot.windMph, 1)} mph @ ${clockText(shot.windFromDeg)}`, 'wind'),
        shot.lookAngleDeg ? chip(`${fixed(shot.lookAngleDeg, 1)}°`, 'angle') : null,
        shot.targetSpeedMph ? chip(`target ${fixed(Math.abs(shot.targetSpeedMph), 1)} mph`, 'angle') : null));

    const { traj, error } = solveState(state, rifle);
    if (!traj) {
      table.replaceChildren(h('caption', null, error || 'No solution'));
      return;
    }
    // Pure deflection of a full-value 10 mph crosswind: (10 mph from 3 o'clock)
    // minus (no wind), so spin drift and offsets cancel out.
    const w10 = solveState(state, rifle, { wind: { speedMph: 10, fromDeg: 90 } }).traj;
    const w0 = solveState(state, rifle, { wind: { speedMph: 0, fromDeg: 0 } }).traj;
    const showLead = !!shot.targetSpeedMph;
    const showClicks = state.settings.showClicks && Number(rifle.clickValue) > 0;

    const head = h('tr', null,
      th('Yd'), th(`Elev ${unit}`), showClicks ? th('Clk') : null, th(`Wind ${unit}`), th('Impact fps'), th(`10 mph`), showLead ? th(`Lead`) : null,
      th('Drop in'), th('Energy'), th('Time s'));
    const rows = distances(state).map((d) => {
      const p = traj.at(d);
      if (!p) return h('tr', { class: 'is-out' }, h('td', null, int(d)), h('td', { colspan: '9' }, 'beyond reach'));
      const e = toScope(p.elevMoa, rifle);
      const w = toScope(p.windMoa, rifle);
      const q = w10 ? w10.at(d) : null;
      const z = w0 ? w0.at(d) : null;
      const w10v = q && z ? Math.abs(toScope(q.windMoa - z.windMoa, rifle)) : null;
      const ce = clicks(e, rifle);
      const tr = h('tr', {
        class: `${p.mach < 1 ? 'is-sub' : p.mach < 1.2 ? 'is-trans' : ''} ${d === shot.distanceYd ? 'is-cur' : ''}`,
        onclick: () => { store.update((s) => { s.shot.distanceYd = d; }); location.hash = '#solve'; },
      },
      h('td', { class: 'dope__yd' }, int(d)),
      h('td', { class: 'dope__elev' }, `${e < 0 ? '−' : ''}${fixed(Math.abs(e), dec)}`),
      showClicks ? h('td', { class: 'dope__clk' }, `${e < 0 ? 'D' : 'U'}${ce}`) : null,
      h('td', { class: 'dope__wind' }, Math.abs(w) < 0.5 * 10 ** -dec ? '0' : `${w < 0 ? 'L' : 'R'} ${fixed(Math.abs(w), dec)}`),
      h('td', { class: 'dope__vel' }, int(p.velocityFps)),
      h('td', null, w10v === null ? '—' : fixed(w10v, dec)),
      showLead ? h('td', null, fixed(Math.abs(toScope(p.leadMoa, rifle)), dec)) : null,
      h('td', null, fixed(p.dropIn, 1)),
      h('td', null, int(p.energyFtLb)),
      h('td', null, fixed(p.tofS, 2)));
      return tr;
    });
    table.replaceChildren(h('thead', null, head), h('tbody', null, ...rows));
  }

  return { el: root, render };
}

// what each column means
function legend() {
  const rows = [
    ['Elev', 'elevation'], ['Clk', null, 'Elevation in turret clicks: U up, D down.'], ['Wind', 'windage'],
    ['Impact fps', 'velocity'], ['10 mph', 'w10'], ['Lead', 'lead'], ['Drop in', 'drop'], ['Energy', 'energy'], ['Time s', 'time'],
  ];
  return h('details', { class: 'learn card__legend' },
    h('summary', { class: 'learn__sum' }, h('span', { class: 'learn__i', 'aria-hidden': 'true' }, 'i'), 'What the columns mean'),
    h('dl', { class: 'legend' }, ...rows.flatMap(([col, key, text]) => {
      const g = key ? GLOSSARY[key] : null;
      return [h('dt', null, col), h('dd', null, g ? `${g.what} ${g.why}` : text)];
    })));
}

function th(text) {
  return h('th', { scope: 'col' }, text);
}

function chip(text, tone = '') {
  return h('span', { class: `tag ${tone ? `tag--${tone}` : ''}` }, text);
}
