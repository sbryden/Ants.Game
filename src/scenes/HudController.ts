import Phaser from 'phaser';
import { SCENE_CONFIG } from '../config';
import { Theme } from '../types/Theme';

export type InteractionTool = 'pan' | 'food' | 'nest' | 'danger';

export interface HudCallbacks {
  onTogglePheromones: () => void;
  onToggleTraits: () => void;
  onCycleTool: () => void;
  onReturnToMenu: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onCenterColony: () => void;
}

interface PillButton {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.Text;
  dot?: Phaser.GameObjects.Arc;
  width: number;
  height: number;
  active: boolean;
  accentColor: number;
}

const HUD_MARGIN = 16;
const BTN_HEIGHT = 44; // Apple HIG minimum touch target height for iPad
const BTN_GAP = 8;
const BTN_RADIUS = 10;

/**
 * HudController owns the dedicated non-zooming HUD camera, status readouts,
 * and touch-friendly (≥44px) iPad & desktop action controls.
 */
export class HudController {
  private scene: Phaser.Scene;
  private theme: Theme;
  private hudCamera: Phaser.Cameras.Scene2D.Camera;
  private hudElements: Phaser.GameObjects.GameObject[] = [];
  private textResolution: number;

  // Text readouts
  private titleText!: Phaser.GameObjects.Text;
  private instructionsText!: Phaser.GameObjects.Text;
  private legendText!: Phaser.GameObjects.Text;
  private metricsText!: Phaser.GameObjects.Text;
  private debugText!: Phaser.GameObjects.Text;

  // Top-right action buttons
  private pheromoneBtn!: PillButton;
  private traitBtn!: PillButton;
  private toolBtn!: PillButton;
  private menuBtn!: PillButton;

  // Bottom-right camera controls
  private zoomInBtn!: PillButton;
  private zoomReadoutBtn!: PillButton;
  private zoomOutBtn!: PillButton;
  private centerBtn!: PillButton;

  constructor(
    scene: Phaser.Scene,
    theme: Theme,
    legendString: string,
    callbacks: HudCallbacks
  ) {
    this.scene = scene;
    this.theme = theme;
    this.textResolution = Math.min(window.devicePixelRatio || 1, 2);

    this.createTextElements(legendString);
    this.createActionButtons(callbacks);
    this.createZoomControls(callbacks);

    // Dedicated HUD camera that never zooms or scrolls
    this.hudCamera = this.scene.cameras.add(0, 0, this.scene.scale.width, this.scene.scale.height);

    // Main camera ignores HUD; HUD camera ignores world objects
    this.scene.cameras.main.ignore(this.hudElements);
    const hudSet = new Set<Phaser.GameObjects.GameObject>(this.hudElements);
    for (const child of this.scene.children.list) {
      if (!hudSet.has(child)) {
        this.hudCamera.ignore(child);
      }
    }

    this.layout(this.scene.scale.width, this.scene.scale.height);
  }

  /**
   * Ignore any world GameObject created after HudController construction.
   */
  public ignoreWorldObject(obj: Phaser.GameObjects.GameObject): void {
    this.hudCamera.ignore(obj);
  }

  /**
   * Update responsive layout when the viewport resizes or iPad rotates.
   */
  public layout(width: number, height: number): void {
    this.hudCamera.setViewport(0, 0, width, height);

    const compact = width < 720;
    const veryCompact = width < 540;

    // Top-left title & metadata
    this.titleText.setPosition(HUD_MARGIN, HUD_MARGIN);
    this.instructionsText.setPosition(HUD_MARGIN, HUD_MARGIN + 38);
    this.legendText.setPosition(HUD_MARGIN, HUD_MARGIN + (compact ? 38 : 58));

    // Hide secondary hint lines on narrow screens so they never overlap top-right controls
    this.instructionsText.setVisible(!compact);
    this.legendText.setVisible(!veryCompact);

    // Top-right action buttons laid out right-to-left
    const topButtons = [this.menuBtn, this.toolBtn, this.traitBtn, this.pheromoneBtn];
    let rightCursor = width - HUD_MARGIN;
    const topY = HUD_MARGIN + BTN_HEIGHT / 2;

    for (const btn of topButtons) {
      btn.container.setPosition(rightCursor - btn.width / 2, topY);
      rightCursor -= btn.width + BTN_GAP;
    }

    // Bottom-right vertical zoom cluster (44px+ touch targets)
    const zoomColX = width - HUD_MARGIN - this.zoomReadoutBtn.width / 2;
    let bottomCursor = height - HUD_MARGIN;

    this.centerBtn.container.setPosition(zoomColX, bottomCursor - this.centerBtn.height / 2);
    bottomCursor -= this.centerBtn.height + BTN_GAP;

    this.zoomOutBtn.container.setPosition(zoomColX, bottomCursor - this.zoomOutBtn.height / 2);
    bottomCursor -= this.zoomOutBtn.height + 4;

    this.zoomReadoutBtn.container.setPosition(zoomColX, bottomCursor - this.zoomReadoutBtn.height / 2);
    bottomCursor -= this.zoomReadoutBtn.height + 4;

    this.zoomInBtn.container.setPosition(zoomColX, bottomCursor - this.zoomInBtn.height / 2);

    // Bottom-left metrics & debug bars (with word wrap / compact font on narrow viewports)
    const statusFontSize = veryCompact ? '11px' : compact ? '12px' : SCENE_CONFIG.DEBUG.FONT_SIZE;
    this.debugText.setFontSize(statusFontSize);
    this.metricsText.setFontSize(statusFontSize);

    const maxStatusWidth = Math.max(180, width - HUD_MARGIN * 3 - this.zoomReadoutBtn.width);
    this.debugText.setWordWrapWidth(maxStatusWidth, true);
    this.metricsText.setWordWrapWidth(maxStatusWidth, true);

    this.debugText.setOrigin(0, 1);
    this.metricsText.setOrigin(0, 1);
    this.debugText.setPosition(HUD_MARGIN, height - HUD_MARGIN);
    const debugHeight = Math.max(this.debugText.height, 24);
    this.metricsText.setPosition(HUD_MARGIN, height - HUD_MARGIN - debugHeight - 6);
  }

  public setPheromoneActive(active: boolean): void {
    this.pheromoneBtn.active = active;
    this.redrawButton(this.pheromoneBtn, false);
  }

  public setTraitActive(active: boolean): void {
    this.traitBtn.active = active;
    this.redrawButton(this.traitBtn, false);
  }

  public setTool(tool: InteractionTool): void {
    const labels: Record<InteractionTool, string> = {
      pan: 'Pan',
      food: 'Food',
      nest: 'Nest',
      danger: 'Danger',
    };
    const dotColors: Record<Exclude<InteractionTool, 'pan'>, number> = {
      food: this.theme.pheromoneColors.food,
      nest: this.theme.pheromoneColors.nest,
      danger: this.theme.pheromoneColors.danger,
    };

    this.toolBtn.label.setText(labels[tool]);
    this.toolBtn.active = tool !== 'pan';

    if (this.toolBtn.dot) {
      if (tool === 'pan') {
        this.toolBtn.dot.setVisible(false);
        this.toolBtn.label.setX(0);
      } else {
        this.toolBtn.dot.setFillStyle(dotColors[tool], 1);
        this.toolBtn.dot.setVisible(true);
        this.toolBtn.dot.setX(-this.toolBtn.width / 2 + 14);
        this.toolBtn.label.setX(7);
      }
    }

    this.redrawButton(this.toolBtn, false);
  }

  public setZoomLevel(zoom: number): void {
    const pct = zoom * 100;
    const text = pct < 10 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`;
    this.zoomReadoutBtn.label.setText(text);
  }

  public setDebugText(text: string): void {
    this.debugText.setText(text);
    // Re-stack metrics directly above debugText if wrapping changed its height
    const debugHeight = Math.max(this.debugText.height, 24);
    this.metricsText.setY(this.scene.scale.height - HUD_MARGIN - debugHeight - 6);
  }

  public setMetricsText(text: string): void {
    this.metricsText.setText(text);
  }

  public destroy(): void {
    if (this.hudCamera) {
      this.scene.cameras.remove(this.hudCamera);
    }
    for (const el of this.hudElements) {
      el.destroy();
    }
    this.hudElements = [];
  }

  private createTextElements(legendString: string): void {
    this.titleText = this.scene.add
      .text(HUD_MARGIN, HUD_MARGIN, SCENE_CONFIG.TITLE.TEXT, {
        fontSize: '28px',
        color: this.theme.uiColors.title,
        fontStyle: 'bold',
        resolution: this.textResolution,
      })
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    this.instructionsText = this.scene.add
      .text(HUD_MARGIN, HUD_MARGIN + 38, SCENE_CONFIG.INSTRUCTIONS.TEXT, {
        fontSize: SCENE_CONFIG.INSTRUCTIONS.FONT_SIZE,
        color: this.theme.uiColors.text,
        resolution: this.textResolution,
      })
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    this.legendText = this.scene.add
      .text(HUD_MARGIN, HUD_MARGIN + 58, legendString, {
        fontSize: SCENE_CONFIG.LEGEND.FONT_SIZE,
        color: this.theme.uiColors.textDim,
        resolution: this.textResolution,
      })
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    this.debugText = this.scene.add
      .text(HUD_MARGIN, 0, '', {
        fontSize: SCENE_CONFIG.DEBUG.FONT_SIZE,
        color: this.theme.uiColors.text,
        backgroundColor: SCENE_CONFIG.DEBUG.BACKGROUND_COLOR,
        padding: SCENE_CONFIG.DEBUG.PADDING,
        resolution: this.textResolution,
      })
      .setOrigin(0, 1)
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    this.metricsText = this.scene.add
      .text(HUD_MARGIN, 0, '', {
        fontSize: SCENE_CONFIG.DEBUG.FONT_SIZE,
        color: this.theme.uiColors.text,
        backgroundColor: SCENE_CONFIG.DEBUG.BACKGROUND_COLOR,
        padding: SCENE_CONFIG.DEBUG.PADDING,
        resolution: this.textResolution,
      })
      .setOrigin(0, 1)
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    this.hudElements.push(
      this.titleText,
      this.instructionsText,
      this.legendText,
      this.debugText,
      this.metricsText
    );
  }

  private createActionButtons(callbacks: HudCallbacks): void {
    const accent = 0x4a7c4e;
    this.pheromoneBtn = this.createPillButton('Trails', 72, BTN_HEIGHT, '14px', accent, callbacks.onTogglePheromones);
    this.traitBtn = this.createPillButton('Traits', 68, BTN_HEIGHT, '14px', accent, callbacks.onToggleTraits);
    this.toolBtn = this.createPillButton('Pan', 82, BTN_HEIGHT, '14px', accent, callbacks.onCycleTool, true);
    this.menuBtn = this.createPillButton('Menu', 68, BTN_HEIGHT, '14px', accent, callbacks.onReturnToMenu);
  }

  private createZoomControls(callbacks: HudCallbacks): void {
    const accent = 0x4a7c4e;
    const width = 52;
    this.zoomInBtn = this.createPillButton('+', width, BTN_HEIGHT, '24px', accent, callbacks.onZoomIn);
    this.zoomReadoutBtn = this.createPillButton('100%', width, 34, '12px', accent, callbacks.onResetView);
    this.zoomOutBtn = this.createPillButton('−', width, BTN_HEIGHT, '24px', accent, callbacks.onZoomOut);
    this.centerBtn = this.createPillButton('⌖', width, BTN_HEIGHT, '22px', accent, callbacks.onCenterColony);
  }

  private createPillButton(
    text: string,
    width: number,
    height: number,
    fontSize: string,
    accentColor: number,
    onPress: () => void,
    withDot: boolean = false
  ): PillButton {
    const container = this.scene.add.container(0, 0).setDepth(SCENE_CONFIG.UI_DEPTH + 1);
    const bg = this.scene.add.graphics();
    const label = this.scene.add
      .text(0, 0, text, {
        fontSize,
        color: this.theme.uiColors.title,
        fontStyle: 'bold',
        resolution: this.textResolution,
      })
      .setOrigin(0.5);

    const children: Phaser.GameObjects.GameObject[] = [bg];
    let dot: Phaser.GameObjects.Arc | undefined;
    if (withDot) {
      dot = this.scene.add.circle(-width / 2 + 14, 0, 5, 0xff0000, 1).setVisible(false);
      children.push(dot);
    }
    children.push(label);
    container.add(children);

    // Ensure full touch target hit area
    const hitHeight = Math.max(height, BTN_HEIGHT);
    container.setSize(width, hitHeight);
    container.setInteractive({ useHandCursor: true });

    const btn: PillButton = {
      container,
      bg,
      label,
      dot,
      width,
      height,
      active: false,
      accentColor,
    };

    this.redrawButton(btn, false);

    container.on('pointerover', () => this.redrawButton(btn, true));
    container.on('pointerout', () => this.redrawButton(btn, false));
    container.on('pointerdown', () => {
      this.redrawButton(btn, true);
      onPress();
    });
    container.on('pointerup', () => this.redrawButton(btn, false));

    this.hudElements.push(container);
    return btn;
  }

  private redrawButton(btn: PillButton, pressed: boolean): void {
    const { bg, width, height, active, accentColor } = btn;
    bg.clear();

    const fillColor = active ? accentColor : pressed ? 0x333333 : 0x161616;
    const fillAlpha = active ? 0.92 : pressed ? 0.88 : 0.72;
    const borderColor = active ? 0xffffff : pressed ? 0xcccccc : 0x666666;
    const borderAlpha = active ? 0.95 : 0.75;

    bg.fillStyle(fillColor, fillAlpha);
    bg.fillRoundedRect(-width / 2, -height / 2, width, height, BTN_RADIUS);
    bg.lineStyle(1.5, borderColor, borderAlpha);
    bg.strokeRoundedRect(-width / 2, -height / 2, width, height, BTN_RADIUS);
  }
}
