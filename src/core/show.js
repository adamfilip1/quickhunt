// The last screen: titles, places from the bottom up, two people in the light, one name, one crown.
// showtime() in match.js says when what happens, the same for everybody; this puts it on the stumps, ui/rounds.js (podium) has the words.
import * as THREE from 'three';
import { P, AWARDS, ranking, showtime } from './match.js';
import { SCORE } from './config.js';
import { toy } from '../toys/toys.js';
import { HATS } from '../toys/wear.js';

const S45 = Math.SQRT1_2, ease = t => t * t * (3 - 2 * t), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), rnd = (a, b) => a + Math.random() * (b - a);
const HOME = { x: 3, z: 6 };                                    // open ground, looked at from the south-east
/** Where people stand: [to the right as you look at them, towards you, how high]. The first three are stumps. */
const SPOT = { first: [0, 0, 0.62], second: [-1.12, 0.1, 0.4], third: [1.1, 0.12, 0.26], left: [-0.66, 1.25, 0], right: [0.66, 1.25, 0] };
const PARTY = [[0.95, 0.12, 0.1], [1, 0.72, 0.08], [0.1, 0.5, 0.95], [0.15, 0.75, 0.25], [0.95, 0.95, 0.92], [0.85, 0.2, 0.75]], SKY = [[9, 2.2, 0.8], [2, 4.5, 11], [8, 6.5, 1.6], [2, 9, 3], [10, 1.6, 6]];

export class Show {
  constructor(G) { this.G = G; this.cast = new Map(); this.lamps = new Map(); this.on = false; this.v = new THREE.Vector3(); }
  /** Everybody goes home: nobody may stand in the hollow while an animal runs for its life. */
  clear() {
    const { world } = this.G; this.on = false; this.job = {}; for (const { h } of this.cast.values()) if (h) { world.removeDynamic(h.root); h.dispose?.(); } this.cast.clear(); for (const l of this.lamps.values()) world.removeDynamic(l.o); if (this.stand) { world.removeDynamic(this.stand); this.stand.dispose(); this.stand = null; } this.crown = null; this.roll?.stop(); this.roll = null;
  }
  at(spot) { const [r, f, y] = SPOT[spot], x = HOME.x + (r + f) * S45, z = HOME.z + (f - r) * S45; return { x, y: this.G.map.heightAt(x, z) + y, z }; }
  /** The match is over. Also called when the referee changes its mind (everybody wants to go on): then only the clock jumps. */
  begin() {
    const { session: s, gulag, world, ui, audio } = this.G, m = s.m; if (this.on && this.key === m.id) { this.words(); return; } this.clear(); if (!m.P.length) return; this.on = true; this.key = m.id; const job = this.job, L = this.list = ranking(m), A = this.titles = (m.A || []).map(([i, id, v]) => ({ i, id, v })), T = this.T = showtime(L.length, A.length); audio.preload?.(['show', 'gulag', 'fun']);
    this.dark = 0; this.flash = 0; this.boomAt = 0; this.star = null; const cues = this.cues = [], cue = (t, f) => cues.push([t, f]), row = i => L[i], id = i => row(i)?.[P.ID];
    this.stand = world.stand?.(['first', 'second', 'third'].slice(0, Math.max(1, L.length)).map((k, i) => { const p = this.at(k), h = SPOT[k][2]; return { x: p.x, y: p.y - h, z: p.z, r: [0.47, 0.42, 0.42][i], h, yaw: i * 2.1 }; })); if (this.stand) world.addDynamic(this.stand);
    cue(0.05, late => { if (!late) audio.play('drumroll', { gain: 0.55 }); });
    A.forEach((a, k) => { cue(T.awards[k], late => { this.leave(k ? A[k - 1].id : null); this.enter(a.id, 'first', AWARDS[a.i][2] || 'dance', late); if (!late) audio.play('reveal'); }); cue(T.awards[k] + 0.8, late => { if (!late) audio.play('chaching', { gain: 0.8 }); }); });
    for (let i = L.length - 1; i >= 2; i--) cue(T.places[i], late => { this.leave(A.at(-1)?.id); if (i === 2) this.enter(id(2), 'third', 'slowclap', late); if (!late) audio.play(i === 2 ? 'reveal' : i === L.length - 1 ? 'sadTrombone' : 'lockIn', { gain: i === 2 ? 1 : 0.7 }); });
    if (L.length > 1) { cue(T.duel, late => { this.leave(A.at(-1)?.id, 'first'); const [a, b] = Math.random() < 0.5 ? [0, 1] : [1, 0]; this.enter(id(a), 'left', 'idle', late); this.enter(id(b), 'right', 'idle', true); this.sides = a ? [1, 0] : [0, 1]; if (!late) { this.roll?.stop(); this.roll = audio.play('suspense', { gain: 0.9 }); } }); }
    cue(T.winner, late => { this.roll?.stop(); this.roll = null; const w = this.star = m.C?.[0] ?? id(0), other = L.length > 1 ? (w === id(0) ? id(1) : id(0)) : null; this.leave(A.at(-1)?.id, 'first'); if (other) this.enter(other, 'second', 'cry', late, true); this.enter(w, 'first', 'celebrate', late, true); this.dark = late ? 0 : this.dark; if (!late) { this.flash = 1; audio.play('reveal'); audio.play('fanfare'); audio.play('crowdCheer', { gain: 0.8, delay: 0.2 }); audio.play('pop', { gain: 0.9 }); this.cannons(); } this.coronation(w, late); });
    cue(T.winner + 2.6, () => audio.music('podium', 0.8)); cue(T.winner + 4.5, () => { this.cast.get(this.star)?.h?.play('siu'); }); cue(T.winner + 7.6, () => { this.cast.get(this.star)?.h?.play('dance'); });
    // everybody who has something to do here, one after the other: the first second is dark anyway
    (async () => { for (const who of new Set([id(0), id(1), id(2), ...A.map(a => a.id)])) { if (!who) continue; if (!gulag.g) { gulag.load(); while (!gulag.g && this.job === job) await new Promise(r => setTimeout(r, 80)); } if (this.job !== job) return; const look = m.P.find(r => r[P.ID] === who)?.[P.LOOK] | 0, h = gulag.g.createHunter(look, { patchMaterial: x => world.patchMaterial(x) }), a = this.cast.get(who) || {}; Object.assign(a, { h, id: who, k: 0 }); h.root.visible = false; this.cast.set(who, a); world.addDynamic(h.root); if (a.want) this.enter(...a.want); await h.ready; if (this.job !== job) return; } })().catch(e => console.warn('podium', e));
    this.words(); this.update(0);
  }
  /** What the interface needs to know; the clock is the match's, so everybody sees the same thing at the same time. */
  words() {
    const { session: s, ui } = this.G, m = s.m, L = this.list, w = m.C?.[0] ?? L[0]?.[P.ID], tie = L[1] && L[1][P.PTS] === L[0][P.PTS]; this.t = (s.now() - m.a) / 1000; this.a0 = m.a;
    ui.screen('podium', { at: performance.now() - this.t * 1000, T: this.T, rows: L.map(r => ({ id: r[P.ID], name: r[P.NAME], me: r[P.ID] === s.id, total: r[P.PTS], king: r[P.ID] === w })), awards: this.titles.map(a => ({ title: AWARDS[a.i][0], why: AWARDS[a.i][1], name: s.name(a.id), me: a.id === s.id, pts: SCORE.award })), crown: m.C ? { name: s.name(w), me: w === s.id, times: m.C[1], tie, lead: L[1] ? L[0][P.PTS] - L[1][P.PTS] : 0 } : null, canRematch: s.isHost, earn: this.G.earned || null });
  }
  /** Somebody appears in a puff of smoke. */
  enter(id, spot, clip, late, stay) {
    if (!id) return; const a = this.cast.get(id); if (!a?.h) { this.cast.set(id, { want: [id, spot, clip, true, stay] }); return; } const p = this.at(spot), h = a.h; if (a.spot && a.spot !== spot) this.smoke(a.spot, late); a.spot = spot; a.stay = !!stay; h.root.position.set(p.x, p.y, p.z); h.root.rotation.y = Math.PI * 0.25 + ({ left: 0.24, right: -0.24, second: 0.2, third: -0.2 }[spot] || 0); h.root.visible = true; h.play(clip, { fade: 0 }); if (clip === 'cry') h.setFace?.('cry'); this.smoke(spot, late);
  }
  leave(id, spot) { const a = id && this.cast.get(id); if (!a?.h || !a.spot || a.stay || (spot && a.spot !== spot)) { if (a?.want && !a.h) a.want = null; return; } this.smoke(a.spot); a.spot = null; a.h.root.visible = false; }
  smoke(spot, late) { if (late) return; const p = this.at(spot), { fx } = this.G.world; for (let i = 0; i < 4; i++) fx.puff({ x: p.x + rnd(-0.2, 0.2), y: p.y + 0.3 + i * 0.4, z: p.z + rnd(-0.2, 0.2) }, { size: 0.75, color: [0.62, 0.6, 0.56], seconds: 1 }); }
  /** The crown comes down from where crowns come from. */
  coronation(id, late) { const a = this.cast.get(id); if (!a?.h) return; const o = toy('crown', m => this.G.world.patchMaterial(m)); this.crown = { o, t: late ? 9 : -0.55 }; a.h.wear(o, HATS.crown); a.crowned = true; }
  cannons() { const { fx } = this.G.world; for (const s of [-1, 1]) { const x = HOME.x + (s * 2.1 + 0.9) * S45, z = HOME.z + (0.9 - s * 2.1) * S45, y = this.G.map.heightAt(x, z) + 0.4; for (let i = 0; i < 3; i++) fx.confetti({ x, y: y + i * 0.3, z }, 34, PARTY, 1.5 + i * 0.35); } }
  /** One pair of lamps that swing from one to the other, or one that stays. */
  lamp(spot, k) {
    let l = this.lamps.get(spot); if (!l && k < 0.01) return; const { world, map } = this.G; if (!l) { const p = this.at(spot); this.lamps.set(spot, l = makeLamp(p, map, SPOT[spot][2] ? null : 0.95)); } if (k > 0.01) { l.k.value = k; if (!l.o.parent) world.addDynamic(l.o); } else if (l.o.parent) world.removeDynamic(l.o);
  }
  update(dt) {
    if (!this.on) return; const { session: s, map, audio, world } = this.G, m = s.m, T = this.T, t = this.t = (s.now() - m.a) / 1000, q = this.cues; if (m.a !== this.a0) this.words(); while (q.length) { let k = 0; for (let i = 1; i < q.length; i++) if (q[i][0] < q[k][0]) k = i; if (q[k][0] > t) break; const [at, f] = q.splice(k, 1)[0]; f(t - at > 1); } // cues are few; the earliest first
    const won = t >= T.winner, w = t - T.winner; this.dark += ((won ? 0 : 1) - this.dark) * (1 - Math.exp(-dt * (won ? 6 : 1.8))); this.flash = Math.max(0, this.flash - dt * 2.6);
    // light: on whoever is talked about; before the winner it cannot make up its mind, faster and faster
    const lit = {}; for (const a of this.cast.values()) if (a.spot) lit[a.spot] = 1; if (!won && t >= T.duel) { const u = clamp((t - T.duel) / (T.winner - T.duel)), ph = 2.2 * (t - T.duel) + 7 * u ** 3 * (T.winner - T.duel) * 0.6, a = Math.sin(ph * 1.6), hold = u > 0.93; lit.left = hold ? 0.12 : clamp(0.5 + a * 1.4, 0.12, 1); lit.right = hold ? 0.12 : clamp(0.5 - a * 1.4, 0.12, 1); this.roll?.rate(0.9 + u * 0.45); this.roll?.gain?.(0.5 + u * 0.7); }
    if (won) for (const k in lit) lit[k] = k === 'first' ? Math.max(0, 1 - w / 9) : 0; for (const k in SPOT) this.lamp(k, (lit[k] || 0) * (won ? 0.8 : 1) * clamp(this.dark * 1.3 + (won ? 0.4 : 0)));
    for (const a of this.cast.values()) { if (!a.h || !a.spot) continue; a.h.update(dt); const k = (lit[a.spot] || 0) * (won ? 0.55 : 1); a.k += (k - a.k) * (1 - Math.exp(-dt * 14)); a.h.lamp?.(this.v.set(0.45, 0.78, 0.45).normalize(), a.k * 5.2); }
    if (this.crown) { const c = this.crown; c.t += dt; const a = this.cast.get(this.star), y = c.t < 0 ? 2.4 * (c.t / 0.55) ** 2 : 0.16 * Math.abs(Math.sin(c.t * 9)) * Math.exp(-c.t * 5); if (c.y0 === undefined && c.o.parent) c.y0 = c.o.position.y; if (c.y0 !== undefined) { c.o.position.y = c.y0 + y; if (c.t >= 0 && !c.rang) { c.rang = true; if (c.t < 1) audio.play('jingle', { gain: 1.2 }); } } else if (a?.h) a.h.wear(c.o, HATS.crown); }
    if (won && w < 11 && (this.boomAt -= dt) < 0) { this.boomAt = rnd(0.45, 1.1); this.firework(); if (Math.random() < 0.6) { const x = HOME.x + rnd(-1.6, 1.6), z = HOME.z + rnd(-1.6, 1.6); world.fx.confetti({ x, y: map.heightAt(x, z) + 3.4, z }, 14, PARTY, 0.35); } }
    this.camera(t, w); return true;
  }
  firework() { const { world, audio } = this.G, a = rnd(-0.55, 0.55), d = rnd(16, 30), x = HOME.x - d * (S45 * Math.cos(a) - S45 * Math.sin(a)), z = HOME.z - d * (S45 * Math.cos(a) + S45 * Math.sin(a)), y = this.G.map.heightAt(x, z) + rnd(11, 19); world.fx.firework?.({ x, y, z }, SKY[Math.random() * SKY.length | 0]); audio.play('explosion', { at: { x, y, z }, gain: 0.3, rate: rnd(1.5, 2.1), delay: 0.08 }); }
  camera(t, w) {
    const { map } = this.G, T = this.T, tall = innerWidth < innerHeight, y0 = map.heightAt(HOME.x, HOME.z), duel = clamp((t - T.duel + 0.3) / 0.6), u = clamp((t - T.duel) / Math.max(0.1, T.winner - T.duel)), won = w >= 0; let a = Math.PI * 0.25, d = 4.7, h = 1.55, ty = 1.42, fov = 40, side = tall ? 0 : 0.3;
    if (won) { const k = 1 - Math.exp(-w * 1.6); a += Math.sin(w * 0.22) * 0.3; d = 4.3 + k * 1.1; h = 1.5 - k * 0.75; ty = 1.45 + k * 0.05; fov = 42; side = tall ? 0 : 0.26; } else if (duel > 0 && t >= T.duel - 0.3) { const e = ease(duel); a += Math.sin(t * 0.5) * 0.05; d = 4.7 - e * 0.1 - u * u * 0.95; h = 1.5; ty = 1.42 - e * 0.32 + u * 0.12; side = tall ? 0 : 0.3 - e * 0.04; } else a += Math.sin(t * 0.4) * 0.08;
    const shake = won ? Math.exp(-w * 7) * 0.03 : 0; this.G.look(HOME.x + Math.sin(a) * d + rnd(-shake, shake), y0 + h + rnd(-shake, shake), HOME.z + Math.cos(a) * d, HOME.x, y0 + ty, HOME.z, fov, side); const o = this.G.opts; o.exposure = 1 - this.dark * 0.66; o.vignette = 0.25 + this.dark * 0.4; o.saturation = 1 - this.dark * 0.15; if (this.flash > 0.01) o.tint = { r: 1, g: 0.97, b: 0.88, a: this.flash * 0.6 };
  }
}

const VERT = 'varying vec3 vW, vN; varying vec2 vU; void main() { vU = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
/** A cone of light in the haze and, on open ground, the spot it makes. Drawn on top, like the dust. */
export function makeLamp(p, map, spot) {
  const k = { value: 0 }, add = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide, uniforms: { uK: k } }, o = new THREE.Group(), cone = new THREE.Mesh(CONE ||= new THREE.CylinderGeometry(0.16, 0.92, 7, 40, 1, true), new THREE.ShaderMaterial({ ...add, vertexShader: VERT, fragmentShader: 'varying vec3 vW, vN; varying vec2 vU; uniform float uK; void main() { float e = abs(dot(normalize(vN), normalize(cameraPosition - vW))), a = pow(e, 1.7) * smoothstep(1., .72, vU.y) * mix(.45, 1., vU.y) * smoothstep(0., .06, vU.y); gl_FragColor = vec4(vec3(1., .93, .78) * a * uK * .42, 0.); }' }));
  cone.position.set(p.x + 0.1, p.y + 3.5, p.z + 0.1); cone.frustumCulled = false; cone.renderOrder = 995; cone.userData.noShadow = true; o.add(cone); o.userData.noShadow = true;
  if (spot) { const R = 10, S = 36, P = [p.x, map.heightAt(p.x, p.z) + 0.05, p.z], U = [0, 0], I = []; for (let r = 1; r <= R; r++) for (let j = 0; j < S; j++) { const a = j / S * Math.PI * 2, q = r / R * spot * 1.25, x = p.x + Math.cos(a) * q, z = p.z + Math.sin(a) * q; P.push(x, map.heightAt(x, z) + 0.05, z); U.push(r / R, 0); const c = 1 + (r - 1) * S + j, d = 1 + (r - 1) * S + (j + 1) % S; if (r === 1) I.push(0, d, c); else I.push(c - S, d - S, c, d - S, d, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const disc = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...add, vertexShader: VERT, fragmentShader: 'varying vec2 vU; uniform float uK; void main() { gl_FragColor = vec4(vec3(1., .92, .74) * smoothstep(1., .62, vU.x) * uK * .30, 0.); }' })); disc.frustumCulled = false; disc.renderOrder = 994; disc.userData.noShadow = true; o.add(disc); }
  return { o, k };
}
let CONE = null;
