// Things that have no business in a forest: what the sillier augments drop on it. Modelled in code with the same kit as the rifle, in metres, +Y up.
// toy(name, patchMaterial) -> a new mesh. Geometry and material are shared by all of them.
import * as THREE from 'three';
import { Mesher, rng, spline } from '../sniper/geom.js';

const TAU = Math.PI * 2, H = Math.PI / 2, mats = new WeakMap(), geos = new Map(); let plain = null;
/** Colour, roughness and metalness come from the mesh, so one material does for everything. */
export function toyMaterial(patch = null, { cold = true } = {}) {
  const key = patch || (plain ||= {}); let m = mats.get(key); if (m) return m; m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 }); m.name = 'toy'; if (cold) m.userData.heat = 0;
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol, aSurf; varying vec3 vTC; varying vec2 vTS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTC = aCol.rgb * aCol.rgb; vTS = aSurf.xy;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTC; varying vec2 vTS;').replace('#include <color_fragment>', 'diffuseColor.rgb *= vTC;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vTS.x, .05, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vTS.y;');
  };
  m.customProgramCacheKey = () => 'toy'; patch?.(m); mats.set(key, m); return m;
}
export function toy(name, patch = null) { let g = geos.get(name); if (!g) geos.set(name, g = MAKE[name](new Mesher(1))); const m = new THREE.Mesh(g, toyMaterial(patch)); m.castShadow = true; m.receiveShadow = true; m.name = 'toy:' + name; return m; }
export const TOYS = () => Object.keys(MAKE);

/** A lathe that stands up: profile [[y, r], ...]. */
const turned = (M, prof, o = {}) => M.at(0, 0, 0, -H, 0, 0, m => m.lathe(prof, { seg: 28, ...o }));
/** Outline seen from above, x to the right and z towards the reader, pulled up from y0 to y1. */
const slab = (M, poly, y0, y1, bevel = 0) => M.at(0, 0, 0, -H, 0, 0, m => m.extrude(poly.map(([x, z]) => [x, -z]).reverse(), y0, y1, { bevel, wear: 0 }));

const MAKE = {
  /** A banana skin, waiting. About 60 cm across: the forest has large bananas. */
  peel(M) {
    const petal = (a, out) => { const P = spline(out ? [[0.035, 0.235], [0.10, 0.27], [0.19, 0.215], [0.265, 0.09], [0.33, 0.022], [0.40, 0.03]] : [[0.03, 0.225], [0.095, 0.255], [0.18, 0.20], [0.255, 0.08], [0.325, 0.014], [0.395, 0.022]], 5), n = P.length; return P.map(([r, y], i) => { const t = i / (n - 1), w = 0.052 + 0.055 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) - 0.085 * t ** 5, c = Math.cos(a), s = Math.sin(a), dip = 0.018 * Math.sin(t * Math.PI); return Array.from({ length: 5 }, (_, k) => { const q = (k / 4 - 0.5) * 2, x = r - Math.abs(q) ** 2 * 0.012, z = q * w; return [c * x - s * z, y - Math.abs(q) ** 2 * dip * (out ? 1 : 0.7), s * x + c * z]; }); }); };
    for (let i = 0; i < 4; i++) { const a = i * H + [0.2, -0.12, 0.1, -0.2][i]; for (const out of [true, false]) { M.brush(out ? 0xf2c21c : 0xf6e7b4, out ? 0.42 : 0.7, 0, 0); const R = petal(a, out), rows = R.map((row, i) => row.map((p, k) => { if (out && i > R.length - 4) M.brush(0x6b4a18, 0.7, 0, 0); else if (out) M.brush(k === 2 ? 0xe0ac12 : 0xf2c21c, 0.42, 0, 0); return M.vert(p[0], p[1], p[2]); })); for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k < 4; k++) if (out) M.quad(rows[r][k], rows[r][k + 1], rows[r + 1][k + 1], rows[r + 1][k]); else M.quad(rows[r][k], rows[r + 1][k], rows[r + 1][k + 1], rows[r][k + 1]); } }
    M.brush(0xe6b616, 0.45, 0, 0); turned(M, [[0.21, 0.066], [0.25, 0.05], [0.30, 0.03], [0.345, 0.024]], { seg: 10 }); M.brush(0x5a3d14, 0.8, 0, 0); turned(M, [[0.345, 0.025], [0.365, 0.026], [0.367, 0.001]], { seg: 10 }); return M.build(50);
  },
  /** A concert grand, 2.1 m, lid open. Stands on its wheels, keyboard towards -Z. */
  piano(M) {
    const black = [0x0c0c0e, 0.13, 0, 0], brass = [0xd8a23c, 0.24, 1, 0], out = [[-0.74, -1.02], [0.74, -1.02], ...spline([[0.74, -0.52], [0.735, -0.22], [0.62, 0.12], [0.34, 0.42], [0.16, 0.74], [-0.06, 1.0], [-0.36, 1.09], [-0.62, 1.0], [-0.74, 0.74]], 5)];
    M.brush(...black); slab(M, out, 0.68, 0.98, 0.012); M.brush(...brass); slab(M, out.map(([x, z]) => [x * 0.93, z * 0.93 + 0.055]).filter(([, z]) => z > -0.7), 0.975, 0.986);
    M.brush(0x6b1414, 0.8, 0, 0); for (let i = 0; i < 26; i++) { const x = -0.6 + i * 0.045, z1 = 0.86 - Math.max(0, x + 0.2) * 1.35; M.brush(0xc9ccd0, 0.3, 1, 0); M.box(x, 0.991, (z1 - 0.55) / 2 - 0.02, 0.006, 0.004, z1 + 0.5); }
    // the lid, held up by its stick
    M.brush(...black); M.at(-0.74, 0.985, 0, 0, 0, 0.66, m => slab(m, out.map(([x, z]) => [x + 0.74, z]), 0, 0.022, 0.006)); M.at(0.30, 1.3, 0.12, 0, 0, 0.34, m => m.box(0, 0, 0, 0.022, 0.74, 0.03, 0.004));
    // the keys
    M.brush(...black); M.box(0, 0.735, -1.06, 1.48, 0.08, 0.2, 0.01); M.box(-0.71, 0.82, -1.07, 0.08, 0.17, 0.2, 0.012); M.box(0.71, 0.82, -1.07, 0.08, 0.17, 0.2, 0.012); for (let i = 0; i < 36; i++) { M.brush(0xf3efe2, 0.3, 0, 0); M.box(-0.6475 + i * 0.037, 0.785, -1.075, 0.0345, 0.022, 0.155, 0.003); if (![2, 6].includes(i % 7)) { M.brush(0x101012, 0.2, 0, 0); M.box(-0.6475 + i * 0.037 + 0.0185, 0.803, -1.045, 0.019, 0.022, 0.095, 0.003); } }
    M.brush(...black); M.at(0, 1.13, -0.66, -0.3, 0, 0, m => m.box(0, 0, 0, 0.78, 0.27, 0.018, 0.006));
    for (const [x, z] of [[-0.6, -0.86], [0.6, -0.86], [-0.32, 0.82]]) { M.brush(...black); M.at(x, 0, z, 0, 0, 0, m => { m.box(0, 0.62, 0, 0.17, 0.13, 0.17, 0.014); turned(m, [[0.06, 0.036], [0.1, 0.044], [0.42, 0.072], [0.5, 0.066], [0.56, 0.08]], { seg: 14 }); m.brush(...brass); turned(m, [[0.0, 0.012], [0.004, 0.04], [0.05, 0.042], [0.066, 0.03]], { seg: 14 }); }); }
    M.brush(...black); M.box(0, 0.42, -0.72, 0.05, 0.52, 0.05, 0.01); M.box(0, 0.15, -0.74, 0.3, 0.07, 0.09, 0.012); M.brush(...brass); for (const x of [-0.08, 0, 0.08]) M.box(x, 0.115, -0.84, 0.035, 0.014, 0.16, 0.005); return M.build(34);
  },
  /** Mirror ball, 1 m across, with a stub of chain. */
  mirrorball(M) {
    M.brush(0x17191c, 0.5, 0.6, 0); M.ball(0, 0, 0, 0.484, 0.484, 0.484, 30, 18); const r = rng(5), rows = 17; for (let i = 0; i < rows; i++) { const t0 = i / rows * Math.PI + 0.012, t1 = (i + 1) / rows * Math.PI - 0.012, n = Math.max(4, Math.round(34 * Math.sin((t0 + t1) / 2))); for (let j = 0; j < n; j++) { const a0 = (j + 0.06) / n * TAU, a1 = (j + 0.94) / n * TAU, tilt = () => 0.5 + (r() - 0.5) * 0.012, k = 0.8 + r() * 0.2; M.brush(new THREE.Color(k, k, k * 1.02).getHex(), 0.06, 1, 0); const p = (t, a, q) => M.vert(Math.sin(t) * Math.cos(a) * q, Math.cos(t) * q, Math.sin(t) * Math.sin(a) * q); const q = [tilt(), tilt(), tilt()]; M.quad(p(t0, a0, q[0]), p(t0, a1, q[1]), p(t1, a1, q[2]), p(t1, a0, q[0] + q[2] - q[1])); } }
    M.brush(0xb9bcc0, 0.25, 1, 0); turned(M, [[0.47, 0.07], [0.52, 0.07], [0.53, 0.03], [0.6, 0.024], [0.6, 0.001]], { seg: 14 }); return M.build(3);
  },
  /** A balloon, 1 m wide, the knot at the origin. */
  balloon(M) { M.brush(0xd81e2c, 0.16, 0, 0); turned(M, spline([[0.0, 0.03], [0.05, 0.05], [0.16, 0.18], [0.36, 0.37], [0.62, 0.485], [0.84, 0.49], [1.04, 0.40], [1.17, 0.22], [1.215, 0.0005]], 5), { seg: 36 }); M.brush(0xb01522, 0.3, 0, 0); turned(M, [[-0.045, 0.001], [-0.045, 0.045], [-0.02, 0.03], [0.004, 0.028]], { seg: 14 }); return M.build(60); },
  /** A sleigh bell, 1 m across, hanging from the origin. */
  bell(M) { M.at(0, -0.62, 0, 0, 0, 0, m => { m.brush(0xe0a12a, 0.2, 1, 0); m.ball(0, 0, 0, 0.5, 0.5, 0.5, 30, 20); turned(m, [[-0.05, 0.495], [-0.045, 0.54], [0.045, 0.54], [0.05, 0.495]], { seg: 32 }); m.brush(0x1a1208, 0.9, 0, 0); for (const a of [0, H]) m.at(0, 0, 0, 0, a, 0, q => { q.box(0, -0.425, 0, 0.47, 0.17, 0.075, 0.03); }); for (const [x, z] of [[0.29, 0], [-0.29, 0], [0, 0.29], [0, -0.29]]) m.ball(x, -0.375, z, 0.065, 0.065, 0.065, 10, 8); m.brush(0xe0a12a, 0.25, 1, 0); m.at(0, 0.56, 0, 0, 0, 0, q => q.sweep(Array.from({ length: 17 }, (_, i) => { const a = i / 16 * TAU; return [Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0]; }), 0.035, { seg: 8, up: [0, 0, 1], capA: false, capB: false })); }); M.brush(0xb01a24, 0.75, 0, 0); for (const s of [-1, 1]) M.at(s * 0.3, -0.02, 0.02, 0, 0, s * 0.3, m => m.ball(0, 0, 0, 0.3, 0.17, 0.12, 14, 10)); M.ball(0, -0.02, 0.05, 0.1, 0.12, 0.12, 12, 8); return M.build(40); },
  /** A watermelon, 1 m long, lying along z. */
  melon(M) {
    const seg = 80, rows = 34, g = [], n = (a, t) => Math.sin(a * 5 + t * 7) * 0.5 + Math.sin(a * 9 - t * 11 + 2) * 0.3 + Math.sin(t * 23 + a * 3) * 0.28; const mix = k => new THREE.Color(0x0f3a12).lerp(new THREE.Color(0x7fae4a), k).getHex(), brushes = Array.from({ length: 9 }, (_, i) => { M.brush(mix(i / 8), 0.3, 0, 0); return M.bi; });
    for (let i = 0; i <= rows; i++) { const t = i / rows * Math.PI, row = []; for (let j = 0; j <= seg; j++) { const a = j / seg * TAU, w = Math.sin(a * 10 + n(a, t) * 1.1) * 0.5 + 0.5, k = Math.min(1, Math.max(0, (w - 0.36) * 3.2)) * (0.55 + 0.45 * Math.sin(t)); M.bi = brushes[Math.round(k * 8)]; const r = Math.sin(t) * 0.43; row.push(M.vert(Math.cos(a) * r, Math.sin(a) * r, -Math.cos(t) * 0.5)); } g.push(row); }
    for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = g[i][j], b = g[i][j + 1], c = g[i + 1][j + 1], d = g[i + 1][j]; if (i) M.tri(a, b, c); if (i < rows - 1) M.tri(a, c, d); } M.brush(0x6a5a30, 0.8, 0, 0); M.sweep([[0, 0, -0.49], [0.01, 0.015, -0.54], [0.035, 0.04, -0.585]], 0.018, { seg: 7 }); return M.build(70);
  },
};
/** Later sets of toys (what people wear and shoot) register here. */
export function addToys(more) { Object.assign(MAKE, more); }
export { turned, slab };
