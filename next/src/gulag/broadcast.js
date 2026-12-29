// The camera for everybody who watches: picks shots like a sports director, cuts on action, never looks through a pillar for long.
import * as THREE from 'three';
import { ROOM, clear } from './arenamap.js';
import { dirOf } from './duel.js';

const V = new THREE.Vector3();
export class Broadcast {
  constructor(cam) { this.cam = cam; this.kind = 'crane'; this.t = 0; this.len = 3; this.p = new THREE.Vector3(6.5, 3, 3.7); this.l = new THREE.Vector3(0, 1, 0); this.fov = 50; this.star = 'a'; this.fresh = true; this.side = 1; this.focus = 5; }
  cut(kind, star, len = 3.2) { this.kind = kind; if (star) this.star = star; this.t = 0; this.len = len; this.fresh = true; }
  /** something happened: maybe cut to it */
  event(e, duel) { if (e.k === 's' && e.h && this.t > 0.8) this.cut('hit', e.by === 'a' ? 'b' : 'a', 1.3); else if (e.k === 's' && this.t > 2.4 && this.kind !== 'hit') this.cut('shoulder', e.by, 2.6); else if (e.k === 'dead') this.cut('dead', e.by, 99); void duel; }
  want(kind, duel) { // -> position, target, fov
    const a = duel.f.a, b = duel.f.b, s = duel.f[this.star], o = this.star === 'a' ? b : a, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, d = Math.hypot(a.x - b.x, a.z - b.z), t = this.t;
    switch (kind) {
      case 'side': { const z = this.side * (ROOM.hz - 0.45); return [[mx * 0.8 + Math.sin(t * 0.35) * 0.5, 1.95, z], [mx, 1.05, mz * 0.6], Math.min(78, 2 * Math.atan((d * 0.5 + 1.3) / (Math.abs(z - mz) + 0.8)) * 57.3 / 1.62)]; }
      case 'shoulder': { const y = Math.atan2(o.x - s.x, o.z - s.z), f = dirOf(y, 0), k = this.side * 0.52; return [[s.x - f[0] * 1.45 + f[2] * k, 1.86 - s.cr * 0.5, s.z - f[2] * 1.45 - f[0] * k], [o.x * 0.75 + s.x * 0.25, 1.15, o.z * 0.75 + s.z * 0.25], 46]; }
      case 'low': { const k = this.side; return [[mx + k * 1.2, 0.42, k * (ROOM.hz - 0.7)], [mx, 1.0, mz], 62]; }
      case 'crowd': { const z = this.side * (ROOM.hz + 0.75); return [[mx * 0.5 + Math.sin(t * 0.5) * 0.4, 1.75, z], [mx, 1.0, mz], 58]; }
      case 'hit': case 'dead': { const y = Math.atan2(o.x - s.x, o.z - s.z) + (kind === 'dead' ? 0.9 + t * 0.12 : 0.75) * this.side, r = kind === 'dead' ? 2.5 : 1.9; return [[s.x + Math.sin(y) * r, kind === 'dead' ? 0.95 : 1.45, s.z + Math.cos(y) * r], [s.x, kind === 'dead' ? 0.35 : 1.2, s.z], kind === 'dead' ? 52 : 40]; }
      case 'winner': { const y = s.yawShow ?? s.yaw, a2 = y + Math.sin(t * 0.4) * 0.35 + 0.25; return [[s.x + Math.sin(a2) * 2.3, 1.25, s.z + Math.cos(a2) * 2.3], [s.x, 1.22, s.z], 42]; }
      default: { const k = this.side; return [[-k * (ROOM.hx - 1.1), 3.0, k * (ROOM.hz - 0.5)], [mx * 0.8, 0.8, mz * 0.8], 62]; }
    }
  }
  next(duel) { const { a, b } = duel.f, opts = ['side', 'shoulder', 'crane', 'low', 'side', 'crowd']; let best = 'crane', bs = -1; for (const k of opts) { for (const s of [1, -1]) { this.side = s; const st = Math.random() < 0.5 ? 'a' : 'b', o = this.star; this.star = st; const [p] = this.want(k, duel), v = (clear(p, [a.x, 1.3, a.z]) ? 1 : 0) + (clear(p, [b.x, 1.3, b.z]) ? 1 : 0) + Math.random() * 0.9 - (k === this.kind ? 0.8 : 0); if (v > bs) { bs = v; best = [k, s, st]; } this.star = o; } } this.side = best[1]; this.cut(best[0], best[2], 2.6 + Math.random() * 2.4); }
  update(dt, duel, aspect) {
    this.t += dt; if (this.t > this.len && !duel.over) this.next(duel); let [p, l, f] = this.want(this.kind, duel); if (this.kind !== 'crowd') { p[0] = Math.max(-ROOM.hx + 0.25, Math.min(ROOM.hx - 0.25, p[0])); p[2] = Math.max(-ROOM.hz + 0.25, Math.min(ROOM.hz - 0.25, p[2])); } const k = this.fresh ? 1 : 1 - Math.exp(-dt * (this.kind === 'shoulder' ? 6 : 3.2)); this.fresh = false; this.p.lerp(V.set(...p), k); this.l.lerp(V.set(...l), k); this.fov += (f - this.fov) * k; const c = this.cam; c.position.copy(this.p); c.position.x += Math.sin(duel.t * 1.3) * 0.012; c.position.y += Math.sin(duel.t * 1.7) * 0.010; c.fov = Math.min(90, this.fov * (aspect < 1.3 ? 1.35 : 1)); c.near = 0.08; c.aspect = aspect; c.updateProjectionMatrix(); c.lookAt(this.l); this.focus = this.p.distanceTo(this.l);
  }
}
