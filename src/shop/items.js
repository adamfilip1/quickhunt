// Everything the armory has. Pure data without three.js: the referee reads it too.
// hat: on your head, whatever it is attached to. skin: the rifle (and the revolver in the gulag). shot: what everybody sees flying in the bullet cam. part: changes how the rifle shoots, always for a price.
// price: acorns. tier: 1 ordinary, 2 special, 3 ridiculous.
export const KINDS = [['hat', 'Hats'], ['skin', 'Rifles'], ['shot', 'Bullets'], ['part', 'Rifle parts']];
export const PARTS_MAX = 2;      // how many parts fit on one rifle

const hat = (id, name, tier, price, say) => ({ id, kind: 'hat', name, tier, price, say }), skin = (id, name, tier, price, say) => ({ id, kind: 'skin', name, tier, price, say }), shot = (id, name, tier, price, say) => ({ id, kind: 'shot', name, tier, price, say }), part = (id, name, icon, price, plus, minus, mods, say) => ({ id, kind: 'part', name, icon, tier: 2, price, plus, minus, mods, say });
export const ITEMS = [
  hat('party', 'Party hat', 1, 90, 'Every day is somebody\'s birthday.'),
  hat('egg', 'Sunny side up', 1, 120, 'The hen has questions.'),
  hat('cone', 'Traffic cone', 1, 140, 'It was like this when I found it.'),
  hat('plunger', 'Plunger', 1, 140, 'Holds in any wind.'),
  hat('pot', 'Saucepan', 1, 160, 'Bulletproof, according to the manual.'),
  hat('propeller', 'Propeller cap', 2, 240, 'Turns faster when you run. Does not help.'),
  hat('chef', 'Chef\'s hat', 2, 240, 'Today\'s special is you.'),
  hat('duck', 'Rubber duck', 2, 280, 'Your lookout.'),
  hat('cheese', 'Wedge of cheese', 2, 280, 'Attracts exactly one kind of enemy.'),
  hat('viking', 'Viking helmet', 2, 320, 'Historically wrong, emotionally right.'),
  hat('lampshade', 'Lampshade', 2, 320, 'Nobody looks twice at furniture.'),
  hat('sombrero', 'Sombrero', 2, 340, 'Shade for you and two friends.'),
  hat('cactus', 'Pot plant', 3, 460, 'Do not pet the animal.'),
  hat('cake', 'Birthday cake', 3, 520, 'Five candles, one bullet.'),
  hat('unicorn', 'Unicorn', 3, 560, 'Now they will never believe the witnesses.'),
  hat('mirrorball', 'Mirror ball', 3, 640, 'Stealth is for people without confidence.'),

  skin('cow', 'Holy cow', 1, 160, 'Moos when nobody is listening.'),
  skin('caution', 'Road works', 1, 160, 'Hard hats are recommended downrange.'),
  skin('cheese', 'Aged 24 months', 1, 200, 'Lighter, because of the holes.'),
  skin('tiles', 'Bathroom', 1, 200, 'Wipes clean.'),
  skin('leopard', 'Aunt on holiday', 2, 280, 'Goes with everything she owns.'),
  skin('sofa', 'Grandma\'s sofa', 2, 320, 'You are not allowed to sit on it.'),
  skin('gingerbread', 'Gingerbread', 2, 340, 'Contains nuts.'),
  skin('pizza', 'Pepperoni', 2, 360, 'Thirty minutes or it is free.'),
  skin('jumper', 'Ugly jumper', 2, 360, 'She knitted it herself. You have to wear it.'),
  skin('melon', 'Seedless', 2, 360, 'It has seeds.'),
  skin('porcelain', 'Good china', 3, 540, 'Only for guests.'),
  skin('glitter', 'Unicorn sneeze', 3, 600, 'You will find it in your carpet for years.'),
  skin('gold', 'Compensation', 3, 900, 'We are not asking.'),

  shot('carrot', 'Carrot', 1, 120, 'Good for the eyes.'),
  shot('baguette', 'Baguette', 1, 140, 'Two days old, so it penetrates.'),
  shot('banana', 'Banana', 1, 140, 'Potassium at 640 metres per second.'),
  shot('paper', 'Toilet paper', 1, 160, 'Three layers of justice.'),
  shot('hotdog', 'Hot dog', 2, 220, 'With mustard. We are not animals.'),
  shot('fish', 'Mackerel', 2, 260, 'Fresh when it left.'),
  shot('plane', 'Paper plane', 2, 260, 'Folded in maths.'),
  shot('duck', 'Rubber duck', 2, 300, 'Squeaks on impact.'),
  shot('plunger', 'Plunger', 2, 300, 'For blockages at long range.'),
  shot('gnome', 'Garden gnome', 3, 480, 'He volunteered.'),

  part('powder', 'Too much gunpowder', 'fast', 320, 'Bullets fly 30% faster', 'The bolt takes 15% longer', { speed: 1.3, bolt: 1.15 }, 'The label said one spoon.'),
  part('grease', 'Bacon grease', 'bolt', 320, 'The bolt is 20% quicker', 'The rifle sways 30% more', { bolt: 0.8, sway: 1.3 }, 'Everything slides, including you.'),
  part('sandbag', 'Sandbag with legs', 'steady', 360, 'The rifle sways 40% less', 'Changing nests takes twice as long to come back', { sway: 0.6, legs: 2 }, 'It has a name. It is Gary.'),
  part('yoga', 'Yoga DVD', 'lungs', 280, 'You can hold your breath twice as long', 'Bullets fly 12% slower', { breath: 2, speed: 0.88 }, 'Breathe in. Regret. Breathe out.'),
  part('trumpet', 'Ear trumpet', 'ear', 280, 'Sounds show the direction 45% more exactly', 'The bolt takes 8% longer', { hear: 0.55, bolt: 1.08 }, 'What? WHAT?'),
  part('sneakers', 'Running shoes', 'swap', 260, 'You can change nests twice as often', 'The rifle sways 15% more', { legs: 0.5, sway: 1.15 }, 'They light up at the heel.'),
  part('headhunter', 'Certificate in heads', 'skull', 380, 'Hits in the head pay 50% more', 'Everything else pays 12% less', { head: 1.7, points: 0.88 }, 'Framed, on the stock.'),
  part('horseshoe', 'Lucky horseshoe', 'gulag', 300, '20 more health in the gulag', 'The bolt takes 6% longer', { duelHp: 20, bolt: 1.06 }, 'The horse was not so lucky.'),
];
export const ITEM = Object.fromEntries(ITEMS.map(i => [i.kind + ':' + i.id, i]));
export const itemsOf = kind => ITEMS.filter(i => i.kind === kind);

/** What a player has on, as it travels: [hat, skin, shot, [parts]]. Anything the armory does not know is dropped: it comes from other people's computers. */
export function cleanWear(w) {
  if (!Array.isArray(w)) return null; const one = (k, v) => typeof v === 'string' && ITEM[k + ':' + v] ? v : ''; const out = [one('hat', w[0]), one('skin', w[1]), one('shot', w[2]), [...new Set(Array.isArray(w[3]) ? w[3].filter(v => one('part', v)) : [])].slice(0, PARTS_MAX)]; return out[0] || out[1] || out[2] || out[3].length ? out : null;
}
/** The parts of a rifle as modifiers, on top of what the augments have done to M. */
export function fitParts(M, wear) { for (const id of wear?.[3] || []) { const p = ITEM['part:' + id]; if (p) for (const [k, v] of Object.entries(p.mods)) M[k] = k === 'duelHp' ? M[k] + v : M[k] * v; } return M; }
/** Bots dress up as well. They have no taste. */
export function botWear(rnd) { const any = k => { const L = itemsOf(k); return L[Math.floor(rnd() * L.length)].id; }; return cleanWear([rnd() < 0.55 ? any('hat') : '', '', rnd() < 0.5 ? any('shot') : '', []]); }

/** What a finished match is worth. place: from 0; of: how many played; titles: how many; real: people, not bots. */
export function wages({ points, place, of, titles, real }) { const p = Math.max(0, Math.round(points / 10)), prize = of < 2 ? 0 : place === 0 ? 50 : place === 1 && of > 2 ? 30 : place === 2 && of > 3 ? 15 : 0, all = p + prize + titles * 8 + 10; return { points: p, prize, titles: titles * 8, played: 10, total: Math.round(all * (real > 1 ? 1 : 0.5)), half: real < 2 }; }
export const WELCOME = 150;      // everybody starts with a hat's worth
