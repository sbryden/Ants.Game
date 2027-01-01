import { UNDERGROUND_CONFIG } from '../../config/sim';
import { Ant } from '../Ant';
import { AntState } from '../AntState';
import { Colony } from '../Colony';
import { Entrance } from '../Entrance';
import { fallbackRandom, RandomFn } from '../prng';

/**
 * Bidirectional layer transition logic for ants moving through the colony entrance.
 * Pure simulation logic — zero Phaser imports and zero Math.random() calls.
 */

export function isNearEntrance(ant: Ant, entrance: Entrance): boolean {
  if (ant.currentLayer === 'surface') {
    const dx = ant.x - entrance.surfaceX;
    const dy = ant.y - entrance.surfaceY;
    const threshold = UNDERGROUND_CONFIG.ENTRANCE_PROXIMITY_SURFACE;
    return dx * dx + dy * dy <= threshold * threshold;
  }

  const dx = ant.x - entrance.undergroundX;
  const dy = ant.y - entrance.undergroundY;
  const threshold = UNDERGROUND_CONFIG.ENTRANCE_PROXIMITY_UNDERGROUND;
  return dx * dx + dy * dy <= threshold * threshold;
}

/**
 * Determine if a surface ant near the entrance should descend underground.
 * RETURNING ants with food always enter; idle/wandering rates are soft-capped
 * by TARGET_UNDERGROUND_RATIO so surface foraging remains strong.
 */
export function shouldEnterUnderground(
  ant: Ant,
  deltaTime: number,
  undergroundRatio: number,
  rng: RandomFn = fallbackRandom
): boolean {
  if (ant.state === AntState.RETURNING) {
    return true;
  }

  // Bias strongly against adding more ants when underground population is already at target
  const capacityScale =
    undergroundRatio >= UNDERGROUND_CONFIG.TARGET_UNDERGROUND_RATIO
      ? UNDERGROUND_CONFIG.ENTER_OVER_CAPACITY_SCALE
      : 1.0 -
        (undergroundRatio / UNDERGROUND_CONFIG.TARGET_UNDERGROUND_RATIO) *
          UNDERGROUND_CONFIG.ENTER_CAPACITY_REDUCTION;

  switch (ant.state) {
    case AntState.IDLE:
      return rng() < UNDERGROUND_CONFIG.ENTER_IDLE_CHANCE_PER_SEC * capacityScale * deltaTime;
    case AntState.WANDERING:
      return rng() < UNDERGROUND_CONFIG.ENTER_WANDERING_CHANCE_PER_SEC * capacityScale * deltaTime;
    case AntState.FORAGING:
    case AntState.DIGGING:
      return false;
    default:
      return false;
  }
}

/**
 * Determine if an underground ant near the entrance should climb to the surface.
 */
export function shouldExitToSurface(
  ant: Ant,
  deltaTime: number,
  undergroundRatio: number,
  rng: RandomFn = fallbackRandom
): boolean {
  if (ant.state === AntState.FORAGING) {
    return true;
  }
  if (ant.state === AntState.RETURNING || ant.state === AntState.DIGGING) {
    return false;
  }

  // Encourage exiting when underground is fuller than target ratio
  const overflowBoost =
    undergroundRatio > UNDERGROUND_CONFIG.TARGET_UNDERGROUND_RATIO
      ? UNDERGROUND_CONFIG.EXIT_OVERFLOW_BOOST
      : 1.0;

  switch (ant.state) {
    case AntState.IDLE:
      return rng() < UNDERGROUND_CONFIG.EXIT_IDLE_CHANCE_PER_SEC * overflowBoost * deltaTime;
    case AntState.WANDERING:
      return rng() < UNDERGROUND_CONFIG.EXIT_WANDERING_CHANCE_PER_SEC * overflowBoost * deltaTime;
    default:
      return false;
  }
}

/**
 * Move an ant from surface into the underground entrance.
 * Deposits any carried food immediately and resets layer-specific state.
 */
export function transitionToUnderground(ant: Ant, entrance: Entrance, colony: Colony): void {
  ant.currentLayer = 'underground';
  ant.x = entrance.undergroundX;
  ant.y = entrance.undergroundY;

  if (ant.state === AntState.RETURNING) {
    if (ant.carriedFood > 0) {
      colony.addFood(ant.carriedFood);
      ant.carriedFood = 0;
    }
    ant.state = AntState.IDLE;
    ant.timeInCurrentState = 0;
  }

  ant.vx = 0;
  ant.vy = 0;
  ant.targetVx = 0;
  ant.targetVy = 0;
  ant.digTargetX = -1;
  ant.digTargetY = -1;
  ant.undergroundGoal = 'none';
  ant.timeSinceLayerTransition = 0;
  ant.feedingFoodId = null;
  ant.returningFromDepletedFood = false;
  ant.emptyTrailTime = 0;
}

/**
 * Move an ant from underground out onto the surface entrance.
 */
export function transitionToSurface(ant: Ant, entrance: Entrance): void {
  ant.currentLayer = 'surface';
  ant.x = entrance.surfaceX;
  ant.y = entrance.surfaceY;
  ant.vx = 0;
  ant.vy = 0;
  ant.targetVx = 0;
  ant.targetVy = 0;
  ant.digTargetX = -1;
  ant.digTargetY = -1;
  ant.undergroundGoal = 'none';
  ant.timeSinceLayerTransition = 0;
  ant.emergenceDelay = 0;
}

/**
 * Check cooldown and entrance proximity and perform a layer transition when triggered.
 */
export function processLayerTransition(
  ant: Ant,
  entrance: Entrance,
  colony: Colony,
  deltaTime: number,
  undergroundRatio: number,
  rng: RandomFn = fallbackRandom
): boolean {
  if (ant.currentLayer === 'surface' && ant.emergenceDelay > 0) {
    return false;
  }
  if (ant.timeSinceLayerTransition < UNDERGROUND_CONFIG.TRANSITION_COOLDOWN) {
    return false;
  }
  if (ant.state === AntState.DIGGING) {
    return false;
  }
  if (!isNearEntrance(ant, entrance)) {
    return false;
  }

  if (ant.currentLayer === 'surface') {
    if (shouldEnterUnderground(ant, deltaTime, undergroundRatio, rng)) {
      transitionToUnderground(ant, entrance, colony);
      return true;
    }
  } else if (shouldExitToSurface(ant, deltaTime, undergroundRatio, rng)) {
    transitionToSurface(ant, entrance);
    return true;
  }

  return false;
}
