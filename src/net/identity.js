// Who I am: a short public id, and a secret that lets me claim it again. Kept for this tab only, so a reload is the same
// player and a second tab is another one. Storage may be missing (sandboxed frames): then every load is a new player.

const ME = 'fair-game.me', LAST = 'fair-game.last';
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function randomText(length) {
  let text = ''; for (const n of crypto.getRandomValues(new Uint8Array(length))) text += ALPHABET[n % 36];
  return text;
}

const load = key => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };
const save = (key, value) => { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* no storage: fine */ } };

/** A fresh identity. Ids start with a letter, so that they stay in order as object keys. */
const newMe = () => ({ id: 'abcdefghjkmnpqrstuvwxyz'[crypto.getRandomValues(new Uint8Array(1))[0] % 23] + randomText(5), secret: randomText(20) });
const isMe = m => m !== null && typeof m === 'object' && /^[a-z][a-z0-9]{5}$/.test(m.id) && /^[a-z0-9]{20}$/.test(m.secret);

/** "Duplicate tab" copies the storage too. A lock that lives as long as the page tells the copy that this id is in use. */
async function lock(id) {
  if (typeof document === 'undefined' || !navigator.locks) return true;
  const once = () => new Promise(done => {
    navigator.locks.request('fair-game.' + id, { ifAvailable: true }, held => { done(!!held); return held ? new Promise(() => {}) : undefined; }).catch(() => done(true));
  });
  for (let i = 0; i < 5; i++) { if (await once()) return true; await new Promise(r => setTimeout(r, 80)); } // after a reload the old page may need a moment to let go
  return false;
}

let known = null;
/** -> {id, secret}, the same for the whole life of this page. */
export function whoAmI() {
  return known ??= (async () => {
    let me = load(ME); if (!isMe(me)) me = newMe();
    if (!await lock(me.id)) { me = newMe(); await lock(me.id); }
    save(ME, me); return me;
  })();
}

/** Keep my state for the page that comes after a reload. */
export const remember = (code, state) => save(LAST, { code, state, at: Date.now() });
/** The state I had before a reload in the same room, if that was under two minutes ago. */
export function recall(code) { const m = load(LAST); return m && m.code === code && Date.now() - m.at < 120000 && m.at <= Date.now() ? m.state : null; }
