// What leaves the rifle in first person: muzzle flash, powder smoke and the empty case that lands on the boards.
import * as THREE from 'three';
import { Puffs, flashQuad } from './puffs.js';

/** Internal to view.js. */
export function createMuzzleFx({ tex, scene, spentGeo, surface }) {
  const smoke = new Puffs(18, tex, { near: 0.25 }), flash = flashQuad(), thing = m => { m.visible = false; m.frustumCulled = false; scene.add(m); return { m, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 9, hits: 0, floor: 0, ring: null }; }, cases = Array.from({ length: 5 }, () => thing(new THREE.Mesh(spentGeo, surface))), eggs = [], q = new THREE.Quaternion(), ax = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(); let n = 0, tf = 9, seen = true;
  scene.add(smoke.mesh, flash);
  return {
    shoot(at, dir, scoped) {
      tf = 0; flash.position.set(at.x + dir.x * 0.05, at.y + dir.y * 0.05, at.z + dir.z * 0.05); flash.material.uniforms.uSeed.value = Math.random() * 9; flash.material.uniforms.uSize.value = 0.17 + Math.random() * 0.05;
      for (let i = 0; i < 9; i++) { const s = 0.5 + i * 0.32, r = () => (Math.random() - 0.5); smoke.spawn({ x: at.x + dir.x * 0.05 * i, y: at.y + dir.y * 0.05 * i, z: at.z + dir.z * 0.05 * i, vx: dir.x * s * 1.7 + r() * 0.5, vy: dir.y * s * 1.7 + r() * 0.4 + 0.12, vz: dir.z * s * 1.7 + r() * 0.5, size: 0.035 + 0.012 * i, grow: 0.24 + 0.06 * i, life: 0.9 + Math.random() * 0.9, alpha: scoped ? 0.10 : 0.26, drag: 3.2, lift: 0.10, spin: r() * 1.2, r: 0.80, g: 0.80, b: 0.80 }); }
    },
    /** lay: makes something else that flies out instead of a case. */
    casing(at, mat, floor, ring, lay = null) { if (lay && eggs.length < 4) eggs.push(thing(lay())); const L = lay ? eggs : cases, c = L[n++ % L.length]; mat.extractBasis(X, Y, Z); X.normalize(); Y.normalize(); Z.normalize(); c.m.position.copy(at); c.m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); c.v.copy(X).multiplyScalar(-(1.5 + Math.random() * 0.5)).addScaledVector(Y, 1.25 + Math.random() * 0.4).addScaledVector(Z, -0.55 - Math.random() * 0.4); c.w.set(4 + Math.random() * 6, 14 + Math.random() * 10, 3 - Math.random() * 6); c.t = 0; c.hits = 0; c.floor = floor; c.ring = ring; c.m.visible = seen; },
    update(dt, camera) {
      smoke.update(dt); tf += dt; flash.visible = seen && tf < 0.075; if (flash.visible) flash.material.uniforms.uP.value = tf < 0.02 ? 1 : Math.max(0, 1 - (tf - 0.02) / 0.055) ** 1.5;
      for (const c of [...cases, ...eggs]) { if (c.t > 6) { c.m.visible = false; continue; } c.t += dt; c.v.y -= 9.81 * dt; c.m.position.addScaledVector(c.v, dt); const w = c.w.length(); if (w > 0.01) { ax.copy(c.w).divideScalar(w); q.setFromAxisAngle(ax, w * dt); c.m.quaternion.premultiply(q); } if (c.m.position.y < c.floor && c.v.y < 0) { c.m.position.y = c.floor; c.hits++; if (c.hits === 1) c.ring?.(); c.v.y *= -0.34; c.v.x *= 0.55; c.v.z *= 0.55; c.w.multiplyScalar(0.5); if (Math.abs(c.v.y) < 0.25) { c.v.set(0, 0, 0); c.w.set(0, 0, 0); } } }
    },
    setVisible(v) { seen = v; smoke.mesh.visible = v && smoke.live > 0; if (!v) { flash.visible = false; for (const c of [...cases, ...eggs]) c.m.visible = false; } },
    dispose() { scene.remove(smoke.mesh, flash); for (const c of [...cases, ...eggs]) scene.remove(c.m); smoke.dispose(); flash.geometry.dispose(); flash.material.dispose(); },
  };
}
