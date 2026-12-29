// The forest hollow. createWorld() loads and builds everything; world.update() has to run once per frame before pipeline.render().
import * as THREE from 'three';
import { createUniforms, patchMaterial } from './glsl.js';
import { Fullscreen, loadTexture, loadJSON, packSurfaces, packLeaves } from './assets.js';
import { createEnv } from './env.js';
import { createStaticShadow, createDynamicShadow } from './shadow.js';
import { groundData, createTerrain } from './terrain.js';
import { createTrees } from './trees.js';
import { createProps } from './props.js';
import { createCover } from './cover.js';
import { createFx } from './fx.js';
import { quality as tier } from './quality.js';

/** Look of the hour: a low, golden sun (degrees) through thin mist. */
const HOUR = { azimuth: 141, elevation: 25.5, sun: [15.0, 12.4, 9.0], haze: [0.50, 0.60, 0.69], glow: [1.85, 1.50, 1.02] };
const BARKS = [{ path: 'flora/bark_fir', rough: 0.86, bump: 1.25 }, { path: 'flora/bark_beech', rough: 0.72, bump: 1.0 }, { path: 'flora/bark_birch', rough: 0.66, bump: 0.9 }, { path: 'flora/bark_oak', rough: 0.88, bump: 1.2 }, { path: 'flora/bark_dead', rough: 0.85, bump: 1.1 }];

/** SPEC 4.2. onProgress(fraction, label) while loading. assets: URL of the assets folder (default: next to index.html). */
export async function createWorld({ renderer, map, quality = 'high', onProgress = () => {}, assets = new URL('../../assets/', import.meta.url).href }) {
  let q = tier(quality), U = createUniforms(), fs = new Fullscreen(); const scene = new THREE.Scene(), pause = () => new Promise(r => setTimeout(r, 0));
  const az = HOUR.azimuth * Math.PI / 180, el = HOUR.elevation * Math.PI / 180, sunDir = U.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize(); U.uSunCol.value.fromArray(HOUR.sun); U.uFogSky.value.fromArray(HOUR.haze); U.uFogSun.value.fromArray(HOUR.glow); U.uFog.value.set(0.0008, 0.0035, 0.30, -1.0);
  const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(HOUR.sun[0] / HOUR.sun[0], HOUR.sun[1] / HOUR.sun[0], HOUR.sun[2] / HOUR.sun[0]), HOUR.sun[0]); sun.position.copy(sunDir).multiplyScalar(100); scene.add(sun, sun.target); // for MeshStandardMaterials of the other modules
  onProgress(0.05, 'Growing a forest'); const [sky, coverJson, rockJson] = await Promise.all([loadTexture(assets + 'tex/sky.webp', { mips: false }), loadJSON(assets + 'flora/cover.json'), loadJSON(assets + 'flora/rock.json')]); sky.wrapS = THREE.RepeatWrapping;
  const G = groundData(map); U.uGround.value = G.ground; U.uGroundRect.value.copy(G.rect); await pause();
  const env = await createEnv(renderer, fs, U, sky); scene.environment = env.bake(); scene.add(env.dome); onProgress(0.2, 'Raking leaves');
  let terrain, tex = {}, trees, props, cover, fx, stat, dyn, dirty = true, alive = true; const statics = new THREE.Scene(), dynamic = new Set(), frozen = new Set();
  async function build() {
    terrain = await createTerrain(renderer, fs, map, U, G, assets, q); terrain.group.children.forEach(m => { m.renderOrder = 5; }); tex.ground = terrain.surf; await pause(); onProgress(0.45, 'Peeling bark');
    [tex.bark, tex.leaves, tex.cover, tex.props] = [await packSurfaces(renderer, fs, assets, BARKS, q.barkTex, q.aniso), await packLeaves(renderer, fs, assets + 'flora/leaves', 4), await packLeaves(renderer, fs, assets + 'flora/cover', 4), await packSurfaces(renderer, fs, assets, [{ path: 'flora/boulder', rough: 0.85, bump: 1.2 }], q.barkTex, 4)]; await pause(); onProgress(0.65, 'Planting trees');
    trees = createTrees(renderer, fs, map, U, tex, q); await pause(); onProgress(0.8, 'Rolling boulders'); props = createProps(map, U, tex, rockJson, G, q); cover = createCover(map, U, G, tex.cover, coverJson, q); fx = createFx(map, U, tex, q, (x, z, k) => props.splash(x, z, k)); await pause(); onProgress(0.9, 'Waiting for the light');
    scene.add(terrain.group, trees.group, props.group, cover.group, fx.group); stat = createStaticShadow(renderer, fs, U, { size: Math.min(q.shadow, renderer.capabilities.maxTextureSize) }); dyn = createDynamicShadow(renderer, U, { size: q.dyn }); dirty = true;
  }
  const depthMat = new THREE.ShaderMaterial({ vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'void main() { gl_FragColor = vec4(gl_FragCoord.z, 1., 0., 1.); }', side: THREE.DoubleSide });
  /** The big shadow map: drawn once, and again when something static was added. */
  function bakeShadow() {
    dirty = false; statics.clear(); const ground = new THREE.Group(); terrain.group.children.forEach(m => { const c = new THREE.Mesh(m.userData.geo ? m.userData.geo[1] : m.geometry, depthMat); c.matrixAutoUpdate = false; ground.add(c); }); statics.add(ground); const a = trees.casters(statics), b = props.casters(statics), extra = [];
    for (const o of frozen) { o.updateWorldMatrix(true, true); o.traverse(m => { if (m.isMesh && !m.userData.noShadow && !m.isInstancedMesh && !m.isSkinnedMesh) { const c = new THREE.Mesh(m.geometry, depthMat); c.matrixAutoUpdate = false; c.matrix.copy(m.matrixWorld); extra.push(c); statics.add(c); } }); }
    stat.render(statics, ground, () => {}); a(); b(); statics.clear();
  }
  await build(); bakeShadow(); onProgress(1, 'Ready');
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(); let hold = null, wind = 1;
  const world = { scene, map, sunDir, uniforms: U, stats: {},
    /** dt seconds; camera ready for this frame; focus {x,y,z,r}: where detail and moving shadows matter. */
    update(dt, camera, focus) {
      if (!alive || hold) return; U.uTime.value += dt; camera.updateMatrixWorld(); pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pv); if (dirty) bakeShadow(); const tan = 1 / camera.projectionMatrix.elements[5], k = tan / 0.5543, px = renderer.domElement.height / 2 / tan;
      U.uWind.value.z = wind * (0.55 + 0.25 * Math.sin(U.uTime.value * 0.13)); const clear = Math.min(1, 0.36 + k * 0.9); U.uFog.value.set(0.0008 * clear, 0.0035 * clear, 0.30, -1.0); scene.userData.world.shafts = Math.min(1, 0.30 + k * 0.8); // the veil thins out in a scope, or nobody would hit anything
      terrain.update(camera, k); trees.update(camera, frustum.planes, k); props.update(camera, frustum.planes, k); cover.update(camera, frustum.planes, k); fx.update(dt, camera, focus, px); dyn.render(scene, dynamic, focus);
      const S = world.stats; S.trees = trees.tris; S.props = props.tris; S.cover = cover.tris;
    },
    /** Adds something that moves. { still: true } for things that never move (nests): they go into the big shadow map instead. */
    addDynamic(o, { still = false } = {}) { scene.add(o); if (still) { frozen.add(o); dirty = true; } else dynamic.add(o); }, removeDynamic(o) { scene.remove(o); if (frozen.delete(o)) dirty = true; dynamic.delete(o); },
    /** Lights a MeshStandardMaterial like the forest. material.userData.heat 0..1: how warm it is in the thermal scope (skinned meshes: 1 by default). */
    stand: list => props.stand(list),
    patchMaterial: m => patchMaterial(m, U, { WORLD_TAPS: q.taps }),
    setBenders(list = []) { for (let i = 0; i < 8; i++) { const b = list[i], v = U.uBend.value[i]; if (b) v.set(b.x, b.z, b.r ?? 1, b.strength ?? 1); else v.set(0, 0, 0, 0); } },
    scareBirds: (x, z) => fx.scareBirds(x, z), circleCrows: (x, z, s) => fx.circleCrows(x, z, s), get fx() { return fx; },
    setNests() {}, /** For test pages. */ get parts() { return { terrain, trees, props, cover, env }; }, /** Wind 0..2. */ setWind(v) { wind = v; },
    /** Rebuilds at another quality level. Resolves when done. */
    setQuality(v) { if (tier(v) === q) return Promise.resolve(); q = tier(v); hold = (async () => { drop(); await build(); hold = null; })(); return hold; },
    setRenderScaleHint(s) { scene.userData.world.renderScale = s; }, dispose() { alive = false; drop(); env.dispose(); G.dispose(); sky.dispose(); depthMat.dispose(); fs.dispose(); } };
  function drop() { for (const x of [terrain, trees, props, cover, fx]) { scene.remove(x.group); x.dispose(); } tex.bark.dispose(); tex.props.dispose(); tex.leaves.dispose(); tex.cover.dispose(); stat.dispose(); dyn.dispose(); U.uShMap.value = U.uShBlk.value = U.uDyMap.value = null; U.uDyInfo.value.x = 0; }
  scene.userData.world = { uniforms: U, renderScale: 1 }; return world;
}
