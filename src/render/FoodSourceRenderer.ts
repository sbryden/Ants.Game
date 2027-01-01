import Phaser from 'phaser';
import { FOOD_CONFIG, RENDER_CONFIG, THEME_CONFIG } from '../config';
import type { FoodSource } from '../sim/FoodSource';
import { createSeededRandom } from '../sim/prng';
import { Theme } from '../types/Theme';

interface BlobLobe {
  ox: number; // normalized offset relative to radius
  oy: number;
  r: number; // normalized radius relative to radius
}

interface FoodMorsel {
  angle: number;
  distNorm: number;
  radiusNorm: number;
  threshold: number; // disappears when foodRatio falls below this
}

interface FoodBlobSpec {
  phase: number;
  lobes: BlobLobe[];
  morsels: FoodMorsel[];
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

/**
 * FoodSourceRenderer renders food piles as dynamic, organic, coalesced blobs
 * with outer morsels that disappear from the outside in as ants harvest the pile.
 */
export class FoodSourceRenderer {
  private scene: Phaser.Scene;
  private graphics: Phaser.GameObjects.Graphics;
  private theme: Theme;
  private specCache: Map<string, FoodBlobSpec> = new Map();

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.scene = scene;
    this.graphics = scene.add.graphics({ x: 0, y: 0 }).setDepth(RENDER_CONFIG.FOOD_DEPTH);
    this.theme = theme || THEME_CONFIG.default;
  }

  /**
   * Set the rendering depth.
   */
  public setDepth(depth: number): void {
    this.graphics.setDepth(depth);
  }

  /**
   * Render all visible food sources in the world.
   */
  public render(foodSources: FoodSource[], timeSec?: number): void {
    this.graphics.clear();

    if (!foodSources || foodSources.length === 0) {
      return;
    }

    const nowSec = timeSec ?? this.scene.time.now / 1000;
    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    const zoom = Math.max(cam.zoom, 0.001);
    const fc = this.theme.foodColors;
    const isBlackWhite = this.theme.id === 'blackWhite';

    const minMacroRadius = 3 / zoom;
    const borderWidth = Math.max(1.6, Math.min(3.0, 1.2 / zoom));

    for (const foodSource of foodSources) {
      const maxExtent = Math.max(foodSource.radius * 1.35, minMacroRadius * 1.4);

      if (
        foodSource.x + maxExtent < view.x ||
        foodSource.x - maxExtent > view.right ||
        foodSource.y + maxExtent < view.y ||
        foodSource.y - maxExtent > view.bottom
      ) {
        continue;
      }

      const foodRatio = Math.max(
        0,
        Math.min(1, foodSource.foodAmount / FOOD_CONFIG.INITIAL_FOOD_AMOUNT)
      );
      if (foodRatio <= 0) continue;

      // Clean zoom-compensated organic marker when zoomed far out
      if (zoom < 0.2) {
        const mr = Math.max(foodSource.radius, minMacroRadius);
        const macroBorder = Math.max(2, 1.4 / zoom);
        this.graphics.fillStyle(fc.border, 0.95);
        this.graphics.fillCircle(foodSource.x, foodSource.y, mr + macroBorder);
        this.graphics.fillStyle(fc.food, 0.95);
        this.graphics.fillCircle(foodSource.x, foodSource.y, mr);
        this.graphics.fillStyle(fc.highlight, 0.75);
        this.graphics.fillCircle(foodSource.x - mr * 0.25, foodSource.y - mr * 0.25, mr * 0.35);
        continue;
      }

      const spec = this.getOrCreateSpec(foodSource.id);
      const pulse = 1 + Math.sin(nowSec * 1.6 + spec.phase) * 0.015;
      const coreScale = (0.42 + 0.58 * Math.sqrt(foodRatio)) * pulse;
      const baseR = foodSource.radius;
      const cx = foodSource.x;
      const cy = foodSource.y;
      const shadowOx = baseR * 0.1 * coreScale;
      const shadowOy = baseR * 0.13 * coreScale;
      const bodyShadeOx = baseR * 0.05;
      const bodyShadeOy = baseR * 0.07;

      // 1. Soft ground shadow (skipped in blackWhite theme)
      if (!isBlackWhite) {
        this.graphics.fillStyle(0x000000, 0.22);
        for (const lobe of spec.lobes) {
          this.graphics.fillCircle(
            cx + lobe.ox * baseR * coreScale + shadowOx,
            cy + lobe.oy * baseR * coreScale + shadowOy,
            lobe.r * baseR * coreScale
          );
        }
        for (const mor of spec.morsels) {
          if (foodRatio < mor.threshold) continue;
          const dist = mor.distNorm * baseR * (0.65 + 0.35 * coreScale);
          this.graphics.fillCircle(
            cx + Math.cos(mor.angle) * dist + shadowOx * 0.8,
            cy + Math.sin(mor.angle) * dist + shadowOy * 0.8,
            mor.radiusNorm * baseR
          );
        }
      }

      // 2. Outer unified dark border silhouette pass
      this.graphics.fillStyle(fc.border, 1);
      for (const lobe of spec.lobes) {
        this.graphics.fillCircle(
          cx + lobe.ox * baseR * coreScale,
          cy + lobe.oy * baseR * coreScale,
          lobe.r * baseR * coreScale + borderWidth
        );
      }
      for (const mor of spec.morsels) {
        if (foodRatio < mor.threshold) continue;
        const dist = mor.distNorm * baseR * (0.65 + 0.35 * coreScale);
        this.graphics.fillCircle(
          cx + Math.cos(mor.angle) * dist,
          cy + Math.sin(mor.angle) * dist,
          mor.radiusNorm * baseR + borderWidth * 0.85
        );
      }

      // 3. Shaded lower body pass
      this.graphics.fillStyle(fc.shadow, 1);
      for (const lobe of spec.lobes) {
        this.graphics.fillCircle(
          cx + lobe.ox * baseR * coreScale,
          cy + lobe.oy * baseR * coreScale,
          lobe.r * baseR * coreScale
        );
      }
      for (const mor of spec.morsels) {
        if (foodRatio < mor.threshold) continue;
        const dist = mor.distNorm * baseR * (0.65 + 0.35 * coreScale);
        this.graphics.fillCircle(
          cx + Math.cos(mor.angle) * dist,
          cy + Math.sin(mor.angle) * dist,
          mor.radiusNorm * baseR
        );
      }

      // 4. Main plump food fill pass (slightly shifted upper-left to expose lower shadow rim)
      this.graphics.fillStyle(fc.food, 1);
      for (const lobe of spec.lobes) {
        const lr = lobe.r * baseR * coreScale;
        this.graphics.fillCircle(
          cx + lobe.ox * baseR * coreScale - bodyShadeOx * 0.5,
          cy + lobe.oy * baseR * coreScale - bodyShadeOy * 0.5,
          lr * 0.9
        );
      }
      this.graphics.fillStyle(fc.crumb, 1);
      for (const mor of spec.morsels) {
        if (foodRatio < mor.threshold) continue;
        const dist = mor.distNorm * baseR * (0.65 + 0.35 * coreScale);
        const mr = mor.radiusNorm * baseR;
        this.graphics.fillCircle(
          cx + Math.cos(mor.angle) * dist - bodyShadeOx * 0.25,
          cy + Math.sin(mor.angle) * dist - bodyShadeOy * 0.25,
          mr * 0.88
        );
      }

      // 5. Sunlit upper-left specular highlight specks
      this.graphics.fillStyle(fc.highlight, 0.65);
      for (const lobe of spec.lobes) {
        const lr = lobe.r * baseR * coreScale;
        this.graphics.fillCircle(
          cx + lobe.ox * baseR * coreScale - lr * 0.3,
          cy + lobe.oy * baseR * coreScale - lr * 0.32,
          lr * 0.28
        );
      }
      for (const mor of spec.morsels) {
        if (foodRatio < mor.threshold) continue;
        const dist = mor.distNorm * baseR * (0.65 + 0.35 * coreScale);
        const mr = mor.radiusNorm * baseR;
        this.graphics.fillCircle(
          cx + Math.cos(mor.angle) * dist - mr * 0.28,
          cy + Math.sin(mor.angle) * dist - mr * 0.28,
          mr * 0.3
        );
      }
    }

    // Prune depleted food specs lazily
    if (this.specCache.size > foodSources.length + 16) {
      const aliveIds = new Set<string>();
      for (const fs of foodSources) {
        aliveIds.add(fs.id);
      }
      for (const id of this.specCache.keys()) {
        if (!aliveIds.has(id)) {
          this.specCache.delete(id);
        }
      }
    }
  }

  private getOrCreateSpec(id: string): FoodBlobSpec {
    const cached = this.specCache.get(id);
    if (cached) return cached;

    const rng = createSeededRandom(hashString(id));
    const phase = rng() * Math.PI * 2;

    // 4–5 overlapping core lobes forming an organic, bumpy cluster
    const lobeCount = 4 + (rng() < 0.5 ? 1 : 0);
    const lobes: BlobLobe[] = [{ ox: 0, oy: 0, r: 0.66 + rng() * 0.1 }];
    for (let i = 1; i < lobeCount; i++) {
      const angle = ((i - 1) / (lobeCount - 1)) * Math.PI * 2 + (rng() - 0.5) * 0.7;
      const dist = 0.28 + rng() * 0.22;
      lobes.push({
        ox: Math.cos(angle) * dist,
        oy: Math.sin(angle) * dist,
        r: 0.42 + rng() * 0.2,
      });
    }

    // 7–11 distinct outer & inner food morsels disappearing from outside in
    const morselCount = 7 + Math.floor(rng() * 5);
    const rawMorsels: Array<{ angle: number; distNorm: number; radiusNorm: number }> = [];
    for (let i = 0; i < morselCount; i++) {
      const angle = (i / morselCount) * Math.PI * 2 + (rng() - 0.5) * 0.55;
      const distNorm = 0.62 + rng() * 0.42;
      const radiusNorm = 0.14 + rng() * 0.16;
      rawMorsels.push({ angle, distNorm, radiusNorm });
    }

    // Sort outer-first so outer morsels have higher depletion thresholds (0.15..0.92)
    rawMorsels.sort((a, b) => b.distNorm - a.distNorm);
    const morsels: FoodMorsel[] = rawMorsels.map((m, idx) => {
      const t = rawMorsels.length > 1 ? 1 - idx / (rawMorsels.length - 1) : 0.5;
      return {
        angle: m.angle,
        distNorm: m.distNorm,
        radiusNorm: m.radiusNorm,
        threshold: 0.15 + t * 0.77,
      };
    });

    const spec: FoodBlobSpec = { phase, lobes, morsels };
    this.specCache.set(id, spec);
    return spec;
  }

  /**
   * Get the graphics object for adding to display list.
   */
  public getGraphics(): Phaser.GameObjects.Graphics {
    return this.graphics;
  }

  setVisible(visible: boolean): void {
    this.graphics.setVisible(visible);
  }

  /**
   * Destroy the graphics object when done.
   */
  public destroy(): void {
    this.graphics.destroy();
    this.specCache.clear();
  }
}
