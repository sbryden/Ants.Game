import Phaser from 'phaser';
import type { FoodSource } from '../sim/FoodSource';
import { FOOD_CONFIG, THEME_CONFIG } from '../config';
import { Theme } from '../types/Theme';

/**
 * Renders a food source as a procedural circle with opacity based on remaining food amount.
 * Uses tan/brown colors to distinguish from ant pheromones.
 */
export class FoodSourceRenderer {
  private scene: Phaser.Scene;
  private graphics: Phaser.GameObjects.Graphics;
  private theme: Theme;

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.scene = scene;
    this.graphics = scene.add.graphics({ x: 0, y: 0 });
    this.theme = theme || THEME_CONFIG.default;
  }

  /**
   * Render all food sources in the world.
   * Clears and redraws each frame based on current food amounts.
   */
  render(foodSources: FoodSource[]): void {
    this.graphics.clear();

    if (!foodSources || foodSources.length === 0) {
      return;
    }

    const cam = this.scene.cameras.main;
    const zoom = Math.max(cam.zoom, 0.001);
    const minRadius = 3 / zoom; // Keep food spots readable (~3px radius) when zoomed far out
    const lineWidth = Math.max(3, 1.5 / zoom);

    for (const foodSource of foodSources) {
      // Calculate opacity based on remaining food (0 to 1)
      const foodPercentage = Math.min(foodSource.foodAmount / FOOD_CONFIG.INITIAL_FOOD_AMOUNT, 1.0);
      const alpha = Math.max(0.5, foodPercentage); // Minimum 50% opacity for visibility
      const renderRadius = Math.max(foodSource.radius, minRadius);

      // Draw border circle (slightly larger) - use theme colors
      this.graphics.lineStyle(lineWidth, this.theme.foodColors.border, alpha);
      this.graphics.strokeCircle(foodSource.x, foodSource.y, renderRadius + 1);

      // Draw filled circle
      this.graphics.fillStyle(this.theme.foodColors.food, alpha);
      this.graphics.fillCircle(foodSource.x, foodSource.y, renderRadius);
    }
  }

  /**
   * Get the graphics object for adding to display list.
   */
  getGraphics(): Phaser.GameObjects.Graphics {
    return this.graphics;
  }

  setVisible(visible: boolean): void {
    this.graphics.setVisible(visible);
  }

  /**
   * Destroy the graphics object when done.
   */
  destroy(): void {
    this.graphics.destroy();
  }
}
