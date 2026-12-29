// Soft smoke, vapour, dust and fur-dust billboards: one instanced draw call per Puffs object. Also the additive flash quad.
import * as THREE from 'three';

const VERT = /* glsl */`
attribute vec4 iPos, iShape, iCol; varying vec2 vQ; varying vec4 vC; varying float vF, vD; uniform float uStretch;
void main(){ vec4 c = viewMatrix * vec4(iPos.xyz, 1.); float a = iShape.y, s = iPos.w; vec2 q = position.xy; vec2 r = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a)) * s; vQ = q * .5 + .5; vC = iCol; vF = iShape.z; vD = -c.z; c.xy += r; gl_Position = projectionMatrix * c; }`;
const FRAG = /* glsl */`
varying vec2 vQ; varying vec4 vC; varying float vF, vD; uniform sampler2D tPuff; uniform vec3 uTop, uLow; uniform float uAdd, uNear;
void main(){ vec2 cell = vec2(mod(vF, 2.), floor(vF * .5)); vec3 t = texture2D(tPuff, (cell + clamp(vQ, .01, .99)) * .5).rgb; float a = t.r * vC.a * smoothstep(uNear * .4, uNear * 1.6, vD); if (a < .003) discard; vec3 c = vC.rgb * mix(uLow, uTop, clamp(t.g, 0., 1.)); gl_FragColor = vec4(c, a * (1. - uAdd));
  if (uAdd > .5) gl_FragColor = vec4(vC.rgb * a, 0.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
/** Pool of n billboards. spawn() adds one; update(dt) moves them all. */
export class Puffs {
  constructor(n, tex, { additive = false, near = 0.05, top = [1.05, 1.02, 0.96], low = [0.34, 0.37, 0.42] } = {}) {
    this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ life: 0, age: 1 })); const q = new THREE.PlaneGeometry(2, 2), g = this.geo = new THREE.InstancedBufferGeometry(); g.index = q.index; g.attributes.position = q.attributes.position; const mk = () => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('iPos', this.a = mk()); g.setAttribute('iShape', this.b = mk()); g.setAttribute('iCol', this.c = mk()); g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({ name: 'puffs', vertexShader: VERT, fragmentShader: FRAG, uniforms: { tPuff: { value: tex.puff }, uTop: { value: new THREE.Vector3(...top) }, uLow: { value: new THREE.Vector3(...low) }, uAdd: { value: additive ? 1 : 0 }, uNear: { value: near } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: additive ? THREE.OneFactor : THREE.SrcAlphaFactor, blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.live = 0;
  }
  spawn(o) { const p = this.p[this.i]; this.i = (this.i + 1) % this.n; Object.assign(p, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.1, grow: 0, life: 1, age: 0, alpha: 1, r: 1, g: 1, b: 1, rot: Math.random() * 6.28, spin: 0, drag: 0, lift: 0, frame: (Math.random() * 4) | 0, fadeIn: 0.08 }, o); p.age = 0; return p; }
  update(dt) { let k = 0; const A = this.a.array, B = this.b.array, C = this.c.array; for (const p of this.p) { if (p.age >= p.life) continue; p.age += dt; if (p.age >= p.life) continue; const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy = p.vy * f + p.lift * dt; p.vz *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt; const u = p.age / p.life, s = p.size + p.grow * (1 - Math.exp(-3 * u)) , o = p.alpha * Math.min(1, u / Math.max(1e-4, p.fadeIn)) * (1 - u) ** 1.4, i = k * 4; A[i] = p.x; A[i + 1] = p.y; A[i + 2] = p.z; A[i + 3] = s; B[i] = u; B[i + 1] = p.rot; B[i + 2] = p.frame; C[i] = p.r; C[i + 1] = p.g; C[i + 2] = p.b; C[i + 3] = o; k++; } this.live = k; this.geo.instanceCount = k; this.mesh.visible = k > 0; if (k) { this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true; } }
  clear() { for (const p of this.p) p.age = p.life = 0; this.geo.instanceCount = 0; this.mesh.visible = false; }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

/** Burning powder gas: an additive star that always faces the camera, with a hot core. */
export function flashQuad() {
  const m = new THREE.ShaderMaterial({ name: 'flash', transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uP: { value: 0 }, uSeed: { value: 0 }, uSize: { value: 0.3 } },
    vertexShader: 'varying vec2 q; uniform float uSize; void main(){ q = position.xy; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); c.xy += position.xy * uSize; gl_Position = projectionMatrix * c; }',
    fragmentShader: `varying vec2 q; uniform float uP, uSeed; float h(float n){ return fract(sin(n * 91.7 + uSeed * 13.1) * 43758.5); } float nn(float x){ float i = floor(x), f = fract(x); return mix(h(i), h(i + 1.), f * f * (3. - 2. * f)); }
      void main(){ float r = length(q), a = atan(q.y, q.x) / 6.2831853 + .5; float s = .30 + .70 * pow(nn(a * 14.), 2.) * (.6 + .4 * nn(a * 40. + 3.)); s = mix(s, s * (nn(mod(a * 14. + 14., 14.)) + .2), 0.); float e = smoothstep(s, s * .12, r); float core = exp(-r * r * 26.); vec3 c = vec3(1., .42, .10) * e * e * 5. + vec3(1., .72, .36) * e * e * e * 9. + vec3(1., .93, .78) * core * 22. + vec3(1., .5, .2) * exp(-r * 4.) * 1.0 * smoothstep(1., .5, r); gl_FragColor = vec4(c * uP, 0.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
  const e = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); e.frustumCulled = false; e.renderOrder = 21; e.visible = false; return e;
}
