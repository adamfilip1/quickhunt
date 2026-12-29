// What people wear: the king his crown, everybody else what they have picked in the armory (src/shop). On the animal they play, in the nest, in the gulag and on the last screen.
import { P } from './match.js';
import { HATS, hat, whirl } from '../toys/wear.js';

/** Whoever has won the last match in this lobby. */
export const kingOf = m => m?.C?.[0] ?? null;
export const outfit = (m, id) => m?.P.find(r => r[P.ID] === id)?.[P.WEAR] || null;
/** Name of the hat on this head, or null. A crown goes over everything. */
export const hatOf = (m, id) => kingOf(m) === id ? 'crown' : HATS[outfit(m, id)?.[0]] ? outfit(m, id)[0] : null;
/** What flies out of it instead of a bullet, or null. A hen lays eggs unless somebody tells her otherwise. */
export const shotOf = (m, id) => { const w = outfit(m, id); return w?.[2] || (w?.[4] === 'cluck' ? 'egg' : null); };
/** Which gun somebody shoots with, or '' for grandpa's. */
export const gunOf = (m, id) => outfit(m, id)?.[4] || '';
/** How big a hat has to be for an animal, in metres. Small heads get hats that are a little too big, or nobody would see them. */
export function hatSize(model, name) { const r = model.anchor('head').r, h = HATS[name]; return Math.min(1.15, Math.max(0.11, model.height * 0.13, r * 1.62)) * (h?.fit || 1); }

/** Puts the right hat on one animal (and on its copies: nobody gives the real one away) and keeps it there. k: a place to remember it, one per animal. */
export function dressAnimal(k, m, id, models, patch, dt, v = 0) {
  const name = hatOf(m, id), sig = name + ':' + models.length; if (k.hat !== sig || k.on?.some((h, i) => h.model !== models[i])) { undress(k); k.hat = sig; k.on = models.map(model => { if (!name || !model) return { model }; const q = hat(name, patch); return { model, mesh: q.mesh, off: model.wear(q.mesh, 'head', hatSize(model, name), Math.min(0.1, q.how.low)) }; }); } for (const h of k.on) if (h.mesh) whirl(h.mesh, dt, 3 + v * 4);
}
export function undress(k) { for (const h of k.on || []) h.off?.(); k.on = null; k.hat = null; }
