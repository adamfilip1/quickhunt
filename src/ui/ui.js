// The interface: DOM and CSS over the canvas. Entry point of src/ui, contract in SPEC.md 4.9, data shapes in README.md.
import { h, add, flag } from './dom.js';
import { installStyles } from './styles.js';
import { keyText, volumeKnob, fullButton } from './parts.js';
import { createHud } from './hud.js';
import { createStore, createSettings } from './settings.js';
import { loading, title, lobby } from './menus.js';
import { pickAnimal, pickAugment, pickKit, waiting, blindfold, dispute, benched, result, podium } from './rounds.js';

const SCREENS = { loading, title, lobby, pickKit, pickAnimal, pickAugment, waiting, blindfold, dispute, benched, result, podium };
const NEEDS_MOUSE = new Set(['title', 'lobby', 'pickKit', 'pickAnimal', 'pickAugment', 'result', 'podium']);
const NO_MATCH = new Set(['', 'loading', 'title', 'lobby']);

/**
 * @param {HTMLElement} root an empty element on top of the canvas
 * @param {{ on(event: string, payload: object): void }} opts every button press and setting ends up here, synchronously inside the click
 */
export function createUI(root, { on = () => {} } = {}) {
  installStyles(root.ownerDocument); root.classList.add('fg');
  const store = createStore(), meters = new Set();
  const ctx = {
    emit: (e, p = {}) => on(e, p), sfx: name => on('sfx', { name }), values: () => store.values, meters, toast,
    set(k, v) { if (store.set(k, v)) { if (k === 'master' || k === 'muted') setTimeout(() => knob.paint()); on('settings', { key: k, value: v, values: { ...store.values } }); } },
    openSettings: () => settings(true), closeSettings: () => settings(false),
  };
  const hud = createHud(ctx), panel = createSettings(ctx), stage = h('div.fg-layer'), cap = h('div.fg-layer', { role: 'status' }), toasts = h('div.fg-toasts', { role: 'status' });
  const full = fullButton(), knob = volumeKnob(ctx), knocked = h('div.fg-knock', { hidden: true }); if (window.claude) root.classList.add('is-hosted');   // the platform has its own buttons in that corner
  knob.el.append(full.el); add(root, hud.el, knocked, stage, cap, toasts, knob.el, panel.el); meters.add(hud.meter); meters.add(panel.meter);
  let cur = null, capSig = '', lastHud = null, settingsOpen = false, back = null;

  // ---- sounds for everything clickable, one listener each
  let over = null;
  root.addEventListener('pointerover', e => { const b = e.target.closest?.('button'); if (b && b !== over && !b.disabled) ctx.sfx('hover'); over = b; });
  root.addEventListener('click', e => { const b = e.target.closest?.('button'), n = b?.dataset.sfx; if (b && n !== 'none') ctx.sfx(n || 'click'); }, true);
  // ---- keys typed into a field never reach the game; the rest goes to the screen that is open
  for (const t of ['keydown', 'keyup', 'keypress']) root.addEventListener(t, e => { if (e.target.matches?.('input[type=text]')) e.stopPropagation(); });
  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target?.matches?.('input[type=text]')) return;
    if (e.key === 'm' || e.key === 'M') { knob.mute(); e.preventDefault(); return; } if (['-', '_'].includes(e.key) || e.code === 'NumpadSubtract' || e.code === 'Minus') { knob.nudge(-.1); return; } if (['+', '='].includes(e.key) || e.code === 'NumpadAdd' || e.code === 'Equal') { knob.nudge(.1); return; }
    if (settingsOpen) { if (e.key === 'Escape') { e.preventDefault(); settings(false); } return; }
    if (cur?.view.keydown?.(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  /** Show a screen, or update the one that is open: data is merged into what it already has. screen(null) removes it. */
  function screen(name, data = {}) {
    if (name === 'gulag') { screen(null); hudUpdate({ role: 'gulag', ...data }); return; }
    if (name && cur?.name === name) { Object.assign(cur.data, data); cur.view.update(cur.data); return; }
    if (cur) { const old = cur.view; cur = null; old.destroy?.(); old.el.inert = true; old.el.classList.add('is-out'); setTimeout(() => old.el.remove(), 120); }
    full.wide = NEEDS_MOUSE.has(name) && name !== 'result'; if (!name) return;
    if (!SCREENS[name]) { console.warn(`ui.screen: no screen called "${name}"`); return; }
    cur = { name, data: { ...data }, view: SCREENS[name](ctx) }; cur.view.update(cur.data); stage.append(cur.view.el);
  }

  function hudUpdate(d) { lastHud = d || null; flag(toasts, 'is-high', d?.role === 'prey' && d.hide == null); hud.update(d); }

  /** Short message in the middle, for 2.6 seconds. */
  function toast(msg, seconds = 2.6) {
    const t = h('div.fg-toast', null, msg); toasts.append(t); while (toasts.children.length > 3) toasts.firstChild.remove(); on('sfx', { name: 'toast' });
    setTimeout(() => { t.classList.add('is-out'); setTimeout(() => t.remove(), 160); }, seconds * 1000);
  }

  /** Somebody took me out for a moment. { title, sub, seconds, tone: 'rock' | 'roar' } */
  let knockT = 0;
  function knock(d) {
    clearTimeout(knockT); knocked.replaceChildren(); knocked.hidden = !d; if (!d) return; knocked.className = `fg-knock is-${d.tone || 'rock'}`; knocked.style.setProperty('--s', `${d.seconds}s`);
    if (d.tone !== 'roar') { let q = ''; const cx = 46 + Math.random() * 8, cy = 42 + Math.random() * 8; for (let i = 0; i < 15; i++) { let a = i / 15 * 6.283 + Math.random() * .3, x = cx, y = cy; q += `M${x.toFixed(1)} ${y.toFixed(1)}`; for (let k = 0; k < 4; k++) { const l = 4 + Math.random() * 16; a += (Math.random() - .5) * .7; x += Math.cos(a) * l; y += Math.sin(a) * l; q += `L${x.toFixed(1)} ${y.toFixed(1)}`; } } for (const r of [5, 11, 20]) { for (let i = 0; i <= 15; i++) { const a = i / 15 * 6.283, l = r * (.8 + Math.random() * .4); q += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * l).toFixed(1)} ${(cy + Math.sin(a) * l).toFixed(1)}`; } } const g = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); g.setAttribute('viewBox', '0 0 100 100'); g.setAttribute('preserveAspectRatio', 'none'); g.innerHTML = `<path d="${q}"/>`; knocked.append(g); }
    add(knocked, h('div', null, h('b', null, d.title), h('p', null, d.sub || ''), h('i'))); knockT = setTimeout(() => knock(null), d.seconds * 1000);
  }

  /** Bullet cam caption. "Missed by 38 cm" is split so that the measurement gets the size it deserves. */
  function caption(d) {
    const sig = d ? [d.title, d.value, d.sub, d.tone, d.skip].join('|') : ''; if (sig === capSig) return; capSig = sig; flag(root, 'is-cine', !!d); cap.replaceChildren(); if (!d) return;
    let lead = String(d.title || ''), big = d.value ? String(d.value) : ''; if (!big) { const m = /^(.*?\S)\s+([\d.,]+)\s*(mm|cm|m|km)$/i.exec(lead); if (m) { lead = m[1]; big = `${m[2]} ${m[3].toLowerCase()}`; } }
    const [n, ...unit] = big.split(' '), box = h(`div.fg-cap.is-${d.tone || 'miss'}${big ? '' : '.is-long'}`, null, h('div.fg-cap__lead', null, lead), big && h('div.fg-cap__big', null, n, unit.length ? h('i', null, unit.join(' ')) : ''), d.sub && h('div.fg-cap__sub', null, d.sub));
    if (d.skip !== false) { const k = h('div.fg-cap__skip'); keyText(k, typeof d.skip === 'string' ? d.skip : '[LMB] skip'); add(box, k); } cap.append(box);
  }

  /** Open or close the pause panel. Closing it emits 'resume'. */
  function settings(open) {
    open = open !== false; if (open === settingsOpen) return; settingsOpen = open;
    if (open) { back = document.activeElement; panel.open({ match: !!lastHud || !NO_MATCH.has(cur?.name || ''), augments: lastHud?.augments }); }
    else { panel.close(); back?.focus?.({ preventScroll: true }); on('resume', {}); }
  }

  return {
    screen, hud: hudUpdate, feed: hud.feed, toast, caption, settings, knock,
    /** Live microphone level for every meter on the screen: createMic({ onLevel: ui.mic }) */
    mic(level, threshold) { for (const m of meters) if (!m.el.hidden && m.el.isConnected) m.set(level, threshold); },
    /** Copy of the saved settings. */
    values: () => ({ ...store.values }),
    /** Change a saved setting from outside (also emits 'settings'). */
    set: ctx.set,
    /** Name of the open screen or ''. */
    get current() { return cur?.name || ''; },
    /** true while the mouse belongs to the interface: leave pointer lock */
    get needsMouse() { return settingsOpen || NEEDS_MOUSE.has(cur?.name); },
    get settingsOpen() { return settingsOpen; },
  };
}
