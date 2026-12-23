// Everything the host plays on behalf of others: bot snipers and a bot as the animal. Fixed small steps, no drawing.
import { PHASE, ACT, LAG, DAZE, lateAt } from './config.js';
import { P, ST, D, dealAugments } from './match.js';
import { merge, AUGMENT_BY_ID } from './augments.js';
import { SPECIES } from '../animals/species.js';
import { AnimalController, encodeState } from '../animals/controller.js';
import { SniperBot } from '../bots/sniperBot.js';
import { PreyBot } from '../bots/preyBot.js';
import { simpleTarget } from '../bots/target.js';
import { simFor, packShot } from '../sniper/ballistics.js';
import { GEAR } from './gear-rules.js';

export class HostSim {
  /** @param o { map, host: MatchHost, rnd, emit(fromId, type, ...data): announce a bot's action to everybody (the host hears it too) } */
  constructor({ map, host, rnd = Math.random, emit, resume = null }) { this.resume = resume; this.map = map; this.host = host; this.rnd = rnd; this.emit = emit; this.bots = new Map(); this.flying = []; this.prey = null; this.key = ''; this.clouds = []; this.acc = 0; this.shotNo = 1; this.duels = []; this.traps = []; }
  /** Called when a phase begins (also right after taking over as host). */
  enter() {
    const m = this.host.m, now = this.host.now(), rnd = this.rnd; if (m.ph === PHASE.PICK) { this.resume = null; this.bots.clear(); this.flying = []; this.prey = null; this.callAt = 0; this.clouds = []; this.duels = []; this.traps = []; this.pickAt = now + 1800 + rnd() * 2500; }
    if (m.ph === PHASE.PICK || m.ph === PHASE.HIDE || m.ph === PHASE.HUNT) for (const r of m.P) if (r[P.BOT] && r[P.ID] !== m.y && !this.bots.has(r[P.ID]) && r[P.NEST] >= 0) { if (m.o.augments && m.ph === PHASE.PICK) { const a = dealAugments(r, m.r, rnd).filter(a => !AUGMENT_BY_ID[a].active && !['curve', 'minigun', 'leadcalc', 'cardio', 'earlybird'].includes(a))[0]; if (a) this.host.event(r[P.ID], 'aug', [a]); } this.bots.set(r[P.ID], new (HostSim.Sniper || SniperBot)({ id: r[P.ID], nest: this.map.nests[r[P.NEST]], map: this.map, skill: m.o.botSkill, mods: { ...merge(r[P.AUG]), steer: 0 }, rnd })); }
    if (m.ph === PHASE.HIDE && this.isBot(m.y)) this.spawnPrey(); if (m.ph === PHASE.HUNT && this.isBot(m.y) && !this.prey) this.spawnPrey();
  }
  isBot(id) { return !!this.host.row(id)?.[P.BOT]; }
  spawnPrey() { const m = this.host.m, sp = SPECIES[m.sp], n = m.P.filter(r => r[P.ST] === ST.HUNT).length, c = new AnimalController(sp, this.map, { snipers: n, rnd: this.rnd }); const a = this.rnd() * 6.283; c.spawn(Math.cos(a) * 5, Math.sin(a) * 5, this.rnd() * 6.283); if (this.resume && m.ph === PHASE.HUNT) { const q = this.resume; c.spawn(q.x, q.z, q.yaw); if (q.h) { c.hp = q.h[0]; c.hpMax = q.h[1]; if (c.hp <= 0) c.die(); } } this.resume = null; const nests = m.P.filter(r => r[P.NEST] >= 0).map(r => this.map.nests[r[P.NEST]]); this.prey = { c, bot: new PreyBot({ ctl: c, map: this.map, nests, skill: m.o.botSkill, rnd: this.rnd }) }; }

  /** @param remote {sp, state, vx, vz, clones} the hunted player's animal as the host sees it, when a person plays it */
  update(dt, remote) {
    const m = this.host.m, key = m.id + ':' + m.r + ':' + m.ph; if (key !== this.key) { this.key = key; this.enter(); }
    if (m.ph === PHASE.PICK && m.sp < 0 && this.isBot(m.y) && this.host.now() > this.pickAt) this.host.event(m.y, 'pick', [Math.floor(this.rnd() * 4)]);
    if (![PHASE.HIDE, PHASE.HUNT, PHASE.SHOWDOWN].includes(m.ph)) return;
    this.acc = Math.min(0.2, this.acc + dt); while (this.acc >= 1 / 30) { this.acc -= 1 / 30; this.step(1 / 30, remote); }
  }
  step(dt, remote) {
    const m = this.host.m, now = this.host.now(), hunt = m.ph === PHASE.HUNT, map = this.map; this.clouds = this.clouds.filter(c => c.until > now);
    if (this.prey) { const { c, bot } = this.prey; const I = bot.update(dt, hunt ? 'hunt' : 'hide', now); if (!hunt) c.sat = 0; c.clock = hunt ? (now - m.a) / 1000 * 60 / m.o.huntSeconds : 0; c.update(dt, I, now); for (const e of c.events.splice(0)) this.preyEvent(e); if (hunt && !c.dead && !c.jump) for (const q of this.traps) if (!q.shut && now - q.at > GEAR.trapArm * 1000 && Math.hypot(q.x - c.state.x, q.z - c.state.z) < GEAR.trapReach + c.sp.w * 0.3) { q.shut = true; c.stunT = GEAR.trapHold * (c.sp.size === 'huge' ? 0.6 : 1); this.emit(m.y, 'gear', 'sprung', q.x, q.z, q.id); } if (hunt && m.o.voice && !c.dead && now > (this.callAt ||= now + 7000 + this.rnd() * 6000)) { this.callAt = now + 9000 + this.rnd() * 9000; const n = 2 + Math.floor(this.rnd() * 3); for (let i = 0; i < n; i++) this.emit(m.y, 'talk', Math.round((0.5 + this.rnd() * 0.5) * 100) / 100, Math.round((0.85 + this.rnd() * 0.4) * 100) / 100, i * 190); this.heard(c.state.x, c.state.z, 0.7); } }
    const live = this.prey ? { sp: this.prey.c.sp, state: this.prey.c.state, vx: Math.sin(this.prey.c.state.yaw) * this.prey.c.state.v, vz: Math.cos(this.prey.c.state.yaw) * this.prey.c.state.v, clones: this.prey.c.clones.map(k => k.state) } : remote; if (!hunt) return;
    const dead = live?.state?.act === ACT.DEAD, targets = []; if (live?.state && (!dead || this.flying.length)) { targets.push({ id: 'prey', kind: 'prey', sp: live.sp, state: live.state, vx: live.vx, vz: live.vz, now, T: simpleTarget('prey', 'prey', live.sp, live.state).pose() }); (live.clones || []).forEach((s, i) => targets.push({ id: 'c' + i, kind: 'decoy', sp: live.sp, state: s, vx: Math.sin(s.yaw) * s.v, vz: Math.cos(s.yaw) * s.v, now, T: simpleTarget('c' + i, 'decoy', live.sp, s).pose() })); }
    const T = (now - m.a) / 1000, sp0 = SPECIES[m.sp], late = T >= lateAt('heat', m.o.huntSeconds, sp0) ? { heat: true, buck: T >= lateAt('buck', m.o.huntSeconds, sp0) } : null;
    for (const [id, b] of this.bots) { b.late = late; const r = this.host.row(id); if (!r) { this.bots.delete(id); continue; } if (r[P.ST] !== ST.HUNT) continue; b.lostT = b.track ? 0 : (b.lostT || 0) + dt; if (b.lostT > 8 && this.rnd() < dt * 0.35) { const used = new Set(m.P.map(q => q[P.NEST])), free = map.nests.filter(n => !used.has(n.id)), n = free[Math.floor(this.rnd() * free.length)]; b.lostT = 0; if (n) { this.host.set(id, P.NEST, n.id); b.setNest(n); b.bolt = Math.max(b.bolt, 2.2); } }
      const shot = b.update(dt, dead ? [] : targets, this.clouds, now); if (shot) { shot.id = this.shotNo++; this.emit(id, 'shot', ...packShot(shot), Math.round(now)); this.flying.push({ sim: simFor(shot, map), t0: now, by: id, bot: b }); } }
    for (let i = this.flying.length - 1; i >= 0; i--) { const f = this.flying[i]; f.sim.advance((now - f.t0) / 1000, targets.map(t => t.T)); if (!f.sim.done) continue; this.flying.splice(i, 1); const R = f.sim.result, h = R.hit; if (h || R.stop) { const q = h || R.stop; this.noise(q.x, q.z); } if (h?.kind === 'prey') this.emit(f.by, 'hit', f.sim.shot.id, Math.round(f.t0 + h.t * 1000), h.part, Math.round(R.range * 10) / 10, 0, R.ricochets, (f.bot.mods?.dmg || 1) * (f.sim.struck >= 4 ? 2 : 1), f.bot.mods?.slow || 0, f.sim.shot.mods.pellets ? 1 : 0); else if (h) { this.emit(f.by, 'wrong', f.sim.shot.id, h.targetId); f.bot.ignore(h.targetId); } }
  }
  /** A sniper used something on the bot animal (or threw something it may step on). */
  gear(from, kind, x, z, id) {
    const c = this.prey?.c, m = this.host.m, now = this.host.now(); if (kind === 'trap') this.traps.push({ x, z, id, by: from, at: now }); if (kind === 'flare' && this.prey && Math.hypot(c.state.x - x, c.state.z - z) < GEAR.flareR) { for (const b of this.bots.values()) b.tip(c.state.x, c.state.z); this.prey.bot.bang(5); } if (!c || c.dead) return;
    if (kind === 'freeze') c.stunT = Math.max(c.stunT, GEAR.freeze); if (kind === 'strike') this.prey.bot.flee?.(x, z); if (kind === 'call') { this.emit(m.y, 'talk', 1, 1, 0); this.emit(m.y, 'talk', 0.9, 1.15, 260); this.heard(c.state.x, c.state.z, 0.9); } }
  /** A bullet landed: a bot animal gets nervous. */
  noise(x, z) { if (this.prey) { const s = this.prey.c.state; this.prey.bot.bang(Math.hypot(s.x - x, s.z - z)); } }
  /** The animal made a sound or did something loud: bots turn their heads. */
  heard(x, z, loud = 0.6) { for (const b of this.bots.values()) b.hint(x, z, 9 - loud * 5); }
  /** Effects of abilities on bots. */
  ability(verb, x, z, extra = {}) { if (verb === 'crows') { for (const b of this.bots.values()) b.tip(x, z); return; } if (verb === 'cloud') this.clouds.push({ x, z, r: extra.r || 5, until: this.host.now() + (extra.seconds || 6) * 1000 }); if (verb === 'roar') for (const b of this.bots.values()) { b.shake = DAZE.roar; b.bolt = Math.max(b.bolt, DAZE.roar); } if (verb === 'quake') for (const b of this.bots.values()) b.quake = DAZE.quake; if (verb === 'dazzle') for (const b of this.bots.values()) if (b.track?.id === 'prey') b.blind = DAZE.dazzle; if (verb === 'mud') { const y = this.map.heightAt(x, z) + 1; for (const b of this.bots.values()) if (this.map.losClear(b.eye.x, b.eye.y, b.eye.z, x, y, z, true)) b.blind = DAZE.mud; } if (verb === 'spit' || verb === 'throw') { const b = this.bots.get(extra.target); if (b) { b.blind = DAZE[verb]; if (verb === 'throw') b.bolt = Math.max(b.bolt, DAZE.throw); } } if (['roar', 'quake', 'mud', 'fly', 'leap'].includes(verb)) this.heard(x, z, 0.8); }
  /** Which sniper is the biggest threat right now: the one a rock or a gob is meant for. */
  threat() { let best = null, bs = 0.05; const c = this.prey?.c.state; for (const [id, b] of this.bots) { const s = b.track?.id === 'prey' ? b.track.sure + (b.track.clear || 0) : 0; if (s > bs) { bs = s; best = id; } } if (c && this.aims) for (const r of this.host.m.P) { const a = this.aims(r[P.ID]), n = this.map.nests[r[P.NEST]]; if (!a?.[2] || !n || r[P.BOT]) continue; const dx = c.x - n.eye.x, dy = c.y + 0.8 - n.eye.y, dz = c.z - n.eye.z, d = Math.hypot(dx, dy, dz), cp = Math.cos(a[1]), dot = (Math.sin(a[0]) * cp * dx + Math.sin(a[1]) * dy + Math.cos(a[0]) * cp * dz) / d, s = 2.4 - Math.acos(Math.min(1, dot)) * 14; if (s > bs) { bs = s; best = r[P.ID]; } } return best; }
  preyEvent(e) { const m = this.host.m; if (e.type === 'crows') { this.ability('crows', e.x, e.z); this.prey.bot.bang(5); this.emit(m.y, 'abil', 'crows', Math.round(e.x * 10) / 10, Math.round(e.z * 10) / 10, 0, 0, 0); } else if (e.type === 'ability' || e.type === 'cloud') { const target = ['spit', 'throw'].includes(e.verb) ? this.threat() : 0; this.ability(e.type === 'cloud' ? 'cloud' : e.verb, e.x, e.z, { ...e, target }); this.emit(m.y, 'abil', e.type === 'cloud' ? 'cloud' : e.verb, Math.round(e.x * 10) / 10, Math.round(e.z * 10) / 10, e.r || 0, e.seconds || 0, e.color || target || 0); } else if (e.type === 'dead' && this.prey.c.usedLastStand) this.emit(m.y, 'gone', 1); }
  /** Someone claims a hit on the bot animal. */
  claim(by, shotId, part, dmg = 1, slow = 0, pellet = 0) { const c = this.prey?.c; if (!c) return; const r = c.hit(part, dmg || 1, !!pellet); if (r.why === 'inside') { const n = this.map.nests[this.host.row(by)?.[P.NEST]]; if (n) c.nudge(c.state.x - n.x, c.state.z - n.z, 4); } if (r.ok && slow) c.slowT = Math.max(c.slowT, slow); this.emit(this.host.m.y, 'ack', by, shotId, r.ok ? 1 : 0, r.why || '', c.hp, r.dead ? 1 : 0, r.took || 0, part); }
  /** What the others need to see of my puppets: aims of the bots and the bot animal. */
  publish() { const o = { b: {} }; for (const [id, b] of this.bots) o.b[id] = [Math.round(b.yaw * 1000) / 1000, Math.round(b.pitch * 1000) / 1000, b.scoped ? 1 : 0]; return o; }
  preyRow() { return this.prey ? encodeState(this.prey.c.state) : null; }
}
