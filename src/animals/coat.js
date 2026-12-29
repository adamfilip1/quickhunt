// Materials for animals: a MeshStandardMaterial whose shader is extended with hair, skin, eyes and horn.
// The base mesh and the instanced fur shells share one set of uniforms per animal instance.
import * as THREE from 'three';
import { strandTexture, STRANDS_PER_TILE, PLATES_PER_TILE } from './noise3d.js';

/** Look of a coat. strand: hair spacing in metres at the base. All values can be overridden per species in assets.js. */
export const COATS = {
  fur:     { strand: 0.0026, lean: 0.55, rough: 0.9,  spec: 0.028, spec2: 0.16, exp: [70, 16], wrap: 0.35, trans: 0.55, streak: 0.30, bump: 0.5, clump: 2.2, under: 0.42, tip: 1.16, vary: 0.34, crack: 0, wet: 0, layers: 1 },
  wool:    { strand: 0.0050, lean: 0.10, rough: 1.0,  spec: 0.01, spec2: 0.05, exp: [20, 8],  wrap: 0.55, trans: 0.45, streak: 0.10, bump: 0.6, clump: 5.0, under: 0.50, tip: 1.05, vary: 0.22, crack: 0, wet: 0, layers: 1 },
  sleek:   { strand: 0.0017, lean: 0.62, rough: 0.78, spec: 0.022, spec2: 0.10, exp: [90, 26], wrap: 0.18, trans: 0.25, streak: 0.34, bump: 0.5, clump: 1.0, under: 0.80, tip: 1.06, vary: 0.22, crack: 0, wet: 0, layers: 0.5 },
  skin:    { strand: 0.0030, lean: 0.8,  rough: 0.82, spec: 0,    spec2: 0,    exp: [40, 10], wrap: 0.15, trans: 0,    streak: 0,    bump: 0,   clump: 1.0, under: 1.0,  tip: 1.0,  vary: 0.1, crack: 1, plate: 0.016, wet: 0, layers: 0 },
  wetskin: { strand: 0.0030, lean: 0.8,  rough: 0.42, spec: 0,    spec2: 0,    exp: [40, 10], wrap: 0.20, trans: 0,    streak: 0,    bump: 0,   clump: 1.0, under: 1.0,  tip: 1.0,  vary: 0.1, crack: 0.45, plate: 0.02, wet: 0.7, layers: 0 },
  feather: { strand: 0.0030, lean: 0.9,  rough: 0.62, spec: 0.05, spec2: 0.16, exp: [50, 12], wrap: 0.2,  trans: 0.35, streak: 0.2,  bump: 0.4, clump: 1.0, under: 0.8,  tip: 1.05, vary: 0.2, crack: 0, wet: 0, layers: 0 },
};

const VPARS = /* glsl */`
attribute vec4 aCoat; attribute vec4 aFlow; attribute vec4 aCol;
#ifdef FUR_SHELL
attribute float aShell;
#endif
uniform float uFurLen, uLean, uDroop, uBreath, uClumpV; uniform vec3 uGrav, uGust; uniform vec4 uChest, uSway;
varying vec3 vRest, vFlowV; varying vec4 vCoat, vCol; varying float vH; varying vec3 vFlowR;
`;
const VMAIN = /* glsl */`
vRest = position; vCoat = aCoat; vCol = aCol; vH = 0.; vec3 fl = aFlow.xyz;
#ifdef USE_SKINNING
fl = (skinMatrix * vec4(fl, 0.)).xyz;
#endif
vec3 onn = normalize(objectNormal);
float chest = max(0., 1. - distance(position, uChest.xyz) / uChest.w); if (aCoat.w < .1) transformed += onn * chest * chest * uBreath;
if (aCoat.w > .8) { float k = uv.y * uv.y; float ln = aFlow.w; transformed += (uSway.xyz * k + uGrav * length(uSway.xyz) * k * .25) * uSway.w; fl = normalize(fl + uSway.xyz * k * .5 + 1e-4); } // never nothing: hair without a direction turned into a blinding white spot (the tail of the cow)
#ifdef FUR_SHELL
vH = aShell; float ln = uFurLen * aCoat.x; vec3 dir = normalize(onn * (1. - uLean) + fl * uLean + 1e-5); vec3 tip = normalize(dir + uGrav * uDroop + uGust);
transformed += ln * aShell * mix(dir, tip, aShell); vFlowR = tip;
#else
vFlowR = fl;
#endif
vFlowV = normalize(normalMatrix * (fl * .85 + onn * .15 + 1e-5));
`;
const FPARS = /* glsl */`
uniform sampler3D uNoise; uniform float uStrand, uFade, uTimeS, uUnder, uTip, uVary, uStreak, uBumpK, uClump, uSpec, uSpec2, uWrap, uTrans, uCrack, uPlate, uWet, uShells, uA2C, uFurLen, uSat, uGain, uIrid; uniform vec2 uExp; uniform vec3 uTint;
varying vec3 vRest, vFlowV; varying vec4 vCoat, vCol; varying float vH; varying vec3 vFlowR;
float gOcc = 1., gHair = 0., gShift = 0., gTips = 0., gGloss = 0.; vec3 gT = vec3(0., 0., 1.); float gEye = 0.; vec3 gBump = vec3(0.);
float coatIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
vec3 toLin(vec3 c) { return c * (c * (c * .305306011 + .682171111) + .012522878); }
`;
// albedo, hair coverage
const FALBEDO = /* glsl */`
int kind = int(vCoat.w * 255. / 80. + .5);
if (uFade < .999) { float sh = pow(1.0001 - abs(dot(normalize(vViewPosition), normalize(vNormal))), 2.); float wv = .5 + .5 * sin(vRest.y * 38. + vRest.z * 23. + uTimeS * 5.); if (coatIgn(gl_FragCoord.xy) > uFade + sh * (1. - uFade) * .30 * wv) discard; }
vec3 q = vRest * uStrand; vec4 n1 = vec4(.5), n2 = texture(uNoise, vRest * 3.1);
if (kind == 0) {
  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .59, .11))), diffuseColor.rgb, uSat) * uTint * uGain;
#ifdef FUR_SHELL
  vec4 n3 = texture(uNoise, vRest * uStrand * .13); q += (n3.gbr * vec3(1., 0., 0.) + n2.ggg * 0. + vec3(n3.g - .5, n3.r - .4, n3.g * n3.r - .25)) * vH * uClump / float(${STRANDS_PER_TILE});
  n1 = texture(uNoise, q); float lenV = .62 + .55 * n3.g; float s = n1.r * 1.12 * lenV - vH * .93; float w = .05 + .5 * fwidth(n1.r); float cov = smoothstep(-w, w, s) * smoothstep(.02, .10, vCoat.x);
  if (uA2C > .5) { if (cov < .06) discard; diffuseColor.a = cov; } else { if (cov < .35 + .3 * coatIgn(gl_FragCoord.xy + vH * 17.)) discard; diffuseColor.a = 1.; }
  gOcc = mix(uUnder * .55, 1., pow(vH, .8)); gTips = vH; gHair = 1.;
  diffuseColor.rgb *= (1. + (n1.b - .5) * uVary * 1.6) * mix(.80, uTip, vH) * (.9 + .2 * n2.g);
#else
  float furry = smoothstep(.02, .14, vCoat.x) * step(.001, uFurLen); float hairy = max(furry, (1. - uCrack) * step(.001, uStreak) * (1. - vCoat.z)); gHair = hairy;
  // short hair: the noise smeared along the hair direction
  vec3 d = vFlowR / float(${STRANDS_PER_TILE}); vec4 a = texture(uNoise, q), b = texture(uNoise, q + d * .7), c = texture(uNoise, q - d * .7), e = texture(uNoise, q + d * 1.5); float st = (a.r + b.r + c.r + e.r) * .25; n1 = vec4(st, a.gba);
  float k = (st - .47) * hairy; diffuseColor.rgb *= 1. + k * uStreak * 2.4 + (a.b - .5) * uVary * .5 * hairy; diffuseColor.rgb *= .93 + .14 * n2.g; gBump.x = st * hairy * uBumpK;
  gOcc = mix(1., uUnder, furry * uShells);
  if (uCrack > 0.) { vec4 c1 = texture(uNoise, vRest / (uPlate * float(${PLATES_PER_TILE})) + n2.g * .05), c2 = texture(uNoise, vRest / (uPlate * 3.4 * float(${PLATES_PER_TILE})) + .37); float cr = smoothstep(0., .42, c1.a) * mix(.55, 1., smoothstep(0., .3, c2.a)); diffuseColor.rgb *= mix(1., .66 + .40 * cr, uCrack); gBump.x += cr * uCrack * .9; gOcc *= mix(1., .8 + .2 * cr, uCrack); }
#endif
  gGloss = vCoat.z;
} else if (kind == 1) {
  // eye: pupil, iris, dark rim
  vec2 e = vMapUv; float r = length(e); float px = vCol.a > .75 ? max(abs(e.x) * .62, abs(e.y) * 1.9) : vCol.a > .25 ? max(abs(e.x) * 2.3, abs(e.y) * .75) : r; vec3 iris = toLin(vCol.rgb) * (.55 + .7 * smoothstep(.12, .5, r)) * (.85 + .3 * sin(atan(e.y, e.x) * 23.) * .3);
  diffuseColor.rgb = mix(iris, vec3(.004), 1. - smoothstep(.22, .27, px)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .008, .006), smoothstep(.52, .62, r)); gEye = 1.; gGloss = 1.;
} else if (kind == 2) {
  vec4 a = texture(uNoise, vRest * vec3(38., 9., 38.)), b = texture(uNoise, vRest * 9.); diffuseColor.rgb = toLin(vCol.rgb) * (.72 + .3 * a.g + .28 * b.g); gBump.x = a.g * .5; gGloss = vCoat.z;
} else {
  // hair card: strands across, tapering to the tip
  float x = vMapUv.x * 26. + vRest.x * 40.; float y = vMapUv.y; vec4 a = texture(uNoise, vec3(x * .071, y * .12 + vRest.z * .7, vRest.y * .31)), b = texture(uNoise, vec3(x * .021, y * .05, vRest.z * .4)); float edge = 1. - pow(abs(fract(vMapUv.x) * 2. - 1.), 3.); float s = a.r * 1.25 + b.g * .35 + .34 * (1. - y) - y * y * .80 - (1. - edge) * .55; float w = .08 + fwidth(s) * .6; float cov = smoothstep(.12 - w, .12 + w, s);
  if (uA2C > .5) { if (cov < .06) discard; diffuseColor.a = cov; } else if (cov < .5) discard; else diffuseColor.a = 1.;
  diffuseColor.rgb = toLin(vCol.rgb) * (.62 + .62 * a.b) * (.7 + .5 * y); gHair = 1.; gOcc = .62 + .38 * y; gTips = y;
}
gT = normalize(vFlowV); gShift = (n1.b - .5) * .22;
`;
const FROUGH = /* glsl */`
if (gHair < .5) { float g = gGloss; roughnessFactor = mix(roughnessFactor, .30, g * .85); if (uWet > 0. && kind == 0) roughnessFactor = clamp(roughnessFactor + (n2.g - .5) * .35 - (gBump.x - .5) * .1, .16, 1.); if (gEye > .5) roughnessFactor = .06; }
`;
const FNORMAL = /* glsl */`
{ // bump from the hair or skin relief
  float hgt = gBump.x; vec3 vp = -vViewPosition; vec3 sx = dFdx(vp), sy = dFdy(vp); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); float sc = uCrack > .01 || kind == 2 ? .0035 : .0011; vec3 gr = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2) * sc; if (hgt > 0.) normal = normalize(abs(det) * normal - gr);
#ifdef FUR_SHELL
  normal = normalize(normal * .86 + gT * .22 + (n1.gbr - .5) * vec3(.42, .30, .42));
#endif
  if (kind == 3) normal = normalize(mix(faceDirection * normal, normalize(vNormal), .5) + (n1.gbr - .5) * .3);
}
`;
const FLIGHT = /* glsl */`
#undef RE_Direct
void RE_Direct_Coat(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  if (gHair < .5) {
    float w = uWrap * (1. - gEye); float nl = dot(geometryNormal, directLight.direction); RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    float soft = saturate((nl + w) / (1. + w)) - saturate(nl); reflectedLight.directDiffuse += directLight.color * soft * .55 * BRDF_Lambert(material.diffuseColor) * vec3(1.15, .95, .85); return;
  }
  vec3 L = directLight.direction, V = geometryViewDir, N = geometryNormal; float nl = dot(N, L); float d = saturate((nl + uWrap) / (1. + uWrap)); d = mix(d, d * d, .35); vec3 lc = directLight.color;
  reflectedLight.directDiffuse += lc * d * gOcc * BRDF_Lambert(material.diffuseColor);
  // two highlights around the hair: white on the surface, coloured from inside
  vec3 H = normalize(L + V); float a = dot(normalize(gT + N * (gShift + .06)), H), b = dot(normalize(gT + N * (gShift - .16)), H); float vis = smoothstep(-.05, .5, nl) * smoothstep(.55, 1., dot(N, H)) * gOcc;
  float s1 = pow(sqrt(max(0., 1. - a * a)), uExp.x), s2 = pow(sqrt(max(0., 1. - b * b)), uExp.y); reflectedLight.directSpecular += lc * vis * (vec3(uSpec) * s1 + material.diffuseColor * uSpec2 * s2);
  // sun behind the animal: the outer hair lights up
  float back = pow(saturate(dot(-L, V) * .5 + .5), 5.) * pow(1. - saturate(dot(N, V)), 1.6); reflectedLight.directDiffuse += lc * back * uTrans * (.25 + .75 * gTips) * (material.diffuseColor * .55 + .015);
}
#define RE_Direct RE_Direct_Coat
`;
const FAO = /* glsl */`
{ float ao = mix(.28, 1., vCoat.y); float amb = ao * mix(1., gOcc, .8); reflectedLight.indirectDiffuse *= amb; reflectedLight.indirectSpecular *= amb * amb; float dAo = mix(.55, 1., smoothstep(.15, .75, vCoat.y)); reflectedLight.directDiffuse *= dAo; reflectedLight.directSpecular *= dAo;
  if (uWet > 0. || gEye > .5 || gGloss > .25) { // sky mirrored in wet surfaces, for scenes without an environment map
    vec3 R = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix); float f = pow(1. - saturate(dot(normalize(vViewPosition), normal)), 5.); float sky = smoothstep(-.15, .55, R.y); vec3 c = mix(vec3(.05, .055, .03), vec3(.62, .72, .85), sky); float g = max(gEye * 1.2, max(uWet * .5, gGloss * .35)); reflectedLight.indirectSpecular += c * (.03 + .55 * f) * g * ao; }
  if (uIrid > 0. && kind == 0) { float f = 1. - saturate(dot(normalize(vViewPosition), normal)); vec3 ir = .5 + .5 * cos(6.283 * (f * 1.1 + vec3(.55, .30, .10) + n2.g * .25)); reflectedLight.directDiffuse *= mix(vec3(1.), .45 + ir * 1.6, uIrid); reflectedLight.directSpecular *= mix(vec3(1.), ir * 1.8, uIrid); }
  if (uFade < .999) { float rim = pow(1. - saturate(dot(normalize(vViewPosition), normal)), 2.5); totalEmissiveRadiance += vec3(.55, .68, .62) * rim * (1. - uFade) * .35; }
}
`;

/** Uniforms of one animal instance (shared by base and shells). */
export function coatUniforms(coat, fur) {
  const u = v => ({ value: v }), S = 1 / (coat.strand * STRANDS_PER_TILE);
  return { uNoise: u(strandTexture()), uStrand: u(S), uFade: u(1), uTimeS: u(0), uUnder: u(coat.under), uTip: u(coat.tip), uVary: u(coat.vary), uStreak: u(coat.streak), uBumpK: u(coat.bump), uClump: u(coat.clump), uSpec: u(coat.spec), uSpec2: u(coat.spec2), uWrap: u(coat.wrap), uTrans: u(coat.trans), uCrack: u(coat.crack), uPlate: u(coat.plate || 0.02), uWet: u(coat.wet), uShells: u(0), uA2C: u(1), uFurLen: u(fur.len || 0), uExp: u(new THREE.Vector2(...coat.exp)), uSat: u(coat.sat ?? 1), uGain: u(coat.gain ?? 1), uIrid: u(coat.irid || 0), uTint: u(new THREE.Color(...(coat.tint || [1, 1, 1]))),
    uLean: u(coat.lean), uDroop: u(fur.droop || 0), uBreath: u(0), uGrav: u(new THREE.Vector3(0, -1, 0)), uGust: u(new THREE.Vector3()), uChest: u(new THREE.Vector4(0, 1, 0, 1)), uSway: u(new THREE.Vector4(0, 0, 0, 0)), uClumpV: u(0) };
}

/** shell: false = skin, eyes, horns, hair cards; true = instanced fur layers */
export function coatMaterial({ map, uniforms, coat, shell, patchMaterial, twoSided }) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: coat.rough, metalness: 0, side: twoSided && !shell ? THREE.DoubleSide : THREE.FrontSide }); m.alphaToCoverage = true; if (shell) m.defines = { ...m.defines, FUR_SHELL: 1 };
  let ran = false; const mine = s => {
    ran = true; Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS).replace('#include <skinning_vertex>', '#include <skinning_vertex>\n' + VMAIN);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FPARS).replace('#include <map_fragment>', '#include <map_fragment>\n' + FALBEDO).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FROUGH).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FNORMAL).replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + FLIGHT).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FAO);
  };
  m.onBeforeCompile = mine; const key = 'coat' + (shell ? 1 : 0); m.customProgramCacheKey = () => key;
  if (patchMaterial) {
    patchMaterial(m); const theirs = m.onBeforeCompile; // whether or not the world's patch calls the previous hook, both run exactly once
    if (theirs !== mine) { m.onBeforeCompile = (s, r) => { ran = false; theirs.call(m, s, r); if (!ran) mine(s, r); }; const k2 = m.customProgramCacheKey; m.customProgramCacheKey = () => { const k = k2.call(m); return k.includes(key) ? k : k + key; }; }
  }
  return m;
}

/** Silhouette for "see through" highlights: a glow drawn over everything. */
export function outlineMaterial(uniforms) {
  return new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...uniforms, uOutline: { value: new THREE.Color(1, 0.4, 0.1) }, uPx: { value: 0.01 } },
    vertexShader: `#include <common>\n#include <skinning_pars_vertex>\nattribute vec4 aCoat; uniform float uFurLen, uPx; varying float vR; void main(){ vec3 objectNormal = normal, transformed = position;\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <skinning_vertex>\nvec3 n = normalize(objectNormal); vec4 mv = modelViewMatrix * vec4(transformed + n * (uFurLen * aCoat.x * .6 - uPx * modelViewMatrix[3].z * .0), 1.); mv.xyz += normalize(normalMatrix * n) * uPx * -mv.z; vR = 1. - abs(dot(normalize(normalMatrix * n), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uOutline; varying float vR; void main(){ gl_FragColor = vec4(uOutline * (.10 + 1.1 * pow(clamp(vR, 0., 1.), 2.2)), 1.);\n#include <colorspace_fragment>\n}` });
}
