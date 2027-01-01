import * as Phaser from 'phaser';
import { RENDER_CONFIG, THEME_CONFIG } from '../config';
import { Obstacle } from '../sim/Obstacle';
import { createSeededRandom } from '../sim/prng';
import { Theme } from '../types/Theme';

interface Point {
  x: number;
  y: number;
}

interface RockGeometry {
  outer: Point[];
  shadow: Point[];
  bevel: Point[];
  ridge: Point[];
  cracks: Point[][];
}

function hashObstacle(o: Obstacle): number {
  let h = 2166136261;
  h = Math.imul(h ^ Math.round(o.x * 13), 16777619);
  h = Math.imul(h ^ Math.round(o.y * 31), 16777619);
  h = Math.imul(h ^ Math.round(o.radius * 7), 16777619);
  return h >>> 0;
}

/**
 * ObstacleRenderer renders static circular obstacles as layered, faceted rocks.
 * Obstacle physics remain unchanged; geometry is deterministically generated once
 * per Obstacle instance and cached in a WeakMap for zero per-frame allocations.
 */
export class ObstacleRenderer {
  private scene: Phaser.Scene;
  private graphics: Phaser.GameObjects.Graphics;
  private theme: Theme;
  private geometryCache: WeakMap<Obstacle, RockGeometry> = new WeakMap();
  private scratchPoints: Point[] = [];

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.scene = scene;
    this.graphics = scene.add.graphics().setDepth(RENDER_CONFIG.OBSTACLE_DEPTH);
    this.theme = theme || THEME_CONFIG.default;
  }

  /**
   * Set the rendering depth.
   */
  public setDepth(depth: number): void {
    this.graphics.setDepth(depth);
  }

  public setVisible(visible: boolean): void {
    this.graphics.setVisible(visible);
  }

  /**
   * Render all visible obstacles as faceted rocks with drop shadows, bevels, ridges, and cracks.
   */
  public render(obstacles: Obstacle[]): void {
    this.graphics.clear();

    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    const zoom = Math.max(cam.zoom, 0.001);
    const minRadius = zoom < 0.15 ? 2 / zoom : 0;
    const strokeWidth = Math.max(1.4, Math.min(2.5, 1.1 / zoom));
    const rc = this.theme.rockColors;

    for (const obstacle of obstacles) {
      const r = Math.max(obstacle.radius, minRadius);
      if (
        obstacle.x + r * 1.25 < view.x ||
        obstacle.x - r * 1.15 > view.right ||
        obstacle.y + r * 1.25 < view.y ||
        obstacle.y - r * 1.15 > view.bottom
      ) {
        continue;
      }

      const geom = this.getOrCreateGeometry(obstacle);

      // Simplified scaled rock silhouette at far macro zoom (zero allocations)
      if (zoom < 0.15) {
        const scale = r / Math.max(obstacle.radius, 0.001);
        const outer = geom.outer;
        while (this.scratchPoints.length < outer.length) {
          this.scratchPoints.push({ x: 0, y: 0 });
        }
        const pts = this.scratchPoints;
        for (let j = 0; j < outer.length; j++) {
          const src = outer[j];
          const dst = pts[j];
          if (!src || !dst) continue;
          dst.x = obstacle.x + (src.x - obstacle.x) * scale;
          dst.y = obstacle.y + (src.y - obstacle.y) * scale;
        }
        this.graphics.fillStyle(rc.base, 1.0);
        this.fillPolygonSlice(pts, outer.length);
        this.graphics.lineStyle(strokeWidth, rc.outline, 1.0);
        this.strokePolygonSlice(pts, outer.length);
        continue;
      }

      // 1. Soft drop shadow offset down-right
      if (rc.dropShadowAlpha > 0) {
        this.graphics.fillStyle(0x000000, rc.dropShadowAlpha);
        this.graphics.fillPoints(geom.shadow, true);
      }

      // 2. Base faceted rock fill
      this.graphics.fillStyle(rc.base, 1.0);
      this.graphics.fillPoints(geom.outer, true);

      // 3. Shaded lower-right bevel facet
      this.graphics.fillStyle(rc.shadow, 0.78);
      this.graphics.fillPoints(geom.bevel, true);

      // 4. Sunlit upper-left ridge facet
      this.graphics.fillStyle(rc.highlight, 0.8);
      this.graphics.fillPoints(geom.ridge, true);

      // 5. Subtle interior crack lines when rock is large enough on screen
      if (obstacle.radius * zoom >= 6) {
        this.graphics.lineStyle(Math.max(0.8, strokeWidth * 0.6), rc.crack, 0.75);
        for (const line of geom.cracks) {
          const first = line[0];
          if (!first) continue;
          this.graphics.beginPath();
          this.graphics.moveTo(first.x, first.y);
          for (let k = 1; k < line.length; k++) {
            const pt = line[k];
            if (!pt) continue;
            this.graphics.lineTo(pt.x, pt.y);
          }
          this.graphics.strokePath();
        }
      }

      // 6. Crisp outer rock contour
      this.graphics.lineStyle(strokeWidth, rc.outline, 0.95);
      this.graphics.strokePoints(geom.outer, true);
    }
  }

  private fillPolygonSlice(pts: Point[], count: number): void {
    const first = pts[0];
    if (count < 3 || !first) return;
    this.graphics.beginPath();
    this.graphics.moveTo(first.x, first.y);
    for (let i = 1; i < count; i++) {
      const pt = pts[i];
      if (!pt) continue;
      this.graphics.lineTo(pt.x, pt.y);
    }
    this.graphics.closePath();
    this.graphics.fillPath();
  }

  private strokePolygonSlice(pts: Point[], count: number): void {
    const first = pts[0];
    if (count < 3 || !first) return;
    this.graphics.beginPath();
    this.graphics.moveTo(first.x, first.y);
    for (let i = 1; i < count; i++) {
      const pt = pts[i];
      if (!pt) continue;
      this.graphics.lineTo(pt.x, pt.y);
    }
    this.graphics.closePath();
    this.graphics.strokePath();
  }

  private getOrCreateGeometry(obstacle: Obstacle): RockGeometry {
    const cached = this.geometryCache.get(obstacle);
    if (cached) return cached;

    const rng = createSeededRandom(hashObstacle(obstacle));
    const cx = obstacle.x;
    const cy = obstacle.y;
    const r = obstacle.radius;
    const vertCount = 10 + Math.floor(rng() * 4); // 10–13 uneven vertices

    const outer: Point[] = [];
    const angleStep = (Math.PI * 2) / vertCount;
    let prevRadiusNorm = 0.94;

    for (let i = 0; i < vertCount; i++) {
      const jitter = (rng() - 0.5) * angleStep * 0.42;
      const angle = i * angleStep + jitter;
      // Occasional flat facet by slightly reusing previous vertex distance
      const rawNorm = 0.86 + rng() * 0.17;
      const rNorm = rng() < 0.25 ? prevRadiusNorm * 0.6 + rawNorm * 0.4 : rawNorm;
      prevRadiusNorm = rNorm;

      outer.push({
        x: cx + Math.cos(angle) * r * rNorm,
        y: cy + Math.sin(angle) * r * rNorm,
      });
    }

    // Drop shadow shifted down-right
    const shadow: Point[] = outer.map((p) => ({
      x: p.x + r * 0.12,
      y: p.y + r * 0.16,
    }));

    // Shaded lower-right bevel polygon (sorted by wrapped angle relative to +45 deg light axis)
    const bevelWithAngle: Array<{ pt: Point; relAngle: number }> = [];
    for (const p of outer) {
      const dx = p.x - cx;
      const dy = p.y - cy;
      // Dot with light direction (-1, -1); positive means shadow side (+1, +1)
      const shadowDot = dx * Math.SQRT1_2 + dy * Math.SQRT1_2;
      if (shadowDot >= -r * 0.12) {
        let rel = Math.atan2(dy, dx) - Math.PI / 4;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        bevelWithAngle.push({ pt: { x: p.x - dx * 0.04, y: p.y - dy * 0.04 }, relAngle: rel });
      }
    }
    bevelWithAngle.sort((a, b) => a.relAngle - b.relAngle);
    const bevel: Point[] = bevelWithAngle.map((item) => item.pt);
    if (bevel.length >= 3) {
      // Pull interior chord slightly toward the shadow center so it forms a clean angular facet
      bevel.push({ x: cx + r * 0.08, y: cy + r * 0.04 });
    } else {
      bevel.push(
        { x: cx + r * 0.1, y: cy + r * 0.1 },
        { x: cx + r * 0.7, y: cy + r * 0.2 },
        { x: cx + r * 0.2, y: cy + r * 0.7 }
      );
    }

    // Sunlit upper-left ridge polygon
    const ridgeCount = Math.max(5, Math.floor(vertCount * 0.55));
    const ridgeCx = cx - r * 0.15;
    const ridgeCy = cy - r * 0.15;
    const ridge: Point[] = [];
    for (let i = 0; i < ridgeCount; i++) {
      const angle = (i / ridgeCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      const rr = r * (0.28 + rng() * 0.22);
      ridge.push({
        x: ridgeCx + Math.cos(angle) * rr,
        y: ridgeCy + Math.sin(angle) * rr,
      });
    }

    // 1–2 short angular interior crack polylines
    const crackCount = rng() < 0.55 ? 2 : 1;
    const cracks: Point[][] = [];
    for (let c = 0; c < crackCount; c++) {
      const startAngle = rng() * Math.PI * 2;
      const startDist = r * (0.1 + rng() * 0.25);
      const sx = cx + Math.cos(startAngle) * startDist;
      const sy = cy + Math.sin(startAngle) * startDist;
      const dir = startAngle + Math.PI * (0.55 + rng() * 0.9);
      const len1 = r * (0.22 + rng() * 0.18);
      const mx = sx + Math.cos(dir) * len1;
      const my = sy + Math.sin(dir) * len1;
      const bendDir = dir + (rng() - 0.5) * 0.9;
      const len2 = r * (0.16 + rng() * 0.18);
      const ex = mx + Math.cos(bendDir) * len2;
      const ey = my + Math.sin(bendDir) * len2;
      cracks.push([
        { x: sx, y: sy },
        { x: mx, y: my },
        { x: ex, y: ey },
      ]);
    }

    const geom: RockGeometry = { outer, shadow, bevel, ridge, cracks };
    this.geometryCache.set(obstacle, geom);
    return geom;
  }

  /**
   * Clean up graphics resources.
   */
  public destroy(): void {
    this.graphics.destroy();
  }
}
