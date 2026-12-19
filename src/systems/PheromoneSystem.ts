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
    const foodGradient = samplePheromoneGradient(
      ant,
      this.world.pheromoneGrid,
      PheromoneType.FOOD,
      this.baseBehaviorConfig.sampleDistance,
      this.scratchFoodGradient
    );

    const gradientDirection = calculateGradientDirection(
      foodGradient,
      PHEROMONE_BEHAVIOR_CONFIG.GRADIENT_THRESHOLD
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

      case AntState.FORAGING:
        if (ant.carriedFood > 0) {
          this.world.pheromoneGrid.deposit(
            ant.x,
            ant.y,
            PheromoneType.FOOD,
            PHEROMONE_CONFIG.DEPOSITION_RETURNING
          );
        } else {
          const nearbyFood = this.world.getFoodSourcesNear(
            ant.x,
            ant.y,
            PERCEPTION_CONFIG.PERCEPTION_RANGE
          );
          if (nearbyFood.length > 0) {
            this.world.pheromoneGrid.deposit(
              ant.x,
              ant.y,
              PheromoneType.FOOD,
              PHEROMONE_CONFIG.DEPOSITION_FORAGING
            );
          }
        }

        this.world.pheromoneGrid.deposit(
          ant.x,
          ant.y,
          PheromoneType.NEST,
          PHEROMONE_CONFIG.DEPOSITION_WANDERING
        );
        break;

      case AntState.RETURNING:
        if (ant.carriedFood > 0) {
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
