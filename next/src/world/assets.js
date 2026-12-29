// Loads the forest's pictures and meshes and prepares them on the GPU.
import * as THREE from 'three';

/** Draws one full-screen shader into a target (or the canvas). Shared by the whole world and the pipeline. */
export class Fullscreen {
  constructor() { this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2)); this.mesh = new THREE.Mesh(g, null); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.mesh); }
  render(renderer, material, target = null, layer = 0, mip = 0) { this.mesh.material = material; renderer.setRenderTarget(target, layer, mip); renderer.render(this.scene, this.cam); }
  dispose() { this.mesh.geometry.dispose(); }
}
/** Vertex shader of every full-screen pass. */
export const FSQ_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/** A full-screen ShaderMaterial. */
export const fsq = (fragmentShader, uniforms = {}, extra = {}) => new THREE.ShaderMaterial({ vertexShader: FSQ_VERT, fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

const loader = new THREE.TextureLoader();
/** srgb: colour picture; wrap: repeats; mips off for data. */
export async function loadTexture(url, { srgb = false, wrap = false, aniso = 1, mips = true, flipY = true } = {}) { const t = await loader.loadAsync(url); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.flipY = flipY; t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.needsUpdate = true; return t; }

/** Packs surfaces ("<path>_c.webp" colour, "<path>_d.webp" normal x | normal y | height) into two array textures:
 *  color: rgb albedo, a height;  detail: rg normal, b roughness, a cavity. layers: [{ path, rough, bump, gain:[r,g,b] }] */
export async function packSurfaces(renderer, fs, base, layers, size, aniso) {
  const files = await Promise.all(layers.map(async l => [await loadTexture(base + l.path + '_c.webp', { srgb: true, wrap: true }), await loadTexture(base + l.path + '_d.webp', { wrap: true })]));
  const mk = srgb => { const rt = new THREE.WebGLArrayRenderTarget(size, size, layers.length, { depthBuffer: false, type: THREE.UnsignedByteType }); const t = rt.texture; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = srgb ? aniso : Math.max(1, aniso / 4); /* bumps seen at a flat angle may be a little softer, nobody can tell, and it is a sixth of what the ground costs */ t.generateMipmaps = false; return rt; };
  const color = mk(true), detail = mk(false), u = { tC: { value: null }, tD: { value: null }, uL: { value: new THREE.Vector4() }, uG: { value: new THREE.Vector3(1, 1, 1) } };
  const strip = 'uniform sampler2D tC, tD; uniform vec4 uL; uniform vec3 uG; float st(float k, vec2 uv, float lod) { return textureLod(tD, vec2((clamp(uv.x, .001, .999) + k) / 3., uv.y), lod).g; }\n';
  const mc = fsq(strip + 'void main() { gl_FragColor = vec4(texture2D(tC, vUv).rgb * uG, st(2., vUv, 0.)); }', u), md = fsq(strip + 'void main() { float h = st(2., vUv, 0.), b = (st(2., vUv, 5.) + st(2., vUv, 3.)) * .5; vec2 n = (vec2(st(0., vUv, 0.), st(1., vUv, 0.)) * 2. - 1.) * uL.y; gl_FragColor = vec4(n * .5 + .5, clamp(uL.x + (h - .5) * uL.z, .05, 1.), clamp(.80 + (h - b) * 2.4, .15, 1.)); }', u);
  for (let i = 0; i < layers.length; i++) { const l = layers[i], last = i === layers.length - 1; u.tC.value = files[i][0]; u.tD.value = files[i][1]; u.uL.value.set(l.rough ?? 0.9, l.bump ?? 1, l.roughVar ?? 0.15, 0); u.uG.value.fromArray(l.gain || [1, 1, 1]); color.texture.generateMipmaps = detail.texture.generateMipmaps = last; fs.render(renderer, mc, color, i); fs.render(renderer, md, detail, i); files[i].forEach(t => t.dispose()); }
  renderer.setRenderTarget(null); mc.dispose(); md.dispose(); return { color, detail, dispose() { color.dispose(); detail.dispose(); } };
}
/** Colour and alpha pictures joined into one texture (kept apart in the files because lossy WebP spoils colour under low alpha). */
export async function packLeaves(renderer, fs, base, aniso) {
  const c = await loadTexture(base + '_c.webp', { srgb: true }), a = await loadTexture(base + '_a.webp'), rt = new THREE.WebGLRenderTarget(c.image.width, c.image.height, { depthBuffer: false, type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: aniso, colorSpace: THREE.SRGBColorSpace });
  const m = fsq('uniform sampler2D tC, tA; void main() { gl_FragColor = vec4(texture2D(tC, vUv).rgb, texture2D(tA, vUv).g); }', { tC: { value: c }, tA: { value: a } }); fs.render(renderer, m, rt); renderer.setRenderTarget(null); m.dispose(); c.dispose(); a.dispose(); return rt;
}

/** Quantised mesh block from the JSON files (see tools/world_mesh.py) -> BufferGeometry. */
export function meshFrom(b) { const n = b.pos.length / 3, p = new Float32Array(n * 3), q = new Float32Array(n * 3), u = new Float32Array(n * 2); for (let i = 0; i < n * 3; i++) { p[i] = b.pos[i] * b.s[i % 3] + b.o[i % 3]; q[i] = b.nor[i] / 127; } for (let i = 0; i < n; i++) { u[i * 2] = b.uv[i * 2] / 65535; u[i * 2 + 1] = 1 - b.uv[i * 2 + 1] / 65535; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(b.idx) : new Uint16Array(b.idx), 1)); return g; }
export async function loadJSON(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }
