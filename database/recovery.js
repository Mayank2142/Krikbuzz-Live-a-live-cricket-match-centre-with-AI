import { outcome, release, limitRounds } from "../shared/beacon.js";
// Only prefetch already public rounds. The transaction guard still commits one at a time.
export function recoveryReader(read = outcome) {
  const cache = new Map();
  return async (round, consumed = 0) => {
    const stop = round + Math.min(5, limitRounds - consumed);
    for (const key of cache.keys())
      if (key < round || key >= stop) cache.delete(key);
    for (let n = round; n < stop && release(n) <= Date.now(); n++) {
      if (cache.has(n)) continue;
      const task = Promise.resolve().then(() => read(n));
      cache.set(n, task);
      task.catch(() => {
        if (cache.get(n) === task) cache.delete(n);
      });
    }
    if (!cache.has(round)) throw Error("Unreleased round");
    return cache.get(round);
  };
}
export const recover = recoveryReader();
