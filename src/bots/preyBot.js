// The computer as the animal: finds cover that few rifles can see, keeps still, panics with style. Pure logic, runs on the host.
import { ACT } from '../core/config.js';
const TREE = new Set(['climb', 'swing']);

export class PreyBot {
  /** @param ctl AnimalController  @param nests nests that are manned */
  constructor({ ctl, map, nests, skill = 'normal', rnd = Math.random }) { this.c = ctl; this.map = map; this.nests = nests; this.rnd = rnd; this.q = { easy: 0.55, normal: 0.8, hard: 1 }[skill] || 0.8; this.goal = null; this.rest = 0; this.scare = 0; this.zig = 0; this.zigT = 0; this.wait = 0; this.stuck = 0; this.useT = 1 + rnd() * 3; this.last = { x: 0, z: 0 }; this.input = { mx: 0, mz: 0, sprint: false, crouch: false, jump: false, ability: false, lookYaw: 0, lookPitch: 0 }; }
  /** How many manned nests see a body of this height standing there. */
  exposure(x, z, h) { let n = 0; const y = this.map.heightAt(x, z) + h * 0.7; for (const N of this.nests) if (this.map.losClear(N.eye.x, N.eye.y, N.eye.z, x, y, z, true)) n++; return n; }
  pick(near) { const s = this.c.state, h = this.c.sp.h, m = this.map; let best = null; const tries = near ? 14 : 34; for (let i = 0; i < tries; i++) { const a = this.rnd() * 6.283, d = (near ? 6 : 9) + this.rnd() * (near ? 14 : 34); let x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d; const r = Math.hypot(x, z); if (r > m.playR - 3) { x *= (m.playR - 4) / r; z *= (m.playR - 4) / r; } if (m.collide(x, z, this.c.radius + 0.1).hit || (m.inPond(x, z) && this.c.sp.water === 'slow')) continue; const e = this.exposure(x, z, h), g = Math.min(1, m.grassAt(x, z) / Math.max(0.3, h)), w = this.c.sp.water === 'dive' && m.inPond(x, z) ? 1.2 : 0; const score = -e * 1.0 * this.q + g * 1.1 + w - d * 0.012 + this.rnd() * (1.3 - this.q); if (!best || score > best.score) best = { x, z, score, e }; } return best; }
  /** A bullet landed at distance d, or somebody aims at me (0..1). */
  bang(d) { if (d < 9) this.scare = Math.max(this.scare, 1.4 + this.rnd() * 1.6); if (d < 4) this.useT = Math.min(this.useT, 0.15 + this.rnd() * 0.4); }
  /** Shells are coming down there: be somewhere else. */
  flee(x, z) { const s = this.c.state, a = Math.atan2(s.x - x, s.z - z) + (this.rnd() - 0.5); this.rest = 0; this.scare = 3.5; const R = this.map.playR - 4; let gx = s.x + Math.sin(a) * 18, gz = s.z + Math.cos(a) * 18; const l = Math.hypot(gx, gz); if (l > R) { gx *= R / l; gz *= R / l; } this.goal = { x: gx, z: gz }; }
  aimed(level) { if (level > 0.75 && this.rnd() < 0.03 * this.q) this.bang(5); }

  update(dt, phase, now) {
    const c = this.c, s = c.state, I = this.input, A = c.sp.ability; I.jump = false; I.ability = false; this.scare = Math.max(0, this.scare - dt); this.useT -= dt; this.wait -= dt; this.zigT -= dt;
    if (s.act === ACT.SWING || s.act === ACT.CLIMB) { if (this.zigT <= 0) { this.zigT = 1 + this.rnd() * 2.5; this.dir = this.rnd() * 6.283; this.hold = !this.scare && this.rnd() < 0.45; } const go = this.scare || !this.hold; I.mx = go ? Math.sin(this.dir) : 0; I.mz = go ? Math.cos(this.dir) : 0; I.sprint = true; I.crouch = false; if (A.verb === 'climb' && s.at > 7 + this.rnd() * 6) I.ability = true; return I; }
    if (!this.goal || (this.rest <= 0 && this.wait <= 0 && Math.hypot(this.goal.x - s.x, this.goal.z - s.z) < 1.4)) { if (this.goal && this.rest === 0 && !this.scare) { this.rest = 1.2 + this.rnd() * 3.4 * this.q; } else { this.goal = this.pick(!!this.scare); this.rest = 0; this.wait = 0.3; } if (TREE.has(A.verb) && this.rnd() < 0.75) { let t = null, bd = 30; for (const k of this.map.trees) if (k.inPlay && k.kind !== 'dead') { const d = Math.hypot(k.x - s.x, k.z - s.z) + this.rnd() * 10; if (d < bd && Math.hypot(k.x, k.z) < 58) { bd = d; t = k; } } if (t) { const d = Math.hypot(t.x - s.x, t.z - s.z) || 1; this.goal = { x: t.x - (t.x - s.x) / d * (t.r + c.radius + 0.4), z: t.z - (t.z - s.z) / d * (t.r + c.radius + 0.4), tree: true }; this.rest = 0; } } }
    if (this.scare && this.rest > 0) { this.rest = 0; this.goal = this.pick(true); }
    const g = this.goal; if (!g) { I.mx = I.mz = 0; return I; } if (this.rest > 0) { this.rest -= dt; if (this.rest <= 0) { this.rest = 0; this.goal = this.pick(false); } I.mx = I.mz = 0; I.sprint = false; I.crouch = true; }
    else { let a = Math.atan2(g.x - s.x, g.z - s.z); if (this.zigT <= 0) { this.zigT = 0.35 + this.rnd() * 0.7; this.zig = (this.rnd() - 0.5) * (this.scare ? 2.4 : 0.7) * this.q; } a += this.zig + this.stuck; I.mx = Math.sin(a); I.mz = Math.cos(a); I.sprint = phase !== 'hunt' || this.scare > 0 || this.rnd() < 0.985 && I.sprint; if (phase === 'hunt' && !this.scare && this.rnd() < 0.02) I.sprint = this.rnd() < 0.5; I.crouch = false; if (c.dodgeCd <= 0 && phase === 'hunt' && this.rnd() < (this.scare ? 0.05 : 0.008) * this.q) { const side = this.rnd() < 0.5 ? 1 : -1, q = s.yaw + side * (1.1 + this.rnd() * 0.8); I.jump = true; I.mx = Math.sin(q); I.mz = Math.cos(q); }
      const mv = Math.hypot(s.x - this.last.x, s.z - this.last.z); this.slow = mv < 0.6 * dt ? (this.slow || 0) + dt : 0; if (this.slow > 0.5) { this.stuck = (this.rnd() - 0.5) * 3; this.slow = 0; this.unstick = 0.8; } if (this.unstick > 0) { this.unstick -= dt; if (this.unstick <= 0) this.stuck = 0; }
      if (g.tree && Math.hypot(g.x - s.x, g.z - s.z) < 1.7) { I.ability = true; this.goal = null; } }
    this.last.x = s.x; this.last.z = s.z;
    if (phase === 'hunt' && this.useT <= 0 && c.abilityReady && !TREE.has(A.verb)) { const need = this.scare > 0 || (['camo', 'zen', 'herd', 'storm', 'quake', 'mud'].includes(A.verb) && this.rnd() < 0.02); if (need) { I.ability = true; this.useT = 1.5 + this.rnd() * 3; } }
    if (['shell', 'playdead', 'zen'].includes(c.verb)) { I.mx = I.mz = 0; } I.lookYaw = s.yaw + Math.sin(now * 0.0011) * 0.8; return I;
  }
}
