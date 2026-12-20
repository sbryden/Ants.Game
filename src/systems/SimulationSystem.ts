import {
  COLONY_CONFIG,
  FOOD_CONFIG,
  PERCEPTION_CONFIG,
  UNDERGROUND_CONFIG,
  WORLD_CONFIG,
} from '../config/sim';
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
import { processLayerTransition } from '../sim/behaviors/layerTransitions';
import { createEntrance } from '../sim/Entrance';
import { Colony } from '../sim/Colony';
import { UndergroundWorld } from '../sim/UndergroundWorld';
import { World } from '../sim/World';
import { ColonyExpansionNeeds } from './DiggingSystem';
import { MetabolismSystem } from './MetabolismSystem';
import { PheromoneSystem } from './PheromoneSystem';
import { TraitEvolutionSystem } from './TraitEvolutionSystem';
import { UndergroundSystem } from './UndergroundSystem';

/**
 * SimulationSystem orchestrates the deterministic dual-layer simulation loop
 * (surface foraging world + side-view underground colony).
 */
export class SimulationSystem {
  private world: World;
  private undergroundWorld: UndergroundWorld | null = null;
  private transitionConfig: StateTransitionConfig;
  private pheromoneSystem: PheromoneSystem;
  private metabolismSystem: MetabolismSystem;
  private traitEvolutionSystem: TraitEvolutionSystem;
  private undergroundSystem: UndergroundSystem;
  private deadAntsScratch: Ant[] = [];

  constructor(world: World) {
    this.world = world;
    this.transitionConfig = DEFAULT_TRANSITION_CONFIG;
    this.pheromoneSystem = new PheromoneSystem(world);
    this.metabolismSystem = new MetabolismSystem();
    this.traitEvolutionSystem = new TraitEvolutionSystem(world);
    this.undergroundSystem = new UndergroundSystem();
  }

  public getUndergroundWorld(): UndergroundWorld | null {
    return this.undergroundWorld;
  }

  public getExpansionNeeds(): ColonyExpansionNeeds | null {
    return this.undergroundWorld ? this.undergroundSystem.getExpansionNeeds() : null;
  }

  /**
   * Main simulation tick - advances both surface and underground layers by deltaTime seconds.
   * Deterministic given identical initial state, world seed, and deltaTime.
   */
  public tick(deltaTime: number): void {
    const colonies = this.world.getColonies();
    for (const colony of colonies) {
      colony.beginFrame();
    }

    const ants = this.world.getAllAnts();
    this.deadAntsScratch.length = 0;

    let undergroundAntCount = 0;
    for (let i = 0; i < ants.length; i++) {
      if (ants[i]?.currentLayer === 'underground') {
        undergroundAntCount++;
      }
    }
    const undergroundRatio = ants.length > 0 ? undergroundAntCount / ants.length : 0;

    for (const ant of ants) {
      const isDead = this.updateAntBehavior(ant, deltaTime, undergroundRatio);
      if (isDead) {
        this.deadAntsScratch.push(ant);
      }
    }

    for (const ant of this.deadAntsScratch) {
      this.world.removeAnt(ant);
    }

    // Process bidirectional layer transitions through the shared entrance
    const entrance = this.world.entrance;
    const undergroundWorld = this.undergroundWorld;
    if (entrance && undergroundWorld) {
      let currentUnderground = 0;
      const livingAnts = this.world.getAllAnts();
      for (let i = 0; i < livingAnts.length; i++) {
        if (livingAnts[i]?.currentLayer === 'underground') {
          currentUnderground++;
        }
      }

      for (const ant of livingAnts) {
        const colony = this.world.getColony(ant.colonyId);
        if (!colony) continue;
        const ratio = livingAnts.length > 0 ? currentUnderground / livingAnts.length : 0;
        const prevLayer = ant.currentLayer;
        if (
          processLayerTransition(ant, entrance, colony, deltaTime, ratio, this.world.rng)
        ) {
          if (prevLayer === 'surface' && ant.currentLayer === 'underground') {
            currentUnderground++;
          } else if (prevLayer === 'underground' && ant.currentLayer === 'surface') {
            currentUnderground = Math.max(0, currentUnderground - 1);
          }
        }
      }

      const homeColony = colonies[0];
      if (homeColony) {
        this.undergroundSystem.updateWorld(
          deltaTime,
          homeColony,
          undergroundWorld,
          currentUnderground,
          this.world.rng
        );
      }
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
   * Update a single ant's timing, metabolism, and layer-specific behavior.
   * Returns true if the ant dies this tick.
   */
  private updateAntBehavior(ant: Ant, deltaTime: number, undergroundRatio: number): boolean {
    ant.timeSinceDirectionChange += deltaTime;
    ant.timeInCurrentState += deltaTime;
    ant.timeSinceLayerTransition += deltaTime;

    const colony = this.world.getColony(ant.colonyId);
    if (!colony) return false;

    this.metabolismSystem.applyEnergyConsumption(ant, deltaTime);
    if (ant.energy <= 0) {
      return true;
    }

    if (ant.currentLayer === 'underground' && this.undergroundWorld) {
      this.undergroundSystem.updateAnt(
        ant,
        colony,
        deltaTime,
        this.undergroundWorld,
        undergroundRatio,
        this.metabolismSystem,
        this.world.rng
      );
      return ant.energy <= 0;
    }

    return this.updateSurfaceAntBehavior(ant, colony, deltaTime);
  }

  /**
   * Surface-layer FSM, foraging, pheromone following, obstacle avoidance, and deposition.
   */
  private updateSurfaceAntBehavior(ant: Ant, colony: Colony, deltaTime: number): boolean {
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
   * Initialize surface colony, underground world (fixed compact grid), queen, starter ants, and food.
   */
  public initializeWorld(antCount?: number): void {
    const count = antCount ?? WORLD_CONFIG.INITIAL_ANT_COUNT;

    const colony = this.world.createColony(this.world.width / 2, this.world.height / 2);
    const baseMovement = this.metabolismSystem.getBaseMovementConfig();

    const tileSize = UNDERGROUND_CONFIG.TILE_SIZE;
    const entranceGridX = Math.floor(UNDERGROUND_CONFIG.GRID_WIDTH / 2);
    const entranceGridY = UNDERGROUND_CONFIG.SURFACE_SKY_ROWS;
    const entrance = createEntrance(
      colony.x,
      colony.y,
      entranceGridX * tileSize + tileSize * 0.5,
      entranceGridY * tileSize + tileSize * 0.5,
      COLONY_CONFIG.ENTRANCE_RADIUS
    );

    const undergroundWorld = new UndergroundWorld(
      UNDERGROUND_CONFIG.GRID_WIDTH,
      UNDERGROUND_CONFIG.GRID_HEIGHT,
      tileSize,
      entrance
    );
    const queen = undergroundWorld.spawnQueen(colony.id);

    this.world.entrance = entrance;
    this.world.undergroundWorld = undergroundWorld;
    this.undergroundWorld = undergroundWorld;

    const initialUndergroundCount = Math.min(
      UNDERGROUND_CONFIG.INITIAL_UNDERGROUND_ANTS,
      Math.floor(count * UNDERGROUND_CONFIG.INITIAL_UNDERGROUND_MAX_RATIO)
    );

    for (let i = 0; i < count; i++) {
      const ant = this.world.spawnAnt(colony);
      if (i < initialUndergroundCount) {
        ant.currentLayer = 'underground';
        ant.x = queen.x + (this.world.rng() - 0.5) * tileSize * 2;
        ant.y = queen.y + (this.world.rng() - 0.5) * tileSize;
        ant.state = AntState.IDLE;
        ant.timeSinceLayerTransition = UNDERGROUND_CONFIG.TRANSITION_COOLDOWN;
      } else {
        applyRandomWander(ant, baseMovement, this.world.rng);
      }
    }

    if (
      this.world.width > WORLD_CONFIG.EXPANDED_WORLD_THRESHOLD_WIDTH ||
      this.world.height > WORLD_CONFIG.EXPANDED_WORLD_THRESHOLD_HEIGHT
    ) {
      for (let i = 0; i < FOOD_CONFIG.EXPANDED_STARTER_NEAR_COUNT; i++) {
        this.world.spawnFoodSourceNear(
          colony.x,
          colony.y,
          FOOD_CONFIG.NEAR_COLONY_MIN_RADIUS,
          FOOD_CONFIG.NEAR_COLONY_MAX_RADIUS
        );
      }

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
