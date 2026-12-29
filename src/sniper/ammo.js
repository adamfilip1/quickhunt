// What flies through the bullet cam instead of a bullet. ammo(name) -> { mesh, span: length of the model in metres, real: how long it really is (0: a bullet in disguise, any size will do), ... }
// small: it is thick, so it has to be shorter than the others; upright: it does not spin around its nose; tumble: end over end, how fast; burst: what it leaves behind; out, hit: sounds. A skin changes nothing about how the shot flies.
import { toy } from '../toys/toys.js';
import '../toys/shots.js';
import '../toys/wear.js';
import { MELON } from './ballistics.js';

const SET = {
  melon: { toy: 'melon', span: 1.1, real: MELON * 2.45, bursts: true }, egg: { toy: 'henegg', span: 0.0555, small: 0.6, tumble: 1.1, bursts: 'egg', hit: 'squish' }, // the hen's own (arms.js)
  duck: { toy: 'duck', span: 1.0, upright: true, out: 'quack', hit: 'squeaky' }, banana: { toy: 'banana', span: 0.95, tumble: 1, hit: 'squish' }, fish: { toy: 'fish', span: 1.0, wiggle: true, hit: 'squish' }, baguette: { toy: 'baguette', span: 1.0, hit: 'crunch' }, carrot: { toy: 'carrot', span: 1.05, hit: 'crunch' },
  hotdog: { toy: 'hotdog', span: 1.0, upright: true, hit: 'squish' }, gnome: { toy: 'gnome', span: 1.0, hit: 'bonk' }, plane: { toy: 'plane', span: 0.97, upright: true, hit: 'boing' }, paper: { toy: 'paper', span: 1.0, tumble: 0.8, hit: 'boing' }, plunger: { toy: 'dart', span: 1.0, hit: 'bonk' },
};
export const AMMO = Object.keys(SET);
export function ammo(name, patch) { const a = SET[name]; if (!a) return null; const mesh = toy(a.toy, patch); mesh.frustumCulled = false; mesh.userData.noShadow = true; return { mesh, ...a }; }
