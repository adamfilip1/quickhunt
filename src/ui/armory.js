// The armory: what there is, what it costs, what I have on. The thing itself stands in the forest behind this (src/shop/booth.js).
import { h, add, text, show, flag, attr, num, tick, Counter } from './dom.js';
import { icon } from './icons.js';
import { button, choice } from './parts.js';
import { KINDS, ITEM, itemsOf, PARTS_MAX } from '../shop/items.js';

const PICS = new URL('../../assets/shop/', import.meta.url).href, TIER = ['', 'Ordinary', 'Special', 'Ridiculous'];
export const itemPicture = (kind, id) => { const it = ITEM[kind + ':' + id]; if (!it) return null; if (kind === 'part') return h('span.fg-ware__ic', null, icon(it.icon)); const im = h('img', { alt: '', width: 256, height: 192, decoding: 'async', loading: 'lazy', src: `${PICS}${kind}_${id}.webp` }); return im; };

/** 'armory' { acorns, got[], on: [hat, skin, shot, [parts]], kind, id, animal, shop: { packs[] } | null, account: { state, name } | null, note, busy } */
export function armory(ctx) {
  let d = {}, kind = 'hat', id = '', tiles = [], made = '';
  const purse = h('b'), coins = new Counter(purse), money = h('div.fg-purse', { title: 'Acorns' }, icon('acorn'), purse), tabs = choice(KINDS, k => ctx.emit('ware', { kind: k }), 'Part of the armory'), grid = h('div.fg-wares', { role: 'listbox', 'aria-label': 'Things' }), hint = h('p.fg-quiet');
  const name = h('h3'), rank = h('span.fg-ware__rank'), say = h('p'), good = h('li.is-plus'), bad = h('li.is-minus'), pros = h('ul.fg-ware__pros', null, good, bad), act = button('', () => main(), { main: true, sfx: 'none' }), other = button('', () => ctx.emit('model', {}), { plain: true, sfx: 'cardFlip' }), why = h('p.fg-ware__why', { role: 'status' }), card = h('div.fg-ware', null, rank, name, say, pros, h('div.fg-ware__do', null, act, other), why);
  const back = button('Back', () => ctx.emit('armory', { open: false }), { sfx: 'back' }), more = button('Get acorns', () => ctx.emit('bank', { open: true }), { icon: 'acorn' }), acc = button('', () => ctx.emit('account', { open: true }), { plain: true }), foot = h('div.fg-armory__foot', null, back, more, acc);
  const el = h('section.fg-s.fg-armory', null, h('div.fg-armory__l', null, h('div.fg-armory__h', null, h('h2', null, 'Armory'), money), tabs.el, grid, hint, foot), card), stop = tick(t => { coins.step(t); });
  const has = (k, i) => (d.got || []).includes(k + ':' + i), worn = (k, i) => k === 'part' ? d.on?.[3].includes(i) : d.on?.[{ hat: 0, skin: 1, shot: 2 }[k]] === i;
  const main = () => { const it = ITEM[kind + ':' + id]; if (!it) return; if (has(kind, id)) ctx.emit('wear', { kind, id, on: !worn(kind, id) }); else ctx.emit('buy', { kind, id }); };
  const step = n => { const L = itemsOf(kind), i = L.findIndex(x => x.id === id), t = L[(i + n + L.length) % L.length]; ctx.emit('ware', { kind, id: t.id }); };
  return { el, destroy: stop, keydown(e) { if (e.key === 'Escape') { ctx.emit('armory', { open: false }); return true; } if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { step(e.key === 'ArrowRight' ? 1 : -1); return true; } if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { step(e.key === 'ArrowDown' ? 4 : -4); return true; } return false; }, update(n) {
    d = n; kind = n.kind; id = n.id; coins.set(n.acorns); tabs.set(kind); const L = itemsOf(kind);
    if (made !== kind) { made = kind; tiles = L.map(it => { const price = h('span.fg-tile__p'), b = h(`button.fg-tile.is-t${it.tier}`, { type: 'button', role: 'option', 'data-sfx': 'cardFlip', onclick: () => { if (id === it.id) main(); else ctx.emit('ware', { kind: it.kind, id: it.id }); } }, itemPicture(it.kind, it.id), h('b', null, it.name), price); return { it, b, price, sig: '' }; }); grid.replaceChildren(...tiles.map(t => t.b)); grid.scrollTop = 0; flag(grid, 'is-parts', kind === 'part'); }
    for (const t of tiles) { const own = has(kind, t.it.id), on = own && worn(kind, t.it.id), sig = own + '|' + on; flag(t.b, 'is-on', on); flag(t.b, 'is-own', own); flag(t.b, 'is-sel', t.it.id === id); attr(t.b, 'aria-selected', String(t.it.id === id)); flag(t.b, 'is-dear', !own && t.it.price > n.acorns); if (sig !== t.sig) { t.sig = sig; t.price.replaceChildren(); add(t.price, on ? [icon('check'), 'on'] : own ? 'yours' : [icon('acorn'), num(t.it.price)]); } }
    const it = ITEM[kind + ':' + id], own = has(kind, id), on = own && worn(kind, id), short = it ? it.price - n.acorns : 0, full = kind === 'part' && own && !on && (n.on?.[3].length || 0) >= PARTS_MAX; show(card, !!it); if (it) {
      text(rank, TIER[it.tier]); rank.className = `fg-ware__rank is-t${it.tier}`; text(name, it.name); text(say, it.say); show(pros, kind === 'part'); text(good, it.plus || ''); text(bad, it.minus || ''); text(act.label, n.busy ? 'One moment' : on ? (kind === 'part' ? 'Take it off the rifle' : kind === 'hat' ? 'Take it off' : 'Put it away') : own ? (kind === 'part' ? 'Fit it to the rifle' : kind === 'hat' ? 'Put it on' : 'Use it') : `Get it for ${num(it.price)}`); act.disabled = !!n.busy || full || (!own && short > 0); show(other, kind === 'hat'); text(other.label, n.animal ? 'Back on my head' : 'See it on an animal');
      text(why, full ? `Only ${PARTS_MAX} parts fit on one rifle. Take one off first.` : !own && short > 0 ? `${num(short)} acorns short.` : n.note || (kind === 'hat' && on ? 'You wear it in the nest, in the gulag, and your animal wears it too.' : kind === 'shot' && on ? 'This is what everybody sees in the bullet cam.' : '')); show(why, !!why.textContent); }
    text(hint, 'Acorns come from hunts: one for every ten points, more for a good place and for titles.'); show(more, !!n.shop); show(acc, !!n.account); text(acc.label, n.account?.state === 'in' ? `Signed in as ${n.account.name || 'you'}` : 'Sign in to keep them');
  } };
}
