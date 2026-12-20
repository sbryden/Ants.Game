import Phaser from 'phaser';
import { Colony } from '../sim/Colony';
import { COLONY_RENDER_CONFIG, THEME_CONFIG } from '../config';
import { Theme } from '../types/Theme';

/**
 * ColonyRenderer handles procedural rendering of colony nests
 * Purely visual - no game logic here
 * Renders colonies as distinct markers to show home locations
 */
export class ColonyRenderer {
  private scene: Phaser.Scene;
  private graphics: Phaser.GameObjects.Graphics;
  private theme: Theme;

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.scene = scene;
    this.graphics = scene.add.graphics();
    this.theme = theme || THEME_CONFIG.default;
  }

  /**
   * Set the rendering depth
   */
  public setDepth(depth: number): void {
    this.graphics.setDepth(depth);
  }

  /**
   * Render all colonies to the screen
   * Called each frame from the update loop
   */
  public render(colonies: Colony[]): void {
    // Clear previous frame
    this.graphics.clear();

    for (const colony of colonies) {
      this.drawColony(colony);
    }
  }

  /**
   * Draw a single colony nest
   * Simple circle marker for MVP; adds a subtle zoom-compensated ring when zoomed far out
   */
  private drawColony(colony: Colony): void {
    const zoom = Math.max(this.scene.cameras.main.zoom, 0.001);

    // Draw nest base (filled circle) - use theme colors
    this.graphics.fillStyle(this.theme.colonyColors.nest, COLONY_RENDER_CONFIG.NEST_OPACITY);
    this.graphics.fillCircle(colony.x, colony.y, COLONY_RENDER_CONFIG.NEST_RADIUS);

    // Draw nest border
    this.graphics.lineStyle(COLONY_RENDER_CONFIG.NEST_BORDER_WIDTH, this.theme.colonyColors.border, 1);
    this.graphics.strokeCircle(colony.x, colony.y, COLONY_RENDER_CONFIG.NEST_RADIUS);

    // Optional: Draw entrance (small inner circle for detail)
    this.graphics.fillStyle(this.theme.colonyColors.entrance, COLONY_RENDER_CONFIG.ENTRANCE_OPACITY);
    this.graphics.fillCircle(colony.x, colony.y, COLONY_RENDER_CONFIG.NEST_RADIUS * COLONY_RENDER_CONFIG.ENTRANCE_RADIUS_MULTIPLIER);

    // When zoomed far out, draw a subtle screen-sized locator ring so the colony remains visible
    if (zoom < 0.25) {
      const markerRadius = Math.max(COLONY_RENDER_CONFIG.NEST_RADIUS, 8 / zoom);
      const ringWidth = 2 / zoom;
      this.graphics.lineStyle(ringWidth, this.theme.colonyColors.border, 0.85);
      this.graphics.strokeCircle(colony.x, colony.y, markerRadius);
      this.graphics.fillStyle(this.theme.colonyColors.nest, 0.85);
      this.graphics.fillCircle(colony.x, colony.y, 4 / zoom);
    }

    // TODO: Future phases could add nest structure visualization
    // TODO: Show resource count or colony health as visual indicator
  }

  public setVisible(visible: boolean): void {
    this.graphics.setVisible(visible);
  }

  /**
   * Clean up resources
   */
  public destroy(): void {
    this.graphics.destroy();
  }
}
