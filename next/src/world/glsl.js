// Shader code shared by everything in the forest: one sun with a big static shadow map plus a small moving one, sky light from
// spherical harmonics dimmed by the canopy, height fog, wind. All materials read the same uniform objects (see createUniforms).
import * as THREE from 'three';

/** One set of uniform objects for the whole world. Materials spread them in, so a change here is seen everywhere. */
export function createUniforms() {
  const v4 = (a = 0, b = 0, c = 0, d = 0) => ({ value: new THREE.Vector4(a, b, c, d) });
  return {
    uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uSH: { value: Array.from({ length: 9 }, () => new THREE.Vector3()) }, uBounce: { value: new THREE.Vector3() },
    uShMap: { value: null }, uShBlk: { value: null }, uShMat: { value: new THREE.Matrix4() }, uShInfo: v4(1, 1, 1, 0),   // metres per uv unit in x and y, depth range in metres, 1 / map size
    uDyMap: { value: null }, uDyMat: { value: new THREE.Matrix4() }, uDyInfo: v4(0, 0, 1, 0),                             // on, 1 / map size, depth range, -
    uGround: { value: null }, uGroundRect: v4(-128, -128, 1 / 256, 1 / 256),                                              // r sky visibility at the ground, g ground height (y + 8) / 48
    uEnv: { value: null }, uFog: v4(0.0016, 0.010, 0.26, -1.0), uFogSky: { value: new THREE.Vector3() }, uFogSun: { value: new THREE.Vector3() },  // even haze, mist density, mist falloff per metre, mist base height
    uWind: v4(0.8, 0.6, 1, 0), uBend: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uThermal: { value: 0 }, uPix: { value: 0.001 }, uNear: { value: 0 }, // leaves closer to the camera than this dissolve: whoever climbs a tree wants to see out
    uFrost: { value: 0 },    // 0..1: ice on the ground (the augment "Ice age")
    uHole: v4(0, 0, 0, 0),   // x, y, z, radius: leaves between the camera and this point part, so nobody vanishes completely inside a bush or a crown
  };
}

/** Hash and noise helpers (vertex and fragment). */
export const NOISE = /* glsl */`
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec3 h32(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return vnoise(p) * .5 + vnoise(p * 2.03 + 7.1) * .25 + vnoise(p * 4.1 + 3.7) * .125 + vnoise(p * 8.3 + 1.3) * .0625; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
`;

/** Fragment side: light, shadow, fog. Needs NOISE before it. WORLD_TAPS sets the number of soft shadow samples. */
export const LIGHT = /* glsl */`
#ifndef WORLD_TAPS
#define WORLD_TAPS 8
#endif
uniform float uTime, uThermal; uniform vec3 uSunDir, uSunCol, uBounce, uSH[9], uFogSky, uFogSun; uniform vec4 uFog, uWind;
uniform highp sampler2DShadow uShMap; uniform sampler2D uShBlk; uniform mat4 uShMat; uniform vec4 uShInfo;
uniform highp sampler2DShadow uDyMap; uniform mat4 uDyMat; uniform vec4 uDyInfo;
uniform sampler2D uGround, uEnv; uniform vec4 uGroundRect;

vec2 vogel(int i, float n, float phi) { float r = sqrt((float(i) + .5) / n), a = float(i) * 2.3999632 + phi; return r * vec2(cos(a), sin(a)); }
vec2 groundInfo(vec3 p) { vec2 g = texture2D(uGround, (p.xz - uGroundRect.xy) * uGroundRect.zw).rg; return vec2(g.r, g.g * 48. - 8.); }

/** Sunlight that reaches p past trees, rocks and ground. gap: how soft the edge is follows the real distance to what blocks the light. */
float sunStatic(vec3 p, float bias, float above) {
  vec4 q = uShMat * vec4(p, 1.); vec2 e = min(q.xy, 1. - q.xy); float edge = clamp(min(e.x * uShInfo.x, e.y * uShInfo.y) / 6., 0., 1.);
  float far = mix(.10, .95, smoothstep(6., 18., above)) ; if (edge <= 0. || q.z >= 1.) return far;
  vec2 b = texture2D(uShBlk, q.xy).rg; float s = 1.;
  float d = q.z - bias / uShInfo.z, gap = b.g > .004 ? max(0., q.z - b.r / b.g) * uShInfo.z : .5;
  float rm = clamp(gap * .0062, .035, .42), cone = rm * 2.2 / uShInfo.z; vec2 r = vec2(rm) / uShInfo.xy; float phi = ign(gl_FragCoord.xy) * 6.2831853; s = 0.;
  for (int i = 0; i < WORLD_TAPS; i++) { vec2 o = vogel(i, float(WORLD_TAPS), phi); s += texture(uShMap, vec3(q.xy + o * r, d - length(o) * cone)); } // wider samples get more bias: no speckle on slopes
  return mix(far, s / float(WORLD_TAPS), edge);
}
/** Shadow of everything that moves (animals, people, nests), only near the focus point. */
float sunDynamic(vec3 p, float bias) {
  if (uDyInfo.x < .5) return 1.; vec4 q = uDyMat * vec4(p, 1.); vec2 e = min(q.xy, 1. - q.xy); if (min(e.x, e.y) < .002 || q.z >= 1.) return 1.;
  float d = q.z - bias / uDyInfo.z, s = 0., phi = ign(gl_FragCoord.yx + 17.) * 6.2831853, r = uDyInfo.y * 2.2; for (int i = 0; i < 5; i++) s += texture(uDyMap, vec3(q.xy + vogel(i, 5., phi) * r, d)); return s * .2;
}
/** Sky light for a normal, before occlusion, as radiance for a white surface. */
vec3 skyLight(vec3 n) {
  return max(vec3(0.), uSH[0] + uSH[1] * n.y + uSH[2] * n.z + uSH[3] * n.x + uSH[4] * (n.x * n.y) + uSH[5] * (n.y * n.z) + uSH[6] * (3. * n.z * n.z - 1.) + uSH[7] * (n.x * n.z) + uSH[8] * (n.x * n.x - n.y * n.y));
}
/** How much sky the canopy leaves open at p (dark on the ground under crowns, open above them). */
float canopy(vec3 p, out float above) { vec2 g = groundInfo(p); above = p.y - g.y; return mix(g.r, 1., smoothstep(3., 21., above)); }
/** Light from all sides in the shade of a wood: open sky from above, green and brown bounce from the rest. */
vec3 ambient(vec3 n, float vis) { return skyLight(n) * vis + uBounce * (.55 - .30 * n.y) * (.35 + .65 * vis); }

vec3 envAt(vec3 d, float rough) { vec2 uv = vec2(atan(d.z, d.x) * .15915494 + .5, asin(clamp(d.y, -1., 1.)) * .31830989 + .5); return textureLod(uEnv, uv, rough * 6.5).rgb; }
float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (3.14159265 * d * d); }
/** Sun and sky highlights of a rough, non-metallic surface. */
vec3 sparkle(vec3 n, vec3 v, float rough, float f0, float sun, float vis) {
  vec3 h = normalize(uSunDir + v); float nl = max(dot(n, uSunDir), 0.), nv = max(dot(n, v), .06), nh = max(dot(n, h), 0.), vh = max(dot(v, h), 0.), a = max(rough * rough, .02), k = a * .5, f = f0 + (1. - f0) * pow(1. - vh, 5.);
  vec3 s = uSunCol * (sun * nl * ggx(nh, a) * f * .25 / ((nl * (1. - k) + k) * (nv * (1. - k) + k)));
  float fr = f0 + (max(1. - rough, f0) - f0) * pow(1. - nv, 5.); return s + envAt(reflect(-v, n), rough) * fr * vis * vis;
}

/** Haze that thickens towards the bottom of the hollow. Returns colour to add (rgb) and what is left of the surface (a). */
vec4 fogTerm(vec3 cam, vec3 p) {
  vec3 d = p - cam; float L = length(d), k = uFog.z, y0 = cam.y - uFog.w, y1 = p.y - uFog.w, dy = y1 - y0; d /= max(L, 1e-4);
  float a = exp(-k * max(y0, -4.)), b = exp(-k * max(y1, -4.)), m = abs(dy) < .02 ? a : (a - b) / (k * dy); float od = L * (uFog.x + uFog.y * max(m, 0.)); float t = exp(-od), c = dot(d, uSunDir);
  vec3 col = mix(uFogSky, uFogSun, .10 + .90 * pow(clamp(c * .5 + .5, 0., 1.), 5.)); return vec4(col * (1. - t), t);
}
vec3 applyFog(vec3 c, vec3 p) { vec4 f = fogTerm(cameraPosition, p); return c * f.a + f.rgb; }
/** Last step of every world shader. heat 0 = cold as the ground, 1 = body heat. */
vec4 finish(vec3 c, vec3 p, float a, float heat) { if (uThermal > .5) { float l = dot(c, vec3(.3, .5, .2)); return vec4(vec3(mix(.05 + .24 * min(l, 1.6), 1.6 + .5 * min(l, 1.), heat)), a); } return vec4(applyFog(c, p), a); }
`;

/** Vertex side: gusts that travel over the forest, and the push of up to 8 benders. */
export const WIND = /* glsl */`
uniform float uTime; uniform vec4 uWind; uniform vec4 uBend[8];
float gust(vec2 p) { vec2 q = p * .045 - uWind.xy * uTime * .22; return .35 + .65 * (.5 + .5 * sin(q.x * 3.1 + sin(q.y * 2.3) * 1.7)) * (.6 + .4 * sin(q.y * 4.7 + q.x + uTime * .31)); }
vec3 windPush(vec3 p, float w, float ph) { float g = gust(p.xz) * uWind.z, t = uTime * 1.6 + ph * 6.2831853; vec3 o = vec3(uWind.x, 0., uWind.y) * (g * (.6 + .4 * sin(t + p.y * .3))) + vec3(sin(t * 2.7 + p.x * 1.9), sin(t * 3.3 + p.z * 2.3) * .7, cos(t * 2.3 + p.z * 1.7)) * .28 * (.4 + g); return o * w; }
vec3 bendAway(vec3 root, float h) { vec3 o = vec3(0.); for (int i = 0; i < 8; i++) { vec4 b = uBend[i]; if (b.w <= 0.) continue; vec2 d = root.xz - b.xy; float l = length(d), k = b.w * (1. - smoothstep(b.z * .35, b.z, l)); o.xz += d / max(l, .05) * k; o.y -= k * .75; } return o * h; }
`;

/** Lets a leaf texture keep its fullness when it gets small on screen, and gives alpha-to-coverage a clean edge. */
export const LEAF_ALPHA = /* glsl */`
float leafAlpha(float a, vec2 uv, vec2 size) { vec2 dx = dFdx(uv * size), dy = dFdy(uv * size); float m = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)))); a *= 1. + m * .22; return clamp((a - .42) / max(fwidth(a), .02) + .5, 0., 1.); }
`;

/** Turns a MeshStandardMaterial (skinned, instanced or plain) into one that is lit like the forest: static and moving shadows, canopy shade, fog.
 *  material.userData.heat: 1 glows in the thermal scope (default for skinned meshes), 0 stays cold. */
export function patchMaterial(material, U, defines = {}) {
  if (material.userData.worldPatched) return material; material.userData.worldPatched = true; const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey?.bind(material); material.defines = { ...(material.defines || {}), ...defines };
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r); Object.assign(sh.uniforms, U, { uHeat: { value: material.userData.heat ?? -1 } }); material.userData.shader = sh;
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wq = vec4(transformed, 1.);
      #ifdef USE_BATCHING
        wq = batchingMatrix * wq;
      #endif
      #ifdef USE_INSTANCING
        wq = instanceMatrix * wq;
      #endif
      vWPos = (modelMatrix * wq).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform float uHeat;\n' + NOISE + LIGHT)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight ); if (UNROLLED_LOOP_INDEX == 0) directLight.color *= wSun;`)
        .replace('vec3 geometryPosition', `float wAbove, wVis = canopy(vWPos, wAbove); vec3 wN = inverseTransformDirection(normal, viewMatrix); float wSun = sunStatic(vWPos + wN * .05, .10, wAbove) * sunDynamic(vWPos + wN * .02, .03);\nvec3 geometryPosition`))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse = diffuseColor.rgb * (1. - metalnessFactor) * ambient(wN, wVis); reflectedLight.indirectSpecular *= wVis * wVis;`)
      .replace('#include <fog_fragment>', `
        #ifdef USE_SKINNING
          float wh = uHeat < 0. ? 1. : uHeat;
        #else
          float wh = max(uHeat, 0.);
        #endif
        gl_FragColor = finish(gl_FragColor.rgb, vWPos, gl_FragColor.a, wh * (.55 + .45 * max(dot(normal, normalize(vViewPosition)), 0.)));`);
  };
  material.customProgramCacheKey = () => 'world' + (prevKey ? prevKey() : '') + (prev ? prev.toString().length : ''); material.fog = false; material.needsUpdate = true; return material;
}
