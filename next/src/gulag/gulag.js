// Public face of the gulag module (SPEC 4.7): the rage cut-scene, the duel, the spectator view and the hunters of the podium.
//   const gulag = await createGulag({ renderer, pipeline, audio, quality, loadAnimal })
// No DOM: names, captions and the duel HUD are drawn by the UI from gulag.hud and the onCue callback of playRage.
import * as THREE from 'three';
import { DUEL } from '../core/config.js';
import { loadHunter, Hunter, LOOKS } from './hunter.js';
import { createArena } from './arena.js';
import { createRage } from './rage.js';
import { createRevolver } from './revolver.js';
import { hat } from '../toys/wear.js';
import { DuelAnim } from './poses.js';
import { Duel, dirOf } from './duel.js';
import { Broadcast } from './broadcast.js';
import { Particles, Marks } from './fx.js';
import { J } from './rig.js';

const other = s => s === 'a' ? 'b' : 'a', arr = v => [v.x, v.y, v.z], obj = a => ({ x: a[0], y: a[1], z: a[2] });
const seeded = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/** @returns the gulag object described in SPEC 4.7 (additions: startDuel onFoeState, createHunter().ready, setQuality) */
export async function createGulag({ renderer, pipeline, audio = null, quality = 'high', loadAnimal }) {
  let arena = null, rage = null, arenaP = null, rageP = null, mode = null, job = 0, dead = false; const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.03, 60), size = new THREE.Vector2(), V = new THREE.Vector3(), podium = new Set();
  const play = (n, o) => { try { audio?.play?.(n, o); } catch { /* sound is optional */ } }, call = (f, ...a) => { try { f?.(...a); } catch (e) { console.error('gulag callback', e); } };
  /** Compile in the background, with or without my shadows. */
  const compile = (scene, cam, shadows = true) => { try { return (shadows ? withShadows(() => pipeline.compile(scene, cam)) : pipeline.compile(scene, cam)).catch(() => {}); } catch (e) { console.warn('gulag, compile ahead:', e); return Promise.resolve(); } };
  const getArena = () => arenaP ||= createArena({ renderer, loadAnimal, quality, compile: pipeline.compile ? compile : null }).then(a => { if (dead) { a.dispose(); return a; } arena = a; a.scene.add(P.mesh, M.group, shells.group); return a; }).catch(e => { arenaP = null; throw e; }), getRage = () => rageP ||= createRage({ renderer, audio, quality }).then(r => { rage = r; return r; }).catch(e => { rageP = null; throw e; });   // a failed download may work the next time
  const P = new Particles(420), M = new Marks(), shells = makeShells();
  const keep = new Map(); /** One Hunter per look and corner, reused between cut-scene and duel. */
  const hunter = async (look, slot) => { const k = slot + ((look | 0) % LOOKS + LOOKS) % LOOKS; if (!keep.has(k)) { const h = new Hunter(await loadHunter(look)); if (keep.has(k)) { h.dispose(); return keep.get(k); } keep.set(k, h); } const h = keep.get(k); h.wear(null); h.lend(null); return h; };
  let D = null; // running duel: { duel, h:{a,b}, anim, gun, cast, me, ... }

  /**
   * Prepare the graphics card for the first tantrum and the first duel: programs, textures, shadows. Without this the page freezes for seconds
   * the first time somebody goes to the gulag, and the others believe that this player is gone. Best called in the lobby; look: my own look.
   */
  let warmP = null; const warm = (look = 0) => warmP ||= (async () => {
    const [r, a] = await Promise.all([getRage(), getArena()]); await a.crowdReady; const [hA, hB] = await Promise.all([hunter(look, 'a'), hunter(look, 'b')]), gun = createRevolver(), nap = () => new Promise(ok => setTimeout(ok, 60)), tiny = new THREE.WebGLRenderTarget(64, 36, { type: THREE.HalfFloatType });
    const with2 = (scene, f, ...more) => { if (mode || dead) return null; const L = [hA.root, hB.root, ...more]; hA.root.position.set(-0.6, 0, 0); hB.root.position.set(0.6, 0, 0); for (const o of L) scene.add(o); try { return f(); } finally { for (const o of L) o.removeFromParent(); hA.root.position.set(0, 0, 0); hB.root.position.set(0, 0, 0); } };   // somebody may go to the gulag for real meanwhile: never keep the two hunters
    const eye = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 80); eye.position.set(0, 1.5, 4.5); eye.lookAt(0, 1, 0); eye.updateMatrixWorld(true);
    for (const [scene, ...more] of [[r.set.scene], [a.scene, gun.root]]) { await nap(); await with2(scene, () => compile(scene, eye), ...more); await nap(); with2(scene, () => { scene.traverse(o => { if (o.isMesh || o.isPoints) { o.userData.culled = o.frustumCulled; o.frustumCulled = false; } }); const tm = renderer.toneMapping, rt = renderer.getRenderTarget(); renderer.toneMapping = THREE.NoToneMapping; try { withShadows(() => { renderer.setRenderTarget(tiny); renderer.render(scene, eye); }); } finally { renderer.toneMapping = tm; renderer.setRenderTarget(rt); scene.traverse(o => { if (o.userData.culled !== undefined) { o.frustumCulled = o.userData.culled; delete o.userData.culled; } }); } }, ...more); }   // one tiny picture nobody sees: uploads what the programs need
    tiny.dispose(); gun.dispose?.();
  })().catch(e => { warmP = null; console.warn('gulag, warm up:', e); });

  // ---------------------------------------------------------------- cut-scene
  async function playRage({ a, b, gapMs = 0, seed = 1, onDone, onCue }) {
    stop(); const my = ++job; mode = 'rage'; const r = await getRage(), [hA, hB] = await Promise.all([hunter(a.look, 'a'), hunter(b.look, 'b')]); if (my !== job || dead) return; for (const [h, id] of [[hA, a.hat], [hB, b.hat]]) { const q = id && hat(id); if (q) h.lend(q.mesh, q.how); } r.start({ hA, hB, a, b, gapMs, seed, onCue: (n, d) => call(onCue, n, d), onDone: () => call(onDone) }); getArena();
  }

  // ---------------------------------------------------------------- duel
  /** opt: see SPEC 4.7, plus onFoeState(array): 20 Hz state of a bot opponent, for the spectators of this duel. mods: { duelHp } or { a:{duelHp}, b:{duelHp} } */
  async function startDuel(opt) {
    stop(); const my = ++job; mode = 'duel'; const { me = null, a, b, foeBot = null, mods = {}, seed } = opt, hpOf = s => (mods[s] ? mods[s].duelHp : s === me ? mods.duelHp : 0) || 0; const wait = { q: [] }; D = { wait, me };
    const [ar, hA, hB] = await Promise.all([getArena(), hunter(a.look, 'a'), hunter(b.look, 'b')]); if (my !== job || dead) return; const h = { a: hA, b: hB }, gun = {}, anim = {};
    for (const s of ['a', 'b']) { ar.scene.add(h[s].root); h[s].wearHat(true); h[s].rage = 0; h[s].body.position.set(0, 0, 0); h[s].body.rotation.set(0, 0, 0); h[s].body.scale.set(1, 1, 1); h[s].autoBlink = true; { const q = hat((s === 'a' ? a : b).hat); if (q) h[s].lend(q.mesh, q.how); } gun[s] = createRevolver((s === 'a' ? a : b).skin); h[s].root.add(gun[s].root); anim[s] = new DuelAnim(h[s]); anim[s].turned = 0; }
    if (me) { h[me].hair.visible = false; h[me].hat.visible = false; if (h[me].extra) h[me].extra.visible = false; } M.clear(); P.clear(); shells.clear(); ar.setRed(0); ar.react('watch', 0);
    const duel = new Duel({ me, foeBot, hp: { a: hpOf('a'), b: hpOf('b') }, rnd: seed === undefined ? Math.random : seeded(seed), on: { state: x => call(opt.onState, x), foeState: x => call(opt.onFoeState, x), event: e => call(opt.onEvent, e), fx: e => onFx(e), result: r => { play('bellEnd'); call(opt.onResult, r); } } });
    D = { duel, h, gun, anim, me, cast: new Broadcast(cam), endT: 0, shake: 0, count: 4, drip: 1, red: 0, tp: false }; D.cast.cut('crane', null, 3); for (const [f, x] of wait.q) f(x); try { audio?.ambience?.('gulag'); } catch { /* optional */ } play('doorSlam');
  }
  function onFx(e) {
    if (!D?.duel) return; const { duel, me } = D; D.cast.event(e, duel);
    if (e.k === 's') {
      const h = D.h[e.by], g = D.gun[e.by]; h.root.updateMatrixWorld(true); const m = g.root.localToWorld(V.copy(g.muzzle)), mz = arr(m), d = [e.e[0] - mz[0], e.e[1] - mz[1], e.e[2] - mz[2]], l = Math.hypot(...d) || 1; d.forEach((v, i) => { d[i] = v / l; }); D.anim[e.by].turned++; play('revolver', { at: e.by === me ? null : obj(mz) }); arena.flash.position.set(...mz); arena.flash.intensity = 38; h.u.uFlash.value = 1;
      P.emit({ p: mz, v: [d[0] * 0.8, d[1] * 0.8, d[2] * 0.8], n: 3, spread: 0.2, size: 0.09, grow: 0.08, life: 0.055, color: [9, 5.4, 2], alpha: 0.9 }); P.emit({ p: mz, v: [d[0] * 1.6, d[1] * 1.6 + 0.15, d[2] * 1.6], n: 9, spread: 0.28, size: 0.05, grow: 0.34, life: 0.9, color: [0.55, 0.54, 0.52], alpha: 0.22, drag: 3.5, g: -0.25 }); M.tracer(mz, e.e);
      if (e.h) { play('hitBody', { at: obj(e.e) }); P.emit({ p: e.e, v: [-d[0] * 0.8, 0.5, -d[2] * 0.8], n: 12, spread: 0.6, size: 0.03, grow: 0.09, life: 0.5, color: [0.62, 0.58, 0.5], alpha: 0.5, drag: 3 }); const v = e.by === 'a' ? 'b' : 'a'; if (v === me) D.shake = 1; if (e.h === 1 && v !== me) knockHat(v, d); arena.react('gasp', 0.7); }
      else { const n = e.n || [0, 1, 0], metal = /boiler|table/.test(e.m || ''); play('hitStone', { at: obj(e.e), rate: metal ? 1.5 : 1 }); M.hole(e.e, n, metal ? 0.011 : 0.02); P.emit({ p: e.e, v: [n[0] * 1.6, n[1] * 1.6 + 0.4, n[2] * 1.6], n: 12, spread: 0.9, size: 0.012, life: 0.55, color: e.m === 'wood' || /crate/.test(e.m || '') ? [0.45, 0.32, 0.18] : [0.72, 0.74, 0.66], soft: 0, g: 8, floor: 0.01, bounce: 0.3 }); P.emit({ p: e.e, v: [n[0] * 0.6, n[1] * 0.6, n[2] * 0.6], n: 6, spread: 0.25, size: 0.06, grow: 0.25, life: 0.9, color: [0.55, 0.54, 0.5], alpha: 0.3, drag: 3 }); if (metal) P.emit({ p: e.e, v: [n[0] * 3, n[1] * 3 + 1, n[2] * 3], n: 10, spread: 2.2, size: 0.009, life: 0.35, color: [8, 5, 2], soft: 0, g: 9, floor: 0.01 }); }
    } else if (e.k === 'r') { const f = duel.f[e.by]; play('reload', { at: e.by === me ? null : { x: f.x, y: 1.2, z: f.z } }); if (!duel.local(e.by)) f.rl = DUEL.reload; D.anim[e.by].ejected = false; } else if (e.k === 'dry') play('revolverDry'); else if (e.k === 'go') { play('bell'); arena.react('cheer', 1.6); play('crowdCheer', { gain: 0.6 }); } else if (e.k === 'sudden') { play('doorSlam'); play('chain'); arena.react('gasp', 1.5); play('crowdGasp'); } else if (e.k === 'dead') { const f = duel.f[e.by]; play('bodyThud', { at: { x: f.x, y: 0, z: f.z }, delay: 0.55 }); play('crowdCheer'); arena.react('cheer', 5); }
  }
  /** A head shot takes the hat along. */
  function knockHat(s, d) { const h = D.h[s]; if (!h.hatOn) return; const p = h.hat.getWorldPosition(new THREE.Vector3()), q = h.hat.getWorldQuaternion(new THREE.Quaternion()); h.wearHat(false); arena.scene.add(h.hat); h.hat.position.copy(p); h.hat.quaternion.copy(q); D.hat = { m: h.hat, v: [d[0] * 2.2, 3.1, d[2] * 2.2], w: 9 }; }

  function updateDuel(dt) {
    const { duel, h, gun, anim, me } = D, F = duel.f; const c0 = Math.ceil(-duel.t); duel.update(dt); const c1 = Math.ceil(-duel.t); if (duel.t < 0 && c1 < c0 && c1 > 0) play('tickLast'); D.red += ((duel.sudden && !duel.over ? 1 : 0) - D.red) * Math.min(1, dt * 3); arena.setRed(D.red);
    if (duel.over) { D.endT += dt; const w = duel.winner, l = other(w); if (me && !D.tp && D.endT > (me === w ? 0.9 : 1.5)) { D.tp = true; h[me].hair.visible = true; h[me].hat.visible = true; D.cast.cut('winner', w, 99); } if (!me && D.endT > 1.9 && D.cast.kind !== 'winner') D.cast.cut('winner', w, 99); void l; }
    for (const s of ['a', 'b']) {
      const f = F[s], g = gun[s], A = anim[s]; h[s].u.uFlash.value *= Math.exp(-dt * 30); if (duel.over && s === duel.winner && D.endT > 0.7) { A.flex(dt, f); f.yawShow = A.bodyYaw; g.root.visible = false; } else A.update(dt, f, s === me && !D.tp);
      if (f.dead) { if (!g.fall) { h[s].root.updateMatrixWorld(true); const p = g.root.getWorldPosition(new THREE.Vector3()), q = g.root.getWorldQuaternion(new THREE.Quaternion()); arena.scene.add(g.root); g.root.position.copy(p); g.root.quaternion.copy(q); g.fall = { v: 0.4 }; } else if (g.root.position.y > 0.03) { g.fall.v -= 9 * dt; g.root.position.y = Math.max(0.025, g.root.position.y + g.fall.v * dt); g.root.rotation.z += dt * 5; if (g.root.position.y <= 0.025) g.root.rotation.set(0, g.root.rotation.y, 1.5); } continue; }
      g.root.position.set(...A.gun.p); g.root.quaternion.set(...A.gun.q); g.swing(A.gun.open || 0); g.turn(A.turned + Math.min(1, 1 - f.gap / 0.42)); g.hammer(f.gap > 0.12 ? 0 : f.rl > 0 ? 0 : Math.min(1, (0.12 - f.gap) / 0.12) * (f.ammo > 0 ? 0.9 : 0)); g.rounds.visible = !(A.gun.rl > 0.25 && A.gun.rl < 0.56); if (A.gun.eject && !A.ejected) { A.ejected = true; h[s].root.updateMatrixWorld(true); shells.drop(g.root.localToWorld(V.set(0.03, 0.0, 0.03)), DUEL.mag); }
    }
    if (D.hat) { const k = D.hat, m = k.m; k.v[1] -= 9.8 * dt; m.position.x += k.v[0] * dt; m.position.y += k.v[1] * dt; m.position.z += k.v[2] * dt; m.rotation.x += k.w * dt; if (m.position.y < 0.01) { m.position.y = 0.01; m.rotation.x = m.rotation.z = 0; D.hat = null; } }
    M.update(dt); P.update(dt); shells.update(dt); D.shake *= Math.exp(-dt * 6); D.drip -= dt; if (D.drip < 0) { D.drip = 1.5 + Math.random() * 4; const x = (Math.random() - 0.5) * 14, z = (Math.random() - 0.5) * 8; play('drip', { at: { x, y: 0, z } }); P.emit({ p: [x, 3.4, z], n: 1, spread: 0, size: 0.012, life: 0.85, color: [0.8, 0.9, 1], soft: 0, g: 9.8 }); }
    if (Math.random() < dt * 5) P.emit({ p: [(Math.random() < 0.5 ? -1 : 1) * 7.5, 2.55, (Math.random() - 0.5) * 7], v: [0, 0.18, 0], n: 1, spread: 0.08, size: 0.3, grow: 0.9, life: 3.2, color: [0.5, 0.52, 0.5], alpha: 0.05, drag: 0.4 });
    renderer.getDrawingBufferSize(size); const aspect = size.x / size.y, mid = { x: (F.a.x + F.b.x) / 2, z: (F.a.z + F.b.z) / 2 }; arena.update(dt, mid, cam);
    if (me && !D.tp) { // through my own eyes
      const f = F[me], H = h[me], A = anim[me]; H.root.updateMatrixWorld(true); cam.near = 0.03; cam.fov = (aspect < 1.2 ? 88 : 72) - (f.sprint ? -4 : 0); cam.aspect = aspect; cam.updateProjectionMatrix();
      if (f.dead) { D.fallT = Math.min(1, (D.fallT || 0) + dt * 1.5); const k = D.fallT * D.fallT; cam.position.set(f.x, 1.55 - 1.36 * k, f.z); const d = dirOf(f.yaw, f.pitch * (1 - k) + 0.25 * k); cam.lookAt(f.x + d[0], cam.position.y + d[1], f.z + d[2]); cam.rotateZ(1.25 * k); }
      else { const e = A.eye, q = A.aimQ, w = V.set(e[0], e[1], e[2]); w.x += (2 * (q[0] * q[2] + q[3] * q[1])) * 0.05; w.z += (1 - 2 * (q[0] * q[0] + q[1] * q[1])) * 0.05; cam.position.copy(H.root.localToWorld(w)); const s = D.shake, d = dirOf(f.yaw + Math.sin(duel.t * 50) * 0.02 * s, f.pitch + f.kick * 0.03 + Math.sin(duel.t * 43) * 0.025 * s); cam.lookAt(cam.position.x + d[0], cam.position.y + d[1], cam.position.z + d[2]); cam.rotateZ((f.hurt > 0 ? 0.05 * f.hurt : 0) + Math.sin(A.ph * 6.283) * 0.004 * A.mv); } }
    else D.cast.update(dt, duel, aspect);
    const d = cam.getWorldDirection(V); try { audio?.listener?.(cam.position, d); } catch { /* optional */ }
  }

  const OPT = { shafts: 0, ao: 1, bloom: 1, vignette: 0.32, grain: 0.035, saturation: 1, exposure: 1, dof: null, tint: null, fade: 0, aoRadius: 0.8 }, dof = { focus: 4, aperture: 0.006 }, tint = { r: 0.5, g: 0, b: 0, a: 0 };
  /** Renders with my own shadow settings and puts the renderer back afterwards. */
  function withShadows(f) { const s = renderer.shadowMap, e = s.enabled, t = s.type, u = s.autoUpdate; s.enabled = true; s.type = THREE.PCFSoftShadowMap; s.autoUpdate = true; try { return f(); } finally { s.enabled = e; s.type = t; s.autoUpdate = u; } }

  function stop() {
    job++; mode = null; rage?.stop(); if (D?.h) { for (const s of ['a', 'b']) { const h = D.h[s]; D.gun[s].dispose(); h.hair.visible = true; h.wearHat(true); h.u.uFlash.value = 0; h.setFace('neutral'); h.root.removeFromParent(); h.root.position.set(0, 0, 0); h.root.rotation.set(0, 0, 0); } arena?.setRed(0); arena?.react('watch', 0); M.clear(); P.clear(); shells.clear(); try { audio?.ambience?.('off'); } catch { /* optional */ } } D = null;
  }

  return {
    /** Load everything ahead of time (about 5 MB). Safe to call more than once. */
    preload: () => Promise.all([getRage(), getArena()]).then(() => {}), warm,
    playRage, startDuel, stop,
    /** State array of a remote duellist (what onState / onFoeState produced on another client). */
    setRemote(s, array) { if (D?.duel) D.duel.setRemote(s, array); else if (D?.wait) D.wait.q.push([x => D.duel.setRemote(s, x), array]); },
    remoteEvent(e) { if (D?.duel) D.duel.remoteEvent(e); else if (D?.wait) D.wait.q.push([x => D.duel.remoteEvent(x), e]); },
    /** dx, dy in mouse pixels since the last call; fire and reload are single presses. */
    input(i) { const q = D?.duel?.input; if (!q) return; q.dx += i.dx || 0; q.dy += i.dy || 0; q.mx = i.mx || 0; q.mz = i.mz || 0; q.sprint = !!i.sprint; q.crouch = !!i.crouch; if (i.fire) q.fire = true; if (i.reload) q.reload = true; },
    update(dt) { if (mode === 'rage') rage?.update(dt); else if (mode === 'duel' && D?.duel) updateDuel(Math.min(dt, 0.1)); },
    render(dt = 0) {
      if (!mode) return; withShadows(() => {
        if (mode === 'rage' && rage?.active) { rage.render(pipeline, dt); return; } renderer.getDrawingBufferSize(size); P.u.uH.value = size.y; arena?.setPixelHeight(size.y);
        if (mode === 'duel' && D?.duel && arena) { const f = D.me && !D.tp ? D.duel.f[D.me] : null, low = f ? Math.max(0, 1 - f.hp / 45) : 0; OPT.fade = Math.max(0, 1 - (D.duel.t + 3) * 2.5); tint.a = f ? Math.min(0.4, D.shake * 0.28 + low * 0.10 * (0.6 + 0.4 * Math.sin(D.duel.t * 6))) : 0; OPT.tint = tint.a > 0.004 ? tint : null; OPT.saturation = f?.dead ? 0.35 : 1 - low * 0.3; dof.focus = D.cast.focus; OPT.dof = f ? null : dof; pipeline.render(arena.scene, cam, dt, OPT); return; }
        renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 1); renderer.clear(); // still loading
      });
    },
    /** HUD values while a duel runs, else null: { hpMe, hpFoe, ammo, mag, reloading, time, countdown, message, sudden, spectator } */
    get hud() { return D?.duel ? D.duel.hud : null; }, get active() { return !!mode; }, get mode() { return mode; }, get loading() { return mode === 'rage' ? !rage?.active : mode === 'duel' ? !D?.duel : false; },
    /** A hunter for the podium. The group is empty until its files have arrived (await .ready); play and setFace may be called at once. Clips: idle celebrate cry slowclap clap dance laugh siu death walk run */
    createHunter(look) {
      const root = new THREE.Group(); let h = null, gone = false, clip = 'idle'; const faces = []; const api = { root, look, ready: loadHunter(look).then(d => { if (gone) return; h = new Hunter(d); root.add(h.root); h.play(clip, { fade: 0, from: Math.random() * 2 }); faces.forEach(f => h.setFace(...f)); h.update(0); }), play(n, o) { clip = n; h?.play(n, o); }, update(dt) { h?.update(dt); }, setFace(n, w = 1) { faces.push([n, w]); h?.setFace(n, w); }, get hunter() { return h; }, get height() { return h ? h.eyeY + 0.2 : 1.8; }, headAt(v) { return h ? h.at('Head', v) : v; }, wear(o, how) { api.ready.then(() => { if (!gone) h?.wear(o, how); }); }, /** a theatre lamp on this one only: where the light comes from and how strong it is */ lamp(d, k) { if (h) h.u.uLamp.value.set(d.x, d.y, d.z, k); }, dispose() { gone = true; h?.dispose(); root.removeFromParent(); podium.delete(api); } }; podium.add(api); return api;
    },
    setQuality(q) { quality = q; },
    dispose() { stop(); dead = true; for (const p of [...podium]) p.dispose(); for (const h of keep.values()) h.dispose(); keep.clear(); arena?.dispose(); rage?.dispose(); P.dispose(); M.dispose(); shells.dispose(); },
    /** for tests and screenshots only */
    debug: { get rage() { return rage; }, get arena() { return arena; }, get duel() { return D; }, cam, hunter, J },
  };
}

/** Empty cases that rain out of the cylinder. */
function makeShells(n = 18) {
  const group = new THREE.Group(), g = createRevolver(), list = Array.from({ length: n }, () => { const m = new THREE.Mesh(g.shell.geo, g.shell.mat); m.visible = false; m.castShadow = true; group.add(m); return { m, v: [0, 0, 0], live: false }; }); let k = 0;
  return { group, drop(p, c) { for (let i = 0; i < c; i++) { const s = list[k++ % n]; s.live = true; s.m.visible = true; s.m.position.set(p.x + (Math.random() - 0.5) * 0.03, p.y - i * 0.012, p.z + (Math.random() - 0.5) * 0.03); s.m.rotation.set(Math.random() * 3, Math.random() * 3, 0); s.v = [(Math.random() - 0.5) * 0.8, -0.2, (Math.random() - 0.5) * 0.8]; } }, update(dt) { for (const s of list) if (s.live) { s.v[1] -= 9.8 * dt; const p = s.m.position; p.x += s.v[0] * dt; p.y += s.v[1] * dt; p.z += s.v[2] * dt; s.m.rotation.x += dt * 14; if (p.y < 0.008) { p.y = 0.008; if (Math.abs(s.v[1]) < 0.7) { s.live = false; s.m.rotation.set(Math.PI / 2, 0, Math.random() * 6); } s.v[1] *= -0.38; s.v[0] *= 0.6; s.v[2] *= 0.6; } } }, clear() { for (const s of list) { s.live = false; s.m.visible = false; } }, dispose() { /* shared geometry stays cached */ } };
}
