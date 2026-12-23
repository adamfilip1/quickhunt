#!/usr/bin/env node
// Hunt and Shoot server: serves the game folder and relays rooms at /ws. One process, everything in memory, no accounts,
// nothing about players is written to a log. The only dependency is `ws`. See README.md for how to put it online.
//
//   PORT=8080 node server/server.js
//
// Settings (environment): PORT, GAME_DIR (default: the folder above this file), ORIGINS (comma-separated list of web
// addresses that may connect to /ws; default: all, so a page on a static host can use this server too).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// Rooms
const MAX_PEERS = 16, MAX_ROOMS = 500, MAX_SOCKETS = 3000;
const MAX_STATE = 4096;            // bytes of JSON for one player's state
const MAX_KEYS = 48, MAX_DEPTH = 7;
const MAX_MESSAGE = 8192;          // one message from a player
const RATE = 60, BURST = 180;      // messages per second from one player; whoever sends more is read more slowly
const BYTE_RATE = 150000, BYTE_BURST = 300000;
const FLUSH = 15;                  // ms: changes of several players that arrive together leave together
const PING = 1000, QUIET = 3000, DEAD = 12000;   // ms: ask for a sign of life, show as offline, cut the line
const HOST_GRACE = 3500;           // ms: whoever is gone or away for longer goes to the end of the queue for host
const HOLD = 20000;                // ms: an absent player keeps id, state and place, so a reload changes nothing
const REFILL = 30000;              // ms: how long after the start of a room players may bring their old place along (server restart)
const SLOW = 256 * 1024;           // bytes waiting for one player before changes are merged instead of queued

const KEY = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/, ID = /^[a-z][a-z0-9]{5}$/, SECRET = /^[a-z0-9]{20}$/, CODE = /^[a-z0-9-]{1,20}$/;
const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = n => Number.isSafeInteger(n) && n > 0;

/** Finite numbers, no deep nesting, no __proto__. */
function sound(v, depth = MAX_DEPTH) {
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v !== 'object' || v === null) return true;
  if (depth === 0) return false;
  if (Array.isArray(v)) return v.every(x => sound(x, depth - 1));
  return Object.keys(v).every(k => k !== '__proto__' && sound(v[k], depth - 1));
}

// ---- rooms ------------------------------------------------------------------------------------------------------------

/** Relays rooms over any number of sockets. `now` and the timers are real; there is no storage. */
export function createRelay() {
  const rooms = new Map(), epoch = randomBytes(6).toString('hex');
  const START = Date.UTC(2026, 0, 1), stamp = () => Math.max(1, Date.now() - START);
  let sockets = 0;

  const send = (peer, text) => { if (peer.ws?.readyState === 1) { peer.ws.send(text); peer.sentAt = Date.now(); } };
  const say = (peer, message) => send(peer, JSON.stringify(message));
  const publicFacts = (p, t = Date.now()) => ({ id: p.id, joined: p.joined, q: p.q, on: p.on ? 1 : 0, away: p.away ? 1 : 0, ...(p.on ? {} : { lost: t - p.seen }) });
  const nextInQueue = room => { let q = stamp(); for (const p of room.peers.values()) if (p.q >= q) q = p.q + 1; return q; };

  /** Tell everybody except `not`. Pending changes go first, so that nothing arrives in the wrong order. */
  function tell(room, message, not) { flush(room); const text = JSON.stringify(message); for (const p of room.peers.values()) if (p !== not) send(p, text); }
  const tellFacts = (room, p) => { elect(room); tell(room, { t: 'm', ...publicFacts(p) }); };

  /** Who runs the match: first in the queue among those who are here; then those who look at another window; then those who are gone. */
  function elect(room) {
    clearTimeout(room.check); const t = Date.now(); if (t < room.wait) { room.check = setTimeout(elect, room.wait - t, room); return; }
    let best = null, rank = 9, next = Infinity;
    for (const p of room.peers.values()) {
      const left = p.on ? 0 : p.seen + HOST_GRACE - t, r = !p.on && left <= 0 ? 2 : p.away ? 1 : 0; if (left > 0) next = Math.min(next, left);
      if (r < rank || (r === rank && (p.q < best.q || (p.q === best.q && p.id < best.id)))) { best = p; rank = r; }
    }
    if (best && best.id !== room.host) { room.host = best.id; tell(room, { t: 'host', id: best.id }); }
    if (next < Infinity) room.check = setTimeout(elect, next + 5, room);
  }

  /** Note changes for the others. Leaves at once if the last batch is a while ago, else with the next batch. */
  function spread(room, peer, change) {
    const known = room.news.get(peer.id); if (known) Object.assign(known, change); else room.news.set(peer.id, { ...change });
    if (room.timer) return;
    const wait = room.flushed + FLUSH - Date.now();
    room.timer = wait > 0 ? setTimeout(flush, wait, room) : setImmediate(flush, room);
  }
  function flush(room) {
    if (room.timer) { clearTimeout(room.timer); clearImmediate(room.timer); room.timer = null; }
    if (!room.news.size) return;
    room.flushed = Date.now();
    const parts = new Map(); for (const [id, change] of room.news) parts.set(id, `"${id}":${JSON.stringify(change)}`);
    for (const p of room.peers.values()) {
      if (p.ws?.readyState !== 1) continue;
      if (p.behind || p.ws.bufferedAmount > SLOW) {                    // a slow line: remember only the newest values
        p.behind ??= new Map();
        for (const [id, change] of room.news) if (id !== p.id) p.behind.set(id, Object.assign(p.behind.get(id) || {}, change));
        if (p.ws.bufferedAmount < SLOW / 4) catchUp(p);
        continue;
      }
      let text = ''; for (const [id, part] of parts) if (id !== p.id) text += (text ? ',' : '') + part;
      if (text) send(p, `{"t":"u","u":{${text}}}`);
    }
    room.news.clear();
  }
  function catchUp(p) { const u = Object.fromEntries(p.behind); p.behind = null; if (Object.keys(u).length) say(p, { t: 'u', u }); }

  /** Check a change and put it into the player's state. Returns what changed, or null if it breaks the rules. */
  function merge(peer, change) {
    if (!isObject(change)) return null;
    const sizes = new Map(peer.sizes); let size = 2;
    for (const k of Object.keys(change)) {
      if (!KEY.test(k) || k in Object.prototype || !sound(change[k])) return null;
      if (change[k] === null) sizes.delete(k); else sizes.set(k, Buffer.byteLength(JSON.stringify(change[k])) + k.length + 4);
    }
    for (const n of sizes.values()) size += n;
    if (size > MAX_STATE || sizes.size > MAX_KEYS) return null;
    for (const k of Object.keys(change)) if (change[k] === null) delete peer.state[k]; else peer.state[k] = change[k];
    peer.sizes = sizes; return change;
  }

  function remove(room, peer, lost) {
    clearTimeout(peer.timer); if (room.peers.get(peer.id) !== peer) return;
    flush(room);                                                       // its last words first
    room.peers.delete(peer.id); for (const p of room.peers.values()) p.behind?.delete(peer.id);
    if (!room.peers.size) { clearTimeout(room.check); rooms.delete(room.code); return; }
    elect(room); tell(room, { t: 'l', id: peer.id, lost: lost ? 1 : 0 });
  }

  /** The player is back. Whoever was missing for long goes to the end of the queue: a returning host does not take over again. */
  function back(room, peer) { const t = Date.now(); if (!peer.on && t - peer.seen > HOST_GRACE) peer.q = nextInQueue(room); peer.on = true; peer.seen = t; }

  function refuse(ws, why) { try { ws.send(JSON.stringify({ t: 'no', why })); ws.close(4000, why); } catch { ws.terminate(); } }

  /** First message on a socket: join a room or come back to it. Returns [room, peer] or null. */
  function enter(ws, m) {
    const no = why => { refuse(ws, why); return null; };
    if (!isNumber(m.v) || !isNumber(m.boot) || !CODE.test(m.room) || !ID.test(m.id) || !SECRET.test(m.key)) return no('bad');
    const brought = { state: {}, sizes: new Map() }; if (!merge(brought, m.s)) return no('bad');
    let room = rooms.get(m.room), peer = room?.peers.get(m.id); const known = !!peer;
    if (room && room.v !== m.v) return no('version');
    if (room && m.create && !known) return no('taken');
    if (known && peer.key !== m.key) return no('bad');                  // somebody else's id
    if (!room) { if (rooms.size >= MAX_ROOMS) return no('full'); room = { code: m.room, v: m.v, born: Date.now(), peers: new Map(), news: new Map(), flushed: 0, timer: null, host: '', check: 0, wait: isNumber(m.q) ? Date.now() + HOST_GRACE : 0 }; }   // wait: this server has just restarted, the host may need a moment
    if (!known && room.peers.size >= MAX_PEERS) {                       // the longest absent one makes room
      const gone = [...room.peers.values()].filter(p => !p.on).sort((x, y) => x.seen - y.seen)[0]; if (!gone) return no('full');
      remove(room, gone, true);
    }
    rooms.set(room.code, room); flush(room);                           // the newcomer gets whole states: nothing older may follow them

    if (!known) {
      const claim = n => Date.now() - room.born < REFILL && isNumber(n) && n <= stamp() + 60000 ? n : 0, place = nextInQueue(room);
      peer = { id: m.id, key: m.key, boot: m.boot, ws: null, ...brought, joined: claim(m.joined) || place, q: claim(m.q) || place, on: true, away: !!m.away, seen: Date.now(), sentAt: 0, timer: 0, behind: null };
      room.peers.set(peer.id, peer); elect(room);
    }
    if (peer.ws) { const old = peer.ws; peer.ws = null; refuse(old, 'replaced'); }
    clearTimeout(peer.timer); peer.ws = ws; peer.behind = null;

    let change = null;
    if (known) {
      const before = JSON.stringify(publicFacts(peer, 0)); back(room, peer); peer.away = !!m.away;
      if (peer.boot !== m.boot) { peer.boot = m.boot; peer.q = nextInQueue(room); }   // a reloaded page knows nothing about the match: it cannot stay host
      if (before !== JSON.stringify(publicFacts(peer, 0))) tellFacts(room, peer);     // first the new host, then the new state: whoever takes over can still read the old one
      change = {}; for (const k of Object.keys(peer.state)) if (!(k in brought.state)) change[k] = null;
      for (const k of Object.keys(brought.state)) if (JSON.stringify(brought.state[k]) !== JSON.stringify(peer.state[k])) change[k] = brought.state[k];
      Object.assign(peer, brought);
    }
    say(peer, { t: 'hi', epoch, host: room.host, me: { joined: peer.joined, q: peer.q }, peers: [...room.peers.values()].filter(p => p !== peer).map(p => ({ ...publicFacts(p), s: p.state })) });
    if (!known) tell(room, { t: 'j', p: { ...publicFacts(peer), s: peer.state } }, peer); else if (Object.keys(change).length) spread(room, peer, change);
    return [room, peer];
  }

  /** A new connection. */
  function accept(ws) {
    if (sockets >= MAX_SOCKETS) return ws.close(1013, 'busy');
    sockets++;
    let room = null, peer = null, tokens = BURST, bytes = BYTE_BURST, filled = Date.now();
    const mine = () => peer !== null && peer.ws === ws;
    const late = setTimeout(() => { if (!peer) ws.terminate(); }, 8000);
    const alive = () => { if (!mine()) return; if (peer.on) peer.seen = Date.now(); else { back(room, peer); tellFacts(room, peer); } };

    ws.on('pong', alive);
    ws.on('message', (data, binary) => {
      if (ws.readyState !== 1) return;                                 // already refused
      const t = Date.now(); tokens = Math.min(BURST, tokens + (t - filled) * RATE / 1000) - 1; bytes = Math.min(BYTE_BURST, bytes + (t - filled) * BYTE_RATE / 1000) - data.length; filled = t;
      if (tokens < 0 || bytes < 0) { ws.pause(); setTimeout(() => ws.resume(), 100 + Math.max(-tokens / RATE, -bytes / BYTE_RATE) * 1000).unref(); }
      let m; try { m = binary ? null : JSON.parse(data.toString()); } catch { m = null; }
      if (!isObject(m)) return refuse(ws, 'bad');
      if (!peer) { if (m.t !== 'hi') return refuse(ws, 'bad'); const both = enter(ws, m); if (both) [room, peer] = both; clearTimeout(late); return; }
      if (!mine()) return;
      alive();
      if (m.t === 's') { const change = merge(peer, m.p); if (change) spread(room, peer, change); else refuse(ws, 'bad'); }
      else if (m.t === 'a') { const away = m.v === 1; if (away !== peer.away) { peer.away = away; if (!away) peer.q = nextInQueue(room); tellFacts(room, peer); } }
      else if (m.t === 'bye') { const p = peer; peer = null; p.ws = null; remove(room, p, false); ws.close(1000); }
    });
    ws.on('error', () => {});                                          // 'close' follows
    ws.on('close', () => {
      sockets--; clearTimeout(late); if (!mine()) return;
      const p = peer, r = room; p.ws = null; p.behind = null; if (p.on) { p.on = false; p.seen = Date.now(); tellFacts(r, p); }
      clearTimeout(p.timer); p.timer = setTimeout(() => remove(r, p, true), HOLD);
    });
  }

  /** Once a second: is everybody still there? Browsers answer pings even while a tab sleeps. */
  const watch = setInterval(() => {
    const t = Date.now();
    for (const room of rooms.values()) for (const p of [...room.peers.values()]) {
      if (!p.ws) continue;
      const silent = t - p.seen;
      if (silent > DEAD) { p.ws.terminate(); continue; }
      if (silent > QUIET && p.on) { p.on = false; tellFacts(room, p); }
      if (p.behind && p.ws.bufferedAmount < SLOW / 4) catchUp(p);
      if (t - p.sentAt > 1900) say(p, { t: 'h' });
      try { p.ws.ping(); } catch { /* closing */ }
    }
  }, PING);

  return {
    accept,
    /** Close everything; players reconnect by themselves (to the next version of this server). */
    stop() { clearInterval(watch); for (const room of rooms.values()) for (const p of room.peers.values()) { clearTimeout(p.timer); clearTimeout(room.check); if (p.ws) { const ws = p.ws; p.ws = null; ws.close(1012, 'restart'); } } rooms.clear(); },
    count: () => ({ rooms: rooms.size, players: [...rooms.values()].reduce((n, r) => n + r.peers.size, 0) }),
  };
}

// ---- files --------------------------------------------------------------------------------------------------------------

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const brotli = promisify(zlib.brotliCompress), gzip = promisify(zlib.gzip);
const PACKED = new Set(['.html', '.js', '.mjs', '.css', '.json', '.txt', '.svg']);
const PRIVATE = /(^|\/)(\.|node_modules\/)|^(server|tools)\/|^package(-lock)?\.json$/;   // never served

/** Serves one folder: compressed, with ETags (browsers ask again but download only what changed) and byte ranges for sound. */
export function createFiles(root) {
  const packed = new Map(); let held = 0;                              // compressed copies, up to 96 MB
  /** Compression runs outside the main thread, so running matches do not notice. */
  function pack(file, tag, br) {
    const key = tag + (br ? 'b' : 'g') + file, known = packed.get(key); if (known) return known;
    const work = fs.promises.readFile(file).then(body => br ? brotli(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }) : gzip(body, { level: 6 }));
    packed.set(key, work); work.then(z => { held += z.length; trim(); }, () => packed.delete(key)); return work;
  }
  async function trim() { while (held > 96e6 && packed.size > 1) { const [key, work] = packed.entries().next().value; packed.delete(key); held -= (await work).length; } }

  return async function serve(req, res) {
    const end = (code, text = '') => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); res.end(text); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405, 'Method not allowed');
    let name; try { name = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return end(400, 'Bad address'); }
    if (name === '/healthz') return end(200, 'ok');
    if (name.endsWith('/')) name += 'index.html';
    const file = path.join(root, path.normalize(name)), inside = path.relative(root, file).split(path.sep).join('/'), type = TYPES[path.extname(file).toLowerCase()];
    if (name.includes('\0') || inside.startsWith('..') || PRIVATE.test(inside) || !type) return end(404, 'Not found');
    let info; try { info = await fs.promises.stat(file); } catch { return end(404, 'Not found'); }
    if (!info.isFile()) return end(404, 'Not found');

    const tag = `W/"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    const head = { 'content-type': type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', etag: tag };
    if ((req.headers['if-none-match'] || '').includes(tag)) { res.writeHead(304, head); return res.end(); }
    try {
      const accepts = req.headers['accept-encoding'] || '', br = /\bbr\b/.test(accepts);
      if (PACKED.has(path.extname(file)) && info.size > 1024 && (br || /\bgzip\b/.test(accepts))) {
        const body = await pack(file, tag, br);
        res.writeHead(200, { ...head, 'content-encoding': br ? 'br' : 'gzip', 'content-length': body.length, vary: 'accept-encoding' });
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''); let from = 0, to = info.size - 1, code = 200;
      if (range && (range[1] || range[2])) {
        if (range[1]) { from = +range[1]; if (range[2]) to = Math.min(to, +range[2]); } else from = Math.max(0, info.size - +range[2]);
        if (from > to) { res.writeHead(416, { 'content-range': `bytes */${info.size}` }); return res.end(); }
        code = 206; head['content-range'] = `bytes ${from}-${to}/${info.size}`;
      }
      res.writeHead(code, { ...head, 'accept-ranges': 'bytes', 'content-length': to - from + 1 });
      if (req.method === 'HEAD' || info.size === 0) return res.end();
      fs.createReadStream(file, { start: from, end: to }).on('error', () => res.destroy()).pipe(res);
    } catch { if (res.headersSent) res.destroy(); else end(500, 'Error'); }
  };
}

// ---- the server -----------------------------------------------------------------------------------------------------------

/** Start listening. -> {port, relay, close()} */
export async function start({ port = 8080, root = path.join(HERE, '..'), origins = '' } = {}) {
  let WebSocketServer; try { ({ WebSocketServer } = await import('ws')); } catch { throw new Error('The package "ws" is missing. Run this once: npm install --prefix server'); }
  const relay = createRelay(), files = createFiles(path.resolve(root)), allowed = origins.split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
  const server = http.createServer((req, res) => {
    if (req.url.split('?')[0] === '/ws') { res.writeHead(426, { 'content-type': 'text/plain', upgrade: 'websocket', 'access-control-allow-origin': '*' }); return res.end('Hunt and Shoot relay: connect with a WebSocket.'); }
    files(req, res);
  });
  server.keepAliveTimeout = 120000; server.headersTimeout = 125000;     // longer than the proxies in front of us

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE, perMessageDeflate: false, clientTracking: false });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (req.url.split('?')[0] !== '/ws' || (allowed.length && !allowed.includes(req.headers.origin))) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
    socket.setNoDelay(true); wss.handleUpgrade(req, socket, head, relay.accept);
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, ok); });
  return {
    port: server.address().port, relay,
    close: () => new Promise(done => { relay.stop(); server.close(() => done()); server.closeIdleConnections(); setTimeout(() => { server.closeAllConnections(); done(); }, 1500).unref(); }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  try {
    const game = await start({ port: +(process.env.PORT || 8080), root: process.env.GAME_DIR || path.join(HERE, '..'), origins: process.env.ORIGINS || '' });
    console.log(`Hunt and Shoot is running: http://localhost:${game.port}`);
    let stopping = false;
    for (const s of ['SIGTERM', 'SIGINT']) process.on(s, async () => { if (stopping) process.exit(1); stopping = true; console.log('Stopping. Players reconnect by themselves when the server is back.'); await game.close(); process.exit(0); });
  } catch (e) { console.error(e.code === 'EADDRINUSE' ? `Port ${process.env.PORT || 8080} is in use. Try another one: PORT=8081 node server/server.js` : e.message); process.exit(1); }
}
