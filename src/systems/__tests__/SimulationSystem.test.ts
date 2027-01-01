import { describe, expect, it } from 'vitest';
import { COLONY_CONFIG, FOOD_CONFIG, MOVEMENT_CONFIG, UNDERGROUND_CONFIG } from '../../config/sim';
import { AntState } from '../../sim/AntState';
import { getAntSeparationProfile, SeparationProfile } from '../../sim/behaviors/antSeparation';
import { FoodSource } from '../../sim/FoodSource';
import { Obstacle } from '../../sim/Obstacle';
import { PheromoneType } from '../../sim/PheromoneType';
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
    const expectedTotal =
      FOOD_CONFIG.EXPANDED_STARTER_NEAR_COUNT +
      FOOD_CONFIG.EXPANDED_STARTER_MID_COUNT +
      FOOD_CONFIG.EXPANDED_STARTER_FAR_COUNT;
    expect(world.foodSources.length).toBe(expectedTotal);

    if (!colony) return;

    // Zero starter food should spawn inside the cleared immediate nest yard
    for (const food of world.foodSources) {
      const dist = Math.hypot(food.x - colony.x, food.y - colony.y);
      expect(dist).toBeGreaterThanOrEqual(FOOD_CONFIG.NEAR_COLONY_MIN_RADIUS - 1e-6);
    }

    // Near and mid starter food piles should be spaced at least MIN_FOOD_SPACING apart
    const ringCount =
      FOOD_CONFIG.EXPANDED_STARTER_NEAR_COUNT + FOOD_CONFIG.EXPANDED_STARTER_MID_COUNT;
    for (let i = 0; i < ringCount; i++) {
      for (let j = i + 1; j < ringCount; j++) {
        const a = world.foodSources[i];
        const b = world.foodSources[j];
        if (!a || !b) continue;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(
          FOOD_CONFIG.MIN_FOOD_SPACING - 1e-6
        );
      }
    }

    const nearSources = world.foodSources.filter(
      (f) =>
        Math.hypot(f.x - colony.x, f.y - colony.y) <=
        FOOD_CONFIG.NEAR_COLONY_RESPAWN_THRESHOLD
    );
    expect(nearSources.length).toBeGreaterThanOrEqual(FOOD_CONFIG.EXPANDED_STARTER_NEAR_COUNT);

    // Deplete a near-colony food source and verify replacement spawns in the respawn annulus
    const target = nearSources[0];
    expect(target).toBeDefined();
    if (!target) return;
    target.foodAmount = 0;

    sim.tick(1 / 60);

    expect(world.foodSources.length).toBe(expectedTotal);
    const newest = world.foodSources[world.foodSources.length - 1];
    expect(newest).toBeDefined();
    if (newest) {
      const dist = Math.hypot(newest.x - colony.x, newest.y - colony.y);
      expect(dist).toBeGreaterThanOrEqual(FOOD_CONFIG.NEAR_COLONY_MIN_RADIUS - 1e-6);
      expect(dist).toBeLessThanOrEqual(FOOD_CONFIG.NEAR_COLONY_RESPAWN_MAX_RADIUS + 1e-6);
    }
  });

  it('surrounds crowded food without clipping inside and caps concurrent feeders', () => {
    const world = new World(400, 400, 77);
    const sim = new SimulationSystem(world);
    const colony = world.createColony(60, 200);
    const food = new FoodSource('crowded_food', 200, 200, 40, 12);
    world.foodSources.push(food);

    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 2;
      const ant = world.spawnAnt(colony);
      ant.x = food.x + Math.cos(angle) * 45;
      ant.y = food.y + Math.sin(angle) * 45;
      ant.state = AntState.FORAGING;
      ant.energy = 100;
      ant.timeInCurrentState = 0;
    }

    let maxObservedFeeders = 0;
    let sawOrbitOrWander = false;

    for (let tick = 0; tick < 360; tick++) {
      sim.tick(1 / 60);

      if (food.isDepleted()) break;

      const minAllowedDist = food.getEffectiveRadius() + FOOD_CONFIG.ANT_BODY_CLEARANCE - 0.5;
      let activeFeeders = 0;

      for (const ant of world.getAllAnts()) {
        const dist = Math.hypot(ant.x - food.x, ant.y - food.y);
        expect(dist).toBeGreaterThanOrEqual(minAllowedDist);
        if (ant.feedingFoodId === food.id) {
          activeFeeders++;
        } else if (ant.crowdWaitTime > 0 || ant.state === AntState.WANDERING) {
          sawOrbitOrWander = true;
        }
      }

      expect(activeFeeders).toBeLessThanOrEqual(food.getMaxFeedingSlots());
      if (activeFeeders > maxObservedFeeders) {
        maxObservedFeeders = activeFeeders;
      }
    }

    expect(maxObservedFeeders).toBeGreaterThanOrEqual(FOOD_CONFIG.MIN_FEEDING_SLOTS);
    expect(sawOrbitOrWander).toBe(true);
  });

  it('uses wider personal space in open ground than near food or nest entrance', () => {
    const world = new World(600, 600, 12);
    const colony = world.createColony(100, 300);
    const food = new FoodSource('food_sep', 400, 300, FOOD_CONFIG.INITIAL_FOOD_AMOUNT, 15);
    world.foodSources.push(food);

    const ant = world.spawnAnt(colony);
    const profile: SeparationProfile = { softRadius: 0, hardRadius: 0, steerStrength: 0 };

    // Inside nest entrance
    ant.x = colony.x + 5;
    ant.y = colony.y;
    getAntSeparationProfile(ant, world, colony, profile);
    expect(profile.softRadius).toBe(MOVEMENT_CONFIG.SEPARATION.NEST_SOFT_RADIUS);
    expect(profile.hardRadius).toBe(MOVEMENT_CONFIG.SEPARATION.NEST_HARD_RADIUS);

    // Open ground far from nest and food
    ant.x = 250;
    ant.y = 300;
    getAntSeparationProfile(ant, world, colony, profile);
    expect(profile.softRadius).toBe(MOVEMENT_CONFIG.SEPARATION.OPEN_SOFT_RADIUS);
    expect(profile.hardRadius).toBe(MOVEMENT_CONFIG.SEPARATION.OPEN_HARD_RADIUS);

    // Near food pile
    ant.x = food.x + food.getEffectiveRadius() + 12;
    ant.y = food.y;
    getAntSeparationProfile(ant, world, colony, profile);
    expect(profile.softRadius).toBe(MOVEMENT_CONFIG.SEPARATION.FOOD_SOFT_RADIUS);
    expect(profile.hardRadius).toBe(MOVEMENT_CONFIG.SEPARATION.FOOD_HARD_RADIUS);
    expect(profile.softRadius).toBeLessThan(MOVEMENT_CONFIG.SEPARATION.OPEN_SOFT_RADIUS);
    expect(profile.hardRadius).toBeLessThan(MOVEMENT_CONFIG.SEPARATION.OPEN_HARD_RADIUS);
  });

  it('spreads stacked ants apart in open ground via separation', () => {
    const world = new World(500, 500, 33);
    const sim = new SimulationSystem(world);
    const colony = world.createColony(50, 50);

    for (let i = 0; i < 12; i++) {
      const ant = world.spawnAnt(colony);
      ant.x = 250 + (i % 3) * 0.5;
      ant.y = 250 + Math.floor(i / 3) * 0.5;
      ant.state = AntState.WANDERING;
      ant.energy = 100;
      ant.targetVx = 30;
      ant.targetVy = 0;
      ant.vx = 30;
      ant.vy = 0;
    }

    for (let tick = 0; tick < 60; tick++) {
      sim.tick(1 / 60);
    }

    const ants = world.getAllAnts();
    let totalNearestDist = 0;
    for (const a of ants) {
      let minDist = Infinity;
      for (const b of ants) {
        if (a.id === b.id) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < minDist) minDist = d;
      }
      totalNearestDist += minDist;
    }
    const avgNearestDist = totalNearestDist / ants.length;
    expect(avgNearestDist).toBeGreaterThan(MOVEMENT_CONFIG.SEPARATION.OPEN_HARD_RADIUS);
  });

  it('disperses ants from a saturated empty food pheromone hotspot without phantom deposition', () => {
    const world = new World(600, 600, 88);
    const sim = new SimulationSystem(world);
    const colony = world.createColony(100, 300);
    const hotspotX = 350;
    const hotspotY = 300;

    // Heavily saturate a food pheromone patch with zero food present
    for (let dx = -30; dx <= 30; dx += 10) {
      for (let dy = -30; dy <= 30; dy += 10) {
        world.pheromoneGrid.deposit(hotspotX + dx, hotspotY + dy, PheromoneType.FOOD, 20);
      }
    }

    for (let i = 0; i < 12; i++) {
      const ant = world.spawnAnt(colony);
      const angle = (i / 12) * Math.PI * 2;
      ant.x = hotspotX + Math.cos(angle) * 14;
      ant.y = hotspotY + Math.sin(angle) * 14;
      ant.state = AntState.FORAGING;
      ant.energy = 100;
      ant.timeInCurrentState = 0;
    }

    let sawDisillusioned = false;
    for (let tick = 0; tick < 360; tick++) {
      sim.tick(1 / 60);
      for (const ant of world.getAllAnts()) {
        if (ant.pheromoneIgnoreTimer > 0) {
          sawDisillusioned = true;
        }
      }
    }

    const ants = world.getAllAnts();
    const avgDist =
      ants.reduce((sum, a) => sum + Math.hypot(a.x - hotspotX, a.y - hotspotY), 0) / ants.length;

    expect(sawDisillusioned).toBe(true);
    expect(avgDist).toBeGreaterThan(60);
    // Pheromone should have decayed cleanly without phantom re-deposition
    expect(world.pheromoneGrid.sample(hotspotX, hotspotY, PheromoneType.FOOD)).toBeLessThan(12);
  });

  it('returns partial-load harvesters home on food depletion without laying phantom food pheromone', () => {
    const world = new World(500, 500, 19);
    const sim = new SimulationSystem(world);
    const colony = world.createColony(100, 250);
    const ant = world.spawnAnt(colony);
    ant.x = 320;
    ant.y = 250;
    ant.state = AntState.FORAGING;
    ant.carriedFood = 2.0;
    ant.feedingFoodId = 'gone_food';
    ant.energy = 100;

    sim.tick(1 / 60);

    expect(ant.state).toBe(AntState.RETURNING);
    expect(ant.returningFromDepletedFood).toBe(true);
    expect(world.pheromoneGrid.sample(ant.x, ant.y, PheromoneType.FOOD)).toBe(0);
  });

  it('staggers initial colony emergence deterministically across the configured window', () => {
    const createInitialized = () => {
      const world = new World(102400, 76800, 42);
      const sim = new SimulationSystem(world);
      sim.initializeWorld(40);
      return { world, sim };
    };

    const runA = createInitialized();
    const runB = createInitialized();
    const delaysA = runA.world.getAllAnts().map((a) => a.emergenceDelay);
    const delaysB = runB.world.getAllAnts().map((a) => a.emergenceDelay);

    expect(delaysA).toEqual(delaysB);
    expect(Math.min(...delaysA)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...delaysA)).toBeLessThanOrEqual(COLONY_CONFIG.EMERGENCE_STAGGER_DURATION);

    // At t = 0.5s, only a subset have emerged while others remain waiting underground
    for (let tick = 0; tick < 30; tick++) {
      runA.sim.tick(1 / 60);
    }
    const emergedEarly = runA.world
      .getAllAnts()
      .filter((a) => a.currentLayer === 'surface' && a.emergenceDelay === 0);
    const waitingEarly = runA.world
      .getAllAnts()
      .filter((a) => a.currentLayer === 'surface' && a.emergenceDelay > 0);
    expect(emergedEarly.length).toBeGreaterThan(0);
    expect(waitingEarly.length).toBeGreaterThan(0);

    // Emerged ants should have non-zero velocity fanning out
    for (const ant of emergedEarly) {
      expect(Math.hypot(ant.targetVx, ant.targetVy)).toBeGreaterThan(0);
    }

    // By t = EMERGENCE_STAGGER_DURATION + 0.5s, every ant has emerged
    const totalTicks = Math.ceil((COLONY_CONFIG.EMERGENCE_STAGGER_DURATION + 0.5) * 60);
    for (let tick = 30; tick < totalTicks; tick++) {
      runA.sim.tick(1 / 60);
    }
    expect(runA.world.getAllAnts().every((a) => a.emergenceDelay === 0)).toBe(true);
  });
});
