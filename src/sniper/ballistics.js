// Hunt and Shoot - ballistics. Pure JS: no three.js, no DOM, runs in Node and in the browser.
//
// A bullet is a point under gravity (no drag, so every client gets the same answer from the same shot).
// ShotSim moves it in short exact parabola steps, asks the map for solids and the animals for their real posed surface,
// and keeps track of the closest approach so a miss can be reported to the centimetre.
import { SNIPER, LATE } from '../core/config.js';

/** Guided bullets ("Bend it"): slow enough to steer by hand, no gravity. turn = rad/s the path can bend. */
export const STEER = { speed: 62, turn: 1.25 };
/** Explosive tips: how close to the animal the bullet has to land, in metres. Three-piece: angle between two bullets that fly side by side. */
export const BOOM = 1.7, FAN = 0.0042;
const MAX_RANGE = 420;      // m of flight before we give up on it
const STEP = 1.5;           // m per step
const MAX_THICK = 3.2;      // m, the thickest solid a piercing bullet gets through
const SOLID_OK = { tree: 1, rock: 1, log: 1, stump: 1 };

const V = (x = 0, y = 0, z = 0) => ({ x, y, z });
const len = a => Math.hypot(a.x, a.y, a.z);
const norm = a => { const l = len(a) || 1; return V(a.x / l, a.y / l, a.z / l); };

/**
 * Launch direction for a line of sight `a` so that the bullet crosses that line again at `zero` metres.
 * Exact for any pitch: solves |zero*a + g t^2/2 up| = v t for the flight time t.
 */
export function zeroDirection(a, v, zero = SNIPER.zero, g = SNIPER.gravity) {
  if (!(zero > 0) || !(g > 0)) return norm(a);
  const u = norm(a), b = v * v - zero * g * u.y, disc = b * b - g * g * zero * zero;
  if (disc <= 0) return u;
  const t2 = (b - Math.sqrt(disc)) / (0.5 * g * g), t = Math.sqrt(t2), up = 0.5 * g * t2;
  return norm(V(zero * u.x / (v * t), (zero * u.y + up) / (v * t), zero * u.z / (v * t)));
}

/**
 * Build a shot.
 * `d` is where the shooter looks. With zero > 0 the launch direction is corrected so sights are true at that range.
 * To rebuild a shot that came over the network pass zero: 0 (its d is already the launch direction), or use unpackShot().
 * @returns {{id,by,o,d,a,v,g,zero,mods}} d = launch direction (unit), a = line of sight (unit)
 */
export function createShot({ id = 0, by = null, o, d, v, zero = SNIPER.zero, mods = {}, look }) {
  const guided = (mods.steer || 0) > 0;
  const g = guided ? 0 : SNIPER.gravity;
  const speed = guided ? STEER.speed * (mods.speed || 1) : (v || SNIPER.bulletSpeed * (mods.speed || 1));
  const a = norm(d);
  return {
    id, by, look, o: V(o.x, o.y, o.z), a, d: guided ? a : zeroDirection(a, speed, zero, g), v: speed, g, zero,
    mods: { pierce: mods.pierce | 0, ricochet: mods.ricochet | 0, steer: +mods.steer || 0, golden: +mods.golden || 0, pellets: guided ? 0 : mods.pellets | 0, fan: guided ? 0 : mods.fan | 0, boom: mods.boom | 0 },
  };
}

const R4 = x => Math.round(x * 1e4) / 1e4, R6 = x => Math.round(x * 1e6) / 1e6;
/** Shot as a short plain array for the network (1 mm at 1 km). */
export const packShot = s => [s.id, s.by, R4(s.o.x), R4(s.o.y), R4(s.o.z), R6(s.d.x), R6(s.d.y), R6(s.d.z), R4(s.v), s.g ? 1 : 0, s.mods.pierce, s.mods.ricochet, s.mods.steer, s.mods.golden, s.look | 0, s.mods.pellets | 0, s.mods.fan | 0, s.mods.boom | 0];
/** Length of a packed shot; the sender adds its clock behind it. */
export const SHOT_FIELDS = 18;
/** Inverse of packShot(). Run the shooter's own shot through both once so everybody simulates the same rounded numbers. */
export function unpackShot(m) {
  const d = norm(V(m[5], m[6], m[7]));
  return { id: m[0], by: m[1], o: V(m[2], m[3], m[4]), d, a: d, v: m[8], g: m[9] ? SNIPER.gravity : 0, zero: 0, look: m[14], mods: { pierce: m[10], ricochet: m[11], steer: m[12], golden: m[13], pellets: m[15] | 0, fan: m[16] | 0, boom: m[17] | 0 } };
}

/** All bullets of one pull of the trigger, the first one exactly where the shooter aimed. The same on every computer: the scatter comes from the shot's id. */
export function bulletsOf(shot) {
  const n = Math.max(shot.mods.pellets | 0, shot.mods.fan | 0); if (n < 2) return [shot]; let h = 2166136261; for (const c of shot.by + ':' + shot.id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; const R = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };
  const yaw = Math.atan2(shot.d.x, shot.d.z), pitch = Math.asin(shot.d.y), out = [shot], buck = shot.mods.pellets > 1; for (let i = 1; i < n; i++) { let a = 0, b = 0; if (buck) { const q = i * 2.39996 + R() * 1.2, r = Math.sqrt((i - 0.5 * R()) / (n - 1)) * LATE.spread; a = Math.cos(q) * r; b = Math.sin(q) * r; } else a = ((i + 1) >> 1) * (i & 1 ? 1 : -1) * FAN; const c = Math.cos(pitch + b), d = { x: Math.sin(yaw + a) * c, y: Math.sin(pitch + b), z: Math.cos(yaw + a) * c }; out.push({ ...shot, d, a: d }); }
  return out;
}

/**
 * Where to point the crosshair to hit something at `p` moving with `vel` (m/s): lead plus holdover.
 * Good to about a centimetre inside 200 m. Used by the "Did the maths" augment and handy for bots.
 * @returns {{x,y,z,t}} aim point and flight time in seconds
 */
export function leadPoint(o, p, vel, v = SNIPER.bulletSpeed, zero = SNIPER.zero, g = SNIPER.gravity, out = {}) {
  let t = 0, x = p.x, y = p.y, z = p.z;
  for (let i = 0; i < 4; i++) { t = Math.hypot(x - o.x, y - o.y, z - o.z) / v; x = p.x + (vel?.x || 0) * t; y = p.y + (vel?.y || 0) * t; z = p.z + (vel?.z || 0) * t; }
  out.x = x; out.y = y + 0.5 * g * t * (t - zero / v); out.z = z; out.t = t; return out;
}

const NONE = [];
/** Flight of one bullet. See SPEC 4.6. */
export class ShotSim {
  constructor(shot, map) {
    this.shot = shot; this.map = map;
    this.t = 0; this.done = false; this.travelled = 0;
    this.pos = V(shot.o.x, shot.o.y, shot.o.z);
    this.dir = V(shot.d.x, shot.d.y, shot.d.z);
    this.vel = V(shot.d.x * shot.v, shot.d.y * shot.v, shot.d.z * shot.v);
    this.path = [[0, shot.o.x, shot.o.y, shot.o.z]];
    this.result = null;
    this.pierced = []; this.bounces = [];
    this._pierce = shot.mods.pierce; this._bounce = shot.mods.ricochet;
    this._sy = 0; this._sp = 0;
    this._best = null;        // closest approach to the prey so far
    this._other = null;       // ... and to anything else, only used when there is no prey among the targets
  }

  /** Nudge a guided bullet (mods.steer): radians to add to yaw and pitch. Applied at a limited turn rate. */
  steer(dYaw, dPitch) {
    if (!this.shot.mods.steer || this.done) return;
    this._sy = Math.max(-0.5, Math.min(0.5, this._sy + dYaw)); this._sp = Math.max(-0.5, Math.min(0.5, this._sp + dPitch));
  }

  /**
   * Fly until bullet time tSec. Call it every frame with the targets posed for that moment.
   * targets: [{id, kind:'prey'|'decoy', bounds:{x,y,z,r}, hitTest(ax..bz), closest(ax..bz)}]
   * @returns {boolean} true when the flight is over (see this.result)
   */
  advance(tSec, targets = NONE) {
    this._targets = targets; while (!this.done && this.t < tSec - 1e-9) this._step(Math.min(STEP / this.shot.v, tSec - this.t), targets);
    return this.done;
  }

  _step(dt, targets) {
    const { pos: p, vel: v, shot, map } = this;
    if (shot.mods.steer && (this._sy || this._sp)) this._turn(dt);
    const ax = p.x, ay = p.y, az = p.z;
    const bx = ax + v.x * dt, by = ay + v.y * dt - 0.5 * shot.g * dt * dt, bz = az + v.z * dt;
    let dx = bx - ax, dy = by - ay, dz = bz - az; const L = Math.hypot(dx, dy, dz) || 1e-9; dx /= L; dy /= L; dz /= L;
    this.dir.x = dx; this.dir.y = dy; this.dir.z = dz;

    const solid = map.raycast(ax, ay, az, dx, dy, dz, L);
    let uEnd = solid && solid.dist <= L ? solid.dist / L : 1, hit = null, who = null;
    for (const T of targets) {
      if (segPoint(ax, ay, az, dx, dy, dz, L, T.bounds) > T.bounds.r + 0.02) continue;
      const h = T.hitTest(ax, ay, az, bx, by, bz);
      if (h && h.u <= uEnd) { uEnd = h.u; hit = h; who = T; }
    }
    // closest approach on the part of the step that was really flown
    const ex = ax + dx * L * uEnd, ey = ay + dy * L * uEnd, ez = az + dz * L * uEnd;
    if (!hit) for (const T of targets) {
      const prey = T.kind === 'prey', best = prey ? this._best : this._other;
      if (best && segPoint(ax, ay, az, dx, dy, dz, L * uEnd, T.bounds) - T.bounds.r >= best.dist) continue;
      const c = T.closest(ax, ay, az, ex, ey, ez);
      if (c && (!best || c.dist < best.dist)) {
        const b = { targetId: T.id, dist: c.dist, px: c.px, py: c.py, pz: c.pz, qx: c.qx, qy: c.qy, qz: c.qz, part: c.part, t: this.t + dt * uEnd * c.u, u: c.u, step: this.path.length, fx: dx, fz: dz, len: this.travelled + L * uEnd * c.u, T };
        if (prey) this._best = b; else this._other = b;
      }
    }
    if (hit) {
      const t = this.t + dt * hit.u; this._move(hit.x, hit.y, hit.z, t, L * hit.u);
      this._finish({ targetId: who.id, kind: who.kind, part: hit.part, x: hit.x, y: hit.y, z: hit.z, nx: hit.nx, ny: hit.ny, nz: hit.nz, t }, null); return;
    }
    if (solid && uEnd < 1 || solid && solid.dist <= L) { this._solid(solid, dt, L, dx, dy, dz); return; }

    v.y -= shot.g * dt; this._move(bx, by, bz, this.t + dt, L);
    if (this.travelled > MAX_RANGE || by < -60 || by > 260) this._finish(null, null);
  }

  _turn(dt) {
    const v = this.vel, s = len(v), max = STEER.turn * this.shot.mods.steer * dt;
    const a = Math.max(-max, Math.min(max, this._sy)), b = Math.max(-max, Math.min(max, this._sp)); this._sy -= a; this._sp -= b;
    const yaw = Math.atan2(v.x, v.z) + a, pitch = Math.max(-1.4, Math.min(1.4, Math.asin(v.y / s) + b)), c = Math.cos(pitch) * s;
    v.x = Math.sin(yaw) * c; v.y = Math.sin(pitch) * s; v.z = Math.cos(yaw) * c;
  }

  _solid(s, dt, L, dx, dy, dz) {
    const { shot, vel: v } = this, t = this.t + dt * s.dist / L, rec = { kind: s.kind, id: s.id, x: s.x, y: s.y, z: s.z, nx: s.nx, ny: s.ny, nz: s.nz, t };
    v.y -= shot.g * dt * s.dist / L;
    if (this._pierce > 0 && SOLID_OK[s.kind]) {                       // through and out of the other side
      const T = this._thickness(s, dx, dy, dz);
      if (T > 0) {
        this._pierce--; this._move(s.x, s.y, s.z, t, s.dist);
        rec.ex = s.x + dx * T; rec.ey = s.y + dy * T; rec.ez = s.z + dz * T; rec.thick = T; this.pierced.push(rec);
        this._move(rec.ex + dx * 0.01, rec.ey + dy * 0.01, rec.ez + dz * 0.01, t + (T + 0.01) / len(v), T + 0.01); return;
      }
    }
    if (this._bounce > 0) {                                           // mirror the velocity on the surface, lose a little of it
      this._bounce--; this._move(s.x, s.y, s.z, t, s.dist); this.bounces.push(rec);
      const k = v.x * s.nx + v.y * s.ny + v.z * s.nz; v.x = (v.x - 2 * k * s.nx) * 0.86; v.y = (v.y - 2 * k * s.ny) * 0.86; v.z = (v.z - 2 * k * s.nz) * 0.86;
      const sp = len(v); this.dir.x = v.x / sp; this.dir.y = v.y / sp; this.dir.z = v.z / sp; this.pos.x += s.nx * 0.01; this.pos.y += s.ny * 0.01; this.pos.z += s.nz * 0.01; return;
    }
    this._move(s.x, s.y, s.z, t, s.dist); this._finish(null, rec);
  }

  /** How thick is the solid we just ran into? Looks back at it from the far side. */
  _thickness(s, dx, dy, dz) {
    for (const far of [0.4, 0.8, 1.6, MAX_THICK]) {
      const h = this.map.raycast(s.x + dx * far, s.y + dy * far, s.z + dz * far, -dx, -dy, -dz, far - 0.001);
      if (h && h.kind === s.kind && h.id === s.id && h.dist > 1e-4) return Math.max(0.02, far - h.dist); // nothing seen = still inside: look from further away
    }
    return 0;
  }

  _move(x, y, z, t, d) { const p = this.pos; p.x = x; p.y = y; p.z = z; this.t = t; this.travelled += d; this.path.push([t, x, y, z]); }

  _finish(hit, stop) {
    if (!hit && stop && this.shot.mods.boom) { let near = null; for (const T of this._targets || NONE) { const c = T.closest(stop.x, stop.y, stop.z, stop.x + 0.001, stop.y, stop.z); if (c && c.dist <= BOOM && (!near || c.dist < near.c.dist)) near = { c, T }; } if (near) hit = { targetId: near.T.id, kind: near.T.kind, part: 'body', x: near.c.qx, y: near.c.qy, z: near.c.qz, nx: stop.nx, ny: stop.ny, nz: stop.nz, t: stop.t, boom: true }; }
    this.done = true; const o = this.shot.o, at = hit || null; let miss = null; const b = this._best || this._other;
    if (!hit && b) {
      const ex = b.px - b.qx, ey = b.py - b.qy, ez = b.pz - b.qz, h = Math.hypot(b.fx, b.fz) || 1;
      const right = ex * (-b.fz / h) + ez * (b.fx / h);              // the shooter's right hand
      miss = { targetId: b.targetId, dist: b.dist, side: right < 0 ? 'left' : 'right', high: ey > 0, dx: right, dy: ey, px: b.px, py: b.py, pz: b.pz, qx: b.qx, qy: b.qy, qz: b.qz, part: b.part, t: b.t, len: b.len };
    }
    const q = at || (miss && { x: miss.px, y: miss.py, z: miss.pz }) || stop || this.pos;
    this.result = { hit, stop, miss, range: Math.hypot(q.x - o.x, q.y - o.y, q.z - o.z), ricochets: this.bounces.length, pierced: this.pierced, bounces: this.bounces, length: this.travelled };
  }
}

/** Several bullets at once (buckshot, three-piece). Behaves like one ShotSim: the bullet that did best speaks for all of them. */
export class SpreadSim {
  constructor(shots, map) { this.shot = shots[0]; this.sims = shots.map(s => new ShotSim(s, map)); this.best = this.sims[0]; this.version = 0; this.done = false; this.struck = 0; }
  advance(t, targets = NONE) {
    if (this.done) return true; let all = true; for (const s of this.sims) if (!s.advance(t, targets)) all = false; if (!all) return false; const rank = s => { const r = s.result; return r.hit?.kind === 'prey' ? r.hit.part === 'head' ? -3 : -2 : r.hit ? -1 : r.miss ? r.miss.dist : 1e6; };
    this.best = this.sims.reduce((a, b) => rank(b) < rank(a) - 1e-6 ? b : a); this.struck = this.sims.filter(s => s.result.hit?.kind === 'prey').length; this.done = true; this.version++; return true;
  }
  steer() {}
  get path() { return this.best.path; } get result() { return this.done ? this.best.result : null; } get pos() { return this.best.pos; } get dir() { return this.best.dir; } get t() { return this.best.t; } get travelled() { return this.best.travelled; } get pierced() { return this.best.pierced; } get bounces() { return this.best.bounces; }
}
/** The flight of a shot, one bullet or many. */
export const simFor = (shot, map) => { const L = bulletsOf(shot); return L.length > 1 ? new SpreadSim(L, map) : new ShotSim(shot, map); };

/** Distance from a segment (start a, unit direction d, length L) to a point. */
function segPoint(ax, ay, az, dx, dy, dz, L, c) {
  const px = c.x - ax, py = c.y - ay, pz = c.z - az, s = Math.max(0, Math.min(L, px * dx + py * dy + pz * dz));
  return Math.hypot(px - dx * s, py - dy * s, pz - dz * s);
}

/** Straight line from one point to another as {x,y,z} position at bullet time t (s) on a recorded path. Used by the bullet cam. */
export function pathAt(path, t, out = {}) {
  let i = path.length - 1; if (t >= path[i][0]) { const q = path[i]; out.x = q[1]; out.y = q[2]; out.z = q[3]; return out; }
  let lo = 0, hi = i; while (hi - lo > 1) { const k = (lo + hi) >> 1; if (path[k][0] <= t) lo = k; else hi = k; }
  const a = path[lo], b = path[hi] || a, k = b[0] > a[0] ? Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))) : 0;
  out.x = a[1] + (b[1] - a[1]) * k; out.y = a[2] + (b[2] - a[2]) * k; out.z = a[3] + (b[3] - a[3]) * k; return out;
}
