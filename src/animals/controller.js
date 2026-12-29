// How an animal moves and what its ability does. Used by the hunted player, the prey bot, herd clones and the animals behind the menu.
// Pure logic (no three.js, no DOM), Node-safe. Owns `state` (SPEC 4.5); everyone else only draws it.
import { ACT, AGILE } from '../core/config.js';
import { hpFor, PART } from './species.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const wrap = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const ease = (cur, to, rate, dt) => cur + (to - cur) * (1 - Math.exp(-rate * dt));

export const freshState = () => ({ t: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, v: 0, ph: 0, act: ACT.MOVE, at: 0, cr: 0, hy: 0, hp: 0, vis: 1, talk: 0, sink: 0, hang: -1 });

/** Where hands find a branch: right under the crown, where at least one nest can see in (inside it 58 % of the places were blind). */
const HANG = t => t.y + t.crownY - 0.1;
/** What an animal simply steps over, in metres. */
const STEP = { tiny: 0.3, small: 0.34, medium: 0.45, large: 0.62, huge: 1.25 };

/** Abilities that need no key. */
export const PASSIVE = new Set(['stubborn', 'jackpot']);

export class AnimalController {
  /** @param species entry of species.js  @param map from map.js  @param opts {snipers, rnd} */
  constructor(species, map, { snipers = 3, rnd = Math.random } = {}) {
    this.sp = species; this.map = map; this.rnd = rnd; this.state = freshState(); this.vx = 0; this.vz = 0; this.vy = 0; this.speed = 0;
    this.hpMax = hpFor(species, snipers); this.hp = this.hpMax; this.shield = this.shieldMax = species.shield ? hpFor({ hp: species.shield }, snipers) : 0; this.stamina = 1; this.cd = 0; this.dodgeCd = 0; this.sat = 0; this.at0 = null; this.clock = 0; this.armor = 0; this.dead = false; this.lastStand = 0; this.usedLastStand = false;
    this.verb = null; this.vt = 0; this.jump = null; this.tree = null; this.phi = 0; this.air = 1; this.clones = []; this.events = []; this.radius = Math.min(1.35, Math.max(0.2, species.w * 0.46)); this.step = STEP[species.size] || 0.4; this.side = 0; this.sideT = 0; this.jam = 0; this.noHop = 0; this.fury = 0; this.pulse = 0; this.slowT = 0; this.limpT = 0; this.stunT = 0; this.wobble = 0; this.moon = this.ice = false /* curses.js: what the snipers did to the hollow */; this.ivx = this.ivz = 0; this.slipT = 0; this.slip = null; this.base = species.id === 'shark' ? 0.72 : 0; this.state.sink = this.base;
    const thin = this.radius * 0.75, rear = species.id === 'snake' ? 0.5 : 0.85; this.thin = thin; this.spine = []; for (let q = species.len * 0.5 - thin; q > this.radius * 0.35; q -= thin * 2) this.spine.push(q, -q * rear); // where along the body it is checked against stones: nose, tail and what lies between
    this.strideAt = v => species.len * (v < 2.6 ? 0.85 : 1.7);
  }
  spawn(x, z, yaw = 0) { const s = this.state; s.yaw = yaw; const c = this.place(x, z, -1e9, 0.35); s.x = c.x; s.z = c.z; s.y = this.floor(c.x, c.z); return this; }
  /** Where the body fits next to (x, z). The middle keeps clear of everything; the whole length, from nose to tail, keeps out of stones: a head inside a stone would be a shield nobody can shoot through. give = how far the stones may shift it at once, so that a long body is eased out and does not jump. */
  place(x, z, feetY = this.state.y, step = this.step, stoneY = feetY, give = 1e9) {
    const { map, radius } = this, c = map.collide(x, z, radius, feetY, step, stoneY), fx = Math.sin(this.state.yaw), fz = Math.cos(this.state.yaw), x0 = c.x, z0 = c.z;
    for (let i = 0; i < 3; i++) { let moved = false; for (const q of this.spine) { const o = map.offStone(c.x + fx * q, c.z + fz * q, this.thin, stoneY); if (o) { c.x += o[0]; c.z += o[1]; moved = c.hit = true; } } if (!moved) break; }
    const dx = c.x - x0, dz = c.z - z0, l = Math.sqrt(dx * dx + dz * dz); if (l > 0) { const k = Math.min(1, give / l), m = map.collide(x0 + dx * k, z0 + dz * k, radius, feetY, step, stoneY); c.x = m.x; c.z = m.z; } return c;
  }
  floor(x, z) { return this.map.heightAt(x, z); }
  /** Water depth under the animal, 0 when dry. */
  depth(x, z) { const p = this.map.pond; if (!p) return 0; const h = this.map.heightAt(x, z); return this.map.inPond(x, z) ? Math.max(0, p.level - h) : 0; }
  get busy() { return this.verb !== null; }
  /** 0 fresh .. 1 worn out. clock = seconds of the hunt, told by whoever owns the animal. */
  get worn() { const T = AGILE.tired; return clamp((this.clock - T.from) / (T.to - T.from), 0, 1); }
  get invulnerable() { const a = this.state.act; return a === ACT.SHELL || a === ACT.BURROW || this.dead; }
  get abilityReady() { return !this.dead && this.cd <= 0 && !this.busy && !PASSIVE.has(this.sp.ability.verb); }
  emit(type, data = {}) { this.events.push({ type, x: this.state.x, y: this.state.y, z: this.state.z, ...data }); }
  setAct(a) { const s = this.state; if (s.act !== a) { s.act = a; s.at = 0; } }

  /** A bullet reached the body. part: hit zone, pellet: only one of a handful, which kills nobody at once. Returns what became of it, took = lives it cost. */
  hit(part = 'body', dmgScale = 1, pellet = false) {
    if (this.sp.skin && part === 'body') part = this.sp.skin; /* something blew up next to it */ const Z = PART[part] || PART.body;
    if (this.dead) return { ok: false, why: 'dead', hp: 0 }; if (this.lastStand > 0) return { ok: false, why: 'stubborn', hp: 0 }; if (this.invulnerable) return { ok: false, why: 'inside', hp: this.hp };
    if (this.state.act === ACT.BALL && this.rnd() < (this.sp.ability.deflect || 0)) return { ok: false, why: 'deflect', hp: this.hp };
    if (part === 'shell' && this.shield > 0 && !--this.shield) return { ok: false, why: 'crack', hp: this.hp }; if (Z.bounce && (part !== 'shell' || this.shield > 0)) return { ok: false, why: part, hp: this.hp }; const hurt = part === 'shell' ? PART.body : Z; /* the shell is in pieces */
    if (this.verb === 'rage') { this.fury = Math.min(5, this.fury + 1); return { ok: false, why: 'rage', hp: this.hp }; }
    if (this.armor > 0) { this.armor--; return { ok: false, why: 'armor', hp: this.hp }; }
    const had = this.hp, dmg = Z.kill && !pellet ? had : Math.min(had, Math.floor(hurt.dmg * dmgScale + 1e-6)); if (Z.limp) this.limpT = Math.max(this.limpT, Z.limp); this.hp = had - dmg; if (this.verb === 'playdead' || this.verb === 'zen' || this.verb === 'camo') this.end(); if (this.state.act === ACT.SWING || this.state.act === ACT.CLIMB) this.letGo();
    if (this.hp <= 0) { if (this.sp.ability.verb === 'stubborn' && !this.usedLastStand) { this.usedLastStand = true; this.lastStand = this.sp.ability.dur; this.emit('laststand'); return { ok: true, took: dmg, hp: 0, dead: false, stubborn: true }; } this.die(); }
    return { ok: true, took: dmg, hp: this.hp, dead: this.dead };
  }
  die() { if (this.dead) return; this.dead = true; this.verb = null; this.clones.length = 0; const s = this.state; this.jump = null; this.tree = null; s.hang = -1; s.vis = 1; this.speed = 0; this.setAct(ACT.DEAD); this.emit('dead'); }
  end() { const v = this.verb; if (!v) return; this.verb = null; this.cd = this.sp.ability.cd; if (v === 'burrow') { const c = this.map.collide(this.state.x, this.state.z, this.radius); this.state.x = c.x; this.state.z = c.z; this.emit('emerge'); } if (v === 'herd') this.clones.length = 0; if (v === 'armor') this.armor = 0; if (v === 'dash') this.armor = 0; if (this.state.act !== ACT.DEAD) this.setAct(ACT.MOVE); }
  letGo() { const s = this.state; if (this.tree) { const t = this.tree; this.tree = null; s.hang = -1; const d = Math.sqrt((s.x - t.x) ** 2 + (s.z - t.z) ** 2) || 1; if (d < t.r + this.radius) { s.x = t.x + (s.x - t.x) / d * (t.r + this.radius + 0.05); s.z = t.z + (s.z - t.z) / d * (t.r + this.radius + 0.05); } if (this.state.act === ACT.SWING) s.y -= this.sp.h * 0.8; } this.verb = null; this.cd = Math.max(this.cd, this.sp.ability.cd); this.vy = 0; this.jump = { free: true }; this.setAct(ACT.AIR); }
  leap(dx, dz, dist, up, dur) { const s = this.state; if (this.moon) { up = up * 1.9 + 1.5; dur = dur * 1.9 + 0.35; } let ex = s.x + dx * dist, ez = s.z + dz * dist; const l = Math.sqrt(ex * ex + ez * ez); if (l > this.map.playR - 1) { ex *= (this.map.playR - 1) / l; ez *= (this.map.playR - 1) / l; } if (dist > 1) { const q = this.map.collide(ex, ez, this.radius, this.floor(ex, ez), this.step); ex = q.x; ez = q.z; } // it comes down beside a stone, not in it
    this.jump = { x0: s.x, z0: s.z, y0: s.y, x1: ex, z1: ez, y1: this.floor(ex, ez), up, dur, t: 0 }; this.setAct(ACT.AIR); this.emit('jump'); }

  /** Would I bump into something there? Low things do not count: they are stepped over or jumped. */
  blocked(x, z, r = this.radius) { const s = this.state; if (!this.map.collide(x, z, r, s.y, this.step).hit) return false; return !(this.hops && !this.map.collide(x, z, r, s.y + this.sp.jump * 0.9, 0.05, s.y).hit); }
  /** The wanted direction, or the nearest one that is free: trees flow past instead of stopping you. Returns an angle. */
  steer(a0, v, dt) {
    const s = this.state, reach = this.radius * 0.6 + clamp(v * 0.36, 0.5, 3.6), nose = this.spine[0] || 0, clear = a => { const dx = Math.sin(a), dz = Math.cos(a); for (let k = 1; k <= 4; k++) { const d = reach * k / 4; if (this.blocked(s.x + dx * d, s.z + dz * d, this.radius + (k > 1 ? 0.05 : 0)) || (nose && this.map.offStone(s.x + dx * (d + nose), s.z + dz * (d + nose), this.thin + 0.05, s.y))) return k - 1; } return 4; };
    this.sideT = Math.max(0, this.sideT - dt); const straight = clear(a0); if (straight === 4) { if (!this.sideT) this.side = 0; return a0; }
    if (!this.side) { const d = wrap(s.yaw - a0); this.side = Math.abs(d) > 0.12 && Math.abs(d) < 2 ? Math.sign(d) : 1; let l = 0, r = 0; for (let k = 1; k <= 3; k++) { l += clear(a0 + k * 0.3); r += clear(a0 - k * 0.3); } if (Math.abs(l - r) > 1) this.side = l > r ? 1 : -1; }
    let best = a0, bs = straight - 0.5; for (let k = 1; k <= 9; k++) for (const q of [this.side, -this.side]) { const a = a0 + q * k * 0.21, c = clear(a), sc = c - k * 0.16 - (q === this.side ? 0 : 0.9); if (c === 4) { if (sc > bs || bs < 3) { best = a; bs = 9; if (q !== this.side && k > 2) this.side = q; } this.sideT = 0.45; return best; } if (sc > bs) { bs = sc; best = a; } }
    this.sideT = 0.45; return best;
  }

  /** A hop in any direction, the body keeps facing where it was. The one move every animal has. */
  dodge(dir) {
    const K = AGILE.dodge, s = this.state; if (this.dodgeCd > 0 || this.jump || this.tree || this.stamina < K.cost) return false; this.dodgeCd = (K.cd[this.sp.size] || 1) * (1 + (AGILE.tired.dodge - 1) * this.worn); this.stamina -= K.cost;
    const along = dir.x * Math.sin(s.yaw) + dir.z * Math.cos(s.yaw), far = (K.dist[this.sp.size] || 3) + Math.max(0, along) * this.speed * K.dur * 0.9; this.leap(dir.x, dir.z, far, 0.32 + Math.min(0.35, this.sp.h * 0.16), K.dur); this.jump.dodge = true; this.emit('dodge'); return true;
  }

  /** Hic. A small jump the way it is going, or on the spot. */
  hiccup() { const s = this.state; if (this.dead || this.jump || this.tree || this.slip || this.stunT > 0 || [ACT.FLY, ACT.BURROW, ACT.SWIM, ACT.SHELL, ACT.BALL].includes(s.act) || (this.verb && !['rage', 'storm', 'herd', 'armor', 'camo', 'dash'].includes(this.verb))) return false; this.leap(Math.sin(s.yaw), Math.cos(s.yaw), 0.3 + this.speed * 0.42, 0.55 + Math.min(0.5, this.sp.h * 0.25), 0.42); this.jump.keep = this.speed; return true; }
  /** A banana. It goes on the way it was going, whatever the legs say. */
  slide(sec) { const s = this.state; if (this.dead || this.jump || this.tree || s.act === ACT.FLY || s.act === ACT.BURROW || this.verb === 'shell') return false; if (this.verb && this.verb !== 'rage' && this.verb !== 'storm' && this.verb !== 'herd') this.end(); const v = Math.max(this.speed * 1.15, this.sp.speed[1] * 1.3, 6); this.slip = { x: Math.sin(s.yaw) * v, z: Math.cos(s.yaw) * v, w: (this.rnd() < 0.5 ? -1 : 1) * (7 + this.rnd() * 4) }; this.slipT = sec; this.setAct(ACT.SLIDE); return true; }
  slipping(dt) {
    const s = this.state, S = this.slip, map = this.map, k = Math.exp(-0.45 * dt); this.slipT -= dt; S.x *= k; S.z *= k; const nx = s.x + S.x * dt, nz = s.z + S.z * dt, c = this.place(nx, nz, s.y, this.step, s.y, 9 * dt); if (c.hit) { const px = c.x - nx, pz = c.z - nz, l = Math.hypot(px, pz) || 1, d = (S.x * px + S.z * pz) / l; if (d < 0) { S.x -= 1.7 * d * px / l; S.z -= 1.7 * d * pz / l; if (d < -2) this.emit('bump', { hard: Math.min(1, -d / 8) }); } }
    s.x = c.x; s.z = c.z; s.y = ease(s.y, Math.max(this.floor(s.x, s.z), map.pond && map.inPond(s.x, s.z) ? map.pond.level - this.sp.h * 0.5 : -1e9), 22, dt); s.yaw = wrap(s.yaw + S.w * dt); s.pitch = ease(s.pitch, 0, 6, dt); s.roll = ease(s.roll, 0, 6, dt); s.v = Math.hypot(S.x, S.z); this.speed = 0; s.ph += dt * 2; s.cr = ease(s.cr, 0, 8, dt); if (this.slipT <= 0) { this.slip = null; this.speed = Math.min(3, s.v); this.ivx = S.x * 0.4; this.ivz = S.z * 0.4; this.setAct(ACT.MOVE); }
  }

  /** Start the ability. dir = wanted direction (unit) or null. */
  use(dir) {
    const A = this.sp.ability, s = this.state; if (s.act === ACT.SWING || s.act === ACT.CLIMB) { this.letGo(); return true; } if (this.verb === 'shell' && this.vt > 0.5) { this.end(); return true; } if (!this.abilityReady || this.jump) return false;
    const f = dir || { x: Math.sin(s.yaw), z: Math.cos(s.yaw) }; const go = (verb, act) => { this.verb = verb; this.vt = 0; if (act !== undefined) this.setAct(act); this.emit('ability', { verb }); };
    switch (A.verb) {
      case 'burrow': if (this.depth(s.x, s.z) > 0) return false; go('burrow', ACT.BURROW); break;
      case 'leap': go('leap'); s.yaw = Math.atan2(f.x, f.z); this.leap(f.x, f.z, A.dist, A.up, A.dur); break;
      case 'breach': go('breach'); s.yaw = Math.atan2(f.x, f.z); this.leap(f.x, f.z, A.dist, A.up, A.dur); break;
      case 'dash': this.armor = A.armor || 0; go('dash'); break;
      case 'armor': this.armor = A.armor; go('armor'); break;
      case 'herd': go('herd'); this.makeClones(A.n); break;
      case 'ball': go('ball', ACT.BALL); break;
      case 'slide': go('slide', ACT.SLIDE); this.speed = Math.max(this.speed, this.sp.speed[1] * A.mul); break;
      case 'shell': { const v = Math.max(A.push, this.speed); go('shell', ACT.SHELL); s.yaw = Math.atan2(f.x, f.z); this.roll = { x: f.x * v, z: f.z * v }; this.still = 0; break; }
      case 'playdead': go('playdead', ACT.PLAYDEAD); break;
      case 'zen': go('zen', ACT.REST); break;
      case 'camo': go('camo'); break;
      case 'fly': go('fly', ACT.FLY); this.vy = 3.5; break;
      case 'roll': { go('roll', ACT.ROLL); const rx = -Math.cos(s.yaw), rz = Math.sin(s.yaw); this.rollDir = f.x * rx + f.z * rz >= 0 ? 1 : -1; break; }
      case 'roar': case 'trumpet': case 'quake': case 'mud': case 'throw': case 'dazzle': case 'spit': go(A.verb, ACT.SPECIAL); break;
      case 'rage': this.fury = 0; go('rage'); break;
      case 'storm': this.pulse = 0; go('storm'); break;
      case 'cloud': go('cloud', ACT.SPECIAL); this.emit('cloud', { color: A.color, r: A.r, seconds: A.dur }); this.vt = A.dur - 0.7; break;
      case 'climb': case 'swing': { const t = this.map.trunkNear(s.x, s.z, this.radius + 1.7); if (!t) { this.emit('notree'); return false; } this.tree = t; s.hang = t.id; this.phi = Math.atan2(s.x - t.x, s.z - t.z); this.verb = A.verb; this.vt = 0; this.setAct(ACT.CLIMB); this.emit('ability', { verb: A.verb }); break; }
      default: return false;
    } return true;
  }
  makeClones(n) { this.clones = []; for (let i = 0; i < n; i++) { const a = this.rnd() * TAU, c = new AnimalController(this.sp, this.map, { rnd: this.rnd }); c.spawn(this.state.x + Math.sin(a) * (1 + this.sp.w), this.state.z + Math.cos(a) * (1 + this.sp.w), this.state.yaw + (this.rnd() - 0.5) * 2.4); c.heading = this.state.yaw + (this.rnd() - 0.5) * 3.6; c.turnIn = 0.6 + this.rnd() * 1.6; c.isClone = true; c.stamina = 1; this.clones.push(c); } }

  /** input: {mx,mz world direction 0..1, sprint, crouch, jump, ability (pressed this frame), lookYaw, lookPitch} */
  update(dt, input, now = 0) {
    const s = this.state, sp = this.sp, map = this.map, A = sp.ability; dt = Math.min(dt, 0.05); s.t = now; s.at += dt; this.dodgeCd = Math.max(0, this.dodgeCd - dt); if (this.cd > 0 && !this.verb) this.cd = Math.max(0, this.cd - dt);
    if (this.dead) { this.fall(dt); return s; }
    if (!this.isClone) { const K = AGILE.crows, o = this.at0; if (this.clock > K.late) { if ((this.sat += dt) > K.every[0] + (K.every[1] - K.every[0]) * this.worn) { this.sat = 0; this.emit('crows'); } } else if (!o || (s.x - o.x) ** 2 + (s.z - o.z) ** 2 > K.within ** 2) { this.at0 = { x: s.x, z: s.z }; this.sat = 0; } else if ((this.sat += dt) > K.after) { this.sat = K.after - K.again; this.emit('crows'); } }
    this.slowT = Math.max(0, this.slowT - dt); if (this.stunT > 0) { this.stunT -= dt; this.speed = 0; input = { mx: 0, mz: 0, lookYaw: input.lookYaw, lookPitch: input.lookPitch }; }
    if (this.lastStand > 0) { this.lastStand -= dt; if (this.lastStand <= 0) { this.die(); return s; } }
    let mx = input.mx || 0, mz = input.mz || 0; let m = Math.sqrt(mx * mx + mz * mz); if (m > 1) { mx /= m; mz /= m; m = 1; } const dir = m > 0.1 ? { x: mx / m, z: mz / m } : null;
    if (this.slip) { this.slipping(dt); this.after(dt, input); return s; }
    if (input.ability) this.use(dir);
    if (this.verb) { this.vt += dt; }
    // look where the player looks, within what a neck can do
    if (input.lookYaw !== undefined) { const d = clamp(wrap(input.lookYaw - s.yaw), -1.25, 1.25); s.hy = ease(s.hy, d, 7, dt); s.hp = ease(s.hp, clamp(input.lookPitch || 0, -0.5, 0.6), 7, dt); }

    // --- trees -----------------------------------------------------------------------------------------------------
    if (s.act === ACT.CLIMB || s.act === ACT.SWING) { this.inTree(dt, dir, input); return s; }
    // --- in the air ------------------------------------------------------------------------------------------------
    if (this.jump) { this.inAir(dt); this.after(dt, input); return s; }
    if (s.act === ACT.FLY) { this.flying(dt, dir, A); this.after(dt, input); return s; }

    if (this.verb === 'shell') { this.tumble(dt, dir); this.after(dt, input); return s; }

    // --- on the ground (or in it) ------------------------------------------------------------------------------------
    const wet = this.depth(s.x, s.z), deep = wet > Math.min(0.75, sp.h * 0.45); const W = AGILE.tired, worn = this.worn, breath = 1 - (1 - W.breath) * worn; let top = sp.speed[1], turn = sp.turn * AGILE.turn, accel = (sp.size === 'huge' ? 5 : sp.size === 'large' ? 9 : 14) * AGILE.accel; const crouch = !!input.crouch && !['ball', 'slide'].includes(this.verb);
    let sprint = !!input.sprint && dir && this.stamina > 0.02 && !crouch && !this.tired; if (crouch) top = sp.speed[0]; else if (sprint) top = sp.speed[2];
    top *= 1 - (1 - W.speed) * worn; if (this.verb === 'dash') { top = sp.speed[2] * A.mul; sprint = false; if (A.wild) { this.wobble += (this.rnd() - 0.5) * 60 * dt; this.wobble *= Math.exp(-3 * dt); } turn *= A.wild ? 1.2 : 0.55; }
    if (this.verb === 'burrow') { top = sp.speed[1] * 1.15; s.sink = ease(s.sink, sp.h + 0.25, 9, dt); sprint = false; }
    if (this.verb === 'ball') { top = sp.speed[1] * A.mul; turn *= 0.45; }
    if (this.verb === 'slide') { turn *= 0.3; }
    if (this.slowT > 0) top *= 0.5; if (this.limpT > 0) { this.limpT -= dt; top *= 0.6; } if (this.verb === 'rage') { top *= 1.18 + this.fury * 0.11; turn *= 1.2; }
    const still = ['playdead', 'zen', 'roar', 'trumpet', 'quake', 'mud', 'throw', 'dazzle', 'spit'].includes(this.verb) || (this.verb === 'cloud' && this.vt < A.dur - 0.3); if (still) top = 0;
    if (deep) top *= sp.water === 'slow' ? 0.42 : sp.water === 'swim' ? 0.8 : 1.12; else if (wet > 0.15) top *= 0.8;
    // facing and speed: animals run where they look, they do not strafe
    this.noHop = Math.max(0, this.noHop - dt); this.hops = sp.jump >= 0.5 && this.speed > 1.5 && !this.noHop && !this.verb?.match(/burrow|ball|slide|roll/); let want = 0, clearA = null; if (dir) { const a0 = Math.atan2(dir.x, dir.z) + this.wobble * (this.verb === 'dash' ? 1 : 0); clearA = this.verb === 'burrow' ? a0 : this.steer(a0, Math.max(this.speed, 1.5), dt); if (clearA !== a0) turn *= 1.9; const d = wrap(clearA - s.yaw), slow = 1 / (0.55 + Math.abs(this.speed) / 9); const step = turn * slow * dt; s.yaw = wrap(s.yaw + clamp(d, -step, step)); s.lean = ease(s.lean || 0, clamp(d, -1, 1) * Math.min(1, this.speed / 8), 6, dt); want = top * m * clamp(0.25 + 0.75 * Math.cos(clamp(d, -1.5, 1.5)), 0.2, 1); } else s.lean = ease(s.lean || 0, 0, 6, dt); if (this.verb === 'dash' && !dir) want = top; if (this.verb === 'ball' && !dir) want = Math.max(0, this.speed - 3 * dt);
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), ahead = 0.5 + sp.len * 0.25, grade = (map.heightAt(s.x + fx * ahead, s.z + fz * ahead) - map.heightAt(s.x - fx * ahead, s.z - fz * ahead)) / (2 * ahead); if (want > 0) want *= clamp(1 - grade * 0.75, 0.5, 1.2);
    if (this.verb === 'slide') this.speed = Math.max(0, this.speed - (2.6 + grade * 14) * dt); else { const rate = want > this.speed ? accel : accel * AGILE.brake; this.speed += clamp(want - this.speed, -rate * dt, rate * dt); }
    let gx = fx * this.speed, gz = fz * this.speed; if (this.ice && this.verb !== 'burrow') { const k = 1 - Math.exp(-dt * 1.3); this.ivx += (gx - this.ivx) * k; this.ivz += (gz - this.ivz) * k; gx = this.ivx; gz = this.ivz; } // on ice the legs only suggest
    let nx = s.x + gx * dt, nz = s.z + gz * dt;
    if (this.verb === 'roll') { const k = A.dist / A.dur, rx = -Math.cos(s.yaw) * this.rollDir, rz = Math.sin(s.yaw) * this.rollDir; nx += rx * k * dt; nz += rz * k * dt; s.roll = this.rollDir * TAU * Math.min(1, this.vt / A.dur); }
    // hop over low things without being asked
    const canHop = this.hops && this.speed > 1.5; const low = this.verb === 'burrow' ? 1e9 : s.y; let c = this.place(nx, nz, low, this.step, low, (this.speed * 1.2 + 3) * dt);
    if (c.hit && canHop && !this.place(nx, nz, s.y + sp.jump * 0.9, 0.05, s.y).hit) { // the way over is free: is there room to land?
      const near = Math.max(1.6 + this.radius, this.speed * 0.42); let land = 0; for (let k = 0; k < 6 && !land; k++) { const d = near + k * 0.55, ex = s.x + fx * d, ez = s.z + fz * d; if (ex * ex + ez * ez > (map.playR - 1) ** 2) break; if (!map.collide(ex, ez, this.radius, map.heightAt(ex, ez), this.step).hit) land = d; }
      if (land) { this.leap(fx, fz, land, Math.max(0.75, sp.jump * 0.75), Math.max(0.36, land / Math.max(6.5, this.speed))); this.jump.clear = sp.jump * 0.9; this.jump.keep = this.speed; this.after(dt, input); return s; } this.noHop = 0.7; }
    if (input.jump && dir && !this.verb?.match(/burrow|ball|slide|roll|shell|playdead|zen/) && !deep) { if (this.dodge(dir)) { this.after(dt, input); return s; } }
    else if (input.jump && sp.jump > 0.25 && !this.verb?.match(/burrow|ball|slide|roll|shell|playdead|zen/) && !deep) { this.leap(fx, fz, Math.max(0.2, this.speed * 0.62), sp.jump, 0.42 + sp.jump * 0.14); this.after(dt, input); return s; }
    if (c.hit) { // brushing past costs nothing, running straight into it does, and either way the body turns along the bark
      const px = c.x - nx, pz = c.z - nz, pl = Math.sqrt(px * px + pz * pz) || 1, into = -(px * fx + pz * fz) / pl; if (into > 0.05) { let tx = -pz / pl, tz = px / pl; const w = clearA === null ? { x: fx, z: fz } : { x: Math.sin(clearA), z: Math.cos(clearA) } /* the side steer() has chosen, or the two would hold each other still */; if (tx * w.x + tz * w.z < 0 || (this.side && Math.abs(tx * w.x + tz * w.z) < 0.15 && (tx * fz - tz * fx) * this.side < 0)) { tx = -tx; tz = -tz; } s.yaw = wrap(s.yaw + clamp(wrap(Math.atan2(tx, tz) - s.yaw), -7 * dt, 7 * dt)); if (into > 0.55) this.speed = Math.max(Math.min(this.speed, sp.speed[1] * 0.75), this.speed - this.speed * 5 * into * dt); } if (this.verb === 'ball') this.bounce = 1; }
    const went = Math.sqrt((c.x - s.x) ** 2 + (c.z - s.z) ** 2) / Math.max(1e-4, dt); if (this.ice && c.hit) { const q = Math.min(1, 14 / Math.max(went, 0.1)) / Math.max(1e-4, dt); this.ivx = (c.x - s.x) * q; this.ivz = (c.z - s.z) * q; } s.x = c.x; s.z = c.z;
    // wedged between two things: hop out the way you were going, or the next best
    if (dir && want > 1 && went < Math.min(1.1, want * 0.28)) { this.jam += dt; if (this.jam > 0.35) { this.jam = 0; const a0 = Math.atan2(dir.x, dir.z), far = this.radius + 1.9; for (let k = 0; k <= 7; k++) for (const q of [1, -1]) { const a = a0 + q * k * 0.36, ex = s.x + Math.sin(a) * far, ez = s.z + Math.cos(a) * far; if (ex * ex + ez * ez > (map.playR - 1) ** 2 || map.collide(ex, ez, this.radius, map.heightAt(ex, ez), this.step).hit) continue; const ox = s.x + Math.sin(a) * far * 0.5, oz = s.z + Math.cos(a) * far * 0.5; if (map.offStone(ox, oz, this.radius * 0.6, s.y) || (k < 5 && map.collide(ox, oz, this.radius * 0.6, s.y + 0.9, 0.05).hit)) continue; this.leap(Math.sin(a), Math.cos(a), far, 0.55 + Math.min(0.4, sp.h * 0.2), 0.38); this.jump.clear = 0.9; s.yaw = wrap(s.yaw + clamp(wrap(a - s.yaw), -1.2, 1.2)); this.after(dt, input); return s; } } } else this.jam = Math.max(0, this.jam - dt * 2);
    // height, tilt
    const g = this.floor(s.x, s.z), hl = Math.min(1.6, sp.len * 0.36), hw = Math.min(0.8, sp.w * 0.5), hf = map.heightAt(s.x + fx * hl, s.z + fz * hl), hb = map.heightAt(s.x - fx * hl, s.z - fz * hl), hr = map.heightAt(s.x - fz * hw, s.z + fx * hw), hlft = map.heightAt(s.x + fz * hw, s.z - fx * hw);
    const floating = deep && map.pond ? map.pond.level - Math.min(wet, sp.h * (sp.water === 'dive' ? 0.6 : sp.h < 1 ? 0.2 : 0.4)) : -1e9; const target = Math.max(g, (hf + hb) / 2 * 0.5 + g * 0.5, floating); s.y = Math.abs(target - s.y) > 1.2 ? target : ease(s.y, target, 22, dt);
    s.pitch = ease(s.pitch, deep ? 0 : Math.atan2(hf - hb, 2 * hl) * 0.85, 9, dt); if (this.verb !== 'roll') s.roll = ease(s.roll, deep ? 0 : Math.atan2(hlft - hr, 2 * hw) * 0.55 - (s.lean || 0) * 0.13 + (this.limpT > 0 ? Math.sin(s.ph * TAU) * 0.13 : 0), 8, dt);
    // acts that follow from the ground
    if (!this.verb || ['dash', 'herd', 'armor', 'camo', 'rage', 'storm'].includes(this.verb)) this.setAct(deep ? ACT.SWIM : ACT.MOVE);
    // diving: crouch in the pond
    if (sp.water === 'dive' && deep && crouch && this.air > 0 && !this.gasp) { s.sink = ease(s.sink, sp.h * 0.75 + 0.2, 5, dt); this.air = Math.max(0, this.air - dt / 5); if (!this.air) this.gasp = true; } else { if (this.verb !== 'burrow') s.sink = ease(s.sink, deep ? 0 : this.base, 6, dt); this.air = Math.min(1, this.air + dt / 6); if (this.air > 0.5) this.gasp = false; }
    // stamina
    if (sprint && this.speed > sp.speed[1] * 1.05) { this.stamina = Math.max(0, this.stamina - dt / (sp.stamina * AGILE.stamina)); if (this.stamina <= 0) this.tired = true; } else { this.stamina = Math.min(breath, this.stamina + dt / (AGILE.rest * (1 + (W.rest - 1) * worn))); if (this.stamina > 0.3 * breath) this.tired = false; }
    s.cr = ease(s.cr, crouch ? 1 : 0, 8, dt); s.v = this.speed; s.ph += s.act === ACT.BALL ? this.speed * dt / (Math.PI * Math.max(0.2, sp.h)) : this.speed * dt / Math.max(0.12, this.strideAt(this.speed)); this.after(dt, input); return s;
  }

  /** Tucked into the shell: the hill decides. Down it goes for as long as there is a slope; on the flat it always comes to rest, and then somebody has to look out sooner or later. */
  tumble(dt, dir) {
    const s = this.state, sp = this.sp, map = this.map, R = this.roll, h = 0.6, wet = this.depth(s.x, s.z); let v = Math.hypot(R.x, R.z); const gx = (map.heightAt(s.x + h, s.z) - map.heightAt(s.x - h, s.z)) / (2 * h), gz = (map.heightAt(s.x, s.z + h) - map.heightAt(s.x, s.z - h)) / (2 * h);
    R.x -= gx * 9 * dt; R.z -= gz * 9 * dt; if (dir && v > 0.6) { const nx = R.z / v, nz = -R.x / v, k = (dir.x * nx + dir.z * nz) * 3.4 * dt; R.x += nx * k; R.z += nz * k; } /* leaning steers, it does not push */ v = Math.hypot(R.x, R.z); const to = Math.min(15, Math.max(0, v - (1.05 + (wet > 0.2 ? 5 : 0)) * dt)), q = v > 1e-5 ? to / v : 0; R.x *= q; R.z *= q; v = to;
    const nx = s.x + R.x * dt, nz = s.z + R.z * dt, c = map.collide(nx, nz, this.radius, s.y, 0.15); if (c.hit) { const px = c.x - nx, pz = c.z - nz, l = Math.hypot(px, pz) || 1, d = (R.x * px + R.z * pz) / l; if (d < 0) { R.x -= 1.6 * d * px / l; R.z -= 1.6 * d * pz / l; if (d < -1.2) this.emit('bump', { hard: Math.min(1, -d / 8) }); } } s.x = c.x; s.z = c.z; const g = Math.max(this.floor(s.x, s.z), wet > 0 && map.pond ? map.pond.level - sp.h * 0.6 : -1e9), drop = s.y - g; if (drop > 0.02 && v > 3) { this.vy -= 13 * dt; s.y = Math.max(g, s.y + this.vy * dt); if (s.y === g) this.vy = 0; } else { s.y = ease(s.y, g, 25, dt); this.vy = 0; }
    this.speed = s.v = v; if (v > 0.4) s.yaw = wrap(s.yaw + clamp(wrap(Math.atan2(R.x, R.z) - s.yaw), -6 * dt, 6 * dt)); s.pitch = ease(s.pitch, 0, 6, dt); s.roll = ease(s.roll, 0, 6, dt); s.ph += v > 0.9 ? v * dt / (Math.PI * Math.hypot(sp.h, sp.len) * 0.72) : (Math.round(s.ph) - s.ph) * Math.min(1, 7 * dt); s.sink = ease(s.sink, 0, 6, dt); s.cr = ease(s.cr, 0, 8, dt);
    this.still = v < 0.5 ? this.still + dt : 0; if (this.still > sp.ability.rest) this.end();
  }
  /** A bullet knocks on the shell: that is a push. */
  nudge(dx, dz, k) { if (this.verb !== 'shell') return; const l = Math.hypot(dx, dz) || 1; this.roll.x += dx / l * k; this.roll.z += dz / l * k; this.still = 0; }
  /** Things that run in every movement mode: ability timers, camouflage, clones. */
  after(dt, input) {
    const s = this.state, A = this.sp.ability; let vis = 1; if (this.verb === 'camo') { const quiet = A.still ? this.speed < 0.15 : this.speed < this.sp.speed[0] + 0.25; vis = quiet ? A.vis : 0.75; if (this.speed > this.sp.speed[1] + 0.8) vis = 1; if (A.still && quiet && this.sp.id === 'ostrich') this.setAct(ACT.SPECIAL); } s.vis = ease(s.vis, vis, vis < s.vis ? 2.4 : 6, dt);
    if (this.verb === 'storm' && (this.pulse -= dt) <= 0 && this.vt < A.dur - 0.6) { this.pulse = 0.85; this.emit('cloud', { color: A.color, r: A.r, seconds: 2.4 }); }
    if (this.verb === 'zen' && (input.mx || input.mz) && this.vt > 0.6) this.end(); if (this.verb === 'playdead' && (input.mx || input.mz) && this.vt > 1.2) this.end();
    for (const c of this.clones) { c.turnIn -= dt; if (c.turnIn <= 0) { c.turnIn = 0.7 + this.rnd() * 1.8; c.heading += (this.rnd() - 0.5) * 2.2; } const cs = c.state, r = Math.sqrt(cs.x * cs.x + cs.z * cs.z); if (r > this.map.playR - 6) c.heading = Math.atan2(-cs.x, -cs.z) + (this.rnd() - 0.5); c.stamina = 1; c.strideAt = this.strideAt; c.update(dt, { mx: Math.sin(c.heading), mz: Math.cos(c.heading), sprint: c.turnIn > 0.5 }, s.t); }
    if (this.verb && A.dur && this.vt >= A.dur && !this.jump && !this.tree) { if (this.verb === 'zen' && this.hp < this.hpMax) { this.hp++; this.emit('heal'); } this.end(); }
  }
  inAir(dt) {
    const s = this.state, J = this.jump, sp = this.sp; if (J.free) { this.fall(dt); if (s.y <= this.floor(s.x, s.z) + 0.01) { this.jump = null; this.emit('land'); this.setAct(ACT.MOVE); } return; }
    J.t += dt; const u = Math.min(1, J.t / J.dur), px = s.x, pz = s.z; let nx = lerp(J.x0, J.x1, u), nz = lerp(J.z0, J.z1, u); let y = lerp(J.y0, J.y1, u) + J.up * 4 * u * (1 - u); if (!J.tree) { const roof = this.map.stoneTop(nx, nz, this.radius); if (y < roof + 0.02 && (J.over || y > roof - 0.6)) { y = roof + 0.02; J.over = true; } else if (J.over) y = Math.max(y, s.y - 12 * dt); } /* over the top of a stone, and down behind it */ if (J.tree) { s.x = nx; s.z = nz; s.y = y; } else { const c = this.place(nx, nz, J.clear ? Math.max(y, J.y0 + J.clear) : y, 0.15, y, 0.5); if (c.hit && !J.blocked) { J.blocked = true; const back = u; J.x1 = c.x + (c.x - nx); J.z1 = c.z + (c.z - nz); J.x0 = c.x - (J.x1 - c.x) * back / Math.max(0.05, 1 - back); J.z0 = c.z - (J.z1 - c.z) * back / Math.max(0.05, 1 - back); J.y1 = this.floor(J.x1, J.z1); nx = c.x; nz = c.z; } s.x = c.x; s.z = c.z; s.y = Math.max(y, this.floor(s.x, s.z)); }
    const v = Math.sqrt((s.x - px) ** 2 + (s.z - pz) ** 2) / Math.max(dt, 1e-4); s.v = v; s.pitch = ease(s.pitch, clamp(J.up * (1 - 2 * u) / Math.max(1.2, v * J.dur * 0.5), -0.7, 0.7), 14, dt); if (this.base) s.sink = this.base * (1 - Math.min(1, 6 * u * (1 - u) * 1.2));
    if (u >= 1 && J.over && s.y > this.floor(s.x, s.z) + 0.3) { this.speed = Math.min(v, sp.speed[2]); if (this.verb === 'leap' || this.verb === 'breach') this.end(); this.jump = { free: true }; this.vy = -5; this.setAct(ACT.AIR); return; }
    if (u >= 1) { this.jump = null; if (this.ice && !J.tree) { const q = 1 / J.dur; this.ivx = clamp((J.x1 - J.x0) * q, -11, 11); this.ivz = clamp((J.z1 - J.z0) * q, -11, 11); } if (J.tree) { this.tree = J.tree; s.hang = J.tree.id; this.setAct(ACT.SWING); this.swingV = v * 0.6; this.verb = this.sp.ability.verb; } else { this.speed = J.dodge ? Math.min(v, sp.speed[1] * 1.1) : J.keep ? Math.max(J.keep * 0.95, Math.min(v, sp.speed[2])) : Math.min(v, sp.speed[2]); this.setAct(ACT.MOVE); this.emit('land'); s.sink = this.base; if (this.verb === 'leap' || this.verb === 'breach') this.end(); } }
  }
  fall(dt) { const s = this.state, g = this.floor(s.x, s.z); if (s.y > g + 0.005) { this.vy -= (this.moon ? 4 : 13) * dt; s.y = Math.max(g, s.y + this.vy * dt); if (s.y <= g + 0.005) this.vy = 0; } else { s.y = g; this.vy = 0; } }
  flying(dt, dir, A) {
    const s = this.state, sp = this.sp, g = Math.max(this.floor(s.x, s.z), this.map.inPond(s.x, s.z) ? this.map.pond.level : -99), alive = this.vt < A.dur; if (dir) { const d = wrap(Math.atan2(dir.x, dir.z) - s.yaw), st = 2.3 * dt; s.yaw = wrap(s.yaw + clamp(d, -st, st)); s.roll = ease(s.roll, clamp(d, -0.8, 0.8), 5, dt); } else s.roll = ease(s.roll, 0, 5, dt);
    this.speed = ease(this.speed, A.speed, 2.2, dt); const roof = this.map.stoneTop(s.x, s.z, this.radius), wantY = Math.max(roof + 0.3, g + (alive ? A.up * Math.min(1, this.vt / 0.9) : 0)); this.vy = ease(this.vy, clamp((wantY - s.y) * 2.2, alive ? -2 : -5, 5), 5, dt); s.y += this.vy * dt; if (s.y < roof + 0.1 && s.y > roof - 0.8) s.y = roof + 0.1; /* no way down through a stone */ const c = this.place(s.x + Math.sin(s.yaw) * this.speed * dt, s.z + Math.cos(s.yaw) * this.speed * dt, s.y, 0.1); s.x = c.x; s.z = c.z; s.v = this.speed; s.ph += dt * 3.2; s.pitch = ease(s.pitch, clamp(this.vy * 0.09, -0.4, 0.4), 5, dt); if (!alive && s.y <= g + 0.12) { s.y = g; this.end(); this.emit('land'); } if (this.vt > A.dur) this.vt = Math.max(A.dur, this.vt); if (this.verb === 'fly' && !alive && s.y > g + 0.12) this.vt = A.dur + 0.001;
  }
  inTree(dt, dir, input) {
    const s = this.state, t = this.tree, sp = this.sp, swing = sp.ability.verb === 'swing', upSpeed = swing ? 5.2 : 2.3, hangY = HANG(t); s.roll = 0; s.pitch = 0; s.vis = ease(s.vis, 1, 6, dt); s.cr = 0;
    this.stamina = Math.max(0, this.stamina - dt / (swing ? 9 : 12)); if (this.stamina <= 0) { this.tired = true; this.letGo(); this.emit('slip'); return; } // nobody sits out the whole hunt in a tree
    if (s.act === ACT.CLIMB) { // W = up, S = down, A/D = around the trunk; relative to the camera, so use the direction towards the trunk
      let up = 0, side = 0; if (swing) up = 1; if (dir) { const tx = -Math.sin(this.phi), tz = -Math.cos(this.phi); const into = dir.x * tx + dir.z * tz, across = dir.x * -tz + dir.z * tx; if (!swing) up = Math.abs(into) > 0.35 ? Math.sign(into) : 0; side = Math.abs(across) > 0.35 ? across : 0; } if (input.crouch) up = -1;
      this.phi = wrap(this.phi + side * 1.9 / Math.max(0.5, t.r + 0.6) * dt); const top = swing ? hangY : t.y + t.crownY - 0.4; s.y = clamp(s.y + up * upSpeed * dt, this.floor(t.x, t.z), top); s.v = Math.abs(up) * upSpeed; s.ph += (Math.abs(up) * upSpeed + Math.abs(side) * 1.5) * dt / Math.max(0.3, sp.len * 0.8); const r = t.r + 0.02; s.x = t.x + Math.sin(this.phi) * r; s.z = t.z + Math.cos(this.phi) * r; s.yaw = wrap(this.phi + Math.PI); this.speed = 0;
      if (up < 0 && s.y <= this.floor(t.x, t.z) + 0.05) { this.letGo(); return; } if (swing && s.y >= hangY - 0.05) { this.setAct(ACT.SWING); s.y = hangY; this.swingV = 0; s.x = t.x + Math.sin(this.phi) * (t.r + 0.7); s.z = t.z + Math.cos(this.phi) * (t.r + 0.7); } return; }
    // hand over hand through the crown, and across the gaps
    const vmax = sp.id === 'squirrel' ? 5 : 4.6, want = dir ? vmax : 0; this.swingV = ease(this.swingV || 0, want, 3.5, dt); if (dir) { const d = wrap(Math.atan2(dir.x, dir.z) - s.yaw), st = 7 * dt; s.yaw = wrap(s.yaw + clamp(d, -st, st)); } const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw); let nx = s.x + fx * this.swingV * dt, nz = s.z + fz * this.swingV * dt; const dx = nx - t.x, dz = nz - t.z, r = Math.sqrt(dx * dx + dz * dz), lim = t.crownR * 0.8;
    if (r > lim) { const n = dir && this.map.treeAhead(t, fx, fz, sp.id === 'squirrel' ? 5.5 : 7.5); if (n && Math.sqrt(n.x * n.x + n.z * n.z) < this.map.playR + 2) { const ex = n.x - s.x, ez = n.z - s.z, d = Math.sqrt(ex * ex + ez * ez), land = Math.max(0.5, d - n.crownR * 0.72), x1 = s.x + ex / d * land, z1 = s.z + ez / d * land, y1 = HANG(n); s.yaw = Math.atan2(ex, ez); this.tree = null; this.jump = { x0: s.x, z0: s.z, y0: s.y, x1, z1, y1, up: 0.5 + land * 0.09, dur: Math.max(0.4, land / 7.2), t: 0, tree: n }; s.hang = -1; this.setAct(ACT.AIR); this.emit('jump'); return; } nx = t.x + dx / r * lim; nz = t.z + dz / r * lim; this.swingV *= 0.8; }
    if (r < t.r + 0.45) { const q = (t.r + 0.45) / Math.max(r, 0.01); nx = t.x + dx * q; nz = t.z + dz * q; } s.x = nx; s.z = nz; s.v = this.swingV; s.ph += this.swingV * dt / 2.4; s.y = ease(s.y, hangY + 0.12 * Math.abs(Math.sin(s.ph * Math.PI * 2)), 10, dt); this.speed = 0; if (input.crouch) this.letGo();
  }
}

// ---- compact form for the network: [x,y,z,yaw,pitch,roll,v,ph,act,at,cr,hy,hp,vis,talk,sink,hang] ------------------------------------
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
export const encodeState = s => [r2(s.x), r2(s.y), r2(s.z), r3(s.yaw), r2(s.pitch), r2(s.roll), r2(s.v), r3(s.ph % 1000), s.act, r2(s.at), r2(s.cr), r2(s.hy), r2(s.hp), r2(s.vis), r2(s.talk), r2(s.sink), s.hang];
/** Blend two encoded samples into a state object. Acts and tree ids switch, everything else is interpolated. */
export function mixState(a, b, u, out) { const A = (i) => a[i] + (b[i] - a[i]) * u, W = i => a[i] + wrap(b[i] - a[i]) * u, L = u < 0.5 ? a : b; out.x = A(0); out.y = A(1); out.z = A(2); out.yaw = W(3); out.pitch = A(4); out.roll = Math.abs(b[5] - a[5]) > 3 ? L[5] : A(5); out.v = A(6); let dp = b[7] - a[7]; if (dp < -500) dp += 1000; out.ph = a[7] + dp * u; out.act = L[8]; out.at = a[8] === b[8] && b[9] >= a[9] ? A(9) : L[9]; out.cr = A(10); out.hy = A(11); out.hp = A(12); out.vis = A(13); out.talk = A(14); out.sink = A(15); out.hang = L[16]; return out; }
