// Transport 'ws': rooms relayed by our own small server (server/server.js). The server keeps everybody's state and place in
// the queue, so this side only has to stay connected. Messages are JSON; `t` is the type:
//   to the server:   hi (who I am, my whole state), s (changes), a (away or back), bye
//   from the server: hi (who is here), u (changes by player), j (joined), l (left), m (online/away/queue changed), host (who runs the match), h (still there), no (refused)
import { createOutbox } from './core.js';
import { isObject, readJson } from './limits.js';
import { NetError } from './reasons.js';
import { VERSION, validId } from './meta.js';

const SILENCE = 6500;            // the server says something at least every two seconds; after this long the line is dead
const RETRY = [100, 250, 500, 1000, 2000, 3000];
const FINAL = new Set(['full', 'taken', 'version', 'bad', 'replaced']);
const MAX_MESSAGE = 160000;      // a welcome with 16 full states

/** The relay that belongs to this page's own server, or '' when the page did not come from a web server. */
export function ownServer() {
  try { return /^https?:$/.test(location.protocol) ? location.origin.replace(/^http/, 'ws') + '/ws' : ''; } catch { return ''; }
}

/**
 * Connect the core to a room on the server. Resolves when the room answered, rejects with a NetError when there is no
 * server or it says no. Afterwards it reconnects by itself for as long as it takes.
 * @param o {url, secret, create: refuse a code that is in use, timeout, signal}
 */
export function openWs(core, { url, secret, create = false, timeout = 5000, signal }) {
  const { net, me } = core;
  let ws = null, ready = false, heard = 0, tries = 0, timer = 0, watch = 0, epoch = '', lostAt = 0, stopped = false;

  const out = createOutbox(patch => send({ t: 's', p: patch }), () => ready && ws.bufferedAmount < 16384);
  core.wire = {
    send: patch => out.put(patch),                                    // waits while cut off
    meta: () => { if (ready) send({ t: 'a', v: me.away ? 1 : 0 }); },
    close: polite => { if (polite && ready) { out.flush(); send({ t: 'bye' }); } stop(); },
  };

  function send(message) { const text = JSON.stringify(message); core.sent(text.length); ws.send(text); }
  let hurry = null;
  function stop() { stopped = true; clearTimeout(timer); clearInterval(watch); out.clear(); unhook(); globalThis.removeEventListener?.('online', hurry); globalThis.document?.removeEventListener('visibilitychange', hurry); }
  function unhook() { ready = false; if (!ws) return; ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null; try { ws.close(); } catch { /* already gone */ } ws = null; }

  return new Promise((resolve, reject) => {
    let settled = false;
    const give = error => { if (settled) return; settled = true; clearTimeout(limit); stop(); reject(error); };
    const limit = setTimeout(() => give(new NetError('no_server')), timeout);
    if (signal?.aborted) return give(new NetError('left'));
    signal?.addEventListener('abort', () => give(new NetError('left')), { once: true });

    function dial() {
      clearTimeout(timer); unhook(); heard = performance.now();
      try { ws = new WebSocket(url); } catch { return give(new NetError('no_server')); }
      ws.onopen = () => {
        out.clear();                                                    // everything I set so far is in this message
        send({ t: 'hi', v: VERSION, room: net.code, id: net.id, key: secret, boot: core.boot, s: me.state, away: me.away ? 1 : 0, joined: me.joined, q: me._q, create: create && !settled ? 1 : 0 });
      };
      ws.onmessage = e => { heard = performance.now(); if (typeof e.data === 'string') { core.received(e.data.length); const m = readJson(e.data, MAX_MESSAGE); if (m) take(m); } };
      ws.onclose = ws.onerror = () => { if (settled) dropped(); else give(new NetError('no_server')); };
    }

    /** The line is dead. Try again soon, then less often, for ever; players and host stay as they are meanwhile. */
    function dropped() {
      if (stopped) return;
      unhook(); if (!lostAt) lostAt = performance.now();
      core.setConnected(false);
      const long = performance.now() - lostAt > 20000;                 // by now the server has given my place away
      core.status(long ? 'offline' : 'reconnecting', 'lost');
      const wait = RETRY[Math.min(tries++, RETRY.length - 1)]; clearTimeout(timer); timer = setTimeout(dial, wait * (0.75 + Math.random() * 0.5));
    }

    function take(m) {
      switch (m.t) {
        case 'hi': return welcome(m);
        case 'u': if (isObject(m.u)) for (const id of Object.keys(m.u)) core.patch(id, m.u[id]); return;
        case 'j': if (isPlayer(m.p)) core.place(m.p.id, facts(m.p), m.p.s); return;
        case 'm': if (validId(m.id)) core.mark(m.id, facts(m)); return;
        case 'host': if (validId(m.id)) core.setHost(m.id); return;
        case 'l': if (validId(m.id)) core.drop(m.id, m.lost ? 'lost' : 'left'); return;
        case 'no': { const why = FINAL.has(m.why) ? m.why : 'bad'; if (!settled) return give(new NetError(why)); return core.end(why); }
      }
    }

    function welcome(m) {
      if (!isObject(m.me) || !Array.isArray(m.peers)) return;
      const restarted = epoch !== '' && epoch !== m.epoch; epoch = String(m.epoch);
      ready = true; tries = 0; lostAt = 0; core.setConnected(true);
      core.mark(net.id, facts(m.me));
      const here = new Set(); for (const p of m.peers) if (isPlayer(p) && p.id !== net.id) { here.add(p.id); core.place(p.id, facts(p), p.s); }
      for (const p of [...core.peers.values()]) if (!p.me && !here.has(p.id)) { if (restarted) core.hold(p.id, 8000); else core.drop(p.id); }   // a new server process: everybody is on the way back
      if (validId(m.host)) core.setHost(m.host);                        // '' right after a server restart: everybody keeps the old one for now
      core.status('online');
      if (!settled) { settled = true; clearTimeout(limit); core.run(); watch = setInterval(listen, 1000); watch.unref?.(); globalThis.addEventListener?.('online', hurry); globalThis.document?.addEventListener('visibilitychange', hurry); resolve(); }
    }

    function listen() { if (ws && performance.now() - heard > SILENCE) dropped(); }
    /** The network is back, or the player is: do not wait for the next try. */
    hurry = () => { if (stopped || ready || performance.now() - heard < 1000 || globalThis.document?.visibilityState === 'hidden') return; tries = 0; dial(); };
    dial();
  });
}

const isPlayer = p => isObject(p) && validId(p.id) && isObject(p.s);
const number = n => Number.isFinite(n) ? n : undefined;
const flag = n => n === undefined ? undefined : !!n;
const facts = p => ({ joined: number(p.joined), q: number(p.q), online: flag(p.on), away: flag(p.away), lost: number(p.lost) });
