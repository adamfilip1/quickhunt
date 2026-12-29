// What gets counted in a match, and when. Whoever runs the match counts for everybody, so nothing is counted twice; things about one person are counted by that
// person's own browser. Where it goes and how: count.js. The names are Czech because they are read in the statistics, not in the game.
import { count, trouble, note } from './count.js';
import { PHASE } from './config.js';
import { P, ST, D } from './match.js';
import { SPECIES, edition } from '../animals/species.js';
import { keep, step } from './record.js';

const seen = new Set(), first = k => !seen.has(k) && !!seen.add(k);
const people = n => n === 1 ? '1 člověk' : n < 5 ? n + ' lidé' : n + ' lidí';

/** The match moved on. Called on every computer. @param frame ms a frame takes here, if known */
export function phase(s, m, { frame = 0, quality = '' } = {}) {
  if (m.ph === PHASE.LOBBY || m.ph === PHASE.KIT || !m.P?.length) return; const real = m.P.filter(r => !r[P.BOT] && r[P.ST] !== ST.AWAY).length, host = s.isHost, together = real > 1;
  if (s.me) count('hral', 'Zahrál si aspoň jednu hru');
  if (m.ph === PHASE.PICK && m.r === 0 && first(m.id + ':start') && host) { count(together ? 'hra/s-kamarady' : 'hra/sam-s-boty', together ? 'Začala hra s kamarády' : 'Začala hra jednoho člověka s boty', true); count('lidi-ve-hre/' + real, 'Hru začalo: ' + people(real), true); }
  if (m.ph === PHASE.RESULT && m.S && first(m.id + ':' + m.r)) {
    const [secs, whys, points] = m.S, isBot = id => !!m.P.find(r => r[P.ID] === id)?.[P.BOT], rifles = bots => m.P.filter(r => !!r[P.BOT] === bots && !m.Y.includes(r[P.ID]) && r[P.ST] !== ST.AWAY).length, hunted = rifles(false) > 0;
    keep(m.Y.map((id, i) => ({ id, i, sp: SPECIES[m.SP[i]] })).filter(q => q.sp && whys[q.i] !== 2 && !isBot(q.id)).map(({ id, i, sp }) => [`${m.id}:${m.r}:${i}`, Math.round(Date.now() / 60000), edition(sp), sp.id, secs[i], whys[i] === 0 ? 1 : 0, m.o.huntSeconds, rifles(false), rifles(true), points.find(r => r[0] === id)?.[1] || 0, m.Y.length, m.OO[i].map(o => SPECIES[o]?.id).join(' ')]));
    if (host) {
      if (m.Y.length > 1) count('vic-zvirat-najednou/' + m.Y.length, 'Kolo s víc zvířaty najednou', true);
      m.Y.forEach((id, i) => { const why = whys[i], sp = SPECIES[m.SP[i]]; count('kolo/' + ['prezilo', 'zastreleno', 'odesel'][why], ['Kolo: zvíře přežilo', 'Kolo: zvíře dostali', 'Kolo: hráč se zvířetem odešel'][why], true); if (!sp || why === 2 || isBot(id)) return; const [k, t] = step(secs[i], why === 0), at = q => `zvire${hunted ? '' : '-proti-botum'}/v${edition(q)}/${q.id}/`, who = hunted ? '' : ' (stříleli jen boti)'; count(at(sp) + 'kol', `${sp.name}: odehraná kola${who}`, true); count(at(sp) + k, `${sp.name} ${t}${who}`, true); if (hunted) for (const o of m.OO[i]) if (SPECIES[o]) count(at(SPECIES[o]) + 'nabidnuto', `${SPECIES[o].name}: byl na výběr`, true); });
      for (const d of m.D) count(m.P.some(r => r[P.BOT] && (r[P.ID] === d[D.A] || r[P.ID] === d[D.B])) ? 'duel/s-botem' : 'duel/dva-lide', 'Duel v gulagu', true);
    }
    if (frame > 0) { const fps = 1000 / frame; count(`plynulost/${fps < 25 ? 'pod-25' : fps < 40 ? '25-40' : fps < 55 ? '40-55' : '55-a-vic'}/${quality}`, 'Snímky za sekundu a kvalita obrazu'); }
  }
  if (m.ph === PHASE.PODIUM && first(m.id + ':end') && host) count(together ? 'dohrano/s-kamarady' : 'dohrano/sam-s-boty', 'Hra dohraná až na stupně vítězů', true);
}

/** I am in a lobby. invited: I came through somebody's link. alone(): is nobody else here? */
export function joined(kind, invited, alone) { if (kind === 'solo') return; if (!invited) { count('lobby/zalozil', 'Založil lobby pro kamarády', true); return; } let n = 0; const t = setInterval(() => { const a = alone(); if (a === null) clearInterval(t); else if (!a) { clearInterval(t); count('pozvanka/pripojen', 'Přišel přes pozvánku a spojil se s ostatními'); } else if (++n > 25) { clearInterval(t); count('pozvanka/nikdo-tam-nebyl', 'Přišel přes pozvánku, ale s nikým se nespojil'); } }, 1000); }
export const augment = id => count('augment/' + id, 'Vybraný augment', true);
export const kit = id => count('schopnost/' + id, 'Vybraná schopnost střelce', true);
export const armory = what => count('zbrojnice/' + what, what === 'otevrena' ? 'Otevřel zbrojnici' : 'Koupil si ve zbrojnici za žaludy', what !== 'otevrena');
export const microphone = on => on ? count('mikrofon', 'Zapnul si mikrofon') : trouble('mikrofon');
export const loaded = () => count('nacteno', 'Hra se načetla'), failed = trouble; export { note };
