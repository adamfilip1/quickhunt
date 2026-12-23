// Bullet against animal: the posed skin is computed on the CPU, only when somebody asks, once per pose.
import { KIND } from './loader.js';

/** Collision surface of one instance. Uses the base mesh (about 1500 triangles) plus part of the fur depth. */
export class HitMesh {
  constructor(asset, furLen) {
    const g = asset.base, n = g.wn, W = g.weld; this.n = n; this.src = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); this.bi = new Uint8Array(n * 4); this.bw = new Float32Array(n * 4); this.p = new Float32Array(n * 3); this.version = -1;
    for (let i = 0; i < g.n; i++) { const v = W[i], f = furLen * g.fur[i] / 255 * 0.4; for (let k = 0; k < 3; k++) this.src[v * 3 + k] = g.pos[i * 3 + k] + g.nor[i * 3 + k] * f; for (let k = 0; k < 4; k++) { this.bi[v * 4 + k] = g.bi[i * 4 + k]; this.bw[v * 4 + k] = g.bw[i * 4 + k] / 255; } }
    const T = []; for (let i = 0; i < g.idx.length; i += 3) { const a = W[g.idx[i]], b = W[g.idx[i + 1]], c = W[g.idx[i + 2]]; if (a !== b && b !== c && a !== c) T.push(a, b, c); } this.t = Uint32Array.from(T); this.m = T.length / 3; this.part = []; for (let i = 0; i < this.m; i++) { const v = this.t[i * 3]; this.part.push(asset.bones[this.bi[v * 4]].part); }
    this.c = new Float32Array(this.m * 4); // bounding sphere per triangle
  }
  update(M, version) {
    if (this.version === version) return; this.version = version; const { src: s, bi, bw, p, t, c } = this;
    for (let i = 0; i < this.n; i++) { const x = s[i * 3], y = s[i * 3 + 1], z = s[i * 3 + 2]; let X = 0, Y = 0, Z = 0; for (let k = i * 4, e = k + 4; k < e; k++) { const w = bw[k]; if (!w) continue; const o = bi[k] * 16; X += w * (M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12]); Y += w * (M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13]); Z += w * (M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14]); } p[i * 3] = X; p[i * 3 + 1] = Y; p[i * 3 + 2] = Z; }
    for (let i = 0; i < this.m; i++) { const a = t[i * 3] * 3, b = t[i * 3 + 1] * 3, d = t[i * 3 + 2] * 3, x = (p[a] + p[b] + p[d]) / 3, y = (p[a + 1] + p[b + 1] + p[d + 1]) / 3, z = (p[a + 2] + p[b + 2] + p[d + 2]) / 3; let r = 0; for (const q of [a, b, d]) { const e = (p[q] - x) ** 2 + (p[q + 1] - y) ** 2 + (p[q + 2] - z) ** 2; if (e > r) r = e; } c[i * 4] = x; c[i * 4 + 1] = y; c[i * 4 + 2] = z; c[i * 4 + 3] = Math.sqrt(r); }
  }
  /** first triangle on the segment a -> a+d: {u, i, n} or null */
  ray(ax, ay, az, dx, dy, dz) {
    const { p, t, c } = this, dd = dx * dx + dy * dy + dz * dz || 1e-12; let best = 2, at = -1;
    for (let i = 0; i < this.m; i++) {
      const cx = c[i * 4] - ax, cy = c[i * 4 + 1] - ay, cz = c[i * 4 + 2] - az, r = c[i * 4 + 3]; let k = (cx * dx + cy * dy + cz * dz) / dd; k = k < 0 ? 0 : k > 1 ? 1 : k; const ex = cx - dx * k, ey = cy - dy * k, ez = cz - dz * k; if (ex * ex + ey * ey + ez * ez > r * r) continue;
      const a = t[i * 3] * 3, b = t[i * 3 + 1] * 3, d = t[i * 3 + 2] * 3, x1 = p[b] - p[a], y1 = p[b + 1] - p[a + 1], z1 = p[b + 2] - p[a + 2], x2 = p[d] - p[a], y2 = p[d + 1] - p[a + 1], z2 = p[d + 2] - p[a + 2], hx = dy * z2 - dz * y2, hy = dz * x2 - dx * z2, hz = dx * y2 - dy * x2, det = x1 * hx + y1 * hy + z1 * hz; if (Math.abs(det) < 1e-14) continue;
      const f = 1 / det, sx = ax - p[a], sy = ay - p[a + 1], sz = az - p[a + 2], u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue; const qx = sy * z1 - sz * y1, qy = sz * x1 - sx * z1, qz = sx * y1 - sy * x1, v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) continue; const w = f * (x2 * qx + y2 * qy + z2 * qz); if (w >= 0 && w <= 1 && w < best) { best = w; at = i; }
    }
    if (at < 0) return null; const a = t[at * 3] * 3, b = t[at * 3 + 1] * 3, d = t[at * 3 + 2] * 3, x1 = p[b] - p[a], y1 = p[b + 1] - p[a + 1], z1 = p[b + 2] - p[a + 2], x2 = p[d] - p[a], y2 = p[d + 1] - p[a + 1], z2 = p[d + 2] - p[a + 2]; let nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; const l = (nx * dx + ny * dy + nz * dz > 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1); return { u: best, i: at, nx: nx * l, ny: ny * l, nz: nz * l };
  }
  /** closest approach of the segment a -> a+d to the skin (assumes they do not intersect) */
  near(ax, ay, az, dx, dy, dz, o) {
    const { p, t, c, n } = this, dd = dx * dx + dy * dy + dz * dz || 1e-12; let best = 1e18, bv = 0; o.d2 = 1e18;
    for (let i = 0; i < n; i++) { const x = p[i * 3] - ax, y = p[i * 3 + 1] - ay, z = p[i * 3 + 2] - az; let k = (x * dx + y * dy + z * dz) / dd; k = k < 0 ? 0 : k > 1 ? 1 : k; const q = (x - dx * k) ** 2 + (y - dy * k) ** 2 + (z - dz * k) ** 2; if (q < best) { best = q; bv = i; o.d2 = q; o.u = k; o.x = p[i * 3]; o.y = p[i * 3 + 1]; o.z = p[i * 3 + 2]; o.v = i; } }
    for (let i = 0; i < this.m; i++) {
      const cx = c[i * 4] - ax, cy = c[i * 4 + 1] - ay, cz = c[i * 4 + 2] - az; let k = (cx * dx + cy * dy + cz * dz) / dd; k = k < 0 ? 0 : k > 1 ? 1 : k; const e = Math.sqrt((cx - dx * k) ** 2 + (cy - dy * k) ** 2 + (cz - dz * k) ** 2) - c[i * 4 + 3]; if (e > 0 && e * e >= o.d2) continue; const a = t[i * 3] * 3, b = t[i * 3 + 1] * 3, d = t[i * 3 + 2] * 3;
      segseg(ax, ay, az, dx, dy, dz, p, a, b, o); segseg(ax, ay, az, dx, dy, dz, p, b, d, o); segseg(ax, ay, az, dx, dy, dz, p, d, a, o); inside(ax, ay, az, 0, p, a, b, d, o); inside(ax + dx, ay + dy, az + dz, 1, p, a, b, d, o); o.t = o.hit ? i : o.t; o.hit = false;
    }
    return o;
  }
}
/** segment (a, d) against the triangle edge i-j */
function segseg(ax, ay, az, dx, dy, dz, p, i, j, o) {
  const ex = p[j] - p[i], ey = p[j + 1] - p[i + 1], ez = p[j + 2] - p[i + 2], rx = ax - p[i], ry = ay - p[i + 1], rz = az - p[i + 2], A = dx * dx + dy * dy + dz * dz, E = ex * ex + ey * ey + ez * ez || 1e-12, F = ex * rx + ey * ry + ez * rz, C = dx * rx + dy * ry + dz * rz, B = dx * ex + dy * ey + dz * ez, D = A * E - B * B; let s = D > 1e-12 ? (B * F - C * E) / D : 0; s = s < 0 ? 0 : s > 1 ? 1 : s; let t = (B * s + F) / E; if (t < 0) { t = 0; s = -C / A; } else if (t > 1) { t = 1; s = (B - C) / A; } s = s < 0 ? 0 : s > 1 ? 1 : s;
  const x = p[i] + ex * t, y = p[i + 1] + ey * t, z = p[i + 2] + ez * t, q = (ax + dx * s - x) ** 2 + (ay + dy * s - y) ** 2 + (az + dz * s - z) ** 2; if (q < o.d2) { o.d2 = q; o.u = s; o.x = x; o.y = y; o.z = z; o.hit = true; }
}
/** end point of the segment against the inside of a triangle */
function inside(x, y, z, u, p, a, b, c, o) {
  const x1 = p[b] - p[a], y1 = p[b + 1] - p[a + 1], z1 = p[b + 2] - p[a + 2], x2 = p[c] - p[a], y2 = p[c + 1] - p[a + 1], z2 = p[c + 2] - p[a + 2], vx = x - p[a], vy = y - p[a + 1], vz = z - p[a + 2], d00 = x1 * x1 + y1 * y1 + z1 * z1, d01 = x1 * x2 + y1 * y2 + z1 * z2, d11 = x2 * x2 + y2 * y2 + z2 * z2, d20 = vx * x1 + vy * y1 + vz * z1, d21 = vx * x2 + vy * y2 + vz * z2, D = d00 * d11 - d01 * d01; if (Math.abs(D) < 1e-18) return; const v = (d11 * d20 - d01 * d21) / D, w = (d00 * d21 - d01 * d20) / D; if (v < 0 || w < 0 || v + w > 1) return; const X = p[a] + x1 * v + x2 * w, Y = p[a + 1] + y1 * v + y2 * w, Z = p[a + 2] + z1 * v + z2 * w, q = (x - X) ** 2 + (y - Y) ** 2 + (z - Z) ** 2; if (q < o.d2) { o.d2 = q; o.u = u; o.x = X; o.y = Y; o.z = Z; o.hit = true; }
}
export { KIND };
