/**
 * Context-aware, O(N) deterministic ant-to-ant separation using a reusable spatial hash.
 * Ants keep comfortable personal space while wandering, exploring, or returning home,
 * while tolerating tighter shoulder-to-shoulder proximity near/at food and nest entrances.
 * Pure simulation logic — zero Phaser imports and zero Math.random() calls.
 */

import { COLONY_CONFIG, MOVEMENT_CONFIG } from '../../config/sim';
import { Ant } from '../Ant';
import { AntState } from '../AntState';
import { Colony } from '../Colony';
import { World } from '../World';

const GOLDEN_ANGLE = 2.399963229728653;
const CELL_STRIDE = 65536;

export interface SeparationProfile {
  softRadius: number;
  hardRadius: number;
  steerStrength: number;
}

/**
 * Determine the separation comfort profile for an ant based on proximity to nest or food.
 * Populates outProfile in-place to avoid per-tick heap allocations.
 */
export function getAntSeparationProfile(
  ant: Ant,
  world: World,
  colony: Colony | undefined,
  outProfile: SeparationProfile
): SeparationProfile {
  const sep = MOVEMENT_CONFIG.SEPARATION;

  // Relaxed spacing inside colony entrance so returning ants funnel smoothly into the mound
  if (colony) {
    const dx = ant.x - colony.x;
    const dy = ant.y - colony.y;
    const entranceR = COLONY_CONFIG.ENTRANCE_RADIUS;
    if (dx * dx + dy * dy < entranceR * entranceR) {
      outProfile.softRadius = sep.NEST_SOFT_RADIUS;
      outProfile.hardRadius = sep.NEST_HARD_RADIUS;
      outProfile.steerStrength = sep.NEST_STEER_STRENGTH;
      return outProfile;
    }
  }

  // Tighter spacing when actively feeding at or gathered close to a non-depleted food pile
  if (ant.feedingFoodId !== null) {
    outProfile.softRadius = sep.FOOD_SOFT_RADIUS;
    outProfile.hardRadius = sep.FOOD_HARD_RADIUS;
    outProfile.steerStrength = sep.FOOD_STEER_STRENGTH;
    return outProfile;
  }

  for (const food of world.foodSources) {
    if (food.isDepleted()) continue;
    const comfortR = food.getEffectiveRadius() + sep.FOOD_COMFORT_RANGE;
    const dx = ant.x - food.x;
    const dy = ant.y - food.y;
    if (dx * dx + dy * dy <= comfortR * comfortR) {
      outProfile.softRadius = sep.FOOD_SOFT_RADIUS;
      outProfile.hardRadius = sep.FOOD_HARD_RADIUS;
      outProfile.steerStrength = sep.FOOD_STEER_STRENGTH;
      return outProfile;
    }
  }

  // Comfortable open-ground personal space while wandering, exploring, or returning home
  outProfile.softRadius = sep.OPEN_SOFT_RADIUS;
  outProfile.hardRadius = sep.OPEN_HARD_RADIUS;
  outProfile.steerStrength = sep.OPEN_STEER_STRENGTH;
  return outProfile;
}

/**
 * Reusable spatial hash grid for O(N) neighbor queries without per-tick bucket allocations.
 * Skips IDLE ants so resting/eating ants inside the nest neither push nor get shoved out.
 */
export class AntSpatialHash {
  private readonly cellSize: number;
  private readonly buckets: Map<number, Ant[]> = new Map();
  private readonly usedKeys: number[] = [];

  constructor(cellSize: number = MOVEMENT_CONFIG.SEPARATION.CELL_SIZE) {
    this.cellSize = cellSize;
  }

  /**
   * Clear used buckets and re-insert all active (non-IDLE) ants.
   */
  public rebuild(ants: readonly Ant[]): void {
    for (const key of this.usedKeys) {
      const bucket = this.buckets.get(key);
      if (bucket) {
        bucket.length = 0;
      }
    }
    this.usedKeys.length = 0;

    // Lazily prune stale empty buckets if the map grew far beyond current ant count
    if (this.buckets.size > ants.length * 2 + 128) {
      this.buckets.clear();
    }

    const invCell = 1 / this.cellSize;
    for (const ant of ants) {
      if (ant.state === AntState.IDLE) continue;

      const cx = Math.floor(ant.x * invCell);
      const cy = Math.floor(ant.y * invCell);
      const key = cx * CELL_STRIDE + cy;

      let bucket = this.buckets.get(key);
      if (!bucket) {
        bucket = [];
        this.buckets.set(key, bucket);
      }
      if (bucket.length === 0) {
        this.usedKeys.push(key);
      }
      bucket.push(ant);
    }
  }

  /**
   * Direct bucket lookup for zero-allocation 3x3 neighbor scans.
   */
  public getBucket(cx: number, cy: number): readonly Ant[] | undefined {
    return this.buckets.get(cx * CELL_STRIDE + cy);
  }

  /**
   * Inverse cell size for converting world coordinates to cell indices.
   */
  public getInvCellSize(): number {
    return 1 / this.cellSize;
  }

  /**
   * Invoke callback for every active neighbor ant in the 3x3 cells around ant within radius.
   */
  public forEachNeighbor(ant: Ant, radius: number, callback: (other: Ant) => void): void {
    const invCell = 1 / this.cellSize;
    const cx = Math.floor(ant.x * invCell);
    const cy = Math.floor(ant.y * invCell);
    const radiusSq = radius * radius;

    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const key = (cx + ox) * CELL_STRIDE + (cy + oy);
        const bucket = this.buckets.get(key);
        if (!bucket || bucket.length === 0) continue;

        for (const other of bucket) {
          if (other.id === ant.id) continue;
          const dx = ant.x - other.x;
          const dy = ant.y - other.y;
          if (dx * dx + dy * dy < radiusSq) {
            callback(other);
          }
        }
      }
    }
  }
}

/**
 * Blend smooth inverse-distance separation steering into ant.targetVx / ant.targetVy
 * while preserving target speed magnitude so trails fan naturally without stalling.
 */
export function applyAntSeparationSteering(
  ant: Ant,
  spatialHash: AntSpatialHash,
  profile: SeparationProfile,
  speed: number,
  isStationedAtFood: boolean
): void {
  if (ant.state === AntState.IDLE || isStationedAtFood || speed <= 0.001) {
    return;
  }

  const softR = profile.softRadius;
  const softRSq = softR * softR;
  const invCell = spatialHash.getInvCellSize();
  const cx = Math.floor(ant.x * invCell);
  const cy = Math.floor(ant.y * invCell);
  let repX = 0;
  let repY = 0;
  let count = 0;

  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const bucket = spatialHash.getBucket(cx + ox, cy + oy);
      if (!bucket || bucket.length === 0) continue;

      for (const other of bucket) {
        if (other.id === ant.id) continue;
        const dx = ant.x - other.x;
        const dy = ant.y - other.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= softRSq) continue;

        if (distSq < 1e-6) {
          const angle = (ant.id * GOLDEN_ANGLE) % (Math.PI * 2);
          repX += Math.cos(angle);
          repY += Math.sin(angle);
          count++;
          continue;
        }

        const dist = Math.sqrt(distSq);
        const weight = (softR - dist) / softR;
        repX += (dx / dist) * weight;
        repY += (dy / dist) * weight;
        count++;
      }
    }
  }

  if (count === 0) return;

  const repMag = Math.hypot(repX, repY);
  if (repMag <= 1e-6) return;

  const nx = repX / repMag;
  const ny = repY / repMag;
  const steerWeight = profile.steerStrength * Math.min(1, repMag);

  const curTargetMag = Math.hypot(ant.targetVx, ant.targetVy);
  let tx = curTargetMag > 0.001 ? ant.targetVx / curTargetMag : nx;
  let ty = curTargetMag > 0.001 ? ant.targetVy / curTargetMag : ny;

  tx += nx * steerWeight;
  ty += ny * steerWeight;

  const blendedMag = Math.hypot(tx, ty);
  if (blendedMag > 1e-6) {
    ant.targetVx = (tx / blendedMag) * speed;
    ant.targetVy = (ty / blendedMag) * speed;
  } else {
    ant.targetVx = nx * speed;
    ant.targetVy = ny * speed;
  }
}

/**
 * Gently push overlapping active ants apart up to MAX_PUSH_PER_TICK.
 * Caller must run obstacle/food/world collision resolution AFTER this step.
 */
export function resolveAntOverlap(
  ant: Ant,
  spatialHash: AntSpatialHash,
  profile: SeparationProfile
): void {
  if (ant.state === AntState.IDLE) {
    return;
  }

  const hardR = profile.hardRadius;
  const hardRSq = hardR * hardR;
  const invCell = spatialHash.getInvCellSize();
  const cx = Math.floor(ant.x * invCell);
  const cy = Math.floor(ant.y * invCell);
  let pushX = 0;
  let pushY = 0;

  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const bucket = spatialHash.getBucket(cx + ox, cy + oy);
      if (!bucket || bucket.length === 0) continue;

      for (const other of bucket) {
        if (other.id === ant.id) continue;
        const dx = ant.x - other.x;
        const dy = ant.y - other.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= hardRSq) continue;

        if (distSq < 1e-6) {
          const angle = (ant.id * GOLDEN_ANGLE) % (Math.PI * 2);
          const push = 0.45 * hardR;
          pushX += Math.cos(angle) * push;
          pushY += Math.sin(angle) * push;
          continue;
        }

        const dist = Math.sqrt(distSq);
        const push = 0.45 * (hardR - dist);
        pushX += (dx / dist) * push;
        pushY += (dy / dist) * push;
      }
    }
  }

  const pushMag = Math.hypot(pushX, pushY);
  if (pushMag <= 1e-6) return;

  const maxPush = MOVEMENT_CONFIG.SEPARATION.MAX_PUSH_PER_TICK;
  if (pushMag > maxPush) {
    const scale = maxPush / pushMag;
    pushX *= scale;
    pushY *= scale;
  }

  ant.x += pushX;
  ant.y += pushY;
}
