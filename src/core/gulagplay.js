// Disputes: tantrum, duel, waiting on the bench. Also the seat in the crowd for everybody else when the hunt is already over.
import { hatOf } from './outfit.js';
import { skinNo } from '../shop/skins.js';
import { PHASE, DUEL } from './config.js';
import { P, ST, D, FINAL_CAM, modsOf } from './match.js';
import { trouble } from './count.js';

export class GulagPlay {
  constructor(G) { this.G = G; this.g = null; this.cur = null; this.done = new Set(); this.told = new Map(); this.loading = null; this.again = 0; }
  /** Download the gulag and get the graphics card ready for it, once, in the background: in the lobby, or while everybody is choosing. A failed download is tried again later. */
  load() {
    const { renderer, pipeline, audio, stage } = this.G; if (this.loading || performance.now() < this.again) return this.loading;
    return this.loading = import('../gulag/gulag.js').then(async M => { this.g ||= await M.createGulag({ renderer, pipeline, audio, quality: this.G.quality, loadAnimal: (id, o) => stage.loadAnimal(id, { quality: 'low', ...o }) }); await this.g.preload?.(); await this.g.warm?.(this.G.session?.look); }).catch(e => { console.warn('gulag', e); this.loading = null; this.again = performance.now() + 12000; });
  }
  get active() { return !!this.cur; }
  reset() { if (this.cur) this.finish(); this.done.clear(); this.told.clear(); }
  /** Which duel concerns me right now? */
  pick(m, me) { for (const d of m.D) { if (d[D.OVER] || this.done.has(d[D.ID])) continue; if (d[D.A] === me || d[D.B] === me) return d; } if (m.ph === PHASE.SHOWDOWN && !this.G.finalCam) for (const d of m.D) if (!d[D.OVER] && !this.done.has(d[D.ID]) && !(this.G.session.isBot(d[D.A]) && this.G.session.isBot(d[D.B]))) return d; return null; }

  /** Say it out loud: two people hit at the same moment, and later who won. */
  news(m) {
    const { ui, session: s } = this.G; for (const d of m.D) { const [a, b] = [d[D.A], d[D.B]], k = this.told.get(d[D.ID]) || 0, mine = a === s.id || b === s.id;
      if (!k) { this.told.set(d[D.ID], 1); ui.feed({ kind: 'dispute', me: mine, text: `${s.name(a)} and ${s.name(b)} hit at the same moment` }); if (mine) ui.toast(`${s.name(a === s.id ? b : a)} hit at the same moment. This has to be settled`, 2.4); }
      if (d[D.OVER] && k < 2) { this.told.set(d[D.ID], 2); if (!mine) ui.feed({ kind: 'gulag', who: s.name(d[D.WINNER]), text: 'won the duel' }); } } }

  update(dt) {
    const { session: s, ui, input: I, camera } = this.G, m = s.m, now = s.now(); if (!m) return; const c = this.cur; this.news(m);
    if (!c) { const d = this.pick(m, s.id); if (d && !this.g) this.load(); if (d && now >= d[D.T0] && this.g) this.start(d); return; }
    const d = m.D.find(q => q[D.ID] === c.id), g = this.g; if (!d) { this.finish(); return; } if (d[D.OVER] && c.phase !== 'over' && c.phase !== 'end') { c.phase = 'over'; c.t = 2.6; c.winner = d[D.WINNER]; } // decided elsewhere (somebody left)
    if (c.phase === 'over') { c.t -= dt; if (c.t <= 0) { this.finish(); return; } }
    c.wait = g.loading ? (c.wait || 0) + dt : 0; if (c.wait > 14) { if (c.phase === 'rage') { c.wait = 0; this.duel(c); } else if (c.phase === 'duel') this.coin(c); }   // a download that never ends must not end the evening
    if (c.phase === 'duel') { const st = s.net.peers; for (const side of ['a', 'b']) { if (side === c.side) continue; const id = c[side].id, bot = s.isBot(id), src = bot ? st.get(c[side === 'a' ? 'b' : 'a'].id)?.state.df : st.get(id)?.state.d; if (src && src[0] === c.id && src !== c['r' + side]) { c['r' + side] = src; g.setRemote(side, src.slice(1)); } } }
    if (c.side) { const k = I.locked || I.free; g.input({ dx: k ? I.dx : 0, dy: k ? I.dy : 0, mx: k ? (I.key('KeyD', 'ArrowRight') ? 1 : 0) - (I.key('KeyA', 'ArrowLeft') ? 1 : 0) : 0, mz: k ? (I.key('KeyW', 'ArrowUp') ? 1 : 0) - (I.key('KeyS', 'ArrowDown') ? 1 : 0) : 0, sprint: I.key('ShiftLeft', 'ShiftRight'), crouch: I.key('KeyC', 'ControlLeft'), fire: k && I.clicked, reload: I.pressed('KeyR') }); }
    g.update(dt); if (c.phase !== 'rage') { const h = g.hud || {}; ui.hud({ role: 'gulag', names: c.side ? { me: c[c.side].name, foe: c[c.side === 'a' ? 'b' : 'a'].name } : { a: c.a.name, b: c.b.name }, hpMe: h.hpMe, hpFoe: h.hpFoe, ammo: h.ammo, mag: DUEL.mag, time: h.time, countdown: h.countdown, message: g.loading && c.phase === 'duel' ? 'Unlocking the gulag' : h.message, spectator: !c.side, locked: I.locked || I.free || !c.side, crosshair: h.crosshair }); }
  }
  start(d) {
    const { session: s, ui, audio, cam } = this.G, info = id => { const r = s.m.P.find(r => r[P.ID] === id); return { id, name: r?.[P.NAME] || '?', look: r?.[P.LOOK] | 0, bot: !!r?.[P.BOT], hat: hatOf(s.m, id), skin: skinNo(r?.[P.WEAR]?.[1]) }; }; const a = info(d[D.A]), b = info(d[D.B]), side = a.id === s.id ? 'a' : b.id === s.id ? 'b' : null; const c = this.cur = { id: d[D.ID], a, b, side, phase: 'rage', gap: d[D.GAP], seed: d[D.SEED] }, late = (s.now() - d[D.T0]) / 1000; if (cam.active || cam.waiting) cam.skip(); this.G.sniper.end(); ui.hud(null); ui.caption(null); audio.ambience('off'); if (late > 3) { this.duel(c); return; }   // it has long begun: straight to the pistols
    const show = cue => ui.screen('dispute', { a: a.name, b: b.name, gapMs: c.gap, cue, me: side || undefined }); show(null); this.g.playRage({ a: { name: a.name, look: a.look, hat: a.hat }, b: { name: b.name, look: b.look, hat: b.hat }, gapMs: c.gap, seed: c.seed, onCue: name => { if (c !== this.cur) return; clearInterval(c.timer); if (name === 'stare') show({ a: 'That was mine.', b: 'That was mine.' }); else if (name === 'tantrum') { let k = c.seed % 8; show(k); c.timer = setInterval(() => { if (this.cur !== c || c.phase !== 'rage') clearInterval(c.timer); else show(++k % 8); }, 1150); } else if (name === 'silence') show({ a: '...', b: '...' }); else if (name === 'trapdoor') show({ a: 'Oh.', b: 'No.' }); else if (name === 'fall' || name === 'end') show(null); }, onDone: () => { if (this.cur === c && c.phase === 'rage') this.duel(c); } })?.catch?.(e => { console.warn('gulag, tantrum:', e); if (this.cur === c && c.phase === 'rage') this.duel(c); });
  }
  /** The gulag did not open. Nobody has to wait for it. The same coin on every computer. */
  coin(c) { const { session: s, ui } = this.G; if (this.cur !== c || c.phase === 'over') return; trouble('gulag-se-nenacetl'); c.phase = 'over'; c.t = 2; c.winner = c[c.seed & 1 ? 'a' : 'b'].id; ui.toast(`The gulag is closed today. A coin says ${s.name(c.winner)}`, 3.5); if (c.side) s.send('dend', c.id, c.winner); }
  duel(c) {
    const { session: s, ui, audio } = this.G; c.phase = 'duel'; ui.screen(null); const foe = c.side ? c[c.side === 'a' ? 'b' : 'a'] : null, me = c.side ? s.me : null, mods = modsOf(s.m, me); if (c.side) this.G.input.active = true; const sideNo = c.side === 'b' ? 1 : 0;
    this.g.startDuel({ me: c.side, a: c.a, b: c.b, foeBot: foe?.bot ? s.m.o.botSkill : null, mods: { duelHp: mods.duelHp }, seed: c.seed, onState: arr => { if (c.side) s.net.set({ d: [c.id, ...arr] }); }, onFoeState: arr => { if (foe?.bot) s.net.set({ df: [c.id, ...arr] }); }, onEvent: e => { if (c.side) s.send('duel', c.id, sideNo, e); }, onResult: r => { if (this.cur !== c || c.phase !== 'duel') return; c.phase = 'over'; c.t = 3.4; c.winner = c[r.winner].id; if (c.side) s.send('dend', c.id, c.winner); } })?.catch?.(e => { console.warn('gulag, duel:', e); this.coin(c); });
  }
  event(from, a) { const c = this.cur; if (c && a[0] === c.id && from !== this.G.session.id) this.g.remoteEvent(a[2], a[1] ? 'b' : 'a'); }
  finish() {
    const { session: s, ui, audio, sniper } = this.G, c = this.cur; if (!c) return; clearInterval(c.timer); this.cur = null; this.done.add(c.id); this.g?.stop(); ui.hud(null); ui.screen(null); s.net.set({ d: null, df: null }); audio.ambience('forest'); this.G.camera.near = 0.08; const m = s.m; if (m?.ph === PHASE.RESULT) this.G.result?.(); if (!c.side || !m) return; const won = c.winner === s.id, st = s.me?.[P.ST], hunting = m.ph === PHASE.HUNT; ui.feed({ kind: 'gulag', me: true, text: won ? 'won the duel, back to the nest' : 'lost the duel' }); if (hunting && (st === ST.HUNT || (won && st !== ST.BENCH))) { sniper.begin(); this.G.phaseUi(); } else if (hunting) this.G.bench();   // what the referee says counts
  }
  /** Draws the gulag instead of the forest. */
  render(dt) { this.g.render(dt); }
}
