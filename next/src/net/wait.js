// Waiting without waiting for ever.
import { NetError } from './reasons.js';

/** The promise's value, or a NetError with this reason when it takes longer than ms (or the player gives up). `late` gets a value that comes too late, to clean up. */
export function within(promise, ms, reason, signal, late) {
  return new Promise((resolve, reject) => {
    let over = false;
    const finish = (fn, v) => { if (over) return; over = true; clearTimeout(timer); signal?.removeEventListener('abort', stop); fn(v); };
    const stop = () => finish(reject, new NetError('left')), timer = setTimeout(() => finish(reject, new NetError(reason)), Math.max(0, ms));
    if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop);
    Promise.resolve(promise).then(v => { if (over) late?.(v); else finish(resolve, v); }, e => finish(reject, e));
  });
}

export const sleep = ms => new Promise(done => setTimeout(done, ms));
