// The hunting rifle, modelled in code: walnut stock, blued Mauser-type action with a working bolt, 4-12x56 scope in ring mounts, leather sling.
// Local frame: bore axis = z axis, muzzle towards +Z, up +Y, the shooter's right hand is -X. z = 0 is the back of the receiver. Millimetres while modelling, metres when built.
import * as THREE from 'three';
import { Mesher, curve, lerp, smooth, clamp, squircle, arc, roundRect, spline } from './geom.js';

const TAU = Math.PI * 2;
/** Surface kinds understood by the shared surface shader (materials.js). */
export const KIND = { PLAIN: 0, JEWEL: 1, KNURL: 2, LEATHER: 3, RUBBER: 4, BRASS: 5, HORN: 6, CLOTH: 7, WOOL: 8, SKIN: 9 };
/** Handy points, metres, rifle frame. */
export const RIFLE = {
  scopeY: 0.050, ocularZ: -0.0765, ocularR: 0.0172, eyeRelief: 0.088, objectiveZ: 0.316, objectiveR: 0.028,
  muzzle: 0.800, boltTravel: 0.098, boltTurn: 1.12, port: { x: -0.012, y: 0.012, z: 0.118 },
};
export const C = { blued: 0x23272e, bluedDark: 0x15181d, bright: 0xb9bbbd, black: 0x0c0d0e, blackSoft: 0x141516, brass: 0xd9a24a, copper: 0xc07a4e, rubber: 0x161412, horn: 0x17110d, leather: 0x4a2a16, red: 0xb01810, white: 0xd8d4c8 };

// ---------------------------------------------------------------------------------------------------------------- stock
export const STOCK = { z0: -360, z1: 505, tip: 468 };
//        z     yTop  yBot   w    yMid  nTop nBot
const S_KEYS = [
  [-360, -27, -152, 20.5, -82, 2.3, 2.4],
  [-352, -25, -151, 21.4, -81, 2.3, 2.4],
  [-300, -19, -139, 21.8, -72, 2.2, 2.3],
  [-230, -14, -120, 21.2, -60, 2.2, 2.2],
  [-170, -12, -104, 20.0, -50, 2.2, 2.2],
  [-138, -11.5, -96, 19.2, -46, 2.2, 2.2],
  [-122, -13.5, -94, 18.9, -46, 2.2, 2.2],
  [-108, -19, -95, 19.0, -50, 2.2, 2.2],
  [-94, -23.5, -104, 19.4, -54, 2.2, 2.3],
  [-80, -24.5, -112, 20.0, -56, 2.2, 2.4],
  [-64, -23, -109, 20.4, -52, 2.3, 2.4],
  [-46, -19.5, -92, 20.9, -45, 2.4, 2.3],
  [-28, -15, -70, 21.6, -36, 2.6, 2.3],
  [-10, -11, -56, 22.4, -29, 3.0, 2.4],
  [15, -7, -50.5, 23.2, -25, 3.8, 2.7],
  [40, -4, -49.5, 23.8, -23, 5.0, 3.0],
  [150, -3, -50, 24.0, -23, 5.5, 3.0],
  [222, -3, -48, 23.4, -21, 5.0, 2.7],
  [320, -3, -43.5, 21.8, -19, 4.4, 2.4],
  [420, -3, -39.5, 20.2, -18, 4.2, 2.3],
  [470, -3, -37, 19.3, -17, 4.2, 2.3],
  [488, -3.3, -37.6, 19.4, -17, 4.2, 2.3],
  [498, -4, -36, 18.4, -17, 3.6, 2.3],
  [505, -8, -30, 14.0, -18, 2.8, 2.2],
];
const _k = [];
/** Point on the stock: z in mm, t 0..1 around it counter-clockwise from the top seen from the muzzle (0.25 = shooter's right, 0.75 = left). */
export function stockPoint(z, t, out = []) {
  curve(S_KEYS, z, _k); const [yT, yB, w, yM, nT, nB] = _k, a = t * TAU + Math.PI / 2, c = Math.cos(a), s = Math.sin(a), n = s >= 0 ? nT : nB, e = 2 / n;
  let x = Math.sign(c) * Math.abs(c) ** e * w, y = yM + (s >= 0 ? (yT - yM) : (yM - yB)) * Math.sign(s) * Math.abs(s) ** e;
  // Bavarian cheek piece on the left with a crisp lower edge
  if (x > 0 && z < -112) { const v = smooth(-114, -165, z) * smooth(-348, -290, z), edge = lerp(-70, -96, smooth(-150, -300, z)), up = smooth(edge - 2.2, edge + 1.2, y) * smooth(-10, -34, y); x += 8.5 * v * up * (0.55 + 0.45 * smooth(-20, -52, y)); }
  // slight palm swell and a flute behind the comb nose
  if (z < -40 && z > -110) { const v = smooth(-110, -82, z) * smooth(-40, -62, z); x += Math.sign(x) * 1.6 * v * smooth(-40, -72, y); }
  if (z < -96 && z > -160) { const v = smooth(-96, -112, z) * smooth(-160, -124, z); x -= Math.sign(x) * 3.4 * v * Math.exp(-(((y + 30) / 9) ** 2)); }
  out[0] = x; out[1] = y; out[2] = z; return out;
}
export function buildStock(z1 = STOCK.tip) {
  const M = new Mesher(0.001); M.hasUV1 = true; M.brush(0xffffff, 0.4, 0, 0);
  const zs = []; for (let z = STOCK.z0; z < z1 - 1;) { zs.push(z); z += z < -340 ? 5 : z < -130 ? 9 : z < -20 ? 4 : z < 60 ? 7 : 13; } zs.push(z1);
  const m = 48, rings = zs.map(z => Array.from({ length: m }, (_, j) => stockPoint(z, j / m, []).slice()));
  const uv1 = (i, t) => [(zs[i] - STOCK.z0) / (STOCK.z1 - STOCK.z0), t]; M.loft(rings, { capA: true, capB: z1 < STOCK.tip, uv1 });
  return M;
}

// ---------------------------------------------------------------------------------------------------------------- fixed metal parts
/** Diamond knurling as geometry would cost too much: this only cuts coarse grip ribs. */
export const ribs = (n, depth, duty = 0.5) => (a, z, r) => r - depth * smooth(duty - 0.12, duty + 0.12, Math.abs(((a / TAU * n) % 1 + 1) % 1 - 0.5) * 2);
/** Scope, rings and bases. The top of whatever it stands on is at y = 12 .. 16. */
export function buildScope(M, bases = [[41, 73, 57], [168, 208, 187]]) {
  const Y = RIFLE.scopeY * 1000;
  // ---- mounts: bases on ring and bridge, split rings with hex screws
  M.brush(C.blackSoft, 0.42, 0.85, 0);
  for (const [za, zb, zr] of bases) {
    M.extrude([[-10.2, 12], [10.2, 12], [10.6, 17.5], [8.6, 22.4], [-8.6, 22.4], [-10.6, 17.5]], za, zb, { bevel: 0.9 });
    M.extrude([[-9.4, 22], [9.4, 22], [8.2, 27], [12.4, 36], [-12.4, 36], [-8.2, 27]], zr - 6.5, zr + 6.5, { bevel: 0.7 });
    M.lathe([[zr - 6.5, 15.2], [zr - 6.5, 18.0], [zr - 5.8, 18.7, 1], [zr - 5, 18.8], [zr + 5, 18.8], [zr + 5.8, 18.7, 1], [zr + 6.5, 18.0], [zr + 6.5, 15.2]], { seg: 44, y: Y });
    for (const s of [-1, 1]) { M.box(s * 19.6, Y, zr, 5.4, 10.6, 11.6, 0.9); M.box(s * 19.7, Y, zr, 5.7, 0.7, 12, 0); for (const d of [-3, 3]) M.at(s * 19.8, Y + 5.2, zr + d, -Math.PI / 2, 0, 0, m => { m.brush(C.bluedDark, 0.3, 1, 0); m.lathe([[0, 2.2], [1.1, 2.2, 0.8], [1.5, 1.9, 1], [1.5, 1.15], [0.5, 1.05], [0.5, 0.01]], { seg: 14 }); m.brush(C.blackSoft, 0.42, 0.85, 0); }); }
    M.at(-10.6, 17.5, (za + zb) / 2, 0, -Math.PI / 2, 0, m => { m.brush(C.bluedDark, 0.3, 1, 0); m.lathe([[-0.4, 4.4], [1.4, 4.4, 0.8], [2, 3.9, 1], [2, 0.01]], { seg: 18 }); m.box(0, 0, 2.02, 6.4, 0.9, 0.3); m.brush(C.blackSoft, 0.42, 0.85, 0); });
  }

  // ---- scope
  M.brush(C.black, 0.40, 0.25, 0);
  const bell = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [226 + 44 * t, 15.05 + 15.0 * (0.5 - 0.5 * Math.cos(Math.PI * t ** 0.92))]; });
  M.lathe([[24.5, 15.05], [95, 15.05]], { seg: 48, y: Y }); M.lathe([[142, 15.05], [222, 15.05], ...bell, [276, 30.4], [317, 30.7], [318.4, 31.4, 0.8], [326, 31.4], [327.4, 30.8, 1], [327.6, 29.6], [325, 28.9], [320, 28.6]], { seg: 56, y: Y });
  M.brush(0x030303, 0.9, 0, 0); M.lathe([[320, 28.6], [314, 28.2], [312, 24]], { seg: 40, y: Y });
  // eyepiece: rubber cup, tapered body, fast focus ring
  M.brush(C.rubber, 0.82, 0, KIND.RUBBER); M.lathe([[-73.5, 17.3], [-77.5, 17.5], [-80.4, 18.3], [-81.4, 19.4], [-81.2, 20.8], [-79.6, 21.9], [-70, 22.1], [-69.4, 21.6]], { seg: 52, y: Y });
  M.brush(0x020202, 0.9, 0, 0); M.lathe([[-60, 14], [-72, 17.2], [-73.5, 17.3]], { seg: 40, y: Y });
  M.brush(C.black, 0.36, 0.25, 0); M.lathe([[-69.4, 21.4], [-68.8, 22.3, 1], [-66, 22.4], [-60, 22.4], [-59.3, 22.3, 0.8], [-59, 21.8]], { seg: 52, y: Y });
  M.lathe([[-59, 21.8], [-58.4, 22.6], [-44.6, 22.6], [-44, 21.8]], { seg: 140, y: Y, mod: (a, z, r, i) => i === 1 || i === 2 ? r - 0.75 * (0.5 + 0.5 * Math.cos(a * 70)) : r });
  M.lathe([[-44, 21.8], [-43.4, 22.0, 0.8], [-24, 21.4], [-12, 20.0], [-4, 18.9], [-1.2, 18.5], [-1, 17.9]], { seg: 52, y: Y });
  // magnification ring with ribs and a fin for the thumb
  M.lathe([[-0.6, 18], [0, 20.2, 1], [0.8, 20.6], [5.5, 20.6], [6, 20.0]], { seg: 52, y: Y }); M.lathe([[6, 20], [6.4, 20.8], [21.4, 20.8], [22, 20]], { seg: 160, y: Y, mod: (a, z, r, i) => i === 1 || i === 2 ? r - 1.0 * smooth(-0.35, 0.35, Math.cos(a * 32)) : r }); M.lathe([[22, 20], [22.4, 20.3, 1], [23.8, 19.8, 1], [24.4, 15.05]], { seg: 52, y: Y });
  M.at(0, Y, 13.8, 0, 0, 0.72, m => m.box(24.6, 0, 0, 9.5, 5.2, 13, 1.6));
  // turret saddle: round tube swelling into a rounded block
  { const ring = (z, k, r) => Array.from({ length: 48 }, (_, j) => { const t = j / 48, s = squircle(t, 17.8, 17.8, 4.2), a = t * TAU + Math.PI / 2; return [lerp(Math.cos(a) * r, s[0], k), Y + lerp(Math.sin(a) * r, s[1], k), z]; }); M.loft([ring(94, 0, 15.05), ring(96, 0.05, 15.3), ring(100, 0.5, 16.8), ring(104, 0.92, 17.8), ring(108, 1, 17.8), ring(130, 1, 17.8), ring(134, 0.92, 17.8), ring(138, 0.5, 16.8), ring(142, 0.05, 15.3), ring(144, 0, 15.05)]); }
  const turret = (m, h, R) => { m.brush(C.black, 0.36, 0.25, 0); m.lathe([[16.4, R + 1.4], [18.6, R + 1.4], [19.2, R + 0.9, 1], [19.4, R - 0.6]], { seg: 40 }); m.lathe([[19.4, R - 0.6], [20.0, R - 0.1, 0.9], [20.4, R], [23.5, R], [23.8, R - 0.4]], { seg: 40 }); m.lathe([[23.8, R - 0.4], [24.2, R + 0.4], [h - 3.2, R + 0.4], [h - 2.8, R - 0.4]], { seg: 144, mod: (a, z, r, i) => i === 1 || i === 2 ? r - 0.8 * smooth(-0.3, 0.3, Math.cos(a * 36)) : r }); m.lathe([[h - 2.8, R - 0.4], [h - 2.4, R, 0.6], [h - 0.8, R], [h, R - 0.8, 1], [h, R - 3], [h - 0.5, R - 3.4], [h - 0.5, 0.01]], { seg: 40 }); };
  M.at(0, Y, 119, -Math.PI / 2, 0, 0, m => { turret(m, 39, 11.6); m.brush(C.white, 0.6, 0, 0); m.box(0, 6.6, 38.6, 0.8, 3.2, 0.3); });
  M.at(0, Y, 119, 0, -Math.PI / 2, 0, m => turret(m, 36, 11.0)); M.at(0, Y, 119, 0, Math.PI / 2, 0, m => { turret(m, 34, 13.0); m.brush(C.red, 0.5, 0, 0); m.lathe([[33.4, 2.2], [33.9, 1.9], [34, 0.01]], { seg: 14 }); });
}
function buildMetal() {
  const M = new Mesher(0.001);
  // ---- barrel, slim hunting contour, recessed crown
  M.brush(C.blued, 0.26, 1, 0);
  M.lathe([[221, 14.4], [222.2, 14.6, 1], [223, 14.6], [250, 14.6], [251.5, 14.4, 1], [258, 13.4], [280, 12.0], [310, 11.1], [350, 10.4], [420, 9.75], [520, 9.1], [640, 8.55], [760, 8.1], [796, 8.0], [798.6, 7.85, 0.6], [799.8, 7.1, 1], [800, 6.4], [799.6, 5.4], [798.2, 4.7, 1], [797.6, 4.1]], { seg: 40 });
  M.brush(0x050505, 0.8, 0.2, 0); M.lathe([[797.6, 4.1], [780, 4.0], [740, 3.9], [739, 0.01]], { seg: 20 });
  // ---- iron sights: folding leaf on a banded base, ramp, hood and a brass bead
  M.brush(C.blued, 0.34, 1, 0);
  M.lathe([[366, 10.6], [367, 11.9, 1], [368, 11.9], [398, 11.6], [399, 11.6, 1], [400, 10.4]], { seg: 36 });
  M.extrude([[-6.5, 10], [6.5, 10], [5.2, 14.6], [-5.2, 14.6]], 368, 398, { bevel: 0.7 });
  M.at(0, 0, 386, -0.12, 0, 0, m => m.extrude([[-7.2, 13.5], [7.2, 13.5], [7.2, 21], [6, 22.4], [1.5, 22.4], [0, 19.4], [-1.5, 22.4], [-6, 22.4], [-7.2, 21]], -0.9, 0.9, { bevel: 0.3 }));
  M.brush(C.white, 0.6, 0, 0); M.box(0, 16.5, 384.9, 0.9, 4.2, 0.3);
  M.brush(C.blued, 0.34, 1, 0);
  { const rings = [742, 752, 762, 772, 782, 791, 793.5].map((z, i) => { const h = [8.2, 10.4, 13, 14.8, 15.4, 15.4, 14.4][i], w = [3.6, 3.9, 4.1, 4.2, 4.2, 4.2, 3.8][i]; return roundRect(w * 2, h - 2, 1.0, 2, 0, 2 + (h - 2) / 2 + 2).map(p => [p[0], p[1], z, 0.4]); }); M.loft(rings, { capA: true, capB: true }); }
  M.lathe([[771, 6.9], [771.6, 7.7, 1], [774, 7.7], [790, 7.7], [791.4, 7.6, 1], [792, 6.9], [791, 6.7], [772, 6.7], [771, 6.9]], { seg: 22, y: 21, a0: -0.62, a1: Math.PI + 0.62 });
  M.box(0, 17.6, 783, 1.6, 6, 2.2, 0.3); M.brush(C.brass, 0.25, 1, KIND.BRASS); M.ball(0, 21.2, 782.4, 1.25, 1.25, 1.25, 12, 8);

  // ---- receiver: front ring, open loading port, rear bridge, tang
  M.cut();   // everything before this is the barrel and its sights
  M.brush(C.blued, 0.24, 1, 0);
  M.lathe([[155, 9.9], [155, 15.6], [155.8, 16.6, 1], [157, 16.6], [220, 16.6], [221.2, 16.4, 1], [222, 15.4], [222, 14]], { seg: 44 });
  M.brush(C.bright, 0.3, 1, 0); M.lathe([[176, 9.0], [160, 9.2], [157, 10.2, 1], [155, 10.6]], { seg: 32 }); M.brush(0x060606, 0.6, 0.4, 0); M.lathe([[214, 0.1], [214, 6.2], [176, 6.4], [176, 9.0]], { seg: 24 });
  M.brush(C.blued, 0.24, 1, 0);
  M.lathe([[36, 9.6], [36, 14.8], [37, 16.2, 1], [38.2, 16.4], [76, 16.4], [77.2, 16.2, 1], [78, 14.8], [78, 9.6]], { seg: 44 }); M.brush(C.bright, 0.32, 1, 0); M.lathe([[78, 9.7], [36, 9.7]], { seg: 32 });
  M.brush(C.blued, 0.24, 1, 0);
  const wall = (a0, a1) => { const P = [...arc(0, 0, 16.4, a0, a1, 10), ...arc(0, 0, 10.2, a1, a0, 10)], n = P.length; const ring = z => P.map((p, i) => [p[0], p[1], z, i === 0 || i === 10 || i === 11 || i === n - 1 ? 0.9 : 0]); M.loft([ring(77), ring(110), ring(156)], {}); };
  wall(-1.62, 0.42); wall(-Math.PI - 0.02 + 0.52 - 0.0, -1.62); // left wall high, right wall cut low so the case can leave
  { const rings = [[36, 12.6, -13], [20, 12.4, -11.5], [0, 11.4, -11.5], [-16, 8.6, -14.5], [-27, 6.2, -17], [-31, 3.6, -18.6]].map(([z, w, y]) => roundRect(w * 2, 9, 2.4, 3, 0, y - 1.5).map(p => [p[0], p[1], z])).reverse(); M.loft(rings, { capA: true, capB: true }); }
  // recoil lug and guard screw stay inside the wood; bolt stop on the left side of the bridge
  M.at(16.5, 1.5, 46, 0, 0, 0, m => m.box(0, 0, 0, 4.4, 8.5, 24, 1.1)); M.at(18.6, 1.5, 38, 0, 0, 0, m => m.box(0, 0, 0, 2.4, 11, 7, 0.8));
  // follower inside the magazine
  M.brush(C.bright, 0.38, 1, 0); M.box(0, -15.4, 116, 13, 2, 74, 0.6);

  buildScope(M);

  // ---- trigger guard, floor plate, trigger
  M.brush(C.blued, 0.3, 1, 0);
  M.box(0, -50.4, 112, 22, 4, 112, 1.2);
  { const pts = spline([[0, -50, 58], [0, -56, 50], [0, -68, 40], [0, -76, 24], [0, -77, 6], [0, -73, -12], [0, -66, -26], [0, -61, -40], [0, -62, -54]], 5), prof = roundRect(11, 2.8, 1.1, 2); M.sweep(pts, 1, { profile: prof, up: [0, 1, 0] }); }
  M.at(0, -51.5, 55, Math.PI / 2, 0, 0, m => m.lathe([[-1.5, 6.4], [1.2, 6.4, 0.6], [1.8, 5.8, 1], [1.8, 0.01]], { seg: 24 }));
  M.brush(C.bright, 0.24, 1, 0); { const pts = spline([[0, -46, 20], [0, -53, 18.6], [0, -60, 18.4], [0, -66, 21], [0, -69, 24.4]], 5).map((p, i, a) => [...p, 1 - 0.45 * i / a.length]); M.sweep(pts, 1, { profile: roundRect(7.4, 4.4, 1.6, 3), up: [0, 0, 1] }); }

  // ---- dark horn forend tip, grip cap with a white line, recoil pad
  M.brush(C.horn, 0.22, 0, KIND.HORN); { const zs = [STOCK.tip, 474, 482, 489, 494, 498, 501, 503.4, 505]; M.loft(zs.map(z => Array.from({ length: 40 }, (_, j) => stockPoint(z, j / 40, []).slice())), { capB: true }); }
  M.at(0, -111.4, -78, Math.PI / 2 + 0.16, 0, 0, m => { const el = (a, b) => Array.from({ length: 28 }, (_, j) => { const t = j / 28 * TAU; return [Math.cos(t) * a, Math.sin(t) * b]; }); m.brush(C.white, 0.5, 0, 0); m.extrude(el(12.6, 17.6), -4, -0.2); m.brush(C.horn, 0.2, 0, KIND.HORN); m.extrude(el(12.6, 17.6), -0.2, 4.4, { bevel: 1.4, wear: 0 }); });
  { const pad = (z, g = 0) => Array.from({ length: 40 }, (_, j) => { const p = stockPoint(STOCK.z0, j / 40, []); return [p[0] * (1 - g), lerp(p[1], -88, g), z]; }); M.brush(C.black, 0.6, 0, 0); M.loft([pad(-362.4), pad(-360)], {}); M.brush(C.white, 0.6, 0, 0); M.loft([pad(-364.4), pad(-362.4)], {}); M.brush(0x2a1510, 0.88, 0, KIND.RUBBER); M.loft([pad(-386, 0.1), pad(-384, 0.02), pad(-364.4)], { capA: true }); }

  // ---- sling swivels
  const loop = (m, w) => { m.brush(C.bluedDark, 0.28, 1, 0); m.sweep(spline([[-w, 0, 0], [-w, -9, 0], [-w + 3, -12, 0], [w - 3, -12, 0], [w, -9, 0], [w, 0, 0]], 4), 1.5, { seg: 10, up: [0, 0, 1] }); m.at(0, 0, 0, 0, Math.PI / 2, 0, q => q.lathe([[-w - 1.6, 0.1], [-w - 1.6, 2.2], [w + 1.6, 2.2], [w + 1.6, 0.1]], { seg: 12 })); };
  M.at(0, -41, 432, 0, 0, 0, m => { m.brush(C.bluedDark, 0.28, 1, 0); m.at(0, 2, 0, Math.PI / 2, 0, 0, q => q.lathe([[-3, 4.6], [1.6, 4.6, 0.8], [2.4, 4, 1], [2.6, 2.6], [8, 2.6], [8, 0.1]], { seg: 16 })); m.at(0, -5.5, 0, 0, 0, 0, q => loop(q, 14)); });
  M.at(0, -136, -290, 0.16, 0, 0, m => { m.brush(C.bluedDark, 0.28, 1, 0); m.at(0, 2, 0, Math.PI / 2, 0, 0, q => q.lathe([[-3, 4.6], [1.6, 4.6, 0.8], [2.6, 2.6], [8, 2.6], [8, 0.1]], { seg: 16 })); m.at(0, -5.5, 0, 0, 0, 0, q => loop(q, 14)); });

  // ---- leather sling: hangs from the forend in a lazy loop, with keepers and a brass stud
  { const pts = spline([[0, -56, 432], [1, -66, 428], [8, -98, 408], [22, -150, 350], [34, -196, 250], [38, -216, 130], [34, -218, 10], [24, -206, -110], [12, -186, -210], [3, -162, -272], [0, -152, -288]], 7).map((p, i, a) => p), tw = pts.length; const T = new THREE.Vector3(), U = new THREE.Vector3(), S = new THREE.Vector3(), rings = []; const W = roundRect(27, 3.0, 1.3, 2);
    for (let i = 0; i < tw; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(tw - 1, i + 1)], p = pts[i]; T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); const roll = 0.55 * Math.sin(Math.PI * i / (tw - 1)); S.set(Math.cos(roll), Math.sin(roll), 0); U.crossVectors(T, S).normalize(); S.crossVectors(U, T).normalize(); rings.push(W.map(q => [p[0] + S.x * q[0] + U.x * q[1], p[1] + S.y * q[0] + U.y * q[1], p[2] + S.z * q[0] + U.z * q[1], Math.abs(q[0]) > 11 ? 1 : 0])); }
    M.brush(C.leather, 0.62, 0, KIND.LEATHER); M.loft(rings, { capA: true, capB: true });
    for (const k of [5, 9]) { const c = pts[k], d = pts[k + 1]; const g = rings[k]; M.loft([0, 1, 1, 0].map((e, i) => { const f = [-1, -1, 1, 1][i] * 5; const dir = [d[0] - c[0], d[1] - c[1], d[2] - c[2]], l = Math.hypot(...dir); return g.map(p => [c[0] + (p[0] - c[0]) * (e ? 1.16 : 1.0) + dir[0] / l * f, c[1] + (p[1] - c[1]) * (e ? 1.5 : 1.0) + dir[1] / l * f, c[2] + (p[2] - c[2]) * 1.2 + dir[2] / l * f, e ? 1 : 0]); }), {}); } }
  return M;
}

// ---------------------------------------------------------------------------------------------------------------- bolt (moves), cartridges
function buildBolt() {
  const M = new Mesher(0.001);
  M.brush(C.bright, 0.2, 1, KIND.JEWEL); M.lathe([[14, 8.7], [186, 8.7]], { seg: 40, uvR: 8.7 });
  M.brush(C.bright, 0.24, 1, 0); M.lathe([[186, 8.7], [186.4, 8.2], [196, 8.2], [196.4, 8.7, 1], [206, 8.7], [207, 8.3, 1], [207, 5.4], [205.8, 5.2], [205.8, 0.1]], { seg: 36 });
  M.brush(C.blued, 0.26, 1, 0); // long extractor claw along the right side
  { const P = [...arc(0, 0, 10.3, 2.75, 3.5, 6), ...arc(0, 0, 8.6, 3.5, 2.75, 6)], ring = (z, w = 0) => P.map(p => [p[0], p[1], z, w]); M.loft([ring(92, 1), ring(94), ring(200), ring(207, 1)], { capA: true, capB: true }); M.lathe([[128, 8.7], [128.4, 10.0, 0.7], [136, 10.0], [136.4, 8.7]], { seg: 32 }); }
  // shroud, cocking piece, safety
  M.lathe([[15, 9], [15, 14.4], [14.2, 15.2, 1], [11.6, 15.2], [10.6, 14.4, 0.8], [9.6, 13.2], [2, 13.0], [-10, 12.2], [-17, 10.6], [-21, 8.6, 0.5], [-22.6, 7.0], [-22.6, 5.8]], { seg: 36, flip: true, mod: (a, z, r) => z < 10 ? Math.min(r, 11.6 / Math.max(0.2, Math.abs(Math.sin(a)))) : r });
  M.brush(C.bright, 0.22, 1, 0); M.lathe([[-22, 5.6], [-31.6, 5.6], [-33, 4.6, 1], [-33.4, 3.2], [-33, 0.1]], { seg: 24, flip: true }); M.brush(C.red, 0.45, 0, 0); M.lathe([[-24.4, 5.75], [-26.8, 5.75]], { seg: 24, flip: true });
  M.brush(C.blued, 0.28, 1, 0); M.at(-11.5, 7.6, -3, 0, 0, 0.5, m => { m.lathe([[-5, 3.4], [6, 3.4]], { seg: 14 }); m.sweep(spline([[0, 0, 4], [-4, 3, 6], [-9, 6, 8], [-13, 7.6, 11]], 4).map((p, i, a) => [...p, 1.15 - 0.35 * i / a.length]), 2.6, { seg: 10 }); });
  // root collar and handle: closed position points down and to the right
  M.lathe([[16, 9], [16.2, 11.4], [17, 12.2, 1], [18, 12.4], [31, 12.4], [32, 12.2, 1], [32.8, 11.4], [33, 9]], { seg: 36 });
  M.sweep(spline([[-6, -1.4, 26, 1.35], [-13, -3.2, 26, 1.3], [-20, -6.2, 25.8, 1.12], [-28, -11.8, 25, 0.98], [-36, -20, 23.4, 0.9], [-43, -29.4, 21.4, 0.86], [-47, -35, 20, 0.92]], 5), 5.0, { seg: 16 });
  { const d = new THREE.Vector3(-0.56, -0.80, -0.2).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d); M.push(new THREE.Matrix4().compose(new THREE.Vector3(-45.4, -32.8, 20.6), q, new THREE.Vector3(1, 1, 1))); M.brush(C.blued, 0.2, 1, 0); const pr = Array.from({ length: 17 }, (_, i) => { const t = i / 16; return [t * 21, 0.12 + 9.3 * Math.sqrt(Math.max(0, Math.sin(Math.PI * t ** 0.86))) * (0.86 + 0.14 * Math.sin(Math.PI * t * 0.8))]; }); M.lathe(pr, { seg: 28 }); M.pop(); }
  return M;
}
/** 7x64 cartridge lying along +z, base at z = 0, length 82 mm. bullet = false gives the empty case. */
export function buildRound(bullet = true) {
  const M = new Mesher(0.001); M.brush(C.brass, 0.22, 1, KIND.BRASS);
  M.lathe([[0.4, 2.6], [0, 3.0], [0, 5.4], [0.5, 5.95, 1], [1.6, 5.95, 0.6], [2.0, 5.2], [3.2, 5.2], [4.0, 5.95, 0.6], [5, 5.95], [50, 5.4], [51.4, 5.2], [56, 4.05], [57.4, 3.95], [64, 3.95], [64.2, 3.8, 1], ...(bullet ? [] : [[64.2, 3.62], [40, 3.5], [40, 0.1]])], { seg: 28 });
  M.brush(C.bright, 0.3, 1, 0); M.lathe([[0.4, 0.05], [0.25, 1.2], [0.4, 2.5]], { seg: 16, flip: true });
  if (bullet) { M.brush(C.copper, 0.24, 1, KIND.BRASS); M.lathe([[62, 3.6], [68, 3.6], [72, 3.3], [76, 2.7], [79.4, 1.8]], { seg: 24 }); M.brush(0x6a6a6e, 0.5, 1, 0); M.lathe([[79.4, 1.8], [81.4, 1.1], [82, 0.05]], { seg: 24 }); }
  return M;
}

/** Slightly domed lens disc facing -z (toSide -1, eyepiece) or +z (objective). */
function buildLens(r, bulge, side, seg = 48, rows = 6) { const pos = [], nor = [], uv = [], idx = []; for (let i = 0; i <= rows; i++) for (let j = 0; j <= seg; j++) { const q = i / rows * r, a = j / seg * TAU, z = side * bulge * (1 - (q / r) ** 2), s = 2 * bulge * q / (r * r), l = Math.hypot(s, 1); pos.push(Math.cos(a) * q, Math.sin(a) * q, z); nor.push(Math.cos(a) * s / l, Math.sin(a) * s / l, side / l); uv.push(Math.cos(a) * q / r, Math.sin(a) * q / r); } const w = seg + 1; for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = i * w + j, b = a + 1, c = b + w, d = a + w; side > 0 ? idx.push(a, d, c, a, c, b) : idx.push(a, c, d, a, b, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; }

/** Patch of a cylinder around an axis through (0,y), z range, angles a0..a1 (x = cos, y = sin), uv filled into the rectangle [u0,v0,u1,v1] of the decal sheet. */
function decalPatch(out, y, r, z0, z1, a0, a1, rect, { turn = false, n = 8, m = null } = {}) { const base = out.pos.length / 3; for (let i = 0; i <= n; i++) for (let k = 0; k < 2; k++) { const a = lerp(a0, a1, i / n), z = k ? z1 : z0; const p = new THREE.Vector3(Math.cos(a) * r, y + Math.sin(a) * r, z).multiplyScalar(0.001), q = new THREE.Vector3(Math.cos(a), Math.sin(a), 0); if (m) { p.applyMatrix4(m); q.transformDirection(m); } out.pos.push(p.x, p.y, p.z); out.nor.push(q.x, q.y, q.z); const s = i / n, t = k; const U = turn ? t : s, V = turn ? s : t; out.uv.push(lerp(rect[0], rect[2], U), lerp(rect[1], rect[3], V)); } for (let i = 0; i < n; i++) { const a = base + i * 2; out.idx.push(a, a + 2, a + 3, a, a + 3, a + 1); } }
/** All engraved and painted lettering: one mesh, one canvas. */
function buildDecals() {
  const o = { pos: [], nor: [], uv: [], idx: [] }, Y = RIFLE.scopeY * 1000, R = (x, y, w, h) => [x / 1024, 1 - (y + h) / 512, (x + w) / 1024, 1 - y / 512];
  decalPatch(o, Y, 22.12, -42, -25, 1.02, 1.92, R(0, 0, 512, 176), {});                                    // maker's name, on top of the eyepiece, read from behind
  decalPatch(o, Y, 20.72, 0.9, 5.4, 0.9, 2.5, R(0, 190, 640, 52), {});                                    // magnification numbers
  decalPatch(o, 0, 16.68, 162, 214, 0.30, 0.95, R(0, 256, 760, 100), { turn: true });                     // calibre on the receiver ring, left side
  decalPatch(o, 0, 14.7, 226, 247, 0.5, 0.95, R(0, 370, 400, 90), { turn: true });                        // proof marks on the barrel shank
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2)); g.setIndex(o.idx); return g;
}
function drawDecals() {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1024, 512) : Object.assign(document.createElement('canvas'), { width: 1024, height: 512 }), x = c.getContext('2d'); x.clearRect(0, 0, 1024, 512); x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#d9d3c0'; x.font = '600 74px Georgia, "Times New Roman", serif'; x.fillText('Venator', 256, 62); x.font = '500 40px Arial, sans-serif'; x.fillText('4-12 x 56', 256, 130);
  x.font = '600 40px Arial, sans-serif'; ['12', '10', '8', '6', '4'].forEach((s, i) => { const u = 60 + i * 130; x.fillText(s, u, 214); x.fillRect(u - 2, 232, 4, 9); });
  x.fillStyle = 'rgba(214,208,190,.82)'; x.font = '500 52px Georgia, "Times New Roman", serif'; x.fillText('HUNT & SHOOT  Cal. 7x64', 380, 306); x.font = '500 40px Georgia, serif'; x.fillText('\u2720 CZ 26 \u2720', 200, 414); return c;
}

/**
 * Build the rifle.
 * mats: from materials.js {surface, stock, ocular, objective, decal}. ao: parsed assets/sniper/rifle_ao.json or null.
 * Returns { root, bolt, round, spent, meshes, setBolt(turn 0..1, back 0..1) }.
 */
export function buildRifle(mats, ao = null) {
  const root = new THREE.Group(); root.name = 'rifle'; const A = k => ao?.[k] ? Uint8Array.from(ao[k]) : null, add = (g, m, p = root) => { const e = new THREE.Mesh(g, m); e.castShadow = false; e.receiveShadow = false; p.add(e); return e; };
  const geo = rifleGeometry(A); const stock = add(geo.stock, mats.stock), metal = add(geo.metal, mats.surface), bolt = new THREE.Group(); root.add(bolt); const boltMesh = add(geo.bolt, mats.surface, bolt);
  const round = add(geo.round, mats.surface), spent = add(geo.spent, mats.surface); round.position.set(0, -0.0085, 0.084); round.visible = false; spent.visible = false;
  const oc = add(geo.ocular, mats.ocular), ob = add(geo.objective, mats.objective); oc.position.set(0, RIFLE.scopeY, RIFLE.ocularZ + 0.0025); ob.position.set(0, RIFLE.scopeY, RIFLE.objectiveZ);
  const tex = new THREE.CanvasTexture(drawDecals()); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; mats.decal.map = tex; mats.decal.needsUpdate = true; const decal = add(geo.decals, mats.decal); decal.renderOrder = 2;
  return { root, bolt, round, spent, meshes: { stock, metal, bolt: boltMesh, ocular: oc, objective: ob, decal },
    /** turn: handle lifted 0..1, back: bolt drawn 0..1 */
    setBolt(turn, back) { bolt.rotation.z = -RIFLE.boltTurn * turn; bolt.position.z = -RIFLE.boltTravel * back; },
    dispose() { for (const g of Object.values(geo)) g.dispose(); tex.dispose(); } };
}
/** Geometry only (also used by the occlusion baker in Node). */
export function rifleGeometry(A = () => null) { return { stock: buildStock().build(50, { ao: A('stock'), uv1: true }), metal: buildMetal().build(36, { ao: A('metal') }), bolt: buildBolt().build(36, { ao: A('bolt') }), round: buildRound(true).build(36), spent: buildRound(false).build(36), ocular: buildLens(RIFLE.ocularR, 0.0022, -1), objective: buildLens(RIFLE.objectiveR, 0.0036, 1), decals: buildDecals() }; }
