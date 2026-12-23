// The one door to playing together. Everything the game shares is one small state object per player; whatever connects the
// players (the hosted page's room, our own server, or the browsers directly) looks the same from here.
//
//   const net = await connect({ code: readCode(), name: 'Pepa', onStatus: s => ui.toast(s.detail) });
//   writeCode(net.code);                                      // put the invite link into the address bar
//   net.set({ ready: true, p: POSE.pack(animal) });           // merge into my state; null deletes a key; 4 KB in all
//   for (const p of net.peers.values()) draw(p.id, p.state);  // everybody, me included
//   if (net.hostId === net.id) runTheMatch();                 // exactly one player, chosen the same way on every computer
//
// A player: { id, state, joined, me, online, away }.
//   online  false while their connection is gone. They stay in the list for 20 seconds, because most come back (a reload
//           keeps the id), then `leave` fires. Closing the tab looks the same; only net.leave() is a goodbye at once.
//   away    they are looking at another window. Such a player is not host while somebody else is there.
//   joined  when they came, as a number to compare. It never changes while they are here.
// Events: net.on(type, fn) -> unsubscribe
//   join(player), leave(player, 'left'|'lost'|'offline'), state(player, changes), peer(player): online or away changed,
//   host(id, before), status({ state: 'connecting'|'online'|'reconnecting'|'offline', kind, reason, detail })
//   Only for other players, and only for what happens after connect(): look through net.peers first.
import { createCore } from './core.js';
import { cleanCode, makeCode } from './codes.js';
import { recall, remember, whoAmI } from './identity.js';
import { openWs, ownServer } from './ws.js';
import { openRoom, ROOM_QUIET } from './room.js';
import { openP2p } from './p2p.js';
import { NetError, REASONS } from './reasons.js';

export { makeCode, cleanCode, readCode, writeCode } from './codes.js';
export { cleanName } from './limits.js';
export { createRing } from './ring.js';
export { createClock } from './clock.js';
export { createBuffer } from './interp.js';
export { packer, quantise, dequantise, quantiseAngle, dequantiseAngle } from './quant.js';
export { NetError, REASONS };

const AWAY = 3000;               // ms in another window before I count as away: a quick look at Discord is fine

/** Is this page hosted on claude.ai? There, only its own room works: direct connections and other servers are blocked. */
export const isHosted = () => typeof globalThis.claude?.use === 'function';

/**
 * Join a room. With kind 'auto' (default) it always succeeds: hosted page -> its room; page from our server -> that server;
 * any other web page -> directly between browsers; if nothing works -> alone, and net.status says why.
 * With any other kind it rejects with a NetError {reason, message} when that does not work.
 * @param {object} [o]
 * @param {'auto'|'room'|'ws'|'p2p'|'solo'} [o.kind]
 * @param {string} [o.code] what the player typed or readCode(); without it a new room with a random code is made
 * @param {string} [o.name] nickname; becomes state.name (cleaned)
 * @param {boolean} [o.create] this code is new, so do not wait for others (default: true when there was no code)
 * @param {function} [o.onStatus] hears every status, also those while connecting
 * @param {AbortSignal} [o.signal] to give up while connecting
 * @param {string} [o.server] address of a game server elsewhere, e.g. wss://huntandshoot.onrender.com/ws. With 'auto' it comes first and is given
 *   time to wake up; if it stays silent a new room is made directly between browsers and its code starts with 'd-', so nobody looks in the wrong place
 * @param {string[]} [o.relays] own meeting points for p2p (Nostr relays)   @param {object[]} [o.ice] extra ICE servers for p2p
 */
export async function connect(o = {}) {
  const { kind = 'auto', name = '', signal, onStatus } = o;
  const given = cleanCode(o.code), create = o.create ?? !given, me = o.me || await whoAmI();
  const server = o.server || ownServer(), tried = []; let code = given || makeCode();
  const away = kind === 'auto' && !!o.server && !isHosted(), direct = away && given.startsWith('d-');
  const order = kind !== 'auto' ? [kind] : isHosted() ? ['room'] : direct ? ['p2p'] : away ? (given && !create ? ['ws'] : ['ws', 'p2p']) : [...(server ? ['ws'] : []), 'p2p'];
  if (kind === 'auto' && !isHosted() && globalThis.navigator?.onLine === false && !server) order.length = 0;

  for (const k of order) {
    if (k === 'p2p' && away && !direct) code = 'd-' + code;
    for (let again = 0; ; again++) {
      const core = createCore({ kind: k, code, id: me.id, name, listens: k === 'room' || k === 'p2p', quiet: k === 'room' ? ROOM_QUIET : undefined });
      if (onStatus) { core.net.on('status', onStatus); onStatus(core.net.status); }
      try {
        if (k === 'room') await openRoom(core, { create, signal, claude: o.claude, limit: o.limit });
        else if (k === 'ws') { if (!server) throw new NetError('no_server'); const url = server.replace(/^http/, 'ws'), o2 = { url, secret: me.secret, create, signal, timeout: o.server || kind === 'ws' ? 8000 : 4000 }; if (away) await wakeUp(core, o2, o.patience ?? 70000); else await openWs(core, o2); }
        else if (k === 'p2p') await openP2p(core, { create, signal, relays: o.relays, ice: o.ice, refuse: o.refuse });
        else if (k === 'solo') return alone(core, 'solo');
        else throw new TypeError(`connect(): there is no kind '${k}'`);
        return ready(core);
      } catch (e) {
        if (!(e instanceof NetError)) throw e;
        if (e.reason === 'taken' && !given && again < 5) { code = makeCode(); continue; }   // my random code was not that random
        if (kind !== 'auto' || e.reason === 'left') throw e;
        tried.push({ kind: k, reason: e.reason, detail: e.message }); break;
      }
    }
  }
  // Nothing worked. Tell what matters: a full room or an old version rather than that the last idea did not work either.
  const main = tried.find(t => ['full', 'version', 'taken', 'replaced', 'bad'].includes(t.reason)) || tried.at(-1) || { reason: 'offline', detail: REASONS.offline };
  const core = createCore({ kind: 'solo', code, id: me.id, name }); if (onStatus) core.net.on('status', onStatus);
  core.net.tried = tried; return alone(core, main.reason, main.detail);
}

/** A server on a free plan sleeps when nobody plays and needs up to a minute. Knock until it opens. */
async function wakeUp(core, o, patience) {
  const end = Date.now() + patience;
  for (let n = 0; ; n++) {
    try { return await openWs(core, { ...o, timeout: Math.min(15000, Math.max(3000, end - Date.now())) }); } catch (e) {
      if (!(e instanceof NetError) || e.reason !== 'no_server' || Date.now() > end) throw e;
      if (n === 0) core.status('connecting', 'waking'); await new Promise(r => setTimeout(r, 1500)); if (o.signal?.aborted) throw new NetError('left');
    }
  }
}

/** Just me. Everything works, nobody else is there. */
function alone(core, reason, detail) { core.setConnected(true); core.settle(); core.status('offline', reason, detail); return ready(core); }

function ready(core) {
  const { net } = core;
  /** What I had set before this page was reloaded (same tab, same room, not long ago), else null. */
  net.previous = recall(net.code);
  if (typeof document === 'undefined') return net;
  let timer = 0;
  const look = () => { clearTimeout(timer); if (document.visibilityState === 'hidden') timer = setTimeout(() => net.setAway(true), AWAY); else net.setAway(false); };
  const keep = () => { if (net.kind !== 'solo') remember(net.code, core.me.state); };
  document.addEventListener('visibilitychange', look); addEventListener('pagehide', keep); look();
  net.on('status', s => { if (core.ended) { clearTimeout(timer); document.removeEventListener('visibilitychange', look); removeEventListener('pagehide', keep); } });
  return net;
}
