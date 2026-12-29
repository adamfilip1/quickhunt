// Finds the syllables in what a microphone hears. Pure JS: numbers in, events out. Runs in Node (tools/audio-mic-test.mjs) and in the browser (mic.js).
// Nothing is stored: every call looks at one short window and keeps a few running averages.
//
// A window only counts as speech when it is (1) clearly louder than the room, (2) periodic, as vocal folds are, and (3) spread evenly over the window.
// Breath fails 2, a key or a mouse button fails 2 and 3. A whisper is breath with an attitude: it only gets through when it is loud and starts abruptly.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const RATE = 12000;            // working sample rate, Hz
const WINDOW = 512;            // 43 ms
const BLOCKS = 8;              // the window is cut into this many pieces to see where its energy sits
const F0_MIN = 75, F0_MAX = 480;

/**
 * @param {{ sampleRate: number, sensitivity?: number, onSyllable?: (e: {loud: number, pitch: number}) => void, onLevel?: (level: number, threshold: number) => void }} options
 */
export function createDetector({ sampleRate, sensitivity = 0.5, onSyllable = () => {}, onLevel = () => {} }) {
  const step = Math.max(1, Math.round(sampleRate / RATE)), rate = sampleRate / step, need = WINDOW * step;
  const x = new Float32Array(WINDOW), lagMin = Math.floor(rate / F0_MAX), lagMax = Math.ceil(rate / F0_MIN), corr = new Float32Array(lagMax + 2);
  const hpK = Math.exp(-2 * Math.PI * 110 / rate), lpK = 1 - Math.exp(-2 * Math.PI * 1000 / rate);
  let floor = -60, learnt = 0, learnSum = 0, learnMin = 0, first = null, last = 0, meterAt = -1;
  let open = false, voicedFrames = 0, quietSince = 0, lastEvent = -9, valley = 0, peak = -99, env = -90, pendingAt = -1, pendingPeak = -99, pendingPitch = 1;
  let speaker = 0, speakerN = 0, lastF0 = 0;                                                    // running mean of log2(f0) of this person
  const history = new Float32Array(8).fill(-90); let hi = 0;

  /** Threshold in dB for the present room and sensitivity. */
  const threshold = () => Math.max(floor + 16 - 14 * sensitivity, -38 - 24 * sensitivity);
  const meter = db => clamp((db + 75) / 65, 0, 1);

  function analyse(samples) {
    // decimate the newest part of the window, remove rumble and offset
    const from = samples.length - need; let px = 0, py = 0, low = 0, eAll = 0, eLow = 0;
    for (let i = 0; i < WINDOW; i++) { let s = 0; for (let k = 0, j = from + i * step; k < step; k++) s += samples[j + k] || 0; s /= step; py = hpK * (py + s - px); px = s; x[i] = py; }
    let top = 0, sq = 0; const size = WINDOW / BLOCKS; let tail = 0;
    for (let b = 0; b < BLOCKS; b++) { let e = 0; for (let i = b * size; i < (b + 1) * size; i++) { const v = x[i]; e += v * v; low += lpK * (v - low); eLow += low * low; } eAll += e; top = Math.max(top, e); sq += e * e; if (b >= BLOCKS - 3) tail += e; }
    const spread = eAll > 0 ? eAll * eAll / (sq * BLOCKS) : 0;                       // 1 = even, 1/8 = everything in one block
    const slow = 10 * Math.log10(eAll / WINDOW + 1e-12), fast = 10 * Math.log10(tail / (3 * size) + 1e-12);
    // periodicity: normalised autocorrelation, with a real dip before its peak (low-pass noise has none)
    const m = WINDOW - lagMax; let clarity = 0, f0 = 0;
    if (slow > -80) {
      let e0 = 1e-12; for (let i = 0; i < m; i++) e0 += x[i] * x[i];
      let best = 0, bestLag = 0, dip = 1, e1 = 1e-12; for (let i = 8; i < m + 8; i++) e1 += x[i] * x[i];
      for (let lag = 8; lag <= lagMax; lag++) { let s = 0; for (let i = 0; i < m; i++) s += x[i] * x[i + lag]; const c = corr[lag] = s / Math.sqrt(e0 * e1); e1 += x[lag + m] * x[lag + m] - x[lag] * x[lag]; if (e1 < 1e-12) e1 = 1e-12; }
      for (let lag = 8; lag <= lagMax; lag++) { const c = corr[lag]; if (c < dip) dip = c; if (lag >= lagMin && c > best && c - dip > 0.35) { best = c; bestLag = lag; } }
      for (let lag = lagMin; lag < bestLag * 0.75; lag++) if (corr[lag] > best * 0.92 && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) { bestLag = lag; break; }  // prefer the shorter period
      clarity = best; f0 = bestLag ? rate / bestLag : 0;
    }
    return { slow, fast, spread, clarity, f0, dark: eAll > 0 ? eLow / eAll : 0 };
  }

  function emit(t) {
    const loud = clamp((pendingPeak - threshold() + 2) / 30, 0.05, 1); pendingAt = -1; lastEvent = t; peak = pendingPeak; valley = env; onSyllable({ loud, pitch: pendingPitch });
  }

  /**
   * Look at the newest window. @param {Float32Array} samples at least 43 ms of audio, newest last @param {number} t time in seconds (about 60 calls a second)
   */
  function frame(samples, t) {
    if (samples.length < need) return;
    if (first === null) { first = t; learnMin = 0; }
    const a = analyse(samples), dt = clamp(t - last, 0.001, 0.1); last = t;
    env += (a.fast - env) * (a.fast > env ? 0.75 : 1 - Math.exp(-dt / 0.045)); history[hi] = env; hi = (hi + 1) & 7;
    const thr = threshold(), voiced = a.clarity > 0.64 && a.spread > 0.5 && a.dark > 0.16;

    // the room: the first second, then slowly. Falls fast, rises slowly, and not at all while somebody speaks
    if (t - first < 1) { learnt++; learnSum += voiced ? Math.min(a.slow, -55) : a.slow; learnMin = Math.min(learnMin, a.slow); floor = clamp((learnSum / learnt + learnMin) / 2 + 1, -85, -36); }
    else if (a.slow < floor) floor += (a.slow - floor) * (1 - Math.exp(-dt / 0.25)); else if (!voiced && !open && a.spread > 0.5) floor = Math.min(floor + (a.slow - floor) * (1 - Math.exp(-dt / 4)), -30);
    floor = Math.max(floor, -85);

    if (voiced && a.fast > thr) { // vocal folds hold their note from one window to the next; hiss that happens to look periodic does not
      const l = Math.log2(a.f0), steady = !lastF0 || Math.abs(l - lastF0) < 0.22; voicedFrames = steady ? voicedFrames + dt : 0; lastF0 = l; if (steady) speaker += (l - speaker) / Math.min(++speakerN, 180);
    } else { voicedFrames = Math.max(0, voicedFrames - dt * 2); if (!voicedFrames) lastF0 = 0; }
    let before = 0; for (let i = 0; i < 8; i++) before = Math.min(before, history[i]);
    const hiss = !voiced && a.slow > thr + 27 - 10 * sensitivity && a.spread > 0.55 && a.dark < 0.75 && env - before > 12;            // a loud whisper
    const on = a.fast > thr && (voiced ? voicedFrames > 0.03 + 0.035 * clamp(1 - (a.fast - thr) / 9, 0, 1) : hiss);              // the closer to the threshold, the longer it has to hold

    if (!open) { if (on) { open = true; quietSince = t; valley = env; if (t - lastEvent > 0.09) begin(t, a); } }
    else {
      if (a.fast > thr - 4 && (voiced || a.clarity > 0.45 || hiss)) quietSince = t; else if (t - quietSince > 0.07) { open = false; voicedFrames = 0; if (pendingAt >= 0) emit(t); }
      if (open && pendingAt < 0) {
        valley = Math.min(valley, env); const since = t - lastEvent;
        if (env > thr && voiced && ((since > 0.115 && env > valley + 3.2) || since > 0.25)) begin(t, a);                                      // next syllable, or a vowel that goes on and on
      }
    }
    if (pendingAt >= 0) { if (env > pendingPeak) pendingPeak = env; if (voiced) pendingPitch = pitchOf(a.f0); if (t - pendingAt > 0.028) emit(t); }
    if (t - meterAt >= 0.048) { meterAt = t; onLevel(meter(Math.max(env, a.slow)), meter(thr)); }
  }
  function pitchOf(f0) { return speakerN < 4 ? 1 : clamp(2 ** (Math.log2(f0) - speaker), 0.6, 1.7); }
  function begin(t, a) { pendingAt = t; pendingPeak = env; pendingPitch = a.f0 && a.clarity > 0.6 ? pitchOf(a.f0) : 1; }

  return {
    frame, analyse, windowSize: need,
    set sensitivity(v) { if (Number.isFinite(v)) sensitivity = clamp(v, 0, 1); }, get sensitivity() { return sensitivity; },
    get floor() { return floor; }, get threshold() { return threshold(); },
  };
}
