// Computer snipers: they search, notice, follow, hesitate and miss like people do. Pure logic, runs on the host.
import { SNIPER, LATE, ACT } from '../core/config.js';
import { createShot, leadPoint } from '../sniper/ballistics.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
export const SKILL = { // spot: how fast something is noticed; err: aim error in radians once settled; settle: seconds until settled
  easy:   { spot: 0.45, err: 0.0078, first: 0.024, settle: 2.6, delay: [0.9, 2.4], swing: 1.5, lead: 0.55, bolt: 1.35 },
  normal: { spot: 0.8,  err: 0.0046, first: 0.016, settle: 1.9, delay: [0.5, 1.5], swing: 2.2, lead: 0.8,  bolt: 1.15 },
  hard:   { spot: 1.4,  err: 0.0030, first: 0.010, settle: 1.2, delay: [0.2, 0.8], swing: 3.2, lead: 0.97, bolt: 1.0 },
};
export const BOT_NAMES = ['Grandpa Karel', 'Nearsighted Ned', 'Steady Eddie', 'Auntie Mira', 'Two-Beer Tom', 'Professor Boom', 'Sergeant Oops', 'Quiet Kate', 'Lucky Lubosh', 'Cousin Radek'];

export class SniperBot {
  constructor({ id, nest, map, skill = 'normal', mods, rnd = Math.random }) { this.id = id; this.map = map; this.K = SKILL[skill] || SKILL.normal; this.mods = mods; this.rnd = rnd; this.setNest(nest); this.yaw = nest.yaw; this.pitch = -0.12; this.bolt = 0.6 + rnd() * 1.5; this.track = null; this.seen = new Map(); this.look = null; this.lookT = 0; this.think = rnd() * 0.25; this.ex = 0; this.ey = 0; this.shots = 0; this.scoped = false; this.shake = 0; this.blind = 0; this.pts = []; this.age = 0; this.tipped = 0; this.quake = 0; }
  setNest(n) { this.nest = n; this.eye = n.eye; }
  /** A noise or a rumour: look roughly over there. */
  hint(x, z, spread) { if (this.track && this.track.sure > 0.6) return; const r = spread * Math.sqrt(this.rnd()), a = this.rnd() * 6.283; this.look = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r }; this.lookT = 1.6 + this.rnd(); }
  /** Crows over its head: whoever has a clear view knows where to look. */
  tip(x, z) { this.hint(x, z, 1.5); this.tipped = 2.2; }

  /**
   * @param targets [{id, kind, sp, state, T: simpleTarget (posed), vx, vz}] everything that looks like an animal
   * @param clouds [{x,z,r}] smoke that blocks the view
   * @returns a shot or null
   */
  update(dt, targets, clouds = [], now = 0) {
    const e = this.eye, K = this.K, rnd = this.rnd; this.age += dt; this.tipped = Math.max(0, this.tipped - dt); this.bolt -= dt; this.think -= dt; this.lookT -= dt; this.shake = Math.max(0, this.shake - dt); this.quake = Math.max(0, this.quake - dt); this.blind = Math.max(0, this.blind - dt);
    if (this.think <= 0) { const step = 0.22; this.think = step; for (const t of targets) this.see(t, step, clouds); this.choose(targets); }
    let gy, gp, tr = this.track; const T = tr && targets.find(t => t.id === tr.id);
    if (tr && T && tr.sure > 0.35) { // follow it, with an error that settles while it stays in the scope
      tr.time += dt; const k = Math.exp(-tr.time / K.settle), sd = K.err + (K.first - K.err) * k, mv = Math.min(1.6, Math.hypot(T.vx, T.vz) / 9) * (this.late?.heat ? 0.7 : 1); this.ex += (-this.ex * 1.6 + (rnd() - 0.5) * 2 * sd * (1.7 + mv) * 3.2) * dt * 3; this.ey += (-this.ey * 1.6 + (rnd() - 0.5) * 2 * sd * (1.2 + mv * 0.6) * 3.2) * dt * 3;
      const b = T.T.bounds, c = { x: tr.x, y: tr.y, z: tr.z }; const L = leadPoint(e, c, { x: tr.vx * K.lead, y: 0, z: tr.vz * K.lead }, SNIPER.bulletSpeed * (this.mods?.speed || 1) * (this.late?.heat ? LATE.speed : 1)); gy = Math.atan2(L.x - e.x, L.z - e.z) + this.ex; gp = Math.atan2(L.y - e.y, Math.hypot(L.x - e.x, L.z - e.z)) + this.ey; this.scoped = true;
    } else { // sweep the hollow, or stare at the last rumour
      if (this.lookT <= 0 || !this.look) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * (this.map.playR - 4); this.look = { x: Math.cos(a) * r, z: Math.sin(a) * r }; this.lookT = 1.1 + rnd() * 1.8; } const y = this.map.heightAt(this.look.x, this.look.z) + 0.6; gy = Math.atan2(this.look.x - e.x, this.look.z - e.z); gp = Math.atan2(y - e.y, Math.hypot(this.look.x - e.x, this.look.z - e.z)); this.scoped = this.lookT < 1.2; }
    const sw = K.swing * dt * (tr ? 1 : 0.45), dy = wrap(gy - this.yaw), dp = gp - this.pitch; const f = 1 - Math.exp(-7 * dt); this.yaw = wrap(this.yaw + clamp(dy * f * 1.6, -sw, sw)); this.pitch += clamp(dp * f * 1.6, -sw, sw);
    if (this.shake > 0) { this.yaw += (rnd() - 0.5) * 0.05 * dt * 60 * 0.2; this.pitch += (rnd() - 0.5) * 0.04 * dt * 60 * 0.2; }
    if (this.quake > 0) { this.yaw += (rnd() - 0.5) * 0.02; this.pitch += (rnd() - 0.5) * 0.014; if (rnd() < 0.985) return null; }
    if (!tr || !T || tr.sure < 0.8 || this.bolt > 0 || this.blind > 0) return null; if (tr.fireAt === undefined) tr.fireAt = K.delay[0] + rnd() * (K.delay[1] - K.delay[0]); tr.fireAt -= dt;
    const off = Math.hypot(wrap(gy - this.yaw), gp - this.pitch); if (tr.fireAt > 0 || off > 0.012 || now - tr.last > 450) return null;
    if (tr.clear < 0.3 && rnd() < 0.985) return null; // something is in the way right now
    tr.fireAt = undefined; this.shots++; const late = this.late; this.bolt = SNIPER.boltTime * K.bolt * (this.mods?.bolt || 1) * (late?.heat ? LATE.bolt : 1); this.ex *= 0.4; this.ey *= 0.4; tr.time *= 0.75;
    const cp = Math.cos(this.pitch); return createShot({ id: this.shots, by: this.id, o: e, d: { x: Math.sin(this.yaw) * cp, y: Math.sin(this.pitch), z: Math.cos(this.yaw) * cp }, mods: { ...(this.mods || {}), speed: (this.mods?.speed || 1) * (this.late?.heat ? LATE.speed : 1), pellets: this.late?.buck ? LATE.pellets : 0 } });
  }

  /** How well can I make out this animal right now? Adds up over time until I am sure. */
  see(t, dt, clouds) {
    const e = this.eye, s = t.state, b = t.T.bounds, dx = b.x - e.x, dy = b.y - e.y, dz = b.z - e.z, d = Math.hypot(dx, dy, dz); let m = this.seen.get(t.id); if (!m) this.seen.set(t.id, m = { sure: 0, x: b.x, y: b.y, z: b.z, vx: 0, vz: 0, last: 0, clear: 0 }); let clear = 0;
    if (s.act !== ACT.BURROW && s.sink < t.sp.h * 0.9) { t.T.points(this.pts); for (const p of this.pts) if (this.map.losClear(e.x, e.y, e.z, p.x, p.y, p.z, true)) clear += 0.25; for (const c of clouds) { const k = clamp(((c.x - e.x) * dx + (c.z - e.z) * dz) / (dx * dx + dz * dz), 0, 1), qx = e.x + dx * k - c.x, qz = e.z + dz * k - c.z; if (qx * qx + qz * qz < c.r * c.r) clear = 0; } } m.clear = clear;
    if (!clear) { m.sure = Math.max(0, m.sure - dt * 0.55); m.x += m.vx * dt; m.z += m.vz * dt; return; }
    const v = Math.hypot(t.vx, t.vz), size = Math.sqrt(t.sp.len * t.sp.h) / d * 60, hide = Math.max(0, 1 - this.map.grassAt(s.x, s.z) * 0.9 / Math.max(0.2, t.sp.h * (1 - 0.35 * s.cr))), off = Math.abs(wrap(Math.atan2(dx, dz) - this.yaw)), focus = off < 0.08 ? 2.2 : off < 0.35 ? 1.1 : off < 0.9 ? 0.4 : 0.08;
    const rate = this.K.spot * clear * clamp(size, 0.6, 2.6) * (0.28 + Math.min(1.7, v * 0.26)) * (0.25 + 0.75 * hide) * Math.pow(clamp(s.vis, 0.02, 1), 1.4) * (s.act === ACT.SWING || s.act === ACT.FLY ? 0.75 : 1) * focus * (t.kind === 'prey' ? 1 : 0.85) * (1 + Math.min(1.2, this.age / 28)) * (this.tipped > 0 && t.kind === 'prey' ? 3 : 1) * (this.late?.heat && t.kind === 'prey' ? 2.5 : 1); // the longer it takes, the better they know where to look
    const q = t.T.aim?.(e, this.aims) || b; m.sure = Math.min(1.3, m.sure + rate * dt * 1.6); m.x = q.x; m.y = q.y; m.z = q.z; m.vx = t.vx; m.vz = t.vz; m.last = t.now || 0; }
  choose(targets) { let best = null; for (const t of targets) { const m = this.seen.get(t.id); if (!m || m.wrong) continue; const s = m.sure + (this.track?.id === t.id ? 0.35 : 0); if (m.sure > 0.35 && (!best || s > best.s)) best = { s, t, m }; } if (!best) { this.track = null; return; } const { t, m } = best; if (!this.track || this.track.id !== t.id) { this.track = { id: t.id, kind: t.kind, pid: t.pid, time: 0, fireAt: undefined }; this.ex = (this.rnd() - 0.5) * this.K.first * 2; this.ey = (this.rnd() - 0.5) * this.K.first * 1.4; } Object.assign(this.track, { x: m.x, y: m.y, z: m.z, vx: m.vx, vz: m.vz, sure: m.sure, last: m.last, clear: m.clear }); }
  /** That was wildlife or a clone: leave it alone for a while. */
  ignore(id) { const m = this.seen.get(id); if (m) m.wrong = true; if (this.track?.id === id) this.track = null; }
}
