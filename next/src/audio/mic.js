// The hunted player's microphone. Only "a syllable happened, this loud, this high" ever leaves this file:
// the audio itself goes from the microphone into an analyser in this browser and nowhere else. Nothing is recorded, nothing is sent.
import { createDetector } from './detector.js';

/**
 * @param {{ onSyllable?: (e: { loud: number, pitch: number }) => void, onLevel?: (level: number, threshold: number) => void, onState?: (state: string) => void }} [handlers]
 *   loud 0..1; pitch 0.6..1.7 relative to the speaker's own average; level and threshold 0..1 about 20 times a second for a meter;
 *   onState: 'on' | 'off' when the microphone starts, stops or is unplugged
 */
export function createMic({ onSyllable = () => {}, onLevel = () => {}, onState = () => {} } = {}) {
  let ctx = null, stream = null, source = null, analyser = null, timer = 0, detector = null, pending = null, wanted = false, sensitivity = 0.5;
  const safely = f => (...a) => { try { f(...a); } catch (e) { console.error(e); } };

  /**
   * Ask for the microphone and start listening. Call it from a click. Never throws.
   * On a hosted page the browser may answer the first request with a refusal and reload: just offer the button again.
   * @returns {Promise<'on'|'denied'|'missing'|'unavailable'>}
   */
  function start() {
    wanted = true; if (stream) return Promise.resolve('on');
    pending ??= open().catch(() => 'unavailable').finally(() => { pending = null; }); return pending;
  }

  async function open() {
    const devices = globalThis.navigator?.mediaDevices, Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!devices?.getUserMedia || !Ctx) return 'unavailable';
    let s;
    try { s = await devices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } }); }
    catch (e) { const n = e?.name || ''; return /NotAllowed|PermissionDenied|Security/.test(n) ? 'denied' : /NotFound|DevicesNotFound|Overconstrained/.test(n) ? 'missing' : 'unavailable'; }
    if (!wanted) { for (const t of s.getTracks()) t.stop(); return 'unavailable'; }                        // stop() was called while the question was open
    try {
      stream = s; ctx = new Ctx({ latencyHint: 'interactive' }); if (ctx.state !== 'running') ctx.resume().catch(() => {});
      source = ctx.createMediaStreamSource(s); analyser = ctx.createAnalyser(); analyser.smoothingTimeConstant = 0; source.connect(analyser);     // not connected to the speakers
      detector = createDetector({ sampleRate: ctx.sampleRate, sensitivity, onSyllable: safely(onSyllable), onLevel: safely(onLevel) });
      analyser.fftSize = 2 ** Math.ceil(Math.log2(detector.windowSize)); const window_ = new Float32Array(analyser.fftSize); let seen = -1;
      timer = setInterval(() => { const t = ctx?.currentTime ?? 0; if (!stream || t === seen) return; seen = t; analyser.getFloatTimeDomainData(window_); detector.frame(window_, t); }, 16);
      for (const t of s.getTracks()) t.addEventListener('ended', () => { if (stream === s) stop(); });                                            // unplugged
      safely(onState)('on'); return 'on';
    } catch (e) { console.warn('microphone', e); stop(); return 'unavailable'; }
  }

  /** Stop listening and give the microphone back (the browser's recording light goes out). */
  function stop() {
    wanted = false; clearInterval(timer); timer = 0; const was = !!stream;
    for (const t of stream?.getTracks() || []) t.stop(); try { source?.disconnect(); } catch { /* already gone */ } if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
    stream = source = analyser = ctx = detector = null; if (was) safely(onState)('off');
  }

  /** 0 only shouting counts .. 0.5 normal .. 1 a whisper is enough. */
  function setSensitivity(v) { if (!Number.isFinite(v)) return; sensitivity = Math.min(1, Math.max(0, v)); if (detector) detector.sensitivity = sensitivity; }

  return { start, stop, setSensitivity, get active() { return !!stream; } };
}
