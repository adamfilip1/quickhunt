// Loading, title with "how to play", lobby.
// A screen is a function (ctx) -> { el, update(data), keydown?(event) -> true if used, destroy?() }. Data shapes: README.md
import { ITEM } from '../shop/items.js';
import { h, add, text, show, flag, list, tick, clamp, num } from './dom.js';
import { icon } from './icons.js';
import { button, choice, toggle, micMeter, stepper } from './parts.js';
import { sign, blankSign, contours, howtoPicture } from './art.js';
import { TIPS, NAMES, HOWTO, HOWTO_SCORE, MIC_TEXT, MIC_DO } from './copy.js';

/** 'loading' { progress, label }: the sign is painted as the forest loads */
export function loading() {
  const map = h('canvas'), sg = blankSign(), tip = h('p.fg-load__tip'), what = h('span'), pct = h('span.fg-num');
  const el = h('section.fg-s.fg-load', { 'aria-busy': 'true' }, map, sg.el, h('div.fg-load__low', null, tip, h('p.fg-load__what', { role: 'status' }, what, ' ', pct)));
  let i = Math.floor(Math.random() * TIPS.length), next = 0, w = 0, goal = 0, shown = 0;
  const stop = tick(t => {
    if (w !== innerWidth) { w = innerWidth; contours(map, { seed: 7, zoom: 1.6, cell: 16 }); }
    if (t > next) { next = t + 4600; tip.replaceChildren(h('span', null, TIPS[i++ % TIPS.length])); }
    if (Math.abs(goal - shown) > .001) { shown += (goal - shown) * .2; sg.fill(shown); }
  });
  return { el, destroy: stop, update(d) { goal = clamp(d.progress || 0); text(what, d.label || 'Loading'); text(pct, `${Math.round(goal * 100)}%`); } };
}

/** 'title' { name?, code?, note?, busy? } */
export function title(ctx) {
  const spare = NAMES[Math.floor(Math.random() * NAMES.length)], art = sign();
  const name = h('input.fg-in', { type: 'text', maxlength: 16, autocomplete: 'off', spellcheck: 'false', placeholder: spare, 'aria-label': 'Your name', onchange: () => ctx.set('name', who()) });
  const code = h('input.fg-in', { type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Invite code', oninput: () => { code.value = clean(code.value); } });
  const who = () => name.value.trim().slice(0, 16) || spare, clean = v => String(v || '').split('#').pop().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20);
  let d = {};
  const go = (what, extra) => { ctx.set('name', who()); ctx.emit(what, { name: who(), ...extra }); };
  const join = () => { const c = clean(code.value); if (!c) { code.focus(); ctx.sfx('error'); return; } go('join', { code: c }); };
  const main = button('Play with friends', () => d.code ? go('join', { code: d.code }) : go('friends'), { main: true });
  const shop = button('Armory', () => { ctx.set('name', who()); ctx.emit('armory', { open: true }); }, { icon: 'acorn', title: 'Hats, rifles and other things nobody needs' }), solo = button('Solo with bots', () => go('solo')), fresh = button('Start a new lobby', () => go('friends'), { plain: true }), note = h('p.fg-note', { role: 'status' });
  const codeRow = h('form.fg-title__code', { onsubmit: e => { e.preventDefault(); join(); } }, h('label', { for: 'fg-code' }, 'Got an invite code?'), code, button('Join', null, { type: 'submit' })); code.id = 'fg-code';
  const help = on => { flag(el, 'is-how', on); show(how.el, on); if (on) how.focus(); else helpB.focus(); };
  const how = howto(() => help(false)), helpB = button('How to play', () => help(true), { plain: true }); show(how.el, false);
  const thanks = on => { flag(el, 'is-how', on); show(cr.el, on); if (on) cr.focus(); else crB.focus(); }, cr = credits(() => thanks(false)), crB = button('Credits', () => thanks(true), { plain: true }); show(cr.el, false);
  const el = h('section.fg-s.fg-title', null,
    h('h1', { 'aria-label': 'Hunt and Shoot', onpointerdown: e => { if (art.shoot(e.clientX, e.clientY)) ctx.sfx('shot'); } }, art.el),
    h('p.fg-title__line', null, 'One of you is the animal. The rest of you brought rifles.'), note,
    h('div.fg-title__form', null, h('label.fg-f', null, 'Your name', name), main, solo, shop),
    h('div.fg-title__more', null, codeRow, fresh, helpB, button('Settings', () => ctx.openSettings(), { plain: true }), crB), how.el, cr.el);
  // somebody has used the sign for practice
  const old = [[24, 118], [249, 61], [338, 344], [412, 248], [66, 314]]; let k = 0, t0 = 0;
  const stop = tick(t => { t0 = t0 || t; while (k < old.length && t - t0 > 350 + k * k * 110) art.hit(...old[k++]); return k >= old.length; });
  name.value = ctx.values().name || '';
  return { el, destroy: stop, keydown: e => !how.el.hidden ? how.keydown(e) : !cr.el.hidden && cr.keydown(e), update(n) {
    if (n.name && n.name !== d.name) name.value = n.name; if (n.code && n.code !== d.code) code.value = clean(n.code);
    d = { ...n, code: clean(n.code) }; if (n.acorns !== undefined) text(shop.label, `Armory, ${num(n.acorns)}`); text(main.label, d.busy ? 'Connecting' : d.code ? `Join ${d.code.toUpperCase()}` : 'Play with friends'); for (const b of [main, solo, fresh]) b.disabled = !!d.busy;
    show(codeRow, !d.code); show(fresh, !!d.code); show(note, !!d.note); text(note, d.note || '');
  } };
}

/** Four drawn steps. */
function howto(close) {
  const done = button('Got it', close, { main: true, sfx: 'back' });
  const el = h('div.fg-s.fg-how', { role: 'dialog', 'aria-label': 'How to play' }, h('h2', null, 'How to play'), h('ol', null, HOWTO.map(([t, p], i) => h('li', null, howtoPicture(i), h('h3', null, t), h('p', null, p)))), h('div.fg-how__end', null, done, h('p', null, HOWTO_SCORE)));
  return { el, focus: () => done.focus(), keydown(e) { if (e.key !== 'Escape') return false; close(); return true; } };
}

/** Who made what. The licence of the animals asks for this, and the others deserve it too. The long version is CREDITS.md. */
const CREDITS = [
  ['Animals and voices', 'Most of the animals and their voices come from 0 A.D. by Wildfire Games (wildfiregames.com, github.com/0ad/0ad), licensed CC BY-SA 3.0 (creativecommons.org/licenses/by-sa/3.0). They were changed for this game: converted, repainted, given fur, new poses and funnier voices. The changed files keep that licence. The monkey, squirrel, gorilla, kangaroo, ostrich, tortoise, hedgehog, python, penguin, frog, capybara and skunk were sculpted for this game.'],
  ['Forest', 'Scanned plants, bark, ground, rocks and sky from Poly Haven, ambientCG, Filament and ez-tree, all free to use (CC0 or MIT).'],
  ['Hunters', 'People by the MakeHuman community (CC0), dressed and rigged with Ara 3D Gen (MIT). Some of their moves: the data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.'],
  ['Under the hood', 'three.js by its authors, trystero by Dan Motzenbecker, noble-secp256k1 by Paul Miller, ws by Einar Otto Stangvik (all MIT). Lettering: Barlow by Jeremy Tribby (OFL 1.1).'],
  ['Statistics', 'We count visits and rounds with GoatCounter (goatcounter.com), to see whether anybody plays this and which animals are unfair. No cookies, no names, nothing about who you are.'],
];
function credits(close) {
  const done = button('Back', close, { main: true, sfx: 'back' });
  const el = h('div.fg-s.fg-how.fg-credits', { role: 'dialog', 'aria-label': 'Credits' }, h('h2', null, 'Credits'), h('div.fg-credits__list', null, CREDITS.map(([t, p]) => h('div', null, h('h3', null, t), h('p', null, p)))), h('div.fg-how__end', null, done, h('p', null, 'No animals were harmed. Several friendships were.')));
  return { el, focus: () => done.focus(), keydown(e) { if (e.key !== 'Escape') return false; close(); return true; } };
}

/** net.status ({ state, detail }), a state or a sentence -> what to show, '' when all is well */
const STATUS = { online: '', ok: '', connecting: 'Connecting', reconnecting: 'Connection lost. Trying again.', offline: 'Not connected.', nobody: 'Nobody answered. Check the code. If it is right, one of your networks may be blocking direct connections.' };
const statusText = x => !x ? '' : typeof x === 'string' ? STATUS[x] ?? x : x.state === 'online' ? '' : x.detail || STATUS[x.state] || '';

/** 'lobby' { code, link?, players [{ id, name, me, host, ready, isBot, mic: 'ok' | 'none' | '' }], settings, canEdit, mic: a key of MIC_TEXT, netKind, status } */
export function lobby(ctx) {
  let d = {}, first = true;
  const codeB = h('b'), hint = h('small'), tag = h('div.fg-code__tag', null, codeB, hint), copyB = button('Copy code', () => copy(d.code, 'Code copied'), { icon: 'copy', sfx: 'none' }), linkB = button('Copy link', () => copy(d.link, 'Link copied'), { icon: 'link', sfx: 'none' });
  const soloHead = h('h2', null, 'You and the bots'), people = h('ul'), count = h('span'), empty = h('p.fg-quiet'), status = h('p.fg-note', { role: 'status' });
  const mute = () => d.settings?.voice !== false && !['ok', 'none'].includes(d.mic || 'off'), main = button('', () => mute() ? ctx.emit('mic', { on: true }) : d.canEdit ? ctx.emit('start', {}) : ctx.emit('ready', { ready: !me()?.ready }), { main: true, sfx: 'ready' }), side = h('p'), shop = button('Armory', () => ctx.emit('armory', { open: true }), { icon: 'acorn' }), me = () => (d.players || []).find(p => p.me);

  // ---- rules
  const put = (k, v) => ctx.emit('setting', { key: k, value: v }), S = [];
  const row = (label, k, ctl) => { S.push([k, ctl]); return h('div.fg-opt', null, h('span', null, label), ctl.el); };
  const rules = h('div.fg-rules', null, h('h2', null, 'Rules'),
    row('How many hide at once', 'hiders', stepper([1, 2, 3, 4, 5], v => put('hiders', v), 'Hiding at once')),
    row('How many shoot, bots included', 'minSnipers', stepper([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], v => put('minSnipers', v), 'Snipers')),
    row('Hunt lasts', 'huntSeconds', choice([[45, '45 s'], [60, '60 s'], [90, '90 s']], v => put('huntSeconds', v), 'Hunt lasts')),
    row('Everyone is the animal', 'laps', choice([[1, 'once'], [2, 'twice'], [3, '3 times']], v => put('laps', v), 'Laps')),
    row('Bots fill empty nests', 'bots', toggle(v => put('bots', v), 'Bots')),
    row('Bots shoot', 'botSkill', choice([['easy', 'badly'], ['normal', 'fine'], ['hard', 'well']], v => put('botSkill', v), 'Bot skill')),
    row('Rifle upgrades', 'augments', toggle(v => put('augments', v), 'Rifle upgrades')),
    row('Own weapons and parts from the armory', 'parts', toggle(v => put('parts', v), 'Own weapons and parts')),
    row('Gulag for simultaneous hits', 'gulag', toggle(v => put('gulag', v), 'Gulag')),
    row('Animal noises from the microphone', 'voice', toggle(v => put('voice', v), 'Voice')));

  // ---- microphone
  const meter = micMeter(), micB = button('', () => ctx.emit('mic', { on: true })), noB = button('I have none', () => ctx.emit('mic', { none: true }), { plain: true }), micT = h('p.fg-check__say', { role: 'status' });
  const check = h('div.fg-check', null, h('h2', null, 'Your microphone'), h('p', null, MIC_TEXT.why), h('div.fg-check__row', null, micB, noB, meter.el), micT); add(rules, check); ctx.meters.add(meter);

  const el = h('section.fg-s.fg-lobby', null, h('div', null, h('div.fg-code', null, tag, h('div.fg-code__do', null, copyB, linkB)), soloHead, status), h('div.fg-people', null, h('h2', null, 'In the lobby ', count), people, empty), h('div.fg-lobby__go', null, main, shop, button('Leave', () => ctx.emit('leave', { from: 'lobby' }), { sfx: 'back' }), side), rules);

  async function copy(what, done) {
    let ok = false; try { await navigator.clipboard.writeText(what); ok = true; } catch { try { const t = h('textarea', { style: 'position:fixed;opacity:0' }); t.value = what; document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove(); } catch { ok = false; } }
    if (!ok && what === d.code) { const r = document.createRange(); r.selectNodeContents(codeB); getSelection().removeAllRanges(); getSelection().addRange(r); }
    ctx.sfx(ok ? 'confirm' : 'error'); ctx.toast(ok ? done : what === d.code ? 'Copying is blocked here. The code is selected, press Ctrl+C.' : 'Copying is blocked here. Read the code out loud.'); ctx.emit('copied', { ok, what });
  }
  return { el, destroy: () => ctx.meters.delete(meter), update(n) {
    d = n; if (n.acorns !== undefined) text(shop.label, `Armory, ${num(n.acorns)}`); const solo = d.netKind === 'solo', ps = d.players || [], set = d.settings || {}, mine = me();
    show(tag.parentNode, !solo); show(soloHead, solo); text(codeB, (d.code || '...').toUpperCase()); show(linkB, !!d.link); text(hint, d.link ? 'Your friends type this in, or open the link' : 'Your friends type this in');
    const st = solo ? '' : statusText(d.status); show(status, !!st); text(status, st);
    text(count, ps.length);
    const diff = list(people, ps, p => p.id, () => { const r = h('li.fg-person', null, h('span'), h('b'), h('em'), h('span.is-state'), h('span.fg-person__wear')); r._ic = ''; return r; }, (r, p) => {
      const [ic, nm, tagEl, state, wear] = r.children, parts = set.parts === false ? [] : p.wear?.[3] || [], gun = ITEM['gun:' + p.wear?.[4]], ws = parts.join() + gun?.id + p.wear?.[1]; if (r._ws !== ws) { r._ws = ws; flag(r, 'is-cosmic', p.wear?.[1] === 'universe'); wear.replaceChildren(...(gun ? [h('i', { title: set.parts === false ? 'Only for show: the armory is closed for this match' : `${gun.plus}. ${gun.minus}` }, gun.name)] : []), ...parts.map(x => h('span', { title: `${ITEM['part:' + x].name}: ${ITEM['part:' + x].plus.toLowerCase()}, ${ITEM['part:' + x].minus.toLowerCase()}` }, icon(ITEM['part:' + x].icon)))); } const want = p.isBot ? 'bot' : 'hunter'; if (r._ic !== want) { r._ic = want; ic.replaceChildren(icon(want)); }
      text(nm, p.name); if (r._king !== p.king) { r._king = p.king; ic.replaceChildren(icon(p.king ? 'crown' : want)); flag(r, 'is-king', !!p.king); } text(tagEl, [p.me && 'you', p.host && 'host', p.king && (p.king > 1 ? `king, ${p.king} times in a row` : 'king of the forest')].filter(Boolean).join(', ')); flag(r, 'is-me', p.me);
      const v = set.voice !== false && !p.isBot, dumb = v && !p.mic, s = p.isBot ? 'bot' : dumb ? 'microphone off' : p.host ? '' : p.ready ? 'ready' : 'not ready', k = s + (v ? p.mic : ''); flag(r, 'is-dumb', dumb); if (r._st !== k) { r._st = k; state.replaceChildren(); add(state, s === 'ready' && icon('check'), h(`span${s === 'ready' || dumb ? '' : '.fg-quiet'}`, null, s === 'bot' ? 'born ready' : s), v && h('span.fg-person__mic', { title: p.mic === 'ok' ? 'The microphone works' : p.mic === 'none' ? 'No microphone: this animal talks by itself' : 'Still has to turn on the microphone' }, icon(p.mic === 'ok' ? 'mic' : 'mute'))); }
    });
    if (!first) { if (diff.added.length) ctx.sfx('join'); else if (diff.removed.length) ctx.sfx('leave'); } first = false;
    const bots = set.bots !== false, want = Math.max(1, set.hiders | 0 || 1), free = bots ? Math.max(ps.length < 2 ? 1 : 0, (set.minSnipers || 3) + want - ps.length) : ps.length < 2 ? 1 : 0, hide = bots ? want : Math.max(1, Math.min(want, ps.length - 1)), sn = ps.length + free - hide; show(empty, true); text(empty, `Each round ${hide === 1 ? 'one animal hides' : hide + ' animals hide'} and ${sn === 1 ? 'one sniper shoots' : sn + ' snipers shoot'}. ` + (!free ? 'No bots.' : !bots ? 'You need somebody to play with, so one bot joins you.' : free === 1 ? 'One of them is a bot.' : `${free} of them are bots.`));
    for (const [k, c] of S) c.set(set[k] ?? (k === 'bots' || k === 'parts'), !d.canEdit || (!bots && ['minSnipers', 'botSkill'].includes(k)));
    const others = ps.filter(p => !p.isBot && !p.host), ready = others.filter(p => p.ready).length, host = ps.find(p => p.host);
    const m = d.mic || 'off', voice = set.voice !== false, dumb = mute(), silent = voice ? ps.filter(p => !p.isBot && !p.me && !p.mic) : [], wait = ['asking', 'check', 'silent'].includes(m);
    text(main.label, dumb ? MIC_DO[m] : d.canEdit ? 'Start the hunt' : mine?.ready ? 'Not ready after all' : 'I am ready'); main.disabled = dumb ? wait : !!(d.canEdit && silent.length); flag(main, 'is-main', dumb || d.canEdit || !mine?.ready);
    text(side, dumb ? MIC_TEXT[m] : d.canEdit && silent.length ? `Waiting for the microphone${silent.length > 1 ? 's' : ''} of ${silent.map(p => p.name).join(silent.length > 2 ? ', ' : ' and ')}.` : d.canEdit ? (solo ? 'The bots do not mind waiting.' : !others.length ? 'Alone is fine too. The bots do not mind.' : ready === others.length ? 'Everyone is ready.' : `${ready} of ${others.length} ready. You can start anyway.`) : mine?.ready ? `Waiting for ${host?.name || 'the host'} to start.` : `${host?.name || 'The host'} decides when it starts.`);
    show(check, voice); show(meter.el, m === 'check' || m === 'silent' || !!d.micLive); show(noB, ['silent', 'denied', 'missing', 'unavailable'].includes(m)); text(micT, MIC_TEXT[m] || ''); show(micT, !dumb); text(micB.label, MIC_DO[m]); micB.disabled = wait;
  } };
}
