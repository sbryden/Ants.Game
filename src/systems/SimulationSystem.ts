import {
  COLONY_CONFIG,
  ENERGY_CONFIG,
  FOOD_CONFIG,
  PERCEPTION_CONFIG,
  PHEROMONE_BEHAVIOR_CONFIG,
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
  MovementConfig,
  moveTowardsPoint,
  resolveObstacleCollisions,
  updatePosition,
} from '../sim/behaviors/antBehaviors';
import {
  AntSpatialHash,
  applyAntSeparationSteering,
  getAntSeparationProfile,
  resolveAntOverlap,
  SeparationProfile,
} from '../sim/behaviors/antSeparation';
import {
  changeState,
  DEFAULT_TRANSITION_CONFIG,
  evaluateStateTransition,
  StateTransitionConfig,
} from '../sim/behaviors/BehaviorStateMachine';
import {
  avoidFoodPerimeters,
  findOpenFeedingSlotAngle,
  harvestFood,
  isCarryingFull,
  resolveFoodCollisions,
  steerOrbitCrowdedFood,
  steerToFoodRimSlot,
} from '../sim/behaviors/foodBehaviors';
import { processLayerTransition } from '../sim/behaviors/layerTransitions';
import { Colony } from '../sim/Colony';
import { createEntrance } from '../sim/Entrance';
import { FoodSource } from '../sim/FoodSource';
import { PheromoneType } from '../sim/PheromoneType';
import { UndergroundWorld } from '../sim/UndergroundWorld';
import { World } from '../sim/World';
import { ColonyExpansionNeeds } from './DiggingSystem';
import { MetabolismSystem } from './MetabolismSystem';
import { PheromoneSystem } from './PheromoneSystem';
import { TraitEvolutionSystem } from './TraitEvolutionSystem';
import { UndergroundSystem } from './UndergroundSystem';

const EMPTY_ANTS: readonly Ant[] = [];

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
  private surfaceAntsScratch: Ant[] = [];
  private feedersByFoodId: Map<string, Ant[]> = new Map();
  private foodByIdScratch: Map<string, FoodSource> = new Map();
  private antSpatialHash: AntSpatialHash = new AntSpatialHash();
  private separationProfileScratch: SeparationProfile = {
    softRadius: 0,
    hardRadius: 0,
    steerStrength: 0,
  };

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

    this.surfaceAntsScratch.length = 0;
    let undergroundAntCount = 0;
    for (let i = 0; i < ants.length; i++) {
      const ant = ants[i];
      if (!ant) continue;
      if (ant.currentLayer === 'underground') {
        undergroundAntCount++;
      } else {
        this.surfaceAntsScratch.push(ant);
      }
    }
    const undergroundRatio = ants.length > 0 ? undergroundAntCount / ants.length : 0;

    // Keep surface spatial hash and food slot index isolated from underground coordinates
    this.rebuildFoodSlotIndex(this.surfaceAntsScratch);
    this.antSpatialHash.rebuild(this.surfaceAntsScratch);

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
            FOOD_CONFIG.NEAR_COLONY_RESPAWN_MAX_RADIUS,
            FOOD_CONFIG.MIN_FOOD_SPACING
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
   * Surface-layer FSM, staggered emergence, food slots, separation, obstacles, and pheromones.
   */
  private updateSurfaceAntBehavior(ant: Ant, colony: Colony, deltaTime: number): boolean {
    this.metabolismSystem.updateAntPace(ant, deltaTime, this.world.rng);
    const movementConfig = this.metabolismSystem.getMovementConfigForAnt(ant);

    const prevState = ant.state;
    if (ant.state === AntState.IDLE && ant.emergenceDelay > 0) {
      ant.emergenceDelay = Math.max(0, ant.emergenceDelay - deltaTime);
      if (ant.emergenceDelay === 0) {
        changeState(ant, AntState.WANDERING);
        applyRandomWander(ant, movementConfig, this.world.rng);
        ant.timeSinceDirectionChange = 0;
      }
    } else {
      const newState = evaluateStateTransition(
        ant,
        deltaTime,
        this.transitionConfig,
        this.world.rng
      );
      if (newState !== ant.state) {
        if (ant.state === AntState.FORAGING && newState !== AntState.FORAGING) {
          this.releaseFoodSlot(ant);
          ant.crowdWaitTime = 0;
        }
        changeState(ant, newState);
        if (prevState === AntState.IDLE && newState === AntState.WANDERING) {
          applyRandomWander(ant, movementConfig, this.world.rng);
          ant.timeSinceDirectionChange = 0;
        }
      }
    }

    switch (ant.state) {
      case AntState.IDLE:
        ant.targetVx = 0;
        ant.targetVy = 0;
        this.metabolismSystem.handleEating(ant, colony, deltaTime);
        break;

      case AntState.WANDERING: {
        // Direct food sighting lets scouting ants immediately exploit newly spawned/open piles (zero-alloc scan)
        const scoutRangeSq =
          PERCEPTION_CONFIG.PERCEPTION_RANGE * 0.65 * (PERCEPTION_CONFIG.PERCEPTION_RANGE * 0.65);
        let hasVisibleFood = false;
        let spottedOpenFood = false;
        for (const food of this.world.foodSources) {
          if (food.isDepleted()) continue;
          const dx = food.x - ant.x;
          const dy = food.y - ant.y;
          if (dx * dx + dy * dy > scoutRangeSq) continue;
          hasVisibleFood = true;
          if (ant.energy >= ENERGY_CONFIG.THRESHOLDS.HUNGER) {
            const feeders = this.feedersByFoodId.get(food.id) ?? EMPTY_ANTS;
            if (findOpenFeedingSlotAngle(ant, food, feeders) !== null) {
              spottedOpenFood = true;
              break;
            }
          }
        }

        if (spottedOpenFood) {
          ant.pheromoneIgnoreTimer = 0;
          ant.emptyTrailTime = 0;
          ant.trailAnchorX = ant.x;
          ant.trailAnchorY = ant.y;
          changeState(ant, AntState.FORAGING);
          break;
        }

        const dispersed = this.handleEmptyTrailDisillusionment(
          ant,
          deltaTime,
          movementConfig,
          hasVisibleFood
        );
        if (!dispersed) {
          const guided =
            ant.pheromoneIgnoreTimer <= 0 &&
            this.pheromoneSystem.applyFoodPheromoneGuidance(ant, movementConfig.speed);
          if (!guided) {
            if (ant.timeSinceDirectionChange >= movementConfig.changeDirectionInterval) {
              applyRandomWander(ant, movementConfig, this.world.rng);
              ant.timeSinceDirectionChange = 0;
            } else {
              const targetSpeed = Math.hypot(ant.targetVx, ant.targetVy);
              if (targetSpeed > 0.001) {
                const scale = movementConfig.speed / targetSpeed;
                ant.targetVx *= scale;
                ant.targetVy *= scale;
              }
            }
          }
        }
        break;
      }

      case AntState.FORAGING: {
        const rangeSq = PERCEPTION_CONFIG.PERCEPTION_RANGE * PERCEPTION_CONFIG.PERCEPTION_RANGE;
        const claimedFood = ant.feedingFoodId ? this.foodByIdScratch.get(ant.feedingFoodId) : undefined;

        if (claimedFood && !claimedFood.isDepleted()) {
          ant.crowdWaitTime = 0;
          ant.emptyTrailTime = 0;
          ant.pheromoneIgnoreTimer = 0;
          ant.trailAnchorX = ant.x;
          ant.trailAnchorY = ant.y;
          const atRim = steerToFoodRimSlot(
            ant,
            claimedFood,
            ant.feedingSlotAngle,
            movementConfig
          );
          if (atRim) {
            harvestFood(ant, claimedFood, FOOD_CONFIG.HARVEST_RATE * deltaTime);

            if (isCarryingFull(ant) || claimedFood.isDepleted()) {
              ant.returningFromDepletedFood = claimedFood.isDepleted();
              this.releaseFoodSlot(ant);
              changeState(ant, AntState.RETURNING);
            }
            this.evictExcessFeeders(claimedFood);
          }
        } else {
          if (ant.feedingFoodId !== null) {
            this.releaseFoodSlot(ant);
            if (ant.carriedFood > 0) {
              ant.returningFromDepletedFood = true;
              changeState(ant, AntState.RETURNING);
              break;
            }
          }

          let activeFoodCount = 0;
          let closestFood: FoodSource | null = null;
          let closestDistSq = Infinity;
          let claimedCandidate: FoodSource | null = null;
          let claimedAngle: number | null = null;
          let bestOpenDistSq = Infinity;

          // Single zero-allocation scan: track nearest visible food and nearest food with an open slot
          for (const food of this.world.foodSources) {
            if (food.isDepleted()) continue;
            const dx = food.x - ant.x;
            const dy = food.y - ant.y;
            const distSq = dx * dx + dy * dy;
            if (distSq > rangeSq) continue;

            activeFoodCount++;
            if (distSq < closestDistSq) {
              closestDistSq = distSq;
              closestFood = food;
            }
            if (distSq < bestOpenDistSq) {
              const feeders = this.feedersByFoodId.get(food.id) ?? EMPTY_ANTS;
              const openAngle = findOpenFeedingSlotAngle(ant, food, feeders);
              if (openAngle !== null) {
                bestOpenDistSq = distSq;
                claimedCandidate = food;
                claimedAngle = openAngle;
              }
            }
          }

          if (activeFoodCount > 0) {
            ant.emptyTrailTime = 0;
            ant.pheromoneIgnoreTimer = 0;
            ant.trailAnchorX = ant.x;
            ant.trailAnchorY = ant.y;

            if (claimedCandidate && claimedAngle !== null) {
              ant.feedingFoodId = claimedCandidate.id;
              ant.feedingSlotAngle = claimedAngle;
              ant.crowdWaitTime = 0;
              this.registerFoodSlot(claimedCandidate.id, ant);

              const atRim = steerToFoodRimSlot(
                ant,
                claimedCandidate,
                claimedAngle,
                movementConfig
              );
              if (atRim) {
                harvestFood(ant, claimedCandidate, FOOD_CONFIG.HARVEST_RATE * deltaTime);
                if (isCarryingFull(ant) || claimedCandidate.isDepleted()) {
                  ant.returningFromDepletedFood = claimedCandidate.isDepleted();
                  this.releaseFoodSlot(ant);
                  changeState(ant, AntState.RETURNING);
                }
                this.evictExcessFeeders(claimedCandidate);
              }
            } else if (closestFood) {
              // All visible food piles are full: orbit waiting for a spot, then wander off
              ant.crowdWaitTime += deltaTime;
              if (ant.crowdWaitTime >= ant.crowdPatience) {
                ant.crowdWaitTime = 0;
                ant.crowdPatience =
                  FOOD_CONFIG.CROWD_PATIENCE_MIN +
                  this.world.rng() *
                    (FOOD_CONFIG.CROWD_PATIENCE_MAX - FOOD_CONFIG.CROWD_PATIENCE_MIN);
                const awayAngle =
                  Math.atan2(ant.y - closestFood.y, ant.x - closestFood.x) +
                  (this.world.rng() - 0.5) * 1.4;
                changeState(ant, AntState.WANDERING);
                ant.targetVx = Math.cos(awayAngle) * movementConfig.speed;
                ant.targetVy = Math.sin(awayAngle) * movementConfig.speed;
                ant.timeSinceDirectionChange = 0;
              } else {
                steerOrbitCrowdedFood(ant, closestFood, movementConfig);
              }
            }
          } else if (ant.carriedFood > 0) {
            // Food disappeared while carrying a partial load: return home without recruiting
            ant.returningFromDepletedFood = true;
            changeState(ant, AntState.RETURNING);
          } else {
            const dispersed = this.handleEmptyTrailDisillusionment(
              ant,
              deltaTime,
              movementConfig,
              false
            );
            if (!dispersed && !this.pheromoneSystem.applyFoodPheromoneGuidance(ant, movementConfig.speed)) {
              changeState(ant, AntState.WANDERING);
              ant.timeSinceDirectionChange = 0;
            }
          }
        }
        break;
      }

      case AntState.RETURNING:
        if (isNearPoint(ant, colony.x, colony.y, COLONY_CONFIG.HOME_ARRIVAL_DISTANCE)) {
          if (ant.carriedFood > 0) {
            colony.addFood(ant.carriedFood);
            ant.carriedFood = 0;
          }
          ant.returningFromDepletedFood = false;
          changeState(ant, AntState.IDLE);
          this.metabolismSystem.handleEating(ant, colony, deltaTime);
        } else {
          moveTowardsPoint(ant, colony.x, colony.y, movementConfig);
        }
        break;
    }

    const sepProfile = getAntSeparationProfile(
      ant,
      this.world,
      colony,
      this.separationProfileScratch
    );
    const isStationedAtFood =
      ant.state === AntState.FORAGING &&
      ant.feedingFoodId !== null &&
      ant.targetVx === 0 &&
      ant.targetVy === 0;
    applyAntSeparationSteering(
      ant,
      this.antSpatialHash,
      sepProfile,
      movementConfig.speed,
      isStationedAtFood
    );

    const nearestObstacle = detectObstacles(
      ant,
      this.world,
      PERCEPTION_CONFIG.OBSTACLE_DETECTION_RANGE
    );
    if (nearestObstacle) {
      avoidObstacle(ant, nearestObstacle, movementConfig);
    }

    avoidFoodPerimeters(ant, this.world, movementConfig);

    applyInertia(ant, movementConfig, deltaTime);

    updatePosition(ant, deltaTime);
    resolveAntOverlap(ant, this.antSpatialHash, sepProfile);
    resolveObstacleCollisions(ant, this.world);
    resolveFoodCollisions(ant, this.world);
    constrainToWorld(ant, this.world);

    this.pheromoneSystem.depositForAnt(ant);

    return ant.energy <= 0;
  }

  private handleEmptyTrailDisillusionment(
    ant: Ant,
    deltaTime: number,
    movementConfig: MovementConfig,
    hasVisibleFood: boolean
  ): boolean {
    if (ant.pheromoneIgnoreTimer > 0) {
      ant.pheromoneIgnoreTimer = Math.max(0, ant.pheromoneIgnoreTimer - deltaTime);
    }

    if (hasVisibleFood || ant.state === AntState.IDLE || ant.state === AntState.RETURNING) {
      ant.emptyTrailTime = 0;
      ant.trailAnchorX = ant.x;
      ant.trailAnchorY = ant.y;
      if (hasVisibleFood) {
        ant.pheromoneIgnoreTimer = 0;
      }
      return false;
    }

    const localFoodPhero = this.world.pheromoneGrid.sample(ant.x, ant.y, PheromoneType.FOOD);
    const distFromAnchor = Math.hypot(ant.x - ant.trailAnchorX, ant.y - ant.trailAnchorY);
    const progressR = PHEROMONE_BEHAVIOR_CONFIG.TRAIL_PROGRESS_RADIUS;

    if (
      ant.pheromoneIgnoreTimer > 0 ||
      localFoodPhero < PHEROMONE_BEHAVIOR_CONFIG.STALE_TRAIL_THRESHOLD
    ) {
      ant.emptyTrailTime = Math.max(0, ant.emptyTrailTime - deltaTime);
      if (distFromAnchor > progressR) {
        ant.trailAnchorX = ant.x;
        ant.trailAnchorY = ant.y;
      }
      return false;
    }

    // Ant making forward progress along a long active trail should not give up mid-trail
    if (distFromAnchor > progressR) {
      ant.trailAnchorX = ant.x;
      ant.trailAnchorY = ant.y;
      ant.emptyTrailTime = Math.max(0, ant.emptyTrailTime - deltaTime * 2);
      return false;
    }

    ant.emptyTrailTime += deltaTime;
    if (ant.emptyTrailTime < ant.emptyTrailPatience) {
      return false;
    }

    // Stale food scent with no food found: disperse outward and ignore stale pheromone briefly
    ant.emptyTrailTime = 0;
    ant.emptyTrailPatience =
      PHEROMONE_BEHAVIOR_CONFIG.EMPTY_TRAIL_PATIENCE_MIN +
      this.world.rng() *
        (PHEROMONE_BEHAVIOR_CONFIG.EMPTY_TRAIL_PATIENCE_MAX -
          PHEROMONE_BEHAVIOR_CONFIG.EMPTY_TRAIL_PATIENCE_MIN);
    ant.pheromoneIgnoreTimer =
      PHEROMONE_BEHAVIOR_CONFIG.PHEROMONE_IGNORE_MIN +
      this.world.rng() *
        (PHEROMONE_BEHAVIOR_CONFIG.PHEROMONE_IGNORE_MAX -
          PHEROMONE_BEHAVIOR_CONFIG.PHEROMONE_IGNORE_MIN);
    ant.trailAnchorX = ant.x;
    ant.trailAnchorY = ant.y;
    this.releaseFoodSlot(ant);

    changeState(ant, AntState.WANDERING);
    const scoutAngle = this.world.rng() * Math.PI * 2;
    ant.targetVx = Math.cos(scoutAngle) * movementConfig.speed;
    ant.targetVy = Math.sin(scoutAngle) * movementConfig.speed;
    ant.timeSinceDirectionChange = 0;
    return true;
  }

  private rebuildFoodSlotIndex(ants: readonly Ant[]): void {
    this.foodByIdScratch.clear();
    for (const food of this.world.foodSources) {
      if (!food.isDepleted()) {
        this.foodByIdScratch.set(food.id, food);
      }
    }

    for (const list of this.feedersByFoodId.values()) {
      list.length = 0;
    }

    for (const ant of ants) {
      if (ant.feedingFoodId === null) continue;
      if (ant.state !== AntState.FORAGING) {
        ant.feedingFoodId = null;
        continue;
      }
      const food = this.foodByIdScratch.get(ant.feedingFoodId);
      if (!food) {
        ant.feedingFoodId = null;
        continue;
      }
      const maxHoldDist = Math.max(
        food.getFeedingRingRadius() + FOOD_CONFIG.SLOT_HOLD_MARGIN,
        PERCEPTION_CONFIG.PERCEPTION_RANGE + food.radius
      );
      const dx = ant.x - food.x;
      const dy = ant.y - food.y;
      if (dx * dx + dy * dy > maxHoldDist * maxHoldDist) {
        ant.feedingFoodId = null;
        continue;
      }
      this.registerFoodSlot(food.id, ant);
    }

    // Evict excess feeders when a food pile shrinks
    for (const [foodId, list] of this.feedersByFoodId) {
      const food = this.foodByIdScratch.get(foodId);
      if (!food) {
        for (const ant of list) {
          ant.feedingFoodId = null;
        }
        this.feedersByFoodId.delete(foodId);
        continue;
      }
      this.evictExcessFeeders(food);
    }
  }

  private evictExcessFeeders(food: FoodSource): void {
    const list = this.feedersByFoodId.get(food.id);
    if (!list) return;
    const maxSlots = food.getMaxFeedingSlots();
    while (list.length > maxSlots) {
      const evicted = list.pop();
      if (evicted) {
        evicted.feedingFoodId = null;
      }
    }
  }

  private registerFoodSlot(foodId: string, ant: Ant): void {
    let list = this.feedersByFoodId.get(foodId);
    if (!list) {
      list = [];
      this.feedersByFoodId.set(foodId, list);
    }
    list.push(ant);
  }

  private releaseFoodSlot(ant: Ant): void {
    const foodId = ant.feedingFoodId;
    if (foodId === null) return;
    ant.feedingFoodId = null;
    const list = this.feedersByFoodId.get(foodId);
    if (!list) return;
    const idx = list.indexOf(ant);
    if (idx !== -1) {
      list.splice(idx, 1);
    }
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
    const surfaceCount = Math.max(0, count - initialUndergroundCount);
    const burstCount = Math.max(
      1,
      Math.round(surfaceCount * COLONY_CONFIG.EMERGENCE_INITIAL_BURST_FRACTION)
    );
    const remaining = Math.max(1, surfaceCount - burstCount);
    const burstWindow = COLONY_CONFIG.EMERGENCE_INITIAL_BURST_WINDOW;
    const totalDuration = COLONY_CONFIG.EMERGENCE_STAGGER_DURATION;

    for (let i = 0; i < count; i++) {
      const ant = this.world.spawnAnt(colony);
      if (i < initialUndergroundCount) {
        ant.currentLayer = 'underground';
        ant.x = queen.x + (this.world.rng() - 0.5) * tileSize * 2;
        ant.y = queen.y + (this.world.rng() - 0.5) * tileSize;
        ant.state = AntState.IDLE;
        ant.emergenceDelay = 0;
        ant.timeSinceLayerTransition = UNDERGROUND_CONFIG.TRANSITION_COOLDOWN;
      } else {
        const sIdx = i - initialUndergroundCount;
        applyRandomWander(ant, baseMovement, this.world.rng);
        if (sIdx < burstCount) {
          ant.emergenceDelay = this.world.rng() * burstWindow;
        } else {
          const frac = (sIdx - burstCount + this.world.rng()) / remaining;
          ant.emergenceDelay = burstWindow + frac * (totalDuration - burstWindow);
        }
      }
    }

    if (
      this.world.width > WORLD_CONFIG.EXPANDED_WORLD_THRESHOLD_WIDTH ||
      this.world.height > WORLD_CONFIG.EXPANDED_WORLD_THRESHOLD_HEIGHT
    ) {
      // Spawn starter food sources spaced out around the colony so ants explore outward
      for (let i = 0; i < FOOD_CONFIG.EXPANDED_STARTER_NEAR_COUNT; i++) {
        this.world.spawnFoodSourceNear(
          colony.x,
          colony.y,
          FOOD_CONFIG.NEAR_COLONY_MIN_RADIUS,
          FOOD_CONFIG.NEAR_COLONY_MAX_RADIUS,
          FOOD_CONFIG.MIN_FOOD_SPACING
        );
      }

      // Mid-range exploration ring for wider-ranging scouts
      for (let i = 0; i < FOOD_CONFIG.EXPANDED_STARTER_MID_COUNT; i++) {
        this.world.spawnFoodSourceNear(
          colony.x,
          colony.y,
          FOOD_CONFIG.MID_COLONY_MIN_RADIUS,
          FOOD_CONFIG.MID_COLONY_MAX_RADIUS,
          FOOD_CONFIG.MIN_FOOD_SPACING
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
