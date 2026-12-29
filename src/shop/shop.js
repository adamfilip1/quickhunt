// The armory as a whole: the purse, the stump in the forest, the screen, and what a match was worth. main.js hands over everything that has to do with things.
import { Profile } from './profile.js';
import { Booth } from './booth.js';
import { itemsOf, ITEM } from './items.js';
import { P, ST, ranking } from '../core/match.js';
import * as stats from '../core/stats.js';

export class Shop {
  /** back(): what to show when the armory closes. */
  constructor(G, { back }) { this.G = G; this.back = back; let s = null; try { s = window.localStorage; } catch { /* private window */ } this.profile = new Profile(s); this.booth = new Booth(G); this.at = { kind: 'hat', id: '', animal: null }; this.note = ''; this.profile.on(() => { this.tell(); if (this.on) this.paint(); }); }
  get on() { return this.booth.on; }
  get acorns() { return this.profile.acorns; }
  /** The others see what I wear. */
  tell() { this.G.session?.net.set({ wear: this.profile.wear }); }
  open() { if (this.on) return; this.booth.open(); this.G.audio.preload?.(['show', 'fun']); this.go(this.at.kind, this.at.id); stats.armory('otevrena'); }
  /** quiet: something else is taking the screen over already. */
  close(quiet) { if (!this.on) return; this.booth.close(); this.at.animal = null; if (!quiet) this.back(); }
  go(kind, id) { const on = this.profile.d.on, worn = kind === 'part' ? on[3][0] : on[{ hat: 0, skin: 1, shot: 2 }[kind]]; if (!ITEM[kind + ':' + id]) id = worn || itemsOf(kind)[0].id; if (this.at.kind !== kind) this.at.animal = null; Object.assign(this.at, { kind, id }); this.note = ''; this.paint(); this.look(); }
  look() { const { kind, id, animal } = this.at; this.booth.show({ kind, id, wear: this.profile.d.on, animal, look: this.G.session?.look | 0 }); }
  paint() { const d = this.profile.d; this.G.ui.screen('armory', { acorns: d.acorns, got: d.got, on: d.on, ...this.at, note: this.note, busy: !!this.busy, shop: this.bank || null, account: this.account?.view || null }); }
  /** Clicks from the interface. -> true when it was for me */
  event(e, p) {
    const { audio } = this.G; switch (e) {
      case 'armory': if (p.open) this.open(); else { audio.play('back'); this.close(); } return true;
      case 'ware': if (this.on) this.go(p.kind, p.id); return true;
      case 'model': this.at.animal = this.at.animal ? null : this.booth.another(); this.paint(); this.look(); return true;
      case 'buy': this.buy(p.kind, p.id); return true;
      case 'wear': if (this.profile.put(p.kind, p.id, p.on)) { audio.play(p.on ? 'lockIn' : 'back'); this.look(); } else audio.play('error'); return true;
    }
    return false;
  }
  async buy(kind, id) {
    const { audio } = this.G; let r = this.profile.buy(kind, id); if (r?.then) { this.busy = true; this.paint(); r = await r.catch(() => 'down'); this.busy = false; } this.note = { down: 'The shop does not answer. Try again in a moment.', poor: '' }[r] || ''; if (r === 'ok') { audio.play('chaching'); stats.armory('koupeno/' + kind + '-' + id); } else audio.play('error'); if (this.on) this.paint(); this.look();
  }
  /** The match is over: what do I get? null when I was not in it or have been paid already. */
  finish(m, id) { const L = ranking(m), me = L.find(r => r[P.ID] === id); if (!me) return null; return this.profile.finish(String(m.id), { points: me[P.PTS], place: L.findIndex(r => r[P.PTS] === me[P.PTS]), of: L.length, titles: (m.A || []).filter(a => a[1] === id).length, real: m.P.filter(r => !r[P.BOT] && r[P.ST] !== ST.AWAY).length }); }
}
