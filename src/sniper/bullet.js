// The bullet of the bullet cam: copper jacket engraved by the rifling, cannelure, boat tail, soft lead tip; plus the vapour it drags along and the fur it raises.
import * as THREE from 'three';
import { Mesher, smooth } from './geom.js';
import { KIND } from './rifle.js';
import { GLSL_NOISE } from './materials.js';
import { SKIN_GLSL, skinTime } from '../shop/skins.js';

export const BULLET = { len: 0.032, r: 0.0037, tip: 0.0165 };
/** Tip towards +Z, centre near the origin, real size in metres. */
export function buildBullet(material, golden = false) {
  const M = new Mesher(0.001), cu = golden ? 0xe8b43c : 0xb4683c, seg = 132; M.brush(cu, golden ? 0.16 : 0.22, 1, KIND.BRASS);
  const groove = (a, z, r) => { if (z < -11.2 || z > 0.6) return r; const k = (((a / 6.2831853 * 6 + z * 0.032) % 1) + 1) % 1, g = smooth(0.0, 0.05, k) * (1 - smooth(0.36, 0.41, k)); return r - 0.17 * g * smooth(-11.2, -10.6, z) * (1 - smooth(-0.4, 0.6, z)); };
  const prof = [[-15.3, 0.02], [-15.5, 0.6], [-15.5, 2.5], [-15.25, 2.78, 1], [-14.8, 2.9]]; for (let i = 1; i <= 4; i++) prof.push([-14.8 + 3.4 * i / 4, 2.9 + 0.74 * i / 4]); for (let z = -11; z < -3.2; z += 0.6) prof.push([z, 3.7]); prof.push([-3.1, 3.7, 0.6], [-2.95, 3.45], [-1.75, 3.45], [-1.6, 3.7, 0.6]); for (let z = -1.2; z <= 0.7; z += 0.45) prof.push([z, 3.7]); for (let i = 1; i <= 16; i++) { const t = i / 16; prof.push([0.7 + 11.6 * t, 3.7 * Math.sqrt(1 - (t * 0.90) ** 2.15)]); }
  M.lathe(prof, { seg, mod: (a, z, r) => z > -3 && z < -1.7 ? r - 0.16 * (0.5 + 0.5 * Math.cos(a * 44)) : groove(a, z, r) }); const end = prof[prof.length - 1];
  M.brush(golden ? 0xf4d27a : 0x77777c, 0.42, 1, 0); M.lathe([[end[0], end[1]], [end[0] + 0.25, end[1] * 0.97], [end[0] + 1.6, end[1] * 0.72], [end[0] + 2.9, end[1] * 0.42], [end[0] + 3.6, end[1] * 0.18], [end[0] + 3.75, 0.02]], { seg: 48 });
  const m = new THREE.Mesh(M.build(30), material); m.frustumCulled = false; return m;
}

/** Condensation dragged behind the bullet: a soft, twisting tube along -Z, 1 unit long. uniforms: uS metres flown, uA opacity. */
export function buildTrail() {
  const n = 40, seg = 20, pos = [], uv = [], idx = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= seg; j++) { const a = j / seg * 6.2831853, t = i / n; pos.push(Math.cos(a), Math.sin(a), -t); uv.push(j / seg, t); } for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j; idx.push(a, a + 1, a + seg + 2, a, a + seg + 2, a + seg + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ name: 'bullet-trail', transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uS: { value: 0 }, uA: { value: 1 }, uR: { value: 0.008 }, uL: { value: 0.7 } },
    vertexShader: 'uniform float uR, uL, uS; varying vec2 q; varying vec3 vN, vP; void main(){ q = uv; float t = uv.y, r = uR * (.35 + 2.4 * t + .5 * sin(t * 26. - uS * 9.) * t); vec3 p = vec3(position.xy * r, position.z * uL); p.xy += uR * .9 * t * vec2(sin(t * 17. - uS * 6.), cos(t * 15. - uS * 6.)); vec4 v = modelViewMatrix * vec4(p, 1.); vP = v.xyz; vN = normalMatrix * vec3(position.xy, .15); gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec2 q; varying vec3 vN, vP; uniform float uS, uA, uL; ${GLSL_NOISE} void main(){ float f = abs(dot(normalize(vN), normalize(vP))); float n = sn_f(vec2(q.x * 6. + q.y * 5., q.y * uL * 26. - uS * 3.)); float a = pow(f, 1.8) * smoothstep(.0, .05, q.y) * pow(1. - q.y, 1.6) * smoothstep(.25, .85, n) * uA * .42; gl_FragColor = vec4(vec3(.92, .95, 1.) * (.55 + .6 * n), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` });
  const e = new THREE.Mesh(g, m); e.frustumCulled = false; e.renderOrder = 18; return e;
}

/** A handful of loose hairs that burst out of the coat where the bullet lands and float away. Never blood. */
export class Tufts {
  constructor(n = 90) { this.n = n; const g = new THREE.PlaneGeometry(1, 1, 1, 4); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.5; p.setXYZ(i, p.getX(i) * (1 - y * 0.85), y, 0.35 * y * y); } g.computeVertexNormals(); this.mat = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }); this.mesh = new THREE.InstancedMesh(g, this.mat, n); this.mesh.frustumCulled = false; this.mesh.visible = false; this.p = Array.from({ length: n }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), a: new THREE.Vector3(), w: 0, r: 0, l: 0 })); this.o = new THREE.Object3D(); this.t = 9; }
  burst(at, nrm, color, size) { this.t = 0; this.size = size; this.mesh.visible = true; const c = new THREE.Color(); for (let i = 0; i < this.n; i++) { const q = this.p[i], r = () => Math.random() - 0.5; q.p.set(at.x + r() * size * 0.12, at.y + r() * size * 0.12, at.z + r() * size * 0.12); q.v.set(nrm.x + r() * 1.7, nrm.y + r() * 1.7 + 0.35, nrm.z + r() * 1.7).multiplyScalar(size * (0.8 + 3.0 * Math.random() ** 2)); q.a.set(r(), r(), r()).normalize(); q.w = r() * 14; q.r = Math.random() * 6; q.l = size * (0.030 + 0.065 * Math.random()); this.mesh.setColorAt(i, c.setRGB(color[0], color[1], color[2]).multiplyScalar(0.9 + 1.0 * Math.random())); } this.mesh.instanceColor.needsUpdate = true; this.update(0); }
  update(dt) { if (this.t > 6) { this.mesh.visible = false; return; } this.t += dt; const f = Math.exp(-dt * 3.4), o = this.o; this.p.forEach((q, i) => { q.v.multiplyScalar(f); q.v.y -= dt * 0.35 * this.size; q.p.addScaledVector(q.v, dt); q.r += q.w * dt * 0.4; o.position.copy(q.p); o.quaternion.setFromAxisAngle(q.a, q.r); o.scale.set(q.l * 0.040, q.l, q.l); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix); }); this.mesh.instanceMatrix.needsUpdate = true; }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.dispose(); }
}

/** The same tail behind a bullet out of The Universe: a tear in the air, and one sees through it. It goes into the depth, so that the depth of field leaves the stars in it sharp. */
export function cosmicTrail(trail) {
  return new THREE.ShaderMaterial({ name: 'bullet-trail, universe', transparent: true, depthWrite: true, uniforms: { ...trail.material.uniforms, uSkin: { value: 14 }, uGlow: { value: 1 }, uSkinT: skinTime },
    vertexShader: 'uniform float uR, uL, uS; varying vec2 q; varying vec3 vN, vViewPosition; void main(){ q = uv; float t = uv.y, r = uR * (.8 + 2.6 * sqrt(t) + .7 * sin(t * 19. - uS * 7.) * t) * (1. - .55 * t * t); vec3 p = vec3(position.xy * r, position.z * uL * 1.7); p.xy += uR * 1.3 * t * vec2(sin(t * 13. - uS * 5.), cos(t * 11. - uS * 5.)); vec4 v = modelViewMatrix * vec4(p, 1.); vViewPosition = -v.xyz; vN = normalMatrix * vec3(position.xy, .2); gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec2 q; varying vec3 vN, vViewPosition; uniform float uS, uA; ${SKIN_GLSL} void main(){ vec3 v = normalize(vViewPosition); float f = abs(dot(normalize(vN), v)), n = sk_n(vec3(q.x * 6.283, q.y * 9. - uS * 2.2, 3.)); float a = smoothstep(.05, .5, f - .35 * n * q.y) * smoothstep(1., .35, q.y + .3 * n) * smoothstep(.0, .04, q.y) * uA; if (a < .1) discard; vec3 c = sk_space(normalize((vec4(-v, 0.) * viewMatrix).xyz), uSkinT) * 1.5; c += mix(vec3(.10, .55, 1.), vec3(.85, .25, 1.), .5 + .5 * sin(q.y * 9. - uS)) * pow(1. - f, 2.) * 1.6; gl_FragColor = vec4(c, min(1., a * 1.4));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` });
}
