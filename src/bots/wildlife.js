// Animals that really are just animals. They graze, stroll and bolt when a bullet lands nearby, so standing still among them is a way to hide.
import { AnimalController } from '../animals/controller.js';
import { SPECIES } from '../animals/species.js';
const CALM = ['rabbit', 'fox', 'deer', 'boar', 'sheep', 'goat', 'cow', 'pig', 'donkey', 'horse', 'chicken', 'zebra', 'gazelle', 'camel', 'capybara', 'ostrich', 'wildebeest', 'peacock', 'kangaroo', 'babyelephant', 'skunk', 'hedgehog', 'muskox', 'piglet'];

export class Wildlife {
  /** @param like species ids the hunted player may choose from: some of the wildlife is of those kinds */
  constructor({ map, like = [], n = 4, rnd = Math.random }) { this.map = map; this.rnd = rnd; this.list = []; const pool = [...like.filter(id => CALM.includes(id)), ...CALM.filter(() => rnd() < 0.5)]; for (let i = 0; i < n; i++) { const id = i < 2 && pool.length ? pool[Math.floor(rnd() * Math.min(pool.length, Math.max(1, like.length)))] : CALM[Math.floor(rnd() * CALM.length)]; const sp = SPECIES.find(s => s.id === id), a = rnd() * 6.283, d = 12 + Math.sqrt(rnd()) * 42, c = new AnimalController(sp, map, { rnd }); c.spawn(Math.cos(a) * d, Math.sin(a) * d, rnd() * 6.283); this.list.push({ id: 'w' + i, sp, c, mode: 'graze', t: 1 + rnd() * 5, h: 0 }); } }
  /** Bang near (x,z): those within r run away from it. */
  scare(x, z, r = 16) { for (const w of this.list) { const s = w.c.state, d = Math.hypot(s.x - x, s.z - z); if (d < r) { w.mode = 'flee'; w.t = 2 + this.rnd() * 3; w.h = Math.atan2(s.x - x, s.z - z) + (this.rnd() - 0.5); } } }
  update(dt, now) { for (const w of this.list) { const s = w.c.state; w.t -= dt; if (w.t <= 0) { if (w.mode === 'graze') { w.mode = 'walk'; w.t = 2 + this.rnd() * 5; w.h = this.rnd() * 6.283; } else { w.mode = 'graze'; w.t = 3 + this.rnd() * 9; } } if (Math.hypot(s.x, s.z) > this.map.playR - 7 || this.map.inPond(s.x + Math.sin(w.h) * 3, s.z + Math.cos(w.h) * 3)) w.h = Math.atan2(-s.x, -s.z) + (this.rnd() - 0.5); const go = w.mode !== 'graze', k = w.mode === 'walk' ? 0.32 : 1; w.c.update(dt, { mx: go ? Math.sin(w.h) * k : 0, mz: go ? Math.cos(w.h) * k : 0, sprint: w.mode === 'flee', lookYaw: s.yaw + Math.sin(now * 0.0007 + w.h) * 0.9, lookPitch: go ? 0 : -0.45 }, now); w.c.events.length = 0; } }
}
