// Every round this browser has seen, for balancing the animals. It stays here: zvirata.html on the same address reads it. What all browsers together have seen is
// counted without names (stats.js), the page shows that too.
const KEY = 'fg-rounds', MAX = 4000;
/** [[which round, minutes since 1970, BALANCE, animal, seconds it lived, 1 if to the end, seconds the hunt lasted, people with rifles, bots with rifles, points, how many animals at once, the four to choose from]] */
export function rounds() { try { const L = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(L) ? L.filter(r => Array.isArray(r) && r.length > 8) : []; } catch { return []; } }
export function keep(rows) { try { const L = rounds(), have = new Set(L.slice(-80).map(r => r[0])), fresh = rows.filter(r => !have.has(r[0])); /* two windows in the same match */ if (fresh.length) localStorage.setItem(KEY, JSON.stringify([...L, ...fresh].slice(-MAX))); } catch { /* no storage, no record */ } }
/** Seconds an animal lived, in steps, as they are counted for everybody: [name, words, what it is worth in an average]. The last one: it got away. */
export const STEPS = [['do-10s', 'žilo do 10 s', 6], ['10-20s', 'žilo 10 až 20 s', 15], ['20-30s', 'žilo 20 až 30 s', 25], ['30-40s', 'žilo 30 až 40 s', 35], ['40-50s', 'žilo 40 až 50 s', 45], ['50s-a-vic', 'žilo přes 50 s, pak ho dostali', 56], ['prezilo', 'přežilo celý hon', 60]];
export const step = (sec, lived) => lived ? STEPS.at(-1) : STEPS[Math.min(STEPS.length - 2, Math.floor(sec / 10))];
