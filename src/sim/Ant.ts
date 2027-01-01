import { FOOD_CONFIG, MOVEMENT_CONFIG, PHEROMONE_BEHAVIOR_CONFIG } from '../config/sim';
import { AntState } from './AntState';
import { fallbackRandom, RandomFn } from './prng';
import { AntTraits, initializeTraits } from './traits/AntTraits';

/**
 * Pure data structure representing a single ant
 * No methods, no behavior logic - just state
 * Behavior is applied via pure functions in behaviors/
 * No Phaser dependencies - this is engine-agnostic simulation data
 */
export class Ant {
  // Core identity and position
  public id: number;
  public x: number;
  public y: number;
  public vx: number; // Current velocity
  public vy: number;
  public targetVx: number; // Desired velocity (for inertia/smooth turning)
  public targetVy: number;
  public state: AntState;
  public colonyId: number;

  // Behavior timing state
  // Stored here instead of in the system to support deterministic simulation
  public timeSinceDirectionChange: number;
  public timeInCurrentState: number; // Time spent in current state (for transitions)

  // Perception properties
  public perceptionRange: number; // How far ant can "see" environment

  // Resource carrying state
  public carriedFood: number = 0; // Food units currently being carried

  // Survival and metabolism
  public energy: number = 100; // 0-100 energy scale
  public lastEnergyConsumption: number = 0; // Energy spent in last frame

  // Trait system - ant specialization profile
  public traits: AntTraits;

  // Underground layer & digging state
  public currentLayer: 'surface' | 'underground' = 'surface';
  public timeSinceLayerTransition: number = 0;
  public digTargetX: number = -1;
  public digTargetY: number = -1;
  public undergroundGoal: 'none' | 'exit' | 'queen' | 'dig' = 'none';

  // Individual speed & dynamic pace state (deterministic via rng)
  public baseSpeedFactor: number;
  public paceFactor: number = 1.0;
  public targetPaceFactor: number = 1.0;
  public paceTimer: number;

  // Food perimeter slot & crowding state
  public feedingFoodId: string | null = null;
  public feedingSlotAngle: number = 0;
  public foodOrbitDirection: 1 | -1;
  public crowdWaitTime: number = 0;
  public crowdPatience: number;

  // Stale-trail disillusionment & depleted-food return state
  public returningFromDepletedFood: boolean = false;
  public emptyTrailTime: number = 0;
  public emptyTrailPatience: number;
  public pheromoneIgnoreTimer: number = 0;
  public trailAnchorX: number;
  public trailAnchorY: number;

  // Underground emergence wait timer (0 = already emerged / standalone spawn)
  public emergenceDelay: number = 0;

  // Extension points for future systems (not yet implemented)
  // These will remain unused until Phase 2+
  // TODO: Add pheromone detection data structure
  // TODO: Add task/goal reference

  constructor(
    id: number,
    x: number,
    y: number,
    colonyId: number,
    perceptionRange: number = 100,
    rng: RandomFn = fallbackRandom
  ) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.targetVx = 0;
    this.targetVy = 0;
    this.state = AntState.IDLE;
    this.colonyId = colonyId;
    this.timeSinceDirectionChange = 0;
    this.timeInCurrentState = 0;
    this.perceptionRange = perceptionRange;
    this.energy = 100;
    this.lastEnergyConsumption = 0;
    this.traits = initializeTraits(0.1, rng);

    // Triangular distribution around midpoint for natural per-ant stride diversity
    const speedT = (rng() + rng()) * 0.5;
    this.baseSpeedFactor =
      MOVEMENT_CONFIG.BASE_SPEED_MIN +
      speedT * (MOVEMENT_CONFIG.BASE_SPEED_MAX - MOVEMENT_CONFIG.BASE_SPEED_MIN);
    this.paceTimer = rng() * MOVEMENT_CONFIG.PACE_DURATION_MAX;
    this.foodOrbitDirection = rng() < 0.5 ? 1 : -1;
    this.crowdPatience =
      FOOD_CONFIG.CROWD_PATIENCE_MIN +
      rng() * (FOOD_CONFIG.CROWD_PATIENCE_MAX - FOOD_CONFIG.CROWD_PATIENCE_MIN);
    this.emptyTrailPatience =
      PHEROMONE_BEHAVIOR_CONFIG.EMPTY_TRAIL_PATIENCE_MIN +
      rng() *
        (PHEROMONE_BEHAVIOR_CONFIG.EMPTY_TRAIL_PATIENCE_MAX -
          PHEROMONE_BEHAVIOR_CONFIG.EMPTY_TRAIL_PATIENCE_MIN);
    this.trailAnchorX = x;
    this.trailAnchorY = y;
  }
}
