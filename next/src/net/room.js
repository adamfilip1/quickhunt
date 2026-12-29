// Transport 'room': the page is hosted on claude.ai, which gives everybody who has it open a shared room (the `room`
// capability; the page must declare it). My state is my `presence` there, plus one field of ours, _n, with the facts from
// meta.js. The platform re-sends the whole object on every change, about 30 times a second at most: keep states small.
//
// Nothing here needs rights beyond opening the page: no events are sent, only presence. Who is not signed in to Claude, or
// was not invited, gets no room at all (null, or the code not_granted).
import { HOST_GRACE, HOLD } from './core.js';
import { NetError, REASONS } from './reasons.js';
import { MAX_PEERS } from './limits.js';
import { packMeta, readMeta, VERSION } from './meta.js';
import { sleep, within } from './wait.js';

const LIMIT = 8000;              // the answer never takes longer than this
const SETTLE = 1800, CALM = 700; // others show up within a second or two; done earlier when somebody is there and nobody new came for CALM ms
const BEAT = 1500;               // my state did not change for this long: show that I am still here
export const ROOM_QUIET = 4600;  // three beats missing
const BLIP = 2000;               // shorter disconnects are normal and not worth a word
const FINAL = new Set(['revoked', 'not_granted', 'not_permitted', 'capability_disabled', 'capability_removed', 'transform_error']);
const known = code => REASONS[code] ? code : code === 'transform_error' ? 'capability_disabled' : 'upstream_error';

/** Not every page is offered rooms of its own. Then everybody meets in the one room of the page, and players tell each other apart by the code. */
function shared(api, code) {
  const keys = new Set(), ours = peers => peers.filter(p => p.sameTab || p.presence?._r === code);
  return {
    presence(patch) { for (const k in patch) keys.add(k); keys.add('_r'); return api.presence({ ...patch, _r: code }); },
    peers: () => ours(api.peers()), onPeers: (fn, onError) => api.onPeers(change => fn({ ...change, peers: ours(change.peers) }), onError), onConnection: (fn, onError) => api.onConnection(fn, onError),
    async leave() { await api.presence(Object.fromEntries([...keys].map(k => [k, null]))); },
  };
}

/** Connect the core to the hosted room for its code. Rejects with a NetError after LIMIT ms at the latest. @param o {claude: window.claude, create, signal} */
export async function openRoom(core, { claude = globalThis.claude, create = false, signal, limit = LIMIT } = {}) {
  const { net, me } = core, began = performance.now(), left = () => limit - (performance.now() - began), name = `fg-${net.code}`;
  if (typeof claude?.use !== 'function') throw new NetError('not_available');
  const api = await within(claude.use('room'), left(), 'not_available', signal); if (!api) throw new NetError('not_available');

  let room = null, offs = [], list = null, saidAt = 0, stopped = false, settled = false, up = false, upAt = 0, newAt = 0, blip = 0, late = 0, long = 0, calmUntil = 0, warned = false;
  const others = new Map();      // player id -> {presence: the last object I read, boot, gone: said goodbye}

  // ---- sending --------------------------------------------------------------------------------------------------------
  const facts = bye => packMeta({ id: me.id, boot: core.boot, joined: me.joined, q: me._q, up: core.uptime(), away: me.away, bye });
  function say(patch, bye = false) {
    if (!room) return;                                 // between two rooms: the next one gets everything
    const all = { ...patch, _n: facts(bye) }; saidAt = performance.now(); core.sent(JSON.stringify({ ...me.state, _n: all._n }).length);
    room.presence(all).catch(e => { if (e?.code === 'invalid_argument') console.warn('[net] the room refused my state:', e.message); });   // final errors reach the listeners
  }
  core.wire = {
    send: say, meta: () => say({}),
    close(polite) { const r = room; if (polite) say({}, true); stop(); if (r) (polite ? sleep(150) : Promise.resolve()).then(() => r.leave()).catch(() => {}); },
  };
  function stop() { stopped = true; detach(); clearInterval(beat); for (const t of [blip, late, long]) clearTimeout(t); }
  function detach() { for (const off of offs) off(); offs = []; room = null; list = null; }

  // ---- receiving --------------------------------------------------------------------------------------------------------
  /** The room as it is now. Called for every change, and by a slow clock because hidden tabs get no animation frames. */
  function read(peers) {
    if (peers === list || core.ended || !up) return; list = peers;
    const here = new Map();
    for (const p of peers) {
      if (p.kind !== 'viewer' || p.sameTab) continue;  // isMe is also true for my other tabs, and those are other players
      const meta = readMeta(p.presence?._n); if (!meta) continue;
      if (meta.v !== VERSION) { if (!warned) { warned = true; core.status(net.status.state, 'version'); } continue; }
      const twin = here.get(meta.id); if (!twin || meta.boot > twin.meta.boot || (meta.boot === twin.meta.boot && p.peer > twin.p.peer)) here.set(meta.id, { p, meta });   // a reloaded page may be here twice for a while
    }
    const double = here.get(me.id); here.delete(me.id); if (double && double.meta.boot > core.boot) return core.end('replaced');
    for (const [id, { p, meta }] of here) {
      const was = others.get(id); if (was && (was.presence === p.presence || meta.boot < was.boot || (was.gone && meta.boot === was.boot))) continue;
      if (meta.bye) { others.set(id, { presence: p.presence, boot: meta.boot, gone: true }); core.drop(id); continue; }
      const isNew = !was || meta.boot > was.boot || !core.peers.has(id); if (isNew) newAt = performance.now();
      others.set(id, { presence: p.presence, boot: meta.boot, gone: false });
      const { _n, _r, ...state } = p.presence; core.received(JSON.stringify(p.presence).length);
      core.heard(id); core.place(id, { joined: meta.joined, q: meta.q, up: meta.up, away: meta.away, online: true, isNew }, state);
    }
    if (performance.now() > calmUntil) for (const p of [...core.peers.values()]) if (!p.me && p.online && !here.has(p.id)) core.mark(p.id, { online: false });
  }

  // ---- the line -----------------------------------------------------------------------------------------------------------
  function connection(on) {
    if (on === up || core.ended) return; up = on;
    for (const t of [blip, late, long]) clearTimeout(t);
    if (on) {
      upAt ||= performance.now(); calmUntil = performance.now() + 2500; list = null;                    // the room comes back piece by piece
      if (settled) { core.setConnected(true); core.status('online'); }
      if (room) read(room.peers());
    } else if (settled) {
      blip = setTimeout(() => { core.setConnected(false); core.status('reconnecting', 'lost'); }, BLIP);
      late = setTimeout(() => core.requeue(), HOST_GRACE);                                               // the others have a new host by now
      long = setTimeout(() => core.status('offline', 'lost'), HOLD);                                     // still waiting: the platform reconnects by itself
    }
  }
  function attach(r) {
    room = r; const mine = room, failed = e => { if (room === mine) ended(e?.code); };
    offs = [r.onPeers(change => { if (room === mine) read(change.peers); }, failed), r.onConnection(on => { if (room === mine) connection(on); }, failed)];
    say(me.state);
  }
  let give = null;               // rejects the pending openRoom()
  /** This room is over. Some reasons are for ever, after the others I simply come in again. */
  function ended(code) {
    detach(); connection(false);
    if (FINAL.has(code)) { const why = known(code); if (give) give(new NetError(why)); else core.end(why); return; }
    (async () => { for (let i = 0; !stopped && !core.ended && !room; i++) { await sleep(Math.min(500 * 2 ** i, 8000)); if (!stopped && !core.ended && !room) await enter(20000).catch(e => { if (FINAL.has(e.reason)) ended(e.reason); }); } })();
  }
  async function enter(time) {
    const r = await within(api.join(name).catch(e => { if (e?.code === 'not_permitted' && typeof api.presence === 'function') return shared(api, net.code); throw new NetError(FINAL.has(e?.code) || e?.code === 'limit_reached' ? e.code : 'upstream_error'); }), time, 'timeout', signal, r => { if (!room) r.leave().catch(() => {}); });
    if (stopped) { r.leave().catch(() => {}); throw new NetError('left'); } attach(r);
  }

  // ---- arriving ------------------------------------------------------------------------------------------------------------
  const beat = setInterval(() => { if (room) read(room.peers()); if (room && performance.now() - saidAt > BEAT) say({}); }, 250); beat.unref?.();
  try {
    for (let i = 0; !room; i++) try { await enter(left()); } catch (e) { if (FINAL.has(e.reason) || e.reason === 'left' || left() < 900) throw e; await sleep(Math.min(300 * 2 ** i, left() - 500)); }
    await within(new Promise((done, fail) => {
      give = fail;
      const look = () => {
        if (stopped) return; const t = performance.now(), company = [...core.peers.values()].some(p => !p.me && p._q);
        if (up && (create || t - upAt > SETTLE || (company && t - upAt > CALM && t - newAt > CALM) || left() < 200)) done(); else setTimeout(look, 40);
      };
      look();
    }), left() + 50, 'upstream_error', signal);
    if ([...core.peers.values()].filter(p => p.online).length > MAX_PEERS) throw new NetError('full');
  } catch (e) { core.wire.close(false); throw e instanceof NetError ? e : new NetError('upstream_error'); }
  give = null; settled = true;
  core.setConnected(true); core.settle(); core.status('online'); core.run();
}
