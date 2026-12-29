// Grows the trees and bushes of the hollow. Pure JavaScript (no three.js): every function returns plain typed arrays.
// Shapes follow TREE_SHAPE in map.js exactly, because trunks stop bullets and crowns block the view: the trunk has the radius the ray
// caster uses, it is bare below the crown, and all foliage stays inside the crown ellipsoid that the map layout was proven with.
import { rng, TREE_SHAPE, FIR_CROWN } from './map.js';

/** Tiles of assets/flora/leaves_*.webp, 4 columns x 2 rows. The birch twig hangs: it grows from the TOP edge of its tile. */
export const TILE = { spruce: 0, spray: 1, beechA: 2, beechB: 3, oak: 4, birch: 5, hazel: 6, twig: 7 };
/** Layers of the bark array texture. */
export const BARK = { fir: 0, beech: 1, birch: 2, oak: 3, dead: 4 };
/** Height in metres each kind is modelled at; instances are scaled uniformly by h / this. */
export const MODEL_H = { fir: 24, beech: 24, birch: 17.5, oak: 24, dead: 12 };

const PI2 = Math.PI * 2, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z) || 1;

/** Growing vertex list. aux = wind weight, wind phase, ambient occlusion, extra (moss for bark, tint for leaves), all 0..1. */
class Builder {
  constructor() { this.p = []; this.n = []; this.u = []; this.a = []; this.i = []; }
  v(x, y, z, nx, ny, nz, u, v, w, ph, ao, k) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.a.push(w, ph, ao, k); return this.p.length / 3 - 1; }
  q(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  done() { const u8 = this.a.map(v => Math.round(clamp(v, 0, 1) * 255)); return { pos: new Float32Array(this.p), nor: new Float32Array(this.n), uv: new Float32Array(this.u), aux: new Uint8Array(u8), idx: this.p.length / 3 > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), tris: this.i.length / 3 }; }
}

/** Trunk radius at height fraction f: the same formula as the ray caster in map.js. */
export const trunkRadius = (r, f) => r * (f < 0.03 ? 1.22 - f * 7.3 : 1 - 0.72 * f);

/** A tube along pts [{x,y,z,r}] with rotation-free frames. o: sides, tile (metres per texture repeat), whole (whole repeats around: no seam), wind [from,to], ph, ao, moss, lobes(angle, i) -> radius factor. */
function tube(B, pts, o) {
  const n = pts.length, S = o.sides; let tx, ty, tz, ux = 1, uy = 0, uz = 0, L = o.v0 || 0, first = B.p.length / 3; const tile = o.tile || 1, around = PI2 * pts[0].r / tile, rep = o.whole ? Math.max(1, Math.round(around)) : Math.max(0.12, around);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], p = pts[i]; tx = b.x - a.x; ty = b.y - a.y; tz = b.z - a.z; let l = len3(tx, ty, tz); tx /= l; ty /= l; tz /= l;
    if (i === 0) { if (Math.abs(ty) > 0.9) { ux = 1; uy = 0; uz = 0; } else { ux = -tz; uy = 0; uz = tx; } } let d = ux * tx + uy * ty + uz * tz; ux -= tx * d; uy -= ty * d; uz -= tz * d; l = len3(ux, uy, uz); ux /= l; uy /= l; uz /= l;
    const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux; if (i) L += len3(p.x - pts[i - 1].x, p.y - pts[i - 1].y, p.z - pts[i - 1].z);
    const f = i / (n - 1), w = lerp(o.wind?.[0] || 0, o.wind?.[1] || 0, f);
    for (let k = 0; k <= S; k++) { const an = k / S * PI2, c = Math.cos(an), s = Math.sin(an), R = p.r * (o.lobes ? o.lobes(an, i, p) : 1), nx = ux * c + wx * s, ny = uy * c + wy * s, nz = uz * c + wz * s; B.v(p.x + nx * R, p.y + ny * R, p.z + nz * R, nx, ny, nz, k / S * rep, L / tile, w, o.ph || 0, o.ao?.call ? o.ao(f) : o.ao ?? 1, o.moss?.call ? o.moss(f) : o.moss || 0); }
  }
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < S; k++) { const a = first + i * (S + 1) + k, b = a + S + 1; B.q(a, a + 1, b + 1, b); }
  if (o.cap) { const p = pts[n - 1], c = B.v(p.x + tx * p.r * o.cap, p.y + ty * p.r * o.cap, p.z + tz * p.r * o.cap, tx, ty, tz, 0.5, 0.5, o.wind?.[1] || 0, o.ph || 0, 1, 0), s = first + (n - 1) * (S + 1); for (let k = 0; k < S; k++) B.i.push(s + k, s + k + 1, c); }
}

/** The stem from the ground to `top` (fraction of h), standing exactly on the map's cylinder; it only starts to sway above `straight`. */
function trunk(B, R, h, r, o) {
  const rings = o.rings, pts = [], ph = R() * 6, ph2 = R() * 6, sway = o.sway * h, st = o.straight ?? 0.3, axis = f => { const k = Math.max(0, f - st) / (1 - st); return [Math.sin(k * 3.1 + ph) * sway * k - Math.sin(ph) * sway * k, Math.sin(k * 2.3 + ph2) * sway * k - Math.sin(ph2) * sway * k]; };
  for (let i = 0; i < rings; i++) { const q = i / (rings - 1), f = o.top * (q < 0.35 ? q * q / 0.35 * 0.9 + q * 0.1 : lerp(0.35 * 0.9 + 0.035, 1, (q - 0.35) / 0.65)), [ax, az] = axis(f); pts.push({ x: ax, y: f * h - (i ? 0 : 0.35), z: az, r: trunkRadius(r, f), f }); }
  const roots = 4 + Math.floor(R() * 3), ra = R() * 6, bump = o.bump ?? 0.03, b1 = R() * 6, b2 = R() * 6;
  tube(B, pts, { sides: o.sides, whole: true, tile: o.tile || 1.05, wind: [0, 0], moss: f => 1 - smooth(0, 0.32, f), ao: f => 0.55 + 0.45 * smooth(0, 0.03, f), cap: o.cap || 0,
    lobes: (an, i, p) => { const y = p.f * h, flare = Math.exp(-Math.max(0, y) * 3.2); return 1 + flare * (o.flare ?? 0.30) * 0.75 * (0.45 + 0.55 * (0.5 + 0.5 * Math.cos(an * roots + ra))) + bump * (Math.sin(an * 2 + y * 0.9 + b1) * 0.6 + Math.sin(an * 3 - y * 1.7 + b2) * 0.4); } });
  return axis;
}

/** How far out in the crown ellipsoid a point lies (1 = its surface). Cards that would reach outside are made smaller: nothing may block a view that the map promises to be clear. */
const crownFit = (rx, ry, ym) => (x, y, z) => Math.sqrt((x * x + z * z) / (rx * rx) + ((y - ym) / ry) ** 2);

/** One leafy card. Root at (x,y,z), growing along d, facing n (both are made orthogonal here). bend > 0 lets the tip hang; seg 1 or 2. nrm(x,y,z,nx,ny,nz) -> smooth normal for lighting. */
function card(B, x, y, z, dx, dy, dz, nx, ny, nz, L, W, tile, o) {
  let l = len3(dx, dy, dz); dx /= l; dy /= l; dz /= l; if (o.fit) { let f = 1; while (f > 0.3 && o.fit(x + dx * L * f, y + dy * L * f, z + dz * L * f) > 1) f -= 0.1; if (f <= 0.3) { if (o.fit(x, y, z) > 0.98) return; f = 0.3; } L *= f; W *= 0.35 + 0.65 * f; } let k = nx * dx + ny * dy + nz * dz; nx -= dx * k; ny -= dy * k; nz -= dz * k; l = len3(nx, ny, nz); nx /= l; ny /= l; nz /= l; const sx = dy * nz - dz * ny, sy = dz * nx - dx * nz, sz = dx * ny - dy * nx;
  const u0 = (tile % 4) / 4 + 0.004, u1 = u0 + 0.242, row = tile >> 2, hang = tile === TILE.birch, vb = 1 - (row + (hang ? 0.012 : 0.992)) / 2, vt = 1 - (row + (hang ? 0.99 : 0.01)) / 2, seg = o.seg || 1, flip = o.flip, first = B.p.length / 3; let cx = x - dx * L * 0.02, cy = y - dy * L * 0.02, cz = z - dz * L * 0.02;
  for (let i = 0; i <= seg; i++) { const t = i / seg, dr = o.bend ? -o.bend * L * t * t : 0, px = cx + dx * L * t, py = cy + dy * L * t + dr, pz = cz + dz * L * t, w = W * 0.5;
    for (let s = -1; s <= 1; s += 2) { const X = px + sx * w * s, Y = py + sy * w * s, Z = pz + sz * w * s, N = o.nrm(X, Y, Z, nx, ny, nz), ao = o.aoAt ? o.aoAt(X, Y, Z) : 1; B.v(X, Y, Z, N[0], N[1], N[2], (s < 0) !== !!flip ? u0 : u1, lerp(vb, vt, t), clamp(o.wind + 0.25 * t, 0, 1), o.ph, ao, o.tint); } }
  for (let i = 0; i < seg; i++) { const a = first + i * 2; B.q(a, a + 1, a + 3, a + 2); }
}

// ---- spruce ----------------------------------------------------------------------------------------------------------
function fir(seed, lod) {
  const R = rng(seed), h = MODEL_H.fir, S = TREE_SHAPE.fir, r = S.r * h, cr = S.cr * h, cy = S.cy * h, wood = new Builder(), leaf = new Builder(), hh = (h - cy) / 2, ym = cy + hh;
  const axis = trunk(wood, R, h, r, { sides: [16, 8, 5][lod], rings: [16, 8, 4][lod], top: 0.985, sway: 0.006, straight: 0.4, flare: 0.34 }), H = h - cy, E = FIR_CROWN.map(([c, q, w]) => [cy + c * H, q * H, w * cr]), fit = (x, y, z) => Math.min(...E.map(([c, q, w]) => Math.sqrt((x * x + z * z) / (w * w) + ((y - c) / q) ** 2))), cone = y => cr * 1.02 * Math.pow(clamp(1 - (y - cy) / H, 0, 1), 0.9) + 0.18, limit = y => Math.min(cone(y), Math.max(...E.map(([c, q, w]) => w * Math.sqrt(Math.max(0.0004, 1 - ((y - c) / q) ** 2)))));
  const nrm = (x, y, z, nx, ny, nz) => { const up = 0.42, k = 0.30 * Math.sign(nx * x + ny * 2 + nz * z || 1), l0 = len3(x, 0, z); let a = x / l0 + nx * k, b = up + ny * k + 0.25 * (y - ym) / hh, c = z / l0 + nz * k; const l = len3(a, b, c); return [a / l, b / l, c / l]; };
  const aoAt = (x, y, z) => { const q = Math.sqrt(x * x + z * z) / Math.max(0.5, limit(y)); return clamp(0.16 + 0.84 * smooth(0.05, 0.98, q), 0, 1) * (0.72 + 0.28 * smooth(cy, h, y)); };
  if (lod === 0) for (let i = 0; i < 26; i++) { const f = lerp(0.05, S.cy, Math.pow(R(), 0.7)), y = f * h, a = R() * PI2, L = lerp(0.12, 0.62, R() * f / S.cy), [ax, az] = axis(f), rr = trunkRadius(r, f) * 0.9, c = Math.cos(a), s = Math.sin(a), dr = -0.1 - R() * 0.35; tube(wood, [0, 0.5, 1].map(t => ({ x: ax + c * (rr + L * t), y: y + dr * L * t * t, z: az + s * (rr + L * t), r: 0.016 * (1 - 0.75 * t) })), { sides: 3, tile: 0.5, wind: [0, 0.05], ao: 0.8 }); } // dry stubs
  let y = cy + 0.42, a0 = R() * 6, w = 0; const step = lod === 2 ? 1.9 : 1;
  while (y < h - 0.35) {
    const t = (y - cy) / (h - cy), n = lod === 2 ? 4 : t > 0.93 ? 3 : 4 + (R() < 0.62 ? 1 : 0); a0 += 2.4 + R() * 0.6;
    for (let k = 0; k < n; k++) {
      const az = a0 + k / n * PI2 + (R() - 0.5) * 0.5, y0 = y + (R() - 0.5) * 0.26, L = Math.max(0.35, limit(y0 - 0.12) * 0.98 * lerp(0.62, 1.0, Math.pow(R(), 0.6))), c = Math.cos(az), s = Math.sin(az), [ax, az_] = axis(y0 / h), ph = R(), tint = R();
      const e0 = Math.tan(lerp(-0.02, 0.72, Math.pow(t, 0.9)) + (R() - 0.5) * 0.12), sag = lerp(0.36, 0.05, t), P = q => { const d = L * q; return [ax + c * d, y0 + e0 * d - sag * L * q * q + 0.13 * L * q * q * q * q, az_ + s * d]; };
      if (lod === 0) tube(wood, [0, 0.35, 0.7, 1].map(q => { const p = P(q); return { x: p[0], y: p[1], z: p[2], r: (0.012 + 0.011 * L) * (1 - 0.82 * q) }; }), { sides: 3, tile: 0.6, wind: [0, 0.35], ph, ao: q => 0.45 + 0.4 * q });
      const O = { nrm, aoAt, fit, ph, tint };
      if (lod === 0) {
        const pairs = Math.max(1, Math.round(L / 0.42));
        for (let j = 0; j < pairs; j++) for (const sd of [-1, 1]) { const q = lerp(0.24, 0.90, (j + 0.25 + R() * 0.5) / pairs), p = P(q), an = az + sd * lerp(1.15, 0.72, q), lc = clamp(lerp(1.0, 0.62, q) * lerp(0.7, 1, L / cr), 0.4, 1.05) * (0.85 + R() * 0.3), dd = -0.30 - R() * 0.35 + 0.5 * t, roll = (R() - 0.5) * 1.3; card(leaf, p[0], p[1], p[2], Math.cos(an), dd, Math.sin(an), Math.sin(an) * roll, 1, -Math.cos(an) * roll, lc, lc * 0.86, R() < 0.55 ? TILE.spruce : TILE.spray, { ...O, wind: 0.25 + 0.3 * q, flip: R() < 0.5 }); }
        for (let j = 0; j < 2 + (L > 1.7 ? 1 : 0); j++) { const q = lerp(0.28, 0.85, (j + R()) / 3), p = P(q), lc = lerp(0.72, 0.45, t) * (0.8 + R() * 0.4), an = R() * PI2; card(leaf, p[0], p[1] + 0.03, p[2], c * 0.25 + (R() - 0.5) * 0.3, -1, s * 0.25 + (R() - 0.5) * 0.3, Math.cos(an), 0, Math.sin(an), lc, lc * 0.8, TILE.spruce, { ...O, wind: 0.35, flip: R() < 0.5 }); }
        const p = P(0.8), g = P(1), lc = clamp(L * 0.42, 0.45, 0.95); card(leaf, p[0], p[1], p[2], g[0] - p[0], g[1] - p[1] - 0.02, g[2] - p[2], (R() - 0.5) * 0.7, 1, (R() - 0.5) * 0.7, lc, lc * 0.85, TILE.spray, { ...O, wind: 0.6 });
      } else { const p = P(0.12), m = P(0.9), W = lod === 1 ? 1.0 : 1.5; card(leaf, p[0], p[1], p[2], m[0] - p[0], m[1] - p[1], m[2] - p[2], (R() - 0.5) * 0.8, 1, (R() - 0.5) * 0.8, L * 0.98, L * 0.92 * W, TILE.spray, { ...O, wind: 0.4, flip: R() < 0.5 }); if (lod === 1) { const q = P(0.3); card(leaf, q[0], q[1] + 0.12, q[2], m[0] - q[0], m[1] - q[1] - 0.28 * L, m[2] - q[2], -s, 0.25, c, L * 0.72, L * 0.62, TILE.spray, { ...O, wind: 0.4 }); } }
    }
    y += lerp(0.62, 0.34, t) * (0.7 + R() * 0.6) * step; w++;
  }
  const [tx, tz] = axis(0.97); for (let k = 0; k < (lod ? 2 : 4); k++) { const a = k * 1.7 + a0; card(leaf, tx, h * 0.955, tz, Math.cos(a) * 0.12, 1, Math.sin(a) * 0.12, Math.sin(a), 0, -Math.cos(a), h * 0.045 - 0.02, 0.62, TILE.spruce, { nrm, aoAt, ph: 0.5, tint: 0.5, wind: 0.4 }); }
  return { wood: wood.done(), leaf: leaf.done() };
}

// ---- beech, birch, oak ------------------------------------------------------------------------------------------------
const LEAFY = {
  beech: { tiles: [TILE.beechA, TILE.beechB], limbs: 17, clusters: 132, per: 13, size: 1.25, rad: 1.15, flat: 0.75, rise: 0.75, gnarl: 0.05, lead: 0.86, flare: 0.34, sway: 0.012 },
  birch: { tiles: [TILE.birch], limbs: 14, clusters: 96, per: 12, size: 0.95, rad: 0.8, flat: 0, rise: 1.25, gnarl: 0.05, lead: 0.93, flare: 0.18, sway: 0.022, hang: 1 },
  oak: { tiles: [TILE.oak], limbs: 13, clusters: 140, per: 12, size: 1.35, rad: 1.25, flat: 0.45, rise: 0.5, gnarl: 0.16, lead: 0.66, flare: 0.42, sway: 0.014 },
};
function broadleaf(kind, seed, lod) {
  const K = LEAFY[kind], R = rng(seed), h = MODEL_H[kind], S = TREE_SHAPE[kind], r = S.r * h, cr = S.cr * h * 0.92, cy = S.cy * h, hh = (h - cy) / 2, ym = cy + hh, wood = new Builder(), leaf = new Builder(), T = lod === 2 ? 5 : lod === 1 ? 8 : 18;
  const axis = trunk(wood, R, h, r, { sides: T, rings: [16, 9, 4][lod], top: K.lead, sway: K.sway, straight: 0.28, flare: K.flare, bump: kind === 'oak' ? 0.06 : 0.025 }), at = f => { const [x, z] = axis(f); return [x, f * h, z]; };
  const rho = (x, y, z) => Math.sqrt((x * x + z * z) / (cr * cr) + ((y - ym) / hh) ** 2);
  const nrm = (x, y, z, nx, ny, nz) => { const qx = x / cr, qy = (y - ym) / hh, qz = z / cr, s = nx * qx + ny * (qy + 0.6) + nz * qz < 0 ? -0.36 : 0.36, a = qx + nx * s, b = qy + 0.30 + ny * s, c = qz + nz * s, l = len3(a, b, c); return [a / l, b / l, c / l]; };
  const fit = crownFit(cr, hh, ym), aoAt = (x, y, z) => clamp((0.14 + 0.86 * smooth(0.30, 1.0, rho(x, y, z))) * (0.70 + 0.30 * smooth(cy, h, y)), 0, 1);
  // limbs: from the trunk out to a point on the shell of the crown
  const limbs = [], margin = K.size * 0.62; const inside = (p, m) => { const q = rho(p[0], p[1], p[2]), lim = 1 - m / Math.min(cr, hh); if (q > lim) { const k = lim / q; p[0] *= k; p[2] *= k; p[1] = ym + (p[1] - ym) * k; } return p; };
  for (let i = 0; i < K.limbs; i++) {
    const t = (i + 0.5) / K.limbs, a = i * 2.39996 + R() * 0.7, el = Math.asin(clamp(lerp(-0.62, 0.97, Math.pow(t, 0.85)), -1, 1)), c = Math.cos(el), e = inside([Math.cos(a) * c * cr, ym + Math.sin(el) * hh, Math.sin(a) * c * cr], margin * 0.9), out = Math.hypot(e[0], e[2]), fs = clamp((e[1] - out * K.rise * lerp(0.55, 1.1, R())) / h, S.cy * 0.93, K.lead - 0.04), b = at(fs), r0 = trunkRadius(r, fs) * lerp(0.34, 0.5, R()) * lerp(1.1, 0.6, t), n = [7, 4, 2][lod], pts = [], g1 = R() * 6, g2 = R() * 6;
    for (let k = 0; k < n; k++) { const q = k / (n - 1), up = Math.pow(q, 1.35), g = K.gnarl * out * Math.sin(q * 3.14); pts.push({ x: lerp(b[0], e[0], q) + Math.sin(q * 5 + g1) * g, y: lerp(b[1], e[1], up) + 0.10 * out * Math.sin(q * 3.14), z: lerp(b[2], e[2], q) + Math.cos(q * 4.3 + g2) * g, r: lerp(r0, 0.02, Math.pow(q, 0.75)) }); }
    limbs.push({ pts, ph: R(), r0 }); if (lod < 2) tube(wood, pts, { sides: lod ? 3 : 6, tile: 0.9, wind: [0, 0.30], ph: limbs[i].ph, ao: q => 0.5 + 0.25 * q });
  }
  const l1 = R() * 6, l2 = R() * 6, l3 = R() * 6, lump = (a, sy) => 0.74 + 0.20 * Math.sin(a * 3 + l1 + sy * 2.2) * Math.sqrt(1 - sy * sy) + 0.15 * Math.sin(a * 2 - sy * 4.1 + l2) + 0.11 * Math.sin(a * 5 + sy * 6 + l3);
  const clusters = lod === 2 ? Math.round(K.clusters * 0.45) : K.clusters;
  for (let i = 0; i < clusters; i++) {
    const u = (i + 0.5) / clusters, a = i * 2.39996 + R() * 0.9, sy = clamp(1 - 2 * u + (R() - 0.5) * 0.1, -1, 1), sh = lerp(0.38, 1, Math.pow(R(), 0.5)) * Math.min(1, lump(a, sy)), c = Math.sqrt(1 - sy * sy), e = inside([Math.cos(a) * c * cr * sh, ym + sy * hh * sh, Math.sin(a) * c * cr * sh], margin);
    let best = null, bd = 1e9; for (const L of limbs) for (let k = 1; k < L.pts.length; k++) { const p = L.pts[k], dy = e[1] - p.y, d = (p.x - e[0]) ** 2 + (dy < 0 ? 2.5 : 1) * dy * dy + (p.z - e[2]) ** 2; if (d < bd) { bd = d; best = [p, L]; } }
    const [p, Lm] = best, ph = clamp(Lm.ph + (R() - 0.5) * 0.2, 0, 1), tint = R(), dl = Math.sqrt(bd);
    if (lod === 0) tube(wood, [0, 0.33, 0.67, 1].map(q => ({ x: lerp(p.x, e[0], q), y: lerp(p.y, e[1], q) + Math.sin(q * 3.14) * 0.09 * dl, z: lerp(p.z, e[2], q), r: lerp(Math.min(p.r * 0.7, 0.012 + 0.016 * dl), 0.006, q) })), { sides: 3, tile: 0.7, wind: [0.2, 0.5], ph, ao: 0.6 });
    const per = lod === 0 ? K.per : lod === 1 ? 3 : 1, size = K.size * [1, 1.75, 2.9][lod], ox = e[0] - p.x, oy = e[1] - p.y, oz = e[2] - p.z, ol = len3(ox, oy, oz);
    for (let k = 0; k < per; k++) {
      const s = size * (0.72 + R() * 0.5), th = R() * PI2, uy = R() * 2 - 1, ur = Math.sqrt(1 - uy * uy), rr = K.rad * (lod ? 0.35 : Math.cbrt(R())); const bx = e[0] + Math.cos(th) * ur * rr - ox / ol * s * 0.4, by = e[1] + uy * rr * (K.flat ? 0.6 : 0.9), bz = e[2] + Math.sin(th) * ur * rr - oz / ol * s * 0.4;
      let dx, dy, dz, nx, ny, nz; if (K.hang) { dx = (R() - 0.5) * 0.7; dy = -1; dz = (R() - 0.5) * 0.7; const q = R() * PI2; nx = Math.cos(q); ny = 0; nz = Math.sin(q); }
      else { dx = ox / ol * 0.9 + Math.cos(th) * 0.9; dy = 0.18 + (R() - 0.5) * 0.7; dz = oz / ol * 0.9 + Math.sin(th) * 0.9; nx = (R() - 0.5) * 1.6 * (1.15 - K.flat); ny = 1; nz = (R() - 0.5) * 1.6 * (1.15 - K.flat); if (k % 3 === 2) { nx = R() - 0.5; ny = 0.25; nz = R() - 0.5; } }
      card(leaf, bx, by + (K.hang ? s * 0.45 : 0), bz, dx, dy, dz, nx, ny, nz, s, s, K.tiles[Math.floor(R() * K.tiles.length)], { nrm, aoAt, fit, ph, tint: clamp(tint + (R() - 0.5) * 0.3, 0, 1), wind: 0.55, flip: R() < 0.5, bend: K.hang ? 0 : 0.12, seg: 1 });
    }
  }
  return { wood: wood.done(), leaf: leaf.done() };
}

// ---- a snag: bare, broken trunk with stubs ------------------------------------------------------------------------------
function dead(seed, lod) {
  const R = rng(seed), h = MODEL_H.dead, S = TREE_SHAPE.dead, r = S.r * h, wood = new Builder(), axis = trunk(wood, R, h, r, { sides: [16, 9, 5][lod], rings: [18, 9, 4][lod], top: 0.965, sway: 0.012, straight: 0.45, flare: 0.36, bump: 0.05, cap: 0.6 });
  if (lod < 2) for (let i = 0; i < (lod ? 8 : 20); i++) { const f = lerp(0.24, 0.93, R()), [ax, az] = axis(f), rr = trunkRadius(r, f) * 0.85, a = R() * PI2, L = lerp(0.12, S.cr * h * 0.95, R() * R()), c = Math.cos(a), s = Math.sin(a), up = (R() - 0.35) * 0.8, q0 = 0.012 + 0.03 * R(); tube(wood, [0, 0.4, 0.75, 1].map(q => ({ x: ax + c * (rr + L * q) + s * Math.sin(q * 3) * 0.06, y: f * h + up * L * q - 0.12 * L * q * q, z: az + s * (rr + L * q) - c * Math.sin(q * 3) * 0.06, r: q0 * (1 - 0.7 * q) })), { sides: 5 - lod * 2, tile: 0.6, wind: [0, 0.04], ao: 0.9, cap: 0.6 }); }
  return { wood: wood.done(), leaf: null };
}

/** kind: 'fir'|'beech'|'birch'|'oak'|'dead'; lod 0 (near, about 8-10k triangles), 1 (about 1k), 2 (about 200, shadows). -> { wood, leaf|null } blocks { pos, nor, uv, aux, idx, tris }. */
export function growTree(kind, seed, lod) { return kind === 'fir' ? fir(seed, lod) : kind === 'dead' ? dead(seed, lod) : broadleaf(kind, seed, lod); }

/** Bushes 0 hazel, 1 young beech, 2 young spruce, 3 oak scrub, modelled at s = 1: 1.5 m high, inside the ellipsoid the map uses (0.78 r wide). */
export function growBush(kind, seed, lod) {
  const R = rng(seed), wood = new Builder(), leaf = new Builder(), rx = 0.95 * 0.80, hh = 1.5 * 0.5, ym = 1.5 * 0.45, tiles = [[TILE.hazel], [TILE.beechA, TILE.beechB], [TILE.spruce], [TILE.oak, TILE.hazel]][kind], rho = (x, y, z) => Math.sqrt((x * x + z * z) / (rx * rx) + ((y - ym) / hh) ** 2);
  const nrm = (x, y, z, nx, ny, nz) => { const qx = x / rx, qy = (y - ym * 0.7) / hh, qz = z / rx, s = nx * qx + ny * (qy + 0.6) + nz * qz < 0 ? -0.4 : 0.4, a = qx + nx * s, b = qy + 0.35 + ny * s, c = qz + nz * s, l = len3(a, b, c); return [a / l, b / l, c / l]; }, fit = crownFit(rx * 1.04, hh * 1.02, ym), aoAt = (x, y, z) => clamp((0.2 + 0.8 * smooth(0.25, 1, rho(x, y, z))) * (0.5 + 0.5 * smooth(0, 1.0, y)), 0, 1);
  if (kind === 2) { // a little spruce: whorls of shoots round one stem
    if (!lod) tube(wood, [0, 0.4, 1].map(q => ({ x: 0, y: q * 1.4 - 0.05, z: 0, r: 0.026 * (1 - 0.8 * q) })), { sides: 5, tile: 0.5, wind: [0, 0.3], ao: 0.6 });
    for (let y = 0.10; y < 1.3; y += lod ? 0.2 : 0.11) { const L = Math.min(rx * 0.98, lerp(0.74, 0.16, y / 1.3)) * lerp(0.85, 1, R()), n = 6, a0 = R() * 6; for (let k = 0; k < n; k++) { const a = a0 + k / n * PI2 + R() * 0.4; card(leaf, 0, y, 0, Math.cos(a), lerp(0.05, 0.75, y / 1.3), Math.sin(a), (R() - 0.5) * 0.9, 1, (R() - 0.5) * 0.9, L, L * (lod ? 1.3 : 0.95), R() < 0.4 ? TILE.spray : TILE.spruce, { nrm, aoAt, fit, ph: R(), tint: R(), wind: 0.3, flip: R() < 0.5, bend: 0.10, seg: lod ? 1 : 2 }); } }
    card(leaf, 0, 1.2, 0, 0, 1, 0, 1, 0, 0, 0.27, 0.22, TILE.spruce, { nrm, aoAt, ph: 0.4, tint: 0.5, wind: 0.4 }); card(leaf, 0, 1.2, 0, 0, 1, 0, 0, 0, 1, 0.27, 0.22, TILE.spruce, { nrm, aoAt, ph: 0.4, tint: 0.5, wind: 0.4 }); return { wood: wood.done(), leaf: leaf.done() };
  }
  const stems = 8, size = [0.46, 0.44, 0, 0.5][kind];
  for (let i = 0; i < stems; i++) { const a = i / stems * PI2 + R(), out = lerp(0.15, 0.62, R()), top = lerp(0.75, 1.28, R()), e = [Math.cos(a) * out * rx, top, Math.sin(a) * out * rx], b = [Math.cos(a) * 0.07, -0.05, Math.sin(a) * 0.07], P = q => [lerp(b[0], e[0], q * q * 0.6 + q * 0.4), lerp(b[1], e[1], q), lerp(b[2], e[2], q * q * 0.6 + q * 0.4)], ph = R(), tint = R();
    if (!lod) tube(wood, [0, 0.33, 0.67, 1].map(q => { const p = P(q); return { x: p[0], y: p[1], z: p[2], r: lerp(0.016, 0.004, q) }; }), { sides: 4, tile: 0.4, wind: [0, 0.4], ph, ao: 0.7 });
    const n = lod ? 4 : 11; for (let k = 0; k < n; k++) { const q = lerp(0.22, 1.0, (k + R()) / n), p = P(q), an = R() * PI2, s = size * (0.75 + R() * 0.5) * (lod ? 1.7 : 1), room = 1 - rho(p[0], p[1], p[2]), dx = Math.cos(an), dz = Math.sin(an), f = clamp(room * rx / (s * 0.55) + 0.45, 0.45, 1); card(leaf, p[0], p[1], p[2], dx, 0.35 + R() * 0.6, dz, (R() - 0.5) * 1.1, 1, (R() - 0.5) * 1.1, s * f, s * f, tiles[Math.floor(R() * tiles.length)], { nrm, aoAt, fit, ph, tint: clamp(tint + (R() - 0.5) * 0.4, 0, 1), wind: 0.45, flip: R() < 0.5, bend: 0.15 }); } }
  return { wood: wood.done(), leaf: leaf.done() };
}

/** A fallen trunk from z = 0 to z = 1 (stretched to its length by the instance), radius 1: scaled per log. Ends are capped. */
export function growLog(seed, lod) { const R = rng(seed), B = new Builder(), n = lod ? 5 : 14, b1 = R() * 6, b2 = R() * 6, pts = []; for (let i = 0; i < n; i++) { const q = i / (n - 1); pts.push({ x: 0, y: 0, z: q, r: 1 }); } tube(B, pts, { sides: lod ? 8 : 20, whole: true, tile: 2.4, lobes: (an, i) => { const q = i / (n - 1); return 0.985 + 0.045 * Math.sin(an * 2 + q * 7 + b1) + 0.03 * Math.sin(an * 5 - q * 11 + b2) - (i === 0 || i === n - 1 ? 0.05 : 0); } }); return B.done(); }
