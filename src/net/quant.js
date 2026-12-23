// Whole numbers instead of floats: a pose of ten values takes about 40 characters instead of 150.
//
//   const POSE = packer({ x: 0.01, y: 0.01, z: 0.01, yaw: 'angle', act: 'int' });   // step size, angle, or a value that is never blended
//   net.set({ p: POSE.pack(animal) });                                               // [1234,-20,505,2048,0]
//   if (POSE.floats(peer.state.p, row)) buffer.push(t, row);                          // false: somebody sent nonsense
//   POSE.object(row, animal);                                                         // back to {x, y, z, yaw, act}

const TAU = Math.PI * 2, STEPS = 4096;

export const quantise = (v, step = 0.01) => Math.round(v / step) || 0;
export const dequantise = (n, step = 0.01) => n * step;
/** Radians -> 0..4095, steps of 0.09 degrees. */
export const quantiseAngle = a => ((Math.round(a / TAU * STEPS) % STEPS) + STEPS) % STEPS || 0;
/** 0..4095 -> -PI..PI */
export const dequantiseAngle = n => { const a = (n % STEPS) / STEPS * TAU; return a > Math.PI ? a - TAU : a; };

/** Describe a row of values once, use it for sending, receiving and blending (`angles` and `steps` are what createBuffer() wants). */
export function packer(fields) {
  const names = Object.keys(fields), kinds = names.map(n => fields[n]), size = names.length;
  const which = kind => kinds.flatMap((k, i) => k === kind ? [i] : []);
  const self = {
    names, size, angles: which('angle'), steps: which('int'),
    /** {x, yaw, ...} -> whole numbers. Missing or broken values become 0. */
    pack(source, out = []) {
      for (let i = 0; i < size; i++) { const v = +source[names[i]], k = kinds[i]; out[i] = k === 'angle' ? quantiseAngle(v) : quantise(v, k === 'int' ? 1 : k); }
      out.length = size; return out;
    },
    /** Whole numbers from the network -> real values in the same order. Returns out, or null (and leaves out alone) if the row is not valid. */
    floats(row, out = []) {
      if (!Array.isArray(row) || row.length !== size) return null;
      for (let i = 0; i < size; i++) if (!Number.isFinite(row[i])) return null;
      for (let i = 0; i < size; i++) { const k = kinds[i]; out[i] = k === 'angle' ? dequantiseAngle(row[i]) : k === 'int' ? row[i] : row[i] * k; }
      return out;
    },
    /** Real values in order -> {x, yaw, ...} */
    object(values, out = {}) { for (let i = 0; i < size; i++) out[names[i]] = values[i]; return out; },
    /** floats() and object() in one step, or null. */
    unpack(row, out = {}) { const v = self.floats(row, scratch); return v && self.object(v, out); },
  };
  const scratch = new Array(size);
  return self;
}
