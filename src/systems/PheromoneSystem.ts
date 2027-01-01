import { PERCEPTION_CONFIG, PHEROMONE_BEHAVIOR_CONFIG, PHEROMONE_CONFIG } from '../config/sim';
import { Ant } from '../sim/Ant';
import { AntState } from '../sim/AntState';
import {
  calculateGradientDirection,
  createGradientSamplesBuffer,
  followPheromone,
  GradientSamples,
  PheromoneBehaviorConfig,
  samplePheromoneGradient,
} from '../sim/behaviors/pheromoneBehaviors';
import { PheromoneType } from '../sim/PheromoneType';
import { World } from '../sim/World';

/**
 * PheromoneSystem manages pheromone grid decay/diffusion, state-based deposition,
 * and trait-aware pheromone gradient following with zero per-ant hot-loop allocations.
 */
export class PheromoneSystem {
  private world: World;
  private frameCounter: number = 0;
  private baseBehaviorConfig: PheromoneBehaviorConfig;
  private scratchBehaviorConfig: PheromoneBehaviorConfig;
  private scratchFoodGradient: GradientSamples;

  constructor(world: World) {
    this.world = world;
    this.baseBehaviorConfig = {
      sampleDistance: PHEROMONE_BEHAVIOR_CONFIG.SAMPLE_DISTANCE,
      followStrength: PHEROMONE_BEHAVIOR_CONFIG.FOLLOW_STRENGTH,
      explorationRandomness: PHEROMONE_BEHAVIOR_CONFIG.EXPLORATION_RANDOMNESS,
    };
    this.scratchBehaviorConfig = { ...this.baseBehaviorConfig };
    this.scratchFoodGradient = createGradientSamplesBuffer();
  }

  /**
   * Apply trait-aware food pheromone guidance to an ant (used by both WANDERING and FORAGING).
   * Returns true if a usable food gradient was found and applied.
   */
  public applyFoodPheromoneGuidance(ant: Ant, moveSpeed: number): boolean {
    if (ant.pheromoneIgnoreTimer > 0) {
      return false;
    }

    const foodGradient = samplePheromoneGradient(
      ant,
      this.world.pheromoneGrid,
      PheromoneType.FOOD,
      this.baseBehaviorConfig.sampleDistance,
      this.scratchFoodGradient
    );

    const speedSq = ant.vx * ant.vx + ant.vy * ant.vy;
    const headingAngle = speedSq > 4 ? Math.atan2(ant.vy, ant.vx) : undefined;

    const gradientDirection = calculateGradientDirection(
      foodGradient,
      PHEROMONE_BEHAVIOR_CONFIG.GRADIENT_THRESHOLD,
      headingAngle
    );

    if (gradientDirection === null) {
      return false;
    }

    // Reuse scratch config to avoid per-ant heap allocations
    this.scratchBehaviorConfig.sampleDistance = this.baseBehaviorConfig.sampleDistance;
    this.scratchBehaviorConfig.followStrength =
      this.baseBehaviorConfig.followStrength * ant.traits.pheromoneSensitivity;
    this.scratchBehaviorConfig.explorationRandomness =
      this.baseBehaviorConfig.explorationRandomness;

    followPheromone(ant, gradientDirection, moveSpeed, this.scratchBehaviorConfig, this.world.rng);
    return true;
  }

  /**
   * Deposit pheromones based on ant's current state and inventory.
   */
  public depositForAnt(ant: Ant): void {
    switch (ant.state) {
      case AntState.IDLE:
        break;

      case AntState.WANDERING:
        this.world.pheromoneGrid.deposit(
          ant.x,
          ant.y,
          PheromoneType.NEST,
          PHEROMONE_CONFIG.DEPOSITION_WANDERING
        );
        break;

      case AntState.FORAGING: {
        // Only deposit food pheromone when non-depleted food is actually nearby (zero-alloc scan)
        const rangeSq = PERCEPTION_CONFIG.PERCEPTION_RANGE * PERCEPTION_CONFIG.PERCEPTION_RANGE;
        let hasLiveFoodNearby = false;
        for (const food of this.world.foodSources) {
          if (food.isDepleted()) continue;
          const dx = food.x - ant.x;
          const dy = food.y - ant.y;
          if (dx * dx + dy * dy <= rangeSq) {
            hasLiveFoodNearby = true;
            break;
          }
        }
        if (hasLiveFoodNearby) {
          this.world.pheromoneGrid.deposit(
            ant.x,
            ant.y,
            PheromoneType.FOOD,
            PHEROMONE_CONFIG.DEPOSITION_FORAGING
          );
        }

        this.world.pheromoneGrid.deposit(
          ant.x,
          ant.y,
          PheromoneType.NEST,
          PHEROMONE_CONFIG.DEPOSITION_WANDERING
        );
        break;
      }

      case AntState.RETURNING:
        // Never recruit new ants back to a just-depleted food source
        if (ant.carriedFood > 0 && !ant.returningFromDepletedFood) {
          this.world.pheromoneGrid.deposit(
            ant.x,
            ant.y,
            PheromoneType.FOOD,
            PHEROMONE_CONFIG.DEPOSITION_RETURNING
          );
        }

        this.world.pheromoneGrid.deposit(
          ant.x,
          ant.y,
          PheromoneType.NEST,
          PHEROMONE_CONFIG.DEPOSITION_WANDERING
        );
        break;
    }
  }

  /**
   * Advance pheromone decay and throttled diffusion for the world grid.
   */
  public update(deltaTime: number): void {
    this.world.pheromoneGrid.decay(deltaTime, PHEROMONE_CONFIG.FOOD_DECAY_RATE, PheromoneType.FOOD);
    this.world.pheromoneGrid.decay(deltaTime, PHEROMONE_CONFIG.NEST_DECAY_RATE, PheromoneType.NEST);
    this.world.pheromoneGrid.decay(
      deltaTime,
      PHEROMONE_CONFIG.DANGER_DECAY_RATE,
      PheromoneType.DANGER
    );

    this.frameCounter++;
    if (this.frameCounter >= PHEROMONE_CONFIG.DIFFUSION_UPDATE_INTERVAL) {
      this.world.pheromoneGrid.diffuse(PheromoneType.FOOD, PHEROMONE_CONFIG.DIFFUSION_RATE);
      this.world.pheromoneGrid.diffuse(PheromoneType.NEST, PHEROMONE_CONFIG.DIFFUSION_RATE);
      this.world.pheromoneGrid.diffuse(PheromoneType.DANGER, PHEROMONE_CONFIG.DIFFUSION_RATE);
      this.frameCounter = 0;
    }
  }
}
