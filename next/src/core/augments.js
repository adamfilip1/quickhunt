// Sniper augments: one of three each round, kept for the whole match. Pure data, Node-safe.
// tier: 1 silver, 2 gold, 3 prismatic. mods multiply (MUL), take the larger one (MAX) or add into the values from baseMods(); see merge().
// active: { cd, uses } = needs a key (F, then G). cd in seconds, uses = how often per round (0 = as often as you like).
// curse: something that is wrong with every hunted animal as long as somebody in a nest owns this (core/curses.js). One per match is enough, so nobody else is offered it.
// What an active one does is in core/gear.js; bots only get passive ones, and none of those marked human.
export const baseMods = () => ({
  bolt: 1, sway: 1, breath: 1, speed: 1, points: 1, head: 1, final: 1, pierce: 0, ricochet: 0, bounce: 2, dmg: 1, slow: 0, fan: 0, boom: 0,
  hear: 1, early: 0, duelHp: 0, duelPay: 1, talkPay: 0, lead: 0, first: 1, mark: 0, legs: 1, thermal: 0, crows: 0,
  call: 0, trap: 0, flare: 0, strike: 0, meteor: 0, auto: 0,
  melon: 0, air: 1, missPay: 0, photo: 0, tax: 0, hicPay: 0, popPay: 0, bell: 0, bees: 0, banana: 0, piano: 0, disco: 0,
  twin: 0, pull: 0, dice: 0,   // only from the armory: two barrels, a wheel that pulls to the left, fuzzy dice
});
const MUL = new Set(['bolt', 'sway', 'breath', 'speed', 'points', 'head', 'final', 'hear', 'duelPay', 'first', 'legs', 'air']), MAX = new Set(['bounce', 'dmg', 'fan', 'boom', 'slow', 'thermal', 'lead', 'crows', 'mark', 'auto', 'melon']);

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
  { id: 'trophy',     tier: 1, icon: 'trophy',    name: 'Participation trophy', desc: 'Every miss pays 15 points. You tried.', human: true, mods: { missPay: 15 } },
  { id: 'paparazzi',  tier: 1, icon: 'camera',    name: 'Wildlife photographer', desc: 'Keep the animal in your scope and earn 8 points a second. You do not even have to shoot.', human: true, mods: { photo: 12 } },
  { id: 'catbell',    tier: 1, icon: 'bell',      name: 'Cat bell',        desc: 'The animal wears a little bell. It rings whenever it runs.', curse: true, mods: { bell: 1 } },
  { id: 'hiccups',    tier: 1, icon: 'hic',       name: 'Hiccups',         desc: 'Every few seconds the animal has to jump, and everybody hears it. 10 points for you each time.', curse: true, mods: { hicPay: 10 } },
  { id: 'identity',   tier: 1, icon: 'masks',     name: 'Identity crisis', desc: 'The animal sounds like something else entirely. Every 6 seconds, very loudly.', curse: true, mods: { hear: 0.4 } },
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
  { id: 'taxman',     tier: 2, icon: 'percent',   name: 'Tax office',      desc: 'You get 20% of what the other snipers earn. They know where to complain.', mods: { tax: 0.2 } },
  { id: 'balloon',    tier: 2, icon: 'balloon',   name: 'Birthday boy',    desc: 'A balloon on a string follows the animal everywhere. Popping it pays 50 points, and you get 25 even if somebody else does.', curse: true, mods: { popPay: 25 } },
  { id: 'moon',       tier: 2, icon: 'moon',      name: 'Moon gravity',    desc: 'The animal jumps far too high and comes down when it comes down. Hits in the air pay you double.', curse: true, mods: { air: 2 } },
  { id: 'banana',     tier: 2, icon: 'banana',    name: 'Potassium',       desc: 'Throw a banana where you aim. Whoever runs over it keeps going for a while. Three per round.', active: { cd: 3, uses: 3 }, mods: { banana: 1 } },
  { id: 'bees',       tier: 2, icon: 'bee',       name: 'Bees',            desc: 'Send a swarm to the best of the other snipers. They have six busy seconds.', active: { cd: 24 }, mods: { bees: 1 } },
  // ---- prismatic
  { id: 'melons',     tier: 3, icon: 'melon',     name: 'Fruit salad',     desc: 'Your rifle shoots watermelons. Slow, round and nearly a metre wide.', mods: { melon: 1, speed: 0.4 } },
  { id: 'bighead',    tier: 3, icon: 'bighead',   name: 'Big head mode',   desc: 'The head of the animal is twice as big. Head shots pay you double.', curse: true, mods: { head: 2 } },
  { id: 'iceage',     tier: 3, icon: 'snow',      name: 'Ice age',         desc: 'The whole hollow is frozen. The animal can run. It just cannot stop.', curse: true, mods: {} },
  { id: 'minigun',    tier: 3, icon: 'burst',     name: 'What bolt?',      desc: 'Hold the button. It keeps shooting. Hits pay half.', mods: { auto: 1, bolt: 0.24, points: 0.5 } },
  { id: 'railgun',    tier: 3, icon: 'zoom',      name: 'Rail gun',        desc: 'Bullets arrive at once and go through everything. No leading, no excuses.', mods: { speed: 5, pierce: 5 } },
  { id: 'thermal',    tier: 3, icon: 'flame',     name: 'Heat vision',     desc: 'Your scope sees heat. All the time.', mods: { thermal: 1 } },
  { id: 'boomtips',   tier: 3, icon: 'spread',    name: 'Explosive tips',  desc: 'Bullets blow up where they land. Close is finally close enough.', mods: { boom: 1 } },
  { id: 'piano',      tier: 3, icon: 'piano',     name: 'Grand piano',     desc: 'Drop a grand piano on a spot. It will be out of tune afterwards. Twice a round.', active: { cd: 6, uses: 2 }, mods: { piano: 1 } },
  { id: 'disco',      tier: 3, icon: 'disco',     name: 'Disco',           desc: 'A mirror ball hangs over the animal for 7 seconds. Everybody sees it, and it cannot stop dancing.', active: { cd: 22 }, mods: { disco: 1 } },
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
/** Deal three different augments the player does not own yet. rnd() -> 0..1. Later rounds lean to better tiers. taken: curses that are already on the animal. */
export function deal(owned, round, rnd, n = 3, taken = []) {
  const p3 = Math.min(0.45, 0.2 + round * 0.06), p2 = 0.45, roll = rnd(), tier = roll < p3 ? 3 : roll < p3 + p2 ? 2 : 1, have = new Set(owned), full = actives(owned).length >= GEAR_KEYS.length;
  const ok = a => !have.has(a.id) && !taken.includes(a.id) && !(full && a.active) && !(CLASH[a.id] || []).some(q => have.has(q)); let pool = AUGMENTS.filter(a => a.tier === tier && ok(a)); if (pool.length < n) pool = AUGMENTS.filter(ok);
  const out = []; while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0].id); return out;
}
/** Two ways to change what a bullet does do not add up, so nobody is offered the second one. */
const CLASH = {}; for (const [a, ...L] of [['melons', 'minigun', 'threepiece', 'railgun', 'magnum', 'fmj', 'rebound'], ['minigun', 'fasthands', 'trophy'], ['railgun', 'magnum', 'fmj'], ['thermal', 'flare']]) for (const b of L) { (CLASH[a] ||= []).push(b); (CLASH[b] ||= []).push(a); }
