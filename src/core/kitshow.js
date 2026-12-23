// Molotovs, flashbangs, the sonar, the dog and the meteorite, as everybody sees and hears them (what they are: kits.js, numbers: gear-rules.js).
// Hits by fire and by the meteorite are claimed by whoever threw it; what blinds, slows or bites the animal is up to the computer that owns the animal.
import * as THREE from 'three';
import { ACT, PHASE } from './config.js';
import { P } from './match.js';
import { GEAR } from './gear-rules.js';
import { freshState } from '../animals/controller.js';

const UP = [ACT.FLY, ACT.SWING, ACT.CLIMB, ACT.BURROW], wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
let parts = null;
function models(patch) {
  if (parts) return parts; const mat = o => { const m = new THREE.MeshStandardMaterial(o); patch(m); return m; }, V = (x, y) => new THREE.Vector2(x, y);
  const rock = new THREE.IcosahedronGeometry(1, 4), p = rock.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + 0.13 * Math.sin(v.x * 5.1 + 1) * Math.sin(v.y * 4.3) + 0.09 * Math.sin(v.z * 9.7 + v.x * 6.1) + 0.05 * Math.sin(v.y * 17 + v.z * 13); v.multiplyScalar(k); p.setXYZ(i, v.x, v.y, v.z); } rock.computeVertexNormals();
  return parts = { bottle: [new THREE.LatheGeometry([V(0, 0), V(0.05, 0.004), V(0.055, 0.02), V(0.055, 0.17), V(0.045, 0.2), V(0.019, 0.235), V(0.018, 0.31), V(0.023, 0.315), V(0.021, 0.33), V(0, 0.33)], 16), mat({ color: 0x3c5a26, roughness: 0.12, metalness: 0.1 })], can: [new THREE.CylinderGeometry(0.05, 0.05, 0.19, 14), mat({ color: 0x50585c, roughness: 0.35, metalness: 0.8 })], rock: [rock, mat({ color: 0x2a221d, roughness: 0.95, emissive: 0xff4a10, emissiveIntensity: 1.6 })] };
}

export class KitShow {
  constructor(G) { this.G = G; this.flying = []; this.fires = []; this.pings = []; this.dogs = []; this.rocks = []; }
  clear() { const w = this.G.world; for (const l of [this.flying, this.rocks]) { for (const q of l) w.removeDynamic(q.mesh); l.length = 0; } for (const f of this.fires) f.snd?.stop?.(0.2); for (const d of this.dogs) this.home(d); this.fires.length = this.pings.length = this.dogs.length = 0; }
  /** Is there fire on this spot? */
  burning(x, z) { const now = performance.now(); return this.fires.some(f => f.until > now && (f.x - x) ** 2 + (f.z - z) ** 2 < f.r * f.r); }
  /** For the animal's map. */
  marks(out) { const now = performance.now(); for (const q of this.flying) out.push({ x: q.b.x, z: q.b.z, r: q.kind === 'flash' ? GEAR.flashR : GEAR.fireR, kind: 'strike' }); for (const f of this.fires) if (f.until > now && !f.tame) out.push({ x: f.x, z: f.z, r: f.r, kind: 'strike', hot: true }); for (const r of this.rocks) out.push({ x: r.b.x, z: r.b.z, r: GEAR.meteorR + 1, kind: 'strike', hot: now - r.t0 > 1500 }); }
  nest(id) { return this.G.map.nests[this.G.session.m.P.find(r => r[P.ID] === id)?.[P.NEST]]; }

  event(from, kind, x, z, seed) {
    const { world, map, audio, ui, session: s, role } = this.G, now = performance.now(), prey = role === 'prey', name = s.name(from), me = from === s.id, wet = map.inPond(x, z), y = wet ? map.pond.level : map.heightAt(x, z), n = this.nest(from);
    switch (kind) {
      case 'molotov': case 'flash': { const [g, m] = models(q => world.patchMaterial(q))[kind === 'flash' ? 'can' : 'bottle'], mesh = new THREE.Mesh(g, m), a = n ? { x: n.eye.x, y: n.eye.y + 0.2, z: n.eye.z } : { x: x * 2, y: y + 12, z: z * 2 }; mesh.castShadow = true; mesh.scale.setScalar(1.7); mesh.position.set(a.x, a.y, a.z); world.addDynamic(mesh); this.flying.push({ kind, mesh, a, b: { x, y, z }, t0: now, by: from, seed, wet }); audio.play('throw', { at: me ? null : a }); if (prey) ui.toast(kind === 'flash' ? 'Flashbang! Look away' : 'Molotov! Get out of there', 1.8); else if (!me) ui.feed({ kind: 'player', who: name, text: kind === 'flash' ? 'threw a flashbang' : 'threw a molotov' }); return true; }
      case 'sonar': audio.play('sonar', { at: n && !me ? n.eye : null }); this.pings.push({ t0: now }); if (prey) ui.toast('Sonar. For a moment they all see you', 2); else { if (!me) ui.feed({ kind: 'player', who: name, text: 'pinged the sonar' }); this.G.sniper.markT = Math.max(this.G.sniper.markT || 0, GEAR.sonarSec); } return true;
      case 'hound': { audio.play('whistle', { at: n && !me ? n.eye : null }); const l = n ? Math.hypot(n.x, n.z) : 1, d = { s: { ...freshState(), x: n ? n.x / l * (map.playR - 1) : 0, z: n ? n.z / l * (map.playR - 1) : 0 }, model: null, t0: now, bark: 0.6, by: from }; d.s.y = map.heightAt(d.s.x, d.s.z); d.s.yaw = Math.atan2(-d.s.x, -d.s.z); this.dogs.push(d); this.G.stage.take('dog').then(m => { if (!this.dogs.includes(d)) { this.G.stage.give('dog', m); return; } d.model = m; world.addDynamic(m.root); }).catch(() => {}); if (prey) ui.toast('Somebody sent a dog after you', 2); else ui.feed({ kind: 'player', who: name, me, text: 'sent the dog' }); return true; }
      case 'coffee': if (me) audio.play('slurp'); else if (!prey) ui.feed({ kind: 'player', who: name, text: 'had an espresso' }); return true;
      case 'meteor': { const [g, m] = models(q => world.patchMaterial(q)).rock, mesh = new THREE.Mesh(g, m), a = seed % 628 / 100; mesh.scale.setScalar(1.9); world.addDynamic(mesh); this.rocks.push({ mesh, a: { x: x + Math.sin(a) * 60, y: y + 130, z: z + Math.cos(a) * 60 }, b: { x, y, z }, t0: now, by: from, seed, wet }); audio.play('meteorIn', { gain: prey ? 1 : 0.8 }); if (prey) ui.toast('A meteorite. Out of the red ring!', 2.4); else ui.feed({ kind: 'wrong', who: name, me, text: 'ordered a meteorite' }); return true; }
    } return false;
  }
  claim(q, id, part, dmg) { const s = this.G.session; q.n = (q.n || 0) + 1; if (s.m.ph === PHASE.HUNT) s.send('hit', 20000 + q.seed % 9000 * 40 + q.n, Math.round(s.now()), part, 0, 0, 0, dmg, 0, 0, id); }
  mine(q) { return q.by === this.G.session.id; }

  /** Something thrown has arrived. */
  land(q) {
    const { world, map, audio, ui, role } = this.G, fx = world.fx, at = { x: q.b.x, y: q.b.y + 0.2, z: q.b.z }; if (q.wet) { fx.impact(at, { x: 0, y: 1, z: 0 }, 'water'); audio.play('hitWater', { at }); if (q.kind === 'molotov') { audio.play('steam', { at, rate: 0.6 }); if (this.mine(q)) ui.toast('The pond put it out', 1.8); return; } }
    if (q.kind === 'molotov') { audio.play('glass', { at }); fx.flames(at.x, at.z, 2.2, 0.5, 1); fx.boom?.(at, 0.35); this.fires.push({ x: q.b.x, y: q.b.y, z: q.b.z, r: 1.6, t0: performance.now(), until: performance.now() + GEAR.fireSec * 1000, by: q.by, seed: q.seed, hot: new Map(), snd: audio.play('fire', { at }) }); return; }
    audio.play('flash', { at }); fx.boom(at, 0.55); this.pings.push({ t0: performance.now(), at, flash: true }); world.scareBirds?.(at.x, at.z); if (role === 'prey') this.G.prey.flashed(at.x, at.z); void map;
  }
  /** Every frame during the hunt. */
  update(dt) {
    const { world, map, audio, stage, role } = this.G, now = performance.now(), fx = world.fx, preys = stage.preys;
    for (let i = this.flying.length - 1; i >= 0; i--) { const q = this.flying[i], k = (now - q.t0) / (GEAR.throwSec * 1000); if (k >= 1) { world.removeDynamic(q.mesh); this.flying.splice(i, 1); this.land(q); continue; } const h = 5 + Math.hypot(q.b.x - q.a.x, q.b.z - q.a.z) * 0.13; q.mesh.position.set(q.a.x + (q.b.x - q.a.x) * k, q.a.y + (q.b.y - q.a.y) * k + 4 * h * k * (1 - k), q.a.z + (q.b.z - q.a.z) * k); q.mesh.rotation.set(k * 17, 0.6, k * 6); if (q.kind === 'molotov') fx.trail(q.mesh.position, 0.16); }
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i], age = (now - f.t0) / 1000, left = (f.until - now) / 1000; if (left <= 0) { f.snd?.stop?.(0.6); this.fires.splice(i, 1); continue; } if (!f.tame) f.r = GEAR.fireR * Math.min(1, 0.4 + age * 1.1); fx.flames(f.x, f.z, f.r, dt, Math.min(1, 0.4 + age * 2, left / 1.4)); if (f.tame || !this.mine(f)) continue;
      for (const q of preys) { const s = q.state, inside = Math.hypot(s.x - f.x, s.z - f.z) < f.r + Math.min(1.2, q.model.radius * 0.3) && !UP.includes(s.act) && !(s.act === ACT.AIR && s.y > map.heightAt(s.x, s.z) + 1.6) && s.act !== ACT.DEAD, h = f.hot.get(q.id) || { t: 0, next: GEAR.fireFirst }; h.t = Math.max(0, h.t + (inside ? dt : -dt)); if (!h.t) h.next = GEAR.fireFirst; if (inside && h.t >= h.next) { h.next = h.t + GEAR.fireEvery; this.claim(f, q.id, 'fire', 1); } f.hot.set(q.id, h); } }
    for (let i = this.pings.length - 1; i >= 0; i--) { const g = this.pings[i], t = (now - g.t0) / 1000; if (g.flash) { if (t < 0.12) fx.glow(g.at, 5 - t * 20, [60, 60, 66]); else this.pings.splice(i, 1); continue; } if (t > 1.5) { this.pings.splice(i, 1); continue; } for (const q of preys) for (let k = 0; k < 3; k++) { const r = (t - k * 0.25) * 11; if (r > 0.3 && r < 9) fx.ring(q.state.x, q.state.z, r, dt * (1 - r / 10), [0.6, 3.6, 6.5], 0.22); } }
    for (let i = this.dogs.length - 1; i >= 0; i--) if (this.run(this.dogs[i], dt, now, preys)) { this.home(this.dogs[i]); this.dogs.splice(i, 1); }
    for (let i = this.rocks.length - 1; i >= 0; i--) {
      const r = this.rocks[i], k = (now - r.t0) / (GEAR.meteorDelay * 1000), p = r.mesh.position; if (k < 1) { const u = k * (0.6 + 0.4 * k); p.set(r.a.x + (r.b.x - r.a.x) * u, r.a.y + (r.b.y - r.a.y) * u, r.a.z + (r.b.z - r.a.z) * u); r.mesh.rotation.set(k * 5, k * 3, 0); fx.trail(p, 1.8); fx.ring(r.b.x, r.b.z, GEAR.meteorR, dt, [8, 0.7, 0.25], 0.28); continue; }
      world.removeDynamic(r.mesh); this.rocks.splice(i, 1); const at = { x: r.b.x, y: r.b.y + 0.4, z: r.b.z }; fx.boom(at, 4.2); for (let j = 0; j < 4; j++) { const a = j * 1.57 + r.seed, q = 3.6; fx.boom({ x: at.x + Math.sin(a) * q, y: map.heightAt(at.x + Math.sin(a) * q, at.z + Math.cos(a) * q) + 0.3, z: at.z + Math.cos(a) * q }, 1.6); } audio.play('meteorHit', { at }); world.scareBirds?.(at.x, at.z); if (!r.wet) this.fires.push({ x: r.b.x, y: r.b.y, z: r.b.z, r: 3, t0: now, until: now + 3500, tame: true, hot: new Map() }); else fx.impact(at, { x: 0, y: 1, z: 0 }, 'water');
      if (role === 'prey') { const d = Math.hypot(this.G.camera.position.x - at.x, this.G.camera.position.z - at.z); this.G.prey.shake = Math.min(1.6, this.G.prey.shake + 1.8 * Math.max(0.25, 1 - d / 60)); } else this.G.sniper.view?.kick?.(1.1, 0.7);
      if (this.mine(r)) for (const q of preys) { const d = Math.hypot(q.state.x - at.x, q.state.z - at.z) - Math.min(1.5, q.model.radius * 0.35); if (d < GEAR.meteorR) this.claim(r, q.id, 'blast', GEAR.meteorDmg); else if (d < GEAR.meteorEdge) this.claim(r, q.id, 'blast', 1); }
    }
  }
  /** A dog does what a dog does. Every screen has its own, they all run after the same animal. Returns true when it is time to go home. */
  run(d, dt, now, preys) {
    const { map, audio, role, sniper, prey } = this.G, s = d.s, t = (now - d.t0) / 1000, q = preys.filter(q => q.state.act !== ACT.DEAD).sort((a, b) => Math.hypot(a.state.x - s.x, a.state.z - s.z) - Math.hypot(b.state.x - s.x, b.state.z - s.z))[0]; if (t > GEAR.houndSec) return true; let far = 99, v = 0;
    if (q) { const dx = q.state.x - s.x, dz = q.state.z - s.z; far = Math.hypot(dx, dz); const near = 1 + q.model.radius * 0.5, want = far > near + 3 ? GEAR.houndSpeed : far > near ? Math.min(GEAR.houndSpeed, q.state.v + 3) : 0; s.yaw = wrap(s.yaw + Math.max(-6 * dt, Math.min(6 * dt, wrap(Math.atan2(dx, dz) - s.yaw)))); v = want; }
    s.v += (v - s.v) * (1 - Math.exp(-dt * 7)); const nx = s.x + Math.sin(s.yaw) * s.v * dt, nz = s.z + Math.cos(s.yaw) * s.v * dt, c = map.collide(nx, nz, 0.3, s.y + 0.6, 0.6); if (c.hit) { const k = Math.atan2(c.x - s.x, c.z - s.z); s.yaw = wrap(s.yaw + wrap(k - s.yaw) * 0.2); } s.x = c.x; s.z = c.z; const g = map.inPond(s.x, s.z) ? Math.max(map.heightAt(s.x, s.z), map.pond.level - 0.35) : map.heightAt(s.x, s.z); s.y += (g - s.y) * (1 - Math.exp(-dt * 18)); s.act = ACT.MOVE; s.at += dt; s.talk = Math.max(0, (s.talk || 0) - dt * 5);
    if (d.model) { s.ph += s.v * dt / Math.max(0.2, d.model.strideAt(s.v)); d.model.applyState(s, this.G.time); d.model.root.visible = true; this.G.stage.detail(d.model); } if ((d.bark -= dt) <= 0) { d.bark = far < 10 ? 0.34 + Math.random() * 0.3 : 0.7 + Math.random() * 0.5; s.talk = 1; audio.animal('dog', { at: { x: s.x, y: s.y + 0.6, z: s.z }, loud: 1, pitch: 0.95 + Math.random() * 0.15, kind: 'talk' }); }
    if (far < 11) { if (role === 'sniper') sniper.markT = Math.max(sniper.markT || 0, 0.35); if (role === 'prey' && prey.ctl && far < 1.6 + q.model.radius * 0.5) prey.bitten(); } return false;
  }
  home(d) { if (!d.model) return; const { world, stage } = this.G; world.fx.puff({ x: d.s.x, y: d.s.y + 0.4, z: d.s.z }, { size: 0.9 }); world.removeDynamic(d.model.root); stage.give('dog', d.model); d.model = null; }
}
