import { UNDERGROUND_CONFIG } from '../../config/sim';
import { Ant } from '../Ant';
import { AntState } from '../AntState';
import { fallbackRandom, RandomFn } from '../prng';
import { ChamberRole, TileType } from '../TileType';
import { GridCoord, UndergroundWorld } from '../UndergroundWorld';

/**
 * Pure underground digging behaviors.
 * Zero Phaser imports, zero Math.random(), zero per-tick sorting allocations.
 */

const CARDINAL_OFFSETS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

export function canDig(ant: Ant): boolean {
  return ant.currentLayer === 'underground' && ant.state === AntState.IDLE;
}

/**
 * Check if a dirt tile borders at least one passable tunnel/chamber/entrance tile.
 */
function isAdjacentToPassable(world: UndergroundWorld, x: number, y: number): boolean {
  for (let i = 0; i < CARDINAL_OFFSETS.length; i++) {
    const off = CARDINAL_OFFSETS[i] as readonly [number, number];
    if (world.isPassable(x + off[0], y + off[1])) {
      return true;
    }
  }
  return false;
}

/**
 * Locate the best adjacent diggable dirt tile near `ant` and write it into `out`.
 * Biases gently toward the left side when expanding STORAGE and deeper/right for NURSERY/QUEEN.
 */
export function findDiggableTile(
  ant: Ant,
  undergroundWorld: UndergroundWorld,
  preferredRole: ChamberRole,
  rng: RandomFn = fallbackRandom,
  out: GridCoord
): boolean {
  const gx = Math.floor(ant.x / undergroundWorld.tileSize);
  const gy = Math.floor(ant.y / undergroundWorld.tileSize);
  const maxRadius = UNDERGROUND_CONFIG.DIGGING_SEARCH_RADIUS_TILES;

  let bestScore = Number.MAX_SAFE_INTEGER;
  let foundX = -1;
  let foundY = -1;

  for (let radius = 1; radius <= maxRadius; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
        const cx = gx + dx;
        const cy = gy + dy;

        if (!undergroundWorld.isDiggable(cx, cy)) continue;
        if (!isAdjacentToPassable(undergroundWorld, cx, cy)) continue;

        let score = dx * dx + dy * dy + rng() * 1.5;

        // Soft directional preference by colony need
        if (preferredRole === ChamberRole.STORAGE && cx > undergroundWorld.width / 2) {
          score += 2.0;
        } else if (preferredRole === ChamberRole.NURSERY && dy > 0) {
          score -= 0.75;
        } else if (preferredRole === ChamberRole.QUEEN && dy < 0) {
          score += 1.5;
        }

        if (score < bestScore) {
          bestScore = score;
          foundX = cx;
          foundY = cy;
        }
      }
    }
    if (foundX !== -1 && radius >= 2) {
      break;
    }
  }

  if (foundX === -1) return false;
  out.x = foundX;
  out.y = foundY;
  return true;
}

/**
 * Put an ant into DIGGING state targeting `(targetX, targetY)` while keeping it
 * positioned on its current passable tile.
 */
export function startDigging(ant: Ant, targetX: number, targetY: number): void {
  ant.state = AntState.DIGGING;
  ant.timeInCurrentState = 0;
  ant.digTargetX = targetX;
  ant.digTargetY = targetY;
  ant.undergroundGoal = 'dig';
  ant.vx = 0;
  ant.vy = 0;
  ant.targetVx = 0;
  ant.targetVy = 0;
}

/**
 * Advance digging progress for an ant. Scales dig duration inversely by digging trait affinity.
 * Returns true if excavation completed this tick.
 */
export function updateDigging(
  ant: Ant,
  deltaTime: number,
  undergroundWorld: UndergroundWorld,
  preferredRole: ChamberRole,
  rng: RandomFn = fallbackRandom
): boolean {
  if (ant.state !== AntState.DIGGING) return false;

  // Validate target tile is still diggable; abort cleanly if another ant excavated it
  if (
    ant.digTargetX < 0 ||
    ant.digTargetY < 0 ||
    !undergroundWorld.isDiggable(ant.digTargetX, ant.digTargetY)
  ) {
    ant.state = AntState.IDLE;
    ant.timeInCurrentState = 0;
    ant.digTargetX = -1;
    ant.digTargetY = -1;
    ant.undergroundGoal = 'none';
    return false;
  }

  ant.timeInCurrentState += deltaTime;
  const diggingTrait = Math.max(0.5, ant.traits.taskAffinity.digging);
  const requiredDuration = UNDERGROUND_CONFIG.DIGGING_DURATION / diggingTrait;

  if (ant.timeInCurrentState < requiredDuration) {
    return false;
  }

  const tx = ant.digTargetX;
  const ty = ant.digTargetY;
  const excavateAsChamber = rng() < UNDERGROUND_CONFIG.ORGANIC_CHAMBER_CHANCE;
  undergroundWorld.setTile(tx, ty, excavateAsChamber ? TileType.CHAMBER : TileType.TUNNEL);

  if (excavateAsChamber && preferredRole !== ChamberRole.NONE) {
    undergroundWorld.setChamberRole(tx, ty, preferredRole);
  }

  // Organic widening of one adjacent diggable tile
  if (rng() < UNDERGROUND_CONFIG.WIDEN_CHANCE) {
    const pick = Math.floor(rng() * CARDINAL_OFFSETS.length);
    const off = CARDINAL_OFFSETS[pick] as readonly [number, number];
    const wx = tx + off[0];
    const wy = ty + off[1];
    if (undergroundWorld.isDiggable(wx, wy)) {
      undergroundWorld.setTile(wx, wy, TileType.TUNNEL);
      undergroundWorld.classifyEmergentChamber(wx, wy, preferredRole);
    }
  }

  undergroundWorld.classifyEmergentChamber(tx, ty, preferredRole);

  // Step the ant onto the newly excavated tile center
  const worldPos = undergroundWorld.gridToWorld(tx, ty);
  ant.x = worldPos.x;
  ant.y = worldPos.y;
  ant.digTargetX = -1;
  ant.digTargetY = -1;
  ant.undergroundGoal = 'none';
  ant.state = AntState.IDLE;
  ant.timeInCurrentState = 0;
  return true;
}
