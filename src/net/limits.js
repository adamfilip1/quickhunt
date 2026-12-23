// Limits and checks for everything that crosses the network. What arrives was written by somebody else's page: never trust it.

export const MAX_STATE = 4000;   // bytes of JSON for one player's whole state (the hosted room allows 4096, and net adds a few facts of its own)
export const MAX_KEYS = 40;      // top-level keys in one state
export const MAX_DEPTH = 6;      // nesting inside a value
export const MAX_PEERS = 16;     // players in one room

/** Top-level names that the hosted room gives a meaning of its own. */
const TAKEN = new Set(['follow', 'who', 'cursor']);
const KEY = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
/** Can this be a top-level key of a state? Letters first; names starting with _ belong to net itself. */
export const validKey = k => KEY.test(k) && !TAKEN.has(k) && !(k in Object.prototype);

export const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Is this value from the network plain, finite and shallow enough to be used? */
export function sound(v, depth = MAX_DEPTH) {
  switch (typeof v) {
    case 'number': return Number.isFinite(v);
    case 'string': case 'boolean': return true;
    case 'object': break;
    default: return false;
  }
  if (v === null) return true;
  if (depth === 0) return false;
  if (Array.isArray(v)) { for (const x of v) if (!sound(x, depth - 1)) return false; return true; }
  for (const k of Object.keys(v)) if (k === '__proto__' || !sound(v[k], depth - 1)) return false;
  return true;
}

/** A deep copy of my own value as plain JSON data, or undefined if it is not JSON (NaN, functions, too deep). Typed arrays become arrays. */
export function plain(v, depth = MAX_DEPTH) {
  if (typeof v !== 'object' || v === null) return sound(v) ? v : undefined;
  if (depth === 0) return undefined;
  if (Array.isArray(v) || (ArrayBuffer.isView(v) && !(v instanceof DataView))) {
    const out = new Array(v.length);
    for (let i = 0; i < v.length; i++) if ((out[i] = plain(v[i], depth - 1)) === undefined) return undefined;
    return out;
  }
  const proto = Object.getPrototypeOf(v); if (proto !== Object.prototype && proto !== null) return undefined;
  const out = {};
  for (const k of Object.keys(v)) { if (v[k] === undefined) continue; if (k === '__proto__' || (out[k] = plain(v[k], depth - 1)) === undefined) return undefined; }
  return out;
}

/** Same JSON value? Cheap for numbers, strings and flat arrays, which is what states are made of. */
export function same(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false; return true; }
  const keys = Object.keys(a); if (keys.length !== Object.keys(b).length) return false;
  for (const k of keys) if (!Object.hasOwn(b, k) || !same(a[k], b[k])) return false;
  return true;
}

/** Length of a text in UTF-8 bytes. */
export function bytes(text) {
  let n = text.length;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); if (c > 0x7f) n += c > 0x7ff && (c < 0xd800 || c > 0xdfff) ? 2 : 1; }
  return n;
}

/** Parse a message into an object, or null when it is too long or not one. */
export function readJson(text, max) {
  if (typeof text !== 'string' || text.length > max) return null;
  try { const v = JSON.parse(text); return isObject(v) ? v : null; } catch { return null; }
}

/** A nickname that is safe to pass on: one line, no control or invisible characters, at most 20 characters. Still show it with textContent. */
export function cleanName(name) {
  if (typeof name !== 'string') return '';
  const text = name.slice(0, 200).normalize('NFC').replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/gu, '').replace(/ +/g, ' ').trim();
  return [...text].slice(0, 20).join('').trim();
}
