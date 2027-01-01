import { UNDERGROUND_CONFIG } from '../config/sim';

/**
 * Egg - first stage of the ant brood lifecycle.
 * Hatches into larvae in Phase 8 (Full Brood Lifecycle).
 * Engine-agnostic data structure.
 */
export class Egg {
  public id: number;
  public x: number;
  public y: number;
  public colonyId: number;

  /** Age of the egg in seconds */
  public age: number = 0;

  /** Hatch duration placeholder for Phase 8 */
  public readonly hatchTime: number = UNDERGROUND_CONFIG.EGG_HATCH_TIME;

  constructor(id: number, x: number, y: number, colonyId: number) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.colonyId = colonyId;
  }

  /** Advance egg age */
  public update(deltaTime: number): void {
    this.age += deltaTime;
  }

  /** Hatching is implemented in Phase 8 */
  public isReadyToHatch(): boolean {
    return false;
  }
}
