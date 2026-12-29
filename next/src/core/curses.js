// What is wrong with every hunted animal for as long as somebody in a nest owns one of the cursed augments (augments.js, curse: true). Everybody reads it from the
// state of the match, so everybody sees, hears and simulates the same. Pure logic, Node-safe.
import { P, ST } from './match.js';
import { AUGMENTS, AUGMENT_BY_ID } from './augments.js';

export const CURSES = AUGMENTS.filter(a => a.curse).map(a => a.id);
const NONE = new Set();
/** The curses of this round. */
export function cursesOf(m) { if (!m?.P?.length || !m.Y?.length) return NONE; const out = new Set(); for (const r of m.P) if (r[P.ST] !== ST.AWAY && !m.Y.includes(r[P.ID])) for (const a of r[P.AUG]) if (AUGMENT_BY_ID[a]?.curse) out.add(a); return out; }
/** Curses somebody else in this match owns already: nobody has to pay for them twice. */
export const takenBy = (m, me) => { const out = []; for (const r of m?.P || []) if (r[P.ID] !== me) for (const a of r[P.AUG]) if (AUGMENT_BY_ID[a]?.curse) out.push(a); return out; };

/** Big head mode: how much bigger the head is. */
export const BIG_HEAD = 2;
/** The balloon: metres above the back of the animal, radius, ms until the next one is blown up, points for whoever pops it. */
export const BALLOON = { up: 1.7, r: 0.42, again: 9000, pays: 50 };
/** Seconds between two hiccups, and between two confused calls. */
export const HIC = [3.4, 5.4], CONFUSED = [5, 7];
/** What an animal with an identity crisis sounds like: anything but itself. The same on every computer. */
const VOICES = ['cow', 'chicken', 'donkey', 'goat', 'pig', 'sheep', 'elephant', 'frog', 'dog', 'horse', 'peacock', 'monkey'];
export function voiceOf(m, id, species, curses = cursesOf(m)) { const v = species?.voice || 'cow'; if (!curses.has('identity')) return v; let h = (m.id | 0) + (m.r | 0) * 31; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; const L = VOICES.filter(q => q !== v); return L[h % L.length]; }
