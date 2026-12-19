import Phaser from 'phaser';
import { PHEROMONE_CONFIG, RENDER_CONFIG, THEME_CONFIG } from '../config';
import { PheromoneGrid } from '../sim/PheromoneGrid';
import { PheromoneType } from '../sim/PheromoneType';
import { Theme } from '../types/Theme';

const MAX_TEXTURE_DIM = 512;
let nextTextureId = 0;

/**
 * PheromoneRenderer visualizes pheromone grids as heatmap overlays.
 * Uses a single frustum-culled CanvasTexture + ImageData buffer updated in O(active cells)
 * so rendering scales to 100× worlds at 60 FPS with a single GPU draw call.
 */
export class PheromoneRenderer {
  private scene: Phaser.Scene;
  private textureKey: string;
  private canvasTexture: Phaser.Textures.CanvasTexture | null;
  private image: Phaser.GameObjects.Image | null;
  private imageData: ImageData | null = null;
  private texWidth: number = 0;
  private texHeight: number = 0;
  private visible: boolean = false;
  private theme: Theme;

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.scene = scene;
    this.theme = theme || THEME_CONFIG.default;
    this.textureKey = `pheromone-heatmap-${++nextTextureId}`;

    this.canvasTexture = scene.textures.createCanvas(this.textureKey, 1, 1);
    if (this.canvasTexture) {
      this.canvasTexture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      this.image = scene.add
        .image(0, 0, this.textureKey)
        .setOrigin(0, 0)
        .setDepth(RENDER_CONFIG.PHEROMONE_DEPTH)
        .setVisible(false);
    } else {
      this.image = null;
    }
  }

  /**
   * Render pheromone grid as a frustum-culled heatmap overlay
   */
  public render(grid: PheromoneGrid): void {
    if (!this.visible || !this.canvasTexture || !this.image) {
      return;
    }

    const gridWidth = grid.getGridWidth();
    const gridHeight = grid.getGridHeight();
    const cellSize = grid.getCellSize();

    const worldView = this.scene.cameras.main.worldView;
    const startX = Math.max(0, Math.floor(worldView.x / cellSize));
    const startY = Math.max(0, Math.floor(worldView.y / cellSize));
    const endX = Math.min(gridWidth, Math.ceil((worldView.x + worldView.width) / cellSize));
    const endY = Math.min(gridHeight, Math.ceil((worldView.y + worldView.height) / cellSize));

    const cellsW = endX - startX;
    const cellsH = endY - startY;
    if (cellsW <= 0 || cellsH <= 0) {
      this.image.setVisible(false);
      return;
    }

    const texW = Math.min(cellsW, MAX_TEXTURE_DIM);
    const texH = Math.min(cellsH, MAX_TEXTURE_DIM);

    if (texW !== this.texWidth || texH !== this.texHeight || !this.imageData) {
      this.canvasTexture.setSize(texW, texH);
      this.imageData = this.canvasTexture.context.createImageData(texW, texH);
      this.texWidth = texW;
      this.texHeight = texH;
    }

    const pixels = this.imageData.data;
    pixels.fill(0);

    const scaleX = texW / cellsW;
    const scaleY = texH / cellsH;

    // Composite active cells in back-to-front layer order
    this.paintPheromoneType(
      grid,
      PheromoneType.NEST,
      gridWidth,
      startX,
      startY,
      endX,
      endY,
      texW,
      texH,
      scaleX,
      scaleY,
      this.theme.pheromoneColors.nest,
      pixels
    );
    this.paintPheromoneType(
      grid,
      PheromoneType.FOOD,
      gridWidth,
      startX,
      startY,
      endX,
      endY,
      texW,
      texH,
      scaleX,
      scaleY,
      this.theme.pheromoneColors.food,
      pixels
    );
    this.paintPheromoneType(
      grid,
      PheromoneType.DANGER,
      gridWidth,
      startX,
      startY,
      endX,
      endY,
      texW,
      texH,
      scaleX,
      scaleY,
      this.theme.pheromoneColors.danger,
      pixels
    );

    this.canvasTexture.context.putImageData(this.imageData, 0, 0);
    this.canvasTexture.refresh();

    this.image.setVisible(true);
    this.image.setPosition(startX * cellSize, startY * cellSize);
    this.image.setDisplaySize(cellsW * cellSize, cellsH * cellSize);
  }

  /**
   * Paint active visible cells of a pheromone type into the reusable RGBA pixel buffer.
   */
  private paintPheromoneType(
    grid: PheromoneGrid,
    type: PheromoneType,
    gridWidth: number,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    texW: number,
    texH: number,
    scaleX: number,
    scaleY: number,
    color: number,
    pixels: Uint8ClampedArray
  ): void {
    const activeCells = grid.getActiveCells(type);
    if (!activeCells || activeCells.size === 0) return;

    const r = (color >> 16) & 0xff;
    const g = (color >> 8) & 0xff;
    const b = color & 0xff;

    for (const [index, strength] of activeCells) {
      if (strength <= PHEROMONE_CONFIG.RENDER_THRESHOLD) continue;

      const x = index % gridWidth;
      const y = (index - x) / gridWidth;
      if (x < startX || x >= endX || y < startY || y >= endY) continue;

      const normalizedStrength = Math.min(strength / PHEROMONE_CONFIG.MAX_STRENGTH, 1.0);
      const opacity =
        normalizedStrength ** PHEROMONE_CONFIG.VISUALIZATION_POWER * PHEROMONE_CONFIG.MAX_OPACITY;
      const srcA = Math.min(1, Math.max(0, opacity));
      if (srcA <= 0) continue;

      const px = Math.min(texW - 1, Math.floor((x - startX) * scaleX));
      const py = Math.min(texH - 1, Math.floor((y - startY) * scaleY));
      const offset = (py * texW + px) * 4;

      const dstA = (pixels[offset + 3] ?? 0) / 255;
      if (dstA === 0) {
        pixels[offset] = r;
        pixels[offset + 1] = g;
        pixels[offset + 2] = b;
        pixels[offset + 3] = Math.round(srcA * 255);
      } else {
        // Porter-Duff source-over compositing for overlapping pheromone layers
        const outA = srcA + dstA * (1 - srcA);
        const invOutA = 1 / outA;
        pixels[offset] = Math.round((r * srcA + (pixels[offset] ?? 0) * dstA * (1 - srcA)) * invOutA);
        pixels[offset + 1] = Math.round(
          (g * srcA + (pixels[offset + 1] ?? 0) * dstA * (1 - srcA)) * invOutA
        );
        pixels[offset + 2] = Math.round(
          (b * srcA + (pixels[offset + 2] ?? 0) * dstA * (1 - srcA)) * invOutA
        );
        pixels[offset + 3] = Math.round(outA * 255);
      }
    }
  }

  /**
   * Toggle pheromone overlay visibility
   */
  public toggle(): void {
    this.setVisible(!this.visible);
  }

  /**
   * Set visibility explicitly
   */
  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.image?.setVisible(visible);
  }

  /**
   * Check if overlay is visible
   */
  public isVisible(): boolean {
    return this.visible;
  }

  /**
   * Clean up image and texture resources
   */
  public destroy(): void {
    this.image?.destroy();
    this.image = null;
    this.imageData = null;
    this.canvasTexture = null;
    if (this.scene.textures.exists(this.textureKey)) {
      this.scene.textures.remove(this.textureKey);
    }
  }
}
