// Stars that a bullet from The Universe leaves behind, and the small supernova at the end. They hang where they were left, drift apart and go out one by one.
import * as THREE from 'three';

export class Stars {
  constructor(n = 320) {
    this.n = n; this.i = 0; this.t = 0; const g = this.g = new THREE.BufferGeometry(), a = (k, s) => { const q = new THREE.BufferAttribute(new Float32Array(n * s), s); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, q); return q; }; this.p = a('position', 3); this.v = a('aV', 3); this.s = a('aS', 4); for (let i = 0; i < n; i++) this.s.setXYZW(i, -99, 1, 0, 0);
    // twice: a soft glow, and a sharp middle that also goes into the depth, or the depth of field would take it for a part of the forest behind it and blur it
    const uniforms = { uT: { value: 0 }, uH: { value: 1080 } }, make = (name, frag, sharp) => new THREE.Points(g, new THREE.ShaderMaterial({ name, transparent: true, depthWrite: sharp, blending: THREE.AdditiveBlending, uniforms,
      vertexShader: 'attribute vec3 aV; attribute vec4 aS; uniform float uT, uH; varying vec4 vC; void main(){ float a = uT - aS.x, k = a / aS.y; if (k < 0. || k > 1.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; } vec3 p = position + aV * (1. - exp(-a * 1.6)) / 1.6; vec4 m = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m; float w = .7 + .3 * sin(a * 19. + aS.w * 40.); gl_PointSize = min(220., aS.z * 9. * uH * projectionMatrix[1][1] * .5 / max(.02, -m.z)); float h = aS.w * 4.; vec3 c = h < 1. ? mix(vec3(.25, .85, 1.), vec3(.6, .4, 1.), h) : h < 2. ? mix(vec3(.6, .4, 1.), vec3(1., .35, .7), h - 1.) : h < 3. ? mix(vec3(1., .35, .7), vec3(1., .82, .4), h - 2.) : vec3(1.); vC = vec4(c, w * smoothstep(0., .06, k) * (1. - k) * (1. - k)); }',
      fragmentShader: `varying vec4 vC; void main(){ vec2 q = (gl_PointCoord - .5) * 2.; float d = dot(q, q), c = ${frag}; gl_FragColor = vec4(mix(vC.rgb, vec3(1.), exp(-d * 150.)) * c * vC.a, 1.); }` }));
    this.mesh = make('stars', 'exp(-d * 8.) * .6 * smoothstep(1., .5, d)', false); this.core = make('stars, the middle', '(exp(-d * 90.) * 6. + (exp(-abs(q.x) * 34.) * exp(-abs(q.y) * 5.) + exp(-abs(q.y) * 34.) * exp(-abs(q.x) * 5.)) * 1.5) * smoothstep(1., .5, d); if (c * vC.a < .06) discard', true); this.core.frustumCulled = false; this.core.renderOrder = 20; this.core.userData.noShadow = true; this.mesh.add(this.core);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 19; this.mesh.visible = false; this.mesh.userData.noShadow = true;
  }
  /** One star at x, y, z (in the frame of the mesh). size: metres across its bright middle; spread: metres per second in any direction, on top of vx, vy, vz. */
  emit(x, y, z, size, spread, life = 1.4, vx = 0, vy = 0, vz = 0) { const i = this.i = (this.i + 1) % this.n, r = () => Math.random() * 2 - 1; this.p.setXYZ(i, x, y, z); this.v.setXYZ(i, vx + r() * spread, vy + r() * spread, vz + r() * spread); this.s.setXYZW(i, this.t, life * (0.5 + Math.random()), size * (0.5 + Math.random()), Math.random()); this.p.needsUpdate = this.v.needsUpdate = this.s.needsUpdate = true; this.till = this.t + life * 1.6; this.mesh.visible = true; }
  update(dt, h) { this.t += dt; const u = this.mesh.material.uniforms; u.uT.value = this.t; if (h) u.uH.value = h; if (this.mesh.visible && this.t > this.till) this.mesh.visible = false; }
  clear() { for (let i = 0; i < this.n; i++) this.s.setX(i, -99); this.s.needsUpdate = true; this.mesh.visible = false; }
  dispose() { this.g.dispose(); this.mesh.material.dispose(); this.core.material.dispose(); this.mesh.removeFromParent(); }
}
