// Transport 'p2p': browsers talk to each other directly (WebRTC), so the game can live on any static host. They find each
// other through public meeting points (Nostr relays) with the trystero library, which is loaded only here. Everything after
// that, who knows what and who passes things on for whom, is in mesh.js.
import { HOLD } from './core.js';
import { createMesh } from './mesh.js';
import { NetError } from './reasons.js';
import { MAX_PEERS } from './limits.js';
import { VERSION } from './meta.js';
import { sleep, within } from './wait.js';

const FIND = 9000;               // ms to look for others before I believe that I am the first one here
const CALM = 900;                // somebody was found: ms without anybody new until I believe that I know everybody
const FAST = 77;                 // number of the second data channel, the same on both sides
const FULL = 32768;              // bytes waiting in that channel: the line is too slow for more, skip changes

/**
 * Connect the core to a room among browsers.
 * @param o {create: the code is new, do not look for others, relays: own meeting points (wss://...), ice: extra ICE servers
 *   [{urls, username, credential}], e.g. a TURN server for players behind strict firewalls, signal, refuse: tests only}
 */
export async function openP2p(core, { create = false, relays, ice = [], signal, refuse } = {}) {
  if (typeof RTCPeerConnection === 'undefined' || !globalThis.crypto?.subtle) throw new NetError('no_webrtc');
  const lib = await within(import('../../lib/trystero.js'), 20000, 'no_library', signal).catch(e => { throw e instanceof NetError ? e : new NetError('no_library'); });
  const { net } = core;
  let room; try { room = lib.joinRoom({ appId: `fair-game-${VERSION}`, identity: 'none', turnConfig: ice, relayConfig: { warnOnRelayFailure: false, ...(relays?.length ? { urls: relays } : {}) } }, net.code); } catch { throw new NetError('no_webrtc'); }

  const safe = room.makeAction('m'), lines = new Map();                 // the library's own channel is reliable; lines: my fast ones, by connection
  const mesh = createMesh(core, {
    refuse,
    send(key, text, reliable) {
      const fast = lines.get(key);
      if (!reliable && fast?.readyState === 'open') { if (fast.bufferedAmount < FULL) try { fast.send(text); } catch { /* closing */ } return; }
      safe.send(text, { target: key }).catch(() => {});
    },
  });
  core.wire = { send: mesh.put, meta: mesh.announce, close };

  safe.onMessage((text, { peerId }) => { if (typeof text === 'string') mesh.hear(peerId, text); });
  room.onPeerJoin(({ peerId }) => {
    let fast = null;                                                   // unordered and never repeated: an old pose is worth nothing
    try { fast = room.getPeers()[peerId].connection.createDataChannel('fast', { negotiated: true, id: FAST, ordered: false, maxRetransmits: 0 }); fast.onmessage = e => { if (typeof e.data === 'string') mesh.hear(peerId, e.data); }; } catch { /* then everything goes the reliable way */ }
    lines.set(peerId, fast); mesh.up(peerId);
  });
  room.onPeerLeave(({ peerId }) => { lines.delete(peerId); mesh.down(peerId); });

  let fail = null, newAt = 0, meetAt = 0;
  room.onError(e => { if (e.code === 'relay-failed') fail?.(new NetError('no_relay')); else console.info('[net]', e.message); });
  const offJoin = net.on('join', () => { newAt = performance.now(); });
  const canMeet = () => Object.values(lib.getRelaySockets()).some(s => s?.readyState === 1);

  let tick = setInterval(() => {
    mesh.tick();
    if (mesh.cutFor > HOLD && canMeet()) mesh.alone();                  // the internet works, so it was not me: they are gone
  }, 100); tick.unref?.();
  function close(polite) { clearInterval(tick); tick = 0; offJoin(); if (polite) mesh.goodbye(); (polite ? sleep(120) : Promise.resolve()).then(() => room.leave()).catch(() => {}); }

  try {
    await within(new Promise((done, no) => {
      fail = no;
      const look = () => {
        if (!tick) return; const t = performance.now(); if (!meetAt && canMeet()) meetAt = t;
        if ((newAt && t - newAt > CALM) || (meetAt && (create || t - meetAt > FIND))) done(); else setTimeout(look, 50);
      };
      look();
    }), FIND + 6000, 'no_relay', signal);
    if (core.peers.size > MAX_PEERS) throw new NetError('full');
  } catch (e) { core.wire = null; close(false); throw e; }
  fail = null; offJoin();
  core.setConnected(true); core.settle(); core.status('online'); core.run();
  /** For a debug display: how many players I hear directly, how many through others, how many fast channels are open. */
  net.links = () => ({ ...mesh.count(), fast: [...lines.values()].filter(c => c?.readyState === 'open').length });
}
