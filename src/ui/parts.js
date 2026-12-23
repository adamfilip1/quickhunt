// Building blocks shared by the screens and the HUD.
import { h, add, text, flag, css, attr, clamp, level } from './dom.js';
import { icon } from './icons.js';
import { plate } from './art.js';
import { SPECIES_BY_ID } from '../animals/species.js';
import { AUGMENT_BY_ID } from '../core/augments.js';
import { TIER } from './copy.js';

const MOUSE = { LMB: ['mouseL', 'Left mouse button'], RMB: ['mouseR', 'Right mouse button'] };

/** A key cap. 'LMB' and 'RMB' become a drawn mouse. */
export function key(name, cls = '') {
  const m = MOUSE[name];
  return m ? h(`kbd.fg-k.is-bare${cls && '.' + cls}`, { 'aria-label': m[1] }, icon(m[0])) : h(`kbd.fg-k${cls && '.' + cls}`, null, name);
}

/** Text with key caps: "[Shift] hold your breath". Rebuilds only when the string changed. */
export function keyText(el, str) {
  if (el._keys === str) return; el._keys = str; el.replaceChildren();
  for (const part of String(str || '').split(/(\[[^\]]{1,12}\])/)) if (part) add(el, part[0] === '[' && part.at(-1) === ']' ? key(part.slice(1, -1)) : h('span', null, part.trim()));
}

/** A button. opts: main, plain, icon, key, disabled, sfx (sound name or 'none'), title */
export function button(label, onclick, opts = {}) {
  const b = h(`button.fg-b${opts.main ? '.is-main' : ''}${opts.plain ? '.is-plain' : ''}`, { type: opts.type || 'button', onclick, 'data-sfx': opts.sfx, title: opts.title });
  b.label = h('span', null, label); add(b, opts.icon && icon(opts.icon), b.label, opts.key && key(opts.key)); b.disabled = !!opts.disabled; return b;
}

/** A notched ruler. level(el, 0..1) moves it. */
export const ruler = (n, v = 0, cls = '') => h(`span.fg-n${cls && '.' + cls}`, { '--n': n, '--v': v }, h('i'));

/** One of several values. set(value, locked) */
export function choice(options, onpick, label) {
  const bs = options.map(([v, t]) => h('button', { type: 'button', role: 'radio', 'data-sfx': 'toggle', onclick: () => { if (attrOf(bs[options.findIndex(o => o[0] === v)]) !== 'true') onpick(v); } }, t));
  const el = h('span.fg-seg', { role: 'radiogroup', 'aria-label': label }, bs);
  el.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return; e.preventDefault(); const i = bs.indexOf(document.activeElement), t = bs[(i + d + bs.length) % bs.length]; t.focus(); t.click(); });
  return { el, set(value, locked = false) { options.forEach(([v], i) => { attr(bs[i], 'aria-checked', String(v === value)); if (bs[i].disabled !== locked) bs[i].disabled = locked; }); } };
}
const attrOf = b => b.getAttribute('aria-checked');

/** On or off. set(value, locked) */
export function toggle(onflip, label) {
  const word = h('em'), el = h('button.fg-sw', { type: 'button', role: 'switch', 'aria-label': label, 'data-sfx': 'toggle', onclick: () => onflip(el.getAttribute('aria-checked') !== 'true') }, h('i'), word);
  return { el, set(v, locked = false) { attr(el, 'aria-checked', String(!!v)); text(word, v ? 'On' : 'Off'); if (el.disabled !== locked) el.disabled = locked; } };
}

/** A number with - and +. set(value, locked) */
export function stepper(values, onpick, label) {
  let v = values[0]; const out = h('b'), go = d => { const i = values.indexOf(v), n = values[clamp((i < 0 ? 0 : i) + d, 0, values.length - 1)]; if (n !== v) onpick(n); }, mk = (t, d, l) => h('button', { type: 'button', 'aria-label': l, 'data-sfx': 'toggle', onclick: () => go(d) }, t), less = mk('\u2212', -1, `${label}: fewer`), more = mk('+', 1, `${label}: more`), el = h('span.fg-step', { role: 'group', 'aria-label': label }, less, out, more);
  return { el, set(x, locked = false) { v = x; text(out, x); const i = values.indexOf(x); less.disabled = locked || i <= 0; more.disabled = locked || i >= values.length - 1; flag(el, 'is-locked', locked); } };
}

/** The loudspeaker in the corner: always there, one click for the slider, M for silence. */
export function volumeKnob(ctx) {
  const v = ctx.values(), face = h('span'), btn = h('button.fg-vol__b', { type: 'button', 'aria-label': 'Sound', title: 'Sound. M is mute, + and - change the volume', onclick: () => { pop = !pop; paint(); } }, face, key('M')), sl = slider({ min: 0, max: 1, step: .05, format: x => `${Math.round(x * 100)}%`, label: 'Game volume' }, x => { ctx.set('master', x); ctx.set('muted', x === 0); paint(); hold(); }), off = h('button.fg-vol__m', { type: 'button', onclick: () => api.mute() }), box = h('div.fg-vol__box', null, h('span', null, 'Game volume'), sl.el, sl.out, off), el = h('div.fg-vol', null, btn, box); let pop = false, t = 0, last = '';
  const hold = (ms = 2600) => { clearTimeout(t); t = setTimeout(() => { pop = false; paint(); }, ms); }, paint = () => { const quiet = v.muted || v.master === 0, k = quiet ? 'silent' : 'sound'; if (k !== last) { last = k; face.replaceChildren(icon(k)); } sl.set(v.master); text(off, v.muted ? 'Unmute' : 'Mute'); flag(el, 'is-open', pop); flag(el, 'is-quiet', quiet); attr(btn, 'aria-expanded', String(pop)); };
  box.addEventListener('pointerenter', () => clearTimeout(t)); box.addEventListener('pointerleave', () => hold(1200)); btn.addEventListener('click', () => { if (pop) hold(5000); }); paint();
  const api = { el, paint, mute() { ctx.set('muted', !v.muted); if (!v.muted && v.master === 0) ctx.set('master', .5); pop = true; paint(); hold(1500); }, nudge(d) { ctx.set('master', clamp(Math.round((v.master + d) * 20) / 20, 0, 1)); ctx.set('muted', false); pop = true; paint(); hold(1500); } }; return api;
}

/** Full screen, next to the loudspeaker. While there is a mouse to click with, it says so in words: the forest looks best without the browser around it. */
export function fullButton() {
  const doc = document, page = doc.documentElement, can = !!(page.requestFullscreen || page.webkitRequestFullscreen) && (doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled ?? true), face = h('span'), word = h('b.fg-full__w'), btn = h('button.fg-vol__b.fg-full', { type: 'button', 'aria-label': 'Full screen', title: 'Full screen', hidden: !can, onclick: () => toggle() }, face, word); let wide = false, last = null;
  const on = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement), big = () => on() || (innerWidth >= screen.width - 2 && innerHeight >= screen.height - 2); /* F11 counts too */
  const paint = () => { const f = on(), b = big(), sig = f + '|' + b + '|' + wide; if (sig === last) return; last = sig; face.replaceChildren(icon(f ? 'unfull' : 'full')); text(word, wide && !b ? 'Looks best in full screen' : ''); word.hidden = !(wide && !b); btn.hidden = !can || (b && !f); };
  async function toggle() { try { if (on()) { await (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc); return; } await (page.requestFullscreen ? page.requestFullscreen({ navigationUI: 'hide' }) : page.webkitRequestFullscreen()); await navigator.keyboard?.lock?.(['Escape']); /* Chrome: Escape opens the pause panel instead of leaving full screen; hold it to leave */ } catch { /* not allowed here */ } }
  for (const e of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(e, () => { if (!on()) navigator.keyboard?.unlock?.(); paint(); }); addEventListener('resize', paint); paint(); return { el: btn, set wide(v) { wide = v; paint(); }, paint };
}

/** A slider with its value next to it. set(value) */
export function slider({ min, max, step, format = v => v, label }, oninput) {
  const out = h('output'), el = h('input.fg-range', { type: 'range', min, max, step, 'aria-label': label });
  const paint = v => { css(el, '--v', ((v - min) / (max - min)).toFixed(3)); text(out, format(v)); };
  el.addEventListener('input', () => { paint(+el.value); oninput(+el.value); });
  return { el, out, set(v) { el.value = v; paint(+v); } };
}

/** Microphone ruler with the line above which you are heard. set(level, threshold) */
export function micMeter() {
  const n = ruler(32), el = h('div.fg-mic', { role: 'img', 'aria-label': 'Microphone level' }, n);
  return { el, set(v, line) { level(n, v, 32); css(el, '--line', clamp(line ?? .5).toFixed(2)); return flag(el, 'is-loud', v > line); } };
}

// ---- animal pictures
const CARDS = new URL('../../assets/animals/cards/', import.meta.url).href, known = new Map();     // id -> true | false once tried
/** The photo of a species, or its size plate as long as there is none. */
export function picture(id, { note = false } = {}) {
  const sp = SPECIES_BY_ID[id], el = h('span.fg-pic', { role: 'img', 'aria-label': sp ? sp.name : id }); if (!sp) return el;
  const back = [plate(sp), note && h('small', null, 'No photo on file')];
  if (known.get(id) !== true) add(el, back);
  if (known.get(id) !== false) { const im = new Image(); im.alt = ''; im.decoding = 'async'; im.onload = () => { known.set(id, true); el.replaceChildren(im.cloneNode(), im); }; im.onerror = () => { known.set(id, false); if (!el.firstChild) add(el, back); }; im.src = CARDS + id + '.webp'; }
  return el;
}

/** Small tag with an augment's drawing on its metal. */
export function chip(id, cls = '') {
  const a = AUGMENT_BY_ID[id] || { tier: 1, icon: '', name: id };
  return h(`span.fg-chip.is-${TIER[a.tier][0]}${cls && '.' + cls}`, { title: a.name }, icon(a.icon), h('u'), h('span', { hidden: true }));
}

/** Row of rounds: how many hits are left. set(left, total) */
export function pips() {
  const el = h('span.fg-pips', { role: 'img' }); let n = 0, last = null;
  return { el, set(left, total) {
    left = Math.max(0, Math.round(left)); total = Math.max(left, Math.round(total || 0));
    if (total !== n) { n = total; el.replaceChildren(...Array.from({ length: n }, () => { const p = icon('pip'); p.setAttribute('viewBox', '6.6 0 10.8 24'); return p; })); flag(el, 'is-many', n > 9); last = null; }
    if (left === last) return; [...el.children].forEach((p, i) => { p.classList.toggle('is-gone', i >= left); p.classList.toggle('is-lost', last !== null && i >= left && i < last); });
    last = left; el.setAttribute('aria-label', `${left} of ${n}`);
  } };
}

