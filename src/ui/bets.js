// The betting slip: who fights in the gulag, who has put how much on whom, and the two keys. ui.bets(null) takes it away.
import { h, text, show, flag, css, attr, num } from './dom.js';
import { icon } from './icons.js';
import { key } from './parts.js';

export function createBets(ctx) {
  let d = null; const row = k => { const name = h('b'), who = h('small'), pot = h('span.fg-bet__pot'), mine = h('em'), el = h('button.fg-bet__row', { type: 'button', 'data-sfx': 'none', onclick: () => { if (d?.open) ctx.emit('bet', { duel: d.id, side: k }); } }, key(String(k + 1)), h('span.fg-bet__who', null, name, who), mine, pot); return { el, name, who, pot, mine }; };
  const title = h('b.fg-bet__t'), note = h('p'), bar = h('i'), A = row(0), B = row(1), el = h('div.fg-bet', { hidden: true, role: 'group', 'aria-label': 'Bets' }, h('div.fg-bet__head', null, icon('coins'), title), h('span.fg-bet__bar', null, bar), A.el, B.el, note);
  const fill = (R, q, k) => { text(R.name, q.name); text(R.who, q.who.length ? q.who.slice(0, 3).join(', ') + (q.who.length > 3 ? ` and ${q.who.length - 3} more` : '') : 'nobody yet'); text(R.pot, q.pot ? num(q.pot) : ''); show(R.mine, !!q.mine); text(R.mine, q.mine ? `you ${q.mine}` : ''); flag(R.el, 'is-mine', !!q.mine); flag(R.el, 'is-won', d.won === k); flag(R.el, 'is-lost', d.won >= 0 && d.won !== k); R.el.disabled = !d.open; };
  return { el, update(n) {
    d = n; if (!show(el, !!n)) return; fill(A, n.a, 0); fill(B, n.b, 1); flag(el, 'is-open', n.open); const mine = n.a.mine || n.b.mine;
    text(title, n.won >= 0 ? `${(n.won ? n.b : n.a).name} won` : n.open ? 'Place your bets' : 'No more bets'); css(bar, 'transform', `scaleX(${Math.max(0, Math.min(1, n.left / n.total)).toFixed(2)})`); attr(el, 'data-late', n.open && n.left < 3 ? '1' : null);
    text(note, n.won >= 0 ? (n.a.mine && n.won === 0) || (n.b.mine && n.won === 1) ? `You get ${mine * 2} points` : mine ? 'That is what experience costs' : '' : !n.open ? mine ? 'Now it is out of your hands' : '' : n.broke ? 'You have no points to bet. Watch and learn.' : mine >= n.max ? 'That is all you may bet' : mine ? 'Press again for more. Whoever is right gets double.' : `${n.step} points a press. Whoever is right gets double.`); show(note, !!note.textContent);
  } };
}
