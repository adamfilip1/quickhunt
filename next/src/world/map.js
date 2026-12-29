// The hollow: terrain, everything solid in it, and every question the game asks about it (heights, rays, line of sight, collisions).
// Pure JavaScript, no three.js, runs in Node too. Only + - * / and Math.sqrt are used to build it, so every player computes exactly the same place.
import { hitStone, ringStone, farStone, setRing, pushOut } from './stone.js';

const KINDS = ['fir', 'beech', 'birch', 'oak', 'dead'];
/** Proportions of a tree by kind: trunk radius at 1 m, crown radius and height of the lowest branches, all relative to its height. */
/** A spruce crown is a cone: two stacked ellipsoids [centre, half height (parts of the crown's height), radius (parts of the crown radius)]. */
export const FIR_CROWN = [[0.30, 0.30, 0.90], [0.60, 0.40, 0.54]];
export const TREE_SHAPE = { fir: { r: 0.0165, cr: 0.135, cy: 0.33 }, beech: { r: 0.0175, cr: 0.245, cy: 0.44 }, birch: { r: 0.0105, cr: 0.15, cy: 0.45 }, oak: { r: 0.024, cr: 0.29, cy: 0.38 }, dead: { r: 0.0165, cr: 0.06, cy: 0.5 } };

// ---- deterministic noise -------------------------------------------------------------------------------------------
const h2 = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
/** Value noise, 0..1. */
export function noise(x, y, s = 0) { const ix = Math.floor(x), iy = Math.floor(y), fx = fade(x - ix), fy = fade(y - iy); const a = h2(ix, iy, s), b = h2(ix + 1, iy, s), c = h2(ix, iy + 1, s), d = h2(ix + 1, iy + 1, s); return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; }
/** Small seeded generator for everything random that must be equal on every client. */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function distToPath(px, pz, pts) { let best = 1e9, along = 0, L = 0, bestAlong = 0; for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1), ex = px - ax - dx * t, ez = pz - az - dz * t, d = ex * ex + ez * ez, l = Math.sqrt(l2); if (d < best) { best = d; bestAlong = along + l * t; } along += l; } L = along; return { d: Math.sqrt(best), s: bestAlong, L }; }

/** Ground height before gridding. `T` = terrain block of the map file. */
export function terrainHeight(T, x, z) {
  const r = Math.sqrt(x * x + z * z), s = T.seed; let y = T.rim * smooth(T.flat, T.rimR, r) + (r > T.rimR ? (r - T.rimR) * 0.028 : 0);
  y += (noise(x / 38 + 9.1, z / 38 + 3.7, s) - 0.5) * 2.6 + (noise(x / 13, z / 13, s + 1) - 0.5) * 0.95 + (noise(x / 4.3, z / 4.3, s + 2) - 0.5) * 0.24 + (noise(x / 1.6, z / 1.6, s + 3) - 0.5) * 0.06;
  if (r > 95) y += (noise(x / 60, z / 60, s + 5) - 0.5) * 7 * smooth(95, 170, r);
  for (const [kx, kz, kr, kh] of T.knolls) { const d = Math.sqrt((x - kx) * (x - kx) + (z - kz) * (z - kz)) / kr; if (d < 1) { const q = 1 - d * d; y += kh * q * q * (1 + (noise(x / 5, z / 5, s + 7) - 0.5) * 0.5); } }
  const g = distToPath(x, z, T.stream); if (g.d < 7) { const w = smooth(6.2, 0.9, g.d); y -= w * T.streamDepth * (0.75 + 0.5 * noise(g.s / 9, 3.3, s + 8)); }
  const P = T.pond, pd = Math.sqrt((x - P.x) * (x - P.x) + (z - P.z) * (z - P.z)) + (noise(x / 5.5, z / 5.5, s + 9) - 0.5) * 3.2, edge = P.level;
  if (pd < P.r + 9) { const t = smooth(P.r + 9, P.r, pd); y = y * (1 - t) + (edge + 0.12) * t; if (pd < P.r) { const q = 1 - pd / P.r; y -= P.depth * (1 - (1 - q) * (1 - q)); } }
  return y;
}

export async function loadMap(url) { const r = await fetch(url); if (!r.ok) throw new Error('Map did not load: ' + r.status); return buildMap(await r.json()); }

export function buildMap(J) {
  const T = J.terrain, playR = J.playR;
  // -- heights on two grids: fine in and around the hollow, coarse for the forest behind it
  const mk = (half, cell) => { const n = Math.round(half * 2 / cell) + 1, a = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = terrainHeight(T, -half + i * cell, -half + j * cell); return { half, cell, n, a }; };
  const fine = mk(112, 0.5), coarse = mk(300, 4);
  const samp = (G, x, z) => { const u = clamp((x + G.half) / G.cell, 0, G.n - 1.001), v = clamp((z + G.half) / G.cell, 0, G.n - 1.001), i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, k = j * G.n + i, a = G.a; return (a[k] * (1 - fu) + a[k + 1] * fu) * (1 - fv) + (a[k + G.n] * (1 - fu) + a[k + G.n + 1] * fu) * fv; };
  const heightAt = (x, z) => { const m = Math.max(Math.abs(x), Math.abs(z)); if (m < 104) return samp(fine, x, z); if (m > 111) return samp(coarse, x, z); const t = (m - 104) / 7; return samp(fine, x, z) * (1 - t) + samp(coarse, x, z) * t; };
  const normalAt = (x, z, o = [0, 1, 0]) => { const e = 0.45, dx = heightAt(x + e, z) - heightAt(x - e, z), dz = heightAt(x, z + e) - heightAt(x, z - e), l = Math.sqrt(dx * dx + 4 * e * e + dz * dz); o[0] = -dx / l; o[1] = 2 * e / l; o[2] = -dz / l; return o; };

  // -- things
  const mkTree = ([k, x, z, h, yaw], id) => { const kind = KINDS[k], S = TREE_SHAPE[kind]; return { id, kind, x, z, y: heightAt(x, z), h, yaw, s: h / 20, r: S.r * h, crownR: S.cr * h, crownY: S.cy * h, inPlay: x * x + z * z < (playR + 6) * (playR + 6) }; }, trees = J.trees.map(mkTree);
  const mkRock = ([kind, x, z, rx, ry, rz, c, sn], id) => (x * x + z * z < (playR + 10) * (playR + 10) ? ringStone : farStone)({ id, kind, shape: kind === 'boulder' ? 0 : kind === 'slab' ? 1 : id % 2 ? 2 : 3, x, z, y: heightAt(x, z) + ry * 0.35, rx, ry, rz, c, sn, yaw: Math.atan2(sn, c) }, heightAt), rocks = J.rocks.map(mkRock);
  const mkLog = ([x, z, len, r, ux, uz], id) => { const ax = x - ux * len / 2, az = z - uz * len / 2, bx = x + ux * len / 2, bz = z + uz * len / 2; const a = { x: ax, y: heightAt(ax, az) + r * 0.72, z: az }, b = { x: bx, y: heightAt(bx, bz) + r * 0.72, z: bz }; return { id, x, z, y: (a.y + b.y) / 2, len, r, yaw: Math.atan2(ux, uz), a, b, ring: null, far: 0 }; }, logs = J.logs.map((l, id) => { const o = mkLog(l, id), px = l[5] * o.r, pz = -l[4] * o.r; return setRing(o, [o.a.x + px, o.a.z + pz, o.b.x + px, o.b.z + pz, o.b.x - px, o.b.z - pz, o.a.x - px, o.a.z - pz]); });
  const mkStump = ([x, z, r, h, yaw], id) => ({ id, x, z, y: heightAt(x, z), r, h, yaw }), stumps = J.stumps.map(mkStump);
  const mkBush = ([kind, x, z, s, yaw], id) => ({ id, kind, x, z, y: heightAt(x, z), s, yaw, r: 0.95 * s, h: 1.5 * s }), bushes = J.bushes.map(mkBush);
  const nests = J.nests.map(([x, z], id) => { const y = heightAt(x, z), l = Math.sqrt(x * x + z * z); return { id, x, y, z, yaw: Math.atan2(-x, -z), eye: { x: x - x / l * 0.55, y: y + 4.6, z: z - z / l * 0.55 } }; });
  const pond = { x: T.pond.x, z: T.pond.z, r: T.pond.r, level: T.pond.level };
  const inPond = (x, z) => { const dx = x - pond.x, dz = z - pond.z; return dx * dx + dz * dz < (pond.r + 3) * (pond.r + 3) && heightAt(x, z) < pond.level; };

  // -- broad phase: 8 m cells
  const CELL = 8, OFF = 304, W = Math.ceil(OFF * 2 / CELL), cells = Array.from({ length: W * W }, () => null), ci = v => clamp(Math.floor((v + OFF) / CELL), 0, W - 1);
  const put = (o, x0, z0, x1, z1) => { for (let j = ci(z0); j <= ci(z1); j++) for (let i = ci(x0); i <= ci(x1); i++) (cells[j * W + i] ||= []).push(o); };
  const T_TREE = 1, T_ROCK = 2, T_LOG = 3, T_STUMP = 4, T_BUSH = 5, T_CROWN = 6;
  for (const t of trees) { put({ t: T_TREE, o: t, m: 0 }, t.x - t.r * 1.3, t.z - t.r * 1.3, t.x + t.r * 1.3, t.z + t.r * 1.3); if (t.kind !== 'dead') put({ t: T_CROWN, o: t, m: 0 }, t.x - t.crownR, t.z - t.crownR, t.x + t.crownR, t.z + t.crownR); }
  for (const r of rocks) { const R = Math.max(r.far, 1.6 * Math.max(r.rx, r.rz)); put({ t: T_ROCK, o: r, m: 0 }, r.x - R, r.z - R, r.x + R, r.z + R); }
  for (const l of logs) put({ t: T_LOG, o: l, m: 0 }, Math.min(l.a.x, l.b.x) - l.r, Math.min(l.a.z, l.b.z) - l.r, Math.max(l.a.x, l.b.x) + l.r, Math.max(l.a.z, l.b.z) + l.r);
  for (const s of stumps) put({ t: T_STUMP, o: s, m: 0 }, s.x - s.r, s.z - s.r, s.x + s.r, s.z + s.r);
  for (const b of bushes) put({ t: T_BUSH, o: b, m: 0 }, b.x - b.r, b.z - b.r, b.x + b.r, b.z + b.r);
  let mark = 0;

  // -- ray against one thing: returns distance or -1, writes the normal to N
  const N = [0, 1, 0];
  const cyl = (cx, cz, R, ox, oz, dx, dz) => { const A = dx * dx + dz * dz; if (A < 1e-12) return -1; const ex = ox - cx, ez = oz - cz, B = ex * dx + ez * dz, C = ex * ex + ez * ez - R * R, D = B * B - A * C; if (D < 0) return -1; const t = (-B - Math.sqrt(D)) / A; return t; };
  const ell = (cx, cy, cz, rx, ry, rz, c, s, ox, oy, oz, dx, dy, dz) => { const ex = ox - cx, ey = (oy - cy) / ry, ez = oz - cz; const px = (ex * c - ez * s) / rx, pz = (ex * s + ez * c) / rz, qx = (dx * c - dz * s) / rx, qy = dy / ry, qz = (dx * s + dz * c) / rz; const A = qx * qx + qy * qy + qz * qz, B = px * qx + ey * qy + pz * qz, C = px * px + ey * ey + pz * pz - 1, D = B * B - A * C; if (D < 0) return -1; const t = (-B - Math.sqrt(D)) / A; if (t < 0) return C < 0 ? 0 : -1; const hx = (px + qx * t) / rx, hy = (ey + qy * t) / ry, hz = (pz + qz * t) / rz, nx = hx * c + hz * s, nz = -hx * s + hz * c, l = Math.sqrt(nx * nx + hy * hy + nz * nz); N[0] = nx / l; N[1] = hy / l; N[2] = nz / l; return t; };
  /** A trunk lying on the ground: a tube with flat ends, as it is drawn. */
  const tube = (a, b, R, ox, oy, oz, dx, dy, dz) => { let ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z; const L = Math.sqrt(ux * ux + uy * uy + uz * uz); ux /= L; uy /= L; uz /= L; const ex = ox - a.x, ey = oy - a.y, ez = oz - a.z, eu = ex * ux + ey * uy + ez * uz, du = dx * ux + dy * uy + dz * uz, px = ex - ux * eu, py = ey - uy * eu, pz = ez - uz * eu, qx = dx - ux * du, qy = dy - uy * du, qz = dz - uz * du, A = qx * qx + qy * qy + qz * qz, B = px * qx + py * qy + pz * qz, C = px * px + py * py + pz * pz - R * R, D = B * B - A * C; if (C < 0 && eu > 0 && eu < L) return 0; if (D < 0) return -1;
    if (A > 1e-9 && C >= 0) { const t = (-B - Math.sqrt(D)) / A, y = eu + du * t; if (t >= 0 && y >= 0 && y <= L) { const k = 1 / R; N[0] = (px + qx * t) * k; N[1] = (py + qy * t) * k; N[2] = (pz + qz * t) * k; return t; } } if (Math.abs(du) < 1e-9) return -1;
    const s = du > 0 ? -1 : 1, t = ((s < 0 ? 0 : L) - eu) / du, hx = px + qx * t, hy = py + qy * t, hz = pz + qz * t; if (t < 0 || hx * hx + hy * hy + hz * hz > R * R) return -1; N[0] = ux * s; N[1] = uy * s; N[2] = uz * s; return t; };
  const hitOne = (e, ox, oy, oz, dx, dy, dz, soft) => { const o = e.o; switch (e.t) {
    case T_TREE: { let R = o.r, t = -1; for (let k = 0; k < 3; k++) { t = cyl(o.x, o.z, R, ox, oz, dx, dz); if (t < 0) return -1; const f = (oy + dy * t - o.y) / o.h; if (f < -0.08 || f > 0.9) return -1; R = o.r * (f < 0.03 ? 1.22 - f * 7.3 : 1 - 0.72 * f); } N[0] = (ox + dx * t - o.x) / R; N[1] = 0; N[2] = (oz + dz * t - o.z) / R; return t; }
    case T_ROCK: return hitStone(o, ox, oy, oz, dx, dy, dz, N);
    case T_LOG: return tube(o.a, o.b, o.r, ox, oy, oz, dx, dy, dz);
    case T_STUMP: { let t = cyl(o.x, o.z, o.r, ox, oz, dx, dz); const top = o.y + o.h; if (t >= 0) { const y = oy + dy * t; if (y <= top && y > o.y - 0.4) { N[0] = (ox + dx * t - o.x) / o.r; N[1] = 0; N[2] = (oz + dz * t - o.z) / o.r; return t; } } if (dy < 0 && oy > top) { t = (top - oy) / dy; const x = ox + dx * t - o.x, z = oz + dz * t - o.z; if (x * x + z * z < o.r * o.r) { N[0] = 0; N[1] = 1; N[2] = 0; return t; } } return -1; }
    case T_BUSH: return soft ? ell(o.x, o.y + o.h * 0.42, o.z, o.r * 0.78, o.h * 0.5, o.r * 0.78, 1, 0, ox, oy, oz, dx, dy, dz) : -1;
    case T_CROWN: { if (!soft) return -1; if (o.kind === 'fir') { let b = -1, n0 = 0, n1 = 1, n2 = 0; const H = o.h - o.crownY; for (const [c, q, w] of FIR_CROWN) { const t = ell(o.x, o.y + o.crownY + c * H, o.z, o.crownR * w, q * H, o.crownR * w, 1, 0, ox, oy, oz, dx, dy, dz); if (t >= 0 && (b < 0 || t < b)) { b = t; n0 = N[0]; n1 = N[1]; n2 = N[2]; } } N[0] = n0; N[1] = n1; N[2] = n2; return b; } const cy = o.y + (o.crownY + o.h) / 2; return ell(o.x, cy, o.z, o.crownR * 0.88, (o.h - o.crownY) / 2, o.crownR * 0.88, 1, 0, ox, oy, oz, dx, dy, dz); } } return -1; };

  const groundHit = (ox, oy, oz, dx, dy, dz, max) => { let t = 0, h = oy - heightAt(ox, oz); if (h < 0) return 0; let pt = 0; const slope = 0.75; for (let i = 0; i < 900 && t < max; i++) { const fall = slope * Math.sqrt(dx * dx + dz * dz) - dy; const step = fall > 1e-4 ? Math.max(0.22, h / fall * 0.92) : 6; pt = t; t = Math.min(max, t + Math.min(step, 9)); h = oy + dy * t - heightAt(ox + dx * t, oz + dz * t); if (h < 0) { let a = pt, b = t; for (let k = 0; k < 16; k++) { const m = (a + b) / 2; if (oy + dy * m - heightAt(ox + dx * m, oz + dz * m) < 0) b = m; else a = m; } return b; } if (dy > 0 && h > 40) return -1; } return -1; };
  const KN = { [T_TREE]: 'tree', [T_ROCK]: 'rock', [T_LOG]: 'log', [T_STUMP]: 'stump', [T_BUSH]: 'bush', [T_CROWN]: 'crown' };
  /** First thing a ray meets. opts: { soft: also bushes and crowns, water: stop at the pond surface, skip: Set of 'kind:id' } */
  function raycast(ox, oy, oz, dx, dy, dz, max = 600, opts) {
    const soft = !!opts?.soft, inLeaves = opts?.end; let best = -1, kind = null, id = -1, nx = 0, ny = 1, nz = 0; const g = groundHit(ox, oy, oz, dx, dy, dz, max); let lim = max; if (g >= 0) { best = lim = g; kind = 'ground'; const n = normalAt(ox + dx * g, oz + dz * g); nx = n[0]; ny = n[1]; nz = n[2]; }
    if (opts?.water !== false && dy < 0 && oy > pond.level) { const t = (pond.level - oy) / dy; if (t < lim && inPond(ox + dx * t, oz + dz * t)) { best = lim = t; kind = 'water'; nx = 0; ny = 1; nz = 0; } }
    mark++; const dh = Math.sqrt(dx * dx + dz * dz); let i = ci(ox), j = ci(oz); const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1; const tdx = Math.abs(dx) > 1e-9 ? CELL / Math.abs(dx) : 1e18, tdz = Math.abs(dz) > 1e-9 ? CELL / Math.abs(dz) : 1e18; let tx = Math.abs(dx) > 1e-9 ? ((i + (si > 0 ? 1 : 0)) * CELL - OFF - ox) / dx : 1e18, tz = Math.abs(dz) > 1e-9 ? ((j + (sj > 0 ? 1 : 0)) * CELL - OFF - oz) / dz : 1e18, t = 0;
    for (let guard = 0; guard < 400; guard++) { const L = cells[j * W + i]; if (L) for (const e of L) { if (e.m === mark) continue; e.m = mark; if (inLeaves && e.t >= T_BUSH && holds(e, inLeaves)) continue; const d = hitOne(e, ox, oy, oz, dx, dy, dz, soft); if (d >= 0 && d < lim && !(opts?.skip?.has(KN[e.t] + ':' + e.o.id))) { best = lim = d; kind = KN[e.t]; id = e.o.id; nx = N[0]; ny = N[1]; nz = N[2]; } }
      t = Math.min(tx, tz); if (t > lim || dh < 1e-9) break; if (tx < tz) { i += si; tx += tdx; } else { j += sj; tz += tdz; } if (i < 0 || j < 0 || i >= W || j >= W) break; }
    return kind ? { dist: best, x: ox + dx * best, y: oy + dy * best, z: oz + dz * best, nx, ny, nz, kind, id } : null; }
  /** Is this point inside that bush or crown? */
  const holds = (e, p) => { const o = e.o, R = e.t === T_BUSH ? o.r + 0.35 : o.crownR + 0.2; return (p.x - o.x) ** 2 + (p.z - o.z) ** 2 < R * R && p.y > o.y + (e.t === T_BUSH ? -1 : o.crownY - 1.2) && p.y < o.y + o.h + 0.5; };
  /** Can b be seen from a? soft = bushes and tree crowns block the view too, except the one b itself is in: leaves part around whoever hides in them (uHole). */
  function losClear(ax, ay, az, bx, by, bz, soft = false) { if (soft) { const E = SOFT.end; E.x = bx; E.y = by; E.z = bz; } const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < 0.01) return true; return !raycast(ax, ay, az, dx / l, dy / l, dz / l, l - 0.06, soft ? SOFT : HARD); }
  const SOFT = { soft: true, water: false, end: { x: 0, y: 0, z: 0 } }, HARD = { soft: false, water: false };

  /** One round of pushing a circle out of whatever it touches: true when it had to move. The new place is in AT. */
  const AT = [0, 0];
  function push(x, z, radius, feetY, step, stoneY) { const i0 = ci(x - radius - 0.5), i1 = ci(x + radius + 0.5), j0 = ci(z - radius - 0.5), j1 = ci(z + radius + 0.5); let moved = false; mark++;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const L = cells[j * W + i]; if (L) for (const e of L) { if (e.m === mark || e.t === T_CROWN || e.t === T_BUSH) continue; e.m = mark; const o = e.o;
        if (e.t === T_ROCK || e.t === T_LOG) { let top = o.top; if (e.t === T_LOG) { const dx = o.b.x - o.a.x, dz = o.b.z - o.a.z; top = o.a.y + (o.b.y - o.a.y) * clamp(((x - o.a.x) * dx + (z - o.a.z) * dz) / (dx * dx + dz * dz), 0, 1) + o.r; } if (e.t === T_LOG ? feetY > top - step : stoneY > top) continue; const p = pushOut(o, x, z, radius); if (p) { x = p[0]; z = p[1]; moved = true; } continue; }
        if (feetY > o.y + o.h - step) continue; const ex = x - o.x, ez = z - o.z, rr = (e.t === T_TREE ? o.r * 1.08 : o.r) + radius, d2 = ex * ex + ez * ez; if (d2 < rr * rr - 1e-6) { const d = Math.sqrt(d2) || 0.001; x = o.x + ex / d * rr; z = o.z + ez / d * rr; moved = true; } } } AT[0] = x; AT[1] = z; return moved; }
  /** Push a walking circle out of everything solid. feetY lets jumping animals pass over low things, step is what they simply step over. Stones are different: nobody may ever be inside one, so only feet that really are above it (stoneY) get past. */
  function collide(x, z, radius, feetY = -1e9, step = 0.35, stoneY = feetY) { let hit = false, moved = false; const edge = () => { const l = Math.sqrt(x * x + z * z); if (l <= playR) return false; x *= (playR - 1e-6) / l; z *= (playR - 1e-6) / l; return true; };
    for (let pass = 0; pass < 5; pass++) { moved = push(x, z, radius, feetY, step, stoneY); x = AT[0]; z = AT[1]; if (edge()) moved = true; if (!moved) break; hit = true; }
    if (moved && push(x, z, radius * 0.9, feetY, step, stoneY)) search: for (let d = 0.12; d < 3; d += 0.12) for (let k = 0; k < 16; k++) { const a = RING16[k], qx = x + a[0] * d, qz = z + a[1] * d; if (qx * qx + qz * qz < playR * playR && !push(qx, qz, radius, feetY, step, stoneY)) { x = qx; z = qz; break search; } } // wedged between a stone and a tree, or a stone and the edge of the arena: the nearest place with room for it
    return { x, z, hit }; }
  const RING16 = Array.from({ length: 16 }, (_, k) => { const q = [[1, 0], [0.9238795, 0.3826834], [0.7071068, 0.7071068], [0.3826834, 0.9238795]][k % 4], t = k >> 2; return t === 0 ? q : t === 1 ? [-q[1], q[0]] : t === 2 ? [-q[0], -q[1]] : [q[1], -q[0]]; });

  /** The way out for a circle at (x, z) that touches a stone higher than its feet: [dx, dz], or null when there is none. */
  function offStone(x, z, radius, feetY = -1e9) { const i1 = ci(x + radius), j1 = ci(z + radius); for (let j = ci(z - radius); j <= j1; j++) for (let i = ci(x - radius); i <= i1; i++) { const L = cells[j * W + i]; if (L) for (const e of L) if (e.t === T_ROCK && feetY <= e.o.top) { const p = pushOut(e.o, x, z, radius); if (p) { OUT[0] = p[0] - x; OUT[1] = p[1] - z; return OUT; } } } return null; }
  /** Top of the stone under a circle, -1e9 when there is none. */
  function stoneTop(x, z, radius) { let top = -1e9; const L = cells[ci(z) * W + ci(x)]; if (L) for (const e of L) if (e.t === T_ROCK && e.o.top > top && pushOut(e.o, x, z, radius)) top = e.o.top; return top; }
  const OUT = [0, 0];

  // -- ground cover and surfaces on a 1 m grid (looks and gameplay share it)
  const GN = 201, GH = 100, grass = new Float32Array(GN * GN), surf = new Uint8Array(GN * GN), SURF = ['leaf', 'grass', 'mud', 'rock', 'water', 'path'];
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) { const x = i - GH, z = j - GH, k = j * GN + i, n = normalAt(x, z), pth = distToPath(x, z, T.path).d, str = distToPath(x, z, T.stream).d, pd = Math.sqrt((x - pond.x) ** 2 + (z - pond.z) ** 2); let shade = 0; const L = cells[ci(z) * W + ci(x)]; if (L) for (const e of L) if (e.t === T_CROWN) { const d = Math.sqrt((x - e.o.x) ** 2 + (z - e.o.z) ** 2) / e.o.crownR; if (d < 1.05) shade = Math.max(shade, 1.05 - d); }
    const patch = noise(x / 15 + 40, z / 15 + 11, T.seed + 21), fineN = noise(x / 4, z / 4, T.seed + 22); let s = patch + fineN * 0.25 - shade * 0.55 > 0.52 ? 1 : 0, g = 0; if (n[1] < 0.86) s = 3; if (str < 1.3 || pd < pond.r + 1.2) s = 2; if (pth < 0.85) s = 5; if (inPond(x, z)) s = 4;
    if (s === 1) g = clamp((patch + fineN * 0.35 - shade * 0.6 - 0.56) * 2.6, 0, 1) * 0.85; if (s === 2 && pd > pond.r - 0.5 && pd < pond.r + 3.4 && fineN > 0.45) g = 0.9; grass[k] = g; surf[k] = s; }
  const grassAt = (x, z) => { const u = clamp(x + GH, 0, GN - 1.001), v = clamp(z + GH, 0, GN - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * GN + i; return (grass[k] * (1 - a) + grass[k + 1] * a) * (1 - b) + (grass[k + GN] * (1 - a) + grass[k + GN + 1] * a) * b; };
  const surfaceAt = (x, z) => SURF[surf[clamp(Math.round(z + GH), 0, GN - 1) * GN + clamp(Math.round(x + GH), 0, GN - 1)]];

  const playTrees = trees.filter(t => t.inPlay && t.kind !== 'dead'), climbable = trees.filter(t => t.inPlay);
  return { id: J.id, playR, raw: J, heightAt, normalAt, grassAt, surfaceAt, trees, rocks, logs, stumps, bushes, nests, pond, inPond, raycast, losClear, collide, offStone, stoneTop, path: T.path, stream: T.stream,
    /** For tools/bakemap.mjs: build one thing without adding it, and test a ray against it. */
    _tools: { mkTree, mkRock, mkLog, mkStump, mkBush, hit: hitOne, T: { tree: T_TREE, rock: T_ROCK, log: T_LOG, stump: T_STUMP, bush: T_BUSH, crown: T_CROWN }, groundHit },
    /** Nests to use for n snipers. variant changes from round to round; every variant covers the whole hollow already with its first three. */
    nestOrder(n, variant = 0) { return J.nestSets[variant % J.nestSets.length].slice(0, n); }, nestVariants: J.nestSets.length,
    /** Nearest trunk whose bark is within reach. */
    trunkNear(x, z, reach) { let b = null, bd = 1e9; for (const t of climbable) { const d = Math.sqrt((t.x - x) ** 2 + (t.z - z) ** 2) - t.r; if (d < reach && d < bd) { bd = d; b = t; } } return b; },
    /** Best tree to swing or leap to from tree `from` in direction (dx,dz) unit, at most `gap` metres of air between the crowns. */
    treeAhead(from, dx, dz, gap) { let b = null, bs = -1; for (const t of playTrees) { if (t === from) continue; const ex = t.x - from.x, ez = t.z - from.z, d = Math.sqrt(ex * ex + ez * ez), a = d - t.crownR * 0.8 - from.crownR * 0.8; if (a > gap) continue; const c = (ex * dx + ez * dz) / d; if (c < 0.35) continue; const s = c * 1.6 - d / 40; if (s > bs) { bs = s; b = t; } } return b; } };
}
