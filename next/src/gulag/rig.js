// Skeleton maths for the hunters: poses, forward kinematics, two-bone IK. Pure JS, Node-safe.
// Every joint's rest rotation is identity, so a joint rotation is simply "turned by q from the A-pose, in the parent's frame":
// X points to the character's left, Y up, Z forward.

export const JOINTS = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'Jaw', 'LeftEye', 'RightEye'];
for (const s of ['Left', 'Right']) { for (const b of ['Shoulder', 'Arm', 'ForeArm', 'Hand']) JOINTS.push(s + b); for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (const k of [1, 2, 3]) JOINTS.push(`${s}Hand${f}${k}`); }
for (const s of ['Left', 'Right']) for (const b of ['UpLeg', 'Leg', 'Foot', 'ToeBase']) JOINTS.push(s + b);
export const J = Object.fromEntries(JOINTS.map((n, i) => [n, i]));
export const NJ = JOINTS.length;
export const PARENT = JOINTS.map(n => {
  const up = { Hips: null, Spine: 'Hips', Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Spine2', Head: 'Neck', Jaw: 'Head', LeftEye: 'Head', RightEye: 'Head' };
  if (n in up) return up[n] ? J[up[n]] : -1;
  const s = n.startsWith('Left') ? 'Left' : 'Right', b = n.slice(s.length);
  const p = { Shoulder: 'Spine2', Arm: s + 'Shoulder', ForeArm: s + 'Arm', Hand: s + 'ForeArm', UpLeg: 'Hips', Leg: s + 'UpLeg', Foot: s + 'Leg', ToeBase: s + 'Foot' }[b];
  if (p) return J[p]; const k = +b.slice(-1); return J[k === 1 ? s + 'Hand' : s + b.slice(0, -1) + (k - 1)];
});

// ---------------------------------------------------------------- small quaternion helpers on arrays: [x, y, z, w]
export const qmul = (a, b, o = [0, 0, 0, 1]) => { const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b; o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; return o; };
export const qinv = a => [-a[0], -a[1], -a[2], a[3]];
export const qnorm = a => { const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1; return [a[0] / l, a[1] / l, a[2] / l, a[3] / l]; };
export const qrot = (q, v) => { const [x, y, z, w] = q, [a, b, c] = v, tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a); return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx]; };
export const qaxis = (x, y, z, a) => { const l = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2) / l; return [x * s, y * s, z * s, Math.cos(a / 2)]; };
/** Turn right-handed about X (nod down +), Y (look to the character's left +), Z (tilt to the right +), applied in the order Y X Z. */
export const euler = (x = 0, y = 0, z = 0) => { const cx = Math.cos(x / 2), sx = Math.sin(x / 2), cy = Math.cos(y / 2), sy = Math.sin(y / 2), cz = Math.cos(z / 2), sz = Math.sin(z / 2); return [sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz]; };
export const qslerp = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1; if (d < 0) { d = -d; s = -1; } let u = 1 - t, v = t; if (d < 0.9995) { const th = Math.acos(d), k = Math.sin(th); u = Math.sin(u * th) / k; v = Math.sin(v * th) / k; } return qnorm([a[0] * u + b[0] * v * s, a[1] * u + b[1] * v * s, a[2] * u + b[2] * v * s, a[3] * u + b[3] * v * s]); };
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], len = a => Math.hypot(a[0], a[1], a[2]);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Rotation that takes the frame (x axis a, z axis roughly n) onto (b, m). */
export function frameTo(a, n, b, m) { return qmul(basis(b, m), qinv(basis(a, n))); }
function basis(x, n) { x = unit(x); let z = sub(n, mul(x, dot(n, x))); z = len(z) < 1e-5 ? unit(cross(x, Math.abs(x[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])) : unit(z); const y = cross(z, x); return fromAxes(x, y, z); }
/** Quaternion from three orthonormal axes. */
export function fromAxes(x, y, z) {
  const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2], t = m00 + m11 + m22; let s;
  if (t > 0) { s = 0.5 / Math.sqrt(t + 1); return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
  if (m00 > m11 && m00 > m22) { s = 2 * Math.sqrt(1 + m00 - m11 - m22); return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  if (m11 > m22) { s = 2 * Math.sqrt(1 + m11 - m00 - m22); return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  s = 2 * Math.sqrt(1 + m22 - m00 - m11); return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}
/** Look rotation: z axis along f, y axis near up. */
export function lookQ(f, up = [0, 1, 0]) { const z = unit(f); let x = cross(up, z); x = len(x) < 1e-4 ? [1, 0, 0] : unit(x); return fromAxes(x, cross(z, x), z); }

/** One pose: joint rotations relative to the rest pose plus the movement of the hips in metres. */
export class Pose {
  constructor() { this.q = new Float32Array(NJ * 4); this.hip = [0, 0, 0]; this.reset(); }
  reset() { this.q.fill(0); for (let i = 3; i < this.q.length; i += 4) this.q[i] = 1; this.hip[0] = this.hip[1] = this.hip[2] = 0; return this; }
  copy(p) { this.q.set(p.q); this.hip[0] = p.hip[0]; this.hip[1] = p.hip[1]; this.hip[2] = p.hip[2]; return this; }
  get(j) { const i = j * 4; return [this.q[i], this.q[i + 1], this.q[i + 2], this.q[i + 3]]; }
  set(j, q) { this.q.set(q, j * 4); return this; }
  /** Turn a joint further, in its parent's frame (before = false) or in its own frame. */
  turn(j, q, own = false) { return this.set(j, own ? qmul(this.get(j), q) : qmul(q, this.get(j))); }
  /** Blend towards another pose; mask(j) -> 0..1 limits it to some joints. */
  blend(p, w, mask) {
    if (w <= 0) return this; const a = this.q, b = p.q;
    for (let j = 0, i = 0; j < NJ; j++, i += 4) {
      const k = mask ? w * mask[j] : w; if (k <= 0) continue; const s = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3] < 0 ? -k : k, u = 1 - k;
      let x = a[i] * u + b[i] * s, y = a[i + 1] * u + b[i + 1] * s, z = a[i + 2] * u + b[i + 2] * s, q = a[i + 3] * u + b[i + 3] * s; const l = 1 / (Math.hypot(x, y, z, q) || 1); a[i] = x * l; a[i + 1] = y * l; a[i + 2] = z * l; a[i + 3] = q * l;
    }
    const k = mask ? w * mask[0] : w; for (let i = 0; i < 3; i++) this.hip[i] += (p.hip[i] - this.hip[i]) * k; return this;
  }
}

/** Joint weights for layering: 1 for the upper body, 0 for hips and legs. */
export const UPPER = new Float32Array(NJ).map((_, j) => { const n = JOINTS[j]; return /Leg|Foot|Toe|Hips/.test(n) ? 0 : n === 'Spine' ? 0.35 : n === 'Spine1' ? 0.7 : 1; });

/** A skeleton with its proportions. rest = joint positions of the A-pose in the model frame. */
export class Rig {
  constructor(rest) {
    this.rest = rest; this.off = new Float32Array(NJ * 3); this.wq = Array.from({ length: NJ }, () => [0, 0, 0, 1]); this.wp = Array.from({ length: NJ }, () => [0, 0, 0]);
    for (let j = 0; j < NJ; j++) for (let k = 0; k < 3; k++) this.off[j * 3 + k] = rest[j * 3 + k] - (PARENT[j] >= 0 ? rest[PARENT[j] * 3 + k] : 0);
    this.hand = {}; for (const [s, k] of [['Left', 1], ['Right', -1]]) { // how a hand lies at rest: finger direction, palm normal, axis that curls the fingers
      const F = unit(sub(this.restPos(J[s + 'HandMiddle1']), this.restPos(J[s + 'Hand']))), I = unit(sub(this.restPos(J[s + 'HandIndex1']), this.restPos(J[s + 'HandPinky1']))), N = unit(mul(cross(F, I), k)), T = unit(sub(this.restPos(J[s + 'HandThumb3']), this.restPos(J[s + 'HandThumb1'])));
      this.hand[s] = { F, N, curl: unit(cross(F, N)), thumb: unit(cross(T, add(mul(N, 0.75), mul(F, 0.35)))) }; }
    this.hipY = rest[1]; this.soleY = rest[J.LeftFoot * 3 + 1];
  }
  restPos(j) { return [this.rest[j * 3], this.rest[j * 3 + 1], this.rest[j * 3 + 2]]; }
  /** World (model frame) rotations and positions of all joints. */
  fk(pose, from = 0) {
    const { off, wq, wp } = this, q = pose.q;
    for (let j = from; j < NJ; j++) { const p = PARENT[j], i = j * 4, l = [q[i], q[i + 1], q[i + 2], q[i + 3]]; if (p < 0) { wq[j] = l; wp[j] = [off[0] + pose.hip[0], off[1] + pose.hip[1], off[2] + pose.hip[2]]; continue; } wq[j] = qmul(wq[p], l); const v = qrot(wq[p], [off[j * 3], off[j * 3 + 1], off[j * 3 + 2]]), P = wp[p]; wp[j] = [P[0] + v[0], P[1] + v[1], P[2] + v[2]]; }
    return this;
  }
  /** Give joint j the world rotation q (its parents must be up to date). */
  setWorld(pose, j, q) { pose.set(j, qnorm(qmul(qinv(this.wq[PARENT[j]]), q))); this.wq[j] = q; }
  /**
   * Two-bone IK. limb: 'LeftArm' | 'RightArm' | 'LeftUpLeg' | 'RightUpLeg'. Puts the wrist or ankle at `target` (model frame), the elbow or knee
   * towards `pole` (a direction), and optionally gives the hand or foot the world rotation endQ. w blends with the pose that is already there.
   */
  ik(pose, limb, target, pole, endQ = null, w = 1) {
    if (w <= 0) return; const a = J[limb], side = limb.startsWith('Left') ? 'Left' : 'Right', arm = limb.endsWith('Arm'), b = J[side + (arm ? 'ForeArm' : 'Leg')], c = J[side + (arm ? 'Hand' : 'Foot')];
    const old = w < 1 ? [pose.get(a), pose.get(b), pose.get(c)] : null, S = this.wp[a], ra = sub(this.restPos(b), this.restPos(a)), rb = sub(this.restPos(c), this.restPos(b)), l1 = len(ra), l2 = len(rb);
    let d = sub(target, S), L = len(d); const max = (l1 + l2) * 0.9995, min = Math.abs(l1 - l2) + 0.02; if (L > max) { d = mul(d, max / L); L = max; } else if (L < min) { d = L > 1e-4 ? mul(d, min / L) : [0, -min, 0]; L = min; }
    const x = unit(d), cosA = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), h = l1 * Math.sqrt(Math.max(0, 1 - cosA * cosA)); let p = sub(pole, mul(x, dot(pole, x))); p = len(p) < 1e-4 ? unit(cross(x, [1, 0, 0])) : unit(p);
    const E = add(S, add(mul(x, l1 * cosA), mul(p, h))), T = add(S, d); // elbow, wrist
    // hinge axis at rest: elbows bend forward, knees bend backward
    const nRest = arm ? unit(cross(ra, [0, 0, 1])) : unit(cross([0, 0, 1], ra)), n = unit(cross(x, p)), hinge = arm ? mul(n, -1) : mul(n, -1);
    const u = sub(E, S), v = sub(T, E), qa = frameTo(ra, nRest, u, arm ? hinge : hinge); this.setWorld(pose, a, qa); this.fkOne(pose, b);
    let qb = frameTo(rb, nRest, v, hinge);
    if (endQ) { // share the twist of the hand with the forearm so the wrist does not wring
      const rel = qmul(qinv(qb), endQ), ax = unit(rb), tw = 2 * Math.atan2(rel[0] * ax[0] + rel[1] * ax[1] + rel[2] * ax[2], rel[3]); const t = Math.atan2(Math.sin(tw), Math.cos(tw)); if (arm) qb = qmul(qb, qaxis(ax[0], ax[1], ax[2], t * 0.55));
    }
    this.setWorld(pose, b, qb); this.fkOne(pose, c); if (endQ) this.setWorld(pose, c, endQ);
    if (old) { pose.set(a, qslerp(old[0], pose.get(a), w)); pose.set(b, qslerp(old[1], pose.get(b), w)); pose.set(c, qslerp(old[2], pose.get(c), w)); }
    this.fk(pose, a);
  }
  fkOne(pose, j) { const p = PARENT[j], v = qrot(this.wq[p], [this.off[j * 3], this.off[j * 3 + 1], this.off[j * 3 + 2]]); this.wp[j] = add(this.wp[p], v); this.wq[j] = qmul(this.wq[p], pose.get(j)); }
}

/** Curl the fingers of one hand: 0 = flat, 1 = fist. thumb and index can differ. */
export function curl(pose, rig, side, k, { thumb = k, index = k } = {}) {
  const h = rig.hand[side], c = h.curl, t = h.thumb;
  for (const [f, n] of [['Index', index], ['Middle', k], ['Ring', k], ['Pinky', k]]) for (let i = 1; i <= 3; i++) pose.set(J[`${side}Hand${f}${i}`], qaxis(c[0], c[1], c[2], n * [1.3, 1.6, 1.0][i - 1]));
  for (let i = 1; i <= 3; i++) pose.set(J[`${side}HandThumb${i}`], qaxis(t[0], t[1], t[2], thumb * [0.35, 0.55, 0.75][i - 1]));
}
/** World rotation for a hand whose fingers point along f with the palm facing n. */
export function handQ(rig, side, f, n) { const h = rig.hand[side]; return frameTo(h.F, h.N, f, n); }
