import { ENERGY_CONFIG, MOVEMENT_CONFIG } from '../config/sim';
import { Ant } from '../sim/Ant';
import { AntState } from '../sim/AntState';
import { MovementConfig } from '../sim/behaviors/antBehaviors';
import { Colony } from '../sim/Colony';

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
   * Compute energy- and trait-adjusted movement config using a reusable scratch object.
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

    this.scratchMovementConfig.speed =
      this.baseMovementConfig.speed * energyMultiplier * ant.traits.movementSpeed;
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
