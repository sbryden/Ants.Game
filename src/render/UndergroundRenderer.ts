import Phaser from 'phaser';
import { THEME_CONFIG, UNDERGROUND_CONFIG, UNDERGROUND_RENDER_CONFIG } from '../config';
import { Ant } from '../sim/Ant';
import { AntState } from '../sim/AntState';
import { Colony } from '../sim/Colony';
import { ChamberRole, TileType } from '../sim/TileType';
import { UndergroundWorld } from '../sim/UndergroundWorld';
import { Theme } from '../types/Theme';

let nextTerrainTextureId = 0;

function hexToRgb(hex: number): [number, number, number] {
  return [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/**
 * Deterministic tile hash used strictly for subtle dirt grain shading (no Math.random).
 */
function tileGrain(x: number, y: number): number {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return (((h ^ (h >> 16)) >>> 0) % 17) - 8;
}

function writeRect(
  pixels: Uint8ClampedArray,
  texW: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number
): void {
  const xEnd = x0 + w;
  const yEnd = y0 + h;
  for (let py = y0; py < yEnd; py++) {
    let offset = (py * texW + x0) * 4;
    for (let px = x0; px < xEnd; px++) {
      pixels[offset] = r;
      pixels[offset + 1] = g;
      pixels[offset + 2] = b;
      pixels[offset + 3] = 255;
      offset += 4;
    }
  }
}

/**
 * UndergroundRenderer renders the side-view cross-section using a single dirty-flagged
 * CanvasTexture backed by a reusable ImageData pixel buffer (zero per-tile string or
 * fillRect allocations), plus a lightweight Phaser.Graphics overlay for food storage
 * piles and active digging progress rings.
 *
 * Strictly read-only — never mutates simulation state.
 */
export class UndergroundRenderer {
  private scene: Phaser.Scene;
  private theme: Theme;
  private textureKey: string;
  private canvasTexture: Phaser.Textures.CanvasTexture | null;
  private image: Phaser.GameObjects.Image | null;
  private imageData: ImageData | null = null;
  private overlayGraphics: Phaser.GameObjects.Graphics;
  private lastRenderedRevision: number = -1;
  private visible: boolean = false;

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.scene = scene;
    this.theme = theme || THEME_CONFIG.default;
    this.textureKey = `underground-terrain-${++nextTerrainTextureId}`;

    this.canvasTexture = scene.textures.createCanvas(this.textureKey, 1, 1);
    if (this.canvasTexture) {
      this.canvasTexture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      this.image = scene.add
        .image(0, 0, this.textureKey)
        .setOrigin(0, 0)
        .setDepth(UNDERGROUND_RENDER_CONFIG.TERRAIN_DEPTH)
        .setVisible(false);
    } else {
      this.image = null;
    }

    this.overlayGraphics = scene.add
      .graphics()
      .setDepth(UNDERGROUND_RENDER_CONFIG.OVERLAY_DEPTH)
      .setVisible(false);
  }

  public setDepth(depth: number): void {
    this.image?.setDepth(depth);
    this.overlayGraphics.setDepth(
      depth + (UNDERGROUND_RENDER_CONFIG.OVERLAY_DEPTH - UNDERGROUND_RENDER_CONFIG.TERRAIN_DEPTH)
    );
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.image?.setVisible(visible);
    this.overlayGraphics.setVisible(visible);
  }

  public isVisible(): boolean {
    return this.visible;
  }

  /**
   * Render terrain texture (only when revision changes) and dynamic overlays (food piles, digging).
   */
  public render(
    undergroundWorld: UndergroundWorld,
    colony: Colony | undefined,
    ants: Ant[]
  ): void {
    if (!this.visible) return;

    if (this.canvasTexture && this.image && undergroundWorld.revision !== this.lastRenderedRevision) {
      this.redrawTerrainTexture(undergroundWorld);
      this.lastRenderedRevision = undergroundWorld.revision;
    }

    this.renderOverlays(undergroundWorld, colony, ants);
  }

  private redrawTerrainTexture(world: UndergroundWorld): void {
    if (!this.canvasTexture || !this.image) return;

    const ppt = UNDERGROUND_RENDER_CONFIG.PIXELS_PER_TILE;
    const texW = world.width * ppt;
    const texH = world.height * ppt;

    if (
      this.canvasTexture.width !== texW ||
      this.canvasTexture.height !== texH ||
      !this.imageData
    ) {
      this.canvasTexture.setSize(texW, texH);
      this.imageData = this.canvasTexture.context.createImageData(texW, texH);
    }

    const pixels = this.imageData.data;
    const colors = this.theme.undergroundColors;
    const [dirtLR, dirtLG, dirtLB] = hexToRgb(colors.dirtLight);
    const [dirtDR, dirtDG, dirtDB] = hexToRgb(colors.dirtDark);
    const [skyR, skyG, skyB] = hexToRgb(colors.sky);
    const [grassR, grassG, grassB] = hexToRgb(colors.grass);
    const [tunnelR, tunnelG, tunnelB] = hexToRgb(colors.tunnel);
    const [chamberR, chamberG, chamberB] = hexToRgb(colors.chamber);
    const [storageR, storageG, storageB] = hexToRgb(colors.storageChamber);
    const [nurseryR, nurseryG, nurseryB] = hexToRgb(colors.nurseryChamber);
    const [borderR, borderG, borderB] = hexToRgb(colors.chamberBorder);
    const [entR, entG, entB] = hexToRgb(colors.entrance);

    const skyRows = UNDERGROUND_CONFIG.SURFACE_SKY_ROWS;
    const soilDepthSpan = Math.max(1, world.height - skyRows);
    const grassCrustH = Math.max(2, Math.floor(ppt * 0.45));

    for (let y = 0; y < world.height; y++) {
      const py = y * ppt;
      const depthT = Math.max(0, Math.min(1, (y - skyRows) / soilDepthSpan));

      for (let x = 0; x < world.width; x++) {
        const px = x * ppt;
        const tile = world.getTile(x, y);

        switch (tile) {
          case TileType.SKY:
            writeRect(pixels, texW, px, py, ppt, ppt, skyR, skyG, skyB);
            break;

          case TileType.DIRT: {
            const grain = tileGrain(x, y);
            const r = Math.max(0, Math.min(255, lerpChannel(dirtLR, dirtDR, depthT) + grain));
            const g = Math.max(0, Math.min(255, lerpChannel(dirtLG, dirtDG, depthT) + grain));
            const b = Math.max(0, Math.min(255, lerpChannel(dirtLB, dirtDB, depthT) + grain));
            writeRect(pixels, texW, px, py, ppt, ppt, r, g, b);

            if (y === skyRows) {
              writeRect(pixels, texW, px, py, ppt, grassCrustH, grassR, grassG, grassB);
            }
            break;
          }

          case TileType.TUNNEL:
            writeRect(pixels, texW, px, py, ppt, ppt, tunnelR, tunnelG, tunnelB);
            break;

          case TileType.CHAMBER: {
            const role = world.getChamberRole(x, y);
            if (role === ChamberRole.STORAGE) {
              writeRect(pixels, texW, px, py, ppt, ppt, storageR, storageG, storageB);
            } else if (role === ChamberRole.NURSERY) {
              writeRect(pixels, texW, px, py, ppt, ppt, nurseryR, nurseryG, nurseryB);
            } else {
              writeRect(pixels, texW, px, py, ppt, ppt, chamberR, chamberG, chamberB);
            }

            // Subtle wall rim on chamber edges bordering dirt
            if (world.getTile(x, y - 1) === TileType.DIRT) {
              writeRect(pixels, texW, px, py, ppt, 1, borderR, borderG, borderB);
            }
            if (world.getTile(x, y + 1) === TileType.DIRT) {
              writeRect(pixels, texW, px, py + ppt - 1, ppt, 1, borderR, borderG, borderB);
            }
            if (world.getTile(x - 1, y) === TileType.DIRT) {
              writeRect(pixels, texW, px, py, 1, ppt, borderR, borderG, borderB);
            }
            if (world.getTile(x + 1, y) === TileType.DIRT) {
              writeRect(pixels, texW, px + ppt - 1, py, 1, ppt, borderR, borderG, borderB);
            }
            break;
          }

          case TileType.ENTRANCE:
            // Match adjacent dirt row's top grass crust + dark tunnel throat
            writeRect(pixels, texW, px, py, ppt, ppt, dirtLR, dirtLG, dirtLB);
            writeRect(pixels, texW, px, py, ppt, grassCrustH, grassR, grassG, grassB);
            writeRect(pixels, texW, px + 1, py, Math.max(2, ppt - 2), ppt, entR, entG, entB);
            break;
        }
      }
    }

    this.canvasTexture.context.putImageData(this.imageData, 0, 0);
    this.canvasTexture.refresh();
    this.image.setPosition(0, 0);
    this.image.setDisplaySize(world.pixelWidth, world.pixelHeight);
  }

  private renderOverlays(
    world: UndergroundWorld,
    colony: Colony | undefined,
    ants: Ant[]
  ): void {
    const g = this.overlayGraphics;
    g.clear();

    const colors = this.theme.undergroundColors;
    const tileSize = world.tileSize;
    const halfTile = tileSize * 0.5;

    // Render stored food mounds inside the storage chamber scaled by colony.foodStored
    if (colony && colony.foodStored > 0) {
      const pileRatio = Math.min(1, colony.foodStored / UNDERGROUND_RENDER_CONFIG.FOOD_PILE_FULL_AMOUNT);
      const moundRadius = 3 + pileRatio * tileSize * 0.9;
      const cx = world.storageChamberCenterX * tileSize + halfTile;
      const cy = world.storageChamberCenterY * tileSize + halfTile;
      g.fillStyle(colors.foodPile, 0.9);
      g.fillCircle(cx, cy + tileSize * 0.15, moundRadius);
      if (colony.foodStored > UNDERGROUND_RENDER_CONFIG.FOOD_PILE_SECOND_THRESHOLD) {
        g.fillCircle(cx - tileSize * 0.8, cy + tileSize * 0.25, moundRadius * 0.65);
      }
      if (colony.foodStored > UNDERGROUND_RENDER_CONFIG.FOOD_PILE_THIRD_THRESHOLD) {
        g.fillCircle(cx + tileSize * 0.8, cy + tileSize * 0.25, moundRadius * 0.7);
      }
    }

    // Highlight active digging targets with a subtle progress bar
    for (let i = 0; i < ants.length; i++) {
      const ant = ants[i];
      if (ant?.currentLayer !== 'underground' || ant.state !== AntState.DIGGING) continue;
      if (ant.digTargetX < 0 || ant.digTargetY < 0) continue;

      const tx = ant.digTargetX * tileSize + halfTile;
      const ty = ant.digTargetY * tileSize + halfTile;
      const requiredDuration =
        UNDERGROUND_CONFIG.DIGGING_DURATION / Math.max(0.5, ant.traits.taskAffinity.digging);
      const progress = Math.min(1, ant.timeInCurrentState / requiredDuration);

      g.lineStyle(1.5, colors.chamberBorder, 0.9);
      g.strokeRect(tx - halfTile, ty - halfTile, tileSize, tileSize);
      g.fillStyle(colors.queenAccent, 0.85);
      g.fillRect(tx - tileSize * 0.4, ty - tileSize * 0.65, tileSize * 0.8 * progress, 2.5);
    }
  }

  public destroy(): void {
    this.overlayGraphics.destroy();
    this.image?.destroy();
    this.image = null;
    this.imageData = null;
    this.canvasTexture = null;
    if (this.scene.textures.exists(this.textureKey)) {
      this.scene.textures.remove(this.textureKey);
    }
  }
}
