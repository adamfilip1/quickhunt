// Counts visits and events with GoatCounter (https://huntandshoot.goatcounter.com). No cookies, no names, no lobby codes. The page loads this file on its own,
// before the game, so that people who leave early are counted too. Silent everywhere but on the real address: not on localhost, in tests or in copies of the game.
//
//   huntandshoot.eu/?ja          this browser is mine: everything it does is filed under "moje" (?cizi switches that off again)
//   huntandshoot.eu/?ref=tiktok  a link for one place: the statistics show how many people came from there
const Q = new URLSearchParams(location.search), TEST = location.hostname === 'localhost' ? Q.get('count') : null;
const TO = TEST || 'https://huntandshoot.goatcounter.com/count', LIVE = !!TEST || (/^(www\.)?huntandshoot\.eu$/.test(location.hostname) && !navigator.webdriver);
const GAP = 300;   // ms between two messages: the counter takes four a second from one address
const line = [], once = new Set(); let timer = 0, last = -GAP, left = 900 /* messages per page at most, whatever goes wrong */, troubles = 8, mine = false;

function send() { timer = 0; const u = line.shift(); if (!u) return; last = performance.now(); fetch(u, { mode: 'no-cors', credentials: 'omit', cache: 'no-store', keepalive: true }).catch(() => { /* blocked or offline */ }); if (line.length) timer = setTimeout(send, GAP); }
function add(o) { if (!LIVE || left-- <= 0) return; line.push(TO + '?' + new URLSearchParams({ ...o, rnd: Math.random().toString(36).slice(2, 8) })); timer ||= setTimeout(send, Math.max(0, last + GAP - performance.now())); }
addEventListener('pagehide', () => { while (line.length) send(); clearTimeout(timer); timer = 0; });

/** Count something. Once per page unless `each`: then every time it happens. @param name 'kolo/zastreleno' @param title what it means, in words */
export function count(name, title = '', each = false) { if (!each) { if (once.has(name)) return; once.add(name); } add({ p: (mine && !name.startsWith('zvire') /* a round with friends is a round with friends */ ? 'moje/' : '') + name, t: title, e: 'true', ...(each && { ns: 'true' }) }); }
/** Something did not work for somebody. */
export function trouble(what, detail = '') { const name = 'problem/' + what + (detail ? '/' + String(detail).replace(/https?:\/\/\S+/g, 'url').replace(/\s+/g, ' ').trim().slice(0, 90) : ''); if (once.has(name) || troubles-- <= 0) return; count(name, 'Problém: ' + what); }

/** What to tell the author after ?ja or ?cizi. */
export const note = !LIVE ? '' : Q.has('ja') ? 'This browser is yours now: the statistics keep it apart' : Q.has('cizi') ? 'This browser counts like everybody else again' : '';

// ---- the visit ---------------------------------------------------------------------------------------------------------------------------
if (LIVE) {
  try { if (Q.has('ja')) localStorage.setItem('fg-ja', '1'); if (Q.has('cizi')) localStorage.removeItem('fg-ja'); mine = localStorage.getItem('fg-ja') === '1'; } catch { mine = Q.has('ja'); /* no storage: for this visit only */ }
  const visit = () => { let r = document.referrer; try { if (new URL(r).hostname === location.hostname) r = ''; } catch { r = ''; } add({ p: mine ? '/moje' : '/', t: mine ? 'Moje návštěvy' : 'Návštěvy', r, s: screen.width, q: location.search }); if (/^#[\w-]{3,}$/.test(location.hash)) count('pozvanka/otevrena', 'Otevřel pozvánku do lobby'); };
  if (document.prerendering) document.addEventListener('prerenderingchange', visit, { once: true }); else visit();
  // The invite link is made from this address: friends must not inherit where I came from, or that this browser is mine.
  const rest = new URLSearchParams([...Q].filter(([k]) => !/^(ja|cizi|ref|src|source|campaign|utm_\w+)$/.test(k))).toString(); if (rest !== Q.toString()) setTimeout(() => { try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch { /* sandboxed */ } });
  addEventListener('error', e => { if (e.message && !/ResizeObserver|^Script error/.test(e.message)) trouble('chyba', e.message);   /* those two say nothing, or belong to somebody's browser extension */ }); addEventListener('unhandledrejection', e => trouble('chyba', e.reason?.message || e.reason));
}
