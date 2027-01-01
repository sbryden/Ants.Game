/**
 * Shared entrance connection point between surface (top-down) and underground (side-view).
 * Engine-agnostic plain data object.
 */
export interface Entrance {
  /** Surface-layer position (top-down world pixels) */
  surfaceX: number;
  surfaceY: number;

  /** Underground-layer position (side-view pixels) */
  undergroundX: number;
  undergroundY: number;

  /** Radius for proximity checks and rendering */
  radius: number;
}

export function createEntrance(
  surfaceX: number,
  surfaceY: number,
  undergroundX: number,
  undergroundY: number,
  radius: number = 12
): Entrance {
  return {
    surfaceX,
    surfaceY,
    undergroundX,
    undergroundY,
    radius,
  };
}
