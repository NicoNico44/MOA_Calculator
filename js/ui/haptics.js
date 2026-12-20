// Haptic ticks for rulers, the wind clock, keys, chips and switches.
//
// iPhone Safari has no Vibration API. What it does have is the native
// <input type="checkbox" switch>, which plays the system haptic when it flips,
// but only while a real finger is on it. So:
//  • taps: a transparent <label> inside the control passes the finger's own
//    tap to a hidden switch (a trusted click), which flips and ticks;
//  • drags: a near-invisible, oversized switch covers the drag surface. While
//    the finger is down, sliding the switch sideways puts the finger on its
//    other half, so the switch flips under the finger and ticks.
// Technique from ios-haptics by tijnjh (MIT): https://github.com/tijnjh/ios-haptics
// Apple could change this behaviour in any iOS update; it is an enhancement only.
// Android browsers get short navigator.vibrate() pulses instead. Anything
// unsupported is a silent no-op, and Settings › Haptics turns it all off.

const FIRST_MS = 225; // iOS needs the finger down this long before a drag flip registers
const GAP_MS = 35;    // fastest tick rate; faster requests merge into one

const isIOS = typeof navigator !== 'undefined'
  && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
// ?haptics=force runs the iPhone code path in any browser (for testing layout and gestures)
const FORCE = typeof location !== 'undefined' && /[?&]haptics=force\b/.test(location.search);

function switchSupported() {
  if (typeof document === 'undefined') return false;
  const i = document.createElement('input');
  i.type = 'checkbox';
  i.setAttribute('switch', '');
  return 'switch' in i && i.switch === true;
}

const IOS_SWITCH = FORCE || (isIOS && switchSupported());
const CAN_VIBRATE = !isIOS && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
  && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

let enabled = true;
const listeners = new Set();

/** True when this device can give haptic feedback at all. */
export function hapticsAvailable() {
  return IOS_SWITCH || CAN_VIBRATE;
}

/** Rulers switch to their own touch scrolling when this is true (iPhone, haptics on). */
export function dragHapticsActive() {
  return enabled && IOS_SWITCH;
}

export function onHapticsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setHapticsEnabled(on) {
  on = !!on;
  if (on === enabled) return;
  enabled = on;
  if (IOS_SWITCH && typeof document !== 'undefined') {
    document.querySelectorAll('.hap-tap__sw').forEach((i) => { i.disabled = !on; });
    document.querySelectorAll('.switch__input').forEach((i) => i.toggleAttribute('switch', on));
  }
  for (const fn of [...listeners]) {
    try { fn(on); } catch (e) { console.error(e); }
  }
}

let lastPulse = 0;
/** Android: a short vibration. No-op on iPhone, desktop, or with haptics off. */
export function pulse(ms = 6) {
  if (!enabled || !CAN_VIBRATE) return;
  const now = performance.now();
  if (now - lastPulse < GAP_MS) return;
  lastPulse = now;
  try { navigator.vibrate(ms); } catch { /* not allowed yet */ }
}

function makeSwitch(cls) {
  const i = document.createElement('input');
  i.type = 'checkbox';
  i.setAttribute('switch', '');
  i.className = cls;
  i.tabIndex = -1;
  // keep the hidden switch's own events away from the control it sits in
  for (const t of ['click', 'input', 'change']) i.addEventListener(t, (e) => e.stopPropagation());
  return i;
}

/**
 * Tick when the user taps `el` (a button). Returns `el`.
 * Only for plain buttons: the overlay label takes the tap, so links and
 * controls with inputs inside would lose their own default action.
 */
export function tapHaptic(el) {
  if (!el || el.dataset.hap) return el;
  el.dataset.hap = 'tap';
  if (IOS_SWITCH) {
    const label = document.createElement('label');
    label.className = 'hap-tap';
    label.setAttribute('aria-hidden', 'true');
    const sw = makeSwitch('hap-tap__sw');
    sw.disabled = !enabled;
    label.append(sw);
    el.append(label);
  } else if (CAN_VIBRATE) {
    el.addEventListener('click', () => pulse(10));
  }
  return el;
}

/** Give a native-checkbox switch (Settings toggles) the iPhone haptic. */
export function switchHaptic(input) {
  if (IOS_SWITCH && enabled) input.setAttribute('switch', '');
  else if (CAN_VIBRATE) input.addEventListener('change', () => pulse(10));
  return input;
}

/**
 * Drag surface with ticks. Returns null when the device has no switch haptics.
 * The overlay blocks native scrolling on `host`: touch events still bubble to
 * `host`, so the host handles the gesture itself. Call tick() from its
 * touchmove/pointermove handler whenever the value crosses a step.
 * @returns {{ tick: () => void, owns: (t: EventTarget) => boolean, destroy: () => void } | null}
 */
export function dragHaptic(host) {
  if (!IOS_SWITCH) return null;
  const box = document.createElement('div');
  box.className = 'hap-drag';
  box.setAttribute('aria-hidden', 'true');
  const sw = makeSwitch('hap-drag__sw');
  box.append(sw);
  host.append(box);

  const life = new AbortController();
  let side = false;  // which half of the switch is under the finger
  let touch = null;  // { t0, last, flipped, timer, off }
  let raf = 0;

  const place = (on) => { side = on; sw.style.left = on ? '-286%' : '-14%'; };
  place(sw.checked);

  function stop() {
    if (!touch) return;
    clearTimeout(touch.timer);
    touch.off.abort();
    touch = null;
  }
  function flip() {
    if (!touch) return;
    touch.timer = 0;
    place(!side);
    sw.getBoundingClientRect(); // apply the move before Safari handles the next touch event
    touch.flipped = true;
    touch.last = performance.now();
  }
  function onStart(e) {
    if ((!e.isTrusted && !FORCE) || e.touches.length !== 1) return;
    stop();
    cancelAnimationFrame(raf);
    sw.removeAttribute('switch');
    sw.setAttribute('switch', '');
    place(sw.checked);
    touch = { t0: performance.now(), last: 0, flipped: false, timer: 0, off: new AbortController() };
    const o = { signal: touch.off.signal, capture: true, passive: true };
    document.addEventListener('touchstart', stop, o); // a second finger ends the ticks
    document.addEventListener('visibilitychange', stop, o);
    addEventListener('blur', stop, o);
  }
  function onEnd(e) {
    // no tick happened: keep the switch from toggling (and ticking) as if tapped
    if (!touch || !touch.flipped || e.type === 'touchcancel' || e.touches.length) {
      if (e.cancelable) e.preventDefault();
      sw.removeAttribute('switch');
    }
    stop();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { sw.setAttribute('switch', ''); place(sw.checked); });
  }
  sw.addEventListener('touchstart', onStart, { passive: true, signal: life.signal });
  sw.addEventListener('touchend', onEnd, { passive: false, signal: life.signal });
  sw.addEventListener('touchcancel', onEnd, { passive: false, signal: life.signal });

  return {
    tick() {
      if (!touch || touch.timer || !enabled) return;
      const now = performance.now();
      const wait = Math.max(touch.t0 + FIRST_MS - now, touch.last + GAP_MS - now);
      if (wait > 0) touch.timer = setTimeout(flip, wait); else flip();
    },
    owns: (t) => t === sw || box.contains(t),
    destroy() {
      stop();
      life.abort();
      cancelAnimationFrame(raf);
      box.remove();
    },
  };
}
