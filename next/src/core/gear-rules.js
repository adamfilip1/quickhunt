// Numbers of the things snipers throw into the hollow. Pure data, Node-safe: the host needs them for a bot animal too.
export const GEAR = { trapHold: 3, trapReach: 1.05, trapArm: 0.7, flareR: 18, flareSec: 8, strikeDelay: 3, strikeSec: 2.4, shells: 12, strikeR: 9, blast: 3.3, blastDmg: 2,
  throwSec: 1.1, fireR: 4.5, fireSec: 7, fireFirst: 0.45, fireEvery: 1.5, flashR: 8, flashSec: 3, sonarSec: 2.5, houndSec: 11, houndSpeed: 13.5,   // Space (kits.js)
  meteorDelay: 2.6, meteorR: 6.5, meteorDmg: 5, meteorEdge: 11,   // within meteorR it costs meteorDmg lives, out to meteorEdge one
  peelSec: 1.5, peelReach: 0.55, pianoDelay: 1.35, pianoR: 2.1, pianoDmg: 5, pianoStay: 7, discoSec: 7, beesSec: 6 };
/** Where and when the shells of a strike land: the same for everybody. */
export function shells(x, z, seed) { let h = (seed >>> 0) || 1; const R = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; }; return Array.from({ length: GEAR.shells }, (_, i) => { const a = R() * 6.283, r = GEAR.strikeR * Math.sqrt((i + 0.3 + R() * 0.5) / GEAR.shells); return { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, at: GEAR.strikeDelay + GEAR.strikeSec * i / GEAR.shells + R() * 0.12 }; }); }
