// Double Trouble: a side-by-side with a scope. The barrels (with scope, rib and fore-end) turn round a pin and tip down to be loaded.
// Same frame as rifle.js: bore axis = z, muzzle towards +Z, millimetres while modelling. The scope sits exactly where the one of the rifle sits.
import * as THREE from 'three';
import { Mesher, lerp, roundRect, spline, smooth } from './geom.js';
import { KIND, RIFLE, C, STOCK, buildScope, buildStock, stockPoint } from './rifle.js';

const TAU = Math.PI * 2, X = 12.4;
export const DOUBLE = { pin: [0, -0.032, 0.068], muzzle: [0.0124, 0, 0.700], open: 0.62, breech: 0.085 };

/** Everything that stays in the hands: the action, two triggers, the lever on top. */
function buildFrame() {
  const M = new Mesher(0.001); M.brush(C.blued, 0.26, 1, 0);
  const row = (z, w, y0, y1, r) => roundRect(w, y1 - y0, r, 4, 0, (y0 + y1) / 2).map(p => [p[0], p[1], z]);
  M.loft([row(-44, 15, -52, -14, 5), row(-30, 27, -55, -10, 8), row(-12, 38, -52, -2, 10), row(8, 43, -49, 6, 10), row(30, 45, -48, 11, 9), row(62, 46, -48, 13, 8), row(80, 45, -47, 13, 7), row(83, 43, -45, 11, 6)], { capA: true, capB: true });
  // side plates, engraved; screws; the pin
  M.brush(C.bright, 0.34, 1, KIND.JEWEL); for (const s of [-1, 1]) { M.box(s * 22.6, -19, 40, 2.4, 40, 72, 1.1); M.at(s * 21.5, -20, -8, 0, -s * 0.24, 0, m => m.box(0, 0, 0, 2, 32, 30, 0.9)); }
  M.brush(C.bluedDark, 0.3, 1, 0); for (const s of [-1, 1]) for (const [y, z, r] of [[-32, 68, 6.5], [-8, 14, 3], [-30, 20, 3], [-8, 62, 2.6]]) M.at(s * 23.8, y, z, 0, s * Math.PI / 2, 0, m => { m.lathe([[-1, r], [0.6, r, 0.8], [1, r - 0.5, 1], [1, 0.01]], { seg: 20 }); m.box(0, 0, 1.05, r * 1.7, 0.8, 0.3); });
  // lever and safety behind the barrels
  M.brush(C.blued, 0.2, 1, 0); M.sweep(spline([[0, 13, 52, 1.2], [0, 15, 34, 1.15], [-1, 14.5, 14, 0.95], [-4, 11, -4, 1.0], [-7, 7.5, -17, 1.25], [-8, 6, -22, 0.9]], 5), 1, { profile: roundRect(11, 5, 2, 3), up: [0, 1, 0] }); M.brush(C.bright, 0.25, 1, 0); M.box(0, 5, -14, 6, 2.6, 13, 0.8);
  // guard and two triggers
  M.brush(C.blued, 0.3, 1, 0); { const pts = spline([[0, -47, 66], [0, -54, 58], [0, -68, 46], [0, -77, 26], [0, -77, 4], [0, -73, -14], [0, -66, -28], [0, -61, -42], [0, -62, -56]], 5); M.sweep(pts, 1, { profile: roundRect(11, 2.8, 1.1, 2), up: [0, 1, 0] }); }
  M.brush(C.brass, 0.25, 1, KIND.BRASS); for (const z of [16, 33]) M.sweep(spline([[0, -45, z], [0, -53, z - 1.4], [0, -60, z - 1.6], [0, -66, z + 1], [0, -69, z + 4.4]], 5).map((p, i, a) => [...p, 1 - 0.45 * i / a.length]), 1, { profile: roundRect(6.4, 4.2, 1.6, 3), up: [0, 0, 1] });
  // grip cap and recoil pad, as on the rifle
  M.at(0, -111.4, -78, Math.PI / 2 + 0.16, 0, 0, m => { const el = (a, b) => Array.from({ length: 28 }, (_, j) => { const t = j / 28 * TAU; return [Math.cos(t) * a, Math.sin(t) * b]; }); m.brush(C.white, 0.5, 0, 0); m.extrude(el(12.6, 17.6), -4, -0.2); m.brush(C.brass, 0.25, 1, KIND.BRASS); m.extrude(el(12.6, 17.6), -0.2, 4.4, { bevel: 1.4, wear: 0 }); });
  { const pad = (z, g = 0) => Array.from({ length: 40 }, (_, j) => { const p = stockPoint(STOCK.z0, j / 40, []); return [p[0] * (1 - g), lerp(p[1], -88, g), z]; }); M.brush(C.white, 0.6, 0, 0); M.loft([pad(-362.4), pad(-360)], {}); M.brush(0x7a1c14, 0.88, 0, KIND.RUBBER); M.loft([pad(-386, 0.1), pad(-384, 0.02), pad(-362.4)], { capA: true }); }
  return M;
}
/** Everything that tips: two barrels, ribs, bead, lump, scope. */
function buildTubes() {
  const M = new Mesher(0.001);
  for (const s of [-1, 1]) { M.brush(C.blued, 0.24, 1, 0); M.lathe([[85, 9.4], [85, 15.2, 0.6], [86, 15.9, 1], [130, 15.7], [170, 15.0], [230, 13.4], [320, 12.1], [470, 11.2], [640, 10.7], [694, 10.8], [698, 10.6, 0.6], [699.6, 9.8, 1], [700, 9.0], [699.4, 7.8], [698, 7.0, 1]], { seg: 40, x: s * X }); M.brush(0x050505, 0.8, 0.2, 0); M.lathe([[698, 7.0], [640, 6.9], [600, 6.8], [599, 0.01]], { seg: 24, x: s * X }); M.lathe([[150, 0.1], [150, 7.2], [88, 7.6], [85, 9.4]], { seg: 24, x: s * X }); }
  M.brush(C.blued, 0.3, 1, 0); M.box(0, 10.6, 392, 8.6, 6.4, 612, 1.2); M.box(0, -9.4, 392, 6, 5, 612, 0.8); for (let i = 0; i < 60; i++) M.box(0, 13.9, 262 + i * 7, 8, 0.7, 2.6); // ventilated enough
  M.box(0, -20, 100, 11, 26, 30, 1.6); M.brush(C.brass, 0.2, 1, KIND.BRASS); M.ball(0, 16.4, 690, 2.4, 2.4, 2.4, 14, 10);
  M.brush(C.blackSoft, 0.42, 0.85, 0); M.box(0, 12.6, 178, 15, 4.4, 182, 1); buildScope(M, [[90, 122, 106], [182, 222, 202]]); return M;
}
/** The wooden fore-end under the barrels, with the grain and the checkering of the rifle's own. */
function buildForeend() {
  const M = new Mesher(0.001); M.hasUV1 = true; M.brush(0xffffff, 0.4, 0, 0); const n = 40, zs = [96, 99, 110, 130, 160, 200, 240, 280, 310, 326, 335, 340], k = z => smooth(341, 318, z) * 0.55 + 0.45, w = z => lerp(27, 22, (z - 96) / 244) * k(z), d = z => lerp(38, 29, (z - 96) / 244) * k(z);
  M.loft(zs.map(z => Array.from({ length: n }, (_, j) => { const q = j / (n - 1), t = Math.PI * (1 + q); return [Math.cos(t) * w(z), Math.sin(t) * d(z) * 0.98 - 1 + (q === 0 || q === 1 ? 6 : 0), z]; })), { capA: true, capB: true, uv1: (i, t) => [(zs[i] + 110 - STOCK.z0) / (STOCK.z1 - STOCK.z0), 0.25 + t * 0.5] }); return M;
}

/** -> { root, muzzle, set(open 0..1), rounds: [left, right], dispose }. mats: as for the rifle. lenses and round: the rifle's own geometries. */
export function buildDouble(mats, { ocular, objective, round }) {
  const root = new THREE.Group(), tubes = new THREE.Group(), add = (g, m, p = root) => { const e = new THREE.Mesh(g, m); e.castShadow = e.receiveShadow = false; e.frustumCulled = false; p.add(e); return e; }, own = [buildFrame().build(36), buildStock(-22).build(50, { uv1: true }), buildTubes().build(36), buildForeend().build(50, { uv1: true })], [px, py, pz] = DOUBLE.pin; root.name = 'double'; root.add(tubes); tubes.position.set(px, py, pz);
  add(own[0], mats.surface); add(own[1], mats.stock); const t = add(own[2], mats.surface, tubes), f = add(own[3], mats.stock, tubes), oc = add(ocular, mats.ocular, tubes), ob = add(objective, mats.objective, tubes); for (const m of [t, f]) m.position.set(-px, -py, -pz); oc.position.set(-px, RIFLE.scopeY - py, RIFLE.ocularZ + 0.0025 - pz); ob.position.set(-px, RIFLE.scopeY - py, RIFLE.objectiveZ - pz);
  const rounds = [1, -1].map(s => { const m = add(round, mats.surface, tubes); m.scale.set(1.25, 1.25, 1); m.position.set(s * X / 1000, -py, DOUBLE.breech - 0.001 - pz); m.userData.home = m.position.z; return m; });
  return { root, tubes, rounds, muzzle: DOUBLE.muzzle, /** k: how far the barrels are tipped */ set(k) { tubes.rotation.x = DOUBLE.open * k; }, /** q: 0 = still outside, 1 = in the barrel */ load(i, q, seen) { const m = rounds[i]; m.visible = seen; m.position.z = m.userData.home - 0.085 * (1 - q); m.position.y = -py + 0.012 * (1 - q); }, dispose() { own.forEach(g => g.dispose()); } };
}
