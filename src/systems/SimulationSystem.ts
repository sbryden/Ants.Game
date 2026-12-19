import { COLONY_CONFIG, FOOD_CONFIG, PERCEPTION_CONFIG, WORLD_CONFIG } from '../config/sim';
import { Ant } from '../sim/Ant';
import { AntState } from '../sim/AntState';
import {
  applyInertia,
  applyRandomWander,
  avoidObstacle,
  constrainToWorld,
  detectObstacles,
  isNearPoint,
  moveTowardsPoint,
  resolveObstacleCollisions,
  updatePosition,
} from '../sim/behaviors/antBehaviors';
import {
  changeState,
  DEFAULT_TRANSITION_CONFIG,
  evaluateStateTransition,
  StateTransitionConfig,
} from '../sim/behaviors/BehaviorStateMachine';
import {
  detectFoodSources,
  harvestFood,
  isAtFoodSource,
  isCarryingFull,
} from '../sim/behaviors/foodBehaviors';
import { World } from '../sim/World';
import { MetabolismSystem } from './MetabolismSystem';
import { PheromoneSystem } from './PheromoneSystem';
import { TraitEvolutionSystem } from './TraitEvolutionSystem';

/**
 * SimulationSystem orchestrates the deterministic simulation update loop.
 * Delegates pheromone, metabolism, and trait evolution to focused sub-systems
 * so new Phase 7/8 systems (UndergroundWorld, DiggingSystem, BroodSystem) plug in cleanly.
 */
export class SimulationSystem {
  private world: World;
  private transitionConfig: StateTransitionConfig;
  private pheromoneSystem: PheromoneSystem;
  private metabolismSystem: MetabolismSystem;
  private traitEvolutionSystem: TraitEvolutionSystem;
  private deadAntsScratch: Ant[] = [];

  constructor(world: World) {
    this.world = world;
    this.transitionConfig = DEFAULT_TRANSITION_CONFIG;
    this.pheromoneSystem = new PheromoneSystem(world);
    this.metabolismSystem = new MetabolismSystem();
    this.traitEvolutionSystem = new TraitEvolutionSystem(world);
  }

  /**
   * Main simulation tick - advances simulation by deltaTime seconds.
   * Deterministic given identical initial state, world seed, and deltaTime.
   */
  public tick(deltaTime: number): void {
    const colonies = this.world.getColonies();
    for (const colony of colonies) {
      colony.beginFrame();
    }

    const ants = this.world.getAllAnts();
    this.deadAntsScratch.length = 0;

    for (const ant of ants) {
      const isDead = this.updateAntBehavior(ant, deltaTime);
      if (isDead) {
        this.deadAntsScratch.push(ant);
      }
    }

    for (const ant of this.deadAntsScratch) {
      this.world.removeAnt(ant);
    }

    this.pheromoneSystem.update(deltaTime);

    // Respawn depleted food sources
    const isExpandedWorld =
      this.world.width > WORLD_CONFIG.EXPANDED_WORLD_THRESHOLD_WIDTH ||
      this.world.height > WORLD_CONFIG.EXPANDED_WORLD_THRESHOLD_HEIGHT;
    for (let i = this.world.foodSources.length - 1; i >= 0; i--) {
      const foodSource = this.world.foodSources[i];
      if (foodSource?.isDepleted()) {
        this.world.foodSources.splice(i, 1);
        const homeColony = colonies[0];
        if (
          isExpandedWorld &&
          homeColony &&
          Math.hypot(foodSource.x - homeColony.x, foodSource.y - homeColony.y) <=
            FOOD_CONFIG.NEAR_COLONY_RESPAWN_THRESHOLD
        ) {
          this.world.spawnFoodSourceNear(
            homeColony.x,
            homeColony.y,
            FOOD_CONFIG.NEAR_COLONY_MIN_RADIUS,
            FOOD_CONFIG.NEAR_COLONY_RESPAWN_MAX_RADIUS
          );
        } else {
          this.world.spawnFoodSource();
        }
      }
    }

    for (const colony of colonies) {
      colony.finalizeFrame(deltaTime);
    }

    this.traitEvolutionSystem.update(deltaTime);
  }

  /**
   * Update a single ant's behavior and state.
   * Returns true if the ant dies this tick.
   */
  private updateAntBehavior(ant: Ant, deltaTime: number): boolean {
    ant.timeSinceDirectionChange += deltaTime;
    ant.timeInCurrentState += deltaTime;

    const colony = this.world.getColony(ant.colonyId);
    if (!colony) return false;

    this.metabolismSystem.applyEnergyConsumption(ant, deltaTime);
    if (ant.energy <= 0) {
      return true;
    }

    const newState = evaluateStateTransition(ant, deltaTime, this.transitionConfig, this.world.rng);
    if (newState !== ant.state) {
      changeState(ant, newState);
    }

    const movementConfig = this.metabolismSystem.getMovementConfigForAnt(ant);

    switch (ant.state) {
      case AntState.IDLE:
        ant.targetVx = 0;
        ant.targetVy = 0;
        this.metabolismSystem.handleEating(ant, colony, deltaTime);
        break;

      case AntState.WANDERING: {
        const guided = this.pheromoneSystem.applyFoodPheromoneGuidance(ant, movementConfig.speed);
        if (!guided && ant.timeSinceDirectionChange >= movementConfig.changeDirectionInterval) {
          applyRandomWander(ant, movementConfig, this.world.rng);
          ant.timeSinceDirectionChange = 0;
        }
        break;
      }

      case AntState.FORAGING: {
        const foodSources = detectFoodSources(ant, this.world, PERCEPTION_CONFIG.PERCEPTION_RANGE);
        const food = foodSources[0];

        if (food) {
          if (isAtFoodSource(ant, food)) {
            harvestFood(ant, food, FOOD_CONFIG.HARVEST_RATE * deltaTime);

            if (isCarryingFull(ant) || food.isDepleted()) {
              changeState(ant, AntState.RETURNING);
            }
          } else {
            moveTowardsPoint(ant, food.x, food.y, movementConfig);
          }
        } else if (!this.pheromoneSystem.applyFoodPheromoneGuidance(ant, movementConfig.speed)) {
          changeState(ant, AntState.WANDERING);
          ant.timeSinceDirectionChange = 0;
        }
        break;
      }

      case AntState.RETURNING:
        if (isNearPoint(ant, colony.x, colony.y, COLONY_CONFIG.HOME_ARRIVAL_DISTANCE)) {
          if (ant.carriedFood > 0) {
            colony.addFood(ant.carriedFood);
            ant.carriedFood = 0;
          }
          changeState(ant, AntState.IDLE);
          this.metabolismSystem.handleEating(ant, colony, deltaTime);
        } else {
          moveTowardsPoint(ant, colony.x, colony.y, movementConfig);
        }
        break;
    }

    applyInertia(ant, movementConfig, deltaTime);

    const nearestObstacle = detectObstacles(
      ant,
      this.world,
      PERCEPTION_CONFIG.OBSTACLE_DETECTION_RANGE
    );
    if (nearestObstacle) {
      avoidObstacle(ant, nearestObstacle, movementConfig);
    }

    updatePosition(ant, deltaTime);
    resolveObstacleCollisions(ant, this.world);
    constrainToWorld(ant, this.world);

    this.pheromoneSystem.depositForAnt(ant);

    return ant.energy <= 0;
  }

  /**
   * Convenience method for Phaser integration.
   */
  public update(deltaTime: number): void {
    this.tick(deltaTime);
  }

  /**
   * Initialize world with a colony, initial ants, and starter food sources.
   */
  public initializeWorld(antCount?: number): void {
    const count = antCount ?? WORLD_CONFIG.INITIAL_ANT_COUNT;

    const colony = this.world.createColony(this.world.width / 2, this.world.height / 2);
    const baseMovement = this.metabolismSystem.getBaseMovementConfig();

    for (let i = 0; i < count; i++) {
      const ant = this.world.spawnAnt(colony);
      applyRandomWander(ant, baseMovement, this.world.rng);
    }

    if (
      this.world.width > WORLD_CONFIG.EXPANDED_WORLD_THRESHOLD_WIDTH ||
      this.world.height > WORLD_CONFIG.EXPANDED_WORLD_THRESHOLD_HEIGHT
    ) {
      // Spawn starter food sources near the colony so ant foraging and pheromone
      // trails work right away just like in the original play area
      for (let i = 0; i < FOOD_CONFIG.EXPANDED_STARTER_NEAR_COUNT; i++) {
        this.world.spawnFoodSourceNear(
          colony.x,
          colony.y,
          FOOD_CONFIG.NEAR_COLONY_MIN_RADIUS,
          FOOD_CONFIG.NEAR_COLONY_MAX_RADIUS
        );
      }

      // Spawn additional food sources across the expanded 100× world
      for (let i = 0; i < FOOD_CONFIG.EXPANDED_STARTER_FAR_COUNT; i++) {
        this.world.spawnFoodSource();
      }
    } else {
      for (let i = 0; i < FOOD_CONFIG.DEFAULT_INITIAL_COUNT; i++) {
        this.world.spawnFoodSource();
      }
    }
  }
}
