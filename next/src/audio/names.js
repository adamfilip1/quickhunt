// Hunt and Shoot - every name audio.play(name, { at, gain, rate, delay }) understands. Pure data, Node-safe.
//
// Fields (all optional except `g`):
//   g     file group in assets/audio/manifest.json (a group is downloaded the first time one of its sounds is needed)
//   v     base volume (1)            det   random detune, +- share of the playback rate (0.04)
//   max   how many may sound at once (6); the oldest one is faded out when a new one starts
//   ref   distance in metres at which a positional sound starts to fade (6)     roll   how fast it fades (1)
//   wet   how much of it goes into the forest / gulag echo, 0..1 (0.25)
//   loop  true: plays until handle.stop()      bus   'effects' (default) | 'cam' (not ducked) | 'ui' (never positional)
//
// Unknown names are ignored silently (one console.info), so it is safe to call a name before its sound exists.

export const NAMES = {
  // ------------------------------------------------------------------ interface
  hover:          { g: 'ui', bus: 'ui', v: 0.35, max: 2 },            // pointer over a button: tiny dry wood tick
  click:          { g: 'ui', bus: 'ui', v: 0.7, max: 3 },             // button press
  back:           { g: 'ui', bus: 'ui', v: 0.6, max: 2 },             // close, cancel
  confirm:        { g: 'ui', bus: 'ui', v: 0.7, max: 2 },             // settings saved, code copied
  error:          { g: 'ui', bus: 'ui', v: 0.7, max: 1 },             // wrong code, not allowed (a small deflating honk)
  toggle:         { g: 'ui', bus: 'ui', v: 0.6, max: 2 },             // switch, slider step
  toast:          { g: 'ui', bus: 'ui', v: 0.6, max: 2 },             // small message appears
  join:           { g: 'ui', bus: 'ui', v: 0.7, max: 2 },             // a player joins the lobby
  leave:          { g: 'ui', bus: 'ui', v: 0.7, max: 2 },             // a player leaves
  ready:          { g: 'ui', bus: 'ui', v: 0.8, max: 2 },             // ready button: rifle bolt snap
  cardDeal:       { g: 'ui', bus: 'ui', v: 0.7, max: 5 },             // one card slides onto the table (call per card, 90 ms apart)
  cardFlip:       { g: 'ui', bus: 'ui', v: 0.7, max: 3 },             // card turned / hovered animal card
  lockIn:         { g: 'ui', bus: 'ui', v: 0.9, max: 1 },             // choice made: stamp on paper
  tierSilver:     { g: 'ui', bus: 'ui', v: 0.7, max: 1 },             // augment offer appears, by tier
  tierGold:       { g: 'ui', bus: 'ui', v: 0.75, max: 1 },
  tierPrismatic:  { g: 'ui', bus: 'ui', v: 0.8, max: 1 },
  tick:           { g: 'ui', bus: 'ui', v: 0.55, max: 2 },            // countdown second
  tickLast:       { g: 'ui', bus: 'ui', v: 0.75, max: 2 },            // last 5 seconds
  hideStart:      { g: 'ui', bus: 'ui', v: 0.8, max: 1 },             // "hide!": short low string stinger
  go:             { g: 'ui', bus: 'ui', v: 0.9, max: 1 },             // hunt begins: hunting horn call
  timeUp:         { g: 'ui', bus: 'ui', v: 0.9, max: 1 },             // the animal survived the hunt: horn that gives up
  point:          { g: 'ui', bus: 'ui', v: 0.35, max: 4 },            // score counting up, one step
  coins:          { g: 'ui', bus: 'ui', v: 0.7, max: 2 },             // a bigger payout
  hitMarker:      { g: 'ui', bus: 'ui', v: 0.8, max: 2 },             // you hit it
  headshot:       { g: 'ui', bus: 'ui', v: 0.9, max: 1 },             // you hit the head: marker with a little bell
  survived:       { g: 'ui', bus: 'ui', v: 0.8, max: 1 },             // you made it (animal side)
  dispute:        { g: 'ui', bus: 'ui', v: 0.95, max: 1 },            // two hits at once: orchestra stab
  drumroll:       { g: 'ui', bus: 'ui', v: 0.8, max: 1 },             // 2.6 s snare roll with final hit, before a winner is shown
  sadTrombone:    { g: 'ui', bus: 'ui', v: 0.8, max: 1 },             // last place

  // ------------------------------------------------------------------ rifle, sniper nest (audio.shot() plays the shots itself)
  rifle:          { g: 'rifle', v: 1, max: 4, wet: 0.2, ref: 30 },    // my own shot, dry; prefer audio.shot({ mine: true })
  rifleTail:      { g: 'rifle-tail', v: 0.8, max: 3, wet: 0 },             // its long echo
  rifleFar:       { g: 'rifle', v: 0.5, max: 6, wet: 0.16, ref: 60, roll: 0.6 }, // somebody else's muzzle boom
  crackFar:       { g: 'rifle', v: 0.5, max: 6, wet: 0.14, ref: 60, roll: 0.6 }, // supersonic crack, arrives before the boom
  boltOpen:       { g: 'rifle', v: 0.8, max: 2, wet: 0.08 },          // up and back
  boltClose:      { g: 'rifle', v: 0.8, max: 2, wet: 0.08 },          // forward and down
  casing:         { g: 'rifle', v: 0.5, max: 3, wet: 0.1 },           // brass case on the wooden floor
  dryFire:        { g: 'rifle', v: 0.7, max: 1, wet: 0.05 },          // click, nothing happens
  scopeIn:        { g: 'rifle', v: 0.55, max: 1, wet: 0 },            // cloth and stock against the cheek
  scopeOut:       { g: 'rifle', v: 0.45, max: 1, wet: 0 },
  zoom:           { g: 'rifle', v: 0.5, max: 2, wet: 0 },             // zoom ring notch
  breathIn:       { g: 'rifle', v: 0.5, max: 1, wet: 0 },             // start holding breath
  breathOut:      { g: 'rifle', v: 0.45, max: 1, wet: 0 },            // let go calmly
  gasp:           { g: 'rifle', v: 0.6, max: 1, wet: 0 },             // ran out of air
  heartbeat:      { g: 'rifle', v: 0.7, max: 2, wet: 0, det: 0.01 },  // one lub-dub
  heartbeatLoop:  { g: 'rifle', v: 0.7, max: 1, wet: 0, det: 0, loop: true }, // while holding breath; handle.rate(1.3) speeds it up
  blindfoldOn:    { g: 'rifle', v: 0.6, max: 1, wet: 0 },
  blindfoldOff:   { g: 'rifle', v: 0.6, max: 1, wet: 0 },
  splat:          { g: 'rifle', v: 0.9, max: 2, wet: 0 },             // camel spit on the lens
  goldenLoad:     { g: 'rifle', v: 0.8, max: 1, wet: 0.05 },          // golden bullet goes in
  thermalOn:      { g: 'rifle', v: 0.6, max: 1, wet: 0 },
  thermalOff:     { g: 'rifle', v: 0.6, max: 1, wet: 0 },
  relocate:       { g: 'rifle', v: 0.7, max: 1, wet: 0 },             // running to another nest: boots, ladder, panting (1.4 s)

  // ------------------------------------------------------------------ bullets arriving
  whizz:          { g: 'impact', v: 1, max: 5, wet: 0.2, ref: 8 },    // bullet passes close by; prefer audio.whizz(at)
  hitDirt:        { g: 'impact', v: 0.9, max: 5, ref: 14, wet: 0.3 }, // ground: leaf, grass, mud, path
  hitWood:        { g: 'impact', v: 0.95, max: 5, ref: 16, wet: 0.35 }, // tree, log, stump
  hitRock:        { g: 'impact', v: 0.9, max: 5, ref: 18, wet: 0.35 },
  hitWater:       { g: 'impact', v: 0.9, max: 4, ref: 14, wet: 0.3 },
  hitMetal:       { g: 'impact', v: 0.8, max: 4, ref: 14, wet: 0.3 },
  hitAnimal:      { g: 'impact', v: 1, max: 4, ref: 18, wet: 0.25 },  // soft thump, never gory
  ricochet:       { g: 'impact', v: 0.9, max: 4, ref: 20, wet: 0.4 },
  deflect:        { g: 'impact', v: 1, max: 3, ref: 20, wet: 0.3 },   // greased, armoured, shell or rolled up: comic "p-toing"
  explosion:      { g: 'impact', v: 0.62, max: 3, ref: 40, wet: 0.6 },   // air strike, explosive tips, an elephant stamping

  // ------------------------------------------------------------------ what shooters throw, blow and drink (core/kits.js) and the meteorite
  throw:          { g: 'kit', v: 0.8, max: 3, ref: 12 },
  glass:          { g: 'kit', v: 1, max: 3, ref: 26, wet: 0.35 },     // a molotov lands: glass, then the fuel
  fire:           { g: 'kit', v: 0.9, max: 3, ref: 14, det: 0.02, loop: true },
  flash:          { g: 'kit', v: 1, max: 2, ref: 34, wet: 0.5 },
  sonar:          { g: 'kit', v: 0.8, max: 2, ref: 60, roll: 0.5, wet: 0.4, det: 0 },
  slurp:          { g: 'kit', v: 0.8, max: 1, wet: 0.05 },            // coffee
  whistle:        { g: 'kit', v: 0.7, max: 1, ref: 50, wet: 0.45, det: 0 },
  meteorIn:       { g: 'kit', v: 1, max: 1, wet: 0.2, det: 0 },       // 2.6 s, ends with the impact
  meteorHit:      { g: 'kit', v: 1, max: 1, ref: 90, roll: 0.5, wet: 0.5, det: 0 },

  // ------------------------------------------------------------------ the silly part of the arsenal (core/pranks.js) and the odd bullets (sniper/ammo.js)
  jingle:         { g: 'fun', v: 0.62, max: 4, ref: 16, wet: 0.3 },   // the cat bell
  shutter:        { g: 'fun', v: 0.6, max: 1, wet: 0 },               // a photo
  pop:            { g: 'fun', v: 1, max: 2, ref: 40, wet: 0.5 },      // the balloon
  slip:           { g: 'fun', v: 0.9, max: 2, ref: 34, wet: 0.35 },   // whoops
  fallIn:         { g: 'fun', v: 0.8, max: 2, ref: 50, wet: 0.35, det: 0 }, // 1.35 s: something heavy is coming down
  pianoHit:       { g: 'fun', v: 1, max: 2, ref: 70, roll: 0.6, wet: 0.5, det: 0 },
  squish:         { g: 'fun', v: 1, max: 3, ref: 30, wet: 0.3 },      // a watermelon arrives
  bees:           { g: 'fun', v: 0.8, max: 2, ref: 12, det: 0.02, loop: true },
  disco:          { g: 'fun', v: 0.8, max: 1, ref: 30, wet: 0.35, det: 0, loop: true },
  quack:          { g: 'fun', v: 0.9, max: 2, ref: 20, wet: 0.2 },
  squeaky:        { g: 'fun', v: 0.8, max: 2, ref: 20, wet: 0.2 },
  bonk:           { g: 'fun', v: 1, max: 2, ref: 24, wet: 0.3 },
  crunch:         { g: 'fun', v: 0.9, max: 2, ref: 20, wet: 0.2 },
  honk:           { g: 'fun', v: 0.8, max: 2, ref: 24, wet: 0.2 },
  boing:          { g: 'fun', v: 0.8, max: 2, ref: 24, wet: 0.2 },

  // ------------------------------------------------------------------ the last screen and the armory
  chaching:       { g: 'show', bus: 'ui', v: 0.7, max: 2 },           // something was bought
  suspense:       { g: 'show', bus: 'ui', v: 0.6, max: 1, det: 0, loop: true }, // a snare that waits for a name; handle.rate() for more suspense
  reveal:         { g: 'show', bus: 'ui', v: 0.8, max: 2, det: 0.02 }, // the name
  fanfare:        { g: 'show', bus: 'ui', v: 0.85, max: 1, det: 0 },  // the winner

  // ------------------------------------------------------------------ bullet cam (played by audio.bulletCam(), listed for tests)
  camStart:       { g: 'cam', bus: 'cam', v: 1, max: 1, wet: 0, det: 0 },
  camLoop:        { g: 'cam', bus: 'cam', v: 0.8, max: 1, wet: 0, det: 0, loop: true },
  camPass:        { g: 'cam', bus: 'cam', v: 0.8, max: 4, wet: 0, det: 0.12 },
  camDrop:        { g: 'cam', bus: 'cam', v: 1, max: 1, wet: 0, det: 0 },
  camHit:         { g: 'cam', bus: 'cam', v: 1, max: 2, wet: 0, det: 0.02 },
  camMiss:        { g: 'cam', bus: 'cam', v: 1, max: 2, wet: 0, det: 0.02 },
  camEnd:         { g: 'cam', bus: 'cam', v: 0.7, max: 1, wet: 0, det: 0 },

  // ------------------------------------------------------------------ the animal moving about (audio.step() picks the right step)
  stepLeaf:       { g: 'steps', v: 0.7, max: 8, ref: 4, wet: 0.12, det: 0.08 },
  stepGrass:      { g: 'steps', v: 0.7, max: 8, ref: 4, wet: 0.12, det: 0.08 },
  stepMud:        { g: 'steps', v: 0.7, max: 8, ref: 4, wet: 0.12, det: 0.08 },
  stepRock:       { g: 'steps', v: 0.7, max: 8, ref: 4, wet: 0.2, det: 0.06 },
  stepPath:       { g: 'steps', v: 0.7, max: 8, ref: 4, wet: 0.12, det: 0.08 },
  stepWater:      { g: 'steps', v: 0.8, max: 6, ref: 6, wet: 0.2, det: 0.08 },
  stepWood:       { g: 'steps', v: 0.7, max: 8, ref: 4, wet: 0.12, det: 0.06 }, // nest floor, logs
  stepHoof:       { g: 'steps', v: 0.7, max: 8, ref: 6, wet: 0.15, det: 0.07 }, // layer for hoofed animals
  stepHeavy:      { g: 'steps', v: 1, max: 6, ref: 16, wet: 0.2, det: 0.08 },   // layer for elephants and friends: the ground answers

  jump:           { g: 'world', v: 0.7, max: 3, ref: 6 },             // push-off
  land:           { g: 'world', v: 0.8, max: 3, ref: 8 },
  landHeavy:      { g: 'world', v: 1, max: 2, ref: 16 },
  rustle:         { g: 'world', v: 0.7, max: 4, ref: 6, det: 0.12 },  // tall grass, fern
  bush:           { g: 'world', v: 0.8, max: 3, ref: 8, det: 0.1 },   // crashing through a bush
  twig:           { g: 'world', v: 0.8, max: 3, ref: 10, wet: 0.35 }, // a branch snaps under a careful foot
  splash:         { g: 'world', v: 1, max: 3, ref: 12, wet: 0.3 },    // into the pond
  splashSmall:    { g: 'world', v: 0.8, max: 4, ref: 8, wet: 0.3 },
  swim:           { g: 'world', v: 0.6, max: 3, ref: 6 },             // one stroke
  climb:          { g: 'world', v: 0.7, max: 3, ref: 8 },             // claws on bark, one pull
  swing:          { g: 'world', v: 0.8, max: 3, ref: 8 },             // branch bends, whoosh, leaves
  slide:          { g: 'world', v: 0.8, max: 2, ref: 8 },             // belly slide over leaves
  roll:           { g: 'world', v: 0.8, max: 2, ref: 8 },             // rolling ball / barrel roll
  shellIn:        { g: 'world', v: 0.8, max: 2, ref: 8 },             // pop, closed
  shellOut:       { g: 'world', v: 0.8, max: 2, ref: 8 },
  burrowIn:       { g: 'world', v: 1, max: 2, ref: 10 },              // frantic digging
  burrowLoop:     { g: 'world', v: 0.7, max: 2, ref: 8, loop: true, det: 0 }, // tunnelling; move it with handle.move(p)
  burrowOut:      { g: 'world', v: 1, max: 2, ref: 10 },              // pops out of the ground
  birds:          { g: 'world', v: 1, max: 3, ref: 40, roll: 0.7, wet: 0.35 }, // flock bursts out of a tree, readable from 90 m
  wings:          { g: 'world', v: 0.8, max: 3, ref: 8 },             // a few flaps (chicken, crow)
  crow:           { g: 'world', v: 0.8, max: 3, ref: 30, roll: 0.7, wet: 0.45 }, // one far-off caw
  crows:          { g: 'world', v: 0.9, max: 2, ref: 40, roll: 0.7, wet: 0.45 }, // circling crows, about 4 s
  woodpecker:     { g: 'world', v: 0.7, max: 2, ref: 30, roll: 0.7, wet: 0.5 },
  creak:          { g: 'world', v: 0.7, max: 2, ref: 14, wet: 0.35 }, // a trunk leaning in the wind
  cuckoo:         { g: 'world', v: 0.6, max: 1, ref: 40, roll: 0.7, wet: 0.5 },
  cloudDust:      { g: 'world', v: 1, max: 2, ref: 14 },              // dust bath, stomp
  cloudGreen:     { g: 'world', v: 1, max: 2, ref: 14 },              // skunk: you can guess
  herd:           { g: 'world', v: 0.9, max: 2, ref: 14 },            // decoys appear: soft pop and many feet
  camo:           { g: 'world', v: 0.7, max: 2, ref: 6 },             // melting into the background
  camoOff:        { g: 'world', v: 0.7, max: 2, ref: 6 },
  armor:          { g: 'world', v: 0.8, max: 2, ref: 8 },             // greased / armour on
  heal:           { g: 'world', v: 0.7, max: 2, ref: 8 },             // one hit recovered
  bodyFall:       { g: 'world', v: 1, max: 3, ref: 14 },              // the animal drops

  // ------------------------------------------------------------------ gulag and rage cut-scene
  revolver:       { g: 'gulag', v: 1, max: 5, ref: 14, wet: 0.5 },
  revolverDry:    { g: 'gulag', v: 0.7, max: 2, ref: 6 },
  hammer:         { g: 'gulag', v: 0.7, max: 2, ref: 6 },             // cocking
  reload:         { g: 'gulag', v: 0.8, max: 2, ref: 6, det: 0.01 },  // whole reload, 1.5 s
  hitBody:        { g: 'gulag', v: 0.9, max: 3, ref: 10 },            // coat and a grunt
  hitStone:       { g: 'gulag', v: 0.9, max: 4, ref: 12, wet: 0.5 },
  bell:           { g: 'gulag', v: 1, max: 1, ref: 20, wet: 0.5, det: 0 },    // round starts
  bellEnd:        { g: 'gulag', v: 1, max: 1, ref: 20, wet: 0.5, det: 0 },    // three quick strokes: it is over
  trapdoor:       { g: 'gulag', v: 1, max: 2, ref: 14, wet: 0.4 },    // latch, slam, void
  falling:        { g: 'gulag', v: 0.8, max: 2, ref: 14, wet: 0.3 },  // cartoon fall, 1.6 s, no landing
  bodyThud:       { g: 'gulag', v: 1, max: 3, ref: 12, wet: 0.4 },    // the landing
  doorSlam:       { g: 'gulag', v: 1, max: 2, ref: 20, wet: 0.6 },    // heavy metal door
  scratch:        { g: 'gulag', v: 1, max: 1, wet: 0, det: 0.02 },    // record scratch
  steam:          { g: 'gulag', v: 0.8, max: 3, ref: 10, wet: 0.2 },  // whistle out of both ears
  stomp:          { g: 'gulag', v: 0.9, max: 4, ref: 10, wet: 0.2 },  // furious boot
  chain:          { g: 'gulag', v: 0.7, max: 3, ref: 10, wet: 0.5 },
  drip:           { g: 'gulag', v: 0.5, max: 3, ref: 6, wet: 0.8 },
  crowdCheer:     { g: 'gulag', v: 0.9, max: 2, wet: 0.2 },           // the animals in the stands go wild
  crowdBoo:       { g: 'gulag', v: 0.9, max: 2, wet: 0.2 },
  crowdGasp:      { g: 'gulag', v: 0.9, max: 2, wet: 0.2 },
};

/** The names alone, for lists and tests. */
export const PLAYABLE = Object.keys(NAMES);

/** Footstep sizes accepted by audio.step({ at, surface, size, v }): the `size` field of a species. */
export const SIZES = ['tiny', 'small', 'medium', 'large', 'huge'];
