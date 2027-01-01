import { describe, expect, it } from 'vitest';
import { UNDERGROUND_CONFIG } from '../../config/sim';
import { DiggingSystem } from '../../systems/DiggingSystem';
import { MetabolismSystem } from '../../systems/MetabolismSystem';
import { TraitEvolutionSystem } from '../../systems/TraitEvolutionSystem';
import { UndergroundSystem } from '../../systems/UndergroundSystem';
import { Ant } from '../Ant';
import { AntState } from '../AntState';
import { findDiggableTile, startDigging, updateDigging } from '../behaviors/diggingBehaviors';
import {
  isNearEntrance,
  processLayerTransition,
  shouldEnterUnderground,
  shouldExitToSurface,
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
      const pos = uw.gridToWorld(
        uw.queenChamberCenterX,
        uw.queenChamberCenterY - UNDERGROUND_CONFIG.INITIAL_CHAMBER_HALF_H
      );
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

    // When eggs exist and no nursery tile exists yet, NURSERY takes priority even with full storage
    uw.layEgg(colony.id, createSeededRandom(7));
    const nurseryPriority = digging.assessNeeds(colony, uw, 5);
    expect(nurseryPriority.topNeed).toBe(ChamberRole.NURSERY);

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

  it('backs off queen egg timer when chambers are full instead of scanning every tick', () => {
    const { colony, uw } = setupFixture(55);
    const sys = new UndergroundSystem();
    const rng = createSeededRandom(55);

    // Fill all queen chamber tiles so layEgg() returns null
    while (uw.layEgg(colony.id, rng) !== null) {
      // keep filling starter queen chamber
    }
    expect(uw.eggs.length).toBeGreaterThan(0);
    expect(uw.eggs.length).toBeLessThan(UNDERGROUND_CONFIG.MAX_EGGS);

    const queen = uw.queen;
    expect(queen).not.toBeNull();
    if (!queen) return;
    queen.timeSinceLastEgg = UNDERGROUND_CONFIG.QUEEN_EGG_INTERVAL;
    const eggsBefore = uw.eggs.length;

    sys.updateWorld(1 / 60, colony, uw, 2, rng);

    expect(uw.eggs.length).toBe(eggsBefore);
    expect(queen.timeSinceLastEgg).toBeCloseTo(
      UNDERGROUND_CONFIG.QUEEN_EGG_INTERVAL * UNDERGROUND_CONFIG.EGG_RETRY_BACKOFF_FACTOR
    );
  });

  it('guides FORAGING underground ants toward the entrance via BFS and enforces cooldowns', () => {
    const { colony, entrance, uw } = setupFixture(11);
    const sys = new UndergroundSystem();
    const metabolism = new MetabolismSystem();
    const rng = createSeededRandom(11);

    const startPos = uw.gridToWorld(uw.queenChamberCenterX, uw.queenChamberCenterY);
    const ant = new Ant(0, startPos.x, startPos.y, colony.id, 100, rng);
    ant.currentLayer = 'underground';
    ant.state = AntState.FORAGING;
    ant.timeSinceLayerTransition = 0;

    // Cooldown prevents premature transition even if at entrance
    ant.x = entrance.undergroundX;
    ant.y = entrance.undergroundY;
    expect(processLayerTransition(ant, entrance, colony, 1 / 60, 0.1, rng)).toBe(false);

    // Once cooldown expires, FORAGING underground ant exits immediately
    ant.timeSinceLayerTransition = UNDERGROUND_CONFIG.TRANSITION_COOLDOWN;
    expect(processLayerTransition(ant, entrance, colony, 1 / 60, 0.1, rng)).toBe(true);
    expect(ant.currentLayer).toBe('surface');

    // Back in queen chamber, updateAnt steers FORAGING ant toward entrance (lower BFS distance)
    ant.currentLayer = 'underground';
    ant.state = AntState.FORAGING;
    ant.x = startPos.x;
    ant.y = startPos.y;
    const startGrid = uw.worldToGrid(ant.x, ant.y);
    const startDist = uw.distanceToEntrance[startGrid.y * uw.width + startGrid.x] ?? 999;

    for (let i = 0; i < 60; i++) {
      sys.updateAnt(ant, colony, 1 / 60, uw, 0.2, metabolism, rng);
    }
    const endGrid = uw.worldToGrid(ant.x, ant.y);
    const endDist = uw.distanceToEntrance[endGrid.y * uw.width + endGrid.x] ?? 999;
    expect(endDist).toBeLessThan(startDist);
    expect(uw.isPassable(endGrid.x, endGrid.y)).toBe(true);

    // Soft capacity scaling keeps entering rare when over target ratio
    const surfaceIdle = new Ant(1, entrance.surfaceX, entrance.surfaceY, colony.id, 100, rng);
    surfaceIdle.state = AntState.IDLE;
    let enteredUnder = 0;
    let enteredOver = 0;
    const rngA = createSeededRandom(33);
    const rngB = createSeededRandom(33);
    for (let i = 0; i < 2000; i++) {
      if (shouldEnterUnderground(surfaceIdle, 1 / 60, 0.0, rngA)) enteredUnder++;
      if (shouldEnterUnderground(surfaceIdle, 1 / 60, 0.5, rngB)) enteredOver++;
    }
    expect(enteredOver).toBeLessThan(enteredUnder);

    const underIdle = new Ant(2, entrance.undergroundX, entrance.undergroundY, colony.id, 100, rng);
    underIdle.currentLayer = 'underground';
    underIdle.state = AntState.IDLE;
    let exitUnder = 0;
    let exitOver = 0;
    const rngC = createSeededRandom(44);
    const rngD = createSeededRandom(44);
    for (let i = 0; i < 2000; i++) {
      if (shouldExitToSurface(underIdle, 1 / 60, 0.1, rngC)) exitUnder++;
      if (shouldExitToSurface(underIdle, 1 / 60, 0.5, rngD)) exitOver++;
    }
    expect(exitOver).toBeGreaterThan(exitUnder);
  });
});
