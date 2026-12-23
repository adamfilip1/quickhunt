// One evening with friends: connection, shared clock, events, and - on the host's computer - the referee and the bots.
// The rest of the game only looks at session.m (the match state) and listens to events.
import { connect, createRing, createClock, createBuffer, packer } from '../net/net.js';
import { MatchHost, P } from './match.js';
import { HostSim } from './hostsim.js';
import { PHASE, LAG, PREY_HZ, AIM_HZ, ACT } from './config.js';
import { SPECIES } from '../animals/species.js';
import { freshState } from '../animals/controller.js';

export const POSE = packer({ x: 0.01, y: 0.01, z: 0.01, yaw: 'angle', pitch: 0.02, roll: 0.02, v: 0.02, ph: 0.005, act: 'int', at: 0.02, cr: 0.05, hy: 0.03, hp: 0.03, vis: 0.02, talk: 0.05, sink: 0.02, hang: 'int' });
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;

export class Session {
  /** @param o { net, map, name, look, on: { event(from,type,data), phase(m, before), host(), status(s), join(p), leave(p) } } */
  constructor({ net, map, look = 0, settings = {}, on = {} }) {
    this.net = net; this.map = map; this.on = on; this.id = net.id; this.look = look; this.settings = settings; this.clock = createClock(); this.ring = createRing(net); this.host = null; this.sim = null; this.lastM = null; this.key = ''; this.mAt = 0; this.tAt = 0; this.pAt = 0; this.aAt = 0; this.wAt = 0; this.buf = createBuffer({ size: POSE.size, angles: POSE.angles, steps: POSE.steps, rows: 120, snap: 9 }); this.row = new Float64Array(POSE.size); this.out = new Float64Array(POSE.size); this.pt = 0; this.prey = freshState(); this.mine = null; this.offs = [];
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
  /** Whose computer moves the animal? */
  get preyOwner() { const y = this.m?.y; return y == null ? null : this.isBot(y) ? this.net.hostId : y; }
  get iOwnPrey() { return this.preyOwner === this.id; }

  /** Tell everybody (me included) that I did something. from: only the host may speak for its bots. */
  send(type, ...data) { this.ring.push(type, 0, ...data); }
  sendAs(from, type, ...data) { this.ring.push(type, from === this.id ? 0 : from, ...data); }

  /** Every frame. */
  tick(dt) {
    const net = this.net, now = this.now();
    if (this.isHost && !this.host) { const old = this.lastM, st = old && this.preyState(0), h = [...net.peers.values()].map(p => p.state.h).find(Boolean), resume = st ? { x: st.x, z: st.z, yaw: st.yaw, h } : null; /* a bot animal goes on where the old host left it */ this.host = new MatchHost({ now: () => this.now(), map: this.map, id: this.id, m: old ? JSON.parse(JSON.stringify(old)) : null, settings: this.settings }); this.sim = new HostSim({ map: this.map, host: this.host, resume, emit: (from, type, ...d) => this.sendAs(from, type, ...d) }); const buf = new Map(); this.sim.aims = id => this.aims(buf).get(id); this.on.host?.(); }
    else if (!this.isHost && this.host) { this.lastM = this.host.m; /* should the job come back to me, the match goes on from here */ this.host = null; this.sim = null; net.set({ m: null, b: null, w: null, t: null }); }
    if (!this.host && this.hostPeer?.state.m?.P) this.lastM = this.hostPeer.state.m;
    for (const p of net.peers.values()) for (const e of this.ring.drain(p)) { const from = typeof e[2] === 'string' ? e[2] : 0; if (from && p.id !== net.hostId && p.id !== this.id) continue; this.handle(from || p.id, e[1], e.slice(3)); }
    if (this.host) this.runHost(dt, now);
    const m = this.m; if (m) { const key = m.id + ':' + m.r + ':' + m.ph; if (key !== this.key) { const before = this.key; this.key = key; if (m.ph === PHASE.PICK || m.ph === PHASE.LOBBY) { this.buf.clear(); this.pt = 0; } this.on.phase?.(m, before); } }
    const o = this.preyOwner && !this.iOwnPrey ? net.peers.get(this.preyOwner)?.state : null; if (o && o.pt !== this.pt && o.p && POSE.floats(o.p, this.row)) { this.pt = o.pt; this.buf.push(o.pt, this.row); }
  }
  handle(from, type, data) {
    if (this.host) this.host.event(from, type, data); const m = this.m;
    if (this.sim && m) { if (type === 'hit' && this.sim.prey) this.sim.claim(from, data[0], data[2], data[6], data[7], data[8]); if (type === 'gear') this.sim.gear(from, ...data); if (type === 'land') this.sim.noise(data[0], data[1]); if (type === 'talk' && !this.isBot(from) && this.live) this.sim.heard(this.live.x, this.live.z, data[0]); if (type === 'abil' && !this.isBot(from)) this.sim.ability(data[0], data[1], data[2], { r: data[3], seconds: data[4], target: data[5] }); }
    this.on.event?.(from, type, data);
  }
  runHost(dt, now) {
    const net = this.net, h = this.host; h.sync([...net.peers.values()].map(p => ({ id: p.id, name: p.state.name || 'Hunter', look: p.state.look | 0, online: p.me || (p.online !== false) }))); h.tick();
    const st = this.preyState(0); this.live = st; if (h.m.ph === PHASE.HUNT && st?.act === ACT.DEAD && !h.deadAt) h.deadAt = now; /* the news of its death got lost with the old host */ const sp = h.m.sp >= 0 ? SPECIES[h.m.sp] : null; const remote = st && sp && !this.sim.prey ? { sp, state: st, vx: Math.sin(st.yaw) * st.v, vz: Math.cos(st.yaw) * st.v, clones: (net.peers.get(this.preyOwner)?.state.c || []).map(c => ({ ...freshState(), x: c[0], z: c[1], y: this.map.heightAt(c[0], c[1]), yaw: c[2], v: c[3] })) } : null; this.sim.update(dt, remote);
    if (h.dirty && now - this.mAt > 60) { h.dirty = false; this.mAt = now; net.set({ m: h.m, t: Math.round(now) }); } else if (now - this.tAt > 300) { this.tAt = now; net.set({ t: Math.round(now) }); }
    const ph = h.m.ph; if (now - this.wAt > 125) { this.wAt = now; if (ph === PHASE.HIDE || ph === PHASE.HUNT || ph === PHASE.SHOWDOWN) net.set(this.sim.publish()); else if (net.peers.get(this.id).state.b) net.set({ b: null }); }
    if (this.sim.prey) this.publishPrey(this.sim.prey.c, now);
  }
  /** The owner of the animal tells the others where it is. */
  publishPrey(ctl, now = this.now()) { if (now - this.pAt < 1000 / PREY_HZ) return; this.pAt = now; const c = ctl.clones; this.net.set({ p: POSE.pack(ctl.state), pt: Math.round(now), h: [ctl.hp, ctl.hpMax], c: c.length ? c.map(k => [r2(k.state.x), r2(k.state.z), r2(k.state.yaw), r2(k.state.v)]) : null }); }
  publishAim(yaw, pitch, scoped, now = this.now()) { if (now - this.aAt < 1000 / AIM_HZ) return; this.aAt = now; this.net.set({ q: [r3(yaw), r3(pitch), scoped ? 1 : 0] }); }
  clearRole() { this.net.set({ p: null, pt: null, c: null, h: null, q: null, d: null, df: null }); }
  /** The animal as it should be drawn now. mine: my own controller; else the smoothed picture of the others, a moment in the past. */
  preyState(lag = LAG * 1000) { if (this.mine) return this.mine.state; if (this.sim?.prey) return this.sim.prey.c.state; if (!this.buf.at(this.now() - lag, this.out)) return null; return POSE.object(this.out, this.prey) || this.prey; }
  /** Rows [x,z,yaw,v] of the herd, or []. */
  get clones() { const o = this.preyOwner; if (!o) return []; if (this.mine) return this.mine.clones.map(k => [k.state.x, k.state.z, k.state.yaw, k.state.v]); return this.net.peers.get(o)?.state.c || []; }
  /** Where every sniper points: Map id -> [yaw,pitch,scoped] */
  aims(out = new Map()) { out.clear(); const m = this.m; if (!m) return out; const b = this.hostPeer?.state.b || {}; for (const r of m.P) { const a = r[P.BOT] ? b[r[P.ID]] : this.net.peers.get(r[P.ID])?.state.q; if (a && r[P.NEST] >= 0) out.set(r[P.ID], a); } return out; }
  leave() { for (const f of this.offs) f(); this.ring.dispose(); this.net.leave(); }
}
export { connect };
