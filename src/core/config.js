// Shared tuning. Pure data, Node-safe.
export const GAME = 'Hunt and Shoot';
export const VERSION = 7;               // bump when the network format changes
export const MAX_SNIPERS = 10, MIN_SNIPERS = 3, MAX_HIDERS = 5;

export const DEFAULTS = {
  huntSeconds: 60,      // 45 | 60 | 90
  hideSeconds: 10,      // 8 | 10 | 15
  pickSeconds: 12,
  resultSeconds: 9,
  podiumSeconds: 16,    // after the winner is known
  laps: 1,              // how many times everybody is the animal
  hiders: 1,            // how many animals run at the same time
  botSkill: 'normal',   // easy | normal | hard
  bots: true,           // empty nests are filled by bots ...
  minSnipers: 3,        // ... up to this many snipers. With bots off only people play
  gulag: true, voice: true, augments: true,
  parts: true,          // rifle parts from the armory (shop/items.js) count
  kitSeconds: 18,       // to pick what Space does, once per match
};

export const PHASE = { LOBBY: 0, PICK: 1, HIDE: 2, HUNT: 3, SHOWDOWN: 4, RESULT: 5, PODIUM: 6, KIT: 7 };   // KIT comes first: everybody picks what Space does

/** What the animal is doing. Drives the animation. */
export const ACT = { MOVE: 0, AIR: 1, CLIMB: 2, SWING: 3, BURROW: 4, BALL: 5, PLAYDEAD: 6, SPECIAL: 7, DEAD: 8, FLY: 9, ROLL: 10, SHELL: 11, SLIDE: 12, SWIM: 13, REST: 14 };

/** How nimble the hunted animals are. Running straight gets you shot, so everything here rewards changing your mind. */
export const AGILE = {
  turn: 1.45, accel: 1.6, brake: 2.2,      // times what the species has by itself
  stamina: 1.5, rest: 5,                   // sprint lasts longer, a full breath takes 5 s
  dodge: { dur: 0.3, cost: 0.07, cd: { tiny: 1.3, small: 1.2, medium: 1.0, large: 0.9, huge: 1.0 }, dist: { tiny: 1.7, small: 2.1, medium: 2.8, large: 3.8, huge: 3.8 } },   // E: a hop sideways without turning first. The bigger the target, the more it needs
  crows: { within: 5, after: 7, again: 4.5, late: 30, every: [5.5, 3] },   // who stays inside a circle of 5 m for 7 s gets crows overhead, and everybody can see those. After 30 s they follow wherever it runs
  tired: { from: 30, to: 60, speed: 0.84, breath: 0.45, rest: 2.6, dodge: 2.2 },   // from half a minute on an animal runs out of legs: slower, less breath, longer between two dodges
};

/** Seconds the big animals' tricks keep the snipers busy. */
export const DAZE = { quake: 5, roar: 3, throw: 4, mud: 4, spit: 4.5, dazzle: 3 };

export const SCORE = {
  surviveBonus: 150,    // alive at the end of the hunt
  finalHit: 100,        // on top of the bounty for the hit that ends it
  wrongAnimal: -50,     // shooting a copy instead of the real one
  duelBonus: 100,       // gulag winner, on top of both disputed hits
  longShot: 40,         // hit from beyond longShotM
  longShotM: 110,
  award: 60,            // for every title handed out on the last screen: nobody has won before it is over
  king: 100,            // for bringing down the animal of whoever wears the crown
};
/** Bets on a duel in the gulag: points of this match, nothing else. One press of a key puts step on somebody, up to max. Whoever is right gets it back twice. */
export const BET = { step: 25, max: 150 };

export const SNIPER = {
  bulletSpeed: 640,     // m/s
  gravity: 9.81, zero: 80, // sights are zeroed at this range (m)
  boltTime: 1.9,        // s between shots
  camSeconds: 2.3,      // roughly how long the bullet cam takes (sniper/bulletcam.js, CUT); tools/human.mjs reckons with it
  zooms: [4, 8, 12],
  hipFov: 58, breath: 4.0, // seconds of steady breath
  sway: 0.0017,         // radians at rest while scoped
};

/** The longer the hunt, the better the rifles. Times are for a hunt of 60 s, other lengths scale. Everybody sees it coming on the clock. */
export const LATE = {
  heat: { tiny: 20, small: 25, medium: 30, large: 30, huge: 30 },   // s, by the size of the animal: the small ones are hard enough to hit. Heat scopes: the animal glows through leaves, a dot shows where to aim, the bolt is quicker and bullets fly faster
  buck: { tiny: 30, small: 37, medium: 45, large: 45, huge: 45 },   // s: buckshot. Every shot is a handful of bullets
  bolt: 0.8, speed: 1.4, pellets: 8, spread: 0.0052,   // spread in radians: a circle of about 0.8 m at 80 m
};
/** Seconds into the hunt when a step begins, for this animal, or for these (then it is something in between). */
export const lateAt = (key, huntSeconds, sp) => { const L = (Array.isArray(sp) ? sp : [sp]).map(s => LATE[key][s?.size || 'medium']); return L.reduce((a, b) => a + b, 0) / Math.max(1, L.length) * huntSeconds / 60; };

export const DISPUTE_WINDOW = 1;       // two different snipers hit within this many seconds -> gulag. Also when the second bullet finds the animal already dead: who killed it?
export const DISPUTE_EARLY = [0.8, 0.35], DISPUTE_MAX = 2;   // the same for hits that do not end the hunt: animals with up to three lives, and tougher ones (they take hits all the time). At most two of those in a round
export const DUEL = { hp: 100, body: 40, head: 100, leg: 28, mag: 6, reload: 1.5, seconds: 25, rageSeconds: 6.0, speed: 4.6, sprint: 6.4 };

export const LAG = 0.14;               // seconds remote players are drawn in the past
export const PREY_HZ = 20, AIM_HZ = 10;
