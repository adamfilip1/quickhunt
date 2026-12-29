// One evening with friends: connection, shared clock, events, and - on the host's computer - the referee and the bots.
// The rest of the game only looks at session.m (the match state) and listens to events.
import { connect, createRing, createClock, createBuffer, packer } from '../net/net.js';
import { MatchHost, P, isPrey, speciesOf } from './match.js';
import { HostSim } from './hostsim.js';
import { PHASE, LAG, PREY_HZ, AIM_HZ, ACT } from './config.js';
import { freshState } from '../animals/controller.js';

export const POSE = packer({ x: 0.01, y: 0.01, z: 0.01, yaw: 'angle', pitch: 0.02, roll: 0.02, v: 0.02, ph: 0.005, act: 'int', at: 0.02, cr: 0.05, hy: 0.03, hp: 0.03, vis: 0.02, talk: 0.05, sink: 0.02, hang: 'int' });
/** The network carries plain JSON: one undefined and none of my events would arrive for a while. */
const said = data => data.map(v => v === undefined || Number.isNaN(v) ? null : v);
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;

/** What I hear about one animal that somebody else moves: rows with a time, drawn a moment later and smoothly. */
class Track { constructor() { this.buf = createBuffer({ size: POSE.size, angles: POSE.angles, steps: POSE.steps, rows: 120, snap: 9 }); this.row = new Float64Array(POSE.size); this.out = new Float64Array(POSE.size); this.pt = 0; this.state = freshState(); } }

export class Session {
  /** @param o { net, map, name, look, on: { event(from,type,data), phase(m, before), host(), status(s), join(p), leave(p) } } */
  constructor({ net, map, look = 0, settings = {}, on = {} }) {
    this.net = net; this.map = map; this.on = on; this.id = net.id; this.look = look; this.settings = settings; this.clock = createClock(); this.ring = createRing(net); this.host = null; this.sim = null; this.lastM = null; this.key = ''; this.mAt = 0; this.tAt = 0; this.pAt = 0; this.aAt = 0; this.wAt = 0; this.zAt = 0; this.tracks = new Map(); this.mine = null; this.offs = [];
    net.set({ look }); const sub = (t, f) => this.offs.push(net.on(t, f));
    sub('state', (p, c) => { if (p.id === net.hostId && Number.isFinite(c.t)) this.clock.sample(c.t); }); sub('host', () => this.clock.follow()); sub('join', p => on.join?.(p)); sub('leave', (p, why) => on.leave?.(p, why)); sub('status', s => on.status?.(s));
  }
  now() { return this.clock.now(); }
  get isHost() { return this.net.hostId === this.id; }
  get hostPeer() { return this.net.peers.get(this.net.hostId); }
  get m() { return this.host ? this.host.m : this.hostPeer?.state.m?.P ? this.hostPeer.state.m : this.lastM; }
  /** My row in the match, or undefined. */
  get me() { return this.m?.P.find(r => r[P.ID] === this.id); }
  name(id) { const r = this.m?.P.find(r => r[P.ID] === id); return r ? r[P.NAME] : this.net.peers.get(id)?.state.name || 'Somebody'; }
  isBot(id) { return !!this.m?.P.find(r => r[P.ID] === id)?.[P.BOT]; }
  /** Whose computer moves this animal? A bot's: the host's. */
  owner(id) { return this.isBot(id) ? this.net.hostId : id; }
  /** What the owner says about it: { p: packed pose, pt: time, h: [lives, of], c: copies } */
  said(id) { if (!this.isBot(id)) return this.net.peers.get(id)?.state; const z = this.hostPeer?.state.z?.[id]; return z && { p: z[0], pt: z[1], h: z[2], c: z[3] }; }

  /** Tell everybody (me included) that I did something. from: only the host may speak for its bots. */
  send(type, ...data) { this.ring.push(type, 0, ...said(data)); }
  sendAs(from, type, ...data) { this.ring.push(type, from === this.id ? 0 : from, ...said(data)); }

  /** Every frame. */
  tick(dt) {
    const net = this.net, now = this.now();
    if (this.isHost && !this.host) { const old = this.lastM, resume = {}; for (const id of old?.Y || []) if (this.isBot(id)) { const st = this.preyState(id, 0); if (st) resume[id] = { x: st.x, z: st.z, yaw: st.yaw, h: this.heard?.[id] }; } /* a bot animal goes on where the old host left it */ this.host = new MatchHost({ now: () => this.now(), map: this.map, id: this.id, m: old ? JSON.parse(JSON.stringify(old)) : null, settings: this.settings }); this.sim = new HostSim({ map: this.map, host: this.host, resume, emit: (from, type, ...d) => this.sendAs(from, type, ...d) }); const buf = new Map(); this.sim.aims = id => this.aims(buf).get(id); this.on.host?.(); }
    else if (!this.isHost && this.host) { this.lastM = this.host.m; /* should the job come back to me, the match goes on from here */ this.host = null; this.sim = null; net.set({ m: null, b: null, w: null, t: null }); }
    if (!this.host && this.hostPeer?.state.m?.P) this.lastM = this.hostPeer.state.m;
    for (const p of net.peers.values()) for (const e of this.ring.drain(p)) { const from = typeof e[2] === 'string' ? e[2] : 0; if (from && p.id !== net.hostId && p.id !== this.id) continue; this.handle(from || p.id, e[1], e.slice(3)); }
    if (this.host) this.runHost(dt, now);
    const m = this.m; if (m) { const key = m.id + ':' + m.r + ':' + m.ph; if (key !== this.key) { const before = this.key; this.key = key; if (m.ph === PHASE.PICK || m.ph === PHASE.LOBBY) this.tracks.clear(); this.on.phase?.(m, before); } }
    for (const id of m?.Y || []) { if (this.owner(id) === this.id) continue; const o = this.said(id); if (!o?.p) continue; let k = this.tracks.get(id); if (!k) this.tracks.set(id, k = new Track()); if (o.h) (this.heard ||= {})[id] = o.h; if (o.pt !== k.pt && POSE.floats(o.p, k.row)) { k.pt = o.pt; k.buf.push(o.pt, k.row); } }
  }
  handle(from, type, data) {
    if (this.host) this.host.event(from, type, data); const m = this.m;
    if (this.sim && m) { if (type === 'hit') this.sim.claim(from, data[0], data[2], data[6], data[7], data[8], data[9] ?? m.y); if (type === 'gear') this.sim.gear(from, ...data); if (type === 'land') this.sim.noise(data[0], data[1]); if (type === 'talk' && !this.isBot(from)) { const st = this.preyState(from, 0); if (st) this.sim.heard(st.x, st.z, data[0]); } if (type === 'abil' && !this.isBot(from)) this.sim.ability(data[0], data[1], data[2], { r: data[3], seconds: data[4], target: data[5], from }); }
    this.on.event?.(from, type, data);
  }
  runHost(dt, now) {
    const net = this.net, h = this.host; h.sync([...net.peers.values()].map(p => ({ id: p.id, name: p.state.name || 'Hunter', look: p.state.look | 0, wear: p.state.wear, online: p.me || (p.online !== false) }))); h.tick();
    const remote = []; for (const id of h.m.Y) { if (this.isBot(id)) continue; const st = this.preyState(id, 0), sp = speciesOf(h.m, id); if (!st || !sp) continue; if (h.m.ph === PHASE.HUNT && st.act === ACT.DEAD) h.deadAt[id] ||= now; /* the news of its death got lost with the old host */ remote.push({ id, sp, state: st, vx: Math.sin(st.yaw) * st.v, vz: Math.cos(st.yaw) * st.v, clones: this.copies(id).map(c => ({ ...freshState(), x: c[0], z: c[1], y: this.map.heightAt(c[0], c[1]), yaw: c[2], v: c[3] })) }); } this.sim.update(dt, remote);
    if (h.dirty && now - this.mAt > 60) { h.dirty = false; this.mAt = now; net.set({ m: h.m, t: Math.round(now) }); } else if (now - this.tAt > 300) { this.tAt = now; net.set({ t: Math.round(now) }); }
    const ph = h.m.ph; if (now - this.wAt > 125) { this.wAt = now; if (ph === PHASE.HIDE || ph === PHASE.HUNT || ph === PHASE.SHOWDOWN) net.set(this.sim.publish()); else if (net.peers.get(this.id).state.b) net.set({ b: null }); }
    if (this.sim.preys.size) { if (now - this.zAt >= 1000 / PREY_HZ) { this.zAt = now; const z = {}; for (const [id, q] of this.sim.preys) z[id] = this.pack(q.c, now); net.set({ z }); } } else if (net.peers.get(this.id).state.z) net.set({ z: null });
  }
  pack(ctl, now) { const c = ctl.clones; return [POSE.pack(ctl.state), Math.round(now), [ctl.hp, ctl.hpMax], c.length ? c.map(k => [r2(k.state.x), r2(k.state.z), r2(k.state.yaw), r2(k.state.v)]) : null]; }
  /** I am an animal: tell the others where I am. */
  publishPrey(ctl, now = this.now()) { if (now - this.pAt < 1000 / PREY_HZ) return; this.pAt = now; const [p, pt, h, c] = this.pack(ctl, now); this.net.set({ p, pt, h, c }); }
  publishAim(yaw, pitch, scoped, now = this.now()) { if (now - this.aAt < 1000 / AIM_HZ) return; this.aAt = now; this.net.set({ q: [r3(yaw), r3(pitch), scoped ? 1 : 0] }); }
  clearRole() { this.net.set({ p: null, pt: null, c: null, h: null, q: null, d: null, df: null }); }
  /** An animal as it should be drawn now: my own as my controller has it, else the smoothed picture of what its owner says, a moment in the past. */
  preyState(id = this.m?.y, lag = LAG * 1000) { if (this.mine && id === this.id) return this.mine.state; const q = this.sim?.preys.get(id); if (q) return q.c.state; const k = this.tracks.get(id); if (!k || !k.buf.at(this.now() - lag, k.out)) return null; return POSE.object(k.out, k.state) || k.state; }
  /** Rows [x,z,yaw,v] of its copies, or []. */
  copies(id) { const c = this.mine && id === this.id ? this.mine : this.sim?.preys.get(id)?.c; if (c) return c.clones.map(k => [k.state.x, k.state.z, k.state.yaw, k.state.v]); return this.said(id)?.c || []; }
  /** Is that one of the hunted, and am I one of them? */
  hunts(id = this.id) { return isPrey(this.m, id); }
  /** Where every sniper points: Map id -> [yaw,pitch,scoped] */
  aims(out = new Map()) { out.clear(); const m = this.m; if (!m) return out; const b = this.hostPeer?.state.b || {}; for (const r of m.P) { const a = r[P.BOT] ? b[r[P.ID]] : this.net.peers.get(r[P.ID])?.state.q; if (a && r[P.NEST] >= 0) out.set(r[P.ID], a); } return out; }
  leave() { for (const f of this.offs) f(); this.ring.dispose(); this.net.leave(); }
}
export { connect };
