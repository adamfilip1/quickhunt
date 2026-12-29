// The place in the forest where things from the armory are looked at: a stump with a lamp over it. A hat stands on somebody's head (mine, or some animal's), rifles and bullets turn in the light.
import * as THREE from 'three';
import { makeLamp } from '../core/show.js';
import { hat, whirl } from '../toys/wear.js';
import { hatSize } from '../core/outfit.js';
import { ammo } from '../sniper/ammo.js';
import { buildRifle } from '../sniper/rifle.js';
import { createArms } from '../sniper/arms.js';
import { ITEM, tryOn } from './items.js';
import { surfaceMaterial, stockMaterial, lensMaterial, decalMaterial, makeEnv, sharedUniforms, sniperTextures, rifleAO } from '../sniper/materials.js';
import { skinNo } from './skins.js';
import { SPECIES_BY_ID } from '../animals/species.js';

const S45 = Math.SQRT1_2, AT = { x: 3, z: 6 }, STUMP = 0.52, FACE = Math.PI * 0.25;
const LIST = 0.66;   // how much of the window the list on the left takes, in heights of the window
const MODELS = ['deer', 'crocodile', 'ostrich', 'penguin', 'pig', 'bear', 'giraffe', 'frog', 'lion', 'horse', 'gorilla', 'fox', 'cow', 'walrus', 'turtle', 'elephant', 'goat', 'capybara'];

export class Booth {
  constructor(G) { this.G = G; this.on = false; this.v = new THREE.Vector3(); this.job = 0; this.turn = 0; this.time = 0; }
  get patch() { return this.p ||= m => this.G.world.patchMaterial(m); }
  open() {
    if (this.on) return; this.on = true; this.time = 0; const { world, map } = this.G, y = map.heightAt(AT.x, AT.z); this.y = y; this.stand = world.stand?.([{ x: AT.x, y, z: AT.z, r: 0.5, h: STUMP, yaw: 0.7 }]); if (this.stand) world.addDynamic(this.stand); this.lamp = makeLamp({ x: AT.x, y: y + STUMP, z: AT.z }, map, null); world.addDynamic(this.lamp.o); this.dark = 0;
  }
  close() { if (!this.on) return; this.on = false; this.job++; const { world } = this.G; this.bare(); if (this.stand) { world.removeDynamic(this.stand); this.stand.dispose(); this.stand = null; } world.removeDynamic(this.lamp.o); this.lamp = null; if (this.man) { world.removeDynamic(this.man.root); this.man.dispose(); this.man = null; } if (this.rifle) this.G.world.removeDynamic(this.rifle.holder); this.key = ''; this.G.world.setBenders?.([]); }
  /** Take away whatever is on the stump. */
  bare() { const { world, stage } = this.G; if (this.prop) { world.removeDynamic(this.prop); this.prop = null; } if (this.beast) { this.beast.off?.(); world.removeDynamic(this.beast.model.root); stage.give(this.beast.id, this.beast.model); this.beast = null; } if (this.man) this.man.root.visible = false; if (this.rifle) this.rifle.holder.visible = false; }
  /** kind, id: a thing; wear: what I have on (guns, parts and paint are shown with everything else that is on the gun); animal: which animal models the hat, or null for me; look: my hunter. */
  async show({ kind, id, wear, animal = null, look = 0 }) {
    const arm = ['gun', 'part', 'skin'].includes(kind), full = arm && tryOn(wear, kind, id), key = [kind, arm ? full.join('|') : id, kind === 'hat' ? animal : '', look].join(); if (!this.on || key === this.key) return; this.key = key; const job = ++this.job, { world, gulag, stage, ui } = this.G, y = this.y + STUMP;
    if (arm) { const R = await this.gun(); if (job !== this.job) return; this.bare(); R.U.uSkin.value = skinNo(full[1]); R.arms.set(full); this.slot = kind === 'part' ? ITEM['part:' + id]?.slot : ''; if (!R.holder.parent) world.addDynamic(R.holder); R.holder.visible = true; this.what = 'rifle'; }
    else if (kind === 'shot') { const a = ammo(id, this.patch); this.bare(); if (!a) return; const g = new THREE.Group(); a.mesh.scale.setScalar(0.95 / a.span); g.add(a.mesh); g.userData.noShadow = true; world.addDynamic(g); this.prop = g; this.what = 'prop'; }
    else if (kind === 'hat' && animal) { const m = await stage.take(animal).catch(() => null); if (!m) return; if (job !== this.job) { stage.give(animal, m); return; } this.bare(); const q = hat(id, this.patch); m.setFade?.(1); world.addDynamic(m.root); this.beast = { id: animal, model: m, cap: q.mesh, off: m.wear(q.mesh, 'head', hatSize(m, id), Math.min(0.1, q.how.low)), sp: SPECIES_BY_ID[animal] }; this.what = 'beast'; }
    else if (kind === 'hat') {
      if (!gulag.g) { gulag.load(); while (!gulag.g && job === this.job) await new Promise(r => setTimeout(r, 80)); if (job !== this.job) return; } if (!this.man || this.man.look !== look) { if (this.man) { world.removeDynamic(this.man.root); this.man.dispose(); } this.man = gulag.g.createHunter(look, { patchMaterial: this.patch }); this.man.root.visible = false; world.addDynamic(this.man.root); this.man.play('idle'); } await this.man.ready; if (job !== this.job) return; this.bare(); const q = hat(id, this.patch); this.man.wear(q.mesh, q.how); this.man.cap = q.mesh; this.man.root.position.set(AT.x, y, AT.z); this.man.root.visible = true; this.what = 'man';
    }
    if (this.time > 0.3 && !arm) { const f = world.fx; for (let i = 0; i < 3; i++) f.puff({ x: AT.x, y: y + 0.2 + i * 0.35, z: AT.z }, { size: 0.5, color: [0.62, 0.6, 0.56], seconds: 0.8 }); } this.pop = 1; void ui;
  }
  /** Another animal than the one that has just been here. */
  another() { let id; do id = MODELS[Math.random() * MODELS.length | 0]; while (id === this.beast?.id); return id; }
  async gun() {
    if (this.rifle) return this.rifle; return this.making ||= (async () => { const tex = sniperTextures(); await tex.ready; const U = sharedUniforms(), { renderer, world } = this.G; if (world.sunDir) U.uSunL.value.copy(world.sunDir); U.uSunAmt.value = 1.2; U.uGlow.value = 2.1; /* the lights are low in here */ const env = makeEnv(renderer, { sunDir: world.sunDir || undefined }).texture, o = { tex, U, env, envI: 1.5 }, mats = { surface: surfaceMaterial(o), stock: stockMaterial(o), ocular: lensMaterial({ ...o, eyepiece: true }), objective: lensMaterial(o), decal: decalMaterial({ env }) }, R = buildRifle(mats, await rifleAO()), holder = new THREE.Group(); R.root.position.z = -0.21; R.root.position.y = 0.0; holder.add(R.root); holder.traverse(m => { m.frustumCulled = false; m.userData.noShadow = true; }); holder.name = 'rifle on show'; const arms = createArms({ R, mats, patch: this.patch }); this.rifle = { R, U, holder, arms }; return this.rifle; })();
  }
  update(dt) {
    if (!this.on) return false; const { map } = this.G, tall = innerWidth < innerHeight, y = this.y + STUMP; this.time += dt; this.turn += dt * 0.55; this.dark += (1 - this.dark) * (1 - Math.exp(-dt * 3)); this.pop = Math.max(0, (this.pop || 0) - dt * 3); const grow = 1 + 0.12 * Math.sin(this.pop * Math.PI) * this.pop; this.lamp.k.value = 0.26 * this.dark; if (this.stand) this.stand.visible = !(this.what === 'beast' && this.beast && this.big > 1.3);
    let d = 2.6, ty = y + 0.95, h = 0.35, fov = 34; const w = this.what;
    if (w === 'rifle') { const { holder: r, arms, U } = this.rifle, near = this.slot ? 1 : 0, S = { tip: [0.30, 0, 0.35], top: [-0.10, 0.02, -0.5], load: [-0.06, 0, 0.1], stock: [-0.34, 0, -0.35], belly: [0.10, -0.03, 0.2], charm: [0.04, -0.04, 0.1] }[this.slot] || [0, 0, 0], k = 1 - Math.exp(-dt * 5); this.zoom = (this.zoom || 0) + (near - (this.zoom || 0)) * k; this.off = (this.off || [0, 0, 0]).map((v, i) => v + (S[i] - v) * k); /* a part: closer, and the gun turns so that it is in front */
      const yaw = FACE - Math.PI * 0.5 + this.off[2] + Math.sin(this.turn * 0.9) * (0.75 - 0.35 * this.zoom), s = this.off[0] * 1.15; r.position.set(AT.x - Math.sin(yaw) * s, y + 0.92 - this.off[1] + Math.sin(this.time * 1.3) * 0.02, AT.z - Math.cos(yaw) * s); r.rotation.set(0.12, yaw, 0, 'YXZ'); r.scale.setScalar(1.15 * grow); r.updateMatrixWorld(true); U.uSnTime.value = this.time; arms.update(dt, {}); r.visible = !arms.busy; if (arms.busy) this.pop = 1; /* the hen is still on her way */ d = Math.max(2.35, tall ? 2.35 / Math.max(0.3, innerWidth / innerHeight) : 2.42 / Math.max(0.3, innerWidth / innerHeight - LIST)); d *= 1 - 0.4 * this.zoom; ty = y + 0.86; }
    else if (w === 'prop' && this.prop) { this.prop.position.set(AT.x, y + 0.82 + Math.sin(this.time * 1.4) * 0.04, AT.z); this.prop.rotation.set(0.1, this.turn * 1.5, Math.sin(this.time * 0.8) * 0.12, 'YXZ'); this.prop.scale.setScalar(grow); d = 2.9; ty = y + 0.78; }
    else if (w === 'man' && this.man) { this.man.root.rotation.y = FACE + Math.sin(this.turn * 0.8) * 0.55; this.man.root.scale.setScalar(grow); this.man.update(dt); this.man.lamp?.(this.v.set(0.45, 0.78, 0.45).normalize(), 1.6 * this.dark); whirl(this.man.cap, dt, 5); d = 2.5; ty = y + 1.42; h = 0.12; }
    else if (w === 'beast' && this.beast) { const { model: m, sp } = this.beast, big = this.big = Math.max(m.height, sp.len * 0.72, m.radius * 1.1), x = AT.x - S45 * (big > 1.3 ? big * 0.42 : 0), z = AT.z - S45 * (big > 1.3 ? big * 0.42 : 0), low = big <= 1.3 ? STUMP : 0; const g = map.heightAt(x, z) + low; m.applyState(this.state = { ...(this.state || {}), t: 0, x, y: g, z, yaw: FACE + 0.75 + Math.sin(this.turn * 0.7) * 0.35, pitch: 0, roll: 0, v: 0, ph: this.time * 0.2, act: 0, at: this.time, cr: 0, hy: Math.sin(this.time * 0.6) * 0.3, hp: Math.sin(this.time * 0.43) * 0.12, vis: 1, talk: 0, sink: 0, hang: -1 }, this.time); m.setDetail(900); whirl(this.beast.cap, dt, 5); d = big * 2.3 + 1.5; ty = g + m.height * 0.6; h = big * 0.14; fov = 36; }
    this.d ??= d; this.ty ??= ty; const k = 1 - Math.exp(-dt * 7); this.d += (d - this.d) * k; this.ty += (ty - this.ty) * k; const a = FACE + Math.sin(this.time * 0.21) * 0.05; const down = this.d * Math.tan(fov * Math.PI / 360) * (tall ? -0.35 : w === 'rifle' || w === 'prop' ? 0.43 : 0.30); /* the card lies under it */ this.G.look(AT.x + Math.sin(a) * this.d, this.ty + h, AT.z + Math.cos(a) * this.d, AT.x, this.ty - down, AT.z, fov, tall ? 0 : Math.min(0.52, LIST * innerHeight / innerWidth)); const o = this.G.opts; o.exposure = 1 - this.dark * 0.36; o.vignette = 0.25 + 0.3 * this.dark; o.fade = Math.max(0, 1 - this.time / 0.35); return true;
  }
}
