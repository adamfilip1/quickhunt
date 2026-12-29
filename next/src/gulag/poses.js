// How a duellist moves: legs from the clips, turned into the walking direction; spine and arms aimed with the revolver; reload, flinch, death, victory.
import { J, Pose, UPPER, euler, qmul, qrot, qaxis, qinv, add, sub, mul, unit, curl, handQ, lookQ, qslerp, lerp3 } from './rig.js';
import { sampleClip } from './hunter.js';
import { DUEL } from '../core/config.js';

const tmp = new Pose(), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export { sm, clamp, wrap };

/** Smoothed animation state of one duellist. */
export class DuelAnim {
  constructor(h) { this.h = h; this.leg = 0; this.ph = Math.random(); this.mv = 0; this.bodyYaw = null; this.t = 0; this.deadT = -1; this.flinch = 0; this.kick = 0; this.winT = -1; this.gun = { p: [0, 0, 0], q: [0, 0, 0, 1] }; this.shots = 0; }
  /** f: fighter of duel.js. fp = first person (steadier hands). Leaves the pose applied and this.gun = grip position and rotation in the model frame. */
  update(dt, f, fp = false) {
    const h = this.h, r = h.rig, P = h.pose, cl = h.clips; this.t += dt; const v = Math.hypot(f.vx, f.vz); if (this.bodyYaw === null) this.bodyYaw = f.yaw;
    if (f.dead) { if (this.deadT < 0) { this.deadT = 0; this.back = Math.random() < 0.6; this.yaw0 = this.bodyYaw; } this.deadT += dt; sampleClip(cl[this.back ? 'death_backward' : 'death_forward'], this.deadT * 1.15, P, h.legK); h.setFace('pain'); if (this.deadT > 0.8) h.setFace('eyeBlink', 1); h.apply(dt); h.root.position.set(f.x, 0, f.z); h.root.rotation.y = this.bodyYaw; this.gun.drop = true; return; }
    // the pelvis follows the view lazily, faster while walking
    const turn = wrap(f.yaw - this.bodyYaw); if (v > 0.4 || Math.abs(turn) > 0.7) this.bodyYaw += turn * Math.min(1, dt * 9); const twist = wrap(f.yaw - this.bodyYaw);
    const dir = v > 0.15 ? wrap(Math.atan2(f.vx, f.vz) - this.bodyYaw) : 0, back = Math.abs(dir) > 1.9, leg = back ? wrap(dir + Math.PI) : dir; this.leg += wrap(leg - this.leg) * Math.min(1, dt * 10); this.mv += (Math.min(1, v / 1.2) - this.mv) * Math.min(1, dt * 9); const run = sm(2.6, 4.4, v), dist = 1.25 * (1 - run) + 2.5 * run; this.ph += (back ? -1 : 1) * v * dt / dist * (1 + 0.25 * f.cr);
    sampleClip(cl.idle, this.t, P, h.legK); if (this.mv > 0.01) { sampleClip(run > 0.5 ? cl.run : cl.walk, ((this.ph % 1) + 1) % 1 * (run > 0.5 ? cl.run : cl.walk).dur, tmp, h.legK); P.blend(tmp, this.mv); }
    // legs towards the movement, hips down when crouching (feet stay where the clip put them)
    r.fk(P); const ql = euler(0, this.leg, 0), feet = ['Left', 'Right'].map(s => ({ p: qrot(ql, r.wp[J[s + 'Foot']]), q: qmul(ql, r.wq[J[s + 'Foot']]) })); P.set(0, qmul(euler(0.18 * f.cr, this.leg * 0.55, 0), P.get(0))); P.hip[1] -= 0.40 * f.cr; P.hip[2] -= 0.08 * f.cr; r.fk(P); const spread = 0.05 + 0.05 * f.cr;
    ['Left', 'Right'].forEach((s, i) => { const k = i ? -1 : 1, F = feet[i]; F.p[0] += k * spread; F.p[2] += f.cr * k * 0.12; r.ik(P, s + 'UpLeg', F.p, [k * 0.25 + Math.sin(this.leg) * 0.6, 0.1, 1], F.q); });
    // spine: lean, then turn to where the revolver points
    this.kick = f.kick; this.flinch = Math.max(0, this.flinch - dt * 3); if (f.hurt > 0.42) this.flinch = 1; const fl = this.flinch * Math.sin(this.flinch * 3.14), pit = -f.pitch, lean = 0.10 + 0.34 * f.cr + 0.06 * this.mv; const undo = -this.leg * 0.55; for (const [j, k] of [[J.Spine, 0.3], [J.Spine1, 0.3], [J.Spine2, 0.4]]) P.set(j, qmul(euler(lean * k + pit * 0.3 * k + fl * 0.22 * k, (undo + twist) * k, fl * 0.25 * k), [0, 0, 0, 1]));
    r.fk(P); const aim = lookQ(unit([Math.sin(twist) * Math.cos(f.pitch), Math.sin(f.pitch), Math.cos(twist) * Math.cos(f.pitch)])), bob = Math.sin(this.ph * 12.566) * 0.008 * this.mv; const neck = P.get(J.Neck); void neck; r.setWorld(P, J.Neck, qslerp(r.wq[J.Spine2], aim, 0.5)); r.fk(P, J.Neck); r.setWorld(P, J.Head, qmul(aim, euler(0.05 + fl * 0.3, 0.0, -0.05))); r.fk(P, J.Head);
    this.aimQ = aim; const eye = mul(add(r.wp[J.LeftEye], r.wp[J.RightEye]), 0.5); this.eye = eye;
    // hands: the grip sits below the line of sight
    const rl = f.rl > 0 ? 1 - f.rl / DUEL.reload : -1, k = this.kick, low = f.sprint ? 1 : 0; this.low = (this.low || 0) + (low - (this.low || 0)) * Math.min(1, dt * 9); let off = fp ? [-0.075, -0.135, 0.40] : [-0.05, -0.12, 0.47]; let gq = euler(-0.02, 0, 0); off = [off[0], off[1] + bob + k * 0.035 - this.low * 0.09, off[2] - k * 0.05 - this.low * 0.07]; gq = qmul(euler(-k * 0.42 + this.low * 0.75, this.low * 0.35, 0), gq);
    let lh = null; if (rl >= 0) { const a = sm(0, 0.12, rl) * (1 - sm(0.88, 1, rl)), dump = sm(0.12, 0.22, rl) * (1 - sm(0.38, 0.5, rl)); off = lerp3(off, [off[0] + 0.05, off[1] + 0.035, off[2] - 0.07], a); gq = qmul(qmul(euler(-0.95 * dump * a + 0.55 * (a - dump * a), 0.25 * a, 0), euler(0, 0, 0.35 * a)), gq); lh = { open: sm(0.07, 0.16, rl) * (1 - sm(0.8, 0.87, rl)), load: sm(0.42, 0.56, rl) * (1 - sm(0.74, 0.84, rl)), dump }; }
    const g = this.gun; g.drop = false; g.q = qmul(aim, gq); g.p = add(eye, qrot(aim, off)); g.open = lh ? lh.open : 0; g.rl = rl; g.eject = lh && lh.dump > 0.7;
    const X = v => qrot(g.q, v); r.ik(P, 'RightArm', add(g.p, X([-0.012, -0.022, -0.072])), qrot(aim, [-0.75, -0.9, -0.15]), handQ(r, 'Right', X([0.10, -0.12, 1]), X([1, 0.05, 0.12])));
    let lt = add(g.p, X([0.046, -0.052, -0.052])), lq = handQ(r, 'Left', X([-0.42, -0.10, 0.9]), X([-0.9, 0.05, -0.42])); if (lh) { const a = Math.max(sm(0.02, 0.1, rl) * (1 - sm(0.86, 0.97, rl)), 0), hold = add(g.p, X([0.075, -0.03, 0.02])), away = add(eye, qrot(aim, [0.16, -0.42, 0.22])), w = sm(0.24, 0.36, rl) * (1 - sm(0.42, 0.54, rl)); lt = lerp3(lt, lerp3(hold, away, w), a); lq = qslerp(lq, handQ(r, 'Left', X([-0.25, 0.55, 0.75]), X([-0.95, -0.1, -0.2])), a); }
    r.ik(P, 'LeftArm', lt, qrot(aim, [0.8, -0.85, -0.1]), lq); curl(P, r, 'Right', 0.88, { index: f.kick > 0.5 ? 0.75 : 0.42, thumb: 0.55 }); curl(P, r, 'Left', 0.72, { thumb: 0.5, index: 0.68 });
    if (!fp) h.setFace(this.flinch > 0.2 ? 'pain' : 'squint', this.flinch > 0.2 ? 1 : 0.6); h.apply(dt); h.root.position.set(f.x, 0, f.z); h.root.rotation.y = this.bodyYaw;
  }
  /** Winner: a flex that lasts. */
  flex(dt, f) { const h = this.h, P = h.pose, r = h.rig; if (this.winT < 0) this.winT = 0; this.winT += dt; const t = this.winT, k = sm(0, 0.35, t), p = 0.5 + 0.5 * Math.sin(t * 7), side = Math.sin(t * 2.2); sampleClip(h.clips.idle, t, P, h.legK); r.fk(P); const S = 0.5 + 0.5 * k; P.set(J.Spine1, euler(-0.10 * k, side * 0.25 * k, 0)); P.set(J.Spine2, euler(-0.12 * k, side * 0.2 * k, side * 0.06)); P.set(J.Head, euler(0.08, side * 0.9 * k, 0)); r.fk(P); for (const [s, m] of [['Left', 1], ['Right', -1]]) { const sh = r.wp[J[s + 'Arm']]; r.ik(P, s + 'Arm', add(sh, [m * (0.24 - 0.02 * p), 0.24 * S + 0.03 * p, 0.05]), [m, -0.05, -0.1], handQ(r, s, [-m * 0.55, 0.7, 0.1], [-m * 0.7, -0.55, 0.1]), k); curl(P, r, s, 1); } h.setFace(t % 2.4 < 1.5 ? 'smug' : 'happy'); h.apply(dt); h.root.position.set(f.x, 0, f.z); h.root.rotation.y = this.bodyYaw; }
}
void sub; void qaxis; void qinv; void UPPER;
