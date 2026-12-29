// The armory as a whole: the purse, the stump in the forest, the screen, and what a match was worth. main.js hands over everything that has to do with things.
import { Profile } from './profile.js';
import { Booth } from './booth.js';
import { itemsOf, ITEM, PLACE, tryOn, cleanWear } from './items.js';
import { Account } from './account.js';
import { P, ST, ranking } from '../core/match.js';
import * as stats from '../core/stats.js';

export class Shop {
  /** back(): what to show when the armory closes. */
  constructor(G, { back }) { this.G = G; this.back = back; let s = null; try { s = window.localStorage; } catch { /* private window */ } this.profile = new Profile(s); this.booth = new Booth(G); this.account = new Account({ store: s, profile: this.profile, onChange: () => { if (this.on) this.paint(); } }); this.panel = ''; this.sideNote = ''; this.trial = null; this.at = { kind: 'gun', id: '', animal: null }; this.note = ''; this.profile.on(() => { this.tell(); if (this.on) this.paint(); }); }
  get on() { return this.booth.on; }
  get acorns() { return this.profile.acorns; }
  /** The others see what I wear. */
  tell() { const s = this.G.session; if (s && s.net.kind !== 'solo') this.trial = null; s?.net.set({ wear: this.trial ? cleanWear(tryOn(this.profile.wear, this.trial.kind, this.trial.id)) : this.profile.wear }); }
  open() { if (this.on) return; this.trial = null; this.tell(); this.booth.open(); this.G.audio.preload?.(['show', 'fun']); this.go(this.at.kind, this.at.id); stats.armory('otevrena'); }
  /** quiet: something else is taking the screen over already. */
  close(quiet) { if (!this.on) return; this.booth.close(); this.at.animal = null; this.panel = this.sideNote = ''; if (!quiet) this.back(); }
  go(kind, id) { const on = this.profile.d.on, worn = kind === 'part' ? on[3][0] : on[PLACE[kind]] || (kind === 'gun' && 'grandpa'); if (!ITEM[kind + ':' + id]) id = worn || itemsOf(kind)[0].id; if (this.at.kind !== kind) this.at.animal = null; Object.assign(this.at, { kind, id }); this.note = this.sideNote = ''; this.panel = ''; this.paint(); this.look(); }
  look() { const { kind, id, animal } = this.at; this.booth.show({ kind, id, wear: this.profile.d.on, animal, look: this.G.session?.look | 0 }); }
  paint() { const d = this.profile.d; this.G.ui.screen('armory', { acorns: d.acorns, got: d.got, on: d.on, ...this.at, note: this.note, busy: !!this.busy, till: !!(this.account.on && this.account.C.till), canTry: !this.G.session || this.G.session.net.kind === 'solo', account: this.account.view, panel: this.panel, sideNote: this.sideNote }); }
  /** Clicks from the interface. -> true when it was for me */
  event(e, p) {
    const { audio } = this.G; switch (e) {
      case 'armory': if (p.open) this.open(); else { audio.play('back'); this.close(); } return true;
      case 'ware': if (this.on) this.go(p.kind, p.id); return true;
      case 'model': this.at.animal = this.at.animal ? null : this.booth.another(); this.paint(); this.look(); return true;
      case 'buy': this.buy(p.kind, p.id); return true;
      case 'try': this.trial = { kind: p.kind, id: p.id }; stats.armory('zkouska/' + p.kind + '-' + p.id); audio.play('lockIn'); if (this.G.session) { this.tell(); this.close(); } else { this.close(true); this.G.goSolo(); } return true; // for free, against bots
      case 'panel': this.panel = p.panel; this.sideNote = ''; this.sure = false; this.paint(); return true;
      case 'signin': this.account.signIn(p.provider).then(r => { if (r === 'blocked') { this.sideNote = 'This browser does not let pages remember anything. Try a normal window.'; this.paint(); } }); return true;
      case 'signout': this.account.signOut(); return true;
      case 'forget': if (!this.sure) { this.sure = true; this.sideNote = 'Everything goes: things, acorns, bought packs. Press it once more to be sure.'; this.paint(); } else this.account.forget().then(ok => { this.sideNote = ok ? 'Gone. What is in this browser stays.' : 'That did not work. Try again in a moment.'; this.sure = false; this.paint(); }); return true;
      case 'pay': this.busy = true; this.sideNote = ''; this.paint(); this.account.pay(p.pack).then(err => { this.busy = false; this.sideNote = err ? err[0].toUpperCase() + err.slice(1) + '.' : ''; if (this.on) this.paint(); }); return true;
      case 'wear': if (this.profile.put(p.kind, p.id, p.on)) { audio.play(p.on ? 'lockIn' : 'back'); this.look(); } else audio.play('error'); return true;
    }
    return false;
  }
  async buy(kind, id) {
    const { audio } = this.G; let r = this.profile.buy(kind, id); if (r?.then) { this.busy = true; this.paint(); r = await r.catch(() => 'down'); this.busy = false; } this.note = { down: 'The shop does not answer. Try again in a moment.', poor: '' }[r] || ''; if (r === 'ok') { audio.play('chaching'); stats.armory('koupeno/' + kind + '-' + id); } else audio.play('error'); if (this.on) this.paint(); this.look();
  }
  /** Once at the start of the page: back from Discord, or from the till? */
  async arrive(toast) {
    const r = await this.account.arrive(), q = new URLSearchParams(location.search), paid = q.get('paid'); if (paid !== null) { q.delete('paid'); const s = q.toString(); history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash); } if (r === 'failed') toast('Signing in did not work. Try it once more', 4);
    if (this.account.state === 'in') { const had = this.profile.d.got.length; await this.account.sync(); if (r === 'in') toast(`Welcome, ${this.account.s?.name || 'hunter'}. Your things are safe now`, 4); if (paid === '1') { toast('Thank you! Unpacking', 3); for (let i = 0; i < 8 && this.profile.d.got.length <= had; i++) { await new Promise(f => setTimeout(f, 1500)); await this.account.sync(); } if (this.profile.d.got.length > had) toast('It is all in the armory', 4); } }
  }
  /** The match is over: what do I get? null when I was not in it or have been paid already. */
  finish(m, id) { const L = ranking(m), me = L.find(r => r[P.ID] === id); if (!me) return null; return this.profile.finish(String(m.id), { points: me[P.PTS], place: L.findIndex(r => r[P.PTS] === me[P.PTS]), of: L.length, titles: (m.A || []).filter(a => a[1] === id).length, real: m.P.filter(r => !r[P.BOT] && r[P.ST] !== ST.AWAY).length }); }
}
