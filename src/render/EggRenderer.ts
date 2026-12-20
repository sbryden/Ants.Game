import Phaser from 'phaser';
import { THEME_CONFIG, UNDERGROUND_RENDER_CONFIG } from '../config';
import { Egg } from '../sim/Egg';
import { Theme } from '../types/Theme';

/**
 * EggRenderer handles read-only procedural rendering of ant eggs.
 * Theme-aware across all 3 themes with clean destroy().
 */
export class EggRenderer {
  private graphics: Phaser.GameObjects.Graphics;
  private theme: Theme;

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.theme = theme || THEME_CONFIG.default;
    this.graphics = scene.add
      .graphics()
      .setDepth(UNDERGROUND_RENDER_CONFIG.EGG_DEPTH)
      .setVisible(false);
  }

  public setDepth(depth: number): void {
    this.graphics.setDepth(depth);
  }

  public setVisible(visible: boolean): void {
    this.graphics.setVisible(visible);
  }

  public render(eggs: Egg[]): void {
    this.graphics.clear();
    if (eggs.length === 0) return;

    const r = UNDERGROUND_RENDER_CONFIG.EGG_RADIUS;
    const eggColor = this.theme.undergroundColors.egg;
    const borderColor = this.theme.undergroundColors.chamberBorder;

    for (let i = 0; i < eggs.length; i++) {
      const egg = eggs[i];
      if (!egg) continue;

      this.graphics.fillStyle(eggColor, 0.95);
      this.graphics.fillEllipse(egg.x, egg.y, r * 2.2, r * 1.4);

      this.graphics.lineStyle(0.75, borderColor, 0.7);
      this.graphics.strokeEllipse(egg.x, egg.y, r * 2.2, r * 1.4);
    }
  }

  public destroy(): void {
    this.graphics.destroy();
  }
}
