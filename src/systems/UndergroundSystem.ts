import { UNDERGROUND_CONFIG } from '../config/sim';
import { Ant } from '../sim/Ant';
import { AntState } from '../sim/AntState';
import {
  applyInertia,
  moveTowardsPoint,
  updatePosition,
} from '../sim/behaviors/antBehaviors';
import {
  changeState,
  DEFAULT_TRANSITION_CONFIG,
  evaluateStateTransition,
  StateTransitionConfig,
} from '../sim/behaviors/BehaviorStateMachine';
import { Colony } from '../sim/Colony';
import { RandomFn } from '../sim/prng';
import { GridCoord, UndergroundWorld } from '../sim/UndergroundWorld';
import { ColonyExpansionNeeds, DiggingSystem } from './DiggingSystem';
import { MetabolismSystem } from './MetabolismSystem';

/**
 * UndergroundSystem orchestrates underground ant movement, tunnel navigation
 * (via BFS gradient to entrance), queen feeding & egg laying, and automatic digging.
 * Zero Phaser imports; zero per-frame heap allocations.
 */
export class UndergroundSystem {
  public readonly diggingSystem: DiggingSystem;
  private readonly transitionConfig: StateTransitionConfig;
  private readonly scratchCoord: GridCoord = { x: 0, y: 0 };

  constructor() {
    this.diggingSystem = new DiggingSystem();
    this.transitionConfig = DEFAULT_TRANSITION_CONFIG;
  }

  public getExpansionNeeds(): ColonyExpansionNeeds {
    return this.diggingSystem.getLatestNeeds();
  }

  /**
   * Update underground world-level state: expansion needs, queen egg timer, and eggs.
   */
  public updateWorld(
    deltaTime: number,
    colony: Colony,
    undergroundWorld: UndergroundWorld,
    undergroundAntCount: number,
    rng: RandomFn
  ): void {
    this.diggingSystem.assessNeeds(colony, undergroundWorld, undergroundAntCount);

    const queen = undergroundWorld.queen;
    if (queen) {
      queen.timeSinceLastEgg += deltaTime;

      if (
        queen.timeSinceLastEgg >= UNDERGROUND_CONFIG.QUEEN_EGG_INTERVAL &&
        queen.canLayEgg()
      ) {
        const egg = undergroundWorld.layEgg(queen.colonyId, rng);
        if (egg) {
          queen.layEgg();
        } else {
          // Back off retries so full chambers never trigger a 60 Hz full-grid scan
          queen.timeSinceLastEgg =
            UNDERGROUND_CONFIG.QUEEN_EGG_INTERVAL * UNDERGROUND_CONFIG.EGG_RETRY_BACKOFF_FACTOR;
        }
      }
    }

    const eggs = undergroundWorld.eggs;
    for (let i = 0; i < eggs.length; i++) {
      eggs[i]?.update(deltaTime);
    }
  }

  /**
   * Update a single ant residing on the underground layer.
   * Keeps ants strictly within passable tiles using BFS navigation to reach the entrance.
   */
  public updateAnt(
    ant: Ant,
    colony: Colony,
    deltaTime: number,
    undergroundWorld: UndergroundWorld,
    undergroundRatio: number,
    metabolismSystem: MetabolismSystem,
    rng: RandomFn
  ): void {
    // Handle ongoing excavation first
    if (ant.state === AntState.DIGGING) {
      this.diggingSystem.updateDiggingAnt(ant, deltaTime, undergroundWorld, rng);
      return;
    }

    // Evaluate FSM transitions
    const newState = evaluateStateTransition(ant, deltaTime, this.transitionConfig, rng);
    if (newState !== ant.state) {
      changeState(ant, newState);
    }

    const movementConfig = metabolismSystem.getMovementConfigForAnt(ant);
    const tileSize = undergroundWorld.tileSize;
    const gx = Math.floor(ant.x / tileSize);
    const gy = Math.floor(ant.y / tileSize);

    switch (ant.state) {
      case AntState.IDLE: {
        ant.targetVx = 0;
        ant.targetVy = 0;
        metabolismSystem.handleEating(ant, colony, deltaTime);

        // Feed queen if she needs food and colony has stored surplus
        const queen = undergroundWorld.queen;
        if (queen?.needsFood() && colony.foodStored > 0) {
          const dx = queen.x - ant.x;
          const dy = queen.y - ant.y;
          const feedR = UNDERGROUND_CONFIG.QUEEN_FEED_RADIUS;
          if (dx * dx + dy * dy <= feedR * feedR) {
            const consumed = colony.consumeFood(UNDERGROUND_CONFIG.QUEEN_FEED_AMOUNT);
            if (consumed > 0) {
              queen.feed(consumed);
            }
            ant.undergroundGoal = 'none';
          } else {
            // Transition out of IDLE so moving ants pay movement metabolism and wander cleanly
            changeState(ant, AntState.WANDERING);
            ant.undergroundGoal = 'queen';
            if (undergroundWorld.pickPassableNeighbor(gx, gy, rng, this.scratchCoord)) {
              const wx = this.scratchCoord.x * tileSize + tileSize * 0.5;
              const wy = this.scratchCoord.y * tileSize + tileSize * 0.5;
              moveTowardsPoint(ant, wx, wy, movementConfig);
            }
          }
        } else {
          if (ant.undergroundGoal === 'queen') {
            ant.undergroundGoal = 'none';
          }
          if (this.diggingSystem.maybeAssignDigging(ant, deltaTime, undergroundWorld, rng)) {
            return;
          }
          if (
            ant.energy >= UNDERGROUND_CONFIG.EXIT_TO_FORAGE_ENERGY &&
            undergroundRatio > UNDERGROUND_CONFIG.TARGET_UNDERGROUND_RATIO &&
            rng() < UNDERGROUND_CONFIG.EXIT_TO_FORAGE_CHANCE_PER_SEC * deltaTime
          ) {
            // Encourage well-fed surplus underground ants to climb up and forage
            changeState(ant, AntState.FORAGING);
            ant.undergroundGoal = 'exit';
          }
        }
        break;
      }

      case AntState.WANDERING: {
        const queen = undergroundWorld.queen;
        const queenNeedsFood = Boolean(queen?.needsFood() && colony.foodStored > 0);
        if (!queenNeedsFood && ant.undergroundGoal === 'queen') {
          ant.undergroundGoal = 'none';
        }
        if (queen && queenNeedsFood) {
          const dx = queen.x - ant.x;
          const dy = queen.y - ant.y;
          const feedR = UNDERGROUND_CONFIG.QUEEN_FEED_RADIUS;
          if (dx * dx + dy * dy <= feedR * feedR) {
            const consumed = colony.consumeFood(UNDERGROUND_CONFIG.QUEEN_FEED_AMOUNT);
            if (consumed > 0) {
              queen.feed(consumed);
            }
            ant.undergroundGoal = 'none';
          }
        }

        if (
          ant.timeSinceDirectionChange >= UNDERGROUND_CONFIG.WANDER_STEP_INTERVAL ||
          (ant.targetVx === 0 && ant.targetVy === 0)
        ) {
          if (undergroundWorld.pickPassableNeighbor(gx, gy, rng, this.scratchCoord)) {
            const wx = this.scratchCoord.x * tileSize + tileSize * 0.5;
            const wy = this.scratchCoord.y * tileSize + tileSize * 0.5;
            moveTowardsPoint(ant, wx, wy, movementConfig);
          }
          ant.timeSinceDirectionChange = 0;
        }
        break;
      }

      case AntState.FORAGING: {
        // Climb up toward the entrance along the precomputed BFS distance field
        ant.undergroundGoal = 'exit';
        if (undergroundWorld.getStepTowardEntrance(gx, gy, this.scratchCoord)) {
          const wx = this.scratchCoord.x * tileSize + tileSize * 0.5;
          const wy = this.scratchCoord.y * tileSize + tileSize * 0.5;
          moveTowardsPoint(ant, wx, wy, movementConfig);
        } else {
          moveTowardsPoint(
            ant,
            undergroundWorld.entrance.undergroundX,
            undergroundWorld.entrance.undergroundY,
            movementConfig
          );
        }
        break;
      }

      case AntState.RETURNING: {
        // Already underground — deposit carried food immediately and rest/eat
        if (ant.carriedFood > 0) {
          colony.addFood(ant.carriedFood);
          ant.carriedFood = 0;
        }
        changeState(ant, AntState.IDLE);
        ant.undergroundGoal = 'none';
        metabolismSystem.handleEating(ant, colony, deltaTime);
        break;
      }
    }

    const prevX = ant.x;
    const prevY = ant.y;

    applyInertia(ant, movementConfig, deltaTime);
    updatePosition(ant, deltaTime);

    this.constrainToPassableTiles(ant, prevX, prevY, undergroundWorld, rng);
  }

  /**
   * Prevent underground ants from entering DIRT/SKY tiles.
   * Slides along the valid axis when possible; otherwise bounces cleanly off the tunnel wall.
   */
  private constrainToPassableTiles(
    ant: Ant,
    prevX: number,
    prevY: number,
    undergroundWorld: UndergroundWorld,
    rng: RandomFn
  ): void {
    const tileSize = undergroundWorld.tileSize;
    const nx = Math.floor(ant.x / tileSize);
    const ny = Math.floor(ant.y / tileSize);

    if (undergroundWorld.isPassable(nx, ny)) {
      return;
    }

    const prevGx = Math.floor(prevX / tileSize);
    const prevGy = Math.floor(prevY / tileSize);

    // Axis sliding keeps motion smooth along narrow horizontal/vertical tunnels
    if (undergroundWorld.isPassable(nx, prevGy)) {
      ant.y = prevY;
      ant.vy *= UNDERGROUND_CONFIG.WALL_BOUNCE_FACTOR;
      ant.targetVy = 0;
      return;
    }
    if (undergroundWorld.isPassable(prevGx, ny)) {
      ant.x = prevX;
      ant.vx *= UNDERGROUND_CONFIG.WALL_BOUNCE_FACTOR;
      ant.targetVx = 0;
      return;
    }

    if (undergroundWorld.isPassable(prevGx, prevGy)) {
      ant.x = prevX;
      ant.y = prevY;
      // Pick a fresh passable direction on wall bump instead of stalling
      if (undergroundWorld.pickPassableNeighbor(prevGx, prevGy, rng, this.scratchCoord)) {
        const wx = this.scratchCoord.x * tileSize + tileSize * 0.5;
        const wy = this.scratchCoord.y * tileSize + tileSize * 0.5;
        const dx = wx - ant.x;
        const dy = wy - ant.y;
        const len = Math.hypot(dx, dy);
        if (len > 0.001) {
          const speed = Math.max(
            UNDERGROUND_CONFIG.WALL_REDIRECT_MIN_SPEED,
            Math.hypot(ant.vx, ant.vy)
          );
          ant.vx = (dx / len) * speed * 0.5;
          ant.vy = (dy / len) * speed * 0.5;
          ant.targetVx = (dx / len) * speed;
          ant.targetVy = (dy / len) * speed;
        }
      } else {
        ant.vx = 0;
        ant.vy = 0;
        ant.targetVx = 0;
        ant.targetVy = 0;
      }
      return;
    }

    // Fallback: snap to nearest passable tile
    if (undergroundWorld.findNearestPassableTile(nx, ny, this.scratchCoord)) {
      ant.x = this.scratchCoord.x * tileSize + tileSize * 0.5;
      ant.y = this.scratchCoord.y * tileSize + tileSize * 0.5;
      ant.vx = 0;
      ant.vy = 0;
      ant.targetVx = 0;
      ant.targetVy = 0;
    }
  }
}
