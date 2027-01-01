import { UNDERGROUND_CONFIG } from '../config/sim';
import { Ant } from '../sim/Ant';
import {
  canDig,
  findDiggableTile,
  startDigging,
  updateDigging,
} from '../sim/behaviors/diggingBehaviors';
import { Colony } from '../sim/Colony';
import { RandomFn } from '../sim/prng';
import { ChamberRole } from '../sim/TileType';
import { GridCoord, UndergroundWorld } from '../sim/UndergroundWorld';

export interface ColonyExpansionNeeds {
  storageNeed: number;
  nurseryNeed: number;
  tunnelNeed: number;
  queenNeed: number;
  overallPressure: number;
  topNeed: ChamberRole;
}

/**
 * DiggingSystem evaluates colony expansion pressures (storage, nursery, tunnel congestion, queen)
 * and assigns/advances automatic digging tasks with diminishing returns near MAX_EXCAVATED_RATIO.
 * Zero Phaser imports; zero per-tick allocations.
 */
export class DiggingSystem {
  private readonly scratchTarget: GridCoord = { x: 0, y: 0 };
  private readonly cachedNeeds: ColonyExpansionNeeds = {
    storageNeed: 0,
    nurseryNeed: 0,
    tunnelNeed: 0,
    queenNeed: 0,
    overallPressure: 0,
    topNeed: ChamberRole.NONE,
  };

  /**
   * Recompute expansion needs into a reusable object (zero heap allocation).
   */
  public assessNeeds(
    colony: Colony,
    undergroundWorld: UndergroundWorld,
    undergroundAntCount: number
  ): ColonyExpansionNeeds {
    const excavatedRatio =
      undergroundWorld.totalExcavated / Math.max(1, undergroundWorld.totalDiggableSoil);

    if (excavatedRatio >= UNDERGROUND_CONFIG.MAX_EXCAVATED_RATIO) {
      this.cachedNeeds.storageNeed = 0;
      this.cachedNeeds.nurseryNeed = 0;
      this.cachedNeeds.tunnelNeed = 0;
      this.cachedNeeds.queenNeed = 0;
      this.cachedNeeds.overallPressure = 0;
      this.cachedNeeds.topNeed = ChamberRole.NONE;
      return this.cachedNeeds;
    }

    const diminishing = Math.max(
      0,
      1 - excavatedRatio / UNDERGROUND_CONFIG.MAX_EXCAVATED_RATIO
    );

    const storageCapacity = Math.max(
      1,
      undergroundWorld.storageTileCount * UNDERGROUND_CONFIG.FOOD_STORAGE_PER_CHAMBER_TILE
    );
    const storageNeed = Math.min(1, colony.foodStored / storageCapacity);

    const nurseryCapacity = Math.max(
      1,
      undergroundWorld.nurseryTileCount * UNDERGROUND_CONFIG.EGGS_PER_NURSERY_TILE
    );
    const nurseryNeed = Math.min(1, undergroundWorld.eggs.length / nurseryCapacity);

    const tunnelCapacity = Math.max(
      1,
      undergroundWorld.tunnelCount * UNDERGROUND_CONFIG.ANTS_PER_TUNNEL_TILE
    );
    const tunnelNeed = Math.min(1, undergroundAntCount / tunnelCapacity);

    const queen = undergroundWorld.queen;
    const queenNeed =
      queen?.needsFood()
        ? Math.min(
            1,
            (UNDERGROUND_CONFIG.QUEEN_LOW_FOOD_THRESHOLD - queen.foodReserve) /
              UNDERGROUND_CONFIG.QUEEN_LOW_FOOD_THRESHOLD
          )
        : 0;

    // Gentle baseline expansion so starter colonies visibly carve new tunnels even early on
    const baseline = UNDERGROUND_CONFIG.BASELINE_EXPANSION_PRESSURE;
    const threshold = UNDERGROUND_CONFIG.NEED_ASSIGN_THRESHOLD;
    const maxNeed = Math.max(storageNeed, nurseryNeed, tunnelNeed, queenNeed, baseline);

    let topNeed = ChamberRole.NONE;
    if (undergroundWorld.nurseryTileCount === 0 && undergroundWorld.eggs.length > 0) {
      // Ensure the colony establishes at least one nursery tile even when food storage is full
      topNeed = ChamberRole.NURSERY;
    } else if (nurseryNeed > storageNeed && nurseryNeed >= queenNeed && nurseryNeed >= threshold) {
      topNeed = ChamberRole.NURSERY;
    } else if (storageNeed >= nurseryNeed && storageNeed >= queenNeed && storageNeed >= threshold) {
      topNeed = ChamberRole.STORAGE;
    } else if (queenNeed >= threshold) {
      topNeed = ChamberRole.QUEEN;
    }

    this.cachedNeeds.storageNeed = storageNeed;
    this.cachedNeeds.nurseryNeed = nurseryNeed;
    this.cachedNeeds.tunnelNeed = tunnelNeed;
    this.cachedNeeds.queenNeed = queenNeed;
    this.cachedNeeds.overallPressure = maxNeed * diminishing;
    this.cachedNeeds.topNeed = topNeed;
    return this.cachedNeeds;
  }

  public getLatestNeeds(): ColonyExpansionNeeds {
    return this.cachedNeeds;
  }

  /**
   * Advance an ant currently in DIGGING state.
   */
  public updateDiggingAnt(
    ant: Ant,
    deltaTime: number,
    undergroundWorld: UndergroundWorld,
    rng: RandomFn
  ): boolean {
    return updateDigging(ant, deltaTime, undergroundWorld, this.cachedNeeds.topNeed, rng);
  }

  /**
   * Probabilistically assign an idle underground ant to excavate a needed tile.
   */
  public maybeAssignDigging(
    ant: Ant,
    deltaTime: number,
    undergroundWorld: UndergroundWorld,
    rng: RandomFn
  ): boolean {
    if (!canDig(ant) || this.cachedNeeds.overallPressure <= 0.01) {
      return false;
    }

    const chance =
      UNDERGROUND_CONFIG.BASE_DIG_CHANCE_PER_SEC *
      this.cachedNeeds.overallPressure *
      ant.traits.taskAffinity.digging *
      deltaTime;

    if (rng() >= chance) {
      return false;
    }

    if (
      findDiggableTile(
        ant,
        undergroundWorld,
        this.cachedNeeds.topNeed,
        rng,
        this.scratchTarget
      )
    ) {
      startDigging(ant, this.scratchTarget.x, this.scratchTarget.y);
      return true;
    }

    return false;
  }
}
