// Numeric editor: a scroll ruler for quick, precise adjustment plus a large
// keypad for typing an exact value (no system keyboard, so negative numbers
// work and nothing jumps around). Presets give one-tap common values.

import { h, icon, setText, fixed, clamp, decimalsOf } from './dom.js';
import { Ruler } from './ruler.js';
import { openSheet } from './sheet.js';
import { tapHaptic } from './haptics.js';

/**
 * @param {object} o
 * @param {string} o.title
 * @param {number} o.value
 * @param {string} [o.unit]
 * @param {number} o.min @param {number} o.max
 * @param {number} [o.step]       ruler step
 * @param {number} [o.decimals]   decimals accepted from the keypad
 * @param {number} [o.spacing]    ruler px per step
 * @param {number} [o.labelStep] @param {number} [o.majorStep] @param {number} [o.midStep]
 * @param {(v:number)=>string} [o.label] ruler label text
 * @param {(v:number)=>string} [o.format] display text
 * @param {Array<{label:string,value:number}>} [o.presets]
 * @param {string} [o.hint]
 * @param {(api:object)=>Node} [o.extra] extra content under the ruler
 * @param {Node} [o.learn] a "What is this?" panel shown under the hint
 * @param {(v:number)=>void} [o.onInput] called whenever the shown value changes
 * @param {(v:number)=>void} o.onSave
 * @param {boolean} [o.allowEmpty] show a "Clear" button that saves null
 */
export function editNumber(o) {
  const step = o.step ?? 1;
  const decimals = o.decimals ?? decimalsOf(step);
  const min = o.min;
  const max = o.max;
  const allowNegative = min < 0;
  const format = o.format || ((v) => fixed(v, decimals));
  let current = Number.isFinite(Number(o.value)) && o.value !== null ? clamp(Number(o.value), min, max) : clamp(0, min, max);
  let entry = null; // typed text, or null when showing `current`
  let cancelled = false;
  let cleared = false;
  const cleanups = [];

  const valueEl = h('span', { class: 'num__value' });
  const unitEl = h('span', { class: 'num__unit' }, o.unit || '');
  const display = h('div', { class: 'num__display', 'aria-live': 'polite' }, valueEl, unitEl);
  const hintEl = h('div', { class: 'num__hint' }, o.hint || `${format(min)} – ${format(max)} ${o.unit || ''}`.trim());

  const ruler = new Ruler({
    orientation: 'h',
    min, max, step,
    value: current,
    spacing: o.spacing || 12,
    labelStep: o.labelStep ?? step * 10,
    majorStep: o.majorStep ?? o.labelStep ?? step * 10,
    midStep: o.midStep ?? step * 5,
    label: o.label || ((v) => fixed(v, decimalsOf(o.labelStep ?? step * 10))),
    format,
    className: 'num__ruler',
    ariaLabel: o.title,
    onChange: (v) => { current = v; entry = null; paint(); },
  });

  function parseEntry() {
    if (entry === null) return current;
    if (entry === '' || entry === '-' || entry === '.' || entry === '-.') return NaN;
    return Number(entry);
  }

  function paint() {
    const v = parseEntry();
    const text = entry === null ? format(current) : (entry === '' ? '0' : entry);
    setText(valueEl, text);
    const bad = entry !== null && (!Number.isFinite(v) || v < min || v > max);
    display.classList.toggle('is-bad', bad);
    display.classList.toggle('is-typing', entry !== null);
    presetButtons.forEach(([b, pv]) => b.classList.toggle('is-on', Number.isFinite(v) && Math.abs(pv - v) < 1e-9));
    if (o.onInput) o.onInput(v);
  }

  function typed() {
    const v = parseEntry();
    if (Number.isFinite(v) && v >= min && v <= max) ruler.set(v, { smooth: true });
    paint();
  }

  function press(k) {
    cleared = false;
    if (k === 'back') {
      if (entry === null) entry = format(current).replace(/[^0-9.-]/g, '');
      entry = entry.slice(0, -1);
    } else if (k === 'clear') {
      entry = '';
    } else if (k === 'sign') {
      if (!allowNegative) return;
      if (entry === null) {
        const v = clamp(-current, min, max);
        current = v;
        ruler.set(v, { smooth: true });
        paint();
        return;
      }
      entry = entry.startsWith('-') ? entry.slice(1) : `-${entry}`;
    } else if (k === '.') {
      if (decimals === 0) return;
      if (entry === null || entry === '') entry = '0.';
      else if (!entry.includes('.')) entry += '.';
    } else {
      if (entry === null) entry = '';
      const digits = entry.replace(/[^0-9]/g, '');
      if (digits.length >= 7) return;
      const dot = entry.indexOf('.');
      if (dot >= 0 && entry.length - dot - 1 >= decimals) return;
      entry = entry === '0' ? k : entry === '-0' ? `-${k}` : entry + k;
    }
    typed();
  }

  const key = (label, k, cls = '', aria) => h('button', {
    class: `key ${cls}`,
    type: 'button',
    'aria-label': aria || label,
    onclick: () => press(k),
  }, label);

  const keypad = h('div', { class: 'keypad' },
    key('1', '1'), key('2', '2'), key('3', '3'),
    h('button', { class: 'key key--fn', type: 'button', 'aria-label': 'Delete', onclick: () => press('back') }, icon('backspace')),
    key('4', '4'), key('5', '5'), key('6', '6'), key('±', 'sign', `key--fn ${allowNegative ? '' : 'is-off'}`, 'Change sign'),
    key('7', '7'), key('8', '8'), key('9', '9'), key('.', '.', `key--fn ${decimals > 0 ? '' : 'is-off'}`, 'Decimal point'),
    key('C', 'clear', 'key--fn', 'Clear'), key('0', '0'),
    h('button', { class: 'key key--done', type: 'button', onclick: () => sheet.close('done') }, 'Done'));

  const presetButtons = [];
  const presets = (o.presets || []).length
    ? h('div', { class: 'num__presets' }, o.presets.map((p) => {
      const b = h('button', {
        class: 'chip',
        type: 'button',
        onclick: () => { current = clamp(p.value, min, max); entry = null; ruler.set(current, { smooth: true }); paint(); },
      }, p.label);
      presetButtons.push([b, p.value]);
      return b;
    }))
    : null;

  const api = {
    get value() { return parseEntry(); },
    setValue(v) {
      current = clamp(Number(v), min, max);
      entry = null;
      ruler.set(current, { smooth: true });
      paint();
    },
    close: (r) => sheet.close(r),
    /** Run `fn` when the sheet closes (stop sensors, timers…). */
    addCleanup(fn) { cleanups.push(fn); },
  };

  const clearBtn = o.allowEmpty
    ? h('button', { class: 'btn btn--ghost num__clear', type: 'button', onclick: () => { cleared = true; sheet.close('done'); } }, o.clearLabel || 'Clear')
    : null;

  const body = h('div', { class: 'num' },
    display, hintEl, o.learn || null, ruler.el, presets,
    o.extra ? o.extra(api) : null,
    clearBtn,
    keypad);
  // a tick on each key and preset (not on keys that do nothing here)
  body.querySelectorAll('.keypad button:not(.is-off), .num__presets button').forEach(tapHaptic);

  const sheet = openSheet({
    title: o.title,
    body,
    className: o.tone ? `sheet--num sheet--${o.tone}` : 'sheet--num',
    cancel: true,
    onCancel: () => { cancelled = true; },
    onClose: (reason) => {
      ruler.destroy();
      cleanups.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
      if (o.onClose) o.onClose();
      if (cancelled || reason === 'cancel') return;
      if (cleared) { o.onSave(null); return; }
      let v = parseEntry();
      if (!Number.isFinite(v)) return;
      v = clamp(v, min, max);
      v = Number(v.toFixed(decimals));
      o.onSave(v);
    },
  });

  paint();
  return api;
}

/** Same editor for a list of choices shown as big buttons (no ruler). */
export function pickOption({ title, options, value, onPick, note }) {
  const sheet = openSheet({ title, body: h('div', { class: 'pick' },
    note ? h('p', { class: 'note' }, note) : null,
    options.map((opt) => h('button', {
      class: `pick__item ${String(opt.value) === String(value) ? 'is-on' : ''}`,
      type: 'button',
      onclick: () => { onPick(opt.value); sheet.close('done'); },
    }, h('span', { class: 'pick__label' }, opt.label), opt.detail ? h('span', { class: 'pick__detail' }, opt.detail) : null))) });
  return sheet;
}
