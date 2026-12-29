// Everything the armory has. Pure data without three.js: the referee reads it too.
// gun: what you shoot with. part: screwed, tied or taped to it, one for each place, always for a price. skin: the paint of the gun (and of the revolver in the gulag).
// shot: what everybody sees flying in the bullet cam. hat: on your head, whatever it is attached to.
// price: acorns; cash: cannot be had for acorns at all. tier: 1 ordinary, 2 special, 3 ridiculous, 4 legendary.
export const KINDS = [['gun', 'Weapons'], ['part', 'Parts'], ['skin', 'Paint'], ['shot', 'Bullets'], ['hat', 'Hats']];
/** Where parts go. Every gun has all of these places. */
export const SLOTS = [['tip', 'Muzzle'], ['top', 'Scope'], ['load', 'Loading'], ['stock', 'Stock'], ['belly', 'Underneath'], ['charm', 'Dangling from it']];
/** The order of what a player has on: [hat, skin, shot, [parts], gun]. */
export const PLACE = { hat: 0, skin: 1, shot: 2, part: 3, gun: 4 };

const hat = (id, name, tier, price, say) => ({ id, kind: 'hat', name, tier, price, say }), skin = (id, name, tier, price, say) => ({ id, kind: 'skin', name, tier, price, say }), shot = (id, name, tier, price, say) => ({ id, kind: 'shot', name, tier, price, say });
const gun = (id, name, tier, price, plus, minus, mods, say, more) => ({ id, kind: 'gun', name, tier, price, plus, minus, mods, say, ...more }), part = (id, slot, name, icon, price, plus, minus, mods, say) => ({ id, kind: 'part', slot, name, icon, tier: price > 330 ? 3 : price > 270 ? 2 : 1, price, plus, minus, mods, say });
export const ITEMS = [
  gun('grandpa', 'Grandpa\'s Rifle', 1, 0, 'Everything about it is all right', 'Nothing about it is special', {}, 'Older than you. Shoots straighter.'),
  gun('double', 'Double Trouble', 2, 700, 'Two shots, one right after the other', 'Then it takes twice as long to load, and bullets fly 10% slower', { twin: 1, speed: 0.9 }, 'Two barrels, one brain cell.'),
  gun('cluck', 'Cluck-47', 3, 0, 'A hen keeps her head still whatever you do. The scope sways 65% less', 'She panics after every shot: 35% longer until the next one', { sway: 0.35, bolt: 1.35 }, 'Free range, about two hundred metres. Shoots eggs.', { cash: true }),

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
  skin('universe', 'The Universe', 4, 25000, 'Slightly used. One careful owner.'),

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

  part('horn', 'tip', 'Gramophone horn', 'fast', 320, 'Bullets fly 30% faster', 'The bolt takes 15% longer', { speed: 1.3, bolt: 1.15 }, 'Now they hear what they are hit by.'),
  part('roll', 'tip', 'Toilet roll silencer', 'steady', 220, 'The rifle sways 20% less', 'Bullets fly 12% slower', { sway: 0.8, speed: 0.88 }, 'Does not silence anything. Handy, though.'),
  part('cone', 'tip', 'Traffic cone', 'target', 260, 'The first hit of a hunt pays 40% more', 'The rifle sways 12% more', { first: 1.4, sway: 1.12 }, 'Bullets keep to their lane.'),
  part('plunger', 'tip', 'Plunger', 'bullet', 360, 'Bullets go through one tree, rock or log', 'The bolt takes 20% longer', { pierce: 1, bolt: 1.2 }, 'For blockages.'),
  part('whisk', 'tip', 'Egg whisk', 'bounce', 340, 'Bullets bounce once, and a bounced hit pays double', 'Bullets fly 10% slower', { ricochet: 1, speed: 0.9 }, 'Scrambles trajectories.'),

  part('trumpet', 'top', 'Ear trumpet', 'ear', 280, 'Sounds show the direction 45% more exactly', 'The bolt takes 8% longer', { hear: 0.55, bolt: 1.08 }, 'What? WHAT?'),
  part('cuckoo', 'top', 'Cuckoo clock', 'eye', 320, 'Your blindfold comes off 2 seconds early', 'The rifle sways 15% more', { early: 2, sway: 1.15 }, 'It is always time.'),
  part('duck', 'top', 'Rubber duck', 'target', 360, 'Hit the animal and see it through everything for 4 seconds', 'The rifle sways 20% more', { mark: 4, sway: 1.2 }, 'Your spotter. Very calm under pressure.'),
  part('umbrella', 'top', 'Cocktail umbrella', 'lungs', 240, 'You can hold your breath twice as long', 'Bullets fly 12% slower', { breath: 2, speed: 0.88 }, 'You are on holiday. Breathe.'),

  part('grease', 'load', 'Bacon grease', 'bolt', 320, 'The bolt is 20% quicker', 'The rifle sways 30% more', { bolt: 0.8, sway: 1.3 }, 'Everything slides, including you.'),
  part('powder', 'load', 'Too much gunpowder', 'fast', 360, 'Bullets fly 45% faster', 'The bolt takes 22% longer', { speed: 1.45, bolt: 1.22 }, 'The label said one spoon.'),
  part('mill', 'load', 'Pepper mill', 'bolt', 280, 'The bolt is 15% quicker', 'Hits pay 8% less', { bolt: 0.85, points: 0.92 }, 'Say when.'),
  part('reel', 'load', 'Fishing reel', 'bolt', 340, 'The bolt is 28% quicker', 'Bullets fly 20% slower', { bolt: 0.72, speed: 0.8 }, 'It was this big.'),

  part('headhunter', 'stock', 'Certificate in heads', 'skull', 380, 'Hits in the head pay 50% more', 'Everything else pays 12% less', { head: 1.7, points: 0.88 }, 'Framed. Not by the police.'),
  part('pillow', 'stock', 'Pillow', 'steady', 300, 'The rifle sways 30% less', 'Changing nests takes half as long again', { sway: 0.7, legs: 1.5 }, 'Five more minutes.'),
  part('seat', 'stock', 'Toilet seat', 'coins', 260, 'Every miss pays 4 points', 'Hits pay 6% less', { missPay: 4, points: 0.94 }, 'Something always comes out of it.'),
  part('teddy', 'stock', 'Teddy bear', 'gulag', 240, 'Winning in the gulag pays 50% more', 'The rifle sways 8% more', { duelPay: 1.5, sway: 1.08 }, 'He has seen things.'),

  part('sandbag', 'belly', 'Sandbag with legs', 'steady', 360, 'The rifle sways 40% less', 'Changing nests takes twice as long to come back', { sway: 0.6, legs: 2 }, 'It has a name. It is Gary.'),
  part('trolley', 'belly', 'Shopping trolley wheel', 'swap', 260, 'You can change nests twice as often', 'It pulls to the left. It really does', { legs: 0.5, pull: 1 }, 'The one that squeaks.'),
  part('chainsaw', 'belly', 'Chainsaw', 'bullet', 420, 'Bullets go through two trees, rocks or logs', 'The rifle sways 35% more', { pierce: 2, sway: 1.35 }, 'Trees? What trees?'),
  part('flamingo', 'belly', 'Garden flamingo', 'steady', 240, 'The rifle sways 25% less', 'You run out of breath 30% sooner', { sway: 0.75, breath: 0.7 }, 'Stands on one leg. So does your aim.'),

  part('sneakers', 'charm', 'Running shoes', 'swap', 240, 'You can change nests 40% sooner', 'The bolt takes 6% longer', { legs: 0.6, bolt: 1.06 }, 'They light up at the heel.'),
  part('horseshoe', 'charm', 'Lucky horseshoe', 'gulag', 260, '20 more health in the gulag', 'The bolt takes 6% longer', { duelHp: 20, bolt: 1.06 }, 'The horse was not so lucky.'),
  part('dice', 'charm', 'Fuzzy dice', 'dice', 300, 'A hit may pay double', 'Or half. The dice decide', { dice: 1 }, 'Your financial adviser.'),
  part('sausages', 'charm', 'String of sausages', 'ear', 300, 'You get 8 points whenever the animal makes a sound', 'The bolt takes 8% longer', { talkPay: 8, bolt: 1.08 }, 'Everybody talks when there is food.'),
  part('fish', 'charm', 'Dried fish', 'burst', 280, 'The hit that ends the hunt pays 50% more', 'You run out of breath 30% sooner', { final: 1.5, breath: 0.7 }, 'You get used to it. Nobody else does.'),
];
export const ITEM = Object.fromEntries(ITEMS.map(i => [i.kind + ':' + i.id, i]));
export const itemsOf = kind => ITEMS.filter(i => i.kind === kind);

/** What a player has on, as it travels: [hat, skin, shot, [parts], gun]. Anything the armory does not know is dropped: it comes from other people's computers. */
export function cleanWear(w) {
  if (!Array.isArray(w)) return null; const one = (k, v) => typeof v === 'string' && ITEM[k + ':' + v] ? v : '', full = new Set(), parts = []; for (const v of Array.isArray(w[3]) ? w[3].slice(0, 12) : []) { const p = one('part', v) && ITEM['part:' + v]; if (p && !full.has(p.slot)) { full.add(p.slot); parts.push(v); } }
  const g = one('gun', w[4]), out = [one('hat', w[0]), one('skin', w[1]), one('shot', w[2]), parts, g === 'grandpa' ? '' : g]; return out.some(x => x.length) ? out : null;
}
const TIMES = new Set(['bolt', 'sway', 'breath', 'speed', 'points', 'head', 'final', 'hear', 'duelPay', 'first', 'legs', 'air']);   // the others add up
/** The gun and its parts as modifiers, on top of what the augments have done to M. */
export function fitParts(M, wear) { if (wear) for (const p of [ITEM['gun:' + wear[4]], ...(wear[3] || []).map(id => ITEM['part:' + id])]) if (p) for (const [k, v] of Object.entries(p.mods)) M[k] = TIMES.has(k) ? M[k] * v : (M[k] || 0) + v; return M; }
/** The same clothes with one thing changed: what it would be like to have it. */
export function tryOn(wear, kind, id) { const w = [0, 1, 2, 3, 4].map(i => i === 3 ? [...(wear?.[3] || [])] : wear?.[i] || ''); if (kind === 'part') w[3] = [...w[3].filter(x => ITEM['part:' + x]?.slot !== ITEM['part:' + id]?.slot), id]; else w[PLACE[kind]] = id; return w; }
/** Bots dress up as well. They have no taste. */
export function botWear(rnd) { const any = k => { const L = itemsOf(k).filter(i => i.tier < 4); return L[Math.floor(rnd() * L.length)].id; }; return cleanWear([rnd() < 0.55 ? any('hat') : '', '', rnd() < 0.5 ? any('shot') : '', [], rnd() < 0.15 ? 'cluck' : '']); }

/** What a finished match is worth. place: from 0; of: how many played; titles: how many; real: people, not bots. */
export function wages({ points, place, of, titles, real }) { const p = Math.max(0, Math.round(points / 10)), prize = of < 2 ? 0 : place === 0 ? 50 : place === 1 && of > 2 ? 30 : place === 2 && of > 3 ? 15 : 0, all = p + prize + titles * 8 + 10; return { points: p, prize, titles: titles * 8, played: 10, total: Math.round(all * (real > 1 ? 1 : 0.5)), half: real < 2 }; }
export const WELCOME = 150;      // everybody starts with a hat's worth, or a cheap part
