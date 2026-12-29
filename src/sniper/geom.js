// A small modelling kit for hard-surface and organic parts. Used by the rifle, the bullet, the high seat and the remote sniper.
// Everything is added to a Mesher in local units (the rifle works in millimetres), then build() welds the points,
// computes crease-aware normals (sharp edges stay sharp, round ones stay round) and returns one indexed BufferGeometry.
//
// Vertex attributes: position, normal, uv (metres, so textures keep one density everywhere), uv1 (0..1 unique, only if used),
// color = rgb albedo (sRGB 0..1 as painted, converted to linear) and surf = (roughness, metalness, wear, kind/255).
// `ao` is a separate one-byte attribute so that a baked array can be dropped in later.
import * as THREE from 'three';

const TAU = Math.PI * 2;
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Monotone-ish interpolation through sorted keys [[x, y1, y2...], ...]: cubic Hermite with limited slopes. Returns an array of values. */
export function curve(keys, x, out = []) {
  const n = keys.length; let i = 0; if (x <= keys[0][0]) { for (let k = 1; k < keys[0].length; k++) out[k - 1] = keys[0][k]; return out; } if (x >= keys[n - 1][0]) { for (let k = 1; k < keys[0].length; k++) out[k - 1] = keys[n - 1][k]; return out; }
  while (x > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = (x - a[0]) / h, p = keys[i - 1], q = keys[i + 2];
  for (let k = 1; k < a.length; k++) {
    const d = (b[k] - a[k]) / h, d0 = p ? (a[k] - p[k]) / (a[0] - p[0]) : d, d1 = q ? (q[k] - b[k]) / (q[0] - b[0]) : d;
    const m0 = d0 * d <= 0 ? 0 : 2 * d0 * d / (d0 + d), m1 = d1 * d <= 0 ? 0 : 2 * d1 * d / (d1 + d), t2 = t * t, t3 = t2 * t;
    out[k - 1] = (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * b[k] + (t3 - t2) * h * m1;
  }
  return out;
}
/** Repeatable random numbers. */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const _c = new THREE.Color(), _v = new THREE.Vector3(), _m = new THREE.Matrix4();

export class Mesher {
  /** unit: size of one local unit in metres. */
  constructor(unit = 1) { this.unit = unit; this.P = []; this.U = []; this.W = []; this.F = []; this.S = []; this.stack = [new THREE.Matrix4()]; this.brush(0x808080, 0.5, 0, 0); this.hasUV1 = false; this.U1 = []; this.cuts = []; }
  /** Remember this spot: the finished geometry says in userData.cuts where in its index it is, so that everything before it can be left out (setDrawRange). */
  cut() { this.cuts.push(this.F.length / 3); return this; }

  // ---- state
  /** Colour (hex), roughness, metalness and kind for everything added from now on. */
  brush(c, r = 0.5, m = 0, kind = 0) { _c.set(c); this.b = [_c.r, _c.g, _c.b, r, m, kind]; this.bi = this.S.push(this.b) - 1; return this; }
  push(m) { this.stack.push(this.top.clone().multiply(m)); return this; }
  pop() { this.stack.pop(); return this; }
  get top() { return this.stack[this.stack.length - 1]; }
  /** Run fn with a transform: position x,y,z, rotation (radians, order XYZ), uniform or [x,y,z] scale. */
  at(x, y, z, rx, ry, rz, fn, s = 1) { const e = new THREE.Euler(rx, ry, rz), q = new THREE.Quaternion().setFromEuler(e), S = Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s); this.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, S)); fn(this); this.pop(); return this; }

  // ---- primitives
  vert(x, y, z, u = 0, v = 0, wear = 0, u1 = 0, v1 = 0) { _v.set(x, y, z).applyMatrix4(this.top); const i = this.P.length / 3; this.P.push(_v.x, _v.y, _v.z); this.U.push(u, v); this.U1.push(u1, v1); this.W.push(wear, this.bi); return i; }
  tri(a, b, c) { this.F.push(a, b, c); }
  quad(a, b, c, d) { this.F.push(a, b, c, a, c, d); }

  /**
   * Turned part around the z axis. prof: [[z, r, wear?], ...] from one end to the other; the outside is on the side where r is positive
   * when z grows (go from low z to high z on the outside, back down on the inside).
   * mod(angle, z, r, i) may return another radius (knurling, flats). a0..a1: partial turn.
   */
  lathe(prof, { seg = 40, x = 0, y = 0, mod = null, a0 = 0, a1 = TAU, uvR = 0, flip = false } = {}) {
    const n = prof.length, full = Math.abs(a1 - a0 - TAU) < 1e-6, rows = []; let L = 0; const R = uvR || Math.max(...prof.map(p => p[1])) * 0.8;
    for (let i = 0; i < n; i++) { const [z, r, w = 0] = prof[i]; if (i) L += Math.hypot(z - prof[i - 1][0], r - prof[i - 1][1]); const row = []; for (let j = 0; j <= seg; j++) { const a = lerp(a0, a1, j / seg), q = mod ? mod(a, z, r, i) : r; row.push(this.vert(x + Math.cos(a) * q, y + Math.sin(a) * q, z, L * this.unit, (a - a0) * R * this.unit, w)); } rows.push(row); }
    for (let i = 0; i + 1 < n; i++) for (let j = 0; j < seg; j++) { const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j + 1], d = rows[i + 1][j]; if (flip) this.quad(a, d, c, b); else this.quad(a, b, c, d); }
    return { rows, full };
  }

  /** Skin over closed rings: rings = [[[x,y,z,(wear)],...], ...], all with the same number of points, counter-clockwise seen from +direction. */
  loft(rings, { capA = false, capB = false, uv1 = null, uScale = 1, vScale = 1 } = {}) {
    const n = rings.length, m = rings[0].length, rows = []; let L = 0, prev = null;
    for (let i = 0; i < n; i++) { const R = rings[i]; let cx = 0, cy = 0, cz = 0; for (const p of R) { cx += p[0]; cy += p[1]; cz += p[2]; } cx /= m; cy /= m; cz /= m; if (prev) L += Math.hypot(cx - prev[0], cy - prev[1], cz - prev[2]); prev = [cx, cy, cz]; let c = 0; const row = []; for (let j = 0; j <= m; j++) { const p = R[j % m], q = R[(j + m - 1) % m]; if (j) c += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); const t = uv1 ? uv1(i, j / m) : [0, 0]; row.push(this.vert(p[0], p[1], p[2], L * this.unit * uScale, c * this.unit * vScale, p[3] || 0, t[0], t[1])); } rows.push(row); }
    for (let i = 0; i + 1 < n; i++) for (let j = 0; j < m; j++) this.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]);
    const cap = (R, f) => { let cx = 0, cy = 0, cz = 0; for (const p of R) { cx += p[0]; cy += p[1]; cz += p[2]; } cx /= m; cy /= m; cz /= m; const o = this.vert(cx, cy, cz, cx * this.unit, cy * this.unit), r = R.map(p => this.vert(p[0], p[1], p[2], p[0] * this.unit, p[1] * this.unit, p[3] || 0)); for (let j = 0; j < m; j++) f ? this.tri(o, r[(j + 1) % m], r[j]) : this.tri(o, r[j], r[(j + 1) % m]); };
    if (capA) cap(rings[0], true); if (capB) cap(rings[n - 1], false); return rows;
  }

  /** Push a flat polygon [[x,y],...] (counter-clockwise, convex or star-shaped around its centre) along z with bevelled ends and support loops for wear. */
  extrude(poly, z0, z1, { bevel = 0, wear = 1, capA = true, capB = true } = {}) {
    let cx = 0, cy = 0; for (const p of poly) { cx += p[0]; cy += p[1]; } cx /= poly.length; cy /= poly.length; const ins = d => inset(poly, d), ring = (P, z, w) => P.map(p => [p[0], p[1], z, w]); const R = [];
    if (bevel) { const b = bevel; R.push(ring(ins(b), z0, wear), ring(poly, z0 + b, wear), ring(poly, z0 + b * 2.2, 0), ring(poly, z1 - b * 2.2, 0), ring(poly, z1 - b, wear), ring(ins(b), z1, wear)); } else R.push(ring(poly, z0, 0), ring(poly, z1, 0));
    this.loft(R, { capA, capB }); return this;
  }

  /** Box with bevelled edges, centred on x,y,z. */
  box(x, y, z, w, h, d, b = 0, wear = 1) { const a = w / 2, c = h / 2, k = Math.min(b, a * 0.9, c * 0.9); const P = k ? [[a - k, -c], [a, -c + k], [a, c - k], [a - k, c], [-a + k, c], [-a, c - k], [-a, -c + k], [-a + k, -c]] : [[a, -c], [a, c], [-a, c], [-a, -c]]; this.push(_m.clone().makeTranslation(x, y, z)); this.extrude(P, -d / 2, d / 2, { bevel: k, wear }); this.pop(); return this; }

  /** Sweep a round or given profile along points [[x,y,z,(scale)],...]. profile: [[a,b],...] in the plane across the path (a = side, b = up). */
  sweep(pts, r, { seg = 12, profile = null, up = [0, 1, 0], capA = true, capB = true, wear = 0 } = {}) {
    const n = pts.length, prof = profile || Array.from({ length: seg }, (_, j) => [Math.cos(j / seg * TAU), Math.sin(j / seg * TAU)]), T = new THREE.Vector3(), U = new THREE.Vector3(...up), S = new THREE.Vector3(), rings = [];
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], p = pts[i], k = (p[3] ?? 1) * (profile ? 1 : r); T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); S.crossVectors(U, T); if (S.lengthSq() < 1e-6) S.set(1, 0, 0); S.normalize(); U.crossVectors(T, S).normalize(); rings.push(prof.map(q => [p[0] + (S.x * q[0] + U.x * q[1]) * k, p[1] + (S.y * q[0] + U.y * q[1]) * k, p[2] + (S.z * q[0] + U.z * q[1]) * k, wear])); }
    this.loft(rings, { capA, capB }); return this;
  }

  /** Ball or egg. */
  ball(x, y, z, rx, ry = rx, rz = rx, seg = 20, rows = 12) { const g = []; for (let i = 0; i <= rows; i++) { const t = i / rows * Math.PI, row = []; for (let j = 0; j <= seg; j++) { const a = j / seg * TAU; row.push(this.vert(x + Math.sin(t) * Math.cos(a) * rx, y + Math.sin(t) * Math.sin(a) * ry, z - Math.cos(t) * rz, a * rx * this.unit, t * rz * this.unit)); } g.push(row); } for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = g[i][j], b = g[i][j + 1], c = g[i + 1][j + 1], d = g[i + 1][j]; if (i) this.tri(a, b, c); if (i < rows - 1) this.tri(a, c, d); } return this; }

  /**
   * Weld, compute normals, convert to metres. creaseDeg: edges sharper than this stay hard.
   * keys: {ao: Uint8Array|null} optional baked occlusion for this exact mesh.
   */
  build(creaseDeg = 38, { ao = null, uv1 = false } = {}) {
    const { P, U, U1, W, F, S } = this, nV = P.length / 3, nF = F.length / 3, q = this.unit < 0.01 ? 1000 : 1e4, cosC = Math.cos(creaseDeg * Math.PI / 180);
    // weld by position
    const weld = new Int32Array(nV), map = new Map(); for (let i = 0; i < nV; i++) { const k = Math.round(P[i * 3] * q) + '_' + Math.round(P[i * 3 + 1] * q) + '_' + Math.round(P[i * 3 + 2] * q); let w = map.get(k); if (w === undefined) { w = map.size; map.set(k, w); } weld[i] = w; }
    // face normals, weighted by the corner angle
    const N = new Float32Array(nF * 3), cnt = new Int32Array(map.size + 1), ok = new Uint8Array(nF);
    for (let f = 0; f < nF; f++) { const a = F[f * 3], b = F[f * 3 + 1], c = F[f * 3 + 2]; const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-12 || weld[a] === weld[b] || weld[b] === weld[c] || weld[a] === weld[c]) continue; ok[f] = 1; N[f * 3] = x / l; N[f * 3 + 1] = y / l; N[f * 3 + 2] = z / l; cnt[weld[a] + 1]++; cnt[weld[b] + 1]++; cnt[weld[c] + 1]++; }
    for (let i = 0; i < map.size; i++) cnt[i + 1] += cnt[i]; const adj = new Int32Array(cnt[map.size]), fill = cnt.slice(); for (let f = 0; f < nF; f++) if (ok[f]) for (let k = 0; k < 3; k++) adj[fill[weld[F[f * 3 + k]]]++] = f;
    const ang = (f, w) => { let k = 0; while (weld[F[f * 3 + k]] !== w) k++; const a = F[f * 3 + k], b = F[f * 3 + (k + 1) % 3], c = F[f * 3 + (k + 2) % 3]; const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2]; return Math.acos(clamp((ux * vx + uy * vy + uz * vz) / (Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz)), -1, 1)); };
    const out = new Map(), pos = [], nor = [], uv = [], uvb = [], col = [], sur = [], idx = [], cuts = [];
    for (let f = 0; f < nF; f++) { if (this.cuts[cuts.length] === f) cuts.push(idx.length); if (!ok[f]) continue; const fx = N[f * 3], fy = N[f * 3 + 1], fz = N[f * 3 + 2]; for (let k = 0; k < 3; k++) { const i = F[f * 3 + k], w = weld[i]; let x = 0, y = 0, z = 0; for (let a = cnt[w]; a < cnt[w + 1]; a++) { const g = adj[a], gx = N[g * 3], gy = N[g * 3 + 1], gz = N[g * 3 + 2]; if (gx * fx + gy * fy + gz * fz > cosC) { const t = ang(g, w); x += gx * t; y += gy * t; z += gz * t; } } const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; const key = i + ',' + Math.round(x * 60) + ',' + Math.round(y * 60) + ',' + Math.round(z * 60); let o = out.get(key); if (o === undefined) { o = pos.length / 3; out.set(key, o); const s = S[W[i * 2 + 1]], un = this.unit; pos.push(P[i * 3] * un, P[i * 3 + 1] * un, P[i * 3 + 2] * un); nor.push(x, y, z); uv.push(U[i * 2], U[i * 2 + 1]); uvb.push(U1[i * 2], U1[i * 2 + 1]); col.push(s[0] * 255, s[1] * 255, s[2] * 255, 255); sur.push(s[3] * 255, s[4] * 255, W[i * 2] * 255, s[5]); } idx.push(o); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (uv1) g.setAttribute('uv1', new THREE.Float32BufferAttribute(uvb, 2));
    const n = pos.length / 3, C = new Uint8Array(n * 4), Q = new Uint8Array(n * 4), A = new Uint8Array(n).fill(255); for (let i = 0; i < n * 4; i++) { C[i] = Math.round(Math.sqrt(clamp(col[i] / 255, 0, 1)) * 255); Q[i] = Math.round(sur[i]); } // colour is stored as a square root: 8 bits are plenty for blacks then
    if (ao && ao.length === n) A.set(ao); for (let i = 0; i < n; i++) C[i * 4 + 3] = A[i];
    g.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aSurf', new THREE.BufferAttribute(Q, 4, true)); g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); g.userData.cuts = cuts; g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

/** Polygon moved inwards by d (mitred). */
export function inset(poly, d) { const n = poly.length; return poly.map((p, i) => { const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n]; let ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1]; const lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1; ux /= lu; uy /= lu; vx /= lv; vy /= lv; const nx = -uy - vy, ny = ux + vx, k = d * 2 / Math.max(0.35, nx * nx + ny * ny); return [p[0] + nx * k, p[1] + ny * k]; }); }
/** Points of an arc in the xy plane. */
export function arc(cx, cy, r, a0, a1, n) { return Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }); }
/** Rounded rectangle, counter-clockwise. */
export function roundRect(w, h, r, n = 4, cx = 0, cy = 0) { const a = w / 2 - r, b = h / 2 - r, H = Math.PI / 2; return [...arc(cx + a, cy + b, r, 0, H, n), ...arc(cx - a, cy + b, r, H, 2 * H, n), ...arc(cx - a, cy - b, r, 2 * H, 3 * H, n), ...arc(cx + a, cy - b, r, 3 * H, 4 * H, n)]; }
/** Superellipse ring point: t 0..1 counter-clockwise from the top (+y), seen from +z. */
export function squircle(t, w, h, n) { const a = t * TAU + Math.PI / 2, c = Math.cos(a), s = Math.sin(a), e = 2 / n; return [Math.sign(c) * Math.abs(c) ** e * w, Math.sign(s) * Math.abs(s) ** e * h]; }
/** Smooth a polyline with Catmull-Rom. */
export function spline(pts, per = 6) { const out = [], n = pts.length, d = pts[0].length; for (let i = 0; i + 1 < n; i++) { const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)]; for (let k = 0; k < per; k++) { const t = k / per, t2 = t * t, t3 = t2 * t; out.push(Array.from({ length: d }, (_, a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t3))); } } out.push(pts[n - 1].slice()); return out; }
