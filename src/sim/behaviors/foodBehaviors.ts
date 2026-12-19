/**
 * Food gathering behaviors for ants
 * Handles detection, harvesting, and food-related navigation
 * Engine-agnostic - no Phaser dependencies
 */

import { Ant } from '../Ant';
import { AntState } from '../AntState';
import { FoodSource } from '../FoodSource';
import { World } from '../World';
import { ANT_CARRY_CONFIG, FOOD_CONFIG } from '../../config/sim';
import { MovementConfig } from './antBehaviors';

/**
 * Detect food sources within perception range
 * Currently supports single food source (MVP)
 * Returns array for future extensibility to multiple sources
 */
export function detectFoodSources(
  ant: Ant,
  world: World,
  perceptionRange: number
): FoodSource[] {
  return world.getFoodSourcesNear(ant.x, ant.y, perceptionRange);
}

/**
 * Check if ant is at a food source (within harvesting distance)
 */
export function isAtFoodSource(ant: Ant, foodSource: FoodSource): boolean {
  const dx = foodSource.x - ant.x;
  const dy = foodSource.y - ant.y;
  const distance = Math.sqrt(dx * dx + dy * dy);
  
  // Ant is "at" food if distance <= sum of radii + harvest threshold
  return distance <= foodSource.radius + FOOD_CONFIG.HARVEST_DISTANCE;
}

/**
 * Harvest food from a source
 * Updates ant inventory and decreases food source amount
 * Returns the actual amount harvested (limited by ant capacity)
 */
export function harvestFood(
  ant: Ant,
  foodSource: FoodSource,
  harvestRate: number
): number {
  // Calculate max capacity with trait multiplier
  const maxCapacity = ANT_CARRY_CONFIG.MAX_CAPACITY * ant.traits.carryCapacity;
  
  // Calculate how much the ant can still carry
  const canHarvest = maxCapacity - ant.carriedFood;
  
  if (canHarvest <= 0) {
    return 0; // Ant is full
  }

  // Harvest limited by rate and available space
  const toHarvest = Math.min(canHarvest, harvestRate);
  const harvested = foodSource.harvest(toHarvest);
  
  ant.carriedFood += harvested;
  return harvested;
}

/**
 * Determine if ant should prioritize returning home
 * Returns true if ant is carrying food or was told to return
 */
export function shouldReturnHome(ant: Ant): boolean {
  return ant.carriedFood > 0;
}

/**
 * Check if ant inventory is full
 */
export function isCarryingFull(ant: Ant): boolean {
  const maxCapacity = ANT_CARRY_CONFIG.MAX_CAPACITY * ant.traits.carryCapacity;
  return ant.carriedFood >= maxCapacity;
}

/**
 * Get the closest food source to ant's position
 * Returns null if no food source in range
 */
export function getClosestFoodSource(
  ant: Ant,
  world: World,
  perceptionRange: number
): FoodSource | null {
  const nearby = detectFoodSources(ant, world, perceptionRange);
  if (nearby.length === 0) return null;

  // Currently only one food source, so return it
  return nearby[0] ?? null;
}

/**
 * Wrap an angle difference into [-PI, PI].
 */
function wrapAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Small deterministic base angle derived from a food source's ID so slots spread evenly.
 */
function foodBaseAngle(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  }
  return ((h >>> 0) / 4294967296) * Math.PI * 2;
}

/**
 * Find an open feeding slot angle around the food source perimeter closest to the ant's approach.
 * Returns null if the food is depleted or already at full slot capacity.
 */
export function findOpenFeedingSlotAngle(
  ant: Ant,
  food: FoodSource,
  activeFeeders: readonly Ant[]
): number | null {
  const maxSlots = food.getMaxFeedingSlots();
  if (maxSlots <= 0 || activeFeeders.length >= maxSlots) {
    return null;
  }

  const approachAngle = Math.atan2(ant.y - food.y, ant.x - food.x);
  const baseAngle = foodBaseAngle(food.id);
  const slotStep = (Math.PI * 2) / maxSlots;
  const minClearance = slotStep * 0.65;

  let bestOpenAngle: number | null = null;
  let bestOpenDist = Infinity;

  let fallbackAngle = approachAngle;
  let fallbackClearance = -1;

  for (let i = 0; i < maxSlots; i++) {
    const candidate = baseAngle + i * slotStep;

    let minSep = Infinity;
    for (const feeder of activeFeeders) {
      if (feeder.id === ant.id) continue;
      const sep = Math.abs(wrapAngleDelta(candidate - feeder.feedingSlotAngle));
      if (sep < minSep) {
        minSep = sep;
      }
    }

    if (minSep >= minClearance) {
      const distToApproach = Math.abs(wrapAngleDelta(candidate - approachAngle));
      if (distToApproach < bestOpenDist) {
        bestOpenDist = distToApproach;
        bestOpenAngle = candidate;
      }
    }

    if (minSep > fallbackClearance) {
      fallbackClearance = minSep;
      fallbackAngle = candidate;
    }
  }

  return bestOpenAngle ?? fallbackAngle;
}

/**
 * Steer an ant to its assigned rim slot around a food source without cutting through the food.
 * Returns true when the ant is stationed at the rim ready to harvest.
 */
export function steerToFoodRimSlot(
  ant: Ant,
  food: FoodSource,
  slotAngle: number,
  config: MovementConfig
): boolean {
  const ringRadius = food.getFeedingRingRadius();
  const slotX = food.x + Math.cos(slotAngle) * ringRadius;
  const slotY = food.y + Math.sin(slotAngle) * ringRadius;

  const dxSlot = slotX - ant.x;
  const dySlot = slotY - ant.y;
  const distToSlot = Math.hypot(dxSlot, dySlot);

  const dxCenter = ant.x - food.x;
  const dyCenter = ant.y - food.y;
  const distToCenter = Math.hypot(dxCenter, dyCenter);

  if (distToSlot <= 4.5 && distToCenter <= ringRadius + 6) {
    // Stationed at rim: brake cleanly while preserving inward facing direction
    ant.targetVx = 0;
    ant.targetVy = 0;
    ant.vx *= 0.65;
    ant.vy *= 0.65;
    return true;
  }

  const currentAngle = Math.atan2(dyCenter, dxCenter);
  const deltaAngle = wrapAngleDelta(slotAngle - currentAngle);

  // If the slot is on the far side and the ant is near the pile, skirt around the perimeter
  if (Math.abs(deltaAngle) > 1.05 && distToCenter < ringRadius + 28) {
    const stepDir = deltaAngle >= 0 ? 1 : -1;
    const targetAngle = currentAngle + stepDir * Math.min(Math.abs(deltaAngle), 0.75);
    const orbitRadius = ringRadius + 6;
    const wx = food.x + Math.cos(targetAngle) * orbitRadius;
    const wy = food.y + Math.sin(targetAngle) * orbitRadius;
    const wdx = wx - ant.x;
    const wdy = wy - ant.y;
    const wDist = Math.hypot(wdx, wdy);
    if (wDist > 0) {
      ant.targetVx = (wdx / wDist) * config.speed;
      ant.targetVy = (wdy / wDist) * config.speed;
    }
    return false;
  }

  if (distToSlot > 0) {
    ant.targetVx = (dxSlot / distToSlot) * config.speed;
    ant.targetVy = (dySlot / distToSlot) * config.speed;
  }
  return false;
}

/**
 * Orbit outside a crowded or full food pile while waiting for an open feeding slot.
 */
export function steerOrbitCrowdedFood(
  ant: Ant,
  food: FoodSource,
  config: MovementConfig
): void {
  const dx = ant.x - food.x;
  const dy = ant.y - food.y;
  const dist = Math.hypot(dx, dy);
  const orbitRadius = food.getFeedingRingRadius() + FOOD_CONFIG.CROWD_ORBIT_OFFSET;

  if (dist <= 0.001) {
    ant.targetVx = config.speed;
    ant.targetVy = 0;
    return;
  }

  const nx = dx / dist;
  const ny = dy / dist;

  // Tangent direction along orbit
  const tx = -ny * ant.foodOrbitDirection;
  const ty = nx * ant.foodOrbitDirection;

  // Gentle radial spring toward desired orbitRadius
  const radialError = Math.max(-1, Math.min(1, (orbitRadius - dist) / 14));
  let vx = tx + nx * radialError * 0.85;
  let vy = ty + ny * radialError * 0.85;
  const vLen = Math.hypot(vx, vy);

  if (vLen > 0) {
    vx = (vx / vLen) * config.speed;
    vy = (vy / vLen) * config.speed;
  }

  ant.targetVx = vx;
  ant.targetVy = vy;
}

/**
 * Smoothly steer non-feeding ants around food perimeters so they don't cut through food piles.
 */
export function avoidFoodPerimeters(
  ant: Ant,
  world: World,
  config: MovementConfig
): void {
  const speed = Math.hypot(ant.vx, ant.vy);
  if (speed <= 0.001) {
    return;
  }
  const dirX = ant.vx / speed;
  const dirY = ant.vy / speed;

  let closestFood: FoodSource | null = null;
  let closestDist = Infinity;

  for (const food of world.foodSources) {
    if (food.isDepleted()) continue;
    if (ant.state === AntState.FORAGING && ant.feedingFoodId === food.id) continue;

    const avoidDist = food.getEffectiveRadius() + FOOD_CONFIG.FOOD_AVOID_RANGE;
    const dx = food.x - ant.x;
    const dy = food.y - ant.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.001 && dist < avoidDist && dist < closestDist) {
      const dot = (dx * dirX + dy * dirY) / dist;
      if (dot > 0.35) {
        closestDist = dist;
        closestFood = food;
      }
    }
  }

  if (!closestFood) return;

  const dx = closestFood.x - ant.x;
  const dy = closestFood.y - ant.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 0.001) return;

  const perpX = -dy;
  const perpY = dx;
  const currentDot = (ant.vx * perpX + ant.vy * perpY) / distance;
  const sign = currentDot >= 0 ? 1 : -1;

  ant.targetVx = sign * (perpX / distance) * config.speed;
  ant.targetVy = sign * (perpY / distance) * config.speed;
}

/**
 * Hard non-overlap constraint keeping ants outside the effective radius of every food pile.
 */
export function resolveFoodCollisions(ant: Ant, world: World): void {
  for (const food of world.foodSources) {
    if (food.isDepleted()) continue;

    const minDist = food.getEffectiveRadius() + FOOD_CONFIG.ANT_BODY_CLEARANCE;
    const dx = ant.x - food.x;
    const dy = ant.y - food.y;
    const distSq = dx * dx + dy * dy;

    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      let nx: number;
      let ny: number;

      if (dist <= 0.0001) {
        const angle = world.rng() * Math.PI * 2;
        nx = Math.cos(angle);
        ny = Math.sin(angle);
      } else {
        nx = dx / dist;
        ny = dy / dist;
      }

      ant.x = food.x + nx * minDist;
      ant.y = food.y + ny * minDist;

      // Remove inward velocity component pointing into food
      const dot = ant.vx * nx + ant.vy * ny;
      if (dot < 0) {
        ant.vx -= dot * nx;
        ant.vy -= dot * ny;
        ant.targetVx = ant.vx;
        ant.targetVy = ant.vy;
      }
    }
  }
}
