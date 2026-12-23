// What every transport shares: my state, everybody's state, the events, and who is host. Transports only move data; they
// call the functions returned here and set core.wire = { send(patch), meta(): my facts changed, close(polite) }.
//
// The host is the player who has been in the queue longest. Losing the connection for more than HOST_GRACE (P2P_GRACE between browsers), or looking at
// another window (their other game started!), costs the place in the queue: the next one takes over and stays host.
import { MAX_STATE, MAX_KEYS, validKey, isObject, plain, sound, same, bytes, cleanName } from './limits.js';
import { REASONS } from './reasons.js';
import { stamp } from './meta.js';

export const HOST_GRACE = 3500;   // ms without a word from the host before the next in line takes over
export const P2P_GRACE = 8000;    // the same between browsers. More, because there silence often only means that a slow computer is loading a new scene
export const QUIET = 3000;        // ms of silence before a player counts as offline
export const HOLD = 20000;        // ms an offline player is kept: a reload or a router restart changes nothing

const EVENTS = ['join', 'leave', 'state', 'status', 'host', 'peer'];
const earlier = (q1, id1, q2, id2) => q1 < q2 || (q1 === q2 && id1 < id2);

/** @param o {kind, code, id, name, listens: true if net has to notice silent players itself, quiet: after how many ms, now} */
export function createCore({ kind, code, id, name = '', listens = false, quiet = QUIET, grace = kind === 'p2p' ? P2P_GRACE : HOST_GRACE, now = () => performance.now() }) {
  const handlers = Object.fromEntries(EVENTS.map(e => [e, new Set()])), boot = stamp();   // boot tells a reloaded player from one who only lost the line
  const me = { id, me: true, state: {}, joined: 0, online: true, away: false, _q: 0 };
  const peers = new Map([[id, me]]);
  const sizes = new Map(); let size = 2;             // bytes of JSON per key of my state, and in all
  let settledAt = 0, lastTick = now(), ended = false; const warned = new Map();

  function emit(type, ...args) { for (const fn of [...handlers[type]]) try { fn(...args); } catch (e) { console.error('[net] error in a handler for', type, e); } }
  /** Tell the programmer, but not sixty times a second. */
  function warn(about, text) { const t = now(); if (t - (warned.get(about) ?? -Infinity) > 2000) { warned.set(about, t); console.warn('[net] ' + text); } }

  /** What the game gets. */
  const net = {
    id, kind, code, peers, connected: false, hostId: null,
    status: { state: 'connecting', kind, reason: '', detail: '' },
    traffic: { sent: 0, received: 0, messagesSent: 0, messagesReceived: 0 },

    /** Merge into my state; null deletes a key. Copies what it gets, skips what did not change. False: too big, nothing was changed. */
    set(patch) {
      const out = {}, next = new Map(); let total = size, changed = false;
      for (const k of Object.keys(patch)) {
        if (patch[k] === undefined) continue;
        if (!validKey(k)) { warn(k, `"${k}" cannot be a key of the state`); continue; }
        if (patch[k] === null) { if (sizes.has(k)) { out[k] = null; next.set(k, 0); total -= sizes.get(k); changed = true; } continue; }
        if (same(me.state[k], patch[k])) continue;
        const v = plain(patch[k]); if (v === undefined) { warn(k, `"${k}" is not plain JSON data`); continue; }
        if (same(me.state[k], v)) continue;            // a typed array with the same numbers
        const n = bytes(JSON.stringify(v)) + k.length + 4;
        total += n - (sizes.get(k) || 0); next.set(k, n); out[k] = v; changed = true;
      }
      if (!changed) return true;
      if (total > MAX_STATE) { warn('size', `state too big: ${total} of ${MAX_STATE} bytes. Largest: ${[...new Map([...sizes, ...next])].sort((a, b) => b[1] - a[1]).slice(0, 4).map(e => e.join(' ')).join(', ')}`); return false; }
      size = total;
      for (const [k, n] of next) if (n) { sizes.set(k, n); me.state[k] = out[k]; } else { sizes.delete(k); delete me.state[k]; }
      core.wire?.send(out); return true;
    },

    /** Events: join(peer), leave(peer, why), state(peer, changes), status(status), host(id, before), peer(peer): online or away changed. Returns the function that unsubscribes. */
    on(type, fn) {
      if (!handlers[type] || typeof fn !== 'function') throw new TypeError(`net.on('${type}') does not exist`);
      const own = (...args) => fn(...args); handlers[type].add(own); return () => handlers[type].delete(own);
    },

    /** Tell the others that nobody is looking at this page (net does it by itself for hidden tabs). */
    setAway(away) {
      if (me.away === !!away) return;
      me.away = !!away; if (!away && listens && me._q) me._q = nextInQueue();
      core.wire?.meta(); emit('peer', me); elect();
    },

    /** Say goodbye: the others see me leave at once. */
    leave() { end('left', undefined, true); },
  };

  // ---- host ---------------------------------------------------------------------------------------------------------
  /** The next free number at the end of the queue, whatever my clock says. */
  const nextInQueue = () => { let q = stamp(); for (const p of peers.values()) if (p._q >= q) q = p._q + 1; return q; };
  function requeue() { if (me._q) { me._q = nextInQueue(); core.wire?.meta(); elect(); } }

  /** Same data, same answer on every client. Somebody who is here beats somebody who is away beats somebody who is gone. */
  function elect() {
    if (ended || !net.connected || net.kind === 'ws') return;   // while I am cut off I do not know better; with a server it decides
    const t = now(); let best = null, rank = 9;
    for (const p of peers.values()) {
      if (!p._q) continue;
      const r = !p.online && t - p._lost >= grace ? 2 : p.away ? 1 : 0;
      if (r < rank || (r === rank && earlier(p._q, p.id, best._q, best.id))) { best = p; rank = r; }
    }
    setHost(best ? best.id : null);
  }
  function setHost(is) { const was = net.hostId; if (is !== was) { net.hostId = is; emit('host', is, was); } }

  /**
   * The place in the queue that I accept for somebody (0: not a candidate yet). Two cases need care:
   * Clocks differ, so a newcomer may look older than everybody else: whoever has been here for a shorter time gives way.
   * Who comes back after a long silence first delivers old messages: only one that was written just now counts.
   */
  function fairPlace(p, meta, isNew) {
    const t = now(), older = uptime() - meta.up;
    if (isNew) {
      p._denied = me._q && meta.q && older > 3 && earlier(meta.q, p.id, me._q, me.id) ? { q: meta.q, until: t + 5000 } : null;   // they do the same sum and will pick a new number
      if (me._q && meta.q && older < -3 && earlier(me._q, me.id, meta.q, p.id)) { p._q = meta.q; requeue(); }
      p._fresh = 0;
    }
    if (p._denied && (p._denied.q !== meta.q || t > p._denied.until)) p._denied = null;
    if (p._fresh && meta.up < p._up + (t - p._upAt) / 1000 - 1.5) return 0;
    p._fresh = 0; p._up = meta.up; p._upAt = t;
    return p._denied ? 0 : meta.q;
  }
  const uptime = () => settledAt ? Math.floor((now() - settledAt) / 1000) : 0;

  // ---- other players --------------------------------------------------------------------------------------------------
  /** Somebody is here, with their facts and their whole state. New or known. @param facts {joined, q, online, away, lost: ms since last heard, silent: the same for somebody who is still taken for online, up} */
  function place(pid, facts, state) {
    if (ended || pid === id) return;
    let p = peers.get(pid); const isNew = !p, t = now();
    p ??= { id: pid, me: false, state: {}, joined: 0, online: true, away: false, _q: 0, _seen: t, _lost: t, _until: Infinity, _denied: null, _fresh: 0, _up: 0, _upAt: t };
    if (isNew) { p._seen -= facts.silent || 0; peers.set(pid, p); merge(p, state); setFacts(p, facts, true); emit('join', p); elect(); return; }
    setFacts(p, facts, facts.isNew); elect();          // first the new host, then the new state: whoever takes over can still read the old one
    const out = {}; for (const k of Object.keys(p.state)) if (!Object.hasOwn(state, k)) out[k] = null;
    const changed = merge(p, { ...state, ...out }); if (changed) emit('state', p, changed);
  }

  function setFacts(p, f, isNew) {
    const online = p.online, away = p.away;
    if (f.joined !== undefined) p.joined = f.joined;
    if (f.away !== undefined) p.away = f.away;
    if (f.online !== undefined) { p.online = f.online; if (!f.online && (online || f.lost !== undefined)) p._lost = now() - (f.lost || 0); }
    if (f.q !== undefined) p._q = f.up === undefined ? f.q : fairPlace(p, f, isNew);
    if (p.online) p._until = Infinity; else if (online || p._until === Infinity) p._until = listens ? p._lost + HOLD : Infinity;
    if (peers.has(p.id) && (online !== p.online || away !== p.away) && !isNew) emit('peer', p);
  }

  /** New facts about somebody known. */
  function mark(pid, facts) { const p = peers.get(pid); if (!p || ended) return; if (p === me) { if (facts.q) me._q = facts.q; if (facts.joined) me.joined = facts.joined; } else setFacts(p, facts, false); elect(); }

  /** Put checked values into somebody's state. Returns what really changed, or null. */
  function merge(p, change) {
    let out = null, room = MAX_KEYS - Object.keys(p.state).length;
    for (const k of Object.keys(change)) {
      if (!validKey(k)) continue;
      let v = change[k]; const known = Object.hasOwn(p.state, k);
      if (v === null) { if (known) { delete p.state[k]; room++; (out ??= {})[k] = null; } continue; }
      if (!sound(v) || (!known && room <= 0)) continue;
      if (k === 'name') v = cleanName(v);
      if (known && same(p.state[k], v)) continue;
      if (!known) room--;
      p.state[k] = v; (out ??= {})[k] = v;
    }
    return out;
  }
  /** Some keys of somebody's state changed. */
  function patch(pid, change) { const p = peers.get(pid); if (!p || p === me || ended || !isObject(change)) return; const out = merge(p, change); if (out) emit('state', p, out); }

  /** A sign of life. */
  function heard(pid) {
    const p = peers.get(pid); if (!p || p === me) return;
    if (!p.online && listens) { if (now() - p._lost > grace) { p._q = 0; p._fresh = 1; } setFacts(p, { online: true }, false); elect(); }
    p._seen = now();
  }

  function drop(pid, why = 'left') { const p = peers.get(pid); if (!p || p === me) return; peers.delete(pid); p.online = false; emit('leave', p, why); elect(); }

  /** Keep an absent player for a while longer, e.g. because the server restarted and everybody is coming back. */
  function hold(pid, ms) { const p = peers.get(pid); if (p && p !== me) { setFacts(p, { online: false }, false); p._until = now() + ms; } }

  /** Runs a few times a second: who went silent, who is gone for good, is the host still there. */
  function tick() {
    const t = now(), gap = t - lastTick; lastTick = t;
    if (ended || !net.connected) return;
    if (gap > 2000) {                                  // this page was asleep or busy: the others were not silent, I did not listen
      for (const p of peers.values()) if (p !== me) { p._seen += gap; if (!p.online) { p._lost += gap; p._until += gap; } }
      if (listens && gap > grace) requeue();
    }
    for (const p of [...peers.values()]) {
      if (p === me) continue;
      if (listens && p.online && t - p._seen > quiet) setFacts(p, { online: false, lost: t - p._seen }, false);
      if (!p.online && t > p._until) drop(p.id, 'lost');
    }
    elect();
  }

  // ---- connection -----------------------------------------------------------------------------------------------------
  function status(state, reason = '', detail = REASONS[reason] || '') {
    const s = net.status; if (s.state === state && s.reason === reason && s.detail === detail) return;
    net.status = { state, kind, reason, detail }; emit('status', net.status);
  }
  function setConnected(on) {
    if (net.connected === on || ended) return;
    net.connected = on; lastTick = now();
    if (on) { const t = now(); for (const p of peers.values()) if (p === me) continue; else if (p.online) p._seen = t; else p._until = Math.max(p._until, t + 5000); elect(); }   // give them a moment to be heard
  }
  /** I know who is here: from now on I can be host. @param again keep my old place (nothing was missed) */
  function settle() { if (!settledAt) settledAt = now(); if (!me._q) { me._q = me.joined = nextInQueue(); core.wire?.meta(); } elect(); }

  /** It is over: the others are gone, my own state stays usable. @param polite say goodbye first */
  function end(reason, detail, polite = false) {
    if (ended) return;
    const wire = core.wire; core.wire = null; try { wire?.close(polite); } catch { /* it was broken anyway */ }
    ended = true; net.connected = false; clearInterval(core.timer);
    for (const p of [...peers.values()]) if (p !== me) { peers.delete(p.id); p.online = false; emit('leave', p, 'offline'); }
    setHost(id);
    status('offline', reason, detail);
  }

  const core = {
    net, me, peers, boot, wire: null, timer: 0, now,
    place, mark, patch, heard, drop, hold, tick, setHost, status, setConnected, settle, requeue, end, uptime,
    get ended() { return ended; },
    /** Start the slow clock (the simulation in tools/ calls tick() itself). */
    run() { core.timer = setInterval(tick, 250); core.timer.unref?.(); },
    sent(n) { net.traffic.sent += n; net.traffic.messagesSent++; }, received(n) { net.traffic.received += n; net.traffic.messagesReceived++; },
  };
  if (name) net.set({ name: cleanName(name) });
  return core;
}

/** Collects changes and sends them together, at most once every `every` ms: at once when there was a pause, else as soon as allowed. */
export function createOutbox(send, ready = () => true, every = 33) {
  let pending = null, last = -Infinity, timer = 0, queued = false;
  function flush() {
    queued = false; clearTimeout(timer); timer = 0;
    if (!pending) return;
    if (!ready()) { timer = setTimeout(flush, 50); return; }
    const patch = pending; pending = null; last = performance.now(); send(patch);
  }
  return {
    put(patch) {
      pending = Object.assign(pending || {}, patch); if (timer || queued) return;
      const wait = last + every - performance.now();
      if (wait > 0) timer = setTimeout(flush, wait); else { queued = true; queueMicrotask(flush); }  // everything set in this turn goes out together
    },
    flush,
    clear() { pending = null; clearTimeout(timer); timer = 0; },
  };
}
