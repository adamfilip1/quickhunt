// Textures, materials and the reflection environment shared by everything in src/sniper.
// One "surface" material covers steel, anodised aluminium, brass, horn, rubber, leather and cloth: what a triangle is made of is painted
// per vertex by the modelling kit (geom.js: aCol = colour + occlusion, aSurf = roughness, metalness, wear, kind).
import * as THREE from 'three';
import { SKIN_GLSL, skinTime } from '../shop/skins.js';

const DIR = new URL('../../assets/sniper/', import.meta.url).href;
let cache = null;
/** Load (once) all textures of the module. The textures are usable at once and fill in as they arrive; `ready` resolves when all are there. */
export function sniperTextures() {
  if (cache) return cache;
  const L = new THREE.TextureLoader(), wait = [];
  const get = (name, { srgb = false, repeat = true, aniso = 8 } = {}) => { let done; wait.push(new Promise(r => { done = r; })); const t = L.load(DIR + name, () => done(true), undefined, () => { console.warn('Texture missing: ' + name); done(false); }); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t; };
  cache = { stock: get('stock.webp', { srgb: true, repeat: false, aniso: 16 }), stockM: get('stock_m.webp', { repeat: false }), metal: get('metal.webp'), grain: get('grain.webp'), wood: get('wood.webp', { srgb: true }), woodN: get('wood_n.webp'), cloth: get('cloth.webp', { srgb: true }), lens: get('lens.webp'), puff: get('puff.webp', { repeat: false }) };
  cache.stock.wrapT = cache.stockM.wrapT = THREE.RepeatWrapping; cache.ready = Promise.all(wait); return cache;
}
let aoCache = null;
/** Baked occlusion of the rifle (assets/sniper/rifle_ao.json), or null when it cannot be read. */
export function rifleAO() { return aoCache ||= fetch(DIR + 'rifle_ao.json').then(r => r.ok ? r.json() : null).catch(() => null); }

// ---------------------------------------------------------------------------------------------------------------- shader pieces
const NOISE = /* glsl */`
float sn_h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float sn_n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(sn_h(i), sn_h(i + vec2(1, 0)), f.x), mix(sn_h(i + vec2(0, 1)), sn_h(i + vec2(1, 1)), f.x), f.y); }
float sn_f(vec2 p){ float a = 0., g = .5; for (int i = 0; i < 4; i++) { a += g * sn_n(p); p = p * 2.03 + 17.1; g *= .5; } return a; }`;
export const GLSL_NOISE = NOISE;
const BUMP = /* glsl */`
vec3 sn_bump(vec3 P, vec3 N, vec2 dh){ vec3 sx = dFdx(P), sy = dFdy(P), r1 = cross(sy, N), r2 = cross(N, sx); float d = dot(sx, r1); d *= gl_FrontFacing ? 1. : -1.; vec3 g = sign(d) * (dh.x * r1 + dh.y * r2); return normalize(abs(d) * N - g); }`;
// Light that finds its way through roof boards, net and branches: soft moving patches. Only for things in the shooter's hands.
const DAPPLE = /* glsl */`
uniform float uSunAmt, uSnTime; uniform vec3 uSunL;
float sn_sun(vec3 w){ vec3 a = normalize(cross(uSunL, vec3(0., 1., .01))), b = cross(a, uSunL); vec2 p = vec2(dot(w, a), dot(w, b)) * 5.2; float s = sn_f(p + vec2(uSnTime * .05, sin(uSnTime * .31) * .22)); return uSunAmt * smoothstep(.40, .62, s); }`;
const lightsWithSun = () => THREE.ShaderChunk.lights_fragment_begin.replaceAll('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sn_sunv;');
const AO = /* glsl */`
reflectedLight.indirectDiffuse *= sn_ao; float sn_nv = saturate(dot(geometryNormal, geometryViewDir)); reflectedLight.indirectSpecular *= saturate(pow(sn_nv + sn_ao, exp2(-16. * material.roughness - 1.)) - 1. + sn_ao); reflectedLight.directDiffuse *= mix(1., sn_ao, .55); reflectedLight.directSpecular *= smoothstep(.0, .55, sn_ao);`;

/** Uniforms that all materials of one user (view, bullet cam...) share. */
export function sharedUniforms() { return { uSunAmt: { value: 0.85 }, uSnTime: { value: 0 }, uSunL: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() }, uRush: { value: 0 }, uRushX: { value: 0 }, uSkin: { value: 0 }, uSkinT: skinTime, uGlow: { value: 1 } }; }

/**
 * The all-round material. held: lit by dappled sun instead of the world's shadow maps (view model, bullet).
 * rush: reflections of passing trees slide along the part (bullet in flight).
 */
export function surfaceMaterial({ tex = sniperTextures(), env = null, envI = 1, U = sharedUniforms(), held = true, rush = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 1, envMap: env, envMapIntensity: envI }); m.name = 'sniper-surface';
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, { tMetal: { value: tex.metal }, tGrain: { value: tex.grain }, tCloth: { value: tex.cloth } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol, aSurf; varying vec4 vCol, vSurf; varying vec2 vM; varying vec3 vW, vO, vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCol = aCol; vSurf = aSurf; vM = uv; vO = position; vOn = normal; vW = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vCol, vSurf; varying vec2 vM; varying vec3 vW, vO, vOn; uniform sampler2D tMetal, tGrain, tCloth; uniform float uRush, uRushX;
      ${NOISE}${BUMP}${DAPPLE}${SKIN_GLSL}
      float sn_ao, sn_sunv; int sn_k; vec3 sn_tx;
      float sn_height(vec2 u){ // metres
        if (sn_k == 3) return texture2D(tGrain, u / .034).g * .00016;
        if (sn_k == 4) return texture2D(tGrain, u / .018).g * .00007;
        if (sn_k == 7 || sn_k == 8) return texture2D(tGrain, u / .05).b * .0004;
        if (sn_k == 6) return texture2D(tGrain, u / .09).r * .000015;
        vec3 t = texture2D(tMetal, u / .085).rgb; return t.b * .0000085 - t.r * .0000045; }`)
      .replace('#include <color_fragment>', `
        vec3 base = vCol.rgb * vCol.rgb; sn_ao = vCol.a; sn_k = int(vSurf.w * 255. + .5); float rgh = vSurf.x, met = vSurf.y, wear = vSurf.z; sn_tx = texture2D(tMetal, vM / .085).rgb; float big = texture2D(tMetal, vM / .31 + .37).g;
        if (sn_k == 0 || sn_k == 1 || sn_k == 5) {
          // handling marks and hairlines, bright steel where bluing or anodising has been rubbed off the edges
          rgh = clamp(rgh + (sn_tx.g - .5) * .34 + (big - .5) * .22 - sn_tx.r * .06, .07, 1.);
          float edge = wear * smoothstep(.50, .72, sn_tx.g * .42 + sn_n(vM * 900.) * .3 + sn_n(vM * 160.) * .4 + wear * .06), line = sn_tx.r * sn_tx.r * .5; vec3 steel = met > .6 ? vec3(.46, .45, .44) : vec3(.30, .30, .31);
          if (base.r < .2) { base *= 1.5; base = mix(base, steel, clamp(edge * .62 + line * .38, 0., 1.)); met = mix(met, 1., clamp(edge, 0., 1.)); rgh = mix(rgh, .34, edge * .7); base *= mix(vec3(1.), vec3(.92, .98, 1.16), (1. - edge) * step(.6, met) * .8); }
          else base *= .86 + .22 * big;
          if (sn_k == 5) { base = mix(base, base * vec3(.80, .58, .46), smoothstep(.45, .75, big) * .5); }
        } else if (sn_k == 3) { float g = texture2D(tGrain, vM / .034).g, c = sn_f(vM * 38.); base *= .62 + .55 * c + .20 * g; base = mix(base, vec3(.20, .105, .05), smoothstep(.62, .80, c) * .35); rgh = clamp(.58 + .22 * (1. - g) - .22 * smoothstep(.4, .7, c), .2, 1.); }
        else if (sn_k == 6) { base *= .7 + .9 * sn_f(vM * vec2(26., 160.)); base += vec3(.05, .032, .016) * smoothstep(.55, .75, sn_f(vM * vec2(18., 90.) + 4.)); rgh = clamp(rgh + (sn_tx.g - .5) * .25, .08, 1.); }
        else if (sn_k == 7) { base = texture2D(tCloth, vec2(.5, .5) + fract(vM / .42) * .5 * .994 + .0015).rgb * (.65 + .7 * base.g); rgh = .92; }
        else if (sn_k == 8) { base *= .72 + .5 * texture2D(tGrain, vM / .05).b * (.7 + .6 * sn_f(vM * 60.)); rgh = .95; }
        else if (sn_k == 4) { rgh = clamp(rgh - .16 * smoothstep(.45, .7, big), .3, 1.); base *= .8 + .5 * big; }
        if (uSkin > 0 && sn_k != 7 && sn_k != 9 && (uSkin == 14 || sn_k != 1 && sn_k != 5)) { sk_nv = normalize(vNormal); base = skinAt(vO, normalize(vOn), base, rgh, met); }
        diffuseColor.rgb = base;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rgh;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = met;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sk_glow * uGlow;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 dx = dFdx(vM), dy = dFdy(vM); float h0 = sn_height(vM); normal = sn_bump(-vViewPosition, normal, vec2(sn_height(vM + dx) - h0, sn_height(vM + dy) - h0)); }
        if (sn_k == 1) { // engine turning on the bolt: overlapping polished discs, each with its own bow-tie of light
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vM), s1 = dFdy(vM); vec3 T = normalize(q0 * s1.y - q1 * s0.y), B = normalize(q1 * s0.x - q0 * s1.x);
          vec2 p = vM / vec2(.0031, .0040); float hit = 0.; vec2 dir = vec2(1, 0); float rr = 0.;
          for (int i = 1; i >= -1; i--) { float ci = floor(p.x) + float(i); float off = mod(ci, 2.) * .5; vec2 c = vec2(ci + .5, floor(p.y - off) + .5 + off); vec2 e = (p - c) * vec2(.0031, .0040); float r = length(e); if (hit < .5 && r < .00245) { hit = 1.; dir = e / max(r, 1e-6); rr = r / .00245; } }
          vec3 V = normalize(vViewPosition), H = normalize(V + normalize((viewMatrix * vec4(uSunL + vec3(0., .6, 0.), 0.)).xyz)); vec2 ht = normalize(vec2(dot(H, T), dot(H, B)) + 1e-5); float a = abs(dot(dir, ht)); float bow = .42 + 1.05 * pow(a, 5.) + .25 * pow(1. - a, 4.);
          diffuseColor.rgb *= mix(.8, bow * (.86 + .14 * sin(rr * 40.)), hit); normal = normalize(normal + (T * dir.x + B * dir.y) * .07 * hit); }
        sn_sunv = ${held ? 'sn_sun(vW)' : '1.'};`)
      .replace('#include <lights_fragment_begin>', held ? lightsWithSun() : '#include <lights_fragment_begin>')
      .replace('#include <aomap_fragment>', AO + (rush ? /* glsl */`
        if (uRush > 0.) { vec3 rv = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix); float az = atan(rv.x, rv.z), k = smoothstep(-.35, .1, rv.y) * smoothstep(.75, .25, rv.y); // trunks of the forest rushing by, seen in the copper
          float bars = smoothstep(.50, .62, sn_n(vec2(az * 9. + uRushX * 2.3, 3.1))) * .8 + smoothstep(.55, .7, sn_n(vec2(az * 21. + uRushX * 5.1, 8.7))) * .5; reflectedLight.indirectSpecular *= mix(1., 1. - .72 * clamp(bars, 0., 1.), k * uRush); }` : ''));
  };
  m.customProgramCacheKey = () => 'sn-surface' + held + rush; return m;
}

/** Oiled walnut with cut checkering: the stock. */
export function stockMaterial({ tex = sniperTextures(), env = null, envI = 1, U = sharedUniforms() } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0, envMap: env, envMapIntensity: envI, clearcoat: 0.35, clearcoatRoughness: 0.28, specularIntensity: 0.8 }); m.name = 'sniper-stock';
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, { tStock: { value: tex.stock }, tStockM: { value: tex.stockM }, tGrain: { value: tex.grain } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol; attribute vec2 uv1; varying float vAo; varying vec2 vM, vS; varying vec3 vW, vO, vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo = aCol.a; vM = uv; vS = uv1; vO = position; vOn = normal; vW = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying float vAo; varying vec2 vM, vS; varying vec3 vW, vO, vOn; uniform sampler2D tStock, tStockM, tGrain; ${NOISE}${BUMP}${DAPPLE}${SKIN_GLSL}
      float sn_ao, sn_sunv, sn_chk; vec3 sn_m;
      vec2 sn_dia(vec2 u){ vec2 d = vec2(u.x * .52 + u.y, u.x * .52 - u.y) / .00150; return abs(fract(d) - .5) * 2.; } // 1 on the ridge... 0 in the groove
      float sn_height(vec2 u){ float w = texture2D(tGrain, u / .055).r * .00006; vec2 d = sn_dia(u); float fade = 1. - smoothstep(.25, .8, length(fwidth(vM)) / .0015); return w + sn_chk * fade * (min(1. - d.x, 1. - d.y) * .00052) + sn_m.b * .00016; }`)
      .replace('#include <color_fragment>', `
        sn_m = texture2D(tStockM, vS).rgb; sn_chk = smoothstep(.35, .75, sn_m.r); sn_ao = vAo; vec3 base = texture2D(tStock, vS).rgb; float pore = texture2D(tGrain, vM / .055).r;
        base *= mix(1., smoothstep(.1, .8, pore) * .42 + .66, .8); vec2 dd = sn_dia(vM); float grv = 1. - smoothstep(.0, .42, min(1. - dd.x, 1. - dd.y)); base *= 1. - .5 * grv * sn_chk; base = pow(base, vec3(1.08)) * .92;
        float rgh = clamp(.60 - .34 * sn_m.g + .22 * (1. - pore) + .16 * sn_chk, .16, 1.), met = 0.; if (uSkin > 0) { sk_nv = normalize(vNormal); base = skinAt(vO, normalize(vOn), base, rgh, met); sn_chk *= .35; } diffuseColor.rgb = base;`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = met;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sk_glow * uGlow;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rgh;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 dx = dFdx(vM), dy = dFdy(vM); float h0 = sn_height(vM); normal = sn_bump(-vViewPosition, normal, vec2(sn_height(vM + dx) - h0, sn_height(vM + dy) - h0)); } sn_sunv = sn_sun(vW);`)
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nclearcoatNormal = normalize(mix(clearcoatNormal, normal, .55));')
      .replace('#include <lights_fragment_begin>', lightsWithSun()).replace('#include <aomap_fragment>', AO + '\nclearcoatSpecularIndirect *= sn_ao; clearcoatSpecularDirect *= smoothstep(0., .5, sn_ao) * (1. - .7 * sn_chk);');
  };
  m.customProgramCacheKey = () => 'sn-stock'; return m;
}

/**
 * Coated glass. eyepiece: also shows the exit pupil, the little bright disc floating in the ocular that swells to fill it when the eye comes to the right spot.
 * uEye = eye position in the scope's frame (x, y across, z = distance behind the lens), metres.
 */
export function lensMaterial({ tex = sniperTextures(), env = null, envI = 1, U = sharedUniforms(), eyepiece = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.04, metalness: 0, envMap: env, envMapIntensity: envI }); m.name = 'sniper-lens'; m.userData.eye = { value: new THREE.Vector3(0, 0, 0.5) }; m.userData.pupil = { value: new THREE.Vector4(0.0055, 0.088, 6, 0) }; m.userData.sky = { value: new THREE.Color(0.62, 0.72, 0.85) }; m.userData.wood = { value: new THREE.Color(0.10, 0.12, 0.05) };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, { tLens: { value: tex.lens }, uEye: m.userData.eye, uPupil: m.userData.pupil, uSky: m.userData.sky, uWood: m.userData.wood });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vL; varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = uv; vP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vL; varying vec3 vP; uniform sampler2D tLens; uniform vec3 uEye, uSky, uWood; uniform vec4 uPupil; ${NOISE}`)
      .replace('#include <roughnessmap_fragment>', 'vec3 dirt = texture2D(tLens, vL * .42 + .5).rgb; float roughnessFactor = clamp(.03 + .10 * smoothstep(.45, .8, dirt.g) + dirt.r * .4, .02, 1.);')
      .replace('#include <opaque_fragment>', `
        float nv = saturate(dot(normal, normalize(vViewPosition))), rim = smoothstep(.80, 1., length(vL));
        // anti-reflection coating: green to magenta to violet with the angle; the inner surfaces give a second, weaker, flipped reflection
        vec3 coat = mix(vec3(.62, .34, 1.15), mix(vec3(.18, .95, .62), vec3(1.05, .38, .72), smoothstep(.55, .92, nv)), smoothstep(.12, .5, nv)); vec3 sp = totalSpecular; float lum = dot(sp, vec3(.3, .5, .2));
        vec3 inner = vec3(0.);
        #ifdef USE_ENVMAP
        { vec3 n2 = normalize(vec3(-normal.xy * 2.4, normal.z)); vec3 r2 = inverseTransformDirection(reflect(-normalize(vViewPosition), n2), viewMatrix); inner = textureCubeUV(envMap, envMapRotation * r2, .12).rgb * envMapIntensity * .030 * coat.brg; }
        #endif
        outgoingLight = lum * coat * 1.35 + sp * .25 + inner + dirt.r * .02 * uSky + vec3(.002, .003, .004); outgoingLight *= 1. - rim * .85;
        ${eyepiece ? `{ vec2 p = vP.xy, o = uEye.xy; float D = max(uEye.z, .02); vec2 q = p + (o - p) * (uPupil.y / D); float soft = .0010 + .010 * abs(1. - uPupil.y / D); float v = 1. - smoothstep(uPupil.x - soft, uPupil.x + soft * .7, length(q));
          vec2 a = (p - o) / D * uPupil.z * .22; float hz = a.y + .05 + .05 * sn_n(vec2(a.x * 26., 1.)); vec3 img = mix(uWood * (.6 + .9 * sn_n(a * 34.)), uSky, smoothstep(.02, .10, hz)); img = mix(img, mix(uWood, uSky, .4), .25); outgoingLight += img * v * (1. - rim); }` : ''}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'sn-lens' + eyepiece; return m;
}

export function decalMaterial({ env = null, envI = 1 } = {}) { return new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.55, metalness: 0.1, envMap: env, envMapIntensity: envI, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); }

// ---------------------------------------------------------------------------------------------------------------- reflections
let lastRenderer = null;
/** The renderer the module was last used with: createBulletCam() is not given one by the contract. */
export const knownRenderer = () => lastRenderer;
/**
 * A small forest to reflect: sky with clouds, a ragged tree line, brown floor. nest: also the dark roof and back wall of the high seat overhead.
 * yaw: which way the nest faces (world). Returns a PMREM render target in the world frame; use .texture as envMap.
 */
export function makeEnv(renderer, { sunDir = { x: 0.5, y: 0.6, z: 0.3 }, nest = false, yaw = 0 } = {}) {
  const g = new THREE.SphereGeometry(10, 48, 32), mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { s: { value: new THREE.Vector3(sunDir.x, sunDir.y, sunDir.z).normalize() }, uYaw: { value: yaw } }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 s; uniform float uYaw; ${NOISE}
      void main(){ vec3 v = normalize(d); float el = asin(clamp(v.y, -1., 1.)), az = atan(v.x, v.z); float ds = max(0., dot(v, s));
        vec3 sky = mix(vec3(1.25, 1.20, 1.10), vec3(.34, .52, .86), pow(clamp(el / 1.2, 0., 1.), .55)); vec2 cp = v.xz / max(.12, v.y + .12) * 1.4; sky = mix(sky, vec3(1.55, 1.5, 1.42), smoothstep(.48, .75, sn_f(cp + 3.)) * .75 * smoothstep(.05, .3, el)); sky += vec3(1.5, 1.05, .6) * (pow(ds, 12.) * .7 + pow(ds, 90.) * 3.5);
        float tl = .30 + .16 * sn_f(vec2(az * 3., 2.)) + .13 * sn_n(vec2(az * 26., 5.)) * sn_n(vec2(az * 9., 1.)); vec3 tree = mix(vec3(.030, .042, .018), vec3(.085, .105, .040), sn_f(vec2(az * 22., el * 26.))); tree += vec3(.35, .34, .25) * smoothstep(.70, .82, sn_n(vec2(az * 30., el * 18.))) * smoothstep(-.02, .1, el); tree += vec3(.10, .07, .02) * pow(ds, 4.);
        vec3 col = mix(tree, sky, smoothstep(tl - .02, tl + .03, el)); vec3 gr = mix(vec3(.105, .085, .042), vec3(.06, .072, .025), sn_f(v.xz / max(.08, -v.y) * 1.6)); col = mix(gr, col, smoothstep(-.09, .0, el));
        ${nest ? `{ az = mod(az - uYaw + 3.14159265, 6.2831853) - 3.14159265; float roof = smoothstep(.72, .86, el - .10 * abs(sin(az)) + .06 * cos(az)); vec3 wd = vec3(.050, .036, .023) * (.6 + .8 * sn_n(vec2(v.x / max(.2, v.y) * 7., v.z * 2.))); float slit = smoothstep(.90, .97, fract(v.x / max(.3, v.y) * 3.4)); wd += slit * vec3(1.1, 1.0, .86) * .7; col = mix(col, wd, roof);
          float post = smoothstep(.045, .03, abs(abs(az) - 1.15)) + smoothstep(.05, .035, abs(abs(az) - 2.5)); col = mix(col, vec3(.05, .036, .024), clamp(post, 0., 1.) * step(-.4, el)); col = mix(col, vec3(.13, .098, .062) * (.7 + .6 * sn_n(vec2(v.x, v.z) / max(.1, -v.y) * 3.)), smoothstep(-.16, -.26, el)); }` : ''}
        gl_FragColor = vec4(col, 1.); }` }), scene = new THREE.Scene(); scene.add(new THREE.Mesh(g, mat));
  lastRenderer = renderer; const pm = new THREE.PMREMGenerator(renderer), tm = renderer.toneMapping, au = renderer.autoClear; renderer.toneMapping = THREE.NoToneMapping; const rt = pm.fromScene(scene, 0, 0.1, 50); renderer.toneMapping = tm; renderer.autoClear = au; pm.dispose(); g.dispose(); mat.dispose(); return rt;
}
