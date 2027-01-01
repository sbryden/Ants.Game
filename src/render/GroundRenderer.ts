import Phaser from 'phaser';
import { RENDER_CONFIG, THEME_CONFIG } from '../config';
import { createSeededRandom } from '../sim/prng';
import { Theme } from '../types/Theme';

const TILE_SIZE = 512; // Power-of-2 for WebGL1 / iPad Safari REPEAT wrapping
let nextGroundTextureId = 0;

function hexToRgb(hex: number): [number, number, number] {
  return [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
}

function rgba(hex: number, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * GroundRenderer paints a seamless, world-locked procedural earth/loam texture.
 * Uses a single 512x512 CanvasTexture + TileSprite frustum-clamped to the active viewport
 * so rendering stays crisp and constant-cost across the 100x world.
 */
export class GroundRenderer {
  private scene: Phaser.Scene;
  private textureKey: string;
  private tileSprite: Phaser.GameObjects.TileSprite | null = null;
  private theme: Theme;

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.scene = scene;
    this.theme = theme || THEME_CONFIG.default;
    this.textureKey = `ground-tile-${this.theme.id}-${++nextGroundTextureId}`;

    const canvasTexture = scene.textures.createCanvas(this.textureKey, TILE_SIZE, TILE_SIZE);
    if (canvasTexture) {
      this.paintSeamlessTile(canvasTexture.context);
      canvasTexture.refresh();
      canvasTexture.setFilter(Phaser.Textures.FilterMode.LINEAR);

      this.tileSprite = scene.add
        .tileSprite(0, 0, TILE_SIZE, TILE_SIZE, this.textureKey)
        .setOrigin(0, 0)
        .setDepth(RENDER_CONFIG.GROUND_DEPTH);
    }
  }

  /**
   * Set the rendering depth of the ground tile layer.
   */
  public setDepth(depth: number): void {
    this.tileSprite?.setDepth(depth);
  }

  public setVisible(visible: boolean): void {
    this.tileSprite?.setVisible(visible);
  }

  /**
   * Align the TileSprite to the camera frustum clamped to [0, worldWidth] x [0, worldHeight].
   */
  public render(worldWidth: number, worldHeight: number): void {
    if (!this.tileSprite) {
      return;
    }

    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    const zoom = Math.max(cam.zoom, 0.001);
    const pad = 4 / zoom;

    const minX = Math.max(0, view.x - pad);
    const minY = Math.max(0, view.y - pad);
    const maxX = Math.min(worldWidth, view.x + view.width + pad);
    const maxY = Math.min(worldHeight, view.y + view.height + pad);

    const w = maxX - minX;
    const h = maxY - minY;
    if (w <= 0 || h <= 0 || zoom < 0.06) {
      this.tileSprite.setVisible(false);
      return;
    }

    // Keep TileSprite logical size permanently at TILE_SIZE x TILE_SIZE so Phaser never
    // reallocates its internal backing <canvas> when zooming out on the 100x map.
    this.tileSprite.setVisible(true);
    this.tileSprite.setPosition(minX, minY);
    this.tileSprite.setScale(w / TILE_SIZE, h / TILE_SIZE);
    this.tileSprite.setTileScale(TILE_SIZE / w, TILE_SIZE / h);
    this.tileSprite.setTilePosition(
      ((minX % TILE_SIZE) + TILE_SIZE) % TILE_SIZE,
      ((minY % TILE_SIZE) + TILE_SIZE) % TILE_SIZE
    );

    // Gently fade texture detail when zoomed far out to avoid moiré patterns
    let alpha = 1.0;
    if (zoom < 0.35) {
      const t = Math.max(0, Math.min(1, (zoom - 0.05) / (0.35 - 0.05)));
      alpha = 0.2 + 0.8 * t;
    }
    this.tileSprite.setAlpha(alpha);
  }

  /**
   * Draw a seamless tile using wrapped edge copies so no seams appear at tile boundaries.
   */
  private paintSeamlessTile(ctx: CanvasRenderingContext2D): void {
    const gc = this.theme.groundColors;
    const rng = createSeededRandom(0x414e5453);

    // Base fill
    ctx.fillStyle = rgba(gc.base, 1);
    ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

    const forWrappedOffsets = (
      x: number,
      y: number,
      margin: number,
      drawFn: (wx: number, wy: number) => void
    ) => {
      const oxList: number[] = [0];
      const oyList: number[] = [0];
      if (x - margin < 0) oxList.push(TILE_SIZE);
      if (x + margin > TILE_SIZE) oxList.push(-TILE_SIZE);
      if (y - margin < 0) oyList.push(TILE_SIZE);
      if (y + margin > TILE_SIZE) oyList.push(-TILE_SIZE);

      for (const ox of oxList) {
        for (const oy of oyList) {
          drawFn(x + ox, y + oy);
        }
      }
    };

    // 1. Soft organic earth/moss patches (~70)
    for (let i = 0; i < 70; i++) {
      const x = rng() * TILE_SIZE;
      const y = rng() * TILE_SIZE;
      const r = 22 + rng() * 43;
      const isLight = rng() < 0.5;
      const color = isLight ? gc.patchLight : gc.patchDark;
      const alpha = 0.18 + rng() * 0.14;

      forWrappedOffsets(x, y, r, (wx, wy) => {
        const grad = ctx.createRadialGradient(wx, wy, 0, wx, wy, r);
        grad.addColorStop(0, rgba(color, alpha));
        grad.addColorStop(0.55, rgba(color, alpha * 0.55));
        grad.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(wx, wy, r, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // 2. Tiny soil granules and sandy pebbles (~750)
    for (let i = 0; i < 750; i++) {
      const x = rng() * TILE_SIZE;
      const y = rng() * TILE_SIZE;
      const rx = 1 + rng() * 1.5;
      const ry = 0.8 + rng() * 1.2;
      const rot = rng() * Math.PI;
      const isLight = rng() < 0.48;
      const color = isLight ? gc.pebbleLight : gc.pebbleDark;
      const alpha = 0.18 + rng() * 0.22;
      ctx.fillStyle = rgba(color, alpha);

      forWrappedOffsets(x, y, rx + 2, (wx, wy) => {
        ctx.beginPath();
        ctx.ellipse(wx, wy, rx, ry, rot, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // 3. Subtle grass wisps / soil grain strokes (~110)
    ctx.strokeStyle = rgba(gc.tuft, gc.tuftAlpha);
    ctx.lineCap = 'round';
    for (let i = 0; i < 110; i++) {
      const x = rng() * TILE_SIZE;
      const y = rng() * TILE_SIZE;
      const blades = rng() < 0.5 ? 2 : 3;
      const baseAngle = rng() * Math.PI * 2;
      const lenBase = 3 + rng() * 4;
      const width = 0.8 + rng() * 0.6;
      const bladeOffsets: Array<{ dx: number; angle: number; len: number; bend: number }> = [];
      for (let b = 0; b < blades; b++) {
        bladeOffsets.push({
          dx: (b - (blades - 1) / 2) * 1.8,
          angle: baseAngle + (b - (blades - 1) / 2) * 0.45 + (rng() - 0.5) * 0.25,
          len: lenBase * (0.75 + rng() * 0.4),
          bend: (rng() - 0.5) * 3.0,
        });
      }

      ctx.lineWidth = width;
      forWrappedOffsets(x, y, lenBase + 4, (wx, wy) => {
        for (const bo of bladeOffsets) {
          const sx = wx + bo.dx;
          const sy = wy;
          const ex = sx + Math.cos(bo.angle) * bo.len;
          const ey = sy + Math.sin(bo.angle) * bo.len;
          const cx = (sx + ex) * 0.5 - Math.sin(bo.angle) * bo.bend;
          const cy = (sy + ey) * 0.5 + Math.cos(bo.angle) * bo.bend;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(cx, cy, ex, ey);
          ctx.stroke();
        }
      });
    }
  }

  /**
   * Release TileSprite and generated CanvasTexture.
   */
  public destroy(): void {
    this.tileSprite?.destroy();
    this.tileSprite = null;

    if (this.scene.textures.exists(this.textureKey)) {
      this.scene.textures.remove(this.textureKey);
    }
  }
}
