/**
 * Deterministic pseudo-random number generator (PRNG) utilities.
 * Uses Mulberry32: fast, tiny, and reproducible across JS runtimes.
 */

export type RandomFn = () => number;

export const DEFAULT_SIM_SEED = 42;

/**
 * Create a deterministic PRNG function returning values in [0, 1).
 */
export function createSeededRandom(seed: number): RandomFn {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fallback non-deterministic RNG for standalone helper calls when no World RNG is passed.
 */
export const fallbackRandom: RandomFn = () => Math.random();
