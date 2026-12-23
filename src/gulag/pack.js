// Loading and decoding of the compact integer JSON written by tools/gulag_bake_*.py.
import * as THREE from 'three';

const cache = new Map();
/** Fetch JSON once. */
export function loadJSON(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); }).catch(e => { cache.delete(url); throw e; }));
  return cache.get(url);
}
const loader = new THREE.TextureLoader();
/** Fetch a texture once. opt: { srgb, repeat, aniso, flipY } */
export function loadTexture(url, opt = {}) {
  const key = url + JSON.stringify(opt);
  if (!cache.has(key)) cache.set(key, loader.loadAsync(url).then(t => {
    t.colorSpace = opt.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.flipY = !!opt.flipY; t.anisotropy = opt.aniso ?? 4;
    if (opt.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
  }).catch(e => { cache.delete(key); throw e; }));
  return cache.get(key);
}

/** Rows of k numbers stored as differences to the previous row. */
export function undelta(a, k, scale = 1, Out = Float32Array) {
  const o = new Out(a.length), s = new Array(k).fill(0);
  for (let i = 0; i < a.length; i += k) for (let j = 0; j < k; j++) { s[j] += a[i + j]; o[i + j] = s[j] * scale; }
  return o;
}
/** Triangle indices stored as distance to the highest vertex seen so far. */
export function unindex(a, base = 0) {
  const o = new Uint32Array(a.length); let hw = 0;
  for (let i = 0; i < a.length; i++) { const v = hw - a[i]; o[i] = v + base; if (!a[i]) hw++; }
  return o;
}

/** Area-weighted smooth normals. twin = [vertex, partner, ...] joins vertices that were split along texture seams. */
export function smoothNormals(pos, idx, nor, twin, i0 = 0, i1 = idx.length) {
  nor.fill(0);
  for (let i = i0; i < i1; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
    const e = pos[b] - ax, f = pos[b + 1] - ay, g = pos[b + 2] - az, h = pos[c] - ax, k = pos[c + 1] - ay, l = pos[c + 2] - az;
    const x = f * l - g * k, y = g * h - e * l, z = e * k - f * h;
    nor[a] += x; nor[a + 1] += y; nor[a + 2] += z; nor[b] += x; nor[b + 1] += y; nor[b + 2] += z; nor[c] += x; nor[c + 1] += y; nor[c + 2] += z;
  }
  if (twin) {
    for (let i = 0; i < twin.length; i += 2) { const a = twin[i] * 3, b = twin[i + 1] * 3; nor[b] += nor[a]; nor[b + 1] += nor[a + 1]; nor[b + 2] += nor[a + 2]; }
    for (let i = 0; i < twin.length; i += 2) { const a = twin[i] * 3, b = twin[i + 1] * 3; nor[a] = nor[b]; nor[a + 1] = nor[b + 1]; nor[a + 2] = nor[b + 2]; }
  }
  for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
}
