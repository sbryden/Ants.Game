import { describe, expect, it } from 'vitest';
import { PHEROMONE_CONFIG } from '../../config/sim';
import { Ant } from '../Ant';
import {
  calculateGradientDirection,
  samplePheromoneGradient,
} from '../behaviors/pheromoneBehaviors';
import { PheromoneGrid } from '../PheromoneGrid';
import { PheromoneType } from '../PheromoneType';
import { createSeededRandom } from '../prng';

describe('PheromoneGrid', () => {
  it('deposits, accumulates, clamps at MAX_STRENGTH, and ignores out-of-bounds', () => {
    const grid = new PheromoneGrid(100, 100, 2);

    grid.deposit(10, 10, PheromoneType.FOOD, 2.0);
    expect(grid.sample(10, 10, PheromoneType.FOOD)).toBeCloseTo(2.0);
    expect(grid.sample(10, 10, PheromoneType.NEST)).toBe(0);

    grid.deposit(10, 10, PheromoneType.FOOD, PHEROMONE_CONFIG.MAX_STRENGTH * 2);
    expect(grid.sample(10, 10, PheromoneType.FOOD)).toBe(PHEROMONE_CONFIG.MAX_STRENGTH);

    grid.deposit(-5, 50, PheromoneType.FOOD, 1.0);
    expect(grid.sample(-5, 50, PheromoneType.FOOD)).toBe(0);
    expect(grid.sample(500, 50, PheromoneType.FOOD)).toBe(0);
  });

  it('decays exponentially and zeroes values below MIN_STRENGTH', () => {
    const grid = new PheromoneGrid(50, 50, 1);
    grid.deposit(25, 25, PheromoneType.FOOD, 1.0);

    grid.decay(1.0, 0.5, PheromoneType.FOOD);
    expect(grid.sample(25, 25, PheromoneType.FOOD)).toBeCloseTo(0.5, 5);

    // Decay long enough to fall below MIN_STRENGTH
    grid.decay(100, 0.5, PheromoneType.FOOD);
    expect(grid.sample(25, 25, PheromoneType.FOOD)).toBe(0);
  });

  it('diffuses pheromone to 4-connected neighbors', () => {
    const grid = new PheromoneGrid(20, 20, 1);
    grid.deposit(10, 10, PheromoneType.NEST, 1.0);

    grid.diffuse(PheromoneType.NEST, 0.5);

    expect(grid.sample(10, 10, PheromoneType.NEST)).toBeLessThan(1.0);
    expect(grid.sample(11, 10, PheromoneType.NEST)).toBeGreaterThan(0);
    expect(grid.sample(9, 10, PheromoneType.NEST)).toBeGreaterThan(0);
    expect(grid.sample(10, 11, PheromoneType.NEST)).toBeGreaterThan(0);
    expect(grid.sample(10, 9, PheromoneType.NEST)).toBeGreaterThan(0);
  });

  it('clears individual types and entire grid', () => {
    const grid = new PheromoneGrid(20, 20, 1);
    grid.deposit(5, 5, PheromoneType.FOOD, 1.0);
    grid.deposit(5, 5, PheromoneType.NEST, 1.0);

    grid.clearType(PheromoneType.FOOD);
    expect(grid.sample(5, 5, PheromoneType.FOOD)).toBe(0);
    expect(grid.sample(5, 5, PheromoneType.NEST)).toBeCloseTo(1.0);

    grid.clear();
    expect(grid.sample(5, 5, PheromoneType.NEST)).toBe(0);
  });

  it('samples gradient direction toward strongest pheromone patch', () => {
    const grid = new PheromoneGrid(200, 200, 1);
    const ant = new Ant(0, 100, 100, 0, 100, createSeededRandom(1));

    // Place strong food pheromone due East (+X, angle 0 in cos/sin)
    grid.deposit(120, 100, PheromoneType.FOOD, 2.0);

    const samples = samplePheromoneGradient(ant, grid, PheromoneType.FOOD, 20);
    const direction = calculateGradientDirection(samples, 0.01);

    expect(direction).toBe(0);
  });

  it('supports sparse 100x expanded worlds without dense memory allocation', () => {
    const grid = new PheromoneGrid(102400, 76800, 10);
    expect(grid.getGridWidth()).toBe(10240);
    expect(grid.getGridHeight()).toBe(7680);

    grid.deposit(51200, 38400, PheromoneType.FOOD, 1.5);
    expect(grid.sample(51200, 38400, PheromoneType.FOOD)).toBeCloseTo(1.5);
    expect(grid.getActiveCells(PheromoneType.FOOD)?.size).toBe(1);

    grid.diffuse(PheromoneType.FOOD, 0.5);
    expect(grid.getActiveCells(PheromoneType.FOOD)?.size).toBe(5);

    grid.decay(200, 0.5, PheromoneType.FOOD);
    expect(grid.getActiveCells(PheromoneType.FOOD)?.size).toBe(0);
  });
});
