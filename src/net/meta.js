// The few facts about a player that net itself needs on every client, as one short array. In the hosted room it travels
// with every state, between browsers with every heartbeat. (With the server, the server keeps these facts.)
import { VERSION } from '../core/config.js';

const START = Date.UTC(2026, 0, 1);
/** Milliseconds since the start of 2026: shorter to send than a full timestamp. */
export const stamp = () => Math.max(1, Date.now() - START);

/** @param p {id, boot: when the page was opened, joined, q: place in the queue for host (0 = not settled in yet), up: seconds in the room, away, bye} */
export const packMeta = p => [VERSION, p.id, p.boot, p.joined, p.q, p.up, (p.away ? 1 : 0) + (p.bye ? 2 : 0)];

const count = n => Number.isSafeInteger(n) && n >= 0;
/** The opposite, or null if it is not such an array. */
export function readMeta(a) {
  if (!Array.isArray(a) || a.length !== 7 || !a.every((v, i) => i === 1 || count(v)) || !validId(a[1])) return null;
  return { v: a[0], id: a[1], boot: a[2], joined: a[3], q: a[4], up: a[5], away: (a[6] & 1) === 1, bye: (a[6] & 2) === 2 };
}
export const validId = id => typeof id === 'string' && /^[a-z][a-z0-9]{5}$/.test(id);
export { VERSION };
