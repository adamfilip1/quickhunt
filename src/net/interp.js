// Smooth movement from a few numbers a second: remember rows of values with their time, and read them slightly in the past.
//
//   const buffer = createBuffer({ size: POSE.size, angles: POSE.angles, steps: POSE.steps });
//   buffer.push(t, row);                       // when a new row arrives
//   buffer.at(clock.now() - 140, out);         // every frame, 140 ms in the past
//
// Nothing is allocated after creation, so at() is fine in the render loop.

const TAU = Math.PI * 2;

/**
 * @param o {size: values per row, angles: indices in radians, blended the short way round, steps: indices that switch instead of
 *   blending, rows: how many rows to remember, ahead: ms to guess beyond the newest row, snap: metres; if the first three values
 *   move further than this between two rows it was a teleport and is not blended}
 */
export function createBuffer({ size, angles = [], steps = [], rows = 64, ahead = 120, snap = Infinity }) {
  const times = new Float64Array(rows), values = new Float64Array(rows * size);
  const kind = new Uint8Array(size); for (const i of angles) kind[i] = 1; for (const i of steps) kind[i] = 2;
  let head = 0, count = 0;                                             // head: where the next row goes
  const slot = back => (head - 1 - back + rows * 2) % rows;            // 0 = newest

  function teleport(a, b) { if (snap === Infinity) return false; let d = 0; for (let i = 0; i < 3 && i < size; i++) d += (values[b * size + i] - values[a * size + i]) ** 2; return d > snap * snap; }

  /** out = row a moved by u towards row b; u may be above 1. */
  function mix(a, b, u, out) {
    a *= size; b *= size;
    for (let i = 0; i < size; i++) {
      const from = values[a + i], to = values[b + i];
      if (kind[i] === 0) out[i] = from + (to - from) * u;
      else if (kind[i] === 2) out[i] = u >= 1 ? to : from;
      else { let d = (to - from) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; let v = from + d * u; if (v > Math.PI) v -= TAU; else if (v < -Math.PI) v += TAU; out[i] = v; }
    }
  }
  const copy = (a, out) => { a *= size; for (let i = 0; i < size; i++) out[i] = values[a + i]; };

  return {
    /** A new row. Rows that are older than the newest one are ignored (false). */
    push(t, row) {
      if (!Number.isFinite(t) || (count && t <= times[slot(0)])) return false;
      times[head] = t; for (let i = 0; i < size; i++) values[head * size + i] = row[i];
      head = (head + 1) % rows; count = Math.min(count + 1, rows); return true;
    },
    /** Values at time t into out. Returns 0: nothing known, 1: known, 2: guessed ahead (after `ahead` ms it stands still), 3: older than what I remember. */
    at(t, out) {
      if (!count) return 0;
      const n = slot(0), late = t - times[n];
      if (late >= 0) {
        const p = slot(1), dt = times[n] - times[p];
        if (late === 0 || count < 2 || ahead <= 0 || dt > 400 || teleport(p, n)) { copy(n, out); return late > ahead ? 2 : 1; }
        mix(p, n, 1 + Math.min(late, ahead) / Math.max(dt, 10), out); return 2;
      }
      for (let k = 1; k < count; k++) {
        const a = slot(k); if (times[a] > t) continue;
        const b = slot(k - 1); if (teleport(a, b)) copy(a, out); else mix(a, b, (t - times[a]) / (times[b] - times[a]), out);
        return 1;
      }
      copy(slot(count - 1), out); return 3;
    },
    /** Forget everything, e.g. when a new round starts. */
    clear() { head = count = 0; },
    /** Time of the newest row, or -Infinity. */
    get newest() { return count ? times[slot(0)] : -Infinity; },
    get count() { return count; },
  };
}
