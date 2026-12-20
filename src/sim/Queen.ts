import { UNDERGROUND_CONFIG } from '../config/sim';

/**
 * Queen - the colony's stationary reproduction center in the underground chamber.
 * Engine-agnostic data structure.
 */
export class Queen {
  public id: number;
  public x: number;
  public y: number;
  public colonyId: number;

  /** Food stored for egg production */
  public foodReserve: number = UNDERGROUND_CONFIG.QUEEN_INITIAL_FOOD;

  /** Time elapsed since the last egg was laid (seconds) */
  public timeSinceLastEgg: number = 0;

  /** Cumulative number of eggs laid by this queen */
  public totalEggsLaid: number = 0;

  constructor(id: number, x: number, y: number, colonyId: number) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.colonyId = colonyId;
  }

  /**
   * True when the queen has enough food reserve to produce an egg.
   */
  public canLayEgg(): boolean {
    return this.foodReserve >= UNDERGROUND_CONFIG.QUEEN_FOOD_PER_EGG;
  }

  /**
   * True when the queen's reserve is below the low-food threshold.
   */
  public needsFood(): boolean {
    return this.foodReserve < UNDERGROUND_CONFIG.QUEEN_LOW_FOOD_THRESHOLD;
  }

  /**
   * Consume food reserve and reset egg timer if possible.
   */
  public layEgg(): boolean {
    if (!this.canLayEgg()) {
      return false;
    }
    this.foodReserve -= UNDERGROUND_CONFIG.QUEEN_FOOD_PER_EGG;
    this.timeSinceLastEgg = 0;
    this.totalEggsLaid++;
    return true;
  }

  /**
   * Deliver food to the queen from colony storage, capped at QUEEN_MAX_FOOD.
   */
  public feed(amount: number): void {
    if (amount <= 0) return;
    this.foodReserve = Math.min(UNDERGROUND_CONFIG.QUEEN_MAX_FOOD, this.foodReserve + amount);
  }
}
