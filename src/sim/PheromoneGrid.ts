import { PheromoneType } from './PheromoneType';
import { PHEROMONE_CONFIG } from '../config/sim';

/**
 * PheromoneGrid manages pheromone storage and operations.
 * Uses sparse Map<cellIndex, strength> storage so huge worlds (e.g. 102400×76800
 * at 10px resolution = ~79M cells) use kilobytes instead of >1 GB of RAM, and
 * decay/diffusion/rendering scale with active trail cells rather than total map area.
 * Engine-agnostic - no Phaser imports.
 */
export class PheromoneGrid {
  private worldWidth: number;
  private worldHeight: number;
  private cellSize: number;
  private gridWidth: number;
  private gridHeight: number;

  // Separate sparse grid for each pheromone type (key = gridY * gridWidth + gridX)
  private grids: Map<PheromoneType, Map<number, number>>;

  // Reusable scratch maps for sparse diffusion (avoids per-frame allocations)
  private diffusionSums: Map<number, number>;
  private diffusionNext: Map<number, number>;

  /**
   * Create a new pheromone grid
   * @param worldWidth World width in pixels
   * @param worldHeight World height in pixels
   * @param cellSize Size of each grid cell in pixels
   */
  constructor(worldWidth: number, worldHeight: number, cellSize: number) {
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;
    this.cellSize = cellSize;

    // Calculate grid dimensions (round up to cover entire world)
    this.gridWidth = Math.ceil(worldWidth / cellSize);
    this.gridHeight = Math.ceil(worldHeight / cellSize);

    // Initialize sparse storage for each pheromone type
    this.grids = new Map();
    for (const type of Object.values(PheromoneType)) {
      this.grids.set(type, new Map<number, number>());
    }

    this.diffusionSums = new Map<number, number>();
    this.diffusionNext = new Map<number, number>();
  }

  /**
   * Deposit pheromone at a world position
   * @param x World X coordinate in pixels
   * @param y World Y coordinate in pixels
   * @param type Pheromone type to deposit
   * @param strength Strength of the deposit (will be added to existing value)
   */
  public deposit(x: number, y: number, type: PheromoneType, strength: number): void {
    if (strength <= 0) return;

    // Convert world coordinates to grid coordinates
    const gridX = Math.floor(x / this.cellSize);
    const gridY = Math.floor(y / this.cellSize);

    // Bounds check (also rejects NaN coordinates)
    if (!(gridX >= 0 && gridX < this.gridWidth && gridY >= 0 && gridY < this.gridHeight)) {
      return;
    }

    const grid = this.grids.get(type);
    if (!grid) return;

    const index = gridY * this.gridWidth + gridX;
    const current = grid.get(index) ?? 0;

    // Add strength to existing value (accumulate), capped at max strength
    const updated = Math.min(current + strength, PHEROMONE_CONFIG.MAX_STRENGTH);
    if (updated >= PHEROMONE_CONFIG.MIN_STRENGTH) {
      grid.set(index, updated);
    }
  }

  /**
   * Sample pheromone strength at a world position
   * @param x World X coordinate in pixels
   * @param y World Y coordinate in pixels
   * @param type Pheromone type to sample
   * @returns Pheromone strength at that position (0 if out of bounds or empty)
   */
  public sample(x: number, y: number, type: PheromoneType): number {
    // Convert world coordinates to grid coordinates
    const gridX = Math.floor(x / this.cellSize);
    const gridY = Math.floor(y / this.cellSize);

    // Bounds check (also rejects NaN coordinates)
    if (!(gridX >= 0 && gridX < this.gridWidth && gridY >= 0 && gridY < this.gridHeight)) {
      return 0;
    }

    const grid = this.grids.get(type);
    if (!grid) return 0;

    const index = gridY * this.gridWidth + gridX;
    return grid.get(index) ?? 0;
  }

  /**
   * Decay all active pheromones by a rate per second
   * @param deltaTime Time elapsed in seconds
   * @param decayRate Decay rate (0-1, proportion lost per second)
   * @param type Pheromone type to decay
   */
  public decay(deltaTime: number, decayRate: number, type: PheromoneType): void {
    const grid = this.grids.get(type);
    if (!grid || grid.size === 0) return;

    // Calculate decay multiplier (exponential decay)
    const decayMultiplier = (1 - decayRate) ** deltaTime;

    // Apply decay only to active cells
    for (const [index, value] of grid) {
      const next = value * decayMultiplier;
      if (next < PHEROMONE_CONFIG.MIN_STRENGTH) {
        grid.delete(index);
      } else {
        grid.set(index, next);
      }
    }
  }

  /**
   * Get the sparse map of active cells (cellIndex -> strength) for a pheromone type.
   * Used by renderer for fast O(active) visualization.
   */
  public getActiveCells(type: PheromoneType): ReadonlyMap<number, number> | undefined {
    return this.grids.get(type);
  }

  /**
   * Get grid dimensions
   */
  public getGridWidth(): number {
    return this.gridWidth;
  }

  public getGridHeight(): number {
    return this.gridHeight;
  }

  public getCellSize(): number {
    return this.cellSize;
  }

  public getWorldWidth(): number {
    return this.worldWidth;
  }

  public getWorldHeight(): number {
    return this.worldHeight;
  }

  /**
   * Diffuse pheromones across active cells and their 4 orthogonal neighbors.
   * Mathematically equivalent to dense 4-neighbor averaging, but runs in
   * O(active cells) instead of O(gridWidth * gridHeight).
   *
   * @param type Pheromone type to diffuse
   * @param diffusionRate Rate of diffusion (0-1). 0 = no diffusion, 1 = full averaging
   */
  public diffuse(type: PheromoneType, diffusionRate: number): void {
    const grid = this.grids.get(type);
    if (!grid || grid.size === 0 || diffusionRate <= 0) return;

    const sums = this.diffusionSums;
    const nextGrid = this.diffusionNext;
    sums.clear();
    nextGrid.clear();

    const gw = this.gridWidth;
    const gh = this.gridHeight;

    // Pass 1: scatter each active cell's contribution to itself and its 4 neighbors
    for (const [index, value] of grid) {
      const x = index % gw;
      const y = (index - x) / gw;

      sums.set(index, (sums.get(index) ?? 0) + value);

      if (y > 0) {
        const north = index - gw;
        sums.set(north, (sums.get(north) ?? 0) + value);
      }
      if (y < gh - 1) {
        const south = index + gw;
        sums.set(south, (sums.get(south) ?? 0) + value);
      }
      if (x > 0) {
        const west = index - 1;
        sums.set(west, (sums.get(west) ?? 0) + value);
      }
      if (x < gw - 1) {
        const east = index + 1;
        sums.set(east, (sums.get(east) ?? 0) + value);
      }
    }

    // Pass 2: compute blended average for every candidate cell
    const keepWeight = 1 - diffusionRate;
    for (const [index, sum] of sums) {
      const x = index % gw;
      const y = (index - x) / gw;

      let count = 1;
      if (y > 0) count++;
      if (y < gh - 1) count++;
      if (x > 0) count++;
      if (x < gw - 1) count++;

      const currentValue = grid.get(index) ?? 0;
      const average = sum / count;
      const nextValue = currentValue * keepWeight + average * diffusionRate;

      if (nextValue >= PHEROMONE_CONFIG.MIN_STRENGTH) {
        nextGrid.set(index, nextValue);
      }
    }

    // Swap maps to avoid copying or allocating a new Map
    this.grids.set(type, nextGrid);
    this.diffusionNext = grid;
    grid.clear();
  }

  /**
   * Clear all pheromones (useful for testing)
   */
  public clear(): void {
    for (const grid of this.grids.values()) {
      grid.clear();
    }
  }

  /**
   * Clear a specific pheromone type
   */
  public clearType(type: PheromoneType): void {
    const grid = this.grids.get(type);
    if (grid) {
      grid.clear();
    }
  }
}
