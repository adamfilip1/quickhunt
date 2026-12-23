// The game's sound engine: Web Audio only, no libraries. Contract: SPEC.md 4.8.
//
//   const audio = createAudio();  await audio.unlock();      // from a click
//   audio.listener(cameraPosition, cameraForward);           // every frame
//   audio.play('twig', { at: { x, y, z } });
//
// Signal flow:  sound -> volume -> air (low-pass by distance) -> panner -> [effects | voice volume] -> world (ducked by the bullet cam) -> master -> limiter
//               every world sound also feeds the echo of the hollow (or of the gulag).
// Everything is a silent no-op before unlock(), while the context is suspended, and when a file is missing.
import { NAMES } from './names.js';
import { createBank } from './bank.js';
import { forestImpulse, gulagImpulse } from './impulse.js';
import { scheduleTantrum } from './tantrum.js';

export { createMic } from './mic.js';
export { NAMES } from './names.js';

const NOTHING = Object.freeze({ stop() {}, move() {}, rate() {}, gain() {}, level: () => 0, playing: false });
const CAM_LEVEL = 0.6, ANGER_LEVEL = 0.6;                    // the two loudest things in the game. People listen to each other on Discord meanwhile
const MAX_SOUNDS = 48, MAX_HRTF = 14, SOUND_SPEED = 343, BULLET_SPEED = 640;     // m/s, as in core/config.js
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ramp = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
const rnd = (a, b) => a + Math.random() * (b - a), finite = (v, d) => (Number.isFinite(v) ? v : d);
const point = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

/** Birds and noises the forest makes by itself: [name, group, weight, nearest, farthest, height, volume] */
const FOREST_EXTRAS = [['song', 'songs', 10, 25, 85, 14, 0.5], ['pigeon', 'songs', 1.2, 50, 100, 16, 0.5], ['woodpecker', 'world', 1.6, 45, 110, 12, 0.55], ['creak', 'world', 2.2, 8, 35, 5, 0.32], ['cuckoo', 'world', 0.7, 70, 130, 15, 0.45], ['crow', 'world', 1.1, 60, 130, 22, 0.45], ['twig', 'world', 0.5, 15, 40, 0.5, 0.25]];
const GULAG_EXTRAS = [['drip', 'gulag', 8, 3, 14, -1, 0.7], ['chain', 'gulag', 1.4, 6, 18, 4, 0.4], ['crowdGasp', 'gulag', 0.12, 12, 20, 6, 0.2]];

/** @param {{ context?: BaseAudioContext, base?: string }} [options] context: render into this (tests); base: folder with the mp3 files */
export function createAudio({ context = null, base } = {}) {
  let ctx = null, bus = null, unlocking = null;
  const bank = createBank(() => ctx, base ? { base } : {});
  const volume = { master: 1, effects: 1, music: 1, voice: 1 };
  const active = new Set(), byName = new Map(), lastPick = new Map(), unknown = new Set();
  const ear = { x: 0, y: 1.7, z: 0, fx: 0, fy: 0, fz: 1 };
  const want = { ambience: 'off', music: 'off', level: 0.5, crowd: 0.35 };
  let hrtf = 0, bed = null, tune = null, extrasTimer = 0, quietUntil = 0, cam = null, camTimer = 0, duckTimer = 0;
  const mouths = new Map();                                  // one per voice: an animal has one mouth, a new syllable cuts the last one

  const live = () => !!ctx && (ctx === context || ctx.state === 'running');
  const glide = (param, value, time = 0.05, when = ctx.currentTime) => { param.cancelScheduledValues(when); param.setTargetAtTime(value, when, time); };

  // ---------------------------------------------------------------- graph
  function gainNode(value, to) { const g = ctx.createGain(); g.gain.value = value; if (to) g.connect(to); return g; }

  function build() {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4; limiter.knee.value = 3; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.11;
    const clip = ctx.createWaveShaper(), shape = new Float32Array(1025);                  // the compressor needs 2 ms to react: this catches what slips through
    for (let i = 0; i <= 1024; i++) { const x = i / 512 - 1, a = Math.abs(x); shape[i] = a < 0.75 ? x : Math.sign(x) * (0.75 + 0.23 * Math.tanh((a - 0.75) / 0.23)); }
    clip.curve = shape; limiter.connect(clip); clip.connect(ctx.destination);
    const master = gainNode(volume.master, limiter);
    const worldGain = gainNode(1, master), worldAir = ctx.createBiquadFilter();
    worldAir.type = 'lowpass'; worldAir.frequency.value = 20000; worldAir.Q.value = 0.3; worldAir.connect(worldGain);
    const effects = gainNode(volume.effects, worldAir), voice = gainNode(volume.voice, worldAir), ambience = gainNode(1, effects);
    const echo = ctx.createConvolver(); echo.normalize = false; const echoGain = gainNode(0.5, worldAir); echo.connect(echoGain);
    const effectsEcho = gainNode(volume.effects, echo), voiceEcho = gainNode(volume.voice, echo);
    const camBus = gainNode(volume.effects * CAM_LEVEL, master), ui = gainNode(volume.effects, master), music = gainNode(volume.music, master);
    bus = { master, worldGain, worldAir, effects, voice, ambience, echo, effectsEcho, voiceEcho, cam: camBus, ui, music, place: '' };
    setPlace('forest');
  }

  function setPlace(place) {                                  // which echo we stand in
    if (bus.place === place) return; bus.place = place;
    const [l, r] = place === 'gulag' ? gulagImpulse(ctx.sampleRate) : forestImpulse(ctx.sampleRate);
    const b = ctx.createBuffer(2, l.length, ctx.sampleRate); b.getChannelData(0).set(l); b.getChannelData(1).set(r); bus.echo.buffer = b;
  }

  // ---------------------------------------------------------------- one sound
  function distanceTo(p) { return Math.hypot(p.x - ear.x, p.y - ear.y, p.z - ear.z); }
  const fading = (d, ref, roll) => ref / (ref + roll * Math.max(0, d - ref));

  /** Pick a variant, never the same one twice in a row. */
  function pick(list, key) {
    let i = Math.floor(Math.random() * list.length); if (list.length > 1 && i === lastPick.get(key)) i = (i + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
    lastPick.set(key, i); return list[i];
  }

  /** Start one segment of a loaded group. Returns a handle. */
  function start(entry, seg, o) {
    const now = ctx.currentTime, when = now + Math.max(0, o.delay || 0), src = ctx.createBufferSource(), out = ctx.createGain();
    src.buffer = entry.buffer; src.playbackRate.value = clamp(o.rate, 0.2, 4); src.connect(out);
    const nodes = [src, out]; let air = null, panner = null, spatial = false, volumeNow = o.volume, stopsAt = Infinity;
    const target = o.bus || bus.effects, send = o.send === undefined ? bus.effectsEcho : o.send;
    if (point(o.at)) {
      air = ctx.createBiquadFilter(); air.type = 'lowpass'; air.Q.value = 0.2; out.connect(air);
      panner = ctx.createPanner(); spatial = hrtf < MAX_HRTF; panner.panningModel = spatial ? 'HRTF' : 'equalpower'; if (spatial) hrtf++;
      panner.rolloffFactor = 0; panner.distanceModel = 'linear'; air.connect(panner); panner.connect(target); nodes.push(air, panner);
    } else if (o.pan && ctx.createStereoPanner) { panner = ctx.createStereoPanner(); panner.pan.value = clamp(o.pan, -1, 1); out.connect(panner); panner.connect(target); nodes.push(panner); } else out.connect(target);
    let wet = null;
    if (o.wet > 0 && send) { wet = gainNode(o.wet, send); (air || out).connect(wet); nodes.push(wet); }

    const place = (p, smooth) => {
      const d = distanceTo(p), g = volumeNow * fading(d, o.ref, o.roll), set = (param, v) => (smooth ? glide(param, v, 0.04) : (param.value = v));
      if (panner.positionX) { set(panner.positionX, p.x); set(panner.positionY, p.y); set(panner.positionZ, p.z); } else panner.setPosition(p.x, p.y, p.z);
      set(air.frequency, clamp(19000 * Math.exp(-d / (o.air || 60)), 700, 19000) * (o.tone || 1)); if (wet) set(wet.gain, o.wet * clamp(0.55 + d / 45, 0.55, 2.2));
      set(out.gain, g);
    };
    out.gain.value = o.fadeIn ? 0 : volumeNow; if (panner && air) place(o.at, false);
    if (o.fadeIn) { const v = air ? volumeNow * fading(distanceTo(o.at), o.ref, o.roll) : volumeNow; out.gain.setValueAtTime(0, when); out.gain.linearRampToValueAtTime(v, when + o.fadeIn); }
    const shift = entry.shift;
    if (seg.length > 2) { src.loop = true; src.loopStart = seg[2] + shift; src.loopEnd = seg[3] + shift; src.start(when, seg[2] + shift); } else src.start(when, Math.max(0, seg[0] + shift), seg[1]);

    const handle = {
      name: o.name, playing: true, endsAt: seg.length > 2 ? Infinity : when + seg[1] / o.rate,
      stop(fade = 0.04) {                                    // a second, faster stop shortens a slow fade that is already running
        const t = ctx.currentTime, until = t + fade * 1.8 + 0.01; if (until >= stopsAt) return; stopsAt = until; handle.playing = false;
        out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, fade / 3); try { src.stop(until); } catch { /* has ended */ }
      },
      move(p) { if (handle.playing && air && point(p)) place(p, true); },
      rate(v) { if (handle.playing) glide(src.playbackRate, clamp(finite(v, 1), 0.2, 4), 0.08); },
      gain(v) { if (!handle.playing) return; volumeNow = o.volume * Math.max(0, finite(v, 1)); glide(out.gain, volumeNow, 0.05); },
      level: () => (handle.playing && when <= ctx.currentTime ? 0.6 : 0),
    };
    active.add(handle); const list = byName.get(o.name) || []; byName.set(o.name, list); list.push(handle);
    src.onended = () => { handle.playing = false; active.delete(handle); const i = list.indexOf(handle); if (i >= 0) list.splice(i, 1); if (spatial) hrtf--; for (const n of nodes) n.disconnect(); o.onEnd?.(); };
    if (o.max && list.length > o.max) list.find(h => h.playing)?.stop(0.03);
    if (active.size > MAX_SOUNDS) for (const h of active) if (h.playing && h.endsAt < Infinity && h !== handle) { h.stop(0.03); break; }
    return handle;
  }

  /** Start now if the group is here, otherwise as soon as it is (one-shots only within `patience` seconds). */
  function whenLoaded(group, begin, patience = 0.25) {
    const entry = bank.get(group); if (entry) return begin(entry) || NOTHING;
    const asked = performance.now(), proxy = { inner: null, dead: false, pos: null, r: null, g: null };
    bank.load(group).then(e => {
      if (!e || proxy.dead || !live() || performance.now() - asked > patience * 1000) return;
      proxy.inner = begin(e); if (proxy.pos) proxy.inner?.move(proxy.pos); if (proxy.r) proxy.inner?.rate(proxy.r); if (proxy.g !== null) proxy.inner?.gain(proxy.g);
    });
    return { stop(f) { proxy.dead = true; proxy.inner?.stop(f); }, move(p) { proxy.pos = p; proxy.inner?.move(p); }, rate(v) { proxy.r = v; proxy.inner?.rate(v); }, gain(v) { proxy.g = v; proxy.inner?.gain(v); }, level: () => proxy.inner?.level() ?? 0, get playing() { return !proxy.dead && (proxy.inner?.playing ?? true); } };
  }

  // ---------------------------------------------------------------- public: single sounds
  /** Play a sound from names.js. at: position in the world or null. Extras beyond the contract: pan -1..1 (no position), the handle also has move(p), rate(r), gain(g). */
  function play(name, { at = null, gain = 1, rate = 1, delay = 0, pan = 0 } = {}) {
    const n = NAMES[name];
    if (!n) { if (!unknown.has(name)) { unknown.add(name); console.info('[audio] unknown sound name:', name); } return NOTHING; }
    if (!live()) return NOTHING;
    const det = n.det ?? 0.04, isUi = n.bus === 'ui', isCam = n.bus === 'cam';
    return whenLoaded(n.g, entry => {
      const list = entry.s?.[name]; if (!list?.length) return NOTHING;
      return start(entry, pick(list, name), { name, at: isUi || isCam ? null : at, pan, rate: finite(rate, 1) * (1 + rnd(-det, det)), delay: finite(delay, 0), volume: (n.v ?? 1) * clamp(finite(gain, 1), 0, 4), max: n.max ?? 6, ref: n.ref ?? 6, roll: n.roll ?? 1,
        wet: isUi || isCam ? 0 : n.wet ?? 0.25, bus: isUi ? bus.ui : isCam ? bus.cam : undefined, fadeIn: n.loop ? 0.12 : 0 });
    }, n.loop ? 6 : 0.3);
  }

  /** A footstep that fits the ground and the animal: surface as in map.surfaceAt() (or 'wood'), size as in species.js, v speed in m/s, hoof: add a hoof. */
  function step({ at = null, surface = 'leaf', size = 'medium', v = 3, hoof = false, gain = 1 } = {}) {
    if (!live()) return NOTHING;
    const s = { tiny: [1.5, 0.35], small: [1.25, 0.55], medium: [1, 0.8], large: [0.84, 1], huge: [0.68, 1.15] }[size] || [1, 0.8], g = gain * s[1] * clamp(0.4 + v / 9, 0.4, 1.3);
    const name = 'step' + surface.charAt(0).toUpperCase() + surface.slice(1);
    if (size === 'huge' || (size === 'large' && v > 6)) play('stepHeavy', { at, gain: g * (size === 'huge' ? 0.9 : 0.4), rate: size === 'huge' ? 0.9 : 1.2 });
    if (hoof && surface !== 'water') play('stepHoof', { at, gain: g * 0.7, rate: s[0] });
    return play(NAMES[name] ? name : 'stepLeaf', { at, gain: g, rate: s[0] });
  }

  /** A rifle shot. mine: right at my cheek. Otherwise the supersonic crack comes first, the boom rolls in later. */
  function shot({ at = null, mine = false, distance } = {}) {
    if (!live()) return;
    quietUntil = ctx.currentTime + rnd(7, 12); if (bed?.birds) { glide(bed.birds.gain, 0.04, 0.12); bed.birds.gain.setTargetAtTime(1, ctx.currentTime + 6, 4); }   // every bird in the hollow shuts up
    if (mine) { play('rifle', { gain: 0.55 }); play('rifleTail', { delay: 0.012, gain: 0.7 }); glide(bus.ambience.gain, 0.25, 0.02); bus.ambience.gain.setTargetAtTime(1, ctx.currentTime + 0.9, 0.7); return; }
    const d = finite(distance, point(at) ? distanceTo(at) : 80), near = 1 - ramp(d, 8, 40);
    if (near > 0) play('rifle', { at, gain: 0.75 * near });
    play('crackFar', { at, delay: Math.min(0.5, d / BULLET_SPEED), gain: 1 - near * 0.8 }); play('rifleFar', { at, delay: Math.min(0.62, d / SOUND_SPEED), gain: 1 - near * 0.5, rate: 1.06 - ramp(d, 60, 200) * 0.16 });
  }

  /** A bullet passes close to the listener. */
  function whizz(at, gain = 1) { play('whizz', { at, gain }); }

  /** The bullet cam: 'start', any number of 'pass', optionally 'drop' about 0.7 s before the impact, then 'hit' or 'miss', then 'end'. */
  function bulletCam(phase, { pan = 0 } = {}) {
    if (!live()) return;
    clearTimeout(camTimer);
    if (phase === 'start') {
      cam?.stop(0.05); dip(0.1, 300, 0.05); glide(bus.music.gain, volume.music * 0.25, 0.1); play('camStart'); cam = play('camLoop'); cam.gain(0); cam.gain(1); cam.rate(0.86);
      camTimer = setTimeout(() => bulletCam('end'), 15000);                        // never leave the world under water
    } else if (phase === 'pass') play('camPass', { pan }); else if (phase === 'drop') play('camDrop');
    else if (phase === 'hit' || phase === 'miss') { cam?.stop(0.03); cam = null; dip(0.03, 260, 0.01); play(phase === 'hit' ? 'camHit' : 'camMiss', { delay: 0.03 }); camTimer = setTimeout(() => bulletCam('end'), 6000); }
    else if (phase === 'end') { const was = cam || bus.worldGain.gain.value < 0.9; cam?.stop(0.25); cam = null; if (was) play('camEnd'); undip(0.22); glide(bus.music.gain, volume.music, 0.4); }
  }

  function dip(level, cutoff, time) { clearTimeout(duckTimer); glide(bus.worldGain.gain, level, time); glide(bus.worldAir.frequency, cutoff, time); }
  function undip(time) { glide(bus.worldGain.gain, 1, time); glide(bus.worldAir.frequency, 20000, time); }
  /** Push the world into the background for a moment (cut-scene, big announcement). */
  function duck(seconds = 1) { if (!live()) return; dip(0.28, 1400, 0.06); duckTimer = setTimeout(() => { if (live()) undip(0.3); }, clamp(finite(seconds, 1), 0, 30) * 1000); }

  // ---------------------------------------------------------------- animals
  /**
   * One noise of an animal. voiceId: `voice` in species.js. loud 0..1 and pitch 0.5..2 follow the player's own voice.
   * Far listeners get the right direction with an error of up to about 12 degrees at 80 m; hear < 1 (Big ears augment: 0.33) shrinks it.
   */
  function animal(voiceId, { at = null, loud = 0.7, pitch = 1, kind = 'talk', hear = 1, gain = 1 } = {}) {
    if (!live()) return NOTHING;
    return whenLoaded('voice-' + voiceId, entry => {
      const list = entry.s?.[kind] || entry.s?.talk; if (!list?.length) return NOTHING;
      const l = clamp(finite(loud, 0.7), 0, 1), key = voiceId + ':' + kind, big = kind !== 'talk';
      let mouth = mouths.get(voiceId); if (!mouth) mouths.set(voiceId, mouth = { last: null, blur: 0, until: 0 });
      let p = point(at) ? at : null;
      if (p) {
        const d = distanceTo(p), now = ctx.currentTime;
        if (now > mouth.until) { mouth.blur = rnd(-1, 1); mouth.until = now + rnd(0.9, 1.8); }                       // the error wanders instead of jumping with every syllable
        const a = mouth.blur * hear * 0.21 * ramp(d, 12, 80), dx = p.x - ear.x, dz = p.z - ear.z, c = Math.cos(a), s = Math.sin(a);
        p = { x: ear.x + dx * c - dz * s, y: p.y, z: ear.z + dx * s + dz * c };
      }
      if (mouth.last?.playing) mouth.last.stop(big ? 0.03 : 0.05);
      const h = start(entry, pick(list, key), { name: 'animal:' + voiceId, at: p, bus: bus.voice, send: bus.voiceEcho, rate: big ? clamp(pitch, 0.7, 1.4) * rnd(0.97, 1.03) : Math.pow(clamp(finite(pitch, 1), 0.5, 2), 0.8) * rnd(0.965, 1.035), delay: 0,
        volume: 2.1 * clamp(gain, 0, 4) * (big ? 1 : 0.32 + 0.78 * l), tone: big ? 1 : 0.45 + 0.55 * Math.sqrt(l), max: 4, ref: 20, roll: 0.75, air: 75, wet: big ? 0.5 : 0.35 });
      mouth.last = h; return h;
    }, kind === 'talk' ? 0.35 : 1.2);
  }

  /** One furious hunter for `seconds`. look picks the person. Call it once per person. Returns { stop(), level() 0..1 } - use level() to move the mouth. */
  function tantrum(look = 0, seconds = 5, { at = null, pan = 0, delay = 0, gain = 1, seed } = {}) {
    if (!live()) return NOTHING;
    return whenLoaded('tantrum', entry => {
      const analyser = ctx.createAnalyser(); analyser.fftSize = 512; const out = gainNode(ANGER_LEVEL * clamp(gain, 0, 4), analyser); analyser.connect(bus.voice); const echo = gainNode(0.22, bus.voiceEcho); out.connect(echo);
      const handles = scheduleTantrum(entry.s, { look, seconds, seed }).map(e => start(entry, entry.s[e.kind][e.index], { name: 'tantrum' + look, at, pan, bus: out, send: null, wet: 0, rate: e.rate, delay: delay + e.at, volume: e.gain, max: 0, ref: 10, roll: 0.8 }));
      const x = new Float32Array(512), end = setTimeout(done, (seconds + delay + 2) * 1000); let on = true;
      function done() { on = false; out.disconnect(); echo.disconnect(); analyser.disconnect(); }
      return { stop(f = 0.05) { if (!on) return; for (const h of handles) h.stop(f); clearTimeout(end); setTimeout(done, 400); on = false; }, move(p) { for (const h of handles) h.move(p); }, rate() {}, gain(g) { if (on) glide(out.gain, g); },
        level() { if (!on) return 0; analyser.getFloatTimeDomainData(x); let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return clamp(Math.sqrt(s / x.length) * 5 / ANGER_LEVEL, 0, 1); }, get playing() { return on; } };
    }, 1.5);
  }

  // ---------------------------------------------------------------- places
  function loopInto(name, target, volumeLevel, fadeIn) {
    return whenLoaded(name, e => start({ buffer: e.buffer, shift: 0 }, [0, 0, e.loop.from, e.loop.to], { name, bus: target, wet: 0, rate: 1, volume: volumeLevel, fadeIn }), 60);
  }

  /** 'forest' | 'gulag' | 'off'. Remembered when called before unlock(). */
  function ambience(kind = 'off') { want.ambience = kind; if (live()) applyAmbience(); }
  function applyAmbience() {
    const kind = want.ambience; if ((bed?.kind || 'off') === kind) return;
    clearTimeout(extrasTimer); const old = bed; bed = null;
    if (old) { for (const l of old.loops) l.stop(1.2); setTimeout(() => { old.birds?.disconnect(); old.air?.disconnect(); }, 4000); }
    if (kind !== 'forest' && kind !== 'gulag') return;
    setPlace(kind);
    const birds = gainNode(1, bus.ambience), air = gainNode(1, bus.ambience);
    bed = { kind, birds: kind === 'forest' ? birds : null, crowd: kind === 'gulag' ? birds : null, air, loops: kind === 'forest' ? [loopInto('forest-air', air, 0.85, 2), loopInto('forest-birds', birds, 0.75, 3)] : [loopInto('gulag-air', air, 0.9, 1.2), loopInto('gulag-crowd', birds, 0.8, 1.2)] };
    if (kind === 'gulag') birds.gain.value = want.crowd; else bank.load('songs');
    extrasTimer = setTimeout(extras, 1800);
  }

  /** Now and then something nobody planned: a bird, a creak, a drip. And the wind changes its mind. */
  function extras() {
    if (!bed) return;
    const list = bed.kind === 'forest' ? FOREST_EXTRAS : GULAG_EXTRAS, now = ctx.currentTime;
    if (live() && !(typeof document !== 'undefined' && document.hidden)) {
      if (bed.kind === 'forest') glide(bed.air.gain, rnd(0.45, 1.25), rnd(1.2, 3));
      let r = Math.random() * list.reduce((s, e) => s + e[2], 0); const e = list.find(x => (r -= x[2]) <= 0) || list[0];
      if (bed.kind !== 'forest' || now > quietUntil || e[0] === 'creak') {
        const a = Math.random() * Math.PI * 2, d = rnd(e[3], e[4]), at = { x: ear.x + Math.sin(a) * d, y: Math.max(0, ear.y - 3) + e[5] * rnd(0.6, 1.2), z: ear.z + Math.cos(a) * d };
        whenLoaded(e[1], entry => start(entry, pick(entry.s[e[0]], 'x' + e[0]), { name: 'extra', at, bus: bus.ambience, rate: rnd(0.94, 1.06), volume: e[6], ref: 40, roll: 0.8, wet: 0.5, max: 4 }), 5);
      }
    }
    extrasTimer = setTimeout(extras, bed.kind === 'forest' ? rnd(1400, 5200) : rnd(700, 3200));
  }

  /** Gulag audience, 0 silent .. 1 wild. */
  function crowd(level) { want.crowd = clamp(finite(level, 0.35), 0, 1); if (live() && bed?.crowd) glide(bed.crowd.gain, want.crowd * 1.6, 0.35); }

  // ---------------------------------------------------------------- music
  /** 'menu' | 'tension' | 'podium' | 'off'. level 0..1: loudness; for 'tension' also which layers play and, above 0.7, the tempo. Cheap to call every frame. */
  function music(kind = 'off', level = 0.7) { want.music = kind; want.level = clamp(finite(level, 0.7), 0, 1); if (live()) applyMusic(); }
  function applyMusic() {
    const { music: kind, level } = want;
    if ((tune?.kind || 'off') !== kind) {
      const old = tune; tune = null; if (old) for (const l of old.layers) l.stop(old.kind === 'podium' ? 0.6 : 1.4);
      const files = { menu: ['music-menu'], tension: ['music-tension1', 'music-tension2', 'music-tension3'], podium: ['music-podium'] }[kind];
      if (!files) return;
      const t = tune = { kind, layers: [], level: -1 };
      Promise.all(files.map(f => bank.load(f))).then(entries => {
        if (tune !== t || !live() || entries.some(e => !e)) { if (tune === t) tune = null; return; }
        const delay = 0.06;                                    // all layers start on the same sample
        t.layers = entries.map((e, i) => start({ buffer: e.buffer, shift: 0 }, kind === 'podium' ? [e.loop.from, e.loop.to - e.loop.from] : [0, 0, e.loop.from, e.loop.to], { name: files[i], bus: bus.music, wet: 0, rate: 1, volume: 1, delay, fadeIn: kind === 'podium' ? 0.005 : 0.8 }));
        t.level = -1; setTimeout(() => { if (tune === t && live()) mixMusic(t); }, kind === 'podium' ? 80 : 900);
      });
      return;
    }
    if (tune?.layers.length && Math.abs(tune.level - level) > 0.015) mixMusic(tune);
  }
  function mixMusic(t) {
    const l = t.level = want.level;
    if (t.kind !== 'tension') { t.layers[0]?.gain(0.15 + 0.85 * l); return; }
    t.layers[0].gain(0.35 + 0.65 * l); t.layers[1].gain(ramp(l, 0.2, 0.6) * (0.45 + 0.55 * l)); t.layers[2].gain(ramp(l, 0.62, 0.95)); for (const x of t.layers) x.rate(1 + 0.07 * ramp(l, 0.7, 1));
  }

  // ---------------------------------------------------------------- listener, volume, life cycle
  /** Where the ears are and where they look. Plain numbers, call it every frame. */
  function listener(p, f) {
    if (point(p)) { ear.x = p.x; ear.y = p.y; ear.z = p.z; } if (point(f) && (f.x || f.y || f.z)) { ear.fx = f.x; ear.fy = f.y; ear.fz = f.z; }
    if (!ctx) return; const l = ctx.listener;
    if (l.positionX) { l.positionX.value = ear.x; l.positionY.value = ear.y; l.positionZ.value = ear.z; l.forwardX.value = ear.fx; l.forwardY.value = ear.fy; l.forwardZ.value = ear.fz; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; } else { l.setPosition(ear.x, ear.y, ear.z); l.setOrientation(ear.fx, ear.fy, ear.fz, 0, 1, 0); }
  }

  /** Any of { master, effects, music, voice }, each 0..1. voice: animal noises and tantrums. */
  function setVolume(v = {}) {
    for (const k of Object.keys(volume)) if (Number.isFinite(v[k])) volume[k] = clamp(v[k], 0, 1);
    if (!bus) return;
    glide(bus.master.gain, volume.master, 0.03); glide(bus.music.gain, volume.music, 0.03); for (const b of ['effects', 'effectsEcho', 'cam', 'ui']) glide(bus[b].gain, volume.effects * (b === 'cam' ? CAM_LEVEL : 1), 0.03); for (const b of ['voice', 'voiceEcho']) glide(bus[b].gain, volume.voice, 0.03);
  }

  /** Fetch groups early: a voice id ('goat'), a group ('gulag', 'cam'...), a loop, or a list of them. Resolves when all are there (or have failed). */
  function preload(what) {
    if (!ctx) return Promise.resolve(false);
    return bank.manifest().then(m => Promise.all([].concat(what).map(w => bank.load(m && !m.groups[w] && !m.loops[w] && m.groups['voice-' + w] ? 'voice-' + w : w)))).then(list => list.every(Boolean));
  }

  /** Call from a click or key press. Resolves to true when sound is running. Safe to call again; never throws. */
  function unlock() {
    if (live()) return Promise.resolve(true);
    unlocking ??= (async () => {
      try {
        if (!ctx) {
          const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext; if (!context && !Ctx) return false;
          ctx = context || new Ctx({ latencyHint: 'interactive' }); build(); listener();
          if (!context) { ctx.addEventListener?.('statechange', () => { if (ctx.state === 'running') resumeWanted(); }); for (const ev of ['pointerdown', 'keydown']) globalThis.addEventListener?.(ev, wake, { passive: true, capture: true }); globalThis.document?.addEventListener('visibilitychange', wake); }
        }
        if (!context && ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 1500))]);
        if (!live()) return false;
        resumeWanted(); const first = bank.load('ui'); if (!context) first.then(() => preload(['rifle', 'rifle-tail', 'impact', 'cam', 'steps', 'world', 'songs']));   // the rest follows in the background
        return true;
      } catch (e) { console.info('[audio] could not start:', String(e.message || e)); return false; } finally { unlocking = null; }
    })();
    return unlocking;
  }
  function wake() { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && !globalThis.document?.hidden) ctx.resume().catch(() => {}); }
  function resumeWanted() { applyAmbience(); applyMusic(); }

  /** Stop everything that sounds right now (leaving a match). Ambience and music included. */
  function stopAll() { want.ambience = want.music = 'off'; if (!ctx) return; clearTimeout(camTimer); clearTimeout(extrasTimer); for (const h of [...active]) h.stop(0.1); mouths.clear(); bed = null; tune = null; cam = null; if (bus) undip(0.1); }

  return { unlock, listener, play, step, shot, bulletCam, whizz, animal, tantrum, ambience, crowd, music, setVolume, duck, preload, stopAll, volume, get ready() { return live(); }, get context() { return ctx; }, get sounding() { return active.size; } };
}
