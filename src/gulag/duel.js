// The rules of the duel, without any graphics (Node-safe): movement, shooting, health, reload, clock, sudden death, network states.
// Every client owns the position and health of its own fighter; whoever shoots decides about the hit.
import { DUEL } from '../core/config.js';
import { SPAWN, EYE, collide, ray, hitPerson } from './arenamap.js';
import { DuelBot } from './bot.js';

export const COUNTDOWN = 3, PARTS = ['', 'head', 'body', 'leg'];
const DRAIN = 9, GRACE = 0.35, SHOT_GAP = 0.42, other = s => s === 'a' ? 'b' : 'a', clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Direction of view. */
export const dirOf = (yaw, pitch, o = []) => { const c = Math.cos(pitch); o[0] = Math.sin(yaw) * c; o[1] = Math.sin(pitch); o[2] = Math.cos(yaw) * c; return o; };

class Fighter {
  constructor(side, hp) { const s = SPAWN[side]; Object.assign(this, { side, x: s.x, z: s.z, yaw: s.yaw, pitch: 0, vx: 0, vz: 0, cr: 0, hp, max: hp, ammo: DUEL.mag, rl: 0, gap: 0, sprint: false, dead: false, deadAt: 1e9, dealt: 0, shots: 0, kick: 0, spread: 0, hurt: 0, hurtPart: '', ph: 0 }); this.buf = []; }
  eye(o = []) { o[0] = this.x + Math.sin(this.yaw) * 0.08; o[1] = EYE.stand + (EYE.crouch - EYE.stand) * this.cr; o[2] = this.z + Math.cos(this.yaw) * 0.08; return o; }
}

export class Duel {
  /**
   * me: 'a' | 'b' | null (watching), foeBot: skill or null, hp: { a, b }, rnd: () => 0..1
   * on: { state(array), foeState(array), event(e), result({winner}), fx(e) } - all optional
   */
  constructor({ me = null, foeBot = null, hp = {}, rnd = Math.random, on = {}, bots = null }) {
    this.me = me; this.on = on; this.rnd = rnd; this.t = -COUNTDOWN; this.f = { a: new Fighter('a', DUEL.hp + (hp.a || 0)), b: new Fighter('b', DUEL.hp + (hp.b || 0)) }; this.over = false; this.winner = null; this.sudden = false; this.sendT = 0; this.input = { mx: 0, mz: 0, sprint: false, crouch: false, fire: false, reload: false, dx: 0, dy: 0 };
    this.bot = {}; if (me && foeBot) this.bot[other(me)] = new DuelBot(foeBot, rnd); if (bots) for (const s in bots) this.bot[s] = new DuelBot(bots[s], rnd); // `bots` drives both sides in tests
    this.sens = 0.0021; this.quiet = 0;
  }
  local(s) { return s === this.me || !!this.bot[s]; }
  get active() { return this.t >= 0 && !this.over; }
  /** Values for the HUD, seen from `me` (or from a for spectators). */
  get hud() { const m = this.f[this.me || 'a'], o = this.f[other(this.me || 'a')]; return { hpMe: Math.max(0, Math.ceil(m.hp)), hpFoe: Math.max(0, Math.ceil(o.hp)), ammo: this.me ? m.ammo : undefined, mag: DUEL.mag, reloading: m.rl > 0, time: this.t < 0 ? DUEL.seconds : Math.max(0, DUEL.seconds - this.t), countdown: this.t < 0 ? -this.t : 0, sudden: this.sudden, spectator: !this.me, message: this.message() }; }
  message() { if (this.over) return this.me ? (this.winner === this.me ? 'Back to the forest' : 'You sit this one out') : ''; if (this.t < 0) return ''; if (this.t < 0.9) return 'Draw!'; const d = this.t - DUEL.seconds; return d >= 0 && d < 2.2 ? 'Sudden death' : ''; }

  update(dt) {
    dt = Math.min(dt, 0.1); const was = this.t; this.t += dt; if (was < 0 && this.t >= 0) this.fx({ k: 'go' }); if (!this.sudden && this.t >= DUEL.seconds && !this.over) { this.sudden = true; this.fx({ k: 'sudden' }); }
    for (const s of ['a', 'b']) {
      const f = this.f[s], foe = this.f[other(s)]; f.kick *= Math.exp(-dt * 9); f.spread = Math.max(0, f.spread - dt * 0.09); f.hurt = Math.max(0, f.hurt - dt); f.gap = Math.max(0, f.gap - dt);
      if (!this.local(s)) { this.interpolate(f, dt); continue; }
      const i = this.bot[s] ? this.bot[s].think(dt, f, foe, this) : this.input; if (!f.dead) this.drive(f, i, dt); if (!this.bot[s]) { i.dx = i.dy = 0; i.fire = i.reload = false; }
      if (this.sudden && !this.over && !f.dead) { f.hp -= DRAIN * dt; if (f.hp <= 0) this.die(f, this.t); }
    }
    if (this.me || this.on.both) { this.sendT += dt; if (this.sendT >= 0.05) { this.sendT %= 0.05; for (const s of ['a', 'b']) if (this.local(s)) (s === this.me ? this.on.state : this.on.foeState)?.(this.pack(s)); } }
    if (!this.over) this.judge();
  }
  /** Walk, look, reload and shoot. The first three seconds everybody is locked in place, looking around is allowed. */
  drive(f, i, dt) {
    f.yaw -= (i.dx || 0) * this.sens; f.pitch = clamp(f.pitch - (i.dy || 0) * this.sens, -1.2, 1.2); const go = this.t >= 0 && !this.over; f.cr += clamp((i.crouch && go ? 1 : 0) - f.cr, -dt * 6, dt * 6); f.sprint = !!(i.sprint && i.mz > 0.3 && f.cr < 0.3 && go && f.rl <= 0);
    const v = (f.sprint ? DUEL.sprint : DUEL.speed) * (1 - 0.52 * f.cr) * (f.rl > 0 ? 0.8 : 1), l = Math.max(1, Math.hypot(i.mx, i.mz)), sx = Math.sin(f.yaw), cz = Math.cos(f.yaw), mx = go ? i.mx / l : 0, mz = go ? i.mz / l : 0, tx = (sx * mz - cz * mx) * v, tz = (cz * mz + sx * mx) * v, k = 1 - Math.exp(-dt * 12); // mx > 0 steps to the right
    f.vx += (tx - f.vx) * k; f.vz += (tz - f.vz) * k; const p = { x: f.x + f.vx * dt, z: f.z + f.vz * dt }; collide(p); const a = this.f[other(f.side)], dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz); if (d < 0.6 && d > 1e-3 && !a.dead) { p.x += dx / d * (0.6 - d); p.z += dz / d * (0.6 - d); collide(p); } if (dt > 0) { f.vx = (p.x - f.x) / dt; f.vz = (p.z - f.z) / dt; } f.x = p.x; f.z = p.z;
    if (f.rl > 0) { f.rl -= dt; if (f.rl <= 0) { f.rl = 0; f.ammo = DUEL.mag; } } if ((i.reload || (i.fire && f.ammo === 0)) && f.rl <= 0 && f.ammo < DUEL.mag && go) { if (i.fire && f.ammo === 0) this.fx({ k: 'dry', by: f.side }); f.rl = DUEL.reload; this.emit({ k: 'r', by: f.side }); return; }
    if (i.fire && go && f.rl <= 0 && f.gap <= 0 && f.ammo > 0) this.shoot(f);
  }
  shoot(f) {
    const foe = this.f[other(f.side)], o = f.eye(), sp = 0.004 + f.spread + Math.hypot(f.vx, f.vz) * 0.0035 * (1 - 0.5 * f.cr), r = Math.sqrt(this.rnd()) * sp, a = this.rnd() * 6.283, d = dirOf(f.yaw + Math.cos(a) * r, f.pitch + Math.sin(a) * r); f.ammo--; f.gap = SHOT_GAP; f.shots++; f.kick = 1; f.spread = Math.min(0.05, f.spread + 0.018); f.pitch = Math.min(1.2, f.pitch + 0.028); f.yaw += (this.rnd() - 0.5) * 0.012;
    const w = ray(o, d), h = foe.dead ? null : hitPerson(o, d, foe), hit = h && h.t < w.t ? h : null, t = hit ? hit.t : w.t, e = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]; const R = v => v.map(x => Math.round(x * 100) / 100);
    const ev = { k: 's', by: f.side, o: R(o), e: R(e), h: hit ? PARTS.indexOf(hit.part) : 0, n: hit ? undefined : w.n.map(Math.round), m: hit ? undefined : w.kind, t: Math.round(this.t * 1000) }; if (hit) f.dealt += DUEL[hit.part]; this.emit(ev); if (hit && this.local(foe.side)) this.hurt(foe, ev);
  }
  hurt(f, ev) { if (f.dead || this.over) return; const part = PARTS[ev.h]; f.hp -= DUEL[part]; f.hurt = 0.45; f.hurtPart = part; f.hurtFrom = [ev.o[0], ev.o[2]]; if (f.hp <= 0) this.die(f, ev.t / 1000); }
  die(f, t) { if (f.dead) return; f.hp = Math.min(0, f.hp); f.dead = true; f.deadAt = t; this.fx({ k: 'dead', by: f.side }); }
  emit(e) { this.fx(e); this.on.event?.(e); }
  fx(e) { this.on.fx?.(e); }
  /** Event of a remote fighter. */
  remoteEvent(e) { if (!e || !this.f[e.by] || this.local(e.by)) return; const f = this.f[e.by]; if (e.k === 's') { f.kick = 1; f.shots++; f.ammo = Math.max(0, f.ammo - 1); if (e.h) f.dealt += DUEL[PARTS[e.h]] || 0; const foe = this.f[other(e.by)]; if (e.h) { if (this.local(foe.side)) this.hurt(foe, e); else { foe.hurt = 0.45; foe.hurtPart = PARTS[e.h]; } } } this.fx(e); }

  // ---- network state: centimetres and milliradians
  pack(s) { const f = this.f[s]; return [Math.round(f.x * 100), Math.round(f.z * 100), Math.round(f.yaw * 1000), Math.round(f.pitch * 1000), Math.round(f.cr * 100), Math.ceil(Math.max(0, f.hp)), f.ammo, (f.rl > 0 ? 1 : 0) | (f.sprint ? 2 : 0) | (f.dead ? 4 : 0), Math.round(f.vx * 100), Math.round(f.vz * 100), Math.round(this.t * 1000)]; }
  setRemote(s, a) { const f = this.f[s]; if (!f || this.local(s) || !a || a.length < 11) return; if (f.buf.length && a[10] <= f.buf[f.buf.length - 1].t * 1000) return; f.buf.push({ t: a[10] / 1000, x: a[0] / 100, z: a[1] / 100, yaw: a[2] / 1000, pitch: a[3] / 1000, cr: a[4] / 100, vx: a[8] / 100, vz: a[9] / 100 }); if (f.buf.length > 12) f.buf.shift(); f.hp = a[5]; f.ammo = a[6]; f.rl = a[7] & 1 ? Math.max(f.rl, 0.05) : 0; f.sprint = !!(a[7] & 2); f.heard = 0; if (a[7] & 4 && !f.dead) this.die(f, a[10] / 1000); }
  /** Remote fighters are drawn about 110 ms in the past of their own clock. */
  interpolate(f, dt) {
    f.heard = (f.heard ?? 0) + dt; const b = f.buf; if (!b.length) return; const last = b[b.length - 1]; f.clock = f.clock === undefined ? last.t - 0.11 : f.clock + dt; const want = last.t + Math.min(f.heard, 0.3) - 0.11; f.clock += (want - f.clock) * Math.min(1, dt * 4); if (Math.abs(want - f.clock) > 0.5) f.clock = want;
    let i = b.length - 1; while (i > 0 && b[i].t > f.clock) i--; const p = b[i], q = b[i + 1]; if (!q) { const e = Math.min(0.15, Math.max(0, f.clock - p.t)); Object.assign(f, { x: p.x + p.vx * e, z: p.z + p.vz * e, yaw: p.yaw, pitch: p.pitch, cr: p.cr, vx: p.vx, vz: p.vz }); return; } const u = clamp((f.clock - p.t) / (q.t - p.t || 1), 0, 1), L = k => p[k] + (q[k] - p[k]) * u; f.x = L('x'); f.z = L('z'); f.pitch = L('pitch'); f.cr = L('cr'); f.vx = L('vx'); f.vz = L('vz'); f.yaw = p.yaw + Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw)) * u;
  }
  /** Who won? The first one to fall loses. Both down at once: earlier lethal shot, then damage dealt, then fewer shots, then a. */
  judge() {
    const { a, b } = this.f; let w = null;
    if (a.dead || b.dead) { this.quiet += 1 / 60; const first = Math.min(a.deadAt, b.deadAt); if (a.dead && b.dead) w = Math.abs(a.deadAt - b.deadAt) > 0.002 ? (a.deadAt > b.deadAt ? 'a' : 'b') : this.better(); else if (this.t - first > GRACE || this.t < first) w = a.dead ? 'b' : 'a'; }
    else if (this.t > DUEL.seconds + (Math.max(a.max, b.max) / DRAIN) + 3) w = this.better(); // someone's connection died: never wait forever
    if (w) { this.over = true; this.winner = w; this.endT = this.t; this.fx({ k: 'over', winner: w }); this.on.result?.({ winner: w }); }
  }
  better() { const { a, b } = this.f; for (const d of [Math.round(a.hp - b.hp), a.dealt - b.dealt, b.shots - a.shots]) if (d) return d > 0 ? 'a' : 'b'; return 'a'; }
}
