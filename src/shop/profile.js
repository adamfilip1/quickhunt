// What I own and what I have on. Lives in this browser; with an account (src/shop/account.js) the server's copy counts and this one is only a memory of it.
import { ITEM, PARTS_MAX, WELCOME, cleanWear, wages } from './items.js';

const KEY = 'fg-profile', blank = () => ({ v: 1, acorns: WELCOME, got: [], on: ['', '', '', []], seen: [], won: 0, played: 0, best: 0, first: true });
const SLOT = { hat: 0, skin: 1, shot: 2, part: 3 };

export class Profile {
  /** store: anything with getItem and setItem. */
  constructor(store) { this.store = store; this.subs = new Set(); this.d = this.read(); this.server = null; }
  read() { try { const d = JSON.parse(this.store?.getItem(KEY) || 'null'); if (d?.v === 1 && Number.isFinite(d.acorns) && Array.isArray(d.got)) return { ...blank(), ...d, acorns: Math.max(0, Math.floor(d.acorns)), got: d.got.filter(k => ITEM[k]), on: cleanWear(d.on) || ['', '', '', []] }; } catch { /* broken or forbidden: start again */ } return blank(); }
  save() { try { this.store?.setItem(KEY, JSON.stringify(this.d)); } catch { /* private window */ } for (const f of this.subs) f(this); }
  on(f) { this.subs.add(f); return () => this.subs.delete(f); }
  get acorns() { return this.d.acorns; }
  /** What travels to the others: only things I own. */
  get wear() { const [h, s, b, p] = this.d.on, w = [this.owns('hat', h) ? h : '', this.owns('skin', s) ? s : '', this.owns('shot', b) ? b : '', p.filter(x => this.owns('part', x))]; return cleanWear(w); }
  owns(kind, id) { return this.d.got.includes(kind + ':' + id); }
  has(kind, id) { return kind === 'part' ? this.d.on[3].includes(id) : this.d.on[SLOT[kind]] === id; }
  /** Acorns for a thing. -> 'ok' | 'poor' | 'have' | 'unknown' (with an account: a promise of the same) */
  buy(kind, id) { const k = kind + ':' + id, it = ITEM[k]; if (!it) return 'unknown'; if (this.d.got.includes(k)) return 'have'; if (this.d.acorns < it.price) return 'poor'; if (this.server) return this.server.buy(k); this.d.acorns -= it.price; this.d.got.push(k); this.put(kind, id, true); return 'ok'; }
  /** Put it on or take it off. -> false when there is no room for another part */
  put(kind, id, yes = true) { if (yes && !this.owns(kind, id)) return false; const on = this.d.on; if (kind === 'part') { const L = on[3].filter(x => x !== id); if (yes) { if (L.length >= PARTS_MAX) return false; L.push(id); } on[3] = L; } else on[SLOT[kind]] = yes ? id : ''; this.save(); this.server?.put(on); return true; }
  /** A match is over: wages, once per match. r: see wages(). -> what was paid, or null */
  finish(key, r) { if (this.d.seen.includes(key)) return null; const w = wages(r); this.d.seen = [...this.d.seen.slice(-19), key]; this.d.acorns += w.total; this.d.played++; if (r.place === 0 && r.of > 1) this.d.won++; this.d.best = Math.max(this.d.best, r.points | 0); this.save(); this.server?.finish(key, r); return w; }
  /** The server knows better. */
  take(p) { this.d = { ...this.d, acorns: Math.max(0, p.acorns | 0), got: (p.got || []).filter(k => ITEM[k]), ...(p.on ? { on: cleanWear(p.on) || ['', '', '', []] } : {}), first: false }; this.save(); }
}
