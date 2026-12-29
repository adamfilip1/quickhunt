// Where a bullet hurts. One set of rules for the posed skin of a model and for the simple body that bots shoot at. What a zone does is in PART (species.js).
// Head, heart and eye end it at once. Tail and ears are a scratch, a leg makes it limp. A shell or a very thick skin lets bullets bounce off, except at the soft spots.
const EAR = /(^|_)ear(tip)?\d*([_.]|$)|ponytail/i, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
/** The bigger the body, the smaller the part of it that ends everything: else the big ones would be dead in seconds. */
const HEART = { tiny: 1, small: 1, medium: 0.9, large: 0.72, huge: 0.6 };
/** Metres a bullet goes into a body: enough for the heart from the side and from the front, not from behind through a whole horse. */
export const DEPTH = 1.5;

/** What the model file does not say: which bones are ears, where the heart beats, where the eyes are. In units of the model, rest pose. */
export function anatomy(asset, poser, sp) {
  const B = asset.bones, g = asset.base, tall = poser.back - poser.belly, A = { ears: new Set(), trunk: new Set(), eyes: [], heart: null, rump: null, brain: null }; B.forEach((b, i) => { if (b.part === 'head' && (EAR.test(b.name) || /^ear/.test(b.role))) A.ears.add(i); if (/^trunk/.test(b.role)) A.trunk.add(i); });
  const near = (x, y, z) => { let k = 0, best = 1e9; for (let i = 0; i < g.n; i++) { const b = g.bi[i * 4]; if (B[b].part !== 'body') continue; const d = (g.pos[i * 3] - x) ** 2 + (g.pos[i * 3 + 1] - y) ** 2 + (g.pos[i * 3 + 2] - z) ** 2; if (d < best) { best = d; k = b; } } return k; }, spot = (y, z, r) => ({ b: near(0, y, z), x: 0, y, z, r });
  let my = 0, mz = 0, n = 0; for (let i = 0; i < g.n; i++) if (B[g.bi[i * 4]].part === 'body') { my += g.pos[i * 3 + 1]; mz += g.pos[i * 3 + 2]; n++; } my /= n || 1; mz /= n || 1;
  const front = poser.legs?.some(l => l.front), up = front && poser.sho - poser.hip > asset.height * 0.2, y = up ? poser.sho - tall * 0.12 : front ? poser.belly + tall * 0.42 : my + tall * 0.04, z = up ? mz + (poser.zF - mz) * 0.5 : front ? poser.zF - (poser.zF - poser.zH) * 0.07 : mz + tall * 0.10;
  if (sp.skin !== 'shell' && sp.skin !== 'hide' && sp.id !== 'snake') A.heart = spot(y, z, tall * (up ? 0.20 : 0.27) * (sp.heart || HEART[sp.size]));
  for (const e of asset.eyes || []) A.eyes.push({ b: e.b, x: e.p[0], y: e.p[1], z: e.p[2], nx: e.n[0], ny: e.n[1], nz: e.n[2], r: Math.max(e.r * 1.35, 0.02) * (sp.eye || 1) }); if (sp.skin === 'hide') A.rump = spot(poser.belly + tall * 0.66, poser.rear, tall * 0.17); if ((sp.skull || sp.mane) && A.eyes[0]) A.brain = { b: A.eyes[0].b, x: 0, y: A.eyes[0].y + tall * 0.06, z: A.eyes[0].z - tall * (sp.mane ? 0 : 0.12), r: tall * (sp.mane || 0.2) }; return A;
}
/** How far the line from p along d (unit) passes from a spot that moves with a bone. */
function past(M, s, px, py, pz, dx, dy, dz, depth) { const o = s.b * 16, x = M[o] * s.x + M[o + 4] * s.y + M[o + 8] * s.z + M[o + 12] - px, y = M[o + 1] * s.x + M[o + 5] * s.y + M[o + 9] * s.z + M[o + 13] - py, z = M[o + 2] * s.x + M[o + 6] * s.y + M[o + 10] * s.z + M[o + 14] - pz, k = clamp(x * dx + y * dy + z * dz, 0, depth); return Math.hypot(x - dx * k, y - dy * k, z - dz * k); }
/** The zone of a hit on a posed model. p, d, n: point, direction of flight and normal in the space of the model; bone, part: what the skin there belongs to. */
export function zoneAt(A, M, sp, bone, part, px, py, pz, dx, dy, dz, nx, ny, nz, scale) {
  if (part === 'leg' && sp.size === 'tiny') part = 'body'; // nobody that small walks that off
  if (part === 'head') for (const e of A.eyes) if (past(M, e, px, py, pz, dx, dy, dz, e.r * 1.5) < e.r) return 'eye';
  if (sp.skin === 'hide') return (part === 'body' && ny < -0.5) || (A.rump && nz < -0.3 && past(M, A.rump, px, py, pz, dx, dy, dz, A.rump.r) < A.rump.r) || A.ears.has(bone) ? 'soft' : 'hide';
  if (A.ears.has(bone)) return 'ear'; if (A.trunk.has(bone)) return 'trunk'; if (A.brain && part === 'head') return past(M, A.brain, px, py, pz, dx, dy, dz, DEPTH / scale) < A.brain.r ? 'head' : sp.mane ? 'neck' : 'skull'; if (sp.skin === 'shell') return part === 'body' ? 'shell' : part === 'leg' || part === 'neck' ? 'soft' : part;
  if (A.heart && (part === 'body' || part === 'leg' || part === 'neck') && past(M, A.heart, px, py, pz, dx, dy, dz, DEPTH / scale) < A.heart.r) return 'heart'; return part;
}

/** The same for the simple body: spots in metres around the middle of the animal, x to its right, y above the ground, z forwards. */
export function simpleSpots(sp, heart = 0) {
  const L = sp.len, H = sp.h, W = sp.w, tall = H > L * 1.3, up = tall && !['giraffe'].includes(sp.id); return { heart: sp.skin || sp.id === 'snake' ? null : { x: 0, y: (up ? 0.6 : tall ? 0.52 : 0.55) * H, z: (up ? 0.05 : 0.2) * L, r: heart || Math.min(W * 0.32, H * (tall ? 0.1 : 0.15)) * (sp.heart || HEART[sp.size]) }, eyes: [1, -1].map(s => ({ x: s * W * 0.17, y: (tall ? 0.95 : 0.88) * H, z: L * 0.42, r: Math.max(0.02, H * 0.018) * (sp.eye || 1) })), brain: { x: 0, y: H * 0.82, z: L * 0.42, r: H * 0.075 }, ears: [1, -1].map(s => ({ x: s * W * 0.16, y: H * 0.97, z: L * 0.35, r: H * 0.05 })), rump: sp.skin === 'hide' ? { x: 0, y: H * 0.6, z: -L * 0.42, r: H * 0.12 } : null };
}
/** Zone of a hit on the simple body. S: simpleSpots(), s: state of the animal, low: how much it ducks (1 = not at all), a: where the bullet came in, d: its direction (unit). */
export function simpleZone(S, sp, s, low, part, ax, ay, az, dx, dy, dz) {
  if (part === 'leg' && sp.size === 'tiny') part = 'body';
  const H = sp.h, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), off = (q, depth) => { const x = s.x + fz * q.x + fx * q.z - ax, y = s.y - s.sink + q.y * low - ay, z = s.z - fx * q.x + fz * q.z - az, k = clamp(x * dx + y * dy + z * dz, 0, depth); return Math.hypot(x - dx * k, y - dy * k, z - dz * k); };
  const along = dx * fx + dz * fz; if (part === 'head' || part === 'neck' || (sp.skin === 'hide' && along < 0.45)) for (const e of S.eyes) if (off(e, sp.skin === 'hide' ? 1.4 : e.r * 4 + sp.w * 0.2) < e.r) return 'eye'; if (sp.skin === 'hide') return (along > 0.45 && off(S.rump, 0.9) < S.rump.r) || ay - s.y + s.sink < H * 0.36 * low || S.ears.some(e => off(e, 0.4) < e.r) ? 'soft' : 'hide'; if (sp.skin === 'shell') return part === 'body' ? 'shell' : part === 'leg' || part === 'neck' ? 'soft' : part;
  if (sp.skull && part === 'head') return off(S.brain, DEPTH) < S.brain.r ? 'head' : 'skull'; return S.heart && part !== 'head' && off(S.heart, DEPTH) < S.heart.r ? 'heart' : part;
}
