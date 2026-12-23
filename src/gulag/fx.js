// Small effects shared by the cut-scene and the duel: soft particles, tracers, bullet marks. One draw call each.
import * as THREE from 'three';

const VS = 'attribute vec4 aCol; attribute float aSize, aSoft; varying vec4 vCol; varying float vSoft; uniform float uH; void main() { vCol = aCol; vSoft = aSoft; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = clamp(aSize * uH * projectionMatrix[1][1] / max(.05, -p.z), 0., 400.); }';
const FS = 'varying vec4 vCol; varying float vSoft; void main() { vec2 q = gl_PointCoord * 2. - 1.; float d = dot(q, q); if (d > 1.) discard; float a = mix(1. - smoothstep(.72, 1., d), (1. - d) * (1. - d), vSoft); gl_FragColor = vec4(vCol.rgb, vCol.a * a); }';

/** Particle pool. emit({ p, v, n, spread, size, grow, life, color, alpha, soft, g (gravity), drag, floor, bounce, glow }) */
export class Particles {
  constructor(max = 700) {
    this.max = max; this.i = 0; this.d = Array.from({ length: max }, () => ({ life: 0 })); this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max); this.soft = new Float32Array(max); const g = new THREE.BufferGeometry(); const A = (n, a, k) => { const b = new THREE.BufferAttribute(a, k); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); }; A('position', this.pos, 3); A('aCol', this.col, 4); A('aSize', this.size, 1); A('aSoft', this.soft, 1);
    this.u = { uH: { value: 540 } }; this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.u, transparent: true, depthWrite: false })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.r = Math.random;
  }
  emit({ p, v = [0, 0, 0], n = 1, spread = 0.3, size = 0.05, grow = 0, life = 0.6, color = [1, 1, 1], alpha = 1, soft = 1, g = 0, drag = 0, floor = -1e9, bounce = 0, jitter = 0, delay = 0 }) {
    const r = () => this.r() * 2 - 1; for (let k = 0; k < n; k++) { const q = this.d[this.i]; this.i = (this.i + 1) % this.max; const m = 0.6 + this.r() * 0.8; Object.assign(q, { x: p[0] + r() * jitter, y: p[1] + r() * jitter, z: p[2] + r() * jitter, vx: v[0] * m + r() * spread, vy: v[1] * m + r() * spread, vz: v[2] * m + r() * spread, size: size * (0.7 + this.r() * 0.6), grow, life: life * (0.7 + this.r() * 0.6), age: -delay * this.r(), color, alpha, soft, g, drag, floor, bounce }); q.max = q.life; }
  }
  clear() { for (const q of this.d) q.life = 0; }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const q = this.d[i]; if (q.life <= 0) { this.col[i * 4 + 3] = 0; this.size[i] = 0; continue; } q.age += dt; if (q.age < 0) { this.col[i * 4 + 3] = 0; continue; } q.life -= dt; const k = Math.exp(-q.drag * dt); q.vx *= k; q.vz *= k; q.vy = q.vy * k - q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < q.floor) { q.y = q.floor; q.vy = Math.abs(q.vy) * q.bounce; q.vx *= 0.6; q.vz *= 0.6; } const u = Math.max(0, q.life / q.max);
      this.pos[i * 3] = q.x; this.pos[i * 3 + 1] = q.y; this.pos[i * 3 + 2] = q.z; this.size[i] = q.size + q.grow * (1 - u); this.soft[i] = q.soft; this.col[i * 4] = q.color[0]; this.col[i * 4 + 1] = q.color[1]; this.col[i * 4 + 2] = q.color[2]; this.col[i * 4 + 3] = q.alpha * (q.soft ? Math.min(1, u * 1.6) * Math.min(1, (1 - u) * 12 + 0.15) : u > 0.25 ? 1 : u * 4);
    }
    const a = this.mesh.geometry.attributes; a.position.needsUpdate = a.aCol.needsUpdate = a.aSize.needsUpdate = a.aSoft.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/** Bullet tracers and holes. */
export class Marks {
  constructor(n = 48) {
    this.group = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); this.holes = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 9), m, n); this.holes.count = 0; this.k = 0; this.n = n; this.holes.frustumCulled = false; this.holes.receiveShadow = true; this.group.add(this.holes); this.o = new THREE.Object3D();
    this.lines = Array.from({ length: 4 }, () => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 5, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6, 2.6), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); l.visible = false; l.life = 0; this.group.add(l); return l; });
  }
  hole(p, n, r = 0.016) { const o = this.o; o.position.set(p[0] + n[0] * 0.004, p[1] + n[1] * 0.004, p[2] + n[2] * 0.004); o.lookAt(p[0] + n[0], p[1] + n[1], p[2] + n[2]); o.rotateZ(this.k); o.scale.setScalar(r); o.updateMatrix(); this.holes.setMatrixAt(this.k % this.n, o.matrix); this.k++; this.holes.count = Math.min(this.n, this.k); this.holes.instanceMatrix.needsUpdate = true; }
  tracer(a, b) { const l = this.lines.find(x => x.life <= 0) || this.lines[0], d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); l.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); l.lookAt(b[0], b[1], b[2]); l.scale.set(1, 1, d); l.life = 0.07; l.visible = true; }
  update(dt) { for (const l of this.lines) if (l.life > 0) { l.life -= dt; l.material.opacity = Math.max(0, l.life / 0.07) * 0.8; l.visible = l.life > 0; } }
  clear() { this.k = 0; this.holes.count = 0; for (const l of this.lines) { l.life = 0; l.visible = false; } }
  dispose() { this.holes.geometry.dispose(); this.holes.material.dispose(); this.holes.dispose(); for (const l of this.lines) { l.geometry.dispose(); l.material.dispose(); } }
}
