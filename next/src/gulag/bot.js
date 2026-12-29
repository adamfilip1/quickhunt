// A duel opponent that behaves like a person: hides, peeks, strafes, panics a little, misses. Node-safe.
import { ray, clear, collide, COVER, ROOM } from './arenamap.js';
const SKILL = { easy: { react: 0.62, err: 0.095, turn: 5, calm: 0.7, lead: 0.2 }, normal: { react: 0.4, err: 0.052, turn: 8, calm: 1, lead: 0.6 }, hard: { react: 0.25, err: 0.027, turn: 12, calm: 1.5, lead: 0.95 } };
// places worth standing at, for one half of the room; the other half is mirrored through the centre
const HALF = [[-5.2, 0.15], [-5.15, -0.9], [-5.1, 0.95], [-3.6, 2.9], [-3.3, 3.5], [-3.0, -2.5], [-2.9, -1.35], [-6.5, -3.4], [-6.8, 3.2], [-3.4, 1.3], [-1.25, 0.6], [-1.2, -0.9], [-1.1, 1.9], [-0.9, -2.1], [-0.4, 3.7], [-0.4, -3.7], [-4.3, -2.2], [-4.4, 2.1]];
const NODES = [...HALF, ...HALF.map(([x, z]) => [-x, -z])];
const walkable = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.2); for (let i = 0; i <= n; i++) { const p = { x: a[0] + (b[0] - a[0]) * i / n, z: a[1] + (b[1] - a[1]) * i / n }, x = p.x, z = p.z; collide(p, 0.31); if (Math.hypot(p.x - x, p.z - z) > 0.06) return false; } return true; };
let GRAPH = null; const graph = () => GRAPH || (GRAPH = NODES.map(a => NODES.map((b, j) => a !== b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 5 && walkable(a, b) ? j : -1).filter(j => j >= 0)));
/** Next point on the way to node g (breadth first over the visibility graph). */
function route(from, g) { if (walkable(from, NODES[g])) return NODES[g]; const G = graph(), prev = new Map(), q = []; NODES.forEach((n, i) => { if (Math.hypot(n[0] - from[0], n[1] - from[1]) < 6 && walkable(from, n)) { prev.set(i, -1); q.push(i); } }); while (q.length) { const i = q.shift(); if (i === g) { let k = i; while (prev.get(k) >= 0) k = prev.get(k); return NODES[k]; } for (const j of G[i]) if (!prev.has(j)) { prev.set(j, i); q.push(j); } } return NODES[g]; }

export class DuelBot {
  constructor(skill = 'normal', rnd = Math.random) { this.k = SKILL[skill] || SKILL.normal; this.rnd = rnd; this.goal = -1; this.goalT = 0; this.see = 0; this.lost = 9; this.ex = 0; this.ey = 0; this.strafe = 1; this.strafeT = 0; this.duck = 0; this.burst = 0; this.pause = 0; this.fear = 0; this.last = null; this.hp = 1e9; this.aimPart = 1.25; this.i = { mx: 0, mz: 0, dx: 0, dy: 0, sprint: false, crouch: false, fire: false, reload: false }; }
  pick(f, foe) { // a new spot: closer to cover when hurt or reloading, otherwise somewhere with a view
    let best = -1, bs = -1e9; const shy = f.rl > 0 || f.hp < 45 || f.ammo < 2; for (let k = 0; k < NODES.length; k++) { const n = NODES[k], d = Math.hypot(n[0] - f.x, n[1] - f.z), e = Math.hypot(n[0] - foe.x, n[1] - foe.z); if (d < 0.7 || d > 7) continue; const seen = clear([n[0], 1.6, n[1]], [foe.x, 1.4, foe.z]), low = clear([n[0], 0.95, n[1]], [foe.x, 1.5, foe.z]); let s = this.rnd() * 3.2 - d * 0.35 - Math.abs(e - 5.5) * 0.3; if (shy) s += (low ? 0 : 3) + (seen ? 0 : 1.5); else s += (seen ? 1.4 : 0) + (seen && !low ? 1.6 : 0); if (e < 2) s -= 3; if (s > bs) { bs = s; best = k; } }
    this.goal = best; this.goalT = 1.1 + this.rnd() * 2.2;
  }
  think(dt, f, foe, duel) {
    const i = this.i, k = this.k, r = this.rnd; i.fire = i.reload = false; i.sprint = false; const eye = f.eye(), h = 1 - 0.36 * foe.cr, head = [foe.x, 1.62 * h, foe.z], chest = [foe.x, 1.2 * h, foe.z], vis = !foe.dead && (clear(eye, chest) || clear(eye, head)); if (vis) { this.see += dt; this.lost = 0; this.last = [foe.x, foe.z, foe.vx, foe.vz]; } else { this.see = Math.max(0, this.see - dt * 3); this.lost += dt; }
    if (f.hp < this.hp - 1 && this.hp < 1e8) { this.fear = 1; this.goalT = 0; this.ex += (r() - 0.5) * 0.12; this.ey += (r() - 0.5) * 0.08; if (r() < 0.45) this.duck = 0.5 + r() * 0.6; } this.hp = f.hp; this.fear = Math.max(0, this.fear - dt * 0.8);
    // aim: a spring that chases the target with human noise on top
    const L = this.last || [-f.x, 0, 0, 0], t = vis ? k.lead * 0.09 : 0, tx = L[0] + L[2] * t, tz = L[1] + L[3] * t, dist = Math.hypot(tx - f.x, tz - f.z), n = Math.exp(-dt * 1.6); this.ex = this.ex * n + (r() - 0.5) * k.err * 3.4 * Math.sqrt(dt); this.ey = this.ey * n + (r() - 0.5) * k.err * 2.6 * Math.sqrt(dt); const settle = 1 + 2.2 * Math.exp(-this.see * 2.5) + this.fear + (Math.hypot(f.vx, f.vz) > 3 ? 0.5 : 0), ay = vis && this.aimPart > 1.4 && !clear(eye, chest) ? 1.62 : vis && !clear(eye, chest) ? 1.6 : this.aimPart;
    const wantYaw = Math.atan2(tx - f.x, tz - f.z) + this.ex * settle, wantP = Math.atan2(ay * (vis ? h : 1) - eye[1], dist) + this.ey * settle; let dy = wantYaw - f.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const dp = wantP - f.pitch, g = 1 - Math.exp(-dt * k.turn); i.dx = -dy * g / duel.sens; i.dy = -dp * g / duel.sens;
    if (duel.t < 0) { i.mx = i.mz = 0; i.crouch = duel.t < -1 && Math.sin(duel.t * 9 + this.hp) > 0.4; return i; } // nervous squats before the bell
    // feet
    this.goalT -= dt; this.strafeT -= dt; if (this.strafeT < 0) { this.strafe = r() < 0.5 ? -1 : 1; this.strafeT = 0.35 + r() * 0.8; this.aimPart = r() < 0.3 ? 1.58 : 1.2; } const at = this.goal >= 0 && Math.hypot(NODES[this.goal][0] - f.x, NODES[this.goal][1] - f.z) < 0.35; if (this.goal < 0 || this.goalT < 0 || (at && !vis && this.lost > 0.9)) this.pick(f, foe);
    let mx = 0, mz = 0; if (this.goal >= 0 && !at) { const w = route([f.x, f.z], this.goal), a = Math.atan2(w[0] - f.x, w[1] - f.z) - f.yaw; mz = Math.cos(a); mx = -Math.sin(a); } if (vis && (at || this.see > 0.3)) { mx = mx * 0.45 + this.strafe * 0.8; mz *= 0.5; } i.mx = mx; i.mz = mz; i.sprint = !vis && mz > 0.7 && this.lost > 0.5; this.duck = Math.max(0, this.duck - dt); if (vis && this.duck === 0 && r() < dt * 0.35) this.duck = 0.4 + r() * 0.7; i.crouch = this.duck > 0 || (at && !vis && f.rl > 0);
    // trigger
    this.pause = Math.max(0, this.pause - dt); if (f.rl <= 0 && (f.ammo === 0 || (f.ammo <= 2 && this.lost > 1.1) || (f.ammo <= 4 && this.lost > 2.5))) i.reload = true;
    if (vis && this.see > k.react * (0.75 + this.fear * 0.5) && this.pause === 0 && Math.abs(dy) < 0.11 + 0.5 / Math.max(1.5, dist) * 0.4 && Math.abs(dp) < 0.12 && f.ammo > 0) { i.fire = true; if (++this.burst >= 1 + Math.floor(r() * 3)) { this.burst = 0; this.pause = (0.25 + r() * 0.55) / k.calm; } else this.pause = 0.1 / k.calm; }
    return i;
  }
}
void ray; void COVER; void ROOM;
