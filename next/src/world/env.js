// Sky, sun and the light that comes from them. The sky is a photograph (its own high sun removed) under a low golden sun and haze added here.
import * as THREE from 'three';
import { fsq } from './assets.js';

/** Colour of the sky in direction d. Used for the visible sky, reflections and ambient light, so they always agree. */
export const SKY = /* glsl */`
uniform sampler2D uSky; uniform vec3 uSunDir, uSunCol, uFogSky, uFogSun; uniform float uSkyGain;
vec3 skyAt(vec3 d, float disc) {
  float sunAz = atan(uSunDir.z, uSunDir.x), el = asin(clamp(d.y, -1., 1.)), az = atan(d.z, d.x) - sunAz; vec2 uv = vec2(fract(az * .15915494 + .5), 1. - (1.5707963 - el) / 1.6444);
  vec3 s = textureLod(uSky, vec2(uv.x, clamp(uv.y, .075, .998)), 0.).rgb; s = s * s * 8.; float l = dot(s, vec3(.25, .55, .2)); s = mix(vec3(l), s, .72) * vec3(1.02, 1., .97) * uSkyGain;
  float c = dot(d, uSunDir), up = max(d.y, 0.); vec3 haze = mix(uFogSky, uFogSun, .10 + .90 * pow(clamp(c * .5 + .5, 0., 1.), 5.)); s = mix(s, haze, .97 * exp(-up * 4.6) + .10);
  s += uSunCol * (.020 * pow(max(c, 0.), 7.) + .035 * pow(max(c, 0.), 48.) + .11 * pow(max(c, 0.), 600.)); return s + uSunCol * disc * smoothstep(.99986, .99993, c) * 60.;
}
`;

/** Builds the sky dome, the reflection map and the ambient light. */
export async function createEnv(renderer, fs, U, skyTexture, { ultra = false } = {}) {
  const u = { uSky: { value: skyTexture }, uSkyGain: { value: 0.85 }, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uFogSky: U.uFogSky, uFogSun: U.uFogSun };
  const eq = 'float a = (vUv.x - .5) * 6.2831853, e = (vUv.y - .5) * 3.14159265; vec3 d = vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e));';
  // reflections: sky above, dark wood around, brown ground below
  const env = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping }), mEnv = fsq(SKY + `void main() { ${eq} vec3 s = min(skyAt(normalize(vec3(d.x, max(d.y, .02), d.z)), 0.), vec3(9.)); float w = smoothstep(.10, .55, d.y + .05 * sin(a * 9.) + .03 * sin(a * 23.)); vec3 wood = uFogSky * vec3(.16, .19, .12) + vec3(.012, .012, .006); vec3 g = vec3(.075, .060, .035) * dot(uFogSky, vec3(.5)); gl_FragColor = vec4(mix(d.y < -.02 ? g : wood, s, w), 1.); }`, u);
  const probe = new THREE.WebGLRenderTarget(64, 32, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), mSky = fsq(SKY + `void main() { ${eq} gl_FragColor = vec4(d.y < 0. ? vec3(0.) : min(skyAt(d, 0.), vec3(6.)), 1.); }`, u);
  const dome = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { ...u, uInv: { value: new THREE.Matrix4() }, uThermal: U.uThermal }, depthWrite: false, depthFunc: THREE.LessEqualDepth, toneMapped: false,
    vertexShader: 'uniform mat4 uInv; varying vec3 vD; void main() { vec4 a = uInv * vec4(position.xy, 1., 1.); vD = a.xyz / a.w - cameraPosition; gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: SKY + 'uniform float uThermal; varying vec3 vD; void main() { gl_FragColor = vec4(uThermal > .5 ? vec3(.015) : skyAt(normalize(vD), 1.), 1.); }' }));
  dome.frustumCulled = false; dome.renderOrder = 900; dome.onBeforeRender = (r, s, cam) => { dome.material.uniforms.uInv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); };
  let pm = null; const E = { dome, env, texture: null,
    /** Recompute after the sun, haze or sky gain changed. */
    bake() {
      fs.render(renderer, mEnv, env); fs.render(renderer, mSky, probe); const px = new Uint16Array(64 * 32 * 4); renderer.readRenderTargetPixels(probe, 0, 0, 64, 32, px); renderer.setRenderTarget(null);
      const Y = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274], A = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25], c = Array.from({ length: 9 }, () => [0, 0, 0]); let up = [0, 0, 0];
      for (let j = 0; j < 32; j++) for (let i = 0; i < 64; i++) { const a = ((i + 0.5) / 64 - 0.5) * Math.PI * 2, e = ((j + 0.5) / 32 - 0.5) * Math.PI, y = Math.sin(e), x = Math.cos(a) * Math.cos(e), z = Math.sin(a) * Math.cos(e), w = Math.cos(e) * (Math.PI * 2 / 64) * (Math.PI / 32), b = [1, y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y], k = (j * 64 + i) * 4; for (let q = 0; q < 3; q++) { const v = THREE.DataUtils.fromHalfFloat(px[k + q]); for (let m = 0; m < 9; m++) c[m][q] += v * Y[m] * b[m] * w; if (y > 0) up[q] += v * y * w / Math.PI; } }
      c.forEach((v, m) => U.uSH.value[m].fromArray(v).multiplyScalar(A[m] * Y[m])); const S = U.uSunCol.value, sy = U.uSunDir.value.y; // the ground sends back a little of the sun and the sky, filtered through leaves
      U.uBounce.value.set((up[0] * 0.55 + S.x * sy * 0.30 / Math.PI) * 0.13, (up[1] * 0.55 + S.y * sy * 0.30 / Math.PI) * 0.125, (up[2] * 0.55 + S.z * sy * 0.30 / Math.PI) * 0.060); U.uEnv.value = env.texture;
      pm?.dispose(); const g = new THREE.PMREMGenerator(renderer), src = env.texture, m = src.mapping; src.mapping = THREE.EquirectangularReflectionMapping; pm = g.fromEquirectangular(src); src.mapping = m; g.dispose(); E.texture = pm.texture; return E.texture;
    },
    dispose() { env.dispose(); probe.dispose(); pm?.dispose(); mEnv.dispose(); mSky.dispose(); dome.geometry.dispose(); dome.material.dispose(); } };
  return E;
}
