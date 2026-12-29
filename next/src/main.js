// Hunt and Shoot - start here. Loads the forest, runs the frame loop and moves everybody from the title screen to the podium.
import * as THREE from 'three';
import { createUI } from './ui/ui.js';
import { resultText, resultMany } from './ui/copy.js';
import { loadMap } from './world/map.js';
import { createWorld } from './world/world.js';
import { createPipeline } from './world/pipeline.js';
import { loadAnimal } from './animals/model.js';
import { SPECIES, PART } from './animals/species.js';
import { createBulletCam } from './sniper/bulletcam.js';
import { buildNest, buildRemoteSniper } from './sniper/nest.js';
import { preloadSniper } from './sniper/view.js';
import { simFor, SHOT_FIELDS } from './sniper/ballistics.js';
import { Gear } from './core/gear.js';
import { silentAudio, silentMic } from './core/silent.js';
import { readCode, writeCode, isHosted } from './net/net.js';
import { PHASE, DEFAULTS, ACT, LAG } from './core/config.js';
import { P, ST, D, AWARDS, dealAugments, isPrey, huntedAt, speciesOf, living, riflesFor } from './core/match.js';
import { KITS, KIT_BY_ID } from './core/kits.js';
import { AUGMENT_BY_ID } from './core/augments.js';
import { voiceOf } from './core/curses.js';
import { Session, connect } from './core/session.js';
import { Stage } from './core/stage.js';
import { Input } from './core/input.js';
import { SniperPlay } from './core/sniperplay.js';
import { PreyPlay } from './core/preyplay.js';
import { GulagPlay } from './core/gulagplay.js';
import { Bets } from './core/bets.js';
import { Show } from './core/show.js';
import { kingOf, hatOf, outfit, gunOf, shotOf } from './core/outfit.js';
import { cleanWear } from './shop/items.js';
import { skinTime } from './shop/skins.js';
import { Wildlife } from './bots/wildlife.js';
import { Shop } from './shop/shop.js';
import * as stats from './core/stats.js';

const Q = new URLSearchParams(location.search), canvas = document.getElementById('view');
const G = window.G = { session: null, focus: { x: 0, y: 0, z: 0, r: 20 }, opts: {}, finalCam: false, micOn: false, quality: 'high', time: 0, frames: 0 };
const store = { get(k) { try { return JSON.parse(sessionStorage.getItem('fairgame.' + k)); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem('fairgame.' + k, JSON.stringify(v)); } catch { /* private window */ } } };

const ui = G.ui = createUI(document.getElementById('ui'), { on });
const say = (progress, label) => ui.screen('loading', { progress, label });

// ---- start ---------------------------------------------------------------------------------------------------------------------------
async function boot() {
  try { const a = new URLSearchParams(location.search); if (a.has('code') || a.has('error')) { const h = JSON.parse(sessionStorage.getItem('fg-signing-in') || 'null'); if (h?.hash) history.replaceState(null, '', location.pathname + location.search + h.hash); } } catch { /* nothing to come back to */ } // back from signing in: the lobby again
  say(0.02, 'Waking up the forest'); let createAudio = silentAudio, createMic = silentMic; try { [{ createAudio }, { createMic }] = await Promise.all([import('./audio/audio.js'), import('./audio/mic.js')]); } catch (e) { console.warn('no sound', e); } G.audio = createAudio(); G.mic = createMic({ onSyllable: s => { if (G.role === 'prey') G.prey.speak(s.loud, s.pitch); else if (micBusy()) micHeard(); }, onLevel: (l, t) => { micPeak = Math.max(micPeak, l); ui.mic(l, t); } });
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' }); } catch { ui.screen('waiting', { title: 'This browser cannot draw the forest', sub: 'Hunt and Shoot needs WebGL 2. Try a recent Chrome, Edge, Firefox or Safari, with hardware acceleration switched on.' }); stats.failed('webgl'); return; } G.renderer = renderer; renderer.info.autoReset = false; G.camera = new THREE.PerspectiveCamera(50, 1, 0.08, 900);
  G.quality = Q.get('q') || (ui.values().quality !== 'auto' ? ui.values().quality : guess(renderer)); G.map = await loadMap('assets/map/hollow.json'); say(0.08, 'Planting trees'); G.pipeline = createPipeline(renderer, { quality: G.quality }); resize();
  G.world = await createWorld({ renderer, map: G.map, quality: G.quality, onProgress: (f, l) => say(0.08 + f * 0.8, l || 'Planting trees') }); for (const n of G.map.nests) { const o = buildNest({ patchMaterial: m => G.world.patchMaterial(m), seed: n.id + 1 }); o.position.set(n.x, n.y, n.z); o.rotation.y = n.yaw; G.world.addDynamic(o, { still: true }); }
  say(0.92, 'Loading the rifles'); await Promise.race([preloadSniper(), new Promise(r => setTimeout(r, 6000))]).catch(() => {}); G.input = new Input(canvas); G.input.onUnlock = () => { if (G.input.active && !ui.needsMouse && G.session) ui.settings(true); };
  G.goSolo = () => on('solo', { name: ui.values().name }); G.stage = new Stage({ world: G.world, map: G.map, loadAnimal, quality: G.quality, buildRemoteSniper, audio: G.audio, camera: G.camera }); G.stage.onImpact = (p, d) => { if (G.role === 'prey' && d < 9) G.prey.shake = Math.min(0.8, G.prey.shake + 0.35 * (1 - d / 9)); }; G.cam = createBulletCam({ world: G.world, pipeline: G.pipeline, camera: G.camera, audio: G.audio, ui, renderer }); G.sniper = new SniperPlay(G); G.prey = new PreyPlay(G); G.gulag = new GulagPlay(G); G.bets = new Bets(G); G.show = new Show(G); G.look = look; G.shop = new Shop(G, { back: () => { if (G.session) lobbyUi(); else title(); } }); G.gear = new Gear(G); G.stage.pranks = G.gear.pranks; volumes(); menuScene(); addEventListener('resize', resize);
  requestAnimationFrame(frame); const back = store.get('in'); title(); if (Q.has('solo')) { G.micState = 'none'; on('solo', { name: 'Tester' }); } else if (back && back.code && back.code === readCode() && Date.now() - back.at < 90000) on('join', { code: back.code, name: back.name }); window.__ready = true; stats.loaded(); G.shop.arrive(ui.toast); if (stats.note) ui.toast(stats.note, 4);
}
/** First guess for the picture quality; the frame rate corrects it later. */
function guess(r) { const gl = r.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'), n = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''); if (/swiftshader|llvmpipe|software|basic render/i.test(n)) return 'low'; if (/intel.*(hd|uhd)|iris(?! xe)|mali|adreno|powervr/i.test(n)) return 'low'; if (/rtx|radeon rx [67]|apple m[2-9]|m1 (pro|max|ultra)/i.test(n)) return 'high'; return 'medium'; }
/** How many pixels the forest is drawn with: in all, not per window, so it looks as good in a small window as in full screen. Scope, crosshair and grain always get the full resolution of the screen. */
const PIXELS = { low: 1.35e6, medium: 2.4e6, high: 4.6e6, ultra: 7.5e6 }, FINEST = { low: 1.3, medium: 1.7, high: 2, ultra: 2.25 }, CRISP = { low: 1.25, medium: 1.5, high: 2, ultra: 2 };
function resize() { const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), q = PIXELS[G.quality] ? G.quality : 'high'; G.scale ||= 1; const fine = Math.max(0.35, Math.min(FINEST[q], Math.sqrt(PIXELS[q] / (w * h))) * G.scale); G.pipeline.setSize(w, h, Math.min(devicePixelRatio || 1, CRISP[q]), fine); G.camera.aspect = w / h; G.camera.updateProjectionMatrix(); if (G.stage) G.stage.pixels = h * fine; pace.skip = 8; }
/** The slider follows the ear, not the voltage: half way down sounds half as loud. */
function volumes() { const v = ui.values(); G.audio.setVolume({ master: v.muted ? 0 : v.master ** 2, effects: v.effects, music: v.music }); G.mic.setSensitivity(v.mic); G.sniper?.sens(); }

// ---- title and lobby --------------------------------------------------------------------------------------------------------------------
function title(note) { G.shop.close(true); G.shop.trial = null; G.input.active = false; G.input.release(); ui.hud(null); ui.caption(null); ui.screen('title', { code: readCode() || undefined, note, busy: false, acorns: G.shop.acorns }); G.audio.music('menu', 1); G.audio.ambience('forest'); }
function menuScene() { G.role = null; G.show.clear(); G.stage.clear(); G.gear.clear(); G.menu = { wild: new Wildlife({ map: G.map, like: ['deer', 'fox', 'rabbit', 'boar'], n: 4 }), t: 0, shot: 0 }; }
/** A relay for players whose networks do not allow direct connections: <meta name="game-server" content="wss://host/ws">. Empty: none. Knock early, it may be asleep. */
const SERVER = document.querySelector('meta[name="game-server"]')?.content || undefined; if (SERVER) fetch(SERVER.replace(/^ws/, 'http').replace(/\/ws$/, '/healthz'), { mode: 'no-cors', cache: 'no-store' }).catch(() => {});
async function join(kind, code, name, create) {
  G.guest = kind === 'auto' && !!code && !create;
  ui.screen('title', { busy: true, note: '' }); G.audio.unlock(); try { const net = await connect({ kind, code, name, create, server: SERVER, relays: location.hostname === 'localhost' ? Q.get('relays')?.split(',') : undefined, /* tests bring their own meeting point */ onStatus: s => { if (s.state === 'connecting') ui.screen('title', { note: s.detail || '' }); } }); if (net.kind !== 'solo') { writeCode(net.code); store.set('in', { code: net.code, name, at: Date.now() }); }
    let look = 0; for (const ch of net.id) look = (look * 31 + ch.charCodeAt(0)) >>> 0; G.session = new Session({ net, map: G.map, look: look % 8, settings: G.rules || {}, on: { event: onEvent, phase: onPhase, status: s => { if (s.state === 'reconnecting') ui.toast('Connection lost, trying again', 3); lobbyUi(); }, join: p => { if (G.session?.m?.ph !== PHASE.LOBBY) ui.feed({ kind: 'player', text: `${p.state.name || 'Somebody'} joined` }); lobbyUi(); }, leave: p => { ui.feed({ kind: 'player', text: `${p.state.name || 'Somebody'} left` }); lobbyUi(); }, host: () => { if (G.session.key) ui.toast('You are running the match now', 2.5); } } }); G.input.active = false; G.autoStart = kind === 'solo'; G.status = net.status; const s = G.session; G.shop.tell(); if (micDone()) net.set({ mic: G.micState }); else if (kind === 'solo') askMic(true); else autoMic(); stats.joined(net.kind, G.guest, () => G.session !== s ? null : [...net.peers.values()].filter(p => p.online !== false).length < 2); lobbyUi();
  } catch (e) { console.warn(e); stats.failed('spojeni', e.code || e.message); title(e.message || 'Could not connect'); }
}
let lobbyAt = 0;
function lobbyUi() {
  const s = G.session, m = s?.m; if (!s || !m || m.ph !== PHASE.LOBBY || G.shop.on) return; if (m.o?.gulag !== false) G.gulag.load(); /* there is time now */ const link = s.net.kind === 'solo' ? undefined : location.href.split('#')[0] + '#' + s.net.code; if (G.autoStart && s.host && micsReady()) { G.autoStart = false; s.host.start(); return; }
  ui.screen('lobby', { code: s.net.code, link, players: [...s.net.peers.values()].filter(p => p.online !== false).map(p => ({ id: p.id, name: p.state.name || 'Hunter', me: p.me, host: p.id === s.net.hostId, ready: !!p.state.ready || p.id === s.net.hostId, look: p.state.look | 0, mic: p.state.mic || '', king: kingOf(m) === p.id ? m.C[1] : 0, wear: cleanWear(p.state.wear) })), settings: { ...DEFAULTS, ...m.o }, canEdit: s.isHost, acorns: G.shop.acorns, mic: G.micState || 'off', micLive: !!G.mic?.active, netKind: s.net.kind, status: G.guest && s.net.kind === 'p2p' && s.net.peers.size < 2 ? 'nobody' : s.net.status }); }
function leave() { G.input.active = false; G.input.release(); ui.settings(false); endRound(); G.gulag.reset(); const s = G.session; G.session = null; s?.leave(); store.set('in', null); try { history.replaceState(null, '', location.pathname + location.search); } catch { /* sandboxed */ } G.mic.stop(); if (!micDone()) G.micState = 'off'; menuScene(); title(); }

// ---- microphone ---------------------------------------------------------------------------------------------------------------------------
// The animal needs a voice, so the match does not start before everybody has one that works (or says that there is none: then the animal talks by itself, a lot).
// G.micState: off | asking | check (it is on and waits for a sound) | silent (it is on but hears nothing) | ok | none | denied | missing | unavailable
let micPeak = 0, micAt = 0, micTimer = 0;
const micBusy = () => G.micState === 'check' || G.micState === 'silent', micDone = () => G.micState === 'ok' || G.micState === 'none';
/** Has everybody who is here done something about it? */
const micsReady = () => { const s = G.session; return !s || s.m?.o?.voice === false || [...s.net.peers.values()].every(p => p.online === false || !!p.state.mic); };
function micIs(state) { G.micState = state; G.micOn = state === 'ok'; G.session?.net.set({ mic: micDone() ? state : null }); if (G.session) store.set('in', { code: G.session.net.code, name: ui.values().name, at: Date.now() }); lobbyUi(); }
/** Switch it on. quick: a microphone that is on is good enough, nobody has to say moo. */
async function askMic(quick) {
  if (G.micState === 'asking' || micBusy()) return; micIs('asking'); let r = await G.mic.start(); if (r === 'unavailable') { await new Promise(f => setTimeout(f, 700)); r = await G.mic.start(); } /* somebody else had it for a moment */ if (G.micState !== 'asking') return; stats.microphone(r === 'on'); if (r !== 'on') { micIs(r); return; } if (quick) { micIs('ok'); return; } micPeak = 0; micAt = performance.now(); micIs('check'); clearInterval(micTimer);
  micTimer = setInterval(() => { if (!micBusy()) { clearInterval(micTimer); return; } if (performance.now() - micAt < 9000) return; if (micPeak > 0.02) micHeard(); /* it hears the room: good enough */ else if (G.micState === 'check') micIs('silent'); }, 500);
}
/** Somebody said something. That is all we wanted to know. */
function micHeard() { micIs('ok'); const v = ['cow', 'goat', 'donkey', 'chicken', 'pig', 'elephant'][Math.random() * 6 | 0]; G.audio.animal(v, { at: null, loud: 0.8, pitch: 1, kind: 'talk' }); ui.toast(`That was ${v === 'elephant' ? 'an' : 'a'} ${v}. You are in`, 2.4); setTimeout(() => { if (G.role !== 'prey' && !micBusy()) { G.mic.stop(); lobbyUi(); } }, 3500); }
/** Allowed before? Then there is no question to answer, only something to say. */
async function autoMic() { try { const p = await navigator.permissions.query({ name: 'microphone' }); if (p.state === 'granted' && navigator.userActivation?.hasBeenActive !== false && G.session && (G.micState || 'off') === 'off' && G.session.m?.o?.voice !== false) askMic(); } catch { /* the browser does not tell */ } }

/** Clicks and keys from the interface. */
function on(e, p = {}) {
  const s = G.session, m = s?.m; G.audio?.unlock(); if (G.shop?.event(e, p)) return; switch (e) {
    case 'sfx': G.audio?.play(p.name === 'shot' ? 'rifleFar' : p.name); break; case 'solo': join('solo', '', p.name); break; case 'friends': join('auto', '', p.name, true); break; case 'join': join('auto', p.code, p.name); break;
    case 'ready': s?.net.set({ ready: p.ready }); lobbyUi(); break; case 'setting': if (s?.host) { s.host.settings({ [p.key]: p.value }); lobbyUi(); } break; case 'mic': if (p.none) micIs('none'); else askMic(); break; case 'start': if (s?.host && micsReady()) s.host.start(); break;
    case 'bet': G.bets.place(p.duel, p.side); break;
    case 'animal': s?.send('pick', p.index); if (m?.o.voice && !micDone()) askMic(true); /* came in while the match was running */ break; case 'kit': store.set('kit', p.id); s?.send('kit', p.id, 1); stats.kit(p.id); break; case 'augment': chooseAugment(p.id); break; case 'reroll': if (G.rolls > 0) { G.rolls--; G.deal = dealAugments(s.me, m.r, Math.random, m); ui.screen('pickAugment', { options: G.deal, rerolls: G.rolls }); G.audio.play('cardDeal'); } break;
    case 'rematch': if (s?.host) { if (micsReady()) s.host.start(); else { s.host.lobby(); ui.toast('Somebody still has to turn on a microphone', 3); } } break; case 'lobby': if (s?.host) s.host.lobby(); break; case 'leave': leave(); break; case 'resume': if (G.input.active && !ui.needsMouse) G.input.lock(); break; case 'settings': volumes(); if (p.key === 'quality') quality(p.value === 'auto' ? guess(G.renderer) : p.value); if (p.key === 'name') s?.net.set({ name: p.value }); break;
  }
}
async function quality(q) { if (q === G.quality) return; G.quality = q; G.pipeline.setQuality(q); G.stage.quality = q; ui.toast('Replanting the forest', 2); await G.world.setQuality(q); resize(); }

// ---- the round --------------------------------------------------------------------------------------------------------------------------
function endRound() { G.bets.reset(); if (G.cam.active || G.cam.waiting) G.cam.skip(); G.finalCam = false; G.prey.end(); G.sniper.end(); ui.caption(null); G.role = null; G.audio.music('off'); G.session?.clearRole(); }
function chooseAugment(id, auto) { const s = G.session; if (!s || G.chosen === s.m.r) return; G.chosen = s.m.r; s.send('aug', id); if (!auto) stats.augment(id); ui.screen('pickAugment', { chosen: id }); }
/** "Ann", "Ann and Bob", "Ann, Bob and Cid" */
const names = L => L.length < 2 ? L[0] || '' : L.slice(0, -1).join(', ') + ' and ' + L.at(-1);
const left = () => Math.max(0, (G.session.m.z - G.session.now()) / 1000);

function onPhase(m, before) {
  const s = G.session, me = s.me, idsOf = L => (L || []).map(i => SPECIES[i].id), at = huntedAt(m, s.id), who = names((m.Y || []).map(id => s.name(id))); G.input.active = false; if (m.ph !== PHASE.LOBBY) G.shop.close(true); stats.phase(s, m, { frame: G.frameMs, quality: G.quality }); if (m.ph !== PHASE.PODIUM) G.show.clear();
  if (m.ph === PHASE.LOBBY) { endRound(); G.gulag.reset(); if (!G.menu) menuScene(); G.input.release(); ui.hud(null); ui.screen(null); G.audio.music('menu', 0.7); G.audio.ambience('forest'); lobbyUi(); return; }
  if (m.ph === PHASE.KIT) { endRound(); G.gulag.reset(); G.menu ||= { wild: null, t: 0, shot: 0 }; G.stage.clear(); G.gear.clear(); if (m.o.gulag) G.gulag.load(); G.audio.preload?.(['kit', 'fun']); ui.hud(null); ui.screen(null); G.audio.music('off'); G.audio.ambience('forest'); G.input.release(); if (!me) return; const old = store.get('kit'); if (KIT_BY_ID[old]) s.send('kit', old, 0); ui.screen('pickKit', { options: KITS.map(k => k.id), last: old, seconds: left() }); return; }
  if (m.ph === PHASE.PICK) {
    endRound(); G.gulag.reset(); G.menu = null; G.stage.clear(); { const soon = at >= 0 ? m.OO[at] : m.Y.length < 3 ? m.OO.flat() : []; G.stage.preload(idsOf(soon)); for (const i of soon) G.audio.preload?.(SPECIES[i].voice); } if (m.o.gulag) G.gulag.load(); G.sniper.forget(); G.gear.clear(); G.shown = null; G.gone = 0; ui.hud(null); ui.screen(null); G.audio.music('off'); G.audio.ambience('forest'); G.audio.play('cardDeal'); if (!me) return; const snipers = riflesFor(m); G.input.release();
    if (at >= 0) { G.role = 'prey'; ui.screen('pickAnimal', { options: idsOf(m.OO[at]), seconds: left(), snipers }); } else { G.role = 'sniper'; G.sniper.begin(); if (m.o.augments) { G.rolls = 1; G.deal = dealAugments(me, m.r, Math.random, m); ui.screen('pickAugment', { options: G.deal, owned: me[P.AUG], rerolls: G.rolls, seconds: left(), prey: who, many: m.Y.length, species: idsOf(m.OO.flat()) }); } else ui.screen('waiting', { title: m.Y.length > 1 ? `${who} are choosing their animals` : `${who} is choosing an animal`, seconds: left() }); }
  }
  if (m.ph === PHASE.HIDE) { species(m); if (G.role === 'sniper') { if (m.o.augments && G.chosen !== m.r && G.deal) chooseAugment(G.deal[0], true); G.audio.play('hideStart'); } phaseUi(); }
  if (m.ph === PHASE.HUNT) { species(m); G.audio.play('go'); G.audio.music('tension', 0.25); phaseUi(); }
  if (m.ph === PHASE.SHOWDOWN || m.ph === PHASE.RESULT) { G.audio.music('off'); G.input.active = G.gulag.active; if (!G.gulag.active) { ui.hud(null); ui.screen(null); } if (m.K && G.shown !== m.id + ':' + m.r) { G.shown = m.id + ':' + m.r; finalCam(m.K); } if (m.ph === PHASE.RESULT && !G.finalCam && !G.gulag.active) result(); /* after a duel gulagplay.js shows it, when the winner has celebrated */ }
  if (m.ph === PHASE.PODIUM) { if (!G.show.on) { endRound(); G.gulag.reset(); G.input.release(); ui.hud(null); G.audio.music('off'); G.audio.ambience('forest'); G.earned = G.shop.finish(m, s.id); } G.show.begin(); }
}
/** The species are known: get the animals ready, for me or against me. */
function species(m) { const s = G.session, S = G.stage; S.setPreys(m.Y.map((id, i) => ({ owner: id, id: SPECIES[m.SP[i]]?.id })).filter(p => p.id)); if (!G.role && s.me) { G.role = isPrey(m, s.id) ? 'prey' : 'sniper'; if (G.role === 'sniper') G.sniper.begin(); } if (G.role === 'prey') { S.focusId = s.id; const sp = speciesOf(m, s.id); if (sp && !G.prey.ctl && living(m).includes(s.id)) G.prey.begin(sp); } }
/** Overlay that belongs to the moment and to my role. */
function phaseUi() {
  const s = G.session, m = s.m, me = s.me; if (!me) return; G.input.active = true; if (me[P.ST] === ST.BENCH || (isPrey(m, s.id) && !living(m).includes(s.id))) return bench(); if (G.role === 'prey') { ui.screen(null); G.input.lock(); return; } if (m.ph === PHASE.HIDE) { ui.screen('blindfold', { seconds: left(), prey: names(m.Y.map(id => s.name(id))), many: m.Y.length, hunters: m.P.filter(r => r[P.ST] === ST.HUNT).map(r => r[P.NAME]), species: m.OO.flat().map(i => SPECIES[i].id) }); G.input.lock(); } else { ui.screen(null); G.input.lock(); } }
G.phaseUi = phaseUi;
/** Lost the duel, or shot while others still run: watch. */
function bench() { G.role = 'bench'; G.sniper.end(); G.watch = 0; G.input.active = true; ui.hud(null); benchUi(); }
G.bench = bench; G.result = () => result();
/** Who can be watched: the animals that still run, then the rifles. */
const watchable = m => [...living(m).filter(id => id !== G.session.id), ...m.P.filter(r => r[P.ST] === ST.HUNT).map(r => r[P.ID])];
function benchUi() { const s = G.session, m = s.m, c = watchable(m), i = huntedAt(m, s.id), sp = speciesOf(m, s.id); G.watching = c[G.watch % Math.max(1, c.length)]; ui.screen('benched', { reason: i >= 0 ? `Your ${sp?.name.toLowerCase() || 'animal'} lasted ${Math.round(Math.max(0, m.T[i]))} seconds` : 'You lost the duel in the gulag', title: i >= 0 ? 'You are out. They are not' : undefined, seconds: left(), watching: G.watching && s.name(G.watching), canSwitch: c.length > 1 }); }

function result() {
  const s = G.session, m = s.m; if (!m?.S || m.ph !== PHASE.RESULT) return; const [secs, whys, list, next] = m.S, one = m.Y.length === 1, sp = m.Y.map((id, i) => SPECIES[m.SP[i]]), by = m.K ? s.name(m.K[0]) : null, duel = id => m.D.find(d => d[D.A] === id || d[D.B] === id);
  const T = one && (whys[0] === 2 || !sp[0]) ? { title: `${s.name(m.Y[0])} had to go`, sub: 'Their queue popped. The animal is free.' } : one ? resultText({ species: sp[0], who: s.name(m.Y[0]), survived: secs[0], by: whys[0] === 1 ? by || 'Somebody' : null, seed: m.id + m.r }) : resultMany({ list: m.Y.map((id, i) => ({ who: s.name(id), species: sp[i], sec: secs[i], why: whys[i] })), by, seed: m.id + m.r });
  const rows = list.map(([id, delta, hits]) => { const r = m.P.find(r => r[P.ID] === id), d = duel(id), k = huntedAt(m, id); return { id, name: r?.[P.NAME] || '?', me: id === s.id, isBot: !!r?.[P.BOT], role: k >= 0 ? 'animal' : r?.[P.ST] === ST.BENCH ? 'gulag' : 'sniper', delta, total: r?.[P.PTS] || 0, note: k >= 0 ? `${Math.round(secs[k])} s as the ${sp[k]?.name.toLowerCase() || 'animal'}` : d && d[D.OVER] ? (d[D.WINNER] === id ? 'Won in the gulag' : 'Lost in the gulag') : hits ? `${hits} hit${hits > 1 ? 's' : ''}` : 'Fresh air' }; }).sort((a, b) => b.total - a.total || b.delta - a.delta), was = [...rows].sort((a, b) => (b.total - b.delta) - (a.total - a.delta)), top = rows[0]; let place = 0; rows.forEach((r, i) => { if (!i || r.total !== rows[i - 1].total) place = i + 1; r.place = place; r.move = m.r > 0 ? was.indexOf(r) - i : 0; r.king = kingOf(m) === r.id; });
  const mine = rows.find(r => r.me), gap = mine && top ? top.total - mine.total : 0, second = rows.find(r => r !== mine), race = !mine || rows.length < 2 ? '' : mine === top || !gap ? (second && second.total === mine.total ? `You and ${second.name} are level at the top` : `You lead by ${mine.total - (second?.total || 0)} points`) : `${gap} points behind ${top.name}`;
  ui.screen('result', { ...T, seconds: left(), race, rows, next: next?.length ? { name: names(next.map(id => id === s.id ? 'you' : s.name(id))), me: next.includes(s.id), many: next.length } : { last: true } }); G.audio.play(whys.includes(0) ? 'survived' : 'timeUp'); }

/** The last bullet again, slowly, for everybody. */
function finalCam(K) {
  const S = G.stage, rec = S.shots.get(K[0] + ':' + K[1]), slot = S.slot(K[4]), model = slot?.model, hist = slot?.hist || [], done = () => { G.finalCam = false; ui.caption(null); if (G.session?.m?.ph === PHASE.RESULT) result(); }; if (slot) S.focusId = K[4]; if (!rec || !model || !hist.length || G.gulag.active) return done(); rec.shot.skin = shotOf(G.session.m, rec.shot.by); rec.shot.hat = hatOf(G.session.m, rec.shot.by); rec.shot.cosmic = outfit(G.session.m, rec.shot.by)?.[1] === 'universe'; let sim = simFor(rec.shot, G.map); const t0 = rec.at, pose = t => S.poseAt(t0 + t * 1000, G.time, K[4]); if (hist[0].now > t0 + 50) return done();
  for (let t = 0; t < 4 && !sim.done; t += 1 / 90) { const st = pose(t); if (!st) break; sim.advance(t, [S.target('prey:' + K[4], 'prey', model, st)]); } sim = sim.best || sim; /* of a handful of bullets show the one that did it */ if (!sim.result) return done(); const r = sim.result; if (!r.hit && r.miss) { const q = r.miss; r.hit = { targetId: 'prey:' + K[4], kind: 'prey', part: q.part, x: q.qx, y: q.qy, z: q.qz, nx: -rec.shot.d.x, ny: -rec.shot.d.y, nz: -rec.shot.d.z, t: q.t }; r.stop = null; r.miss = null; while (sim.path.length > 2 && sim.path.at(-1)[0] > q.t) sim.path.pop(); sim.path.push([q.t, q.qx, q.qy, q.qz]); sim.t = q.t; } if (!r.hit) return done(); if (PART[K[2]]?.kill || r.hit.part !== K[2]) r.hit = { ...r.hit, part: K[2] }; /* the animal knew best where it was hit */
  if (G.cam.active || G.cam.waiting) G.cam.skip(); G.finalCam = true; G.sniper.view?.setVisible(false); ui.hud(null); G.cam.play({ shot: rec.shot, sim, animal: model, poseAt: pose, final: true, preroll: 0, onDone: done }); }
/** What players did, in order, exactly once. */
function onEvent(from, type, a) {
  const s = G.session, m = s.m, S = G.stage, mine = from === s.id; switch (type) {
    case 'shot': { S.shotFrom(a, mine); if (!mine && gunOf(m, from) === 'cluck') { const n = G.map.nests[m.P.find(r => r[P.ID] === from)?.[P.NEST]]; if (n) setTimeout(() => G.audio.animal('chicken', { at: n.eye, loud: 1, pitch: 1.1 + Math.random() * 0.25, kind: 'hurt' }), 120); } const r = S.shots.get(a[1] + ':' + a[0]); if (r) { const late = Number.isFinite(a[SHOT_FIELDS]) ? Math.max(0, Math.min(800, s.now() - a[SHOT_FIELDS])) : 0; r.at = performance.now() - late - (s.mine ? LAG * 1000 : 0); } break; }
    case 'hit': if (s.mine && (a[9] ?? m.y) === s.id) G.prey.claimed(from, a); break;
    case 'ack': { const [by, , ok, why, hp, dead, took, part] = a, sp = speciesOf(m, from), Z = PART[part] || PART.body, q = S.slot(from); if (by === s.id) G.sniper.confirmed(ok, why, took, part, from); if (!sp) break; const n = m.Y.length > 1 ? `${s.name(from)} (${sp.name.toLowerCase()})` : sp.name.toLowerCase().replace(/^(?!someone)/, 'the '), where = Z.feed ? ' ' + Z.feed : ''; ui.feed({ kind: dead ? 'down' : ok ? part === 'head' || part === 'eye' ? 'head' : 'hit' : 'miss', who: s.name(by), me: by === s.id, text: dead ? `brought down ${n}${Z.kill ? ', ' + Z.feed.replace('in', 'right in') : ''}` : ok ? `hit ${n}${where}${took ? `, ${hp === 1 ? 'one more' : hp + ' more'} to go` : ''}` : Z.bounce ? `hit ${n}${where}. It bounced off` : `hit ${n}, no effect` }); if (why === 'crack' && q?.model) q.model.cracked = true; if (ok || dead) G.sniper.known.set(from, hp); if (ok && q?.state) { G.audio.animal(voiceOf(m, from, sp), { at: q.state, loud: 1, pitch: 1, kind: dead ? 'death' : 'hurt' }); G.world.scareBirds(q.state.x, q.state.z); } break; }
    case 'talk': { const st = S.slot(from)?.state || s.preyState(from), sp = speciesOf(m, from); if (!st || !sp) break; setTimeout(() => { G.audio.animal(voiceOf(m, from, sp), { at: { x: st.x, y: st.y + 0.5, z: st.z }, loud: a[0], pitch: a[1], kind: 'talk' }); }, a[2] || 0); if (G.role === 'sniper' && !a[2]) { G.sniper.heard(st.x, st.z, a[0]); if (a[0] > 0.75 && Math.random() < 0.25) G.world.scareBirds(st.x, st.z); } break; }
    case 'abil': { const [verb, x, z, r, sec, col] = a, y = G.map.heightAt(x, z), sp = speciesOf(m, from); if (verb === 'crows') { G.world.circleCrows(x, z, 5); G.audio.play('crows', { at: { x, y: y + 20, z } }); if (G.role === 'sniper') { G.sniper.heard(x, z, 0.9); if (G.crowsIn !== m.id + ':' + m.r) { G.crowsIn = m.id + ':' + m.r; ui.feed({ kind: 'wrong', text: 'Crows are circling over the animal' }); } } break; } if (verb === 'hic') { G.audio.animal(voiceOf(m, from, sp), { at: { x, y: y + 0.6, z }, loud: 1, pitch: 1.75, kind: 'hurt' }); if (G.role === 'sniper') G.sniper.heard(x, z, 0.9); break; } if (verb === 'cloud') G.world.fx.cloud(x, z, { color: col || 'dust', r, seconds: sec }); if (G.role === 'sniper') G.sniper.ability(verb, x, z, col, from); const at = { x, y: y + 0.6, z }, snd = { burrow: 'burrowIn', herd: 'herd', shell: 'shellIn', camo: 'camo', armor: 'armor', cloud: col === 'green' ? 'cloudGreen' : 'cloudDust', quake: 'landHeavy', mud: 'splash', rage: 'burrowIn', throw: 'jump', swing: 'climb', climb: 'climb', roll: 'roll', slide: 'slide', playdead: 'bodyFall' }[verb]; if (snd) G.audio.play(snd, { at }); if (verb === 'quake') { for (let i = 0; i < 9; i++) G.world.fx.puff({ x: x + Math.sin(i * 0.7) * 1.8, y: y + 0.3, z: z + Math.cos(i * 0.7) * 1.8 }, { size: 1.4, color: [0.34, 0.28, 0.2], seconds: 1.6 }); G.world.scareBirds(x, z); G.audio.play('explosion', { at, gain: 0.6, rate: 0.55 }); } if (verb === 'mud') for (let i = 0; i < 4; i++) G.world.fx.impact({ x: x + Math.sin(i * 1.57), y: y + 0.4, z: z + Math.cos(i * 1.57) }, { x: 0, y: 1, z: 0 }, 'mud'); if (verb === 'throw' && col) G.gear.rock(x, z, col); if (['roar', 'quake', 'mud', 'throw', 'rage', 'storm', 'herd', 'dazzle', 'spit', 'fly', 'dash', 'playdead'].includes(verb) && sp) G.audio.animal(voiceOf(m, from, sp), { at, loud: 1, pitch: 1, kind: 'ability' }); break; }
    case 'gear': G.gear.event(from, ...a); if (s.mine) G.prey.gear(a[0]); break;
    case 'pop': G.gear.pranks.pop(from, ...a); break;
    case 'photo': if (s.mine && a[0] === s.id && G.papped !== m.id + ':' + m.r) { G.papped = m.id + ':' + m.r; ui.toast('Somebody is taking pictures of you', 2.2); } break;
    case 'wrong': if (!mine) ui.feed({ kind: 'wrong', who: s.name(from), text: 'shot one of the copies' }); break; case 'duel': G.gulag.event(from, a); break;
    case 'dend': case 'gone': break;
  }
}

// ---- every frame --------------------------------------------------------------------------------------------------------------------------
let last = 0, samples = []; const burrowed = new Set(); const v3 = new THREE.Vector3(), V3 = new THREE.Vector3();
function frame(t) { requestAnimationFrame(frame); if (G.manual) return; step(Math.min(0.1, Math.max(0.001, (t - last) / 1000)), t); last = t; }
function step(dt, t = performance.now()) {
  G.time += dt; skinTime.value = G.time; G.frames++; const s = G.session, I = G.input, S = G.stage, m = s?.m; I.edge(dt); s?.tick(dt); G.bets.update(); if (I.pressed('Escape') && G.input.active && !I.locked && !ui.settingsOpen && !ui.needsMouse) ui.settings(true);
  if (G.gulag.active || (m && m.D?.length)) G.gulag.update(dt); if (G.gulag.active) { G.gulag.render(dt); I.flush(); watch(dt); return; }
  if (G.role !== 'prey' || G.finalCam || !G.prey.ctl) G.world.uniforms.uNear.value = 0; if (m && m.ph !== PHASE.LOBBY) inMatch(dt, m); else menu(dt); const c = G.camera, o = G.cam.active ? G.cam.opts : G.opts, f = G.cam.active ? G.cam.focus : G.focus; G.audio.listener(c.position, c.getWorldDirection(v3)); G.world.update(dt, c, f || G.focus); G.renderer.info.reset(); G.pipeline.render(G.world.scene, c, dt, o); I.flush(); watch(dt); if (t - lobbyAt > 700) { lobbyAt = t; if (m?.ph === PHASE.LOBBY) lobbyUi(); }
}
function inMatch(dt, m) {
  const s = G.session, S = G.stage; S.update(s, dt, G.time); S.crew(s, dt, G.role === 'bench' ? G.watching : S.hideId); G.gear.update(dt); const st = S.state; for (const q of S.slots.values()) { const b = q.state?.act === ACT.BURROW; if (b || burrowed.has(q.owner)) { if (b) burrowed.add(q.owner); else burrowed.delete(q.owner); G.world.fx.mound('prey:' + q.owner, b ? { x: q.state.x, z: q.state.z, strength: Math.min(1, q.state.v / 4 + 0.3) } : null); } }
  if (m.ph === PHASE.HUNT) { const r = (m.z - s.now()) / 1000; if (r < 15) G.audio.music('tension', 0.4 + 0.6 * (1 - r / 15)); }
  if (G.finalCam) { if (m.ph === PHASE.RESULT && m.z - s.now() < m.o.resultSeconds * 600) { G.cam.skip(); return; } G.sniper.view?.setVisible(false); G.cam.update(dt); if (G.input.clicked || G.input.pressed('Space')) G.cam.skip(); return; }
  if (m.ph === PHASE.SHOWDOWN || m.ph === PHASE.RESULT) { if (G.cam.active) { G.cam.update(dt); return; } G.sniper.view?.setVisible(false); if (G.input.pressed('Space')) s.send('skip'); if (G.role === 'prey') G.prey.update(dt, G.time); orbit(dt, st || { x: 0, y: 0, z: 0 }, S.prey?.height || 1.5, m.ph === PHASE.RESULT ? (innerWidth < innerHeight ? 0 : 0.5) : 0); return; }
  if (m.ph === PHASE.PODIUM) { if (G.input.pressed('Space') || G.input.pressed('Enter')) s.send('skip'); G.show.update(dt); return; }
  if (G.role === 'prey' && G.prey.ctl) { G.prey.update(dt, G.time); G.prey.drawHud(); if (G.prey.over && m.ph === PHASE.HUNT && living(m).length && !living(m).includes(s.id) && (G.gone += dt) > 3.2) bench(); } else if (G.role === 'prey') menu(dt, true); else if (G.role === 'sniper') { G.sniper.update(dt, G.time); if ((m.ph === PHASE.HUNT || (m.ph === PHASE.HIDE && G.sniper.view.state.blind < 0.5)) && !G.gulag.active) G.sniper.drawHud(); if (s.me?.[P.ST] === ST.GULAG && !G.cam.active) waitGulag(); } else if (G.role === 'bench') spectate(dt, m); else menu(dt, true);
}
function waitGulag() { ui.hud(null); }
/** Put the camera somewhere and point it at something; side (-1..1) moves that something towards an edge, out from under a panel. */
function look(x, y, z, tx, ty, tz, fov, side = 0) {
  const c = G.camera; y = Math.max(y, G.map.heightAt(x, z) + 0.35); c.position.set(x, y, z); c.up.set(0, 1, 0); c.fov = fov; c.near = 0.08; c.updateProjectionMatrix();
  const a = Math.atan(side * Math.tan(fov * Math.PI / 360) * c.aspect), dx = tx - x, dz = tz - z, ca = Math.cos(a), sa = Math.sin(a);
  c.lookAt(x + dx * ca + dz * sa, ty, z + dz * ca - dx * sa); c.updateMatrixWorld(); G.focus = { x: tx, y: ty, z: tz, r: 12 }; G.opts = { dof: { focus: Math.hypot(dx, y - ty, dz) * ca, aperture: 0.018 } };
}
/** Slow circle around a spot, keeping trunks out of the way. */
function orbit(dt, p, h, side = 0) { G.ang = (G.ang || 0) + dt * 0.22; const d = 3 + h * 1.9, y = p.y + h * 0.75, a = G.ang; const hit = G.map.raycast(p.x, y + 0.3, p.z, Math.sin(a), 0.22, Math.cos(a), d, { water: false }), k = hit ? Math.max(1.2, hit.dist - 0.4) : d; look(p.x + Math.sin(a) * k, y + 0.3 + k * 0.22, p.z + Math.cos(a) * k, p.x, p.y + h * 0.5, p.z, 46, side); }
function spectate(dt, m) {
  const s = G.session, S = G.stage; if (G.prey.ctl) G.prey.idle(dt); if (G.input.clicked) G.watch++; if (G.frames % 20 === 0 || G.input.clicked) benchUi(); const q = S.slot(G.watching); if (q) { S.focusId = q.owner; if (q.state && q.model) chase(dt, q.state, q.model.height); else orbit(dt, { x: 0, y: G.map.heightAt(0, 0), z: 0 }, 6); return; }
  const r = m.P.find(r => r[P.ID] === G.watching), a = S.aimMap?.get(G.watching); if (!r || !a || r[P.NEST] < 0) { orbit(dt, { x: 0, y: G.map.heightAt(0, 0), z: 0 }, 6); return; } const e = G.map.nests[r[P.NEST]].eye, w = G.eyes ||= { y: a[0], p: a[1] }, k = 1 - Math.exp(-dt * 8); let dy = a[0] - w.y; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; w.y += dy * k; w.p += (a[1] - w.p) * k; const cp = Math.cos(w.p), D2 = 60; look(e.x, e.y, e.z, e.x + Math.sin(w.y) * cp * D2, e.y + Math.sin(w.p) * D2, e.z + Math.cos(w.y) * cp * D2, a[2] ? 13 : 46); G.opts = {}; void s; }
/** Behind an animal that somebody else plays. */
function chase(dt, p, h) { const c = G.chase ||= { yaw: p.yaw, x: p.x, y: p.y, z: p.z }, k = 1 - Math.exp(-dt * 6); if (Math.hypot(c.x - p.x, c.z - p.z) > 12) Object.assign(c, { yaw: p.yaw, x: p.x, y: p.y, z: p.z }); let d = p.yaw - c.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; c.yaw += d * (1 - Math.exp(-dt * 2.2)); c.x += (p.x - c.x) * k; c.y += (p.y - c.y) * k; c.z += (p.z - c.z) * k; const far = 3.2 + h * 1.9, y = c.y + h * 0.8 + 0.3, hit = G.map.raycast(c.x, y, c.z, -Math.sin(c.yaw), 0.16, -Math.cos(c.yaw), far, { water: false }), r = hit ? Math.max(1, hit.dist - 0.4) : far; look(c.x - Math.sin(c.yaw) * r, y + r * 0.16, c.z - Math.cos(c.yaw) * r, c.x + Math.sin(c.yaw) * 4, c.y + h * 0.55, c.z + Math.cos(c.yaw) * 4, 58); }
/** The forest behind the menus: slow shots of real corners of the map. */
const SHOTS = [[-3.6, 1.6, 21.6, -20, 0.5, 13, 46], [9, 1.3, 17, 4, 1.2, -8, 50], [-28, 2.2, -14, -10, 1.0, -4, 44], [24, 5.2, 31, 2, 0.8, 2, 42]];
function menu(dt, quiet) { const M = G.menu ||= { t: 0, shot: 0, wild: null }; M.t += dt; if (M.wild && !quiet) { M.wild.update(dt, G.time * 1000); G.stage.crowd(G.stage.wild, M.wild.list.map(w => { const q = w.c.state; return { sp: w.sp.index, at: [q.x, q.z, q.yaw, q.v, q.act, q.hp] }; }), r => SPECIES[r.sp].id, dt, G.time); } if (!quiet && G.shop.booth.update(dt)) return; const T = 16; if (M.t > T) { M.t = 0; M.shot = (M.shot + 1) % SHOTS.length; } const [x, y, z, tx, ty, tz, fov] = SHOTS[M.shot], k = (M.t / T - 0.5) * 2.4, dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz), H = (a, b) => Math.max(G.map.heightAt(a, b), G.map.inPond(a, b) ? G.map.pond.level : -99), px = x - dz / l * k, pz = z + dx / l * k; look(px, H(px, pz) + y, pz, tx, H(tx, tz) + ty, tz, fov); G.opts = { dof: { focus: l * 0.62, aperture: 0.0055 }, fade: Math.max(0, 1 - M.t / 0.9, (M.t - T + 0.9) / 0.9), saturation: 1 }; }
/** Keep it smooth. Frames take too long: draw fewer pixels, then a simpler forest if the player left that to us. Time to spare: more pixels again. A 60 Hz screen never
    shows time to spare, so that is found out by trying, less and less often if it does not work out. And if fewer pixels do not help, it was not their fault (a 50 Hz
    screen, a browser saving the battery): take them back. What counts is the average, not the frame in the middle: every third frame late is what people call lagging. */
const pace = { slow: 0, fine: 0, skip: 0, next: 0, wait: 15000, sure: 0, tried: -1e9, from: null, hold: 0, rest: 90000 };
function watch(dt) {
  if (document.hidden || Q.has('fixed')) { samples.length = 0; return; } if (pace.skip > 0) { pace.skip--; return; } samples.push(Math.min(dt, 0.05)); if (samples.length < 45) return; const ms = samples.reduce((a, b) => a + b, 0) / samples.length * 1000, now = performance.now(), auto = ui.values().quality === 'auto' && !Q.has('q'), set = v => { G.scale = v; resize(); }; samples = [];
  if (G.session?.m?.ph === PHASE.HUNT) G.frameMs = G.frameMs ? G.frameMs * 0.7 + ms * 0.3 : ms; if (ms > 18.4) { pace.slow++; pace.fine = 0; } else if (ms < 17.4) { pace.fine++; pace.slow = 0; } else pace.slow = pace.fine = 0; if (pace.from && now - pace.from.t > 12000) pace.from = null; // that was another view
  if (pace.slow >= 2 && now > pace.hold) { const f = pace.from; pace.slow = 0; if (now - pace.tried < 9000) { pace.wait = Math.min(240000, pace.wait * 2); pace.next = pace.sure = now + pace.wait; }
    if (f && f.scale - G.scale > 0.08 && ms > f.ms * (1 - 0.3 * (1 - (G.scale / f.scale) ** 2))) { set(f.scale); pace.from = null; pace.hold = now + pace.rest; pace.rest = Math.min(pace.rest * 2, 1.2e6); return; }
    if (G.scale > 0.62) { pace.from ||= { ms, scale: G.scale, t: now }; set(Math.max(0.6, Math.min(G.scale - 0.06, Math.max(G.scale - 0.3, G.scale * Math.sqrt(16 / ms))))); } else if (auto && G.quality !== 'low' && !G.session?.m?.ph) { quality(G.quality === 'ultra' ? 'high' : G.quality === 'high' ? 'medium' : 'low'); G.scale = 0.85; pace.from = null; } }
  else if (pace.fine >= (ms < 12.5 ? 3 : 5)) { pace.from = null; if (G.scale < 1 && now > (ms < 14.5 ? pace.sure : pace.next)) { pace.fine = 0; pace.tried = now; pace.next = now + pace.wait; set(Math.min(1, Math.max(G.scale + 0.1, G.scale * Math.min(1.35, Math.sqrt(16 / ms))))); /* lots of time to spare, as after loading: get there in one step */ } } }
G.step = step; boot().catch(e => { console.error(e); stats.failed('nacteni', e.message); ui.screen('waiting', { title: 'The forest did not load', sub: 'Reload the page to try again. ' + (e.message || '') }); window.__failed = String(e.stack || e); });
