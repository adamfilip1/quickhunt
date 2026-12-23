// Small DOM helpers. The writers remember the last value, so calling them every frame costs a comparison, not a layout.
// Text always goes through textContent. There is no innerHTML anywhere in src/ui.

/**
 * Make an element: h('button.fg-b.is-main', { type: 'button', onclick: fn, '--v': 0.5 }, 'text', child, null)
 * Keys starting with "on" are listeners, "--x" are CSS variables, the rest are attributes (false/null = skip).
 */
export function h(spec, props, ...kids) {
  const [tag, ...cls] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k.startsWith('--')) el.style.setProperty(k, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, ...kids);
  return el;
}

/** Append children; strings become text nodes, null/false are skipped, arrays are flattened. */
export function add(el, ...kids) {
  for (const k of kids.flat(3)) if (k !== null && k !== undefined && k !== false) el.append(k.nodeType ? k : String(k));
  return el;
}

/** SVG element with attributes. */
export function s(tag, attrs, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  for (const k of kids.flat()) if (k) el.append(k);
  return el;
}

// ---- writers that only touch the DOM when the value changed
const memo = (el, key, v) => { const m = el._fg || (el._fg = {}); if (m[key] === v) return false; m[key] = v; return true; };
/** textContent */           export const text = (el, v) => { if (memo(el, 't', v)) el.textContent = v ?? ''; };
/** show or hide */          export const show = (el, on) => { on = !!on; if (memo(el, 'on', on)) el.toggleAttribute('hidden', !on); return on; };   // the attribute also works on SVG
/** toggle a class */        export const flag = (el, cls, on) => { on = !!on; if (memo(el, cls, on)) el.classList.toggle(cls, on); return on; };
/** CSS property or --var */ export const css = (el, prop, v) => { if (memo(el, prop, v)) el.style.setProperty(prop, v); };
/** attribute */             export const attr = (el, name, v) => { if (memo(el, '@' + name, v)) { if (v === null || v === false) el.removeAttribute(name); else el.setAttribute(name, v === true ? '' : v); } };
/** a 0..1 value in steps, so that a moving bar writes at most `steps` times */
export const level = (el, v, steps = 200) => css(el, '--v', Math.round(clamp(v || 0) * steps) / steps);

/** Restart a one-shot CSS animation by class name. */
export function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

/**
 * Keep the children of `parent` in step with `items`. Rows are reused by key.
 * make(item) -> element, update(element, item, index). Returns { added, removed } (keys).
 */
export function list(parent, items, keyOf, make, update) {
  const rows = parent._rows || (parent._rows = new Map()), seen = new Set(), diff = { added: [], removed: [] };
  let at = parent.firstChild;
  items.forEach((it, i) => {
    const k = String(keyOf(it, i)); seen.add(k);
    let el = rows.get(k); if (!el) { el = make(it, i); rows.set(k, el); diff.added.push(k); }
    if (el === at) at = at.nextSibling; else parent.insertBefore(el, at);
    update?.(el, it, i);
  });
  for (const [k, el] of rows) if (!seen.has(k)) { el.remove(); rows.delete(k); diff.removed.push(k); }
  return diff;
}

// ---- numbers and time
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const NUM = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
/** 1240 -> "1,240" */                export const num = v => NUM.format(Math.round(v || 0)).replace('-', '\u2212');
/** 150 -> "+150", -50 -> "−50" */    export const signed = v => (v > 0 ? '+' : '') + num(v);
/** 43.2 -> "0:43" (rounded up) */    export const mmss = t => { t = Math.max(0, Math.ceil(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
/** 0.38 -> "38 cm", 1.24 -> "1.2 m" */ export const metres = m => m < 0.995 ? `${Math.round(m * 100)} cm` : m < 9.95 ? `${m.toFixed(1)} m` : `${Math.round(m)} m`;

/** One shared animation loop that sleeps when nobody needs it. tick(fn) -> stop(). fn(nowMs) may return true to stop. */
const subs = new Set(); let raf = 0;
function loop(t) { raf = 0; for (const fn of subs) if (fn(t) === true) subs.delete(fn); if (subs.size) raf = requestAnimationFrame(loop); }
export function tick(fn) { subs.add(fn); if (!raf) raf = requestAnimationFrame(loop); return () => subs.delete(fn); }

/** Seconds that run down by themselves. Feed it once or every frame: it only corrects itself when it is off by more than 0.25 s. */
export class Countdown {
  constructor() { this.end = null; }
  set(sec) { if (sec === null || sec === undefined) { this.end = null; return; } const e = performance.now() + sec * 1000; if (this.end === null || Math.abs(e - this.end) > 250) this.end = e; }
  get left() { return this.end === null ? null : Math.max(0, (this.end - performance.now()) / 1000); }
}

/** A number that counts up to its target. step() returns true while it moves. */
export class Counter {
  constructor(el, format = num) { this.el = el; this.f = format; this.v = null; this.from = 0; this.to = 0; this.t0 = 0; this.ms = 1; }
  /** Set the target. The first value is shown at once. */
  set(v, ms) { v = Math.round(v || 0); if (this.v === null) { this.v = this.from = this.to = v; text(this.el, this.f(v)); return 0; } if (v === this.to) return 0; const d = v - this.to; this.from = this.v; this.to = v; this.t0 = performance.now(); this.ms = ms ?? clamp(280 + Math.abs(v - this.from) * 2, 300, 900); return d; }
  step(now = performance.now()) { if (this.v === this.to || this.v === null) return false; const k = clamp((now - this.t0) / this.ms), e = 1 - (1 - k) ** 3; this.v = k >= 1 ? this.to : Math.round(this.from + (this.to - this.from) * e); text(this.el, this.f(this.v)); return this.v !== this.to; }
}
