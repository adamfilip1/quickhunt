// Saved settings and the pause panel.
import { h, text, show, list } from './dom.js';
import { button, key, choice, toggle, slider, micMeter, chip } from './parts.js';
import { AUGMENT_BY_ID } from '../core/augments.js';
import { KEYS } from './copy.js';

const STORE = 'fairgame.settings';
/** Everything ui.values() returns, with its default. */
export const DEFAULTS = {
  name: '',           // last player name
  sens: 1,            // mouse sensitivity, multiplier 0.2 .. 3
  scopeSens: 1,       // the same through the scope
  invert: false,      // mouse up looks down
  master: 0.8, effects: 1, music: 0.5,   // volumes 0 .. 1
  mic: 0.5,           // microphone sensitivity 0 .. 1
  quality: 'auto',    // auto | low | medium | high | ultra
};

/** Load and save. set() keeps only known keys of the right type. */
export function createStore() {
  const v = { ...DEFAULTS };
  const ok = (k, x) => k in DEFAULTS && typeof x === typeof DEFAULTS[k] && (typeof x !== 'number' || Number.isFinite(x));
  try { for (const [k, x] of Object.entries(JSON.parse(localStorage.getItem(STORE)) || {})) if (ok(k, x)) v[k] = x; } catch { /* private mode or blocked: defaults */ }
  return { values: v, set(k, x) { if (!ok(k, x) || v[k] === x) return false; v[k] = x; try { localStorage.setItem(STORE, JSON.stringify(v)); } catch { /* not saved, still used */ } return true; } };
}

/** The sheet from the left. open({ match }) shows "Leave match" and the owned upgrades when a match is running. */
export function createSettings(ctx) {
  const v = ctx.values(), pct = x => `${Math.round(x * 100)}%`, mul = x => `${x.toFixed(2)}x`, set = (k, x) => ctx.set(k, x);
  const S = {
    sens: slider({ min: .2, max: 3, step: .05, format: mul, label: 'Mouse sensitivity' }, x => set('sens', x)), scopeSens: slider({ min: .2, max: 3, step: .05, format: mul, label: 'Sensitivity through the scope' }, x => set('scopeSens', x)),
    master: slider({ min: 0, max: 1, step: .05, format: pct, label: 'Everything' }, x => set('master', x)), effects: slider({ min: 0, max: 1, step: .05, format: pct, label: 'Shots and animals' }, x => set('effects', x)), music: slider({ min: 0, max: 1, step: .05, format: pct, label: 'Music' }, x => set('music', x)),
    mic: slider({ min: 0, max: 1, step: .05, format: pct, label: 'Microphone sensitivity' }, x => set('mic', x)),
  };
  const invert = toggle(x => { set('invert', x); invert.set(x); }, 'Invert up and down'), full = toggle(async x => { try { x ? await document.documentElement.requestFullscreen() : await document.exitFullscreen(); } catch { ctx.toast('Full screen is blocked here'); } }, 'Full screen');
  const quality = choice([['auto', 'auto'], ['low', 'low'], ['medium', 'mid'], ['high', 'high'], ['ultra', 'ultra']], x => { set('quality', x); quality.set(x); }, 'Picture quality'), meter = micMeter();
  const row = (label, ...ctl) => h('div.fg-opt', null, h('span', null, label), ctl), line = (label, k) => row(label, S[k].el, S[k].out);
  const done = button('Resume', () => ctx.closeSettings(), { main: true, sfx: 'back', key: 'Esc' }), leave = button('Leave match', () => { ctx.closeSettings(); ctx.emit('leave', { from: 'match' }); }, { sfx: 'back' }), title = h('h2'), own = h('ul.fg-own'), ownBox = h('div', null, h('h3', null, 'Your upgrades'), own);
  const sheet = h('div.fg-set', { role: 'dialog', 'aria-label': 'Settings' }, h('div.fg-set__head', null, title, done), ownBox,
    h('div', null, h('h3', null, 'Mouse'), line('Sensitivity', 'sens'), line('Through the scope', 'scopeSens'), row('Invert up and down', invert.el)),
    h('div', null, h('h3', null, 'Sound'), line('Everything', 'master'), line('Shots and animals', 'effects'), line('Music', 'music')),
    h('div', null, h('h3', null, 'Microphone'), line('Sensitivity', 'mic'), row('Right now', meter.el)),
    h('div', null, h('h3', null, 'Picture'), row('Quality', quality.el), document.fullscreenEnabled && row('Full screen', full.el)),
    h('div', null, h('h3', null, 'Keys'), h('div.fg-keys', null, Object.entries(KEYS).map(([who, keys]) => h('div', null, h('h4', null, who), h('dl', null, keys.map(([k, what]) => [h('dt', null, k.split(' ').map(x => key(x))), h('dd', null, what)])))))), leave);
  const el = h('div.fg-layer', null, h('div.fg-set__veil', { onclick: () => ctx.closeSettings() }), sheet);
  show(el, false); document.addEventListener('fullscreenchange', () => full.set(!!document.fullscreenElement));
  return { el, meter, open({ match, augments }) {
    for (const k in S) S[k].set(v[k]); invert.set(v.invert); quality.set(v.quality); full.set(!!document.fullscreenElement);
    text(title, match ? 'Paused' : 'Settings'); text(done.label, match ? 'Resume' : 'Done'); show(leave, match);
    const ids = (augments || []).map(a => a.id || a); show(ownBox, match && ids.length); list(own, ids, id => id, id => h('li', null, chip(id), h('b', null, AUGMENT_BY_ID[id]?.name || id), h('span', null, AUGMENT_BY_ID[id]?.desc || '')));
    show(el, true); sheet.scrollTop = 0; done.focus({ preventScroll: true });
  }, close() { show(el, false); } };
}
