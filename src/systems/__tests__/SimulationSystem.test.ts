import { describe, expect, it } from 'vitest';
import { AntState } from '../../sim/AntState';
import { World } from '../../sim/World';
import { SimulationSystem } from '../SimulationSystem';

function runDeterministicSim(seed: number, ticks: number, antCount: number = 25) {
  const world = new World(120, 120, seed);
  const sim = new SimulationSystem(world);
  sim.initializeWorld(antCount);

  const dt = 1 / 60;
  for (let i = 0; i < ticks; i++) {
    sim.tick(dt);
  }

  return world;
}

describe('SimulationSystem', () => {
  it('produces bit-identical simulation state for the same seed', () => {
    const worldA = runDeterministicSim(42, 300, 20);
    const worldB = runDeterministicSim(42, 300, 20);

    const antsA = worldA.getAllAnts();
    const antsB = worldB.getAllAnts();

    expect(antsA.length).toBe(antsB.length);
    for (let i = 0; i < antsA.length; i++) {
      const a = antsA[i];
      const b = antsB[i];
      expect(a).toBeDefined();
      expect(b).toBeDefined();
      if (!a || !b) continue;
      expect(a.x).toBe(b.x);
      expect(a.y).toBe(b.y);
      expect(a.vx).toBe(b.vx);
      expect(a.vy).toBe(b.vy);
      expect(a.state).toBe(b.state);
      expect(a.energy).toBe(b.energy);
      expect(a.traits.taskAffinity.gathering).toBe(b.traits.taskAffinity.gathering);
    }

    expect(worldA.getColonies()[0]?.foodStored).toBe(worldB.getColonies()[0]?.foodStored);
  });

  it('produces distinct trajectories for different seeds', () => {
    const worldA = runDeterministicSim(42, 200, 15);
    const worldB = runDeterministicSim(99, 200, 15);

    const positionsA = worldA.getAllAnts().map((a) => `${a.x.toFixed(2)},${a.y.toFixed(2)}`);
    const positionsB = worldB.getAllAnts().map((a) => `${a.x.toFixed(2)},${a.y.toFixed(2)}`);

    expect(positionsA).not.toEqual(positionsB);
  });

  it('removes starved ants and allows idle ants to refuel from stored colony food', () => {
    const world = new World(120, 120, 7);
    const sim = new SimulationSystem(world);
    const colony = world.createColony(60, 60);
    colony.addFood(50);

    const hungryAnt = world.spawnAnt(colony);
    hungryAnt.state = AntState.IDLE;
    hungryAnt.energy = 40;

    const starvingAnt = world.spawnAnt(colony);
    starvingAnt.state = AntState.WANDERING;
    starvingAnt.energy = 0.001;

    sim.tick(1 / 60);

    expect(world.getAllAnts().some((a) => a.id === starvingAnt.id)).toBe(false);
    expect(hungryAnt.energy).toBeGreaterThan(40);
    expect(colony.foodStored).toBeLessThan(50);
  });

  it('remains numerically stable and keeps ants in bounds during a soak run', () => {
    const world = runDeterministicSim(42, 1200, 30);
    const ants = world.getAllAnts();

    expect(ants.length).toBeGreaterThan(0);
    for (const ant of ants) {
      expect(Number.isFinite(ant.x)).toBe(true);
      expect(Number.isFinite(ant.y)).toBe(true);
      expect(ant.x).toBeGreaterThanOrEqual(0);
      expect(ant.x).toBeLessThanOrEqual(world.width);
      expect(ant.y).toBeGreaterThanOrEqual(0);
      expect(ant.y).toBeLessThanOrEqual(world.height);
    }
  });
});
