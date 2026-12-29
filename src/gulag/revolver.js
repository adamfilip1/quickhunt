// A six-shot revolver built from lathed and extruded parts. Barrel along +Z, sights up (+Y), origin where the web of the hand meets the grip.
import * as THREE from 'three';
import { join } from './arena.js';
import { SKIN_GLSL, skinTime } from '../shop/skins.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
/** Side profile (z forward, y up) extruded to a width with rounded edges. */
function slab(points, width, bevel = 0.0015) { const s = new THREE.Shape(points.map(p => V2(...p))), g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -width / 2 + bevel); g.rotateY(-Math.PI / 2); return g; }
const rod = (r, L, x, y, z, n = 18) => new THREE.CylinderGeometry(r, r, L, n).rotateX(Math.PI / 2).translate(x, y, z);
let parts = null;
function build() {
  if (parts) return parts; const steel = [], wood = [], cyl = [], ham = [];
  steel.push(slab([[-0.028, 0.012], [-0.020, 0.038], [0.0, 0.052], [0.078, 0.052], [0.080, 0.030], [0.078, -0.004], [0.040, -0.012], [0.004, -0.014], [-0.018, -0.012]].map(([z, y]) => [z, y]), 0.019)); // frame; the cylinder hides its window
  steel.push(new THREE.LatheGeometry([[0.0048, 0], [0.0082, 0], [0.0092, 0.002], [0.0098, 0.10], [0.0098, 0.128]].map(p => V2(...p)), 22).rotateX(-Math.PI / 2).translate(0, 0.0385, 0.206)); // barrel, muzzle at z 0.206
  steel.push(slab([[0.078, 0.052], [0.198, 0.052], [0.198, 0.047], [0.078, 0.047]], 0.0075), slab([[0.080, 0.033], [0.186, 0.033], [0.180, 0.019], [0.080, 0.017]], 0.0125, 0.004), rod(0.0034, 0.09, 0, 0.0185, 0.13)); // rib, underlug, ejector rod
  steel.push(slab([[0.176, 0.051], [0.197, 0.051], [0.194, 0.062], [0.187, 0.061]], 0.0032, 0.0006), slab([[-0.004, 0.051], [0.012, 0.051], [0.012, 0.056], [-0.004, 0.0585]], 0.014, 0.0008)); // sights
  { const g = new THREE.TorusGeometry(0.0205, 0.0026, 8, 22, Math.PI * 1.08); g.scale(1.18, 1, 1.5).rotateZ(Math.PI * 0.98).rotateY(-Math.PI / 2).translate(0, -0.013, 0.033); steel.push(g); } // trigger guard
  steel.push(slab([[0.030, -0.010], [0.035, -0.010], [0.036, -0.022], [0.030, -0.029], [0.0275, -0.028], [0.031, -0.021]], 0.006, 0.001)); // trigger
  ham.push(slab([[-0.004, -0.008], [0.004, -0.006], [0.004, 0.018], [-0.006, 0.022], [-0.015, 0.026], [-0.016, 0.022], [-0.006, 0.014]], 0.0065, 0.001)); // hammer, pivots at its foot
  { const s = new THREE.Shape(); s.absarc(0, 0, 0.0205, 0, 6.2832); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832, h = new THREE.Path(); h.absarc(Math.cos(a) * 0.0132, Math.sin(a) * 0.0132, 0.0051, 0, 6.2832, true); s.holes.push(h); } const g = new THREE.ExtrudeGeometry(s, { depth: 0.038, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0012, bevelSegments: 2, curveSegments: 30 }); g.translate(0, 0, -0.019); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, y); if (r > 0.0195 && z > -0.006) { const a = Math.atan2(y, x), k = Math.abs(((a / 6.2832 * 6 + 0.5) % 1 + 1) % 1 - 0.5); if (k > 0.36) { const f = 1 - (k - 0.36) / 0.14 * 0.17; p.setXY(i, x * f, y * f); } } } g.computeVertexNormals(); cyl.push(g); }
  const grip = [[-0.026, 0.013], [-0.006, -0.012], [0.004, -0.014], [0.001, -0.030], [-0.004, -0.050], [-0.013, -0.075], [-0.020, -0.092], [-0.044, -0.090], [-0.051, -0.083], [-0.046, -0.060], [-0.038, -0.035], [-0.034, -0.010], [-0.033, 0.006]]; wood.push(slab(grip, 0.029, 0.0085));
  const rounds = []; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; rounds.push(rod(0.0058, 0.0022, Math.cos(a) * 0.0132, Math.sin(a) * 0.0132, -0.0208, 12)); }
  parts = { steel: join(steel), wood: join(wood), cyl: join(cyl), ham: join(ham), rounds: join(rounds), shell: join([new THREE.CylinderGeometry(0.0048, 0.0048, 0.03, 10), new THREE.CylinderGeometry(0.0058, 0.0058, 0.0016, 10).translate(0, -0.0155, 0)]) };
  return parts;
}
const mats = new Map();
/** skin: a number from shop/skins.js. The patterns are made for a rifle, so they are a little smaller here. */
function materials(skin = 0) {
  if (mats.has(skin)) return mats.get(skin); const grainy = (m, code) => { m.onBeforeCompile = s => { s.uniforms.uSkin = { value: skin }; s.uniforms.uSkinT = skinTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vOn = normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + SKIN_GLSL + 'varying vec3 vO, vOn; float hh(vec3 p) { return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); } float vn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hh(i), hh(i + vec3(1, 0, 0)), f.x), mix(hh(i + vec3(0, 1, 0)), hh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hh(i + vec3(0, 0, 1)), hh(i + vec3(1, 0, 1)), f.x), mix(hh(i + vec3(0, 1, 1)), hh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + code).replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (uSkin > 0) { float mm = 0.; sk_nv = normalize(vNormal); diffuseColor.rgb = skinAt(vO * 1.8, normalize(vOn), diffuseColor.rgb, roughnessFactor, mm); metalnessFactor = mm; }').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += sk_glow;'); }; return m; };
  const steel = grainy(new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.95, roughness: 0.3 }), 'float wn = vn3(vO * 260.) * .5 + vn3(vO * 900.) * .5; roughnessFactor = clamp(roughnessFactor + (wn - .5) * .28, .12, 1.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .40, .37), smoothstep(.70, .92, vn3(vO * 120.)) * .5);');
  const wood = grainy(new THREE.MeshStandardMaterial({ color: 0x5b2f17, roughness: 0.42 }), 'float g = vn3(vec3(vO.x * 120., vO.y * 60., vO.z * 420.)); diffuseColor.rgb *= .55 + .75 * g; float ck = max(step(.5, fract((vO.y + vO.z) * 420.)), step(.5, fract((vO.y - vO.z) * 420.))); if (vO.y < -.026 && vO.y > -.072 && abs(vO.x) > .0125) { diffuseColor.rgb *= .62 + .4 * ck; roughnessFactor = .7; }');
  const out = { steel, wood, brass: new THREE.MeshStandardMaterial({ color: 0xb98a3c, metalness: 0.9, roughness: 0.32 }) }; mats.set(skin, out); return out;
}
/** -> { root, cyl (pivot of the cylinder), swing(0..1) opens it, turn(k) sixths of a turn, hammer(0..1), muzzle:Vector3, rounds, shell geometry + material } */
export function createRevolver(skin = 0) {
  const P = build(), M = materials(skin | 0), root = new THREE.Group(), mk = (g, m) => { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; return x; }; root.add(mk(P.steel, M.steel), mk(P.wood, M.wood)); const crane = new THREE.Group(); crane.position.set(0, 0.006, 0.05); root.add(crane); const cyl = new THREE.Group(); cyl.position.set(0, 0.0165, 0); crane.add(cyl); cyl.add(mk(P.cyl, M.steel)); const rounds = mk(P.rounds, M.brass); cyl.add(rounds); const ham = mk(P.ham, M.steel); ham.position.set(0, 0.032, -0.022); root.add(ham);
  return { root, cyl, rounds, muzzle: new THREE.Vector3(0, 0.0385, 0.215), swing(k) { crane.rotation.z = k * 1.45; crane.position.x = k * 0.006; }, turn(k) { cyl.rotation.z = k * Math.PI / 3; }, hammer(k) { ham.rotation.x = -k * 0.85; }, shell: { geo: P.shell, mat: M.brass }, dispose() { root.removeFromParent(); } };
}
