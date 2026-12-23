// Grass, ferns, herbs, loose leaves and sticks. The ground is a grid of 4 m cells; a cell is drawn by one instance of a ready-made patch of plants,
// and the vertex shader puts every plant on the terrain, thins it by the map's ground data and bends it. The CPU only picks cells,
// by size on screen, so whatever the scope looks at has full detail.
import * as THREE from 'three';
import { NOISE, LIGHT, WIND, LEAF_ALPHA } from './glsl.js';
import { LEAF_LIGHT, LodField } from './trees.js';
import { meshFrom } from './assets.js';
import { rng } from './map.js';

const CELL = 4, HALF = 112;
const PLACE = /* glsl */`
attribute vec4 aRoot, iCell; uniform sampler2D uHgt, uW0, uW1, uGround; uniform vec4 uWRect, uRange; uniform float uZoom; uniform int uKind;
float hgt(vec2 p, out vec2 grad) { vec2 g = (p + 112.) * 2., i = floor(g), f = g - i; ivec2 k = clamp(ivec2(i), ivec2(0), ivec2(447)); float a = texelFetch(uHgt, k, 0).r, b = texelFetch(uHgt, k + ivec2(1, 0), 0).r, c = texelFetch(uHgt, k + ivec2(0, 1), 0).r, d = texelFetch(uHgt, k + ivec2(1, 1), 0).r; grad = vec2(mix(b - a, d - c, f.y), mix(c - a, d - b, f.x)) * 2.; return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
/** Finds the plant's root. Returns how much of it grows here (0 = nothing), tall = map height of tall grass in metres. */
float place(out vec3 root, out vec2 grad, out float tall, out vec4 rnd) {
  vec2 q = aRoot.xy; if (iCell.z > 2.5) q = vec2(q.y, 1. - q.x); else if (iCell.z > 1.5) q = 1. - q; else if (iCell.z > .5) q = vec2(1. - q.y, q.x); vec2 p = iCell.xy + q * ${CELL}.; float y = hgt(p, grad); root = vec3(p.x, y, p.y); rnd = vec4(h32(p * 7.31), aRoot.z);
  vec2 u = (p - uWRect.xy) * uWRect.zw; vec4 a = textureLod(uW0, u, 0.), b = textureLod(uW1, u, 0.); float vis = textureLod(uGround, u, 0.).r, n = vnoise(p * .19 + 3.), m = vnoise(p * .55 + 8.), d = 0.; tall = b.b * 1.2; float dry = 1. - smoothstep(.25, .7, a.a);
  if (uKind == 0) { d = clamp(tall * 1.5 + a.b * (.30 + .75 * m) + (a.r * .16 + b.r * .25 + a.g * .05) * smoothstep(.38, .70, m), 0., 1.) * dry + b.a * .25 * smoothstep(.5, .7, m) * step(a.a, .6); }
  else if (uKind == 1) d = (a.r + a.g * .8 + b.r * .4) * (1. - a.b) * dry * smoothstep(.95, .40, vis) * smoothstep(.40, .56, n) * (1. - smoothstep(.02, .10, tall));
  else if (uKind == 2) d = (b.r * .8 + b.a * .6 + a.b * .25 + a.r * .18) * dry * smoothstep(.40, .60, m);
  else if (uKind == 3) d = (a.b * .55 + b.a * .5) * dry * smoothstep(.45, .7, n);
  else if (uKind == 4) d = clamp(b.a * 1.2 + a.b * .2, 0., 1.) * dry * smoothstep(.52, .70, 1. - n);
  else if (uKind == 5) d = (a.g + b.r * .3 + a.r * .30 * smoothstep(.5, .7, 1. - n)) * (1. - a.b) * dry * smoothstep(.42, .60, m);
  else if (uKind == 6) d = clamp(a.r * 1.1 + a.g * .25 + a.b * .35 + a.a * .3, 0., 1.) * (.35 + .65 * m);
  else d = (a.r + a.g) * .55 + .08;
  float e = distance(cameraPosition, root) * uZoom, r = aRoot.w, k = 1.; if (uRange.x > 0. && r > smoothstep(uRange.x * .78, uRange.x, e)) k = 0.; float o = smoothstep(uRange.y, uRange.y * .74, e); if (r > o) k = 0.; return aRoot.z < d ? k : 0.; }
`;
const VERT = /* glsl */`varying vec3 vP, vN; varying vec2 vUv; varying vec4 vC;
${NOISE}${WIND}${PLACE}
uniform vec4 uSize; // from, to, wind, lean with the ground
#ifdef BLADE
attribute vec4 aBlade; // angle, lean, height, width and side
void main() { vec3 root; vec2 g; float tall; vec4 r; float on = place(root, g, tall, r); if (on <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float t = position.y, h = max(tall * (.62 + .50 * r.x), .09 + .20 * r.x * r.x) * aBlade.z, a = aBlade.x + r.y * 6.283; vec2 d = vec2(cos(a), sin(a)); float lean = aBlade.y * (.55 + .6 * r.z) + .12; vec3 w = root + vec3(d.x, 0., d.y) * (position.x + lean * h * t * t) + vec3(0., h * t * (1. - .30 * lean * t) - .02, 0.); vec2 s = vec2(-d.y, d.x); float wd = position.z * (.55 + .45 * min(h * 2.2, 1.)); w.xz += s * wd; w.y += dot(g, w.xz - root.xz);
  w += windPush(w, t * t * h * .34, r.x) + bendAway(root, t * h * .95); vN = normalize(vec3(-g.x, 1., -g.y) * .9 + vec3(d.x, .25, d.y) * -.45 + vec3(s.x, 0., s.y) * sign(position.z) * .35); vUv = vec2(t, r.z); vC = vec4(r.x, r.y, clamp(tall * 1.4, 0., 1.), aBlade.z); vP = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }
#else
void main() { vec3 root; vec2 g; float tall; vec4 r; float on = place(root, g, tall, r); if (on <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float sc = mix(uSize.x, uSize.y, r.x), a = r.y * 6.2831853, c = cos(a), s = sin(a); vec3 p = position * sc, n = normal; if (uKind == 6) { float q = (r.z - .5) * 1.1, cq = cos(q), sq = sin(q); p = vec3(p.x, cq * p.y - sq * p.z, sq * p.y + cq * p.z); n = vec3(n.x, cq * n.y - sq * n.z, sq * n.y + cq * n.z); p.y += .012 + .018 * r.x; }
  p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); n = vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x); vec3 w = root + p; w.y += dot(g, p.xz) * uSize.w; float t = clamp(position.y * sc * 1.6, 0., 1.); w += windPush(w, t * uSize.z, r.x) + bendAway(root, t * .6 * step(.01, uSize.z));
  vUv = uv; if (uKind == 6) vUv = vec2((uv.x + floor(r.z * 3.99)) * .0625 + .75, 1. - (uv.y * .25 + .5 + .25 * step(.62, r.x))); vN = normalize(n + vec3(-g.x, 0., -g.y) * .6); vC = vec4(r.x, r.y, clamp(position.y * sc * 3., 0., 1.), r.z); vP = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }
#endif
`;
const FRAG = /* glsl */`varying vec3 vP, vN; varying vec2 vUv; varying vec4 vC; uniform sampler2D uAtlas; uniform vec3 uGain; uniform float uGlowK; uniform vec4 uFlat; uniform float uSoft;
${NOISE}${LIGHT}${LEAF_ALPHA}${LEAF_LIGHT}
void main() { vec3 V = normalize(cameraPosition - vP), N = normalize(vN); float a = 1.; vec3 alb; float ao;
#ifdef BLADE
  float t = vUv.x; vec3 green = mix(vec3(.040, .062, .014), vec3(.115, .150, .036), t), straw = mix(vec3(.085, .068, .032), vec3(.265, .215, .105), t); alb = mix(green, straw, smoothstep(.45, .75, vC.y * .6 + vC.z * .28 + .30 * vUv.y - .05)) * (.75 + .5 * vC.x); ao = mix(.28, 1., smoothstep(0., .75, t));
#else
  if (uFlat.a > .5) { alb = uFlat.rgb * (.6 + .8 * vnoise(vP.xz * 40. + vP.y * 60.)); ao = .8; if (dot(N, V) < 0.) N = -N; }
  else { vec4 c = texture2D(uAtlas, vUv); a = leafAlpha(c.a, vUv, vec2(2048., 1024.)); if (a < .04) discard; if (dot(N, V) < 0.) N = -N; N = normalize(N + vec3(0., .55, 0.)); alb = c.rgb * uGain * (.75 + .5 * vC.x); ao = uSoft > .5 ? .92 : mix(.40, 1., vC.z); }
#endif
  gl_FragColor = finish(leafLight(alb, N, V, vP, ao, .05, uGlowK), vP, a, 0.); }`;

/** Patch of `n` copies of a mesh (or grass blades) scattered over the unit cell. Equal seeds give equal roots, so levels of detail replace each other plant by plant. */
function patch(n, seed, make) { const R = rng(seed), P = [], N = [], U = [], O = [], B = [], I = [], side = Math.ceil(Math.sqrt(n)); let c = 0; const order = Array.from({ length: side * side }, (_, i) => i).sort((a, b) => (a * 7919 % 1009) - (b * 7919 % 1009)).slice(0, n); for (const i of order) { const x = ((i % side) + 0.1 + R() * 0.8) / side, z = (Math.floor(i / side) + 0.1 + R() * 0.8) / side, m = make(R), base = P.length / 3, r1 = (c + 0.5) / n, r2 = R(); c++; for (let k = 0; k < m.pos.length; k += 3) { P.push(m.pos[k], m.pos[k + 1], m.pos[k + 2]); O.push(x, z, r1, r2); if (m.nor) N.push(m.nor[k], m.nor[k + 1], m.nor[k + 2]); if (m.uv) U.push(m.uv[k / 3 * 2], m.uv[k / 3 * 2 + 1]); if (m.blade) B.push(...m.blade.slice(k / 3 * 4, k / 3 * 4 + 4)); } for (const q of m.idx) I.push(base + q); }
  const g = new THREE.InstancedBufferGeometry(), at = (k, a, s) => a.length && g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), s)); at('position', P, 3); at('normal', N, 3); at('uv', U, 2); at('aRoot', O, 4); at('aBlade', B, 4); g.setIndex(new THREE.BufferAttribute(P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1)); return g; }
/** One tuft: `count` blades of `seg` segments. */
const tuft = (count, seg, width, spread) => R => { const pos = [], blade = [], idx = []; for (let b = 0; b < count; b++) { const a = R() * 6.283, lean = 0.15 + R() * 0.85, h = 0.55 + R() * 0.55, off = R() * spread, w = width * (0.7 + R() * 0.6), base = pos.length / 3; for (let s = 0; s <= seg; s++) { const t = s / seg, ww = w * (1 - t * t * 0.92); if (s === seg) { pos.push(off, 1, 0); blade.push(a, lean, h, 0); } else { pos.push(off, t, -ww, off, t, ww); blade.push(a, lean, h, 0, a, lean, h, 0); } } for (let s = 0; s < seg - 1; s++) { const k = base + s * 2; idx.push(k, k + 1, k + 3, k, k + 3, k + 2); } const k = base + (seg - 1) * 2; idx.push(k, k + 1, k + 2); } return { pos, blade, idx }; };
const block = g => () => ({ pos: g.attributes.position.array, nor: g.attributes.normal.array, uv: g.attributes.uv.array, idx: g.index.array });
function leafMesh() { const pos = [], nor = [], uv = [], idx = [], W = 0.024, L = 0.036; for (let j = 0; j <= 1; j++) for (let i = 0; i <= 2; i++) { const x = (i - 1) * W, z = (j * 2 - 1) * L; pos.push(x, Math.abs(i - 1) * 0.013 + j * 0.008, z); nor.push(-(i - 1) * 0.45, 1, -0.1); uv.push(i / 2 * 0.98 + 0.01, j * 0.98 + 0.01); } for (let j = 0; j < 1; j++) for (let i = 0; i < 2; i++) { const a = j * 3 + i; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); } return () => ({ pos, nor, uv, idx }); }

/** Builds all cover layers. */
export function createCover(map, U, G, atlas, json, q) {
  const group = new THREE.Group(), layers = [], zoom = { value: 1 }, uni = { ...U, uHgt: { value: G.height }, uW0: { value: G.w0 }, uW1: { value: G.w1 }, uWRect: { value: G.rect }, uAtlas: { value: atlas.texture }, uZoom: zoom }, M = {}; for (const k in json) M[k] = meshFrom(json[k]); const n = q.coverNear, m = q.coverMid, f = q.coverFar, D = q.grass, taps = Math.max(4, q.taps - 4);
  const add = (kind, geo, from, to, o = {}) => { if (to <= 0) { geo.dispose(); return; } const it = new THREE.InstancedBufferAttribute(new Float32Array(3600 * 4), 4); it.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iCell', it); geo.instanceCount = 0; const mat = new THREE.ShaderMaterial({ uniforms: { ...uni, uKind: { value: kind }, uRange: { value: new THREE.Vector4(from, to, 0, 0) }, uSize: { value: new THREE.Vector4(...(o.size || [1, 1, 0, 1])) }, uGain: { value: new THREE.Vector3(...(o.gain || [1, 1, 1])) }, uGlowK: { value: o.glow ?? 0.8 }, uFlat: { value: new THREE.Vector4(...(o.flat || [0, 0, 0, 0])) }, uSoft: { value: kind === 6 ? 1 : 0 } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, alphaToCoverage: q.msaa > 0 && !o.blade && !o.flat, defines: { WORLD_TAPS: taps, ...(o.blade ? { BLADE: 1 } : {}) } }), mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 2.5; group.add(mesh); layers.push({ kind, from, to, it, geo, mesh, n: 0, tris: geo.index.count / 3 }); };
  const K = Math.round(170 * D); add(0, patch(K, 5, tuft(8, 3, 0.0036, 0.05)), 0, n, { blade: 1 }); add(0, patch(K, 5, tuft(6, 2, 0.0058, 0.06)), n, m, { blade: 1 }); add(0, patch(Math.round(K * 0.6), 5, tuft(5, 1, 0.015, 0.12)), m, f, { blade: 1 });
  const fern = { size: [0.55, 0.95, 0.10, 1], gain: [0.95, 1.05, 0.9], glow: 0.9 }; add(1, patch(5, 9, block(M.fern_a)), 0, f, fern); add(1, patch(5, 12, block(M.fern_b)), 0, f, fern);
  add(2, patch(5, 14, block(M.celandine_a)), 0, n, { size: [0.7, 1.2, 0.05, 1], gain: [0.55, 0.62, 0.6] }); add(3, patch(3, 15, block(M.dock)), 0, n * 1.1, { size: [1.6, 2.6, 0.03, 1], gain: [0.85, 0.95, 0.9] }); add(4, patch(4, 16, block(M.nettle)), 0, n * 1.2, { size: [1.8, 3.0, 0.12, 0.3], gain: [0.75, 0.85, 0.8] }); add(5, patch(3, 17, block(M.bilberry)), 0, n, { size: [1.2, 1.9, 0.05, 1], gain: [0.42, 0.55, 0.42] });
  add(6, patch(Math.round(210 * D), 21, leafMesh()), 0, n * 1.5, { size: [0.8, 1.45, 0, 1], gain: [0.78, 0.72, 0.68], glow: 0.35 }); add(7, patch(3, 25, block(M.branch_b)), 0, m, { size: [0.5, 1.3, 0, 1], flat: [0.085, 0.066, 0.048, 1] }); add(7, patch(1, 27, block(M.trunk)), 0, m * 1.4, { size: [0.35, 0.8, 0, 1], flat: [0.095, 0.075, 0.055, 1] });
  // cells: which plants can occur at all
  const W = G.weights, cells = [], hash = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x); }; for (let z = -HALF; z < HALF; z += CELL) for (let x = -HALF; x < HALF; x += CELL) { let lo = 1e9, hi = -1e9, a = [0, 0, 0, 0, 0, 0, 0, 0]; for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) { const px = x + i * 0.5, pz = z + j * 0.5; const y = map.heightAt(px, pz); lo = Math.min(lo, y); hi = Math.max(hi, y); const k = (Math.min(W.N - 1, Math.floor((pz + W.S / 2) / 0.5)) * W.N + Math.min(W.N - 1, Math.floor((px + W.S / 2) / 0.5))) * 4; for (let c = 0; c < 4; c++) { a[c] = Math.max(a[c], W.w0[k + c] / 255); a[c + 4] = Math.max(a[c + 4], W.w1[k + c] / 255); } } const can = [a[2] + a[6] + a[4] * 0.3 + a[7] > 0.08, a[0] + a[1] > 0.2, a[4] + a[7] > 0.15, a[2] + a[7] > 0.2, a[7] > 0.15 || a[2] > 0.5, a[1] > 0.2, a[0] + a[1] + a[2] > 0.1, a[0] + a[1] > 0.1]; cells.push({ x: x + CELL / 2, z: z + CELL / 2, y: lo - 0.1, h: hi - lo + 1.0, r: CELL / 2 + 0.5, can, ox: x, oz: z, turn: Math.floor(hash(x, z) * 4) }); }
  return { group, layers, zoom, tris: 0, calls: 0,
    update(cam, planes, k) { zoom.value = k; for (const L of layers) L.n = 0; const C = cam.position, max = Math.max(f, m * 1.4) / k; for (const c of cells) { const dx = c.x - C.x, dz = c.z - C.z, dy = Math.max(0, C.y - c.y - c.h, c.y - C.y), d = Math.sqrt(dx * dx + dz * dz + dy * dy); if (d - 3 > max || !LodField.visible(planes, c)) continue; const e0 = Math.max(0, d - 3.4) * k, e1 = (d + 3.4) * k; for (const L of layers) if (c.can[L.kind] && e0 < L.to && e1 > L.from * 0.78 && L.n < 3600) L.it.setXYZW(L.n++, c.ox, c.oz, c.turn, 0); }
      this.tris = 0; this.calls = 0; for (const L of layers) { L.geo.instanceCount = L.n; L.mesh.visible = L.n > 0; if (L.n) { L.it.clearUpdateRanges(); L.it.addUpdateRange(0, L.n * 4); L.it.needsUpdate = true; this.tris += L.n * L.tris; this.calls++; } } },
    dispose() { for (const L of layers) { L.geo.dispose(); L.mesh.material.dispose(); } for (const k in M) M[k].dispose(); } };
}
