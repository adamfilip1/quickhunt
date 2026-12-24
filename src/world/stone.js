// A stone is as solid as it looks: bullets, eyes and walkers all meet the skin that is drawn (stones.js), not a smooth egg around it.
import { N, LO, SPAN, SKINS } from './stones.js';

const SKIN = SKINS.map(s => { const b = atob(s), a = new Float32Array(N * N); for (let i = 0; i < a.length; i++) a[i] = LO + b.charCodeAt(i) / 255 * SPAN; return a; }), FAR = SKIN.map(a => a.reduce((m, v) => Math.max(m, v), 0));
const at = Float64Array.of(0, 0);

/** How far the skin of shape s lies from its middle in direction (x, y, z), in units of the stone's half sizes. */
export function skinAt(s, x, y, z) {
  const A = SKIN[s], l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / l, v = z / l; if (y < 0) { const a = u; u = (1 - Math.abs(v)) * (a < 0 ? -1 : 1); v = (1 - Math.abs(a)) * (v < 0 ? -1 : 1); }
  const p = (u * 0.5 + 0.5) * (N - 1), q = (v * 0.5 + 0.5) * (N - 1), i = Math.min(N - 2, p | 0), j = Math.min(N - 2, q | 0), a = p - i, b = q - j, k = j * N + i; return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + N] * (1 - a) + A[k + N + 1] * a) * b;
}
const over = (s, x, y, z) => { const l = Math.sqrt(x * x + y * y + z * z); return l < 1e-6 ? -1 : l - skinAt(s, x, y, z); };

/** Distance along a ray to stone o, -1 for a miss, 0 from inside. Writes the normal of the skin to n. (dx, dy, dz) is a unit vector. */
export function hitStone(o, ox, oy, oz, dx, dy, dz, n) {
  const { shape: s, c, sn, rx, ry, rz } = o, ex = ox - o.x, ez = oz - o.z, px = (ex * c - ez * sn) / rx, py = (oy - o.y) / ry, pz = (ex * sn + ez * c) / rz, qx = (dx * c - dz * sn) / rx, qy = dy / ry, qz = (dx * sn + dz * c) / rz, R = FAR[s];
  const A = qx * qx + qy * qy + qz * qz, B = px * qx + py * qy + pz * qz, D = B * B - A * (px * px + py * py + pz * pz - R * R); if (D < 0) return -1; const r = Math.sqrt(D), end = (r - B) / A, k = Math.sqrt(A); if (end < 0) return -1;
  let t = Math.max(0, (-B - r) / A), was = t, h = over(s, px + qx * t, py + qy * t, pz + qz * t); if (h <= 0 && t === 0) return 0;
  while (h > 0) { was = t; t += Math.max(0.03, h * 0.6) / k; if (t > end) return -1; h = over(s, px + qx * t, py + qy * t, pz + qz * t); }
  for (let i = 0; i < 12; i++) { const m = (was + t) / 2; if (over(s, px + qx * m, py + qy * m, pz + qz * m) > 0) was = m; else t = m; }
  const x = px + qx * t, y = py + qy * t, z = pz + qz * t, e = 0.05, gx = (over(s, x + e, y, z) - over(s, x - e, y, z)) / rx, gy = (over(s, x, y + e, z) - over(s, x, y - e, z)) / ry, gz = (over(s, x, y, z + e) - over(s, x, y, z - e)) / rz, nx = gx * c + gz * sn, nz = gz * c - gx * sn, l = Math.sqrt(nx * nx + gy * gy + nz * nz) || 1; n[0] = nx / l; n[1] = gy / l; n[2] = nz / l; return t;
}

/** Gives stone o its ring (what a walker has to stay outside of: the widest reach of everything above the ground) and its real top. Only + - * / and sqrt, like the rest of the map. */
export function ringStone(o, heightAt) {
  const K = 72, C = 0.9961946980917455, S = 0.08715574274765817, ring = new Float32Array(K * 2); let top = -1e9, sx = 0, cz = 1; // 72 steps of 5 degrees
  for (let k = 0; k < K; k++) { const ux = sx * o.rx, uz = cz * o.rz, wx = ux * o.c + uz * o.sn, wz = uz * o.c - ux * o.sn; let m = 0.3; for (let i = -23; i <= 25; i++) { const y = i / 25, c = Math.sqrt(1 - y * y), r = skinAt(o.shape, sx * c, y, cz * c), h = o.y + r * y * o.ry; top = Math.max(top, h); if (r * c > m && h > heightAt(o.x + wx * r * c, o.z + wz * r * c) - 0.05) m = r * c; } ring[k * 2] = o.x + wx * m; ring[k * 2 + 1] = o.z + wz * m; const q = sx * C + cz * S; cz = cz * C - sx * S; sx = q; }
  o.top = top; return setRing(o, ring);
}
/** Scenery: nobody walks there, so it needs no ring. */
export const farStone = o => { o.top = o.y + o.ry * FAR[o.shape]; o.ring = null; o.far = Math.max(o.rx, o.rz) * FAR[o.shape]; return o; };
/** ring: the corners x, z, x, z ... of what is solid. */
export function setRing(o, ring) { let far = 0; for (let i = 0; i < ring.length; i += 2) far = Math.max(far, Math.sqrt((ring[i] - o.x) ** 2 + (ring[i + 1] - o.z) ** 2)); o.ring = ring; o.far = far; return o; }

/** Where a circle has to go to stand outside the ring of o: [x, z], or null when it already does. */
export function pushOut(o, x, z, radius) {
  const ex = x - o.x, ez = z - o.z, lim = o.far + radius; if (ex * ex + ez * ez >= lim * lim) return null; const P = o.ring; if (!P) return null; const n = P.length; let best = 1e18, bx = x, bz = z, inside = false;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const ax = P[j], az = P[j + 1], dx = P[i] - ax, dz = P[i + 1] - az, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), qx = ax + dx * k, qz = az + dz * k, d = (x - qx) * (x - qx) + (z - qz) * (z - qz); if (d < best) { best = d; bx = qx; bz = qz; } if ((az > z) !== (P[i + 1] > z) && x < ax + (z - az) / dz * dx) inside = !inside; }
  const d = Math.sqrt(best); if (!inside && d >= radius - 1e-6) return null; let nx = x - bx, nz = z - bz; if (d < 1e-5) { nx = ex; nz = ez; } else if (inside) { nx = -nx; nz = -nz; } const l = Math.sqrt(nx * nx + nz * nz) || 1; at[0] = bx + nx / l * radius; at[1] = bz + nz / l * radius; return at;
}
