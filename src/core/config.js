// Shared tuning. Pure data, Node-safe.
export const GAME = 'Quick Hunt';
export const VERSION = 1;               // bump when the network format changes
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
  gulag: true, voice: true, wildlife: true, augments: true,
};

export const PHASE = { LOBBY: 0, PICK: 1, HIDE: 2, HUNT: 3, SHOWDOWN: 4, RESULT: 5, PODIUM: 6 };

/** What the animal is doing. Drives the animation. */
export const ACT = { MOVE: 0, AIR: 1, CLIMB: 2, SWING: 3, BURROW: 4, BALL: 5, PLAYDEAD: 6, SPECIAL: 7, DEAD: 8, FLY: 9, ROLL: 10, SHELL: 11, SLIDE: 12, SWIM: 13, REST: 14 };

export const SCORE = {
  surviveBonus: 150,    // alive at the end of the hunt
  finalHit: 100,        // on top of the bounty for the hit that ends it
  wrongAnimal: -50,     // shooting the wildlife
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
