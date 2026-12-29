// Full-screen passes that turn the picture into what a shooter sees. Both are plain finalPasses entries {enabled, material}
// (SPEC 4.3: the pipeline sets tInput, uResolution and uTime and runs them on the tone-mapped image).
//  * scope pass: the picture inside a rifle scope - glass, tube, eye shadow, reticle, lead marker, range read-out, dirt, sun flare
//  * eye pass:   what happens to the eye - camel spit, blindfold, blinding flash, muzzle glare
import * as THREE from 'three';
import { GLSL_NOISE } from './materials.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/** Number of spit blobs. */
export const GOO = 12;

// Digits drawn as a seven-segment display, d = 0..9, p in a 1 x 2 box.
const DIGITS = /* glsl */`
float sn_bar(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, e = b - a; float h = clamp(dot(q, e) / dot(e, e), 0., 1.); return length(q - e * h); }
float sn_digit(vec2 p, int d){ if (d < 0) return 9.; int m = d == 0 ? 63 : d == 1 ? 6 : d == 2 ? 91 : d == 3 ? 79 : d == 4 ? 102 : d == 5 ? 109 : d == 6 ? 125 : d == 7 ? 7 : d == 8 ? 127 : 111; float r = 9.;
  if ((m & 1) != 0) r = min(r, sn_bar(p, vec2(.12, 2.), vec2(.88, 2.))); if ((m & 2) != 0) r = min(r, sn_bar(p, vec2(1., 1.88), vec2(1., 1.12))); if ((m & 4) != 0) r = min(r, sn_bar(p, vec2(1., .88), vec2(1., .12))); if ((m & 8) != 0) r = min(r, sn_bar(p, vec2(.12, 0.), vec2(.88, 0.)));
  if ((m & 16) != 0) r = min(r, sn_bar(p, vec2(0., .88), vec2(0., .12))); if ((m & 32) != 0) r = min(r, sn_bar(p, vec2(0., 1.88), vec2(0., 1.12))); if ((m & 64) != 0) r = min(r, sn_bar(p, vec2(.12, 1.), vec2(.88, 1.))); return r; }
float sn_number(vec2 p, float n, float w){ float v = 9.; int k = int(n + .5); float x = p.x; for (int i = 0; i < 4; i++) { if (i > 0 && k == 0) break; v = min(v, sn_digit(vec2(x, p.y), k % 10)); k /= 10; x += w; } return v; }`;

// The world around the tube is far out of focus, so a small picture of it will do: first a quarter of the size, then a wide soft disc. (On a sharp screen the same disc
// at full size cost more than anything else in the frame.) Stored as square roots.
const SMALL_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uTexel, uBand; // uBand: the strip behind the glass, the only part of the forest that was drawn. Beyond it: its mirror image
void main(){ vec3 a = vec3(0.); for (int i = 0; i < 4; i++) { vec2 p = vUv + vec2(i < 2 ? -1. : 1., i == 0 || i == 2 ? -1. : 1.) * uTexel; p.x = p.x < uBand.x ? min(uBand.y, 2. * uBand.x - p.x) : p.x > uBand.y ? max(uBand.x, 2. * uBand.y - p.x) : p.x; vec3 c = texture2D(tInput, p).rgb; a += c * c; } gl_FragColor = vec4(sqrt(a * .25), 1.); }`;
const FAR_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uTexel; uniform vec4 uView;
void main(){ vec3 a = vec3(0.); vec2 k = vec2(uTexel.x / uTexel.y, 1.) * .5 * uView.w; for (int i = 0; i < 36; i++) { float n = float(i) + .5, l = sqrt(n / 36.), t = n * 2.39996; vec3 c = texture2D(tInput, vUv + vec2(cos(t), sin(t)) * l * k).rgb; a += c * c; } gl_FragColor = vec4(sqrt(a / 36.), 1.); }`;

const SCOPE_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tInput, tLens, tFar; uniform vec2 uResolution; uniform float uTime;
uniform vec4 uCircle;   // centre xy, radius (units: half the picture height, y up), 1 = looking through (0 while the rifle is still coming up)
uniform vec4 uPupil;    // eye shadow offset xy, size, softness
uniform vec4 uView;     // half-heights per mil, zoom, darkness outside, blur outside
uniform vec4 uRet;      // reticle opacity, red dot brightness, thermal 0..1, blur of the picture after a shot
uniform vec4 uSun;      // sun position in circle units, strength, -
uniform vec4 uLead;     // lead marker position (circle units), opacity, spin
uniform vec4 uRange;    // range in metres (0 = off), opacity, breath left 0..1, holding 0..1
uniform float uFlash;   // muzzle flash seen through the glass
${GLSL_NOISE}${DIGITS}
vec3 pic(vec2 p){ return texture2D(tInput, vec2(p.x * uResolution.y / uResolution.x, p.y) * .5 + .5).rgb; }
vec3 lin(vec3 c){ return c * c; } // cheap sRGB decode, good enough for blending light
void main(){
  float px = 2. / uResolution.y; vec2 s = (vUv * 2. - 1.) * vec2(uResolution.x / uResolution.y, 1.), d = s - uCircle.xy; float R = uCircle.z, r = length(d) / R, in_ = uCircle.w; vec2 q = d / R;
  float edge = smoothstep(1. + px / R * 1.2, 1. - px / R * 1.2, r); vec3 col = vec3(0.);

  // ---- the world around the tube: the other eye's view, dark and far out of focus
  if (r > .97) {
    vec3 a = uView.w > .002 ? lin(texture2D(tFar, vUv).rgb) : lin(pic(s));
    float far = smoothstep(1.02, 1.75, r); // eyepiece rubber, so close that it is only a soft black ring with a bit of sky on its upper edge
    float ring = 1. - smoothstep(1.0, 1.42, r); vec3 rub = vec3(.0022, .0022, .0025) + vec3(.020, .023, .028) * smoothstep(.1, 1., q.y / r) * smoothstep(1.02, 1.10, r) * (1. - smoothstep(1.12, 1.34, r));
    vec3 o = a * mix(1., mix(.012, .16, far), uView.z); o = mix(o, rub, ring * uView.z); o = mix(o, o * vec3(.82, .93, 1.12), uView.z * .6);
    // inner wall of the ocular catches the rim of the picture
    if (r < 1.056 && in_ > 0.) { float wall = smoothstep(1., 1.006, r) * (1. - smoothstep(1.012, 1.055, r)); vec3 wl = lin(pic(uCircle.xy + q / r * R * (1.94 - r))) * .05; o += wl * wall * in_ * smoothstep(uPupil.z + .3, uPupil.z - .1, length(q - uPupil.xy)); } col = o;
  }
  // ---- through the glass
  if (edge > 0.) {
    vec3 c;
    if (in_ < .5) c = lin(pic(s));
    else {
      float r2 = r * r, bar = 1. + .012 * r2 + .036 * r2 * r2; vec2 b = q * bar; float ca = .0012 * r2 + .0052 * r2 * r2 * r2; vec2 C = uCircle.xy; float bl = (.0025 + uRet.w * .020) * smoothstep(.55, 1., r) + uRet.w * .012;
      vec3 mid = lin(pic(C + b * R)); c = vec3(lin(pic(C + b * R * (1. - ca))).r, mid.g, lin(pic(C + b * R * (1. + ca))).b);
      if (bl > .0006) { vec3 e = vec3(0.); for (int i = 0; i < 5; i++) { float t = float(i) * 1.2566 + r * 9.; e += lin(pic(C + (b + vec2(cos(t), sin(t)) * bl) * R)); } c = max(c + (e * .2 - mid) * smoothstep(.0006, .004, bl), 0.); } // soft towards the rim, more so after a shot
      c = mix(c, vec3(dot(c, vec3(.3, .59, .11))), -.06) * vec3(.985, 1.0, .965); c *= 1. - .16 * r2 * r2;
      vec2 m = q * R / uView.x; // position in mils (thousandths)
      float pm = px / uView.x;  // one pixel in mils
      float th = uRet.z;
      // ---- German no. 4 reticle etched on glass: three heavy posts, hairlines with a mil scale, a dot that lights up
      float P = R * .50 / uView.x, hw = max(.010 * R / uView.x, 1.6 * pm), hair = max(.055, .62 * pm); vec2 am = abs(m); float ink = 0.;
      #define AA(x, w) (1. - smoothstep((w) - .55 * pm, (w) + .55 * pm, x))
      float gap = max(.55, 3.4 * pm); if (th < .5) {
        float hx = AA(am.y, hair) * step(gap, am.x), hy = AA(am.x, hair) * step(gap, am.y); ink = max(hx, hy);
        float postx = AA(am.y, hw) * smoothstep(P - pm, P + pm, am.x), posty = AA(am.x, hw) * smoothstep(P - pm, P + pm, -m.y); ink = max(ink, max(postx, posty));
        float s1 = smoothstep(4.5, 9., 1. / pm), s5 = smoothstep(1.4, 2.6, 1. / pm); vec2 n1 = floor(am + .5), n5 = floor(am / 5. + .5) * 5.;
        float t1 = .30, t5 = .62, t10 = 1.; float kx = mod(n5.x, 10.) < .5 ? t10 : t5, ky = mod(n5.y, 10.) < .5 ? t10 : t5;
        ink = max(ink, s1 * AA(abs(am.x - n1.x), hair) * AA(am.y, t1) * step(.5, n1.x) * step(am.x, P)); ink = max(ink, s1 * AA(abs(am.y - n1.y), hair) * AA(am.x, t1) * step(.5, n1.y) * step(am.y, P));
        ink = max(ink, s5 * AA(abs(am.x - n5.x), hair) * AA(am.y, kx) * step(4., n5.x) * step(am.x, P)); ink = max(ink, s5 * AA(abs(am.y - n5.y), hair) * AA(am.x, ky) * step(4., n5.y) * step(am.y, P));
        // a hair of light along the etched edge
        float glint = AA(abs(m.y - hair * 2.2), hair) * step(gap, am.x) * step(am.x, P) + AA(abs(m.y - hw * 1.25), hair) * step(P, am.x); c += c * glint * .10 * uRet.x;
        c = mix(c, c * .035 + vec3(.0006), ink * uRet.x * .96);
        float dr = max(.16, 1.45 * pm), dl = length(m); float dot_ = 1. - smoothstep(dr - .5 * pm, dr + .6 * pm, dl), halo = exp(-dl * dl / (dr * dr * 14.)) * .20 + exp(-dl / (dr * 9.)) * .035; vec3 red = vec3(1., .055, .02); c = mix(c, red * 1.15, dot_ * uRet.y); c += red * halo * uRet.y;
      } else { // ---- thermal: digital sensor, its own white-hot sight
        float g = 1.; vec2 cell = abs(fract(gl_FragCoord.xy / max(2., floor(uResolution.y / 420.))) - .5); c *= 1. - .10 * smoothstep(.30, .5, max(cell.x, cell.y)); c *= .97 + .05 * sin(gl_FragCoord.y * 1.4 + uTime * 9.); c += (sn_h(gl_FragCoord.xy + fract(uTime * 7.) * 100.) - .5) * .018;
        float lw = max(.05, .9 * pm), L = min(P * .62, 9.); float ln = max(AA(am.y, lw) * step(1.0, am.x) * step(am.x, L), AA(am.x, lw) * step(1.0, am.y) * step(am.y, L)); vec2 bx = abs(am - vec2(L * 1.35, L * .95)); float br = max(AA(bx.y, lw) * step(am.x, L * 1.35) * step(L * .95, am.x), AA(bx.x, lw) * step(am.y, L * .95) * step(L * .55, am.y)); float dt = AA(length(m), max(.14, 1.2 * pm)); float o = max(max(ln, br), dt);
        float sh = max(AA(am.y, lw * 2.6) * step(.8, am.x) * step(am.x, L * 1.02), AA(am.x, lw * 2.6) * step(.8, am.y) * step(am.y, L * 1.02)); c *= 1. - .7 * sh; c = mix(c, vec3(1., .96, .86), o); }
      // ---- lead marker: a small amber diamond with a tick to the crosshair, and the range underneath
      if (uLead.z > .01) { vec2 e = (q - uLead.xy) * R / px; float cs = cos(uLead.w), sn = sin(uLead.w); vec2 f = vec2(e.x * cs - e.y * sn, e.x * sn + e.y * cs); float dm = abs(abs(f.x) + abs(f.y) - 9.); float k = (1. - smoothstep(.7, 1.7, dm)) + (1. - smoothstep(1.1, 2., length(e))); float ld = 1. - smoothstep(2., 3.4, dm); c *= 1. - .5 * ld * uLead.z; vec3 am_ = vec3(1., .56, .10);
        vec2 u = uLead.xy, v = -u; float L = length(u), h = clamp(dot(q - u, v) / max(1e-6, L * L), 0., 1.), ds = length(q - u - v * h) * R / px; float dash = step(.5, fract(h * L * R / px / 9.)) * smoothstep(11., 13., h * L * R / px) * smoothstep(.0, .02, L); k = max(k, (1. - smoothstep(.4, 1.3, ds)) * dash * .55); c = mix(c, am_, clamp(k, 0., 1.) * uLead.z); }
      if (uRange.x > .5) { float hgt = .020; vec2 t = (q - vec2(.30, -.335)) / hgt; if (abs(t.x + .8) < 5.6 && abs(t.y - 1.) < 3.) { float v = sn_number(t, uRange.x, 1.62), w = .13, a = px / R / hgt; float ds = 1. - smoothstep(w - a * .5, w + a, v); float gl = exp(-v * v * 3.) * .22; vec2 mm = t - vec2(1.75, 0.); float M = min(min(sn_bar(mm, vec2(0.), vec2(0., .95)), sn_bar(mm, vec2(.42, .0), vec2(.42, .9))), min(sn_bar(mm, vec2(.84, 0.), vec2(.84, .8)), sn_bar(mm, vec2(.05, .95), vec2(.74, .95)))); ds = max(ds, 1. - smoothstep(w * .8 - a * .5, w * .8 + a, M)); c = mix(c, vec3(1., .36, .06), ds * uRange.y); c += vec3(1., .30, .04) * gl * uRange.y * .6; } }
      // ---- glass: dust and grease, more of it when the sun looks in
      vec3 dl = texture2D(tLens, q * .46 + .5).rgb; float glare = uSun.z; c *= 1. - .10 * dl.r - .035 * dl.b; vec3 warm = vec3(1., .86, .62); c += warm * glare * (dl.r * .055 + dl.b * .035 + smoothstep(.35, .9, dl.g) * .030);
      if (glare > .002) { vec2 sp = uSun.xy; float sd = length(q - sp); c += warm * glare * (.34 * exp(-sd * 1.5) + .05); for (int i = 0; i < 5; i++) { float k = float(i), f = -.34 - k * .31 + (i == 2 ? 1.05 : 0.); vec2 g = sp * f; float gr = .05 + .045 * mod(k * 1.7, 2.3), gd = length(q - g); vec3 tint = i == 0 ? vec3(.5, 1., .7) : i == 1 ? vec3(1., .55, .8) : i == 2 ? vec3(.6, .7, 1.) : i == 3 ? vec3(1., .8, .4) : vec3(.55, 1., .95); c += tint * glare * .030 * smoothstep(gr, gr * .86, gd) * (.45 + .55 * smoothstep(gr * .5, gr, gd)); } float arc_ = smoothstep(.90, .985, r) * smoothstep(-.2, .9, dot(q / r, normalize(sp + 1e-4))); c += warm * glare * .16 * arc_; }
      // ---- eye shadow: where the exit pupil leaves the eye
      float e = length(q - uPupil.xy); float sh = 1. - smoothstep(uPupil.z - uPupil.w, uPupil.z + uPupil.w, e); c *= sh; c *= 1. - .9 * smoothstep(.955, 1.0, r) * .7;
      c += vec3(1., .72, .34) * uFlash * (.9 * exp(-pow(length(q - vec2(0., -.75)), 2.) * 2.2) + .10); c += vec3(.001, .0012, .0016);
    }
    col = mix(col, c, edge);
  }
  gl_FragColor = vec4(sqrt(max(col, 0.)) + (sn_h(gl_FragCoord.xy + fract(uTime) * 37.) - .5) / 255., 1.);
}`;

const EYE_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tInput, tCloth, tGrain; uniform vec2 uResolution; uniform float uTime;
uniform float uBlind, uLift, uFlashEye, uAfter, uGooOn, uMuzzle, uShock; uniform vec4 uGoo[${GOO}], uGooB[${GOO}]; uniform vec4 uMask; // uMask: scope circle, w = 1 only inside it
${GLSL_NOISE}
vec3 pic(vec2 p){ return texture2D(tInput, clamp(vec2(p.x * uResolution.y / uResolution.x, p.y) * .5 + .5, .001, .999)).rgb; }
vec3 lin(vec3 c){ return c * c; }
// Spit: blobs with long tails, smoothly merged. Returns thickness.
float goo(vec2 p){ float f = 0.; vec2 w = p + .020 * vec2(sn_n(p * 9.) - .5, sn_n(p * 9. + 7.) - .5); for (int i = 0; i < ${GOO}; i++) { vec4 g = uGoo[i], b = uGooB[i]; if (g.z <= 0.) continue; vec2 d = w - g.xy; float up = clamp(d.y / max(.001, g.w), 0., 1.); float rad = d.y > 0. ? mix(g.z, g.z * .34 + .004, sqrt(up)) : g.z; float x = d.x + b.x * sin(d.y * 11. + b.y) * .012 * up; float y = d.y > 0. ? max(0., d.y - g.w) : d.y * .86; float q = (x * x + y * y) / (rad * rad); f += exp(-q * 1.35) * b.z; } return smoothstep(.30, 1.25, f) * (1. + .22 * min(f, 3.)); }
void main(){
  float asp = uResolution.x / uResolution.y; vec2 s = (vUv * 2. - 1.) * vec2(asp, 1.); vec2 s0 = s; vec3 col; float px = 2. / uResolution.y;
  float shake = uShock; if (shake > .001) s += shake * .010 * vec2(sin(uTime * 91. + s.y * 9.), cos(uTime * 83. + s.x * 7.));
  if (uGooOn > .001 && (uMask.w < .5 || length(s - uMask.xy) < uMask.z)) {
    float e = .006, h = goo(s), hx = goo(s + vec2(e, 0.)) - h, hy = goo(s + vec2(0., e)) - h; float froth = 0.; vec2 fp = s * 34.; // froth: little bubbles, thickest in the middle of the blobs
    vec2 bn = vec2(0.); if (h > .01) { for (int k = 0; k < 2; k++) { vec2 u = fp * (k == 0 ? 1. : 2.3), i = floor(u), f = fract(u); float m = 9.; vec2 mo = vec2(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = vec2(sn_h(i + g), sn_h(i + g + 31.7)); vec2 r = g + o * .9 - f; float dd = dot(r, r); if (dd < m) { m = dd; mo = r; } } float b = smoothstep(.42, .30, sqrt(m)) * step(.42, sn_h(i + 3.)); froth += b * (k == 0 ? .55 : .45); bn += mo * b * .5; } }
    vec3 n = normalize(vec3(-hx, -hy, e * 1.6) + vec3(bn * .35 * smoothstep(.1, .8, h), 0.)); vec2 off = n.xy * .16 * smoothstep(0., .5, h);
    vec3 b = lin(pic(s)); vec3 t = vec3(0.); for (int i = 0; i < 5; i++) { float a = float(i) * 2.399 + 1., l = (.006 + .020 * h) * sqrt(float(i) * .25); t += lin(pic(s - off + vec2(cos(a), sin(a)) * l)); } t *= .2;
    float th = smoothstep(.02, .9, h), bits = smoothstep(.735, .79, sn_n(s * 46. + 3.)) * smoothstep(.35, .8, h), slime = sn_f(s * 5. + 4.); vec3 body = mix(vec3(.62, .66, .40), vec3(.80, .80, .66), froth * .6 + .25 * slime); // cud-green, foamy
    vec3 g = t * mix(vec3(1.), vec3(.80, .86, .46), th) * (1. - .35 * th); g = mix(g, body * (.10 + dot(t, vec3(.333)) * .75 + .06), th * (.42 + .30 * froth)); g = mix(g, vec3(.055, .07, .012), bits * .8);
    vec3 L = normalize(vec3(-.45, .75, .55)); float sp = pow(max(0., dot(reflect(vec3(0., 0., -1.), n), L)), 34.) * 1.3 + pow(max(0., dot(n, normalize(vec3(.5, .5, .5)))), 90.) * .5, fr = pow(1. - n.z, 3.); g += vec3(1., 1., .94) * sp * smoothstep(.02, .3, h) + vec3(.55, .62, .60) * fr * .35 * smoothstep(.02, .3, h); g *= 1. - .30 * smoothstep(.0, .06, h) * smoothstep(.16, .06, h);
    col = mix(b, g, smoothstep(.0, .10, h) * uGooOn);
  } else col = lin(pic(s));

  // ---- blinded by a peacock: burnt-in white, then a purple ghost of the picture
  if (uFlashEye > .001 || uAfter > .001) { float l = dot(col, vec3(.3, .59, .11)); vec2 c = s0 * vec2(.8, 1.); float fan = .88 + .12 * sn_n(vec2(atan(c.y, c.x) * 9., uTime * 2.)); vec3 g = vec3(.32, .20, .52) * (1.05 - l) * (.6 + .4 * exp(-dot(c, c) * 1.3)); col = mix(col, g, uAfter * .66); col = mix(col, vec3(1.0, .985, .93) * 1.25 * fan, clamp(uFlashEye * (1.25 - .25 * length(c)), 0., 1.)); }
  // ---- own muzzle flash lights up the nest for two frames
  col += vec3(1., .66, .28) * uMuzzle * (.05 + .30 * exp(-dot(s0 - vec2(.16, -.42), s0 - vec2(.16, -.42)) * 2.6));

  // ---- blindfold: folded dark cloth against the eyes. Light only comes through the gaps of the weave, and a little under the nose
  if (uBlind > .001) {
    float lift = uLift * (2.75 + .35 * s0.x * s0.x), y = s0.y - lift + .10 * sin(s0.x * 1.7 + .6) * uLift; float sag = -1.06 + .10 * s0.x * s0.x - .16 * exp(-s0.x * s0.x * 9.) * -1.; // lower hem, raised by the bridge of the nose
    float hem = smoothstep(sag - .10, sag + .13, y); vec3 am = vec3(0.); for (int i = 0; i < 9; i++) { float a = float(i) * 2.399, l = .10 + .42 * sqrt(float(i) / 9.); am += lin(pic(s0 * .85 + vec2(cos(a), sin(a)) * l)); } am /= 9.; am = mix(am, vec3(dot(am, vec3(.333))), .5);
    vec2 c = vec2(s0.x, y); float fold = sn_f(c * vec2(.8, 3.1) + vec2(2., 5. + .5 * s0.x)), crease = pow(1. - abs(sin((y * 2.3 + .55 * sin(s0.x * 1.3 + 1.) + fold * 1.5) * 3.1416)), 6.); vec2 w = (c + .018 * vec2(sn_n(c * 7.), sn_n(c * 7. + 3.)) + vec2(0., .02 * fold)) * 62.; vec2 th = abs(fract(w) - .5) * 2.; vec2 id = floor(w); float ir = sn_h(id), slack = .55 + .45 * sn_n(id * .37);
    float open = smoothstep(.52, .98, th.x) * smoothstep(.52, .98, th.y); float over = mod(id.x + id.y, 2.); float thread = mix(1. - th.x * th.x * .7, 1. - th.y * th.y * .7, over) * (.72 + .28 * sn_n(w * vec2(over > .5 ? 1.2 : 7., over > .5 ? 7. : 1.2)));
    float glow = .55 + .55 * smoothstep(-.9, .9, s0.y); vec3 light = (am * 1.15 + .05) * glow; vec3 cloth = vec3(.030, .026, .030) * (thread * (.55 + .8 * fold)) * (.35 + 1.6 * dot(light, vec3(.4))) * (1. - .55 * crease); cloth += light * vec3(1., .80, .58) * open * (.12 + .55 * ir * slack) * (.5 + .5 * fold) * (1. - .7 * crease); cloth += light * vec3(.9, .55, .36) * .035 * (1. - crease);
    float vg = 1. - .45 * smoothstep(.5, 1.9, length(s0 * vec2(.75, 1.))); cloth *= vg; vec3 under = am * vec3(1.02, .95, .86) * .75; col = mix(uLift > .02 ? mix(under, col, smoothstep(.0, .25, uLift)) : under, cloth, hem * uBlind); col *= 1. - .5 * uBlind * smoothstep(.16, .0, abs(y - sag - .02)) * hem * .6;
  }
  gl_FragColor = vec4(sqrt(max(col, 0.)), 1.);
}`;

const v4 = (a = 0, b = 0, c = 0, d = 0) => ({ value: new THREE.Vector4(a, b, c, d) });
/** Scope look. Push the returned object into pipeline.finalPasses. */
export function createScopePass(tex) {
  const u = { tInput: { value: null }, tFar: { value: null }, uResolution: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, tLens: { value: tex.lens }, uCircle: v4(0, 0, 0.93, 0), uPupil: v4(0, 0, 1.16, 0.12), uView: v4(0.004, 4, 0, 0), uRet: v4(1, 0.9, 0, 0), uSun: v4(), uLead: v4(), uRange: v4(), uFlash: { value: 0 }, uBand: { value: new THREE.Vector2(0, 1) } };
  const step = (name, fragmentShader, more) => ({ div: 4, material: new THREE.ShaderMaterial({ name, uniforms: { tInput: { value: null }, uTexel: { value: new THREE.Vector2() }, ...more }, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }) });
  const pre = { on: () => u.uView.value.w > 0.002, into: u.tFar, steps: [step('scope-small', SMALL_FRAG, { uBand: u.uBand }), step('scope-far', FAR_FRAG, { uView: u.uView })] };
  return { enabled: false, name: 'scope', u, pre, material: new THREE.ShaderMaterial({ name: 'scope-pass', uniforms: u, vertexShader: VERT, fragmentShader: SCOPE_FRAG, depthTest: false, depthWrite: false, toneMapped: false }) };
}
/** Spit, blindfold, flash. */
export function createEyePass(tex) {
  const u = { tInput: { value: null }, uResolution: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, tCloth: { value: tex.cloth }, tGrain: { value: tex.grain }, uBlind: { value: 0 }, uLift: { value: 0 }, uFlashEye: { value: 0 }, uAfter: { value: 0 }, uGooOn: { value: 0 }, uMuzzle: { value: 0 }, uShock: { value: 0 }, uGoo: { value: Array.from({ length: GOO }, () => new THREE.Vector4()) }, uGooB: { value: Array.from({ length: GOO }, () => new THREE.Vector4()) }, uMask: v4(0, 0, 1, 0) };
  return { enabled: false, name: 'eye', u, material: new THREE.ShaderMaterial({ name: 'eye-pass', uniforms: u, vertexShader: VERT, fragmentShader: EYE_FRAG, depthTest: false, depthWrite: false, toneMapped: false }) };
}
