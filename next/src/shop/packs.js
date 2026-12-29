// What can be bought with a card: things, never acorns. Acorns only come from hunts, so nobody pays for a currency and nobody is left with half of one.
// The price that counts is the one in Stripe; label is what the armory writes on the button.
import { ITEMS } from './items.js';

export const PACKS = [
  { id: 'cluck', name: 'Cluck-47', say: 'One hen, one scope, a lifetime of explaining.', label: '€4.99', items: ['gun:cluck'] },
  { id: 'parts', name: 'The toolbox', say: 'All 26 parts. One for each place, on every weapon.', label: '€3.99', kinds: ['part'] },
  { id: 'guns', name: 'Paint and ammunition', say: 'Every ordinary paint and everything that comes out of a barrel.', label: '€4.99', kinds: ['skin', 'shot'] },
  { id: 'hats', name: 'The whole hat rack', say: 'All hats. For all your heads.', label: '€3.99', kinds: ['hat'] },
  { id: 'all', name: 'Everything, forever', say: 'All of it, and whatever we think of later. Everything except The Universe.', label: '€12.99', kinds: ['gun', 'part', 'skin', 'shot', 'hat'], later: true },
  { id: 'universe', name: 'The Universe', say: 'We are as surprised as you are.', label: '€49.99', items: ['skin:universe'] },
];
/** What is in a pack. Nothing legendary hides in a bundle. */
export const packItems = id => { const p = PACKS.find(p => p.id === id); return !p ? [] : p.items || ITEMS.filter(i => p.kinds.includes(i.kind) && i.tier < 4 && i.id !== 'grandpa').map(i => i.kind + ':' + i.id); };
/** The cheapest way to have a thing for money. */
export const packFor = key => PACKS.find(p => p.items?.includes(key)) || PACKS.find(p => packItems(p.id).includes(key));
