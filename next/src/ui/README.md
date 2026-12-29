# UI module

DOM and CSS over the canvas. No framework, no 3D, no `innerHTML`: player text always goes through `textContent`.

```js
import { createUI } from './src/ui/ui.js';
const ui = createUI(document.getElementById('ui'), { on(event, payload) { ... } });   // <div id="ui"></div>, empty, after the canvas
```

`on` is called **synchronously inside the click or key press**, so pointer lock, fullscreen, audio unlock and `mic.start()` may be called from it.

## Methods

| call | what it does |
|---|---|
| `ui.screen(name, data)` | Opens a screen. Same name again = update: `data` is **merged** into what it already has, so `ui.screen('lobby', { mic: 'on' })` is enough. Cheap, may be called every frame. `ui.screen(null)` closes it. |
| `ui.hud(data)` | The in-game display, every frame. Pass the **complete** object each time (reuse one object, nothing is kept). `ui.hud(null)` hides it and empties the feed. |
| `ui.feed(entry)` | One line under the clock for 5 s. |
| `ui.toast(text, seconds = 2.6)` | Short message in the middle. |
| `ui.caption(data \| null)` | Bullet cam caption. While it is up, everything in the HUD except clock and feed is hidden. |
| `ui.settings(open)` | Pause panel. Closing it (button, Esc, click beside it) emits `resume`. |
| `ui.values()` | Copy of the saved settings. `ui.set(key, value)` changes one. |
| `ui.mic(level, threshold)` | 0..1 each. Moves every microphone meter that is on screen (lobby, settings, animal HUD). Wire it as `createMic({ onLevel: ui.mic })`. |
| `ui.current` | Name of the open screen or `''`. |
| `ui.needsMouse` | `true` while a menu, a choosing screen or the pause panel is open: release pointer lock. |
| `ui.settingsOpen` | `true` while the pause panel is open. |

`screen` and `hud` are independent layers (screen is on top). Close the one you do not want: `ui.screen(null)` when the hunt starts, `ui.hud(null)` when it ends.

**Seconds** (`seconds` on any screen) run down by themselves. Send them once or every frame, the UI only corrects itself when it is off by more than 0.25 s. HUD times are shown as given.

**Angles** are radians relative to the camera: `0` = straight ahead (drawn at the top), **positive = to the right**. With the yaw convention of the SPEC, right is the *smaller* yaw:
`angle = wrap(cameraYaw - Math.atan2(x - camX, z - camZ))`, wrapped to -PI..PI.

**Key caps in hints:** `'[RMB] look through the scope'`. Text in square brackets becomes a key cap, `[LMB]` and `[RMB]` become a drawn mouse.

## Screens

`?` = optional. Species and augments are always ids from `species.js` / `augments.js`.

```js
ui.screen('loading', { progress /*0..1*/, label /*'Planting trees'*/ })

ui.screen('title', {
  name?,            // overrides the saved name
  code?,            // came through an invite link: the main button becomes "Join WKRF"
  note?,            // one line above the form, e.g. net error text (REASONS[...] fits)
  busy? })          // true while connecting: buttons locked, "Connecting". Send false (plus note) if it failed

ui.screen('lobby', {
  code, link?,      // shown in capitals; link only gets a copy button
  players: [{ id, name, me?, host?, ready?, isBot?, look? }],
  settings: { huntSeconds, laps, bots, minSnipers, botSkill, augments, gulag, voice },   // DEFAULTS from config.js fits, extra keys are ignored
  canEdit,          // true for the host: rules can be changed, main button = "Start the hunt". false: "I am ready"
  canStart?,        // host only, default true
  mic,              // 'off' | 'on' | 'denied' | 'missing' | 'unavailable'
  netKind,          // 'room' | 'ws' | 'p2p' | 'solo' (solo hides the invite code)
  status? })        // net.status as it is ({ state, reason, detail }), or a sentence, or 'online'/undefined for nothing

ui.screen('pickAnimal', { options: [4 species ids], seconds, snipers? /*rifles on the field, for "Takes n hits"*/, chosen? /*id*/ })
ui.screen('pickAugment', {
  options: [3 augment ids], owned: [ids], rerolls /*left; undefined hides the button*/, seconds,
  prey? /*name*/, species? /*[4 ids] "will be one of these"*/, chosen? /*id*/ })
  // New options = new cards. After a click the card is stamped at once and the others fall; `chosen` does the same from outside (auto-pick).
  // At 0 the UI does NOT choose: the lead picks and sends `chosen` or moves on.

ui.screen('pickKit', { options: [kit ids], seconds, last? /*id picked in the match before*/, chosen? /*id*/ })   // once, before the first round: what Space does

ui.screen('waiting', { title, sub?, seconds? })
ui.screen('blindfold', { seconds, prey? /*name*/, hunters? /*[names]*/, species? /*[4 ids]*/ })     // text only, the 3D cloth stays visible
ui.screen('dispute', { a /*name or {name}*/, b, gapMs, cue /*0,1,2... or {a:'text',b:'text'} or null*/, me? /*'a'|'b' if you are in it*/ })
  // raise cue by one every 1.4 s or so; 8 built-in pairs, start at seed % 8 for variety
ui.screen('gulag', data)                                                                         // same as ui.hud({ role: 'gulag', ...data })
ui.screen('benched', { reason, seconds?, watching? /*name*/, canSwitch? /*shows "click for someone else"; the click itself is yours*/ })

ui.screen('result', {
  title, sub?,      // resultText() in copy.js writes both in the house style
  seconds?,
  rows: [{ id, name, me?, isBot?, role /*'animal'|'sniper'|'gulag'*/, delta /*points this round*/, total /*including delta*/, note? /*'Head shot, then six trees'*/ }],
  next? })          // { name, me? } or { last: true }

ui.screen('podium', {
  rows: [{ id?, name, me?, total }],                 // sorted, best first
  awards?: [{ title, name, why }],                   // three fit well, four at most
  canRematch })     // true: "Hunt again". false: "The host decides". undefined: neither
```

## HUD

```js
// ---- sniper
ui.hud({ role: 'sniper',
  time,                     // s left; last 10 s turn orange and tick
  round?, rounds?,          // 1-based
  prey?: { name, species?, lives? }, // with species: "Terka is the brown bear, 3 hits left", without: "Terka is out there"
  points,                   // my match total. Counts up by itself; jumps of 15+ show "+150"
  gain?,                    // words next to that "+150", e.g. 'head shot'
  scoped, zoom, zooms?,     // zooms default [4,8,12]
  breath /*0..1*/, holding,
  bolt,                     // 0..1, 1 = ready (view.state.boltT as a fraction)
  barrels?,                 // two barrels: how many are loaded, 0..2. -1 or undefined: no pips
  augments: [id | { id, state?, left?, total?, badge? /*'2/3'*/ }],
  gear: [{ id, key, name, icon, tier?, state, left?, total?, count? }],   // keys at the bottom right: R (next nest), F and G (gadgets), state as below
  clock?: { t, total, marks: [s, s] }, late,         // the hunt on one line with the moments when the rifles get better; late: 0, 1 heat scopes, 2 buckshot
  sounds: [{ angle, spread /*half width, rad*/, strength /*0..1*/, age /*s; gone after 1.6*/ }],
  players: [{ id, name, points, state, me? }],       // the OTHER players. state: 'hunting'|'gulag'|'benched'|'animal'|'gone'
  hint?, locked? })         // locked:false = pointer lock is missing: "Click to take aim"

// ---- animal
ui.hud({ role: 'prey', species,
  hide?,                    // s left to hide: big countdown instead of clock and score. null/undefined during the hunt
  time, round?, rounds?,
  survived /*s, float*/, points /*earned this round*/,
  hp, hpMax /*above 12 a ruler instead of rounds*/, stamina /*0..1*/, stun /*s, cannot move*/, slow /*s, half speed*/, clock?, late /*as above*/,
  ability: { name, state, left?, total?, key? /*'Space'*/, note? },
  seenBy,                   // number of snipers who can see me
  aims: [{ angle, level }], // 0..1 how close to me that scope points. From 0.97 it is orange and pulses: right at you
  mic?: { on, heard, level?, threshold? },           // heard:true = the animal just made a noise: SHHH. undefined hides the meter (voice off)
  crouch, camo? /*0..1, 1 = invisible*/, cover? /*'in tall grass' -> "Hidden, in tall grass"*/,
  edge?: { angle, dist },   // direction and metres to the end of the hollow, only when it is close; dist <= 1: "Turn around"
  players?, hint?, locked? })

// ---- gulag. Mine on the left, theirs on the right
ui.hud({ role: 'gulag', names: { me, foe } /*or {a,b} for spectators*/, hpMe, hpFoe, ammo, mag?, time, countdown /*s, > 0 before the start*/, message?,
  spectator?, crosshair? /*false if the 3D side draws one*/, locked? })
```

`state` of `gear` and `ability`: `'ready' | 'active' | 'cooldown' | 'used' | 'passive'`. `left`/`total` in seconds drive the ruler for `active` and `cooldown`.

```js
ui.knock({ title, sub, seconds, tone: 'rock'|'roar' })   // cracked glass or a red haze over everything, with a countdown. null ends it early
ui.feed('Honza joined')
ui.feed({ kind?, who?, me?, text, points?, seconds? })
  // kind picks the icon: 'hit'|'head'|'miss'|'down'|'wrong'|'dispute'|'gulag'|'voice'|'player'
  // { kind: 'hit', who: 'Matěj', text: 'hit the bear in the leg', points: 75 }

ui.caption({ title, sub?, tone: 'hit'|'miss'|'blocked'|'final', value?, skip? /*false, or text; default "[LMB] skip"*/ })
  // A title that ends in a measurement is split: 'Missed by 38 cm' -> small "MISSED BY", huge "38 cm". Or pass value: '38 cm'.
  // missText({ dist, side, high }) in copy.js builds it from ShotSim's result.miss.
```

## Events: `on(event, payload)`

| event | payload | when |
|---|---|---|
| `friends` | `{ name }` | "Play with friends": open a new lobby |
| `join` | `{ name, code }` | code typed, pasted as a link, or from `data.code`. Lower case, already cleaned |
| `solo` | `{ name }` | "Solo with bots" |
| `ready` | `{ ready }` | guest in the lobby |
| `setting` | `{ key, value }` | host changed a rule (keys of `DEFAULTS`). Send the new `settings` back to show it |
| `mic` | `{ on }` | lobby: test the microphone / turn it off. Answer with `ui.screen('lobby', { mic: state })` |
| `copied` | `{ ok, what }` | code or link copied (the UI does the copying) |
| `start` | `{}` | host starts |
| `animal` | `{ id, index }` | choice on `pickAnimal` |
| `augment` | `{ id, index }` | choice on `pickAugment` |
| `kit` | `{ id, index }` | choice on `pickKit` |
| `reroll` | `{}` | R or "Deal again": send new `options` and `rerolls` |
| `rematch` | `{}` | podium |
| `bet` | `{ duel, side: 0\|1 }` | the betting slip (`ui.bets(d)`, src/core/bets.js) |
| `armory` | `{ open }` | title and lobby open it, the armory closes itself |
| `ware` / `buy` / `wear` / `model` | `{ kind, id, on }` | armory: look at, buy, put on or take off a thing; show the hat on an animal (src/shop/shop.js) |
| `try` | `{ kind, id }` | armory: a solo hunt with something that is not mine yet (`shop.trial`, forgotten on the title) |
| `panel` / `signin` / `signout` / `forget` / `pay` | `{ panel }` `{ provider }` `{ pack }` | armory: open or close the account and the till; only with accounts switched on (src/shop/config.js) |
| `lobby` | `{}` | podium: back to the lobby |
| `leave` | `{ from: 'lobby'\|'match'\|'podium' }` | |
| `resume` | `{}` | pause panel closed. Fired by a click or Esc: request pointer lock here (Chrome refuses it for about a second after Esc, keep `locked: false` as the fallback) |
| `settings` | `{ key, value, values }` | a saved setting changed |
| `sfx` | `{ name }` | play an interface sound: `on: (e, p) => e === 'sfx' && audio.play(p.name)` |

`sfx` names (all but the last are in `src/audio/names.js`): `hover click back confirm error toggle toast join leave ready cardDeal cardFlip lockIn tierSilver tierGold tierPrismatic tick tickLast point coins shot`. The UI already ticks the last seconds of every countdown and plays `point`/`coins` when points arrive: do not play those yourself. `shot` = someone shot the title sign, map it to a distant rifle or ignore it.

## Settings

```js
{ name: '', sens: 1, scopeSens: 1 /*0.2..3*/, invert: false, master: .8, effects: 1, music: .5, mic: .5 /*0..1*/, quality: 'auto' /*|'low'|'medium'|'high'|'ultra'*/ }
```

Saved in `localStorage['fairgame.settings']`, in try/catch.

## Keys

Choosing screens use `1`..`4`, arrows, Enter, `R`; Esc closes the pause panel. Those presses are consumed. Text fields swallow all keys. The game keeps everything else, including opening the pause panel: call `ui.settings(true)` when pointer lock is lost.
**The key list in the pause panel is `KEYS` in `copy.js`. Jump = E and crouch = C are guesses, edit them to match the bindings.**

## Files

`ui.js` entry and layers, `hud.js`, `menus.js` (loading, title, how to play, lobby), `rounds.js` (all other screens), `settings.js`, `parts.js` (buttons, rulers, animal pictures), `art.js` (sign, plates, how-to pictures), `icons.js`, `copy.js` (every word: tips, tantrum lines, result and miss texts), `styles.js` (CSS and design rules), `dom.js` (cached writers).

Animal photos: `assets/animals/cards/<id>.webp`, cropped to about 4:3 and centred. Missing ones show a drawn size plate. `test/ui.html` shows every screen: `demo('pickAnimal')`, list in `demos`.
