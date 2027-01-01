import { describe, expect, it } from 'vitest';
import { parseStartupParams } from '../urlParams';

describe('parseStartupParams', () => {
  it('defaults to MenuScene with empty config when search is empty', () => {
    expect(parseStartupParams('')).toEqual({
      scene: 'MenuScene',
      config: {},
    });
  });

  it('parses deterministic MainScene flags cleanly', () => {
    const parsed = parseStartupParams(
      '?scene=MainScene&seed=42&ants=50&theme=highContrast&pheromones=1&traits=true&debug=1&speed=2'
    );

    expect(parsed).toEqual({
      scene: 'MainScene',
      config: {
        seed: 42,
        antCount: 50,
        theme: 'highContrast',
        pheromones: true,
        traits: true,
        debug: true,
        speed: 2,
      },
    });
  });

  it('accepts seed=0 and ignores invalid themes, speeds, or numbers', () => {
    const parsed = parseStartupParams(
      '?scene=UnknownScene&seed=0&ants=9999&theme=dark&pheromones=0&debug=nope&speed=3'
    );

    expect(parsed.scene).toBe('MenuScene');
    expect(parsed.config).toEqual({
      seed: 0,
      antCount: 1000,
      pheromones: false,
    });
  });

  it('parses valid layer flags and ignores invalid values', () => {
    expect(parseStartupParams('?scene=MainScene&layer=underground').config.layer).toBe(
      'underground'
    );
    expect(parseStartupParams('?scene=MainScene&layer=surface').config.layer).toBe('surface');
    expect(parseStartupParams('?scene=MainScene&layer=foo').config.layer).toBeUndefined();
  });
});
