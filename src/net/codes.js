// Room codes and invite links. A link is the page's address with the code as a plain hash: https://.../#wkrf

/** No vowels, so no accidental words, and nothing that looks or sounds like something else (I L O Q, U V, Y). */
const LETTERS = 'bcdfghjkmnprstvwxz';
/** Hashes that claude.ai keeps for itself on hosted pages. */
const RESERVED = /^(settings|sidebar|customize|upgrade|downloads|comment-.*)$/;

/** A new random code of four letters, lower case. Show it in capitals if you like: cleanCode() takes both. */
export function makeCode(length = 4) {
  let code = ''; const box = new Uint8Array(1);
  while (code.length < length) { crypto.getRandomValues(box); if (box[0] < 252) code += LETTERS[box[0] % LETTERS.length]; } // 252 = 14 * 18: every letter equally likely
  return code;
}

/** What somebody typed or pasted (a code, or a whole invite link) as a usable code, or '' if there is none in it. */
export function cleanCode(text) {
  if (typeof text !== 'string') return '';
  const hash = text.lastIndexOf('#'); if (hash >= 0) text = text.slice(hash + 1);
  const code = text.trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 20);
  return RESERVED.test(code) ? '' : code;
}

/** The code in the page's address, or ''. Only a plain name counts: #wolf, not #/wolf or #a=b. */
export function readCode(hash) {
  try { hash ??= location.hash; } catch { return ''; }
  return /^#[A-Za-z0-9-]{1,20}$/.test(hash) ? cleanCode(hash) : '';
}

/** Put the code into the page's address (no new history entry; a hashchange event fires, which is how a hosting page notices). Returns the link. */
export function writeCode(code) {
  const hash = '#' + cleanCode(code);
  try { if (location.hash !== hash) location.replace(hash === '#' ? '#' : hash); return location.href; } catch { return hash; }
}
