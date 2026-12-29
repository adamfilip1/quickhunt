// A cheap stand-in for an animal's body: two capsules and a head. The host uses it for bot bullets and tests; players' own shots use the real posed mesh.
import { ACT } from '../core/config.js';
import { simpleSpots, simpleZone } from '../animals/zones.js';
import { SIL } from './silhouettes.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/** Closest points of segments P(a..b) and Q(c..d). Returns [distance, u on P, v on Q]. */
function segSeg(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
  const ux = bx - ax, uy = by - ay, uz = bz - az, vx = dx - cx, vy = dy - cy, vz = dz - cz, wx = ax - cx, wy = ay - cy, wz = az - cz;
  const a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz, d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz, D = a * c - b * b;
  let s = D > 1e-9 ? clamp((b * e - c * d) / D, 0, 1) : 0, t = c > 1e-9 ? clamp((b * s + e) / c, 0, 1) : 0; if (a > 1e-9) s = clamp((b * t - d) / a, 0, 1);
  return [Math.hypot(wx + ux * s - vx * t, wy + uy * s - vy * t, wz + uz * s - vz * t), s, t];
}

/** @returns target for ShotSim built from a species and a live state object */
export function simpleTarget(id, kind, sp, state, big = 1) {
  const caps = [{ part: 'body' }, { part: 'neck' }, { part: 'head' }, { part: 'leg' }], bounds = { x: 0, y: 0, z: 0, r: 1 }, S0 = SIL[sp.id] || [Math.min(sp.w * 0.5, sp.h * 0.3), sp.w * 0.25, Math.min(sp.h * 0.1, sp.w * 0.3), sp.w * 0.28, 0], S = sp.skin === 'hide' ? [S0[0], sp.h * 0.16, sp.h * 0.18 * big, sp.h * 0.05] : big === 1 ? S0 : [S0[0], S0[1], S0[2] * big, S0[3], S0[4]] /* everything on a hippo counts as hide, so the measured body is all of it; big: big head mode */, spots = simpleSpots(sp, S[4]);
  const T = {
    id, kind, bounds, state, spots,
    pose() {
      const s = state, L = sp.len, H = sp.h, W = sp.w, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), low = 1 - 0.35 * s.cr, lie = s.act === ACT.PLAYDEAD || s.act === ACT.DEAD || s.act === ACT.REST, y0 = s.y - s.sink, tall = H > L * 1.3; // giraffe, ostrich, penguin, kangaroo
      let by = (tall ? 0.5 : 0.62) * H * low, hy = (tall ? 0.94 : 0.86) * H * low, r = S[0]; if (lie) { by = W * 0.5; hy = W * 0.4; } if (s.act === ACT.CLIMB) { set(0, s.x, y0 + L * 0.2, s.z, s.x, y0 + L * 0.8, s.z, r); set(1, s.x, y0 + L * 0.8, s.z, s.x, y0 + L, s.z, r * 0.6); set(2, s.x, y0 + L, s.z, s.x, y0 + L * 1.1, s.z, r * 0.6); set(3, s.x, y0, s.z, s.x, y0 + L * 0.3, s.z, r * 0.5); }
      else if (s.act === ACT.SWING) { set(0, s.x, y0 - H * 0.45, s.z, s.x, y0 - H * 0.8, s.z, r); set(1, s.x, y0 - H * 0.35, s.z, s.x, y0 - H * 0.45, s.z, r * 0.7); set(2, s.x, y0 - H * 0.28, s.z, s.x + fx * 0.05, y0 - H * 0.28, s.z + fz * 0.05, H * 0.13); set(3, s.x, y0 - H * 0.8, s.z, s.x, y0 - H * 1.05, s.z, r * 0.6); }
      else { const h = tall ? 0.2 : 0.36; set(0, s.x - fx * L * h, y0 + by, s.z - fz * L * h, s.x + fx * L * h * 0.85, y0 + by, s.z + fz * L * h * 0.85, r); set(1, s.x + fx * L * h * 0.8, y0 + by, s.z + fz * L * h * 0.8, s.x + fx * L * 0.42, y0 + hy, s.z + fz * L * 0.42, S[1]); set(2, s.x + fx * L * 0.4, y0 + hy, s.z + fz * L * 0.4, s.x + fx * L * 0.53, y0 + hy * 0.97, s.z + fz * L * 0.53, S[2]); if (sp.skin === 'shell') set(3, s.x - fx * L * 0.25, y0 + 0.07, s.z - fz * L * 0.25, s.x + fx * L * 0.25, y0 + 0.07, s.z + fz * L * 0.25, S[3]); else set(3, s.x, y0 + 0.08, s.z, s.x, y0 + by * 0.68, s.z, S[3]); }
      bounds.x = s.x; bounds.y = y0 + (s.act === ACT.SWING ? -H * 0.5 : H * 0.5); bounds.z = s.z; bounds.r = Math.max(L * 0.62, H * 0.6) + 0.1; return T;
      function set(i, ax, ay, az, bx, by2, bz, R) { const c = caps[i]; c.ax = ax; c.ay = ay; c.az = az; c.bx = bx; c.by = by2; c.bz = bz; c.r = R; }
    },
    hitTest(ax, ay, az, bx, by, bz) { let best = null; const l = Math.hypot(bx - ax, by - ay, bz - az) || 1; for (const c of caps) { const [d, u] = segSeg(ax, ay, az, bx, by, bz, c.ax, c.ay, c.az, c.bx, c.by, c.bz); if (d > c.r) continue; const q = Math.max(0, u - Math.sqrt(c.r * c.r - d * d) / l); if (best && best.u <= q) continue; best = { u: q, x: ax + (bx - ax) * q, y: ay + (by - ay) * q, z: az + (bz - az) * q, nx: (ax - bx) / l, ny: (ay - by) / l, nz: (az - bz) / l, part: c.part }; } if (best && state.act !== ACT.SWING && state.act !== ACT.CLIMB) best.part = simpleZone(spots, sp, state, 1 - 0.35 * state.cr, best.part, best.x, best.y, best.z, (bx - ax) / l, (by - ay) / l, (bz - az) / l); return best; },
    closest(ax, ay, az, bx, by, bz) { let best = null; for (const c of caps) { const [d, u, v] = segSeg(ax, ay, az, bx, by, bz, c.ax, c.ay, c.az, c.bx, c.by, c.bz), dist = Math.max(0, d - c.r); if (best && best.dist <= dist) continue; const px = ax + (bx - ax) * u, py = ay + (by - ay) * u, pz = az + (bz - az) * u, cx = c.ax + (c.bx - c.ax) * v, cy = c.ay + (c.by - c.ay) * v, cz = c.az + (c.bz - c.az) * v, k = d > 1e-6 ? Math.min(1, c.r / d) : 0; best = { dist, u, px, py, pz, qx: cx + (px - cx) * k, qy: cy + (py - cy) * k, qz: cz + (pz - cz) * k, part: c.part }; } return best; },
    /** Where it pays to aim from e: the chest, but with a thick skin or a shell only where it is soft. null = the middle will do. */
    aim(e, chest = false) {
      const s = state, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), dx = e.x - s.x, dz = e.z - s.z, l = Math.hypot(dx, dz) || 1, ahead = (dx * fx + dz * fz) / l, right = (dx * fz - dz * fx) / l, low = 1 - 0.35 * s.cr; let q = null; if (s.act === ACT.SWING || s.act === ACT.CLIMB) return null;
      if (sp.skin === 'hide') q = ahead < -0.62 ? spots.rump : spots.eyes[right >= 0 ? 0 : 1]; else if (sp.skin === 'shell') { const c = caps[ahead < -0.5 ? 3 : 2], k = ahead < -0.5 ? 0 : 0.6; return { x: c.ax + (c.bx - c.ax) * k, y: c.ay + (c.by - c.ay) * k, z: c.az + (c.bz - c.az) * k }; } else if (chest) q = spots.heart; if (!q) return null;
      return { x: s.x + fz * q.x + fx * q.z, y: s.y - s.sink + q.y * low, z: s.z - fx * q.x + fz * q.z };
    },
    /** Points to check line of sight against. */
    points(out) { const n = [caps[2], caps[0], caps[0], caps[1]]; for (let i = 0; i < 4; i++) { const c = n[i], k = i === 2 ? 1 : 0, o = out[i] || (out[i] = { x: 0, y: 0, z: 0 }); o.x = k ? c.bx : c.ax; o.y = (k ? c.by : c.ay) + c.r * 0.4; o.z = k ? c.bz : c.az; } return out; },
  };
  return T;
}
