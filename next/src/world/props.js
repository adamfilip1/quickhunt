// Boulders, fallen trunks, stumps and the pond. Their size and place come from the map, because they stop bullets.
import * as THREE from 'three';
import { NOISE, LIGHT } from './glsl.js';
import { LodField, INST, FADE, toGeo, instanced } from './trees.js';
import { meshFrom } from './assets.js';
import { growLog, BARK } from './treegen.js';
import { rng, noise } from './map.js';

const hash = n => { const x = Math.sin(n * 91.7 + 17.3) * 43758.5453; return x - Math.floor(x); };
const n3 = (x, y, z, s) => (noise(x + z * 0.71, y - z * 0.53, s) + noise(y + x * 0.37, z + 3.1 - x * 0.61, s + 1) + noise(z - y * 0.43, x + 7.7 + y * 0.29, s + 2)) / 3 - 0.5;

/** A boulder made by cutting a ball with planes and roughening it. Mean radius 1. */
function makeRock(seed, detail, flat) {
  const R = rng(seed), g = new THREE.IcosahedronGeometry(1, detail).toNonIndexed ? new THREE.IcosahedronGeometry(1, detail) : null, p = g.attributes.position, cuts = []; for (let i = 0; i < 11; i++) { const a = R() * 6.283, y = R() * 2 - 1, r = Math.sqrt(1 - y * y); cuts.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.66 + R() * 0.26]); } if (flat) cuts.push([0.08, 0.99, 0.05, 0.62], [-0.05, -1, 0, 0.6]);
  const seen = new Map(), P = [], idx = []; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 5000)).join(); if (!seen.has(k)) { seen.set(k, P.length / 3); let x = p.getX(i), y = p.getY(i), z = p.getZ(i); for (const [a, b, c, d] of cuts) { const q = x * a + y * b + z * c - d; if (q > 0) { const s = q * 0.86; x -= a * s; y -= b * s; z -= c * s; } } const l = Math.sqrt(x * x + y * y + z * z), f = 1 + 0.26 * n3(x * 1.3, y * 1.3, z * 1.3, seed) + 0.13 * n3(x * 3.1, y * 3.1, z * 3.1, seed + 5) + 0.06 * n3(x * 7.3, y * 7.3, z * 7.3, seed + 9) + (detail > 8 ? 0.035 * n3(x * 15, y * 15, z * 15, seed + 13) : 0); P.push(x * f, y * f, z * f); } idx.push(seen.get(k)); }
  let m = 0; for (let i = 0; i < P.length; i += 3) m += Math.hypot(P[i], P[i + 1], P[i + 2]); m /= P.length / 3; const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P.map(v => v / m)), 3)); o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); o.setIndex(idx); o.computeVertexNormals(); g.dispose(); return o;
}
/** Centre the scan and scale each axis so that its mean radius is 1. */
function unitScan(g) { g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).multiplyScalar(0.5), p = g.attributes.position; let m = 0; for (let i = 0; i < p.count; i++) { p.setXYZ(i, (p.getX(i) - c.x) / s.x, (p.getY(i) - c.y) / s.y, (p.getZ(i) - c.z) / s.z); m += Math.hypot(p.getX(i), p.getY(i), p.getZ(i)); } m /= p.count; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) / m, p.getY(i) / m, p.getZ(i) / m); g.computeVertexNormals(); return g; }

/** The four stones, each in three levels of detail. tools/stones.mjs measures the finest ones: that is what stops animals and bullets (stone.js). */
export const stoneShapes = rockJson => [['l0', 'l1', 'l2'].map(k => unitScan(meshFrom(rockJson[k]))), [13, 6, 2].map(d => makeRock(7, d, true)), [13, 6, 2].map(d => makeRock(21, d, false)), [13, 6, 2].map(d => makeRock(55, d, false))];

/** Trunk piece with sawn or broken ends. aux.w = 1 marks the end faces. kind 'log': along +z 0..1; 'stump': along +y 0..1 with roots. */
function withEnds(geo, kind, seed, lod) {
  const R = rng(seed), S = lod ? 10 : 22, P = [...geo.pos], N = [...geo.nor], U = [...geo.uv], A = [...geo.aux], I = [...geo.idx]; const face = (z, dir) => { const c0 = P.length / 3, rings = lod ? 2 : 5; for (let r = 0; r <= rings; r++) for (let k = 0; k < S; k++) { const a = k / S * 6.28318, q = r / rings, rough = kind === 'log' ? (R() - 0.5) * 0.02 * (r < rings ? 1 : 0) : 0, x = Math.cos(a) * q * 0.985, y = Math.sin(a) * q * 0.985; if (kind === 'log') { P.push(x, y, z + dir * rough); N.push(0, 0, dir); } else { P.push(x, z + (R() - 0.5) * 0.03, y); N.push(0, 1, 0); } U.push(x, y); A.push(0, 0, 255, 255); } for (let r = 0; r < rings; r++) for (let k = 0; k < S; k++) { const a = c0 + r * S + k, b = c0 + r * S + (k + 1) % S, c = a + S, d = b + S; if ((dir > 0) !== (kind !== 'log')) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c); } };
  if (kind === 'log') { face(0, -1); face(1, 1); } else face(1, 1); return { pos: new Float32Array(P), nor: new Float32Array(N), uv: new Float32Array(U), aux: new Uint8Array(A), idx: P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I) };
}
function stumpGeo(seed, lod) { const R = rng(seed), S = lod ? 12 : 26, rows = lod ? [0, 0.35, 1] : [-0.25, 0, 0.08, 0.18, 0.32, 0.55, 0.8, 1], P = [], N = [], U = [], A = [], I = [], n = 4 + Math.floor(R() * 2), ph = R() * 6; rows.forEach((y, j) => { for (let k = 0; k <= S; k++) { const a = k / S * 6.28318, fl = Math.exp(-Math.max(0, y) * 5.5), r = 1 + fl * (0.18 + 0.42 * Math.pow(0.5 + 0.5 * Math.cos(a * n + ph), 2)) + 0.03 * Math.sin(a * 5 + y * 3); P.push(Math.cos(a) * r, y, Math.sin(a) * r); N.push(Math.cos(a), 0.25 * fl, Math.sin(a)); U.push(k / S * 3, y); A.push(0, 0, 90 + 165 * Math.min(1, Math.max(0, y) * 5), 0); } }); for (let j = 0; j + 1 < rows.length; j++) for (let k = 0; k < S; k++) { const a = j * (S + 1) + k, b = a + S + 1; I.push(a, b, b + 1, a, b + 1, a + 1); } return withEnds({ pos: P, nor: N, uv: U, aux: A, idx: I }, 'stump', seed, lod); }

const VERT = /* glsl */`
${INST}attribute vec3 iC; varying vec3 vP, vN, vL, vLN; varying vec2 vUv, vFade; varying vec4 vAux; varying float vSeed, vTint;
#ifndef ROCK
attribute vec4 aux;
#endif
void main() { vUv = uv; vFade = vec2(iB.z, iB.w); vSeed = iB.y; vTint = iB.w; vec3 p, n;
#ifdef ROCK
  p = position * iC; n = normalize(normal / iC); vAux = vec4(0., 0., 1., 0.); vL = p; vLN = n;
#endif
#ifdef LOG
  p = vec3(position.xy * iC.x, position.z * iC.z); n = normal; float cp = cos(iC.y), sp = sin(iC.y); p = vec3(p.x, cp * p.y + sp * p.z, cp * p.z - sp * p.y); n = vec3(n.x, cp * n.y + sp * n.z, cp * n.z - sp * n.y); vAux = aux; vL = position; vLN = normal; if (aux.w < .5) vUv = vec2(uv.x, position.z * iC.z / 1.05);
#endif
#ifdef STUMP
  p = position * vec3(iC.x, iC.y, iC.x); n = normalize(normal); vAux = aux; vL = position; vLN = normal; if (aux.w < .5) vUv = vec2(uv.x, position.y * iC.y / 1.05);
#endif
  vP = iA.xyz + turn(p, iA.w); vN = turn(n, iA.w); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`;
const FRAG = /* glsl */`
precision highp sampler2DArray; varying vec3 vP, vN, vL, vLN; varying vec2 vUv; varying vec4 vAux; varying float vSeed, vTint; uniform sampler2DArray uGC, uGD, uBC, uBD, uPC, uPD;
${NOISE}${LIGHT}${FADE}
void main() { lodFade(); vec3 V = normalize(cameraPosition - vP), N0 = normalize(vN), N = N0; vec3 alb; float rough, ao = 1., h = .5, above, vis = canopy(vP, above);
#ifdef ROCK
  vec3 L = vL + vSeed * 13., an = pow(abs(normalize(vLN)), vec3(5.)); an /= an.x + an.y + an.z; float ts = 1. / 2.2; vec4 cx = texture(uGC, vec3(L.zy * ts, 5.)), cy = texture(uGC, vec3(L.xz * ts, 5.)), cz = texture(uGC, vec3(L.xy * ts, 5.)), dx = texture(uGD, vec3(L.zy * ts, 5.)), dy = texture(uGD, vec3(L.xz * ts, 5.)), dz = texture(uGD, vec3(L.xy * ts, 5.));
  vec4 c = cx * an.x + cy * an.y + cz * an.z, d = dx * an.x + dy * an.y + dz * an.z; vec3 q = vec3(0.); q.zy += (dx.rg * 2. - 1.) * an.x; q.xz += (dy.rg * 2. - 1.) * an.y; q.xy += (dz.rg * 2. - 1.) * an.z; N = normalize(N0 + q * .9); alb = c.rgb * mix(vec3(.62, .60, .58), vec3(.90, .86, .78), vTint); rough = d.b; ao = d.a; h = c.a;
#ifdef SCAN
  vec4 sc = texture(uPC, vec3(vUv, 0.)), sd = texture(uPD, vec3(vUv, 0.)); vec3 px = dFdx(vP), py = dFdy(vP); vec2 tx = dFdx(vUv), ty = dFdy(vUv); vec3 T = px * ty.y - py * tx.y, B = py * tx.x - px * ty.x; float sg = (tx.x * ty.y - tx.y * ty.x) < 0. ? -1. : 1.; T = normalize(T * sg); B = normalize(B * sg); vec2 nm = sd.rg * 2. - 1.; N = normalize(N0 + (T * nm.x + B * nm.y) * 1.1 + q * .35); alb = mix(sc.rgb, alb * 1.15, .35); ao *= sd.a; h = mix(h, sc.a, .6);
#endif
  ao *= .45 + .55 * smoothstep(-.05, .75, above); float mossy = smoothstep(.30, .85, N0.y * .85 + N.y * .25 + (fbm(vP.xz * 1.3 + vP.y + vSeed * 7.) - .5) * 1.7 + (h - .5) * .4 + .20 * (1. - smoothstep(0., .7, above)));
#else
  if (vAux.w > .5) { float r = length(vUv), a = atan(vUv.y, vUv.x), w = fbm(vec2(a * 2., vSeed * 30.)); float ring = .5 + .5 * sin((r + w * .05) * 95.); alb = mix(vec3(.30, .205, .115), vec3(.185, .115, .062), ring * .55 + .25 * smoothstep(.6, 1., r)); alb *= .55 + .55 * fbm(vUv * 5. + vSeed * 9.); float crack = smoothstep(.06, .0, abs(fract(a * 1.1 + w) - .5) * r) * smoothstep(.1, .5, r); alb *= 1. - .6 * crack; alb = mix(alb, vec3(.16, .15, .13), .45); rough = .85; }
  else { float layer = floor(vTint * 4.99); vec4 c = texture(uBC, vec3(vUv, layer)), d = texture(uBD, vec3(vUv, layer)); vec3 px = dFdx(vP), py = dFdy(vP); vec2 tx = dFdx(vUv), ty = dFdy(vUv); vec3 T = px * ty.y - py * tx.y, B = py * tx.x - px * ty.x; float sg = (tx.x * ty.y - tx.y * ty.x) < 0. ? -1. : 1.; T = normalize(T * sg); B = normalize(B * sg); vec2 nm = d.rg * 2. - 1.; N = normalize(N0 + (T * nm.x + B * nm.y) * 1.1); alb = c.rgb * .72; rough = d.b; ao = d.a * vAux.z; h = c.a; }
  ao *= .40 + .60 * smoothstep(-.05, .55, above); float mossy = smoothstep(.25, .8, N0.y * .75 + (fbm(vP.xz * 1.7 + vec2(vP.y, vSeed * 7.)) - .5) * 1.9 + (h - .5) * .5 + .05) * (vAux.w > .5 ? .55 : 1.);
#endif
  if (mossy > .01) { vec4 mc = texture(uGC, vec3(vP.xz / 1.1, 4.)), md = texture(uGD, vec3(vP.xz / 1.1, 4.)); float k = smoothstep(.15, .65, mossy + (mc.a - .5) * .55); alb = mix(alb, mc.rgb * vec3(.88, .92, .74), k); vec2 nm = md.rg * 2. - 1.; N = normalize(mix(N, normalize(N0 + vec3(nm.x, 0., nm.y)), k)); rough = mix(rough, .92, k); ao *= mix(1., md.a, k); }
  float sun = sunStatic(vP + N0 * .05, .10, above) * sunDynamic(vP + N0 * .02, .03) * smoothstep(-.03, .12, dot(N0, uSunDir)), nl = max(dot(N, uSunDir), 0.); vec3 o = alb * (uSunCol * (nl * sun * .31831) + ambient(N, vis) * ao) + sparkle(N, V, clamp(rough, .3, 1.), .035, sun, vis * ao); gl_FragColor = finish(o, vP, 1., 0.); }`;
const DEPTH = 'varying vec2 vFade; void main() { gl_FragColor = vec4(gl_FragCoord.z, 1., 0., 1.); }';

const WATER_VERT = 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }';
const WATER_FRAG = /* glsl */`
varying vec3 vP; uniform sampler2D uHgt; uniform float uLevel; uniform vec4 uRing[4], uPond;
${NOISE}${LIGHT}
float hAt(vec2 p) { vec2 g = (p + 112.) * 2., i = floor(g), f = g - i; ivec2 k = ivec2(i); float a = texelFetch(uHgt, k, 0).r, b = texelFetch(uHgt, k + ivec2(1, 0), 0).r, c = texelFetch(uHgt, k + ivec2(0, 1), 0).r, d = texelFetch(uHgt, k + ivec2(1, 1), 0).r; return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
void main() { float depth = uLevel - hAt(vP.xz) + (vnoise(vP.xz * 9.) - .5) * .035; if (depth < .0) discard; vec3 V = normalize(cameraPosition - vP); float dist = length(cameraPosition - vP);
  vec2 w = vP.xz * 1.6 + uWind.xy * uTime * .12; float e = .02 + dist * .0006; float a0 = fbm(w) , a1 = fbm(w + vec2(e * 6., 0.)), a2 = fbm(w + vec2(0., e * 6.)); vec2 g = vec2(a1 - a0, a2 - a0) / (e * 6.) * .055 / (1. + dist * .02);
  for (int i = 0; i < 4; i++) { vec4 r = uRing[i]; float t = uTime - r.z; if (t < 0. || t > 5. || r.w <= 0.) continue; vec2 d = vP.xz - r.xy; float l = length(d), ph = (l - t * 1.5) * 9.; g += d / max(l, .05) * cos(ph) * exp(-abs(l - t * 1.5) * 2.2) * exp(-t * .8) * .35 * r.w; }
  vec3 N = normalize(vec3(-g.x, 1., -g.y)); float nv = max(dot(N, V), .02), F = .02 + .98 * pow(1. - nv, 5.), above, vis = canopy(vP, above); float sun = sunStatic(vP, .05, 0.) * sunDynamic(vP, .03);
  vec3 R = reflect(-V, N); R.y = abs(R.y); vec3 refl = envAt(R, .12) * mix(.55, 1., vis); vec3 h = normalize(uSunDir + V); refl += uSunCol * sun * ggx(max(dot(N, h), 0.), .06) * .02;
  vec3 body = mix(vec3(.055, .044, .022), vec3(.010, .014, .008), smoothstep(0., .8, depth)) * (uSunCol * sun * max(uSunDir.y, 0.) * .31831 + ambient(vec3(0., 1., 0.), vis)); vec2 lc = floor(vP.xz * 7.), lo = fract(vP.xz * 7.) - .5 - (h22(lc) - .5) * .6; float la = h12(lc + 9.) * 6.28; lo = vec2(cos(la) * lo.x - sin(la) * lo.y, sin(la) * lo.x + cos(la) * lo.y); float leaf = smoothstep(1.1, .8, length(lo * vec2(3.2, 5.6))) * step(.80 + .16 * smoothstep(.1, .5, depth), h12(lc + 3.) * .55 + vnoise(vP.xz * .45) * .5) * step(.03, depth); vec3 lf = mix(vec3(.21, .12, .05), vec3(.30, .22, .06), h12(lc + 5.)) * (uSunCol * sun * uSunDir.y * .31831 + ambient(vec3(0., 1., 0.), vis));
  vec3 c = mix(body * (1. - F) + refl * F, lf, leaf * .85); gl_FragColor = finish(c, vP, clamp(depth * 9. , 0., 1.) * mix(.72, 1., smoothstep(.0, .35, depth)) * (1. - smoothstep(uPond.z + 2.8, uPond.z + 6., length(vP.xz - uPond.xy))), 0.); }`;

/** Builds rocks, logs, stumps and water. */
export function createProps(map, U, tex, rockJson, G, q) {
  const group = new THREE.Group(), mats = [], geos = [], own = m => { mats.push(m); return m; }, uni = { ...U, uGC: { value: tex.ground.color.texture }, uGD: { value: tex.ground.detail.texture }, uBC: { value: tex.bark.color.texture }, uBD: { value: tex.bark.detail.texture }, uPC: { value: tex.props.color.texture }, uPD: { value: tex.props.detail.texture } };
  const mat = d => own(new THREE.ShaderMaterial({ uniforms: { ...uni }, vertexShader: VERT, fragmentShader: FRAG, defines: { WORLD_TAPS: q.taps, ...d } })), depth = d => own(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: DEPTH, defines: d })), G2 = g => { geos.push(g); return g; };
  const scan = mat({ ROCK: 1, SCAN: 1 }), rock = mat({ ROCK: 1 }), log = mat({ LOG: 1 }), stump = mat({ STUMP: 1 });
  const shapes = stoneShapes(rockJson).map((L, k) => L.map(g => [{ geo: G2(g), mat: k ? rock : scan }]));
  const items = map.rocks.map((r, i) => ({ x: r.x, y: r.y - r.ry, z: r.z, yaw: r.yaw, s: 1, seed: hash(i), tint: hash(i + 40), r: Math.max(r.rx, r.rz), h: r.ry * 2, v: r.shape, ex: [r.rx, r.ry, r.rz], cy: r.ry })); for (const t of items) { t.y0 = t.y; t.y += t.cy; t.h -= t.cy; } // drawn from the centre
  const rocks = new LodField(items, shapes, [q.lod0 * 1.2, q.lod0 * 4, 1e9], group, 1, true);
  const L = map.logs.map((l, i) => { const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, dz = l.b.z - l.a.z, h = Math.hypot(dx, dz); return { x: l.a.x, y: l.a.y, z: l.a.z, yaw: Math.atan2(dx, dz), s: 1, seed: hash(i + 70), tint: [0.1, 0.3, 0.7, 0.9, 0.05, 0.25][i % 6], r: l.len, h: 1.5, v: i % 2, ex: [l.r, Math.atan2(dy, h), Math.hypot(h, dy)] }; }), logs = new LodField(L, [0, 1].map(v => [0, 1].map(k => [{ geo: G2(toGeo(withEnds(growLog(5 + v * 9, k), 'log', 3 + v, k))), mat: log }])), [q.lod0 * 1.6, 1e9], group, 1, true);
  const st = map.stumps.map((s, i) => ({ x: s.x, y: s.y, z: s.z, yaw: s.yaw || 0, s: 1, seed: hash(i + 80), tint: [0.1, 0.3, 0.7][i % 3], r: s.r * 1.6, h: s.h, v: i % 2, ex: [s.r, s.h, 0] })), stumps = new LodField(st, [0, 1].map(v => [0, 1].map(k => [{ geo: G2(toGeo(stumpGeo(9 + v * 5, k))), mat: stump }])), [q.lod0 * 1.4, 1e9], group, 1, true);
  let water = null, ring = 0; if (map.pond) { const g = G2(new THREE.CircleGeometry(map.pond.r + 8, 64)); g.rotateX(-Math.PI / 2); const m = own(new THREE.ShaderMaterial({ uniforms: { ...U, uHgt: { value: G.height }, uLevel: { value: map.pond.level }, uPond: { value: new THREE.Vector4(map.pond.x, map.pond.z, map.pond.r, 0) }, uRing: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -99, 0)) } }, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: true, defines: { WORLD_TAPS: q.taps } })); water = new THREE.Mesh(g, m); water.position.set(map.pond.x, map.pond.level, map.pond.z); water.renderOrder = 950; group.add(water); }
  return { group, rocks, logs, stumps, water,
    /** Stumps to stand on, for the last screen: [{ x, y, z, r, h, yaw }]. One mesh; whoever asked for it takes it out again (dispose()). */
    stand(list) { const f = a => new Float32Array(a), at = (a, n) => new THREE.InstancedBufferAttribute(f(a), n), g = instanced(toGeo(stumpGeo(9, 0)), at(list.flatMap(t => [t.x, t.y, t.z, t.yaw || 0]), 4), at(list.flatMap((t, i) => [1, hash(i + 5), 1, 0.15 + i * 0.12]), 4), at(list.flatMap(t => [t.r, t.h, 0]), 3)); g.instanceCount = list.length; const m = new THREE.Mesh(g, stump); m.frustumCulled = false; m.userData.noShadow = true; m.dispose = () => g.dispose(); return m; },
    splash(x, z, k = 1) { if (water) { water.material.uniforms.uRing.value[ring].set(x, z, U.uTime.value, k); ring = (ring + 1) % 4; } },
    update(cam, planes, k) { rocks.bin(cam, planes, k); logs.bin(cam, planes, k); stumps.bin(cam, planes, k); this.tris = rocks.tris + logs.tris + stumps.tris; this.calls = rocks.calls + logs.calls + stumps.calls; },
    casters(scene) { const out = [], add = (F, sets, lod, d) => sets.forEach((s, v) => { const l = F.items.filter(t => t.v === v && Math.hypot(t.x, t.z) < 125); if (!l.length) return; const iA = new THREE.InstancedBufferAttribute(new Float32Array(l.flatMap(t => [t.x, t.y, t.z, t.yaw])), 4), iB = new THREE.InstancedBufferAttribute(new Float32Array(l.flatMap(t => [1, t.seed, 1, 0])), 4), iC = new THREE.InstancedBufferAttribute(new Float32Array(l.flatMap(t => t.ex)), 3), g = instanced(s[lod], iA, iB, iC); g.instanceCount = l.length; const m = new THREE.Mesh(g, d); m.frustumCulled = false; scene.add(m); out.push(g); }); const geo = F => F.bins.map(lv => lv.map(b => b.ms[0].geometry)); const dr = depth({ ROCK: 1 }), dl = depth({ LOG: 1 }), ds = depth({ STUMP: 1 }); dr.side = dl.side = ds.side = THREE.DoubleSide; add(rocks, geo(rocks), 1, dr); add(logs, geo(logs), 0, dl); add(stumps, geo(stumps), 0, ds); return () => out.forEach(g => g.dispose()); },
    dispose() { rocks.dispose(); logs.dispose(); stumps.dispose(); geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose()); } };
}
