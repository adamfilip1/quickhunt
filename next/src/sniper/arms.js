// What a hunter holds: one of the three guns of the armory with everything that is screwed, tied and taped to it. Used in the nest (view.js) and on the stump in the armory (booth.js).
// The three share the scope, and it always sits in the same place, so aiming is the same with all of them.
import * as THREE from 'three';
import { RIFLE } from './rifle.js';
import { buildDouble, DOUBLE } from './double.js';
import { ITEM } from '../shop/items.js';
import { toy, addToys } from '../toys/toys.js';
import { bit } from '../toys/bits.js';
import { hat } from '../toys/wear.js';
import { loadAnimal } from '../animals/model.js';
import { hatSize } from '../core/outfit.js';
import { clamp, smooth, spline } from './geom.js';

addToys({
  /** What the hen leaves behind instead of a case. */
  henegg(M) { M.brush(0xe9c9a4, 0.45, 0, 0); M.at(0, 0, 0, 0, 0, 0, m => m.lathe(spline([[-0.026, 0.0001], [-0.0245, 0.0085], [-0.017, 0.0165], [-0.004, 0.0205], [0.010, 0.0185], [0.022, 0.0115], [0.028, 0.004], [0.0295, 0.0001]], 5), { seg: 28 })); return M.build(60); },
  /** Two belts keep her where she is. */
  henbelt(M) { M.brush(0x3f2614, 0.62, 0, 0); for (const [z, w, y0, y1] of [[0.385, 0.0745, -0.060, 0.080], [0.470, 0.0725, -0.056, 0.088]]) M.sweep(Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI * 2; return [Math.cos(a) * w, (y0 + y1) / 2 + Math.sin(a) * (y1 - y0) / 2 * 1.05, z]; }), 1, { profile: [[-0.007, -0.0014], [0.007, -0.0014], [0.007, 0.0014], [-0.007, 0.0014]], up: [0, 0, 1], capA: false, capB: false }); M.brush(0xd9a33a, 0.25, 1, 0); for (const [z, x, y] of [[0.385, 0.071, 0.030], [0.470, 0.069, 0.036]]) M.at(x, y, z, 0, Math.PI / 2, 0.5, m => m.box(0, 0, 0, 0.019, 0.017, 0.004, 0.002)); return M.build(40); },
});

/** Where parts go, in metres: tip, top (of the scope), load (left of the action), stock (on the wrist, behind it the butt), belly (under the fore-end), charm (left of the fore-end). */
const PLACES = {
  grandpa: { tip: [0, 0, 0.800], top: [0, 0.0645, 0.066], load: [0.033, -0.006, 0.120], stock: [0, -0.014, -0.190], belly: [0, -0.047, 0.330], charm: [0.027, -0.022, 0.262] },
  double: { tip: [0, 0, 0.700], top: [0, 0.0645, 0.066], load: [0.040, -0.008, 0.118], stock: [0, -0.014, -0.190], belly: [0, -0.037, 0.300], charm: [0.030, -0.018, 0.235] },
  cluck: { tip: [0, 0.052, 0.585], top: [0, 0.0645, 0.066], load: [0.033, -0.006, 0.120], stock: [0, -0.014, -0.190], belly: [0, -0.060, 0.400], charm: [0.040, -0.022, 0.270] },
};
const HEN = { size: 0.36, y: -0.130, z: 0.440, beak: [0, 0.082, 0.575] }, wob = (t, a) => Math.sin(t * 1.7 + a) * 0.6 + Math.sin(t * 2.9 + a * 2.3) * 0.4;

/** R: buildRifle(), whose root carries everything. patch: the forest's light for toys and hen. low: a plainer hen. */
export function createArms({ R, mats, patch = null, quality = 'high' }) {
  const root = R.root, M = R.meshes, cut = M.metal.geometry.userData.cuts?.[0] || 0, all = M.metal.geometry.index.count, make = n => { const m = toy(n, patch); m.frustumCulled = false; m.castShadow = false; m.userData.noShadow = true; return m; };
  let gun = 'grandpa', parts = [], fitted = [], charm = null, dbl = null, hen = null, loading = null, belts = null, cap = null, capOff = null, capId = '', dead = false, t = 0, panic = 0, nod = 0, open = 0; const look = { y: 0, p: 0, ty: 0, tp: 0, next: 1 }, swing = { x: 0, z: 0, vx: 0, vz: 0 }, tmp = new THREE.Vector3();
  /** Bolt, barrel and lenses belong to the rifle, and the hen's gun has all but the barrel. */
  const face = () => { const two = gun === 'double', bird = gun === 'cluck'; for (const k of ['stock', 'metal', 'ocular', 'objective', 'decal']) M[k].visible = !two; R.bolt.visible = !two; M.metal.geometry.setDrawRange(bird ? cut : 0, bird ? all - cut : Infinity); if (dbl) dbl.root.visible = two; if (hen) hen.root.visible = bird; if (belts) belts.visible = bird; };
  const mount = () => {
    for (const o of fitted) o.removeFromParent(); fitted = []; charm = null; for (const id of parts) { const p = ITEM['part:' + id]; if (!p) continue; const o = bit(id, make), at = PLACES[gun][p.slot], tips = gun === 'double' && dbl && ['tip', 'top', 'belly', 'charm'].includes(p.slot), host = tips ? dbl.tubes : root; o.position.set(...at); if (tips) o.position.sub(dbl.tubes.position); if (gun === 'cluck' && p.slot === 'tip') o.scale.setScalar(0.62); o.traverse(m => { m.frustumCulled = false; }); host.add(o); fitted.push(o); if (p.slot === 'charm') charm = o; }
  };
  /** She sits where the barrel used to be. */
  const fetchHen = () => loading ||= loadAnimal('chicken', { patchMaterial: patch, quality }).then(m => { if (dead) { m.dispose(); return; } hen = m; hen.root.traverse(o => { o.frustumCulled = false; o.castShadow = false; }); hen.root.userData.noShadow = true; belts = make('henbelt'); root.add(hen.root, belts); dressHen(); face(); pose(0); }).catch(e => { loading = null; console.warn('the hen did not come', e); });
  const dressHen = () => { if (!hen || cap === capId) return; capOff?.(); capOff = null; cap = capId; if (capId) { const q = hat(capId, patch); if (q) { q.mesh.traverse(o => { o.frustumCulled = false; }); capOff = hen.wear(q.mesh, 'head', hatSize(hen, capId), Math.min(0.1, q.how.low)); } } };

  /** Hens hold their head still and move it in jerks. s: { lagX, lagY } how the gun is being turned. */
  function pose(dt, s = {}) {
    if (!hen) return; panic = Math.max(0, panic - dt); nod = Math.max(0, nod - dt * 5); const k = smooth(0, 0.5, panic), f = Math.sin(t * 46) * k;
    if ((look.next -= dt) <= 0) { look.next = panic > 0 ? 0.09 + Math.random() * 0.1 : 0.5 + Math.random() * 2.2; const back = !panic && Math.random() < 0.3; look.ty = back ? (Math.random() < 0.7 ? 1 : -1) * (2.0 + Math.random() * 0.4) : (Math.random() - 0.5) * (panic > 0 ? 3 : 1.5); look.tp = (Math.random() - 0.5) * (panic > 0 ? 0.9 : 0.5); } // now and then she looks round at who is holding her
    const j = 1 - Math.exp(-dt * 26); look.y += (look.ty - look.y) * j; look.p += (look.tp - look.p) * j; const yaw = clamp(look.y - (s.lagX || 0) * 1.5, -2.5, 2.5), pit = look.p + (s.lagY || 0) * 0.8 - 0.5 * k;
    hen.applyState({ t: 0, x: 0, y: 0, z: 0, yaw: 0, act: 0, v: 0, ph: 0, at: t, vis: 1, talk: nod, hang: -1 }, t); const P = hen.poser, [n0, n1] = P.neck; P.turn(P.tail[0], 0, -0.95 + 0.25 * k + 0.05 * wob(t, 1)); for (const l of P.legs) P.turn(l.ch[0], 0, 1.25); P.wings.forEach((w, i) => { P.turn(w[0], 2, (i ? -1 : 1) * (0.55 * k + 0.75 * f)); P.turn(w[1], 2, (i ? -1 : 1) * (0.35 * k + 0.5 * f)); });
    P.turn(n0, 0, -0.32 - 0.35 * k + nod * 0.9); P.turn(n1, 0, -0.22 - 0.2 * k + nod * 0.5); P.turn(n0, 1, yaw * 0.25); P.turn(n1, 1, yaw * 0.32); P.turn(P.head, 0, 0.46 + pit - nod * 0.9); P.turn(P.head, 1, yaw * 0.43); P.fk(); P.finish(); hen.skeleton.boneMatrices.set(P.M); hen.skeleton.dirty = true; hen.dress(); hen.setDetail(900);
    hen.root.position.set(0.004 * f, HEN.y + 0.006 * Math.abs(f), HEN.z); hen.root.rotation.set(-0.10 + 0.05 * f, 0.05 * k * Math.sin(t * 31), 0.03 * f); hen.root.scale.setScalar(HEN.size); hen.root.updateMatrixWorld(true);
  }

  const api = {
    get gun() { return gun; }, get parts() { return parts; }, get busy() { return gun === 'cluck' && !hen; },
    /** wear: [hat, skin, shot, [parts], gun] or null. */
    set(wear) {
      const g = ITEM['gun:' + wear?.[4]] ? wear[4] : 'grandpa', p = (wear?.[3] || []).filter(id => ITEM['part:' + id]), sig = p.join(); capId = wear?.[0] || ''; if (g === 'double' && !dbl) { dbl = buildDouble(mats, { ocular: M.ocular.geometry, objective: M.objective.geometry, round: R.round.geometry }); root.add(dbl.root); dbl.set(0); dbl.load(0, 1, true); dbl.load(1, 1, true); } if (g === 'cluck') { if (hen) dressHen(); else fetchHen(); }
      if (g !== gun || sig !== parts.join()) { gun = g; parts = p; mount(); } face(); return api;
    },
    /** Where the bullet comes out, in the frame of the rifle. side: which barrel of two. */
    muzzle(out, side = 0) { if (gun === 'double') return out.set(side ? -DOUBLE.muzzle[0] : DOUBLE.muzzle[0], 0, DOUBLE.muzzle[2] + 0.01); if (gun === 'cluck') return out.set(...HEN.beak); return out.set(0, 0, RIFLE.muzzle + 0.01); },
    /** Somebody has pulled the trigger. */
    shot(seconds = 1.6) { swing.vx += 5 + Math.random() * 3; swing.vz += (Math.random() - 0.5) * 9; if (gun === 'cluck') { panic = seconds; nod = 1; look.next = 0; } },
    /** Loading the two barrels: c = 0..1 of the whole time. */
    breakOpen(c) {
      if (!dbl) return; open = smooth(0.12, 0.24, c) * (1 - smooth(0.70, 0.77, c)); const over = 0.06 * Math.sin(clamp((c - 0.22) / 0.10, 0, 1) * Math.PI); dbl.set(open + over); for (const i of [0, 1]) { const a = 0.44 + i * 0.11, q = smooth(a, a + 0.09, c); dbl.load(i, q, c < 0.24 || c > a); }
    },
    /** Every frame while somebody can see it. s: { lagX, lagY, roll } */
    update(dt, s = {}) {
      t += dt; pose(dt, s); if (!charm) return; const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n, w = 11 / (charm.userData.stiff || 1), ax = (s.lagY || 0) * 26 + (s.push || 0), az = -(s.lagX || 0) * 34; for (let i = 0; i < n; i++) { swing.vx += (-w * w * swing.x - 1.5 * swing.vx + ax) * h; swing.vz += (-w * w * swing.z - 1.5 * swing.vz + az) * h; swing.x += swing.vx * h; swing.z += swing.vz * h; }
      // it hangs down whatever the gun does
      charm.parent.updateWorldMatrix(true, false); tmp.set(0, -1, 0).transformDirection(new THREE.Matrix4().copy(charm.parent.matrixWorld).invert()); const px = clamp(Math.atan2(-tmp.z, -tmp.y), -1.2, 1.2), pz = clamp(Math.atan2(tmp.x, -tmp.y), -1.2, 1.2); charm.rotation.set(px + clamp(swing.x, -0.9, 0.9) + 0.03 * wob(t, 0), 0, pz + clamp(swing.z, -0.9, 0.9) + 0.03 * wob(t, 2));
    },
    /** A new egg, ready to be thrown out of the port. */
    egg: () => make('henegg'),
    dispose() { dead = true; for (const o of fitted) o.removeFromParent(); dbl?.root.removeFromParent(); dbl?.dispose(); capOff?.(); hen?.dispose(); belts?.removeFromParent(); M.metal.geometry.setDrawRange(0, Infinity); },
  };
  return api;
}
