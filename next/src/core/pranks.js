// The sillier augments, as everybody sees and hears them: bananas, pianos, mirror balls, bees; and what is wrong with the animal for the whole hunt (curses.js): the bell,
// the balloon, the big head, the ice. What they do to the animal is up to the computer that owns it (preyplay.js, hostsim.js), as with all other gear.
import * as THREE from 'three';
import { ACT, PHASE } from './config.js';
import { P, ST } from './match.js';
import { GEAR } from './gear-rules.js';
import { cursesOf, BALLOON, BIG_HEAD } from './curses.js';
import { AUGMENT_BY_ID } from './augments.js';
import { toy } from '../toys/toys.js';
import { dressAnimal, undress, kingOf } from './outfit.js';

const PARTY = [[3.4, 0.35, 0.5], [0.4, 1.7, 3.6], [3, 2.5, 0.3], [0.45, 3, 0.7], [2.5, 0.45, 3.4], [3.2, 1.3, 0.25]], FAR = Object.freeze({ x: 0, y: -99, z: 0 });
export class Pranks {
  constructor(G) { this.G = G; this.spots = null; this.air = []; this.peels = []; this.pianos = []; this.disco = 0; this.curses = new Set(); this.kit = new Map(); this.told = ''; this.frost = 0; }
  get patch() { return this.p ||= m => this.G.world.patchMaterial(m); }
  clear() { const w = this.G.world; for (const l of [this.air, this.peels, this.pianos]) { for (const q of l) w.removeDynamic(q.mesh); l.length = 0; } for (const k of this.kit.values()) this.strip(k); this.kit.clear(); this.disco = 0; if (this.spots) this.spots.visible = false; this.tune?.stop(0.3); this.tune = null; this.curses = new Set(); this.told = ''; }
  strip(k) { undress(k); k.bell?.(); k.bell = null; for (const o of [k.balloon, k.string, k.ball]) if (o) this.G.world.removeDynamic(o); k.balloon = k.string = k.ball = null; k.model?.bigHead(1); }
  nest(id) { return this.G.map.nests[this.G.session.m.P.find(r => r[P.ID] === id)?.[P.NEST]]; }
  mine(q) { return q.by === this.G.session.id; }
  /** For the animal's map. */
  marks(out) { for (const q of this.peels) out.push({ x: q.x, z: q.z, kind: 'trap' }); for (const q of this.air) out.push({ x: q.b.x, z: q.b.z, kind: 'trap' }); for (const q of this.pianos) if (!q.down) out.push({ x: q.x, z: q.z, r: GEAR.pianoR + 0.5, kind: 'strike', hot: true }); }

  event(from, kind, x, z, seed, who) {
    const { world, map, audio, ui, session: s, role } = this.G, now = performance.now(), prey = role === 'prey', name = s.name(from), me = from === s.id, y = map.heightAt(x, z), n = this.nest(from);
    switch (kind) {
      case 'banana': { const mesh = toy('peel', this.patch), a = n ? { x: n.eye.x, y: n.eye.y + 0.2, z: n.eye.z } : { x: x * 1.6, y: y + 9, z: z * 1.6 }; mesh.position.set(a.x, a.y, a.z); world.addDynamic(mesh); this.air.push({ id: seed, by: from, mesh, a, b: { x, y, z }, t0: now }); audio.play('throw', { at: me ? null : a }); if (prey) ui.toast(`${name} threw a banana`, 1.6); return true; }
      case 'slipped': { const i = this.peels.findIndex(q => q.id === seed), q = this.peels[i]; if (q) { world.removeDynamic(q.mesh); this.peels.splice(i, 1); } audio.play('slip', { at: { x, y: y + 0.4, z } }); world.fx.confetti?.({ x, y: y + 0.3, z }, 10, [[0.95, 0.72, 0.08]]); ui.feed({ kind: 'hit', who: s.name(q?.by), me: q?.by === s.id, text: 'made it slip on a banana' }); return true; }
      case 'piano': { const mesh = toy('piano', this.patch); mesh.rotation.y = seed % 628 / 100; mesh.position.set(x, y + 60, z); world.addDynamic(mesh); this.pianos.push({ mesh, x, y, z, by: from, seed, t0: now, spin: (seed % 7 - 3) * 0.12 }); audio.play('fallIn', { at: { x, y: y + 6, z } }); if (prey) ui.toast('Look up', 1.3); else ui.feed({ kind: 'wrong', who: name, me, text: 'dropped a piano' }); return true; }
      case 'disco': this.disco = now + GEAR.discoSec * 1000; this.tune?.stop(0.2); this.tune = null; if (prey) ui.toast('Disco! Everybody is watching you', 2.2); else { ui.feed({ kind: 'player', who: name, me, text: 'turned on the disco' }); this.G.sniper.mark(GEAR.discoSec); } return true;
      case 'bees': if (who === s.id && role === 'sniper') this.G.sniper.stung(name); else if (!prey) ui.feed({ kind: 'wrong', who: name, me, text: `sent bees to ${s.name(who)}` }); { const b = audio.play('bees', { at: who === s.id ? null : this.nest(who)?.eye || FAR, gain: who === s.id ? 1 : 0.5 }); setTimeout(() => b.stop?.(0.8), GEAR.beesSec * 1000 - 500); } return true;
    } return false;
  }
  /** Somebody shot the balloon. */
  pop(from, id, clock) { const { world, audio, ui, session: s, stage } = this.G, k = this.kit.get(id); if (!k || k.gone > performance.now()) return; k.from = performance.now() - Math.max(0, Math.min(1500, s.now() - (clock || s.now()))); k.gone = k.from + BALLOON.again; const at = k.at ? { ...k.at } : stage.slot(id)?.state; if (!at) return; world.fx.confetti({ x: at.x, y: at.y, z: at.z }, 26, [[0.85, 0.05, 0.08], [0.75, 0.04, 0.06]]); audio.play('pop', { at }); ui.feed({ kind: 'hit', who: s.name(from), me: from === s.id, text: 'popped the balloon' }); if (this.G.role === 'prey') ui.toast('Pop', 1); }

  /** Everything that follows an animal around. Called with every pose, also in replays. */
  follow(slot, st) {
    const k = this.kit.get(slot.owner); if (!k || !slot.model) return; const M = slot.model, map = this.G.map, now = st.t || performance.now() /* a replay shows the balloon that was there then */, t = now / 1000 % 1000, sink = st.sink || 0, under = st.act === ACT.BURROW, top = Math.max(map.heightAt(st.x, st.z), st.y - sink + (st.act === ACT.SWING ? 0.1 : M.height * (st.act === ACT.DEAD ? 0.5 : 1)));
    if (k.balloon) { const on = now < (k.from || 0) || now >= k.gone, a = Math.min(1.05, st.v * 0.075), sx = Math.sin(t * 1.7) * 0.16, sz = Math.cos(t * 1.3 + 1) * 0.16, u = BALLOON.up, x = st.x - Math.sin(st.yaw) * Math.sin(a) * u + sx, z = st.z - Math.cos(st.yaw) * Math.sin(a) * u + sz, y = top + Math.cos(a) * u + Math.sin(t * 2.1) * 0.05; k.balloon.visible = k.string.visible = on; if (on) { k.balloon.position.set(x, y, z); k.balloon.rotation.set(-Math.cos(st.yaw) * a * 0.6 + sz * 0.4, 0, Math.sin(st.yaw) * a * 0.6 - sx * 0.4); (k.at ||= {}).x = x; k.at.y = y + BALLOON.r * 1.2; k.at.z = z; const p = k.string.geometry.attributes.position, n = p.count - 1, y0 = under ? top : top - M.height * 0.12; for (let i = 0; i <= n; i++) { const q = i / n, sag = Math.sin(q * Math.PI) * 0.12; p.setXYZ(i, st.x + (x - st.x) * q ** 1.4, y0 + (y - y0) * q - sag, st.z + (z - st.z) * q ** 1.4); } p.needsUpdate = true; } else k.at = null; }
    if (k.ball) { const h = top + 1.5 + Math.min(1.2, M.height * 0.2), on = this.disco > now; k.ball.visible = on; if (on) { const age = GEAR.discoSec - (this.disco - now) / 1000, down = Math.max(0, 1 - age / 0.5) ** 2 * 7; k.ball.position.set(st.x, h + down, st.z); k.ball.rotation.y = t * 2.2; } }
  }
  /** What a bullet can hit besides animals. */
  targets(out) { for (const [id, k] of this.kit) { if (!k.balloon?.visible || !k.at) continue; const c = { x: k.at.x, y: k.at.y, z: k.at.z, r: BALLOON.r }; out.push({ id: 'balloon:' + id, kind: 'balloon', bounds: c, hitTest: (ax, ay, az, bx, by, bz) => ball(c, ax, ay, az, bx, by, bz), closest: () => null }); } return out; }
  /** Dancing: the whole body wiggles, and it cannot be helped. Changes the state before it is drawn. */
  dance(st) { if (!(st.t < this.disco && st.t > this.disco - GEAR.discoSec * 1000) || st.act === ACT.DEAD || st.act === ACT.BURROW) return; const t = st.t / 1000, b = Math.sin(t * 13.1); st.roll += b * 0.2; st.y += Math.abs(Math.sin(t * 13.1)) * 0.1; st.yaw += Math.sin(t * 6.55) * 0.28; st.hp = (st.hp || 0) + Math.abs(b) * 0.35; }

  /** Patches of light that the mirror ball throws around: flat on the ground, one drawing for all of them. */
  lights(list) {
    const n = 26, { world, map } = this.G; if (!this.spots) { const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2); g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); this.spots = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: 'attribute vec3 aC; varying vec2 q; varying vec3 c; void main() { q = position.xz; c = aC; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 q; varying vec3 c; void main() { vec2 a = abs(q); float r = pow(pow(a.x, 4.) + pow(a.y, 4.), .25); gl_FragColor = vec4(c * smoothstep(1., .55, r), 0.); }' }), n); this.spots.frustumCulled = false; this.spots.userData.noShadow = true; this.spots.renderOrder = 40; world.scene.add(this.spots); }
    const S = this.spots, c = S.geometry.attributes.aC, o = this.o3 ||= new THREE.Object3D(), t = this.G.time, up = this.up3 ||= new THREE.Vector3(), Y = this.y3 ||= new THREE.Vector3(0, 1, 0); let i = 0; for (const st of list) for (let k = 0; k < 13 && i < n; k++, i++) { const a = t * 0.9 + k * 2.39996, r = 0.9 + 4.4 * Math.sqrt((k + 0.5) / 13) + 0.5 * Math.sin(t * 1.1 + k), x = st.x + Math.cos(a) * r, z = st.z + Math.sin(a) * r, h = map.heightAt(x, z), q = PARTY[(k + Math.floor(t * 2.03)) % PARTY.length]; up.set(map.heightAt(x - 0.4, z) - map.heightAt(x + 0.4, z), 0.8, map.heightAt(x, z - 0.4) - map.heightAt(x, z + 0.4)).normalize(); o.position.set(x, h + 0.05, z); o.quaternion.setFromUnitVectors(Y, up); o.scale.setScalar(0.26 + 0.05 * r); o.updateMatrix(); S.setMatrixAt(i, o.matrix); c.setXYZ(i, q[0], q[1], q[2]); }
    S.count = i; S.visible = i > 0; S.instanceMatrix.needsUpdate = c.needsUpdate = true;
  }

  /** Every frame, whatever the phase. */
  update(dt) {
    const { world, map, audio, stage, session: s, ui, role } = this.G, m = s?.m, now = performance.now(), fx = world.fx; if (!m) return; const C = this.curses = m.ph === PHASE.HIDE || m.ph === PHASE.HUNT || m.ph === PHASE.SHOWDOWN || m.ph === PHASE.RESULT ? cursesOf(m) : new Set(), hunt = m.ph === PHASE.HUNT;
    const F = world.uniforms.uFrost, ice = C.has('iceage') ? 1 : 0; if (F) { this.frost += (ice - this.frost) * (1 - Math.exp(-dt * 1.6)); F.value = this.frost < 0.004 ? 0 : this.frost; }
    if (role === 'prey' && m.ph === PHASE.HIDE && C.size) { const key = m.id + ':' + m.r + [...C].join(); if (key !== this.told) { this.told = key; ui.toast(`They did this to you: ${[...C].map(id => AUGMENT_BY_ID[id].name.toLowerCase()).join(', ')}`, 4); } }
    if (hunt && m.Y.includes(kingOf(m)) && this.kinged !== m.id + ':' + m.r) { this.kinged = m.id + ':' + m.r; const me = kingOf(m) === s.id; if (me || role === 'sniper') ui.toast(me ? 'You wear the crown. They get 100 extra for it' : `${s.name(kingOf(m))} wears the crown: 100 extra for bringing it down`, 3.2); }
    const dancing = []; for (const q of stage.slots.values()) {
      let k = this.kit.get(q.owner); if (!q.model) continue; if (!k || k.model !== q.model) { if (k) this.strip(k); this.kit.set(q.owner, k = { model: q.model, jingle: 0, arc: 0.4, gone: 0 }); } const head = C.has('bighead') ? BIG_HEAD : 1; q.model.bigHead(head); for (const h of q.herd) { h.model?.bigHead(head); }
      dressAnimal(k, m, q.owner, [q.model, ...q.herd.map(h => h.model)], this.patch, dt, q.state?.v);
      if (C.has('catbell') !== !!k.bell) { if (k.bell) { k.bell(); k.bell = null; } else k.bell = q.model.wear(toy('bell', this.patch), 'neck', Math.max(0.09, Math.min(0.5, q.model.height * 0.14))); }
      if (C.has('balloon') !== !!k.balloon) { if (k.balloon) { world.removeDynamic(k.balloon); world.removeDynamic(k.string); k.balloon = k.string = null; } else { k.balloon = toy('balloon', this.patch); k.balloon.scale.setScalar(BALLOON.r * 2); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(11 * 3), 3)); k.string = new THREE.Line(g, this.cord ||= new THREE.LineBasicMaterial({ color: 0xe9e4d6, fog: false })); k.string.frustumCulled = false; k.string.userData.noShadow = true; world.addDynamic(k.balloon); world.addDynamic(k.string); } }
      const on = this.disco > now; if (on !== !!k.ball) { if (k.ball) { world.removeDynamic(k.ball); k.ball = null; } else { k.ball = toy('mirrorball', this.patch); k.ball.scale.setScalar(0.85); world.addDynamic(k.ball); } }
      const st = q.state; if (!st || st.act === ACT.DEAD || !hunt) continue;
      if (k.bell && st.v > q.model.species.speed[0] + 0.5 && st.act !== ACT.BURROW && (k.jingle -= dt * (0.8 + st.v * 0.14)) <= 0) { k.jingle = 0.42; audio.play('jingle', { at: { x: st.x, y: st.y + 0.5, z: st.z }, gain: Math.min(1, 0.45 + st.v * 0.07) }); if (role === 'sniper' && this.G.sniper.mods?.bell && (k.arc -= 0.42) <= 0) { k.arc = 1.1; this.G.sniper.heard(st.x, st.z, 0.7); } }
      if (on) { dancing.push(st); this.tune ||= audio.play('disco', { at: st }); this.tune.move?.({ x: st.x, y: st.y + 1.5, z: st.z }); }
    }
    if (dancing.length || this.spots?.visible) this.lights(dancing);
    for (const [id, k] of this.kit) if (!stage.slots.has(id)) { this.strip(k); this.kit.delete(id); } if (this.tune && this.disco <= now) { this.tune.stop(0.4); this.tune = null; }
    for (let i = this.air.length - 1; i >= 0; i--) { const q = this.air[i], k = (now - q.t0) / (GEAR.throwSec * 1000); if (k >= 1) { this.air.splice(i, 1); q.mesh.position.set(q.b.x, q.b.y, q.b.z); q.mesh.rotation.set(0, q.id % 628 / 100, 0); this.peels.push({ id: q.id, by: q.by, x: q.b.x, y: q.b.y, z: q.b.z, mesh: q.mesh, t0: now }); audio.play('splat', { at: q.b, gain: 0.5, rate: 1.5 }); continue; } const h = 5 + Math.hypot(q.b.x - q.a.x, q.b.z - q.a.z) * 0.13; q.mesh.position.set(q.a.x + (q.b.x - q.a.x) * k, q.a.y + (q.b.y - q.a.y) * k + 4 * h * k * (1 - k), q.a.z + (q.b.z - q.a.z) * k); q.mesh.rotation.set(k * 14, k * 5, 0); }
    for (let i = this.pianos.length - 1; i >= 0; i--) {
      const q = this.pianos[i], t = (now - q.t0) / 1000, D = GEAR.pianoDelay; if (t < D) { const u = t / D; q.mesh.position.y = q.y + 60 * (1 - u * u) + 0.02; q.mesh.rotation.z = q.spin * (1 - u); q.mesh.rotation.x = q.spin * 0.7 * (1 - u); fx.ring(q.x, q.z, GEAR.pianoR, dt, [8, 0.7, 0.25], 0.2); continue; }
      if (!q.down) { q.down = true; const wet = map.inPond(q.x, q.z), at = { x: q.x, y: q.y + 0.3, z: q.z }; q.mesh.position.y = q.y - 0.16; q.mesh.rotation.set(0.05 * Math.sign(q.spin || 1), q.mesh.rotation.y, 0.09); audio.play('pianoHit', { at }); audio.play('landHeavy', { at }); for (let j = 0; j < 6; j++) { const a = j * 1.05; fx.puff({ x: at.x + Math.sin(a) * 1.3, y: at.y, z: at.z + Math.cos(a) * 1.3 }, { size: 1.7, color: [0.32, 0.27, 0.2], seconds: 1.7 }); } for (let j = 0; j < 7; j++) { const a = j * 0.9 + q.seed, b = { x: at.x + Math.sin(a) * 1.1, y: at.y + 0.3, z: at.z + Math.cos(a) * 1.1 }; fx.impact(b, { x: Math.sin(a) * 0.5, y: 0.8, z: Math.cos(a) * 0.5 }, wet ? 'water' : 'log'); } fx.confetti(at, 16, [[0.9, 0.88, 0.8], [0.02, 0.02, 0.02]]); world.scareBirds?.(at.x, at.z); if (role === 'prey') { const c = this.G.camera.position; this.G.prey.shake = Math.min(1.3, this.G.prey.shake + 1.3 * Math.max(0.1, 1 - Math.hypot(c.x - at.x, c.z - at.z) / 26)); } if (this.mine(q)) for (const p of stage.preys) if (Math.hypot(p.state.x - at.x, p.state.z - at.z) < GEAR.pianoR + Math.min(1.2, p.model.radius * 0.3) && p.state.y < q.y + 3) s.send('hit', 60000 + q.seed % 9000 * 4 + stage.preys.indexOf(p), Math.round(s.now()), 'blast', 0, 0, 0, GEAR.pianoDmg, 0, 0, p.id); }
      const left = D + GEAR.pianoStay - t; if (left < 0.6) q.mesh.position.y = q.y - 0.16 - (0.6 - left) * 2.2; if (left <= 0) { world.removeDynamic(q.mesh); this.pianos.splice(i, 1); }
    }
  }
}
/** First point of a segment on a ball, as hitTest() wants it. */
function ball(c, ax, ay, az, bx, by, bz) { const dx = bx - ax, dy = by - ay, dz = bz - az, fx = ax - c.x, fy = ay - c.y, fz = az - c.z, a = dx * dx + dy * dy + dz * dz || 1e-9, b = fx * dx + fy * dy + fz * dz, d = b * b - a * (fx * fx + fy * fy + fz * fz - c.r * c.r); if (d < 0) return null; const u = (-b - Math.sqrt(d)) / a; if (u < 0 || u > 1) return null; const x = ax + dx * u, y = ay + dy * u, z = az + dz * u; return { u, x, y, z, nx: (x - c.x) / c.r, ny: (y - c.y) / c.r, nz: (z - c.z) / c.r, part: 'body' }; }
/** Who the bees are for: the best of the others who are in a nest right now. */
export const beesFor = (m, me) => m.P.filter(r => r[P.ID] !== me && r[P.ST] === ST.HUNT && r[P.NEST] >= 0).sort((a, b) => b[P.PTS] - a[P.PTS])[0]?.[P.ID] ?? null;
