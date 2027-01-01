import { ANT_CARRY_CONFIG, ENERGY_CONFIG, MOVEMENT_CONFIG } from '../config/sim';
import { Ant } from '../sim/Ant';
import { AntState } from '../sim/AntState';
import { MovementConfig } from '../sim/behaviors/antBehaviors';
import { Colony } from '../sim/Colony';
import { RandomFn } from '../sim/prng';

/**
 * MetabolismSystem manages per-ant energy consumption, colony feeding,
 * and energy/trait-adjusted movement speed using a reusable scratch MovementConfig.
 */
export class MetabolismSystem {
  private baseMovementConfig: MovementConfig;
  private scratchMovementConfig: MovementConfig;

  constructor() {
    this.baseMovementConfig = {
      speed: MOVEMENT_CONFIG.SPEED,
      changeDirectionInterval: MOVEMENT_CONFIG.CHANGE_DIRECTION_INTERVAL,
      turnSpeed: MOVEMENT_CONFIG.TURN_SPEED,
    };
    this.scratchMovementConfig = { ...this.baseMovementConfig };
  }

  /**
   * Return the unmodified baseline movement configuration.
   */
  public getBaseMovementConfig(): MovementConfig {
    return this.baseMovementConfig;
  }

  /**
   * Deduct activity- and trait-scaled energy for the current tick.
   */
  public applyEnergyConsumption(ant: Ant, deltaTime: number): void {
    const baseRate = this.getConsumptionRate(ant.state);
    const consumption = baseRate * ant.traits.energyEfficiency * deltaTime;
    ant.energy = Math.max(0, ant.energy - consumption);
    ant.lastEnergyConsumption = consumption;
  }

  /**
   * Modulate an ant's dynamic pace (occasional bursts, pauses, and steady cruising)
   * deterministically using the world PRNG.
   */
  public updateAntPace(ant: Ant, deltaTime: number, rng: RandomFn): void {
    ant.paceTimer -= deltaTime;
    if (ant.paceTimer <= 0) {
      const roll = rng();
      if (roll < MOVEMENT_CONFIG.PACE_SLOW_CHANCE) {
        ant.targetPaceFactor =
          MOVEMENT_CONFIG.PACE_SLOW_MIN +
          rng() * (MOVEMENT_CONFIG.PACE_SLOW_MAX - MOVEMENT_CONFIG.PACE_SLOW_MIN);
        ant.paceTimer = 0.35 + rng() * 0.45;
      } else if (roll < MOVEMENT_CONFIG.PACE_SLOW_CHANCE + MOVEMENT_CONFIG.PACE_FAST_CHANCE) {
        ant.targetPaceFactor =
          MOVEMENT_CONFIG.PACE_FAST_MIN +
          rng() * (MOVEMENT_CONFIG.PACE_FAST_MAX - MOVEMENT_CONFIG.PACE_FAST_MIN);
        ant.paceTimer = 0.7 + rng() * 0.9;
      } else {
        ant.targetPaceFactor =
          MOVEMENT_CONFIG.PACE_NORMAL_MIN +
          rng() * (MOVEMENT_CONFIG.PACE_NORMAL_MAX - MOVEMENT_CONFIG.PACE_NORMAL_MIN);
        ant.paceTimer =
          MOVEMENT_CONFIG.PACE_DURATION_MIN +
          rng() * (MOVEMENT_CONFIG.PACE_DURATION_MAX - MOVEMENT_CONFIG.PACE_DURATION_MIN);
      }
    }

    const lerp = Math.min(1, deltaTime * MOVEMENT_CONFIG.PACE_LERP_RATE);
    ant.paceFactor += (ant.targetPaceFactor - ant.paceFactor) * lerp;
  }

  /**
   * Compute energy-, trait-, individual stride-, pace-, and carry-load-adjusted movement config
   * using a reusable scratch object.
   */
  public getMovementConfigForAnt(ant: Ant): MovementConfig {
    const energyPercent = ant.energy / ENERGY_CONFIG.MAX_ENERGY;
    let energyMultiplier: number;

    if (energyPercent >= 0.8) {
      energyMultiplier = ENERGY_CONFIG.SPEED_MULTIPLIERS.WELL_FED;
    } else if (energyPercent >= 0.5) {
      energyMultiplier = ENERGY_CONFIG.SPEED_MULTIPLIERS.NORMAL;
    } else if (energyPercent >= 0.25) {
      energyMultiplier = ENERGY_CONFIG.SPEED_MULTIPLIERS.HUNGRY;
    } else {
      energyMultiplier = ENERGY_CONFIG.SPEED_MULTIPLIERS.STARVING;
    }

    const maxCap = Math.max(0.001, ANT_CARRY_CONFIG.MAX_CAPACITY * ant.traits.carryCapacity);
    const carryRatio = Math.min(1, ant.carriedFood / maxCap);
    const loadFactor = 1 - MOVEMENT_CONFIG.CARRY_LOAD_SPEED_PENALTY * carryRatio;

    this.scratchMovementConfig.speed =
      this.baseMovementConfig.speed *
      energyMultiplier *
      ant.traits.movementSpeed *
      ant.baseSpeedFactor *
      ant.paceFactor *
      loadFactor;
    this.scratchMovementConfig.changeDirectionInterval =
      this.baseMovementConfig.changeDirectionInterval;
    this.scratchMovementConfig.turnSpeed = this.baseMovementConfig.turnSpeed;

    return this.scratchMovementConfig;
  }

  /**
   * Refuel an idle ant from colony food storage without wasting food past max energy.
   */
  public handleEating(ant: Ant, colony: Colony, deltaTime: number): void {
    if (ant.energy >= ENERGY_CONFIG.MAX_ENERGY) {
      return;
    }

    const energyPerFoodUnit =
      ENERGY_CONFIG.EATING_RECOVERY_RATE / ENERGY_CONFIG.FOOD_CONSUMPTION_RATE;
    const energyNeeded = ENERGY_CONFIG.MAX_ENERGY - ant.energy;
    const foodNeeded = energyNeeded / energyPerFoodUnit;
    const maxFoodThisFrame = ENERGY_CONFIG.FOOD_CONSUMPTION_RATE * deltaTime;
    const foodToConsume = Math.min(foodNeeded, maxFoodThisFrame);
    const consumed = colony.consumeFood(foodToConsume);

    if (consumed > 0) {
      const energyGained = consumed * energyPerFoodUnit;
      ant.energy = Math.min(ENERGY_CONFIG.MAX_ENERGY, ant.energy + energyGained);
    }
  }

  private getConsumptionRate(state: AntState): number {
    return ENERGY_CONFIG.CONSUMPTION_RATES[state] ?? 0;
  }
}
