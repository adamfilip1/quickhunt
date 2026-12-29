// The hunters: eight rigged people who share one body mesh, one skeleton layout and one clip file (assets/human, built by tools/gulag_bake_hunters.py).
import * as THREE from 'three';
import { loadJSON, loadTexture, undelta, unindex, smoothNormals } from './pack.js';
import { Rig, Pose, J, JOINTS, NJ, PARENT, UPPER, euler, qmul, curl } from './rig.js';

const BASE = new URL('../../assets/human/', import.meta.url).href;
export const LOOKS = 8;
const FACES = { // named expressions: face shape -> weight. `Down` stands for both sides.
  neutral: {}, rage: { browDown: 1, noseSneer: 1, eyeWide: 0.45, jawOpen: 0.35, mouthStretch: 0.8, mouthUpperUp: 0.8, mouthFrown: 0.4 }, scream: { browDown: 0.9, noseSneer: 0.9, eyeSquint: 0.6, jawOpen: 1, mouthStretch: 0.55, mouthUpperUp: 0.9 },
  squint: { eyeSquint: 1, eyeBlink: 0.35, browDown: 0.8, mouthPress: 0.7 }, puff: { cheekPuff: 1, mouthPucker: 0.55, browDown: 0.7, eyeWide: 0.7 }, smug: { mouthSmile: 0.55, browOuterUpLeft: 0.9, eyeSquint: 0.55, eyeBlink: 0.2 }, cry: { browInnerUp: 1, mouthFrown: 1, eyeSquint: 0.8, eyeBlink: 0.4, jawOpen: 0.3, mouthStretch: 0.5 },
  surprised: { eyeWide: 1, browInnerUp: 0.9, browOuterUp: 0.9, jawOpen: 0.45, mouthPucker: 0.3 }, happy: { mouthSmile: 1, eyeSquint: 0.5, jawOpen: 0.4, browOuterUp: 0.3, mouthUpperUp: 0.3 }, deadpan: { eyeBlink: 0.18, mouthPress: 0.35, browInnerUp: 0.15 }, pain: { eyeBlink: 0.9, browDown: 0.8, browInnerUp: 0.5, mouthStretch: 1, jawOpen: 0.4, noseSneer: 0.6 },
};
const BOTH = new Set(['browDown', 'noseSneer', 'eyeWide', 'eyeSquint', 'eyeBlink', 'browOuterUp']);
// roughness, metalness, fuzz per material number of the bake (skin eye teeth mouth cloth leather metal lens felt reflect wool plastic)
const MATS = [[0.5, 0, 0], [0.07, 0, 0], [0.22, 0, 0], [0.4, 0, 0], [0.93, 0, 0.5], [0.55, 0, 0], [0.32, 0.9, 0], [0.05, 0.2, 0], [0.97, 0, 0.8], [0.3, 0.3, 0], [1, 0, 1], [0.35, 0, 0]];

let grain = null; // small tiling pore / weave normal map, made once
function detailMap() {
  if (grain) return grain; const n = 128, h = new Float32Array(n * n), d = new Uint8Array(n * n * 4); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 1500; k++) { const x = r() * n, y = r() * n, R = 1.2 + r() * 2.2, a = -0.5 - r(); for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) h[((y + j + n) % n | 0) * n + ((x + i + n) % n | 0)] += a * Math.exp(-(i * i + j * j) / (R * R)); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const g = (a, b) => h[((b + n) % n) * n + ((a + n) % n)], w = (Math.sin(x * Math.PI / 2) + Math.sin(y * Math.PI / 2)) * 0.5, i = (y * n + x) * 4; d[i] = 128 + Math.max(-120, Math.min(120, (g(x - 1, y) - g(x + 1, y)) * 60)); d[i + 1] = 128 + Math.max(-120, Math.min(120, (g(x, y - 1) - g(x, y + 1)) * 60)); d[i + 2] = 128 + w * 90; d[i + 3] = 255; }
  grain = new THREE.DataTexture(d, n, n); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.magFilter = THREE.LinearFilter; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.generateMipmaps = true; grain.anisotropy = 4; grain.needsUpdate = true; return grain;
}

/** MeshStandardMaterial with per-vertex surface types, plus soft skin light, cloth fuzz or hair, by kind. */
function hunterMaterial(kind, map, extra, uniforms) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0, side: kind === 'skin' ? THREE.FrontSide : THREE.DoubleSide, ...extra }); if (kind === 'hair') { m.alphaTest = 0.3; m.roughness = 0.62; m.shadowSide = THREE.DoubleSide; }
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms, { tGrain: { value: detailMap() } }); s.uniforms.uMats = { value: MATS.map(v => new THREE.Vector3(...v)) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aMat; varying float vMat; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat; vRest = position;');
    let f = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vMat; varying vec3 vRest; uniform sampler2D tGrain; uniform vec3 uMats[${MATS.length}]; uniform float uRage; uniform vec3 uHead; uniform float uFlash; uniform vec4 uLamp;`);
    f = f.replace('#include <map_fragment>', `#include <map_fragment>
      int mi = int(vMat + .5); vec3 surf = uMats[mi]; vec3 gr = texture2D(tGrain, vMapUv * ${kind === 'skin' ? '26.' : '70.'}).rgb - .5;
      ${kind === 'skin' ? `if (mi == 0) { float up = clamp((vRest.y - uHead.y + .10) / .30, 0., 1.), k = smoothstep(up - .12, up + .12, uRage * 1.24 - .12); vec3 hot = diffuseColor.rgb * vec3(1.06, .33, .27) + vec3(.03, 0., 0.); diffuseColor.rgb = mix(diffuseColor.rgb, hot, k * .74); diffuseColor.rgb *= 1. + gr.r * .10; }
      if (mi == 1) { float r = length(vRest.xy - vec2(vRest.x > 0. ? uHead.x : -uHead.x, uHead.z)); diffuseColor.rgb *= mix(1.15, .72, smoothstep(.006, .015, r)); }
      if (mi == 2) diffuseColor.rgb *= .8;` : kind === 'cloth' ? 'diffuseColor.rgb *= 1. + gr.b * .16 * (surf.z + .2);' : ''}`);
    f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = ' + (kind === 'hair' ? 'roughness;' : `clamp(surf.x ${kind === 'skin' ? '+ (mi == 0 ? gr.g * .25 - uRage * .12 : 0.)' : ''}, .05, 1.);`)).replace('#include <metalnessmap_fragment>', 'float metalnessFactor = ' + (kind === 'hair' ? '0.;' : 'surf.y;'));
    f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition); float fade = 1. - smoothstep(1.2, 4., length(vViewPosition)); vec3 t = normalize(dp1), b = normalize(cross(normal, t)); normal = normalize(normal + (t * gr.r + b * gr.g) * fade * ${kind === 'skin' ? '(mi == 0 ? .30 : .0)' : kind === 'cloth' ? '.35' : '0.'}); }`);
    if (kind === 'hair') f = f.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); // cards are lit by the head's shape, not by their own side
    if (kind !== 'hair') f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { float nv = saturate(dot(normal, normalize(vViewPosition))); ${kind === 'cloth' ? 'reflectedLight.indirectDiffuse += diffuseColor.rgb * pow(1. - nv, 3.) * surf.z * .55 * (irradiance + .02);' : 'if (mi == 0) reflectedLight.indirectDiffuse *= vec3(1.12, .98, .94);'} }`);
    f = f.replace('#include <opaque_fragment>', 'outgoingLight += vec3(1., .72, .38) * uFlash * .25;\nif (uLamp.w > 0.) { vec3 lw = inverseTransformDirection(normal, viewMatrix); outgoingLight += diffuseColor.rgb * vec3(1., .95, .84) * uLamp.w * (pow(max(dot(lw, uLamp.xyz), 0.), .8) + .10); }\n#include <opaque_fragment>');
    if (kind === 'skin') f = f.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
      '{ float nl = dot( geometryNormal, directLight.direction ); vec3 w = vec3(.42, .16, .09); vec3 soft = pow(saturate((nl + w) / (1. + w)), vec3(1.25)); reflectedLight.directDiffuse += soft * directLight.color * BRDF_Lambert( material.diffuseColor ); }'));
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'hunter-' + kind; return m;
}

/** Fetch everything one hunter needs (cached). */
export async function loadHunter(look) {
  const i = ((look | 0) % LOOKS + LOOKS) % LOOKS; const [shared, clips, h] = await Promise.all([loadJSON(BASE + 'shared.json'), loadJSON(BASE + 'clips.json'), loadJSON(`${BASE}h${i}.json`)]);
  const outfit = Object.keys(h.parts).find(k => k.startsWith('outfit:')).slice(7), [skin, cloth, hair, normal] = await Promise.all([loadTexture(`${BASE}h${i}_skin.webp`), loadTexture(`${BASE}h${i}_cloth.webp`), loadTexture(`${BASE}h${i}_hair.webp`), loadTexture(`${BASE}n_${outfit}.webp`, { srgb: false })]);
  return { look: i, shared, clips, h, tex: { skin, cloth, hair, normal } };
}
/** Clips decoded once for everybody: { name: { n, dur, loop, joints, q: Float32Array xyzw, hip } } */
let CLIPS = null;
export function decodeClips(json) {
  if (CLIPS) return CLIPS; CLIPS = { hipY: json.hipY };
  for (const [k, c] of Object.entries(json.clips)) { const b = [...c.b, ...c.s], x = undelta(c.q, c.b.length * 3, 1 / json.scale), q = new Float32Array(c.n * b.length * 4); for (let f = 0; f < c.n; f++) for (let j = 0; j < b.length; j++) { const o = (f * b.length + j) * 4, mv = j < c.b.length; for (let a = 0; a < 3; a++) q[o + a] = mv ? x[(f * c.b.length + j) * 3 + a] : c.sq[(j - c.b.length) * 3 + a] / json.scale; q[o + 3] = Math.sqrt(Math.max(0, 1 - q[o] ** 2 - q[o + 1] ** 2 - q[o + 2] ** 2)); } CLIPS[k] = { n: c.n, dur: c.dur, loop: !!c.loop, b, q, hip: undelta(c.h, 3, 0.001) }; }
  return CLIPS;
}
/** Write clip `c` at time t (seconds) into a pose. k = leg length relative to the skeleton of the clips. */
export function sampleClip(c, t, pose, k = 1) {
  pose.reset(); const u = c.loop ? ((t / c.dur) % 1 + 1) % 1 : Math.min(1, Math.max(0, t / c.dur)), x = u * (c.n - 1), f = Math.min(c.n - 2, Math.floor(x)), w = x - f, B = c.b.length;
  for (let j = 0; j < B; j++) { const a = (f * B + j) * 4, b = a + B * 4, q = c.q, s = q[a] * q[b] + q[a + 1] * q[b + 1] + q[a + 2] * q[b + 2] + q[a + 3] * q[b + 3] < 0 ? -w : w, v = 1 - w; const X = q[a] * v + q[b] * s, Y = q[a + 1] * v + q[b + 1] * s, Z = q[a + 2] * v + q[b + 2] * s, W = q[a + 3] * v + q[b + 3] * s, l = 1 / Math.hypot(X, Y, Z, W), o = c.b[j] * 4; pose.q[o] = X * l; pose.q[o + 1] = Y * l; pose.q[o + 2] = Z * l; pose.q[o + 3] = W * l; }
  for (let a = 0; a < 3; a++) pose.hip[a] = (c.hip[f * 3 + a] * (1 - w) + c.hip[f * 3 + 3 + a] * w) * k; return pose;
}

/**
 * One hunter in the scene. root sits on the floor and faces +Z.
 * Either call play()/update(), or write this.pose yourself and call apply().
 */
export class Hunter {
  constructor(data) {
    this.look = data.look; this.data = data; const { shared, h, tex } = data; this.name = h.name; this.clips = decodeClips(data.clips);
    const rest = new Float32Array(h.joints.length); for (let i = 0; i < rest.length; i++) rest[i] = h.joints[i] * 1e-4; this.rig = new Rig(rest); this.pose = new Pose(); this.tmp = new Pose(); this.legK = rest[1] / this.clips.hipY; this.eyeY = rest[J.LeftEye * 3 + 1];
    this.root = new THREE.Group(); this.root.name = 'hunter:' + h.name; this.body = new THREE.Group(); this.root.add(this.body); this.bones = JOINTS.map(n => { const b = new THREE.Bone(); b.name = n; return b; });
    for (let j = 0; j < NJ; j++) { this.bones[j].position.fromArray(this.rig.off, j * 3); if (PARENT[j] >= 0) this.bones[PARENT[j]].add(this.bones[j]); else this.body.add(this.bones[j]); }
    this.skeleton = new THREE.Skeleton(this.bones, this.bones.map((_, j) => new THREE.Matrix4().makeTranslation(-rest[j * 3], -rest[j * 3 + 1], -rest[j * 3 + 2])));
    this.u = { uRage: { value: 0 }, uFlash: { value: 0 }, uLamp: { value: new THREE.Vector4(0, 1, 0, 0) }, uHead: { value: new THREE.Vector3(rest[J.LeftEye * 3], rest[J.Head * 3 + 1], this.eyeY) } };
    this.mat = { skin: hunterMaterial('skin', tex.skin, {}, this.u), cloth: hunterMaterial('cloth', tex.cloth, { normalMap: tex.normal, normalScale: new THREE.Vector2(0.9, 0.9) }, this.u), hair: hunterMaterial('hair', tex.hair, { alphaToCoverage: true }, this.u) };
    this.buildSkin(shared.parts.skin, h); this.buildCloth(shared.parts, h); this.buildHair(h); this.buildHat(shared.parts['hat:' + h.hat], h); this.face = {}; this.faceNow = {}; this.dirty = true; this.shapes = shared.shapes; this.cur = null; this.prev = null; this.fade = 1; this.blink = 1 + Math.random() * 3; this.autoBlink = true; this.play('idle');
  }
  geometry(pos, nor, uv, bi, bw, mat, idx) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); if (bi) { g.setAttribute('skinIndex', new THREE.BufferAttribute(bi, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(bw, 4)); } g.setAttribute('aMat', new THREE.BufferAttribute(mat, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g; }
  skinned(g, m) { const s = new THREE.SkinnedMesh(g, m); s.bind(this.skeleton, new THREE.Matrix4()); s.castShadow = s.receiveShadow = true; s.frustumCulled = false; this.body.add(s); return s; }
  buildSkin(p, h) {
    const pos = undelta(h.parts.skin, 3, p.s), idx = unindex(p.idx), uv = undelta(p.uv, 2, 1 / 8191), nor = new Float32Array(pos.length); const mat = matIds(p.mat, p.n); smoothNormals(pos, idx, nor, p.twin); this.skinBase = pos.slice(); this.skinIdx = idx; this.skinTwin = p.twin;
    this.skin = this.skinned(this.geometry(pos, nor, uv, new Uint8Array(p.bi), Float32Array.from(p.bw, v => v / 255), mat, idx), this.mat.skin); this.skinP = p;
  }
  buildCloth(parts, h) {
    const names = Object.keys(h.parts).filter(k => k !== 'skin' && k !== 'glasses'); this.cloth = this.skinned(this.merge(names.concat(h.parts.glasses ? ['glasses'] : []).map(n => { const p = parts[n], pos = undelta(h.parts[n], 3, p.s); return { p, pos }; })), this.mat.cloth);
  }
  merge(list) {
    let nv = 0, ni = 0; for (const { p } of list) { nv += p.n; ni += p.idx.length; } const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), bi = new Uint8Array(nv * 4), bw = new Float32Array(nv * 4), mat = new Float32Array(nv), idx = new Uint32Array(ni); let v = 0, q = 0;
    for (const { p, pos: P } of list) { const I = unindex(p.idx), N = new Float32Array(P.length); smoothNormals(P, I, N, p.twin); pos.set(P, v * 3); nor.set(N, v * 3); uv.set(undelta(p.uv, 2, 1 / 8191), v * 2); mat.set(matIds(p.mat, p.n), v); for (let i = 0; i < p.n * 4; i++) { bi[v * 4 + i] = p.bi ? p.bi[i] : i % 4 ? 0 : p.joint; bw[v * 4 + i] = p.bw ? p.bw[i] / 255 : i % 4 ? 0 : 1; } for (let i = 0; i < I.length; i++) idx[q + i] = I[i] + v; v += p.n; q += I.length; }
    return this.geometry(pos, nor, uv, bi, bw, mat, idx);
  }
  buildHair(h) {
    const P = [], N = [], U = [], BI = [], BW = [], I = [], sk = this.skinP, ref = this.skinBase, H = [0, this.eyeY + 0.03, this.rig.rest[J.Head * 3 + 2] + 0.01]; this.hang = []; let hairFrom = -1, hairAll = 0, hairHat = 0;
    for (const tag of ['lash', 'beard', 'hair']) { // hair last: its draw range ends early while the hat is on
      const o = h.own[tag]; if (!o) continue; const pos = undelta(o.p, 3, o.s), uv = undelta(o.uv, 2, 1 / 4095), base = P.length / 3; let idx;
      if (o.cards) { idx = []; for (let c = 0; c < o.n / 6; c++) for (const k of [0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5]) idx.push(c * 6 + k); } else idx = unindex(o.idx); const nor = new Float32Array(pos.length); smoothNormals(pos, idx, nor);
      if (tag === 'hair') { hairFrom = I.length; hairAll = idx.length; hairHat = o.hat * 3; }
      for (let i = 0; i < o.n; i++) {
        const a = o.anchor ? o.anchor[o.cards ? i / 6 | 0 : i] : -1; P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); U.push(uv[i * 2], uv[i * 2 + 1]); const d = new THREE.Vector3(pos[i * 3] - H[0], pos[i * 3 + 1] - H[1], pos[i * 3 + 2] - H[2]).normalize(), n = new THREE.Vector3(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); if (n.dot(d) < 0) n.negate(); n.lerp(d, tag === 'hair' ? 0.35 : 0.85); if (tag === 'beard') n.add(new THREE.Vector3(0, 0.55, 0.35)); /* beards catch the light from above */ n.normalize(); N.push(n.x, n.y, n.z);
        if (a >= 0) { this.hang.push(base + i, a); for (let k = 0; k < 4; k++) { BI.push(sk.bi[a * 4 + k]); BW.push(sk.bw[a * 4 + k] / 255); } } else for (let k = 0; k < 4; k++) { BI.push(o.bi ? o.bi[i * 4 + k] : k ? 0 : o.joint); BW.push(o.bw ? o.bw[i * 4 + k] / 255 : k ? 0 : 1); }
      }
      for (const i of idx) I.push(i + base);
    }
    if (hairFrom < 0) hairFrom = I.length; // a bald head still has lashes, and maybe a beard
    const g = this.geometry(new Float32Array(P), new Float32Array(N), new Float32Array(U), new Uint8Array(BI), new Float32Array(BW), new Float32Array(P.length / 3), new Uint32Array(I)); this.hairBase = new Float32Array(P); this.hairOn = hairFrom + (hairAll ? hairHat : 0); this.hairOff = hairFrom + hairAll; this.hair = this.skinned(g, this.mat.hair); void ref;
  }
  buildHat(p, h) {
    const pos = undelta(p.p, 3, p.s), f = h.fit; for (let i = 0; i < pos.length; i++) pos[i] = pos[i] * f[i % 3] + f[3 + i % 3]; const idx = unindex(p.idx), nor = new Float32Array(pos.length); smoothNormals(pos, idx, nor, p.twin); const box = new THREE.Box3().setFromArray(pos); const c = box.getCenter(new THREE.Vector3()); c.y = box.min.y; for (let i = 0; i < pos.length; i += 3) { pos[i] -= c.x; pos[i + 1] -= c.y; pos[i + 2] -= c.z; }
    this.hat = new THREE.Mesh(this.geometry(pos, nor, undelta(p.uv, 2, 1 / 8191), null, null, matIds(p.mat, p.n), idx), this.mat.cloth); this.hat.castShadow = this.hat.receiveShadow = true; this.hat.name = 'hat'; this.hatHome = c; this.hatSize = box.getSize(new THREE.Vector3());
    if (h.hat.startsWith('fedora')) { const r = this.hatSize; const fe = feather(this.look); fe.position.set(-r.x * 0.40, r.y * 0.2, -0.01); fe.rotation.set(-0.5, 0, 0.28); this.hat.add(fe); }
    this.wearHat();
  }
  /** Put the hat back on (or take it off with wearHat(false); it then belongs to nobody: add this.hat to a scene and move it). */
  wearHat(on = true) { this.hatOn = on; if (on) { this.bones[J.Head].add(this.hat); this.hat.position.copy(this.hatHome); this.hat.rotation.set(0, 0, 0); this.hat.scale.setScalar(1); this.hat.visible = true; } else this.hat.removeFromParent(); this.hair.geometry.setDrawRange(0, on && !this.airy ? this.hairOn : this.hairOff); }

  /** Something else on the head, about 1 wide with its rim at y = 0 (src/toys/wear.js). size: metres. Without obj: the hat it came with. */
  wear(obj, { size = 0.21, low = 0, hair = false, tilt = -0.1 } = {}) { this.extra?.removeFromParent(); this.extra = obj || null; if (!obj) return this.wearHat(); this.wearHat(false); if (!hair) this.hair.geometry.setDrawRange(0, this.hairOn); obj.position.set(0, this.eyeY + 0.052 - this.rig.rest[J.Head * 3 + 1] - low * size, this.rig.rest[J.LeftEye * 3 + 2] - this.rig.rest[J.Head * 3 + 2] - 0.088); obj.rotation.set(tilt, 0, 0); obj.scale.setScalar(size); this.bones[J.Head].add(obj); }

  /** Like wear(), but the thing takes the place of the hat in everything that people do to hats here: it gets ripped off, bitten, jumped on until it is flat, shot off. Without obj: back to the own one. */
  lend(obj, { size = 0.21, low = 0, hair = false, tilt = -0.1 } = {}) {
    if (this.own) { this.hat.removeFromParent(); this.hat = this.own; this.own = null; } this.airy = !!obj && hair;
    if (obj) { const g = new THREE.Group(), r = this.rig.rest, k = this.hatHome; obj.position.set(-k.x, this.eyeY + 0.052 - r[J.Head * 3 + 1] - low * size - k.y, r[J.LeftEye * 3 + 2] - r[J.Head * 3 + 2] - 0.088 - k.z); obj.rotation.set(tilt, 0, 0); obj.scale.setScalar(size); g.add(obj); g.name = 'hat'; this.own = this.hat; this.hat.removeFromParent(); this.hat = g; } this.wearHat();
  }

  // ---- face
  /** Weight of a face shape ('jawOpen'), a pair ('browDown') or a whole expression ('rage'). */
  setFace(name, w = 1) { if (FACES[name]) { if (w >= 1) this.face = {}; for (const k in FACES[name]) this.setFace(k, FACES[name][k] * w); return; } if (BOTH.has(name)) { this.face[name + 'Left'] = this.face[name + 'Right'] = w; } else this.face[name] = w; }
  /** Red head: 0 calm .. 1 boiling. */
  set rage(v) { this.u.uRage.value = v; }
  applyFace(dt, speed = 14) {
    const F = this.faceNow, T = this.face, k = dt >= 9 ? 1 : 1 - Math.exp(-dt * speed); let moved = this.dirty; for (const n in this.shapes) { const a = F[n] || 0, b = T[n] || 0; if (Math.abs(a - b) > 0.002) { F[n] = a + (b - a) * k; moved = true; } }
    let bl = 0; if (this.autoBlink) { this.blink -= dt; if (this.blink < 0) this.blink = 2 + Math.random() * 3.5; if (this.blink < 0.14) { bl = 1 - Math.abs(this.blink / 0.07 - 1); moved = true; } else if (this.wasBlink) moved = true; this.wasBlink = bl > 0; } if (!moved) return; this.dirty = false;
    const g = this.skin.geometry, pos = g.attributes.position.array; pos.set(this.skinBase);
    for (const n in this.shapes) { let w = F[n] || 0; if (bl && n.startsWith('eyeBlink')) w = Math.max(w, bl); if (w < 0.004) continue; const s = this.shapes[n], d = s.d; w *= 1e-4; let v = 0; for (let i = 0, o = 0; i < s.i.length; i++, o += 3) { v += s.i[i]; const q = v * 3; pos[q] += d[o] * w; pos[q + 1] += d[o + 1] * w; pos[q + 2] += d[o + 2] * w; } }
    smoothNormals(pos, this.skinIdx, g.attributes.normal.array, this.skinTwin); g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
    const hp = this.hair.geometry.attributes.position, a = hp.array, hb = this.hairBase, sb = this.skinBase; for (let i = 0; i < this.hang.length; i += 2) { const v = this.hang[i] * 3, s = this.hang[i + 1] * 3; a[v] = hb[v] + pos[s] - sb[s]; a[v + 1] = hb[v + 1] + pos[s + 1] - sb[s + 1]; a[v + 2] = hb[v + 2] + pos[s + 2] - sb[s + 2]; } hp.needsUpdate = true;
  }

  // ---- animation
  /** Play a clip: idle walk run crouch cheer celebrate cry clap dance laugh siu death. opt: { fade, speed, from } */
  play(name, { fade = 0.25, speed = 1, from = 0 } = {}) { const alias = { celebrate: 'cheer', slowclap: 'coach_clap', clap: 'coach_clap', dance: this.look % 2 ? 'dance_bounce' : 'dance_groove', laugh: 'laugh_hard', siu: 'siu_celebration', death: 'death_backward' }, n = this.clips[name] ? name : alias[name] || 'idle'; if (this.cur && this.cur.name === n && this.clips[n].loop) { this.cur.speed = speed; return; } this.prev = this.cur; this.fade = this.prev && fade > 0 ? 0 : 1; this.fadeT = fade; this.cur = { name: n, t: from, speed: name === 'slowclap' ? 0.55 * speed : speed, slow: name === 'slowclap' }; const face = { cheer: 'happy', cry: 'cry', coach_clap: name === 'slowclap' ? 'deadpan' : 'happy', dance_bounce: 'happy', dance_groove: 'smug', laugh_hard: 'happy', siu_celebration: 'scream', idle: 'neutral' }[n]; if (face) this.setFace(face); }
  /** Advance the clips and draw the pose. */
  update(dt) {
    const c = this.cur; c.t += dt * c.speed; sampleClip(this.clips[c.name], c.t, this.pose, this.legK); if (this.prev && this.fade < 1) { this.fade = Math.min(1, this.fade + dt / this.fadeT); this.prev.t += dt * this.prev.speed; sampleClip(this.clips[this.prev.name], this.prev.t, this.tmp, this.legK); const w = this.fade * this.fade * (3 - 2 * this.fade); this.pose.blend(this.tmp, 1 - w); }
    if (c.name === 'idle') { const b = Math.sin(c.t * 1.9) * 0.012; this.pose.turn(J.Spine2, euler(-b, 0, 0)); this.pose.turn(J.Head, euler(b * 0.8, Math.sin(c.t * 0.43 + this.look) * 0.14, 0)); }
    this.apply(dt);
  }
  /** Copy this.pose to the bones and refresh the face. */
  apply(dt = 0) {
    const q = this.pose.q, b = this.bones; for (let j = 0; j < NJ; j++) b[j].quaternion.set(q[j * 4], q[j * 4 + 1], q[j * 4 + 2], q[j * 4 + 3]); b[0].position.set(this.rig.rest[0] + this.pose.hip[0], this.rig.rest[1] + this.pose.hip[1], this.rig.rest[2] + this.pose.hip[2]); this.applyFace(dt);
  }
  /** World position of a joint (after apply and a matrix update). */
  at(joint, out = new THREE.Vector3(), dx = 0, dy = 0, dz = 0) { this.root.updateMatrixWorld(true); return out.set(dx, dy, dz).applyMatrix4(this.bones[J[joint]].matrixWorld); }
  setVisible(v) { this.root.visible = v; }
  dispose() { this.root.removeFromParent(); this.hat.removeFromParent(); for (const m of [this.skin, this.cloth, this.hair, this.own || this.hat]) m.geometry.dispose(); for (const k in this.mat) this.mat[k].dispose(); this.skeleton.dispose(); }
}
function matIds(runs, n) { const o = new Float32Array(n); let v = 0; for (const [c, id] of runs) { o.fill(id, v, v + c); v += c; } return o; }

/** Pheasant feathers (or a tuft of chamois hair) for the hatband. */
function feather(seed) {
  const g = new THREE.Group(), n = 14; for (let k = 0; k < 2; k++) {
    const P = [], C = [], I = [], L = 0.15 - k * 0.035, W = 0.011; for (let i = 0; i <= n; i++) { const t = i / n, w = W * Math.sin(Math.PI * Math.min(1, t * 0.93 + 0.07)) ** 0.7, z = -0.05 * t * t, bar = Math.sin(t * 34 + k) > 0.45 ? 0.3 : 1; for (const s of [-1, 0, 1]) { P.push(s * w, t * L, z + Math.abs(s) * 0.002); const c = s === 0 ? [0.55, 0.45, 0.3] : seed === 6 ? [0.5 * bar, 0.48 * bar, 0.42 * bar] : [0.42 * bar, 0.2 * bar, 0.07 * bar]; C.push(...c); } if (i < n) for (const s of [0, 1]) { const a = i * 3 + s; I.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); q.setIndex(I); q.computeVertexNormals(); const m = new THREE.Mesh(q, featherMat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })); m.rotation.set(-0.12 * k, 0.5 - k * 0.8, 0.24 * k); m.castShadow = true; g.add(m);
  } return g;
}
let featherMat = null;
export { UPPER, FACES, curl, qmul };
