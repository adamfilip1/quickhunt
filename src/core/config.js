// Shared tuning. Pure data, Node-safe.
export const GAME = 'Hunt and Shoot';
export const VERSION = 2;               // bump when the network format changes
export const MAX_SNIPERS = 10, MIN_SNIPERS = 3;

export const DEFAULTS = {
  huntSeconds: 60,      // 45 | 60 | 90
  hideSeconds: 10,      // 8 | 10 | 15
  pickSeconds: 12,
  resultSeconds: 9,
  podiumSeconds: 20,
  laps: 1,              // how many times everybody is the animal
  botSkill: 'normal',   // easy | normal | hard
  minSnipers: 3,        // empty nests are filled by bots up to this many
  gulag: true, voice: true, augments: true,
};

export const PHASE = { LOBBY: 0, PICK: 1, HIDE: 2, HUNT: 3, SHOWDOWN: 4, RESULT: 5, PODIUM: 6 };

/** What the animal is doing. Drives the animation. */
export const ACT = { MOVE: 0, AIR: 1, CLIMB: 2, SWING: 3, BURROW: 4, BALL: 5, PLAYDEAD: 6, SPECIAL: 7, DEAD: 8, FLY: 9, ROLL: 10, SHELL: 11, SLIDE: 12, SWIM: 13, REST: 14 };

/** How nimble the hunted animals are. Running straight gets you shot, so everything here rewards changing your mind. */
export const AGILE = {
  turn: 1.45, accel: 1.6, brake: 2.2,      // times what the species has by itself
  stamina: 1.5, rest: 5,                   // sprint lasts longer, a full breath takes 5 s
  dodge: { cd: 0.85, dur: 0.3, cost: 0.07, dist: { tiny: 2.7, small: 3, medium: 3.3, large: 3.2, huge: 2.6 } },   // E: a hop sideways without turning first
  crows: { within: 5, after: 7, again: 4.5, late: 30, every: [5.5, 3] },   // who stays inside a circle of 5 m for 7 s gets crows overhead, and everybody can see those. After 30 s they follow wherever it runs
  tired: { from: 30, to: 60, speed: 0.84, breath: 0.45, rest: 2.6, dodge: 2.2 },   // from half a minute on an animal runs out of legs: slower, less breath, longer between two dodges
};

export const SCORE = {
  surviveBonus: 150,    // alive at the end of the hunt
  finalHit: 100,        // on top of the bounty for the hit that ends it
  wrongAnimal: -50,     // shooting a copy instead of the real one
  duelBonus: 100,       // gulag winner, on top of both disputed hits
  longShot: 40,         // hit from beyond longShotM
  longShotM: 110,
};

export const SNIPER = {
  bulletSpeed: 420,     // m/s
  gravity: 9.81, zero: 80, // sights are zeroed at this range (m)
  boltTime: 2.4,        // s between shots
  zooms: [4, 8, 12],
  hipFov: 58, breath: 4.0, // seconds of steady breath
  sway: 0.0022,         // radians at rest while scoped
};

export const DISPUTE_WINDOW = 0.8;     // two different snipers hit within this many seconds -> gulag
export const DUEL = { hp: 100, body: 40, head: 100, leg: 28, mag: 6, reload: 1.5, seconds: 25, rageSeconds: 6.0, speed: 4.6, sprint: 6.4 };

export const LAG = 0.14;               // seconds remote players are drawn in the past
export const PREY_HZ = 20, AIM_HZ = 10;
