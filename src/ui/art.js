// Drawings bigger than an icon: the title sign with real bullet holes, the "no photo on file" plate, contour lines, the how-to pictures.
import { s } from './dom.js';
import { TRACKS, TRACK_OF, ICONS, draw } from './icons.js';

let uid = 0;
const rnd = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };   // small repeatable random numbers

/** A ragged round hole. */
function hole(x, y, r, seed, ragged = 0.16) {
  const R = rnd(seed), k = 13; let d = '';
  for (let i = 0; i < k; i++) { const a = i / k * 6.2832, q = r * (1 - ragged / 2 + R() * ragged); d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}`; }
  return d + 'z';
}

const W = 592, H = 408;                                                              // the sign, in its own units
const words = () => [['HUNT', { x: -6, y: 175, 'font-size': 250 }], ['AND', { transform: 'translate(581 177) rotate(-90)', 'font-size': 117 }], ['SHOOT', { x: -6, y: 397, 'font-size': 250 }]].map(([w, at]) => { const t = s('text', at); t.textContent = w; return t; });

/** The same sign before anybody painted it. fill(0..1) paints it from the left: the loading bar. */
export function blankSign() {
  const id = `fg-sign-${++uid}`, r = s('rect', { x: -10, y: -20, width: 0, height: H + 40 });
  const el = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fg-sign', 'aria-hidden': 'true' }, s('defs', {}, s('clipPath', { id }, r)), s('g', { class: 'fg-sign__bare' }, words()), s('g', { fill: 'currentColor', 'clip-path': `url(#${id})` }, words()));
  return { el, fill(v) { r.setAttribute('width', ((W + 14) * v).toFixed(1)); } };
}

/**
 * The title as a sign that people have been shooting at. The holes are holes: you see the forest through them.
 * @returns {{ el: SVGElement, shoot(clientX, clientY): boolean, hit(x, y): void }} shoot() adds a hole where the visitor clicks
 */
export function sign() {
  const id = `fg-sign-${++uid}`;
  const holes = s('g', { fill: '#000' }), chips = s('g', {}), cracks = s('g', {});
  const mask = s('mask', { id: `${id}-m`, maskUnits: 'userSpaceOnUse', x: -40, y: -40, width: W + 80, height: H + 80 }, s('rect', { x: -40, y: -40, width: W + 80, height: H + 80, fill: '#fff' }), holes);
  const clip = s('clipPath', { id: `${id}-c` }, words());
  const el = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fg-sign', 'aria-hidden': 'true' }, s('defs', {}, mask, clip), s('g', { mask: `url(#${id}-m)` }, s('g', { fill: 'currentColor' }, words()), s('g', { 'clip-path': `url(#${id}-c)` }, cracks, chips)));
  let n = 0;
  function hit(x, y, r = 8.5) {
    if (holes.childNodes.length > 40) return;
    const seed = Math.round(x * 31 + y * 17) + n++, R = rnd(seed), path = (d, fill, more) => s('path', { d, fill, ...more });
    for (let i = 0; i < 5; i++) {                                                     // hairline cracks in the enamel
      const a = R() * 6.28, b = a + (R() - .5) * .8, l = r * (1.9 + R() * 1.3), at = (q, k) => `${(x + Math.cos(q) * l * k).toFixed(1)} ${(y + Math.sin(q) * l * k).toFixed(1)}`;
      cracks.append(path(`M${x} ${y}L${at(a, .65)}L${at(b, 1)}`, 'none', { stroke: '#7d897b', 'stroke-width': 1.1 }));
    }
    chips.append(path(hole(x, y, r * 1.72, seed + 5, .42), '#a9b3a4'), path(hole(x, y, r * 1.45, seed + 6, .3), '#6d796c'));   // bare metal where the paint flew off
    chips.append(path(hole(x - r * .07, y - r * .09, r * 1.2, seed + 9, .12), '#2c352c'), path(hole(x + r * .1, y + r * .13, r * 1.13, seed + 11, .1), '#cfd6c8'));   // the rim, bent inwards: dark above, lit below
    holes.append(path(hole(x, y, r, seed, .1), '#000'));
  }
  return { el, hit, shoot(cx, cy) { const m = el.getScreenCTM(); if (!m) return false; const p = new DOMPoint(cx, cy).matrixTransform(m.inverse()); hit(p.x, p.y, 6.5 + Math.random() * 3); return true; } };
}

/** Contour lines of a made-up valley on a canvas. Used where there is no picture yet. */
export function contours(canvas, { seed = 1, colour = 'rgba(168,183,156,.16)', gap = 0.16, cell = 14, zoom = 1 } = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = canvas.clientWidth || 320, hh = canvas.clientHeight || 240; canvas.width = w * dpr; canvas.height = hh * dpr;
  const c = canvas.getContext('2d'); if (!c) return; c.scale(dpr, dpr); c.strokeStyle = colour; c.lineJoin = 'round';
  const R = rnd(seed), wave = Array.from({ length: 6 }, (_, i) => [(R() - .5) * .011 * (1 + i * .55) / zoom, (R() - .5) * .011 * (1 + i * .55) / zoom, R() * 6.28, 1 / (1 + i * .5)]);
  const f = (x, y) => { let v = 0; for (const [a, b, p, k] of wave) v += Math.sin(x * a + y * b + p) * k; return v; };
  const nx = Math.ceil(w / cell) + 1, ny = Math.ceil(hh / cell) + 1, g = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = f(i * cell, j * cell);
  for (let L = -3, q = 0; L < 3; L += gap, q++) {                                    // marching squares, one level at a time
    c.lineWidth = q % 5 ? 1 : 2; c.beginPath();
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = g[j * nx + i] - L, b = g[j * nx + i + 1] - L, d = g[(j + 1) * nx + i + 1] - L, e = g[(j + 1) * nx + i] - L, x = i * cell, y = j * cell, pt = [];
      if (a * b < 0) pt.push(x + cell * a / (a - b), y); if (b * d < 0) pt.push(x + cell, y + cell * b / (b - d)); if (e * d < 0) pt.push(x + cell * e / (e - d), y + cell); if (a * e < 0) pt.push(x, y + cell * a / (a - e));
      for (let k = 0; k + 3 < pt.length; k += 4) { c.moveTo(pt[k], pt[k + 1]); c.lineTo(pt[k + 2], pt[k + 3]); }
    }
    c.stroke();
  }
}

/** A hunter of 1.8 m, in centimetres, feet at y = 180. For scale. */
const HUNTER = ['M14 15h32v5H14zM20 3h20l2 11H18z', 'M30 20a8.5 8.5 0 0 1 8.5 8.5c0 5-3.5 9-8.5 9s-8.5-4-8.5-9A8.5 8.5 0 0 1 30 20z', 'M15 46c1-4 6-6 15-6s14 2 15 6l6 50h-7l-3-27 1 43H18l1-43-3 27H9z', 'M18.5 114h10.8L28 180H17.5zM30.7 114h10.8l1 66H32z', '~3.5 M50 28l3 104'];

/**
 * What a card shows when there is no picture: the footprint and the animal's real size next to a person.
 * @param {{id:string,len:number,h:number}} sp species
 */
export function plate(sp) {
  const W = 320, H = 240, ground = 204, k = Math.min(150 / Math.max(1.8, sp.h), 176 / (sp.len + 0.2)), px = k / 100;       // metres -> px, cm -> px
  const bw = sp.len * k, bh = sp.h * k, bx = Math.min(W - bw - 52, 108), dash = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-dasharray': '5 4', opacity: .75 };
  const g = s('g', { transform: 'translate(150 6) scale(4.4)', opacity: .13 }), man = s('g', { transform: `translate(${34 - 12 * px} ${ground - 180 * px}) scale(${px})`, opacity: .55 });
  draw(g, TRACKS[TRACK_OF[sp.id] || 'canine']); draw(man, HUNTER);
  const small = s('g', { transform: `translate(${bx + bw / 2} ${ground - bh / 2}) scale(${Math.min(bw, bh) / 48 * .8}) translate(-24 -24)` }); draw(small, TRACKS[TRACK_OF[sp.id] || 'canine']);
  const label = (x, y, t, anchor) => { const e = s('text', { x, y, 'font-size': 17, fill: 'currentColor', 'text-anchor': anchor }); e.textContent = t; return e; };
  return s('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid slice', class: 'fg-plate', 'aria-hidden': 'true' },
    g, man, s('rect', { x: bx, y: ground - bh, width: bw, height: bh, ...dash }), small,
    s('path', { d: `M14 ${ground}H${W - 14}`, stroke: 'currentColor', 'stroke-width': 2, opacity: .6 }),
    label(bx + bw / 2, ground + 21, `${sp.len} m`, 'middle'), label(bx + bw + 6, ground - bh / 2 + 6, `${sp.h} m`, 'start'));
}

// ---- how to play, 240 x 140 each. Chalk on forest, one thing in blaze orange.
const el = (x, y, rx, ry, deg = 0) => s('ellipse', { cx: x, cy: y, rx, ry, transform: `rotate(${deg} ${x} ${y})` });
const pic = (...kids) => s('svg', { viewBox: '0 0 240 140', class: 'fg-how__pic', 'aria-hidden': 'true', fill: 'currentColor' }, ...kids);
const word = (x, y, t, size, cls) => { const e = s('text', { x, y, 'font-size': size, class: cls, 'text-anchor': 'middle' }); e.textContent = t; return e; };
const at = (name, x, y, k, cls, set = ICONS) => { const g = s('g', { transform: `translate(${x} ${y}) scale(${k})`, class: cls || '' }); return draw(g, set[name]); };

/** The picture for step 0..3. */
export function howtoPicture(i) {
  if (i === 0) {                                                                    // four tags on a cord, one of them taken
    const tag = (x, y, name, on) => s('g', { transform: `translate(${x} ${y}) rotate(${on ? 5 : 0} 22 6)` }, s('path', { d: 'M9 0h26l9 9v67H0V9zM22 4.5a4 4 0 1 0 .01 0z', 'fill-rule': 'evenodd', class: on ? 'is-hot' : '' }), at(name, 7, 24, .63, 'is-ink', TRACKS));
    return pic(s('path', { d: 'M-10 24Q120 42 250 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, opacity: .6 }), tag(12, 22, 'round'), tag(67, 26, 'bird'), tag(126, 26, 'feline', true), tag(184, 22, 'snake'));
  }
  if (i === 1) return pic(                                                          // a giraffe behind a bush
    s('g', { class: 'is-hot' }, s('path', { d: 'M121 122l4-84 17-1 13 85z' }), s('path', { d: 'M143 27c-3-5-10-7-16-4L95 37c-7 3-6 13 2 13l17-2c5 6 14 9 21 6 8-4 13-18 8-27zM115 36.5a2.6 2.6 0 1 0 .01 0z', 'fill-rule': 'evenodd' }), s('path', { d: 'M141 29l15-6-8 14z' }), s('path', { d: 'M126 25l-3-14M135 24l3-14', stroke: 'currentColor', 'stroke-width': 4 }), el(122.5, 9, 3.6, 3.6), el(138.5, 8, 3.6, 3.6)),
    s('g', { class: 'is-sage' }, el(66, 110, 26, 21), el(92, 96, 25, 24), el(128, 92, 27, 25), el(163, 98, 25, 23), el(188, 112, 21, 19), s('path', { d: 'M46 106h160v24H46z' })), s('path', { d: 'M8 130h224', stroke: 'currentColor', 'stroke-width': 3 }));
  if (i === 2) return pic(at('mic', 14, 38, 3),                                     // a microphone that says moo
    s('path', { d: 'M96 52a30 30 0 0 1 0 40', fill: 'none', stroke: 'currentColor', 'stroke-width': 5 }), s('path', { d: 'M108 41a46 46 0 0 1 0 62', fill: 'none', stroke: 'currentColor', 'stroke-width': 5, opacity: .55 }),
    s('path', { d: 'M136 22h92v68h-62l-20 20V90h-10z', class: 'is-hot' }), word(182, 73, 'Moo', 50, 'is-ink'));
  return pic(                                                                        // a rabbit and a bullet that did not hit it
    s('g', {}, el(172, 106, 34, 22), el(189, 112, 22, 18), el(206, 102, 7, 7), el(136, 92, 15, 13, -12), el(136, 68, 4.6, 16, -10), el(146, 67, 4.6, 16, 8), el(141, 126, 12, 4.5), el(186, 127, 20, 4.5)),
    s('path', { d: 'M8 24h11M27 24h15M50 24h20', stroke: 'currentColor', 'stroke-width': 3, opacity: .6 }), s('path', { d: 'M78 18.5h15c7 0 12 2 15 5.5-3 3.5-8 5.5-15 5.5H78z', class: 'is-hot' }),
    s('path', { d: 'M114 24h112', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-dasharray': '4 4', opacity: .6 }), s('path', { d: 'M141 28v20M136 33l5-6 5 6M136 43l5 6 5-6', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4 }), word(177, 48, '38 cm', 24, 'is-hot'));
}
