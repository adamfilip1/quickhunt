// Loads the mp3 "sprites" listed in assets/audio/manifest.json, one group at a time and only when somebody needs it.
// Never throws: a missing file simply stays silent.

const FOLDER = new URL('../../assets/audio/', import.meta.url).href;

/** Browsers disagree about the padding of mp3 files. Every sprite starts with a marker click: find it, and the difference corrects all start times. */
function markerShift(buffer, expected) {
  const x = buffer.getChannelData(0), end = Math.min(x.length, Math.floor(buffer.sampleRate * 0.3));
  for (let i = 0; i < end; i++) if (x[i] > 0.12 || x[i] < -0.12) return i / buffer.sampleRate - expected;
  return 0;
}

/**
 * @param {() => BaseAudioContext|null} context returns the context once there is one
 * @param {{ base?: string }} [options] base: folder of the sound files
 */
export function createBank(context, { base = FOLDER } = {}) {
  const loaded = new Map(), pending = new Map(), failed = new Map();
  let manifest = null, manifestPromise = null;

  async function getManifest() {
    if (manifest) return manifest;
    manifestPromise ??= fetch(new URL('manifest.json', base)).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
    try { manifest = await manifestPromise; } catch { manifestPromise = null; }
    return manifest;
  }

  const decode = (ctx, data) => new Promise((yes, no) => { const p = ctx.decodeAudioData(data, yes, no); p?.catch?.(no); }); // old Safari only knows the callbacks

  /** Load a group ("rifle", "voice-goat") or a loop ("music-menu"). Resolves to { buffer, shift, s, loop } or null. */
  function load(name) {
    if (loaded.has(name)) return Promise.resolve(loaded.get(name));
    if (pending.has(name)) return pending.get(name);
    const ctx = context();
    if (!ctx || performance.now() - (failed.get(name) ?? -1e9) < 15000) return Promise.resolve(null);
    const job = (async () => {
      try {
        const m = await getManifest(), info = m && (m.groups[name] || m.loops[name]);
        if (!info) throw new Error('not in the manifest');
        const reply = await fetch(new URL(info.file, base));
        if (!reply.ok) throw new Error(reply.status);
        const buffer = await decode(ctx, await reply.arrayBuffer());
        const entry = { buffer, shift: info.s ? markerShift(buffer, info.mark) : 0, s: info.s || null, loop: info.s ? null : info };
        loaded.set(name, entry); return entry;
      } catch (e) { if (!failed.has(name)) console.info('[audio] no sound for', name, String(e.message || e)); failed.set(name, performance.now()); return null; } finally { pending.delete(name); }
    })();
    pending.set(name, job); return job;
  }

  return { load, get: name => loaded.get(name) || null, forget: name => loaded.delete(name), manifest: getManifest, get size() { return loaded.size; } };
}
