import Phaser from 'phaser';
import { COLONY_RENDER_CONFIG, RENDER_CONFIG, THEME_CONFIG } from '../config';
import { Colony } from '../sim/Colony';
import { createSeededRandom } from '../sim/prng';
import { Theme } from '../types/Theme';

interface MoundGranule {
  ox: number;
  oy: number;
  r: number;
  isLight: boolean;
}

/**
 * ColonyRenderer renders procedural dirt-mound colony nests with excavated soil granules,
 * recessed crater rim shading, dark tunnel entrance, and a zoom-compensated locator ring.
 */
export class ColonyRenderer {
  private scene: Phaser.Scene;
  private graphics: Phaser.GameObjects.Graphics;
  private theme: Theme;
  private granuleCache: WeakMap<Colony, MoundGranule[]> = new WeakMap();

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.scene = scene;
    this.graphics = scene.add.graphics().setDepth(RENDER_CONFIG.COLONY_DEPTH);
    this.theme = theme || THEME_CONFIG.default;
  }

  /**
   * Set the rendering depth.
   */
  public setDepth(depth: number): void {
    this.graphics.setDepth(depth);
  }

  /**
   * Render all colonies to the screen.
   */
  public render(colonies: Colony[]): void {
    this.graphics.clear();

    for (const colony of colonies) {
      this.drawColony(colony);
    }
  }

  /**
   * Draw a single colony nest mound.
   */
  private drawColony(colony: Colony): void {
    const zoom = Math.max(this.scene.cameras.main.zoom, 0.001);
    const r = COLONY_RENDER_CONFIG.NEST_RADIUS;
    const isBlackWhite = this.theme.id === 'blackWhite';

    // 1. Soft outer apron shadow
    if (!isBlackWhite) {
      this.graphics.fillStyle(0x000000, 0.22);
      this.graphics.fillCircle(colony.x + 2.5, colony.y + 3, r * 1.18);
    }

    // 2. Outer excavated soil mound ring
    this.graphics.fillStyle(this.theme.colonyColors.border, 0.55);
    this.graphics.fillCircle(colony.x, colony.y, r * 1.16);

    // 3. Deterministic ring of excavated earth granules around the apron
    const granules = this.getOrCreateGranules(colony);
    for (const g of granules) {
      const color = g.isLight ? this.theme.colonyColors.nest : this.theme.colonyColors.border;
      this.graphics.fillStyle(color, g.isLight ? 0.85 : 0.72);
      this.graphics.fillCircle(colony.x + g.ox, colony.y + g.oy, g.r);
    }

    // 4. Main dirt mound fill
    this.graphics.fillStyle(this.theme.colonyColors.nest, 0.92);
    this.graphics.fillCircle(colony.x, colony.y, r);

    // 5. Subtle upper-left sunlit rim & lower-right shaded slope
    this.graphics.lineStyle(2, this.theme.colonyColors.border, 0.95);
    this.graphics.strokeCircle(colony.x, colony.y, r);

    if (!isBlackWhite) {
      this.graphics.fillStyle(0xffffff, 0.1);
      this.graphics.fillCircle(colony.x - r * 0.18, colony.y - r * 0.18, r * 0.62);
      this.graphics.fillStyle(0x000000, 0.14);
      this.graphics.fillCircle(colony.x + r * 0.12, colony.y + r * 0.12, r * 0.56);
    }

    // 6. Recessed dark crater rim + tunnel entrance
    const entranceR = r * COLONY_RENDER_CONFIG.ENTRANCE_RADIUS_MULTIPLIER;
    this.graphics.fillStyle(this.theme.colonyColors.border, 0.8);
    this.graphics.fillCircle(colony.x, colony.y, entranceR * 1.32);

    this.graphics.fillStyle(this.theme.colonyColors.entrance, 0.92);
    this.graphics.fillCircle(colony.x, colony.y, entranceR);

    // Subtle dark inner throat depth offset
    this.graphics.fillStyle(0x000000, 0.55);
    this.graphics.fillCircle(colony.x + entranceR * 0.14, colony.y + entranceR * 0.14, entranceR * 0.68);

    // 7. When zoomed far out, draw a screen-sized locator ring so the colony remains visible
    if (zoom < 0.25) {
      const markerRadius = Math.max(r, 8 / zoom);
      const ringWidth = 2 / zoom;
      this.graphics.lineStyle(ringWidth, this.theme.colonyColors.border, 0.85);
      this.graphics.strokeCircle(colony.x, colony.y, markerRadius);
      this.graphics.fillStyle(this.theme.colonyColors.nest, 0.85);
      this.graphics.fillCircle(colony.x, colony.y, 4 / zoom);
    }
  }

  private getOrCreateGranules(colony: Colony): MoundGranule[] {
    const cached = this.granuleCache.get(colony);
    if (cached) return cached;

    const rng = createSeededRandom(Math.round(colony.x * 17 + colony.y * 31) ^ 0x6e657374);
    const r = COLONY_RENDER_CONFIG.NEST_RADIUS;
    const count = 20;
    const granules: MoundGranule[] = [];

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      const dist = r * (0.94 + rng() * 0.38);
      granules.push({
        ox: Math.cos(angle) * dist,
        oy: Math.sin(angle) * dist,
        r: 1.3 + rng() * 2.1,
        isLight: rng() < 0.45,
      });
    }

    this.granuleCache.set(colony, granules);
    return granules;
  }

  public setVisible(visible: boolean): void {
    this.graphics.setVisible(visible);
  }

  /**
   * Clean up resources.
   */
  public destroy(): void {
    this.graphics.destroy();
  }
}
