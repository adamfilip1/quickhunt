// Everything alive in the forest as seen on this screen: the hunted animal, its copies, the snipers in their nests, bullets in the air.
import { hatOf, gunOf } from './outfit.js';
import { hat, whirl } from '../toys/wear.js';
import * as THREE from 'three';
import { ACT } from './config.js';
import { P, ST } from './match.js';
import { SPECIES } from '../animals/species.js';
import { freshState } from '../animals/controller.js';
import { ShotSim, unpackShot, bulletsOf } from '../sniper/ballistics.js';

const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }, KEEP = 9000;
/** How much brighter small animals are for the people who have to find them. */
const LIFT = { tiny: 1.6, small: 1.5, medium: 1.2 };

/** One hunted animal on this screen. owner: the player, id: the species, hist: where it was in the last seconds, herd: its copies. */
class Slot { constructor(owner, id) { this.owner = owner; this.id = id; this.model = null; this.state = null; this.hist = []; this.herd = []; this.past = null; } }

export class Stage {
  constructor({ world, map, loadAnimal, quality, buildRemoteSniper, audio, camera }) { Object.assign(this, { world, map, loadAnimal, quality, buildRemoteSniper, audio, camera }); this.slots = new Map(); this.focusId = null; this.wild = []; this.hunters = new Map(); this.flights = []; this.shots = new Map(); this.tmp = new THREE.Vector3(); this.tracers = []; this.benders = []; this.pool = new Map(); }
  opts() { return { patchMaterial: m => this.world.patchMaterial(m), quality: this.quality }; }
  /** Start downloading animals that may be needed soon. */
  preload(ids) { for (const id of ids) this.loadAnimal(id, this.opts()).then(m => { (this.pool.get(id) || this.pool.set(id, []).get(id)).push(m); }).catch(e => console.warn('animal', id, e)); }
  async take(id) { const p = this.pool.get(id); return p?.length ? p.pop() : this.loadAnimal(id, this.opts()); }
  give(id, m) { m.setOutline?.(null); m.setFade?.(1); m.bigHead?.(1); (this.pool.get(id) || this.pool.set(id, []).get(id)).push(m); }
  /** Who is hunted this round, as [{ owner, id: species }]. Those that are here already stay. */
  setPreys(list) {
    for (const q of [...this.slots.values()]) if (!list.some(p => p.owner === q.owner && p.id === q.id)) this.drop(q);
    for (const p of list) { if (this.slots.has(p.owner)) continue; const q = new Slot(p.owner, p.id); this.slots.set(p.owner, q); this.take(p.id).then(m => { if (this.slots.get(p.owner) !== q) { this.give(p.id, m); return; } q.model = m; m.cracked = false; m.root.visible = false; this.world.addDynamic(m.root); }).catch(e => console.warn('animal', p.id, e)); }
  }
  drop(q) { this.slots.delete(q.owner); if (q.model) { this.world.removeDynamic(q.model.root); this.give(q.id, q.model); } for (const h of q.herd) if (h.model) { this.world.removeDynamic(h.model.root); this.give(h.id, h.model); } q.herd.length = 0; }
  /** The animal that matters most here: my own, or the one I am looking at. */
  get focus() { return this.slots.get(this.focusId) || [...this.slots.values()].find(q => q.state && q.state.act !== ACT.DEAD) || this.slots.values().next().value || null; }
  get prey() { return this.focus?.model || null; } get state() { return this.focus?.state || null; }
  slot(owner) { return this.slots.get(owner) || null; }
  /** The animal behind the id of a target: 'prey:<player>' or 'c:<player>:<copy>'. */
  slotOf(target) { const [k, id, i] = String(target).split(':') /* 'balloon:<player>' too */, q = this.slots.get(id); return !q ? null : k === 'c' ? { ...q, model: q.herd[i]?.model || q.model } : q; }
  clear() { for (const q of [...this.slots.values()]) this.drop(q); this.focusId = null; for (const w of this.wild) if (w.model) { this.world.removeDynamic(w.model.root); this.give(w.id, w.model); } this.wild.length = 0; this.flights.length = 0; this.shots.clear(); for (const t of this.tracers) this.world.scene.remove(t.line); this.tracers.length = 0; for (const h of this.hunters.values()) this.world.removeDynamic(h.root); this.hunters.clear(); }

  /** Move a loosely known animal (a copy, or the ones on the title screen) towards the last row we heard. */
  crowd(list, rows, idOf, dt, time) {
    rows.forEach((r, i) => { const id = idOf(r); let e = list[i]; if (!e || e.id !== id) { if (e?.model) { this.world.removeDynamic(e.model.root); this.give(e.id, e.model); } e = list[i] = { id, state: freshState(), model: null, fresh: true }; this.take(id).then(m => { if (list[i] === e) { e.model = m; m.root.visible = false; this.world.addDynamic(m.root); } else this.give(id, m); }).catch(() => {}); }
      const s = e.state, [x, z, yaw, v, act = 0, hp = 0] = r.at; if (e.fresh || Math.hypot(x - s.x, z - s.z) > 6) { s.x = x; s.z = z; s.yaw = yaw; e.fresh = false; } else { const k = 1 - Math.exp(-dt * 5); s.x += Math.sin(s.yaw) * s.v * dt * 0.6 + (x - s.x) * k; s.z += Math.cos(s.yaw) * s.v * dt * 0.6 + (z - s.z) * k; s.yaw = wrap(s.yaw + wrap(yaw - s.yaw) * (1 - Math.exp(-dt * 7))); } s.v += (v - s.v) * (1 - Math.exp(-dt * 6)); s.y = this.map.heightAt(s.x, s.z); s.act = act === ACT.SWIM ? ACT.MOVE : act; s.at += dt; s.hp += (hp - s.hp) * Math.min(1, dt * 3); const L = Math.min(1, SPECIES.find(q => q.id === id).len * 0.35), fx = Math.sin(s.yaw) * L, fz = Math.cos(s.yaw) * L; s.pitch = Math.atan2(this.map.heightAt(s.x + fx, s.z + fz) - this.map.heightAt(s.x - fx, s.z - fz), 2 * L) * 0.85; s.ph += s.v * dt / (e.model?.strideAt?.(s.v) || 1.5); if (e.model) { this.lift(e.model); e.model.applyState(s, time); e.model.root.visible = true; this.detail(e.model); } });
    while (list.length > rows.length) { const e = list.pop(); if (e.model) { this.world.removeDynamic(e.model.root); this.give(e.id, e.model); } }
  }
  detail(m) { const c = this.camera, d = this.tmp.copy(m.root.position).distanceTo(c.position), px = m.height / Math.max(0.5, d) / Math.tan(c.fov * Math.PI / 360) * 0.5 * (this.pixels || 1080); m.setDetail?.(px); }

  /** Every frame, before bullets fly and cameras decide. */
  update(session, dt, time) {
    const now = performance.now(), B = this.benders; B.length = 0;
    for (const q of this.slots.values()) {
      const s = q.model && session.preyState(q.owner); q.state = null; if (s) { const c = { ...s, now, t: now }; q.hist.push(c); while (q.hist.length > 2 && now - q.hist[0].now > KEEP) q.hist.shift(); q.state = c; this.applyPrey(q, c, time); if (B.length < 8) B.push({ x: c.x, z: c.z, r: q.model.radius * 1.1, strength: c.act === ACT.SWING || c.act === ACT.FLY ? 0 : 1 }); } else if (q.model) q.model.root.visible = false;
      this.crowd(q.herd, session.copies(q.owner).map(c => ({ at: c })), () => q.id, dt, time); }
    for (const l of [...[...this.slots.values()].map(q => q.herd), this.wild]) for (const e of l) if (e.model && B.length < 8) B.push({ x: e.state.x, z: e.state.z, r: e.model.radius, strength: 1 }); this.world.setBenders(B); this.leaves(dt); this.fly(dt);
  }
  /** The animal inside leaves: they part around it and it makes a mess, so a bush is cover but never a hiding place nobody can see. */
  leaves(dt) {
    const q = this.state, M = this.prey, u = this.world.uniforms?.uHole?.value; if (!u) return; if (!q || !M || q.act === ACT.BURROW) { u.w = 0; return; } const h = q.act === ACT.SWING ? -M.height * 0.5 : M.height * 0.5; u.set(q.x, q.y - (q.sink || 0) + h, q.z, 0.5 + Math.min(1.5, M.radius * 0.8));
    if (!this.bushes) { this.bushes = this.map.bushes.filter(b => Math.hypot(b.x, b.z) < this.map.playR + 2); } this.rustleT = (this.rustleT || 0) - dt; if (this.rustleT > 0 || q.v < 1.4) return; const b = this.bushes.find(b => (b.x - q.x) ** 2 + (b.z - q.z) ** 2 < (b.r * 0.9) ** 2 && q.y < b.y + b.h); if (!b && q.act !== ACT.SWING) return; this.rustleT = b ? 0.2 : 0.4;
    this.world.fx.rustle?.({ x: q.x, y: q.y + Math.min(1.6, Math.max(0.5, M.height * 0.7)) * (q.act === ACT.SWING ? 0 : 1), z: q.z }, b ? 0.7 : 0.9); if (!this.bushT || performance.now() - this.bushT > 650) { this.bushT = performance.now(); this.audio.play(b ? 'bush' : 'rustle', { at: q, gain: Math.min(1, 0.35 + M.height * 0.25) }); }
  }
  /** The copies too, or they would give themselves away. */
  lift(m) { const u = m.uniforms?.uGain; if (!u) return; m.gain0 ??= u.value; u.value = m.gain0 * (this.hideId ? LIFT[m.species.size] || 1 : 1); }
  applyPrey(slot, q, time) { const M = slot.model, fun = this.pranks; this.lift(M); fun?.dance(q = Object.assign(this.drawn ||= {}, q)); M.applyState(q, time); fun?.follow(slot, q); M.setFade?.(q.vis); M.root.visible = !(q.act === ACT.BURROW && q.sink > 0.6 * M.height); this.detail(M); }
  /** Put the animals back to where they were at a moment (performance.now() ms), for the bullet cam. Returns the state of the one asked for. */
  poseAt(ms, time, owner = this.focus?.owner) {
    let out = null; for (const q of this.slots.values()) { const H = q.hist; if (!q.model || !H.length) continue; let i = H.length - 1; while (i > 0 && H[i].now > ms) i--; const a = H[i], b = H[Math.min(H.length - 1, i + 1)], u = b.now > a.now ? Math.min(1, Math.max(0, (ms - a.now) / (b.now - a.now))) : 0, p = q.past ||= freshState(); for (const k in p) p[k] = typeof a[k] === 'number' && k !== 'act' && k !== 'hang' ? a[k] + (k === 'yaw' ? wrap(b[k] - a[k]) : b[k] - a[k]) * u : a[k]; this.applyPrey(q, p, time ?? ms / 1000); if (q.owner === owner) out = p; } return out;
  }

  /** The hunted animals that can be seen on this screen: [{ id: player, model, state }] */
  get preys() { return [...this.slots.values()].filter(q => q.model && q.state).map(q => ({ id: q.owner, sp: q.id, model: q.model, state: q.state })); }
  target(id, kind, model, state) { return { id, kind, bounds: { x: state.x, y: state.y - (state.sink || 0) + (state.act === ACT.SWING ? -model.height * 0.5 : model.height * 0.5), z: state.z, r: model.radius + 0.25 }, hitTest: (...a) => model.hitTest(...a), closest: (...a) => model.closest(...a) }; }
  /** What bullets can hit right now. */
  targets() { const t = []; for (const q of this.slots.values()) { if (q.model && q.state && q.state.act !== ACT.BURROW) t.push(this.target('prey:' + q.owner, 'prey', q.model, q.state)); q.herd.forEach((e, i) => { if (e.model) t.push(this.target(`c:${q.owner}:${i}`, 'decoy', e.model, e.state)); }); } this.pranks?.targets(t); return t; }

  /** A hen on somebody's rifle, twice as big as she is: she is 60 m away. */
  bird(h, want) {
    if (!!h.bird !== want) { if (!want) { h.bird.off?.(); h.bird.model?.dispose(); h.bird = null; return; } const b = h.bird = {}; this.loadAnimal('chicken', this.opts()).then(q => { if (h.bird !== b) { q.dispose(); return; } b.model = q; b.off = h.carry?.(q.root); }).catch(() => {}); }
    const b = h.bird, t = performance.now() / 1000; if (!b?.model || t < b.next) return; b.next = t + 0.05; const q = b.model; q.applyState({ t: 0, x: 0, y: 0, z: 0, yaw: 0, act: 0, v: 0, ph: 0, at: t, vis: 1, hy: Math.sign(Math.sin(t * 0.9)) * 0.7 * Math.abs(Math.sin(t * 0.37)), hp: 0, hang: -1 }, t); q.setDetail(60); q.root.position.set(0, -0.24, 0.52); q.root.rotation.set(0, 0, 0); q.root.scale.setScalar(0.78); q.root.updateMatrixWorld(true);
  }
  /** The people in the other nests. */
  crew(session, dt, hideId) {
    const m = session.m, aims = this.aimMap = session.aims(this.aimMap); const seen = new Set(); if (!m) return; const cam = this.camera.position;
    for (const r of m.P) { const id = r[P.ID]; if (id === hideId || r[P.NEST] < 0 || r[P.ST] !== ST.HUNT) continue; seen.add(id); let h = this.hunters.get(id); if (!h || h.nest !== r[P.NEST]) { if (h) { this.world.removeDynamic(h.root); h.bird?.model?.dispose(); h.bird = null; } h = this.buildRemoteSniper?.(r[P.LOOK], { patchMaterial: m => this.world.patchMaterial(m) }); if (!h) continue; h.nest = r[P.NEST]; h.y = this.map.nests[h.nest].yaw; h.p = -0.1; const n = this.map.nests[h.nest]; h.root.position.set(n.eye.x, n.eye.y, n.eye.z); this.world.addDynamic(h.root); this.hunters.set(id, h); }
      { const want = hatOf(m, id); if ((h.hat ?? null) !== want) { h.off?.(); h.off = null; h.hat = want; if (want) { h.cap = hat(want, this.hatPatch ||= x => this.world.patchMaterial(x)); h.off = h.wear?.(h.cap); } } if (h.off) whirl(h.cap.mesh, dt); }
      this.bird(h, gunOf(m, id) === 'cluck');
      const a = aims.get(id); if (a) { const k = 1 - Math.exp(-dt * 9); h.y = wrap(h.y + wrap(a[0] - h.y) * k); h.p += (a[1] - h.p) * k; h.aim(h.y, h.p, a[2]); const e = this.map.nests[h.nest].eye, dx = cam.x - e.x, dy = cam.y - e.y, dz = cam.z - e.z, d = Math.hypot(dx, dy, dz), cp = Math.cos(h.p), dot = (Math.sin(h.y) * cp * dx + Math.sin(h.p) * dy + Math.cos(h.y) * cp * dz) / d; h.level = a[2] ? Math.max(0, Math.min(1, (dot - 0.9925) / 0.0072)) : 0; h.dot = dot; } }
    for (const [id, h] of this.hunters) if (!seen.has(id)) { this.world.removeDynamic(h.root); h.bird?.model?.dispose(); h.bird = null; this.hunters.delete(id); }
  }

  /** Somebody else fired: show the streak, the crack and where it lands. */
  shotFrom(packed, byMe) { const shot = unpackShot(packed), key = shot.by + ':' + shot.id; this.shots.set(key, { shot, t: performance.now() }); if (this.shots.size > 60) this.shots.delete(this.shots.keys().next().value); if (byMe) return; const o = shot.o, d = this.camera.position.distanceTo(this.tmp.set(o.x, o.y, o.z)); this.audio.shot({ at: o, mine: false, distance: d }); bulletsOf(shot).forEach((b, i) => this.flights.push({ sim: new ShotSim(b, this.map), t0: performance.now(), near: 1e9, trace: this.tracer(o), quiet: i > 0 })); }
  tracer(o) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)); const line = new THREE.Line(g, this.trMat ||= new THREE.LineBasicMaterial({ color: 0xfff1d0, transparent: true, opacity: 0.5, depthWrite: false })); line.frustumCulled = false; const t = { line, a: { ...o }, life: 0.5 }; this.world.scene.add(line); this.tracers.push(t); return t; }
  fly() {
    const now = performance.now(), cam = this.camera.position; for (let i = this.flights.length - 1; i >= 0; i--) { const f = this.flights[i]; f.sim.advance((now - f.t0) / 1000); const p = f.sim.pos, d = f.sim.dir, a = f.trace.line.geometry.attributes.position; a.setXYZ(0, p.x - d.x * 16, p.y - d.y * 16, p.z - d.z * 16); a.setXYZ(1, p.x, p.y, p.z); a.needsUpdate = true; const near = cam.distanceTo(this.tmp.set(p.x, p.y, p.z)); if (near > f.near && f.near < 14 && !f.heard && !f.quiet) { f.heard = true; this.audio.whizz?.({ x: p.x, y: p.y, z: p.z }); this.onWhizz?.(f.near); } f.near = Math.min(f.near, near); if (f.sim.done) { const s = f.sim.result.stop; if (s) { this.impact(s, f.quiet); if (f.sim.shot.mods.boom) { this.world.fx.boom({ x: s.x, y: s.y, z: s.z }, 0.75); this.audio.play('explosion', { at: { x: s.x, y: s.y, z: s.z }, gain: 0.7, rate: 1.3 }); } } this.flights.splice(i, 1); f.trace.life = 0.08; } }
    for (let i = this.tracers.length - 1; i >= 0; i--) { const t = this.tracers[i]; t.life -= 1 / 60; if (t.life <= 0 && !this.flights.some(f => f.trace === t)) { this.world.scene.remove(t.line); t.line.geometry.dispose(); this.tracers.splice(i, 1); } }
  }
  impact(s, quiet) { const kind = s.kind === 'ground' ? this.map.surfaceAt(s.x, s.z) : s.kind; const p = { x: s.x, y: s.y, z: s.z }; this.world.fx.impact(p, { x: s.nx, y: s.ny, z: s.nz }, kind); const d = this.camera.position.distanceTo(this.tmp.set(s.x, s.y, s.z)); if (!quiet) this.audio.play({ tree: 'hitWood', log: 'hitWood', stump: 'hitWood', rock: 'hitRock', water: 'hitWater' }[s.kind] || 'hitDirt', { at: p, gain: d < 40 ? 1 : 0.6 }); this.onImpact?.(p, d); }
}
