import Phaser from 'phaser';
import { PheromoneGrid } from '../sim/PheromoneGrid';
import { PheromoneType } from '../sim/PheromoneType';
import { PHEROMONE_CONFIG, RENDER_CONFIG, THEME_CONFIG } from '../config';
import { Theme } from '../types/Theme';

/**
 * PheromoneRenderer visualizes pheromone grids as heatmap overlays
 * Uses Phaser.Graphics for procedural rendering
 * Food = red gradient, Nest = blue gradient, Danger = yellow gradient
 */
export class PheromoneRenderer {
  private scene: Phaser.Scene;
  private graphics: Phaser.GameObjects.Graphics;
  private visible: boolean;
  private theme: Theme;

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.scene = scene;
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(RENDER_CONFIG.PHEROMONE_DEPTH);
    this.visible = false;
    this.graphics.setVisible(false);
    this.theme = theme || THEME_CONFIG.default;
  }

  /**
   * Render pheromone grid as a heatmap overlay
   * @param grid The pheromone grid to visualize
   */
  public render(grid: PheromoneGrid): void {
    if (!this.visible) {
      return;
    }

    this.graphics.clear();

    const gridWidth = grid.getGridWidth();
    const gridHeight = grid.getGridHeight();
    const cellSize = grid.getCellSize();

    // Render each pheromone type with theme colors
    this.renderPheromoneType(grid, PheromoneType.NEST, gridWidth, gridHeight, cellSize, this.theme.pheromoneColors.nest);
    this.renderPheromoneType(grid, PheromoneType.FOOD, gridWidth, gridHeight, cellSize, this.theme.pheromoneColors.food);
    this.renderPheromoneType(grid, PheromoneType.DANGER, gridWidth, gridHeight, cellSize, this.theme.pheromoneColors.danger);
  }

  /**
   * Render a specific pheromone type as a heatmap
   */
  private renderPheromoneType(
    grid: PheromoneGrid,
    type: PheromoneType,
    gridWidth: number,
    gridHeight: number,
    cellSize: number,
    color: number
  ): void {
    const activeCells = grid.getActiveCells(type);
    if (!activeCells || activeCells.size === 0) return;

    // Extract RGB components from hex color once (avoid per-cell work)
    const r = (color >> 16) & 0xff;
    const g = (color >> 8) & 0xff;
    const b = color & 0xff;
    const rgbaColor = Phaser.Display.Color.GetColor(r, g, b);

    // Viewport culling bounds in grid coordinates
    const cam = this.scene.cameras.main;
    const worldView = cam.worldView;
    const startX = Math.max(0, Math.floor(worldView.x / cellSize));
    const startY = Math.max(0, Math.floor(worldView.y / cellSize));
    const endX = Math.min(gridWidth, Math.ceil((worldView.x + worldView.width) / cellSize));
    const endY = Math.min(gridHeight, Math.ceil((worldView.y + worldView.height) / cellSize));

    // Keep trails subtly visible even when zoomed far out (at least ~2 screen px)
    const drawSize = Math.max(cellSize, 2 / Math.max(cam.zoom, 0.001));
    const drawOffset = (drawSize - cellSize) * 0.5;

    // Iterate only over active cells (O(active) instead of O(gridWidth * gridHeight))
    for (const [index, strength] of activeCells) {
      if (strength <= PHEROMONE_CONFIG.RENDER_THRESHOLD) continue;

      const x = index % gridWidth;
      const y = (index - x) / gridWidth;

      if (x < startX || x >= endX || y < startY || y >= endY) continue;

      // Normalize strength to 0-1 range using configured max strength
      const normalizedStrength = Math.min(strength / PHEROMONE_CONFIG.MAX_STRENGTH, 1.0);

      // Use configured power curve for better visual perception
      const opacity = Math.pow(normalizedStrength, PHEROMONE_CONFIG.VISUALIZATION_POWER) * PHEROMONE_CONFIG.MAX_OPACITY;

      // Calculate pixel position
      const pixelX = x * cellSize - drawOffset;
      const pixelY = y * cellSize - drawOffset;

      this.graphics.fillStyle(rgbaColor, opacity);
      this.graphics.fillRect(pixelX, pixelY, drawSize, drawSize);
    }
  }

  /**
   * Toggle pheromone overlay visibility
   */
  public toggle(): void {
    this.visible = !this.visible;
    this.graphics.setVisible(this.visible);
    
    if (!this.visible) {
      this.graphics.clear();
    }
  }

  /**
   * Set visibility explicitly
   */
  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.graphics.setVisible(visible);
    
    if (!visible) {
      this.graphics.clear();
    }
  }

  /**
   * Check if overlay is visible
   */
  public isVisible(): boolean {
    return this.visible;
  }

  /**
   * Clean up resources
   */
  public destroy(): void {
    this.graphics.destroy();
  }
}
