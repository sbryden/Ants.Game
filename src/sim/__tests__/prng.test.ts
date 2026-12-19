import { describe, expect, it } from 'vitest';
import { createSeededRandom, DEFAULT_SIM_SEED } from '../prng';

describe('createSeededRandom', () => {
  it('produces identical sequences for the same seed', () => {
    const a = createSeededRandom(DEFAULT_SIM_SEED);
    const b = createSeededRandom(DEFAULT_SIM_SEED);

    const seqA = Array.from({ length: 100 }, () => a());
    const seqB = Array.from({ length: 100 }, () => b());

    expect(seqA).toEqual(seqB);
  });

  it('produces values strictly within [0, 1)', () => {
    const rng = createSeededRandom(123456);
    for (let i = 0; i < 1000; i++) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('produces distinct sequences for different seeds', () => {
    const a = createSeededRandom(1);
    const b = createSeededRandom(2);
    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());

    expect(seqA).not.toEqual(seqB);
  });
});
