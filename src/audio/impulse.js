// Impulse responses, generated instead of downloaded. Pure JS (Node-safe): tools/audio/build.py uses the same code to bake the rifle's tail.
// An impulse response is what a place answers to one infinitely short click; a ConvolverNode turns it into the echo of every sound.

const TAU = Math.PI * 2;

/** Small deterministic random generator, 0..1. */
function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** One-pole low-pass whose cut-off falls from f0 to f1 over the length of x (air and leaves swallow the highs of late echoes). */
function darken(x, sampleRate, f0, f1, seconds) {
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    const f = f1 + (f0 - f1) * Math.exp(-3 * i / (seconds * sampleRate));
    y += (1 - Math.exp(-TAU * f / sampleRate)) * (x[i] - y); x[i] = y;
  }
}

/** One-pole high-pass, in place. */
function thin(x, sampleRate, f) {
  const k = 1 - Math.exp(-TAU * f / sampleRate); let y = 0;
  for (let i = 0; i < x.length; i++) { y += k * (x[i] - y); x[i] -= y; }
}

function normalise(channels, energy) {
  let e = 0; for (const c of channels) for (let i = 0; i < c.length; i++) e += c[i] * c[i];
  const g = energy / Math.sqrt(e / channels.length || 1); for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= g;
  return channels;
}

/**
 * The hollow: scattered early reflections from trunks, then distinct echoes thrown back by the wooded rim about 80 m away, then a long soft tail.
 * @returns {Float32Array[]} left and right channel
 */
export function forestImpulse(sampleRate, { seconds = 2.8, rim = 1, tail = 1, seed = 7 } = {}) {
  const n = Math.floor(seconds * sampleRate), out = [];
  const echoes = [[0.235, 0.62], [0.41, 0.55], [0.56, 0.38], [0.83, 0.3], [1.12, 0.17], [1.5, 0.09]]; // [delay s, strength] of the rim
  for (let ch = 0; ch < 2; ch++) {
    const rnd = random(seed + ch * 101), x = new Float32Array(n);
    // trunks: a handful of single clicks that get denser and weaker
    for (let t = 0.018 + rnd() * 0.01; t < 0.32; t += (0.0045 + rnd() * 0.012) * Math.max(0.18, 1 - t * 3)) {
      const i = Math.floor(t * sampleRate); x[i] += (rnd() < 0.5 ? -1 : 1) * (0.35 + 0.65 * rnd()) / (1 + t * 16);
    }
    // rim: each echo is a smear of about a tenth of a second, a little earlier on one side
    for (const [delay, strength] of echoes) {
      const at = delay * (1 + (ch ? 0.035 : -0.02) * (delay > 0.5 ? -1 : 1)), len = 0.05 + delay * 0.09;
      for (let i = Math.floor(at * sampleRate), end = Math.min(n, i + Math.floor(len * 6 * sampleRate)), i0 = i; i < end; i++) {
        const u = (i - i0) / sampleRate / len; x[i] += (rnd() * 2 - 1) * strength * rim * 0.17 * u * Math.exp(1 - u * 1.7);
      }
    }
    // diffuse tail
    for (let i = 0; i < n; i++) { const t = i / sampleRate; x[i] += (rnd() * 2 - 1) * tail * 0.075 * Math.min(1, t / 0.12) * Math.exp(-t * 6.9 / (seconds * 0.95)); }
    darken(x, sampleRate, 11000, 1500, seconds * 0.6); darken(x, sampleRate, 11000, 1100, seconds * 0.5); thin(x, sampleRate, 90);
    for (let i = 0, f = Math.floor(0.15 * sampleRate); i < f; i++) x[n - 1 - i] *= i / f;
    out.push(x);
  }
  return normalise(out, 1);
}

/** The gulag: a tall concrete shaft. Dense, a bit metallic, with a flutter between two walls. */
export function gulagImpulse(sampleRate, { seconds = 2.2, seed = 23 } = {}) {
  const n = Math.floor(seconds * sampleRate), out = [];
  for (let ch = 0; ch < 2; ch++) {
    const rnd = random(seed + ch * 77), x = new Float32Array(n);
    for (let t = 0.006 + rnd() * 0.003; t < 0.12; t += 0.002 + rnd() * 0.006) x[Math.floor(t * sampleRate)] += (rnd() < 0.5 ? -1 : 1) * 0.8 / (1 + t * 22);
    for (let k = 1; k < 22; k++) { const i = Math.floor((k * 0.0312 + ch * 0.0021) * sampleRate); if (i < n) x[i] += (k % 2 ? 0.34 : -0.3) * Math.exp(-k * 0.16); }
    for (let i = 0; i < n; i++) { const t = i / sampleRate; x[i] += (rnd() * 2 - 1) * 0.06 * Math.min(1, t / 0.02) * Math.exp(-t * 6.9 / (seconds * 0.9)); }
    for (const [f, g] of [[86, 0.012], [131, 0.01], [212, 0.006]]) for (let i = 0; i < n; i++) { const t = i / sampleRate; x[i] += Math.sin(TAU * f * t + ch) * g * Math.exp(-t * 4.2); }
    darken(x, sampleRate, 8200, 1700, seconds * 0.6); thin(x, sampleRate, 60);
    for (let i = 0, f = Math.floor(0.1 * sampleRate); i < f; i++) x[n - 1 - i] *= i / f;
    out.push(x);
  }
  return normalise(out, 1);
}
