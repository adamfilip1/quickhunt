// The bullet cam: rides behind the bullet in slow motion and shows exactly where it hit, by how much it missed, or what stopped it.
// The match goes on in real time meanwhile: `sim` is ahead of us, we replay its recorded path and pose the animal from history with poseAt(t).
// Usage: cam.play({...}); while (cam.active) { cam.update(dt); pipeline.render(world.scene, camera, dt, cam.opts); }  Click or space -> cam.skip().
import * as THREE from 'three';
import { buildBullet, buildTrail, Tufts, BULLET } from './bullet.js';
import { createBulletPass } from './bulletpass.js';
import { buildRemoteSniper } from './nest.js';
import { Puffs, flashQuad } from './puffs.js';
import { sniperTextures, surfaceMaterial, makeEnv, sharedUniforms, knownRenderer } from './materials.js';
import { clamp, lerp, smooth } from './geom.js';
import { PART } from '../animals/species.js';

const RAD = Math.PI / 180, V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0);
/** Seconds of each part: leaving the muzzle, cruise, slowing down, looking at it, leaving again (misses only). */
const CUT = { hit: [0.28, 0.7, 0.45, 1.1, 0], miss: [0.24, 0.6, 0.34, 0.8, 0.35], blocked: [0.24, 0.6, 0.36, 0.85, 0] }, FINAL = [0.95, 1.9, 1.25, 2.3, 0.8];
const FUR = { sheep: 0xd8d2c4, polarbear: 0xe6e2d6, arcticfox: 0xe9e8e4, goat: 0xcfc6b4, fox: 0xb5602a, tiger: 0xc4742c, lion: 0xb98a4e, lioness: 0xb98a4e, elephant: 0x77706a, babyelephant: 0x837a74, rhino: 0x78726b, hippo: 0x6d5f5c, pig: 0xd9a79a, piglet: 0xe0b0a4, chicken: 0xd9c7a8, crow: 0x1c1d22, skunk: 0x24221f, gorilla: 0x26242a, penguin: 0x2a2c33, zebra: 0xcfccc4, cow: 0xcabfae, wolf: 0x8a857c, walrus: 0x8a6a56, shark: 0x7c858c, frog: 0x5f7c34, snake: 0x7a6a3c, crocodile: 0x5a5f3c, turtle: 0x6a6a40, peacock: 0x2a5a78, ostrich: 0x3a322c };
const STOPPED = { tree: 'tree', rock: 'rock', log: 'log', stump: 'stump', ground: 'ground', water: 'pond' }, KIND = { fir: 'spruce', beech: 'beech', birch: 'birch', oak: 'oak', dead: 'dead tree' };
/** 0.004 -> "4 mm", 0.38 -> "38 cm", 2.31 -> "2.3 m", 14.2 -> "14 m" */
export const fmtDist = d => d < 0.01 ? Math.max(1, Math.round(d * 1000)) + ' mm' : d < 0.995 ? Math.round(d * 100) + ' cm' : d < 10 ? d.toFixed(1) + ' m' : Math.round(d) + ' m';
const where = m => { const a = Math.abs(m.dx), b = Math.abs(m.dy), h = m.dx < 0 ? 'left' : 'right', v = m.dy > 0 ? 'high' : 'low'; return b < a * 0.3 ? 'too far ' + h : a < b * 0.3 ? 'too ' + v : `${v} and ${h}`; };

/** See SPEC 4.6. */
export function createBulletCam({ world, pipeline, camera, audio = null, ui = null, renderer = null }) {
  const tex = sniperTextures(), U = sharedUniforms(), scene = world.scene, map = world.map; let env = null; const mat = surfaceMaterial({ tex, U, held: true, rush: true, envI: 1.7 }); U.uSunAmt.value = 1; if (world.sunDir) U.uSunL.value.set(world.sunDir.x, world.sunDir.y, world.sunDir.z).normalize();
  const root = new THREE.Group(), copper = buildBullet(mat), gold = buildBullet(mat, true), trail = buildTrail(), smoke = new Puffs(40, tex, { near: 0.04 }), flash = flashQuad(), tufts = new Tufts(90), bits = new Tufts(46); root.add(copper, gold, trail); root.visible = false; scene.add(root, smoke.mesh, flash, tufts.mesh, bits.mesh); let man = null;
  const pass = createBulletPass(); pipeline.finalPasses.push(pass); const u = pass.u, opts = { exposure: 1, dof: { focus: 1, aperture: 0.016 }, vignette: 0.2, grain: 0.03, bloom: 1 }, focus = { x: 0, y: 0, z: 0, r: 12 };
  let J = null, t0 = 0, spin = 0, keep = null;
  const P = V3(), D = V3(), R = V3(), H = V3(), C = V3(), L = V3(), rel = V3(), tmp = V3(), tmp2 = V3(), aim = V3(), cur = V3(), curL = V3(), Q = new THREE.Quaternion(), a2 = new THREE.Vector2(), b2 = new THREE.Vector2(), PO = {};

  // ---- the recorded flight, by distance flown
  function track() { const p = J.sim.path; if (J.ver !== J.sim.version) { J.ver = J.sim.version; J.len.length = 0; } /* of several bullets another one turned out to be the best */ for (let i = J.len.length; i < p.length; i++) J.len.push(i ? J.len[i - 1] + Math.hypot(p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2], p[i][3] - p[i - 1][3]) : 0); return J.len[J.len.length - 1]; }
  function at(s, out, dir) { const p = J.sim.path, l = J.len, n = p.length; let lo = 0, hi = n - 1; if (n < 2) { const o = J.shot.o, d = J.shot.d; out.set(o.x + d.x * s, o.y + d.y * s, o.z + d.z * s); dir?.set(d.x, d.y, d.z); return s / J.shot.v; } if (s >= l[hi]) lo = hi - 1; else while (hi - lo > 1) { const k = (lo + hi) >> 1; if (l[k] <= s) lo = k; else hi = k; } while (lo > 0 && l[lo + 1] - l[lo] < 1e-5) lo--; const a = p[lo], b = p[lo + 1], h = l[lo + 1] - l[lo] || 1, k = (s - l[lo]) / h; out.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k); dir?.set(b[1] - a[1], b[2] - a[2], b[3] - a[3]).normalize(); return a[0] + (b[0] - a[0]) * Math.min(k, 1); }
  /** Free way from a to a point `dist` away in direction d (unit), trunks, rocks and ground included. */
  function room(a, d, dist, pad = 0.14) { const h = map.raycast(a.x, a.y, a.z, d.x, d.y, d.z, dist + pad, { water: false }); return h ? Math.max(0, h.dist - pad) : dist; }
  const above = (v, m = 0.10) => { const g = map.heightAt(v.x, v.z) + m; if (v.y < g) v.y = g; return v; };
  const pose = t => { const s = J.poseAt?.(t); return s && s.x !== undefined ? s : null; };

  // ---- what happened, and from where to look at it
  function plan() {
    const r = J.sim.result, len = track(), m = r.miss, sh = J.shot; J.r = r; J.L = len; const w = J.who?.((r.hit || r.miss)?.targetId); if (w) { J.animal = w.animal; J.poseAt = w.poseAt; } /* now we know which animal this is about */ const T = J.animal;
    J.kind = r.hit ? 'hit' : m && m.len < len - 0.08 && m.dist < 14 ? 'miss' : 'blocked'; J.sC = J.kind === 'miss' ? m.len : len; if (!r.hit && !r.stop) J.sC = J.L = Math.min(len, 130);
    const [A, B, Cc, Dd, Ee] = J.final ? FINAL : CUT[J.kind], app = clamp(J.sC * 0.05, 0.5, 2.6), s0 = J.s0, s1 = Math.max(J.s1, Math.min(s0 + A * 4.5, J.sC * 0.3)), s2 = Math.max(s1 + 0.01, J.sC - app), a = J.tau0 + A, b = a + B, c = b + Cc, d = c + Dd, live = J.live;
    J.A = A; J.tA = a; J.tB = b; J.tC = c; J.tD = d; J.tE = J.kind === 'miss' ? d + Ee : d; J.end = J.kind === 'miss' ? J.tE + 0.38 : d; const vS = J.final ? 0.6 : 1, sO = Math.min(J.L, J.sC + 45), K = J.keys = [[J.tau0, s0, 2.4], [a, s1, Math.min(9, (s2 - s1) / B)], [b, s2, 5.5 * vS]];
    if (J.kind === 'miss') K.push([c, J.sC, 0.06], [d, J.sC + 0.05, 0.5], [J.tE, sO, Math.min(12, sO - J.sC)], [J.end + 1, sO, 0]); else K.push([c - 0.10, Math.max(s2, J.sC - 0.045), 0.10], [c, J.sC, 0.2], [d + 1, J.sC, 0]);
    if (live) { J.tau = b - 0.02; J.cut = 1; }
    // candidates for the final look
    const f = V3(), p = V3(), t = at(J.sC, p, f); pose(t); const right = V3().crossVectors(f, UP).normalize(), up = V3().crossVectors(right, f); J.tHit = t; const rad = T?.radius || 1, ctr = T?.root ? T.root.position.clone().setY(T.root.position.y + (T.height || 1) * 0.5) : p.clone(); let best = -1e9; J.cam = { d: V3(), dist: 1, look: V3() };
    const face = T?.root ? V3(Math.sin(T.root.rotation.y), 0, Math.cos(T.root.rotation.y)) : f, test = (c, want, at_, bonus) => { c.normalize(); const free = room(at_, c, want), e = at_.clone().addScaledVector(c, Math.min(free, want)), g = e.y - map.heightAt(e.x, e.z); let sc = Math.min(1, free / want) * 4 + bonus - (g < 0.25 ? 2.5 : 0); if (T?.hitTest && T.hitTest(e.x, e.y, e.z, at_.x, at_.y, at_.z) && J.kind !== 'hit') sc -= 2; if (J.kind === 'miss' && T?.hitTest && T.hitTest(e.x, e.y, e.z, p.x, p.y, p.z)) sc -= 3; if (T?.closest && T.closest(e.x, e.y, e.z, e.x, e.y, e.z).dist < want * 0.3) sc -= 1.8; if (sc > best) { best = sc; J.cam.d.copy(c); J.cam.dist = Math.max(0.25, Math.min(free, want)); J.cam.look.copy(at_); } };
    if (J.kind === 'hit') { const n = V3(r.hit.nx, r.hit.ny, r.hit.nz), h = V3(r.hit.x, r.hit.y, r.hit.z), o = h.clone().addScaledVector(n, 0.03); J.point = h; J.nrm = n; const want = clamp(rad * 2.3, 0.9, 7.5); for (const s of [1, -1]) for (const [k, y] of [[0.35, 0.28], [0.8, 0.35], [0.1, 0.5]]) test(n.clone().multiplyScalar(0.75).addScaledVector(right, s * 0.9).addScaledVector(f, -k * 0.7).addScaledVector(UP, y), want, o, (n.dot(right) * s) * 0.6 - k * 0.2); J.ctr = ctr.lerp(h, 0.45); }
    else if (J.kind === 'miss') { const q = V3(m.qx, m.qy, m.qz), mid = p.clone().lerp(q, 0.5), pq = q.clone().sub(p), l = Math.max(0.02, pq.length()), side = V3().crossVectors(pq.divideScalar(l), f).normalize(); if (side.y < 0) side.negate(); J.q = q; const want = clamp(Math.max(l * 2.0, rad * 2.1, 0.7), 0.7, 16); for (const s of [1, -1]) for (const g of [30, 55, 85, 115, 140]) { const c = f.clone().multiplyScalar(-Math.cos(g * RAD)).addScaledVector(side, s * Math.sin(g * RAD)); test(c.addScaledVector(UP, 0.12), want, mid, face.dot(c) * 0.5 + Math.min(0.5, c.y) + (s > 0 ? 0.3 : 0)); } J.ctr = mid.clone().lerp(ctr, 0.18); }
    else { const n = r.stop ? V3(r.stop.nx, r.stop.ny, r.stop.nz) : f.clone().negate(), o = p.clone().addScaledVector(n, 0.05); J.point = p.clone(); J.nrm = n; if (m) J.q = V3(m.qx, m.qy, m.qz); for (const s of [1, -1]) for (const k of [1.5, 0.9, 0.5]) test(f.clone().multiplyScalar(-k).addScaledVector(right, s).addScaledVector(UP, 0.42), 1.75, o, k * 0.3); J.ctr = p.clone().addScaledVector(f, m ? clamp(m.dist * 0.3, 0.15, 1.6) : 0.2); }
    J.side = J.cam.d.dot(right) >= 0 ? 1 : -1; if (J.kind === 'miss') J.side = -J.side || 1; words(); J.passes = (map.trees || []).map(q => { const w = (q.x - sh.o.x) * f.x + (q.z - sh.o.z) * f.z, dx = sh.o.x + f.x * w - q.x, dz = sh.o.z + f.z * w - q.z; return w > 6 && w < J.sC - 3 && Math.hypot(dx, dz) < 2.4 ? w : 0; }).filter(Boolean).sort((x, y) => x - y).filter((x, i, a) => !i || x - a[i - 1] > 9).slice(0, 5);
  }
  function words() {
    const r = J.r, m = r.miss, name = J.animal?.species?.name || 'animal', far = Math.round(r.range) + ' m'; let title, sub, tone = J.kind, big, small;
    if (r.hit) { const h = r.hit, extra = r.ricochets ? ', off a bounce' : r.pierced?.length ? ', through a ' + (STOPPED[r.pierced[0].kind] || 'tree') : ''; big = PART[h.part]?.say || 'Hit'; small = far + extra; title = h.kind === 'decoy' ? 'Just a copy' : big; sub = h.kind === 'decoy' ? `${far}. The real one is laughing.` : `${name}, ${small}`; J.hard = h.kind !== 'decoy' && !!PART[h.part]?.bounce; if (J.hard) tone = 'bad'; if (h.kind === 'decoy') { tone = 'bad'; big = 'Just a copy'; } }
    else if (J.kind === 'miss') { big = fmtDist(m.dist); small = where(m); title = 'Missed by ' + big; sub = small[0].toUpperCase() + small.slice(1); }
    else { const s = r.stop, k = s ? s.kind === 'tree' ? KIND[map.trees?.find(t => t.id === s.id)?.kind] || 'tree' : STOPPED[s.kind] || s.kind : 'sky'; const gone = m && m.dist >= 14; title = !s ? 'Nothing but sky' : s.kind === 'ground' ? 'You shot the ground' : s.kind === 'water' ? 'You shot the pond' : `You shot a${/^[aeiou]/.test(k) ? 'n' : ''} ${k}`; big = m ? fmtDist(m.dist) : k[0].toUpperCase() + k.slice(1); small = m ? gone ? 'off target' : s?.kind === 'ground' ? 'short' : `short, stopped by the ${k}` : ''; sub = m ? gone ? `${big} from the ${name.toLowerCase()}` : `${big} short of the ${name.toLowerCase()}` : ''; }
    J.txt = { title, sub, tone, big, small }; u.uTone.value.set(...(J.kind === 'hit' ? tone === 'bad' ? [1, 0.45, 0.36] : [1, 0.86, 0.52] : [0.97, 0.98, 1]));
  }
  const sAt = t => { const K = J.keys; let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const [t0_, a, va] = K[i], [t1, b, vb] = K[i + 1], h = t1 - t0_, x = clamp((t - t0_) / h, 0, 1), x2 = x * x, x3 = x2 * x; return clamp((2 * x3 - 3 * x2 + 1) * a + (x3 - 2 * x2 + x) * h * va + (-2 * x3 + 3 * x2) * b + (x3 - x2) * h * vb, Math.min(a, b), Math.max(a, b)); };
  const proj = (v, o) => { tmp2.copy(v).applyMatrix4(camera.matrixWorldInverse); const t = Math.tan(camera.fov * RAD / 2), z = -tmp2.z; o.set(tmp2.x / Math.max(1e-3, Math.abs(z)) / t, tmp2.y / Math.max(1e-3, Math.abs(z)) / t); return z > 0.001; };

  function burst(p, n, kind) { // splinters, earth, stone dust or fur, in slow motion
    const fur = kind === 'animal', c = new THREE.Color(fur ? FUR[J.animal?.species?.id] ?? 0x8a6744 : kind === 'rock' ? 0x8f8b83 : kind === 'water' ? 0xc8d8e0 : kind === 'ground' ? 0x4a3826 : 0x8a6238), size = fur ? clamp((J.animal?.radius || 1) * 0.42, 0.14, 0.6) : 0.34; (fur ? tufts : bits).burst(p, n, [c.r, c.g, c.b], size);
    for (let i = 0; i < 9; i++) { const r = () => Math.random() - 0.5; smoke.spawn({ x: p.x + n.x * 0.02, y: p.y + n.y * 0.02, z: p.z + n.z * 0.02, vx: (n.x + r() * 1.3) * size * 1.6, vy: (n.y + r() * 1.3) * size * 1.6, vz: (n.z + r() * 1.3) * size * 1.6, size: size * 0.10, grow: size * (0.35 + 0.35 * Math.random()), life: 1.0 + Math.random() * 0.8, alpha: fur ? 0.30 : 0.55, drag: 4, spin: r(), r: c.r * 1.5 + 0.05, g: c.g * 1.5 + 0.05, b: c.b * 1.5 + 0.05 }); }
    const k = fur ? 'animal' : kind === 'ground' ? map.surfaceAt?.(p.x, p.z) || 'leaf' : kind === 'stump' ? 'log' : kind; world.fx?.impact?.(p, n, k);
  }

  function finish(skipped) { if (!J) return; const j = J; J = null; root.visible = false; if (man) man.root.visible = false; flash.visible = false; smoke.clear(); tufts.t = bits.t = 9; tufts.mesh.visible = bits.mesh.visible = false; pass.enabled = false; ui?.caption?.(null); audio?.bulletCam?.('end'); if (keep) { camera.fov = keep.fov; camera.near = keep.near; camera.updateProjectionMatrix(); } j.onDone?.({ skipped }); }

  const api = {
    opts, focus, pass,
    /** Bullet cam owns the camera. False during the first 0.1 s after play(), while the shooter still sees his own muzzle flash. */
    get active() { return !!J && (performance.now() - t0) / 1000 >= J.preroll; },
    /**
     * shot, sim: from ballistics.js (sim may still be flying). poseAt(tSec): put the animal where it was at that bullet time; return the state it
     * applied and the bullet cam can also turn its head towards the bullet. final: the long version for everybody. preroll: seconds before the cut.
     */
    play({ shot, sim, poseAt = null, animal = null, who = null, final = false, onDone = null, preroll = 0.1 }) {
      if (J) finish(true); const gl = renderer || pipeline.renderer || knownRenderer(); if (!env && gl) { env = makeEnv(gl, { sunDir: world.sunDir || undefined }); mat.envMap = env.texture; mat.needsUpdate = true; } t0 = performance.now(); keep = { fov: camera.fov, near: camera.near };
      J = { shot, sim, poseAt, animal, who, final, onDone, preroll, tau: 0, tau0: 0, len: [], s: 0, s0: 0.95, s1: 0, keys: null, live: !!shot.mods?.steer && !sim.done, side: 1, mark: {}, cut: 1, pi: 0 }; J.s = J.s0; copper.visible = !shot.mods?.golden; gold.visible = !copper.visible; spin = 0; smoke.clear(); u.uLineS.value.set(0, 0, 0, 0); u.uLabel.value.set(0, 0, 0, 0); u.uRipple.value.set(0, 0, 0, 0);
      man ||= buildRemoteSniper(shot.look | 0, { patchMaterial: world.patchMaterial }); if (!man.root.parent) scene.add(man.root); man.root.visible = false;
    },
    skip() { finish(true); },
    /** Mouse pixels while a guided bullet flies. */
    steer(dx, dy) { if (J?.live) J.sim.steer(-dx * 0.0032, -dy * 0.0032); },
    update(dt) {
      if (!J || !api.active) return; dt = Math.min(dt, 0.05); const first = !J.mark.start; if (first) { J.mark.start = 1; audio?.bulletCam?.('start'); flash.position.set(J.shot.o.x + J.shot.d.x * 0.86, J.shot.o.y + J.shot.d.y * 0.86 - 0.05, J.shot.o.z + J.shot.d.z * 0.86); for (let i = 0; i < 12; i++) smoke.spawn({ x: flash.position.x, y: flash.position.y, z: flash.position.z, vx: J.shot.d.x * (0.4 + i * 0.12) + (Math.random() - 0.5) * 0.7, vy: (Math.random() - 0.4) * 0.6, vz: J.shot.d.z * (0.4 + i * 0.12) + (Math.random() - 0.5) * 0.7, size: 0.05, grow: 0.3 + 0.2 * Math.random(), life: 1.2, alpha: 0.4, drag: 3, r: 0.85, g: 0.83, b: 0.8 }); }
      J.tau += dt; J.cut = Math.max(0, J.cut - dt * 9); U.uSnTime.value += dt; const len = track(), A0 = (J.final ? FINAL : CUT.hit)[0];
      if (!J.keys) { if (J.sim.done) plan(); else { // still in the air
          if (J.live) J.s = Math.max(J.s, len); else { J.s += dt * lerp(2.4, 9, clamp(J.tau / A0, 0, 1)); J.s = Math.min(J.s, Math.max(J.s0, len - 0.5)); } J.s1 = J.s; if (J.tau > A0) { J.tau0 += dt; } if (J.live) { J.tau = Math.min(J.tau, 0.5 * A0 + 0.4); } } }
      if (J.keys) J.s = Math.max(J.s, sAt(J.tau)); const K = !!J.keys, tau = J.tau, t = at(J.s, P, D); R.crossVectors(D, UP).normalize(); H.crossVectors(R, D); const sd = J.side, late = K ? smooth(J.tC - 0.02, J.tC + 0.1, tau) : 0, hold = K && tau > J.tC, fin = J.final;

      // pose of the animal, a little life after the freeze, and a look at the bullet
      { const tp = K && J.kind !== 'miss' && hold ? J.tHit + Math.max(0, tau - J.tC - (fin ? 0.9 : 0.62)) * 0.16 : t, st = pose(tp), an = J.animal; const w = K && J.kind === 'miss' ? smooth(J.tC - 0.15, J.tC + 0.25, tau) * (1 - smooth(J.tD, J.tD + 0.3, tau)) : 0; if (st && w > 0 && an?.applyState) { const c = J.st ||= {}; Object.assign(c, st); const dy = P.y - (st.y + (an.height || 1) * 0.8), a = Math.atan2(P.x - st.x, P.z - st.z) - st.yaw, y = Math.atan2(Math.sin(a), Math.cos(a)); c.hy = lerp(st.hy || 0, clamp(y, -1.25, 1.25), w); c.hp = lerp(st.hp || 0, clamp(Math.atan2(dy, Math.hypot(P.x - st.x, P.z - st.z)), -0.7, 0.7), w); an.applyState(c, tp); } }

      // ---- camera, relative to the bullet
      const tb = K ? J.tB : 1e9, tc = K ? J.tC : 1e9, a0 = A0 + (J.live ? 0 : J.tau0), m = smooth(0, a0, tau), ride = smooth(a0 * 0.55, a0 * 1.35, tau), roll = tau * (fin ? 0.35 : 0.5); let fov = lerp(30, 38, m), sc = 2.0;
      rel.copy(D).multiplyScalar(lerp(0.30, 0.0, m)).addScaledVector(R, sd * lerp(0.10, 0.27, m)).addScaledVector(H, lerp(0.02, 0.05, m)); aim.copy(P).addScaledVector(D, lerp(-0.10, 0.02, m));
      { const cs = Math.cos(0.35 + roll * 0.6), sn = Math.sin(0.35 + roll * 0.6); tmp.copy(D).multiplyScalar(-0.255).addScaledVector(R, sd * 0.085 * cs).addScaledVector(H, 0.03 + 0.055 * sn); if (fin && K && tau > lerp(J.tA, tb, 0.5) && tau < tb) { tmp.copy(D).multiplyScalar(0.30).addScaledVector(R, -sd * 0.085).addScaledVector(H, -0.004); if (!J.mark.rev) { J.mark.rev = 1; J.cut = 1; } } else if (J.mark.rev === 1) { J.mark.rev = 2; J.cut = 1; } rel.lerp(tmp, ride); aim.lerp(tmp.copy(P).addScaledVector(D, tmp.dot(D) > 0 ? -0.2 : 0.16), ride); }
      const speed = K ? smooth(5, 45, (sAt(tau + 0.01) - sAt(tau - 0.01)) / 0.02) : J.live ? 0.55 : 0; fov = lerp(fov, 44 + 14 * speed, ride);
      if (K) { const w = smooth(tb - 0.05, tb + (tc - tb) * 0.8, tau);
        if (J.kind === 'miss') { tmp.copy(J.cam.look).addScaledVector(J.cam.d, J.cam.dist * (1.02 - 0.05 * smooth(tc, J.tD, tau))).sub(P); rel.lerp(tmp, w); aim.lerp(J.ctr, w); fov = lerp(fov, 36, w); const o = smooth(J.tD, J.tD + (J.tE - J.tD) * 0.55, tau); if (o > 0) { tmp.copy(D).multiplyScalar(-1.05).addScaledVector(R, sd * 0.42).addScaledVector(H, 0.34); rel.lerp(tmp, o); aim.lerp(tmp.copy(P).addScaledVector(D, 0.3), o); fov = lerp(fov, 48, o); } }
        else { tmp.copy(D).multiplyScalar(-0.10).addScaledVector(J.cam.d, J.kind === 'hit' ? 0.40 : 0.5); if (tmp.dot(D) > 0.05) tmp.addScaledVector(D, -tmp.dot(D) * 0.8); rel.lerp(tmp, w); aim.lerp(tmp.copy(P).addScaledVector(D, 0.045), w); fov = lerp(fov, 33, w); const o = smooth(tc + (J.kind === 'hit' ? 0.12 : 0.05), tc + (fin ? 1.5 : 0.75), tau); if (o > 0) { const g = (tau - tc) * (fin ? 0.30 : 0.36) * sd; tmp.copy(J.cam.d).applyAxisAngle(UP, g * 0.6).multiplyScalar(J.cam.dist * lerp(0.75, 1, smooth(tc, J.tD, tau))); rel.lerp(tmp, o); aim.lerp(J.ctr, o * 0.8); fov = lerp(fov, 38, o); } } }
      // never through wood, stone or ground
      { const l = rel.length() || 1e-3; tmp.copy(rel).divideScalar(l); const from = tmp2.copy(P).addScaledVector(D, -0.03); if (late && J.nrm) from.copy(J.point).addScaledVector(J.nrm, 0.04); const f = room(from, tmp, l, 0.10); J.free = J.free === undefined || J.cut > 0.9 || f < J.free ? f : Math.min(f, J.free + dt * 2.2); const k = Math.min(l, Math.max(0.07, J.free)); C.copy(from).addScaledVector(tmp, k); above(C, 0.09); }
      if (J.cut > 0.9 || first) { cur.copy(C); curL.copy(aim); } else { const k = 1 - Math.exp(-dt * 26); tmp.copy(P).sub(J.last); cur.add(tmp).lerp(C, k); curL.add(tmp).lerp(aim, k); above(cur, 0.08); { tmp.copy(cur).sub(P); const l = tmp.length(); if (l > 0.05) { tmp.divideScalar(l); const from = tmp2.copy(P).addScaledVector(D, -0.03), f = room(from, tmp, l, 0.06); if (f < l - 0.001) cur.copy(from).addScaledVector(tmp, Math.max(0.06, f)); } } } (J.last ||= V3()).copy(P);
      const sh = hold && J.kind === 'hit' ? Math.exp(-(tau - tc) * 7) * 0.006 : 0; camera.up.copy(UP).addScaledVector(R, 0.10 * Math.sin(tau * 1.3) * (1 - late)); camera.position.copy(cur); camera.lookAt(curL.x + sh * Math.sin(tau * 90), curL.y + sh * Math.cos(tau * 77), curL.z); camera.up.copy(UP); camera.fov = fov; camera.near = 0.015; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      const dist = cur.distanceTo(P); sc = 1.9 * Math.max(1, (dist / 0.75) ** 0.62); if (J.kind === 'hit' && J.animal) sc = Math.min(sc, clamp(J.animal.radius * 5, 1.5, 7));

      // ---- bullet
      const gone = K && hold && J.kind !== 'miss' && tau > tc + 0.03 && J.kind !== 'hit' || (K && J.kind === 'miss' && tau > J.tE); root.visible = !gone; spin += dt * lerp(9, 42, speed); Q.setFromUnitVectors(tmp.set(0, 0, 1), D); root.quaternion.copy(Q); root.position.copy(P).addScaledVector(D, -BULLET.tip * sc); copper.scale.setScalar(sc); gold.scale.setScalar(sc); copper.rotation.z = gold.rotation.z = spin; trail.position.z = -BULLET.len * 0.45 * sc; trail.material.uniforms.uS.value = J.s; trail.material.uniforms.uR.value = BULLET.r * sc; trail.material.uniforms.uL.value = 0.55 * sc / 1.9; trail.material.uniforms.uA.value = (1 - late * 0.85) * smooth(0, 0.1, tau); U.uRush.value = K || J.live ? 0.35 + 0.65 * speed : 0.2; U.uRushX.value = J.s * 0.35;
      man.root.visible = tau < a0 * 1.2 && !J.live; if (man.root.visible) { const o = J.shot.o, d = J.shot.d; man.root.position.set(o.x, o.y, o.z); man.aim(Math.atan2(d.x, d.z), Math.asin(d.y), true); }
      flash.visible = tau < 0.16; if (flash.visible) { flash.material.uniforms.uP.value = 0.30 * Math.max(0, 1 - tau / 0.16) ** 1.6; flash.material.uniforms.uSize.value = 0.16 + tau * 0.5; }

      // ---- events
      const mark = (k, on, fn) => { if (on && !J.mark[k]) { J.mark[k] = 1; fn(); } }; while (K && J.passes && J.pi < J.passes.length && J.s > J.passes[J.pi]) { J.pi++; audio?.bulletCam?.('pass'); }
      if (K) { mark('touch', hold, () => { if (J.kind === 'miss') { audio?.bulletCam?.('miss'); } else { audio?.bulletCam?.(J.kind === 'hit' && !J.hard ? 'hit' : 'miss'); if (J.hard) audio?.play?.('deflect', { gain: 1.2 }); if (J.kind === 'hit') burst(J.point, J.nrm, J.hard ? 'rock' : 'animal'); else if (J.r.stop) burst(J.point, J.nrm, J.r.stop.kind); } }); mark('say', tau > tc + 0.12, () => ui?.caption?.({ title: J.txt.title, sub: J.txt.sub, tone: J.txt.tone })); mark('out', J.kind === 'miss' && tau >= J.tE - 0.02 && J.r.stop && J.L - J.sC <= 45, () => { const s = J.r.stop; burst(V3(s.x, s.y, s.z), V3(s.nx, s.ny, s.nz), s.kind); }); }
      smoke.update(dt * (hold ? 0.55 : 0.8)); tufts.update(dt * 0.45); bits.update(dt * 0.5);

      // ---- lens
      pass.enabled = true; tmp.copy(root.position).addScaledVector(D, BULLET.tip * sc); proj(tmp, a2); tmp.copy(root.position).addScaledVector(D, -BULLET.len * 0.48 * sc); proj(tmp, b2); u.uTB.value.set(a2.x, a2.y, b2.x, b2.y); const tn = Math.tan(fov * RAD / 2); u.uRad.value = root.visible ? BULLET.r * sc / Math.max(0.02, dist) / tn * 1.15 : -9; u.uTip.value.copy(root.position).addScaledVector(D, BULLET.tip * sc).applyMatrix4(camera.matrixWorldInverse); tmp.copy(D).transformDirection(camera.matrixWorldInverse); u.uAxis.value.copy(tmp).negate(); const zz = Math.abs(tmp.z) < 0.05 ? 0.05 * (Math.sign(tmp.z) || 1) : tmp.z; u.uVan.value.set(clamp(-tmp.x / zz / tn, -4, 4), clamp(-tmp.y / zz / tn, -4, 4)); u.uCam.value.set(tn, 0.76, 3.2 / sc * 1.9, 0); u.uSpeed.value = speed * (J.mark.rev === 1 ? 0.35 : 0.85); u.uShock.value = root.visible ? (1 - late * 0.9) * lerp(0.9, 0.45, speed) * smooth(0.02, 0.1, tau) : 0; u.uHeat.value = root.visible ? 0.8 * (1 - late) : 0; u.uBars.value = smooth(0, 0.18, tau) * (K ? 1 - smooth(J.end - 0.12, J.end, tau) : 1); u.uWhite.value = Math.max(0, J.cut - 0.55) * (first || J.tau < 0.2 ? 0.8 : 0.25);
      const hw = pipeline.finalPasses && u.uResolution.value.x / Math.max(1, u.uResolution.value.y) || 1.78;
      if (hold && J.kind === 'hit') { const w = (tau - tc) * (fin ? 0.5 : 0.85); proj(J.point, a2); u.uRipple.value.set(a2.x, a2.y, w * 0.55, Math.max(0, 1 - w * 1.9)); } else u.uRipple.value.w = 0;
      // measuring line and label
      if (K && tau > tc + 0.10) { const go = smooth(tc + 0.10, tc + 0.36, tau), out = 1 - smooth(J.kind === 'miss' ? J.tD - 0.02 : J.end - 0.1, J.kind === 'miss' ? J.tD + 0.12 : J.end, tau); const lab = smooth(tc + 0.26, tc + 0.42, tau) * out; let lx = 0, ly = 0.55;
        if (J.kind === 'hit') { proj(J.point, a2); const g = a2.x > 0.05 ? -1 : 1; b2.set(clamp(a2.x + g * 0.36, -hw + 0.4, hw - 0.4), clamp(a2.y + 0.36, -0.5, 0.62)); lx = clamp(b2.x + g * 0.27, -hw + 0.38, hw - 0.38); ly = b2.y + 0.03; if (Math.abs(lx - b2.x) < 0.2) ly += 0.12; pass.label(J.txt.big, J.txt.small); u.uLineS.value.set(go, out, 0, 1); u.uLine.value.set(a2.x, a2.y, b2.x, b2.y); }
        else if (J.q) { const seen = proj(J.kind === 'miss' ? P : J.point, a2) & proj(J.q, b2); if (J.kind !== 'miss') { const k = Math.max(1, Math.abs(b2.x) / (hw - 0.12), Math.abs(b2.y) / 0.78); b2.divideScalar(k); } u.uLine.value.set(a2.x, a2.y, b2.x, b2.y); u.uLineS.value.set(go, seen ? out : 0, J.kind === 'miss' ? 0 : 1, 0); const ex = b2.x - a2.x, ey = b2.y - a2.y, l = Math.hypot(ex, ey) || 1; let nx = -ey / l, ny = ex / l; if (ny < 0 || (Math.abs(ny) < 0.2 && nx * (a2.x + b2.x) > 0)) { nx = -nx; ny = -ny; } const o = 0.06 + Math.abs(nx) * 0.30 + Math.abs(ny) * 0.105; lx = clamp((a2.x + b2.x) / 2 + nx * o, -hw + 0.36, hw - 0.36); ly = clamp((a2.y + b2.y) / 2 + ny * o, -0.62, 0.66); const d = J.r.miss.dist, n = J.kind === 'miss' ? d * smooth(tc + 0.2, tc + 0.5, tau) : d; pass.label(fmtDist(n), J.txt.small); if (!seen) { lx = 0; ly = -0.5; } }
        else { pass.label(J.txt.big, J.txt.small); u.uLineS.value.y = 0; lx = 0; ly = -0.52; }
        u.uLabel.value.set(lx, ly, 0.66 * (0.92 + 0.08 * lab), lab); }
      // depth of field on the bullet, wider when we look at the result
      const fd = K && hold ? lerp(dist, cur.distanceTo(J.ctr), 0.35) : dist; opts.dof.focus = fd; opts.dof.aperture = lerp(0.017, clamp(0.012 / Math.max(0.4, dist), 0.003, 0.012), K ? smooth(tb, tc, tau) : 0); opts.vignette = 0.2; opts.fade = 0; { const q = K && tau > tb ? J.ctr : tmp.copy(P).addScaledVector(D, 8); focus.x = q.x; focus.y = q.y; focus.z = q.z; focus.r = K && tau > tb ? Math.max(4, J.cam.dist * 2) : 22; }
      if (K && tau >= J.end) finish(false);
    },
    /** For tests: seconds of the whole clip once the flight is known. */
    get length() { return J?.end || 0; }, get _job() { return J; },
    dispose() { finish(true); scene.remove(root, smoke.mesh, flash, tufts.mesh, bits.mesh); if (man) { scene.remove(man.root); man.dispose?.(); } for (const m of [copper, gold, trail]) m.geometry.dispose(); trail.material.dispose(); mat.dispose(); smoke.dispose(); tufts.dispose(); bits.dispose(); flash.material.dispose(); env?.dispose(); const i = pipeline.finalPasses.indexOf(pass); if (i >= 0) pipeline.finalPasses.splice(i, 1); pass.material.dispose(); pass.dispose(); },
  };
  return api;
}
