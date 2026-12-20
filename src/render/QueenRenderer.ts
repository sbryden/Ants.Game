import Phaser from 'phaser';
import { THEME_CONFIG, UNDERGROUND_CONFIG, UNDERGROUND_RENDER_CONFIG } from '../config';
import { Queen } from '../sim/Queen';
import { Theme } from '../types/Theme';

/**
 * QueenRenderer handles read-only procedural rendering of the colony queen.
 * Theme-aware across all 3 themes with clean destroy().
 */
export class QueenRenderer {
  private graphics: Phaser.GameObjects.Graphics;
  private theme: Theme;

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.theme = theme || THEME_CONFIG.default;
    this.graphics = scene.add
      .graphics()
      .setDepth(UNDERGROUND_RENDER_CONFIG.QUEEN_DEPTH)
      .setVisible(false);
  }

  public setDepth(depth: number): void {
    this.graphics.setDepth(depth);
  }

  public setVisible(visible: boolean): void {
    this.graphics.setVisible(visible);
  }

  public render(queen: Queen | null): void {
    this.graphics.clear();
    if (!queen) return;

    const r = UNDERGROUND_RENDER_CONFIG.QUEEN_RADIUS;
    const bodyColor = this.theme.undergroundColors.queenBody;
    const accentColor = this.theme.undergroundColors.queenAccent;

    // Subtle reserve status ring
    const reserveRatio = Math.max(0, Math.min(1, queen.foodReserve / UNDERGROUND_CONFIG.QUEEN_MAX_FOOD));
    this.graphics.lineStyle(1.5, accentColor, 0.35 + reserveRatio * 0.5);
    this.graphics.strokeCircle(queen.x, queen.y, r + 4);

    // Gaster (large segmented abdomen)
    this.graphics.fillStyle(bodyColor, 1.0);
    this.graphics.fillEllipse(queen.x - r * 0.9, queen.y, r * 1.9, r * 1.25);

    // Thorax
    this.graphics.fillStyle(bodyColor, 0.92);
    this.graphics.fillCircle(queen.x + r * 0.15, queen.y, r * 0.72);

    // Head
    this.graphics.fillStyle(accentColor, 0.95);
    this.graphics.fillCircle(queen.x + r * 0.9, queen.y, r * 0.45);
  }

  public destroy(): void {
    this.graphics.destroy();
  }
}
