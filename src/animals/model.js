// The animals (SPEC 4.4). loadAnimal() never throws because of a missing animal: it falls back to a similar one, scaled to size.
import * as THREE from 'three';
import { SPECIES_BY_ID } from './species.js';
import { rowsFor } from './assets.js';
import { loadAsset, loadTexture } from './loader.js';
import { COATS, coatUniforms, coatMaterial, outlineMaterial } from './coat.js';
import { Poser, strideAt } from './pose.js';
import { HitMesh } from './hit.js';
import { anatomy, zoneAt } from './zones.js';
import { createFan } from './fan.js';

const LAYERS = { low: 0.45, medium: 0.75, high: 1, ultra: 1.25 }, shellAttr = new Map(), I4 = new THREE.Matrix4(), DUMMY = new THREE.Bone(); let count = 0;

/** Bone matrices come straight from the pose solver; there are no Bone objects to update. */
class PoseSkeleton extends THREE.Skeleton {
  constructor(n) { super(new Array(n).fill(DUMMY), new Array(n).fill(I4)); this.dirty = true; }
  calculateInverses() {} pose() {}
  update() { if (this.boneTexture && this.dirty) { this.boneTexture.needsUpdate = true; this.dirty = false; } }
}
/** heights of the fur layers, outermost first so that hidden layers fail the depth test */
function shells(n) { if (!shellAttr.has(n)) shellAttr.set(n, new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => (n - i) / n), 1)); return shellAttr.get(n); }

/** @returns {Promise<AnimalModel>} speciesId as in species.js; patchMaterial from the world; quality low|medium|high|ultra */
export async function loadAnimal(speciesId, { patchMaterial = null, quality = 'high' } = {}) {
  const sp = SPECIES_BY_ID[speciesId] || SPECIES_BY_ID.fox; let err;
  for (const row of await rowsFor(sp.id)) {
    try { const asset = await loadAsset(row.asset), map = await loadTexture(row.tex || row.asset); return new AnimalModel(sp, row, asset, map, patchMaterial, quality); } catch (e) { err = e; if (row.own) console.warn('animal "' + sp.id + '" is not available, using a stand-in:', e.message); }
  }
  throw err || new Error('no animal files at all');
}

export class AnimalModel {
  constructor(sp, row, asset, map, patchMaterial, quality) {
    this.species = sp; this.asset = asset; this.row = row; this.quality = quality; this.stage = row.own ? 'own' : 'stand-in'; this.poser = new Poser(asset, sp); this.poser.seed = (count++ * 0.6180339) % 1; this.version = 0;
    const b = asset.box, len = b[5] - b[2]; this.scale = row.scale || (row.own ? sp.grow || 1 : Math.sqrt(sp.h / asset.height * Math.max(0.2, sp.len / len))); const fur = { ...asset.fur, ...(row.fur || {}) }; if (!row.own || row.scale) fur.len = (fur.len || 0); this.fur = fur;
    const coat = this.coat = { ...COATS[row.coat] || COATS[fur.len > 0.02 ? 'fur' : fur.len > 0 ? 'sleek' : 'skin'], ...(row.look || {}), ...(row.tint ? { tint: row.tint } : {}) }; const u = this.uniforms = coatUniforms(coat, fur);
    this.root = new THREE.Group(); this.root.name = 'animal:' + sp.id; this.body = new THREE.Group(); this.body.scale.setScalar(this.scale); this.root.add(this.body); this.skeleton = new PoseSkeleton(asset.bones.length); this.skeleton.computeBoneTexture(); this.sphere = new THREE.Sphere(new THREE.Vector3(0, asset.height / 2, 0), 1);
    this.height = asset.height * this.scale; this.radius = Math.hypot(asset.height, len, b[3] - b[0]) * 0.55 * this.scale; this.mid = this.height * 0.5; this.draught = this.poser.draught * this.scale;
    const hair = asset.parts.some(p => p.kind === 3); this.matBase = coatMaterial({ map, uniforms: u, coat, shell: false, patchMaterial, twoSided: hair || row.twoSided || asset.json.twoSided }); this.base = this.mesh(asset.geometry(0, false), this.matBase); this.base.castShadow = true; this.base.receiveShadow = true;
    if (fur.len > 0 && coat.layers > 0) { this.matShell = coatMaterial({ map, uniforms: u, coat, shell: true, patchMaterial }); this.fuzz = this.mesh(this.shellGeometry(0, 8), this.matShell); this.fuzz.receiveShadow = true; this.fuzz.userData.noShadow = true; this.fuzz.renderOrder = -1; }
    if (sp.id === 'peacock' || row.fan) { this.fan = createFan(this, patchMaterial); this.body.add(this.fan.mesh); }
    this.hit = null; this.fade = 1; this.vis = 1; this.lod = -1; this.layers = -1; this.outline = null; const m = asset.box; u.uChest.value.set(0, this.poser.mid, this.poser.zF * 0.35, Math.max(0.1, this.poser.half * 2.4)); this.setDetail(500); this.applyState({ t: 0, x: 0, y: 0, z: 0, yaw: 0, act: 0 }, 0);
  }
  mesh(geo, mat) { const m = new THREE.SkinnedMesh(geo, mat); m.bindMode = THREE.DetachedBindMode; m.bind(this.skeleton, I4); m.boundingSphere = this.sphere; m.matrixAutoUpdate = false; const u = this.uniforms; m.onBeforeRender = r => { const t = r.getRenderTarget(); u.uA2C.value = (t ? t.samples > 0 : r.getContextAttributes().antialias) ? 1 : 0; }; this.body.add(m); return m; }
  shellGeometry(lod, n) { const s = this.asset.geometry(lod, true), g = new THREE.InstancedBufferGeometry(); for (const k in s.attributes) g.setAttribute(k, s.attributes[k]); g.setIndex(s.index); g.setAttribute('aShell', shells(n)); g.instanceCount = n; return g; }

  /** Poses the model. Pure: the same state and time give the same pose. */
  applyState(s, timeSec = (s.t || 0) / 1000) {
    const P = this.poser, X = P.extra, u = this.uniforms, R = this.root, roll = s.roll || 0; P.solve(s, timeSec); this.version++; this.skeleton.boneMatrices.set(P.M); this.skeleton.dirty = true;
    R.position.set(s.x || 0, (s.y || 0) - (s.sink || 0), s.z || 0); R.rotation.set(-(s.pitch || 0), s.yaw || 0, roll, 'YXZ'); const p = X.pivot * this.scale; this.body.position.set(p * Math.sin(roll), p * (Math.cos(roll) - 1), 0); R.updateMatrixWorld(true);
    u.uTimeS.value = timeSec % 1000; u.uBreath.value = X.breath; _q.copy(R.quaternion).invert(); u.uGrav.value.set(0, -1, 0).applyQuaternion(_q); const wind = 0.10 + 0.06 * Math.sin(timeSec * 1.1), gust = Math.sin(timeSec * 2.3) * 0.5 + Math.sin(timeSec * 5.1) * 0.25; u.uGust.value.set(0.5 * wind + 0.05 * gust, 0, 0.3 * wind).applyQuaternion(_q); u.uGust.value.z -= 0.45 * X.run;
    const h = Math.min(1, this.asset.height * 0.5); u.uSway.value.set(0.035 * gust * h, 0.02 * X.run * h * Math.sin(6.283 * (s.ph || 0)), (-0.16 * X.run + 0.02 * gust) * h, 1); this.vis = s.vis ?? 1; this.applyFade(); if (this.fan) this.fan.set(X.fan);
    const c = P.P, i = P.spine.length ? P.spine[P.spine.length >> 1] : 0; this.sphere.center.set(c[i * 3], c[i * 3 + 1] * 0.8 + 0.1 * this.asset.height, (c[2] + c[i * 3 + 2]) / 2); this.sphere.radius = this.radius / this.scale * 1.25; if (this.worn?.length) this.dress(); return this;
  }
  applyFade() { const f = Math.min(this.fade, this.vis); this.uniforms.uFade.value = f; this.base.visible = f > 0.01; if (this.fuzz) this.fuzz.visible = f > 0.01 && this.layers > 0; this.base.castShadow = f > 0.5; }
  setFade(v) { this.fade = v; this.applyFade(); }
  /** Big head mode. The bullets meet the same head that is drawn. */
  bigHead(k = 1) { if (this.poser.big === k) return; this.poser.big = k; this.reach ??= this.radius; this.radius = this.reach * (k > 1 ? 1.3 : 1); this.version++; }
  /** Something to wear: an object that moves with a bone. where: 'head' (on top of it) or 'neck' (under the throat). size: metres; low: how much of that it is pulled down. Returns how to take it off. */
  wear(obj, where = 'head', size = 0.3, low = 0) { const a = this.anchor(where), hold = new THREE.Group(); hold.matrixAutoUpdate = false; hold.add(obj); obj.scale.setScalar(size / this.scale); obj.position.y = -low * size / this.scale; (this.worn ||= []).push({ hold, a }); this.body.add(hold); this.dress(); return () => { hold.removeFromParent(); const i = this.worn.findIndex(w => w.hold === hold); if (i >= 0) this.worn.splice(i, 1); }; }
  /** Where a hat sits and where a collar hangs, in the rest pose: { bone, p, r: about how wide the head or the neck is there (metres) }. */
  anchor(where) {
    this.anchors ||= {}; if (this.anchors[where]) return this.anchors[where]; const g = this.asset.base, B = this.asset.bones, P = this.poser, head = where === 'head', H = P.head, near = i => head ? B[g.bi[i * 4]].part === 'head' && g.bi[i * 4] === H : B[g.bi[i * 4]].part === 'neck' || g.bi[i * 4] === P.neck[P.neck.length - 1]; let n = 0, lo = 1e9, hi = -1e9, z0 = 1e9, z1 = -1e9, w = 0; const own = []; for (let i = 0; i < g.n; i++) { if (!near(i) || g.bw[i * 4] < 120) continue; own.push(i); n++; const y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2]; lo = Math.min(lo, y); hi = Math.max(hi, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); w = Math.max(w, Math.abs(g.pos[i * 3])); }
    if (!n) { const b = H >= 0 ? H : 0, r = B[b].pos; return this.anchors[where] = { bone: b, x: 0, y: r.y + (head ? this.asset.height * 0.06 : -this.asset.height * 0.08), z: r.z, r: this.asset.height * 0.08 * this.scale }; }
    // the crown: the highest skin in the back half of the skull, on the middle line; the throat: the lowest skin of the neck next to the head
    let best = -1, bs = -1e9; const jz = B[H]?.pos.z ?? (z0 + z1) / 2; for (const i of own) { const x = Math.abs(g.pos[i * 3]), y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2], s = head ? y - x * 1.5 - Math.abs(z - (z0 * 0.62 + z1 * 0.38)) * 0.5 : -y - x * 1.5 - Math.abs(z - jz) * 0.35; if (s > bs) { bs = s; best = i; } } return this.anchors[where] = { bone: g.bi[best * 4], x: 0, y: g.pos[best * 3 + 1], z: g.pos[best * 3 + 2], r: Math.max(0.03, w) * this.scale };
  }
  dress() { const M = this.poser.M; for (const { hold, a } of this.worn || []) { const e = hold.matrix.elements, o = a.bone * 16; for (let k = 0; k < 12; k++) e[k] = M[o + k]; e[12] = M[o] * a.x + M[o + 4] * a.y + M[o + 8] * a.z + M[o + 12]; e[13] = M[o + 1] * a.x + M[o + 5] * a.y + M[o + 9] * a.z + M[o + 13]; e[14] = M[o + 2] * a.x + M[o + 6] * a.y + M[o + 10] * a.z + M[o + 14]; e[15] = 1; hold.matrixWorldNeedsUpdate = true; hold.visible = this.vis > 0.5 && this.fade > 0.5; } }
  /** pixelsTall: height of the animal on screen */
  setDetail(px) {
    const q = this.quality, k = LAYERS[q] || 1, lp = q === 'low' ? px * 0.5 : px, lod = lp > 260 ? 0 : lp > 70 || !this.asset.lodIdx.length ? 1 : 2, base = px > 800 ? 22 : px > 450 ? 15 : px > 230 ? 10 : px > 110 ? 6 : px > 50 ? 3 : 0; let n = this.fuzz && lod < 2 ? Math.round(base * k * this.coat.layers) : 0; /* the coarse body far away has no fur: the two would cut through each other */ if (n > 0) n = Math.max(2, n);
    if (lod !== this.lod) { this.base.geometry = this.asset.geometry(lod, false); if (this.outline) this.outline.geometry = this.asset.geometry(1, false); } if (this.fuzz && (lod !== this.lod || n !== this.layers) && n > 0) { this.fuzz.geometry.dispose(); this.fuzz.geometry = this.shellGeometry(Math.min(1, lod), n); }
    this.lod = lod; this.layers = n; this.uniforms.uShells.value = Math.min(1, n / 5); this.applyFade();
  }
  /** glow that shows through everything, or null */
  setOutline(c) { if (!c) { if (this.outline) this.outline.visible = false; return; } if (!this.outline) { this.outline = this.mesh(this.asset.geometry(1, false), outlineMaterial(this.uniforms)); this.outline.renderOrder = 999; this.outline.userData.noShadow = true; this.outline.material.uniforms.uPx.value = 0.0016; } this.outline.visible = true; this.outline.material.uniforms.uOutline.value.setRGB(c.r ?? 1, c.g ?? 0.5, c.b ?? 0.1); }
  /** metres travelled per gait cycle at speed v; advance s.ph by v * dt / strideAt(v) and the feet do not slide */
  strideAt(v) { return strideAt(this.poser.gait, v / this.scale) * this.scale; }

  prepare() { if (!this.hit) this.hit = new HitMesh(this.asset, this.fur.len || 0); this.hit.update(this.poser.M, this.version); this.root.updateMatrixWorld(); _inv.copy(this.body.matrixWorld).invert(); return this.hit; }
  /** segment a -> b in world space against the posed skin */
  hitTest(ax, ay, az, bx, by, bz) {
    _c.copy(this.sphere.center).applyMatrix4(this.body.matrixWorld); if (segPoint(ax, ay, az, bx, by, bz, _c) > (this.sphere.radius * this.scale) ** 2) return null; const H = this.prepare(); _a.set(ax, ay, az).applyMatrix4(_inv); _b.set(bx, by, bz).applyMatrix4(_inv).sub(_a); const r = H.ray(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z); if (!r) return null; _n.set(r.nx, r.ny, r.nz).transformDirection(this.body.matrixWorld);
    return { u: r.u, x: ax + (bx - ax) * r.u, y: ay + (by - ay) * r.u, z: az + (bz - az) * r.u, nx: _n.x, ny: _n.y, nz: _n.z, part: this.zone(H, r) };
  }
  /** which hit zone a hit belongs to (_a: start and _b: length of the segment, both in the space of the model) */
  zone(H, r) { const l = _b.length() || 1, i = H.t[r.i * 3]; this.anatomy ||= anatomy(this.asset, this.poser, this.species); if (this.species.id === 'rabbit' && H.src[i * 3 + 1] > this.asset.height * 0.82) return 'ear'; /* one of its ears hangs on a bone of the back */ let part = H.part[r.i]; if (part === 'leg' && H.src[i * 3 + 1] > this.poser.belly) part = 'body'; /* shoulder or haunch */ const z = zoneAt(this.anatomy, this.poser.M, this.species, H.bi[i * 4], part, _a.x + _b.x * r.u, _a.y + _b.y * r.u, _a.z + _b.z * r.u, _b.x / l, _b.y / l, _b.z / l, r.nx, r.ny, r.nz, this.scale); return z === 'shell' && this.cracked ? 'body' : z; }
  /** closest approach of the segment to the skin; dist 0 when it hits */
  closest(ax, ay, az, bx, by, bz) {
    const h = this.hitTest(ax, ay, az, bx, by, bz); if (h) return { dist: 0, u: h.u, px: h.x, py: h.y, pz: h.z, qx: h.x, qy: h.y, qz: h.z, part: h.part }; const H = this.prepare(); _a.set(ax, ay, az).applyMatrix4(_inv); _b.set(bx, by, bz).applyMatrix4(_inv).sub(_a); const o = H.near(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, { d2: 1e18, u: 0, x: 0, y: 0, z: 0, v: 0, t: -1, hit: false }); _n.set(o.x, o.y, o.z).applyMatrix4(this.body.matrixWorld); const u = o.u, px = ax + (bx - ax) * u, py = ay + (by - ay) * u, pz = az + (bz - az) * u;
    return { dist: Math.hypot(px - _n.x, py - _n.y, pz - _n.z), u, px, py, pz, qx: _n.x, qy: _n.y, qz: _n.z, part: o.t >= 0 ? H.part[o.t] : this.asset.bones[H.bi[o.v * 4]].part };
  }
  /** six points on the animal for line of sight checks: head, neck, withers, back, rump, chest */
  samplePoints(out = []) {
    if (!this.marks) { const g = this.asset.base, P = this.poser, B = this.asset.bones, pick = f => { let b = 0, s = -1e9; for (let i = 0; i < g.n; i++) { const v = f(g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2], B[g.bi[i * 4]].part, g.nor[i * 3 + 1]); if (v > s) { s = v; b = i; } } return b; }, near = (z, k) => (x, y, zz, p) => (p === 'body' ? 1 : 0) * 5 + y - Math.abs(zz - z) * 2 - Math.abs(x) * k; this.marks = [pick((x, y, z, p, n) => (p === 'head' ? 5 : 0) + z * 0.5 + y * 0.3 - Math.abs(x)), pick((x, y, z, p) => (p === 'neck' ? 5 : 0) + y - Math.abs(x)), pick(near(P.zF, 1)), pick(near((P.zF + P.zH) / 2, 1)), pick(near(P.zH, 1)), pick((x, y, z, p) => (p === 'body' ? 5 : 0) + z - Math.abs(x))]; }
    const g = this.asset.base, M = this.poser.M; this.marks.forEach((v, j) => { _n.set(0, 0, 0); for (let k = 0; k < 4; k++) { const w = g.bw[v * 4 + k] / 255; if (!w) continue; const o = g.bi[v * 4 + k] * 16, x = g.pos[v * 3], y = g.pos[v * 3 + 1], z = g.pos[v * 3 + 2]; _n.x += w * (M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12]); _n.y += w * (M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13]); _n.z += w * (M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14]); } _n.applyMatrix4(this.body.matrixWorld); const o = out[j] || (out[j] = { x: 0, y: 0, z: 0 }); o.x = _n.x; o.y = _n.y + 0.01; o.z = _n.z; }); return out;
  }
  /** world sphere around the current pose */
  bounds(o = {}) { _c.copy(this.sphere.center).applyMatrix4(this.body.matrixWorld); o.x = _c.x; o.y = _c.y; o.z = _c.z; o.r = this.sphere.radius * this.scale; return o; }
  /** frees what belongs to this instance; geometry and textures stay cached for the next one */
  dispose() { this.worn?.forEach(w => w.hold.removeFromParent()); this.root.removeFromParent(); this.skeleton.dispose(); this.matBase.dispose(); this.matShell?.dispose(); this.fuzz?.geometry.dispose(); this.outline?.material.dispose(); this.fan?.dispose(); }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _inv = new THREE.Matrix4();
function segPoint(ax, ay, az, bx, by, bz, p) { const dx = bx - ax, dy = by - ay, dz = bz - az; let u = ((p.x - ax) * dx + (p.y - ay) * dy + (p.z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1); u = u < 0 ? 0 : u > 1 ? 1 : u; return (ax + dx * u - p.x) ** 2 + (ay + dy * u - p.y) ** 2 + (az + dz * u - p.z) ** 2; }
