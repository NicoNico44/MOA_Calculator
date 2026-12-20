// Solve screen: the firing solution, the conditions strip, the wind clock,
// the distance ruler, saved-distance chips and the wind-speed ruler.

import { h, s, icon, setText, toggleClass, fixed, int, ago, fill } from '../ui/dom.js';
import { Ruler } from '../ui/ruler.js';
import { tapHaptic } from '../ui/haptics.js';
import { WindDial } from '../ui/dial.js';
import { toast } from '../ui/sheet.js';
import { store, activeRifle } from '../store.js';
import {
  solveState, ammoFor, ammoLabel, toScope, scopeUnitLabel, scopeDecimals, clicks, airInfo,
} from '../calc.js';
import { clockText } from '../engine/units.js';
import { refreshConditions, onConditionsBusy } from '../actions.js';
import {
  openEnvSheet, editTemperature, editPressure, editHumidity, editAltitude,
  openAngleSheet, openWindSheet, openTargetSheet, openRiflePicker, openDistanceSheet,
} from './sheets.js';
import { explain } from './learn.js';

function arrow(dir) {
  // small solid triangle; dir: up | down | left | right
  const d = {
    up: 'M6 1.5L11 10H1z',
    down: 'M6 10.5L1 2h10z',
    left: 'M1.5 6L10 1v10z',
    right: 'M10.5 6L2 11V1z',
  }[dir];
  return s('svg', { viewBox: '0 0 12 12', class: 'tri', 'aria-hidden': 'true' }, s('path', { d }));
}

function stat(label, key) {
  const v = h('span', { class: 'stat__v' });
  const u = h('span', { class: 'stat__u' });
  // tap a readout to learn what it means
  const el = h('button', { class: 'stat stat--info', type: 'button', 'aria-label': `${label}. What is this?`,
    onclick: () => explain(key, `${v.textContent} ${u.textContent}`.trim()) },
  h('span', { class: 'micro' }, label), h('span', { class: 'stat__val' }, v, u));
  return { el, v, u };
}

// badge text → glossary entry
const BADGE_INFO = { Transonic: 'transonic', Subsonic: 'subsonic' };

function cell(label, onclick, aria) {
  const v = h('span', { class: 'cell__v' });
  const u = h('span', { class: 'cell__u' });
  const el = h('button', { class: 'cell', type: 'button', onclick, 'aria-label': aria || label }, h('span', { class: 'micro' }, label), h('span', { class: 'cell__val' }, v, u));
  return { el, v, u };
}

export function createSolveView() {
  // ---------- header ----------
  const rifleName = h('span', { class: 'rifle-btn__name' });
  const rifleAmmo = h('span', { class: 'rifle-btn__ammo' });
  const rifleBtn = h('button', { class: 'rifle-btn', type: 'button', onclick: () => openRiflePicker() },
    h('span', { class: 'rifle-btn__text' }, rifleName, rifleAmmo), icon('chevron', 'rifle-btn__chev'));

  const wxAge = h('span', { class: 'wx-btn__age' });
  const wxBtn = h('button', { class: 'wx-btn', type: 'button', 'aria-label': 'Update conditions from location and weather', onclick: doRefresh },
    icon('refresh', 'wx-btn__ico'), h('span', { class: 'wx-btn__text' }, h('span', { class: 'micro' }, 'Weather'), wxAge));
  onConditionsBusy((busy) => wxBtn.classList.toggle('is-busy', busy));

  const header = h('header', { class: 'solve__head' }, rifleBtn, wxBtn);

  // ---------- readout ----------
  const elevVal = h('span', { class: 'big big--elev' });
  const elevDir = h('span', { class: 'dirpill dirpill--elev' });
  const elevSub = h('div', { class: 'out__sub' });
  const windVal = h('span', { class: 'big big--wind' });
  const windDir = h('span', { class: 'dirpill dirpill--wind' });
  const windSub = h('div', { class: 'out__sub' });

  const elevBox = h('div', { class: 'out out--elev', role: 'button', tabindex: '0', 'aria-label': 'Elevation. What is this?',
    onclick: () => explain('elevation', `${elevVal.textContent} ${elevSub.textContent}`.trim()) },
    h('div', { class: 'out__label' }, h('i', { class: 'led led--elev' }), h('span', { class: 'micro' }, 'Elevation'), elevDir),
    h('div', { class: 'out__main' }, elevVal), elevSub);
  const windBox = h('div', { class: 'out out--wind', role: 'button', tabindex: '0', 'aria-label': 'Windage. What is this?',
    onclick: () => explain('windage', `${windDir.textContent} ${windVal.textContent} ${windSub.textContent}`.trim()) },
    h('div', { class: 'out__label' }, h('i', { class: 'led led--wind' }), h('span', { class: 'micro' }, 'Windage'), windDir),
    h('div', { class: 'out__main' }, windVal), windSub);

  const sVel = stat('Velocity', 'velocity');
  const sEnergy = stat('Energy', 'energy');
  const sTof = stat('Time', 'time');
  const sDrop = stat('Drop', 'drop');
  const leadV = h('span', { class: 'stat__v' });
  const leadU = h('span', { class: 'stat__u' });
  const leadBtn = h('button', { class: 'stat stat--btn', type: 'button', onclick: () => openTargetSheet(), 'aria-label': 'Moving target lead' },
    h('span', { class: 'micro' }, 'Lead'), h('span', { class: 'stat__val' }, leadV, leadU));

  const badges = h('div', { class: 'badges' });
  const errorBox = h('div', { class: 'solve__error', hidden: true });

  const readout = h('section', { class: 'panel readout', 'aria-live': 'off' },
    badges,
    h('div', { class: 'readout__outs' }, elevBox, h('div', { class: 'readout__rule', 'aria-hidden': 'true' }), windBox),
    errorBox,
    h('div', { class: 'readout__stats' }, sVel.el, sEnergy.el, sTof.el, sDrop.el, leadBtn));

  // ---------- conditions strip ----------
  const cAngle = cell('Angle', () => openAngleSheet(), 'Shooting angle');
  const cTemp = cell('Temp', () => editTemperature(), 'Temperature');
  const cPress = cell('Press', () => editPressure(), 'Pressure');
  const cRh = cell('RH', () => editHumidity(), 'Relative humidity');
  const cAlt = cell('Alt', () => editAltitude(), 'Altitude');
  const cDa = cell('DA', () => openEnvSheet(), 'Density altitude and all conditions');
  const strip = h('section', { class: 'panel strip' }, cAngle.el, cTemp.el, cPress.el, cRh.el, cAlt.el, cDa.el);

  // ---------- wind dial + distance ruler ----------
  const dial = new WindDial({
    snap: store.get().settings.windSnapDeg,
    onChange: (deg) => store.update((st) => { st.shot.windFromDeg = deg; }),
    onCenter: () => openWindSheet(),
  });
  const windInfo = h('div', { class: 'dial-info' });

  const st0 = store.get();
  const distRuler = new Ruler({
    orientation: 'v',
    min: 25,
    max: st0.settings.maxRangeYd,
    step: 1,
    value: st0.shot.distanceYd,
    spacing: 9,
    labelStep: 10,
    majorStep: 50,
    midStep: 5,
    lens: true,
    lensUnit: 'YD',
    format: (v) => `${v} yards`,
    lensFormat: (v) => String(v),
    ariaLabel: 'Distance in yards',
    className: 'dist-ruler',
    onChange: (v) => store.update((st) => { st.shot.distanceYd = v; }),
  });
  const distBox = h('div', { class: 'panel dist' },
    h('button', { class: 'dist__head', type: 'button', onclick: () => openDistanceSheet() }, h('span', { class: 'micro' }, 'Distance'), icon('edit', 'dist__edit')),
    distRuler.el);

  const dialBox = h('section', { class: 'panel dialbox' }, dial.el, windInfo);

  // ---------- saved distances ----------
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Saved distances' });
  let chipKey = '';

  function buildChips(state) {
    const list = state.settings.distances;
    const d = state.shot.distanceYd;
    const key = `${list.join(',')}|${list.includes(d) ? '' : d}`;
    if (key !== chipKey) {
      chipKey = key;
      fill(chips,
        ...list.map((v) => {
          const b = h('button', { class: 'chip', type: 'button', onclick: () => jumpTo(v) }, String(v));
          b.dataset.v = String(v);
          return b;
        }),
      );
    }
    for (const b of chips.children) { tapHaptic(b); toggleClass(b, 'is-on', b.dataset.v === String(d)); }
    const saved = list.includes(d);
    if (presetBtn.dataset.saved !== String(saved) || presetBtn.dataset.d !== String(d)) {
      presetBtn.dataset.saved = String(saved);
      presetBtn.dataset.d = String(d);
      toggleClass(presetBtn, 'is-saved', saved);
      presetBtn.setAttribute('aria-label', saved ? `Remove ${d} yards from quick distances` : `Save ${d} yards as a quick distance`);
      presetIco.replaceChildren(icon(saved ? 'minus' : 'plus'));
    }
  }

  // + saves the current distance as a quick distance; − removes it (with Undo)
  const sortedWith = (list, v) => [...new Set([...list, v])].sort((a, b) => a - b);
  const presetIco = h('span', { class: 'chip-save__ico' });
  const presetBtn = tapHaptic(h('button', { class: 'chip-save', type: 'button', onclick: togglePreset }, presetIco));
  function togglePreset() {
    const st = store.get();
    const d = st.shot.distanceYd;
    if (st.settings.distances.includes(d)) {
      if (st.settings.distances.length <= 1) { toast('Keep at least one quick distance.'); return; }
      store.update((x) => { x.settings.distances = x.settings.distances.filter((v) => v !== d); });
      toast(`Removed ${d} yd from quick distances`, {
        action: 'Undo',
        onAction: () => store.update((x) => { x.settings.distances = sortedWith(x.settings.distances, d); }),
      });
    } else {
      store.update((x) => { x.settings.distances = sortedWith(x.settings.distances, d); });
      toast(`Saved ${d} yd as a quick distance`, {
        action: 'Undo',
        onAction: () => store.update((x) => { x.settings.distances = x.settings.distances.filter((v) => v !== d); }),
      });
      requestAnimationFrame(() => {
        const chip = chips.querySelector(`[data-v="${d}"]`);
        if (chip) chip.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      });
    }
  }

  function jumpTo(v) {
    const max = store.get().settings.maxRangeYd;
    if (v > max) store.update((st) => { st.settings.maxRangeYd = Math.ceil(v / 100) * 100; });
    store.update((st) => { st.shot.distanceYd = v; });
    distRuler.set(v, { smooth: true });
  }

  // ---------- wind speed ruler ----------
  const windSpeedV = h('span', { class: 'windbar__v' });
  const windCross = h('span', { class: 'windbar__x' });
  const windRuler = new Ruler({
    orientation: 'h',
    min: 0,
    max: 40,
    step: 0.5,
    value: st0.shot.windMph,
    spacing: 14,
    labelStep: 1,
    majorStep: 1,
    midStep: 0,
    format: (v) => `${fixed(v, 1)} miles per hour`,
    ariaLabel: 'Wind speed',
    className: 'wind-ruler',
    onChange: (v) => store.update((st) => { st.shot.windMph = v; }),
  });
  const windBar = h('section', { class: 'panel windbar' },
    h('button', { class: 'windbar__head', type: 'button', onclick: () => openWindSheet() },
      h('span', { class: 'micro' }, h('i', { class: 'led led--wind' }), 'Wind speed'),
      h('span', { class: 'windbar__read' }, windSpeedV, h('span', { class: 'windbar__u' }, 'MPH'), windCross)),
    windRuler.el);

  const root = h('div', { class: 'screen solve' }, header, readout, strip, dialBox, distBox, h('div', { class: 'chips-wrap' }, chips, presetBtn), windBar);

  // ---------- behaviour ----------
  async function doRefresh() {
    try {
      const r = await refreshConditions((msg) => toast(msg, { timeout: 0 }));
      const e = store.get().env;
      if (r.ok) {
        toast(`${int(e.tempF)}°F · ${fixed(e.pressureInHg, 2)} inHg · ${int(e.humidity)}% · ${int(e.altitudeFt)} ft`, {
          action: 'Details', onAction: () => openEnvSheet(), timeout: 5000,
        });
      } else {
        toast(`Location updated. ${r.message || 'Weather unavailable.'}`, { action: 'Details', onAction: () => openEnvSheet(), timeout: 6000, tone: 'warn' });
      }
    } catch (err) {
      toast(err.message || 'Could not update conditions.', { tone: 'warn', timeout: 6000 });
    }
  }

  function render(state) {
    const rifle = activeRifle(state);
    const ammo = ammoFor(rifle);
    const { shot, env, settings } = state;

    root.classList.toggle('is-lefty', settings.handed === 'left');
    setText(rifleName, rifle.name || 'Rifle');
    // velocity first, so a long ammo name is what gets truncated
    setText(rifleAmmo, `${int(rifle.mvFps)} fps · ${ammoLabel(ammo)}`);
    const age = env.updatedAt ? ago(env.updatedAt) : '';
    setText(wxAge, env.source === 'weather' || env.source === 'gps'
      ? (age === 'now' ? 'Now' : age ? `${age} ago` : '—')
      : env.source === 'manual' ? 'Manual' : 'Update');
    toggleClass(wxBtn, 'is-fresh', env.updatedAt && Date.now() - env.updatedAt < 2 * 3600e3 && env.source === 'weather');
    toggleClass(wxBtn, 'is-stale', env.updatedAt && Date.now() - env.updatedAt > 6 * 3600e3);

    // conditions
    const air = airInfo(env);
    setText(cAngle.v, shot.lookAngleDeg ? fixed(shot.lookAngleDeg, Number.isInteger(shot.lookAngleDeg) ? 0 : 1) : '0');
    setText(cAngle.u, '°');
    setText(cTemp.v, int(env.tempF));
    setText(cTemp.u, '°F');
    setText(cPress.v, fixed(Number(env.pressureInHg), 2));
    setText(cPress.u, env.pressureType === 'sealevel' ? 'SL' : 'STN');
    setText(cRh.v, int(env.humidity));
    setText(cRh.u, '%');
    setText(cAlt.v, int(env.altitudeFt));
    setText(cAlt.u, 'ft');
    setText(cDa.v, int(air.densityAltitudeFt));
    setText(cDa.u, 'ft');
    toggleClass(cAngle.el, 'is-set', !!shot.lookAngleDeg);

    // solution
    const { traj, error } = solveState(state, rifle);
    const d = shot.distanceYd;
    const sol = traj ? traj.at(d) : null;
    const unit = scopeUnitLabel(rifle);
    const dec = scopeDecimals(rifle);
    const eps = 0.5 * 10 ** -dec;

    errorBox.hidden = !error;
    if (error) {
      errorBox.replaceChildren(h('span', null, error), h('a', { href: '#rifles', class: 'link' }, 'Edit rifle'));
    }

    const badgeList = [];
    if (sol) {
      const e = toScope(sol.elevMoa, rifle);
      const w = toScope(sol.windMoa, rifle);
      setText(elevVal, fixed(Math.abs(e), dec));
      setText(windVal, fixed(Math.abs(w), dec));
      toggleClass(elevVal, 'is-long', elevVal.textContent.length > 5);
      toggleClass(windVal, 'is-long', windVal.textContent.length > 5);
      elevDir.replaceChildren(...(Math.abs(e) < eps ? [] : [arrow(e > 0 ? 'up' : 'down'), e > 0 ? 'UP' : 'DOWN']));
      windDir.replaceChildren(...(Math.abs(w) < eps ? [] : w > 0 ? ['R', arrow('right')] : [arrow('left'), 'L']));
      const ce = clicks(e, rifle);
      const cw = clicks(w, rifle);
      setText(elevSub, settings.showClicks && ce !== null ? `${unit} · ${ce} ${ce === 1 ? 'click' : 'clicks'}` : unit);
      setText(windSub, settings.showClicks && cw !== null ? `${unit} · ${cw} ${cw === 1 ? 'click' : 'clicks'}` : unit);

      setText(sVel.v, int(sol.velocityFps)); setText(sVel.u, 'fps');
      setText(sEnergy.v, int(sol.energyFtLb)); setText(sEnergy.u, 'ft·lb');
      setText(sTof.v, fixed(sol.tofS, 2)); setText(sTof.u, 's');
      setText(sDrop.v, fixed(sol.dropIn, Math.abs(sol.dropIn) < 100 ? 1 : 0)); setText(sDrop.u, 'in');

      if (shot.targetSpeedMph) {
        const l = toScope(sol.leadMoa, rifle);
        leadV.replaceChildren(fixed(Math.abs(l), dec), arrow(shot.targetSpeedMph > 0 ? 'right' : 'left'));
        setText(leadU, unit);
      } else {
        setText(leadV, 'OFF');
        setText(leadU, '');
      }
      toggleClass(leadBtn, 'is-on', !!shot.targetSpeedMph);

      if (sol.mach < 1) badgeList.push(['danger', 'Subsonic']);
      else if (sol.mach < 1.2) badgeList.push(['warn', 'Transonic']);
    } else {
      [elevVal, windVal].forEach((el) => setText(el, '—'));
      elevDir.replaceChildren();
      windDir.replaceChildren();
      setText(elevSub, unit);
      setText(windSub, unit);
      [sVel, sEnergy, sTof, sDrop].forEach((x) => { setText(x.v, '—'); setText(x.u, ''); });
      setText(leadV, shot.targetSpeedMph ? '—' : 'OFF');
      setText(leadU, '');
      if (traj) badgeList.push(['danger', 'Beyond reach']);
    }
    if (traj && traj.meta.sg !== null && traj.meta.sg !== undefined) {
      if (traj.meta.sg < 1) badgeList.push(['danger', `Unstable Sg ${fixed(traj.meta.sg, 2)}`]);
      else if (traj.meta.sg < 1.4) badgeList.push(['warn', `Sg ${fixed(traj.meta.sg, 2)}`]);
    }
    const badgeKey = badgeList.map((b) => b.join(':')).join('|');
    if (badges.dataset.key !== badgeKey) {
      badges.dataset.key = badgeKey;
      badges.replaceChildren(...badgeList.map(([tone, text]) => {
        const key = BADGE_INFO[text] || (text.includes('Sg') ? 'sg' : null);
        return key
          ? h('button', { class: `badge badge--${tone}`, type: 'button', 'aria-label': `${text}. What is this?`, onclick: () => explain(key, text) }, text)
          : h('span', { class: `badge badge--${tone}` }, text);
      }));
    }
    toggleClass(readout, 'is-error', !!error);

    // wind
    dial.setSnap(settings.windSnapDeg);
    if (!dial.dragging && dial.value !== shot.windFromDeg) dial.setDirection(shot.windFromDeg);
    const cross = shot.windMph * Math.sin((shot.windFromDeg * Math.PI) / 180);
    const head = shot.windMph * Math.cos((shot.windFromDeg * Math.PI) / 180);
    dial.setReadout(fixed(shot.windMph, shot.windMph % 1 ? 1 : 0), `FROM ${clockText(shot.windFromDeg)}`,
      `Wind from ${clockText(shot.windFromDeg)} o'clock`);
    windInfo.replaceChildren(
      h('button', { class: 'dial-info__item', type: 'button', onclick: () => explain('cross', `${fixed(Math.abs(cross), 1)} mph`) },
        h('span', { class: 'micro' }, 'Cross'), h('b', null, fixed(Math.abs(cross), 1)),
        Math.abs(cross) >= 0.05 ? arrow(cross > 0 ? 'left' : 'right') : null),
      h('button', { class: 'dial-info__item', type: 'button', onclick: () => explain('head', `${fixed(Math.abs(head), 1)} mph ${head < -0.05 ? 'tail' : 'head'}wind`) },
        h('span', { class: 'micro' }, Math.abs(head) < 0.05 ? 'Head' : head > 0 ? 'Head' : 'Tail'), h('b', null, fixed(Math.abs(head), 1))),
    );
    setText(windSpeedV, fixed(shot.windMph, 1));
    setText(windCross, `${clockText(shot.windFromDeg)}`);
    if (windRuler.value !== shot.windMph) windRuler.set(shot.windMph, { smooth: true });

    // distance
    distRuler.setRange(25, Math.max(settings.maxRangeYd, d));
    if (distRuler.value !== d) distRuler.set(d, { smooth: true });
    buildChips(state);
  }

  return {
    el: root,
    render,
    show() { distRuler.layout(); windRuler.layout(); },
  };
}
