// Everything the host plays on behalf of others: bot snipers, a bot as the animal, the wildlife. Fixed small steps, no drawing.
import { PHASE, ACT, LAG } from './config.js';
import { P, ST, D, dealAugments } from './match.js';
import { merge } from './augments.js';
import { SPECIES } from '../animals/species.js';
import { AnimalController, encodeState } from '../animals/controller.js';
import { SniperBot } from '../bots/sniperBot.js';
import { PreyBot } from '../bots/preyBot.js';
import { Wildlife } from '../bots/wildlife.js';
import { simpleTarget } from '../bots/target.js';
import { ShotSim, packShot } from '../sniper/ballistics.js';

export class HostSim {
  /** @param o { map, host: MatchHost, rnd, emit(fromId, type, ...data): announce a bot's action to everybody (the host hears it too) } */
  constructor({ map, host, rnd = Math.random, emit }) { this.map = map; this.host = host; this.rnd = rnd; this.emit = emit; this.bots = new Map(); this.flying = []; this.prey = null; this.wild = null; this.key = ''; this.clouds = []; this.acc = 0; this.shotNo = 1; this.duels = []; }
  /** Called when a phase begins (also right after taking over as host). */
  enter() {
    const m = this.host.m, now = this.host.now(), rnd = this.rnd; if (m.ph === PHASE.PICK) { this.bots.clear(); this.flying = []; this.prey = null; this.callAt = 0; this.clouds = []; this.duels = []; this.wild = m.o.wildlife ? new Wildlife({ map: this.map, like: m.O.map(i => SPECIES[i].id), rnd }) : null; this.pickAt = now + 1800 + rnd() * 2500; }
    if (m.ph === PHASE.PICK || m.ph === PHASE.HIDE || m.ph === PHASE.HUNT) for (const r of m.P) if (r[P.BOT] && r[P.ID] !== m.y && !this.bots.has(r[P.ID]) && r[P.NEST] >= 0) { if (m.o.augments && m.ph === PHASE.PICK) { const a = dealAugments(r, m.r, rnd).filter(a => !['thermal', 'golden', 'curve', 'relocate', 'zoologist'].includes(a))[0]; if (a) this.host.event(r[P.ID], 'aug', [a]); } this.bots.set(r[P.ID], new SniperBot({ id: r[P.ID], nest: this.map.nests[r[P.NEST]], map: this.map, skill: m.o.botSkill, mods: { ...merge(r[P.AUG]), steer: 0 }, rnd })); }
    if (m.ph === PHASE.HIDE && this.isBot(m.y)) this.spawnPrey(); if (m.ph === PHASE.HUNT && this.isBot(m.y) && !this.prey) this.spawnPrey();
  }
  isBot(id) { return !!this.host.row(id)?.[P.BOT]; }
  spawnPrey() { const m = this.host.m, sp = SPECIES[m.sp], n = m.P.filter(r => r[P.ST] === ST.HUNT).length, c = new AnimalController(sp, this.map, { snipers: n, rnd: this.rnd }); const a = this.rnd() * 6.283; c.spawn(Math.cos(a) * 5, Math.sin(a) * 5, this.rnd() * 6.283); const nests = m.P.filter(r => r[P.NEST] >= 0).map(r => this.map.nests[r[P.NEST]]); this.prey = { c, bot: new PreyBot({ ctl: c, map: this.map, nests, skill: m.o.botSkill, rnd: this.rnd }) }; }

  /** @param remote {sp, state, vx, vz, clones} the hunted player's animal as the host sees it, when a person plays it */
  update(dt, remote) {
    const m = this.host.m, key = m.id + ':' + m.r + ':' + m.ph; if (key !== this.key) { this.key = key; this.enter(); }
    if (m.ph === PHASE.PICK && m.sp < 0 && this.isBot(m.y) && this.host.now() > this.pickAt) this.host.event(m.y, 'pick', [Math.floor(this.rnd() * 4)]);
    if (![PHASE.HIDE, PHASE.HUNT, PHASE.SHOWDOWN].includes(m.ph)) { if (m.ph === PHASE.PICK) this.wild?.update(Math.min(dt, 0.05), this.host.now()); return; }
    this.acc = Math.min(0.2, this.acc + dt); while (this.acc >= 1 / 30) { this.acc -= 1 / 30; this.step(1 / 30, remote); }
  }
  step(dt, remote) {
    const m = this.host.m, now = this.host.now(), hunt = m.ph === PHASE.HUNT, map = this.map; this.wild?.update(dt, now); this.clouds = this.clouds.filter(c => c.until > now);
    if (this.prey) { const { c, bot } = this.prey; const I = bot.update(dt, hunt ? 'hunt' : 'hide', now); c.update(dt, I, now); for (const e of c.events.splice(0)) this.preyEvent(e); if (hunt && m.o.voice && !c.dead && now > (this.callAt ||= now + 7000 + this.rnd() * 6000)) { this.callAt = now + 9000 + this.rnd() * 9000; const n = 2 + Math.floor(this.rnd() * 3); for (let i = 0; i < n; i++) this.emit(m.y, 'talk', Math.round((0.5 + this.rnd() * 0.5) * 100) / 100, Math.round((0.85 + this.rnd() * 0.4) * 100) / 100, i * 190); this.heard(c.state.x, c.state.z, 0.7); } }
    const live = this.prey ? { sp: this.prey.c.sp, state: this.prey.c.state, vx: Math.sin(this.prey.c.state.yaw) * this.prey.c.state.v, vz: Math.cos(this.prey.c.state.yaw) * this.prey.c.state.v, clones: this.prey.c.clones.map(k => k.state) } : remote; if (!hunt) return;
    const targets = []; if (live?.state && live.state.act !== ACT.DEAD) { targets.push({ id: 'prey', kind: 'prey', sp: live.sp, state: live.state, vx: live.vx, vz: live.vz, now, T: simpleTarget('prey', 'prey', live.sp, live.state).pose() }); (live.clones || []).forEach((s, i) => targets.push({ id: 'c' + i, kind: 'decoy', sp: live.sp, state: s, vx: Math.sin(s.yaw) * s.v, vz: Math.cos(s.yaw) * s.v, now, T: simpleTarget('c' + i, 'decoy', live.sp, s).pose() })); } if (this.wild) for (const w of this.wild.list) { const s = w.c.state; targets.push({ id: w.id, kind: 'decoy', sp: w.sp, state: s, vx: Math.sin(s.yaw) * s.v, vz: Math.cos(s.yaw) * s.v, now, T: simpleTarget(w.id, 'decoy', w.sp, s).pose() }); }
    for (const [id, b] of this.bots) { const r = this.host.row(id); if (!r) { this.bots.delete(id); continue; } if (r[P.ST] !== ST.HUNT) continue; // bots only shoot at what cannot be wildlife once they have looked long enough
      for (const t of targets) if (t.kind === 'decoy' && t.id[0] === 'w' && t.sp.id !== live?.sp.id && this.rnd() < 0.02) b.ignore(t.id);
      const shot = b.update(dt, targets, this.clouds, now); if (shot) { shot.id = this.shotNo++; this.emit(id, 'shot', ...packShot(shot), Math.round(now)); this.flying.push({ sim: new ShotSim(shot, map), t0: now, by: id, bot: b }); } }
    for (let i = this.flying.length - 1; i >= 0; i--) { const f = this.flying[i]; f.sim.advance((now - f.t0) / 1000, targets.map(t => t.T)); if (!f.sim.done) continue; this.flying.splice(i, 1); const R = f.sim.result, h = R.hit; if (h || R.stop) { const q = h || R.stop; this.noise(q.x, q.z); } if (h?.kind === 'prey') this.emit(f.by, 'hit', f.sim.shot.id, Math.round(f.t0 + h.t * 1000), h.part, Math.round(R.range * 10) / 10, 0, R.ricochets); else if (h) { this.emit(f.by, 'wrong', f.sim.shot.id, h.targetId); f.bot.ignore(h.targetId); } }
  }
  /** A bullet landed: the wildlife runs, a bot animal gets nervous. */
  noise(x, z) { this.wild?.scare(x, z); if (this.prey) { const s = this.prey.c.state; this.prey.bot.bang(Math.hypot(s.x - x, s.z - z)); } }
  /** The animal made a sound or did something loud: bots turn their heads. */
  heard(x, z, loud = 0.6) { for (const b of this.bots.values()) b.hint(x, z, 9 - loud * 5); }
  /** Effects of abilities on bots. */
  ability(verb, x, z, extra = {}) { if (verb === 'cloud') this.clouds.push({ x, z, r: extra.r || 5, until: this.host.now() + (extra.seconds || 6) * 1000 }); if (verb === 'roar') for (const b of this.bots.values()) { b.shake = 1.6; b.bolt = Math.max(b.bolt, 1.2); } if (verb === 'trumpet') for (const b of this.bots.values()) b.shake = 3; if (verb === 'dazzle') for (const b of this.bots.values()) if (b.track?.id === 'prey') b.blind = 2; if (verb === 'spit') { const b = [...this.bots.values()].find(b => b.track?.id === 'prey'); if (b) b.blind = 3; } if (['roar', 'trumpet', 'fly', 'leap'].includes(verb)) this.heard(x, z, 0.8); }
  preyEvent(e) { const m = this.host.m; if (e.type === 'ability' || e.type === 'cloud') { this.ability(e.type === 'cloud' ? 'cloud' : e.verb, e.x, e.z, e); this.emit(m.y, 'abil', e.type === 'cloud' ? 'cloud' : e.verb, Math.round(e.x * 10) / 10, Math.round(e.z * 10) / 10, e.r || 0, e.seconds || 0, e.color || 0); } else if (e.type === 'dead' && this.prey.c.usedLastStand) this.emit(m.y, 'gone', 1); }
  /** Someone claims a hit on the bot animal. */
  claim(by, shotId, part) { const c = this.prey?.c; if (!c) return; const r = c.hit(part); this.emit(this.host.m.y, 'ack', by, shotId, r.ok ? 1 : 0, r.why || '', c.hp, r.dead ? 1 : 0); }
  /** What the others need to see of my puppets: aims of the bots, the bot animal, the wildlife. */
  publish() { const o = {}; const q = v => Math.round(v * 100) / 100; o.b = {}; for (const [id, b] of this.bots) o.b[id] = [Math.round(b.yaw * 1000) / 1000, Math.round(b.pitch * 1000) / 1000, b.scoped ? 1 : 0]; if (this.wild) o.w = this.wild.list.map(w => { const s = w.c.state; return [w.sp.index, q(s.x), q(s.z), q(s.yaw), q(s.v), s.act, q(s.hp)]; }); return o; }
  preyRow() { return this.prey ? encodeState(this.prey.c.state) : null; }
}
