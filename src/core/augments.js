// Sniper augments: one of three each round, kept for the whole match. Pure data, Node-safe.
// tier: 1 silver, 2 gold, 3 prismatic. mods multiply (MUL), take the larger one (MAX) or add into the values from baseMods(); see merge().
// active: { cd, uses } = needs a key (F, then G). cd in seconds, uses = how often per round (0 = as often as you like).
// What an active one does is in core/gear.js; bots only get passive ones.
export const baseMods = () => ({
  bolt: 1, sway: 1, breath: 1, speed: 1, points: 1, head: 1, final: 1, pierce: 0, ricochet: 0, bounce: 2, dmg: 1, slow: 0, fan: 0, boom: 0,
  hear: 1, early: 0, duelHp: 0, duelPay: 1, talkPay: 0, lead: 0, first: 1, mark: 0, legs: 1, thermal: 0, steer: 0, crows: 0,
  call: 0, trap: 0, flare: 0, freeze: 0, strike: 0, meteor: 0, auto: 0,
});
const MUL = new Set(['bolt', 'sway', 'breath', 'speed', 'points', 'head', 'final', 'hear', 'duelPay', 'first', 'legs']), MAX = new Set(['bounce', 'dmg', 'fan', 'boom', 'slow', 'thermal', 'lead', 'steer', 'crows', 'mark', 'auto']);

export const AUGMENTS = [
  // ---- silver
  { id: 'fasthands',  tier: 1, icon: 'bolt',      name: 'Fast hands',      desc: 'Work the bolt 40% faster.', mods: { bolt: 0.6 } },
  { id: 'ironlungs',  tier: 1, icon: 'lungs',     name: 'Statue',          desc: 'Your scope does not sway. At all.', mods: { sway: 0, breath: 2 } },
  { id: 'magnum',     tier: 1, icon: 'bullet',    name: 'Hot loads',       desc: 'Bullets fly twice as fast. Aim where it is, not where it will be.', mods: { speed: 2 } },
  { id: 'leadcalc',   tier: 1, icon: 'target',    name: 'Did the maths',   desc: 'A dot in your scope shows where to aim. From the first second.', mods: { lead: 1 } },
  { id: 'earlybird',  tier: 1, icon: 'eye',       name: 'Peeking',         desc: 'Your blindfold comes off 4 seconds early. You see where it hides.', mods: { early: 4 } },
  { id: 'cardio',     tier: 1, icon: 'swap',      name: 'Cardio',          desc: 'Change nests three times as often. The animal hates this.', mods: { legs: 0.33 } },
  { id: 'duckcall',   tier: 1, icon: 'mic',       name: 'Duck call',       desc: 'Blow it and the animal has to answer. Out loud.', active: { cd: 9 }, mods: { call: 1 } },
  { id: 'gulagvet',   tier: 1, icon: 'fist',      name: 'Repeat offender', desc: 'Enter the gulag with 50 extra health. Winning pays double.', mods: { duelHp: 50, duelPay: 2 } },
  { id: 'headhunter', tier: 1, icon: 'crosshair', name: 'Headhunter',      desc: 'Head shots pay triple.', mods: { head: 3 } },
  { id: 'snitch',     tier: 1, icon: 'ear',       name: 'Snitch',          desc: 'Get 25 points every time the animal makes a sound. And hear exactly where.', mods: { talkPay: 25, hear: 0.3 } },
  // ---- gold
  { id: 'threepiece', tier: 2, icon: 'double',    name: 'Three-piece',     desc: 'Every shot is three bullets, side by side.', mods: { fan: 3 } },
  { id: 'elephantgun', tier: 2, icon: 'boom',     name: 'Elephant gun',    desc: 'Every hit counts as two. The big ones felt safe until now.', mods: { dmg: 2 } },
  { id: 'fmj',        tier: 2, icon: 'log',       name: 'Trees are a myth', desc: 'Bullets go through three trees, rocks or logs.', mods: { pierce: 3 } },
  { id: 'rebound',    tier: 2, icon: 'bounce',    name: 'Trick shot',      desc: 'Bullets bounce twice. A bounced hit pays triple.', mods: { ricochet: 2, bounce: 3 } },
  { id: 'tranq',      tier: 2, icon: 'low',       name: 'Sleepy darts',    desc: 'A hit makes the animal half as fast for 5 seconds.', mods: { slow: 5 } },
  { id: 'bloodhound', tier: 2, icon: 'paw',       name: 'Bloodhound',      desc: 'Hit the animal and see it through everything for 10 seconds.', mods: { mark: 10 } },
  { id: 'crowfriend', tier: 2, icon: 'crow',      name: 'Friends in high places', desc: 'Every 8 seconds crows circle right above the animal.', mods: { crows: 8 } },
  { id: 'beartrap',   tier: 2, icon: 'trap',      name: 'Bear trap',       desc: 'Throw a trap where you aim. Whoever steps in stays for 3 seconds. Two per round.', active: { cd: 4, uses: 2 }, mods: { trap: 1 } },
  { id: 'flare',      tier: 2, icon: 'star',      name: 'Flare gun',       desc: 'Lights up 18 metres for 8 seconds. Everybody sees the animal in it, through anything.', active: { cd: 16 }, mods: { flare: 1 } },
  { id: 'executioner', tier: 2, icon: 'coins',    name: 'Last word',       desc: 'The hit that ends the hunt pays three times.', mods: { final: 3 } },
  // ---- prismatic
  { id: 'curve',      tier: 3, icon: 'curve',     name: 'Bend it',         desc: 'Steer the bullet with your mouse while it flies.', mods: { steer: 1 } },
  { id: 'minigun',    tier: 3, icon: 'burst',     name: 'What bolt?',      desc: 'Hold the button. It keeps shooting. Hits pay half.', mods: { auto: 1, bolt: 0.24, points: 0.5 } },
  { id: 'railgun',    tier: 3, icon: 'zoom',      name: 'Rail gun',        desc: 'Bullets arrive at once and go through everything. No leading, no excuses.', mods: { speed: 5, pierce: 5 } },
  { id: 'thermal',    tier: 3, icon: 'flame',     name: 'Heat vision',     desc: 'Your scope sees heat. All the time.', mods: { thermal: 1 } },
  { id: 'boomtips',   tier: 3, icon: 'spread',    name: 'Explosive tips',  desc: 'Bullets blow up where they land. Close is finally close enough.', mods: { boom: 1 } },
  { id: 'headlights', tier: 3, icon: 'lights',       name: 'Headlights',      desc: 'The animal freezes for 2 seconds. You know the look.', active: { cd: 22 }, mods: { freeze: 1 } },
  { id: 'airstrike',  tier: 3, icon: 'boom',      name: 'Air support',     desc: 'Mark a spot. Three seconds later twelve shells fall on it. Once a round.', active: { cd: 0, uses: 1 }, mods: { strike: 1 } },
  { id: 'meteor',     tier: 3, icon: 'meteor',    name: 'Act of God',      desc: 'Order a meteorite and aim it yourself. It needs a moment to get here. Once a round.', active: { cd: 0, uses: 1 }, mods: { meteor: 1 } },
];
export const AUGMENT_BY_ID = Object.fromEntries(AUGMENTS.map(a => [a.id, a]));
/** Which keys the active ones sit on, in the order somebody got them. */
export const GEAR_KEYS = ['F', 'G'];
export const actives = ids => (ids || []).filter(id => AUGMENT_BY_ID[id]?.active).slice(0, GEAR_KEYS.length);

/** Combine a list of augment ids into one set of modifiers. */
export function merge(ids = []) {
  const m = baseMods();
  for (const id of ids) { const a = AUGMENT_BY_ID[id]; if (!a) continue; for (const [k, v] of Object.entries(a.mods)) m[k] = MUL.has(k) ? m[k] * v : MAX.has(k) ? Math.max(m[k], v) : m[k] + v; }
  return m;
}
/** Deal three different augments the player does not own yet. rnd() -> 0..1. Later rounds lean to better tiers. */
export function deal(owned, round, rnd, n = 3) {
  const p3 = Math.min(0.45, 0.2 + round * 0.06), p2 = 0.45, roll = rnd(), tier = roll < p3 ? 3 : roll < p3 + p2 ? 2 : 1, have = new Set(owned), full = actives(owned).length >= GEAR_KEYS.length;
  // two ways to change what a bullet does do not add up, so nobody is offered the second one
  const clash = { curve: ['minigun', 'threepiece', 'railgun', 'magnum'], minigun: ['curve', 'fasthands'], threepiece: ['curve'], railgun: ['curve', 'magnum', 'fmj'], fmj: ['railgun'], magnum: ['curve', 'railgun'], fasthands: ['minigun'], thermal: ['flare'], flare: ['thermal'] };
  const ok = a => !have.has(a.id) && !(full && a.active) && !(clash[a.id] || []).some(q => have.has(q)); let pool = AUGMENTS.filter(a => a.tier === tier && ok(a)); if (pool.length < n) pool = AUGMENTS.filter(ok);
  const out = []; while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0].id); return out;
}
