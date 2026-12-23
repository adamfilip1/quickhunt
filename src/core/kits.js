// What a sniper can do besides shooting. Everybody picks one before the first round and keeps it for the match; Space uses it. Pure data, Node-safe.
// What each one does: gear.js (things everybody sees), sniperplay.js (what changes for me), hostsim.js (bots). cd in seconds.
export const KITS = [
  { id: 'molotov', icon: 'bottle', cd: 20, name: 'Molotov',      desc: 'Throw it where you aim. It burns for 7 seconds and nobody camps in a fire.' },
  { id: 'flash',   icon: 'bang',   cd: 18, name: 'Flashbang',    desc: 'Throw it where you aim. An animal within 8 metres is blind and slow for 3 seconds.' },
  { id: 'sonar',   icon: 'ping',   cd: 22, name: 'Sonar',        desc: 'One ping. All snipers see the animal through everything for 2.5 seconds.' },
  { id: 'hound',   icon: 'paw',    cd: 30, name: 'Good boy',     desc: 'Send the dog. It finds the animal, bites its heels and tells everybody where they are.' },
  { id: 'rush',    icon: 'cup',    cd: 20, name: 'Espresso',     desc: 'Five seconds of working the bolt three times as fast.' },
  { id: 'focus',   icon: 'lungs',  cd: 18, name: 'Inner peace',  desc: 'Six seconds without any sway, and a dot shows where to aim.' },
];
export const KIT_BY_ID = Object.fromEntries(KITS.map(k => [k.id, k]));
/** Those a bot knows how to use. */
export const BOT_KITS = ['molotov', 'sonar', 'rush'];
export const RUSH = { seconds: 5, bolt: 0.33 }, FOCUS = 6;
