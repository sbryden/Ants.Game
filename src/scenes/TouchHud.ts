import Phaser from 'phaser';
import { SCENE_CONFIG } from '../config/ui';
import { Theme } from '../types/Theme';

export type BrushMode = 'OFF' | 'FOOD' | 'NEST' | 'DANGER';

export interface TouchHudState {
  pheromonesVisible: boolean;
  traitsVisible: boolean;
  brushMode: BrushMode;
  paused: boolean;
  speedMultiplier: number;
  diagnosticsVisible: boolean;
  activeLayer: 'surface' | 'underground';
}

export interface TouchHudCallbacks {
  onTogglePheromones: () => void;
  onToggleTraits: () => void;
  onCycleBrush: () => void;
  onDepositTestPatterns: () => void;
  onTogglePause: () => void;
  onCycleSpeed: () => void;
  onToggleDiagnostics: () => void;
  onToggleLayer: () => void;
  onReturnToMenu: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onCenterColony: () => void;
}

interface HudButtonElements {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  width: number;
  height: number;
}

/**
 * Collapsible, theme-aware on-canvas Touch HUD for MainScene.
 * Owns a dedicated non-zooming HUD camera so text and controls stay crisp
 * and fixed on screen regardless of world zoom/pan level.
 * Provides >= 44x44px hit targets with full parity for all keyboard shortcuts,
 * camera zoom/center controls, diagnostics readout, and uncaught error toasts.
 */
export class TouchHud {
  private scene: Phaser.Scene;
  private theme: Theme;
  private callbacks: TouchHudCallbacks;
  private collapsed: boolean = false;
  private destroyed: boolean = false;
  private textResolution: number;

  private hudCamera: Phaser.Cameras.Scene2D.Camera;
  private hudElements: Phaser.GameObjects.GameObject[] = [];

  private rootContainer: Phaser.GameObjects.Container;
  private barContainer: Phaser.GameObjects.Container;
  private zoomContainer: Phaser.GameObjects.Container;
  private toggleButton: HudButtonElements;
  private buttons: Record<string, HudButtonElements> = {};
  private orderedToolbarButtons: HudButtonElements[] = [];

  private zoomInBtn!: HudButtonElements;
  private zoomReadoutBtn!: HudButtonElements;
  private zoomOutBtn!: HudButtonElements;
  private centerBtn!: HudButtonElements;

  private barBounds: Phaser.Geom.Rectangle = new Phaser.Geom.Rectangle();
  private toggleBounds: Phaser.Geom.Rectangle = new Phaser.Geom.Rectangle();
  private zoomBounds: Phaser.Geom.Rectangle = new Phaser.Geom.Rectangle();

  private titleText: Phaser.GameObjects.Text;
  private instructionsText: Phaser.GameObjects.Text;
  private legendText: Phaser.GameObjects.Text;
  private overlayStatusText: Phaser.GameObjects.Text;
  private debugText: Phaser.GameObjects.Text;
  private metricsText: Phaser.GameObjects.Text;
  private diagnosticsText: Phaser.GameObjects.Text;
  private toastText: Phaser.GameObjects.Text;
  private toastTimer?: Phaser.Time.TimerEvent;

  private onWindowError: (event: ErrorEvent) => void;
  private onUnhandledRejection: (event: PromiseRejectionEvent) => void;

  constructor(
    scene: Phaser.Scene,
    theme: Theme,
    legendString: string,
    initialState: TouchHudState,
    callbacks: TouchHudCallbacks
  ) {
    this.scene = scene;
    this.theme = theme;
    this.callbacks = callbacks;
    this.textResolution = Math.min(window.devicePixelRatio || 1, 2);

    const cfg = SCENE_CONFIG.TOUCH_HUD;
    const diagCfg = SCENE_CONFIG.DIAGNOSTICS;

    const textShadow: Phaser.Types.GameObjects.Text.TextShadow = {
      offsetX: 1,
      offsetY: 1,
      color: '#000000',
      blur: 3,
      fill: true,
    };

    // Text overlays rendered exclusively by the dedicated HUD camera
    this.titleText = scene.add
      .text(SCENE_CONFIG.TITLE.X, SCENE_CONFIG.TITLE.Y, SCENE_CONFIG.TITLE.TEXT, {
        fontSize: SCENE_CONFIG.TITLE.FONT_SIZE,
        color: this.theme.uiColors.title,
        fontStyle: 'bold',
        shadow: textShadow,
        resolution: this.textResolution,
      })
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    this.instructionsText = scene.add
      .text(SCENE_CONFIG.INSTRUCTIONS.X, SCENE_CONFIG.INSTRUCTIONS.Y, SCENE_CONFIG.INSTRUCTIONS.TEXT, {
        fontSize: SCENE_CONFIG.INSTRUCTIONS.FONT_SIZE,
        color: this.theme.uiColors.text,
        shadow: textShadow,
        resolution: this.textResolution,
      })
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    this.legendText = scene.add
      .text(SCENE_CONFIG.LEGEND.X, SCENE_CONFIG.LEGEND.Y, legendString, {
        fontSize: SCENE_CONFIG.LEGEND.FONT_SIZE,
        color: this.theme.uiColors.textDim,
        shadow: textShadow,
        resolution: this.textResolution,
      })
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    this.overlayStatusText = scene.add
      .text(SCENE_CONFIG.LEGEND.X, SCENE_CONFIG.LEGEND.Y + 20, '', {
        fontSize: SCENE_CONFIG.LEGEND.FONT_SIZE,
        color: this.theme.uiColors.textDim,
        shadow: textShadow,
        resolution: this.textResolution,
      })
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    this.debugText = scene.add
      .text(SCENE_CONFIG.DEBUG.X, 0, '', {
        fontSize: SCENE_CONFIG.DEBUG.FONT_SIZE,
        color: this.theme.uiColors.text,
        backgroundColor: SCENE_CONFIG.DEBUG.BACKGROUND_COLOR,
        padding: SCENE_CONFIG.DEBUG.PADDING,
        resolution: this.textResolution,
      })
      .setOrigin(0, 1)
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    this.metricsText = scene.add
      .text(SCENE_CONFIG.DEBUG.X, 0, '', {
        fontSize: SCENE_CONFIG.DEBUG.FONT_SIZE,
        color: this.theme.uiColors.text,
        backgroundColor: SCENE_CONFIG.DEBUG.BACKGROUND_COLOR,
        padding: SCENE_CONFIG.DEBUG.PADDING,
        resolution: this.textResolution,
      })
      .setOrigin(0, 1)
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    // Top-right collapsible action toolbar
    this.rootContainer = scene.add.container(0, 0).setDepth(cfg.DEPTH);
    this.barContainer = scene.add.container(0, 0);
    this.zoomContainer = scene.add.container(0, 0).setDepth(cfg.DEPTH);
    this.rootContainer.add(this.barContainer);

    this.toggleButton = this.createButton(0, 0, cfg.TOGGLE_WIDTH, cfg.BUTTON_HEIGHT, '✕', () => {
      this.collapsed = !this.collapsed;
      this.barContainer.setVisible(!this.collapsed);
      this.toggleButton.label.setText(this.collapsed ? '☰' : '✕');
      this.layout(this.scene.scale.width, this.scene.scale.height);
    });
    this.rootContainer.add(this.toggleButton.container);

    const specs: Array<{ key: string; width: number; label: string; onClick: () => void }> = [
      { key: 'menu', width: 64, label: 'Menu', onClick: () => this.callbacks.onReturnToMenu() },
      {
        key: 'diag',
        width: 62,
        label: 'Diag',
        onClick: () => this.callbacks.onToggleDiagnostics(),
      },
      { key: 'speed', width: 54, label: '1x', onClick: () => this.callbacks.onCycleSpeed() },
      { key: 'pause', width: 62, label: 'Pause', onClick: () => this.callbacks.onTogglePause() },
      {
        key: 'test',
        width: 60,
        label: 'Test',
        onClick: () => this.callbacks.onDepositTestPatterns(),
      },
      { key: 'brush', width: 108, label: 'Brush:OFF', onClick: () => this.callbacks.onCycleBrush() },
      { key: 'traits', width: 70, label: 'Traits', onClick: () => this.callbacks.onToggleTraits() },
      {
        key: 'pheromones',
        width: 70,
        label: 'Phero',
        onClick: () => this.callbacks.onTogglePheromones(),
      },
      {
        key: 'layer',
        width: 76,
        label: 'Under',
        onClick: () => this.callbacks.onToggleLayer(),
      },
    ];

    for (const spec of specs) {
      const btn = this.createButton(0, 0, spec.width, cfg.BUTTON_HEIGHT, spec.label, spec.onClick);
      this.buttons[spec.key] = btn;
      this.orderedToolbarButtons.push(btn);
      this.barContainer.add(btn.container);
    }

    // Bottom-right vertical zoom cluster (>= 44px touch targets)
    const zoomWidth = 54;
    this.zoomInBtn = this.createButton(
      0,
      0,
      zoomWidth,
      cfg.BUTTON_HEIGHT,
      '+',
      () => this.callbacks.onZoomIn(),
      '22px'
    );
    this.zoomReadoutBtn = this.createButton(
      0,
      0,
      zoomWidth,
      cfg.BUTTON_HEIGHT,
      '100%',
      () => this.callbacks.onResetView(),
      '12px'
    );
    this.zoomOutBtn = this.createButton(
      0,
      0,
      zoomWidth,
      cfg.BUTTON_HEIGHT,
      '−',
      () => this.callbacks.onZoomOut(),
      '22px'
    );
    this.centerBtn = this.createButton(
      0,
      0,
      zoomWidth,
      cfg.BUTTON_HEIGHT,
      '⌖',
      () => this.callbacks.onCenterColony(),
      '20px'
    );
    this.zoomContainer.add([
      this.zoomInBtn.container,
      this.zoomReadoutBtn.container,
      this.zoomOutBtn.container,
      this.centerBtn.container,
    ]);

    // Diagnostics readout tucked neatly below the HUD bar
    this.diagnosticsText = scene.add
      .text(scene.scale.width - diagCfg.MARGIN_X, diagCfg.Y, '', {
        fontSize: diagCfg.FONT_SIZE,
        color: this.theme.uiColors.title,
        backgroundColor: '#000000cc',
        padding: { x: 8, y: 5 },
        resolution: this.textResolution,
      })
      .setOrigin(1, 0)
      .setDepth(diagCfg.DEPTH)
      .setVisible(initialState.diagnosticsVisible);

    // Error / status toast banner (bottom-center above debug bar)
    this.toastText = scene.add
      .text(scene.scale.width / 2, scene.scale.height - 96, '', {
        fontSize: '13px',
        color: '#ffffff',
        backgroundColor: '#8b2635ee',
        padding: { x: 12, y: 8 },
        wordWrap: { width: Math.min(720, scene.scale.width - 48) },
        resolution: this.textResolution,
      })
      .setOrigin(0.5, 1)
      .setDepth(diagCfg.DEPTH + 5)
      .setVisible(false)
      .setInteractive({ useHandCursor: true });

    this.toastText.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event?.stopPropagation?.();
      this.toastText.setVisible(false);
    });

    // Dedicated HUD camera that never zooms or scrolls
    this.hudElements = [
      this.titleText,
      this.instructionsText,
      this.legendText,
      this.overlayStatusText,
      this.debugText,
      this.metricsText,
      this.rootContainer,
      this.zoomContainer,
      this.diagnosticsText,
      this.toastText,
    ];

    this.hudCamera = this.scene.cameras.add(0, 0, scene.scale.width, scene.scale.height);
    this.scene.cameras.main.ignore(this.hudElements);
    const hudSet = new Set<Phaser.GameObjects.GameObject>(this.hudElements);
    for (const child of this.scene.children.list) {
      if (!hudSet.has(child)) {
        this.hudCamera.ignore(child);
      }
    }

    // Capture runtime errors visually for iPad Safari (where F12 DevTools are unavailable)
    this.onWindowError = (event: ErrorEvent) => {
      this.showToast(`Error: ${event.message || 'Unhandled runtime error'}`, true);
    };
    this.onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason =
        event.reason instanceof Error ? event.reason.message : String(event.reason ?? 'Unknown');
      this.showToast(`Promise Error: ${reason}`, true);
    };
    window.addEventListener('error', this.onWindowError);
    window.addEventListener('unhandledrejection', this.onUnhandledRejection);

    this.syncState(initialState);
    this.layout(scene.scale.width, scene.scale.height);
  }

  /**
   * Ignore any world GameObject created after TouchHud construction.
   */
  public ignoreWorldObject(obj: Phaser.GameObjects.GameObject): void {
    if (!this.destroyed) {
      this.hudCamera.ignore(obj);
    }
  }

  /**
   * Responsive layout for desktop, iPad landscape/portrait, and Split View resize.
   */
  public layout(width: number, height: number): void {
    if (this.destroyed) return;

    this.hudCamera.setViewport(0, 0, width, height);

    const cfg = SCENE_CONFIG.TOUCH_HUD;
    const compact = width < 720;
    const veryCompact = width < 540;

    // Top-right toggle button
    const toggleX = width - cfg.MARGIN_X - cfg.TOGGLE_WIDTH / 2;
    const topRowY = cfg.MARGIN_Y + cfg.BUTTON_HEIGHT / 2;
    this.toggleButton.container.setPosition(toggleX, topRowY);
    this.toggleBounds.setTo(
      toggleX - cfg.TOGGLE_WIDTH / 2,
      topRowY - cfg.BUTTON_HEIGHT / 2,
      cfg.TOGGLE_WIDTH,
      cfg.BUTTON_HEIGHT
    );

    // Lay out toolbar buttons right-to-left, wrapping to a second row on narrow viewports
    const minLeftMargin = compact ? cfg.MARGIN_X : 240;
    let cursorRight = width - cfg.MARGIN_X - cfg.TOGGLE_WIDTH - cfg.BUTTON_GAP;
    let rowY = topRowY;
    let minBarLeft = cursorRight;
    let maxBarRight = cursorRight;
    let maxBarBottom = topRowY + cfg.BUTTON_HEIGHT / 2;

    for (const btn of this.orderedToolbarButtons) {
      if (cursorRight - btn.width < minLeftMargin && cursorRight < width - cfg.MARGIN_X - cfg.TOGGLE_WIDTH - cfg.BUTTON_GAP) {
        rowY += cfg.BUTTON_HEIGHT + cfg.BUTTON_GAP;
        cursorRight = width - cfg.MARGIN_X;
      }
      const centerX = cursorRight - btn.width / 2;
      btn.container.setPosition(centerX, rowY);
      minBarLeft = Math.min(minBarLeft, centerX - btn.width / 2);
      maxBarRight = Math.max(maxBarRight, centerX + btn.width / 2);
      maxBarBottom = Math.max(maxBarBottom, rowY + cfg.BUTTON_HEIGHT / 2);
      cursorRight -= btn.width + cfg.BUTTON_GAP;
    }

    this.barBounds.setTo(
      minBarLeft - 4,
      topRowY - cfg.BUTTON_HEIGHT / 2 - 4,
      Math.max(0, maxBarRight - minBarLeft + 8),
      maxBarBottom - (topRowY - cfg.BUTTON_HEIGHT / 2) + 8
    );

    // Top-left title & instructions (hide verbose hints on compact screens so they stay clean)
    const headerBaseY = this.collapsed ? cfg.MARGIN_Y : Math.max(cfg.MARGIN_Y + 48, maxBarBottom + 8);
    this.titleText.setPosition(SCENE_CONFIG.TITLE.X, SCENE_CONFIG.TITLE.Y);
    this.instructionsText.setPosition(
      SCENE_CONFIG.INSTRUCTIONS.X,
      width < 920 && !this.collapsed ? headerBaseY : SCENE_CONFIG.INSTRUCTIONS.Y
    );
    this.legendText.setPosition(
      SCENE_CONFIG.LEGEND.X,
      this.instructionsText.y + 22
    );
    this.overlayStatusText.setPosition(
      SCENE_CONFIG.LEGEND.X,
      this.legendText.y + 20
    );

    this.instructionsText.setVisible(!compact);
    this.legendText.setVisible(!veryCompact);
    this.overlayStatusText.setVisible(!compact);

    // Diagnostics readout tucked neatly below active toolbar rows
    const diagY = this.collapsed
      ? topRowY + cfg.BUTTON_HEIGHT / 2 + 8
      : maxBarBottom + 8;
    this.diagnosticsText.setPosition(width - SCENE_CONFIG.DIAGNOSTICS.MARGIN_X, diagY);

    // Bottom-right vertical zoom cluster
    const zoomColX = width - cfg.MARGIN_X - this.zoomReadoutBtn.width / 2;
    let bottomCursor = height - cfg.MARGIN_Y;
    const zoomGap = 4;

    this.centerBtn.container.setPosition(zoomColX, bottomCursor - this.centerBtn.height / 2);
    bottomCursor -= this.centerBtn.height + cfg.BUTTON_GAP;

    this.zoomOutBtn.container.setPosition(zoomColX, bottomCursor - this.zoomOutBtn.height / 2);
    bottomCursor -= this.zoomOutBtn.height + zoomGap;

    this.zoomReadoutBtn.container.setPosition(zoomColX, bottomCursor - this.zoomReadoutBtn.height / 2);
    bottomCursor -= this.zoomReadoutBtn.height + zoomGap;

    this.zoomInBtn.container.setPosition(zoomColX, bottomCursor - this.zoomInBtn.height / 2);
    const zoomTop = bottomCursor - this.zoomInBtn.height;

    this.zoomBounds.setTo(
      zoomColX - this.zoomReadoutBtn.width / 2 - 4,
      zoomTop - 4,
      this.zoomReadoutBtn.width + 8,
      height - cfg.MARGIN_Y - zoomTop + 8
    );

    // Bottom-left debug & metrics stack (wrapped so it never collides with zoom cluster)
    const statusFontSize = veryCompact ? '11px' : compact ? '12px' : SCENE_CONFIG.DEBUG.FONT_SIZE;
    this.debugText.setFontSize(statusFontSize);
    this.metricsText.setFontSize(statusFontSize);

    const maxStatusWidth = Math.max(180, width - cfg.MARGIN_X * 3 - this.zoomReadoutBtn.width);
    this.debugText.setWordWrapWidth(maxStatusWidth, true);
    this.metricsText.setWordWrapWidth(maxStatusWidth, true);

    this.debugText.setPosition(SCENE_CONFIG.DEBUG.X, height - cfg.MARGIN_Y);
    const debugHeight = Math.max(this.debugText.height, 24);
    this.metricsText.setPosition(SCENE_CONFIG.DEBUG.X, height - cfg.MARGIN_Y - debugHeight - 6);

    // Toast banner
    this.toastText.setPosition(width / 2, Math.max(120, height - 96));
    this.toastText.setWordWrapWidth(Math.min(720, width - 48), true);
  }

  /**
   * Update visual active states and labels to match MainScene state.
   */
  public syncState(state: TouchHudState): void {
    this.styleButton(this.buttons.pheromones, state.pheromonesVisible, 0x2f6f4e);
    this.styleButton(this.buttons.traits, state.traitsVisible, 0x2f6f4e);
    this.styleButton(this.buttons.diag, state.diagnosticsVisible, 0x2f5f7f);
    this.styleButton(this.buttons.pause, state.paused, 0x8b5a2b);
    this.styleButton(this.buttons.speed, state.speedMultiplier > 1, 0x2f6f4e);

    const layerBtn = this.buttons.layer;
    if (layerBtn) {
      const isUnderground = state.activeLayer === 'underground';
      layerBtn.label.setText(isUnderground ? 'Surface' : 'Under');
      this.styleButton(layerBtn, isUnderground, 0x704214);
    }
    this.titleText.setText(
      state.activeLayer === 'underground' ? 'Ants! (Nest)' : SCENE_CONFIG.TITLE.TEXT
    );

    const brushBtn = this.buttons.brush;
    if (brushBtn) {
      brushBtn.label.setText(`Brush:${state.brushMode}`);
      const brushAccent =
        state.brushMode === 'FOOD'
          ? 0x8b2c2c
          : state.brushMode === 'NEST'
            ? 0x2c4a8b
            : state.brushMode === 'DANGER'
              ? 0x756614
              : 0x1e2420;
      this.styleButton(brushBtn, state.brushMode !== 'OFF', brushAccent);
    }

    const pauseBtn = this.buttons.pause;
    if (pauseBtn) {
      pauseBtn.label.setText(state.paused ? 'Play' : 'Pause');
    }

    const speedBtn = this.buttons.speed;
    if (speedBtn) {
      speedBtn.label.setText(`${state.speedMultiplier}x`);
    }

    this.diagnosticsText.setVisible(state.diagnosticsVisible);
  }

  public setZoomLevel(zoom: number): void {
    if (this.destroyed) return;
    const pct = zoom * 100;
    const text = pct < 10 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`;
    this.zoomReadoutBtn.label.setText(text);
  }

  public setOverlayStatusText(text: string): void {
    if (this.destroyed) return;
    this.overlayStatusText.setText(text);
  }

  public setDebugText(text: string): void {
    if (this.destroyed) return;
    this.debugText.setText(text);
    const debugHeight = Math.max(this.debugText.height, 24);
    this.metricsText.setY(this.scene.scale.height - SCENE_CONFIG.TOUCH_HUD.MARGIN_Y - debugHeight - 6);
  }

  public setMetricsText(text: string): void {
    if (this.destroyed) return;
    this.metricsText.setText(text);
  }

  /**
   * Refresh live diagnostics readout text.
   */
  public updateDiagnostics(info: {
    fps: number;
    tickMs: number;
    seed: number;
    antCount: number;
    speedMultiplier: number;
    paused: boolean;
  }): void {
    if (!this.diagnosticsText.visible) return;
    const speedLabel = info.paused ? 'PAUSED' : `${info.speedMultiplier}x`;
    this.diagnosticsText.setText(
      `FPS: ${info.fps.toFixed(0)} | Tick: ${info.tickMs.toFixed(2)}ms | Seed: ${info.seed} | Ants: ${info.antCount} | ${speedLabel}`
    );
  }

  /**
   * Show a brief status or error toast on screen.
   */
  public showToast(message: string, isError: boolean = false): void {
    if (this.destroyed) return;
    this.toastText.setStyle({
      backgroundColor: isError ? '#8b2635ee' : '#1b3a2aee',
    });
    this.toastText.setText(message);
    this.toastText.setVisible(true);

    if (this.toastTimer) {
      this.toastTimer.remove(false);
    }
    this.toastTimer = this.scene.time.delayedCall(SCENE_CONFIG.DIAGNOSTICS.TOAST_DURATION_MS, () => {
      if (!this.destroyed) {
        this.toastText.setVisible(false);
      }
    });
  }

  /**
   * Returns true if pointer coordinates fall inside any visible Touch HUD element or toast.
   * Prevents active pheromone brush mode or camera pan from acting under HUD taps.
   */
  public isPointerOverHud(x: number, y: number): boolean {
    if (this.destroyed) return false;
    if (this.toggleBounds.contains(x, y)) {
      return true;
    }
    if (!this.collapsed && this.barBounds.contains(x, y)) {
      return true;
    }
    if (this.zoomBounds.contains(x, y)) {
      return true;
    }
    if (this.toastText.visible && this.toastText.getBounds().contains(x, y)) {
      return true;
    }
    return false;
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('error', this.onWindowError);
    window.removeEventListener('unhandledrejection', this.onUnhandledRejection);
    if (this.toastTimer) {
      this.toastTimer.remove(false);
      this.toastTimer = undefined;
    }
    if (this.hudCamera) {
      this.scene.cameras.remove(this.hudCamera);
    }
    for (const el of this.hudElements) {
      el.destroy();
    }
    this.hudElements = [];
  }

  private createButton(
    x: number,
    y: number,
    width: number,
    height: number,
    text: string,
    onClick: () => void,
    fontSize: string = SCENE_CONFIG.TOUCH_HUD.FONT_SIZE
  ): HudButtonElements {
    const container = this.scene.add.container(x, y);

    const borderHex = Phaser.Display.Color.HexStringToColor(this.theme.uiColors.text).color;
    const bg = this.scene.add
      .rectangle(0, 0, width, height, 0x111111, 0.82)
      .setStrokeStyle(1.5, borderHex, 0.85);

    const label = this.scene.add
      .text(0, 0, text, {
        fontSize,
        color: this.theme.uiColors.title,
        fontStyle: 'bold',
        resolution: this.textResolution,
      })
      .setOrigin(0.5);

    container.add([bg, label]);
    container.setSize(width, height);
    container.setInteractive({ useHandCursor: true });

    container.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      // Prevent touch/click from bleeding into world interactions
      pointer.event?.stopPropagation?.();
      onClick();
    });

    return { container, bg, label, width, height };
  }

  private styleButton(
    btn: HudButtonElements | undefined,
    active: boolean,
    activeColor: number
  ): void {
    if (!btn) return;
    const inactiveFill = this.theme.id === 'blackWhite' ? 0x1a1a1a : 0x111811;
    const activeFill = this.theme.id === 'blackWhite' ? 0x555555 : activeColor;
    btn.bg.setFillStyle(active ? activeFill : inactiveFill, active ? 0.95 : 0.8);
  }
}
