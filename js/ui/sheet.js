// Bottom sheets (stackable), a toast, and a segmented control / switch.

import { h, icon, setText } from './dom.js';
import { tapHaptic, switchHaptic } from './haptics.js';

const stack = [];

function layerRoot() {
  return document.getElementById('sheets');
}

function syncInert() {
  const app = document.getElementById('app');
  if (app) app.inert = stack.length > 0;
  stack.forEach((s, i) => { s.layer.inert = i < stack.length - 1; });
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close('escape');
});

/**
 * Open a bottom sheet.
 * @returns {{ el: HTMLElement, body: HTMLElement, close: (reason?: string) => void, setTitle: (t: string) => void }}
 */
export function openSheet({ title = '', body, className = '', full = false, onClose, doneLabel = 'Done', cancel = false, onCancel }) {
  let closed = false;
  const titleEl = h('h2', { class: 'sheet__title' }, title);
  const left = cancel
    ? h('button', { class: 'btn-text sheet__cancel', onclick: () => { if (onCancel) onCancel(); api.close('cancel'); } }, 'Cancel')
    : h('span', { class: 'sheet__spacer' });
  const head = h('header', { class: 'sheet__head' },
    h('div', { class: 'sheet__grab', 'aria-hidden': 'true' }),
    left, titleEl,
    h('button', { class: 'btn-text sheet__done', onclick: () => api.close('done') }, doneLabel));
  const content = h('div', { class: 'sheet__body' });
  if (body) content.appendChild(body);
  const panel = h('section', { class: `sheet ${full ? 'sheet--full' : ''} ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, head, content);
  const backdrop = h('div', { class: 'sheet-backdrop', onclick: () => api.close('backdrop') });
  const layer = h('div', { class: 'sheet-layer' }, backdrop, panel);

  const api = {
    el: panel,
    body: content,
    layer,
    setTitle(t) { setText(titleEl, t); panel.setAttribute('aria-label', t); },
    close(reason = 'done') {
      if (closed) return;
      closed = true;
      const i = stack.indexOf(api);
      if (i >= 0) stack.splice(i, 1);
      syncInert();
      if (onClose) onClose(reason);
      layer.classList.remove('is-open');
      layer.classList.add('is-closing');
      setTimeout(() => layer.remove(), 340);
      const prev = stack[stack.length - 1];
      if (prev) prev.el.focus({ preventScroll: true });
    },
  };

  layerRoot().appendChild(layer);
  stack.push(api);
  syncInert();
  panel.tabIndex = -1;
  void panel.offsetHeight; // commit the start position so the slide animates
  layer.classList.add('is-open');
  setTimeout(() => panel.focus({ preventScroll: true }), 30);

  // Drag the header down to dismiss.
  let drag = null;
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    drag = { y: e.clientY, t: performance.now(), dy: 0 };
    head.setPointerCapture(e.pointerId);
    panel.style.transition = 'none';
  });
  head.addEventListener('pointermove', (e) => {
    if (!drag) return;
    drag.dy = Math.max(0, e.clientY - drag.y);
    panel.style.transform = `translateY(${drag.dy}px)`;
  });
  const end = () => {
    if (!drag) return;
    const v = drag.dy / Math.max(1, performance.now() - drag.t);
    panel.style.transition = '';
    panel.style.transform = '';
    if (drag.dy > 110 || (drag.dy > 30 && v > 0.6)) api.close('swipe');
    drag = null;
  };
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);

  return api;
}

export function closeAllSheets() {
  [...stack].reverse().forEach((s) => s.close('route'));
}

// ---------- toast ----------

let toastTimer = 0;
export function toast(message, { action, onAction, timeout = 3200, tone = '' } = {}) {
  const el = document.getElementById('toast');
  if (!el) return;
  clearTimeout(toastTimer);
  el.replaceChildren(h('span', { class: 'toast__msg' }, message));
  if (action) {
    el.appendChild(h('button', {
      class: 'toast__action',
      onclick: () => { el.classList.remove('is-shown'); if (onAction) onAction(); },
    }, action));
  }
  el.className = `toast is-shown ${tone ? `toast--${tone}` : ''}`;
  if (timeout > 0) toastTimer = setTimeout(() => el.classList.remove('is-shown'), timeout);
}

// ---------- small controls ----------

/** Segmented control. options: [{ value, label }] */
export function segmented(options, value, onChange, { label = '', small = false } = {}) {
  const el = h('div', { class: `seg ${small ? 'seg--sm' : ''}`, role: 'radiogroup', 'aria-label': label });
  const buttons = options.map((o) => {
    const b = h('button', {
      class: 'seg__btn',
      role: 'radio',
      type: 'button',
      onclick: () => { set(o.value); onChange(o.value); },
    }, o.label);
    b.dataset.value = String(o.value);
    el.appendChild(tapHaptic(b));
    return b;
  });
  function set(v) {
    buttons.forEach((b) => {
      const on = b.dataset.value === String(v);
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }
  set(value);
  el.set = set;
  return el;
}

/** iOS-style switch built on a checkbox. */
export function toggle(checked, onChange, label) {
  const input = switchHaptic(h('input', { type: 'checkbox', class: 'switch__input', checked, 'aria-label': label, onchange: (e) => onChange(e.target.checked) }));
  return h('label', { class: 'switch' }, input, h('span', { class: 'switch__track', 'aria-hidden': 'true' }, h('span', { class: 'switch__thumb' })));
}

export function closeButton(onClick, label = 'Close') {
  return h('button', { class: 'icon-btn', 'aria-label': label, onclick: onClick }, icon('close'));
}
