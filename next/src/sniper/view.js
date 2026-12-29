// First person: a hunter lying in a high seat behind a scoped rifle. Owns the camera while it is visible.
// Usage: view.update(dt, input) every frame, view.fire() on the click, then pipeline.render(world.scene, camera, dt, view.opts).
import * as THREE from 'three';
import { SNIPER } from '../core/config.js';
import { baseMods } from '../core/augments.js';
import { createShot, leadPoint } from './ballistics.js';
import { buildRifle, RIFLE } from './rifle.js';
import { sniperTextures, surfaceMaterial, stockMaterial, lensMaterial, decalMaterial, makeEnv, sharedUniforms, rifleAO } from './materials.js';
import { createScopePass, createEyePass, GOO } from './scopepass.js';
import { createMuzzleFx } from './muzzle.js';
import { buildHand } from './hand.js';
import { createArms } from './arms.js';
import { skinNo } from '../shop/skins.js';
import { clamp, lerp, smooth, rng } from './geom.js';

const RAD = Math.PI / 180, T_HIP = Math.tan(SNIPER.hipFov * RAD / 2), T_EYE = Math.tan(15.4 * RAD), CIRCLE = 0.93, LOOK = 0.0021; // rad per mouse pixel from the hip
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2, out3 = t => 1 - (1 - t) ** 3;
const RAISE = 0.30, LOWER = 0.20, TWIN = { gap: 0.20, load: 1.95 }; // two barrels: the second shot after a fifth of a bolt stroke, then nearly two strokes to load both
// Poses of the rifle in camera space: position of the bore axis at the back of the receiver, then rotation (x pitch, y yaw, z cant).
const HIP = { p: [0.088, -0.150, -0.395], r: [0.012, 0.030, 0.030] }, AIM = { p: [0, -RIFLE.scopeY, RIFLE.ocularZ - RIFLE.eyeRelief], r: [0, 0, 0] }, BOLT = { p: [0.070, -0.138, -0.330], r: [0.050, 0.120, 0.300] };
// The bolt stroke in shares of the whole cycle: hand to the knob, lift, pull, push, turn down, hand back to the grip.
const B = { reach: 0.24, lift: 0.36, pull: 0.44, eject: 0.545, push: 0.58, down: 0.70, shut: 0.76, back: 0.86 };

/** See SPEC 4.6. Extra: by/look are copied into every shot; view.opts = options for pipeline.render(); view.setLead(target); view.golden(on). */
export function createSniperView({ renderer, pipeline, world, camera, audio = null, nest, mods = baseMods(), by = null, look = 0 }) {
  const tex = sniperTextures(), U = sharedUniforms(), scene = world.scene, map = world.map; let M = { ...baseMods(), ...mods }, env = null, visible = true, dead = false;
  const surf = surfaceMaterial({ tex, U }), stock = stockMaterial({ tex, U }), ocular = lensMaterial({ tex, U, eyepiece: true }), objective = lensMaterial({ tex, U }), decal = decalMaterial({}), mats = { surface: surf, stock, ocular, objective, decal };
  const rig = new THREE.Group(); rig.name = 'sniper-view'; const R = buildRifle(mats, null); rig.add(R.root); scene.add(rig); R.root.rotation.order = 'YXZ';
  rifleAO().then(ao => { if (!ao || dead) return; for (const k of ['stock', 'metal', 'bolt']) { const a = R.meshes[k].geometry.attributes.aCol; if (ao[k]?.length === a.count) { for (let i = 0; i < a.count; i++) a.array[i * 4 + 3] = ao[k][i]; a.needsUpdate = true; } else console.warn('rifle_ao.json does not match ' + k + ': run tools/sniper_ao.mjs'); } });
  rig.traverse(o => { o.frustumCulled = false; });
  const hand = buildHand({ surface: surf }); R.root.add(hand.root); const fx = createMuzzleFx({ tex, scene, spentGeo: R.spent.geometry, surface: surf });
  const arms = createArms({ R, mats, patch: m => world.patchMaterial?.(m) }), scope = createScopePass(tex), eye = createEyePass(tex); pipeline.finalPasses.push(scope, eye);

  // ---- state
  const S = { yaw: 0, pitch: 0, scoped: false, zoom: SNIPER.zooms[0], breath: 1, boltT: 0, canFire: true, focus: { x: 0, y: 0, z: 0, r: 20 }, raise: 0, range: 0, holding: false, blind: 0, thermal: false };
  const opts = { exposure: 1, dof: null, thermal: 0, vignette: 0.25 }; // hand this to pipeline.render()
  const E = new THREE.Vector3(), F = new THREE.Vector3(), Rt = new THREE.Vector3(), Up = new THREE.Vector3(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), rnd = rng((Date.now() & 0xffff) + 7);
  let N = nest, time = 0, zoomI = 0, zoomC = S.zoom, sens = 1, yaw0 = 0, winded = 0, steady = 1, hbT = 0, idShot = 1, count = 0, golden = false, heart = null, cyc = 1, cycD = 1, cycSpeed = 1, stroke = false, cased = true, opened = true, closed = true, hidT = 0, flinch = 0, sens2 = 1;
  const rec = { p: 0, vp: 0, y: 0, vy: 0, z: 0, vz: 0, r: 0 }, lag = { x: 0, y: 0, vx: 0, vy: 0 }, pup = { x: 0, y: 0, vx: 0, vy: 0, z: 0 }, kick = { a: 0, t: 0, T: 1 }, flash = { t: 0, T: 0 }, gooS = { t: 0, T: 0, b: [] }, lead = { o: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, on: false, a: 0 }; let blindT = 0, lift = 1, blindOn = 0, adapt = 0, heat = 0, fired = 0, rangeT = 0, trig = 0, scopedAt = 0;
  let second = false, wheel = 0; // the second barrel is next; the wheel that pulls to the left
  const zooms = () => SNIPER.zooms, auto = () => !!M.auto, twin = () => !!M.twin && !M.auto, play = (n, o) => audio?.play?.(n, o);

  function setNest(n) { N = n; yaw0 = S.yaw = n.yaw; S.pitch = 0; E.set(n.eye.x, n.eye.y, n.eye.z); const g = map?.heightAt ? map.heightAt(0, 0) + 1 : 0; S.pitch = Math.atan2(g - E.y, Math.hypot(E.x, E.z)); env?.dispose(); env = makeEnv(renderer, { sunDir: world.sunDir || { x: .5, y: .6, z: .3 }, nest: true, yaw: n.yaw }); for (const m of Object.values(mats)) { m.envMap = env.texture; m.envMapIntensity = 1.5; m.needsUpdate = true; } if (world.sunDir) U.uSunL.value.set(world.sunDir.x, world.sunDir.y, world.sunDir.z).normalize(); }
  setNest(nest);

  // ---- per frame pieces
  function breathe(dt, want) {
    const hold = want && S.scoped && winded <= 0 && S.breath > 0; if (hold && !S.holding) { play('breathIn'); heart = play('heartbeatLoop'); } if (!hold && S.holding) { heart?.stop?.(); heart = null; if (S.breath <= 0) { winded = 2.4; play('gasp'); } else play('breathOut'); } S.holding = hold;
    if (hold) S.breath = Math.max(0, S.breath - dt / (SNIPER.breath * M.breath)); else { winded = Math.max(0, winded - dt); if (winded <= 0) S.breath = Math.min(1, S.breath + dt / 4.5); }
    steady += ((hold ? 0.13 : winded > 0 ? 2.3 : 1) - steady) * (1 - Math.exp(-dt * (hold ? 7 : 2.4)));
  }
  const sway = { x: 0, y: 0 };
  function swayAt(t) { hbT = (t * 1.12) % 1; const beat = Math.exp(-hbT * 16) - 0.55 * Math.exp(-((hbT - 0.24) ** 2) * 500), A = SNIPER.sway * M.sway * steady; sway.x = A * (0.78 * Math.sin(t * 0.63 + 1.3) + 0.42 * Math.sin(t * 1.41 + 0.4) + 0.18 * Math.sin(t * 2.93)); sway.y = A * (0.95 * Math.sin(t * 1.52) + 0.38 * Math.sin(t * 0.79 + 2.1) + 0.16 * Math.sin(t * 3.71 + 1)) + SNIPER.sway * M.sway * 0.16 * beat; }
  const spring = (o, k, v, x0, w, z, dt) => { const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { o[v] += (-w * w * (o[k] - x0) - 2 * z * w * o[v]) * h; o[k] += o[v] * h; } };

  function boltStroke(dt) {
    if (cyc >= 1) return; const c0 = cyc; cyc = Math.min(1, cyc + dt * cycSpeed / cycD); const slow = !auto() && stroke; if (slow && arms.gun === 'double') return reload(c0); if (!slow) { // semi-automatic, or a round that chambers itself
      const t = (cyc * cycD) / 0.11; R.setBolt(0, t < 1 ? Math.sin(Math.min(1, t) * Math.PI) : 0); if (!cased && t > 0.5) eject(); return; }
    if (c0 < B.lift && cyc >= B.lift && !opened) { opened = true; play('boltOpen', { rate: Math.min(1.5, 1 / Math.sqrt(M.bolt)) }); } if (!cased && cyc > B.eject - 0.02) eject(); if (c0 < B.push + 0.06 && cyc >= B.push + 0.06 && !closed) { closed = true; play('boltClose', { rate: Math.min(1.5, 1 / Math.sqrt(M.bolt)) }); }
    const turn = smooth(B.lift, B.pull, cyc) * (1 - smooth(B.down, B.shut, cyc)), back = out3(clamp((cyc - B.pull) / (B.eject - B.pull), 0, 1)) * (1 - smooth(B.push, B.down, cyc)); R.setBolt(turn, back);
    R.spent.visible = !cased && cyc > B.pull && arms.gun !== 'cluck'; if (R.spent.visible) R.spent.position.set(0, 0, 0.207 - RIFLE.boltTravel * back); R.round.visible = cyc > B.pull && cyc < B.shut; if (R.round.visible) { const f = smooth(B.push + 0.02, B.down, cyc); R.round.position.set(0, lerp(-0.0085, 0, smooth(0, 0.5, f)), lerp(0.084, 0.128, f)); }
  }
  /** Two barrels: tip them down, both cases jump out over the shoulder, two new rounds, shut. */
  function reload(c0) {
    arms.breakOpen(cyc); const at = (k, f) => { if (c0 < k && cyc >= k) f(); }; at(0.13, () => play('boltOpen', { rate: 0.8 })); at(0.26, () => { for (const x of [0.012, -0.012]) eject(x, 0.02, 0.06); }); for (const k of [0.47, 0.58]) at(k, () => play('boltOpen', { rate: 1.5, gain: 0.35 })); at(0.71, () => play('boltClose', { rate: 0.75 }));
  }
  function eject(x = RIFLE.port.x, y = RIFLE.port.y, z = RIFLE.port.z) { cased = true; R.spent.visible = false; V.set(x, y, z); R.root.updateWorldMatrix(true, false); V.applyMatrix4(R.root.matrixWorld); const hen = arms.gun === 'cluck'; fx.casing(V, R.root.matrixWorld, E.y - 0.56, () => play(hen ? 'pop' : 'casing', { gain: hen ? 0.35 : 0.8, rate: hen ? 1.5 : 1 }), hen ? arms.egg : null); }

  function pose(dt, scopeWanted) {
    // raise and lower
    const working = stroke && !auto() && cyc > 0.14 && cyc < B.back, can = scopeWanted && !working && flinch <= 0 && blindOn < 0.5; const was = S.scoped;
    S.raise = clamp(S.raise + (can ? dt / RAISE : -dt / LOWER), 0, 1); S.scoped = S.raise >= 1; if (S.scoped && !was) { pup.x = 0.34; pup.y = -0.62; pup.vx = 2.2; pup.vy = 5.5; pup.z = 0.5; scopedAt = time; } if (can && S.raise > 0 && S.raise <= dt / RAISE + 1e-6) play('scopeIn'); if (was && !S.scoped) play('scopeOut');
    const e = ease(S.raise), w = stroke && !auto() ? smooth(0.10, 0.24, cyc) * (1 - smooth(B.shut, B.back + 0.06, cyc)) : 0;
    const P = R.root.position, O = R.root.rotation, br = Math.sin(time * 1.52), k = 1 - e; P.set(0, 0, 0); let rx = 0, ry = 0, rz = 0;
    for (let i = 0; i < 3; i++) { const h = lerp(HIP.p[i], BOLT.p[i], w), v = lerp(h, AIM.p[i], e); i ? i === 1 ? P.y = v : P.z = v : P.x = v; const r = lerp(lerp(HIP.r[i], BOLT.r[i], w), AIM.r[i], e); i ? i === 1 ? ry = r : rz = r : rx = r; }
    P.x += 0.020 * Math.sin(Math.PI * e); P.y += 0.012 * Math.sin(Math.PI * e) + k * (0.0016 * br + 0.02 * smooth(0.25, 0.7, -S.pitch)); rx += k * 0.0024 * br; ry += k * 0.0012 * Math.sin(time * 0.77);
    // jolts from working the bolt, lag behind fast turns, recoil
    if (w > 0) { const j = (a, b, c) => Math.exp(-(((cyc - a) / b) ** 2)) * c; P.z += w * (j(B.eject, 0.03, 0.012) - j(B.down, 0.028, 0.010)); rx += w * (j(B.eject, 0.035, 0.030) - j(B.down, 0.03, 0.022)); rz += w * (j(B.lift + 0.05, 0.05, -0.05) + j(B.shut - 0.02, 0.035, 0.05)); }
    P.x += lag.x * 0.022 * k; P.y += lag.y * 0.018 * k; ry += lag.x * 0.055 * k; rx += lag.y * -0.05 * k; P.z += rec.z * (0.4 + 0.6 * k); P.y += rec.p * 0.10 * k; rx += rec.p * 0.75 * k + rec.z * 0.5 * k; rz += rec.r * k;
    O.set(-rx, ry + Math.PI, -rz); // the model faces +Z, the camera looks along -Z: turning it round flips x and z
     hand.pose(stroke && !auto() ? cyc : 1, trig, R); const see = S.raise < 1 && visible; if (rig.visible !== see) rig.visible = see; return e;
  }

  function goo(dt) { if (gooS.T <= 0) return; gooS.t += dt; const end = clamp((gooS.T - gooS.t) / 0.9, 0, 1), u = eye.u; for (let i = 0; i < GOO; i++) { const b = gooS.b[i], t = gooS.t - b.d; const g = u.uGoo.value[i], h = u.uGooB.value[i]; if (t < 0) { g.z = 0; continue; } const pop = t < 0.16 ? out3(t / 0.16) * (1 + 0.35 * Math.sin(t / 0.16 * Math.PI)) : 1; const slip = b.v * (0.25 + 0.75 * smooth(0.35, 0.8, Math.sin(t * b.f + b.q) * 0.5 + 0.5)) * smooth(0.25, 1.1, t) * (1 + (1 - end) * 2.5); b.y -= slip * dt; b.tail = Math.min(b.tm, b.tail + slip * dt * 0.92); g.set(b.x + 0.012 * Math.sin(b.y * 9 + b.q), b.y, b.r * pop * (1 - 0.18 * smooth(0, 4, t)), b.tail); h.set(b.q > 3 ? 1 : -1, b.q, smooth(0, 0.05, t), 0); } u.uGooOn.value = smooth(0, 0.35, end); if (gooS.t >= gooS.T) { gooS.T = 0; u.uGooOn.value = 0; } }

  // ---- public
  const view = {
    state: S, opts, scopePass: scope, eyePass: eye, rifle: R, arms, ready: tex.ready,
    update(dt, input = {}) {
      dt = Math.min(dt, 0.1); time += dt; U.uSnTime.value = time; if (!visible) { hidT += dt; if (cyc < 1) { cyc = Math.min(stroke && !auto() ? Math.max(cyc, 0.16) : 1, cyc + dt / cycD); S.boltT = Math.max(0, (1 - cyc) * cycD); } fx.update(dt, camera); return null; }
      const hip = Math.tan(camera.fov * RAD / 2) / T_HIP, k = LOOK * sens * (S.raise > 0.6 ? Math.min(1, hip) * sens2 : 1), dx = (input.dx || 0) * k, dy = (input.dy || 0) * k; if (blindOn < 0.5) { S.yaw -= dx; S.pitch = clamp(S.pitch - dy, -1.15, 0.75); { const w = S.yaw - yaw0; S.yaw = yaw0 + clamp(Math.atan2(Math.sin(w), Math.cos(w)), -1.95, 1.95); } }
      const zs = zooms(); if (input.zoomDelta && S.raise > 0) { const n = clamp(zoomI + Math.sign(input.zoomDelta), 0, zs.length - 1); if (n !== zoomI) { zoomI = n; play('zoom'); } } S.zoom = zs[Math.min(zoomI, zs.length - 1)]; zoomC += (S.zoom - zoomC) * (1 - Math.exp(-dt * 11));
      flinch = Math.max(0, flinch - dt); fired += dt; trig += ((input.fire ? 1 : 0) - trig) * (1 - Math.exp(-dt * 30)); breathe(dt, !!input.hold); swayAt(time); if (M.pull && S.scoped && blindOn < 0.5) { wheel += (1 - wheel) * (1 - Math.exp(-dt * 0.8)); S.yaw += wheel * M.pull * dt * (0.030 + 0.016 * Math.sin(time * 2.1)) / Math.max(1, zoomC * 0.35); } else wheel = 0; boltStroke(dt); S.boltD = cycD / cycSpeed; S.barrels = twin() ? (cyc < 1 && stroke ? 0 : second ? 1 : 2) : 0; S.boltT = Math.max(0, (1 - cyc) * cycD / cycSpeed);
      // springs: recoil, lag, eye behind the glass
      spring(rec, 'p', 'vp', 0, 13, 0.72, dt); spring(rec, 'y', 'vy', 0, 12, 0.7, dt); spring(rec, 'z', 'vz', 0, 24, 0.6, dt); rec.r *= Math.exp(-dt * 9); const ax = dt > 0 ? dx / dt : 0, ay = dt > 0 ? dy / dt : 0; spring(lag, 'x', 'vx', clamp(ax * 0.16, -1, 1), 15, 0.62, dt); spring(lag, 'y', 'vy', clamp(ay * 0.16, -1, 1), 15, 0.62, dt);
      const fl = 1 / Math.max(0.05, hip); spring(pup, 'x', 'vx', clamp(-ax * 0.34 * Math.min(6, fl) * 0.35, -0.75, 0.75) + sway.x * 14, 13, 0.42, dt); spring(pup, 'y', 'vy', clamp(ay * 0.34 * Math.min(6, fl) * 0.35, -0.75, 0.75) - sway.y * 14, 13, 0.42, dt); pup.z *= Math.exp(-dt * 6.5);
      // shaking: trumpet, roar, chest beat
      let sx = 0, sy = 0, sr = 0; if (kick.t > 0) { kick.t -= dt; const a = kick.a * 0.011 * Math.min(1, kick.t / kick.T * 1.6) * (S.scoped ? 0.55 + 0.45 * Math.min(1, 4 / zoomC * 1.6) : 1.5), t = time; sx = a * (Math.sin(t * 61) + 0.7 * Math.sin(t * 87 + 1) + 0.6 * Math.sin(t * 23)); sy = a * (Math.sin(t * 71 + 2) + 0.7 * Math.sin(t * 97) + 0.6 * Math.sin(t * 29 + 1)); sr = a * 1.4 * Math.sin(t * 53); pup.vx += sx * 900 * dt; pup.vy += sy * 900 * dt; }
      const e = pose(dt, !!input.scope), look = S.scoped ? 1 : 0.35, yaw = S.yaw + sway.x * look + rec.y + sx, pitch = S.pitch + sway.y * look + rec.p + sy;
      camera.position.copy(E); camera.rotation.set(pitch, yaw + Math.PI, sr + rec.r * 0.25, 'YXZ'); const tn = S.scoped ? T_HIP / zoomC : lerp(T_HIP, T_EYE, ease(S.raise) ** 2) * (1 - 0.06 * (stroke && !auto() ? smooth(0.1, 0.24, cyc) * (1 - smooth(B.shut, 0.9, cyc)) : 0)), near = S.scoped ? 0.3 : 0.03; camera.fov = 2 * Math.atan(tn) / RAD; camera.near = near; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true); rig.position.copy(camera.position); rig.quaternion.copy(camera.quaternion); rig.updateMatrixWorld(true); if (rig.visible) arms.update(dt, { lagX: lag.x, lagY: lag.y, push: rec.vz * 2 });
      camera.getWorldDirection(F); Rt.set(1, 0, 0).applyQuaternion(camera.quaternion); Up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      // where we look: for level of detail, the range finder and the grass
      rangeT -= dt; if (rangeT <= 0 && map?.raycast) { rangeT = 0.05; const h = map.raycast(E.x, E.y, E.z, F.x, F.y, F.z, 260); S.range = h ? h.dist : 260; } { const d = Math.min(S.range, 130); S.focus.x = E.x + F.x * d; S.focus.y = E.y + F.y * d; S.focus.z = E.z + F.z * d; S.focus.r = Math.max(6, d * tn * 1.9); }
      // golden rule of glass: what the eyepiece shows depends on where the eye is
      V.set(0, 0, 0).applyMatrix4(rig.matrixWorld); { const m = R.root.matrixWorld; Q.setFromRotationMatrix(m).invert(); V.copy(E).sub(U_TMP.setFromMatrixPosition(m)).applyQuaternion(Q); ocular.userData.eye.value.set(V.x, V.y - RIFLE.scopeY, RIFLE.ocularZ - V.z); ocular.userData.pupil.value.set(0.028 / zoomC * 1.15, RIFLE.eyeRelief, zoomC, 0); }
      goo(dt); passes(dt, e, tn); fx.update(dt, camera); return null;
    },
    /** Pull the trigger. Returns the shot (already zeroed, see ballistics.js) or null when the rifle is not ready. */
    fire() {
      if (!visible || blindOn > 0.5) return null; if (cyc < 1) { play('dryFire', { gain: 0.5 }); return null; }
      const d = F.clone(); if (!S.scoped) { const a = rnd() * 6.283, s = 0.020 * Math.sqrt(rnd()); d.addScaledVector(Rt, Math.cos(a) * s).addScaledVector(Up, Math.sin(a) * s).normalize(); }
      const shot = createShot({ id: idShot++, by, look, o: E, d, mods: { ...M, golden: golden ? 1 : 0, pellets: M.pellets | 0 } }); golden = false; count++;
      const side = twin() && second ? 1 : 0; stroke = !twin() || second; cycD = SNIPER.boltTime * M.bolt * (!twin() ? 1 : second ? TWIN.load : TWIN.gap); if (twin()) second = !second; S.barrels = twin() && second ? 1 : 0; cyc = 0; cycSpeed = 1; opened = closed = false; cased = arms.gun === 'double'; hidT = 0; fired = 0; S.canFire = false; S.boltT = cycD;
      // recoil: the picture jumps out of the glass, then settles back almost where it was
      const z = S.scoped ? Math.atan(T_HIP / zoomC) : 0.09, p = S.scoped ? 0.011 + z * 0.62 : 0.055; rec.vp += p * 30; rec.vy += (rnd() - 0.35) * p * 13; rec.vz += 2.1; rec.r += (rnd() - 0.4) * 0.05; pup.vx += (rnd() - 0.5) * 9; pup.vy -= 17; pup.z = 0.55;
      arms.shot(cycD * 0.8); const mz = arms.muzzle(V, side).applyMatrix4(R.root.matrixWorld).clone(); fx.shoot(mz, F, S.scoped); audio?.shot?.({ at: { x: mz.x, y: mz.y, z: mz.z }, mine: true, distance: 0 }); if (arms.gun === 'cluck') { world.fx?.feathers?.(mz, [0.42, 0.13, 0.08]); audio?.animal?.('chicken', { loud: 0.85, pitch: 1.1 + rnd() * 0.25, kind: 'hurt' }); } shot.muzzle = { x: mz.x, y: mz.y, z: mz.z }; return shot;
    },
    /** Loud animals: the rifle shakes for `seconds`. strength 1 and more also throws the shooter out of the scope. */
    kick(strength = 1, seconds = 1) { kick.a = strength; kick.t = kick.T = seconds; if (strength >= 1) { flinch = 0.55; rec.vp += 0.9 * strength; rec.vy += (rnd() - 0.5) * strength; } },
    /** Camel spit on the glass. */
    goo(seconds = 5) { play('splat'); gooS.T = seconds; gooS.t = 0; gooS.b = []; const cx = 0.10 * (rnd() - 0.5), cy = 0.16; for (let i = 0; i < GOO; i++) { const a = i * 2.4 + rnd(), l = i ? 0.10 + 0.50 * Math.sqrt(i / GOO) * (0.7 + 0.5 * rnd()) : 0, r = i === 0 ? 0.36 : i < 5 ? 0.17 + 0.10 * rnd() : 0.045 + 0.07 * rnd(); gooS.b.push({ x: cx + Math.cos(a) * l * 1.1, y: cy + Math.sin(a) * l * 0.95, r, tail: r * 0.5, tm: 0.25 + 1.1 * rnd() * (r > 0.09 ? 1 : 0.6), v: 0.05 + 0.75 * r * (0.7 + 0.6 * rnd()), f: 1.1 + 1.6 * rnd(), q: rnd() * 6.28, d: 0.012 * i * rnd() }); } eye.u.uShock.value = 1; pup.vx += 5; },
    /** Blinded: white, then slowly back with a ghost image. */
    flash(seconds = 2) { flash.T = seconds; flash.t = 0; },
    /** 1 = blindfold on, 0 = off. The cloth is pulled up over the forehead. */
    setBlind(v) { const on = v > 0.5 ? 1 : 0; if (on !== blindT) play(on ? 'blindfoldOn' : 'blindfoldOff'); if (blindT && !on) adapt = 1; blindT = on; S.blind = v; if (on && lift >= 1) lift = on && time < 0.2 ? 0 : 1; },
    thermal(on) { if (on !== S.thermal) play(on ? 'thermalOn' : 'thermalOff'); S.thermal = !!on; },
    /** For "Did the maths": target {x,y,z,vx,vy,vz} (chest of a visible animal) or null. Drawn only when mods.lead is set. */
    setLead(t) { lead.on = !!t; if (t) { lead.x = t.x; lead.y = t.y; lead.z = t.z; lead.vx = t.vx || 0; lead.vy = t.vy || 0; lead.vz = t.vz || 0; } },
    /** Load the golden bullet: the next shot carries mods.golden = 1. */
    golden(on = true) { if (on && !golden) play('goldenLoad'); golden = on; }, get isGolden() { return golden; },
    setSensitivity(v, scopedFactor = 1) { sens = v; sens2 = scopedFactor; }, setLook(v) { look = v; }, setBy(v) { by = v; },
    /** What the armory has put on me: [hat, skin, shot, [parts], gun]. */
    setWear(w) { U.uSkin.value = skinNo(w?.[1]); arms.set(w); second = false; },
    setNest, setMods(m) { M = { ...baseMods(), ...m }; if (!M.twin) second = false; zoomI = Math.min(zoomI, zooms().length - 1); },
    /** Hide while another camera is live (bullet cam, gulag). When the view comes back after a shot the bolt still has to be worked, just faster. */
    setVisible(v) { if (v === visible) return; visible = v; rig.visible = v; scope.enabled = eye.enabled = false; fx.setVisible(v); if (v) { if (cyc < 1 || (hidT > 0 && !cased)) { if (stroke && !auto()) { cyc = Math.min(cyc, 0.16); cycSpeed = Math.max(1, cycD * (1 - cyc) / (0.95 * Math.max(0.7, M.bolt) * (twin() ? TWIN.load : 1))); } } rec.p = rec.vp = rec.y = rec.vy = rec.z = rec.vz = 0; S.raise = Math.min(S.raise, 0); S.scoped = false; } else { heart?.stop?.(); heart = null; S.holding = false; } },
    get visible() { return visible; },
    /** For tests: jump to a moment. {raise 0..1, cycle 0..1, time} */
    _debug(o) { if (o.time !== undefined) time = o.time; if (o.raise !== undefined) { S.raise = o.raise; S.scoped = o.raise >= 1; pup.x = pup.y = pup.vx = pup.vy = pup.z = 0; } if (o.cycle !== undefined) { cyc = o.cycle; cycD = 2.4; stroke = true; cased = o.cycle > B.eject; opened = closed = true; } if (o.zoom !== undefined) { zoomI = Math.max(0, zooms().indexOf(o.zoom)); zoomC = S.zoom = o.zoom; } if (o.pupil) { pup.x = o.pupil[0]; pup.y = o.pupil[1]; } if (o.blind !== undefined) { blindT = o.blind > 0 ? 1 : 0; lift = 1 - o.blind; blindOn = o.blind > 0 ? 1 : 0; } if (o.look) { S.yaw = o.look[0]; S.pitch = o.look[1]; } if (o.breath !== undefined) S.breath = o.breath; },
    dispose() { dead = true; heart?.stop?.(); scene.remove(rig); fx.dispose(); hand.dispose(); arms.dispose(); R.dispose(); env?.dispose(); for (const m of Object.values(mats)) m.dispose(); for (const p of [scope, eye]) { const i = pipeline.finalPasses.indexOf(p); if (i >= 0) pipeline.finalPasses.splice(i, 1); p.material.dispose(); } },
  };

  function passes(dt, e, tn) {
    S.canFire = cyc >= 1 && visible && blindOn < 0.5; const u = scope.u, near = smooth(0.42, 1, S.raise); scope.enabled = near > 0.001; heat += ((S.thermal && S.scoped ? 1 : 0) - heat) * (1 - Math.exp(-dt * 16)); opts.thermal = heat < 0.01 ? 0 : heat;
    opts.band = null; u.uBand.value.set(0, 1);
    if (scope.enabled) {
      if (S.scoped) { const t = clamp((time - scopedAt) / 0.16, 0, 1), k = rec.p / (tn + 0.02); u.uCircle.value.set(rec.y / (tn + 0.02) * -0.25, k * 0.16, lerp(0.80, CIRCLE, out3(t)) * (1 + clamp(rec.z * 2.2, -0.1, 0.35)), 1); u.uPupil.value.set(pup.x, pup.y, 1.17 - 0.5 * Math.min(1, pup.z + Math.abs(rec.z) * 5), 0.10 + 0.20 * pup.z + 0.08 * Math.min(1, Math.hypot(pup.x, pup.y))); u.uView.value.set(0.001 / tn, zoomC, 1, 0.15); { const c = u.uCircle.value, e = c.z * 1.1, w = 0.5 / camera.aspect, B = u.uBand.value.set(clamp(0.5 + (c.x - e) * w, 0, 1), clamp(0.5 + (c.x + e) * w, 0, 1)); if (B.y - B.x < 0.97) opts.band = B; /* on a wide screen almost half of the forest would be drawn for nothing */ } }
      else { V.set(0, RIFLE.scopeY, RIFLE.ocularZ).applyMatrix4(R.root.matrixWorld).applyMatrix4(camera.matrixWorldInverse); const z = Math.max(0.02, -V.z); u.uCircle.value.set(V.x / z / tn, V.y / z / tn, RIFLE.ocularR * 1.03 / z / tn, 0); u.uView.value.set(0.001 / tn, zoomC, near * 0.97, 0.10 * near * near); }
      const seen = smooth(0.05, 0.25, time - scopedAt); u.uRet.value.set(seen, 0.95, heat > 0.5 ? 1 : 0, clamp(Math.abs(rec.vp) * 0.5 + kick.t * 0, 0, 1)); u.uFlash.value = Math.max(0, 1 - fired / 0.09) * (cyc < 1 ? 1.4 : 0);
      // sun: ghosts and veil when it stands near the picture
      { const s = U.uSunL.value; V.copy(s).applyQuaternion(Q.copy(camera.quaternion).invert()); const front = -V.z; const a = Math.acos(clamp(front, -1, 1)), g = smooth(0.95, 0.12, a); u.uSun.value.set(V.x / Math.max(0.2, front) / 0.5, V.y / Math.max(0.2, front) / 0.5, g * 0.9, 0); }
      const L = u.uLead.value, on = M.lead && lead.on && S.scoped; lead.o += ((on ? 1 : 0) - lead.o) * (1 - Math.exp(-dt * 10)); if (M.lead && lead.o > 0.01) { leadPoint(E, lead, { x: lead.vx, y: lead.vy, z: lead.vz }, SNIPER.bulletSpeed * M.speed, SNIPER.zero, SNIPER.gravity, LP); V.set(LP.x, LP.y, LP.z).applyMatrix4(camera.matrixWorldInverse); const z = Math.max(0.1, -V.z); let x = V.x / z / tn / u.uCircle.value.z, y = V.y / z / tn / u.uCircle.value.z; const l = Math.hypot(x, y); if (l > 0.93) { x *= 0.93 / l; y *= 0.93 / l; } L.set(x, y, lead.o, time * 0.0); } else L.z = 0;
      u.uRange.value.set(M.lead && S.scoped && S.range < 259 ? Math.round(S.range) : 0, seen * 0.95, S.breath, S.holding ? 1 : 0);
    }
    // the eye
    const v = eye.u; blindOn += (blindT - blindOn) * (1 - Math.exp(-dt * (blindT ? 30 : 9))); if (blindT === 0 && blindOn < 0.02) blindOn = 0; lift = clamp(lift + (blindT ? -dt / 0.28 : dt / 0.62), 0, 1); const cl = lift < 1 ? 1 : 0; v.uBlind.value = cl; v.uLift.value = ease(lift); adapt *= Math.exp(-dt * 2.2 * smooth(0.2, 0.9, lift)); if (adapt < 0.01) adapt = 0; opts.exposure = 1 + 1.25 * adapt * smooth(0.15, 0.6, lift);
    if (flash.T > 0) { flash.t += dt; const f = flash.t / flash.T; v.uFlashEye.value = f < 0.35 ? 1 : Math.max(0, 1 - (f - 0.35) / 0.65) ** 1.6; v.uAfter.value = smooth(0, 0.1, f) * Math.max(0, 1 - Math.max(0, flash.t - flash.T) / 1.6) * 0.9; if (flash.t > flash.T + 1.6) { flash.T = 0; v.uFlashEye.value = v.uAfter.value = 0; } }
    v.uMuzzle.value = S.scoped ? 0 : Math.max(0, 1 - fired / 0.07) * (cyc < 1 ? 1 : 0); v.uShock.value *= Math.exp(-dt * 9); if (v.uShock.value < 0.02) v.uShock.value = 0; const c = u.uCircle.value; v.uMask.value.set(c.x, c.y, c.z, S.scoped ? 1 : 0);
    eye.enabled = !!(cl || v.uFlashEye.value > 0.001 || v.uAfter.value > 0.001 || v.uGooOn.value > 0.001 || v.uMuzzle.value > 0.01 || v.uShock.value > 0);
  }
  return view;
}
const LP = {}, U_TMP = new THREE.Vector3();
/** Start downloading textures early (loading screen). */
export function preloadSniper() { return Promise.all([sniperTextures().ready, rifleAO()]); }
