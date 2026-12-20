import * as Phaser from 'phaser';
import { Obstacle } from '../sim/Obstacle';
import { THEME_CONFIG } from '../config';
import { Theme } from '../types/Theme';

/**
 * ObstacleRenderer handles visualization of static obstacles.
 * Uses procedural graphics to draw circles representing obstacles.
 */
export class ObstacleRenderer {
  private scene: Phaser.Scene;
  private graphics: Phaser.GameObjects.Graphics;
  private theme: Theme;

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.scene = scene;
    this.graphics = scene.add.graphics();
    this.theme = theme || THEME_CONFIG.default;
  }

  /**
   * Render all obstacles visible in the current camera view.
   * Obstacles are drawn as filled circles with theme colors.
   */
  public render(obstacles: Obstacle[]): void {
    this.graphics.clear();

    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    const zoom = Math.max(cam.zoom, 0.001);
    const minRadius = zoom < 0.15 ? 2 / zoom : 0;
    const strokeWidth = Math.max(2, 1 / zoom);

    for (const obstacle of obstacles) {
      const r = Math.max(obstacle.radius, minRadius);
      if (
        obstacle.x + r < view.x ||
        obstacle.x - r > view.right ||
        obstacle.y + r < view.y ||
        obstacle.y - r > view.bottom
      ) {
        continue;
      }

      // Use theme color for obstacles
      this.graphics.fillStyle(this.theme.obstacleColor, 1.0);
      this.graphics.fillCircle(obstacle.x, obstacle.y, r);

      // Theme-aware outline so obstacles stay legible on dark backgrounds too
      const outlineColor = this.theme.id === 'blackWhite' ? 0xffffff : 0x000000;
      this.graphics.lineStyle(strokeWidth, outlineColor, 1.0);
      this.graphics.strokeCircle(obstacle.x, obstacle.y, r);
    }
  }

  public setVisible(visible: boolean): void {
    this.graphics.setVisible(visible);
  }

  /**
   * Clean up graphics resources
   */
  public destroy(): void {
    this.graphics.destroy();
  }
}
