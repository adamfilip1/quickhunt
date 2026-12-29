// Everything you see while the game runs. update() is called every frame: all writers in dom.js compare before they touch the DOM.
// Angles: 0 = where the camera looks (up on the screen), positive = to the right. Data shapes: README.md
import { h, s, add, text, show, flag, css, attr, level, list, replay, num, signed, mmss, clamp, Counter } from './dom.js';
import { icon } from './icons.js';
import { key, keyText, ruler, micMeter, pips, chip } from './parts.js';
import { createRadar } from './radar.js';
import { SPECIES_BY_ID } from '../animals/species.js';
import { TIER } from './copy.js';

const DEG = 180 / Math.PI, SOUND_LIFE = 1.6;                                  // s a noise stays on the screen
const FEED_ICON = { hit: 'target', head: 'crosshair', miss: 'bounce', down: 'paw', wrong: 'crow', dispute: 'fist', gulag: 'gulag', voice: 'mic', player: 'hunter' };
const STATE_WORD = { gulag: 'gulag', benched: 'benched', animal: 'animal', gone: 'left', hunting: '' };
const nth = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');

export function createHud(ctx) {
  // ---- top left: clock, one line, feed
  const clock = h('div.fg-clock', { role: 'timer' }), info = h('p.fg-tl__info'), feed = h('ul.fg-feed', { 'aria-live': 'polite' }), lateT = h('span'), lateB = h('div.fg-late', null, h('div.fg-late__bar', null, h('i'), h('u', null, icon('flame')), h('u', null, icon('burst'))), lateT), doneT = h('span', null, 'They did this to you'), done = h('div.fg-chips'), curses = h('div.fg-curses', null, doneT, done), tl = h('div.fg-tl', null, clock, lateB, info, curses, feed);
  // ---- top middle, animal only
  const eyes = h('ul'), seenT = h('span'), seen = h('div.fg-seen', null, seenT, eyes), hideN = h('b'), hide = h('div.fg-hide', null, h('span', null, 'Hide'), hideN, h('p', null, 'They are blindfolded. For now.')), tc = h('div.fg-tc', null, hide, seen);
  // ---- animal only: the little map, and a sign over every nest
  const radar = createRadar(), signs = h('div.fg-signs');
  const shhT = h('span'), shh = h('div.fg-shh', null, h('b', null, 'SHHH'), shhT);
  // ---- right: the others
  const players = h('ul.fg-players');
  // ---- bottom left
  const ptsN = h('span'), pts = h('div.fg-points', null, ptsN), ptsT = h('small'), sniperL = h('div', null, pts, ptsT), counter = new Counter(ptsN);
  const meter = micMeter(), micI = h('span', null, icon('mic')), micT = h('span'), voice = h('div.fg-voice', null, micI, meter.el, micT), aliveN = h('b', { style: 'font:inherit' }), alive = h('div.fg-alive', null, aliveN, h('span', null, 'seconds alive')), earnN = h('span', { style: 'font:inherit' }), earn = h('div.fg-alive__pts', null, earnN, h('span', null, ' points this round')), preyL = h('div', null, shh, voice, alive, earn), bl = h('div.fg-bl', null, sniperL, preyL);
  // ---- bottom middle
  const hint = h('div.fg-hint', { role: 'status' }), zoom = h('div.fg-zoom'), breathN = ruler(30, 1), breathT = h('span'), breath = h('div.fg-breath', null, h('div', null, breathT, h('span', null, 'Shift')), breathN), optic = h('div.fg-optic', null, zoom, breath);
  const hp = pips(), hpBar = h('div.fg-hpbar', null, ruler(30, 1), h('span')), stamN = ruler(36, 1), stamT = h('span'), stam = h('div.fg-breath', null, h('div', null, stamT, h('span', null, 'Shift')), stamN), stanceI = h('span'), stanceT = h('span'), stance = h('div.fg-stance', null, stanceI, stanceT), body = h('div.fg-body', null, stance, hp.el, hpBar, stam), bc = h('div.fg-bc', null, hint, optic, body);
  // ---- bottom right: the one key that matters, owned upgrades
  const actK = h('kbd.fg-k'), actN = h('b'), actT = h('span'), actR = ruler(28), act = h('div.fg-act', null, actN, actK, actT, actR), chips = h('div.fg-chips'), gear = h('div.fg-gear'), br = h('div.fg-br', null, chips, gear, act);
  // ---- around the middle
  const arcs = s('svg', { viewBox: '-50 -50 100 100', class: 'fg-arcs', 'aria-hidden': 'true' }), ringV = s('circle', { r: 21, cx: 0, cy: 0, pathLength: 100, transform: 'rotate(-90)' }), ring = s('svg', { viewBox: '-24 -24 48 48', class: 'fg-ring', 'aria-hidden': 'true' }, s('circle', { r: 21, cx: 0, cy: 0, class: 'is-back' }), ringV), dot = h('i.fg-dot'), shells = h('div.fg-shells', { hidden: true, 'aria-hidden': 'true' }, h('i'), h('i')), mid = h('div.fg-mid', null, arcs, ring, dot, shells);
  const edgeT = h('span'), edge = h('div.fg-edge', null, icon('pointer'), edgeT), ask = h('div.fg-ask', null, icon('mouse'), h('span'));
  // ---- gulag
  const fighter = () => { const n = h('b'), a = pips(), r = ruler(25, 1); return { n, a, r, el: h('div.fg-duel__who', null, a.el, n, r) }; }, L = fighter(), R = fighter(), dClock = h('div.fg-clock'), duel = h('div.fg-duel', null, L.el, dClock, R.el), cntN = h('b'), cntT = h('p'), count = h('div.fg-count', null, cntN, cntT), cross = s('svg', { viewBox: '-20 -20 40 40', class: 'fg-cross', 'aria-hidden': 'true' }, s('path', { d: 'M0-15v8M0 15V7M-15 0h8M15 0H7M-1.3 0h2.6' })), crossBox = h('div.fg-mid', null, cross);
  const el = h('div.fg-hud', null, h('div.fg-scrim'), signs, mid, tl, tc, radar.el, players, bl, bc, br, edge, duel, crossBox, count, ask);
  show(shh, false); show(el, false);

  let last = null, shhTill = 0, lastSec = null, lastPts = null, lastCount = '';

  // ---- arcs: a pool of <g>, never thrown away
  const pool = { snd: [], aim: [] };
  function arc(kind, i, angle, spread, opacity, w, grow) {
    let g = pool[kind][i];
    if (!g) { g = pool[kind][i] = s('g', { class: kind === 'aim' ? 'is-aim' : '' }); g.rings = (kind === 'aim' ? [42] : [35, 38, 41]).map(r => { const c = s('circle', { r, cx: 0, cy: 0, pathLength: 360 }); g.append(c); return c; }); if (kind === 'aim') { g.tip = s('path', { d: 'M-1.9-39.6h3.8L0-36.4z' }); g.append(g.tip); } arcs.append(g); }
    show(g, true); const len = Math.round(clamp(spread * 2 * DEG, 5, 150)); attr(g, 'transform', `rotate(${(Math.round(angle * DEG * 2) / 2)})`); attr(g, 'opacity', Math.round(opacity * 25) / 25);
    g.rings.forEach((c, k) => { const l = Math.max(3, len - k * 4); attr(c, 'stroke-dasharray', `${l} ${360 - l}`); attr(c, 'transform', `rotate(${-90 - l / 2})`); attr(c, 'stroke-width', Math.round((w - k * .35) * 10) / 10); if (kind === 'snd') attr(c, 'opacity', Math.round(clamp(grow * 3 - k + .35) * 10) / 10); });
    return g;
  }
  const trim = (kind, n) => { for (let i = n; i < pool[kind].length; i++) show(pool[kind][i], false); };

  /** The key slot at the bottom right. a: { key, name, state: ready|active|cooldown|used|passive, left, total } */
  function slot(a) {
    if (!show(act, !!a)) return; const st = a.state || 'ready', left = a.left || 0;
    text(actK, a.key); text(actN, a.name); for (const k of ['ready', 'active', 'used']) flag(act, 'is-' + k, st === k); flag(act, 'is-wait', st === 'cooldown');
    text(actT, st === 'active' ? (left > 0 ? `${left.toFixed(1)} s left` : 'on') : st === 'cooldown' ? `ready in ${Math.ceil(left)} s` : st === 'used' ? 'used up' : st === 'passive' ? 'works by itself' : a.note || 'ready');
    css(actR, 'visibility', (st === 'active' || st === 'cooldown') && a.total ? 'visible' : 'hidden'); if (a.total) level(actR, st === 'active' ? left / a.total : 1 - left / a.total, 56);
  }

  /** Sniper: the keys at the bottom right. [{ id, key, name, icon, tier, state, left, total, count }] */
  function slots(L) {
    list(gear, L || [], g => g.id, g => h('div.fg-slot', null, h('div.fg-slot__i', null, icon(g.icon), h('u')), h('kbd.fg-k', null, g.key), h('span', null, g.name), h('em')), (e, g) => { const [box, , , n] = e.children; for (const k of ['silver', 'gold', 'prism']) flag(e, 'is-' + k, g.tier && TIER[g.tier][0] === k); flag(e, 'is-ready', g.state === 'ready'); flag(e, 'is-used', g.state === 'used'); css(box.lastChild, '--v', g.state === 'cooldown' && g.total ? Math.round(g.left / g.total * 50) / 50 : g.state === 'used' ? 1 : 0); const t = g.state === 'cooldown' || g.state === 'active' ? String(Math.ceil(g.left)) : g.count ? `\u00d7${g.count}` : ''; show(n, !!t); text(n, t); });
  }
  /** The hunt on one line: when the rifles get better. c: { t, total, marks: [heat, buck] } */
  function late(c, step, mine) {
    if (!show(lateB, !!c)) return; const [bar] = lateB.children, [fill, a, b] = bar.children; css(fill, 'transform', `scaleX(${clamp(c.t / c.total, 0, 1).toFixed(3)})`); [[a, c.marks[0]], [b, c.marks[1]]].forEach(([e, at], i) => { css(e, 'left', `${(at / c.total * 100).toFixed(1)}%`); flag(e, 'is-on', step > i); }); const left = Math.ceil(c.marks[step] - c.t);
    text(lateT, step === 0 ? `${mine ? 'Heat scopes' : 'They get heat scopes'} in ${left}` : step === 1 ? `${mine ? 'Buckshot' : 'They get buckshot'} in ${left}` : mine ? 'Buckshot loaded' : 'They have buckshot'); flag(lateB, 'is-hot', step > 0); flag(lateB, 'is-max', step > 1);
  }

  function clockAt(sec) { if (!show(clock, sec !== undefined && sec !== null)) return; const n = Math.ceil(sec), late = sec <= 10; text(clock, late ? String(Math.max(0, n)) : mmss(sec)); flag(clock, 'is-late', late && n > 0); if (n !== lastSec) { if (late && n > 0 && lastSec !== null && n < lastSec) ctx.sfx(n <= 5 ? 'tickLast' : 'tick'); lastSec = n; } }

  function others(ps) {
    if (!show(players, ps?.length)) return; const order = [...ps].sort((a, b) => (b.points || 0) - (a.points || 0)); css(players, '--rows', Math.min(11, ps.length));
    list(players, order.length > 11 ? order.slice(0, 11) : order, p => p.id ?? p.name, () => h('li', null, h('b'), h('em'), h('i')), (r, p, i) => { css(r, '--row', i); const [n, st, v] = r.children, w = STATE_WORD[p.state] ?? p.state ?? ''; text(n, p.name); show(st, !!w); text(st, w); text(v, num(p.points)); flag(r, 'is-off', p.state === 'benched' || p.state === 'gone'); flag(r, 'is-duel', p.state === 'gulag'); flag(r, 'is-me', p.me); });
  }

  function sniper(d) {
    clockAt(d.time); text(info, [d.rounds ? `Round ${d.round} of ${d.rounds}` : '', ...(d.preys || []).map(p => p.species ? `${p.name} ${p.out ? 'was' : 'is'} the ${(SPECIES_BY_ID[p.species]?.name || p.species).toLowerCase()}${!p.out && p.lives > 0 ? `, ${p.lives} ${p.lives === 1 ? 'hit' : 'hits'} left` : ''}` : `${p.name} ${p.out ? 'is out' : 'is out there'}`)].filter(Boolean).join('. '));
    const gain = counter.set(d.points); if (gain && lastPts !== null) { if (Math.abs(gain) >= 15) { replay(pts, 'is-pop'); pts.querySelector('.fg-gain')?.remove(); add(pts, h('span.fg-gain', null, signed(gain) + (d.gain ? ` ${d.gain}` : ''))); } ctx.sfx(gain >= 100 ? 'coins' : gain > 0 ? 'point' : 'error'); } lastPts = d.points; counter.step();
    const n = (d.players || []).filter(p => !p.me), place = 1 + n.filter(p => p.points > d.points).length; text(ptsT, n.length ? `points, ${nth(place)} of ${n.length + 1}` : 'points');
    show(optic, d.scoped); if (d.scoped) { const zs = d.zooms || [4, 8, 12]; list(zoom, zs, z => z, () => h('span'), (e, z) => { text(e, `${z}x`); flag(e, 'is-on', z === d.zoom); }); level(breathN, d.breath, 60); flag(breath, 'is-held', d.holding); flag(breath, 'is-out', d.breath < .2); text(breathT, d.holding ? 'Holding' : d.breath < .2 ? 'Breathe' : 'Breath'); }
    const bolt = d.bolt ?? 1, busy = bolt < 1; if (busy) { if (!ring._busy) ring.classList.remove('is-ready'); show(ring, true); attr(ringV, 'stroke-dasharray', `${Math.round(bolt * 100)} 100`); } else if (ring._busy) { attr(ringV, 'stroke-dasharray', '100 100'); replay(ring, 'is-ready'); } else if (ring._busy === undefined) show(ring, false); ring._busy = busy; show(dot, !d.scoped); show(shells, d.barrels >= 0); if (d.barrels >= 0) for (let i = 0; i < 2; i++) flag(shells.children[i], 'is-full', i < d.barrels);
    const own = d.augments || []; list(chips, own, a => a.id || a, a => chip(a.id || a), (c, a) => { flag(c, 'is-tiny', own.length > 8); flag(c, 'is-used', a.state === 'used'); css(c.children[1], '--v', a.state === 'cooldown' && a.total ? Math.round(a.left / a.total * 50) / 50 : 0); const b = c.children[2]; show(b, a.badge !== undefined); text(b, a.badge ?? ''); });
    slots(d.gear); slot(null); late(d.clock, d.late || 0, true);
    let k = 0; for (const x of d.sounds || []) { const o = (x.strength ?? 1) * (1 - (x.age || 0) / SOUND_LIFE); if (o > .03) arc('snd', k++, x.angle, x.spread ?? .3, clamp(.25 + o, 0, 1) * clamp((SOUND_LIFE - (x.age || 0)) * 4), 1.7, (x.age || 0) * 2.2); } trim('snd', k); trim('aim', 0);
  }

  function prey(d) {
    const hiding = d.hide !== undefined && d.hide !== null; show(hide, hiding); show(clock, !hiding); if (hiding) { const n = Math.ceil(d.hide); text(hideN, n); flag(hideN, 'is-late', n <= 3); if (n !== lastSec) { if (lastSec !== null && n < lastSec && n > 0) ctx.sfx(n <= 3 ? 'tickLast' : 'tick'); lastSec = n; } } else clockAt(d.time);
    text(info, hiding ? '' : [d.rounds ? `Round ${d.round} of ${d.rounds}` : '', 'they give up at zero'].filter(Boolean).join(', '));
    const n = d.seenBy || 0, who = d.snipers || [], by = who.filter(q => q.see > 0).map(q => q.name); text(seenT, !n ? (hiding ? 'Nobody will see you here' : 'Nobody sees you') : n > 2 ? `${n} of ${who.length} ${hiding ? 'will see you here' : 'see you'}` : `${by.join(' and ')} ${hiding ? 'will see you here' : n > 1 ? 'see you' : 'sees you'}`); flag(seen, 'is-safe', !n); if (eyes._n !== n) { eyes._n = n; eyes.replaceChildren(...Array.from({ length: Math.min(n, 10) }, () => h('li', null, icon('eye')))); }
    show(radar.el, !!d.radar); if (d.radar) radar.update(d.radar);
    list(signs, who.filter(q => q.on), q => q.id, () => h('div.fg-sign3', null, h('i'), h('b')), (e, q) => { css(e, 'transform', `translate(${(50 + q.sx * 50).toFixed(2)}vw, ${(50 - q.sy * 50).toFixed(2)}vh)`); text(e.lastChild, q.name); const st = q.see > 0 ? 'eye' : 'eyeOff'; if (e._i !== st) { e._i = st; e.firstChild.replaceChildren(icon(st)); } flag(e, 'is-sees', q.see > 0); flag(e, 'is-aim', q.aim > 0.5); });
    const t = d.survived || 0; show(alive, !hiding); show(earn, !hiding); text(aliveN, t.toFixed(1)); text(earnN, num(d.points));
    const m = d.mic; show(voice, !!m); if (m) { if (m.level !== undefined) meter.set(m.level, m.threshold); const on = m.on !== false; show(meter.el, on); if (micI._on !== on) { micI._on = on; micI.replaceChildren(icon(on ? 'mic' : 'mute')); } flag(voice, 'is-loud', on && m.heard); text(micT, on ? '' : 'No microphone, so it talks by itself'); }
    const now = performance.now(); if (m?.heard) { if (now > shhTill) { show(shh, true); replay(shh, 'is-new'); } shhTill = now + 1100; const sp = SPECIES_BY_ID[d.species]; text(shhT, sp ? `Everybody heard ${/^[aeiou]/i.test(sp.name) ? 'an' : /^Someone/.test(sp.name) ? '' : 'a'} ${sp.name.charAt(0).toLowerCase() + sp.name.slice(1)}`.replace('  ', ' ') : 'Everybody heard that'); } show(shh, now < shhTill);
    late(d.clock, d.late || 0, false); const many = (d.hpMax || 1) > 12; show(hp.el, !many); show(hpBar, many); if (many) { level(hpBar.firstChild, d.hp / d.hpMax, 60); text(hpBar.lastChild, `${Math.max(0, d.hp)} hits left`); } hp.set(d.hp ?? 1, many ? 1 : d.hpMax); level(stamN, d.stamina ?? 1, 72); flag(stam, 'is-out', (d.stamina ?? 1) < .25); text(stamT, (d.stamina ?? 1) < .04 ? 'Out of breath' : 'Stamina');
    const own = [...(d.curses || [])]; show(curses, own.length); list(done, own, a => a, a => chip(a), () => {});
    const st = d.slip > 0 ? ['banana', 'Not under control'] : d.stun > 0 ? ['gear', 'You cannot move'] : d.white > 0 ? ['bang', 'Seeing stars'] : d.slow > 0 ? ['low', 'So sleepy'] : d.limp > 0 ? ['low', 'Limping'] : d.camo ? ['leaf', d.camo > .6 ? 'You are practically a plant' : 'Blending in'] : d.cover ? ['leaf', `Hidden, ${d.cover}`] : d.crouch ? ['low', 'Crouching'] : ['', '']; if (stanceI._i !== st[0]) { stanceI._i = st[0]; stanceI.replaceChildren(...(st[0] ? [icon(st[0])] : [])); } text(stanceT, st[1]);
    slot(d.ability && { key: 'Space', ...d.ability });
    let k = 0; for (const a of d.aims || []) if (a.level > .02) { const g = arc('aim', k++, a.angle, .1 + a.level * .1, .4 + a.level * .6, .9 + a.level * 2.2, 1); flag(g, 'is-hot', a.level >= .97); attr(g.tip, 'transform', `translate(0 ${-39.6 * (1 - (.6 + a.level * .6))}) scale(${(.6 + a.level * .6).toFixed(1)})`); } trim('aim', k); trim('snd', 0);
    const e = d.edge; if (show(edge, !!e)) { css(edge, 'left', `${(50 + Math.sin(e.angle) * 41).toFixed(1)}%`); css(edge, 'top', `${(50 - Math.cos(e.angle) * 34).toFixed(1)}%`); css(edge, '--turn', `${Math.round(e.angle * DEG + 180)}deg`); text(edgeT, e.dist > 1 ? `The hollow ends in ${Math.round(e.dist)} m` : 'That is the edge. Turn around.'); }
  }

  function gulag(d) {
    const nm = d.names || {}, me = nm.me ?? nm.a ?? nm[0] ?? 'You', foe = nm.foe ?? nm.b ?? nm[1] ?? 'Them'; text(L.n, me); text(R.n, foe); for (const [f, v] of [[L, d.hpMe], [R, d.hpFoe]]) { level(f.r, (v ?? 100) / (v > 100 ? 150 : 100), 50); flag(f.el, 'is-low', (v ?? 100) <= 40); } flag(L.el, 'is-me', !d.spectator);
    show(L.a.el, !d.spectator && d.ammo !== undefined); if (!d.spectator) L.a.set(d.ammo || 0, d.mag || 6); show(R.a.el, false); text(dClock, d.time === undefined || d.time === null ? '' : Math.ceil(d.time)); flag(dClock, 'is-late', d.time <= 5);
    const c = d.countdown > 0 ? Math.ceil(d.countdown) : ''; if (c !== lastCount) { lastCount = c; text(cntN, c); if (c) { replay(cntN, 'is-new'); ctx.sfx('tickLast'); } } show(count, !!(c || d.message)); text(cntT, d.message || ''); show(crossBox, !d.spectator && d.crosshair !== false && !c);
  }

  return {
    el, meter,
    /** d = null hides everything */
    update(d) {
      if (!d) { if (last !== null) { last = null; show(el, false); feed.replaceChildren(); lastPts = lastSec = null; } return; }
      if (d.role !== last) { last = d.role; show(el, true); lastSec = null; const sn = last === 'sniper', pr = last === 'prey', gu = last === 'gulag'; for (const x of [optic, dot, ring, sniperL, chips, gear]) show(x, sn); show(curses, false); for (const x of [tc, preyL, body, radar.el, signs]) show(x, pr); for (const x of [duel, count, crossBox]) show(x, gu); for (const x of [tl, bl, bc, br, mid, players]) show(x, !gu); show(edge, false); show(shh, false); ring._busy = undefined; lastPts = null; shhTill = 0; }
      if (last === 'gulag') { gulag(d); show(ask, d.locked === false); return; }
      if (last === 'sniper') sniper(d); else prey(d);
      others(d.players); if (show(hint, !!d.hint)) keyText(hint, d.hint); if (show(ask, d.locked === false)) text(ask.lastChild, last === 'sniper' ? 'Click to take aim' : 'Click to run for it');
    },
    /** One line under the clock for five seconds. */
    feed(x) {
      const e = typeof x === 'string' ? { text: x } : x, ic = FEED_ICON[e.kind], li = h(`li${e.me ? '.is-me' : ''}`, null, ic && icon(ic), h('span', null, e.who && h('b', null, e.who, ' '), e.text, e.points ? h('span.is-pts', null, ' ', signed(e.points)) : ''));
      feed.append(li); while (feed.children.length > 5) feed.firstChild.remove(); setTimeout(() => { li.classList.add('is-out'); setTimeout(() => li.remove(), 260); }, (e.seconds || 5) * 1000);
    },
  };
}
