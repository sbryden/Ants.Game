import { describe, expect, it } from 'vitest';
import { UNDERGROUND_CONFIG } from '../../config/sim';
import { DiggingSystem } from '../../systems/DiggingSystem';
import { TraitEvolutionSystem } from '../../systems/TraitEvolutionSystem';
import { Ant } from '../Ant';
import { AntState } from '../AntState';
import { findDiggableTile, startDigging, updateDigging } from '../behaviors/diggingBehaviors';
import {
  isNearEntrance,
  transitionToSurface,
  transitionToUnderground,
} from '../behaviors/layerTransitions';
import { createEntrance } from '../Entrance';
import { createSeededRandom } from '../prng';
import { ChamberRole, TileType } from '../TileType';
import { UndergroundWorld } from '../UndergroundWorld';
import { World } from '../World';

function setupFixture(seed: number = 123) {
  const world = new World(400, 300, seed);
  const colony = world.createColony(200, 150);
  const tileSize = UNDERGROUND_CONFIG.TILE_SIZE;
  const ex = Math.floor(UNDERGROUND_CONFIG.GRID_WIDTH / 2);
  const ey = UNDERGROUND_CONFIG.SURFACE_SKY_ROWS;
  const entrance = createEntrance(
    colony.x,
    colony.y,
    ex * tileSize + tileSize / 2,
    ey * tileSize + tileSize / 2
  );
  const uw = new UndergroundWorld(
    UNDERGROUND_CONFIG.GRID_WIDTH,
    UNDERGROUND_CONFIG.GRID_HEIGHT,
    tileSize,
    entrance
  );
  uw.spawnQueen(colony.id);
  world.entrance = entrance;
  world.undergroundWorld = uw;
  return { world, colony, entrance, uw };
}

describe('underground behaviors & systems', () => {
  it('checks entrance proximity against the active layer coordinates', () => {
    const { entrance } = setupFixture();
    const ant = new Ant(0, entrance.surfaceX, entrance.surfaceY, 0);

    ant.currentLayer = 'surface';
    expect(isNearEntrance(ant, entrance)).toBe(true);

    // Same coordinates are far from the underground entrance
    ant.currentLayer = 'underground';
    expect(isNearEntrance(ant, entrance)).toBe(false);

    ant.x = entrance.undergroundX;
    ant.y = entrance.undergroundY;
    expect(isNearEntrance(ant, entrance)).toBe(true);
  });

  it('deposits food immediately when returning ant transitions underground and resets cooldown cleanly', () => {
    const { colony, entrance } = setupFixture();
    const ant = new Ant(0, entrance.surfaceX, entrance.surfaceY, colony.id);
    ant.state = AntState.RETURNING;
    ant.carriedFood = 4.5;
    ant.timeSinceLayerTransition = 10;

    transitionToUnderground(ant, entrance, colony);
    expect(ant.currentLayer).toBe('underground');
    expect(ant.x).toBe(entrance.undergroundX);
    expect(ant.y).toBe(entrance.undergroundY);
    expect(ant.carriedFood).toBe(0);
    expect(colony.foodStored).toBeCloseTo(4.5);
    expect(ant.state).toBe(AntState.IDLE);
    expect(ant.timeSinceLayerTransition).toBe(0);

    transitionToSurface(ant, entrance);
    expect(ant.currentLayer).toBe('surface');
    expect(ant.x).toBe(entrance.surfaceX);
    expect(ant.y).toBe(entrance.surfaceY);
    expect(ant.timeSinceLayerTransition).toBe(0);
  });

  it('excavates deterministically with digging trait speed scaling and evolves digging affinity', () => {
    const runDig = (diggingAffinity: number) => {
      const { uw } = setupFixture(77);
      const rng = createSeededRandom(77);
      const pos = uw.gridToWorld(uw.queenChamberCenterX, uw.queenChamberCenterY);
      const ant = new Ant(0, pos.x, pos.y, 0, 100, rng);
      ant.currentLayer = 'underground';
      ant.state = AntState.IDLE;
      ant.traits.taskAffinity.digging = diggingAffinity;

      const target = { x: 0, y: 0 };
      const found = findDiggableTile(ant, uw, ChamberRole.STORAGE, rng, target);
      expect(found).toBe(true);

      startDigging(ant, target.x, target.y);
      expect(ant.state).toBe(AntState.DIGGING);

      let ticks = 0;
      while (!updateDigging(ant, 1 / 60, uw, ChamberRole.STORAGE, rng) && ticks < 600) {
        ticks++;
      }

      expect(uw.getTile(target.x, target.y)).not.toBe(TileType.DIRT);
      expect(ant.state).toBe(AntState.IDLE);
      return ticks;
    };

    const slowTicks = runDig(0.8);
    const fastTicks = runDig(1.6);
    expect(fastTicks).toBeLessThan(slowTicks);

    // TraitEvolutionSystem increases digging affinity while in DIGGING state
    const { world, colony } = setupFixture(99);
    const ant = world.spawnAnt(colony);
    ant.state = AntState.DIGGING;
    const beforeDigging = ant.traits.taskAffinity.digging;

    const evo = new TraitEvolutionSystem(world);
    for (let i = 0; i < 60; i++) {
      evo.update(1 / 60);
    }
    expect(ant.traits.taskAffinity.digging).toBeGreaterThan(beforeDigging);
  });

  it('computes colony expansion needs with diminishing returns approaching MAX_EXCAVATED_RATIO', () => {
    const { colony, uw } = setupFixture();
    const digging = new DiggingSystem();

    colony.addFood(500);
    const highNeeds = digging.assessNeeds(colony, uw, 5);
    expect(highNeeds.storageNeed).toBe(1);
    expect(highNeeds.topNeed).toBe(ChamberRole.STORAGE);
    expect(highNeeds.overallPressure).toBeGreaterThan(0);

    // Force excavated ratio beyond MAX_EXCAVATED_RATIO
    const targetExcavated = Math.ceil(uw.totalDiggableSoil * UNDERGROUND_CONFIG.MAX_EXCAVATED_RATIO) + 1;
    for (let y = UNDERGROUND_CONFIG.SURFACE_SKY_ROWS + 1; y < uw.height && uw.totalExcavated < targetExcavated; y++) {
      for (let x = 0; x < uw.width && uw.totalExcavated < targetExcavated; x++) {
        if (uw.getTile(x, y) === TileType.DIRT) {
          uw.setTile(x, y, TileType.TUNNEL);
        }
      }
    }

    const cappedNeeds = digging.assessNeeds(colony, uw, 5);
    expect(cappedNeeds.overallPressure).toBe(0);
    expect(cappedNeeds.topNeed).toBe(ChamberRole.NONE);
  });
});
