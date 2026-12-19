import { FOOD_CONFIG } from '../config/sim';

/**
 * FoodSource represents a food pile in the world that ants can harvest from
 * 
 * Food sources are depletable: as ants harvest, the foodAmount decreases
 * When fully depleted, the world spawns a new food source elsewhere
 */

export class FoodSource {
  public readonly id: string;
  public readonly x: number;
  public readonly y: number;
  public readonly radius: number;
  public foodAmount: number;

  constructor(
    id: string,
    x: number,
    y: number,
    foodAmount: number,
    radius: number
  ) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.foodAmount = foodAmount;
    this.radius = radius;
  }

  /**
   * Harvest food from this source
   * @param amount The amount of food to harvest
   * @returns The actual amount harvested (min of amount and available foodAmount)
   */
  public harvest(amount: number): number {
    const harvested = Math.min(amount, this.foodAmount);
    this.foodAmount -= harvested;
    return harvested;
  }

  /**
   * Check if this food source has been fully depleted
   */
  public isDepleted(): boolean {
    return this.foodAmount <= 0;
  }

  /**
   * Effective visual/collision radius that shrinks smoothly as food depletes
   * Matches FoodSourceRenderer coreScale formula.
   */
  public getEffectiveRadius(): number {
    if (this.foodAmount <= 0) {
      return 0;
    }
    const foodRatio = Math.max(0, Math.min(1, this.foodAmount / FOOD_CONFIG.INITIAL_FOOD_AMOUNT));
    return this.radius * (0.42 + 0.58 * Math.sqrt(foodRatio));
  }

  /**
   * Radius of the feeding ring around the outer edge of the food pile.
   */
  public getFeedingRingRadius(): number {
    return this.getEffectiveRadius() + FOOD_CONFIG.ANT_FEEDING_OFFSET;
  }

  /**
   * Maximum concurrent ants that fit around this food pile's perimeter.
   * Smaller or depleted food piles naturally support fewer simultaneous feeders.
   */
  public getMaxFeedingSlots(): number {
    if (this.isDepleted()) {
      return 0;
    }
    const circumference = 2 * Math.PI * this.getFeedingRingRadius();
    return Math.max(
      FOOD_CONFIG.MIN_FEEDING_SLOTS,
      Math.floor(circumference / FOOD_CONFIG.ANT_SLOT_ARC_SPACING)
    );
  }
}
