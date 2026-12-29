// Signing in, and the server's copy of the purse. Talks to Supabase over plain HTTP: three addresses do not need a library.
// The answer of a sign-in comes back as ?code=... in the address (PKCE), so it does not get in the way of lobby codes, which live behind the #.
import { CLOUD } from './config.js';

const KEY = 'fg-account', HOLD = 'fg-signing-in', b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const NAME = { discord: 'Discord', google: 'Google', twitch: 'Twitch', apple: 'Apple', facebook: 'Facebook' };

export class Account {
  /** store: localStorage or null; profile: what this browser knows; onChange(): repaint; go(url): leave for another page (tests listen in) */
  constructor({ store, profile, onChange = () => {}, cloud = CLOUD, go = url => { location.href = url; } }) { this.store = store; this.profile = profile; this.onChange = onChange; this.C = cloud; this.go = go; this.s = this.read(); this.state = this.s ? 'in' : 'out'; this.asked = null; }
  get on() { return !!(this.C.url && this.C.key); }
  /** For the interface: null when there are no accounts. */
  get view() { return this.on ? { state: this.state, name: this.s?.name || '', providers: this.C.providers.map(p => [p, NAME[p] || p]) } : null; }
  read() { try { const s = JSON.parse(this.store?.getItem(KEY) || 'null'); return s?.refresh && s.url === this.C.url ? s : null; } catch { return null; } }
  keep(j) { const u = j.user || {}, m = u.user_metadata || {}; this.s = { url: this.C.url, token: j.access_token, refresh: j.refresh_token, until: Date.now() + (j.expires_in || 3600) * 1000, id: u.id || this.s?.id, name: String(m.custom_claims?.global_name || m.full_name || m.name || m.user_name || this.s?.name || '').slice(0, 24) }; try { this.store?.setItem(KEY, JSON.stringify(this.s)); } catch { /* private window: until the tab closes */ } this.state = 'in'; }
  drop() { this.s = null; this.state = 'out'; try { this.store?.removeItem(KEY); } catch { /* fine */ } this.profile.server = null; }

  async post(path, body, token) { const c = new AbortController(), t = setTimeout(() => c.abort(), 12000); try { return await fetch(this.C.url + path, { method: 'POST', headers: { apikey: this.C.key, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body), signal: c.signal }); } finally { clearTimeout(t); } }
  /** A token that still works. One renewal at a time: a refresh token can be used once. */
  async token() { if (!this.s) throw new Error('out'); if (this.s.until - Date.now() > 60000) return this.s.token; this.asked ||= (async () => { try { const r = await this.post('/auth/v1/token?grant_type=refresh_token', { refresh_token: this.s.refresh }); if (r.status === 400 || r.status === 401 || r.status === 403) { this.drop(); this.onChange(); throw new Error('out'); } if (!r.ok) throw new Error('down'); this.keep(await r.json()); } finally { this.asked = null; } })(); await this.asked; return this.s.token; }
  async call(name, args = {}) { const r = await this.post('/rest/v1/rpc/' + name, args, await this.token()); if (r.status === 401) { this.s.until = 0; throw new Error('out'); } if (!r.ok) throw new Error('down'); return r.status === 204 ? null : r.json(); }

  /** Off to Discord (or whoever). The lobby I am in is remembered: the page comes back to it. */
  async signIn(provider) {
    if (!this.on || !this.C.providers.includes(provider)) return; const v = b64(crypto.getRandomValues(new Uint8Array(48))), h = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))); try { sessionStorage.setItem(HOLD, JSON.stringify({ v, hash: location.hash, at: Date.now() })); } catch { return 'blocked'; }
    this.go(`${this.C.url}/auth/v1/authorize?provider=${provider}&redirect_to=${encodeURIComponent(location.origin + location.pathname)}&code_challenge=${h}&code_challenge_method=s256`);
  }
  /** Call once at the start, before anybody reads the address. -> 'in' | 'failed' | '' */
  async arrive() {
    if (!this.on) return ''; const q = new URLSearchParams(location.search), code = q.get('code'), sour = q.get('error'); let hold = null; try { hold = JSON.parse(sessionStorage.getItem(HOLD) || 'null'); if (hold) sessionStorage.removeItem(HOLD); } catch { /* nothing kept */ } if (!hold || Date.now() - hold.at > 9e5 || (!code && !sour)) return '';
    for (const k of ['code', 'error', 'error_code', 'error_description', 'sb_flow_id']) q.delete(k); const rest = q.toString(); history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + (hold.hash || '')); if (!code) return 'failed';
    try { const r = await this.post('/auth/v1/token?grant_type=pkce', { auth_code: code, code_verifier: hold.v }); if (!r.ok) return 'failed'; this.keep(await r.json()); this.fresh = true; return 'in'; } catch { return 'failed'; }
  }
  /** Bring this browser and the account together. The first time, what was earned before comes along. */
  async sync() {
    if (!this.s) return; try { let p = await this.call('shop_me'); if (!p.imported) p = await this.call('shop_import', { stuff: { acorns: this.profile.acorns, got: this.profile.d.got } }); if (!this.s) return; const on = (p.on || []).some(x => x?.length) ? p.on : this.profile.d.on; this.profile.server = this.side; this.profile.take({ ...p, on }); this.down = false; } catch (e) { this.down = e.message !== 'out'; if (e.message === 'out') this.drop(); else this.profile.server = this.side; } this.onChange();
  }
  /** What the profile asks its server to do. */
  get side() {
    return { buy: async k => { try { const r = await this.call('shop_buy', { thing: k }); if (r === 'ok') { const p = await this.call('shop_me'); this.profile.take(p); const [kind, id] = k.split(':'); this.profile.put(kind, id, true); } return r; } catch { return 'down'; } }, put: on => { clearTimeout(this.wearT); this.wearT = setTimeout(() => this.call('shop_wear', { w: on }).catch(() => {}), 600); },
      finish: (key, r) => { const a = { k: key, points: r.points | 0, place: r.place, players: r.of, titles: r.titles, people: r.real }, go = n => this.call('shop_finish', a).then(p => this.profile.take(p)).catch(() => { if (n) setTimeout(() => go(n - 1), 8000); }); go(3); } };
  }
  /** To the till. -> an address, or an error in words */
  async pay(pack) { try { const r = await this.post('/functions/v1/buy', { pack }, await this.token()), b = await r.json().catch(() => ({})); if (r.ok && b.url) { this.go(b.url); return ''; } return b.error || 'The till is closed'; } catch { return 'The till does not answer'; } }
  async signOut() { const t = this.s?.token; this.drop(); this.onChange(); if (t) this.post('/auth/v1/logout', {}, t).catch(() => {}); }
  async forget() { try { await this.call('shop_forget'); this.drop(); this.onChange(); return true; } catch { return false; } }
}
