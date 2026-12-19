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
}

export interface TouchHudCallbacks {
  onTogglePheromones: () => void;
  onToggleTraits: () => void;
  onCycleBrush: () => void;
  onDepositTestPatterns: () => void;
  onTogglePause: () => void;
  onCycleSpeed: () => void;
  onToggleDiagnostics: () => void;
  onReturnToMenu: () => void;
}

interface HudButtonElements {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  width: number;
}

/**
 * Collapsible, theme-aware on-canvas Touch HUD for MainScene.
 * Provides >= 44x44px hit targets with full parity for all keyboard shortcuts,
 * plus a toggleable diagnostics readout and uncaught error toast for iPad Safari.
 */
export class TouchHud {
  private scene: Phaser.Scene;
  private theme: Theme;
  private callbacks: TouchHudCallbacks;
  private collapsed: boolean = false;
  private destroyed: boolean = false;

  private rootContainer: Phaser.GameObjects.Container;
  private barContainer: Phaser.GameObjects.Container;
  private toggleButton: HudButtonElements;
  private buttons: Record<string, HudButtonElements> = {};
  private barBounds: Phaser.Geom.Rectangle = new Phaser.Geom.Rectangle();
  private toggleBounds: Phaser.Geom.Rectangle = new Phaser.Geom.Rectangle();

  private diagnosticsText: Phaser.GameObjects.Text;
  private toastText: Phaser.GameObjects.Text;
  private toastTimer?: Phaser.Time.TimerEvent;

  private onWindowError: (event: ErrorEvent) => void;
  private onUnhandledRejection: (event: PromiseRejectionEvent) => void;

  constructor(
    scene: Phaser.Scene,
    theme: Theme,
    initialState: TouchHudState,
    callbacks: TouchHudCallbacks
  ) {
    this.scene = scene;
    this.theme = theme;
    this.callbacks = callbacks;

    const cfg = SCENE_CONFIG.TOUCH_HUD;
    this.rootContainer = scene.add.container(0, 0).setDepth(cfg.DEPTH);
    this.barContainer = scene.add.container(0, 0);
    this.rootContainer.add(this.barContainer);

    // Top-right collapse/expand toggle (>= 44x44px)
    const toggleX = scene.scale.width - cfg.MARGIN_X - cfg.TOGGLE_WIDTH / 2;
    const toggleY = cfg.MARGIN_Y + cfg.BUTTON_HEIGHT / 2;
    this.toggleButton = this.createButton(toggleX, toggleY, cfg.TOGGLE_WIDTH, '✕', () => {
      this.collapsed = !this.collapsed;
      this.barContainer.setVisible(!this.collapsed);
      this.toggleButton.label.setText(this.collapsed ? '☰' : '✕');
    });
    this.rootContainer.add(this.toggleButton.container);
    this.toggleBounds.setTo(
      toggleX - cfg.TOGGLE_WIDTH / 2,
      toggleY - cfg.BUTTON_HEIGHT / 2,
      cfg.TOGGLE_WIDTH,
      cfg.BUTTON_HEIGHT
    );

    // Build control buttons laid out right-to-left next to the toggle pill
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
    ];

    let cursorRight = scene.scale.width - cfg.MARGIN_X - cfg.TOGGLE_WIDTH - cfg.BUTTON_GAP;
    let minLeft = cursorRight;
    const maxRight = cursorRight;

    for (const spec of specs) {
      const centerX = cursorRight - spec.width / 2;
      const btn = this.createButton(centerX, toggleY, spec.width, spec.label, spec.onClick);
      this.buttons[spec.key] = btn;
      this.barContainer.add(btn.container);
      cursorRight -= spec.width + cfg.BUTTON_GAP;
      minLeft = centerX - spec.width / 2;
    }

    this.barBounds.setTo(
      minLeft - 4,
      toggleY - cfg.BUTTON_HEIGHT / 2 - 4,
      maxRight - minLeft + 8,
      cfg.BUTTON_HEIGHT + 8
    );

    // Diagnostics readout tucked neatly below the HUD bar
    const diagCfg = SCENE_CONFIG.DIAGNOSTICS;
    this.diagnosticsText = scene.add
      .text(scene.scale.width - diagCfg.MARGIN_X, diagCfg.Y, '', {
        fontSize: diagCfg.FONT_SIZE,
        color: this.theme.uiColors.title,
        backgroundColor: '#000000cc',
        padding: { x: 8, y: 5 },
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
      })
      .setOrigin(0.5, 1)
      .setDepth(diagCfg.DEPTH + 5)
      .setVisible(false)
      .setInteractive({ useHandCursor: true });

    this.toastText.on('pointerdown', () => {
      this.toastText.setVisible(false);
    });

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
   * Prevents active pheromone brush mode from painting under HUD taps.
   */
  public isPointerOverHud(x: number, y: number): boolean {
    if (this.destroyed) return false;
    if (this.toggleBounds.contains(x, y)) {
      return true;
    }
    if (!this.collapsed && this.barBounds.contains(x, y)) {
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
    this.rootContainer.destroy(true);
    this.diagnosticsText.destroy();
    this.toastText.destroy();
  }

  private createButton(
    x: number,
    y: number,
    width: number,
    text: string,
    onClick: () => void
  ): HudButtonElements {
    const cfg = SCENE_CONFIG.TOUCH_HUD;
    const height = cfg.BUTTON_HEIGHT;
    const container = this.scene.add.container(x, y);

    const borderHex = Phaser.Display.Color.HexStringToColor(this.theme.uiColors.text).color;
    const bg = this.scene.add
      .rectangle(0, 0, width, height, 0x111111, 0.82)
      .setStrokeStyle(1.5, borderHex, 0.85);

    const label = this.scene.add
      .text(0, 0, text, {
        fontSize: cfg.FONT_SIZE,
        color: this.theme.uiColors.title,
        fontStyle: 'bold',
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

    return { container, bg, label, width };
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
