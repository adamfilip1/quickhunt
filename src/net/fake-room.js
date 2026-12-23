// A stand-in for the `room` capability of pages hosted on claude.ai, for tests only (never imported by the game).
// It follows the documented contract, including the awkward parts: use() may answer late, null or never; nobody else is
// visible for the first moments; presence is whole, coalesced and may get lost; deliveries come once per animation frame;
// connections blip; a room can end by itself; listeners hear a final error once.
//
//   const hub = createFakeHub({ delay: 60, jitter: 40, loss: 0.02 });      // everybody in this page (or this Node process)
//   const hub = createFakeHub({ channel: 'test-1' });                       // everybody in all tabs that use this name
//   const client = hub.client();                                            // one opened document
//   connect({ kind: 'room', claude: client.claude });
//   client.disconnect(1500); client.fail('revoked'); client.endRoom('upstream_error'); client.close();

const NAME = /^[a-z0-9][a-z0-9_.-]{0,47}$/, TOPIC = /^[a-z][a-z0-9_.-]{0,47}$/, FIELD = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const LIMIT = 4096, SENDS = 30, BUDGET = 40, BURST = 80, ROOMS = 16;
const frame = fn => typeof requestAnimationFrame === 'function' && typeof document !== 'undefined' ? requestAnimationFrame(fn) : setTimeout(fn, 16);
const size = text => new TextEncoder().encode(text).length;
const fault = (code, message = code) => Object.assign(new Error(message), { code });
const deepFreeze = v => { if (typeof v === 'object' && v !== null && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(deepFreeze); } return v; };

/** Throws what the real one rejects with. */
function checkJson(v, depth = 0) {
  if (depth > 16) throw fault('invalid_argument', 'too deep');
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return;
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw fault('invalid_argument', 'not JSON: ' + v); return; }
  if (Array.isArray(v)) return v.forEach(x => checkJson(x, depth + 1));
  if (typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v))) return Object.values(v).forEach(x => checkJson(x, depth + 1));
  throw fault('invalid_argument', 'not JSON: ' + typeof v);
}

/**
 * @param o {delay, jitter: ms per message, loss: 0..1 of messages that vanish, useDelay, joinDelay, keepalive: ms between
 *   repeats of an unchanged presence, expire: ms until a silent document is taken off the list, blips: ms between short
 *   disconnects (0 = none), channel: BroadcastChannel name, random}
 */
export function createFakeHub(o = {}) {
  const set = { delay: 40, jitter: 30, loss: 0, useDelay: 120, joinDelay: 80, keepalive: 5000, expire: 12000, blips: 0, channel: '', random: Math.random, ...o };
  const clients = new Set(), bus = set.channel ? new BroadcastChannel('fake-room.' + set.channel) : null;
  const lag = () => set.delay + set.random() * set.jitter;
  let made = 0, sentBytes = 0;

  /** To everybody who is in the same room, with delay and loss. Messages of one sender stay in order. */
  function post(from, message, always = false) {
    const text = JSON.stringify(message); sentBytes += text.length;
    for (const c of clients) if (c !== from) later(from, c, text, always);
    bus?.postMessage(text);
  }
  function later(from, to, text, always) {
    if (!always && set.random() < set.loss) return;
    const at = Math.max(performance.now() + lag(), from ? (to.queue.get(from.peer) ?? 0) + 0.01 : 0); if (from) to.queue.set(from.peer, at);
    setTimeout(() => to.hear(text), at - performance.now());
  }
  if (bus) { bus.onmessage = e => { for (const c of clients) later(null, c, e.data, false); }; bus.unref?.(); }

  /** One opened document. @param c {by, guest, account: the same for two tabs of one person, unavailable: use() gives null, hang: use() never answers, refuse: code that join() rejects with} */
  function client(c = {}) {
    const peer = [...crypto.getRandomValues(new Uint8Array(16))].map(n => 'abcdefghijklmnopqrstuvwxyz234567'[n % 32]).join('');
    const me = { peer, by: c.by ?? null, guest: !!c.guest, account: c.account ?? 'a' + ++made + peer };
    const rooms = new Map(), queue = new Map();
    let online = false, dead = '', closed = false, tokens = BURST, filled = performance.now(), blip = 0;
    const timers = new Set(), every = (fn, ms) => { const t = setInterval(fn, ms); t.unref?.(); timers.add(t); };

    function makeRoom(name) {
      const others = new Map(), listeners = { peers: new Set(), connection: new Set(), topics: new Set() };
      let mine = Object.freeze({}), mineAt = Date.now(), answered = false, over = '', snapshot = Object.freeze([]), delivered = new Map(), dirty = false, framed = false, sending = 0, sentAt = 0, own = null;
      const entry = (p, presence, at) => Object.freeze({ peer: p.peer, by: p.by, isMe: p.account === me.account, sameTab: p.peer === peer, kind: 'viewer', guest: p.guest, presence, updatedAt: at });
      const build = () => { own ??= entry(me, mine, mineAt); snapshot = Object.freeze([...(answered ? [own] : []), ...[...others.values()].map(x => x.entry)]); };
      const changed = () => { dirty = true; build(); if (!framed) { framed = true; frame(deliver); } };
      function deliver() {
        framed = false; if (!dirty || over) return; dirty = false;
        for (const l of [...listeners.peers]) tellPeers(l);
      }
      function tellPeers(l) {
        const joined = [], left = [], updated = [], now = new Map(snapshot.map(p => [p.peer, p]));
        for (const [k, p] of now) { const was = l.known.get(k); if (!was) joined.push(p); else if (was !== p) updated.push(p); }
        for (const [k, p] of l.known) if (!now.has(k)) left.push(p);
        l.known = now; if (l.active && (joined.length || left.length || updated.length || l.first)) { l.first = false; l.fn(Object.freeze({ peers: snapshot, joined: Object.freeze(joined), left: Object.freeze(left), updated: Object.freeze(updated) })); }
      }
      const connected = () => online && !over && !dead;
      const tellConnection = l => { const is = connected(); if (l.active && l.last !== is) { l.last = is; l.fn(is); } };

      function publish() {
        sending = 0; if (!connected() || closed) return;
        const t = performance.now(); tokens = Math.min(BURST, tokens + (t - filled) * BUDGET / 1000); filled = t;
        if (tokens < 1) { sending = setTimeout(publish, 30); return; }          // over the budget presence waits, it is not dropped
        tokens--; sentAt = t; post(self, { t: 'presence', room: name, from: me, presence: mine });
      }
      const schedule = () => { if (!sending) sending = setTimeout(publish, Math.max(0, sentAt + 1000 / SENDS - performance.now())); };

      const self = {
        peer, queue, name,
        listen(set_, fn, onError, extra) { if (typeof fn !== 'function') throw new TypeError('handler must be a function'); const l = { fn, onError, active: true, ...extra }; set_.add(l); if (dead || over) queueMicrotask(() => fail(l, dead || over)); else queueMicrotask(() => l.start?.(l)); return () => { l.active = false; set_.delete(l); }; },
        receive(m) {
          if (over || dead || !online || closed) return;
          if (m.t === 'hello') { post(self, { t: 'presence', room: name, from: me, presence: mine }); }
          else if (m.t === 'presence') { const was = others.get(m.from.peer), same = was && JSON.stringify(was.entry.presence) === JSON.stringify(m.presence); if (same) was.heard = performance.now(); else { others.set(m.from.peer, { heard: performance.now(), entry: entry(m.from, deepFreeze(m.presence), Date.now()) }); changed(); } }
          else if (m.t === 'bye') { if (others.delete(m.from.peer)) changed(); }
        },
        hello() { post(self, { t: 'hello', room: name, from: me }, true); publish(); },
        tick() { const t = performance.now(); if (!connected()) return; if (t - sentAt > set.keepalive) publish(); let gone = false; for (const [k, x] of others) if (t - x.heard > set.expire) { others.delete(k); gone = true; } if (gone) changed(); },
        line() { if (online) { for (const x of others.values()) x.heard = performance.now() - set.expire + 2500; self.hello(); } for (const l of [...listeners.connection]) tellConnection(l); },
        end(code) { if (over) return; over = code; clearTimeout(sending); const all = [...listeners.peers, ...listeners.connection, ...listeners.topics]; for (const s of Object.values(listeners)) s.clear(); others.clear(); build(); if (code !== 'left' && code !== 'closed') all.forEach(l => fail(l, code)); },
        api: null,
      };
      function fail(l, code) { if (!l.active) return; l.active = false; l.onError?.({ code, message: code }); }
      const refuse = () => { const code = dead || (over === 'left' ? 'invalid_argument' : over); return code ? Promise.reject(fault(code)) : null; };

      self.api = {
        presence(patch) {
          const no = refuse(); if (no) return no;
          try {
            if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) throw fault('invalid_argument', 'presence takes an object');
            checkJson(patch); const next = { ...mine };
            for (const [k, v] of Object.entries(patch)) { if (!FIELD.test(k)) throw fault('invalid_argument', 'field name ' + k); if (v === null) delete next[k]; else next[k] = structuredClone(v); }
            const n = size(JSON.stringify(next)); if (n > LIMIT) throw fault('invalid_argument', `presence is ${n} bytes, the limit is ${LIMIT}`);
            mine = deepFreeze(next); mineAt = Date.now(); own = null; changed(); schedule(); return Promise.resolve();
          } catch (e) { return Promise.reject(e); }
        },
        peers: () => snapshot,
        onPeers: (fn, onError) => self.listen(listeners.peers, fn, onError, { known: new Map(), first: true, start: l => { if (l.active && answered) tellPeers(l); } }),
        connected,
        onConnection: (fn, onError) => self.listen(listeners.connection, fn, onError, { last: null, start: tellConnection }),
        emit(topic) { const no = refuse(); if (no) return no; return Promise.reject(TOPIC.test(topic) ? fault('not_permitted') : fault('invalid_argument')); },   // events need rights that players do not have
        on: (topic, fn, onError) => self.listen(listeners.topics, fn, onError),
      };
      setTimeout(() => { answered = true; if (!over) changed(); }, lag()).unref?.();
      return self;
    }

    const lobby = makeRoom(' lobby'), joining = new Map();
    const namespace = Object.freeze({
      ...lobby.api,
      join(name) {
        if (dead) return Promise.reject(fault(dead));
        if (typeof name !== 'string' || !NAME.test(name)) return Promise.reject(fault('invalid_argument', 'room name'));
        if (joining.has(name)) return joining.get(name);
        if (c.refuse) return Promise.reject(fault(typeof c.refuse === 'function' ? c.refuse() ?? 'upstream_error' : c.refuse));
        if (rooms.size >= ROOMS) return Promise.reject(fault('limit_reached'));
        const p = new Promise((done, no) => setTimeout(function wait() {
          if (dead || closed) return no(fault(dead || 'upstream_error')); if (!online) return setTimeout(wait, 50);
          const r = makeRoom(name); rooms.set(name, r); r.hello();
          done(Object.freeze({ name, ...r.api, leave: async () => { if (!rooms.has(name) || rooms.get(name) !== r) return; rooms.delete(name); joining.delete(name); post(r, { t: 'bye', room: name, from: me }, true); r.end('left'); } }));
        }, set.joinDelay));
        joining.set(name, p); p.catch(() => joining.delete(name)); return p;
      },
      canSendToClaudeSession: async () => 'off',
    });

    const all = () => [lobby, ...rooms.values()];
    function line(on) { if (online === on || closed || dead) return; online = on; for (const r of all()) r.line(); }
    const self = { peer, queue, hear(text) { const m = JSON.parse(text); if (m.from.peer === peer) return; for (const r of all()) if (r.name === m.room) r.receive(m); } };
    clients.add(self);
    // The same object must be the sender for ordering, so rooms post in the name of this document.
    setTimeout(() => line(true), set.useDelay + 60).unref?.();
    every(() => { for (const r of all()) r.tick(); }, 500);
    if (set.blips) every(() => { if (online && !blip) { blip = setTimeout(() => { blip = 0; line(true); }, 200 + set.random() * 1200); line(false); } }, set.blips * (0.7 + set.random() * 0.6));

    let asked = null;
    return {
      peer,
      /** What the page sees as window.claude. */
      claude: Object.freeze({ use(name) { if (name !== 'room') return Promise.resolve(null); return asked ??= new Promise(done => { if (!c.hang) setTimeout(() => done(c.unavailable ? null : namespace), set.useDelay); }); } }),
      /** Cut the line, for `ms` or until connect(). */
      disconnect(ms) { line(false); if (ms) setTimeout(() => line(true), ms); }, connect() { line(true); },
      /** A final error for this document: 'revoked', 'not_granted', 'capability_disabled'... */
      fail(code) { if (dead) return; dead = code; online = false; for (const r of all()) { post(r, { t: 'bye', room: r.name, from: me }, true); r.end(code); } rooms.clear(); joining.clear(); },
      /** The platform ends the named rooms: 'upstream_error', 'limit_reached', 'not_permitted'. */
      endRoom(code = 'upstream_error') { for (const [name, r] of [...rooms]) { rooms.delete(name); joining.delete(name); post(r, { t: 'bye', room: name, from: me }, true); r.end(code); } },
      /** The tab is closed. @param quietly the others notice only when it expires (crash, power loss) */
      close(quietly = false) { if (closed) return; if (!quietly) for (const r of all()) post(r, { t: 'bye', room: r.name, from: me }, true); closed = true; online = false; clients.delete(self); for (const t of timers) clearInterval(t); clearTimeout(blip); for (const r of all()) r.end('closed'); },
    };
  }

  return { client, settings: set, get sentBytes() { return sentBytes; }, close() { bus?.close(); } };
}
