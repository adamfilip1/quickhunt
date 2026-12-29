# src/net - playing together

One small state object per player, merged by `net.set()` and delivered to everybody. There are no other messages.
Import everything from `src/net/net.js`; the other files are internal.

```js
import { connect, readCode, writeCode, createRing, createClock, createBuffer, packer } from './net/net.js';

const net = await connect({ code: readCode(), name: 'Pepa', onStatus: s => ui.toast(s.detail) });
writeCode(net.code);                                 // the page's address is now the invite link: .../#wkrf
net.set({ look: 3, ready: true });                   // merge into my state, null deletes a key
for (const p of net.peers.values()) p.state.ready;   // everybody, me included
if (net.hostId === net.id) runTheMatch();            // exactly one player, chosen the same way everywhere
```

## connect(options) -> Promise of net

| option | meaning |
|---|---|
| `kind` | `'auto'` (default), `'room'`, `'ws'`, `'p2p'`, `'solo'` |
| `code` | what the player typed, a pasted link, or `readCode()`. Without one a new room with a random code is made |
| `name` | nickname; cleaned and stored as `state.name` |
| `create` | `true`: this code is new, do not look for others first (default when there was no code) |
| `onStatus` | function, hears every status including those while connecting |
| `signal` | `AbortSignal`, to give up while connecting (rejects with reason `'left'`) |
| `server` | address of a game server elsewhere, `wss://host/ws` |
| `relays`, `ice` | p2p only: own meeting points (Nostr relays), extra ICE/TURN servers `[{urls, username, credential}]` |

`'auto'` never rejects because of the network: hosted page (`window.claude` exists) -> `room`; else `ws` when the page's own
server answers at `/ws`; else `p2p`; else `solo`, and then `net.status` says why. On a hosted page ws and p2p are not tried,
because they are blocked there. Any other kind rejects with a `NetError` `{reason, message}` if it does not work.
Longest waits: room 8 s, ws 4 s, p2p about 10 s when nobody else is there (`create: true` skips that).

## net

| field | meaning |
|---|---|
| `net.id` | my id, 6 characters. Stays the same after a reload of the same tab |
| `net.kind`, `net.code` | transport in use, room code |
| `net.connected` | `false` while my line is down. Always `true` in solo |
| `net.hostId` | who runs the match. Never null after `connect()` |
| `net.status` | `{state, kind, reason, detail}`; `detail` is a sentence for the player |
| `net.peers` | `Map id -> player`, me included |
| `net.previous` | the state I had before a reload (same tab, same code, under 2 minutes ago), else `null` |
| `net.traffic` | `{sent, received, messagesSent, messagesReceived}` in bytes / messages |
| `net.set(patch)` | merge into my state. Copies the values, skips unchanged ones, sends at most 30 times a second. Returns `false` and changes nothing if the whole state would be over 4000 bytes of JSON |
| `net.setAway(bool)` | hidden tabs do this by themselves after 3 s |
| `net.leave()` | goodbye, others see it at once |
| `net.tried` | only after `auto` ended in solo: `[{kind, reason, detail}]` of everything that did not work |
| `net.links()` | only p2p, for a debug display: `{direct, relayed, fast}` |
| `net.on(type, fn)` | returns the function that unsubscribes |

**Player**: `{ id, state, joined, me, online, away }`
* `online: false` while their connection is gone. They stay in the list for 20 s because most come back, then `leave` fires.
  Closing the tab looks the same; only `net.leave()` is immediate. Do not wait 20 s in the game: treat offline > 3 s as gone.
* `away: true` they are looking at another window (their other game started). Never host while somebody else is there.
* `joined` a number to compare; does not change while they are here.
* `state` is the same object for the whole life of a player and is updated in place. Read it, never write to it.

**Events** (only about others, only what happens after `connect()`; look through `net.peers` first)
* `join(player)`, `leave(player, why)` with why `'left' | 'lost' | 'offline'`
* `state(player, changes)` changed keys only; deleted ones are `null`
* `peer(player)` `online` or `away` changed (also mine)
* `host(id, before)` somebody else is host now
* `status(status)`; state is `'connecting' | 'online' | 'reconnecting' | 'offline'`. Reasons are listed in `reasons.js`

**Rules for states**
* Top-level keys: letters first, then letters, digits, `_`, `-`; at most 40. Not `follow`, `who`, `cursor`, nothing starting with `_`.
* Values: plain JSON, at most 6 levels deep. `NaN` and `Infinity` are refused, typed arrays become arrays.
* On the hosted page the **whole** state is sent again on every change. Keep it under about 700 bytes there.
* Everything from others is checked for size and type, but not for sense: check your own fields. Names: `textContent` only.

**Host**: whoever has been in the queue longest. Gone for more than 3.5 s (8 s when the browsers talk directly), away, or a reloaded page: the next one takes over
and keeps it, the old host does not come back as host. On the `host` event the old host's last state is still in `net.peers`,
so the new one can carry on from it. With the server everybody agrees at once. In the hosted room and p2p, players may disagree
for up to about 2.5 s after somebody's line broke, so always follow the state of *your* `net.hostId`, and stop hosting as soon
as it is not you.

## createRing(net, {key='e', keep, max=40, bytes=1500}) - one-off events

```js
const ring = createRing(net);                        // once, right after connect(): earlier events are history and are skipped
ring.push('shot', 12, 40);                           // -> state.e = [[number, 'shot', 12, 40], ...]
for (const p of net.peers.values()) for (const [, type, ...data] of ring.drain(p)) handle(p, type, data);
```
`drain(player)` returns every event exactly once, my own included, also after lost packets or a reconnect. Pass the player, not
the state. `skip(player)` ignores what is there, `clear()` empties my list, `dispose()` stops the timer. Events stay in the
state for 12 s (6 s in the hosted room); somebody who was cut off for longer misses them.

## createClock() - one match time for everybody

```js
const clock = createClock();
// host, a few times a second:  net.set({ t: Math.round(clock.now()) })
net.on('state', (p, c) => { if (p.id === net.hostId && c.t) clock.sample(c.t); });
net.on('host', () => clock.follow());                // the new host simply goes on with its own clock.now()
```
`now()` ms, never jumps back, corrects itself gently. `sample(time, delay?)`, `follow()`, `set(time)` (host: start at a value),
`synced`, `offset`.

## packer(fields) and createBuffer(options) - poses

```js
const POSE = packer({ x: 0.01, y: 0.01, z: 0.01, yaw: 'angle', act: 'int' });   // step size | 'angle' (4096 steps) | 'int' (never blended)
net.set({ p: POSE.pack(animal), pt: Math.round(clock.now()) });                  // whole numbers
const buffer = createBuffer({ size: POSE.size, angles: POSE.angles, steps: POSE.steps, rows: 100 });
if (POSE.floats(p.state.p, row)) buffer.push(p.state.pt, row);                   // null: not a valid row
if (buffer.at(clock.now() - 140, out)) POSE.object(out, animal);                 // every frame, no allocations
```
`at(t, out)` returns 0 nothing known, 1 known, 2 guessed ahead (120 ms at most, then it stands still), 3 older than what is
remembered. Options: `rows` (64), `ahead` (120 ms), `snap` (metres; a bigger move of the first three values is a teleport).
Also `buffer.clear()`, `buffer.newest`, `buffer.count`, and `quantise`, `dequantise`, `quantiseAngle`, `dequantiseAngle`.

## Codes

`makeCode()` 4 letters, no vowels or look-alikes. `cleanCode(text)` typed text or a whole link -> code or `''`.
`readCode()` code from the page's hash or `''`. `writeCode(code)` puts it there and returns the link. `cleanName(text)`.
`isHosted()` is true on claude.ai.

Tests: `node tools/net_test.mjs` (units, room, mesh, ws), `node tools/net_test.mjs browser` (Chrome, all transports).
By hand: open `test/net.html` in several tabs. Hosted page: declare the capability `room: {}`.
