// Being a sniper: aiming, shooting, the bullet cam, augments, listening for the animal.
import * as THREE from 'three';
import { PHASE, SNIPER, ACT } from './config.js';
import { P, ST } from './match.js';
import { merge, AUGMENT_BY_ID } from './augments.js';
import { SPECIES } from '../animals/species.js';
import { packShot, unpackShot, ShotSim } from '../sniper/ballistics.js';
import { createSniperView } from '../sniper/view.js';

/** How often this browser has used the scope and the trigger: the hints go away once somebody knows them. */
const taught = { get(k) { try { return +localStorage.getItem('fg-taught-' + k) || 0; } catch { return this[k] || 0; } }, add(k) { const n = this.get(k) + 1; this[k] = n; try { localStorage.setItem('fg-taught-' + k, n); } catch { /* private window */ } } };
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }, ACTIVE = ['thermal', 'golden', 'relocate'];
export class SniperPlay {
  constructor(G) { this.G = G; this.view = null; this.flights = []; this.scope = false; this.sounds = []; this.f = {}; this.steady = 0; this.shotNo = 0; this.hud = { role: 'sniper', augments: [], sounds: [], players: [] }; this.lastHits = 0; this.v = new THREE.Vector3(); }
  /** A round begins and I have a rifle. */
  begin() {
    const { session: s, map, world, pipeline, camera, audio, renderer } = this.G, me = s.me; this.nest = map.nests[me[P.NEST]] || map.nests[0]; this.mods = merge(me[P.AUG]); if (!this.view) this.view = createSniperView({ renderer, pipeline, world, camera, audio, nest: this.nest, mods: this.mods, by: s.id, look: me[P.LOOK] }); this.view.setNest(this.nest); this.view.setMods(this.mods); this.view.setVisible(true); this.view.thermal(false); this.G.stage.prey?.setOutline?.(null); this.view.setBy(s.id); this.sens(); this.flights.length = 0; this.sounds.length = 0; this.scope = false; this.f = { cd: 0, active: 0, golden: this.mods.golden ? 1 : 0 }; this.crowT = this.mods.crows * 0.6; this.markT = 0; this.identT = 0; this.ident = null; this.wantFire = false; this.G.stage.hideId = s.id; this.idle = 0; this.G.input.ctrlRight = true; this.active = true; }
  end() { this.active = false; this.G.input.ctrlRight = false; this.view?.setVisible(false); this.view?.thermal(false); this.G.stage.prey?.setOutline?.(null); }
  sens() { const v = this.G.ui.values(); this.view?.setSensitivity(v.sens, v.scopeSens); }
  /** Augments changed (picked this round). */
  refresh() { const me = this.G.session.me; if (!me) return; this.mods = merge(me[P.AUG]); this.view.setMods(this.mods); if (this.mods.golden && this.f.golden === undefined) this.f.golden = 1; if (this.mods.golden) this.f.golden = Math.max(this.f.golden || 0, this.f.used ? 0 : 1); }
  get fId() { return this.G.session.me?.[P.AUG].find(a => ACTIVE.includes(a)); }

  update(dt, time) {
    const { session: s, input: I, stage, cam, world, audio, map, ui } = this.G, m = s.m, me = s.me, view = this.view, now = s.now(); if (!view || !me) return; const live = me[P.ST] === ST.HUNT, hunt = m.ph === PHASE.HUNT && live, control = I.active && (I.locked || I.free) && live;
    const early = m.ph === PHASE.HIDE && this.mods.early > 0 && now > m.z - this.mods.early * 1000; view.setBlind(m.ph === PHASE.HIDE && !early || m.ph === PHASE.PICK && false ? 1 : 0); const canLook = m.ph !== PHASE.HIDE || early;
    // bullets I have in the air: real time, against what I see
    const T = this.flights.length ? stage.targets() : null; for (let i = this.flights.length - 1; i >= 0; i--) { const f = this.flights[i]; f.sim.advance((performance.now() - f.t0) / 1000, T); if (f.sim.done && !f.told) { f.told = true; this.report(f); } if (f.told && performance.now() - f.t0 > 9000) this.flights.splice(i, 1); }
    if (cam.active) { view.setVisible(false); if (control && this.mods.steer) cam.steer(I.dx, I.dy); cam.update(dt); if (I.clicked || I.pressed('Space', 'Escape')) if (performance.now() - this.firedAt > 500) cam.skip(); return; }
    if (this.G.finalCam) return; view.setVisible(live || m.ph === PHASE.PICK);
    // right mouse (or ctrl and click, or Space for touchpads): tap toggles, holding the button works too
    if (control && canLook) { if (I.rclicked || I.pressed('Space')) { this.scope = !this.scope; if (this.scope) taught.add('scope'); } if (I.rUp > 260) this.scope = false; } else if (!live) this.scope = false;
    view.update(dt, { dx: control ? I.dx : 0, dy: control ? I.dy : 0, scope: this.scope && canLook, zoomDelta: control ? -I.wheel || (I.pressed('KeyE') ? 1 : I.pressed('KeyQ') ? -1 : 0) : 0, hold: control && I.key('ShiftLeft', 'ShiftRight'), fire: hunt && control && I.left, sens: 1 }); this.G.focus = view.state.focus; this.G.opts = view.opts;
    if (hunt && control && (I.clicked || (I.left && this.mods.bolt < 0.5))) this.fire(); if (control && I.pressed('KeyF')) this.useF(now); s.publishAim(view.state.yaw, view.state.pitch, view.state.scoped, now); this.perks(dt, time, hunt);
  }
  fire() {
    const { session: s, cam, stage, audio, ui } = this.G, shot = this.view.fire(); if (!shot) return; shot.id = (s.m.r + 1) * 1000 + this.shotNo++; const packed = packShot(shot), flat = unpackShot(packed); flat.muzzle = shot.muzzle; const sim = new ShotSim(flat, this.G.map), f = { shot: flat, sim, t0: performance.now(), clock: s.now() }; this.firedAt = f.t0; this.flights.push(f); taught.add('shot'); s.send('shot', ...packed, Math.round(s.now())); if (shot.mods.golden) this.f.used = true;
    const semi = this.mods.bolt < 0.5; if (!semi || shot.mods.golden) cam.play({ shot: flat, sim, animal: stage.prey, poseAt: t => stage.poseAt(f.t0 + t * 1000, performance.now() / 1000), onDone: () => { ui.caption(null); if (this.active) this.view.setVisible(true); } }), ui.caption({ title: '', tone: 'hit' });
  }
  /** The bullet has arrived somewhere. */
  report(f) {
    const { session: s, stage, ui, audio } = this.G, R = f.sim.result, id = f.shot.id, t = q => Math.round(f.clock + q.t * 1000); const h = R.hit; if (R.stop) stage.impact(R.stop); const at = h || R.stop; if (at) s.send('land', Math.round(at.x * 10) / 10, Math.round(at.z * 10) / 10);
    if (h?.kind === 'prey') { s.send('hit', id, t(h), h.part, Math.round(R.range * 10) / 10, f.shot.mods.golden ? 1 : 0, R.ricochets); this.G.world.fx.impact({ x: h.x, y: h.y, z: h.z }, { x: h.nx, y: h.ny, z: h.nz }, 'animal'); audio.play('hitAnimal', { at: { x: h.x, y: h.y, z: h.z } }); }
    else if (h) { s.send('wrong', id, h.targetId); ui.feed({ kind: 'wrong', me: true, text: h.targetId[0] === 'c' ? 'shot one of the copies' : 'shot an innocent animal', points: -50 }); audio.play('sadTrombone', { gain: 0.6 }); }
    else { s.send('miss', id, R.miss ? Math.round(R.miss.dist * 100) / 100 : 0); if (!this.G.cam.active && this.mods.bolt < 0.5 && R.miss) ui.toast('Missed by ' + (R.miss.dist < 1 ? Math.round(R.miss.dist * 100) + ' cm' : R.miss.dist.toFixed(1) + ' m'), 1.2); }
  }
  useF(now) { const id = this.fId, { ui, audio, map, session: s } = this.G; if (!id) return; if (id === 'golden') { if (this.f.used) { audio.play('error'); return; } this.view.golden(true); ui.toast('Golden bullet loaded', 1.6); return; } if (this.f.cd > 0 || this.f.active > 0) { audio.play('error'); return; } if (id === 'thermal') { this.f.active = 4; this.view.thermal(true); } if (id === 'relocate') { const used = new Set(s.m.P.map(r => r[P.NEST])), free = map.nests.filter(n => !used.has(n.id)); const n = free[Math.floor(Math.random() * free.length)]; if (!n) { ui.toast('Every nest is taken', 1.5); return; } this.nest = n; this.view.setNest(n); s.send('nest', n.id); this.f.cd = this.mods.relocate; audio.play('relocate'); } }
  perks(dt, time, hunt) {
    const { stage, world, map, session: s } = this.G, st = stage.state, V = this.view.state, M = this.mods; this.f.cd = Math.max(0, (this.f.cd || 0) - dt); if (this.f.active > 0) { this.f.active -= dt; if (this.f.active <= 0) { this.view.thermal(false); this.f.cd = M.thermal - 4; } }
    for (let i = this.sounds.length - 1; i >= 0; i--) { this.sounds[i].age += dt; if (this.sounds[i].age > 1.6) this.sounds.splice(i, 1); }
    if (!hunt || !st) return; const e = this.nest.eye, dx = st.x - e.x, dy = st.y + (stage.prey?.height || 1) * 0.6 - e.y, dz = st.z - e.z, d = Math.hypot(dx, dy, dz);
    if (M.lead) { const see = st.vis > 0.5 && st.act !== ACT.BURROW && map.losClear(e.x, e.y, e.z, st.x, st.y + (stage.prey?.height || 1) * 0.6, st.z, true); this.view.setLead(see ? { x: st.x, y: st.y + (stage.prey?.height || 1) * 0.6, z: st.z, vx: Math.sin(st.yaw) * st.v, vz: Math.cos(st.yaw) * st.v } : null); }
    if (M.crows) { this.crowT -= dt; if (this.crowT <= 0) { this.crowT = M.crows; const a = Math.random() * 6.283, r = 7 * Math.random(); world.circleCrows(st.x + Math.cos(a) * r, st.z + Math.sin(a) * r, 5); } }
    if (this.markT > 0) { this.markT -= dt; stage.prey?.setOutline?.(this.markT > 0 ? { r: 1, g: 0.35, b: 0.12 } : null); }
    if (M.ident && V.scoped) { const c = Math.cos(V.pitch), fx = Math.sin(V.yaw) * c, fy = Math.sin(V.pitch), fz = Math.cos(V.yaw) * c; let hit = null; const all = [{ s: st, real: true, r: stage.prey?.radius || 1, h: stage.prey?.height || 1 }, ...[...stage.herd, ...stage.wild].filter(e => e.model).map(e => ({ s: e.state, real: false, r: e.model.radius, h: e.model.height }))]; for (const a of all) { const ax = a.s.x - e.x, ay = a.s.y + a.h * 0.5 - e.y, az = a.s.z - e.z, k = ax * fx + ay * fy + az * fz, q = Math.hypot(ax - fx * k, ay - fy * k, az - fz * k); if (q < a.r && (!hit || k < hit.k)) hit = { ...a, k }; } if (hit && hit.s === this.identS) { this.identT += dt; if (this.identT > 1) this.ident = hit.real ? 'That is the one' : 'Just wildlife'; } else { this.identS = hit?.s; this.identT = 0; this.ident = null; } } else this.ident = null;
  }
  /** The animal made a noise at (x,z): show roughly where from. */
  heard(x, z, loud) { const e = this.nest.eye, V = this.view.state, off = (Math.random() - 0.5) * 0.62 * this.mods.hear; const a = wrap(V.yaw - (Math.atan2(x - e.x, z - e.z) + off)); this.sounds.push({ angle: a, yaw: V.yaw + 0, base: wrap(V.yaw - a), spread: 0.16 + 0.24 * this.mods.hear, strength: Math.min(1, 0.4 + loud * 0.6), age: 0 }); if (this.sounds.length > 5) this.sounds.shift(); }
  /** What the animal's tricks do to my eyes. */
  ability(verb, x, z) {
    const { stage, session: s, ui } = this.G, V = this.view.state, e = this.nest.eye, a = Math.abs(wrap(Math.atan2(x - e.x, z - e.z) - V.yaw)); if (s.me?.[P.ST] !== ST.HUNT) return;
    if (verb === 'roar') { this.view.kick(1.3, 1.4); this.scope = false; } if (verb === 'trumpet') this.view.kick(0.75, 3); if (verb === 'dazzle' && V.scoped && a < 0.09) this.view.flash(2);
    if (verb === 'spit') { let best = a, mine = true; for (const [id, q] of stage.aimMap || []) if (id !== s.id) { const n = this.G.map.nests[s.m.P.find(r => r[P.ID] === id)?.[P.NEST]]; if (n && Math.abs(wrap(Math.atan2(x - n.x, z - n.z) - q[0])) < best) mine = false; } if (mine && a < 0.5) this.view.goo(5); }
    if (verb === 'playdead') ui.feed({ kind: 'down', who: SPECIES[s.m.sp].name, text: 'is down', points: 0 });
  }
  /** My hit was confirmed by the animal's owner. */
  confirmed(ok, why, dead) { const { ui, audio } = this.G; if (ok) { audio.play('hitMarker'); if (this.mods.mark) this.markT = this.mods.mark; } else { audio.play('deflect'); ui.toast({ armor: 'It slid right off', shell: 'Nobody home', deflect: 'Bounced off the spikes', stubborn: 'It refuses to die', dead: 'It is already dead' }[why] || 'No effect', 1.8); } }

  drawHud() {
    const { session: s, ui, input: I } = this.G, m = s.m, me = s.me, V = this.view?.state, H = this.hud, now = s.now(); if (!V || !me) return; const sp = m.sp >= 0 ? SPECIES[m.sp] : null; H.time = Math.max(0, (m.z - now) / 1000); H.round = m.r + 1; H.rounds = m.R; H.prey = { name: s.name(m.y), species: this.known ? sp?.id : undefined }; H.points = me[P.PTS]; H.scoped = V.scoped; H.zoom = V.zoom; H.breath = V.breath; H.holding = V.holding; const full = SNIPER.boltTime * this.mods.bolt; H.bolt = V.canFire ? 1 : Math.max(0, Math.min(0.99, 1 - V.boltT / full)); H.augments = me[P.AUG].filter(a => !ACTIVE.includes(a)); const id = this.fId; H.f = id ? { id, state: id === 'golden' ? (this.f.used ? 'used' : this.view.isGolden ? 'active' : 'ready') : this.f.active > 0 ? 'active' : this.f.cd > 0 ? 'cooldown' : 'ready', left: this.f.active > 0 ? this.f.active : this.f.cd, total: this.f.active > 0 ? 4 : id === 'thermal' ? this.mods.thermal : this.mods.relocate } : null;
    for (const q of this.sounds) q.angle = wrap(V.yaw - q.base); H.sounds = this.sounds; H.players = m.P.filter(r => r[P.ID] !== s.id).map(r => ({ id: r[P.ID], name: r[P.NAME], points: r[P.PTS], state: ['hunting', 'gulag', 'benched', 'gone', 'animal'][r[P.ST]] })); this.idle = V.scoped ? 0 : this.idle || now; H.hint = this.ident || (!V.scoped && (taught.get('scope') < 3 || now - this.idle > 6000) ? '[RMB] Right click or [Space] to look through the scope' : V.scoped && taught.get('shot') < 3 ? '[LMB] Left click to shoot [Shift] hold your breath [Wheel] zoom' : ''); H.locked = I.locked || I.free; ui.hud(H);
  }
}
