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

/**
 * UndergroundRenderer renders the side-view cross-section using a single dirty-flagged
 * CanvasTexture (redrawn only when undergroundWorld.revision changes) plus a lightweight
 * Phaser.Graphics overlay for food storage piles and active digging progress rings.
 *
 * Strictly read-only — never mutates simulation state.
 */
export class UndergroundRenderer {
  private scene: Phaser.Scene;
  private theme: Theme;
  private textureKey: string;
  private canvasTexture: Phaser.Textures.CanvasTexture | null;
  private image: Phaser.GameObjects.Image | null;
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

    if (this.canvasTexture.width !== texW || this.canvasTexture.height !== texH) {
      this.canvasTexture.setSize(texW, texH);
    }

    const ctx = this.canvasTexture.context;
    const colors = this.theme.undergroundColors;
    const [dirtLR, dirtLG, dirtLB] = hexToRgb(colors.dirtLight);
    const [dirtDR, dirtDG, dirtDB] = hexToRgb(colors.dirtDark);
    const skyCss = `#${colors.sky.toString(16).padStart(6, '0')}`;
    const grassCss = `#${colors.grass.toString(16).padStart(6, '0')}`;
    const tunnelCss = `#${colors.tunnel.toString(16).padStart(6, '0')}`;
    const chamberCss = `#${colors.chamber.toString(16).padStart(6, '0')}`;
    const storageCss = `#${colors.storageChamber.toString(16).padStart(6, '0')}`;
    const nurseryCss = `#${colors.nurseryChamber.toString(16).padStart(6, '0')}`;
    const borderCss = `#${colors.chamberBorder.toString(16).padStart(6, '0')}`;
    const entranceCss = `#${colors.entrance.toString(16).padStart(6, '0')}`;

    const skyRows = UNDERGROUND_CONFIG.SURFACE_SKY_ROWS;
    const soilDepthSpan = Math.max(1, world.height - skyRows);

    for (let y = 0; y < world.height; y++) {
      const py = y * ppt;
      const depthT = Math.max(0, Math.min(1, (y - skyRows) / soilDepthSpan));

      for (let x = 0; x < world.width; x++) {
        const px = x * ppt;
        const tile = world.getTile(x, y);

        switch (tile) {
          case TileType.SKY:
            ctx.fillStyle = skyCss;
            ctx.fillRect(px, py, ppt, ppt);
            break;

          case TileType.DIRT: {
            const grain = tileGrain(x, y);
            const r = Math.max(0, Math.min(255, lerpChannel(dirtLR, dirtDR, depthT) + grain));
            const g = Math.max(0, Math.min(255, lerpChannel(dirtLG, dirtDG, depthT) + grain));
            const b = Math.max(0, Math.min(255, lerpChannel(dirtLB, dirtDB, depthT) + grain));
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(px, py, ppt, ppt);

            // Grass crust strip across the top soil row
            if (y === skyRows) {
              ctx.fillStyle = grassCss;
              ctx.fillRect(px, py, ppt, Math.max(2, Math.floor(ppt * 0.45)));
            }
            break;
          }

          case TileType.TUNNEL:
            ctx.fillStyle = tunnelCss;
            ctx.fillRect(px, py, ppt, ppt);
            break;

          case TileType.CHAMBER: {
            const role = world.getChamberRole(x, y);
            ctx.fillStyle =
              role === ChamberRole.STORAGE
                ? storageCss
                : role === ChamberRole.NURSERY
                  ? nurseryCss
                  : chamberCss;
            ctx.fillRect(px, py, ppt, ppt);

            // Subtle wall rim on chamber edges bordering dirt
            ctx.fillStyle = borderCss;
            if (world.getTile(x, y - 1) === TileType.DIRT) {
              ctx.fillRect(px, py, ppt, 1);
            }
            if (world.getTile(x, y + 1) === TileType.DIRT) {
              ctx.fillRect(px, py + ppt - 1, ppt, 1);
            }
            if (world.getTile(x - 1, y) === TileType.DIRT) {
              ctx.fillRect(px, py, 1, ppt);
            }
            if (world.getTile(x + 1, y) === TileType.DIRT) {
              ctx.fillRect(px + ppt - 1, py, 1, ppt);
            }
            break;
          }

          case TileType.ENTRANCE:
            ctx.fillStyle = grassCss;
            ctx.fillRect(px, py, ppt, ppt);
            ctx.fillStyle = entranceCss;
            ctx.fillRect(px + 1, py, Math.max(2, ppt - 2), ppt);
            break;
        }
      }
    }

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

    // Render stored food mounds inside the storage chamber scaled by colony.foodStored
    if (colony && colony.foodStored > 0) {
      const pileRatio = Math.min(1, colony.foodStored / 120);
      const moundRadius = 3 + pileRatio * tileSize * 0.9;
      const center = world.gridToWorld(world.storageChamberCenterX, world.storageChamberCenterY);
      g.fillStyle(colors.foodPile, 0.9);
      g.fillCircle(center.x, center.y + tileSize * 0.15, moundRadius);
      if (colony.foodStored > 25) {
        g.fillCircle(center.x - tileSize * 0.8, center.y + tileSize * 0.25, moundRadius * 0.65);
      }
      if (colony.foodStored > 60) {
        g.fillCircle(center.x + tileSize * 0.8, center.y + tileSize * 0.25, moundRadius * 0.7);
      }
    }

    // Highlight active digging targets with a subtle progress bar
    for (let i = 0; i < ants.length; i++) {
      const ant = ants[i];
      if (ant?.currentLayer !== 'underground' || ant.state !== AntState.DIGGING) continue;
      if (ant.digTargetX < 0 || ant.digTargetY < 0) continue;

      const targetPos = world.gridToWorld(ant.digTargetX, ant.digTargetY);
      const requiredDuration =
        UNDERGROUND_CONFIG.DIGGING_DURATION / Math.max(0.5, ant.traits.taskAffinity.digging);
      const progress = Math.min(1, ant.timeInCurrentState / requiredDuration);

      g.lineStyle(1.5, colors.chamberBorder, 0.9);
      g.strokeRect(
        targetPos.x - tileSize * 0.5,
        targetPos.y - tileSize * 0.5,
        tileSize,
        tileSize
      );
      g.fillStyle(colors.queenAccent, 0.85);
      g.fillRect(
        targetPos.x - tileSize * 0.4,
        targetPos.y - tileSize * 0.65,
        tileSize * 0.8 * progress,
        2.5
      );
    }
  }

  public destroy(): void {
    this.overlayGraphics.destroy();
    this.image?.destroy();
    this.image = null;
    this.canvasTexture = null;
    if (this.scene.textures.exists(this.textureKey)) {
      this.scene.textures.remove(this.textureKey);
    }
  }
}
