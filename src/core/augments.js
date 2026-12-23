// Sniper augments: one of three each round, kept for the whole match. Pure data, Node-safe.
// tier: 1 silver, 2 gold, 3 prismatic. mods multiply (x) or add (+) into the values from baseMods(); see merge().
export const baseMods = () => ({
  bolt: 1, sway: 1, breath: 1, speed: 1, zoomExtra: 0, points: 1, head: 1, long: 1, pierce: 0, ricochet: 0,
  hear: 1, early: 0, duelHp: 0, duelPay: 1, talkPay: 0, everyNthFree: 0, lead: 0, first: 1, mark: 0,
  thermal: 0, golden: 0, steer: 0, relocate: 0, crows: 0,
});
const MUL = new Set(['bolt', 'sway', 'breath', 'speed', 'points', 'head', 'long', 'hear', 'duelPay', 'first']);

export const AUGMENTS = [
  // ---- silver
  { id: 'fasthands',  tier: 1, icon: 'bolt',      name: 'Fast hands',      desc: 'Work the bolt 30% faster.', mods: { bolt: 0.7 } },
  { id: 'ironlungs',  tier: 1, icon: 'lungs',     name: 'Iron lungs',      desc: 'Hold your breath twice as long. Half the sway.', mods: { breath: 2, sway: 0.5 } },
  { id: 'magnum',     tier: 1, icon: 'bullet',    name: 'Hot loads',       desc: 'Bullets fly 60% faster. Less leading, more bragging.', mods: { speed: 1.6 } },
  { id: 'bigears',    tier: 1, icon: 'ear',       name: 'Big ears',        desc: 'Animal noises point three times more precisely.', mods: { hear: 0.33 } },
  { id: 'earlybird',  tier: 1, icon: 'eye',       name: 'Early bird',      desc: 'Your blindfold comes off 3 seconds before everyone else\'s.', mods: { early: 3 } },
  { id: 'headhunter', tier: 1, icon: 'crosshair', name: 'Headhunter',      desc: 'Head shots pay double.', mods: { head: 2 } },
  { id: 'snitch',     tier: 1, icon: 'mic',       name: 'Snitch',          desc: 'Get 15 points every time the animal makes a sound.', mods: { talkPay: 15 } },
  { id: 'longshot',   tier: 1, icon: 'zoom',      name: 'Postal service',  desc: 'Extra 16x zoom. Long shots pay triple.', mods: { zoomExtra: 16, long: 3 } },
  { id: 'firstserved', tier: 1, icon: 'clock',    name: 'First served',    desc: 'The first hit of the round pays double if it is yours.', mods: { first: 2 } },
  { id: 'gulagvet',   tier: 1, icon: 'fist',      name: 'Repeat offender', desc: 'Enter the gulag with 50 extra health. Winning pays double.', mods: { duelHp: 50, duelPay: 2 } },
  // ---- gold
  { id: 'allin',      tier: 2, icon: 'dice',      name: 'All or nothing',  desc: 'Head shots pay triple. Any other hit pays half.', mods: { head: 6, points: 0.5 } },
  { id: 'fmj',        tier: 2, icon: 'log',       name: 'Trees are a myth', desc: 'Bullets go through one tree, rock or log.', mods: { pierce: 1 } },
  { id: 'rebound',    tier: 2, icon: 'bounce',    name: 'Trick shot',      desc: 'Bullets bounce once. A bounced hit pays double.', mods: { ricochet: 1 } },
  { id: 'leadcalc',   tier: 2, icon: 'target',    name: 'Did the maths',   desc: 'Your scope shows where to aim at a moving target.', mods: { lead: 1 } },
  { id: 'doubletap',  tier: 2, icon: 'double',    name: 'Double tap',      desc: 'Every third shot chambers itself instantly.', mods: { everyNthFree: 3 } },
  { id: 'bloodhound', tier: 2, icon: 'paw',       name: 'Bloodhound',      desc: 'Hit the animal and see its outline for 5 seconds.', mods: { mark: 5 } },
  { id: 'crowfriend', tier: 2, icon: 'crow',      name: 'Friends in high places', desc: 'Every 15 seconds crows circle roughly above the animal.', mods: { crows: 15 } },
  { id: 'relocate',   tier: 2, icon: 'swap',      name: 'Second home',     desc: 'Press F to move to another nest. Every 15 seconds.', mods: { relocate: 15 } },
  { id: 'overtime',   tier: 2, icon: 'coins',     name: 'Paid by the hit', desc: 'All your hits pay 40% more. The bolt is 25% slower.', mods: { points: 1.4, bolt: 1.25 } },
  // ---- prismatic
  { id: 'thermal',    tier: 3, icon: 'flame',     name: 'Heat vision',     desc: 'Press F for 4 seconds of thermal scope. Every 20 seconds.', mods: { thermal: 20 } },
  { id: 'golden',     tier: 3, icon: 'star',      name: 'Golden bullet',   desc: 'Press F to load one bullet that pays five times. Once a round.', mods: { golden: 1 } },
  { id: 'curve',      tier: 3, icon: 'curve',     name: 'Bend it',         desc: 'Steer the bullet with your mouse while it flies.', mods: { steer: 1 } },
  { id: 'minigun',    tier: 3, icon: 'burst',     name: 'What bolt?',      desc: 'Semi-automatic rifle. Hits pay half.', mods: { bolt: 0.28, points: 0.5 } },
  { id: 'railgun',    tier: 3, icon: 'boom',      name: 'Rail gun',        desc: 'Bullets arrive almost at once. No leading, no drop, no excuses.', mods: { speed: 4 } },
];
export const AUGMENT_BY_ID = Object.fromEntries(AUGMENTS.map(a => [a.id, a]));

/** Combine a list of augment ids into one set of modifiers. */
export function merge(ids = []) {
  const m = baseMods();
  for (const id of ids) { const a = AUGMENT_BY_ID[id]; if (!a) continue; for (const [k, v] of Object.entries(a.mods)) m[k] = MUL.has(k) ? m[k] * v : k === 'zoomExtra' ? Math.max(m[k], v) : m[k] + v; }
  return m;
}
/** Deal three different augments the player does not own yet. rnd() -> 0..1. Later rounds lean to better tiers. */
export function deal(owned, round, rnd, n = 3) {
  const p3 = Math.min(0.3, 0.08 + round * 0.04), p2 = 0.38; const roll = rnd(); const tier = roll < p3 ? 3 : roll < p3 + p2 ? 2 : 1;
  const have = new Set(owned); const oneActive = owned.some(id => ['thermal', 'golden', 'relocate'].includes(id)); // F is one key: only one active augment
  const ok = a => !have.has(a.id) && !(oneActive && ['thermal', 'golden', 'relocate'].includes(a.id));
  let pool = AUGMENTS.filter(a => a.tier === tier && ok(a)); if (pool.length < n) pool = AUGMENTS.filter(ok);
  const out = []; while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0].id); return out;
}
