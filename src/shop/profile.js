// What I own and what I have on. Lives in this browser; with an account (src/shop/account.js) the server's copy counts and this one is only a memory of it.
import { ITEM, PLACE, WELCOME, cleanWear, wages } from './items.js';

const KEY = 'fg-profile', bare = () => ['', '', '', [], ''], dress = w => cleanWear(w) || bare(), blank = () => ({ v: 1, acorns: WELCOME, got: [], on: bare(), seen: [], won: 0, played: 0, best: 0, first: true });
const FREE = 'gun:grandpa';   // everybody has one
const GONE = { 'part:yoga': 280 };   // no longer made: whoever has it gets the acorns back

export class Profile {
  /** store: anything with getItem and setItem. */
  constructor(store) { this.store = store; this.subs = new Set(); this.d = this.read(); this.server = null; }
  read() { try { const d = JSON.parse(this.store?.getItem(KEY) || 'null'); if (d?.v === 1 && Number.isFinite(d.acorns) && Array.isArray(d.got)) return { ...blank(), ...d, acorns: Math.max(0, Math.floor(d.acorns)) + d.got.reduce((n, k) => n + (GONE[k] || 0), 0), got: d.got.filter(k => ITEM[k]), on: dress(d.on) }; } catch { /* broken or forbidden: start again */ } return blank(); }
  save() { try { this.store?.setItem(KEY, JSON.stringify(this.d)); } catch { /* private window */ } for (const f of this.subs) f(this); }
  on(f) { this.subs.add(f); return () => this.subs.delete(f); }
  get acorns() { return this.d.acorns; }
  /** What travels to the others: only things I own. */
  get wear() { const on = this.d.on, my = k => this.owns(k, on[PLACE[k]]) ? on[PLACE[k]] : ''; return cleanWear([my('hat'), my('skin'), my('shot'), on[3].filter(x => this.owns('part', x)), my('gun')]); }
  owns(kind, id) { const k = kind + ':' + id; return k === FREE || this.d.got.includes(k); }
  has(kind, id) { return kind === 'part' ? this.d.on[3].includes(id) : (this.d.on[PLACE[kind]] || (kind === 'gun' ? 'grandpa' : '')) === id; }
  /** Acorns for a thing. -> 'ok' | 'poor' | 'have' | 'cash' (only for money) | 'unknown' (with an account: a promise of the same) */
  buy(kind, id) { const k = kind + ':' + id, it = ITEM[k]; if (!it) return 'unknown'; if (this.owns(kind, id)) return 'have'; if (it.cash) return 'cash'; if (this.d.acorns < it.price) return 'poor'; if (this.server) return this.server.buy(k); this.d.acorns -= it.price; this.d.got.push(k); this.put(kind, id, true); return 'ok'; }
  /** Put it on or take it off. A part throws out whatever sits in the same place. -> false when it is not mine */
  put(kind, id, yes = true) { if (yes && !this.owns(kind, id)) return false; const on = this.d.on; if (kind === 'part') { const slot = ITEM['part:' + id]?.slot, L = on[3].filter(x => x !== id && !(yes && ITEM['part:' + x]?.slot === slot)); if (yes) L.push(id); on[3] = L; } else on[PLACE[kind]] = yes && !(kind === 'gun' && id === 'grandpa') ? id : ''; this.save(); this.server?.put(on); return true; }
  /** A match is over: wages, once per match. r: see wages(). -> what was paid, or null */
  finish(key, r) { if (this.d.seen.includes(key)) return null; const w = wages(r); this.d.seen = [...this.d.seen.slice(-19), key]; this.d.acorns += w.total; this.d.played++; if (r.place === 0 && r.of > 1) this.d.won++; this.d.best = Math.max(this.d.best, r.points | 0); this.save(); this.server?.finish(key, r); return w; }
  /** The server knows better. */
  take(p) { this.d = { ...this.d, acorns: Math.max(0, p.acorns | 0), got: (p.got || []).filter(k => ITEM[k]), ...(p.on ? { on: dress(p.on) } : {}), first: false }; this.save(); }
}
