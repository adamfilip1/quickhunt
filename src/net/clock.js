// One clock for the whole match, although every computer has its own. The host writes its clock.now() into its state a few
// times a second; everybody else feeds those numbers to sample(). Messages can only be late, never early, so the newest
// number that arrived with the least delay is the best estimate. The clock never jumps back and corrects itself gently.
//
//   const clock = createClock();
//   host:   net.set({ t: Math.round(clock.now()) });
//   others: net.on('state', (p, change) => { if (p.id === net.hostId && change.t) clock.sample(change.t); });
//           net.on('host', () => clock.follow());
// When the host leaves, the next one simply goes on with its own clock.now(): it is already right.

/** @param o {local: my own steady clock in ms, span: ms of samples to remember, slew: how much faster or slower the clock may run to catch up, jump: ms of error that are corrected at once} */
export function createClock({ local = () => performance.now(), span = 10000, slew = 0.05, jump = 500 } = {}) {
  let offset = 0, target = 0, last = -Infinity, at = local(), lowSince = 0, synced = false;
  let samples = [];                                   // {at, offset}, only those that could still become the best one

  function add(t, o) { while (samples.length && samples.at(-1).offset <= o) samples.pop(); samples.push({ at: t, offset: o }); while (samples[0].at < t - span) samples.shift(); target = samples[0].offset; }

  const clock = {
    /** The match time in ms, the same on every computer to within the delay of the connection. */
    now() {
      const t = local(), dt = t - at, error = target - offset; at = t;
      if (Math.abs(error) > jump) { offset = target; if (error < 0) last = -Infinity; } else offset += Math.max(-slew * dt, Math.min(slew * dt, error));
      return last = Math.max(last, t + offset);
    },
    /** A number from the host has just arrived. @param delay ms it took, if known */
    sample(time, delay = 0) {
      if (!Number.isFinite(time)) return;
      const t = local(), o = time + delay - t;
      if (!synced) { synced = true; samples = []; add(t, o); offset = target; last = -Infinity; return; }
      if (o < target - jump) { // far too late. A burst after a hiccup, or the host's clock was set back? A burst is over soon.
        lowSince ||= t; if (t - lowSince < 2500) return;
        samples = []; last = -Infinity;
      }
      lowSince = 0; add(t, o);
    },
    /** There is a new host: forget the old one's numbers, but keep running. */
    follow() { samples = []; target = offset; lowSince = 0; if (synced) samples.push({ at: local() - span + 1500, offset }); },
    /** Start the match clock at a value of my choice (host only). */
    set(time) { const t = local(); samples = []; offset = target = time - t; last = -Infinity; at = t; synced = true; lowSince = 0; },
    get synced() { return synced; },
    /** Difference to my own clock in ms. */
    get offset() { return offset; },
  };
  return clock;
}
