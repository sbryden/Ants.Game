import { describe, expect, it } from 'vitest';
import { ANT_CARRY_CONFIG, FOOD_CONFIG, TRAIT_CONFIG } from '../../config/sim';
import { MetabolismSystem } from '../../systems/MetabolismSystem';
import { TraitEvolutionSystem } from '../../systems/TraitEvolutionSystem';
import { Ant } from '../Ant';
import { AntState } from '../AntState';
import {
  findOpenFeedingSlotAngle,
  harvestFood,
  isAtFoodSource,
  isCarryingFull,
  resolveFoodCollisions,
} from '../behaviors/foodBehaviors';
import { FoodSource } from '../FoodSource';
import { createSeededRandom } from '../prng';
import { DerivedRole, deriveRole } from '../traits/roleDerivation';
import {
  decayTowardBaseline,
  increaseCarryCapacity,
  increaseTaskAffinity,
} from '../traits/traitEvolution';
import { World } from '../World';

describe('Food behaviors', () => {
  it('respects ant carry capacity trait and depletes food sources', () => {
    const ant = new Ant(0, 100, 100, 0, 100, createSeededRandom(7));
    ant.traits.carryCapacity = 1.5;
    const food = new FoodSource('food_0', 100, 100, 20, 15);

    expect(isAtFoodSource(ant, food)).toBe(true);

    const maxCap = ANT_CARRY_CONFIG.MAX_CAPACITY * 1.5;
    const harvested = harvestFood(ant, food, maxCap * 2);

    expect(harvested).toBeCloseTo(maxCap);
    expect(isCarryingFull(ant)).toBe(true);
    expect(food.foodAmount).toBeCloseTo(20 - maxCap);
  });

  it('shrinks effective radius and feeding slot capacity as food depletes', () => {
    const largeFull = new FoodSource('food_full', 200, 200, FOOD_CONFIG.INITIAL_FOOD_AMOUNT, 15);
    const halfFull = new FoodSource('food_half', 200, 200, FOOD_CONFIG.INITIAL_FOOD_AMOUNT * 0.25, 15);
    const small = new FoodSource('food_small', 200, 200, 20, 8);
    const empty = new FoodSource('food_empty', 200, 200, 0, 15);

    expect(largeFull.getEffectiveRadius()).toBeCloseTo(15);
    expect(halfFull.getEffectiveRadius()).toBeLessThan(largeFull.getEffectiveRadius());
    expect(empty.getEffectiveRadius()).toBe(0);

    expect(largeFull.getMaxFeedingSlots()).toBeGreaterThan(small.getMaxFeedingSlots());
    expect(largeFull.getMaxFeedingSlots()).toBeGreaterThanOrEqual(halfFull.getMaxFeedingSlots());
    expect(small.getMaxFeedingSlots()).toBeGreaterThanOrEqual(FOOD_CONFIG.MIN_FEEDING_SLOTS);
    expect(empty.getMaxFeedingSlots()).toBe(0);
  });

  it('refuses new feeding slots when food is full and pushes overlapping ants out', () => {
    const world = new World(400, 400, 17);
    const food = new FoodSource('food_cap', 200, 200, 30, 10);
    world.foodSources.push(food);
    const maxSlots = food.getMaxFeedingSlots();

    const feeders: Ant[] = [];
    for (let i = 0; i < maxSlots; i++) {
      const a = new Ant(i, 200 + 15, 200, 0, 100, world.rng);
      a.state = AntState.FORAGING;
      a.feedingFoodId = food.id;
      const angle = findOpenFeedingSlotAngle(a, food, feeders);
      expect(angle).not.toBeNull();
      a.feedingSlotAngle = angle ?? 0;
      feeders.push(a);
    }

    const extra = new Ant(99, 200, 200, 0, 100, world.rng);
    expect(findOpenFeedingSlotAngle(extra, food, feeders)).toBeNull();

    resolveFoodCollisions(extra, world);
    const dist = Math.hypot(extra.x - food.x, extra.y - food.y);
    expect(dist).toBeGreaterThanOrEqual(
      food.getEffectiveRadius() + FOOD_CONFIG.ANT_BODY_CLEARANCE - 1e-6
    );
  });

  it('gives ants diverse individual speeds, time-varying pace, and carry-load slowdown', () => {
    const rng = createSeededRandom(55);
    const metabolism = new MetabolismSystem();
    const ants: Ant[] = [];
    for (let i = 0; i < 20; i++) {
      ants.push(new Ant(i, 0, 0, 0, 100, rng));
    }

    const baseFactors = new Set(ants.map((a) => a.baseSpeedFactor.toFixed(4)));
    expect(baseFactors.size).toBeGreaterThan(10);

    const sample = ants[0];
    expect(sample).toBeDefined();
    if (!sample) return;

    const unloadedSpeed = metabolism.getMovementConfigForAnt(sample).speed;
    sample.carriedFood = ANT_CARRY_CONFIG.MAX_CAPACITY * sample.traits.carryCapacity;
    const loadedSpeed = metabolism.getMovementConfigForAnt(sample).speed;
    expect(loadedSpeed).toBeLessThan(unloadedSpeed);

    sample.carriedFood = 0;
    const seenPaces = new Set<string>();
    for (let i = 0; i < 300; i++) {
      metabolism.updateAntPace(sample, 0.05, rng);
      seenPaces.add(sample.targetPaceFactor.toFixed(3));
    }
    expect(seenPaces.size).toBeGreaterThan(3);
  });
});

describe('Traits and derived roles', () => {
  it('clamps evolved traits within configured bounds and decays toward 1.0', () => {
    const ant = new Ant(0, 0, 0, 0, 100, createSeededRandom(7));

    increaseTaskAffinity(ant.traits, 'gathering', 10);
    expect(ant.traits.taskAffinity.gathering).toBe(TRAIT_CONFIG.MAX_TRAIT_VALUE);

    increaseCarryCapacity(ant.traits, -10);
    expect(ant.traits.carryCapacity).toBe(TRAIT_CONFIG.MIN_TRAIT_VALUE);

    expect(decayTowardBaseline(1.2, 0.05)).toBeCloseTo(1.15);
    expect(decayTowardBaseline(0.8, 0.05)).toBeCloseTo(0.85);
    expect(decayTowardBaseline(1.01, 0.05)).toBe(1.0);
  });

  it('derives roles purely from trait profiles without storing role state', () => {
    const ant = new Ant(0, 0, 0, 0, 100, createSeededRandom(7));
    expect(deriveRole(ant.traits)).toBe(DerivedRole.GENERALIST);

    ant.traits.taskAffinity.gathering = 1.6;
    ant.traits.movementSpeed = 1.2;
    ant.traits.pheromoneSensitivity = 1.3;
    ant.traits.carryCapacity = 1.3;
    expect(deriveRole(ant.traits)).toBe(DerivedRole.FOOD_GATHERER);
  });

  it('evolves gathering affinity over update intervals in TraitEvolutionSystem', () => {
    const world = new World(400, 400, 123);
    const colony = world.createColony(200, 200);
    const ant = world.spawnAnt(colony);
    ant.state = AntState.FORAGING;

    const initialGathering = ant.traits.taskAffinity.gathering;
    const system = new TraitEvolutionSystem(world);

    for (let i = 0; i < TRAIT_CONFIG.EVOLUTION_UPDATE_INTERVAL; i++) {
      system.update(1 / 60);
    }

    expect(ant.traits.taskAffinity.gathering).toBeGreaterThan(initialGathering);
  });
});
