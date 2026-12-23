// One small tileable 3D texture shared by all animals. Sampling it with the rest-pose position gives every hair a fixed
// place on the body: no UV stretching, no seams, and mip maps fade it out in the distance.
//   R  hair profile: 1 on the axis of a tall hair, falling to 0 between hairs     G  smooth noise (clumps, colour drift)
//   B  random number per hair                                                      A  cracked skin: 0 in a crack, 1 on a plate
import * as THREE from 'three';

export const STRANDS_PER_TILE = 14, PLATES_PER_TILE = 7;
const N = 80;
let tex = null, users = 0;

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function build() {
  const d = new Uint8Array(N * N * N * 4), r = rng(11), w = i => ((i % N) + N) % N, best = new Float32Array(N * N * N);
  // hairs: one jittered point per cell, splatted as a paraboloid
  const C = STRANDS_PER_TILE, cs = N / C, R = cs * 0.92, K = Math.ceil(R);
  for (let a = 0; a < C; a++) for (let b = 0; b < C; b++) for (let c = 0; c < C; c++) {
    const px = (a + r()) * cs, py = (b + r()) * cs, pz = (c + r()) * cs, tall = 0.45 + 0.55 * Math.pow(r(), 0.6), id = r() * 255, ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
    for (let z = -K; z <= K; z++) for (let y = -K; y <= K; y++) for (let x = -K; x <= K; x++) {
      const dx = ix + x + 0.5 - px, dy = iy + y + 0.5 - py, dz = iz + z + 0.5 - pz, q = (dx * dx + dy * dy + dz * dz) / (R * R); if (q >= 1) continue;
      const v = tall * (1 - q), o = w(ix + x) + N * (w(iy + y) + N * w(iz + z)); if (v > best[o]) { best[o] = v; d[o * 4] = v * 255; d[o * 4 + 2] = id; }
    }
  }
  // smooth noise: three octaves of periodic value noise
  const lat = [5, 10, 20].map(n => { const g = new Float32Array(n * n * n); for (let i = 0; i < g.length; i++) g[i] = r(); return { n, g }; }), amp = [0.55, 0.3, 0.15];
  const vn = ({ n, g }, x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let u = x - X, v = y - Y, t = z - Z; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); t = t * t * (3 - 2 * t); const at = (i, j, k) => g[(X + i) % n + n * ((Y + j) % n + n * ((Z + k) % n))];
    const m = (a, b, k) => a + (b - a) * k; return m(m(m(at(0, 0, 0), at(1, 0, 0), u), m(at(0, 1, 0), at(1, 1, 0), u), v), m(m(at(0, 0, 1), at(1, 0, 1), u), m(at(0, 1, 1), at(1, 1, 1), u), v), t); };
  // skin plates: distance to the border between the two nearest cells
  const P = PLATES_PER_TILE, pc = N / P, pts = new Float32Array(P * P * P * 3); for (let i = 0; i < pts.length; i++) pts[i] = r();
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
    let g = 0; for (let k = 0; k < 3; k++) { const f = lat[k].n / N; g += amp[k] * vn(lat[k], x * f, y * f, z * f); } d[o * 4 + 1] = Math.min(255, Math.max(0, (g - 0.5) * 1.7 * 255 + 127));
    const X = (x + 0.5) / pc, Y = (y + 0.5) / pc, Z = (z + 0.5) / pc, cx = Math.floor(X), cy = Math.floor(Y), cz = Math.floor(Z); let d1 = 9, d2 = 9;
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = (((cx + i + P) % P) + P * (((cy + j + P) % P) + P * ((cz + k + P) % P))) * 3, ex = cx + i + pts[q] - X, ey = cy + j + pts[q + 1] - Y, ez = cz + k + pts[q + 2] - Z, e = ex * ex + ey * ey + ez * ez; if (e < d1) { d2 = d1; d1 = e; } else if (e < d2) d2 = e; }
    d[o * 4 + 3] = Math.min(255, (Math.sqrt(d2) - Math.sqrt(d1)) * 420);
  }
  const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t;
}
/** The shared texture (created on first use). */
export function strandTexture() { users++; return tex || (tex = build()); }
export function releaseStrandTexture() { if (--users <= 0 && tex) { tex.dispose(); tex = null; users = 0; } }
