import { describe, expect, it } from 'vitest';
import { PHEROMONE_BEHAVIOR_CONFIG, PHEROMONE_CONFIG } from '../../config/sim';
import { AntState } from '../../sim/AntState';
import {
  calculateGradientDirection,
  createGradientSamplesBuffer,
  samplePheromoneGradient,
} from '../../sim/behaviors/pheromoneBehaviors';
import { PheromoneType } from '../../sim/PheromoneType';
import { World } from '../../sim/World';
import { PheromoneSystem } from '../PheromoneSystem';
import { SimulationSystem } from '../SimulationSystem';

describe('PheromoneSystem', () => {
  it('reusable gradient buffer matches fresh samplePheromoneGradient output', () => {
    const world = new World(200, 200, 42);
    const colony = world.createColony(100, 100);
    const ant = world.spawnAnt(colony);
    world.pheromoneGrid.deposit(
      100 + PHEROMONE_BEHAVIOR_CONFIG.SAMPLE_DISTANCE,
      100,
      PheromoneType.FOOD,
      4.0
    );

    const fresh = samplePheromoneGradient(
      ant,
      world.pheromoneGrid,
      PheromoneType.FOOD,
      PHEROMONE_BEHAVIOR_CONFIG.SAMPLE_DISTANCE
    );
    const scratch = createGradientSamplesBuffer();
    const reused = samplePheromoneGradient(
      ant,
      world.pheromoneGrid,
      PheromoneType.FOOD,
      PHEROMONE_BEHAVIOR_CONFIG.SAMPLE_DISTANCE,
      scratch
    );

    expect(reused).toBe(scratch);
    expect(reused.maxConcentration).toBe(fresh.maxConcentration);
    expect(reused.samples).toEqual(fresh.samples);
  });

  it('applies per-ant pheromoneSensitivity trait during FORAGING pheromone following', () => {
    const worldLow = new World(240, 240, 42);
    const simLow = new SimulationSystem(worldLow);
    const colonyLow = worldLow.createColony(120, 120);
    const antLow = worldLow.spawnAnt(colonyLow);
    antLow.state = AntState.FORAGING;
    antLow.traits.pheromoneSensitivity = 0.5;
    antLow.traits.movementSpeed = 1.0;

    const worldHigh = new World(240, 240, 42);
    const simHigh = new SimulationSystem(worldHigh);
    const colonyHigh = worldHigh.createColony(120, 120);
    const antHigh = worldHigh.spawnAnt(colonyHigh);
    antHigh.state = AntState.FORAGING;
    antHigh.traits.pheromoneSensitivity = 1.5;
    antHigh.traits.movementSpeed = 1.0;

    // Place a food pheromone gradient due East (+X) from both ants
    const sampleX = 120 + PHEROMONE_BEHAVIOR_CONFIG.SAMPLE_DISTANCE;
    worldLow.pheromoneGrid.deposit(sampleX, 120, PheromoneType.FOOD, 5.0);
    worldHigh.pheromoneGrid.deposit(sampleX, 120, PheromoneType.FOOD, 5.0);

    simLow.tick(1 / 60);
    simHigh.tick(1 / 60);

    // Higher pheromoneSensitivity scales followStrength up, producing stronger targetVx toward +X
    expect(antHigh.targetVx).toBeGreaterThan(antLow.targetVx);
  });

  it('decays every tick and diffuses on DIFFUSION_UPDATE_INTERVAL', () => {
    const world = new World(40, 40, 1);
    const system = new PheromoneSystem(world);
    const neighborX = 20 + PHEROMONE_CONFIG.GRID_CELL_SIZE;
    world.pheromoneGrid.deposit(20, 20, PheromoneType.FOOD, 2.0);

    // Before diffusion interval completes, neighbor remains 0
    for (let i = 0; i < PHEROMONE_CONFIG.DIFFUSION_UPDATE_INTERVAL - 1; i++) {
      system.update(1 / 60);
    }
    expect(world.pheromoneGrid.sample(neighborX, 20, PheromoneType.FOOD)).toBe(0);

    // On interval tick, diffusion spreads pheromone to adjacent cell
    system.update(1 / 60);
    expect(world.pheromoneGrid.sample(neighborX, 20, PheromoneType.FOOD)).toBeGreaterThan(0);
  });

  it('ignores food pheromone directly behind a moving ant while sensing its forward cone', () => {
    const world = new World(400, 400, 42);
    const colony = world.createColony(200, 200);
    const ant = world.spawnAnt(colony);
    const sampleDist = PHEROMONE_BEHAVIOR_CONFIG.SAMPLE_DISTANCE;

    // Place strong food pheromone directly behind (+PI / West) an East-moving ant
    world.pheromoneGrid.deposit(200 - sampleDist, 200, PheromoneType.FOOD, 5.0);
    const behindSamples = samplePheromoneGradient(
      ant,
      world.pheromoneGrid,
      PheromoneType.FOOD,
      sampleDist
    );
    expect(
      calculateGradientDirection(behindSamples, PHEROMONE_BEHAVIOR_CONFIG.GRADIENT_THRESHOLD, 0)
    ).toBeNull();

    // Place food pheromone in the forward cone (East, angle 0)
    world.pheromoneGrid.deposit(200 + sampleDist, 200, PheromoneType.FOOD, 1.0);
    const forwardSamples = samplePheromoneGradient(
      ant,
      world.pheromoneGrid,
      PheromoneType.FOOD,
      sampleDist
    );
    expect(
      calculateGradientDirection(forwardSamples, PHEROMONE_BEHAVIOR_CONFIG.GRADIENT_THRESHOLD, 0)
    ).toBe(0);
  });
});
