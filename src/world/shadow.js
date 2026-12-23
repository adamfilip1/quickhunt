// Two sun shadow maps: a big one of the whole hollow that is drawn once, and a small one for moving things around the focus point.
import * as THREE from 'three';
import { fsq } from './assets.js';

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const depthTarget = (w, h) => { const d = new THREE.DepthTexture(w, h, THREE.UnsignedShortType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return new THREE.WebGLRenderTarget(w, h, { depthTexture: d, format: THREE.RedFormat, type: THREE.UnsignedByteType, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); };

/** casters: scene with everything that never moves, drawn with depth-only materials (see depthMaterial in trees.js); ground: its terrain part, left out of the blocker map. */
export function createStaticShadow(renderer, fs, U, { size = 4096, radius = 108, top = 78, bottom = -50 } = {}) {
  const rt = depthTarget(size, size), bw = 1024, bh = 640, blk = [0, 1].map(() => new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, format: THREE.RGFormat, generateMipmaps: false })), cam = new THREE.OrthographicCamera(-radius, radius, top, bottom, 1, 420), blur = fsq('uniform sampler2D tIn; uniform vec2 uD; void main() { vec2 s = vec2(0.); float w = 0.; for (int i = -5; i <= 5; i++) { float g = exp(-float(i * i) * .09); s += texture2D(tIn, vUv + uD * float(i)).rg * g; w += g; } gl_FragColor = vec4(s / w, 0., 1.); }', { tIn: { value: null }, uD: { value: new THREE.Vector2() } });
  return { rt, cam, size,
    render(scene, ground, setMode) {
      cam.position.copy(U.uSunDir.value).multiplyScalar(250); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); const auto = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.autoClear = true;
      setMode(0); renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.render(scene, cam); if (ground) ground.visible = false; setMode(1); renderer.setRenderTarget(blk[0]); renderer.render(scene, cam); if (ground) ground.visible = true;
      blur.uniforms.tIn.value = blk[0].texture; blur.uniforms.uD.value.set(1 / bw, 0); fs.render(renderer, blur, blk[1]); blur.uniforms.tIn.value = blk[1].texture; blur.uniforms.uD.value.set(0, 1 / bh); fs.render(renderer, blur, blk[0]);
      renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); renderer.autoClear = auto; U.uShMat.value.copy(BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); U.uShInfo.value.set(radius * 2, top - bottom, cam.far - cam.near, 1 / size); U.uShMap.value = rt.depthTexture; U.uShBlk.value = blk[0].texture;
    },
    dispose() { rt.dispose(); rt.depthTexture.dispose(); blk.forEach(b => b.dispose()); blur.dispose(); } };
}

/** The small map. objects: Set of Object3D added with addDynamic. Meshes with castShadow count; if an object has none, all its meshes do. userData.noShadow opts out. */
export function createDynamicShadow(renderer, U, { size = 1024 } = {}) {
  const rt = depthTarget(size, size), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 90), LAYER = 11, mat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), list = [], swap = [], P = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(); cam.layers.set(LAYER); mat.colorWrite = false; let had = false;
  renderer.setRenderTarget(rt); renderer.clear(true, true, false); renderer.setRenderTarget(null); U.uDyMap.value = rt.depthTexture; U.uDyInfo.value.x = 0; // a shadow sampler without a depth texture makes WebGL drop the whole draw call
  return { rt,
    render(scene, objects, focus) {
      list.length = 0; for (const o of objects) { if (!o.visible) continue; const n = list.length; let any = false; o.traverseVisible(m => { if (m.isMesh && !m.userData.noShadow) { if (m.castShadow) any = true; list.push(m); } }); if (any) for (let i = list.length - 1; i >= n; i--) if (!list[i].castShadow) list.splice(i, 1); }
      if (!list.length || !focus) { if (had) { U.uDyInfo.value.x = 0; had = false; } return; } had = true;
      const R = Math.min(24, Math.max(4.5, focus.r || 10)), s = U.uSunDir.value; P.set(focus.x, focus.y, focus.z).addScaledVector(s, 45); cam.position.copy(P); cam.up.set(0, 1, 0); cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.lookAt(focus.x, focus.y, focus.z); cam.updateMatrixWorld(); // snap to whole texels so edges do not crawl
      right.setFromMatrixColumn(cam.matrixWorld, 0); up.setFromMatrixColumn(cam.matrixWorld, 1); const t = 2 * R / size, a = P.dot(right), b = P.dot(up); cam.position.addScaledVector(right, Math.round(a / t) * t - a).addScaledVector(up, Math.round(b / t) * t - b); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      swap.length = 0; for (const m of list) { swap.push(m.material); m.material = m.customDepthMaterial || mat; m.layers.enable(LAYER); } const auto = scene.matrixWorldAutoUpdate, bg = scene.background; scene.background = null; renderer.setRenderTarget(rt); renderer.clear(true, true, false); renderer.render(scene, cam); renderer.setRenderTarget(null); scene.background = bg; scene.matrixWorldAutoUpdate = auto; list.forEach((m, i) => { m.material = swap[i]; m.layers.disable(LAYER); });
      U.uDyMat.value.copy(BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); U.uDyInfo.value.set(1, 1 / size, cam.far - cam.near, 0); U.uDyMap.value = rt.depthTexture;
    },
    dispose() { rt.dispose(); rt.depthTexture.dispose(); mat.dispose(); } };
}
