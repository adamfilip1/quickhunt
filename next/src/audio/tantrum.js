// The script of a tantrum: which furious syllable comes when. Pure and repeatable: the same look and seed always give the same performance (Node-safe).

function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// one row per hunter: speed of the voice (deep .. chipmunk), favourite animals (index into the `animal` sounds: goat pig donkey elephant chicken monkey peacock crow walrus goat2), patience between outbursts
const PEOPLE = [[0.86, [0, 8, 3], 0.05], [1.04, [1, 4], 0.03], [1.26, [5, 6, 4], 0.015], [0.94, [2, 7], 0.05], [1.42, [9, 1], 0.01], [0.78, [8, 3], 0.08], [1.12, [6, 0], 0.03], [1.0, [7, 2, 5], 0.04]];

/**
 * @param {Record<string, number[][]>} sounds segments of the tantrum group: rant, scream, animal, gasp, end
 * @returns {{kind: string, index: number, at: number, rate: number, gain: number}[]}
 */
export function scheduleTantrum(sounds, { look = 0, seconds = 5, seed = 1 } = {}) {
  const who = PEOPLE[((look | 0) % PEOPLE.length + PEOPLE.length) % PEOPLE.length], r = random(((look | 0) + 1) * 7919 + (seed | 0) * 104729), out = [];
  let t = r() * 0.12, lastRant = -1, screams = 0;
  const add = (kind, index, rate, gain) => { const list = sounds[kind]; if (!list?.length) return 0; index %= list.length; const d = list[index][1] / rate; if (t + d > seconds + 0.25) return 0; out.push({ kind, index, at: t, rate, gain }); t += d; return d; };
  const room = seconds > 2 ? 0.75 : 0;                                            // the last breath belongs to the punch line
  while (t < seconds - room) {
    const heat = t / seconds, rate = who[0] * (0.94 + 0.24 * heat) * (0.95 + r() * 0.1);   // the angrier, the higher and faster
    for (let k = 0, n = 2 + Math.floor(r() * 3); k < n && t < seconds - room; k++) {
      let i = Math.floor(r() * (sounds.rant?.length || 1)); if (i === lastRant) i++; lastRant = i;
      if (!add('rant', i, rate * (1 + k * 0.035), 0.75 + 0.25 * heat)) break; t += who[2] * (0.5 + r());
    }
    if (t >= seconds - room) break;
    const dice = r();
    if (dice < 0.52) { t -= 0.02; add('animal', who[1][Math.floor(r() * who[1].length)], 0.92 + r() * 0.2, 0.95); }                // the animal in them slips out mid-sentence
    else if (dice < 0.72 && heat > 0.3 && screams < 2) { add('scream', Math.floor(r() * 4), rate, 1); screams++; }
    if (r() < 0.55) { t += 0.02; add('gasp', Math.floor(r() * 2), 1, 0.9); }
    t += 0.03 + r() * 0.09; if (!out.length) break;
  }
  add('end', Math.floor(r() * 2), Math.sqrt(who[0]), 0.8);
  return out;
}
