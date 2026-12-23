// The referee. Runs on one player's computer (the host) and writes the shared match state `m`, which everybody else only reads.
// Pure logic with an injected clock, so tools/sim.mjs can play hundreds of matches in Node.
import { PHASE, DEFAULTS, SCORE, DISPUTE_WINDOW, DISPUTE_EARLY, DISPUTE_MAX, DUEL, MAX_SNIPERS, VERSION } from './config.js';
import { SPECIES, PART, worth } from '../animals/species.js';
import { merge, deal, AUGMENT_BY_ID } from './augments.js';
import { KITS, KIT_BY_ID, BOT_KITS } from './kits.js';
import { BOT_NAMES } from '../bots/sniperBot.js';

/** Columns of a player row in m.P */
export const P = { ID: 0, NAME: 1, LOOK: 2, BOT: 3, PTS: 4, ST: 5, NEST: 6, AUG: 7, KIT: 8 };
/** What a player is doing (P.ST) */
export const ST = { HUNT: 0, GULAG: 1, BENCH: 2, AWAY: 3, PREY: 4 };
/** Columns of a duel row in m.D */
export const D = { ID: 0, A: 1, B: 2, GAP: 3, SEED: 4, T0: 5, OVER: 6, WINNER: 7, POT: 8 };
export const AWARDS = [['Marksman', 'most hits'], ['Copy editor', 'shot the most copies'], ['Mailman', 'longest hit'], ['Atmospheric', 'most bullets sent into nature'], ['Loudest animal', 'could not shut up'], ['Gulag resident', 'most duels'], ['Last one standing', 'survived longest'], ['Head doctor', 'most head shots'], ['Pacifist', 'fired the fewest shots']];
export const FINAL_CAM = 4200, DISPUTE_LAG = 1700;
/** ms. A browser that loads something big says nothing for a few seconds. Only who stays silent for longer than this has left; who closes the page is gone at once. */
export const GONE = 12000;

export class MatchHost {
  /** @param o { now(): match clock in ms, rnd(): 0..1, map, id: my own player id, m: state to continue after the old host left } */
  constructor({ now, rnd = Math.random, map, id, m = null, settings = {} }) {
    this.now = now; this.rnd = rnd; this.map = map; this.id = id; this.players = new Map(); this.silent = new Map(); this.before = new Map(); this.dirty = true; this.reset();
    this.m = m || { v: VERSION, id: Math.floor(rnd() * 1e6), ph: PHASE.LOBBY, a: now(), z: 0, o: { ...DEFAULTS, ...settings }, r: -1, R: 0, y: null, O: [], sp: -1, vr: 0, P: [], D: [], K: null, S: null, A: null, q: [] };
    if (m && m.ph !== PHASE.LOBBY) { this.used = new Set(m.O); this.base = Object.fromEntries(m.P.map(p => [p[P.ID], p[P.PTS]])); }
  }
  reset() { this.claims = new Map(); this.acks = new Map(); this.good = []; this.skips = new Set(); this.killAt = 0; this.base = {}; this.used = new Set(); this.stats = {}; this.roundHits = {}; this.rolls = {}; }
  row(id) { return this.m.P.find(p => p[P.ID] === id); }
  stat(id) { return this.stats[id] ||= { shots: 0, hits: 0, heads: 0, wrong: 0, miss: 0, far: 0, talk: 0, duels: 0, best: 0 }; }
  get humans() { return [...this.players.values()].filter(p => p.online !== false); }
  phase(ph, ms) { const m = this.m; m.ph = ph; m.a = Math.round(this.now()); m.z = ms ? m.a + Math.round(ms) : 0; this.skips.clear(); this.dirty = true; }
  set(id, k, v) { const r = this.row(id); if (r && r[k] !== v) { r[k] = v; this.dirty = true; } }

  /** Who is here right now: [{id, name, look, online}]. Call before tick(). */
  sync(list) {
    const t = this.now(); this.players = new Map(list.map(p => [p.id, p])); for (const p of list) if (p.online !== false) this.silent.delete(p.id); else if (!this.silent.has(p.id)) this.silent.set(p.id, t); const m = this.m; if (m.ph === PHASE.LOBBY) return;
    for (const p of list) { const r = this.row(p.id); if (!r) { if (p.online !== false) this.join(p); } else if (r[P.ST] === ST.AWAY && p.online !== false) { r[P.ST] = m.y === p.id ? ST.PREY : [ST.BENCH, ST.GULAG].includes(this.before.get(p.id)) && m.ph === PHASE.HUNT ? ST.BENCH : ST.HUNT; if (r[P.NEST] < 0 && m.y !== p.id) r[P.NEST] = this.freeNest(); this.dirty = true; } else if (p.name && r[P.NAME] !== p.name) { const n = this.named(p.id, p.name); if (r[P.NAME] !== n) { r[P.NAME] = n; this.dirty = true; } } }
    for (const r of m.P) if (!r[P.BOT] && r[P.ST] !== ST.AWAY) { const p = this.players.get(r[P.ID]); if (!p || (p.online === false && t - this.silent.get(p.id) > GONE)) this.leave(r); }
  }
  /** Two people called the same would be hard to tell apart: the second one gets a number. */
  named(id, name) { const n = name || 'Hunter', taken = new Set(this.m.P.filter(r => r[P.ID] !== id).map(r => r[P.NAME])); let k = 2; if (!taken.has(n)) return n; while (taken.has(n + ' ' + k)) k++; return n + ' ' + k; }
  join(p) { const m = this.m; if (m.P.length > MAX_SNIPERS + 5) return; m.P.push([p.id, this.named(p.id, p.name), p.look | 0, 0, 0, ST.HUNT, this.freeNest(), [], KITS[Math.floor(this.rnd() * KITS.length)].id]); this.base[p.id] = 0; if (m.q.length) { m.q.push(p.id); m.R = m.q.length; } this.dirty = true; }
  freeNest() { const taken = new Set(this.m.P.map(r => r[P.NEST])); for (const n of this.map.nestOrder(10, this.m.vr)) if (!taken.has(n)) return n; return this.map.nestOrder(10, this.m.vr)[Math.floor(this.rnd() * 10)]; }
  leave(r) { this.before.set(r[P.ID], r[P.ST]); r[P.ST] = ST.AWAY; r[P.NEST] = -1; this.dirty = true; const id = r[P.ID]; for (const d of this.m.D) if (!d[D.OVER] && (d[D.A] === id || d[D.B] === id)) this.duelEnd(d[D.ID], d[D.A] === id ? d[D.B] : d[D.A]); if (this.m.y === id && [PHASE.PICK, PHASE.HIDE, PHASE.HUNT].includes(this.m.ph)) this.finishHunt('left'); }

  // ---- match ---------------------------------------------------------------------------------------------------------------------
  settings(o) { if (this.m.ph === PHASE.LOBBY) { this.m.o = { ...this.m.o, ...o }; this.dirty = true; } }
  start() {
    const m = this.m, o = m.o, hs = this.humans; if (!hs.length || m.ph !== PHASE.LOBBY && m.ph !== PHASE.PODIUM) return false; this.reset(); m.id = Math.floor(this.rnd() * 1e6); m.vr = 0; m.D = []; m.K = m.S = m.A = null; m.r = -1;
    m.P = []; for (const p of hs.slice(0, MAX_SNIPERS + 1)) m.P.push([p.id, this.named(p.id, p.name), p.look | 0, 0, 0, ST.HUNT, -1, [], '']); const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    this.names = shuffle([...BOT_NAMES]); this.fillBots(); const ids = shuffle(hs.map(p => p.id)); m.q = []; for (let l = 0; l < o.laps; l++) { if (ids.length > 1) m.q.push(...ids); else { const b = m.P.filter(r => r[P.BOT]).map(r => r[P.ID]); m.q.push(ids[0], b[0], ids[0], b[1 % b.length]); } } m.R = m.q.length; this.kitted = new Set(); this.phase(PHASE.KIT, (o.kitSeconds || 18) * 1000); return true;
  }
  /** Bots man the empty nests; they go as soon as friends turn up. */
  fillBots() { const m = this.m, here = m.P.filter(r => !r[P.BOT] && r[P.ST] !== ST.AWAY).length, want = m.o.bots === false ? (here < 2 ? 1 : 0) : Math.max(here < 2 ? 1 : 0, m.o.minSnipers + 1 - here); let bots = m.P.filter(r => r[P.BOT]); while (bots.length > want) { const b = bots.pop(); if (m.q.slice(m.r).includes(b[P.ID])) break; m.P.splice(m.P.indexOf(b), 1); } let i = 0; while (bots.length < want && i < 12) { const id = 'bot' + i++; if (this.row(id)) continue; const b = [id, (this.names ||= [...BOT_NAMES])[i % BOT_NAMES.length], i - 1, 1, 0, ST.HUNT, -1, [], BOT_KITS[i % BOT_KITS.length]]; m.P.push(b); bots.push(b); } }
  nextRound() {
    const m = this.m; m.r++; while (m.r < m.q.length) { const r = this.row(m.q[m.r]); if (r && r[P.ST] !== ST.AWAY) break; m.r++; } m.R = m.q.length; if (m.r >= m.q.length) { this.podium(); return; }
    this.fillBots(); m.y = m.q[m.r]; m.sp = -1; m.K = m.S = null; m.D = []; this.claims.clear(); this.acks.clear(); this.good = []; this.killAt = 0; this.deadAt = 0; this.camped = 0; this.tough = false; this.roundHits = {}; this.base = Object.fromEntries(m.P.map(p => [p[P.ID], p[P.PTS]]));
    m.O = this.dealSpecies(); const snipers = m.P.filter(r => r[P.ID] !== m.y && r[P.ST] !== ST.AWAY); const nests = this.map.nestOrder(Math.min(10, Math.max(3, snipers.length)), m.vr).slice(); for (let i = nests.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [nests[i], nests[j]] = [nests[j], nests[i]]; } snipers.forEach((r, i) => { r[P.NEST] = nests[i % nests.length]; r[P.ST] = ST.HUNT; }); const y = this.row(m.y); y[P.NEST] = -1; y[P.ST] = ST.PREY; this.phase(PHASE.PICK, m.o.pickSeconds * 1000);
  }
  /** Four animals nobody has seen in this match yet: one big, one small, two in between, all with different tricks. Big ones are rarer on purpose, and better. */
  dealSpecies() {
    const big = s => s.size === 'large' || s.size === 'huge', out = [], take = f => {
      let p = SPECIES.filter(s => !s.off && f(s) && !this.used.has(s.index)); if (p.length < 3) { for (const s of SPECIES) if (f(s)) this.used.delete(s.index); p = SPECIES.filter(s => !s.off && f(s)); }
      p = p.filter(s => !out.includes(s)); const q = p.filter(s => !out.some(o => o.ability.verb === s.ability.verb)), L = q.length ? q : p, s = L[Math.floor(this.rnd() * L.length)]; out.push(s); this.used.add(s.index); };
    take(big); take(this.rnd() < 0.55 ? s => s.size === 'tiny' : s => s.size === 'small'); take(s => s.size === 'medium'); take(s => s.size === 'medium' || s.size === 'small');
    for (let i = 3; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out.map(s => s.index);
  }
  podium() { const m = this.m; m.y = null; m.A = this.awards(); this.phase(PHASE.PODIUM, m.o.podiumSeconds * 1000); }
  lobby() { const m = this.m; m.y = null; m.P = []; m.D = []; m.q = []; m.r = -1; m.K = m.S = m.A = null; this.phase(PHASE.LOBBY); }

  tick() {
    const m = this.m, t = this.now(); if (m.ph === PHASE.LOBBY) return; const here = this.humans; if (!here.length) return; const all = here.every(p => this.skips.has(p.id));
    switch (m.ph) {
      case PHASE.KIT: if (t >= m.z) { for (const r of m.P) if (!KIT_BY_ID[r[P.KIT]]) r[P.KIT] = KITS[Math.floor(this.rnd() * KITS.length)].id; this.nextRound(); } break;
      case PHASE.PICK: if (m.sp < 0 && t >= m.z) this.pick(m.y, Math.floor(this.rnd() * 4)); if (m.sp >= 0 && t >= m.z) this.phase(PHASE.HIDE, m.o.hideSeconds * 1000); break;
      case PHASE.HIDE: if (t >= m.z) this.phase(PHASE.HUNT, m.o.huntSeconds * 1000); break;
      case PHASE.HUNT: if (this.deadAt && !this.killAt && t > this.deadAt + 1500) this.killAt = t; if (this.killAt && t >= this.killAt + DISPUTE_WINDOW * 1000 + 400) this.finishHunt('shot'); else if (!this.killAt && t >= m.z) this.finishHunt('time'); break;
      case PHASE.SHOWDOWN: if (!m.D.some(d => !d[D.OVER])) this.result(); break;
      case PHASE.RESULT: if (t >= m.z || all) this.nextRound(); break;
      case PHASE.PODIUM: if (t >= m.z || all) this.lobby(); break;
    }
    for (const d of m.D) if (!d[D.OVER] && this.row(d[D.A])?.[P.BOT] && this.row(d[D.B])?.[P.BOT] && t > d[D.T0] + (m.ph === PHASE.SHOWDOWN ? 600 : 9000)) this.duelEnd(d[D.ID], this.rnd() < 0.5 ? d[D.A] : d[D.B]); // two bots settle it among themselves
    for (const d of m.D) if (!d[D.OVER] && t > d[D.T0] + (DUEL.rageSeconds + 3 + DUEL.seconds + 30) * 1000) this.duelEnd(d[D.ID], this.rnd() < 0.5 ? d[D.A] : d[D.B]); // nobody reported: toss a coin
  }

  /** Something a player (or a bot) did. */
  event(from, type, a) {
    const m = this.m, r = this.row(from);
    switch (type) {
      case 'pick': if (from === m.y) this.pick(from, a[0] | 0); break;
      case 'aug': if (r && AUGMENT_BY_ID[a[0]] && [PHASE.PICK, PHASE.HIDE].includes(m.ph) && this.rolls[from] !== m.r) { this.rolls[from] = m.r; if (!r[P.AUG].includes(a[0])) { r[P.AUG] = [...r[P.AUG], a[0]].slice(-8); this.dirty = true; } } break;
      case 'kit': if (r && KIT_BY_ID[a[0]]) { this.set(from, P.KIT, a[0]); if (a[1] && m.ph === PHASE.KIT) { (this.kitted ||= new Set()).add(from); if (this.humans.every(p => this.kitted.has(p.id))) { m.z = Math.round(Math.min(m.z, this.now() + 900)); this.dirty = true; } } } break;
      case 'camp': if (from === m.y && m.ph === PHASE.HUNT) this.camped = Math.max(this.camped || 0, Math.min(m.o.huntSeconds, +a[0] || 0)); break;
      case 'skip': this.skips.add(from); break;
      case 'nest': if (r && !m.P.some(q => q[P.NEST] === a[0]) && this.map.nests[a[0]]) this.set(from, P.NEST, a[0]); break;
      case 'shot': if (r) this.stat(from).shots++; break;
      case 'miss': if (r) { this.stat(from).miss += Math.min(50, +a[1] || 0); } break;
      case 'wrong': if (r && m.ph === PHASE.HUNT) { this.stat(from).wrong++; this.add(from, SCORE.wrongAnimal); } break;
      case 'talk': if (m.ph === PHASE.HUNT) { this.stat(m.y).talk++; for (const p of m.P) if (p[P.ST] === ST.HUNT && p[P.AUG].includes('snitch')) this.add(p[P.ID], merge(p[P.AUG]).talkPay); } break;
      case 'hit': this.claims.set(from + ':' + a[0], { by: from, shot: a[0], t: +a[1] || this.now(), part: PART[a[2]] ? a[2] : 'body', dist: +a[3] || 0, gold: a[4] | 0, rico: a[5] | 0, dmg: +a[6] || 1 }); this.settle(from + ':' + a[0]); break;
      case 'ack': { const k = a[0] + ':' + a[1]; this.acks.set(k, { ok: !!a[2], why: a[3], hp: a[4] | 0, dead: !!a[5], took: a[6] | 0 }); if (a[2] && a[4] > 2) this.tough = true; if (a[5]) this.deadAt = this.now(); this.settle(k); break; }
      case 'gone': if (from === m.y || a[0]) { if (!this.killAt && m.ph === PHASE.HUNT) { this.killAt = this.now(); const last = this.good.at(-1); m.K = last ? [last.by, last.shot, last.part, Math.round(last.dist)] : null; this.dirty = true; } } break; // the donkey finally fell over
      case 'dend': this.duelEnd(a[0], a[1], from); break;
    }
  }
  add(id, pts) { const r = this.row(id); if (r) { r[P.PTS] = Math.max(0, r[P.PTS] + Math.round(pts)); this.dirty = true; } }
  pick(id, i) { const m = this.m; if (m.ph !== PHASE.PICK || m.sp >= 0 || !(i >= 0 && i < 4)) return; m.sp = m.O[i]; m.z = Math.round(Math.max(this.now() + 700, Math.min(m.z, m.a + 7000))); this.dirty = true; } // a moment for the others to finish choosing their augments

  settle(key) {
    const c = this.claims.get(key), k = this.acks.get(key), m = this.m; if (!c || !k || c.done) return; c.done = true; const Z = PART[c.part], hurts = Z.kill || Z.dmg * c.dmg >= 1, kill = this.good.at(-1), late = hurts && !k.ok && k.why === 'dead' && !!this.killAt && !!kill && kill.by !== c.by && Math.abs(kill.t - c.t) <= DISPUTE_WINDOW * 1000; /* two bullets at the same moment, one of them a blink too late */ if (!k.ok && !late) return; const r = this.row(c.by); if (!r) return; const sp = SPECIES[m.sp], x = merge(r[P.AUG]), st = this.stat(c.by), head = c.part === 'head' || c.part === 'eye', took = late ? kill.took || 1 : k.took;
    let pts = worth(sp, c.part, took) * (head ? x.head : 1) * (this.good.length ? 1 : x.first) * x.points * (c.gold ? 5 : 1) * (c.rico ? x.bounce : 1) * (k.dead ? x.final : 1); if (!took && !late) { this.add(c.by, pts); return; } /* a tail, an ear, a leg: a few points and nothing to argue about */
    st.hits++; if (head) st.heads++; st.far = Math.max(st.far, c.dist); this.roundHits[c.by] = (this.roundHits[c.by] || 0) + 1; if (c.dist >= SCORE.longShotM) pts += SCORE.longShot; if (k.dead) pts += SCORE.finalHit; pts = Math.round(pts); this.add(c.by, pts); const g = { by: c.by, shot: c.shot, t: c.t, pts, part: c.part, dist: c.dist, took };
    if (k.dead && !this.killAt) { this.killAt = this.now(); m.K = [c.by, c.shot, c.part, Math.round(c.dist)]; this.dirty = true; }
    const last = k.dead || this.killAt, other = m.o.gulag && m.ph === PHASE.HUNT /* news from somebody with a slow line may come when the round is long over */ && (last || m.D.length < DISPUTE_MAX) && [...this.good].reverse().find(h => h.by !== c.by && !h.used && Math.abs(h.t - c.t) <= (last ? DISPUTE_WINDOW : DISPUTE_EARLY[this.tough ? 1 : 0]) * 1000 && this.row(h.by)?.[P.ST] === ST.HUNT); this.good.push(g); if (other && r[P.ST] === ST.HUNT) this.dispute(other, g);
  }
  /** Two hits at the same moment: the points go into the pot, both hunters go to the gulag. */
  dispute(h1, h2) { const m = this.m; h1.used = h2.used = true; this.add(h1.by, -h1.pts); this.add(h2.by, -h2.pts); this.set(h1.by, P.ST, ST.GULAG); this.set(h2.by, P.ST, ST.GULAG); this.stat(h1.by).duels++; this.stat(h2.by).duels++; const t0 = Math.round(this.now() + (this.killAt ? DISPUTE_WINDOW * 1000 + FINAL_CAM : DISPUTE_LAG)); m.D.push([Math.max(m.r * 100, ...m.D.map(d => d[D.ID])) + 1 /* unique in the match, also when somebody else becomes the host */, h1.by, h2.by, Math.round(Math.abs(h1.t - h2.t)), Math.floor(this.rnd() * 1e6), t0, 0, null, h1.pts + h2.pts]); this.dirty = true; this.onDuel?.(m.D.at(-1)); }
  duelEnd(id, winner) { const m = this.m, d = m.D.find(d => d[D.ID] === id); if (!d || d[D.OVER] || (winner !== d[D.A] && winner !== d[D.B])) return; const loser = winner === d[D.A] ? d[D.B] : d[D.A]; d[D.OVER] = 1; d[D.WINNER] = winner; const w = this.row(winner), l = this.row(loser); if (w && w[P.ST] === ST.GULAG) w[P.ST] = ST.HUNT; if (l && l[P.ST] === ST.GULAG) l[P.ST] = ST.BENCH; this.add(winner, d[D.POT] + SCORE.duelBonus * merge(w?.[P.AUG]).duelPay); this.dirty = true; }

  finishHunt(why) {
    const m = this.m, t = this.killAt || this.now(), hunted = m.ph === PHASE.HUNT || this.killAt; const sec = hunted ? Math.max(0, Math.min(m.o.huntSeconds, (t - m.a) / 1000)) : 0, sp = SPECIES[m.sp]; const died = why === 'shot'; if (sp && hunted) { this.add(m.y, Math.max(0, sec - (this.camped || 0)) * sp.pps + (why === 'time' ? SCORE.surviveBonus : 0)); this.stat(m.y).best = Math.max(this.stat(m.y).best, sec); }
    this.last = { sec: Math.round(sec * 10) / 10, why: died ? 1 : why === 'time' ? 0 : 2 }; if (m.D.some(d => !d[D.OVER])) this.phase(PHASE.SHOWDOWN, 60000); else this.result();
  }
  result() { const m = this.m; let n = m.r + 1; while (n < m.q.length && this.row(m.q[n])?.[P.ST] === ST.AWAY) n++; m.S = [this.last?.sec || 0, this.last?.why || 0, m.P.map(r => [r[P.ID], r[P.PTS] - (this.base[r[P.ID]] || 0), this.roundHits[r[P.ID]] || 0]), m.q[n] || null]; const fromShowdown = m.ph === PHASE.SHOWDOWN; this.phase(PHASE.RESULT, m.o.resultSeconds * 1000 + (fromShowdown ? 3400 : m.K ? FINAL_CAM : 0)); }   // time for the last replay, or for the winner of the duel to celebrate
  awards() { const m = this.m, ids = m.P.filter(r => r[P.ST] !== ST.AWAY || r[P.PTS] > 0).map(r => r[P.ID]), out = [], used = new Set(); const top = (i, f, min, low) => { let b = null, bv = low ? 1e9 : min; for (const id of ids) { if (used.has(id)) continue; const v = f(this.stat(id)); if (low ? v < bv && this.stat(id).shots > 0 : v > bv) { bv = v; b = id; } } if (b) { used.add(b); out.push([i, b, Math.round(bv * 10) / 10]); } }; top(4, s => s.talk, 4); top(1, s => s.wrong, 1); top(5, s => s.duels, 0); top(2, s => s.far, 100); top(7, s => s.heads, 1); top(3, s => s.shots - s.hits, 7); top(6, s => s.best, 20); top(0, s => s.hits, 0); if (out.length < 4) top(8, s => s.shots, 0, true); return out.slice(0, 5); }
}
/** Three augments to choose from, for one player and round. */
export const dealAugments = (row, round, rnd) => deal(row?.[P.AUG] || [], round, rnd);
