// The gulag's floor plan: colliders, spawn points and rays. Pure data and maths, Node-safe. The plan is point symmetric, so nobody has the better side.
/** Half sizes of the room and its height in metres. The duel runs along x. */
export const ROOM = { hx: 8, hz: 4.5, h: 3.5 };
const half = [ // kind, centre x z, size x z, height
  ['pillar', -4.3, 0, 0.7, 0.7, 3.5], ['crate', -2.35, 2.95, 1.0, 1.0, 1.0], ['table', -2.2, -2.45, 0.14, 1.6, 0.86], ['stall', -5.7, -3.55, 0.16, 1.9, 1.3], ['crateS', -5.9, 3.3, 0.7, 0.7, 0.7],
];
export const COVER = [{ kind: 'boiler', x: 0, z: 0, w: 1.16, d: 2.5, h: 1.14 }, ...half.flatMap(([kind, x, z, w, d, h]) => [{ kind, x, z, w, d, h }, { kind, x: -x, z: -z, w, d, h, flip: true }])];
export const SPAWN = { a: { x: -7.15, z: 0, yaw: Math.PI / 2 }, b: { x: 7.15, z: 0, yaw: -Math.PI / 2 } };
export const EYE = { stand: 1.62, crouch: 1.02 }, RADIUS = 0.3;

/** Keep a circle inside the room and out of the cover. p = {x, z} is changed. */
export function collide(p, r = RADIUS) {
  for (let k = 0; k < 2; k++) for (const c of COVER) {
    const dx = p.x - c.x, dz = p.z - c.z, ex = Math.max(-c.w / 2, Math.min(c.w / 2, dx)), ez = Math.max(-c.d / 2, Math.min(c.d / 2, dz)), vx = dx - ex, vz = dz - ez, d2 = vx * vx + vz * vz; if (d2 >= r * r) continue;
    if (d2 > 1e-9) { const d = Math.sqrt(d2), m = (r - d) / d; p.x += vx * m; p.z += vz * m; } else { const px = c.w / 2 + r - Math.abs(dx), pz = c.d / 2 + r - Math.abs(dz); if (px < pz) p.x += Math.sign(dx || 1) * px; else p.z += Math.sign(dz || 1) * pz; }
  }
  p.x = Math.max(-ROOM.hx + r, Math.min(ROOM.hx - r, p.x)); p.z = Math.max(-ROOM.hz + r, Math.min(ROOM.hz - r, p.z)); return p;
}
/** First solid thing along a ray: { t, n:[x,y,z], kind }. */
export function ray(o, d, max = 40) {
  let t = max, n = [0, 0, 0], kind = null; const wall = (k, lim, s) => { if (d[k] * s <= 1e-9) return; const q = (lim - o[k]) / d[k]; if (q >= 0 && q < t) { t = q; n = [0, 0, 0]; n[k] = -s; kind = k === 1 ? (s > 0 ? 'ceiling' : 'floor') : 'wall'; } };
  wall(0, ROOM.hx, 1); wall(0, -ROOM.hx, -1); wall(1, ROOM.h, 1); wall(1, 0, -1); wall(2, ROOM.hz, 1); wall(2, -ROOM.hz, -1);
  for (const c of COVER) {
    const lo = [c.x - c.w / 2, 0, c.z - c.d / 2], hi = [c.x + c.w / 2, c.h, c.z + c.d / 2]; let a = 0, b = t, ax = -1, sg = 0;
    for (let k = 0; k < 3 && a <= b; k++) { if (Math.abs(d[k]) < 1e-9) { if (o[k] < lo[k] || o[k] > hi[k]) a = 1e9; continue; } let q = (lo[k] - o[k]) / d[k], r = (hi[k] - o[k]) / d[k], s = -1; if (q > r) { [q, r] = [r, q]; s = 1; } if (q > a) { a = q; ax = k; sg = s; } b = Math.min(b, r); }
    if (a <= b && a < t && ax >= 0) { t = a; n = [0, 0, 0]; n[ax] = sg; kind = c.kind; }
  }
  return { t, n, kind };
}
/** Can two points see each other? */
export function clear(a, b) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; return ray(a, [d[0] / l, d[1] / l, d[2] / l], l).t >= l - 0.01; }

/** Ray against a standing or crouching person at p {x, z, cr, yaw}: { t, part } | null. */
export function hitPerson(o, d, p) {
  const s = 1 - 0.36 * p.cr, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), lean = 0.05 + 0.12 * p.cr; let best = null; const put = (t, part) => { if (t !== null && t > 0 && (!best || t < best.t)) best = { t, part }; };
  put(sphere(o, d, [p.x + fx * (lean + 0.04), 1.66 * s, p.z + fz * (lean + 0.04)], 0.135), 'head'); put(capsule(o, d, [p.x + fx * lean, 1.42 * s, p.z + fz * lean], [p.x, 0.92 * s, p.z], 0.215), 'body'); put(capsule(o, d, [p.x, 0.88 * s, p.z], [p.x, 0.12, p.z], 0.17), 'leg'); return best;
}
function sphere(o, d, c, r) { const m = [o[0] - c[0], o[1] - c[1], o[2] - c[2]], b = m[0] * d[0] + m[1] * d[1] + m[2] * d[2], q = m[0] ** 2 + m[1] ** 2 + m[2] ** 2 - r * r, D = b * b - q; if (D < 0) return null; const t = -b - Math.sqrt(D); return t > 0 ? t : null; }
function capsule(o, d, a, b, r) { // sampled spheres are exact enough at 15 m
  let t = null; for (let i = 0; i <= 6; i++) { const u = i / 6, q = sphere(o, d, [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], r); if (q !== null && (t === null || q < t)) t = q; } return t;
}
