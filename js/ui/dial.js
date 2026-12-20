// Wind clock: the shooter faces 12 o'clock (the target). Drag the handle
// around the ring to set where the wind blows FROM; tap the face for exact
// entry. Angles are clockwise degrees from 12 o'clock.
// Each snap step ticks: on iPhone through a hidden switch laid over the dial
// (see haptics.js), so pointer events are handled on the wrapper, not the SVG.

import { s, setText } from './dom.js';
import { dragHaptic, dragHapticsActive, onHapticsChange, pulse } from './haptics.js';

const C = 150;
const R = 146;
const rad = (d) => (d * Math.PI) / 180;
const pt = (deg, r) => [C + r * Math.sin(rad(deg)), C - r * Math.cos(rad(deg))];

export class WindDial {
  constructor({ value = 90, snap = 15, onChange, onCommit, onCenter, label = 'Wind direction' } = {}) {
    this.snapDeg = snap;
    this.onChange = onChange;
    this.onCommit = onCommit;
    this.onCenter = onCenter;
    this.value = value;
    this.rot = value;

    const ticks = s('g', { class: 'dial__ticks' });
    for (let d = 0; d < 360; d += 5) {
      const major = d % 30 === 0;
      const mid = d % 15 === 0;
      const r1 = major ? 124 : mid ? 131 : 136;
      const [x1, y1] = pt(d, r1);
      const [x2, y2] = pt(d, 142);
      ticks.appendChild(s('line', { x1, y1, x2, y2, class: major ? 'tk tk--major' : mid ? 'tk tk--mid' : 'tk' }));
    }
    const numerals = s('g', { class: 'dial__nums' });
    for (let hr = 1; hr <= 12; hr++) {
      const [x, y] = pt(hr * 30, 108);
      if (hr === 12) {
        numerals.appendChild(s('g', { class: 'dial__tgt', transform: `translate(${x} ${y})` },
          s('circle', { r: 7 }), s('circle', { r: 2.2, class: 'fill' }),
          s('line', { x1: -11, y1: 0, x2: -4, y2: 0 }), s('line', { x1: 4, y1: 0, x2: 11, y2: 0 }),
          s('line', { x1: 0, y1: -11, x2: 0, y2: -4 }), s('line', { x1: 0, y1: 4, x2: 0, y2: 11 })));
      } else {
        numerals.appendChild(s('text', { x, y, class: hr % 3 === 0 ? 'num num--q' : 'num', 'dominant-baseline': 'central', 'text-anchor': 'middle' }, String(hr)));
      }
    }

    // Arrow drawn at 12 o'clock pointing inward; the group rotates to the wind.
    this.arrow = s('g', { class: 'dial__arrow' },
      s('path', { class: 'dial__flow', d: `M${C} ${C - 128} L${C} ${C - 74}` }),
      s('path', { class: 'dial__head', d: `M${C - 9} ${C - 82} L${C} ${C - 66} L${C + 9} ${C - 82} Z` }),
      s('circle', { class: 'dial__handle', cx: C, cy: C - 132, r: 12 }),
      s('circle', { class: 'dial__handle-dot', cx: C, cy: C - 132, r: 3.5 }));

    this.speedText = s('text', { x: C, y: C - 6, class: 'dial__speed', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, '0');
    this.unitText = s('text', { x: C, y: C + 24, class: 'dial__unit', 'text-anchor': 'middle' }, 'MPH');
    this.clockText = s('text', { x: C, y: C + 44, class: 'dial__clock', 'text-anchor': 'middle' }, '');

    this.svg = s('svg', { viewBox: '0 0 300 300', class: 'dial__svg', role: 'slider', tabindex: '0', 'aria-label': label },
      s('circle', { cx: C, cy: C, r: R, class: 'dial__bezel' }),
      s('circle', { cx: C, cy: C, r: 118, class: 'dial__track' }),
      s('circle', { cx: C, cy: C, r: 97, class: 'dial__ring' }),
      ...[90, 180, 270].map((d) => { const [cx, cy] = pt(d, R); return s('circle', { cx, cy, r: 2.4, class: 'dial__node' }); }),
      ticks,
      numerals,
      s('circle', { cx: C, cy: C, r: 90, class: 'dial__face' }),
      this.arrow,
      this.speedText, this.unitText, this.clockText);

    this.el = document.createElement('div');
    this.el.className = 'dial';
    this.el.appendChild(this.svg);

    this.el.addEventListener('pointerdown', (e) => this.down(e));
    this.el.addEventListener('pointermove', (e) => this.move(e));
    this.el.addEventListener('pointerup', (e) => this.up(e));
    this.el.addEventListener('pointercancel', (e) => this.up(e));
    this.svg.addEventListener('keydown', (e) => this.key(e));
    this.setHaptics(dragHapticsActive());
    onHapticsChange((on) => this.setHaptics(on));
    this.applyRotation();
  }

  setHaptics(on) {
    if (on && !this.hd) this.hd = dragHaptic(this.el);
    else if (!on && this.hd) { this.hd.destroy(); this.hd = null; }
  }

  local(e) {
    const r = this.svg.getBoundingClientRect();
    const k = 300 / Math.min(r.width, r.height);
    const ox = r.left + (r.width - Math.min(r.width, r.height)) / 2;
    const oy = r.top + (r.height - Math.min(r.width, r.height)) / 2;
    return { x: (e.clientX - ox) * k, y: (e.clientY - oy) * k };
  }

  down(e) {
    const p = this.local(e);
    const dist = Math.hypot(p.x - C, p.y - C);
    this.press = { x: e.clientX, y: e.clientY, center: dist < 88 };
    if (!this.press.center) {
      this.dragging = true;
      this.el.classList.add('is-dragging');
      this.fromPoint(p);
    }
    this.el.setPointerCapture(e.pointerId);
    // leave the touch alone when it is on the haptic switch: Safari tracks it
    if (!(this.hd && this.hd.owns(e.target))) e.preventDefault();
  }

  move(e) {
    if (!this.press) return;
    if (this.press.center && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > 10) {
      // dragging out of the face turns into a direction drag
      this.press.center = false;
      this.dragging = true;
      this.el.classList.add('is-dragging');
    }
    if (this.dragging) this.fromPoint(this.local(e));
  }

  up() {
    if (!this.press) return;
    const wasCenter = this.press.center;
    this.press = null;
    if (this.dragging) {
      this.dragging = false;
      this.el.classList.remove('is-dragging');
      if (this.onCommit) this.onCommit(this.value);
    } else if (wasCenter && this.onCenter) {
      this.onCenter();
    }
  }

  fromPoint(p) {
    let deg = (Math.atan2(p.x - C, -(p.y - C)) * 180) / Math.PI;
    deg = ((deg % 360) + 360) % 360;
    const snapped = ((Math.round(deg / this.snapDeg) * this.snapDeg) % 360 + 360) % 360;
    if (snapped !== this.value) {
      this.setDirection(snapped);
      if (this.onChange) this.onChange(snapped);
      if (this.hd) this.hd.tick(); else pulse(5);
    }
  }

  key(e) {
    let d = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') d = this.snapDeg;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') d = -this.snapDeg;
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (this.onCenter) this.onCenter(); return; }
    else return;
    e.preventDefault();
    const v = ((this.value + d) % 360 + 360) % 360;
    this.setDirection(v);
    if (this.onChange) this.onChange(v);
    if (this.onCommit) this.onCommit(v);
  }

  setDirection(deg) {
    const v = ((Number(deg) % 360) + 360) % 360;
    // rotate the short way round
    let delta = v - (((this.rot % 360) + 360) % 360);
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    this.rot += delta;
    this.value = v;
    this.applyRotation();
  }

  applyRotation() {
    this.arrow.style.transform = `rotate(${this.rot}deg)`;
    this.svg.setAttribute('aria-valuenow', String(Math.round(this.value)));
  }

  setSnap(deg) {
    this.snapDeg = deg > 0 ? deg : 15;
  }

  setReadout(speedText, clock, ariaText) {
    setText(this.speedText, speedText);
    setText(this.clockText, clock);
    if (ariaText) this.svg.setAttribute('aria-valuetext', ariaText);
  }
}
