// Animal state (SPEC 4.5) -> bone matrices. A pure function of (state, time): nothing is remembered between calls.
// Bones have rest axes parallel to the model axes: +X left, +Y up, +Z forward. Turning a bone about X by +a tips it nose-down.
import { ACT } from '../core/config.js';

const sin = Math.sin, cos = Math.cos, PI = Math.PI, TAU = PI * 2, G = 9.81;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t, frac = x => x - Math.floor(x);
const wob = (t, s = 0) => 0.6 * sin(t * 0.9 + s) + 0.4 * sin(t * 2.17 + s * 1.7);           // slow, aperiodic looking, -1..1
/** one bump per period, at a different moment each time */
const pulse = (t, period, width, s = 0) => { const k = Math.floor(t / period + s), r = frac(sin(k * 127.1 + s * 311.7) * 43758.5), x = (frac(t / period + s) - r * (1 - width)) / width; return x > 0 && x < 1 ? sin(x * PI) : 0; };

/** Speeds where walk gives way to trot and trot to gallop, from leg length (dynamic similarity). */
export function gaitSpeeds(leg) { const k = Math.sqrt(G * leg); return [0.62 * k, 1.5 * k]; }
/** Weights of idle, walk, trot, run at speed v. */
export function gaitWeights(v, leg, trot, out = {}) {
  const [a, b] = gaitSpeeds(leg); v = Math.abs(v); out.idle = 1 - clamp(v / (0.3 * a));
  if (trot) { out.walk = 1 - ss(a * 0.95, a * 1.35, v); out.run = ss(b * 0.9, b * 1.15, v); out.trot = 1 - out.walk - out.run; } else { out.run = ss(a * 1.05, b * 0.8, v); out.walk = 1 - out.run; out.trot = 0; }
  const m = 1 - out.idle; out.walk *= m; out.trot *= m; out.run *= m; return out;
}
const _w = {};
/** Metres travelled per gait cycle at speed v: advance the phase by v * dt / strideAt(g, v). g = {leg, walk, trot, run} (strides). */
export function strideAt(g, v) { const w = gaitWeights(v, g.leg, g.trot, _w); return Math.max(0.05, w.walk * g.walk + w.trot * (g.trot || 0) + w.run * (g.run || g.walk)); }

/** the act an ability plays: only then does its duration time the end of the pose */
const VERB_ACT = { zen: ACT.REST, playdead: ACT.PLAYDEAD, roar: ACT.SPECIAL, trumpet: ACT.SPECIAL, dazzle: ACT.SPECIAL, spit: ACT.SPECIAL, camo: ACT.SPECIAL, leap: ACT.AIR, breach: ACT.AIR, roll: ACT.ROLL, slide: ACT.SLIDE, shell: ACT.SHELL, ball: ACT.BALL, fly: ACT.FLY, burrow: ACT.BURROW };

export class Poser {
  constructor(asset, species) {
    this.asset = asset; this.sp = species; const B = asset.bones, n = B.length; this.n = n; this.par = Int16Array.from(B, b => b.parent); this.rest = new Float64Array(n * 3); this.off = new Float64Array(n * 3);
    B.forEach((b, i) => { for (let k = 0; k < 3; k++) { const v = b.pos.getComponent(k); this.rest[i * 3 + k] = v; this.off[i * 3 + k] = v - (b.parent >= 0 ? B[b.parent].pos.getComponent(k) : 0); } });
    this.L = new Float64Array(n * 4); this.W = new Float64Array(n * 4); this.P = new Float64Array(n * 3); this.S = new Float64Array(n).fill(1); this.T = [0, 0, 0]; this.M = new Float32Array(n * 16); this.seed = 0; this.extra = { sway: [0, 0, 0, 0], breath: 0, fan: 0, lift: 0, run: 0, pivot: 0 };
    this.roles(B); this.measure(B); this.big = 1; /* big head mode: how many times its size the head has */ this.skull = []; for (let i = Math.max(0, this.head); i < n; i++) if (i === this.head || this.skull.includes(this.par[i])) this.skull.push(i);
  }
  measure(B) {
    const f = this.asset.feet, R = this.rest, g = this.asset.base, sp = this.sp;
    this.legs.forEach(l => { const e = l.ch[l.ch.length - 1], ft = Object.values(f).find(x => l.ch.includes(x.b)) || { b: e, p: [R[e * 3], 0, R[e * 3 + 2]] }; l.foot = ft.p; l.fb = ft.b; l.len = 0; for (let i = 0; i + 1 < l.ch.length; i++) l.len += Math.hypot(...[0, 1, 2].map(k => R[l.ch[i + 1] * 3 + k] - R[l.ch[i] * 3 + k])); l.top = R[l.ch[0] * 3 + 1]; });
    const hind = this.legs.filter(l => !l.front), fr = this.legs.filter(l => l.front); this.hip = hind.length ? hind[0].top : this.asset.height * 0.5; this.zH = hind.length ? R[hind[0].ch[0] * 3 + 2] : -0.3; this.sho = fr.length ? fr[0].top : this.hip; this.zF = fr.length ? R[fr[0].ch[0] * 3 + 2] : 0.3;
    let lo = 1e9, hi = -1e9, wide = 0, rear = 1e9; for (let i = 0; i < g.n; i++) { const p = B[g.bi[i * 4]]; if (p.part !== 'body') continue; const x = g.pos[i * 3], y = g.pos[i * 3 + 1]; rear = Math.min(rear, g.pos[i * 3 + 2]); if (g.bw[i * 4] > 140 && !/^[FH][LR]/.test(p.role)) { lo = Math.min(lo, y); hi = Math.max(hi, y); if (!this.asset.clips.fly || !/^wing/.test(p.role)) /* its wings are spread in the file */ wide = Math.max(wide, Math.abs(x)); } }
    this.belly = lo > 1e8 ? this.asset.height * 0.4 : lo; this.back = hi < -1e8 ? this.asset.height * 0.7 : hi; this.half = wide || sp.w / 2; this.rear = rear > 1e8 ? -sp.len / 2 : rear; this.mid = (this.belly + this.back) / 2;
    { const T = this.tail, e = T[T.length - 1]; let far = 0; this.tailTip = null; if (T.length) for (let i = 0; i < g.n; i++) if (g.bi[i * 4] === e && g.bw[i * 4] > 120) { const q = [0, 1, 2].map(k => g.pos[i * 3 + k] - R[e * 3 + k]), l = Math.hypot(...q); if (l > far) { far = l; this.tailTip = [...q, Math.hypot(...[0, 1, 2].map(k => g.pos[i * 3 + k] - R[T[0] * 3 + k]))]; } } }
    const c = this.asset.clips; this.leg = Math.max(0.05, this.hip); this.gait = { leg: this.leg, walk: c.walk?.stride || sp.len, trot: c.trot?.stride || 0, run: c.run?.stride || (c.walk?.stride || sp.len) * 1.3 }; this.draught = sp.water === 'dive' ? this.back * 0.9 : mix(this.belly, this.back, 0.72);
  }
  roles(B) {
    const by = r => B.findIndex(b => b.role === r), seq = p => B.map((b, i) => [b.role.match(new RegExp('^' + p + '(\\d+)$')), i]).filter(x => x[0]).sort((a, b) => a[0][1] - b[0][1]).map(x => x[1]);
    if (B.some(b => b.role)) {
      this.head = by('head'); this.jaw = by('jaw'); this.neck = seq('neck'); this.spine = seq('spine'); this.tail = seq('tail'); this.trunk = seq('trunk'); this.ears = [seq('earL'), seq('earR')]; this.wings = [seq('wingL'), seq('wingR')]; this.legs = [];
      for (const id of ['FL', 'FR', 'HL', 'HR']) { const ch = ['u', 'm', 'l', 'p', 'f'].map(t => by(id + t)).filter(i => i >= 0), s = by(id + 's'); if (ch.length) this.legs.push({ id, front: id[0] === 'F', left: id[1] === 'L', s, ch }); } return;
    }
    // no roles in the file: work them out from part names and the hierarchy
    const kids = i => B.map((b, k) => k).filter(k => B[k].parent === i), P = (i, k) => B[i].pos.getComponent(k), chain = (i, part) => { const o = [i]; for (;;) { const c = kids(o[o.length - 1]).filter(k => B[k].part === part); if (!c.length) return o; o.push(c.sort((a, b) => kids(b).length - kids(a).length)[0]); } }, all = B.map((b, i) => i);
    this.head = B.findIndex(b => b.part === 'head' && (b.parent < 0 || B[b.parent].part !== 'head')); this.jaw = B.findIndex(b => /jaw|mandib|lower_?beak|beak_?l|mouth/i.test(b.name)); this.neck = all.filter(i => B[i].part === 'neck'); const t0 = B.findIndex(b => b.part === 'tail' && B[b.parent]?.part !== 'tail'); this.tail = t0 >= 0 ? chain(t0, 'tail') : []; this.trunk = [];
    this.ears = ['l', 'r'].map(s => all.filter(i => /ear/i.test(B[i].name) && (P(i, 0) > 0) === (s === 'l'))); this.wings = ['l', 'r'].map(s => all.filter(i => /wing|flipper/i.test(B[i].name) && (P(i, 0) > 0) === (s === 'l'))); this.legs = [];
    const top = all.filter(i => B[i].part === 'leg' && (B[i].parent < 0 || B[B[i].parent].part !== 'leg')).map(i => chain(i, 'leg')).filter(c => c.length > 1), zs = top.map(c => P(c[0], 2)), zm = zs.length ? (Math.min(...zs) + Math.max(...zs)) / 2 : 0, two = zs.length < 3;
    top.forEach((c, i) => { const front = !two && zs[i] > zm, left = P(c[c.length - 1], 0) > 0, s = c.length > 3 && Math.abs(P(c[0], 0)) < Math.abs(P(c[1], 0)) * 0.4 ? c.shift() : -1; this.legs.push({ id: (front ? 'F' : 'H') + (left ? 'L' : 'R'), front, left, s, ch: c }); });
    this.spine = []; let i = this.neck[0] ?? this.head; i = i >= 0 ? B[i].parent : -1; while (i > 0) { this.spine.unshift(i); i = B[i].parent; }
  }

  // ---- clip playback
  clear() { this.L.fill(0); this.T[0] = this.T[1] = this.T[2] = 0; this.wsum = 0; this.S.fill(1); }
  /** blends in clip `name` at phase 0..1 with a weight (cubic interpolation between its frames) */
  add(name, ph, w) {
    const c = this.asset.clips[name]; if (!c || w <= 0) return false; const F = c.n, q = c.q, L = this.L, n = this.n; let t, i0, i1, i2, i3;
    if (c.loop) { const f = frac(ph) * F; i1 = Math.floor(f) % F; t = f - Math.floor(f); i0 = (i1 + F - 1) % F; i2 = (i1 + 1) % F; i3 = (i1 + 2) % F; } else { const f = clamp(ph) * (F - 1); i1 = Math.min(F - 1, Math.floor(f)); t = f - i1; i0 = Math.max(0, i1 - 1); i2 = Math.min(F - 1, i1 + 1); i3 = Math.min(F - 1, i1 + 2); }
    const t2 = t * t, t3 = t2 * t; _i[0] = i1; _i[1] = i2; _i[2] = i0; _i[3] = i3; _k[0] = (3 * t3 - 5 * t2 + 2) / 2 * w; _k[1] = (-3 * t3 + 4 * t2 + t) / 2 * w; _k[2] = (-t3 + 2 * t2 - t) / 2 * w; _k[3] = (t3 - t2) / 2 * w;
    for (let k = 0; k < 4; k++) { const m = _k[k]; if (!m) continue; const o = _i[k] * n * 4, am = Math.abs(m); for (let j = 0; j < n * 4; j += 4) { const x = q[o + j], y = q[o + j + 1], z = q[o + j + 2], u = q[o + j + 3], g = L[j] * x + L[j + 1] * y + L[j + 2] * z + L[j + 3] * u < 0 ? -m : m; L[j] += x * g; L[j + 1] += y * g; L[j + 2] += z * g; L[j + 3] += u * g; } const p = _i[k] * 3; this.T[0] += c.t[p] * m; this.T[1] += c.t[p + 1] * m; this.T[2] += c.t[p + 2] * m; }
    this.wsum += w; return true;
  }
  done() { const L = this.L; if (!this.wsum) { for (let i = 0; i < this.n; i++) L[i * 4 + 3] = 1; for (let k = 0; k < 3; k++) this.T[k] = this.rest[k]; return; } for (let j = 0; j < this.n * 4; j += 4) { const l = 1 / (Math.sqrt(L[j] ** 2 + L[j + 1] ** 2 + L[j + 2] ** 2 + L[j + 3] ** 2) || 1); L[j] *= l; L[j + 1] *= l; L[j + 2] *= l; L[j + 3] *= l; } for (let k = 0; k < 3; k++) this.T[k] /= this.wsum; }

  // ---- forward kinematics
  one(i) {
    const L = this.L, W = this.W, P = this.P, O = this.off, p = this.par[i], a = i * 4, x = L[a], y = L[a + 1], z = L[a + 2], w = L[a + 3]; if (p < 0) { W[a] = x; W[a + 1] = y; W[a + 2] = z; W[a + 3] = w; P[i * 3] = this.T[0]; P[i * 3 + 1] = this.T[1]; P[i * 3 + 2] = this.T[2]; return; }
    const b = p * 4, X = W[b], Y = W[b + 1], Z = W[b + 2], K = W[b + 3]; W[a] = K * x + X * w + Y * z - Z * y; W[a + 1] = K * y - X * z + Y * w + Z * x; W[a + 2] = K * z + X * y - Y * x + Z * w; W[a + 3] = K * w - X * x - Y * y - Z * z;
    const s = this.S[p], ox = O[i * 3] * s, oy = O[i * 3 + 1] * s, oz = O[i * 3 + 2] * s, tx = 2 * (Y * oz - Z * oy), ty = 2 * (Z * ox - X * oz), tz = 2 * (X * oy - Y * ox); P[i * 3] = P[p * 3] + ox + K * tx + Y * tz - Z * ty; P[i * 3 + 1] = P[p * 3 + 1] + oy + K * ty + Z * tx - X * tz; P[i * 3 + 2] = P[p * 3 + 2] + oz + K * tz + X * ty - Y * tx;
  }
  fk() { for (let i = 0; i < this.n; i++) this.one(i); }
  /** W[i] was changed: write it back as a local rotation */
  back1(i) { const p = this.par[i], W = this.W, L = this.L, a = i * 4; if (p < 0) { for (let k = 0; k < 4; k++) L[a + k] = W[a + k]; return; } const b = p * 4, X = -W[b], Y = -W[b + 1], Z = -W[b + 2], K = W[b + 3], x = W[a], y = W[a + 1], z = W[a + 2], w = W[a + 3]; L[a] = K * x + X * w + Y * z - Z * y; L[a + 1] = K * y - X * z + Y * w + Z * x; L[a + 2] = K * z + X * y - Y * x + Z * w; L[a + 3] = K * w - X * x - Y * y - Z * z; }
  /** multiply the world rotation of bone i from the left by a quaternion */
  lmul(i, x, y, z, w) { const W = this.W, a = i * 4, X = W[a], Y = W[a + 1], Z = W[a + 2], K = W[a + 3]; W[a] = w * X + x * K + y * Z - z * Y; W[a + 1] = w * Y - x * Z + y * K + z * X; W[a + 2] = w * Z + x * Y - y * X + z * K; W[a + 3] = w * K - x * X - y * Y - z * Z; }
  /** turn bone i about a model axis (0 x, 1 y, 2 z) through its joint */
  turn(i, axis, ang) { if (i === undefined || i < 0 || !ang) return; this.one(i); const s = sin(ang / 2); this.lmul(i, axis === 0 ? s : 0, axis === 1 ? s : 0, axis === 2 ? s : 0, cos(ang / 2)); this.back1(i); }
  /** same, about the axis as carried along by the parent bone */
  bend(i, axis, ang) { if (i === undefined || i < 0 || !ang) return; const L = this.L, a = i * 4, s = sin(ang / 2), w = cos(ang / 2), x = axis === 0 ? s : 0, y = axis === 1 ? s : 0, z = axis === 2 ? s : 0, X = L[a], Y = L[a + 1], Z = L[a + 2], K = L[a + 3]; L[a] = w * X + x * K + y * Z - z * Y; L[a + 1] = w * Y - x * Z + y * K + z * X; L[a + 2] = w * Z + x * Y - y * X + z * K; L[a + 3] = w * K - x * X - y * Y - z * Z; this.one(i); }
  /** point the segment from bone i to its child c along a direction (model space), k = how much */
  aim(i, c, dx, dy, dz, k = 1) {
    if (i < 0 || c < 0 || k <= 0) return; this.one(i); this.one(c); const P = this.P; let ax = P[c * 3] - P[i * 3], ay = P[c * 3 + 1] - P[i * 3 + 1], az = P[c * 3 + 2] - P[i * 3 + 2]; const l = 1 / (Math.hypot(ax, ay, az) || 1), m = 1 / (Math.hypot(dx, dy, dz) || 1); ax *= l; ay *= l; az *= l; dx *= m; dy *= m; dz *= m;
    let x = ay * dz - az * dy, y = az * dx - ax * dz, z = ax * dy - ay * dx, w = 1 + ax * dx + ay * dy + az * dz; if (w < 1e-4) { x = 1; y = 0; z = 0; w = 0; } const q = Math.hypot(x, y, z, w); if (k < 1) { const an = Math.acos(clamp(w / q, -1, 1)) * k, s0 = Math.hypot(x, y, z) || 1, s = sin(an) / s0; x *= s; y *= s; z *= s; w = cos(an); } else { x /= q; y /= q; z /= q; w /= q; } this.lmul(i, x, y, z, w); this.back1(i); this.one(c);
  }
  /** rotate the whole body about a point */
  tip(axis, ang, px, py, pz) { const s = sin(ang / 2), w = cos(ang / 2), x = axis === 0 ? s : 0, y = axis === 1 ? s : 0, z = axis === 2 ? s : 0, T = this.T; this.one(0); this.lmul(0, x, y, z, w); this.back1(0); const X = T[0] - px, Y = T[1] - py, Z = T[2] - pz, tx = 2 * (y * Z - z * Y), ty = 2 * (z * X - x * Z), tz = 2 * (x * Y - y * X); T[0] = px + X + w * tx + y * tz - z * ty; T[1] = py + Y + w * ty + z * tx - x * tz; T[2] = pz + Z + w * tz + x * ty - y * tx; }
  /** position of a leg's contact point (needs up to date W, P) */
  footAt(l, o) { const b = l.fb, R = this.rest, W = this.W, P = this.P, x = l.foot[0] - R[b * 3], y = l.foot[1] - R[b * 3 + 1], z = l.foot[2] - R[b * 3 + 2], X = W[b * 4], Y = W[b * 4 + 1], Z = W[b * 4 + 2], K = W[b * 4 + 3], tx = 2 * (Y * z - Z * y), ty = 2 * (Z * x - X * z), tz = 2 * (X * y - Y * x); o[0] = P[b * 3] + x + K * tx + Y * tz - Z * ty; o[1] = P[b * 3 + 1] + y + K * ty + Z * tx - X * tz; o[2] = P[b * 3 + 2] + z + K * tz + X * ty - Y * tx; return o; }
  /** bend a leg so that its last bone reaches (x,y,z); the last bone keeps its orientation. Needs up to date W, P. */
  ik(l, x, y, z) {
    const c = l.ch, n = c.length, P = this.P; if (n < 3) { if (n === 2) this.aim(c[0], c[1], x - P[c[0] * 3], y - P[c[0] * 3 + 1], z - P[c[0] * 3 + 2]); return; } const J = _j, D = _d; let tot = 0; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) J[i * 3 + k] = P[c[i] * 3 + k]; for (let i = 0; i + 1 < n; i++) tot += D[i] = Math.hypot(J[i * 3 + 3] - J[i * 3], J[i * 3 + 4] - J[i * 3 + 1], J[i * 3 + 5] - J[i * 3 + 2]);
    const rx = J[0], ry = J[1], rz = J[2], dx = x - rx, dy = y - ry, dz = z - rz, dl = Math.hypot(dx, dy, dz), mx = tot * 0.995; if (dl > mx) { x = rx + dx * mx / dl; y = ry + dy * mx / dl; z = rz + dz * mx / dl; }
    if (dl < tot * 0.93) { const kk = (0.93 - dl / tot) * tot * 0.12; for (let i = 1; i < n - 1; i++) J[i * 3 + 2] += (l.front ? (i === 1 ? -1 : 1) : (i === 1 ? 1 : -1)) * kk; } // joints give way in the anatomical direction
    for (let it = 0; it < 8; it++) { const e = (n - 1) * 3; J[e] = x; J[e + 1] = y; J[e + 2] = z; for (let i = n - 2; i >= 0; i--) pull(J, i, i + 1, D[i]); J[0] = rx; J[1] = ry; J[2] = rz; for (let i = 1; i < n; i++) pull(J, i, i - 1, D[i - 1]); }
    const e = c[n - 1], W = this.W, kx = W[e * 4], ky = W[e * 4 + 1], kz = W[e * 4 + 2], kw = W[e * 4 + 3]; for (let i = 0; i + 1 < n; i++) this.aim(c[i], c[i + 1], J[i * 3 + 3] - J[i * 3], J[i * 3 + 4] - J[i * 3 + 1], J[i * 3 + 5] - J[i * 3 + 2]); W[e * 4] = kx; W[e * 4 + 1] = ky; W[e * 4 + 2] = kz; W[e * 4 + 3] = kw; this.back1(e);
  }
  /** directions for the segments of a leg from the top down (x outwards) */
  limb(l, dirs, k) { const c = l.ch, sx = l.left ? 1 : -1; for (let i = 0; i + 1 < c.length; i++) { const d = dirs[Math.min(i, dirs.length - 1)]; this.aim(c[i], c[i + 1], d[0] * sx, d[1], d[2], k); } this.one(c[c.length - 1]); }
  look(hy, hp) { const nk = this.neck, n = nk.length, H = this.head; if (H < 0) return; const a = n ? 0.6 / n : 0; for (const i of nk) { this.turn(i, 1, hy * a); this.turn(i, 0, -hp * a); } this.turn(H, 1, hy * (n ? 0.4 : 1)); this.turn(H, 0, -hp * (n ? 0.4 : 1)); }
  /** open the mouth: turn the jaw about the head's own left-right axis */
  open(ang) { const i = this.jaw; if (i < 0) return; const p = this.par[i]; this.one(p); this.one(i); const W = this.W, X = W[p * 4], Y = W[p * 4 + 1], Z = W[p * 4 + 2], K = W[p * 4 + 3], s = sin(ang / 2); this.lmul(i, (1 - 2 * (Y * Y + Z * Z)) * s, 2 * (X * Y + K * Z) * s, 2 * (X * Z - K * Y) * s, cos(ang / 2)); this.back1(i); }

  /** The whole thing. s = state, time in seconds. Leaves bone matrices in this.M and a few shader inputs in this.extra. */
  solve(s, time) {
    const C = this.asset.clips, sp = this.sp, X = this.extra, t = time + this.seed * 7.3, v = s.v || 0, at = s.at || 0, act = s.act | 0, cr = clamp(s.cr || 0), talk = clamp(s.talk || 0), D = VERB_ACT[sp.ability?.verb] === act ? sp.ability.dur : 0; X.fan = X.lift = X.pivot = 0; this.wake = 0; this.clear();
    const w = gaitWeights(v, this.leg, this.gait.trot, this.gw || (this.gw = {})), idle = C.idle, run = clamp(w.run + w.trot * 0.5), ph = s.ph || 0, dead = act === ACT.PLAYDEAD || act === ACT.DEAD, end = b => D ? 1 - ss(Math.max(b, D - b), D, at) : 1;
    const loco = k => { if (idle) this.add('idle', t / idle.dur, w.idle * k); if (C.walk) this.add('walk', ph, w.walk * k); if (C.trot) this.add('trot', ph, w.trot * k); this.add(C.run ? 'run' : 'walk', ph, w.run * k); }, stand = () => { if (idle) this.add('idle', 0.05, 1); else loco(1); };
    let mode = '';
    switch (act) {
      case ACT.DEAD: case ACT.PLAYDEAD: { this.wake = act === ACT.PLAYDEAD && D ? ss(D - 0.7, D, at) : 0; if (C.death) { const k = ss(0, 0.12, at) * (1 - this.wake); loco(1 - k); this.add('death', at / Math.min(1.5, C.death.dur), k); } else { loco(1); mode = 'fall'; } break; }
      case ACT.SPECIAL: if (C.special) { const k = ss(0, 0.15, at) * end(0.3); loco(1 - k); this.add('special', at / C.special.dur, k); } else { loco(1); mode = 'special'; } break;
      case ACT.FLY: if (C.fly) { this.add('fly', t / C.fly.dur, 1); mode = 'flyclip'; } else { stand(); mode = 'fly'; } break;
      case ACT.SWIM: if (C.swim) this.add('swim', v > 0.2 ? ph : t * 0.5, 1); else { if (idle) this.add('idle', t / idle.dur, 0.35); this.add('walk', v > 0.3 ? ph * 0.8 : t * 0.7, 0.65); } mode = 'swim'; break;
      case ACT.REST: if (C.rest) { const k = ss(0, 0.5, at) * end(0.45); loco(1 - k); this.add('rest', t / C.rest.dur, k); } else { loco(1); mode = 'rest'; } break;
      case ACT.CLIMB: if (C.climb) { this.add('climb', ph, 1); mode = 'climbclip'; } else { stand(); mode = 'climb'; } break;
      case ACT.SWING: if (C.swing) { this.add('swing', ph, 1); mode = 'hang'; } else { stand(); mode = 'swing'; } break;
      case ACT.BALL: if (C.ball) { this.add('ball', at / 0.35, 1); mode = 'ballclip'; } else { stand(); mode = 'ball'; } break;
      case ACT.SHELL: if (C.shell) { const k = end(0.35); loco(1 - k); this.add('shell', at / 0.35, k); } else { stand(); mode = 'shell'; } break;
      case ACT.SLIDE: if (C.slide) this.add('slide', C.slide.loop ? t / C.slide.dur : at / C.slide.dur, 1); else { loco(1); mode = 'slide'; } break;
      case ACT.AIR: if (C.air) this.add('air', at / C.air.dur, 1); else { if (C.run) this.add('run', 0.62, 0.55); if (idle) this.add('idle', 0, 0.45); mode = 'air'; } break;
      case ACT.ROLL: loco(1); mode = 'roll'; break;
      case ACT.BURROW: loco(1); mode = 'burrow'; break;
      default: loco(1);
    }
    this.done(); this.fk();
    // ---- life: small motions on top of the clips
    if (!dead) {
      for (let e = 0; e < 2; e++) { const E = this.ears[e]; if (!E.length) continue; const sg = e ? -1 : 1; if (this.trunk.length) { const fl = (0.18 + 0.18 * sin(t * 1.7 + 0.4)) * (1 - run * 0.3); this.turn(E[0], 1, sg * (fl - 0.1)); this.turn(E[1], 1, sg * fl * 0.6); } else { const f = pulse(t, 2.6, 0.12, e * 0.37 + 0.1); this.bend(E[0], 1, sg * (0.25 * wob(t * 0.5, e * 3) * w.idle + f * 0.5)); this.bend(E[0], 0, -0.45 * run - f * 0.2); } }
      const n = this.tail.length, stiff = sp.id === 'crocodile' || sp.id === 'shark' ? 0.3 : 1; for (let i = 0; i < n; i++) this.bend(this.tail[i], 1, (0.16 * wob(t * 1.3, i * 0.5) * (1 - run) + 0.10 * sin(TAU * ph - i * 0.7) * run) * stiff * (i + 1) / n);
      for (let i = 0; i < this.trunk.length; i++) { this.bend(this.trunk[i], 2, 0.05 * wob(t * 0.7, i * 0.35)); this.bend(this.trunk[i], 0, 0.045 * wob(t * 0.55 + 4, i * 0.4) * (i > 2 ? 1.5 : 0.5)); }
      if (cr > 0) this.crouch(cr);
    }
    if (mode) this.act(mode, s, t, at, D, w);
    if (!dead && act === ACT.MOVE) this.liftTail();
    if (!dead) { this.fk(); this.look(clamp(s.hy || 0, -1.5, 1.5), clamp(s.hp || 0, -0.9, 0.9)); if (talk > 0.01) this.speak(talk); }
    if (this.big !== 1) for (const i of this.skull) this.S[i] *= this.big;
    this.fk(); X.breath = dead ? 0 : (0.5 + 0.5 * sin(t * mix(1.7, 5.5, run))) * mix(0.010, 0.016, run) * Math.sqrt(this.asset.height); X.run = dead ? 0 : run; this.finish();
  }
  /** A tail does not hang into the ground: it is raised from its root until the tip is free. */
  liftTail() {
    const L = this.tail, n = L.length, Q = this.tailTip; if (!Q) return; this.fk(); const e = L[n - 1], W = this.W, P = this.P, b = e * 4;
    for (let k = 0; k < 6; k++) { const [x, y, z] = Q, X = W[b], Y = W[b + 1], Z = W[b + 2], K = W[b + 3], tx = 2 * (Y * z - Z * y), ty = 2 * (Z * x - X * z), tz = 2 * (X * y - Y * x), low = P[e * 3 + 1] + y + K * ty + Z * tx - X * tz, back = P[L[0] * 3 + 2] - (P[e * 3 + 2] + z + K * tz + X * ty - Y * tx); if (low > -0.01) return; const a = Math.min(0.5, -low / Math.max(back, 0.3 * Q[3])) / n; for (const i of L) this.turn(i, 0, a); for (const i of L) this.one(i); }
  }
  /** lowers the body with the feet planted, neck stretched forward */
  crouch(k) {
    const legs = this.legs, f = _f, P = this.P; if (!legs.length) return; for (let i = 0; i < legs.length; i++) { const e = legs[i].ch[legs[i].ch.length - 1]; f[i * 3] = P[e * 3]; f[i * 3 + 1] = P[e * 3 + 1]; f[i * 3 + 2] = P[e * 3 + 2]; }
    this.T[1] -= Math.min(this.leg * 0.36, Math.max(0, this.belly - 0.12 * this.leg)) * k; const nk = this.neck, a = 0.5 * k / Math.max(1, nk.length); this.fk(); for (const i of nk) this.turn(i, 0, a); this.turn(this.head, 0, -0.42 * k); this.fk(); for (let i = 0; i < legs.length; i++) this.ik(legs[i], f[i * 3] * (1 + 0.12 * k), f[i * 3 + 1], f[i * 3 + 2]); this.fk();
  }
  speak(k) { if (this.jaw >= 0) { this.turn(this.head, 0, -0.10 * k); this.open(0.42 * k); } else { const nk = this.neck; if (nk.length) this.turn(nk[nk.length - 1], 0, 0.10 * k); this.turn(this.head, 0, -0.22 * k); } }

  /** Procedural poses for everything 0 A.D. has no clip for. Entered with smooth weights so that nothing pops. */
  act(mode, s, t, at, D, w) {
    const T = this.T, legs = this.legs, leg = this.leg, H = this.asset.height, X = this.extra, nk = this.neck, inn = ss(0, 0.18, at), out = D ? 1 - ss(D - 0.35, D, at) : 1, ph = s.ph || 0;
    switch (mode) {
      case 'air': { // push off, gather, reach for the ground
        const dur = /leap|breach/.test(this.sp.ability?.verb || '') && D ? D : 2 * Math.sqrt(2 * Math.max(0.3, this.sp.jump) / G), p = clamp(at / dur), up = ss(0, 0.2, p) * (1 - ss(0.35, 0.6, p)), tuck = ss(0.15, 0.4, p) * (1 - ss(0.62, 0.9, p)), land = ss(0.55, 0.92, p); this.tip(0, -0.30 * (1 - ss(0.1, 0.55, p)) * inn + 0.22 * land, 0, this.mid, 0); this.fk();
        for (const l of legs) { const c = l.front ? [[0.05, -0.75 + 0.25 * tuck, 0.55 - 0.9 * tuck + 0.25 * land], [0.02, -0.7 - 0.3 * land, 0.35 + 0.5 * tuck + 0.1 * land], [0, -0.55 - 0.4 * land, -0.9 * tuck + 0.25 * land], [0, -0.8, -0.3 * tuck + 0.2 * land]] : [[0.05, -0.8, -0.35 * up + 0.75 * tuck + 0.45 * land], [0.02, -0.55, -0.85], [0, -0.65 - 0.3 * land, -0.75 * up + 0.4 * tuck + 0.45 * land], [0, -0.8, -0.5 * up + 0.2 * land]]; this.limb(l, l.ch.length <= 3 ? [c[0], c[2]] : c, 0.85 * ss(0, 0.12, at)); }
        for (const i of nk) this.turn(i, 0, (0.18 * up - 0.12 * land) / nk.length); break; }
      case 'fall': { // no death clip: the knees give way, then it topples like a wardrobe
        const fallT = 0.42 + 0.22 * Math.sqrt(H), a = clamp((at - 0.1) / fallT), g = a * a * (1.6 - 0.6 * a), q = at - fallT - 0.1, b = q > 0 ? Math.exp(-q * 7) * Math.abs(sin(q * 13)) * 0.08 : 0, r = PI / 2 * 0.97 * (g - b) * (1 - this.wake), r2 = clamp(r / 1.5); this.tip(2, r, -this.half * 0.55, 0, 0); T[1] += this.half * 0.12 * r2; this.fk();
        for (const i of nk) this.turn(i, 2, 0.16 * r2 / nk.length); for (const l of legs) { this.turn(l.ch[0], 0, (l.front ? -0.18 : 0.14) * r2 * (l.left ? 1 : 0.55)); this.turn(l.ch[0], 2, (l.left ? 0.12 : -0.2) * r2); } break; }
      case 'special': this.special(t, at, D, inn * out, w); break;
      case 'rest': { const k = ss(0, 0.55, at) * (D ? 1 - ss(D - 0.5, D, at) : 1); this.lie(k); for (const i of nk) this.turn(i, 0, (0.55 + 0.04 * sin(t * 1.4)) * 0.5 * k / nk.length); break; }
      case 'climb': { // upright on the bark, belly to the trunk (+Z); hands and feet take turns. y = 0 is the hind feet.
        this.tip(0, -PI / 2, 0, 0, 0); T[2] += this.belly - 0.20 * leg; this.fk();
        for (const l of legs) { const a = TAU * (ph + (l.front === l.left ? 0 : 0.5)), u = sin(a), r = Math.max(0, cos(a)) * 0.25; this.limb(l, l.front ? [[0.42, 0.55 + 0.35 * u, 0.45 - r], [-0.10, 0.62 + 0.3 * u, 0.72 - r], [-0.35, 0.5, 0.6]] : [[0.62, 0.30 + 0.25 * u, 0.55], [0.15, -0.82, 0.25 + 0.2 * r], [-0.1, -0.25, 0.9]], 0.92); }
        for (const i of nk) this.turn(i, 0, 0.12); this.turn(this.head, 0, 0.35); this.fk(); let y = 0, n = 0; for (const l of legs) if (!l.front) { y += this.footAt(l, _p)[1]; n++; } if (n) T[1] -= y / n; break; }
      case 'climbclip': break;
      case 'swing': { this.tip(0, -1.05 + 0.22 * sin(TAU * ph), 0, this.sho, this.zF); this.fk(); for (const l of legs) { const a = sin(TAU * ph + (l.left ? 0 : PI)); this.limb(l, l.front ? [[0.25, 0.9, 0.35 + 0.55 * a], [0.02, 1, 0.12 + 0.5 * a], [0, 1, 0.1]] : [[0.2, -0.85, 0.45 + 0.2 * a], [0.05, -0.75, -0.55 + 0.15 * a], [0, -0.7, 0.5]], 0.95); } } // falls through: hang from the higher hand
      case 'hang': { this.fk(); let y = -1e9; for (const l of legs) if (l.front) y = Math.max(y, this.footAt(l, _p)[1]); if (y > -1e8) T[1] -= y; break; }
      case 'ball': { for (const i of this.spine) this.bend(i, 0, 0.75 * inn); for (const i of nk) this.bend(i, 0, 0.75 * inn); this.bend(this.head, 0, 0.5 * inn); for (const i of this.tail) this.bend(i, 0, -0.6 * inn); this.fk(); for (const l of legs) this.limb(l, l.front ? [[0.1, -0.2, -0.9], [0, -0.1, 0.95], [0, 0, 1]] : [[0.1, -0.1, 0.95], [0, -0.1, -0.95], [0, 0, 1]], 0.9 * inn); } // falls through
      case 'ballclip': { this.fk(); const P = this.P, a = this.spine.length ? this.spine[this.spine.length >> 1] : 0, r = Math.max(0.05, (this.back - this.belly) * 0.52), cy = P[a * 3 + 1] * 0.75, cz = (P[2] + P[a * 3 + 2]) / 2; this.tip(0, TAU * ph, P[a * 3], cy, cz); T[1] += r - cy; break; }
      case 'shell': { const q = inn * out; for (const l of legs) { this.S[l.ch[0]] = mix(1, 0.35, q); this.limb(l, [[0.3, 0, l.front ? -1 : 1]], q); } for (const i of nk) this.S[i] = mix(1, 0.25, q); if (this.head >= 0) this.S[this.head] = mix(1, 0.6, q); for (const i of this.tail) this.S[i] = mix(1, 0.3, q); T[1] -= Math.max(0, this.belly - 0.01) * q; { const a = TAU * ph, up = (this.back - this.belly) * 0.5, lo = this.asset.box ? (this.asset.box[5] - this.asset.box[2]) * 0.40 : up; if (Math.abs(sin(a / 2)) > 0.01) { this.fk(); this.tip(0, a * q, 0, up, (this.zF + this.zH) / 2); T[1] += (Math.hypot(up * cos(a), lo * sin(a)) - up) * q; } } break; }
      case 'slide': { const q = ss(0, 0.2, at) * (D ? 1 - ss(D - 0.25, D, at) : 1); T[1] -= Math.max(0, this.belly - 0.02) * q; this.tip(0, (0.10 - 0.05 * sin(t * 9)) * q, 0, this.belly, 0); this.fk(); for (const l of legs) this.limb(l, l.front ? [[0.75, -0.12, -0.65], [0.5, -0.05, -0.85]] : [[0.25, -0.05, -1], [0.1, 0, -1]], q); for (const i of nk) this.turn(i, 0, -0.35 * q / nk.length); break; }
      case 'swim': { T[1] += 0.025 * leg * sin(t * 2.4); this.tip(0, -0.08 - 0.02 * sin(t * 2.4), 0, this.mid, 0); this.fk(); for (const i of nk) this.turn(i, 0, -0.32 / nk.length); break; } // s.y already contains the draught
      case 'roll': { const q = ss(0, 0.12, at) * out; for (const l of legs) this.limb(l, l.front ? [[0.55, -0.45, -0.75]] : [[0.5, -0.4, -0.8]], 0.8 * q); X.pivot = Math.max(this.mid, this.half * 0.8) * 0.9; break; }
      case 'burrow': { const q = ss(0, 0.25, at); this.tip(0, 0.7 * q, 0, this.mid, 0); this.fk(); for (const l of legs) if (l.front) this.limb(l, [[0.2, -0.5, 0.7 + 0.4 * sin(t * 26 + (l.left ? 0 : PI))]], 0.8 * q); break; }
      case 'fly': { const f = t * TAU * (this.sp.size === 'tiny' ? 5.2 : 3.6), q = ss(0, 0.12, at), a = sin(f), b = sin(f - 0.9); X.lift = q; this.tip(0, -0.28 * q, 0, this.mid, 0); this.fk(); this.wings.forEach((W, i) => { const sg = i ? -1 : 1; this.turn(W[0], 2, sg * (0.75 + 0.95 * a) * q); this.turn(W[0], 1, sg * -0.15 * q); this.turn(W[1], 2, sg * (0.25 + 0.5 * b) * q); }); for (const l of legs) this.limb(l, [[0.15, -0.8, -0.45 + 0.25 * sin(f + (l.left ? 0 : 1.7))], [0, -0.6, -0.8], [0, -0.5, 0.6]], 0.8 * q); for (const i of nk) this.turn(i, 0, 0.12); T[1] += 0.03 * H * a; break; }
    }
    this.fk();
  }
  /** lie down on the belly with folded legs */
  lie(k) {
    if (k <= 0) return; this.T[1] -= Math.max(0, this.belly - 0.02) * k; this.fk();
    for (const l of this.legs) { this.limb(l, l.front ? [[0.10, -0.45, -0.85], [0.03, -0.12, 0.98], [0, -0.04, 1], [0, -0.02, 1]] : [[0.42, -0.10, 0.92], [0.10, -0.42, -0.9], [0.02, -0.05, 1], [0, -0.02, 1]], k); const f = this.footAt(l, _p); if (f[1] < 0.01) this.turn(l.ch[0], 0, clamp((f[1] - 0.01) / (l.len || 1), -0.6, 0)); } this.fk();
  }
  /** signature poses */
  special(t, at, D, k, w) {
    const id = this.sp.id, T = this.T, nk = this.neck, H = this.head, legs = this.legs, X = this.extra, shake = sin(t * 47) * 0.5 + sin(t * 31) * 0.5, p = clamp(at / (D || 1.5)), front = (l, a, b) => { this.turn(l.ch[0], 0, a); this.turn(l.ch[1], 0, b); };
    if (this.trunk.length) { // elephants: trunk up, ears out, one foot off the ground
      const baby = id === 'babyelephant', tr = this.trunk, n = tr.length, a = k * (0.92 + 0.08 * sin(t * 5)), tot = baby ? 2.9 : 2.5, st = a * ss(0.1, 0.35, p) * (1 - ss(0.5, 0.75, p)); for (const i of nk) this.turn(i, 0, -0.16 * a); this.turn(H, 0, -0.26 * a + 0.012 * shake * a); this.fk(); for (let i = 0; i < n; i++) { const u = i / (n - 1); this.turn(tr[i], 0, -tot / n * a * (1.25 - 0.5 * u) * (i > n - 3 ? 0.7 : 1.05)); if (baby) this.turn(tr[i], 1, 0.12 * a * sin(t * 6 - i * 0.4)); }
      this.ears.forEach((E, e) => { const sg = e ? -1 : 1; this.turn(E[0], 1, sg * (0.75 + 0.06 * sin(t * 9)) * a); this.turn(E[1], 1, sg * 0.25 * a); }); this.open(0.32 * a); for (const l of legs) if (l.front && l.left && w.idle > 0.5) front(l, -0.35 * st, 0.55 * st); return; }
    if (id === 'peacock') { X.fan = ss(0, 0.45, at) * (D ? 1 - ss(D - 0.3, D, at) : 1); for (const i of nk) this.turn(i, 0, -0.12 * k); this.tip(0, 0.06 * k, 0, 0, 0); return; }
    if (id === 'camel') { const g = ss(0.02, 0.10, p) * (1 - ss(0.10, 0.15, p)), h = ss(0.10, 0.14, p) * (1 - ss(0.2, 0.35, p)); for (const i of nk) this.turn(i, 0, (-0.35 * g + 0.4 * h) / nk.length); this.turn(H, 0, -0.3 * g + 0.15 * h); this.open(0.5 * h); return; }
    if (id === 'muskox' || id === 'bull') { const c = at * 2.6, a = Math.max(0, sin(TAU * c)) * k * (1 - clamp(w.run + w.trot)); for (const l of legs) if (l.front && l.left === (Math.floor(c) % 2 === 0)) front(l, -0.55 * a, 0.9 * a); for (const i of nk) this.turn(i, 0, 0.3 * k / nk.length); return; }
    if (id === 'wolf') { for (const i of nk) this.turn(i, 0, -0.95 * k / nk.length); this.turn(H, 0, -0.35 * k); this.open(0.22 * k); return; }
    // roar and everybody else's call: brace, head forward, mouth wide open
    const a = k * ss(0.03, 0.22, p), cat = /lion|tiger|bear/.test(id); T[1] -= 0.04 * this.leg * a; for (const i of nk) this.turn(i, 0, ((cat ? 0.12 : -0.45) * a + 0.012 * shake * a) / nk.length); this.turn(H, 0, (cat ? -0.30 : -0.22) * a + 0.02 * shake * a); this.open((cat ? 0.62 : 0.4) * a);
  }
  finish() {
    const M = this.M, W = this.W, P = this.P, R = this.rest, S = this.S;
    for (let i = 0; i < this.n; i++) { const a = i * 4, x = W[a], y = W[a + 1], z = W[a + 2], w = W[a + 3], k = S[i], o = i * 16, xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z, rx = R[i * 3], ry = R[i * 3 + 1], rz = R[i * 3 + 2];
      const m0 = (1 - 2 * (yy + zz)) * k, m1 = 2 * (xy + wz) * k, m2 = 2 * (xz - wy) * k, m4 = 2 * (xy - wz) * k, m5 = (1 - 2 * (xx + zz)) * k, m6 = 2 * (yz + wx) * k, m8 = 2 * (xz + wy) * k, m9 = 2 * (yz - wx) * k, m10 = (1 - 2 * (xx + yy)) * k;
      M[o] = m0; M[o + 1] = m1; M[o + 2] = m2; M[o + 3] = 0; M[o + 4] = m4; M[o + 5] = m5; M[o + 6] = m6; M[o + 7] = 0; M[o + 8] = m8; M[o + 9] = m9; M[o + 10] = m10; M[o + 11] = 0; M[o + 12] = P[i * 3] - (m0 * rx + m4 * ry + m8 * rz); M[o + 13] = P[i * 3 + 1] - (m1 * rx + m5 * ry + m9 * rz); M[o + 14] = P[i * 3 + 2] - (m2 * rx + m6 * ry + m10 * rz); M[o + 15] = 1; }
  }
}
const _j = new Float64Array(24), _d = new Float64Array(8), _f = new Float64Array(24), _p = [0, 0, 0], _i = [0, 0, 0, 0], _k = [0, 0, 0, 0];
function pull(J, i, j, d) { const a = i * 3, b = j * 3, x = J[a] - J[b], y = J[a + 1] - J[b + 1], z = J[a + 2] - J[b + 2], l = d / (Math.hypot(x, y, z) || 1e-9); J[a] = J[b] + x * l; J[a + 1] = J[b + 1] + y * l; J[a + 2] = J[b + 2] + z * l; }
