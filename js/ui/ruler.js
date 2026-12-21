// Scroll ruler: a native scroll container, so momentum comes from the browser.
// The ticks are painted as repeating backgrounds on one element and only the
// labels are elements, so a 3,700-step ruler costs about as much as a 30-step
// one. The value is read from the scroll offset; when scrolling stops the ruler
// settles onto the nearest step. Tapping a tick jumps to it.
// On iPhone with haptics on, a hidden switch covers the ruler so each step can
// tick (see haptics.js). That blocks native scrolling, so the ruler then
// follows the finger itself and coasts to the nearest step after a flick.

import { h, setText, clamp, decimalsOf } from './dom.js';
import { dragHaptic, dragHapticsActive, onHapticsChange, pulse } from './haptics.js';

const PROJECT_MS = 300; // flick coast distance = release speed (px/ms) × this; a bit shorter than native so more of the travel is felt under the finger

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Ruler {
  /**
   * @param {object} o
   * @param {'h'|'v'} [o.orientation]
   * @param {number} o.min @param {number} o.max @param {number} o.step
   * @param {number} [o.value]
   * @param {number} [o.spacing]   px between steps
   * @param {number} [o.labelStep] value interval between labels
   * @param {number} [o.majorStep] value interval between long ticks
   * @param {number} [o.midStep]   value interval between medium ticks
   * @param {(v:number)=>string} [o.label]  tick label text
   * @param {(v:number)=>string} [o.format] spoken value text
   * @param {(v:number)=>void} [o.onChange] fires while scrolling
   * @param {(v:number)=>void} [o.onCommit] fires once scrolling settles
   * @param {boolean} [o.lens] show the value in a lens at the needle
   * @param {(v:number)=>string} [o.lensFormat]
   * @param {string} [o.lensUnit]
   */
  constructor(o) {
    this.o = {
      orientation: 'h', min: 0, max: 100, step: 1, spacing: 10,
      labelStep: 10, majorStep: 10, midStep: 5,
      label: (v) => String(v), format: (v) => String(v),
      ...o,
    };
    this.vertical = this.o.orientation === 'v';
    this.dec = decimalsOf(this.o.step);
    this.animating = false;
    this.raf = 0;
    this.endTimer = 0;

    this.scroller = h('div', { class: 'ruler__scroll' });
    this.track = h('div', { class: 'ruler__track' });
    this.scroller.appendChild(this.track);
    this.el = h('div', {
      class: `ruler ruler--${this.vertical ? 'v' : 'h'} ${this.o.className || ''}`,
      role: 'slider',
      tabindex: '0',
      'aria-label': this.o.ariaLabel || '',
      'aria-orientation': this.vertical ? 'vertical' : 'horizontal',
      style: { '--sp': `${this.o.spacing}px` },
    }, this.scroller, h('div', { class: 'ruler__needle', 'aria-hidden': 'true' }));

    if (this.o.lens) {
      this.lensValue = h('span', { class: 'ruler__lens-v' });
      this.el.appendChild(h('div', { class: 'ruler__lens', 'aria-hidden': 'true' },
        this.lensValue, this.o.lensUnit ? h('span', { class: 'ruler__lens-u' }, this.o.lensUnit) : null));
    }

    this.value = this.snap(this.o.value ?? this.o.min);
    this.build();

    this.scroller.addEventListener('scroll', () => this.onScroll(), { passive: true });
    const userStart = () => { this.animating = false; };
    this.scroller.addEventListener('touchstart', () => { userStart(); this.touching = true; }, { passive: true });
    const userEnd = () => { this.touching = false; this.armSettle(); };
    this.scroller.addEventListener('touchend', userEnd, { passive: true });
    this.scroller.addEventListener('touchcancel', userEnd, { passive: true });
    this.scroller.addEventListener('wheel', userStart, { passive: true });
    this.scroller.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.scroller.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('keydown', (e) => this.onKey(e));

    // custom touch scrolling, used only while the haptic overlay is attached
    this.el.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: true });
    this.el.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: true });
    this.el.addEventListener('touchend', (e) => this.onTouchEnd(e));
    this.el.addEventListener('touchcancel', (e) => this.onTouchEnd(e));
    this.setHaptics(dragHapticsActive());
    this.offHaptics = onHapticsChange((on) => this.setHaptics(on));

    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(this.scroller);
  }

  setHaptics(on) {
    if (on && !this.hd) {
      this.hd = dragHaptic(this.el);
      if (this.hd) this.el.classList.add('ruler--haptic');
    } else if (!on && this.hd) {
      this.hd.destroy();
      this.hd = null;
      this.el.classList.remove('ruler--haptic');
    }
  }

  snap(v) {
    const { min, max, step } = this.o;
    const n = Math.round((clamp(Number(v) || 0, min, max) - min) / step);
    return Number((min + n * step).toFixed(this.dec));
  }

  valueAt(i) {
    return Number((this.o.min + clamp(i, 0, this.count - 1) * this.o.step).toFixed(this.dec));
  }

  indexOf(v) {
    return Math.round((this.snap(v) - this.o.min) / this.o.step);
  }

  build() {
    const { min, max, step, labelStep, majorStep, midStep, label, spacing: sp } = this.o;
    this.count = Math.round((max - min) / step) + 1;
    // index of the first step on a multiple of `every`, and steps between multiples
    const first = (every) => Math.round((Math.ceil(min / every - 1e-9) * every - min) / step);
    const per = (every) => Math.max(1, Math.round(every / step));
    const at = (i) => `${i * sp + sp / 2}px`; // centre of step i

    if (!this.ticks) this.ticks = h('div', { class: 'ruler__ticks', 'aria-hidden': 'true' });
    const st = this.ticks.style;
    const mid = midStep || step;
    st.setProperty('--maj-per', `${per(majorStep) * sp}px`);
    st.setProperty('--maj-o', `calc(${at(first(majorStep))} - 0.75px)`);
    st.setProperty('--mid-per', `${per(mid) * sp}px`);
    st.setProperty('--mid-o', `calc(${at(first(mid))} - 0.5px)`);
    st.setProperty('--min-o', `calc(${at(0)} - 0.5px)`);
    st[this.vertical ? 'height' : 'width'] = `${this.count * sp}px`;
    if (!midStep) this.ticks.classList.add('ruler__ticks--nomid');

    const frag = document.createDocumentFragment();
    for (let i = first(labelStep); i < this.count; i += per(labelStep)) {
      const t = document.createElement('span');
      t.className = 'ruler__lbl';
      t.textContent = label(this.valueAt(i));
      t.style[this.vertical ? 'top' : 'left'] = at(i);
      frag.appendChild(t);
    }
    this.ticks.replaceChildren(frag);
    this.track.replaceChildren(this.ticks);
    this.el.setAttribute('aria-valuemin', String(min));
    this.el.setAttribute('aria-valuemax', String(max));
    this.updateAria();
    this.layout();
  }

  /** Change the range (e.g. a new maximum distance). */
  setRange(min, max) {
    if (min === this.o.min && max === this.o.max) return;
    this.o.min = min;
    this.o.max = max;
    this.value = this.snap(this.value);
    this.build();
  }

  layout() {
    const size = this.vertical ? this.scroller.clientHeight : this.scroller.clientWidth;
    if (!size) return;
    const pad = Math.max(0, size / 2 - this.o.spacing / 2);
    // the track is the ticks plus half a ruler of blank either side, so the ends can reach the needle
    this.track.style[this.vertical ? 'height' : 'width'] = `${this.count * this.o.spacing + 2 * pad}px`;
    this.ticks.style[this.vertical ? 'top' : 'left'] = `${pad}px`;
    this.setPos(this.indexOf(this.value) * this.o.spacing);
  }

  pos() {
    return this.vertical ? this.scroller.scrollTop : this.scroller.scrollLeft;
  }

  setPos(p) {
    if (this.vertical) this.scroller.scrollTop = p; else this.scroller.scrollLeft = p;
  }

  updateAria() {
    if (this.lensValue) setText(this.lensValue, (this.o.lensFormat || this.o.format)(this.value));
    // the spoken value is written once scrolling settles, not on every step
    if (this.scrolling) { this.ariaStale = true; return; }
    this.writeAria();
  }

  writeAria() {
    this.ariaStale = false;
    this.el.setAttribute('aria-valuenow', String(this.value));
    this.el.setAttribute('aria-valuetext', this.o.format(this.value));
  }

  /** Move to a value without reporting it back through onChange. */
  set(v, { smooth = true } = {}) {
    if (this.coast) { this.stopCoast(); this.scroller.style.scrollSnapType = ''; }
    v = this.snap(v);
    const target = this.indexOf(v) * this.o.spacing;
    const changed = v !== this.value;
    this.value = v;
    if (changed) this.updateAria();
    if (Math.abs(this.pos() - target) < 0.5) return;
    if (smooth && !reducedMotion() && this.el.isConnected && this.scroller.clientWidth) {
      this.animating = true;
      this.scroller.scrollTo(this.vertical ? { top: target, behavior: 'smooth' } : { left: target, behavior: 'smooth' });
      this.armSettle();
    } else {
      this.animating = false;
      this.setPos(target);
    }
  }

  armSettle() {
    clearTimeout(this.endTimer);
    this.endTimer = setTimeout(() => this.settle(), 180);
  }

  onScroll() {
    this.scrolling = true;
    if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.read(); });
    this.armSettle();
  }

  read() {
    if (this.animating) return; // programmatic scroll: the value is already the target
    const i = Math.round(this.pos() / this.o.spacing);
    const v = this.valueAt(i);
    if (v !== this.value) {
      this.value = v;
      this.updateAria();
      if (this.o.onChange) this.o.onChange(v);
      if (this.hd) this.hd.tick(); else pulse(5);
    }
  }

  settle() {
    if (this.touching || this.coast) return; // finger still down, or still gliding
    // land exactly on the nearest step; that nudge scrolls, and its own settle finishes up
    const sp = this.o.spacing;
    const p = this.pos();
    const target = clamp(Math.round(p / sp) * sp, 0, this.maxPos());
    if (Math.abs(p - target) > 0.5) { this.setPos(target); return; }
    this.scrolling = false;
    if (this.ariaStale) this.writeAria();
    const wasAnimating = this.animating;
    this.animating = false;
    this.read();
    if (!wasAnimating && this.o.onCommit) this.o.onCommit(this.value);
  }

  emit(v) {
    this.set(v, { smooth: true });
    if (this.o.onChange) this.o.onChange(this.value);
    if (this.o.onCommit) this.o.onCommit(this.value);
  }

  onClick(e) {
    if (this.dragged) { this.dragged = false; return; }
    this.tapAt(e.clientX, e.clientY);
  }

  tapAt(x, y) {
    const r = this.scroller.getBoundingClientRect();
    const off = this.vertical ? y - (r.top + r.height / 2) : x - (r.left + r.width / 2);
    if (Math.abs(off) < this.o.spacing * 0.6) return;
    this.emit(this.valueAt(Math.round((this.pos() + off) / this.o.spacing)));
  }

  // ---------- touch scrolling (haptic mode) ----------

  maxPos() {
    return (this.count - 1) * this.o.spacing;
  }

  onTouchStart(e) {
    this.touch = null;
    if (!this.hd || e.touches.length !== 1 || !this.hd.owns(e.target)) return;
    const t = e.touches[0];
    this.stopCoast();
    this.animating = false;
    this.scroller.style.scrollSnapType = 'none';
    const c = this.vertical ? t.clientY : t.clientX;
    this.touch = { id: t.identifier, start: c, startPos: this.pos(), moved: false, samples: [[e.timeStamp, c]] };
  }

  onTouchMove(e) {
    const tr = this.touch;
    if (!tr) return;
    const t = [...e.touches].find((x) => x.identifier === tr.id);
    if (!t) return;
    const c = this.vertical ? t.clientY : t.clientX;
    if (!tr.moved && Math.abs(c - tr.start) < 5) return;
    if (!tr.moved) { tr.moved = true; tr.start = c; tr.startPos = this.pos(); }
    this.setPos(clamp(tr.startPos - (c - tr.start), 0, this.maxPos()));
    tr.samples.push([e.timeStamp, c]);
    while (tr.samples.length > 2 && e.timeStamp - tr.samples[0][0] > 90) tr.samples.shift();
    this.read(); // now, not on the next frame, so the tick lands inside this touch event
  }

  onTouchEnd(e) {
    const tr = this.touch;
    if (!tr || [...e.touches].some((x) => x.identifier === tr.id)) return;
    this.touch = null;
    if (!tr.moved || e.type === 'touchcancel') {
      this.coastTo(this.pos(), 0);
      const t = [...e.changedTouches].find((x) => x.identifier === tr.id);
      if (t && !tr.moved && e.type === 'touchend') this.tapAt(t.clientX, t.clientY);
      return;
    }
    const [t0, c0] = tr.samples[0];
    const [t1, c1] = tr.samples[tr.samples.length - 1];
    // speed in scroll direction (px/ms); zero if the finger rested before lifting
    const v = t1 > t0 && e.timeStamp - t1 < 60 ? -(c1 - c0) / (t1 - t0) : 0;
    this.coastTo(this.pos() + v * PROJECT_MS, v);
  }

  /** Glide to the step nearest `target`, starting at speed `v` (px/ms). */
  coastTo(target, v) {
    this.stopCoast();
    const sp = this.o.spacing;
    const end = clamp(Math.round(clamp(target, 0, this.maxPos()) / sp) * sp, 0, this.maxPos());
    const from = this.pos();
    const dist = end - from;
    const done = () => { this.coast = 0; this.setPos(end); this.read(); this.scroller.style.scrollSnapType = ''; };
    if (Math.abs(dist) < 0.5 || reducedMotion()) { done(); return; }
    // ease-out cubic starts at 3 × average speed: pick the duration that matches the flick
    const speed = Math.abs(v);
    const dur = clamp(speed > 0.05 ? (3 * Math.abs(dist)) / speed : 200, 160, 1100);
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      if (k >= 1) { done(); return; }
      this.setPos(from + dist * (1 - (1 - k) ** 3));
      this.read();
      this.coast = requestAnimationFrame(step);
    };
    this.coast = requestAnimationFrame(step);
  }

  stopCoast() {
    if (this.coast) cancelAnimationFrame(this.coast);
    this.coast = 0;
  }

  // Mouse drag-to-scrub for desktop browsers (touch uses native scrolling).
  onPointerDown(e) {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    this.animating = false;
    const start = this.vertical ? e.clientY : e.clientX;
    const startPos = this.pos();
    let moved = false;
    this.scroller.style.scrollSnapType = 'none';
    const move = (ev) => {
      const d = (this.vertical ? ev.clientY : ev.clientX) - start;
      if (Math.abs(d) > 3) moved = true;
      this.setPos(startPos - d);
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      this.scroller.style.scrollSnapType = '';
      this.dragged = moved;
      if (moved) this.emit(this.valueAt(Math.round(this.pos() / this.o.spacing)));
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  }

  onKey(e) {
    const { step, labelStep } = this.o;
    const map = {
      ArrowUp: this.vertical ? -step : step,
      ArrowDown: this.vertical ? step : -step,
      ArrowRight: step,
      ArrowLeft: -step,
      PageUp: labelStep,
      PageDown: -labelStep,
    };
    let v;
    if (e.key in map) v = this.value + map[e.key];
    else if (e.key === 'Home') v = this.o.min;
    else if (e.key === 'End') v = this.o.max;
    else return;
    e.preventDefault();
    this.emit(this.snap(v));
  }

  destroy() {
    this.ro.disconnect();
    clearTimeout(this.endTimer);
    this.stopCoast();
    this.offHaptics();
    this.setHaptics(false);
  }
}
