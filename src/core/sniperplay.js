// Being a sniper: aiming, shooting, the bullet cam, augments, listening for the animal.
import * as THREE from 'three';
import { PHASE, SNIPER, ACT, LATE, lateAt, DAZE } from './config.js';
import { P, ST, speciesOf, living, modsOf } from './match.js';
import { actives, GEAR_KEYS, AUGMENT_BY_ID } from './augments.js';
import { KIT_BY_ID, RUSH, FOCUS } from './kits.js';
import { GEAR } from './gear-rules.js';
import { beesFor } from './pranks.js';
import { SPECIES, PART, SKIN } from '../animals/species.js';
import { packShot, unpackShot, simFor } from '../sniper/ballistics.js';
import { createSniperView } from '../sniper/view.js';
import { shotOf } from './outfit.js';

/** How often this browser has used the scope and the trigger: the hints go away once somebody knows them. */
const taught = { get(k) { try { return +localStorage.getItem('fg-taught-' + k) || 0; } catch { return this[k] || 0; } }, add(k) { const n = this.get(k) + 1; this[k] = n; try { localStorage.setItem('fg-taught-' + k, n); } catch { /* private window */ } } };
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }, MOVE_CD = 9, MOVE_TIME = 1.1;
export class SniperPlay {
  constructor(G) { this.G = G; this.known = new Map(); this.marks = new Map(); this.sight = new Map(); this.view = null; this.flights = []; this.scope = false; this.sounds = []; this.gear = {}; this.moveCd = 0; this.moving = 0; this.stun = 0; this.bees = 0; this.late = 0; this.steady = 0; this.shotNo = 0; this.hud = { role: 'sniper', augments: [], sounds: [], players: [] }; this.lastHits = 0; this.v = new THREE.Vector3(); }
  /** A round begins and I have a rifle. */
  begin() {
    const { session: s, map, world, pipeline, camera, audio, renderer } = this.G, me = s.me; this.nest = map.nests[me[P.NEST]] || map.nests[0]; this.late = 0; this.rushT = this.focusT = 0; this.mods = this.build(me); if (!this.view) this.view = createSniperView({ renderer, pipeline, world, camera, audio, nest: this.nest, mods: this.mods, by: s.id, look: me[P.LOOK] }); this.view.setNest(this.nest); this.view.setMods(this.mods); this.view.setWear(me[P.WEAR]); this.view.setVisible(true); this.view.thermal(false); this.view.setBy(s.id); this.sens(); this.flights.length = 0; this.sounds.length = 0; this.scope = false; this.gear = {}; this.kitCd = 0; this.rushT = 0; this.focusT = 0; this.moveCd = 0; this.moving = 0; this.stun = 0; this.bees = this.buzz = this.snap = 0; this.crowT = this.mods.crows * 0.6; this.unmark(); this.wantFire = false; this.view.setLead(null); this.G.stage.hideId = s.id; this.idle = 0; this.G.input.ctrlRight = true; this.active = true; }
  end() { this.active = false; this.G.input.ctrlRight = false; this.view?.setVisible(false); this.view?.thermal(false); this.unmark(); }
  /** Nothing glows any more. */
  unmark() { this.marks?.clear(); this.marks ||= new Map(); this.sight?.clear(); this.sight ||= new Map(); for (const q of this.G.stage.slots.values()) q.model?.setOutline?.(null); }
  /** See an animal through everything for a while. owner: whose, none = all of them. */
  mark(seconds, owner) { const t = performance.now() + seconds * 1000; for (const q of this.G.stage.slots.values()) if (!owner || q.owner === owner) this.marks.set(q.owner, Math.max(this.marks.get(q.owner) || 0, t)); }
  /** A new round: I do not know anything about anybody. */
  forget() { this.known = new Map(); }
  sens() { const v = this.G.ui.values(); this.view?.setSensitivity(v.sens, v.scopeSens); }
  /** Everything that changes my rifle: what I own and how late it is in the hunt. */
  build(me) { const M = modsOf(this.G.session.m, me); if (this.late > 0) { M.bolt *= LATE.bolt; M.speed *= LATE.speed; M.lead = 1; M.heat = 1; } if (this.late > 1) M.pellets = LATE.pellets; if (this.rushT > 0) M.bolt *= RUSH.bolt; if (this.focusT > 0) { M.sway = 0; M.lead = 1; } return M; }
  /** Augments changed (picked this round), or the rifles got better. */
  refresh() { const me = this.G.session.me; if (!me || !this.view) return; this.mods = this.build(me); this.view.setMods(this.mods); }
  /** 0 the start, 1 heat scopes, 2 buckshot. */
  step(m, now) { if (m.ph !== PHASE.HUNT) return 0; const t = (now - m.a) / 1000, H = m.o.huntSeconds, sp = m.SP.map(i => SPECIES[i]); return t >= lateAt('buck', H, sp) ? 2 : t >= lateAt('heat', H, sp) ? 1 : 0; }

  update(dt, time) {
    const { session: s, input: I, stage, cam, world, audio, map, ui } = this.G, m = s.m, me = s.me, view = this.view, now = s.now(); if (!view || !me) return; const live = me[P.ST] === ST.HUNT, hunt = m.ph === PHASE.HUNT && live, awake = this.stun <= 0 && this.moving <= 0, control = I.active && (I.locked || I.free) && live, late = this.step(m, now); this.stun = Math.max(0, this.stun - dt); if (this.bees > 0) { this.bees = Math.max(0, this.bees - dt); if ((this.buzz -= dt) <= 0) { this.buzz = 0.3; view.kick(0.62 + 0.3 * Math.random(), 0.5); } } this.moveCd = Math.max(0, this.moveCd - dt); for (const g of Object.values(this.gear)) g.cd = Math.max(0, g.cd - dt); this.kitCd = Math.max(0, this.kitCd - dt); for (const k of ['rushT', 'focusT']) if (this[k] > 0 && (this[k] -= dt) <= 0) { this[k] = 0; this.refresh(); }
    if (late !== this.late) { this.late = late; this.refresh(); if (late) { audio.play(late === 1 ? 'thermalOn' : 'reload'); ui.toast(late === 1 ? 'Heat scopes are on. Aim at the dot' : 'Buckshot loaded. You can hardly miss now', 3); } }
    const early = m.ph === PHASE.HIDE && this.mods.early > 0 && now > m.z - this.mods.early * 1000; if (this.moving > 0) { this.moving -= dt; if (this.moving <= MOVE_TIME * 0.5 && this.next) { this.nest = this.next; this.next = null; view.setNest(this.nest); s.send('nest', this.nest.id); this.movedAt = performance.now(); } } else if (live && me[P.NEST] >= 0 && me[P.NEST] !== this.nest.id && performance.now() - (this.movedAt || 0) > 2500) { this.nest = map.nests[me[P.NEST]]; view.setNest(this.nest); } /* the referee decided otherwise: somebody was faster, or my line was down */ view.setBlind(m.ph === PHASE.HIDE && !early || this.moving > 0 ? 1 : 0); const canLook = m.ph !== PHASE.HIDE || early;
    // bullets I have in the air: real time, against what I see
    const T = this.flights.length ? stage.targets() : null; for (let i = this.flights.length - 1; i >= 0; i--) { const f = this.flights[i]; f.sim.advance((performance.now() - f.t0) / 1000, T); if (f.sim.done && !f.told) { f.told = true; this.report(f); } if (f.told && performance.now() - f.t0 > 9000) this.flights.splice(i, 1); }
    if (cam.active) { view.setVisible(false); cam.update(dt); if (I.clicked || I.pressed('Space', 'Escape')) if (performance.now() - this.firedAt > 500) cam.skip(); return; }
    if (this.G.finalCam) return; view.setVisible(live || m.ph === PHASE.PICK);
    // right mouse (or ctrl and click, or C for touchpads): tap toggles, holding the button works too
    if (!awake) this.scope = false; else if (control && canLook) { if (I.rclicked || I.pressed('KeyC')) { this.scope = !this.scope; if (this.scope) taught.add('scope'); } if (I.rUp > 260) this.scope = false; } else if (!live) this.scope = false;
    view.update(dt, { dx: control ? I.dx : 0, dy: control ? I.dy : 0, scope: this.scope && canLook, zoomDelta: control ? -I.wheel || (I.pressed('KeyE') ? 1 : I.pressed('KeyQ') ? -1 : 0) : 0, hold: control && I.key('ShiftLeft', 'ShiftRight'), fire: hunt && control && awake && I.left, sens: 1 }); this.G.focus = view.state.focus; this.G.opts = view.opts;
    if (hunt && control && awake) { if (I.clicked || (I.left && this.mods.auto)) this.fire(); actives(me[P.AUG]).forEach((id, i) => { if (I.pressed('Key' + GEAR_KEYS[i])) this.use(id); }); if (I.pressed('Space')) this.trick(); if (I.pressed('KeyR')) this.moveOn(); } s.publishAim(view.state.yaw, view.state.pitch, view.state.scoped, now); this.perks(dt, time, hunt);
  }
  fire() {
    const { session: s, cam, stage, audio, ui } = this.G, shot = this.view.fire(); if (!shot) return; shot.id = (s.m.r + 1) * 1000 + this.shotNo++; const packed = packShot(shot), flat = unpackShot(packed); flat.muzzle = shot.muzzle; flat.skin = shotOf(s.m, s.id); flat.cosmic = s.me?.[P.WEAR]?.[1] === 'universe'; const sim = simFor(flat, this.G.map), f = { shot: flat, sim, t0: performance.now(), clock: s.now() }; this.firedAt = f.t0; this.flights.push(f); taught.add('shot'); s.send('shot', ...packed, Math.round(s.now()));
    const last = this.flights.at(-2), more = this.view.state.barrels === 1, pre = more ? 0.8 : 0.1; if (cam.waiting && last?.sim.done && last.sim.result?.hit) return; // two barrels: time for the second one before we look where the first one went, and if that was a hit, it is the one to look at
    if (!this.mods.auto) cam.play({ shot: flat, sim, preroll: pre, animal: stage.prey, poseAt: t => stage.poseAt(f.t0 + t * 1000, performance.now() / 1000), who: id => { const q = stage.slotOf(id); return q?.model && { animal: q.model, poseAt: t => stage.poseAt(f.t0 + t * 1000, performance.now() / 1000, q.owner) }; }, onDone: () => { ui.caption(null); if (this.active) this.view.setVisible(true); } }), more ? setTimeout(() => { if (cam.active) ui.caption({ title: '', tone: 'hit' }); }, 820) : ui.caption({ title: '', tone: 'hit' });
  }
  /** The bullet has arrived somewhere. */
  report(f) {
    const { session: s, stage, ui, audio } = this.G, R = f.sim.result, id = f.shot.id, t = q => Math.round(f.clock + q.t * 1000); const h = R.hit; if (f.sim.sims) { for (const q of f.sim.sims) if (q.result.stop) stage.impact(q.result.stop, true); } else if (R.stop) stage.impact(R.stop); if (f.shot.mods.melon) { const q = h || R.stop; if (q) { if (!this.G.cam.active) this.G.world.fx.splat(q, { x: q.nx, y: q.ny, z: q.nz }); audio.play('squish', { at: q }); } } if (f.shot.mods.boom && R.stop) this.G.world.fx.boom({ x: R.stop.x, y: R.stop.y, z: R.stop.z }, 0.75), audio.play('explosion', { at: R.stop, gain: 0.7, rate: 1.3 }); const at = h || R.stop; if (at) s.send('land', Math.round(at.x * 10) / 10, Math.round(at.z * 10) / 10);
    if (h?.kind === 'prey') { s.send('hit', id, t(h), h.part, Math.round(R.range * 10) / 10, (f.shot.mods.golden ? 1 : 0) | (stage.slotOf(h.targetId)?.state?.act === ACT.AIR ? 2 : 0), R.ricochets, this.mods.dmg * (f.sim.struck >= 4 ? 2 : 1), this.mods.slow, f.shot.mods.pellets ? 1 : 0, h.targetId.slice(5)); const hard = PART[h.part]?.bounce; this.G.world.fx.impact({ x: h.x, y: h.y, z: h.z }, { x: h.nx, y: h.ny, z: h.nz }, hard ? 'rock' : 'animal'); audio.play(hard ? 'deflect' : 'hitAnimal', { at: { x: h.x, y: h.y, z: h.z } }); }
    else if (h?.kind === 'balloon') s.send('pop', h.targetId.slice(8), t(h));
    else if (h) { s.send('wrong', id, h.targetId); ui.feed({ kind: 'wrong', me: true, text: 'shot one of the copies', points: -50 }); audio.play('sadTrombone', { gain: 0.6 }); }
    else { s.send('miss', id, R.miss ? Math.round(R.miss.dist * 100) / 100 : 0); if (!this.G.cam.active && this.mods.auto && R.miss) ui.toast('Missed by ' + (R.miss.dist < 1 ? Math.round(R.miss.dist * 100) + ' cm' : R.miss.dist.toFixed(1) + ' m'), 1.2); }
  }
  /** Where the scope points: something can land there. null = at the sky. */
  spot(max = 240) { const { map } = this.G, e = this.nest.eye, V = this.view.state, cp = Math.cos(V.pitch), h = map.raycast(e.x, e.y, e.z, Math.sin(V.yaw) * cp, Math.sin(V.pitch), Math.cos(V.yaw) * cp, max); if (!h) return null; const l = Math.hypot(h.x, h.z), R = map.playR - 1, k = l > R ? R / l : 1; return { x: h.x * k, z: h.z * k }; }
  /** Space: what I picked before the first round. */
  trick() {
    const { ui, audio, session: s } = this.G, K = KIT_BY_ID[s.me?.[P.KIT]]; if (!K) return; if (this.kitCd > 0) { audio.play('error'); return; } const r1 = v => Math.round(v * 10) / 10, seed = Math.floor(Math.random() * 1e6), send = (kind, q = { x: 0, z: 0 }) => s.send('gear', kind, r1(q.x), r1(q.z), seed);
    if (K.id === 'molotov' || K.id === 'flash') { const q = this.spot(); if (!q) { ui.toast('Aim at the ground', 1.4); audio.play('error'); return; } send(K.id, q); } else if (K.id === 'sonar' || K.id === 'hound') send(K.id); else if (K.id === 'rush') { this.rushT = RUSH.seconds; this.refresh(); send('coffee'); } else if (K.id === 'focus') { this.focusT = FOCUS; this.refresh(); audio.play('breathIn'); }
    this.kitCd = K.cd; taught.add('kit');
  }
  /** F and G: whatever I have picked up that needs a finger. */
  use(id) {
    const { ui, audio, session: s } = this.G, A = AUGMENT_BY_ID[id].active, g = this.gear[id] ||= { cd: 0, used: 0 }; if (g.cd > 0 || (A.uses && g.used >= A.uses)) { audio.play('error'); return; }
    const kind = { duckcall: 'call', beartrap: 'trap', flare: 'flare', airstrike: 'strike' }[id] || id; let x = 0, z = 0; const who = kind === 'bees' ? beesFor(s.m, s.id) : undefined; if (who === null) { ui.toast('Nobody to send them to', 1.4); audio.play('error'); return; } if (['trap', 'flare', 'strike', 'meteor', 'banana', 'piano'].includes(kind)) { const q = this.spot(); if (!q) { ui.toast('Aim at the ground', 1.4); audio.play('error'); return; } x = q.x; z = q.z; }
    g.used++; g.cd = A.cd || 0; s.send('gear', kind, Math.round(x * 10) / 10, Math.round(z * 10) / 10, Math.floor(Math.random() * 1e6), ...(who ? [who] : [])); if (kind === 'bees') ui.toast(`The bees are on their way to ${s.name(who)}`, 1.8); }
  /** Somebody sent me bees. */
  stung(from) { if (!this.active || this.G.session.me?.[P.ST] !== ST.HUNT) return; this.bees = GEAR.beesSec; this.buzz = 0; this.G.ui.swarm?.(GEAR.beesSec); this.G.ui.toast(`Bees! ${from} says hello`, 2.2); }
  /** R: run to the next free nest, clockwise. Good for a new angle when something is always in the way. */
  moveOn() {
    const { map, session: s, audio } = this.G; if (this.moveCd > 0 || this.moving > 0) { audio.play('error'); return; } const used = new Set(s.m.P.map(r => r[P.NEST])), a0 = Math.atan2(this.nest.x, this.nest.z), n = map.nests.filter(q => !used.has(q.id)).map(q => [(Math.atan2(q.x, q.z) - a0 + Math.PI * 4) % (Math.PI * 2), q]).sort((a, b) => a[0] - b[0])[0]; if (!n) { this.G.ui.toast('Every nest is taken', 1.5); return; }
    this.next = n[1]; this.moving = MOVE_TIME; this.moveCd = MOVE_CD * this.mods.legs; this.scope = false; audio.play('relocate'); }
  perks(dt, time, hunt) {
    const { stage, world, map, gear } = this.G, V = this.view.state, M = this.mods, now = performance.now(), e = this.nest.eye; if (!!M.thermal !== !!V.thermal) this.view.thermal(!!M.thermal && hunt);
    for (let i = this.sounds.length - 1; i >= 0; i--) { this.sounds[i].age += dt; if (this.sounds[i].age > 1.6) this.sounds.splice(i, 1); }
    if (!hunt) { if (this.sight.size) this.unmark(); return; } let best = null, bs = 1e9; const dead = q => q.state.act === ACT.DEAD;
    for (const q of stage.preys) {
      const st = q.state, h = q.model.height || 1, k = this.sight.get(q.id) || { t: Math.random() * 0.08, free: false, glow: false }; this.sight.set(q.id, k);
      if ((k.t -= dt) <= 0) { k.t = 0.08; const y = st.y - (st.sink || 0) + (st.act === ACT.SWING ? -h * 0.5 : 0); k.free = st.act !== ACT.BURROW && [0.3, 0.6, 0.9].some(d => map.losClear(e.x, e.y, e.z, st.x, y + h * d, st.z, false)); }
      // glow: a hound's mark and a flare show it through everything, heat scopes only through leaves
      const glow = !dead(q) && st.act !== ACT.BURROW && ((this.marks.get(q.id) || 0) > now || gear.lit(st.x, st.z) || (!!M.heat && k.free)); if (glow !== k.glow) { k.glow = glow; q.model.setOutline?.(glow ? { r: 1, g: 0.35, b: 0.12 } : null); }
      const dx = st.x - e.x, dy = st.y + h * 0.6 - e.y, dz = st.z - e.z, off = Math.hypot(wrap(Math.atan2(dx, dz) - V.yaw), Math.atan2(dy, Math.hypot(dx, dz)) - V.pitch) + (k.free ? 0 : 0.6) + (dead(q) ? 3 : 0) - (stage.focusId === q.id ? 0.02 : 0); if (off < bs) { bs = off; best = { q, k, h }; } }
    if (best) stage.focusId = best.q.id; const st = best?.q.state;
    // wildlife photography: in the scope, near the middle, nothing in the way
    if (M.photo) { const in_ = V.scoped && best && !dead(best.q) && best.k.free && st.vis > 0.5 && bs < 0.30 / V.zoom; this.snap = in_ ? this.snap + dt : Math.max(0, this.snap - dt * 2); if (this.snap >= 1.5) { this.snap = 0; this.G.session.send('photo', best.q.id); this.G.audio.play('shutter'); this.G.ui.snap?.(); } }
    if (M.lead) { const see = st && !dead(best.q) && st.vis > 0.5 && best.k.free; this.view.setLead(see ? { x: st.x, y: st.y + best.h * 0.6, z: st.z, vx: Math.sin(st.yaw) * st.v, vz: Math.cos(st.yaw) * st.v } : null); } else if (this.leading) this.view.setLead(null); this.leading = !!M.lead;
    if (M.crows && (this.crowT -= dt) <= 0) { this.crowT = M.crows; const L = stage.preys.filter(q => !dead(q)), q = L[Math.random() * L.length | 0]; if (q) { const a = Math.random() * 6.283, r = 7 * Math.random(); world.circleCrows(q.state.x + Math.cos(a) * r * 0.2, q.state.z + Math.sin(a) * r * 0.2, 5); } }
  }
  /** The animal made a noise at (x,z): show roughly where from. */
  heard(x, z, loud) { const e = this.nest.eye, V = this.view.state, off = (Math.random() - 0.5) * 0.62 * this.mods.hear; const a = wrap(V.yaw - (Math.atan2(x - e.x, z - e.z) + off)); this.sounds.push({ angle: a, yaw: V.yaw + 0, base: wrap(V.yaw - a), spread: 0.16 + 0.24 * this.mods.hear, strength: Math.min(1, 0.4 + loud * 0.6), age: 0 }); if (this.sounds.length > 5) this.sounds.shift(); }
  /** What the animal's tricks do to my eyes. */
  ability(verb, x, z, target, from) {
    const { stage, session: s, ui } = this.G, V = this.view.state, e = this.nest.eye, a = Math.abs(wrap(Math.atan2(x - e.x, z - e.z) - V.yaw)); if (s.me?.[P.ST] !== ST.HUNT) return;
    const map = this.G.map, sees = () => { const h = stage.slot(from)?.model?.height || 1; return map.losClear(e.x, e.y, e.z, x, map.heightAt(x, z) + h * 0.7, z, true); };
    if (verb === 'roar') { this.view.kick(1.5, 1.8); this.scope = false; this.stun = Math.max(this.stun, DAZE.roar); ui.knock?.({ title: 'Your hands are shaking', sub: 'That was loud', seconds: DAZE.roar, tone: 'roar' }); }
    if (verb === 'quake') { this.view.kick(1.9, DAZE.quake); ui.toast('The whole nest is shaking', 2); }
    if (verb === 'dazzle' && a < 0.35 && sees()) this.view.flash(DAZE.dazzle);
    if (verb === 'mud' && sees()) this.view.goo(DAZE.mud);
    if (verb === 'spit' && target === s.id) this.view.goo(DAZE.spit);
    if (verb === 'throw' && target === s.id) setTimeout(() => { if (!this.active || s.me?.[P.ST] !== ST.HUNT) return; this.view.kick(2.2, 1.2); this.scope = false; this.stun = Math.max(this.stun, DAZE.throw); this.G.audio.play('hitWood', { gain: 1 }); ui.knock?.({ title: 'A rock. In the face.', sub: `Special delivery from ${s.name(from)}`, seconds: DAZE.throw, tone: 'rock' }); }, 750);
    if (verb === 'playdead') ui.feed({ kind: 'down', who: speciesOf(s.m, from)?.name || 'It', text: 'is down', points: 0 });
  }
  /** My hit was confirmed by the animal's owner. */
  confirmed(ok, why, took, part, owner) { const { ui, audio } = this.G; if (ok) { audio.play(took ? 'hitMarker' : 'hitAnimal', { gain: took ? 1 : 0.6 }); if (this.mods.mark) this.mark(this.mods.mark, owner); if (!took) ui.toast({ leg: 'In the leg. It limps for a moment', tail: 'That was only the tail', ear: 'That was only an ear' }[part] || 'Only a scratch', 1.8); } else { audio.play('deflect'); ui.toast(SKIN[why]?.tip || { inside: 'Nobody home', crack: 'The shell is broken! Now it is just a slow lunch', rage: 'It liked that. Now it is faster', armor: 'It slid right off', deflect: 'Bounced off the spikes', stubborn: 'It refuses to die', dead: 'It was already dead. Allegedly' }[why] || 'No effect', 1.8); } }

  drawHud() {
    const { session: s, ui, input: I } = this.G, m = s.m, me = s.me, V = this.view?.state, H = this.hud, now = s.now(); if (!V || !me) return; const sp = m.SP.map(i => SPECIES[i]), run = living(m); H.time = Math.max(0, (m.z - now) / 1000); H.round = m.r + 1; H.rounds = m.R; H.preys = m.Y.map((id, i) => ({ name: s.name(id), species: this.known?.has(id) || !run.includes(id) ? sp[i]?.id : undefined, lives: this.known?.get(id), out: !run.includes(id) })); H.points = me[P.PTS]; H.scoped = V.scoped; H.zoom = V.zoom; H.breath = V.breath; H.holding = V.holding; const full = SNIPER.boltTime * this.mods.bolt; H.bolt = V.canFire ? 1 : Math.max(0, Math.min(0.99, 1 - V.boltT / (V.boltD || full))); H.barrels = this.mods.twin && !this.mods.auto ? V.barrels : -1; const act = actives(me[P.AUG]); H.augments = me[P.AUG].filter(a => !act.includes(a)); H.late = this.late; H.clock = m.ph === PHASE.HUNT ? { t: (now - m.a) / 1000, total: m.o.huntSeconds, marks: [lateAt('heat', m.o.huntSeconds, sp), lateAt('buck', m.o.huntSeconds, sp)] } : null; H.stun = this.stun;
    H.gear = [{ id: 'move', key: 'R', name: 'Next nest', icon: 'swap', state: this.moving > 0 ? 'active' : this.moveCd > 0 ? 'cooldown' : 'ready', left: this.moveCd, total: MOVE_CD * this.mods.legs }, ...act.map((id, i) => { const A = AUGMENT_BY_ID[id], g = this.gear[id] || { cd: 0, used: 0 }, out = A.active.uses && g.used >= A.active.uses; return { id, key: GEAR_KEYS[i], name: A.name, icon: A.icon, tier: A.tier, state: out ? 'used' : g.cd > 0 ? 'cooldown' : 'ready', left: g.cd, total: A.active.cd, count: A.active.uses ? A.active.uses - g.used : 0 }; })]; { const K = KIT_BY_ID[me[P.KIT]], on = this.rushT || this.focusT; if (K) H.gear.push({ id: 'kit', key: 'Space', name: K.name, icon: K.icon, state: on ? 'active' : this.kitCd > 0 ? 'cooldown' : 'ready', left: on || this.kitCd, total: K.cd }); }
    for (const q of this.sounds) q.angle = wrap(V.yaw - q.base); H.sounds = this.sounds; H.players = m.P.filter(r => r[P.ID] !== s.id).map(r => ({ id: r[P.ID], name: r[P.NAME], points: r[P.PTS], state: r[P.ST] === ST.PREY && !run.includes(r[P.ID]) ? 'out' : ['hunting', 'gulag', 'benched', 'gone', 'animal'][r[P.ST]] })); this.idle = V.scoped ? 0 : this.idle || now; H.hint = (!V.scoped && (taught.get('scope') < 3 || now - this.idle > 6000) ? '[RMB] Right click or [C] to look through the scope' : V.scoped && taught.get('shot') < 3 ? '[LMB] Left click to shoot [Shift] hold your breath [Wheel] zoom' : ''); H.locked = I.locked || I.free; ui.hud(H);
  }
}
