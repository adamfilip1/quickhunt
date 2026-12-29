// The words of the interface. Pure data and small pure functions, Node-safe. Short, dry, and true to the rules.

/** Loading screen. Every one of these is a real rule or a real warning. */
export const TIPS = [
  'At least one nest can always see the animal. It is rarely yours.',
  'If you hear a cow, somebody is talking.',
  'Bushes hide you. They do not stop bullets. Trees do both.',
  'Hold your breath for a steady shot. Remember to start again afterwards.',
  'A running deer needs a lead of about one deer.',
  'The giraffe knows it is not hidden. Please do not bring it up.',
  'A turtle in its shell rolls downhill until there is no more hill. Shooting at it makes it faster.',
  'Two hits at the same moment are settled like adults: with pistols.',
  'Some animals bring copies of themselves. Shooting a copy costs 50 points.',
  'Birds leave when something big walks underneath them. Take the hint.',
  'Head or heart and it is over at once. The heart is right behind the front leg.',
  'Tails grow back. Shooting one does not end anything.',
  'The hippo is bulletproof. Its eyes, ears and bottom are not.',
  'The elephant is paid double. The elephant has earned it.',
  'Whispering is also talking. So is laughing at the elephant.',
  'A bullet needs an eighth of a second to get there. Aim at the near future.',
  'After half a minute every scope sees heat. After three quarters it rains lead.',
  'Always the same tree in the way? Press R and move to the next nest.',
  'The big ones have the better tricks. They need them.',
  'Several animals at once? Set it in the lobby. Whoever is shot first gets to watch.',
  'Too loud? M is mute, plus and minus do the rest.',
  'The land shark is not native to this forest. We have asked.',
  'The goat is not dead. The goat is never dead.',
  'Two people in the gulag? Press 1 or 2 and put points on one of them. Whoever is right gets double.',
  'Titles at the end pay 60 points each. Nobody has won before they are handed out.',
  'The winner keeps the crown for the next match. It fits every animal, and it is worth 100 to whoever brings it down.',
  'Acorns buy hats. Hats do not stop bullets.',
  'A part always takes something for what it gives. That is how parts are.',
  'If a rifle clucks, it is not broken.',
  'Double Trouble has two barrels. The second one is for the excuse.',
  'Never heard of Gary? He is a sandbag. He carries half of this forest.',
  'The wheel pulls to the left. It says so on the box.',
  'Anything in the armory can be tried on bots for free. Bots have no lawyers.',
  'Nobody knows who left the banana there.',
  'All animals recover fully before the next round. Most friendships do too.',
];

/** Used when somebody presses play without a name. */
export const NAMES = ['Nervous Gary', 'Cousin Ivan', 'Big Trevor', 'Quiet Linda', 'One-Eyed Pete', 'Uncle Dieter', 'Loud Susan', 'Doctor Moss', 'Barely Barry', 'Old Vlasta'];

/** What both hunters are doing during the tantrum: [left, right]. ui.screen('dispute', { cue: 0, 1, 2 ... }) */
export const CUES = [
  ['taking it well', 'also taking it well'],
  ['asks for a recount', 'is against a recount'],
  ['counting to ten', 'stuck on four'],
  ['never cared about points', 'cares about points'],
  ['wants to speak to the forest', 'is speaking to the forest'],
  ['doing breathing exercises', 'has stopped breathing'],
  ['would like that noted', 'has broken the pencil'],
  ['is fine', 'is visibly not fine'],
];

/** How to play: four steps, drawn in art.js. */
export const HOWTO = [
  ['Be the animal', 'You get four random ones and a few seconds to choose. Everyone else picks an upgrade for the rifle.'],
  ['Run', 'You get a head start. Your map shows every nest, and an orange line means that one sees you. Sit still and the crows give you away. After half a minute the snipers get heat scopes, then buckshot.'],
  ['Shut up', 'The animal\'s microphone is live, that is why everybody has to switch one on. Say a word and everybody hears a cow, exactly where you are.'],
  ['Shoot, watch, argue', 'Right mouse button for the scope, left to fire, R for the next nest, Space for the trick you picked. Head or heart ends it at once, a leg makes it limp, a tail does nothing. Two hits at once are settled in the gulag.'],
];
export const HOWTO_SCORE = 'The animal scores for every second it survives, snipers for every hit. The titles at the end pay too, so nobody has won before it is over. Acorns from every match buy hats and worse in the armory.';

/** Key list in the pause panel. The lead edits this when a binding changes. [keys, what it does]; keys in the icon form of keys() in parts.js. */
export const KEYS = {
  Sniper: [['Mouse', 'Aim'], ['RMB C', 'Look through the scope and back'], ['LMB', 'Shoot'], ['Wheel', 'Zoom'], ['Shift', 'Hold your breath'], ['R', 'Move to the next free nest'], ['Space', 'Your trick: what you picked before the first round'], ['F G', 'Use your gadgets']],
  Animal: [['W A S D', 'Move'], ['Shift', 'Sprint'], ['C', 'Crouch and sneak'], ['E', 'Dodge the way you are pushing'], ['Space', 'Special ability'], ['Mouse', 'Look around']],
  Everyone: [['1 2', 'Bet on one of the two in the gulag'], ['M', 'Sound off and on'], ['\u2212 +', 'Quieter, louder'], ['Esc', 'This panel']],
  Gulag: [['W A S D', 'Move'], ['LMB', 'Shoot'], ['R', 'Reload'], ['C', 'Crouch'], ['Shift', 'Sprint']],
};

export const MIC_TEXT = {
  why: 'The animal needs a voice, and that is you. While you are the animal your microphone is live: every word becomes a noise, and the snipers hear where it comes from.',
  off: 'Everybody has to switch it on before the hunt can start. Your voice never leaves this computer, only how loud and how high it is.',
  asking: 'Your browser is asking for permission. Say yes.',
  check: 'It is on. Now say something, so that we know it works. "Moo" is traditional.',
  silent: 'We hear nothing at all. Unmute yourself, or choose another microphone next to the address bar.',
  ok: 'It works. It only listens while you are the animal.',
  denied: 'The browser is blocking the microphone. Allow it next to the address bar and try again.',
  missing: 'No microphone found. Plug one in and try again.',
  unavailable: 'This page is not allowed to use a microphone here.',
  none: 'You play without a microphone. Your animal will talk all by itself. A lot.',
};
/** What the button says that has to be pressed next. */
export const MIC_DO = { off: 'Turn on the microphone', asking: 'Say yes to the browser', check: 'Say something', silent: 'Say something', denied: 'Try the microphone again', missing: 'Try the microphone again', unavailable: 'Try the microphone again', none: 'I found a microphone', ok: 'Test it again' };

export const TIER = { 1: ['silver', 'Silver'], 2: ['gold', 'Gold'], 3: ['prism', 'Prismatic'] };

const pick = (a, seed) => a[Math.abs(Math.floor(seed || 0)) % a.length];
const lower = name => /^(Someone|Land)/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name.toLowerCase();

/** What a survival time is worth: half a minute is good, a whole one almost never happens. */
export function grade(sec, away) {
  if (away) return 'The whole minute. That almost never happens.';
  return sec < 8 ? 'That was a warm-up.' : sec < 16 ? 'Short, but memorable.' : sec < 25 ? 'Respectable.' : sec < 35 ? 'That is a good one.' : sec < 48 ? 'That is a very good one.' : 'So close to the whole minute.';
}

/**
 * Optional wording for the result screen, in the same voice.
 * @param {{species:{name:string}, who:string, survived:number, by?:string|null, seed?:number}} o  by = who fired the last shot, null = it got away
 * @returns {{title:string, sub:string}}
 */
export function resultText({ species, who, survived, by = null, seed = 0 }) {
  const a = lower(species.name), sec = Math.round(survived), the = a.startsWith('someone') ? a : `the ${a}`, The = the.charAt(0).toUpperCase() + the.slice(1);
  if (!by) return { title: `${The} got away`, sub: grade(sec, true) + ' ' + pick([`${who} is unbearable now.`, `${who} would like everyone to know how easy that was.`, `All those rifles, and ${who} is going home for dinner.`, `${who} has already started telling the story.`], seed) };
  return { title: `${The} lasted ${sec} seconds`, sub: grade(sec) + ' ' + pick([`${by} had the last word. It was a bullet.`, `${who} is survived by everyone else. ${by} fired last.`, `${by} fired last. ${who} says it was lag.`, `Final shot by ${by}. ${who} has no further comment.`], seed) };
}

/** The same when several animals ran at once. list: [{ who, species, sec, why: 0 got away | 1 shot | 2 left }] */
export function resultMany({ list, by = null, seed = 0 }) {
  const free = list.filter(q => q.why === 0), best = [...list].sort((a, b) => b.sec - a.sec)[0], one = q => `${q.who} ${Math.round(q.sec)} s`, all = [...list].sort((a, b) => b.sec - a.sec).map(one).join(', ');
  if (free.length === list.length) return { title: list.length === 2 ? 'Both got away' : 'They all got away', sub: `${grade(best.sec, true)} ${pick(['The rifles would like a word with their owners.', 'Nobody wants to talk about it.', 'All that ammunition.'], seed)}` };
  if (free.length) return { title: free.length === 1 ? `Only ${free[0].who} got away` : `${free.length} of ${list.length} got away`, sub: `${all}. ${pick(['The others were very brave.', 'The others are resting.'], seed)}` };
  return { title: 'Nobody got away', sub: `${all}.${by ? ' ' + pick([`${by} had the last word. It was a bullet.`, `${by} fired last.`, `Final shot by ${by}.`], seed) : ''}` };
}

/**
 * Optional wording for a missed shot. dist in metres, side 'left'|'right'|null, high true/false/null.
 * @returns {{title:string, sub:string, tone:'miss'}}
 */
export function missText({ dist, side = null, high = null }) {
  const cm = dist < 0.995 ? `${Math.round(dist * 100)} cm` : `${dist.toFixed(1)} m`;
  const v = high === null ? '' : high ? 'High' : 'Low', sd = side ? `${v ? ' and to' : 'To'} the ${side}` : '';
  return { title: `Missed by ${cm}`, sub: (v + sd) || 'Close is not a score', tone: 'miss' };
}
