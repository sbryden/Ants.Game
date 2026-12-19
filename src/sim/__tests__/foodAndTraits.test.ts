import { describe, expect, it } from 'vitest';
import { ANT_CARRY_CONFIG, TRAIT_CONFIG } from '../../config/sim';
import { TraitEvolutionSystem } from '../../systems/TraitEvolutionSystem';
import { Ant } from '../Ant';
import { AntState } from '../AntState';
import { harvestFood, isAtFoodSource, isCarryingFull } from '../behaviors/foodBehaviors';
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
