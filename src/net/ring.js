// One-off events (a shot, a grunt, a hit) inside a state that only ever keeps the newest values: the last few events stay in
// the state, numbered, as e:[[number, type, ...data], ...]. Every receiver remembers the last number it saw of each player,
// so every event is handed out exactly once, also when updates were merged, lost or arrived after a reconnect.
//
//   const ring = createRing(net);
//   ring.push('shot', 12, 40);
//   for (const p of net.peers.values()) for (const [, type, ...data] of ring.drain(p)) handle(p, type, data);
//
// Make one ring right after connect(). What happened before that is history and is not handed out.

const NONE = Object.freeze([]);

/**
 * @param net what connect() returned (or anything with set() and peers)
 * @param o {key: name in the state, keep: ms an event stays in the state, max: events kept at most, bytes: size kept at most}
 */
export function createRing(net, { key = 'e', keep = net.kind === 'room' ? 6000 : 12000, max = 40, bytes = 1500 } = {}) {
  // Numbers go up by one, starting from the clock (100 a second), so that they are higher again after a reload.
  let next = (Math.floor(Date.now() / 1000) % 100000) * 100 + 1, timer = 0, waitUntil = 0;
  const events = [], times = [], seen = new Map();
  const newest = list => { const e = Array.isArray(list) ? list.at(-1) : null; return Array.isArray(e) && Number.isFinite(e[0]) ? e[0] : 0; };
  for (const p of net.peers.values()) seen.set(p.id, newest(p.state[key]));

  /** Drop what everybody had time to see. While somebody is offline, or I am, events wait longer, and a moment more for those who just came back. */
  function trim() {
    const t = performance.now(), old = t - keep; if (!net.connected || [...net.peers.values()].some(p => p.online === false)) waitUntil = t + 3000;
    const waiting = t < waitUntil; let n = Math.max(0, events.length - max), size = JSON.stringify(events).length;
    if (!waiting) while (n < events.length && times[n] < old) n++;
    for (let i = 0; i < n; i++) size -= JSON.stringify(events[i]).length + 1;
    while (size > bytes && n < events.length - 1) size -= JSON.stringify(events[n++]).length + 1;
    events.splice(0, n); times.splice(0, n); return n;
  }
  function publish() { return net.set({ [key]: events.length ? events : null }); }
  function tidy() { timer = 0; if (trim()) publish(); plan(); }
  function plan() { if (events.length && !timer) { timer = setTimeout(tidy, 500); timer.unref?.(); } }

  return {
    /** Tell everybody that something happened. Returns its number. */
    push(type, ...data) {
      const n = next++; events.push([n, type, ...data]); times.push(performance.now());
      trim(); publish(); plan(); return n;
    },
    /** Events of this player that I have not seen yet, oldest first, each [number, type, ...data]. Works for my own entry too. */
    drain(peer) {
      const list = peer.state[key], top = newest(list); if (!top) return NONE;
      let last = seen.get(peer.id) ?? 0; if (top === last) return NONE;
      if (top < last) { if (last - top < 1000) return NONE; last = 0; }   // slightly lower: an old copy of the state. Much lower: numbers started again
      seen.set(peer.id, top);
      return list.filter(e => Array.isArray(e) && e[0] > last && e.length > 1);
    },
    /** Ignore everything this player has done so far. */
    skip(peer) { seen.set(peer.id, newest(peer.state[key])); },
    /** Empty my own list, e.g. when a new match starts. */
    clear() { events.length = times.length = 0; publish(); },
    dispose() { clearTimeout(timer); timer = -1; },
  };
}
