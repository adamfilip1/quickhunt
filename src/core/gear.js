// Things snipers throw into the hollow: bear traps, flares, an air strike, the duck call and the headlights. Everybody sees and hears them; what they do to
// the animal is decided by whoever owns the animal (a player in preyplay.js, the host for a bot), hits of the air strike are claimed by the one who called it.
import * as THREE from 'three';
import { P } from './match.js';
import { GEAR, shells } from './gear-rules.js';
import { KitShow } from './kitshow.js';

export { GEAR, shells };

/** Seconds a thrown rock needs to reach a nest. */
export const ROCK_TIME = 0.75;
let trapGeo = null, trapMat = null;
/** Two toothed jaws on a plate. open(1) lies flat, open(0) has snapped shut. */
function buildTrap(patch) {
  if (!trapGeo) { const parts = []; for (const s of [0, 1]) { const g = []; const ring = new THREE.TorusGeometry(0.42, 0.028, 6, 22, Math.PI); g.push(ring); for (let i = 1; i < 9; i++) { const a = i / 9 * Math.PI, c = new THREE.ConeGeometry(0.032, 0.15, 5); c.translate(0, 0.075, 0); c.rotateX(Math.PI / 2 * (s ? 1 : 1)); c.translate(Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0); g.push(c); } parts.push(g); } trapGeo = { jaws: parts, plate: new THREE.CylinderGeometry(0.16, 0.18, 0.045, 14), bar: new THREE.BoxGeometry(1.0, 0.03, 0.09) }; trapMat = new THREE.MeshStandardMaterial({ color: 0x5b5f5e, metalness: 0.75, roughness: 0.42 }); patch?.(trapMat); }
  const root = new THREE.Group(), jaws = trapGeo.jaws.map((g, s) => { const j = new THREE.Group(); for (const x of g) { const m = new THREE.Mesh(x, trapMat); m.castShadow = true; j.add(m); } j.rotation.y = s ? Math.PI : 0; const hinge = new THREE.Group(); hinge.add(j); root.add(hinge); return hinge; }); for (const [g, y] of [[trapGeo.plate, 0.05], [trapGeo.bar, 0.02]]) { const m = new THREE.Mesh(g, trapMat); m.position.y = y; m.castShadow = true; root.add(m); }
  const open = v => { jaws.forEach((h, s) => { h.rotation.x = (s ? 1 : -1) * v * 1.45; h.position.y = 0.05; }); }; open(1); return { root, open };
}

export class Gear {
  constructor(G) { this.G = G; this.kit = new KitShow(G); this.traps = []; this.flares = []; this.strikes = []; this.rocks = []; }
  /** The gorilla's post: a stone on its way to a nest. */
  rock(x, z, id) { const { map, world, session: s, audio } = this.G, n = map.nests[s.m.P.find(r => r[P.ID] === id)?.[P.NEST]]; if (!n) return; const m = new THREE.Mesh(this.rockGeo ||= new THREE.DodecahedronGeometry(0.26, 0), this.rockMat ||= (() => { const q = new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 0.95, flatShading: true }); world.patchMaterial(q); return q; })()); m.castShadow = true; world.addDynamic(m); const a = { x, y: map.heightAt(x, z) + 1.4, z }; m.position.set(a.x, a.y, a.z); this.rocks.push({ m, a, b: n.eye, t0: performance.now(), dur: ROCK_TIME * 1000 }); audio.whizz?.(a); }
  clear() { this.kit.clear(); for (const r of this.rocks) this.G.world.removeDynamic(r.m); this.rocks.length = 0; for (const t of this.traps) this.G.world.removeDynamic(t.mesh.root); this.traps.length = this.flares.length = this.strikes.length = 0; }
  /** Is this spot lit by a flare? Then every rifle sees whoever stands there. */
  lit(x, z) { const now = performance.now(); return this.flares.some(f => f.until > now && (f.x - x) ** 2 + (f.z - z) ** 2 < GEAR.flareR ** 2); }
  /** For the animal's map. */
  marks() { const now = performance.now(), out = []; for (const t of this.traps) if (!t.shut) out.push({ x: t.x, z: t.z, kind: 'trap' }); for (const f of this.flares) out.push({ x: f.x, z: f.z, r: GEAR.flareR, kind: 'flare' }); for (const s of this.strikes) out.push({ x: s.x, z: s.z, r: GEAR.strikeR + 1.5, kind: 'strike', hot: (now - s.t0) / 1000 > GEAR.strikeDelay }); this.kit.marks(out); return out; }

  event(from, kind, x, z, seed) {
    if (this.kit.event(from, kind, x, z, seed)) return;
    const { world, map, audio, ui, session: s, role } = this.G, y = map.heightAt(x, z), now = performance.now(), name = s.name(from), prey = role === 'prey';
    switch (kind) {
      case 'trap': { const mesh = buildTrap(m => world.patchMaterial(m)); mesh.root.position.set(x, y + 0.01, z); mesh.root.rotation.y = seed % 628 / 100; world.addDynamic(mesh.root); this.traps.push({ id: seed, by: from, x, z, y, mesh, t0: now }); audio.play('hammer', { at: { x, y, z }, gain: 1.4 }); if (prey) ui.toast(`${name} threw a trap`, 1.8); break; }
      case 'sprung': { const t = this.traps.find(t => t.id === seed); if (t) { t.shut = now; audio.play('doorSlam', { at: { x, y, z }, rate: 1.9 }); audio.play('hitMetal', { at: { x, y, z } }); } ui.feed({ kind: 'hit', who: s.name(t?.by), me: t?.by === s.id, text: 'caught it in a trap' }); break; }
      case 'flare': this.flares.push({ x, y, z, t0: now, until: now + GEAR.flareSec * 1000 }); audio.play('rifleFar', { at: { x, y: y + 4, z }, rate: 1.7, gain: 0.5 }); audio.play('steam', { at: { x, y, z }, rate: 0.7 }); if (prey) ui.toast('A flare! Get out of the light', 2); break;
      case 'strike': this.strikes.push({ x, y, z, by: from, seed, t0: now, list: shells(x, z, seed), n: 0 }); audio.play('bell', { rate: 1.5, gain: 0.7 }); if (prey) ui.toast('Air strike! Run from the red smoke', 2.6); else ui.feed({ kind: 'wrong', who: name, me: from === s.id, text: 'called in an air strike' }); break;
      case 'call': { const n = map.nests[s.m.P.find(r => r[P.ID] === from)?.[P.NEST]]; audio.animal('chicken', { at: n ? n.eye : null, loud: 1, pitch: 0.62, kind: 'ability' }); ui.feed({ kind: 'player', text: `${name} blew the duck call` }); break; }
      case 'freeze': audio.play('steam', { gain: 0.5, rate: 0.5 }); audio.play('dispute', { gain: 0.35, rate: 1.4 }); if (prey) ui.toast('Headlights. You cannot look away', 1.9); else ui.feed({ kind: 'player', text: `${name} switched on the headlights` }); break;
    }
  }
  /** Every frame during the hunt. */
  update(dt) {
    const { world, map, audio, session: s, stage } = this.G, now = performance.now(), fx = world.fx; this.kit.update(dt);
    for (let i = this.traps.length - 1; i >= 0; i--) { const t = this.traps[i]; if (!t.shut) continue; const k = (now - t.shut) / 1000; t.mesh.open(Math.max(0, 1 - k / 0.07)); if (k > GEAR.trapHold + 0.4) { world.removeDynamic(t.mesh.root); this.traps.splice(i, 1); } }
    for (let i = this.rocks.length - 1; i >= 0; i--) { const r = this.rocks[i], k = (now - r.t0) / r.dur; if (k >= 1) { fx.impact({ x: r.b.x, y: r.b.y, z: r.b.z }, { x: 0, y: 1, z: 0 }, 'rock'); audio.play('hitWood', { at: r.b }); world.removeDynamic(r.m); this.rocks.splice(i, 1); continue; } r.m.position.set(r.a.x + (r.b.x - r.a.x) * k, r.a.y + (r.b.y - r.a.y) * k + 4 * 7 * k * (1 - k), r.a.z + (r.b.z - r.a.z) * k); r.m.rotation.set(k * 9, k * 13, 0); }
    for (let i = this.flares.length - 1; i >= 0; i--) { const f = this.flares[i]; if (now > f.until) { this.flares.splice(i, 1); continue; } fx.glow?.({ x: f.x, y: f.y + 0.5, z: f.z }, 0.5 + 0.2 * Math.random(), [7, 1.1, 0.5]); if ((f.p = (f.p || 0) - dt) <= 0) { f.p = 0.09; fx.puff({ x: f.x, y: f.y + 0.8, z: f.z }, { size: 1.5, color: [0.85, 0.22, 0.14], seconds: 1.8 }); } }
    for (let i = this.strikes.length - 1; i >= 0; i--) { const k = this.strikes[i], t = (now - k.t0) / 1000; if (t < GEAR.strikeDelay && (k.p = (k.p || 0) - dt) <= 0) { k.p = 0.08; fx.puff({ x: k.x, y: k.y + 0.6, z: k.z }, { size: 2.2, color: [0.9, 0.12, 0.08], seconds: 2.2 }); }
      while (k.n < k.list.length && t >= k.list[k.n].at) { const b = k.list[k.n++], y = map.heightAt(b.x, b.z), at = { x: b.x, y: y + 0.3, z: b.z }; fx.boom?.(at, 1.5); audio.play('explosion', { at, gain: 1 }); const c = this.G.camera.position, d = Math.hypot(c.x - b.x, c.y - y, c.z - b.z); if (this.G.role === 'prey') this.G.prey.shake = Math.min(1.1, this.G.prey.shake + 1.4 * Math.max(0, 1 - d / 26)); if (k.by === s.id) stage.preys.forEach((p, j) => { const q = p.state; if (Math.hypot(q.x - b.x, q.y + 0.4 - y, q.z - b.z) < GEAR.blast + p.model.radius * 0.4) s.send('hit', 9000 + k.seed % 900 * 100 + k.n * 6 + j, Math.round(s.now()), 'blast', 0, 0, 0, GEAR.blastDmg, 0, 0, p.id); }); }
      if (k.n >= k.list.length) this.strikes.splice(i, 1); }
  }
}
