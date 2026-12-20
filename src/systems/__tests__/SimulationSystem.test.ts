import { describe, expect, it } from 'vitest';
import { FOOD_CONFIG, UNDERGROUND_CONFIG } from '../../config/sim';
import { AntState } from '../../sim/AntState';
import { Obstacle } from '../../sim/Obstacle';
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

  return { world, sim };
}

describe('SimulationSystem', () => {
  it('produces bit-identical simulation state for the same seed', () => {
    const runA = runDeterministicSim(42, 300, 20);
    const runB = runDeterministicSim(42, 300, 20);

    const antsA = runA.world.getAllAnts();
    const antsB = runB.world.getAllAnts();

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
      expect(a.currentLayer).toBe(b.currentLayer);
      expect(a.energy).toBe(b.energy);
      expect(a.traits.taskAffinity.gathering).toBe(b.traits.taskAffinity.gathering);
      expect(a.traits.taskAffinity.digging).toBe(b.traits.taskAffinity.digging);
    }

    expect(runA.world.getColonies()[0]?.foodStored).toBe(runB.world.getColonies()[0]?.foodStored);

    const uwA = runA.sim.getUndergroundWorld();
    const uwB = runB.sim.getUndergroundWorld();
    expect(uwA).not.toBeNull();
    expect(uwB).not.toBeNull();
    if (uwA && uwB) {
      expect(Array.from(uwA.tiles)).toEqual(Array.from(uwB.tiles));
      expect(uwA.eggs.length).toBe(uwB.eggs.length);
      expect(uwA.queen?.foodReserve).toBe(uwB.queen?.foodReserve);
    }
  });

  it('produces distinct trajectories for different seeds', () => {
    const runA = runDeterministicSim(42, 200, 15);
    const runB = runDeterministicSim(99, 200, 15);

    const positionsA = runA.world.getAllAnts().map((a) => `${a.x.toFixed(2)},${a.y.toFixed(2)}`);
    const positionsB = runB.world.getAllAnts().map((a) => `${a.x.toFixed(2)},${a.y.toFixed(2)}`);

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

  it('remains numerically stable and keeps ants in valid layer bounds during a soak run', () => {
    const { world, sim } = runDeterministicSim(42, 1200, 30);
    const ants = world.getAllAnts();
    const uw = sim.getUndergroundWorld();

    expect(ants.length).toBeGreaterThan(0);
    expect(uw).not.toBeNull();
    if (!uw) return;

    for (const ant of ants) {
      expect(Number.isFinite(ant.x)).toBe(true);
      expect(Number.isFinite(ant.y)).toBe(true);

      if (ant.currentLayer === 'surface') {
        expect(ant.x).toBeGreaterThanOrEqual(0);
        expect(ant.x).toBeLessThanOrEqual(world.width);
        expect(ant.y).toBeGreaterThanOrEqual(0);
        expect(ant.y).toBeLessThanOrEqual(world.height);
      } else {
        const g = uw.worldToGrid(ant.x, ant.y);
        expect(uw.isInBounds(g.x, g.y)).toBe(true);
        expect(uw.isPassable(g.x, g.y)).toBe(true);
      }
    }

    // Queen should have laid eggs during 20s soak
    expect(uw.eggs.length).toBeGreaterThanOrEqual(1);
  });

  it('uses a compact fixed underground grid even on the 100x expanded surface world', () => {
    const world = new World(102400, 76800, 42);
    const sim = new SimulationSystem(world);
    sim.initializeWorld(40);

    const uw = sim.getUndergroundWorld();
    expect(uw).not.toBeNull();
    if (!uw) return;

    expect(uw.width).toBe(UNDERGROUND_CONFIG.GRID_WIDTH);
    expect(uw.height).toBe(UNDERGROUND_CONFIG.GRID_HEIGHT);
    expect(uw.tiles.byteLength).toBe(UNDERGROUND_CONFIG.GRID_WIDTH * UNDERGROUND_CONFIG.GRID_HEIGHT);
    expect(uw.queen).not.toBeNull();
  });

  it('spawns deterministic near-colony food within annulus and avoids obstacles', () => {
    const createRun = () => {
      const world = new World(102400, 76800, 123);
      const colony = world.createColony(51200, 38400);
      world.addObstacle(new Obstacle(51450, 38400, 50));
      const spawned = world.spawnFoodSourceNear(colony.x, colony.y, 180, 550);
      return { world, colony, spawned };
    };

    const runA = createRun();
    const runB = createRun();

    expect(runA.spawned).not.toBeNull();
    expect(runA.spawned?.x).toBe(runB.spawned?.x);
    expect(runA.spawned?.y).toBe(runB.spawned?.y);

    if (runA.spawned) {
      const dist = Math.hypot(runA.spawned.x - runA.colony.x, runA.spawned.y - runA.colony.y);
      expect(dist).toBeGreaterThanOrEqual(180 - 1e-6);
      expect(dist).toBeLessThanOrEqual(550 + 1e-6);

      const distToObstacle = Math.hypot(runA.spawned.x - 51450, runA.spawned.y - 38400);
      expect(distToObstacle).toBeGreaterThanOrEqual(
        50 + FOOD_CONFIG.SOURCE_RADIUS + FOOD_CONFIG.SPAWN_BUFFER_DISTANCE
      );
    }
  });

  it('seeds starter near-colony and far food on expanded worlds and respawns depleted local food nearby', () => {
    const world = new World(102400, 76800, 42);
    const sim = new SimulationSystem(world);
    sim.initializeWorld(10);

    const colony = world.getColonies()[0];
    expect(colony).toBeDefined();
    expect(world.foodSources.length).toBe(
      FOOD_CONFIG.EXPANDED_STARTER_NEAR_COUNT + FOOD_CONFIG.EXPANDED_STARTER_FAR_COUNT
    );

    if (!colony) return;
    const nearSources = world.foodSources.filter(
      (f) =>
        Math.hypot(f.x - colony.x, f.y - colony.y) <=
        FOOD_CONFIG.NEAR_COLONY_RESPAWN_THRESHOLD
    );
    expect(nearSources.length).toBeGreaterThanOrEqual(FOOD_CONFIG.EXPANDED_STARTER_NEAR_COUNT);

    // Deplete a near-colony food source and verify replacement spawns near the colony
    const target = nearSources[0];
    expect(target).toBeDefined();
    if (!target) return;
    target.foodAmount = 0;

    sim.tick(1 / 60);

    expect(world.foodSources.length).toBe(
      FOOD_CONFIG.EXPANDED_STARTER_NEAR_COUNT + FOOD_CONFIG.EXPANDED_STARTER_FAR_COUNT
    );
    const newest = world.foodSources[world.foodSources.length - 1];
    expect(newest).toBeDefined();
    if (newest) {
      const dist = Math.hypot(newest.x - colony.x, newest.y - colony.y);
      expect(dist).toBeLessThanOrEqual(FOOD_CONFIG.NEAR_COLONY_RESPAWN_MAX_RADIUS + 1e-6);
    }
  });
});
