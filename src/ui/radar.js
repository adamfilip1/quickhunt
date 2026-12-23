// The hunted animal's little map: the hollow from above, turned so that up is where you look. It shows what there is to hide behind,
// where every sniper lies, and with a line whether that sniper sees you or what is in the way. Green ground: hardly anybody can see you there.
import { h } from './dom.js';

const RANGE = 1.06, BLAZE = '#ff5a1f', SAGE = '170,185,158', CHALK = '#f2f4ed';
export function createRadar() {
  const canvas = h('canvas'), note = h('p'), el = h('div.fg-radar', { 'aria-hidden': 'true' }, canvas, note), g = canvas.getContext('2d');
  let map = null, base = null, shade = null, shadeKey = '', px = 0, S = 1, t0 = 0; note.textContent = 'Green: fewer eyes';

  /** Everything that never changes, drawn once: x to the right, z down. */
  function ground() {
    const c = base = document.createElement('canvas'); c.width = c.height = px; const q = c.getContext('2d'), o = px / 2, at = v => o + v * S; q.lineCap = 'round'; q.lineJoin = 'round';
    q.save(); q.beginPath(); q.arc(o, o, map.playR * S, 0, 7); q.clip();
    const way = (pts, w, col) => { q.beginPath(); pts.forEach(([x, z], i) => q[i ? 'lineTo' : 'moveTo'](at(x), at(z))); q.lineWidth = w * S; q.strokeStyle = col; q.stroke(); };
    way(map.path, 1.7, 'rgba(196,176,138,.2)'); way(map.stream, 1.9, 'rgba(124,160,172,.34)');
    q.fillStyle = 'rgba(124,160,172,.5)'; q.beginPath(); q.arc(at(map.pond.x), at(map.pond.z), map.pond.r * S, 0, 7); q.fill();
    q.fillStyle = 'rgba(118,146,92,.85)'; for (const b of map.bushes) { q.beginPath(); q.arc(at(b.x), at(b.z), Math.max(1.4, b.r * 0.85 * S), 0, 7); q.fill(); }
    for (const l of map.logs) { q.beginPath(); q.moveTo(at(l.a.x), at(l.a.z)); q.lineTo(at(l.b.x), at(l.b.z)); q.lineWidth = Math.max(2, l.r * 2.2 * S); q.strokeStyle = '#9c8260'; q.stroke(); }
    q.fillStyle = '#aeb5ac'; for (const r of map.rocks) { q.save(); q.translate(at(r.x), at(r.z)); q.rotate(-r.yaw); q.beginPath(); q.ellipse(0, 0, Math.max(1.6, r.rx * S), Math.max(1.6, r.rz * S), 0, 0, 7); q.fill(); q.restore(); }
    q.fillStyle = '#e2d9c4'; for (const t of map.trees) if (t.inPlay) { q.beginPath(); q.arc(at(t.x), at(t.z), Math.max(1.5, t.r * 1.5 * S), 0, 7); q.fill(); }
    q.restore();
  }
  /** Tint by how many of the manned nests can see an animal of this height there. */
  function tint(nests, tall) {
    const K = map.raw.sight; shade = null; if (!K) return; const bin = K._bits ||= Uint8Array.from(atob(K.bits), c => c.charCodeAt(0)), H = K.h.split(' ').map(Number), W = K.w, n = map.nests.length, want = tall * 0.72; let k = 0; for (let i = 1; i < H.length; i++) if (Math.abs(H[i] - want) < Math.abs(H[k] - want)) k = i;
    const c = shade = document.createElement('canvas'); c.width = c.height = W; const q = c.getContext('2d'), im = q.createImageData(W, W), D = im.data, off = (W - 1) / 2, many = nests.length;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { if (((i - off) ** 2 + (j - off) ** 2) * K.step ** 2 > (map.playR + 1) ** 2) continue; let eyes = 0; for (const e of nests) { const b = ((k * n + e) * W + j) * W + i; if (bin[b >> 3] & (1 << (b & 7))) eyes++; } const v = eyes <= 1 ? 1 : eyes === 2 ? (many > 3 ? 0.62 : 0.42) : eyes === 3 && many > 5 ? 0.3 : 0, p = (j * W + i) * 4; D[p] = 96; D[p + 1] = 178; D[p + 2] = 92; D[p + 3] = v * 150; }
    q.putImageData(im, 0, 0);
  }
  return {
    el,
    /** d: { map, x, z, yaw, tall, snipers: [{ nest, x, z, see 0..1, aim 0..1, name, bx, bz (what is in the way) }], marks: [{ x, z, r, kind: 'trap' | 'flare' | 'strike' | 'mate' (another hunted animal), hot }] } */
    update(d) {
      const size = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio || 1)); if (!size || !d) return; if (size !== px || map !== d.map) { px = canvas.width = canvas.height = size; map = d.map; S = px / 2 / (map.playR * RANGE + 5.5); base = null; shadeKey = ''; }
      if (!base) ground(); const key = d.snipers.map(s => s.nest).sort((a, b) => a - b).join() + ':' + d.tall.toFixed(1); if (key !== shadeKey) { shadeKey = key; tint(d.snipers.map(s => s.nest), d.tall); }
      const o = px / 2, c = Math.cos(d.yaw), s = Math.sin(d.yaw), R = map.playR * S, X = (x, z) => o + (s * z - c * x) * S, Y = (x, z) => o - (c * z + s * x) * S, u = px / 230, now = performance.now(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, px, px);
      g.beginPath(); g.arc(o, o, R, 0, 7); g.fillStyle = 'rgba(13,21,16,.74)'; g.fill();
      g.save(); g.translate(o, o); g.transform(-c, -s, s, -c, 0, 0); if (shade) { const K = map.raw.sight, w = K.w * K.step * S; g.save(); g.beginPath(); g.arc(0, 0, R, 0, 7); g.clip(); g.imageSmoothingEnabled = true; g.drawImage(shade, -w / 2, -w / 2, w, w); g.restore(); } g.drawImage(base, -o, -o); g.restore();
      g.beginPath(); g.arc(o, o, R, 0, 7); g.lineWidth = 1.5 * u; g.strokeStyle = `rgba(${SAGE},.5)`; g.stroke();
      const mx = X(d.x, d.z), my = Y(d.x, d.z), rim = R + 6 * u, marks = [];
      for (const q of d.snipers) { // the mark sits where the real line of sight crosses the rim, so the line passes exactly the trees it passes in the forest
        const nx = X(q.x, q.z), ny = Y(q.x, q.z), dx = nx - mx, dy = ny - my, a = dx * dx + dy * dy, b = (mx - o) * dx + (my - o) * dy, e = (mx - o) ** 2 + (my - o) ** 2 - rim * rim, t = (-b + Math.sqrt(Math.max(0, b * b - a * e))) / a, x = mx + dx * t, y = my + dy * t, on = q.see > 0; marks.push([x, y, q]);
        g.beginPath(); g.moveTo(x, y); if (on) { g.lineTo(mx, my); g.setLineDash([]); g.strokeStyle = BLAZE; g.globalAlpha = 0.4 + 0.6 * q.see; g.lineWidth = (1.2 + 1.8 * q.see + (q.aim > 0.5 ? 1.4 + Math.sin(now / 70) : 0)) * u; } else { const bx = q.bx === undefined ? mx : X(q.bx, q.bz), by = q.bx === undefined ? my : Y(q.bx, q.bz); if (Math.hypot(bx - o, by - o) < rim) g.lineTo(bx, by); else g.lineTo(x + (mx - x) * 0.06, y + (my - y) * 0.06); g.setLineDash([3 * u, 3.5 * u]); g.strokeStyle = `rgba(${SAGE},1)`; g.globalAlpha = 0.55; g.lineWidth = 1.3 * u; }
        g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      }
      g.font = `700 ${11.5 * u}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const [x, y, q] of marks) { const on = q.see > 0, hot = q.aim > 0.5, r = (hot ? 9.6 + Math.sin(now / 70) * 0.9 : 8.4) * u; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = on ? BLAZE : '#2b382e'; g.fill(); g.lineWidth = 1.4 * u; g.strokeStyle = on ? CHALK : `rgba(${SAGE},.9)`; g.stroke(); g.fillStyle = on ? '#160a04' : '#c9d3bf'; g.fillText((q.name || '?').charAt(0).toUpperCase(), x, y + 0.6 * u); }
      for (const k of d.marks || []) { const x = X(k.x, k.z), y = Y(k.x, k.z); if (k.kind === 'mate') { g.beginPath(); g.arc(x, y, 4.2 * u, 0, 7); g.fillStyle = CHALK; g.fill(); g.lineWidth = 1.6 * u; g.strokeStyle = '#16211a'; g.stroke(); continue; } g.strokeStyle = g.fillStyle = k.kind === 'flare' ? '#ff7a5c' : '#ff3b1f'; g.lineWidth = 1.8 * u;
        if (k.kind === 'trap') { const r = 4.6 * u; g.lineWidth = 2.4 * u; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke(); continue; }
        g.beginPath(); g.arc(x, y, k.r * S, 0, 7); g.globalAlpha = k.kind === 'strike' ? 0.3 + 0.22 * Math.sin(now / 60) : 0.2; g.fill(); g.globalAlpha = 1; g.stroke(); }
      g.beginPath(); g.moveTo(mx, my - 7.5 * u); g.lineTo(mx + 5.2 * u, my + 5.4 * u); g.lineTo(mx, my + 2.6 * u); g.lineTo(mx - 5.2 * u, my + 5.4 * u); g.closePath(); g.fillStyle = CHALK; g.fill(); g.lineWidth = 1.6 * u; g.strokeStyle = 'rgba(13,21,16,.9)'; g.stroke();
    },
  };
}
