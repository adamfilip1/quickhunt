// Turns assets/animals/<asset>.json (SPEC 4.4) into geometry, clips and a light collision mesh. Results are cached and shared by
// every instance of the animal. Works with the plain format of the SPEC and with the optional extras described in tools/animals.
import * as THREE from 'three';

const BASE = new URL('../../assets/animals/', import.meta.url).href;
const cache = new Map(), texCache = new Map();
export const KIND = { skin: 0, eye: 1, horn: 2, hair: 3 };

/** Loads one asset file and its albedo. Cached. */
export function loadAsset(name) {
  if (!cache.has(name)) cache.set(name, fetch(BASE + name + '.json').then(r => { if (!r.ok) throw new Error('animal ' + name + ': ' + r.status); return r.json(); }).then(j => new Asset(name, j)).catch(e => { cache.delete(name); throw e; }));
  return cache.get(name);
}
export function loadTexture(name) {
  if (!texCache.has(name)) texCache.set(name, new Promise((ok, bad) => new THREE.TextureLoader().load(BASE + name + '.webp', t => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; ok(t); }, undefined, () => { texCache.delete(name); bad(new Error('animal texture ' + name)); })));
  return texCache.get(name);
}

const V = THREE.Vector3, Q = THREE.Quaternion;
class Asset {
  constructor(name, j) {
    this.name = name; this.json = j; this.fur = j.fur || {}; const m = j.mesh, n = m.pos.length / 3, S = m.scale || [1, 1, 1], O = m.off || [0, 0, 0], uS = m.uvs || [1 / 65535, 1 / 65535], uO = m.uvo || [0, 0];
    const base = { n, pos: new Float32Array(n * 3), uv: new Float32Array(n * 2), bi: Uint8Array.from(m.bi), bw: Uint8Array.from(m.bw), fur: Uint8Array.from(m.fur || new Array(n).fill(0)), ao: Uint8Array.from(m.ao || new Array(n).fill(255)), gl: Uint8Array.from(m.gl || new Array(n).fill(0)), idx: Uint32Array.from(m.idx) };
    for (let i = 0; i < n * 3; i++) base.pos[i] = m.pos[i] * S[i % 3] + O[i % 3]; for (let i = 0; i < n * 2; i++) base.uv[i] = m.uv[i] * uS[i & 1] + uO[i & 1];
    weld(base); normals(base); if (m.nor && !j.sub) seamNormals(base, m.nor);
    this.skeleton(j); this.clips = {}; { const c = j.clips?.idle || j.clips?.walk || Object.values(j.clips || {})[0], rt = c?.rt || [], y0 = this.bones[0].pos.y; let y = 0; for (let f = 1; f < rt.length; f += 3) y += rt[f] / 1000 / (rt.length / 3); this.above = !!c?.abs || (rt.length > 0 && Math.abs(y) >= Math.abs(y - y0)); } // is the root in the clips given from the ground (true) or from where it rests? One answer for the whole file, asked of the calmest clip: a high hop looks like either
    for (const k in j.clips || {}) this.clips[k] = this.clip(j.clips[k], k); this.flip = false;
    if (!m.ao) bakeSimpleAO(base); flow(base, this); this.base = base; this.fine = j.sub ? subdivide(base) : null; this.lodIdx = (j.lod || []).map(l => Uint32Array.from(l.idx)); this.parts = decodeParts(j.parts || [], S);
    this.eyes = j.eyes || []; let top = 0; const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < n * 3; i++) { const v = base.pos[i], k = i % 3; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; } for (const p of this.parts) for (let i = 1; i < p.pos.length; i += 3) top = Math.max(top, p.pos[i]);
    this.box = b; this.height = Math.max(b[4], top) - Math.max(0, Math.min(b[1], 0)); this.geo = {}; this.feet = j.feet || this.findFeet(); this.tris = [this.fine || base, base].map(g => g.idx.length / 3);
  }
  /** Bones with rest axes parallel to the model axes. */
  skeleton(j) {
    const q = [], p = []; this.bones = j.bones.map((b, i) => { const lp = new V(...b.t), lq = new Q(...(b.q || [0, 0, 0, 1])); if (b.p >= 0) { lp.applyQuaternion(q[b.p]).add(p[b.p]); lq.premultiply(q[b.p]); } p[i] = lp; q[i] = lq; return { name: b.n, role: b.r || '', part: b.part || 'body', parent: b.p, pos: lp }; });
    this.restQ = q; this.aligned = q.every(x => Math.abs(x.w) > 0.999999);
  }
  /** Decodes a clip; local rotations are re-expressed in the model-aligned bone axes. */
  clip(c, name) {
    const B = this.bones.length, F = c.n, s = 1 / (c.qs || 32767), q = new Float32Array(F * B * 4), t = new Float32Array(F * 3), w = [], a = new Q(), r = new Q();
    if (this.aligned) for (let i = 0; i < q.length; i++) q[i] = c.q[i] * s;
    else for (let f = 0; f < F; f++) for (let b = 0; b < B; b++) { const o = (f * B + b) * 4, p = this.bones[b].parent; a.set(c.q[o] * s, c.q[o + 1] * s, c.q[o + 2] * s, c.q[o + 3] * s).normalize(); w[b] = (w[b] || new Q()).copy(a); if (p >= 0) w[b].premultiply(w[p]); }
    if (!this.aligned) for (let f = 0; f < F; f++) { for (let b = 0; b < B; b++) { const o = (f * B + b) * 4, p = this.bones[b].parent; a.set(c.q[o] * s, c.q[o + 1] * s, c.q[o + 2] * s, c.q[o + 3] * s).normalize(); w[b].copy(a); if (p >= 0) w[b].premultiply(w[p]); }
      for (let b = 0; b < B; b++) { const o = (f * B + b) * 4, p = this.bones[b].parent; a.copy(w[b]).multiply(r.copy(this.restQ[b]).invert()); if (p >= 0) a.premultiply(r.copy(w[p]).multiply(new Q().copy(this.restQ[p]).invert()).invert()); q[o] = a.x; q[o + 1] = a.y; q[o + 2] = a.z; q[o + 3] = a.w; } }
    for (let i = 0; i < q.length; i += 4) { const l = 1 / (Math.hypot(q[i], q[i + 1], q[i + 2], q[i + 3]) || 1); q[i] *= l; q[i + 1] *= l; q[i + 2] *= l; q[i + 3] *= l; }
    const rt = c.rt || [], root = this.bones[0].pos, rel = !rt.length || !this.above;
    for (let i = 0; i < F * 3; i++) t[i] = (rt[i] || 0) / 1000 + (rel ? root.getComponent(i % 3) : 0);
    return { name, n: F, dur: c.dur || F / 20, loop: c.loop !== false, stride: c.stride || 0, q, t };
  }
  findFeet() { // for files without a "feet" table: lowest vertex of every last leg bone
    const out = {}, B = this.bones, last = B.map((b, i) => b.part === 'leg' && !B.some(c => c.parent === i && c.part === 'leg')); last.forEach((l, i) => { if (!l) return; let y = 1e9, z = 0, x = 0; const g = this.base; for (let v = 0; v < g.n; v++) for (let k = 0; k < 4; k++) if (g.bi[v * 4 + k] === i && g.bw[v * 4 + k] > 120 && g.pos[v * 3 + 1] < y) { x = g.pos[v * 3]; y = g.pos[v * 3 + 1]; z = g.pos[v * 3 + 2]; } if (y < 1e8) out[(z > B[0].pos.z ? 'F' : 'H') + (x > 0 ? 'L' : 'R') + (out[(z > B[0].pos.z ? 'F' : 'H') + (x > 0 ? 'L' : 'R')] ? i : '')] = { b: i, p: [x, y, z] }; }); return out;
  }
  /** GPU geometry. lod 0 fine, 1 base, 2.. coarse; shells = only triangles that carry hair, instanced. */
  geometry(lod, shells) {
    const key = lod + (shells ? 's' : ''); if (this.geo[key]) return this.geo[key]; const g = lod === 0 && this.fine ? this.fine : this.base; let idx = lod >= 2 && this.lodIdx[lod - 2] ? this.lodIdx[lod - 2] : g.idx;
    const at = g.attrs || (g.attrs = attributes(g, shells ? null : null));
    if (shells) {
      const keep = []; for (let i = 0; i < idx.length; i += 3) if (g.fur[idx[i]] + g.fur[idx[i + 1]] + g.fur[idx[i + 2]] > 6) keep.push(idx[i], idx[i + 1], idx[i + 2]);
      const G = new THREE.BufferGeometry(); for (const k in at) G.setAttribute(k, at[k]); G.setIndex(new THREE.BufferAttribute(g.n > 65535 ? Uint32Array.from(keep) : Uint16Array.from(keep), 1)); return this.geo[key] = G;
    }
    // skin + eyes + horns + hair cards in one buffer
    const ex = [...eyeParts(this.eyes, lod), ...this.parts.map(p => lod >= 2 && p.kind === KIND.hair && !p.solid ? thin(p, 2) : p)]; const G = new THREE.BufferGeometry();
    if (!ex.length) { for (const k in at) G.setAttribute(k, at[k]); G.setIndex(new THREE.BufferAttribute(Uint16Array.from(idx), 1)); return this.geo[key] = G; }
    const all = merge(g, idx, ex); const A = attributes(all); for (const k in A) G.setAttribute(k, A[k]); G.setIndex(new THREE.BufferAttribute(all.n > 65535 ? all.idx : Uint16Array.from(all.idx), 1)); return this.geo[key] = G;
  }
}

function attributes(g) {
  const n = g.n, coat = new Uint8Array(n * 4), nor = new Int16Array(n * 4), fl = new Int8Array(n * 4); for (let i = 0; i < n; i++) { coat[i * 4] = g.fur[i]; coat[i * 4 + 1] = g.ao[i]; coat[i * 4 + 2] = g.gl[i]; coat[i * 4 + 3] = (g.kind ? g.kind[i] : 0) * 80; for (let k = 0; k < 3; k++) { nor[i * 4 + k] = g.nor[i * 3 + k] * 32767; fl[i * 4 + k] = g.flow[i * 3 + k] * 127; } }
  return { position: new THREE.BufferAttribute(g.pos, 3), normal: new THREE.BufferAttribute(nor, 4, true), uv: new THREE.BufferAttribute(g.uv, 2), skinIndex: new THREE.BufferAttribute(g.bi, 4), skinWeight: new THREE.BufferAttribute(g.bw, 4, true), aCoat: new THREE.BufferAttribute(coat, 4, true), aFlow: new THREE.BufferAttribute(fl, 4, true), aCol: new THREE.BufferAttribute(g.col || new Uint8Array(n * 4).fill(255), 4, true) };
}

/** Vertices that share a position belong together (they are split only for their UVs). */
function weld(g) {
  const map = new Map(), id = new Uint32Array(g.n); let k = 0; for (let i = 0; i < g.n; i++) { const s = Math.round(g.pos[i * 3] * 2e4) + ',' + Math.round(g.pos[i * 3 + 1] * 2e4) + ',' + Math.round(g.pos[i * 3 + 2] * 2e4); let v = map.get(s); if (v === undefined) map.set(s, v = k++); id[i] = v; } g.weld = id; g.wn = k;
}
function normals(g) {
  const w = new Float32Array(g.wn * 3), p = g.pos, I = g.idx, e = [new V(), new V(), new V()], c = new V(), a = new V(), b = new V();
  for (let i = 0; i < I.length; i += 3) { for (let k = 0; k < 3; k++) e[k].fromArray(p, I[i + k] * 3); c.crossVectors(a.subVectors(e[1], e[0]), b.subVectors(e[2], e[0])).normalize(); for (let k = 0; k < 3; k++) { a.subVectors(e[(k + 1) % 3], e[k]); b.subVectors(e[(k + 2) % 3], e[k]); const an = a.angleTo(b), o = g.weld[I[i + k]] * 3; w[o] += c.x * an; w[o + 1] += c.y * an; w[o + 2] += c.z * an; } }
  g.nor = new Float32Array(g.n * 3); for (let i = 0; i < g.n; i++) { const o = g.weld[i] * 3, l = 1 / (Math.hypot(w[o], w[o + 1], w[o + 2]) || 1); g.nor[i * 3] = w[o] * l; g.nor[i * 3 + 1] = w[o + 1] * l; g.nor[i * 3 + 2] = w[o + 2] * l; } g.wnor = w;
}
function seamNormals(g, nor) { for (let i = 0; i < g.n; i++) { const x = nor[i * 3], y = nor[i * 3 + 1], z = nor[i * 3 + 2], l = 1 / (Math.hypot(x, y, z) || 1); g.nor[i * 3] = x * l; g.nor[i * 3 + 1] = y * l; g.nor[i * 3 + 2] = z * l; } }
function bakeSimpleAO(g) { for (let i = 0; i < g.n; i++) g.ao[i] = 255 * (0.72 + 0.28 * Math.min(1, Math.max(0, g.nor[i * 3 + 1] * 0.8 + 0.6))); }

/** Direction in which hair lies: away from the nose along the surface (gradient of the distance over the skin). */
function flow(g, asset) {
  const n = g.wn, P = new Float32Array(n * 3), adj = Array.from({ length: n }, () => []), I = g.idx, W = g.weld; for (let i = 0; i < g.n; i++) { const o = W[i] * 3; P[o] = g.pos[i * 3]; P[o + 1] = g.pos[i * 3 + 1]; P[o + 2] = g.pos[i * 3 + 2]; }
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = W[I[i + k]], b = W[I[i + (k + 1) % 3]]; if (a !== b) { adj[a].push(b); adj[b].push(a); } }
  const D = new Float32Array(n).fill(1e9); let nose = 0, bz = -1e9; for (let i = 0; i < g.n; i++) { const p = asset.bones[g.bi[i * 4]]; const z = g.pos[i * 3 + 2] + (p && p.part === 'head' ? 100 : 0) - Math.abs(g.pos[i * 3]) * 0.5; if (z > bz) { bz = z; nose = W[i]; } }
  D[nose] = 0; const heap = [[0, nose]]; while (heap.length) { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1; if (l >= heap.length) break; if (l + 1 < heap.length && heap[l + 1][0] < heap[l][0]) l++; if (heap[l][0] >= heap[i][0]) break; [heap[i], heap[l]] = [heap[l], heap[i]]; i = l; } }
    const [d, v] = top; if (d > D[v]) continue; for (const u of adj[v]) { const e = d + Math.hypot(P[u * 3] - P[v * 3], P[u * 3 + 1] - P[v * 3 + 1], P[u * 3 + 2] - P[v * 3 + 2]); if (e < D[u] - 1e-7) { D[u] = e; let i = heap.length; heap.push([e, u]); while (i > 0) { const q = (i - 1) >> 1; if (heap[q][0] <= heap[i][0]) break; [heap[i], heap[q]] = [heap[q], heap[i]]; i = q; } } } }
  const G = new Float32Array(n * 3), a = new V(), b = new V(), c = new V(), m = new V(), t = new V();
  for (let i = 0; i < I.length; i += 3) { const x = W[I[i]], y = W[I[i + 1]], z = W[I[i + 2]]; if (D[x] > 1e8 || D[y] > 1e8 || D[z] > 1e8) continue; a.set(P[y * 3] - P[x * 3], P[y * 3 + 1] - P[x * 3 + 1], P[y * 3 + 2] - P[x * 3 + 2]); b.set(P[z * 3] - P[x * 3], P[z * 3 + 1] - P[x * 3 + 1], P[z * 3 + 2] - P[x * 3 + 2]); m.crossVectors(a, b); const ar = m.lengthSq(); if (ar < 1e-18) continue;
    c.crossVectors(m, a).multiplyScalar(-(D[z] - D[x])).add(t.crossVectors(b, m).multiplyScalar(-(D[y] - D[x]))).multiplyScalar(-1 / ar); const w = Math.sqrt(ar); for (const v of [x, y, z]) { G[v * 3] += c.x * w; G[v * 3 + 1] += c.y * w; G[v * 3 + 2] += c.z * w; } }
  let F = new Float32Array(n * 3); const N = g.wnor, norm = (A, i, nx, ny, nz) => { let x = A[i * 3], y = A[i * 3 + 1], z = A[i * 3 + 2]; const d = x * nx + y * ny + z * nz; x -= d * nx; y -= d * ny; z -= d * nz; const l = Math.hypot(x, y, z); if (l < 1e-6) return null; return [x / l, y / l, z / l]; };
  for (let pass = 0; pass < 4; pass++) { const src = pass ? F : G, out = new Float32Array(n * 3); for (let i = 0; i < n; i++) { let x = src[i * 3], y = src[i * 3 + 1], z = src[i * 3 + 2]; if (pass) for (const u of adj[i]) { x += src[u * 3] * 0.5; y += src[u * 3 + 1] * 0.5; z += src[u * 3 + 2] * 0.5; } const l = 1 / (Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1); out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z; let r = norm(out, i, N[i * 3] * l, N[i * 3 + 1] * l, N[i * 3 + 2] * l); if (!r) { out[i * 3] = 0; out[i * 3 + 1] = -0.5; out[i * 3 + 2] = -1; r = norm(out, i, N[i * 3] * l, N[i * 3 + 1] * l, N[i * 3 + 2] * l) || [0, 0, -1]; } out[i * 3] = r[0]; out[i * 3 + 1] = r[1]; out[i * 3 + 2] = r[2]; } F = out; }
  // on body and legs mix in the plain "backwards and down": the distance field has singular points at the shoulders
  for (let i = 0; i < g.n; i++) { const b = asset.bones[g.bi[i * 4]]; if (!b || (b.part !== 'body' && b.part !== 'leg')) continue; const v = W[i] * 3, l = 1 / (Math.hypot(N[v], N[v + 1], N[v + 2]) || 1), nx = N[v] * l, ny = N[v + 1] * l, nz = N[v + 2] * l, y0 = b.part === 'leg' ? -1 : -0.45, z0 = b.part === 'leg' ? -0.25 : -0.9, d = y0 * ny + z0 * nz; let x = F[v] * 0.35 - d * nx, y = F[v + 1] * 0.35 + y0 - d * ny, z = F[v + 2] * 0.35 + z0 - d * nz; const q = 1 / (Math.hypot(x, y, z) || 1); F[v] = x * q; F[v + 1] = y * q; F[v + 2] = z * q; }
  g.flow = new Float32Array(g.n * 3); for (let i = 0; i < g.n; i++) for (let k = 0; k < 3; k++) g.flow[i * 3 + k] = F[W[i] * 3 + k];
}

/** Splits every triangle in four; new points lie on the smooth surface given by the vertex normals (point-normal triangles). */
function subdivide(g) {
  const E = new Map(), I = g.idx, pairs = [], out = new Uint32Array(I.length * 4), mid = (a, b) => { const k = a < b ? a * 65536 + b : b * 65536 + a; let v = E.get(k); if (v === undefined) { v = g.n + pairs.length; pairs.push([a, b]); E.set(k, v); } return v; };
  for (let i = 0, o = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2], x = mid(a, b), y = mid(b, c), z = mid(c, a); out.set([a, x, z, x, b, y, z, y, c, x, y, z], o); o += 12; }
  const n = g.n + pairs.length, r = { n, idx: out }, grow = (A, k) => { const B = new A.constructor(n * k); B.set(A); return B; }; r.pos = grow(g.pos, 3); r.uv = grow(g.uv, 2); r.bi = grow(g.bi, 4); r.bw = grow(g.bw, 4); r.fur = grow(g.fur, 1); r.ao = grow(g.ao, 1); r.gl = grow(g.gl, 1); r.flow = grow(g.flow, 3);
  const p = g.pos, N = g.nor, acc = new Float32Array(256);
  pairs.forEach(([a, b], j) => {
    const v = g.n + j, A = a * 3, B = b * 3, dx = p[B] - p[A], dy = p[B + 1] - p[A + 1], dz = p[B + 2] - p[A + 2], da = dx * N[A] + dy * N[A + 1] + dz * N[A + 2], db = dx * N[B] + dy * N[B + 1] + dz * N[B + 2], nn = N[A] * N[B] + N[A + 1] * N[B + 1] + N[A + 2] * N[B + 2];
    let ox = (-da * N[A] + db * N[B]) / 8, oy = (-da * N[A + 1] + db * N[B + 1]) / 8, oz = (-da * N[A + 2] + db * N[B + 2]) / 8, f = Math.min(1, Math.max(0, (nn + 0.3) / 0.6)); const ol = Math.hypot(ox, oy, oz) * f, lim = 0.16 * Math.hypot(dx, dy, dz); if (ol > lim) f *= lim / ol;
    r.pos[v * 3] = (p[A] + p[B]) / 2 + ox * f; r.pos[v * 3 + 1] = (p[A + 1] + p[B + 1]) / 2 + oy * f; r.pos[v * 3 + 2] = (p[A + 2] + p[B + 2]) / 2 + oz * f; r.uv[v * 2] = (g.uv[a * 2] + g.uv[b * 2]) / 2; r.uv[v * 2 + 1] = (g.uv[a * 2 + 1] + g.uv[b * 2 + 1]) / 2; r.fur[v] = (g.fur[a] + g.fur[b]) / 2; r.ao[v] = (g.ao[a] + g.ao[b]) / 2; r.gl[v] = (g.gl[a] + g.gl[b]) / 2; for (let k = 0; k < 3; k++) r.flow[v * 3 + k] = (g.flow[A + k] + g.flow[B + k]) / 2;
    const ids = []; for (const q of [a, b]) for (let k = 0; k < 4; k++) { const w = g.bw[q * 4 + k]; if (!w) continue; const id = g.bi[q * 4 + k]; if (!acc[id]) ids.push(id); acc[id] += w; } ids.sort((x, y) => acc[y] - acc[x]); let s = 0; const t = ids.slice(0, 4), sum = t.reduce((x, y) => x + acc[y], 0); t.forEach((id, k) => { const w = Math.floor(acc[id] / sum * 255); r.bi[v * 4 + k] = id; r.bw[v * 4 + k] = w; s += w; }); r.bw[v * 4] += 255 - s; for (const id of ids) acc[id] = 0;
  });
  weld(r); normals(r); return r;
}

// ---- extra pieces: horns, hair cards, eyes
function decodeParts(parts, S) {
  return parts.map(p => { const n = p.pos.length / 3, s = p.scale || S[0], g = { n, kind: KIND[p.kind] ?? 2, solid: !!p.solid, pos: Float32Array.from(p.pos, v => v * s), uv: p.uv ? Float32Array.from(p.uv, v => v / 1000) : new Float32Array(n * 2), bi: new Uint8Array(n * 4), bw: new Uint8Array(n * 4), col: new Uint8Array(n * 4), idx: Uint32Array.from(p.idx), fur: new Uint8Array(n), ao: p.ao ? Uint8Array.from(p.ao) : new Uint8Array(n).fill(235), gl: new Uint8Array(n).fill((p.gloss ?? 0.4) * 255), flow: new Float32Array(n * 3) };
    for (let i = 0; i < n; i++) { if (p.bi) for (let k = 0; k < 4; k++) { g.bi[i * 4 + k] = p.bi[i * 4 + k]; g.bw[i * 4 + k] = p.bw[i * 4 + k]; } else { g.bi[i * 4] = p.b; g.bw[i * 4] = 255; } const c = p.col.length > 3 ? i * 3 : 0; g.col.set([p.col[c], p.col[c + 1], p.col[c + 2], 255], i * 4); if (p.dir) for (let k = 0; k < 3; k++) g.flow[i * 3 + k] = p.dir[i * 3 + k] / 127; }
    weld(g); normals(g); if (p.nor) for (let i = 0; i < n * 3; i++) g.nor[i] = p.nor[i] / 127; return g; });
}
function thin(p, k) { const idx = []; for (let i = 0; i < p.idx.length; i += 6) if ((i / 6 | 0) % k === 0) for (let j = 0; j < 6; j++) idx.push(p.idx[i + j]); return { ...p, idx: Uint32Array.from(idx) }; }
function eyeParts(eyes, lod) {
  const W = lod ? 10 : 20, H = lod ? 6 : 12, out = [], up = new V(), x = new V(), y = new V(), z = new V(), d = new V();
  for (const e of eyes) { const n = (W + 1) * (H + 1), g = { n, kind: KIND.eye, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), uv: new Float32Array(n * 2), bi: new Uint8Array(n * 4), bw: new Uint8Array(n * 4), col: new Uint8Array(n * 4), fur: new Uint8Array(n), ao: new Uint8Array(n).fill(255), gl: new Uint8Array(n).fill(255), flow: new Float32Array(n * 3), idx: null }, idx = []; const c = e.iris || [60, 36, 18], pup = { round: 0, slit: 128, bar: 255 }[e.pupil || 'round'];
    z.fromArray(e.n).normalize(); up.set(0, 1, 0); x.crossVectors(up, z).normalize(); y.crossVectors(z, x);
    for (let j = 0, i = 0; j <= H; j++) for (let k = 0; k <= W; k++, i++) { const th = j / H * Math.PI * 0.62, ph = k / W * Math.PI * 2; d.copy(z).multiplyScalar(Math.cos(th)).addScaledVector(x, Math.sin(th) * Math.cos(ph)).addScaledVector(y, Math.sin(th) * Math.sin(ph)); for (let q = 0; q < 3; q++) { g.pos[i * 3 + q] = e.p[q] + d.getComponent(q) * e.r; g.nor[i * 3 + q] = d.getComponent(q); } g.uv[i * 2] = Math.sin(th) * Math.cos(ph) * (th > Math.PI / 2 ? 2 : 1); g.uv[i * 2 + 1] = Math.sin(th) * Math.sin(ph) * (th > Math.PI / 2 ? 2 : 1); g.bi[i * 4] = e.b; g.bw[i * 4] = 255; g.col.set([c[0], c[1], c[2], pup], i * 4); if (j < H && k < W) idx.push(i, i + W + 1, i + 1, i + 1, i + W + 1, i + W + 2); }
    g.idx = Uint32Array.from(idx); out.push(g); }
  return out;
}
function merge(g, idx, ex) {
  const n = ex.reduce((s, p) => s + p.n, g.n), m = { n, idx: new Uint32Array(ex.reduce((s, p) => s + p.idx.length, idx.length)) }, cat = (k, w, C, def) => { const A = new C(n * w); if (g[k]) A.set(g[k]); else if (def !== undefined) A.fill(def, 0, g.n * w); let o = g.n * w; for (const p of ex) { if (p[k] && typeof p[k] !== 'number') A.set(p[k], o); o += p.n * w; } return A; };
  m.pos = cat('pos', 3, Float32Array); m.nor = cat('nor', 3, Float32Array); m.uv = cat('uv', 2, Float32Array); m.bi = cat('bi', 4, Uint8Array); m.bw = cat('bw', 4, Uint8Array); m.fur = cat('fur', 1, Uint8Array); m.ao = cat('ao', 1, Uint8Array); m.gl = cat('gl', 1, Uint8Array); m.flow = cat('flow', 3, Float32Array); m.col = cat('col', 4, Uint8Array, 255);
  m.kind = new Uint8Array(n); let o = g.n, q = idx.length; m.idx.set(idx); for (const p of ex) { m.kind.fill(p.kind, o, o + p.n); for (let i = 0; i < p.idx.length; i++) m.idx[q + i] = p.idx[i] + o; o += p.n; q += p.idx.length; } return m;
}
