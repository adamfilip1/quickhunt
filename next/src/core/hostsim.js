// Everything the host plays on behalf of others: bot snipers and a bot as the animal. Fixed small steps, no drawing.
import { PHASE, ACT, LAG, DAZE, lateAt } from './config.js';
import { P, ST, D, dealAugments, isPrey, huntedAt, speciesOf, riflesFor } from './match.js';
import { merge, AUGMENT_BY_ID } from './augments.js';
import { SPECIES } from '../animals/species.js';
import { AnimalController } from '../animals/controller.js';
import { SniperBot } from '../bots/sniperBot.js';
import { PreyBot } from '../bots/preyBot.js';
import { simpleTarget } from '../bots/target.js';
import { simFor, packShot } from '../sniper/ballistics.js';
import { GEAR } from './gear-rules.js';
import { KIT_BY_ID, RUSH } from './kits.js';
import { cursesOf, BIG_HEAD, HIC, CONFUSED } from './curses.js';

export class HostSim {
  /** @param o { map, host: MatchHost, rnd, emit(fromId, type, ...data): announce a bot's action to everybody (the host hears it too) } */
  constructor({ map, host, rnd = Math.random, emit, resume = {} }) { this.resume = resume || {}; this.preys = new Map(); this.all = []; this.map = map; this.host = host; this.rnd = rnd; this.emit = emit; this.bots = new Map(); this.flying = []; this.key = ''; this.clouds = []; this.acc = 0; this.shotNo = 1; this.duels = []; this.traps = []; this.peels = []; this.later = []; this.curses = new Set(); this.was = new Map(); }
  /** Called when a phase begins (also right after taking over as host). */
  enter() {
    const m = this.host.m, now = this.host.now(), rnd = this.rnd; if (m.ph === PHASE.PICK) { this.resume = {}; this.bots.clear(); this.flying = []; this.preys.clear(); this.all = []; this.clouds = []; this.duels = []; this.traps = []; this.peels = []; this.later = []; this.pickAt = now + 1800 + rnd() * 2500; }
    if (m.ph === PHASE.PICK || m.ph === PHASE.HIDE || m.ph === PHASE.HUNT) for (const r of m.P) if (r[P.BOT] && !isPrey(m, r[P.ID]) && !this.bots.has(r[P.ID]) && r[P.NEST] >= 0) { if (m.o.augments && m.ph === PHASE.PICK) { const a = dealAugments(r, m.r, rnd, m).filter(a => !AUGMENT_BY_ID[a].active && !AUGMENT_BY_ID[a].human && !['minigun', 'leadcalc', 'cardio', 'earlybird'].includes(a))[0]; if (a) this.host.event(r[P.ID], 'aug', [a]); } this.bots.set(r[P.ID], new (HostSim.Sniper || SniperBot)({ id: r[P.ID], nest: this.map.nests[r[P.NEST]], map: this.map, skill: m.o.botSkill, mods: merge(r[P.AUG]), rnd })); const b = this.bots.get(r[P.ID]); b.kit = r[P.KIT]; b.kitAt = now + (m.ph === PHASE.HUNT ? 0 : m.o.hideSeconds * 1000 + 4000) + rnd() * 12000; }
    if (m.ph === PHASE.HIDE || m.ph === PHASE.HUNT) m.Y.forEach((id, i) => { if (this.isBot(id) && !this.preys.has(id) && m.SP[i] >= 0) this.spawn(id, i); });
  }
  isBot(id) { return !!this.host.row(id)?.[P.BOT]; }
  /** The first animal that a bot plays, if there is one. */
  get prey() { return this.preys.values().next().value || null; }
  spawn(id, i) {
    const m = this.host.m, c = new AnimalController(SPECIES[m.SP[i]], this.map, { snipers: riflesFor(m), rnd: this.rnd }), a = this.rnd() * 6.283, q = m.ph === PHASE.HUNT ? this.resume[id] : null; c.spawn(Math.cos(a) * 5, Math.sin(a) * 5, this.rnd() * 6.283); if (q) { c.spawn(q.x, q.z, q.yaw); if (q.h) { c.hp = q.h[0]; c.hpMax = q.h[1]; } } if ((q?.h && c.hp <= 0) || m.T[i] >= 0) c.die();
    this.preys.set(id, { id, c, dog: 0, callAt: 0, bot: new PreyBot({ ctl: c, map: this.map, nests: m.P.filter(r => r[P.NEST] >= 0).map(r => this.map.nests[r[P.NEST]]), skill: m.o.botSkill, rnd: this.rnd }) });
  }

  /** @param remote [{id, sp, state, vx, vz, clones}] the animals that people play, as the host sees them */
  update(dt, remote) {
    const m = this.host.m, key = m.id + ':' + m.r + ':' + m.ph; if (key !== this.key) { this.key = key; this.enter(); }
    if (m.ph === PHASE.PICK && this.host.now() > this.pickAt) m.Y.forEach((id, i) => { if (m.SP[i] < 0 && this.isBot(id)) this.host.event(id, 'pick', [Math.floor(this.rnd() * 4)]); });
    if (![PHASE.HIDE, PHASE.HUNT, PHASE.SHOWDOWN].includes(m.ph)) return;
    this.acc = Math.min(0.2, this.acc + dt); while (this.acc >= 1 / 30) { this.acc -= 1 / 30; this.step(1 / 30, remote); }
  }
  step(dt, remote = []) {
    const m = this.host.m, now = this.host.now(), hunt = m.ph === PHASE.HUNT, map = this.map; this.clouds = this.clouds.filter(c => c.until > now); if ((this.curseT = (this.curseT || 0) - dt) <= 0) { this.curseT = 0.5; this.curses = cursesOf(m); } const big = this.curses.has('bighead') ? BIG_HEAD : 1;
    for (const q of this.preys.values()) this.animal(q, dt, now, hunt);
    const all = this.all = [...[...this.preys.values()].map(({ id, c }) => ({ id, sp: c.sp, state: c.state, vx: Math.sin(c.state.yaw) * c.state.v, vz: Math.cos(c.state.yaw) * c.state.v, clones: c.clones.map(k => k.state) })), ...(remote || [])]; if (!hunt) return; if (this.curses.has('iceage')) for (const a of all) { const w = this.was.get(a.id), s = a.state; if (w && now > w.t) { const k = 1000 / Math.max(20, now - w.t), v = Math.min(1, 14 / Math.max(0.1, Math.hypot(s.x - w.x, s.z - w.z) * k)); a.vx = (s.x - w.x) * k * v; a.vz = (s.z - w.z) * k * v; } this.was.set(a.id, { x: s.x, z: s.z, t: now }); } // on ice it does not go where it looks
    while (this.later.length && this.later[0].at <= now) this.later.shift().f();
    const targets = [], free = []; for (const a of all) { const dead = a.state.act === ACT.DEAD || m.T[huntedAt(m, a.id)] >= 0; if (dead && !this.flying.length) continue; const id = 'prey:' + a.id, list = [{ id, pid: a.id, kind: 'prey', sp: a.sp, state: a.state, vx: a.vx, vz: a.vz, now, T: simpleTarget(id, 'prey', a.sp, a.state, big).pose() }, ...(a.clones || []).map((s, i) => ({ id: `c:${a.id}:${i}`, pid: a.id, kind: 'decoy', sp: a.sp, state: s, vx: Math.sin(s.yaw) * s.v, vz: Math.cos(s.yaw) * s.v, now, T: simpleTarget(`c:${a.id}:${i}`, 'decoy', a.sp, s, big).pose() }))]; targets.push(...list); if (!dead) free.push(...list); }
    const T = (now - m.a) / 1000, sps = m.SP.map(i => SPECIES[i]), late = T >= lateAt('heat', m.o.huntSeconds, sps) ? { heat: true, buck: T >= lateAt('buck', m.o.huntSeconds, sps) } : null;
    for (const [id, b] of this.bots) { b.late = late; const r = this.host.row(id); if (!r) { this.bots.delete(id); continue; } if (r[P.ST] !== ST.HUNT) continue; b.lostT = b.track ? 0 : (b.lostT || 0) + dt; if (b.lostT > 8 && this.rnd() < dt * 0.35) { const used = new Set(m.P.map(q => q[P.NEST])), free = map.nests.filter(n => !used.has(n.id)), n = free[Math.floor(this.rnd() * free.length)]; b.lostT = 0; if (n) { this.host.set(id, P.NEST, n.id); b.setNest(n); b.bolt = Math.max(b.bolt, 2.2); } }
      this.trick(id, b, now); const shot = b.update(dt, free, this.clouds, now); if (b.rushT > now) b.bolt -= dt * (1 / RUSH.bolt - 1); if (shot) { shot.id = this.shotNo++; this.emit(id, 'shot', ...packShot(shot), Math.round(now)); this.flying.push({ sim: simFor(shot, map), t0: now, by: id, bot: b }); } }
    for (let i = this.flying.length - 1; i >= 0; i--) { const f = this.flying[i]; f.sim.advance((now - f.t0) / 1000, targets.map(t => t.T)); if (!f.sim.done) continue; this.flying.splice(i, 1); const R = f.sim.result, h = R.hit; if (h || R.stop) { const q = h || R.stop; this.noise(q.x, q.z); } if (h?.kind === 'prey') this.emit(f.by, 'hit', f.sim.shot.id, Math.round(f.t0 + h.t * 1000), h.part, Math.round(R.range * 10) / 10, all.find(a => a.id === h.targetId.slice(5))?.state.act === ACT.AIR ? 2 : 0, R.ricochets, (f.bot.mods?.dmg || 1) * (f.sim.struck >= 4 ? 2 : 1), f.bot.mods?.slow || 0, f.sim.shot.mods.pellets ? 1 : 0, h.targetId.slice(5)); else if (h) { this.emit(f.by, 'wrong', f.sim.shot.id, h.targetId); f.bot.ignore(h.targetId); } }
  }
  /** One animal that a bot plays. */
  animal(q, dt, now, hunt) {
    const m = this.host.m, { c, bot, id } = q, I = bot.update(dt, hunt ? 'hunt' : 'hide', now); if (!hunt) c.sat = 0; c.moon = this.curses.has('moon'); c.ice = this.curses.has('iceage'); c.clock = hunt ? (now - m.a) / 1000 * 60 / m.o.huntSeconds : 0; if (q.dog > now && q.dog - now < 8000) c.limpT = Math.max(c.limpT, 0.2); c.update(dt, I, now); for (const e of c.events.splice(0)) this.preyEvent(q, e); if (!hunt || c.dead) return;
    if (!c.jump) for (const t of this.traps) if (!t.shut && now - t.at > GEAR.trapArm * 1000 && Math.hypot(t.x - c.state.x, t.z - c.state.z) < GEAR.trapReach + c.sp.w * 0.3) { t.shut = true; c.stunT = GEAR.trapHold * (c.sp.size === 'huge' ? 0.6 : 1); this.emit(id, 'gear', 'sprung', t.x, t.z, t.id); }
    for (let i = this.peels.length - 1; i >= 0; i--) { const t = this.peels[i]; if (now > t.at && c.state.v > 0.8 && Math.hypot(t.x - c.state.x, t.z - c.state.z) < GEAR.peelReach + c.sp.w * 0.4 && c.slide(GEAR.peelSec)) { this.peels.splice(i, 1); this.emit(id, 'gear', 'slipped', t.x, t.z, t.id); } }
    const between = ([a, b]) => a + this.rnd() * (b - a); if (this.curses.has('hiccups') && (q.hic = (q.hic || between(HIC) * 0.6) - dt) <= 0) { q.hic = between(HIC); c.hiccup(); this.emit(id, 'abil', 'hic', Math.round(c.state.x * 10) / 10, Math.round(c.state.z * 10) / 10, 0, 0, 0); this.heard(c.state.x, c.state.z, 0.9); } if (this.curses.has('identity')) q.callAt = Math.min(q.callAt || 1e15, now + between(CONFUSED) * 1000);
    if (m.o.voice && now > (q.callAt ||= now + 7000 + this.rnd() * 6000)) { q.callAt = now + 9000 + this.rnd() * 9000; const n = 2 + Math.floor(this.rnd() * 3); for (let i = 0; i < n; i++) this.emit(id, 'talk', Math.round((0.5 + this.rnd() * 0.5) * 100) / 100, Math.round((0.85 + this.rnd() * 0.4) * 100) / 100, i * 190); this.heard(c.state.x, c.state.z, 0.7); }
  }
  /** A sniper used something: what it does to the animals that bots play, and what the bots with rifles make of it. */
  gear(from, kind, x, z, id, who) {
    const now = this.host.now(), near = (q, r) => Math.hypot(q.c.state.x - x, q.c.state.z - z) < r, P_ = [...this.preys.values()].filter(q => !q.c.dead); if (kind === 'trap') this.traps.push({ x, z, id, by: from, at: now }); if (kind === 'sprung') { const t = this.traps.find(t => t.id === id); if (t) t.shut = true; }
    if (kind === 'banana') this.peels.push({ x, z, id, at: now + GEAR.throwSec * 1000 }); if (kind === 'slipped') this.peels = this.peels.filter(q => q.id !== id); if (kind === 'bees') { const b = this.bots.get(who); if (b) { b.blind = Math.max(b.blind, GEAR.beesSec * 0.75); b.shake = Math.max(b.shake, GEAR.beesSec); } } if (kind === 'disco') for (let t = 0; t < GEAR.discoSec; t++) this.soon(t * 1000, () => { for (const a of this.all) for (const b of this.bots.values()) b.tip(a.state.x, a.state.z); });
    if (kind === 'sonar') for (const b of this.bots.values()) { const a = this.all[Math.floor(this.rnd() * this.all.length)]; if (a) b.tip(a.state.x, a.state.z); }
    if (kind === 'hound') { const n = this.map.nests[this.host.row(from)?.[P.NEST]] || { x: 0, z: 0 }, q = P_.sort((a, b) => Math.hypot(a.c.state.x - n.x, a.c.state.z - n.z) - Math.hypot(b.c.state.x - n.x, b.c.state.z - n.z))[0]; if (q) { q.dog = now + GEAR.houndSec * 1000; q.bot.bang(3); } }
    for (const q of P_) {
      const { c, bot } = q; if (kind === 'flare' && near(q, GEAR.flareR)) { for (const b of this.bots.values()) b.tip(c.state.x, c.state.z); bot.bang(5); } if (kind === 'molotov' || kind === 'meteor') this.soon(350 + this.rnd() * 500, () => { if (near(q, kind === 'meteor' ? 13 : 9)) bot.flee(x, z); }); if (kind === 'flash') this.soon(GEAR.throwSec * 1000, () => { if (near(q, GEAR.flashR) && c.state.act !== ACT.BURROW && c.verb !== 'shell') { c.slowT = Math.max(c.slowT, GEAR.flashSec); bot.bang(3); } });
      if (kind === 'piano' && this.rnd() < 0.5) this.soon(350 + this.rnd() * 500, () => { if (near(q, 4)) bot.flee(x, z); }); if (kind === 'strike') bot.flee(x, z); if (kind === 'call') { this.emit(q.id, 'talk', 1, 1, 0); this.emit(q.id, 'talk', 0.9, 1.15, 260); this.heard(c.state.x, c.state.z, 0.9); } } }
  /** Something happens in a while. */
  soon(ms, f) { this.later.push({ at: this.host.now() + ms, f }); this.later.sort((a, b) => a.at - b.at); }
  /** A bot uses what it has: sonar when it has lost the animal, coffee when it has it. */
  trick(id, b, now) {
    const K = KIT_BY_ID[b.kit]; if (!K || now < b.kitAt || !this.all.length) return; const seen = b.track?.kind === 'prey' && b.track.sure > 0.7; let go = false;
    if (K.id === 'sonar') go = b.lostT > 5; else if (K.id === 'rush') go = seen && this.rnd() < 0.02;
    if (!go) return; b.kitAt = now + K.cd * 1000 * (1.1 + this.rnd() * 0.5); if (K.id === 'rush') b.rushT = now + RUSH.seconds * 1000; this.emit(id, 'gear', K.id === 'rush' ? 'coffee' : K.id, 0, 0, Math.floor(this.rnd() * 1e6));
  }
  /** A bullet landed: an animal that a bot plays gets nervous. */
  noise(x, z) { for (const { c, bot } of this.preys.values()) bot.bang(Math.hypot(c.state.x - x, c.state.z - z)); }
  /** The animal made a sound or did something loud: bots turn their heads. */
  heard(x, z, loud = 0.6) { for (const b of this.bots.values()) b.hint(x, z, 9 - loud * 5); }
  /** Effects of abilities on bots. */
  ability(verb, x, z, extra = {}) { if (verb === 'crows') { for (const b of this.bots.values()) b.tip(x, z); return; } if (verb === 'cloud') this.clouds.push({ x, z, r: extra.r || 5, until: this.host.now() + (extra.seconds || 6) * 1000 }); if (verb === 'roar') for (const b of this.bots.values()) { b.shake = DAZE.roar; b.bolt = Math.max(b.bolt, DAZE.roar); } if (verb === 'quake') for (const b of this.bots.values()) b.quake = DAZE.quake; if (verb === 'dazzle') for (const b of this.bots.values()) if (b.track?.kind === 'prey' && (!extra.from || b.track.pid === extra.from)) b.blind = DAZE.dazzle; if (verb === 'mud') { const y = this.map.heightAt(x, z) + 1; for (const b of this.bots.values()) if (this.map.losClear(b.eye.x, b.eye.y, b.eye.z, x, y, z, true)) b.blind = DAZE.mud; } if (verb === 'spit' || verb === 'throw') { const b = this.bots.get(extra.target); if (b) { b.blind = DAZE[verb]; if (verb === 'throw') b.bolt = Math.max(b.bolt, DAZE.throw); } } if (['roar', 'quake', 'mud', 'fly', 'leap', 'hic'].includes(verb)) this.heard(x, z, 0.8); }
  /** Which sniper is the biggest threat to this animal right now: the one a rock or a gob is meant for. */
  threat(pid, c) { let best = null, bs = 0.05; for (const [id, b] of this.bots) { const s = b.track?.kind === 'prey' && b.track.pid === pid ? b.track.sure + (b.track.clear || 0) : 0; if (s > bs) { bs = s; best = id; } } if (this.aims) for (const r of this.host.m.P) { const a = this.aims(r[P.ID]), n = this.map.nests[r[P.NEST]]; if (!a?.[2] || !n || r[P.BOT]) continue; const dx = c.x - n.eye.x, dy = c.y + 0.8 - n.eye.y, dz = c.z - n.eye.z, d = Math.hypot(dx, dy, dz), cp = Math.cos(a[1]), dot = (Math.sin(a[0]) * cp * dx + Math.sin(a[1]) * dy + Math.cos(a[0]) * cp * dz) / d, s = 2.4 - Math.acos(Math.min(1, dot)) * 14; if (s > bs) { bs = s; best = r[P.ID]; } } return best; }
  preyEvent(q, e) {
    const id = q.id, r1 = v => Math.round(v * 10) / 10; if (e.type === 'crows') { this.ability('crows', e.x, e.z); q.bot.bang(5); this.emit(id, 'abil', 'crows', r1(e.x), r1(e.z), 0, 0, 0); }
    else if (e.type === 'ability' || e.type === 'cloud') { const verb = e.type === 'cloud' ? 'cloud' : e.verb, target = ['spit', 'throw'].includes(e.verb) ? this.threat(id, q.c.state) : 0; this.ability(verb, e.x, e.z, { ...e, target, from: id }); this.emit(id, 'abil', verb, r1(e.x), r1(e.z), e.r || 0, e.seconds || 0, e.color || target || 0); } else if (e.type === 'dead' && q.c.usedLastStand) this.emit(id, 'gone', 1);
  }
  /** Someone claims a hit on an animal that a bot plays. */
  claim(by, shotId, part, dmg = 1, slow = 0, pellet = 0, pid = this.host.m.y) { const c = this.preys.get(pid)?.c; if (!c) return; const r = c.hit(part, dmg || 1, !!pellet); if (r.why === 'inside') { const n = this.map.nests[this.host.row(by)?.[P.NEST]]; if (n) c.nudge(c.state.x - n.x, c.state.z - n.z, 4); } if (r.ok && slow) c.slowT = Math.max(c.slowT, slow); this.emit(pid, 'ack', by, shotId, r.ok ? 1 : 0, r.why || '', c.hp, r.dead ? 1 : 0, r.took || 0, part); }
  /** What the others need to see of my puppets: aims of the bots and the bot animal. */
  publish() { const o = { b: {} }; for (const [id, b] of this.bots) o.b[id] = [Math.round(b.yaw * 1000) / 1000, Math.round(b.pitch * 1000) / 1000, b.scoped ? 1 : 0]; return o; }
}
