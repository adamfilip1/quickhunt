// The ground: mesh from map.heightAt, five or six scanned surfaces blended by height, and the data textures that everything growing on it reads.
import * as THREE from 'three';
import { NOISE, LIGHT } from './glsl.js';
import { packSurfaces, fsq } from './assets.js';

/** Layers of the ground array texture, in this order. tile = metres per repeat. */
export const GROUND = [
  { path: 'tex/litter', tile: 1.7, rough: 0.62, roughVar: -0.25, bump: 1.15, gain: [0.58, 0.66, 0.72] },
  { path: 'tex/needles', tile: 1.15, rough: 0.78, roughVar: -0.15, bump: 1.0, gain: [0.86, 0.93, 0.98] },
  { path: 'tex/grass', tile: 2.1, rough: 0.85, roughVar: -0.1, bump: 1.0, gain: [0.80, 0.92, 0.72] },
  { path: 'tex/mud', tile: 2.3, rough: 0.72, roughVar: -0.3, bump: 1.0, gain: [0.82, 0.82, 0.84] },
  { path: 'tex/moss', tile: 1.25, rough: 0.88, roughVar: -0.1, bump: 1.0, gain: [1.0, 1.15, 0.9] },
  { path: 'tex/rock', tile: 3.0, rough: 0.80, roughVar: -0.2, bump: 1.0, gain: [0.95, 0.95, 0.95] },
];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const segDist = (x, z, pts) => { let b = 1e9; for (let i = 0; i + 1 < pts.length; i++) { const ax = pts[i][0], az = pts[i][1], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez; if (d < b) b = d; } return Math.sqrt(b); };

/** Data textures: W0 litter, needles, grass, mud / W1 moss, rock, tall grass (height / 1.2 m), wetness (0.5 m cells, 256 m square); G sky visibility and height (2 m cells); H heights as float (0.5 m cells). */
export function groundData(map) {
  const N = 512, S = 256, H = S / 2, w0 = new Uint8Array(N * N * 4), w1 = new Uint8Array(N * N * 4), cell = S / N, near = map.trees.filter(t => Math.abs(t.x) < H + 60 && Math.abs(t.z) < H + 60), fir = new Float32Array(N * N), base = new Float32Array(N * N);
  const splat = (arr, x, z, R, k) => { const i0 = Math.max(0, Math.floor((x - R + H) / cell)), i1 = Math.min(N - 1, Math.ceil((x + R + H) / cell)), j0 = Math.max(0, Math.floor((z - R + H) / cell)), j1 = Math.min(N - 1, Math.ceil((z + R + H) / cell)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = (i + 0.5) * cell - H - x, dz = (j + 0.5) * cell - H - z, d = Math.sqrt(dx * dx + dz * dz) / R; if (d < 1) arr[j * N + i] = Math.min(1.5, arr[j * N + i] + k * (1 - d * d)); } };
  for (const t of near) { if (t.kind === 'fir') splat(fir, t.x, t.z, t.crownR * 1.35, 0.9); splat(base, t.x, t.z, 0.6 + t.r * 3.2, 0.85); } for (const r of map.rocks) splat(base, r.x, r.z, Math.max(r.rx, r.rz) * 1.45, 0.7); for (const l of map.logs) for (let k = 0; k <= 6; k++) splat(base, l.a.x + (l.b.x - l.a.x) * k / 6, l.a.z + (l.b.z - l.a.z) * k / 6, 1.0, 0.35); for (const s of map.stumps) splat(base, s.x, s.z, s.r * 3, 0.8);
  // sky visibility: every crown hides its share of the hemisphere
  const GN = 128, G = new Uint8Array(GN * GN * 4), gc = S / GN, vis = new Float32Array(GN * GN); for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) { const x = (i + 0.5) * gc - H, z = (j + 0.5) * gc - H; let s = 0; for (const t of near) { const dx = t.x - x, dz = t.z - z, d2 = dx * dx + dz * dz; if (d2 > 3000 || t.kind === 'dead') continue; const hh = (t.h - t.crownY) / 2, yc = t.crownY + hh * 0.8, D2 = d2 + yc * yc; s += t.crownR * hh * 0.86 * yc / (D2 * Math.sqrt(D2)); } vis[j * GN + i] = 0.06 + 0.94 * Math.exp(-s * 0.86); const k = (j * GN + i) * 4, hy = map.heightAt(x, z); G[k] = vis[j * GN + i] * 255; G[k + 1] = clamp((hy + 8) / 48, 0, 1) * 255; G[k + 3] = 255; }
  const visAt = (x, z) => vis[clamp(Math.floor((z + H) / gc), 0, GN - 1) * GN + clamp(Math.floor((x + H) / gc), 0, GN - 1)], isGrass = (x, z) => map.surfaceAt(x, z) === 'grass' ? 1 : 0, pond = map.pond;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * cell - H, z = (j + 0.5) * cell - H, k = (j * N + i) * 4, inside = Math.abs(x) < 99 && Math.abs(z) < 99; let g = 0, tall = 0; if (inside) { g = (isGrass(x - 0.6, z - 0.6) + isGrass(x + 0.6, z - 0.6) + isGrass(x - 0.6, z + 0.6) + isGrass(x + 0.6, z + 0.6) + isGrass(x, z) * 2) / 6; tall = map.grassAt(x, z); }
    const st = map.stream ? segDist(x, z, map.stream) : 99, pa = map.path ? segDist(x, z, map.path) : 99, pd = pond ? Math.hypot(x - pond.x, z - pond.z) - pond.r : 99, ny = map.normalAt(x, z)[1], v = visAt(x, z), f = fir[j * N + i], b = base[j * N + i];
    const wet = Math.max(1 - smooth(0.4, 3.4, st), 1 - smooth(-0.4, 3.2, pd)), mud = Math.max(1 - smooth(0.5, 1.9, st), 1 - smooth(-0.5, 1.6, pd), (1 - smooth(0.35, 1.15, pa)) * 0.95), rock = smooth(0.90, 0.80, ny), moss = clamp(b * 0.75 + (1 - smooth(0.2, 0.55, v)) * 0.22 + wet * 0.35 - mud * 0.6, 0, 1), rest = Math.max(0, 1 - mud);
    w0[k] = rest * (1 - g) * (1 - Math.min(1, f) * 0.85) * 255; w0[k + 1] = rest * (1 - g * 0.8) * Math.min(1, f) * 0.95 * 255; w0[k + 2] = rest * g * 255; w0[k + 3] = mud * 255; w1[k] = moss * 255; w1[k + 1] = rock * 255; w1[k + 2] = clamp(tall / 1.2, 0, 1) * 255; w1[k + 3] = wet * 255;
  }
  const HN = 449, hs = new Float32Array(HN * HN); for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) hs[j * HN + i] = map.heightAt(-112 + i * 0.5, -112 + j * 0.5);
  const tex = (d, n, f = THREE.RGBAFormat, ty = THREE.UnsignedByteType, lin = true, mips = false) => { const t = new THREE.DataTexture(d, n, n, f, ty); t.minFilter = mips ? THREE.LinearMipmapLinearFilter : lin ? THREE.LinearFilter : THREE.NearestFilter; t.magFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; t.generateMipmaps = mips; t.needsUpdate = true; return t; };
  return { w0: tex(w0, N, undefined, undefined, true, true), w1: tex(w1, N, undefined, undefined, true, true), ground: tex(G, GN), height: tex(hs, HN, THREE.RedFormat, THREE.FloatType, false), rect: new THREE.Vector4(-H, -H, 1 / S, 1 / S), visAt, weights: { w0, w1, N, S }, dispose() { this.w0.dispose(); this.w1.dispose(); this.ground.dispose(); this.height.dispose(); } };
}

const VERT = /* glsl */`varying vec3 vP, vN; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
const FRAG = /* glsl */`
precision highp sampler2DArray; varying vec3 vP, vN; uniform sampler2DArray uGC, uGD; uniform sampler2D uW0, uW1, uSlow, uFast; uniform vec4 uWRect; uniform float uTile[6], uFrost;
${NOISE}${LIGHT}
void main() {
  vec3 V = cameraPosition - vP; float dist = length(V); V /= dist; vec2 P = vP.xz, dx = dFdx(P), dy = dFdy(P); float foot = max(length(dx), length(dy));
  vec4 slow = texture2D(uSlow, P / 256. + .5), fast = texture2D(uFast, P / 32.); float n1 = fast.r, n2 = slow.r, n3 = fast.g; vec2 q = (P + (vec2(n1, n3) - .47) * 4.2 + (slow.rg - .47) * 5. + (fast.ba - .5) * .7 - uWRect.xy) * uWRect.zw; vec2 e = min(q, 1. - q); float in_ = smoothstep(.0, .02, min(e.x, e.y));
  vec4 a = mix(vec4(.55, .45, 0., 0.), texture2D(uW0, q), in_), b = mix(vec4(.2, 0., 0., 0.), texture2D(uW1, q), in_);
  float w[6]; w[0] = a.r; w[1] = a.g + a.r * smoothstep(.56, .70, n2) * .5; w[2] = a.b * (.30 + 1.3 * n1) + a.r * smoothstep(.56, .72, n3) * .45; w[0] += a.b * smoothstep(.40, .66, n3) * .75; w[3] = a.a; w[4] = b.r * (.35 + 1.5 * n1) + a.r * smoothstep(.62, .78, n1 * .6 + n2 * .5) * .55; w[5] = b.g;
  int id[3]; float ww[3]; for (int k = 0; k < 3; k++) { id[k] = 0; ww[k] = -1.; for (int i = 0; i < 6; i++) if (w[i] > ww[k]) { ww[k] = w[i]; id[k] = i; } w[id[k]] = -2.; }
  vec4 C[3], D[3]; float hb[3]; float top = 0.;
  for (int k = 0; k < 3; k++) { if (ww[k] < .04 || (k > 0 && ww[k] + .375 <= top - .16)) { C[k] = vec4(0.); D[k] = vec4(.5, .5, 1., 1.); hb[k] = -9.; continue; } // too little of it to come through between the stones and leaves of the others
    float l = float(id[k]), t = 1. / uTile[id[k]]; vec2 uv = P * t; vec2 gx = dx * t, gy = dy * t;
    float r = vnoise(P * .31 + l * 17.3) * 8., i = floor(r), f = r - i; vec2 oa = fract(sin(vec2(3., 7.) * (i + l)) * 43.7), ob = fract(sin(vec2(3., 7.) * (i + 1. + l)) * 43.7); // two shifted copies, so no repeat shows
    if (f < .22 || f > .78) { vec2 o = f < .5 ? oa : ob; C[k] = textureGrad(uGC, vec3(uv + o, l), gx, gy); D[k] = textureGrad(uGD, vec3(uv + o, l), gx, gy); } // reading a texture is what costs here: only one copy wherever the other one does not show
    else { vec4 ca = textureGrad(uGC, vec3(uv + oa, l), gx, gy), cb = textureGrad(uGC, vec3(uv + ob, l), gx, gy); f = smoothstep(.36, .64, f + .24 * (cb.a - ca.a)); C[k] = mix(ca, cb, f); if (f < .02) D[k] = textureGrad(uGD, vec3(uv + oa, l), gx, gy); else if (f > .98) D[k] = textureGrad(uGD, vec3(uv + ob, l), gx, gy); else D[k] = mix(textureGrad(uGD, vec3(uv + oa, l), gx, gy), textureGrad(uGD, vec3(uv + ob, l), gx, gy), f); }
    hb[k] = ww[k] + (C[k].a - .5) * .75; top = max(top, hb[k]); }
  vec3 alb = vec3(0.); vec4 dt = vec4(0.); float hgt = 0., s = 0.; for (int k = 0; k < 3; k++) { float m = max(0., hb[k] - top + .16); alb += C[k].rgb * m; dt += D[k] * m; hgt += C[k].a * m; s += m; } alb /= s; dt /= s; hgt /= s;
  // large, slow changes of tone keep it alive from far away
  float mac = slow.b, m2 = slow.a; alb *= (.52 + .92 * mac) * (.56 + .86 * m2); alb = mix(vec3(dot(alb, vec3(.3, .55, .15))), alb, .82); alb = mix(alb, alb * vec3(.66, .92, .50), smoothstep(.48, .74, texture2D(uSlow, P * .00265 + .37).a) * .75 * (1. - a.a)); alb *= mix(vec3(1.), vec3(1.05, .99, .90), smoothstep(.45, .7, n2)); 
  float wet = clamp(b.a * 1.1 + smoothstep(.55, .75, n3 * .5 + m2 * .5) * .35 - hgt * .25, 0., 1.); alb *= mix(1., .55, wet); float rough = mix(dt.b, .44, wet * .7);
  vec2 nm = dt.rg * 2. - 1.; vec3 N = normalize(vec3(vN.x + nm.x * 1.15, vN.y, vN.z + nm.y * 1.15)); float cav = mix(1., dt.a, .85) * mix(.62, 1.06, smoothstep(.05, .75, hgt));
  float above, vis = canopy(vP, above); float sun = sunStatic(vP + vN * .03, .06, 0.) * sunDynamic(vP + vN * .02, .03) * smoothstep(-.05, .12, dot(vN, uSunDir)); sun *= mix(1., smoothstep(-.1, .55, hgt + max(dot(N, uSunDir), 0.) - .15), .6);
  // blades and leaves beyond the drawn plants: tall grass keeps its colour far away
  float tall = b.b * smoothstep(.02, .10, foot); alb = mix(alb, vec3(.135, .125, .050) * (.7 + .6 * n1), tall * .8);
  float shine = .035 + .02 * wet, rgf = rough + min(foot * 2., .25); if (uFrost > .001) { float ic = uFrost * smoothstep(-.1, .35, uFrost * 1.4 - .55 + n3 * .5 + (n1 - .47) * .9 + a.b * -.25), cr = smoothstep(.035, .0, abs(fract(n2 * 5. + n1 * 1.7) - .5) - .012 * dist * .05); alb = mix(alb, mix(vec3(.50, .60, .68), vec3(.80, .86, .90), smoothstep(.35, .75, n3 + hgt * .3)) * (1. - .22 * cr), ic * .9); N = normalize(mix(N, normalize(vN), ic * .82)); rgf = mix(rgf, .10 + .22 * n1, ic * .9); shine = mix(shine, .09, ic); cav = mix(cav, 1., ic * .8); }
  float nl = max(dot(N, uSunDir), 0.); vec3 c = alb * (uSunCol * (nl * sun * .31831) + ambient(N, vis) * cav); c += sparkle(N, V, rgf, shine, sun, vis * cav);
  gl_FragColor = finish(c, vP, 1., 0.);
}`;

// The noises of the ground, drawn once. Working them out again for every pixel took almost half of the time the ground needs. SLOW: 256 m, mirrored beyond.
// FAST: 32 m that repeat; every octave fits in a whole number of times, so there is no seam.
const SLOW = `${NOISE} void main() { vec2 P = vUv * 256. - 128.; gl_FragColor = vec4(fbm(P * .13 + 5.), fbm(P * .13 + 40.), fbm(P * .055 + 11.), fbm(P * .31 + 3.)); }`;
const FAST = `${NOISE} float ring(vec2 p, float n, float s) { p *= n; vec2 i = floor(p), f = fract(p), j = mod(i + 1., n); f = f * f * (3. - 2. * f); return mix(mix(h12(i + s), h12(vec2(j.x, i.y) + s), f.x), mix(h12(vec2(i.x, j.y) + s), h12(j + s), f.x), f.y); }
  float rings(vec2 p, float s) { return ring(p, 27., s) * .5 + ring(p, 54., s + 100.) * .25 + ring(p, 108., s + 200.) * .125 + ring(p, 216., s + 300.) * .0625; }
  void main() { gl_FragColor = vec4(rings(vUv, 7.), rings(vUv, 531.), ring(vUv, 99., 911.), ring(vUv, 99., 1207.)); }`;
function drawn(renderer, fs, frag, size, wrap) { const t = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: wrap, wrapT: wrap }), m = fsq(frag); fs.render(renderer, m, t); renderer.setRenderTarget(null); m.dispose(); return t; }

/** Terrain chunks. Fine 0.5 m grid inside +-104 m (exactly the map's own grid), coarse outside to 300 m. */
export async function createTerrain(renderer, fs, map, U, G, base, q) {
  const surf = await packSurfaces(renderer, fs, base, GROUND, q.groundTex, q.aniso), slow = drawn(renderer, fs, SLOW, q.groundTex * 2, THREE.MirroredRepeatWrapping), fast = drawn(renderer, fs, FAST, 1024, THREE.RepeatWrapping), group = new THREE.Group(); group.matrixAutoUpdate = false;
  const mat = new THREE.ShaderMaterial({ uniforms: { ...U, uGC: { value: surf.color.texture }, uGD: { value: surf.detail.texture }, uW0: { value: G.w0 }, uW1: { value: G.w1 }, uWRect: { value: G.rect }, uSlow: { value: slow.texture }, uFast: { value: fast.texture }, uTile: { value: GROUND.map(g => g.tile) } }, vertexShader: VERT, fragmentShader: FRAG, defines: { WORLD_TAPS: q.taps } });
  const n = [0, 1, 0], HALF = 104, CH = 26, CN = CH * 2, chunks = [], idx = [1, 2, 4].map(st => { const a = [], W = CN + 1, edge = []; for (let j = 0; j < CN; j += st) for (let i = 0; i < CN; i += st) { const p = j * W + i; a.push(p, p + st * W, p + st, p + st, p + st * W, p + st * W + st); }
    const B = W * W; for (let i = 0; i < CN; i += st) { edge.push([i, i + st, 0], [CN * W + i + st, CN * W + i, 1], [(i + st) * W, i * W, 2], [i * W + CN, (i + st) * W + CN, 3]); } const sk = v => { const x = v % W, y = Math.floor(v / W); return y === 0 ? B + x : y === CN ? B + W + x : x === 0 ? B + 2 * W + y : B + 3 * W + y; }; const sk2 = (v, side) => { const x = v % W, y = Math.floor(v / W); return side === 0 ? B + x : side === 1 ? B + W + x : side === 2 ? B + 2 * W + y : B + 3 * W + y; }; for (const [p, r, side] of edge) a.push(p, r, sk2(p, side), r, sk2(r, side), sk2(p, side)); return new THREE.BufferAttribute(new Uint16Array(a), 1); });
  for (let cz = -HALF; cz < HALF; cz += CH) for (let cx = -HALF; cx < HALF; cx += CH) {
    const W = CN + 1, V = W * W + 4 * W, p = new Float32Array(V * 3), nr = new Int8Array(V * 4); let k = 0, lo = 1e9, hi = -1e9; const put = (i, j, dn) => { const x = cx + i * 0.5, z = cz + j * 0.5, y = map.heightAt(x, z); map.normalAt(x, z, n); p[k * 3] = x; p[k * 3 + 1] = y - dn; p[k * 3 + 2] = z; nr[k * 4] = n[0] * 127; nr[k * 4 + 1] = n[1] * 127; nr[k * 4 + 2] = n[2] * 127; if (y < lo) lo = y; if (y > hi) hi = y; k++; };
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) put(i, j, 0); for (let i = 0; i < W; i++) put(i, 0, 0.5); for (let i = 0; i < W; i++) put(i, CN, 0.5); for (let i = 0; i < W; i++) put(0, i, 0.5); for (let i = 0; i < W; i++) put(CN, i, 0.5);
    const at = [new THREE.BufferAttribute(p, 3), new THREE.BufferAttribute(nr, 4, true)], sph = new THREE.Sphere(new THREE.Vector3(cx + CH / 2, (lo + hi) / 2, cz + CH / 2), Math.hypot(CH * 0.71, (hi - lo) / 2 + 0.5)), geo = idx.map(ix => { const g = new THREE.BufferGeometry(); g.setAttribute('position', at[0]); g.setAttribute('normal', at[1]); g.setIndex(ix); g.boundingSphere = sph; return g; }), m = new THREE.Mesh(geo[0], mat); m.matrixAutoUpdate = false; m.userData.geo = geo; m.userData.c = sph; group.add(m); chunks.push(m);
  }
  { // the forest floor behind the hollow
    const C = 4, M = 75 * 2, W = M + 1, p = new Float32Array(W * W * 3), nr = new Int8Array(W * W * 4); for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const k = j * W + i, x = -300 + i * C, z = -300 + j * C; p[k * 3] = x; p[k * 3 + 1] = map.heightAt(x, z) - (Math.max(Math.abs(x), Math.abs(z)) <= HALF ? 0.12 : 0); p[k * 3 + 2] = z; map.normalAt(x, z, n); nr[k * 4] = n[0] * 127; nr[k * 4 + 1] = n[1] * 127; nr[k * 4 + 2] = n[2] * 127; }
    const pa = new THREE.BufferAttribute(p, 3), na = new THREE.BufferAttribute(nr, 4, true); for (const [x0, z0, x1, z1] of [[0, 0, 150, 49], [0, 101, 150, 150], [0, 49, 49, 101], [101, 49, 150, 101]]) { const a = []; for (let j = z0; j < z1; j++) for (let i = x0; i < x1; i++) { const k = j * W + i; a.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', pa); g.setAttribute('normal', na); g.setIndex(a); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; group.add(m); }
  }
  return { group, mat, surf, chunks, update(cam, k) { for (const m of chunks) { const c = m.userData.c, d = Math.max(0, cam.position.distanceTo(c.center) - c.radius * 0.8) * k; m.geometry = m.userData.geo[d < q.terrainNear ? 0 : d < q.terrainNear * 2.4 ? 1 : 2]; } }, dispose() { const seen = new Set(); group.traverse(m => { if (m.geometry) seen.add(m.geometry); m.userData.geo?.forEach(g => seen.add(g)); }); seen.forEach(g => g.dispose()); mat.dispose(); surf.dispose(); slow.dispose(); fast.dispose(); } };
}
