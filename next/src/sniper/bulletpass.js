// Final pass of the bullet cam: rushing-air blur, shock cone and heat haze around the bullet, ripple at the impact, letterbox,
// and the crisp measured line with its label (drawn here so that nothing essential depends on the DOM).
import * as THREE from 'three';
import { GLSL_NOISE } from './materials.js';

const FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tInput, tLabel; uniform vec2 uResolution; uniform float uTime, uSpeed, uShock, uHeat, uBars, uWhite;
uniform vec2 uVan; uniform vec3 uTip, uAxis; uniform vec4 uTB, uCam; uniform float uRad; uniform vec4 uRipple; uniform vec4 uLine, uLineS, uLabel; uniform vec3 uTone;
${GLSL_NOISE}
vec2 toUv(vec2 p){ return vec2(p.x * uResolution.y / uResolution.x, p.y) * .5 + .5; }
float seg(vec2 p, vec2 a, vec2 b){ vec2 e = b - a, q = p - a; return length(q - e * clamp(dot(q, e) / max(1e-6, dot(e, e)), 0., 1.)); }
void main(){
  float asp = uResolution.x / uResolution.y, px = 2. / uResolution.y; vec2 s = (vUv * 2. - 1.) * vec2(asp, 1.), p = s; float light = 1.; float body = seg(s, uTB.xy, uTB.zw) - uRad, off = smoothstep(0., .02, body);
  if (uShock > .001) { // Mach cone: where the line of sight grazes the cone the air bends the light most
    vec3 d = normalize(vec3(s * uCam.x, -1.)), co = -uTip; float m = uCam.y, dk = dot(d, uAxis), ck = dot(co, uAxis); float a = dk * dk - m, b = 2. * (dk * ck - m * dot(d, co)), c = ck * ck - m * dot(co, co), D = b * b - 4. * a * c; vec2 g = vec2(dFdx(D), dFdy(D)); float gl = length(g) + 1e-12; float e = D / gl * px; float t = clamp(-b / (2. * (abs(a) < 1e-3 ? 1e-3 : a)), -60., 60.); float al = clamp(dot(d * t - uTip, uAxis), -60., 60.); float w = .010 + .02 * clamp(al * 2., 0., 1.);
    float k = exp(-e * e / (w * w)) * step(0., al) * step(0., t) * exp(-max(al, 0.) * uCam.z) * uShock * off * smoothstep(.006, .05, abs(a)); float wave = sin(e / w * 2.4); p += g / gl * k * .024; light += wave * k * .30; }
  if (uHeat > .001) { vec2 b = uTB.zw, ax = normalize(uTB.zw - uTB.xy + 1e-5); vec2 q = s - b; float al = dot(q, ax), sd = abs(q.x * ax.y - q.y * ax.x), w = uRad * (1.2 + al * 2.2 / max(uRad * 14., .02)) + .01; float k = smoothstep(0., uRad, al) * smoothstep(w, w * .2, sd) * exp(-al * 1.8) * uHeat; p += (vec2(sn_n(s * 46. + uTime * vec2(9., 23.)), sn_n(s * 46. + 9. - uTime * vec2(17., 11.))) - .5) * .030 * k; }
  if (uRipple.w > .001) { vec2 q = s - uRipple.xy; float r = length(q), w = .045 + uRipple.z * .15; float k = sin((r - uRipple.z) / w * 3.1416) * exp(-pow((r - uRipple.z) / w, 2.) * 1.6) * uRipple.w; p -= q / max(r, 1e-3) * k * .028; light += k * .16; }
  vec3 col = texture2D(tInput, toUv(p)).rgb;
  if (uSpeed > .004) { vec2 v = s - uVan; float l = length(v), amt = uSpeed * smoothstep(.10, 1.1, l) * off * smoothstep(.0, .22, body); vec3 a = col * col; float n = 1., j = sn_h(gl_FragCoord.xy + fract(uTime) * 53.); for (int i = 0; i < 11; i++) { float t = (float(i) + j) / 11.; vec2 q = p - v * t * amt * .34; if (seg(q, uTB.xy, uTB.zw) < uRad * 1.25) continue; vec3 c = texture2D(tInput, toUv(q)).rgb; a += c * c; n += 1.; } a /= n; float ca = amt * .012; vec3 r = texture2D(tInput, toUv(p + v * ca)).rgb, b = texture2D(tInput, toUv(p - v * ca)).rgb; a = mix(a, vec3(r.r * r.r, a.g, b.b * b.b), .18 * smoothstep(.6, 1.6, l)); col = sqrt(a); }
  col *= light; col *= 1. - .30 * smoothstep(.75, 2.1, length(s * vec2(.92, 1.15)));
  // ---- measuring line: uLine = both ends, uLineS = progress, opacity, dashed, style (0 dimension line, 1 call-out)
  if (uLineS.y > .001) { vec2 A = uLine.xy, B = mix(uLine.xy, uLine.zw, uLineS.x), e = uLine.zw - uLine.xy; float L = max(length(e), 1e-4); e /= L; vec2 nn = vec2(-e.y, e.x); float d = seg(s, A, B) / px, al = dot(s - A, e), hw = 1.05; if (uLineS.z > .5) d += 9. * step(.55, fract(al / .045));
    float tk = .026, cap = uLineS.w < .5 ? min(seg(s, A - nn * tk, A + nn * tk), uLineS.x > .97 ? seg(s, uLine.zw - nn * tk, uLine.zw + nn * tk) : 9.) / px : 99.;
    float ah = 99.; if (uLineS.w < .5 && L > .12) { ah = min(seg(s, A + e * .004, A + e * .030 + nn * .011), seg(s, A + e * .004, A + e * .030 - nn * .011)); if (uLineS.x > .97) ah = min(ah, min(seg(s, uLine.zw - e * .004, uLine.zw - e * .030 + nn * .011), seg(s, uLine.zw - e * .004, uLine.zw - e * .030 - nn * .011))); ah /= px; }
    float ring = uLineS.w > .5 ? abs(length(s - A) - .034 * (2. - uLineS.x)) / px : 99.; float dd = min(min(d, cap), min(ah, ring)); float sh = exp(-dd * dd / 26.) * .55, ink = 1. - smoothstep(hw, hw + 1.1, dd); col = mix(col, col * .25, sh * uLineS.y); col = mix(col, uTone, ink * uLineS.y); }
  if (uLabel.z > 0.) { vec2 q = (s - uLabel.xy) / vec2(uLabel.z, uLabel.z * .3334) + .5; if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) { vec4 t = texture2D(tLabel, q); col = mix(col, col * .18, t.g * .72 * uLabel.w); col = mix(col, uTone, t.r * uLabel.w); } }
  col = mix(col, vec3(1., .97, .9), uWhite); float bar = 1. - uBars * .128; col *= smoothstep(bar + px, bar, abs(s.y)); gl_FragColor = vec4(col, 1.);
}`;
/** Final pass entry; u = its uniforms. label(big, small) redraws the text. */
export function createBulletPass() {
  const cv = Object.assign(document.createElement('canvas'), { width: 768, height: 256 }), x = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace; let last = '';
  const v = (a = 0, b = 0, c = 0, d = 0) => ({ value: new THREE.Vector4(a, b, c, d) }); const u = { tInput: { value: null }, tLabel: { value: tex }, uResolution: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uSpeed: { value: 0 }, uShock: { value: 0 }, uHeat: { value: 0 }, uBars: { value: 0 }, uWhite: { value: 0 }, uVan: { value: new THREE.Vector2() }, uTip: { value: new THREE.Vector3(0, 0, -1) }, uAxis: { value: new THREE.Vector3(0, 0, -1) }, uTB: v(), uCam: v(0.4, 0.72, 3, 0), uRad: { value: 0.01 }, uRipple: v(), uLine: v(), uLineS: v(), uLabel: v(), uTone: { value: new THREE.Vector3(1, 1, 1) } };
  // red channel = letters, green channel = soft dark halo behind them
  const label = (big, small) => { const k = big + '|' + small; if (k === last) return; last = k; x.globalCompositeOperation = 'source-over'; x.fillStyle = '#000'; x.fillRect(0, 0, 768, 256); x.textAlign = 'center'; x.textBaseline = 'middle'; const draw = c => { x.fillStyle = x.strokeStyle = c; let s = 124; do { x.font = `700 ${s}px "Barlow Condensed", "Roboto Condensed", "Arial Narrow", Arial, sans-serif`; s -= 6; } while (x.measureText(big).width > 700 && s > 40); x.fillText(big, 384, small ? 98 : 128); if (small) { s = 50; do { x.font = `600 ${s}px "Barlow Condensed", "Roboto Condensed", "Arial Narrow", Arial, sans-serif`; s -= 3; } while (x.measureText(small).width > 720 && s > 20); x.fillText(small, 384, 196); } }; x.globalCompositeOperation = 'lighter'; x.filter = 'blur(15px)'; draw('#0f0'); draw('#0f0'); x.filter = 'none'; draw('#f00'); tex.needsUpdate = true; };
  return { enabled: false, name: 'bulletcam', u, label, material: new THREE.ShaderMaterial({ name: 'bullet-pass', uniforms: u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false }), dispose() { tex.dispose(); } };
}
