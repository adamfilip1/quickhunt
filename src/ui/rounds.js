// Everything between two hunts and around them: choosing, waiting, blindfold, dispute, benched, result, podium.
// Same shape as menus.js: (ctx) => { el, update(data), keydown?, destroy? }. Data shapes: README.md
import { h, add, text, show, flag, css, attr, level, list, tick, num, signed, mmss, Countdown, Counter, clamp } from './dom.js';
import { icon } from './icons.js';
import { button, key, keyText, ruler, picture, chip } from './parts.js';
import { SPECIES_BY_ID, hpFor, SKIN } from '../animals/species.js';
import { AUGMENT_BY_ID } from '../core/augments.js';
import { KIT_BY_ID } from '../core/kits.js';
import { TIER, CUES } from './copy.js';

/** Whole seconds left, orange and audible at the end. */
function secondsClock(ctx, cls = 'fg-clock', late = 3) {
  const el = h(`span.${cls}`, { role: 'timer' }), cd = new Countdown(); let last = null;
  return { el, cd, set: s => cd.set(s), paint() { const v = cd.left; show(el, v !== null); if (v === null) return null; const n = Math.ceil(v); if (n !== last) { if (last !== null && n < last && n > 0) ctx.sfx(n <= late ? 'tickLast' : 'tick'); last = n; text(el, n); flag(el, 'is-late', n <= late); } return v; } };
}

/** The frame both choosing screens share: headline with a clock, tags on a cord, keys 1..n, a stamp on the chosen one. */
function choosing(ctx, { headline, event, make, extraKey }) {
  const clock = secondsClock(ctx, 'fg-clock', 4), title = h('h2', null, headline), hint = h('p', { role: 'status' }), row = h('div.fg-pick__row'), foot = h('div.fg-pick__foot');
  const el = h('section.fg-s.fg-pick', null, h('div.fg-pick__head', null, clock.el, title, hint), row, foot); let d = {}, shown = '', mine = -1;
  const mark = i => { mine = i; flag(el, 'is-done', i >= 0); [...row.children].forEach((c, j) => { flag(c, 'is-mine', j === i); attr(c, 'aria-pressed', String(j === i)); c.querySelector('.fg-stamp')?.remove(); if (j === i) add(c, h('span.fg-stamp', null, 'Mine')); }); };
  const choose = i => { const id = d.options?.[i]; if (mine >= 0 || !id) return; mark(i); ctx.sfx('lockIn'); ctx.emit(event, { id, index: i }); };
  const stop = tick(() => { const left = clock.paint(); if (left === null) return; text(hint, mine >= 0 ? 'Done. Waiting for the others.' : left <= 4 ? 'Choose, or we choose for you.' : hint.idle || ''); flag(hint, 'fg-hot', mine < 0 && left <= 4); });
  return { el, row, foot, hint, destroy: stop, get done() { return mine >= 0; }, choose,
    update(n) {
      d = n; clock.set(d.seconds); const sig = (d.options || []).join();
      if (sig !== shown) { shown = sig; mine = -1; flag(el, 'is-done', false); row.replaceChildren(...(d.options || []).map((id, i) => { const c = make(id, i, d); c.style.setProperty('--i', i); c.addEventListener('click', () => choose(i)); setTimeout(() => ctx.sfx('cardDeal'), i * 90); return c; })); }
      if (d.chosen !== undefined && d.chosen !== null) { const i = (d.options || []).indexOf(d.chosen); if (i >= 0 && i !== mine) mark(i); }
    },
    keydown(e) {
      const i = '123456789'.indexOf(e.key); if (i >= 0 && i < row.children.length) { choose(i); return true; }
      if (extraKey?.(e)) return true;
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!step) return false; const cs = [...row.children], at = cs.indexOf(document.activeElement); cs[at < 0 ? (step > 0 ? 0 : cs.length - 1) : (at + step + cs.length) % cs.length]?.focus(); return true;
    } };
}

/** 'pickAnimal' { options[4], seconds, total?, snipers?, chosen? } */
export function pickAnimal(ctx) {
  const c = choosing(ctx, { headline: 'Pick your animal', event: 'animal', make(id, i, d) {
    const a = SPECIES_BY_ID[id], hits = hpFor(a, d.snipers || 3), size = Math.max(a.len, a.h);
    const stat = (name, v, word) => [h('span', null, name), ruler(10, clamp(Math.round(v * 10) / 10, .1, 1)), h('span', null, word)];
    return h('button.fg-card.fg-animal', { type: 'button', 'data-sfx': 'none', 'aria-label': `${i + 1}: ${a.name}. ${a.blurb} ${a.ability.name}: ${a.ability.desc}` }, h('span.fg-tag.fg-card__in', null,
      h('span.fg-card__top', null, key(i + 1)), picture(id, { note: true }),
      h('span.fg-animal__text', null, h('span.fg-animal__name', null, a.name), h('span.fg-animal__blurb', null, a.blurb),
        h('span.fg-animal__skill', null, h('b', null, key('Space'), a.ability.name), a.ability.desc, a.passive ? ` ${a.passive}` : ''),
        h('span.fg-stats', null, stat('Speed', a.speed[2] / 13.5, `${Math.round(a.speed[2])} m/s`), stat('Size', Math.log(size / .3) / Math.log(7.6 / .3), `${size.toFixed(1)} m`), stat('Takes', a.skin ? .9 : Math.sqrt(hits / 16), a.skin ? SKIN[a.skin].takes : hits === 1 ? '1 hit' : `${hits} hits`), stat('Pays', a.pps / 26, `${a.pps} /s`)))));
  } });
  c.hint.idle = 'You have to live with it. Briefly.';
  return c;
}

/** 'pickAugment' { options[3], owned[], rerolls, seconds, prey, species[4], chosen? } */
export function pickAugment(ctx) {
  let d = {}; const reroll = () => { if (c.done || !(d.rerolls > 0)) return false; ctx.sfx('cardFlip'); ctx.emit('reroll', {}); return true; };
  const c = choosing(ctx, { headline: 'Upgrade your rifle', event: 'augment', extraKey: e => (e.key === 'r' || e.key === 'R') && reroll(), make(id, i) {
    const a = AUGMENT_BY_ID[id], [cls, tier] = TIER[a.tier];
    return h(`button.fg-card.fg-aug.is-${cls}`, { type: 'button', 'data-sfx': 'none', 'aria-label': `${i + 1}: ${a.name}, ${tier}. ${a.desc}` }, h('span.fg-tag.fg-card__in', null,
      h('span.fg-card__top', null, h('span', null, tier), key(i + 1)), h('span.fg-aug__metal', null, icon(a.icon)), h('span.fg-aug__text', null, h('span.fg-aug__name', null, a.name), h('span', { style: 'font-size:var(--t3)' }, a.desc))));
  } });
  c.hint.idle = 'It stays with you for the whole match.';
  const who = h('p'), maybe = h('ul'), strip = h('div.fg-maybe', null, who, maybe), roll = button('Deal again', reroll, { icon: 'reroll', key: 'R', sfx: 'none' }), own = h('span.fg-chips'), right = h('div', { style: 'display:flex;align-items:center;gap:16px' }, own, roll); add(c.foot, strip, right);
  let sig = '', tier = '';
  return { ...c, get done() { return c.done; }, update(n) {
    d = n; c.update(n); const best = Math.max(0, ...(d.options || []).map(id => AUGMENT_BY_ID[id]?.tier || 0)), key2 = (d.options || []).join(); if (key2 !== tier) { tier = key2; if (best) ctx.sfx(['', 'tierSilver', 'tierGold', 'tierPrismatic'][best]); }
    show(strip, d.species?.length); text(who, d.many > 1 ? `${d.prey} will be some of these` : d.prey ? `${d.prey} will be one of these` : 'It will be one of these'); flag(strip, 'is-many', (d.species || []).length > 4);
    const k = (d.species || []).join() + '|' + (d.owned || []).join(); if (k !== sig) { sig = k; maybe.replaceChildren(...(d.species || []).map(id => h('li', null, picture(id), h('span', null, SPECIES_BY_ID[id]?.name || id)))); own.replaceChildren(...(d.owned || []).map(id => chip(id, (d.owned || []).length > 10 ? 'is-tiny' : ''))); }
    show(roll, d.rerolls !== undefined); roll.disabled = !(d.rerolls > 0) || c.done; text(roll.label, d.rerolls > 1 ? `Deal again (${d.rerolls} left)` : 'Deal again');
  } };
}

/** 'pickKit' { options[6], seconds, last?: what I had last time, chosen? }: once, before the first round */
export function pickKit(ctx) {
  const c = choosing(ctx, { headline: 'What does your Space bar do?', event: 'kit', make(id, i, d) {
    const k = KIT_BY_ID[id]; return h('button.fg-card.fg-kit', { type: 'button', 'data-sfx': 'none', 'aria-label': `${i + 1}: ${k.name}. ${k.desc}` }, h('span.fg-tag.fg-card__in', null,
      h('span.fg-card__top', null, h('span', null, d.last === id ? 'last time' : ''), key(i + 1)), h('span.fg-kit__body', null, h('span.fg-kit__i', null, icon(k.icon)), h('span.fg-kit__text', null, h('span.fg-kit__name', null, k.name), h('span', null, k.desc), h('em', null, `every ${k.cd} s`)))));
  } });
  c.el.classList.add('fg-kits'); c.hint.idle = 'For whenever you hold a rifle. You keep it the whole match.'; return c;
}

/** 'waiting' { title, sub?, seconds? } */
export function waiting(ctx) {
  const clock = secondsClock(ctx), t = h('h2'), sub = h('p'), el = h('section.fg-s.fg-word', null, h('div.fg-word__row', null, clock.el, t), sub), stop = tick(() => { clock.paint(); });
  return { el, destroy: stop, update(d) { text(t, d.title || 'Waiting'); show(sub, !!d.sub); text(sub, d.sub || ''); clock.set(d.seconds); } };
}

/** 'blindfold' { seconds, prey?, hunters[], species[4] }: the cloth itself is 3D, this is only what you hear yourself think. */
export function blindfold(ctx) {
  const clock = secondsClock(ctx, 'fg-blind__n'), t = h('h2'), who = h('p.fg-blind__who'), maybe = h('ul'), sub = h('p'), keys_ = h('div.fg-blind__keys', null, ['[RMB] Right click or [C] to use the scope', '[LMB] Left click to shoot', '[Wheel] Zoom', '[Shift] Hold your breath'].map(s => { const p = h('p.fg-hint'); keyText(p, s); return p; })), el = h('section.fg-s.fg-word.fg-blind', null, h('div.fg-word__row', null, clock.el, h('div', null, t, sub)), h('div.fg-maybe', null, maybe), keys_, who), stop = tick(() => { clock.paint(); }); let sig = '';
  return { el, destroy: stop, update(d) {
    clock.set(d.seconds); text(t, 'No peeking'); text(sub, d.many > 1 ? `${d.prey} are looking for places to hide. They are some of these:` : `${d.prey || 'The animal'} is looking for a place to hide. It is one of these:`); flag(maybe.parentNode, 'is-many', (d.species || []).length > 4);
    const k = (d.species || []).join(); if (k !== sig) { sig = k; maybe.replaceChildren(...(d.species || []).map(id => h('li', null, picture(id), h('span', null, SPECIES_BY_ID[id]?.name || id)))); } show(maybe.parentNode, k);
    show(who, d.hunters?.length); text(who, d.hunters?.length ? `In the nests: ${d.hunters.join(', ')}` : '');
  } };
}

/** 'dispute' { a, b, gapMs, cue, me? 'a'|'b' }: names over the tantrum */
export function dispute() {
  const head = h('div.fg-fight__top'), what = h('span'), top = h('p'), side = () => { const n = h('b'), c = h('span'); return { n, c, el: h('div', null, n, c) }; }, L = side(), R = side(); let cue = null;
  const el = h('section.fg-s.fg-fight', null, add(head, what, top), h('div.fg-fight__two', null, L.el, R.el));
  return { el, update(d) {
    text(what, d.me ? 'You both hit it' : 'They both hit it'); text(L.n, d.a?.name ?? d.a); text(R.n, d.b?.name ?? d.b); text(top, `${(Math.max(0, d.gapMs || 0) / 1000).toFixed(2)} seconds apart. That is not a tie, that is an argument.`);
    if (d.cue !== cue) { cue = d.cue; const [l, r] = typeof cue === 'number' ? CUES[((cue % CUES.length) + CUES.length) % CUES.length] : cue ? [cue.a || '', cue.b || ''] : ['', '']; for (const [s, v] of [[L, l], [R, r]]) { const c = h('span', null, v); s.c.replaceWith(c); s.c = c; } }
  } };
}

/** 'benched' { reason, seconds?, watching?, canSwitch? } */
export function benched(ctx) {
  const clock = secondsClock(ctx), head = h('h2'), sub = h('p'), who = h('b'), sw = h('span', null, ' ', key('LMB'), ' someone else'), watch = h('p', null, 'You are watching ', who, sw), stop = tick(() => { clock.paint(); });
  const el = h('section.fg-s.fg-word', null, h('div.fg-word__row', null, head, clock.el), sub, watch);
  return { el, destroy: stop, update(d) { text(head, d.title || 'Benched'); text(sub, d.reason || 'You are out until the next round.'); clock.set(d.seconds); show(watch, !!d.watching); text(who, d.watching || ''); show(sw, !!d.canSwitch); } };
}

const roleIcon = r => r.role === 'animal' ? 'paw' : r.role === 'gulag' ? 'gulag' : r.isBot ? 'bot' : 'crosshair';

/** 'result' { title, sub?, species?, survived?, seconds?, rows[{ name, me, delta, total, note, role, isBot, place, move, king }], race?, next? } */
export function result(ctx) {
  const t = h('h2'), sub = h('p.fg-result__sub'), table = h('div.fg-table', { role: 'table' }), race = h('p.fg-result__race'), clock = secondsClock(ctx), nx = h('p'), next = h('div.fg-next', null, clock.el, nx); let counters = [], made = '', t0 = 0;
  const el = h('section.fg-s.fg-result', null, h('div', null, t, sub), table, race, next), stop = tick(now => { clock.paint(); t0 = t0 || now; if (now - t0 > 700) for (const c of counters) { if (!c.go) { c.go = true; c.n.set(c.to, 800); if (c.pay) ctx.sfx('point'); } c.n.step(now); } });
  return { el, destroy: stop, update(d) {
    text(t, d.title || ''); show(sub, !!d.sub); text(sub, d.sub || ''); show(race, !!d.race); text(race, d.race || ''); clock.set(d.seconds);
    const n = d.next; show(nx, !!n); text(nx, !n ? '' : n.last ? 'That was the last round' : n.many > 1 ? `Next animals: ${n.name}` : n.me ? 'Next animal: you' : `Next animal: ${n.name ?? n}`); show(next, !!n || d.seconds !== undefined);
    const rows = d.rows || [], sig = rows.map(r => r.id ?? r.name).join(); if (sig === made) return; made = sig; counters = [];
    table.replaceChildren(...rows.map((r, i) => { const total = h('span.is-total'), n2 = new Counter(total); n2.set(r.total - r.delta); counters.push({ n: n2, to: r.total, pay: r.delta > 0 && r.me, go: false });
      return h(`div.fg-line${r.me ? '.is-me' : ''}`, { role: 'row', '--i': i }, h('i', null, r.place ?? '', r.move ? h(`small${r.move > 0 ? '.is-up' : ''}`, { title: r.move > 0 ? `Up ${r.move}` : `Down ${-r.move}` }, (r.move > 0 ? '\u25b2' : '\u25bc') + Math.abs(r.move)) : null), h('span', null, icon(r.king ? 'crown' : roleIcon(r))), h('b', null, r.name), h('em', null, r.note || ''), h(`span.is-delta${r.delta ? '' : '.is-zero'}`, null, r.delta ? signed(r.delta) : '0'), total); }));
  } };
}

const PLACE = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];
const LASTS = ['Somebody had to be.', 'It was the sun. It is always the sun.', 'Great spirit, though. Terrible aim.', 'The animals send their thanks.', 'Next time with both eyes open.'], MIDDLE = ['Nobody will remember this one.', 'Solid. Like a chair.', 'Better than below.', 'Close to something, probably.'];
/** 'podium' { at: performance.now() of second 0, T: showtime(), rows[{ name, me, total, king }] best first, awards[{ title, name, why, pts, me }], crown: { name, me, times, tie, lead } | null, canRematch }
 *  It tells everything one after the other: titles, places from the last one up, two names, one name. */
export function podium(ctx) {
  const kick = h('p.fg-show__k'), t = h('h2'), sub = h('p.fg-show__s'), head = h('div.fg-show__head', { role: 'status' }, kick, t, sub), table = h('ol.fg-places'), aw = h('div.fg-awards'), again = button('Hunt again', () => ctx.emit('rematch', {}), { main: true, sfx: 'ready' }), wait = h('p.fg-quiet', null, 'The host decides whether there is a rematch.'), skip = h('p.fg-hint.fg-show__skip');
  keyText(skip, '[Space] Get to the point'); const paid = h('b'), whatFor = h('span'), earn = h('p.fg-earn', { hidden: true }, icon('acorn'), paid, whatFor), does = h('div.fg-podium__do', null, again, button('Back to the lobby', () => ctx.emit('lobby', {})), button('Leave', () => ctx.emit('leave', { from: 'podium' }), { sfx: 'back', plain: true }), wait), el = h('section.fg-s.fg-podium', null, h('div.fg-show', null, head, table, earn), aw, does, skip);
  let d = null, now = '', made = '', lines = [], tags = [], said = -1;
  const say = (k, a, b, big) => { const key = k + a + b; if (key === now) return; now = key; text(kick, k); show(kick, !!k); text(t, a); text(sub, b); show(sub, !!b); flag(head, 'is-long', a.length > 13); head.classList.remove('is-in'); void head.offsetWidth; head.classList.add('is-in'); flag(el, 'is-won', !!big); };
  const open = (i, quick) => { const L = lines[i]; if (L.open) return; L.open = true; L.el.classList.add('is-open'); text(L.name, d.rows[i].name); show(L.crown, d.rows[i].king && !!d.crown); if (quick) L.n.set(d.rows[i].total); else { L.n.set(0); L.n.set(d.rows[i].total, 700); } show(L.total, true); };
  const paint = ms => {
    if (!d) return; const { T, rows, awards, crown } = d, s = (ms - d.at) / 1000, won = s >= T.winner; for (const L of lines) L.n.step(ms); let k = -1; awards.forEach((a, i) => { if (s >= T.awards[i]) k = i; if (s >= T.awards[i] + 0.85) show(tags[i], true); });
    for (let i = rows.length - 1; i >= 2; i--) if (s >= T.places[i]) open(i, s > T.places[i] + 1.5); if (won) for (let i = Math.min(1, rows.length - 1); i >= 0; i--) open(i, s > T.winner + 1.5);
    show(does, won); show(skip, !won); show(earn, won && !!d.earn && s > T.winner + 1.2); flag(el, 'is-duel', !won && s >= T.duel && rows.length > 1); if (won !== (said === 1)) said = won ? 1 : 0;
    if (won) { const w = rows.find(r => r.king) || rows[0], n = crown?.times || 1; say(!crown ? 'The hunt is over' : crown.tie ? 'It is a draw, and there is one crown' : 'King of the forest', !crown ? 'Nobody wins' : w.me ? 'You win' : w.name, !crown ? 'Nobody has a single point. The forest thanks you.' : n > 1 ? `${n} times in a row. Somebody has to stop ${w.me ? 'you' : 'this'}.` : crown.tie ? 'It goes to whoever looks better in it.' : crown.lead < 40 ? `By ${num(crown.lead)} points. ${w.me ? 'Nobody has to know.' : 'That will be discussed.'}` : `${num(crown.lead)} points ahead of everybody else.`, true); return; }
    if (s >= T.duel && rows.length > 1) { const [a, b] = [rows[0], rows[1]].sort((x, y) => x.name < y.name ? -1 : 1); say('One of them gets the crown', `${a.me ? 'You' : a.name} or ${b.me ? 'you' : b.name}`, a.me || b.me ? 'Breathe.' : 'The other one gets to watch.'); return; }
    for (let i = 2; i < rows.length; i++) if (s >= T.places[i]) { const r = rows[i], last = i === rows.length - 1 && rows.length > 3; say(`${PLACE[i] || i + 1 + 'th'} place`, r.me ? 'You' : r.name, last ? LASTS[(r.total + rows.length) % LASTS.length] : i === 2 ? 'Bronze. Technically a medal.' : MIDDLE[(r.total + i) % MIDDLE.length]); return; }
    if (k >= 0) { const a = awards[k]; say(a.title, a.me ? 'You' : a.name, `${a.me ? a.why.replace(/^was\b/, 'were') : a.why}: ${signed(a.pts)}`); return; }
    say('', 'The hunt is over', awards.length ? 'Time to count the points. There are titles to give away, and they pay.' : 'Time to count the points.');
  };
  const stop = tick(paint);
  return { el, destroy: stop, update(n) {
    d = n; { const w = n.earn; if (w) { text(paid, `+${num(w.total)}`); text(whatFor, `acorns for the armory: ${[`${w.points} for points`, w.prize && `${w.prize} for your place`, w.titles && `${w.titles} for titles`, `${w.played} for staying`].filter(Boolean).join(', ')}${w.half ? '. Half, because bots do not count' : ''}`); } } show(again, n.canRematch); show(wait, n.canRematch === false); const sig = JSON.stringify([n.rows, n.awards]); if (sig !== made) { made = sig; now = '';
      lines = n.rows.map((r, i) => { const name = h('b'), total = h('span.is-total', { hidden: true }), crown = h('span.fg-place__c', { hidden: true }, icon('crown')), L = { name, total, crown, n: new Counter(total), open: false }; L.el = h(`li.fg-place${r.me ? '.is-me' : ''}`, null, h('i', null, i + 1), name, crown, total); return L; }); table.replaceChildren(...lines.map(L => L.el));
      tags = n.awards.map(a => { const e = h('div.fg-award', { hidden: true }, h('b', null, a.title), h('strong', null, a.me ? 'You' : a.name), h('em', null, signed(a.pts))); return e; }); aw.replaceChildren(...tags); }
    paint(performance.now());
  } };
}
