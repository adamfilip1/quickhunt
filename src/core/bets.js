// Two people settle something in the gulag, everybody else may put points on one of them. Only points of this match, never anything that was bought.
// The referee keeps the books (match.js); this is the slip in the corner and the two keys.
import { PHASE, BET } from './config.js';
import { P, ST, D, B, betsClose } from './match.js';

export class Bets {
  constructor(G) { this.G = G; this.told = new Set(); this.over = new Map(); this.sig = ''; }
  reset() { this.told.clear(); this.over.clear(); this.show(null); }
  show(d) { const sig = d ? JSON.stringify(d, (k, v) => k === 'left' ? Math.ceil(v * 10) : v) : ''; if (sig === this.sig) return; this.sig = sig; this.G.ui.bets(d); }
  /** The duel this is about: the one that can still be bet on, else the one I have money in, else the one that has just ended. */
  pick(m, me, now) {
    const mine = d => (m.B || []).find(b => b[B.DUEL] === d[D.ID] && b[B.WHO] === me), others = m.D.filter(d => d[D.A] !== me && d[D.B] !== me); let best = null; for (const d of others) { const open = !d[D.OVER] && now < betsClose(d) && !(m.ph === PHASE.SHOWDOWN && this.bots(d)), b = mine(d); if (d[D.OVER] && !this.over.has(d[D.ID])) this.over.set(d[D.ID], performance.now()); const fresh = d[D.OVER] && b && performance.now() - this.over.get(d[D.ID]) < 4200, s = open ? 3 : !d[D.OVER] && b ? 2 : fresh ? 1 : 0; if (s && (!best || s > best.s)) best = { s, d, b, open }; } return best;
  }
  bots(d) { const s = this.G.session; return s.isBot(d[D.A]) && s.isBot(d[D.B]); }
  update() {
    const { session: s, input: I, audio, ui } = this.G, m = s?.m, me = s?.me; if (!m || !me || ![PHASE.HUNT, PHASE.SHOWDOWN, PHASE.RESULT].includes(m.ph) || !m.D?.length) { if (this.sig) this.show(null); return; }
    const now = s.now(), q = this.pick(m, s.id, now); if (!q) { this.show(null); return; } const { d, b, open } = q, all = (m.B || []).filter(x => x[B.DUEL] === d[D.ID]), side = k => ({ name: s.name(d[k ? D.B : D.A]), pot: all.filter(x => x[B.SIDE] === k).reduce((a, x) => a + x[B.STAKE], 0), who: all.filter(x => x[B.SIDE] === k).map(x => x[B.WHO] === s.id ? 'you' : s.name(x[B.WHO])), mine: b && b[B.SIDE] === k ? b[B.STAKE] : 0 });
    if (open && !this.told.has(d[D.ID])) { this.told.add(d[D.ID]); audio.play('chaching', { gain: 0.7 }); }
    if (open) for (const k of [0, 1]) if (I.pressed('Digit' + (k + 1), 'Numpad' + (k + 1))) this.place(d[D.ID], k);
    const won = d[D.OVER] ? (d[D.WINNER] === d[D.B] ? 1 : 0) : -1; if (won >= 0 && b && !this.told.has('end' + d[D.ID])) { this.told.add('end' + d[D.ID]); const right = b[B.SIDE] === won; audio.play(right ? 'chaching' : 'sadTrombone', { gain: right ? 1 : 0.5 }); ui.toast(right ? `${s.name(d[D.WINNER])} won, and so did you: +${b[B.STAKE] * 2}` : `${s.name(d[D.WINNER])} won. Your ${b[B.STAKE]} points live there now`, 3); }
    this.show({ id: d[D.ID], open, left: Math.max(0, (betsClose(d) - now) / 1000), total: (betsClose(d) - d[D.T0]) / 1000 + 2, a: side(0), b: side(1), won, broke: open && !b && me[P.PTS] < 1, step: BET.step, max: BET.max, points: me[P.PTS], hunting: me[P.ST] === ST.HUNT && m.ph === PHASE.HUNT });
  }
  place(duel, side) { const { session: s, audio, ui } = this.G, b = (s.m.B || []).find(b => b[B.DUEL] === duel && b[B.WHO] === s.id), more = b && b[B.SIDE] !== side ? 1 : Math.min(BET.max - (b?.[B.STAKE] || 0), s.me[P.PTS]); if (more <= 0) { audio.play('error'); ui.toast(s.me[P.PTS] < 1 ? 'You have no points to bet' : `${BET.max} points is the limit`, 1.6); return; } audio.play('coins', { gain: 0.8 }); s.send('bet', duel, side); }
}
