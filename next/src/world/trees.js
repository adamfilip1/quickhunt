// All trees and bushes: grown once per variant, drawn instanced in three levels of detail. What level a tree gets depends on how big it is
// on SCREEN (distance x zoom), so a scope sees the near models far away. The last level is a card with pictures the game takes itself at load.
import * as THREE from 'three';
import { NOISE, LIGHT, WIND, LEAF_ALPHA } from './glsl.js';
import { growTree, growBush, MODEL_H, BARK } from './treegen.js';
import { TREE_SHAPE } from './map.js';

export const INST = /* glsl */`attribute vec4 iA, iB; vec3 turn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }\n`;
export const FADE = /* glsl */`varying vec2 vFade; void lodFade() { float k = ign(gl_FragCoord.xy); if (vFade.x >= 0. ? k > vFade.x : k <= -vFade.x) discard; }\n`;
const NEAR = /* glsl */`uniform float uNear; uniform vec4 uHole; void nearFade(vec3 p) { if (uNear > 0.) { float d = distance(p, cameraPosition); if (d < uNear && ign(gl_FragCoord.yx + 7.) > smoothstep(uNear * .55, uNear, d)) discard; }
  if (uHole.w > 0.) { vec3 h = p - uHole.xyz, c = normalize(cameraPosition - uHole.xyz); float d = length(h - c * clamp(dot(h, c), 0., 2.8)); if (d < uHole.w && ign(gl_FragCoord.yx + 3.) > mix(.14, 1., smoothstep(uHole.w * .55, uHole.w, d))) discard; } }\n`;

/** Lighting of leaves: soft from the front, glowing through when the sun is behind them. */
export const LEAF_LIGHT = /* glsl */`
vec3 leafLight(vec3 alb, vec3 N, vec3 V, vec3 P, float ao, float bias, float glow) {
  float above, vis = canopy(P, above); float sun = sunStatic(P, bias, above) * sunDynamic(P, .05); float nl = dot(N, uSunDir), front = clamp(nl * .72 + .28, 0., 1.), back = clamp(-nl * .6 + .4, 0., 1.) * (.35 + 1.5 * pow(max(dot(-V, uSunDir), 0.), 4.));
  vec3 through = alb * vec3(1.35, 1.55, .55) + alb.g * vec3(.10, .12, 0.); vec3 c = uSunCol * .31831 * sun * (alb * front + through * back * glow) * mix(.45, 1., ao) + alb * ambient(N, vis * mix(.55, 1., ao)) * ao;
  float nh = max(dot(N, normalize(uSunDir + V)), 0.); return c + uSunCol * sun * pow(nh, 22.) * .022 * ao + skyLight(vec3(0., 1., 0.)) * vis * ao * pow(1. - max(dot(N, V), 0.), 4.) * .02;
}
`;

const TREE_VERT = /* glsl */`
attribute vec4 aux; varying vec3 vP, vN; varying vec2 vUv; varying vec4 vAux; varying vec2 vFade; varying float vSeed;
${INST}${WIND}
uniform float uSway;
void main() { vec3 p = turn(position * iB.x, iA.w), w = iA.xyz + p; vN = turn(normal, iA.w); vUv = uv; vAux = aux; vFade = vec2(iB.z, iB.w); vSeed = iB.y;
  float f = position.y / 24.; vec2 g = uWind.xy * gust(iA.xz) * uWind.z; w.xz += g * f * f * (.16 + .07 * sin(uTime * 1.1 + iB.y * 6.28)) * uSway; w += windPush(w, aux.x * .16 * uSway, aux.y + iB.y);
  vP = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`;

const BARK_FRAG = /* glsl */`
precision highp sampler2DArray; varying vec3 vP, vN; varying vec2 vUv; varying vec4 vAux; varying float vSeed; uniform sampler2DArray uBC, uBD, uGC, uGD; uniform float uLayer; uniform vec4 uBarkMix; // moss, roughness offset, bump, albedo gain
${NOISE}${LIGHT}${FADE}
void main() { lodFade(); vec3 V = normalize(cameraPosition - vP), N0 = normalize(vN); vec2 uv = vUv + vec2(0., vSeed * 7.); vec4 c = texture(uBC, vec3(uv, uLayer)), d = texture(uBD, vec3(uv, uLayer));
  vec3 px = dFdx(vP), py = dFdy(vP); vec2 tx = dFdx(vUv), ty = dFdy(vUv); vec3 T = px * ty.y - py * tx.y, B = py * tx.x - px * ty.x; float sg = (tx.x * ty.y - tx.y * ty.x) < 0. ? -1. : 1.; T = normalize(T * sg - N0 * dot(T * sg, N0)); B = normalize(B * sg - N0 * dot(B * sg, N0));
  vec2 nm = (d.rg * 2. - 1.) * uBarkMix.z; float above, vis = canopy(vP, above);
  vec3 alb = c.rgb * uBarkMix.w * (.82 + .36 * vnoise(vP.xz * .7 + vP.y * .45 + vSeed * 40.)); float rough = d.b + uBarkMix.y, ao = d.a * vAux.z;
  // moss climbs from the ground, more on the side away from the sun
  float m = uBarkMix.x * smoothstep(.05, .95, exp(-max(above, 0.) * .55) * 1.15 + .42 * dot(N0.xz, -normalize(uSunDir.xz)) * exp(-max(above, 0.) * .16) + (fbm(vec2(vUv.x * 2.7 + vSeed * 9., vP.y * 1.1)) - .5) * 1.7 + (c.a - .5) * .5 - .34);
  if (m > .01) { vec2 mu = vec2(vUv.x * .84, vP.y / 1.25); vec4 mc = texture(uGC, vec3(mu, 4.)), md = texture(uGD, vec3(mu, 4.)); float k = smoothstep(.2, .7, m + (mc.a - .5) * .5); alb = mix(alb, mc.rgb * vec3(.86, .84, .72), k); nm = mix(nm, (md.rg * 2. - 1.) * 1.1, k); rough = mix(rough, .92, k); ao *= mix(1., md.a, k); }
  vec3 N = normalize(N0 + T * nm.x + B * nm.y); float sun = sunStatic(vP + N0 * .06, .12, above) * sunDynamic(vP + N0 * .02, .03) * smoothstep(-.02, .12, dot(N0, uSunDir)), nl = max(dot(N, uSunDir), 0.);
  vec3 o = alb * (uSunCol * (nl * sun * .31831) + ambient(N, vis) * ao) + sparkle(N, V, clamp(rough, .3, 1.), .035, sun, vis * ao); gl_FragColor = finish(o, vP, 1., 0.); }`;

const LEAF_FRAG = /* glsl */`
varying vec3 vP, vN; varying vec2 vUv; varying vec4 vAux; varying float vSeed; uniform sampler2D uLeaf; uniform vec3 uTintA, uTintB; uniform float uGlow;
${NOISE}${LIGHT}${FADE}${NEAR}${LEAF_ALPHA}${LEAF_LIGHT}
void main() { lodFade(); nearFade(vP); vec4 t = texture2D(uLeaf, vUv); float a = leafAlpha(t.a, vUv, vec2(2048., 1024.)); if (a < .04) discard; vec3 V = normalize(cameraPosition - vP), N = normalize(vN);
  vec3 alb = t.rgb * mix(uTintA, uTintB, clamp(vAux.w * .55 + vSeed * .45, 0., 1.)); gl_FragColor = finish(leafLight(alb, N, V, vP, vAux.z, .45, uGlow), vP, a, 0.); }`;

const DEPTH_FRAG = /* glsl */`varying vec2 vUv; varying vec2 vFade; uniform sampler2D uLeaf; uniform float uCut; void main() { if (uCut > 0. && texture2D(uLeaf, vUv).a < uCut) discard; gl_FragColor = vec4(gl_FragCoord.z, 1., 0., 1.); }`;

// Pictures of a tree from 8 sides. Two passes: colour (times its own shading) + coverage, then normal x, y + depth + coverage.
const BAKE_VERT = /* glsl */`attribute vec4 aux; uniform float uYaw; varying vec2 vUv; varying vec3 vN; varying vec4 vAux; varying float vD; uniform float uR; vec3 turn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
void main() { vec3 p = turn(position, -uYaw); vN = turn(normal, -uYaw); vUv = uv; vAux = aux; vD = p.z / uR; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
const BAKE_FRAG = /* glsl */`precision highp sampler2DArray; varying vec2 vUv; varying vec3 vN; varying vec4 vAux; varying float vD; uniform sampler2D uLeaf; uniform sampler2DArray uBC; uniform float uLayer, uPass, uGain; uniform vec3 uTintA, uTintB;
void main() { vec3 c; if (uLayer < 0.) { vec4 t = texture2D(uLeaf, vUv); if (t.a < .4) discard; c = t.rgb * mix(uTintA, uTintB, .55 * vAux.w + .22); } else c = texture(uBC, vec3(vUv, uLayer)).rgb * uGain; vec3 n = normalize(vN); if (uLayer >= 0. && n.z < 0.) discard; gl_FragColor = uPass < .5 ? vec4(c * mix(.35, 1., vAux.z), 1.) : vec4(n.xy * .5 + .5, (clamp(vD * .5 + .5, .01, .99) + (uLayer < 0. ? 0. : 1.)) * .5, 1.); }`; // depth in the lower half of the range for leaves, in the upper half for bark
const CARD_VERT = /* glsl */`
${INST}attribute vec3 iC; varying vec3 vP, vF0, vF1, vR; varying vec4 vU; varying float vMix, vSeed, vRad; varying vec2 vFade; uniform vec4 uAtlas; // columns, rows, tile frames, -
void main() { vec3 toC = cameraPosition - iA.xyz; float az = atan(toC.x, toC.z); vec3 F = vec3(sin(az), 0., cos(az)), Rr = vec3(cos(az), 0., -sin(az)); float a = (az - iA.w) / 6.2831853 * 8., f0 = floor(a), row = iC.z; vMix = a - f0; vFade = vec2(iB.z, iB.w); vSeed = iB.y;
  float w = iC.x * iB.x, h = iC.y * iB.x; vP = iA.xyz + Rr * (position.x * w) + vec3(0., (position.y * 1.04 - .02) * h, 0.); vR = F; vRad = w; vec2 q = vec2(position.x * .5 + .5, position.y); float m0 = mod(f0, 8.), m1 = mod(f0 + 1., 8.), c0 = m0 + 8. * mod(row, 2.), c1 = m1 + 8. * mod(row, 2.), r = floor(row * .5);
  vU = vec4((c0 + mix(.01, .99, q.x)) / uAtlas.x, (r + q.y) / uAtlas.y, (c1 + mix(.01, .99, q.x)) / uAtlas.x, (r + q.y) / uAtlas.y); float b0 = f0 / 8. * 6.2831853 + iA.w, b1 = (f0 + 1.) / 8. * 6.2831853 + iA.w; vF0 = vec3(sin(b0), b0, cos(b0)); vF1 = vec3(sin(b1), b1, cos(b1)); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`;
const CARD_FRAG = /* glsl */`
varying vec3 vP, vF0, vF1, vR; varying vec4 vU; varying float vMix, vSeed, vRad; uniform sampler2D uIC, uIN; uniform float uGlow; uniform vec4 uAtlas;
${NOISE}${LIGHT}${FADE}${NEAR}${LEAF_LIGHT}
vec3 basis(vec3 f, vec3 n) { vec3 F = vec3(f.x, 0., f.z), R = vec3(f.z, 0., -f.x); float nz = sqrt(max(0., 1. - dot(n.xy, n.xy))); return R * n.x + vec3(0., n.y, 0.) + F * nz; }
void main() { lodFade(); nearFade(vP); vec4 c = mix(texture2D(uIC, vU.xy), texture2D(uIC, vU.zw), vMix); float a = clamp((c.a - .30) / max(fwidth(c.a), .05) + .5, 0., 1.); if (a < .04) discard; vec4 n0 = texture2D(uIN, vU.xy), n1 = texture2D(uIN, vU.zw); vec4 n = mix(n0, n1, vMix); vec3 q0 = vec3(n0.xy / max(n0.a, .02) * 2. - 1., 0.), q1 = vec3(n1.xy / max(n1.a, .02) * 2. - 1., 0.); vec3 N = normalize(mix(basis(vF0, q0), basis(vF1, q1), vMix) + vec3(1e-4)); float z = clamp(n.z / max(n.a, .02), 0., 1.) * 2.; bool bark = z > 1.; float d = (bark ? z - 1. : z) * 2. - 1.;
  vec3 P = vP + vR * d * vRad, V = normalize(cameraPosition - vP), alb = c.rgb / max(c.a, .02) * (.86 + .28 * vSeed); vec3 o; if (bark) { float above, vis = canopy(P, above); o = alb * (uSunCol * (.31831 * max(dot(N, uSunDir), 0.) * sunStatic(P, .30, above)) + ambient(N, vis)); } else o = leafLight(alb, N, V, P, .92, .7, .75); gl_FragColor = finish(o, P, a, 0.); }`;

const LOOK = { // leaf tints (from, to), glow, bark: moss, roughness offset, bump, gain
  fir: { a: [0.40, 0.44, 0.52], b: [0.56, 0.60, 0.50], glow: 0.35, bark: [0.75, 0, 1.0, 1.0] }, beech: { a: [0.62, 0.60, 0.55], b: [0.98, 0.78, 0.50], glow: 0.95, bark: [0.85, -0.08, 0.8, 1.0] }, birch: { a: [0.40, 0.56, 0.42], b: [0.62, 0.60, 0.32], glow: 0.9, bark: [0.45, -0.1, 0.8, 0.95] },
  oak: { a: [0.62, 0.56, 0.60], b: [0.90, 0.66, 0.50], glow: 0.8, bark: [0.8, 0, 1.1, 1.0] }, dead: { a: [1, 1, 1], b: [1, 1, 1], glow: 0, bark: [0.7, 0, 1.0, 1.0] },
};
const BUSH_LOOK = [{ a: [0.42, 0.52, 0.5], b: [0.62, 0.60, 0.42], glow: 0.9 }, { a: [0.70, 0.66, 0.6], b: [1.15, 0.80, 0.5], glow: 0.9 }, { a: [0.30, 0.37, 0.44], b: [0.42, 0.50, 0.42], glow: 0.14 }, { a: [0.60, 0.60, 0.6], b: [1.0, 0.70, 0.5], glow: 0.8 }];
const VARIANTS = { fir: 3, beech: 3, birch: 2, oak: 2, dead: 2 }, hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export const toGeo = b => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(b.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(b.uv, 2)); if (b.aux) g.setAttribute('aux', new THREE.BufferAttribute(b.aux, 4, true)); g.setIndex(new THREE.BufferAttribute(b.idx, 1)); return g; };
/** Instanced copy of a geometry. Several meshes of one bin share the instance buffers. */
export function instanced(geo, iA, iB, iC) { const g = new THREE.InstancedBufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); g.setAttribute('iA', iA); g.setAttribute('iB', iB); if (iC) g.setAttribute('iC', iC); g.instanceCount = 0; return g; }
export const dyn = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };

/** Sorts things into visible bins by size on screen. items: { x, y, z, yaw, s, seed, tint, r (half width), h (height), v (variant) }. */
export class LodField {
  /** sets[v] = [ [ { geo, mat } ... ] per level ]; limits = effective distances where a level ends; far = last level's end. */
  constructor(items, sets, limits, group, order = 0, extra = false) {
    this.extra = extra;
    this.items = items; this.limits = limits; this.bins = sets.map((lv, v) => { const n = items.reduce((a, t) => a + (t.v === v ? 1 : 0), 0); return lv.map(meshes => { const iA = dyn(Math.max(1, n), 4), iB = dyn(Math.max(1, n), 4), iC = extra ? dyn(Math.max(1, n), 3) : null, ms = meshes.map(m => { const g = instanced(m.geo, iA, iB, iC), o = new THREE.Mesh(g, m.mat); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = m.order ?? order; group.add(o); return o; }); return { iA, iB, iC, ms, n: 0, items: [], tris: meshes.reduce((a, m) => a + m.geo.index.count / 3, 0) }; }); });
    this.band = 0.05; this.beyond = []; this.group = group;
  }
  static visible(P, t, pad = 0) { for (let i = 0; i < 6; i++) { const p = P[i].normal, d = p.x * t.x + p.y * (t.y + t.h * 0.5) + p.z * t.z + P[i].constant + (Math.abs(p.x) + Math.abs(p.z)) * (t.r + pad) + Math.abs(p.y) * (t.h * 0.5 + pad); if (d < 0) return false; } return true; }
  /** planes: frustum; k: zoom factor. Things past the last limit go to this.beyond with their fade. */
  bin(cam, planes, k, near = null) {
    const L = this.limits, B = this.band, n = L.length, C = cam.position; for (const v of this.bins) for (const b of v) b.items.length = 0; this.beyond.length = 0;
    for (const t of this.items) { const dx = t.x - C.x, dy = C.y - Math.min(Math.max(C.y, t.y), t.y + t.h), dz = t.z - C.z, dist = Math.sqrt(dx * dx + dy * dy + dz * dz); if (dist > t.r + 2 && !LodField.visible(planes, t)) continue; const e = Math.max(0, dist - t.r * 0.5) * k; t.e = e; let l = 0; while (l < n && e > L[l]) l++;
      t.f = 1; t.f2 = 0; if (l < n && e > L[l] * (1 - B)) { const f = (L[l] - e) / (L[l] * B); t.f = f; if (l + 1 < n) { this.bins[t.v][l].items.push(t, f); this.bins[t.v][l + 1].items.push(t, -f); } else { this.bins[t.v][l].items.push(t, f); this.beyond.push(t, -f); } } else if (l < n) this.bins[t.v][l].items.push(t, 1); else this.beyond.push(t, 1); }
    let tris = 0, calls = 0; for (const v of this.bins) for (const b of v) { const I = b.items, c = I.length / 2, A = b.iA.array, D = b.iB.array; for (let i = 0; i < c; i++) { const t = I[i * 2], o = i * 4; A[o] = t.x; A[o + 1] = t.y; A[o + 2] = t.z; A[o + 3] = t.yaw; D[o] = t.s; D[o + 1] = t.seed; D[o + 2] = I[i * 2 + 1]; D[o + 3] = t.tint || 0; if (b.iC) b.iC.array.set(t.ex, i * 3); } for (const m of b.ms) { m.geometry.instanceCount = c; m.visible = c > 0; if (c) calls++; } if (c) { b.iA.clearUpdateRanges(); b.iA.addUpdateRange(0, c * 4); b.iA.needsUpdate = true; b.iB.clearUpdateRanges(); b.iB.addUpdateRange(0, c * 4); b.iB.needsUpdate = true; if (b.iC) { b.iC.clearUpdateRanges(); b.iC.addUpdateRange(0, c * 3); b.iC.needsUpdate = true; } tris += c * b.tris; } } this.tris = tris; this.calls = calls;
  }
  dispose() { for (const v of this.bins) for (const b of v) for (const m of b.ms) { m.geometry.dispose(); } }
}

/** Builds every tree and bush. Returns { group, update(cam, planes, k), casters(scene), ... }. */
export function createTrees(renderer, fs, map, U, tex, q) {
  const group = new THREE.Group(), geos = [], mats = [], own = m => { mats.push(m); return m; }, sway = { value: 1 };
  const barkMat = (look, layer) => own(new THREE.ShaderMaterial({ uniforms: { ...U, uSway: sway, uBC: { value: tex.bark.color.texture }, uBD: { value: tex.bark.detail.texture }, uGC: { value: tex.ground.color.texture }, uGD: { value: tex.ground.detail.texture }, uLayer: { value: layer }, uBarkMix: { value: new THREE.Vector4(...look.bark) } }, vertexShader: TREE_VERT, fragmentShader: BARK_FRAG, defines: { WORLD_TAPS: q.taps } }));
  const leafMat = look => own(new THREE.ShaderMaterial({ uniforms: { ...U, uSway: sway, uLeaf: { value: tex.leaves.texture }, uTintA: { value: new THREE.Vector3(...look.a) }, uTintB: { value: new THREE.Vector3(...look.b) }, uGlow: { value: look.glow } }, vertexShader: TREE_VERT, fragmentShader: LEAF_FRAG, side: THREE.DoubleSide, alphaToCoverage: q.msaa > 0, defines: { WORLD_TAPS: Math.max(4, q.taps - 3) } }));
  const depthMat = cut => own(new THREE.ShaderMaterial({ uniforms: { ...U, uSway: { value: 0 }, uLeaf: { value: tex.leaves.texture }, uCut: { value: cut } }, vertexShader: TREE_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide }));
  // variants
  const kinds = ['fir', 'beech', 'birch', 'oak', 'dead'], vars = [], sets = []; for (const k of kinds) { const bm = barkMat(LOOK[k], BARK[k]), lm = LOOK[k].glow ? leafMat(LOOK[k]) : null; for (let i = 0; i < VARIANTS[k]; i++) { const lv = [0, 1, 2].map(l => { const T = growTree(k, 101 + i * 37, l), w = toGeo(T.wood), f = T.leaf && toGeo(T.leaf); geos.push(w); if (f) geos.push(f); return { w, f }; }); vars.push({ kind: k, lv }); sets.push([0, 1].map(l => [{ geo: lv[l].w, mat: bm, order: 1 }, ...(lv[l].f ? [{ geo: lv[l].f, mat: lm, order: 2 }] : [])])); } }
  const first = {}; vars.forEach((v, i) => { first[v.kind] ??= i; });
  const items = map.trees.map((t, i) => ({ x: t.x, y: t.y, z: t.z, yaw: t.yaw, s: t.h / MODEL_H[t.kind], seed: hash(i), tint: hash(i + 0.5), r: Math.max(t.crownR, t.r * 1.5), h: t.h, v: first[t.kind] + Math.floor(hash(i + 7.7) * VARIANTS[t.kind]), kind: t.kind }));
  const field = new LodField(items, sets, [q.lod0, q.lod1], group);
  // bushes
  const bsets = [], bkinds = Math.max(4, 1 + map.bushes.reduce((a, b) => Math.max(a, b.kind), 0)), bbm = barkMat({ bark: [0.3, 0, 1, 0.9] }, BARK.beech); for (let k = 0; k < bkinds; k++) for (let i = 0; i < 2; i++) { const look = BUSH_LOOK[k % 4], lm = i ? bsets[bsets.length - 1][0].at(-1).mat : leafMat(look); bsets.push([0, 1].map(l => { const T = growBush(k % 4, 11 + i * 13 + k, l), f = toGeo(T.leaf); geos.push(f); const r = []; if (T.wood.tris) { const w = toGeo(T.wood); geos.push(w); r.push({ geo: w, mat: bbm, order: 1 }); } r.push({ geo: f, mat: lm, order: 2 }); return r; })); }
  const bitems = map.bushes.map((b, i) => ({ x: b.x, y: b.y - 0.03, z: b.z, yaw: b.yaw, s: b.s, seed: hash(i + 900), tint: hash(i + 901), r: b.r, h: b.h, v: b.kind * 2 + (hash(i + 33) < 0.5 ? 0 : 1) })), bushes = new LodField(bitems, bsets, [q.lod0 * 1.1, q.bushFar], group);

  // ---- cards for far trees
  const cols = 16, rows = Math.ceil(vars.length / 2), tw = q.cardTile, th = tw * 2, mk = srgb => new THREE.WebGLRenderTarget(cols * tw, rows * th, { type: THREE.UnsignedByteType, depthBuffer: true, samples: 4, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 2, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace }), aC = mk(true), aN = mk(false), dims = vars.map(v => { const S = TREE_SHAPE[v.kind], H = MODEL_H[v.kind]; return [Math.max(S.cr * H * 1.0, H * 0.07), H]; });
  (function bake() {
    const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, 0, 0.1, 100), u = { uYaw: { value: 0 }, uR: { value: 1 }, uLeaf: { value: tex.leaves.texture }, uBC: { value: tex.bark.color.texture }, uLayer: { value: -1 }, uPass: { value: 0 }, uGain: { value: 1 }, uTintA: { value: new THREE.Vector3() }, uTintB: { value: new THREE.Vector3() } }, mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: BAKE_VERT, fragmentShader: BAKE_FRAG, side: THREE.DoubleSide }), m = new THREE.Mesh(undefined, mat); m.frustumCulled = false; s.add(m); const auto = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.autoClear = false; renderer.setClearColor(0, 0);
    [aC, aN].forEach((rt, pass) => { renderer.setRenderTarget(rt); renderer.clear(); u.uPass.value = pass; vars.forEach((v, i) => { const [w, h] = dims[i], look = LOOK[v.kind]; cam.left = -w; cam.right = w; cam.bottom = -0.02 * h; cam.top = 1.02 * h; cam.position.set(0, 0, 40); cam.updateProjectionMatrix(); u.uR.value = w; u.uTintA.value.fromArray(look.a); u.uTintB.value.fromArray(look.b); u.uGain.value = look.bark[3];
      for (let f = 0; f < 8; f++) { rt.viewport.set((f + 8 * (i % 2)) * tw, Math.floor(i / 2) * th, tw, th); rt.scissor.copy(rt.viewport); rt.scissorTest = true; renderer.setRenderTarget(rt); u.uYaw.value = f / 8 * Math.PI * 2; for (const part of ['w', 'f']) { const g = v.lv[q.cardLod][part]; if (!g) continue; m.geometry = g; u.uLayer.value = part === 'w' ? BARK[v.kind] : -1; if (i === vars.length - 1 && f === 7 && (part === 'f' || !v.lv[0].f)) rt.texture.generateMipmaps = true; mat.uniformsNeedUpdate = true; renderer.render(s, cam); } } }); rt.viewport.set(0, 0, cols * tw, rows * th); rt.scissor.copy(rt.viewport); rt.scissorTest = false; });
    renderer.setRenderTarget(null); renderer.autoClear = auto; renderer.setClearColor(cc, ca); mat.dispose();
  })();
  const nT = items.length, cA = dyn(nT, 4), cB = dyn(nT, 4), cC = dyn(nT, 3), quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); const cg = instanced(quad, cA, cB, cC), cardMat = own(new THREE.ShaderMaterial({ uniforms: { ...U, uIC: { value: aC.texture }, uIN: { value: aN.texture }, uAtlas: { value: new THREE.Vector4(cols, rows, 8, 0) } }, vertexShader: CARD_VERT, fragmentShader: CARD_FRAG, alphaToCoverage: q.msaa > 0, side: THREE.DoubleSide, defines: { WORLD_TAPS: 4 } })), cards = new THREE.Mesh(cg, cardMat); cards.frustumCulled = false; cards.renderOrder = 3; group.add(cards); let far = [];
  return { group, field, bushes, items, sway, atlas: [aC, aN], cards,
    update(cam, planes, k) {
      field.bin(cam, planes, k); bushes.bin(cam, planes, k); const Y = field.beyond, n = Y.length / 2; far.length = n; for (let i = 0; i < n; i++) far[i] = i; if (n < 1800) far.sort((a, b) => Y[a * 2].e - Y[b * 2].e); const A = cA.array, B = cB.array, C = cC.array;
      for (let j = 0; j < n; j++) { const i = far[j], t = Y[i * 2], o = j * 4, d = dims[t.v]; A[o] = t.x; A[o + 1] = t.y; A[o + 2] = t.z; A[o + 3] = t.yaw; B[o] = t.s; B[o + 1] = t.seed; B[o + 2] = Y[i * 2 + 1]; B[o + 3] = t.tint; C[j * 3] = d[0]; C[j * 3 + 1] = d[1]; C[j * 3 + 2] = t.v; } cg.instanceCount = n; cards.visible = n > 0; if (n) for (const a of [cA, cB, cC]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
      this.tris = field.tris + bushes.tris + n * 2; this.calls = field.calls + bushes.calls + 1;
    },
    /** Adds depth-only copies of everything that can throw a shadow into the static map. near: within this radius the 1k models are used, further out the 200 triangle ones. */
    casters(scene, near = 95, radius = 215) {
      const dw = depthMat(0), dl = depthMat(0.35), sun = U.uSunDir.value, h = Math.hypot(sun.x, sun.z), sx = sun.x / h, sz = sun.z / h, out = []; const add = (list, geo, mat) => { if (!list.length || !geo) return; const iA = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4), iB = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4); list.forEach((t, i) => { iA.setXYZW(i, t.x, t.y, t.z, t.yaw); iB.setXYZW(i, t.s, t.seed, 1, 0); }); const g = instanced(geo, iA, iB); g.instanceCount = list.length; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; scene.add(m); out.push(g); };
      vars.forEach((v, i) => { const N = [], F = []; for (const t of items) if (t.v === i) { const along = t.x * sx + t.z * sz, side = Math.abs(t.x * sz - t.z * sx); if (side > 125 || along < -120 || along > radius) continue; (Math.hypot(t.x, t.z) < near ? N : F).push(t); } for (const [list, l] of [[N, q.shadowLod], [F, 2]]) { add(list, v.lv[l].w, dw); add(list, v.lv[l].f, dl); } });
      bsets.forEach((s, i) => { const L = bitems.filter(t => t.v === i && Math.hypot(t.x, t.z) < 112); add(L, s[0].at(-1).geo, dl); }); return () => out.forEach(g => g.dispose());
    },
    dispose() { field.dispose(); bushes.dispose(); geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose()); cg.dispose(); quad.dispose(); aC.dispose(); aN.dispose(); } };
}
