import Phaser from 'phaser';
import { ANT_CARRY_CONFIG, RENDER_CONFIG, THEME_CONFIG } from '../config';
import { Ant } from '../sim/Ant';
import { AntState } from '../sim/AntState';
import { deriveRole, getRoleColor } from '../sim/traits/roleDerivation';
import { Theme } from '../types/Theme';

const TEX_SIZE = 64;
const BASE_SCALE = 0.25; // 64px texture * 0.25 = 16 world px (razor-sharp up to 4x zoom)
const MAX_SCALE = 1.2;
const GAIT_FRAME_COUNT = 3; // 0 = idle, 1 = tripod A, 2 = tripod B
const GOLDEN_ANGLE = 2.399963229728653;

let nextAntRendererId = 0;

function hexToCss(hex: number, alpha: number = 1): string {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const STATE_COLOR_MAP: Record<AntState, keyof Theme['antColors']> = {
  [AntState.IDLE]: 'idle',
  [AntState.WANDERING]: 'wandering',
  [AntState.FORAGING]: 'foraging',
  [AntState.RETURNING]: 'returning',
  [AntState.DIGGING]: 'digging',
};

/**
 * AntRenderer renders procedural high-DPI segmented ant sprites with tripod gait animation,
 * jointed legs, antennae, mandibles, petiole waist, and carried food morsels.
 * Uses a pooled Phaser.GameObjects.Image list inside a Container (created upfront so
 * TouchHud's hudCamera ignores the entire container cleanly) plus one Graphics layer for food morsels.
 */
export class AntRenderer {
  private scene: Phaser.Scene;
  private theme: Theme;
  private traitVisualizationEnabled: boolean = false;
  private depth: number = RENDER_CONFIG.ANT_DEPTH;

  private container: Phaser.GameObjects.Container;
  private carryGraphics: Phaser.GameObjects.Graphics;
  private spritePool: Phaser.GameObjects.Image[] = [];
  private lastAngleByAntId: Map<number, number> = new Map();
  private walkPhaseByAntId: Map<number, number> = new Map();
  private lastRenderTimeSec: number = 0;

  private blackTextureKeys: string[] = [];
  private tintTextureKeys: string[] = [];
  private allTextureKeys: string[] = [];

  constructor(scene: Phaser.Scene, theme?: Theme) {
    this.scene = scene;
    this.theme = theme || THEME_CONFIG.default;
    const rendererId = ++nextAntRendererId;

    this.container = scene.add.container(0, 0).setDepth(this.depth);
    this.carryGraphics = scene.add.graphics().setDepth(this.depth + 0.1);

    for (let frame = 0; frame < GAIT_FRAME_COUNT; frame++) {
      const blackKey = `ant-black-${rendererId}-${frame}`;
      const tintKey = `ant-tint-${rendererId}-${frame}`;
      this.bakeAntTexture(blackKey, frame, false);
      this.bakeAntTexture(tintKey, frame, true);
      this.blackTextureKeys.push(blackKey);
      this.tintTextureKeys.push(tintKey);
      this.allTextureKeys.push(blackKey, tintKey);
    }
  }

  /**
   * Set the rendering depth for ant sprites and carried food morsels.
   */
  public setDepth(depth: number): void {
    this.depth = depth;
    this.container.setDepth(depth);
    this.carryGraphics.setDepth(depth + 0.1);
  }

  /**
   * Enable or disable trait visualization.
   */
  public setTraitVisualization(enabled: boolean): void {
    this.traitVisualizationEnabled = enabled;
  }

  /**
   * Render all visible ants belonging to the active layer with tripod gait animation and carried food morsels.
   */
  public render(
    ants: Ant[],
    traitVisualizationEnabled?: boolean,
    timeSec?: number,
    layer: 'surface' | 'underground' = 'surface'
  ): void {
    if (traitVisualizationEnabled !== undefined) {
      this.traitVisualizationEnabled = traitVisualizationEnabled;
    }

    const nowSec = timeSec ?? this.scene.time.now / 1000;
    const dt =
      this.lastRenderTimeSec > 0 ? Math.min(0.05, Math.max(0, nowSec - this.lastRenderTimeSec)) : 0;
    this.lastRenderTimeSec = nowSec;
    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    const zoom = Math.max(cam.zoom, 0.001);
    const pad = 24 / Math.max(zoom, 0.2);

    const viewMinX = view.x - pad;
    const viewMaxX = view.x + view.width + pad;
    const viewMinY = view.y - pad;
    const viewMaxY = view.y + view.height + pad;

    // Gentle far-zoom minimum scale so ants remain faintly readable at macro zoom
    const renderScale = Math.min(MAX_SCALE, Math.max(BASE_SCALE, 0.08 / zoom));
    const useBlackDefault = this.theme.antVisual.useRealisticBlack;

    const foodBorderWidth = Math.max(0.7, 0.5 / Math.max(zoom, 0.25));
    this.carryGraphics.clear();

    let poolIndex = 0;

    for (const ant of ants) {
      if (ant.currentLayer !== layer) {
        continue;
      }

      // Hide surface ants still waiting underground for staggered emergence
      if (layer === 'surface' && ant.state === AntState.IDLE && ant.emergenceDelay > 0) {
        continue;
      }

      const speedSq = ant.vx * ant.vx + ant.vy * ant.vy;
      let angle: number;
      if (speedSq > 0.25) {
        angle = Math.atan2(ant.vy, ant.vx);
        this.lastAngleByAntId.set(ant.id, angle);
      } else {
        const cached = this.lastAngleByAntId.get(ant.id);
        if (cached !== undefined) {
          angle = cached;
        } else {
          angle = ant.id * GOLDEN_ANGLE;
          this.lastAngleByAntId.set(ant.id, angle);
        }
      }

      // Frustum cull off-screen ants
      if (ant.x < viewMinX || ant.x > viewMaxX || ant.y < viewMinY || ant.y > viewMaxY) {
        continue;
      }

      const sprite = this.acquireSprite(poolIndex++);

      let gaitFrame: number;
      if (speedSq <= 4) {
        gaitFrame = 0;
      } else {
        const prevPhase = this.walkPhaseByAntId.get(ant.id) ?? ant.id * 1.7;
        const nextPhase = prevPhase + dt * (5 + Math.sqrt(speedSq) * 0.22);
        this.walkPhaseByAntId.set(ant.id, nextPhase);
        gaitFrame = 1 + (Math.floor(nextPhase) & 1);
      }

      let textureKey: string;
      let tintColor: number | null = null;

      if (this.traitVisualizationEnabled) {
        textureKey = this.tintTextureKeys[gaitFrame] ?? this.tintTextureKeys[0] ?? '';
        tintColor = getRoleColor(deriveRole(ant.traits));
      } else if (useBlackDefault) {
        textureKey = this.blackTextureKeys[gaitFrame] ?? this.blackTextureKeys[0] ?? '';
      } else {
        textureKey = this.tintTextureKeys[gaitFrame] ?? this.tintTextureKeys[0] ?? '';
        const colorKey = STATE_COLOR_MAP[ant.state] || 'wandering';
        tintColor = this.theme.antColors[colorKey];
      }

      if (sprite.texture.key !== textureKey) {
        sprite.setTexture(textureKey);
      }
      if (tintColor !== null) {
        sprite.setTint(tintColor);
      } else {
        sprite.clearTint();
      }

      sprite.setPosition(ant.x, ant.y);
      sprite.setRotation(angle);
      sprite.setScale(renderScale);
      sprite.setVisible(true);

      // Draw carried food morsel in front of mandibles
      if (ant.carriedFood > 0) {
        const maxCapacity = Math.max(0.001, ANT_CARRY_CONFIG.MAX_CAPACITY * ant.traits.carryCapacity);
        const carryScale = Math.min(1.2, Math.max(0.45, ant.carriedFood / maxCapacity));
        const morselRadius = (1.6 + 1.2 * carryScale) * (renderScale / BASE_SCALE);
        const dist = 6.5 * (renderScale / BASE_SCALE);
        const mx = ant.x + Math.cos(angle) * dist;
        const my = ant.y + Math.sin(angle) * dist;

        this.carryGraphics.lineStyle(foodBorderWidth, this.theme.foodColors.border, 0.95);
        this.carryGraphics.fillStyle(this.theme.foodColors.food, 1);
        this.carryGraphics.fillCircle(mx, my, morselRadius);
        this.carryGraphics.strokeCircle(mx, my, morselRadius);

        this.carryGraphics.fillStyle(this.theme.foodColors.highlight, 0.8);
        this.carryGraphics.fillCircle(
          mx - morselRadius * 0.3,
          my - morselRadius * 0.3,
          morselRadius * 0.35
        );
      }
    }

    // Hide unused pooled sprites
    for (let i = poolIndex; i < this.spritePool.length; i++) {
      this.spritePool[i]?.setVisible(false);
    }

    // Prune dead ant IDs lazily to keep map bounded
    if (this.lastAngleByAntId.size > ants.length + 128) {
      const aliveIds = new Set<number>();
      for (const ant of ants) {
        aliveIds.add(ant.id);
      }
      for (const id of this.lastAngleByAntId.keys()) {
        if (!aliveIds.has(id)) {
          this.lastAngleByAntId.delete(id);
          this.walkPhaseByAntId.delete(id);
        }
      }
    }
  }

  private acquireSprite(index: number): Phaser.GameObjects.Image {
    const existing = this.spritePool[index];
    if (existing) {
      return existing;
    }
    const img = this.scene.add.image(0, 0, this.blackTextureKeys[0] ?? '');
    this.spritePool.push(img);
    this.container.add(img);
    return img;
  }

  /**
   * Bake a single 64x64 top-down segmented ant texture facing +X.
   */
  private bakeAntTexture(key: string, frame: number, tintable: boolean): void {
    const tex = this.scene.textures.createCanvas(key, TEX_SIZE, TEX_SIZE);
    if (!tex) return;

    const ctx = tex.context;
    ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);

    const av = this.theme.antVisual;
    const bodyFill = tintable ? '#e8e8e8' : hexToCss(av.bodyColor);
    const bodyDark = tintable ? '#969696' : '#050505';
    const highlightCss = tintable ? 'rgba(255, 255, 255, 0.55)' : hexToCss(av.highlightColor, 0.65);
    const legCss = tintable ? '#b4b4b4' : hexToCss(av.legColor);
    const shadowAlpha = tintable ? 0 : av.shadowAlpha;

    // 1. Soft ground shadow ellipse on realistic black frames
    if (shadowAlpha > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
      ctx.beginPath();
      ctx.ellipse(30, 34.5, 21, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Tripod gait stride offsets per leg (+forward = toward +X, -backward = toward -X)
    // frame 0: neutral | frame 1: LF, RM, LR forward | frame 2: RF, LM, RR forward
    const s = frame === 0 ? 0 : frame === 1 ? 1 : -1;

    ctx.save();
    ctx.strokeStyle = legCss;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Helper for drawing a pair of jointed legs (femur + tibia) mirrored across y = 32
    const drawLeg = (
      side: -1 | 1,
      attachX: number,
      attachYOffset: number,
      kneeX: number,
      kneeYOffset: number,
      footX: number,
      footYOffset: number,
      stride: number
    ) => {
      const ay = 32 + side * attachYOffset;
      const ky = 32 + side * kneeYOffset;
      const fy = 32 + side * footYOffset;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(attachX, ay);
      ctx.lineTo(kneeX + stride * 1.4, ky);
      ctx.stroke();

      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(kneeX + stride * 1.4, ky);
      ctx.lineTo(footX + stride * 3.0, fy);
      ctx.stroke();
    };

    // 2. Six jointed legs attached to the thorax
    // Front pair (angled forward)
    drawLeg(-1, 37.5, 3.2, 43.0, 10.5, 48.5, 16.5, s);
    drawLeg(1, 37.5, 3.2, 43.0, 10.5, 48.5, 16.5, -s);

    // Middle pair (angled outward)
    drawLeg(-1, 34.0, 3.5, 34.0, 11.5, 32.0, 19.5, -s);
    drawLeg(1, 34.0, 3.5, 34.0, 11.5, 32.0, 19.5, s);

    // Rear pair (angled backward)
    drawLeg(-1, 30.5, 3.0, 24.5, 11.0, 16.5, 18.0, s);
    drawLeg(1, 30.5, 3.0, 24.5, 11.0, 16.5, 18.0, -s);

    // 3. Curved segmented antennae extending forward-outward from the head
    const antSweep = s * 1.3;
    ctx.lineWidth = 1.4;
    for (const side of [-1, 1] as const) {
      const baseX = 48.5;
      const baseY = 32 + side * 2.1;
      const elbowX = 54.0;
      const elbowY = 32 + side * (5.8 + antSweep * 0.35 * side);
      const tipX = 60.5;
      const tipY = 32 + side * (9.5 + antSweep * 0.7 * side);

      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.lineTo(elbowX, elbowY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    }

    // 4. Tiny curved mandibles at the front of the head
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = tintable ? '#c8c8c8' : legCss;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(49.5, 32 + side * 2.0);
      ctx.quadraticCurveTo(53.0, 32 + side * 2.4, 53.8, 32 + side * 0.6);
      ctx.stroke();
    }
    ctx.restore();

    // Helper for shaded chitin segment fill
    const fillSegment = (cx: number, cy: number, rx: number, ry: number, angle: number = 0) => {
      const grad = ctx.createRadialGradient(
        cx - rx * 0.15,
        cy - ry * 0.32,
        Math.max(0.8, Math.min(rx, ry) * 0.15),
        cx,
        cy,
        Math.max(rx, ry) * 1.1
      );
      grad.addColorStop(0, bodyFill);
      grad.addColorStop(1, bodyDark);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, angle, 0, Math.PI * 2);
      ctx.fill();
    };

    // 5. Gaster (abdomen, rear) — plump slightly tapered teardrop/oval
    ctx.save();
    const gGrad = ctx.createRadialGradient(16, 29.2, 1.2, 17, 32, 12);
    gGrad.addColorStop(0, bodyFill);
    gGrad.addColorStop(1, bodyDark);
    ctx.fillStyle = gGrad;
    ctx.beginPath();
    ctx.moveTo(6.0, 32.0); // tapered rear tip
    ctx.bezierCurveTo(6.0, 25.0, 14.5, 24.0, 20.5, 25.2);
    ctx.bezierCurveTo(25.2, 26.2, 27.6, 28.8, 27.6, 32.0);
    ctx.bezierCurveTo(27.6, 35.2, 25.2, 37.8, 20.5, 38.8);
    ctx.bezierCurveTo(14.5, 40.0, 6.0, 39.0, 6.0, 32.0);
    ctx.closePath();
    ctx.fill();

    // Delicate transverse tergite sheen bands across gaster
    ctx.strokeStyle = tintable ? 'rgba(90, 90, 90, 0.35)' : 'rgba(130, 130, 130, 0.22)';
    ctx.lineWidth = 1.0;
    for (const bx of [13.0, 17.5, 22.0]) {
      ctx.beginPath();
      ctx.moveTo(bx, 26.4);
      ctx.quadraticCurveTo(bx - 1.2, 32.0, bx, 37.6);
      ctx.stroke();
    }

    // Specular chitin highlight on upper-left of gaster
    ctx.fillStyle = highlightCss;
    ctx.beginPath();
    ctx.ellipse(16.5, 28.5, 5.2, 2.0, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 6. Petiole (narrow pinched waist node)
    fillSegment(28.5, 32, 2.4, 2.1);

    // 7. Thorax (mesosoma, middle) — sleek elongated oval
    fillSegment(34.5, 32, 6.2, 4.1);
    ctx.fillStyle = highlightCss;
    ctx.beginPath();
    ctx.ellipse(34.5, 30.1, 3.3, 1.1, 0, 0, Math.PI * 2);
    ctx.fill();

    // Neck constriction connecting thorax to head
    fillSegment(40.2, 32, 1.8, 2.0);

    // 8. Head (front) — rounded oval with slight anterior taper
    fillSegment(45.2, 32, 5.4, 4.9);
    ctx.fillStyle = highlightCss;
    ctx.beginPath();
    ctx.ellipse(44.4, 29.8, 2.5, 1.3, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Subtle dark compound eyes
    if (!tintable) {
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.ellipse(46.2, 28.1, 1.15, 0.75, 0.2, 0, Math.PI * 2);
      ctx.ellipse(46.2, 35.9, 1.15, 0.75, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    tex.refresh();
    tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }

  /**
   * Release pooled sprites, container, graphics, and all generated CanvasTextures.
   */
  public destroy(): void {
    this.carryGraphics.destroy();
    this.container.destroy(true);
    this.spritePool.length = 0;
    this.lastAngleByAntId.clear();
    this.walkPhaseByAntId.clear();
    this.lastRenderTimeSec = 0;

    for (const key of this.allTextureKeys) {
      if (this.scene.textures.exists(key)) {
        this.scene.textures.remove(key);
      }
    }
    this.allTextureKeys.length = 0;
    this.blackTextureKeys.length = 0;
    this.tintTextureKeys.length = 0;
  }
}
