// The tantrums. Each act is a function of its own progress u (0..1) and time t (s) that drives an Actor: slapstick by inverse kinematics.
import * as THREE from 'three';
import { J, Pose, euler, qmul, qrot, add, curl, handQ, lerp3 } from './rig.js';
import { sampleClip } from './hunter.js';

export const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const S = Math.sin, PI = Math.PI, abs = Math.abs, bump = (a, b, c, x) => sm(a, b, x) * (1 - sm(b, c, x)), back = x => { const c = 1.7; x = Math.max(0, Math.min(1, x)) - 1; return 1 + (c + 1) * x ** 3 + c * x * x; };
const prev = new Pose();

/** A hunter as a puppet. All positions in the hunter's own frame: x to their left, y up, z forward; metres. */
export class Actor {
  constructor(h, fx) { this.h = h; this.rig = h.rig; this.fx = fx; this.home = { x: 0, z: 0, yaw: 0 }; this.f = { Left: h.rig.restPos(J.LeftFoot), Right: h.rig.restPos(J.RightFoot) }; this.eye = h.eyeY; this.sh = h.rig.rest[J.LeftArm * 3 + 1]; this.done = new Set(); this.reset(); }
  reset() { this.done.clear(); this.h.body.position.set(0, 0, 0); this.h.body.rotation.set(0, 0, 0); this.h.body.scale.set(1, 1, 1); this.h.rage = 0; this.scaleHead(1); this.h.wearHat(true); this.prop?.removeFromParent(); this.prop = null; }
  scaleHead(k) { this.h.bones[J.Head].scale.setScalar(k); }
  /** Start a pose from a clip. */
  base(clip, t, w = 1) { sampleClip(this.h.clips[clip], t, this.h.pose, this.h.legK); if (w < 1) this.h.pose.blend(sampleClip(this.h.clips.idle, t, prev, this.h.legK), 1 - w); this.lh = this.rh = this.lf = this.rf = null; return this; }
  hip(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const P = this.h.pose; P.hip[0] += x; P.hip[1] += y; P.hip[2] += z; P.turn(0, euler(rx, ry, rz)); return this; }
  spine(x = 0, y = 0, z = 0) { const P = this.h.pose; for (const [j, k] of [[J.Spine, 0.3], [J.Spine1, 0.3], [J.Spine2, 0.4]]) P.turn(j, euler(x * k, y * k, z * k)); return this; }
  head(x = 0, y = 0, z = 0) { const P = this.h.pose; P.set(J.Neck, euler(x * 0.4, y * 0.35, z * 0.4)); P.set(J.Head, euler(x * 0.6, y * 0.65, z * 0.6)); return this; }
  /** Eyes: turn to the left (+) or right, down (+). */
  eyes(y = 0, x = 0) { this.h.pose.set(J.LeftEye, euler(x, y, 0)); this.h.pose.set(J.RightEye, euler(x, y, 0)); return this; }
  feet(l, r) { this.lf = l; this.rf = r; return this; }
  /** Hand target; o: { f: finger direction, n: palm direction, fist, pole, thumb, index } */
  hand(side, p, o = {}) { this[side === 'Left' ? 'lh' : 'rh'] = { p, o }; return this; }
  /** Solve and draw. */
  end(dt) {
    const h = this.h, r = this.rig, P = h.pose; r.fk(P); for (const [s, m, k] of [['Left', 1, 'lf'], ['Right', -1, 'rf']]) { const f = this[k] || this.f[s]; r.ik(P, s + 'UpLeg', f, f.pole || [m * 0.25, 0, 1], f.q || (f[3] !== undefined ? euler(f[3], m * 0.15, 0) : euler(0, m * 0.15, 0))); }
    for (const [s, m, k] of [['Left', 1, 'lh'], ['Right', -1, 'rh']]) { const a = this[k]; if (!a) continue; const o = a.o; r.ik(P, s + 'Arm', a.p, o.pole || [m * 0.8, -0.6, -0.4], o.f ? handQ(r, s, o.f, o.n) : null); if (o.pinch) { curl(P, r, s, 0.42, { thumb: 0.9, index: 0.42 }); } else curl(P, r, s, o.fist ?? 0.25, { thumb: o.thumb ?? o.fist ?? 0.2, index: o.index ?? o.fist ?? 0.25 }); }
    h.apply(dt); return this;
  }
  /** Something in the actor's frame -> world. */
  world(p) { return new THREE.Vector3(...p).applyMatrix4(this.h.root.matrixWorld); }
  once(k, f) { if (!this.done.has(k)) { this.done.add(k); f(); } }
  /** Whole body squash (k < 1) or stretch, volume kept. */
  squash(k) { const w = 1 / Math.sqrt(k); this.h.body.scale.set(w, k, w); return this; }
  face(n, w) { this.h.setFace(n, w); return this; }
  /** Let the hat follow a point of the actor's frame (it must be off the head). */
  hatAt(p, q = [0, 0, 0, 1], sy = 1) { const h = this.h; if (h.hatOn) { h.wearHat(false); h.root.add(h.hat); } h.hat.position.set(...p); h.hat.quaternion.set(...q); h.hat.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy)); return this; }
  headWorld() { return { p: this.rig.wp[J.Head], q: this.rig.wq[J.Head] }; }
}

/** Rip off the hat, slam it down, jump on it until it is a pancake. */
function stomp(a, u, t, dt) {
  const y = a.eye, grab = sm(0, 0.1, u), rip = sm(0.1, 0.16, u), slam = sm(0.17, 0.24, u), T = (u - 0.25) / 0.185, air = u > 0.25 ? abs(S(T * PI)) : 0, land = u > 0.25 ? Math.max(0, 1 - abs(S(T * PI)) * 4) : 0; a.base('idle', t).hip(0, u < 0.25 ? -0.10 * bump(0.12, 0.2, 0.26, u) : -0.12 * land, 0).spine(0.5 * slam * (1 - sm(0.24, 0.3, u)) + (u > 0.25 ? 0.42 : 0) + 0.1 * S(t * 40) * air, 0.15 * S(t * 9), 0).head(u > 0.25 ? 0.35 : -0.25 * rip, 0.12 * S(t * 31), 0);
  a.h.body.position.y = air * 0.46; a.squash(1 - 0.17 * land + 0.10 * air); const up = air * 0.3; a.feet([...lerp3(a.f.Left, [0.09, a.f.Left[1] + up, 0.16], u > 0.25 ? 1 : 0), up * 0.9], [...lerp3(a.f.Right, [-0.09, a.f.Right[1] + up, 0.16], u > 0.25 ? 1 : 0), up * 0.9]);
  const hold = lerp3([0.15, y + 0.13, 0.05], [0.16, y + 0.42, 0.1], rip), low = [0.14, 0.75, 0.5], L = lerp3(lerp3([0.24, 0.9, 0.1], hold, grab), low, slam); const fl = u > 0.27; for (const [s, m] of [['Left', 1], ['Right', -1]]) a.hand(s, fl ? [m * (0.46 + 0.08 * S(t * 23)), 1.2 + 0.35 * air + 0.05 * S(t * 37 + m), 0.12] : [m * L[0], L[1], L[2]], { fist: fl ? 1 : 0.5 }); a.face(u < 0.24 ? 'rage' : land > 0.3 ? 'scream' : 'rage'); a.h.rage = sm(0, 0.5, u) * 0.85;
  if (u < 0.1) { /* still on the head */ } else if (u < 0.2) a.hatAt([0, lerp3(hold, low, slam)[1] + 0.02, L[2] + 0.02], euler(-0.3, 0, 0)); else { const f = sm(0.2, 0.25, u), n = Math.max(0, Math.floor(T)); a.hatAt([0.02 * S(n * 9), 0.5 * (1 - f) + 0.005 + (u > 0.25 ? 0.05 * air * (T % 1 < 0.5 ? 1 : 0.4) : 0), 0.24], euler(0.05 * n, n * 0.7, 0.06 * S(n * 5)), u > 0.25 ? Math.max(0.16, 0.8 - 0.2 * n) * (1 - 0.3 * land) : 1); }
  const n = Math.floor(T + 0.02); if (u > 0.25 && n >= 0) a.once('land' + n, () => a.fx.stomp(a.world([0, 0.03, 0.2]), n)); return a.end(dt);
}
/** Bite the hat and shake it like a terrier. */
function bite(a, u, t, dt) {
  const y = a.eye, k = sm(0.02, 0.14, u), sh = sm(0.16, 0.24, u), w = S(t * 34) * sh, tug = S(t * 17) * sh, m0 = [0, y - 0.075, 0.24]; a.base('idle', t).hip(0, -0.07 * sh, 0, 0, w * 0.10).spine(0.28 * sh + 0.05 * tug, -w * 0.32, 0).head(0.25 * sh, w * 1.05, 0.18 * w); a.feet([0.24, a.f.Left[1], 0.02], [-0.24, a.f.Right[1], 0.02]).end(0); const H = a.headWorld(), mouth = add(H.p, qrot(H.q, [0, y - H.p[1] < 0.02 ? -0.02 : -0.045, 0.145]));
  const c = lerp3([0, y + 0.12, 0.08], add(mouth, qrot(H.q, [0, -0.015, 0.075])), k); void m0; a.hatAt(c, qmul(H.q, euler(-1.35 * k + 0.12 * tug, 0, 0.18 * w)), 1 - 0.22 * abs(tug)); for (const [s, m] of [['Left', 1], ['Right', -1]]) a.hand(s, add(c, qrot(H.q, [m * 0.13, -0.05, 0.03])), { fist: 0.75, f: qrot(H.q, [-m * 0.4, 0.5, 0.75]), n: qrot(H.q, [-m, 0, -0.1]), pole: [m, -0.35, 0.1] });
  a.face('rage'); a.h.setFace('jawOpen', 0.42); a.h.rage = 0.4 + 0.5 * sh; a.fx.shred(a.world(c), sh * dt); return a.end(dt);
}
/** Kick the stump. The stump wins. */
function kick(a, u, t, dt) {
  const wind = bump(0.02, 0.13, 0.19, u), hit = sm(0.16, 0.2, u), hop = sm(0.3, 0.38, u), T = (u - 0.36) / 0.135, up = hop * abs(S(T * PI)), land = hop * Math.max(0, 1 - abs(S(T * PI)) * 3.5); const F = a.f; a.h.body.rotation.y = hop * S(t * 2.1) * 0.9; a.h.body.position.set(hop * 0.16 * S(t * 3), up * 0.24, -0.1 * hop); a.squash(1 - 0.12 * land + 0.07 * up);
  a.base('idle', t).hip(0.03 * hop, -0.05 * hop - 0.1 * land, 0).spine(-0.12 * wind + 0.22 * hit * (1 - hop) + 0.4 * hop, 0.35 * wind - 0.2 * hop, 0).head(0.1 * hop - 0.45 * bump(0.2, 0.26, 0.34, u) - 0.5 * hop * (0.5 + 0.5 * S(t * 9)), 0.2 * S(t * 13) * hop, 0);
  const foot = lerp3(lerp3([F.Right[0], F.Right[1], F.Right[2]], [-0.1, 0.42, -0.5], wind), [-0.07, 0.24, 0.42], hit * (1 - hop)), held = [-0.02, 0.72, 0.34]; const R = lerp3(foot, held, hop); a.feet([F.Left[0] * (1 - 0.7 * hop), F.Left[1], F.Left[2]], Object.assign([...R, -0.35 * hit * (1 - hop) + 0.55 * hop + 0.5 * wind], { pole: [-0.55 * hop - 0.1, 0.2 * hop, 1] }));
  const g = sm(0.28, 0.36, u); for (const [s, m] of [['Left', 1], ['Right', -1]]) a.hand(s, lerp3([m * (0.38 + 0.1 * wind), 1.05 + 0.25 * bump(0.18, 0.24, 0.34, u), 0.1 - m * 0.3 * wind], [held[0] + m * 0.075, held[1] + 0.01, held[2] + 0.07], g), { fist: 0.45 + 0.3 * g }); a.face(u < 0.18 ? 'rage' : u < 0.27 ? 'surprised' : S(t * 9) > 0 ? 'pain' : 'scream'); a.h.rage = 0.35 + 0.5 * hop;
  if (u > 0.19) a.once('hit', () => a.fx.thud(a.world([-0.07, 0.28, 0.6]))); const n = Math.floor(T + 0.02); if (hop > 0.9 && n >= 0) a.once('hop' + n, () => a.fx.hop(a.world([0.05, 0.02, 0]))); return a.end(dt);
}
/** On the belly, fists and feet, like in the sweets aisle. */
function toddler(a, u, t, dt) {
  const d = back(u / 0.16), lie = Math.min(1.04, d), w = t * 27; const B = a.h.body; B.rotation.x = lie * PI / 2; B.position.set(0, 0.17 + 0.5 * bump(0.02, 0.08, 0.16, u) + 0.03 * abs(S(w)), -0.85 * lie); a.base('idle', t).spine(-0.32, 0.12 * S(w * 0.5), 0).head(-0.62 + 0.12 * S(w), 0.28 * S(w * 0.5), 0);
  const y = a.sh; for (const [s, m] of [['Left', 1], ['Right', -1]]) { const p = Math.max(0, S(w + (m > 0 ? 0 : PI))); a.hand(s, [m * 0.27, y + 0.24, 0.15 - 0.40 * p * lie], { fist: 1, pole: [m, 0.1, -0.4], f: [0, 1, 0.1], n: [0, 0.1, 1] }); const q = Math.max(0, S(w * 0.93 + (m > 0 ? PI : 0))), f = a.f[s]; const z = -0.42 * q * lie; const t0 = [f[0], f[1] + 0.10 * q, f[2] + z, 0.9 * lie]; t0.pole = [m * 0.2, -0.2, 1]; a[m > 0 ? 'lf' : 'rf'] = t0; if (p < 0.1 && lie > 0.95) a.once(s + Math.floor((w + (m > 0 ? 0 : PI)) / (2 * PI)), () => a.fx.pound(a.world([m * 0.27, 0.03, 0.62]))); }
  a.face(S(t * 7) > -0.2 ? 'scream' : 'cry'); a.h.setFace('browInnerUp', 0.8); a.h.rage = 0.75 * sm(0.05, 0.5, u); a.fx.tears(a.world([0, 0.42, 0.72]), dt); return a.end(dt);
}
/** The pressure cooker: face fills up from the neck, then steam from both ears. */
function steam(a, u, t, dt) {
  const fill = sm(0.02, 0.5, u), blow = sm(0.5, 0.56, u), v = (0.4 + fill) * 0.008, n = k => S(t * 71 + k * 2.1) * v; a.h.body.position.set(n(1), 0.035 * fill + n(2), n(3)); a.squash(1 + 0.05 * fill + 0.05 * blow + n(4)); a.scaleHead(1 + 0.20 * fill + 0.10 * blow + 2.2 * n(5)); const F = a.f, tip = [0, 0.05 * fill, 0]; a.base('idle', t).hip(0, 0.045 * fill, 0).spine(-0.10 * fill - 0.24 * blow, n(6) * 4, n(7) * 4).head(0.22 * fill * (1 - blow) - 0.62 * blow, n(8) * 5, n(9) * 5).feet([...add(F.Left, tip), 0.35 * fill], [...add(F.Right, tip), 0.35 * fill]);
  for (const [s, m] of [['Left', 1], ['Right', -1]]) a.hand(s, lerp3([m * (0.30 + n(1)), 0.92 + 0.06 * fill + n(2), 0.08], [m * 0.55, 1.12 + n(3), -0.1], blow), { fist: 1, f: [m * 0.2, -1, 0.1], n: [-m, 0, 0], pole: [m, 0.2, -0.5] }); a.face(u < 0.5 ? 'puff' : 'scream'); a.h.rage = fill;
  if (u > 0.46) { a.once('whistle', () => a.fx.whistle(a.world([0, a.eye, 0]))); const H = a.headWorld(), k = 1.25; for (const m of [1, -1]) a.fx.steam(a.world(add(H.p, qrot(H.q, [m * 0.085 * k, 0.035 * k, 0.01]))), a.dirWorld([m, 0.25, -0.05]), dt); } if (blow > 0.5) a.fx.spit(a.world(add(a.headWorld().p, qrot(a.headWorld().q, [0, -0.03, 0.14]))), a.dirWorld(qrot(a.headWorld().q, [0, 0, 1])), dt); return a.end(dt);
}
/** Headbutt the tree. The tree answers with acorns and a nest. */
function butt(a, u, t, dt) {
  const T = (u - 0.08) / 0.17, n = Math.floor(T), ph = ((T % 1) + 1) % 1, on = u > 0.06 && u < 0.6, sw = on ? (ph < 0.6 ? sm(0, 0.6, ph) : 1 - sm(0.6, 0.78, ph)) : u >= 0.6 ? 0.25 : 0, end = sm(0.62, 0.72, u), wob = end * S(t * 6) * 0.16; a.base('idle', t).hip(0, -0.03, -0.05 - 0.05 * sw, 0, 0, wob * 0.4).spine(0.42 - 0.72 * sw - 0.35 * end, 0, wob).head(0.35 - 0.75 * sw - 0.25 * end, wob * 1.4, wob * 1.3).feet([0.13, a.f.Left[1], 0.16], [-0.14, a.f.Right[1], -0.14]);
  for (const [s, m] of [['Left', 1], ['Right', -1]]) a.hand(s, lerp3([m * 0.2, 1.36, 0.44], [m * 0.36, 0.95, 0.12], end), { fist: 0.35, f: [-m * 0.35, 0.75, 0.55], n: [-m * 0.8, 0, 0.6], pole: [m, -0.5, -0.2] }); a.face(u > 0.63 ? 'surprised' : sw > 0.5 ? 'scream' : 'rage'); if (u > 0.74) { a.h.setFace('deadpan'); a.eyes(0.35 * S(t * 7), -0.1); } a.h.rage = 0.85 * (1 - 0.5 * end);
  if (on && ph > 0.76 && n >= 0) a.once('b' + n, () => a.fx.bonk(a.world([0, a.eye - 0.02, 0.46]), n)); if (u > 0.5) a.fx.acorns(a.world([0, 3.0, 0.2]), dt * (1 - sm(0.8, 0.95, u))); if (u > 0.6) a.fx.nest(a, u, t); return a.end(dt);
}
/** An argument held entirely by hand. */
function hands(a, u, t, dt) {
  const b = t * 15, point = u > 0.52 && u < 0.8, g = S(b), y = a.sh; a.base('idle', t).hip(0, -0.03 * abs(g), 0.05, 0, 0.1 * S(t * 5)).spine(0.18 + 0.05 * g, 0.16 * S(t * 5), 0.05 * S(t * 7)).head(-0.12 + 0.14 * g, 0.16 * S(t * 6), 0.14 * S(t * 4.4)); a.feet([0.16, a.f.Left[1], 0.18], [-0.16, a.f.Right[1], -0.12]);
  for (const [s, m] of [['Left', 1], ['Right', -1]]) { const q = S(b + (m > 0 ? 0 : 0.7)); if (point && m < 0) a.hand(s, [-0.12 + 0.03 * g, y - 0.02 + 0.05 * q, 0.56 + 0.05 * q], { fist: 1, index: 0, thumb: 0.6, f: [0.1, 0.05, 1], n: [0.3, -1, 0] }); else a.hand(s, [m * 0.19, y - 0.16 + 0.08 * q, 0.36 + 0.03 * q], { pinch: 1, f: [-m * 0.22, 0.95, 0.22], n: [-m * 0.25, 0.1, -1], pole: [m, -0.9, 0] }); } a.face('rage'); a.h.setFace('jawOpen', 0.12 + 0.75 * Math.max(0, S(t * 24))); a.h.rage = 0.3 + 0.55 * u; if (S(t * 24) > 0.9) { const H = a.headWorld(); a.fx.spit(a.world(add(H.p, qrot(H.q, [0, -0.03, 0.14]))), a.dirWorld([0, -0.05, 1]), dt * 0.6); } return a.end(dt);
}
Actor.prototype.dirWorld = function (d) { return new THREE.Vector3(...d).transformDirection(this.h.root.matrixWorld); };

/** name -> { f, yaw: how far the actor turns away from the camera (1 = towards the rival), needs: props on the set } */
export const ACTS = { stomp: { f: stomp, yaw: 0.12 }, bite: { f: bite, yaw: 0.15 }, kick: { f: kick, yaw: 0.45, needs: 'stump' }, toddler: { f: toddler, yaw: 0.55 }, steam: { f: steam, yaw: 0.1 }, butt: { f: butt, yaw: -1.25, needs: 'tree' }, hands: { f: hands, yaw: 0.85 } };
