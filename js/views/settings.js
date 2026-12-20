// Settings: appearance, layout, corrections, saved distances, data, about.

import { h, icon, int, fill } from '../ui/dom.js';
import { segmented, toggle, toast } from '../ui/sheet.js';
import { editNumber } from '../ui/numberSheet.js';
import { store, defaultState, normalizeState } from '../store.js';
import { APP_VERSION } from '../version.js';
import { hapticsAvailable, tapHaptic } from '../ui/haptics.js';

const THEMES = [
  { value: 'auto', label: 'Auto', bg: 'linear-gradient(135deg, #0b0d12 50%, #ecebe6 50%)', ink: '#8c93a3', a: '#ff8a5c', b: '#5fd0ff' },
  { value: 'night', label: 'Night', bg: '#0b0d12', ink: '#f2f4f8', a: '#ff8a5c', b: '#5fd0ff' },
  { value: 'day', label: 'Day', bg: '#ecebe6', ink: '#0e1222', a: '#dc4f2a', b: '#2347d6' },
  { value: 'red', label: 'Red', bg: '#000000', ink: '#a32b20', a: '#ff4b3a', b: '#ff8062' },
  { value: 'blaze', label: 'Blaze', bg: '#050505', ink: '#f9f9f9', a: '#f16001', b: '#ff9a4d' },
  { value: 'blaze-light', label: 'Blaze Light', bg: '#f2f2f2', ink: '#0a0a0a', a: '#e85002', b: '#9e3300' },
  { value: 'mint', label: 'Mint', bg: 'linear-gradient(135deg, #d8f3dc, #95d5b2)', ink: '#081c15', a: '#2d6a4f', b: '#52b788' },
  { value: 'army', label: 'Army', bg: 'linear-gradient(135deg, #16130b, #2b3119)', ink: '#f4edda', a: '#e8dcaa', b: '#b5b399' },
  { value: 'neon', label: 'Neon', bg: 'linear-gradient(135deg, #ffc43a, #ff5fa2 55%, #3cdcff)', ink: '#14061c', a: 'rgba(255, 255, 255, 0.85)', b: '#14061c' },
];

function themePicker(value, onChange) {
  return h('div', { class: 'themes', role: 'radiogroup', 'aria-label': 'Theme' },
    THEMES.map((t) => tapHaptic(h('button', {
      class: `theme-opt ${t.value === value ? 'is-on' : ''}`,
      type: 'button',
      role: 'radio',
      'aria-checked': t.value === value ? 'true' : 'false',
      onclick: () => onChange(t.value),
    },
    h('span', { class: 'theme-opt__sw', 'aria-hidden': 'true', style: { '--sw-bg': t.bg, '--sw-ink': t.ink, '--sw-a': t.a, '--sw-b': t.b } }),
    t.label))));
}

export function createSettingsView({ offlineStatus, isStandalone }) {
  const root = h('div', { class: 'screen page settings' });

  function render(state) {
    const st = state.settings;
    const set = (fn) => store.update((s) => fn(s.settings));
    fill(root,
      h('header', { class: 'page__head' }, h('h1', { class: 'page__title' }, 'Settings')),

      !isStandalone() && !state.ui.installHintDismissed ? installCard() : null,

      h('h3', { class: 'section-title' }, 'Appearance'),
      h('div', { class: 'group' },
        h('div', { class: 'row row--stack' }, h('span', { class: 'row__label' }, 'Theme',
          h('span', { class: 'row__note' }, 'Day, Blaze Light and Mint for sunlight, Red keeps night vision, Auto follows the phone.')),
        themePicker(st.theme, (v) => set((x) => { x.theme = v; }))),
        h('div', { class: 'row' }, h('span', { class: 'row__label' }, 'Distance ruler side'),
          segmented([{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }], st.handed, (v) => set((x) => { x.handed = v; }), { label: 'Distance ruler side', small: true })),
        h('div', { class: 'row' }, h('span', { class: 'row__label' }, 'Wind clock steps'),
          segmented([{ value: 5, label: '5°' }, { value: 15, label: '15°' }, { value: 30, label: '30°' }], st.windSnapDeg, (v) => set((x) => { x.windSnapDeg = v; }), { label: 'Wind clock steps', small: true })),
        h('label', { class: 'row' }, h('span', { class: 'row__label' }, 'Show turret clicks'), toggle(st.showClicks, (v) => set((x) => { x.showClicks = v; }), 'Show turret clicks')),
        h('label', { class: 'row' }, h('span', { class: 'row__label' }, 'Keep screen awake', h('span', { class: 'row__note' }, 'While the app is open')),
          toggle(st.keepAwake, (v) => set((x) => { x.keepAwake = v; }), 'Keep screen awake')),
        h('label', { class: 'row' }, h('span', { class: 'row__label' }, 'Haptics',
          h('span', { class: 'row__note' }, hapticsAvailable()
            ? 'Ticks as you scroll the rulers, turn the wind clock and tap keys. On iPhone, System Haptics must be on (Settings › Sounds & Haptics).'
            : 'Not available in this browser.')),
          toggle(st.haptics, (v) => set((x) => { x.haptics = v; }), 'Haptics'))),

      h('h3', { class: 'section-title' }, 'Weather'),
      h('div', { class: 'group' },
        h('label', { class: 'row' }, h('span', { class: 'row__label' }, 'Auto-update conditions',
          h('span', { class: 'row__note' }, 'Pulls temperature, humidity, pressure, altitude and wind when the app opens with signal and the last update is over 15 min old. Anything you type in is left alone for 3 h.')),
          toggle(st.autoWeather, (v) => set((x) => { x.autoWeather = v; }), 'Auto-update conditions'))),

      h('h3', { class: 'section-title' }, 'Corrections'),
      h('div', { class: 'group' },
        h('label', { class: 'row' }, h('span', { class: 'row__label' }, 'Spin drift', h('span', { class: 'row__note' }, 'Litz: drift toward the twist, zeroed at the zero range')),
          toggle(st.corrections.spinDrift, (v) => set((x) => { x.corrections.spinDrift = v; }), 'Spin drift')),
        h('label', { class: 'row' }, h('span', { class: 'row__label' }, 'Aerodynamic jump', h('span', { class: 'row__note' }, 'Crosswind lifts or drops the shot slightly')),
          toggle(st.corrections.aeroJump, (v) => set((x) => { x.corrections.aeroJump = v; }), 'Aerodynamic jump')),
        h('label', { class: 'row' }, h('span', { class: 'row__label' }, 'Coriolis', h('span', { class: 'row__note' }, 'Earth’s rotation; needs your location (and bearing for the vertical part)')),
          toggle(st.corrections.coriolis, (v) => set((x) => { x.corrections.coriolis = v; }), 'Coriolis'))),

      h('h3', { class: 'section-title' }, 'Distances'),
      h('div', { class: 'group' },
        h('div', { class: 'row row--stack' },
          h('span', { class: 'row__label' }, 'Quick distances', h('span', { class: 'row__note' }, 'Tap × to remove. Use + on the Solve screen to save the current distance.')),
          h('div', { class: 'chips chips--wrap' },
            st.distances.map((d) => h('span', { class: 'chip chip--del' }, String(d),
              h('button', { class: 'chip__x', type: 'button', 'aria-label': `Remove ${d} yards`, onclick: () => set((x) => { x.distances = x.distances.filter((v) => v !== d); }) }, icon('close')))),
            h('button', { class: 'chip chip--add', type: 'button', onclick: addDistance }, icon('plus'), 'Add'))),
        h('button', { class: 'row row--btn', type: 'button', onclick: editMaxRange },
          h('span', { class: 'row__label' }, 'Maximum range', h('span', { class: 'row__note' }, 'Length of the distance ruler and range card')),
          h('span', { class: 'row__value' }, int(st.maxRangeYd), h('span', { class: 'row__unit' }, 'yd')), icon('right', 'row__chev'))),

      h('h3', { class: 'section-title' }, 'Data'),
      h('div', { class: 'group' },
        h('button', { class: 'row row--btn', type: 'button', onclick: exportData }, h('span', { class: 'row__label' }, 'Export profiles & settings', h('span', { class: 'row__note' }, 'Save a backup file')), icon('share', 'row__chev')),
        h('label', { class: 'row row--btn' }, h('span', { class: 'row__label' }, 'Import from backup', h('span', { class: 'row__note' }, 'Replaces everything on this phone')), icon('upload', 'row__chev'),
          h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', onchange: importData })),
        h('button', { class: 'row row--btn row--danger', type: 'button', onclick: resetAll }, h('span', { class: 'row__label' }, 'Reset everything'), icon('trash', 'row__chev'))),
      store.saveError() ? h('p', { class: 'note note--warn' }, 'Storage is full or blocked — changes may not be saved.') : null,

      h('h3', { class: 'section-title' }, 'Offline'),
      h('div', { class: 'group' }, h('div', { class: 'row' }, h('span', { class: 'row__label' }, 'Status'), h('span', { class: 'row__value offline-status' }, offlineStatus()))),

      h('h3', { class: 'section-title' }, 'About'),
      h('div', { class: 'about' },
        h('p', null, h('b', null, `MOA ${APP_VERSION}`), ' — a point-mass (3-DOF) ballistic solver with standard G1/G7 drag tables, Mach-banded BCs, Lapua Doppler drag curves, humid-air density, Miller stability, Litz spin drift and aerodynamic jump, and integrated Coriolis. Everything runs on the phone.'),
        h('p', null, 'Checked against reference trajectories to within 0.1 MOA at 1000 yd. Box BCs are often optimistic: chronograph your velocity, confirm at distance, and true the profile.'),
        h('p', { class: 'note' }, 'Data: Hornady, Federal, Berger, Sako and Lapua published ballistic data; standard drag tables (BRL); NOAA World Magnetic Model 2025; weather by Open-Meteo.com (CC BY 4.0), fetched only when you update conditions or auto-update is on — your location is rounded to about 1 km first.'),
        h('p', { class: 'note note--warn' }, 'Ballistic solutions are predictions. Verify with live fire and always know your backstop.')),
    );
  }

  function installCard() {
    return h('div', { class: 'install' },
      h('div', { class: 'install__text' },
        h('b', null, 'Install on your iPhone'),
        h('span', null, 'In Safari tap ', h('b', null, 'Share'), ' → ', h('b', null, 'Add to Home Screen'), '. It then opens full screen and works with no signal.')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Dismiss', onclick: () => store.update((s) => { s.ui.installHintDismissed = true; }) }, icon('close')));
  }

  function addDistance() {
    editNumber({
      title: 'Add distance', unit: 'yd', value: store.get().shot.distanceYd, min: 25, max: 3000, step: 1, decimals: 0,
      spacing: 9, labelStep: 50, majorStep: 50, midStep: 10,
      onSave: (v) => store.update((s) => {
        s.settings.distances = [...new Set([...s.settings.distances, v])].sort((a, b) => a - b);
        if (v > s.settings.maxRangeYd) s.settings.maxRangeYd = Math.ceil(v / 100) * 100;
      }),
    });
  }

  function editMaxRange() {
    editNumber({
      title: 'Maximum range', unit: 'yd', value: store.get().settings.maxRangeYd, min: 300, max: 3000, step: 50, decimals: 0,
      spacing: 14, labelStep: 250, majorStep: 250, midStep: 50,
      presets: [1000, 1500, 2000, 2500].map((v) => ({ label: String(v), value: v })),
      onSave: (v) => store.update((s) => { s.settings.maxRangeYd = v; if (s.shot.distanceYd > v) s.shot.distanceYd = v; }),
    });
  }

  async function exportData() {
    store.flush();
    const data = JSON.stringify({ app: 'moa-calculator', exportedAt: new Date().toISOString(), state: store.get() }, null, 2);
    const name = `moa-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([data], name, { type: 'application/json' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'MOA backup' });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    const url = URL.createObjectURL(file);
    const a = h('a', { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function importData(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const next = j && j.state ? j.state : j;
      if (!next || !Array.isArray(next.rifles)) throw new Error('Not a MOA backup file.');
      if (!confirm(`Replace all rifles and settings with this backup (${next.rifles.length} rifle${next.rifles.length === 1 ? '' : 's'})?`)) return;
      store.replace(normalizeState(next));
      toast('Backup restored.');
    } catch (err) {
      toast(err.message || 'Could not read that file.', { tone: 'warn' });
    }
  }

  function resetAll() {
    if (!confirm('Delete all rifles and settings and start over? This cannot be undone.')) return;
    store.replace(defaultState());
    toast('Reset to defaults.');
  }

  return { el: root, render };
}
