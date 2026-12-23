// Keeps everybody's state the same over many separate, lossy links between browsers. Knows nothing about WebRTC: p2p.js feeds
// it, and so does the simulation in tools/net_test.mjs.
//
// Every player sends the own state over every link:
//   changes, unreliable, up to 30 a second   { b: page, s: number, p: { changed keys } }     every change is in three packets, so single losses do not matter
//   heartbeat, reliable, once a second       { m: facts, s: number, f?: whole state, l, w?, n? }   f only if something changed since the last one: heals the rest
//   goodbye, reliable                        { m: facts with the goodbye flag, s: number }
// l lists the players this one hears directly. If I cannot hear somebody who is on such a list, I ask that player to pass
// their packets on to me (w: wanted). Those arrive as { r: whose, d: packet }. n: players whose whole state I am missing.
import { MAX_PEERS, isObject, readJson } from './limits.js';
import { packMeta, readMeta, validId, VERSION } from './meta.js';
import { QUIET, HOST_GRACE, HOLD } from './core.js';

const BEAT = 1000, SOON = 90;    // ms between heartbeats, and after something important happened
const SEND = 33;                 // ms between packets with changes
const COPIES = 3, AGAIN = 110;   // how often a change is sent, and how long to wait for other changes to travel with
const STALE = 2600;              // ms without news through a relay: ask the next one
const MAX_PACKET = 7000, MAX_LIST = MAX_PEERS * 2;

/** @param o {send(link key, text, reliable), schedule(fn, ms), refuse(id): pretend that this player cannot be reached directly (tests)} */
export function createMesh(core, { send, schedule = (fn, ms) => setTimeout(fn, ms), refuse = null }) {
  const { me, now } = core;
  const links = new Map();       // key -> an open connection to one player
  const sources = new Map();     // player id -> their numbering: {boot, floor: number of the last whole state, top: highest number, keys: number of the last change per key since then, ...}
  const dirty = new Set(), copies = new Map();
  let number = 0, changed = 0, sentAt = -Infinity, flushAt = Infinity, cutAt = 0, late = false, warned = false;

  const alive = link => link.id !== '' && now() - link.heard < QUIET;
  const direct = id => { for (const l of links.values()) if (l.id === id && alive(l)) return true; return false; };
  const post = (link, text, reliable) => { core.sent(text.length); send(link.key, text, reliable); };

  // ---- sending --------------------------------------------------------------------------------------------------------
  function put(patch) { for (const k of Object.keys(patch)) dirty.add(k); plan(SEND); }
  function plan(gap) { const at = Math.max(now(), sentAt + gap); if (at < flushAt) { flushAt = at; schedule(flush, at - now()); } }
  function flush() {
    if (now() < flushAt - 2) return;                   // an earlier flush took my place
    flushAt = Infinity; if (core.ended || (!dirty.size && !copies.size)) return;
    number++; if (dirty.size) changed = number;
    for (const k of dirty) copies.set(k, COPIES); dirty.clear();
    const p = {}; for (const [k, n] of copies) { p[k] = Object.hasOwn(me.state, k) ? me.state[k] : null; if (n > 1) copies.set(k, n - 1); else copies.delete(k); }
    const text = JSON.stringify({ b: core.boot, s: number, p }); sentAt = now();
    for (const link of links.values()) if (link.id) post(link, text, false);
    if (copies.size) plan(AGAIN);
  }

  const facts = bye => packMeta({ id: me.id, boot: core.boot, joined: me.joined, q: me._q, up: core.uptime(), away: me.away, bye });
  function beat(link) {
    const d = { m: facts(false), s: number };
    if (link.whole < changed) { d.f = me.state; link.whole = changed; }
    d.l = [...links.values()].filter(l => l !== link && alive(l)).map(l => l.id);
    if (link.asked.size) d.w = [...link.asked.keys()];
    if (link.lack.size) { d.n = [...link.lack]; link.lack.clear(); }
    link.beatAt = now(); link.due = false; post(link, JSON.stringify(d), true);
  }
  const allDue = () => { for (const l of links.values()) l.due = true; };

  // ---- receiving --------------------------------------------------------------------------------------------------------
  /** A packet about one player, straight from them or passed on. True: used. False: outdated or broken. Null: I would need their whole state first. */
  function take(id, d) {
    if (!Number.isSafeInteger(d.s) || d.s < 0) return false;
    let src = sources.get(id);
    if (d.m === undefined) {
      if (!src || src.gone || d.b !== src.boot || !isObject(d.p) || !core.peers.has(id)) return false;
      core.heard(id); src.heard = now();
      if (d.s > src.floor) {
        const change = {};
        for (const k of Object.keys(d.p)) if (d.s > (src.keys.get(k) ?? 0) && (src.keys.has(k) || src.keys.size < 100)) { change[k] = d.p[k]; src.keys.set(k, d.s); }
        core.patch(id, change); src.top = Math.max(src.top, d.s);
      }
      return true;
    }
    const meta = readMeta(d.m); if (!meta || meta.id !== id || meta.v !== VERSION) return false;
    if (src && (meta.boot < src.boot || (meta.boot === src.boot && src.gone))) return false;            // an old page of theirs, or they said goodbye
    if (meta.bye) { if (src) src.gone = true; core.drop(id); return true; }
    const reloaded = !src || meta.boot > src.boot, isNew = reloaded || !core.peers.has(id), full = isObject(d.f);
    if (isNew && !full) return null;
    if (isNew) sources.set(id, src = { boot: meta.boot, floor: d.s, top: d.s, keys: new Map(), meta, metaAt: 0, heard: 0, direct: 0, gone: false });
    const age = Number.isFinite(d.a) ? Math.max(0, Math.min(d.a, QUIET)) : 0;
    if (!age) core.heard(id); src.heard = src.metaAt = now(); src.meta = meta;
    const f = { joined: meta.joined, q: meta.q, up: meta.up, away: meta.away, isNew };
    if (isNew) core.place(id, { ...f, online: true, silent: age }, d.f); else { core.mark(id, f); if (full && d.s >= src.floor) whole(src, id, d.s, d.f); }
    return true;
  }
  /** A whole state with number s: everything older gives way, newer changes stay. */
  function whole(src, id, s, state) {
    const newer = k => (src.keys.get(k) ?? 0) > s, change = {};
    for (const k of Object.keys(state)) if (!newer(k)) change[k] = state[k];
    for (const k of Object.keys(core.peers.get(id).state)) if (!Object.hasOwn(state, k) && !newer(k)) change[k] = null;
    for (const [k, n] of src.keys) if (n <= s) src.keys.delete(k);
    src.floor = s; src.top = Math.max(src.top, s); core.patch(id, change);
  }

  const list = v => Array.isArray(v) ? v.filter(validId).slice(0, MAX_LIST) : [];

  function hear(key, text) {
    const link = links.get(key), d = link && !core.ended ? readJson(text, MAX_PACKET) : null; if (!d) return;
    core.received(text.length);
    if (d.r !== undefined) {                           // about somebody I cannot hear myself
      if (link.id && link.asked.has(d.r) && isObject(d.d) && !direct(d.r)) { link.heard = now(); if (take(d.r, d.d) === null) { link.lack.add(d.r); link.due = true; } }
      return;
    }
    if (d.m !== undefined && !greet(link, readMeta(d.m))) return;
    if (!link.id) return;                              // changes before the greeting: the greeting brings everything
    link.heard = now(); if (cutAt) reconnected();
    const used = take(link.id, d), src = sources.get(link.id); if (used && src) { src.direct = now(); pass(link, d, text); }
    if (d.m === undefined) return;
    if (used === null) { link.lack.add(link.id); link.due = true; }
    link.theirs = list(d.l);
    const wanted = new Set(list(d.w)), lacking = new Set(list(d.n));
    for (const id of wanted) if (!link.wanted.has(id) || lacking.has(id)) introduce(link, id);
    link.wanted = wanted;
    if (lacking.has(me.id)) { link.whole = -1; link.due = true; }
  }
  /** Who is at the other end? False if there is nothing to talk about. */
  function greet(link, meta) {
    if (!meta) return false;
    if (meta.v !== VERSION) { if (!warned) { warned = true; core.status(core.net.status.state, 'version'); } return false; }
    if (meta.id === me.id) { if (meta.boot > core.boot) core.end('replaced'); return false; }           // the same tab identity on two pages: the newer one keeps it
    if (refuse?.(meta.id)) { links.delete(link.key); return false; }
    if (link.id) return link.id === meta.id;
    link.id = meta.id; allDue(); return true;          // everybody should know whom I can hear now
  }

  // ---- relaying ---------------------------------------------------------------------------------------------------------
  /** Hand a packet of this player on to those who asked for it. */
  function pass(link, d, text) {
    let copy = '';
    for (const other of links.values()) {
      if (other === link || !other.wanted.has(link.id)) continue;
      copy ||= `{"r":"${link.id}","d":${d.m === undefined ? text : JSON.stringify({ m: d.m, s: d.s, f: d.f })}}`;
      post(other, copy, d.m !== undefined);
    }
  }
  /** Somebody asked for this player: start with everything I know. */
  function introduce(link, id) {
    const src = sources.get(id), p = core.peers.get(id); if (!src || src.gone || !p || !direct(id)) return;
    const m = packMeta({ ...src.meta, up: src.meta.up + Math.floor((now() - src.metaAt) / 1000) });
    post(link, JSON.stringify({ r: id, d: { m, s: src.top, f: p.state, a: Math.round(now() - src.direct) } }), true);   // a: how long ago I heard them, they may be gone already
  }
  /** For everybody I cannot hear directly: ask one of those who can. If nothing comes, ask the next one. */
  function chooseRelays() {
    const t = now(), offers = new Map();
    for (const link of links.values()) if (alive(link)) for (const id of link.theirs) if (id !== me.id && !direct(id)) { if (!offers.has(id)) offers.set(id, []); offers.get(id).push(link); }
    for (const link of links.values()) for (const id of link.asked.keys()) if (!offers.get(id)?.includes(link)) { link.asked.delete(id); link.due = true; }
    for (const [id, choice] of offers) {
      const asked = choice.find(l => l.asked.has(id));
      if (asked && t - Math.max(asked.asked.get(id), sources.get(id)?.heard ?? 0) < STALE) continue;
      const next = choice[(choice.indexOf(asked) + 1) % choice.length];
      if (asked) { asked.asked.delete(id); asked.due = true; }
      next.asked.set(id, t); next.due = true;
    }
  }

  // ---- my own line --------------------------------------------------------------------------------------------------------
  /** Several players silent at once although none of them hung up: it is me who is cut off. */
  function checkLine() {
    const known = [...links.values()].filter(l => l.id), t = now();
    if (!cutAt && known.length >= 2 && !known.some(alive)) { cutAt = Math.max(...known.map(l => l.heard)); late = false; core.setConnected(false); core.status('reconnecting', 'lost'); }
    if (cutAt && !late && t - cutAt > HOST_GRACE) { late = true; core.requeue(); }                      // the others have a new host by now
    if (cutAt && t - cutAt > HOLD) core.status('offline', 'lost');
  }
  function reconnected() { cutAt = 0; core.setConnected(true); core.status('online'); }

  return {
    put, hear,
    /** A connection to somebody is open. */
    up(key) { if (core.ended) return; const link = { key, id: '', heard: now(), whole: -1, theirs: [], wanted: new Set(), asked: new Map(), lack: new Set(), beatAt: 0, due: false }; links.set(key, link); beat(link); },
    /** It is closed. */
    down(key) { if (links.delete(key)) allDue(); },
    /** Call this about ten times a second. */
    tick() {
      if (core.ended) return;
      checkLine(); chooseRelays();
      const t = now(); for (const link of links.values()) if (t - link.beatAt >= (link.due ? SOON : BEAT)) beat(link);
    },
    /** Tell everybody about my own facts now. */
    announce() { for (const link of links.values()) beat(link); },
    goodbye() { const text = JSON.stringify({ m: facts(true), s: number }); for (const link of links.values()) post(link, text, true); },
    /** The others do not come back and the meeting points answer: I am simply alone. */
    alone() { if (cutAt) reconnected(); },
    /** ms since my line died, or 0. */
    get cutFor() { return cutAt ? now() - cutAt : 0; },
    count: () => ({ direct: [...links.values()].filter(alive).length, relayed: [...links.values()].reduce((n, l) => n + l.asked.size, 0) }),
  };
}
