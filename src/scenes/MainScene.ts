import Phaser from 'phaser';
import { SCENE_CONFIG, THEME_CONFIG, WORLD_CONFIG } from '../config';
import { AntRenderer } from '../render/AntRenderer';
import { ColonyRenderer } from '../render/ColonyRenderer';
import { FoodSourceRenderer } from '../render/FoodSourceRenderer';
import { ObstacleRenderer } from '../render/ObstacleRenderer';
import { PheromoneRenderer } from '../render/PheromoneRenderer';
import { Ant } from '../sim/Ant';
import { AntState } from '../sim/AntState';
import { Obstacle } from '../sim/Obstacle';
import { PheromoneType } from '../sim/PheromoneType';
import { World } from '../sim/World';
import { SimulationSystem } from '../systems/SimulationSystem';
import { DebugOverlayName } from '../types/DebugHandle';
import { GameConfig } from '../types/GameConfig';
import { Theme } from '../types/Theme';
import { BrushMode, TouchHud } from './TouchHud';

const BRUSH_ORDER: readonly BrushMode[] = ['OFF', 'FOOD', 'NEST', 'DANGER'];

/**
 * Main game scene for Ants!
 * Wires up Phaser lifecycle to simulation system, procedural rendering,
 * desktop + iPad touch HUD parity, diagnostics, and window.__ANTS_DEBUG__.
 */
export class MainScene extends Phaser.Scene {
  private world!: World;
  private simulationSystem!: SimulationSystem;
  private antRenderer!: AntRenderer;
  private colonyRenderer!: ColonyRenderer;
  private obstacleRenderer!: ObstacleRenderer;
  private pheromoneRenderer!: PheromoneRenderer;
  private foodSourceRenderer!: FoodSourceRenderer;
  private touchHud!: TouchHud;
  private debugText!: Phaser.GameObjects.Text;
  private metricsText!: Phaser.GameObjects.Text;
  private pheromoneOverlayText!: Phaser.GameObjects.Text;
  private currentTheme!: Theme;

  private traitOverlayEnabled: boolean = false;
  private diagnosticsEnabled: boolean = false;
  private paused: boolean = false;
  private speedIndex: number = 0;
  private brushMode: BrushMode = 'OFF';
  private lastTickMs: number = 0;
  private isShutDown: boolean = false;

  constructor() {
    super({ key: 'MainScene' });
  }

  create(): void {
    // Get configuration from scene data (passed from MenuScene or URL query flags)
    const config = (this.scene.settings.data as Partial<GameConfig> | undefined) ?? {};
    const antCount = config.antCount ?? WORLD_CONFIG.INITIAL_ANT_COUNT;
    const themeId = config.theme ?? 'default';
    const seed = config.seed ?? Date.now() >>> 0;
    this.currentTheme = THEME_CONFIG[themeId];

    // Reset scene toggle states cleanly on every create()
    this.isShutDown = false;
    this.traitOverlayEnabled = Boolean(config.traits);
    this.diagnosticsEnabled = Boolean(config.debug);
    this.paused = false;
    this.brushMode = 'OFF';
    this.lastTickMs = 0;

    const speeds = SCENE_CONFIG.TOUCH_HUD.SPEED_LEVELS;
    const requestedSpeedIdx = config.speed !== undefined ? speeds.indexOf(config.speed) : 0;
    this.speedIndex = Math.max(requestedSpeedIdx, 0);

    // Set up camera and background with theme color
    this.cameras.main.setBackgroundColor(this.currentTheme.backgroundColor);

    // Initialize simulation with configured ant count and seed
    const worldWidth = this.scale.width;
    const worldHeight = this.scale.height;
    this.world = new World(worldWidth, worldHeight, seed);
    this.simulationSystem = new SimulationSystem(this.world);
    this.simulationSystem.initializeWorld(antCount);

    // Add test obstacles (hardcoded for MVP)
    this.addTestObstacles();

    // Initialize rendering with theme
    this.antRenderer = new AntRenderer(this, this.currentTheme);
    this.colonyRenderer = new ColonyRenderer(this, this.currentTheme);
    this.obstacleRenderer = new ObstacleRenderer(this, this.currentTheme);
    this.pheromoneRenderer = new PheromoneRenderer(this, this.currentTheme);
    this.foodSourceRenderer = new FoodSourceRenderer(this, this.currentTheme);

    if (config.pheromones) {
      this.pheromoneRenderer.setVisible(true);
    }

    // Display title with theme colors
    this.add
      .text(SCENE_CONFIG.TITLE.X, SCENE_CONFIG.TITLE.Y, SCENE_CONFIG.TITLE.TEXT, {
        fontSize: SCENE_CONFIG.TITLE.FONT_SIZE,
        color: this.currentTheme.uiColors.title,
        fontStyle: 'bold',
      })
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    // Display instructions
    this.add
      .text(
        SCENE_CONFIG.INSTRUCTIONS.X,
        SCENE_CONFIG.INSTRUCTIONS.Y,
        SCENE_CONFIG.INSTRUCTIONS.TEXT,
        {
          fontSize: SCENE_CONFIG.INSTRUCTIONS.FONT_SIZE,
          color: this.currentTheme.uiColors.text,
        }
      )
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    // State color legend (dynamic based on theme)
    const legendText = this.generateLegendText();
    this.add
      .text(SCENE_CONFIG.LEGEND.X, SCENE_CONFIG.LEGEND.Y, legendText, {
        fontSize: SCENE_CONFIG.LEGEND.FONT_SIZE,
        color: this.currentTheme.uiColors.textDim,
      })
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    // Overlay & brush status indicator
    this.pheromoneOverlayText = this.add
      .text(SCENE_CONFIG.LEGEND.X, SCENE_CONFIG.LEGEND.Y + 20, '', {
        fontSize: SCENE_CONFIG.LEGEND.FONT_SIZE,
        color: this.currentTheme.uiColors.textDim,
      })
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    // Debug: State distribution counter
    this.debugText = this.add
      .text(
        SCENE_CONFIG.DEBUG.X,
        this.scale.height - SCENE_CONFIG.DEBUG.Y_OFFSET_FROM_BOTTOM,
        '',
        {
          fontSize: SCENE_CONFIG.DEBUG.FONT_SIZE,
          color: this.currentTheme.uiColors.text,
          backgroundColor: SCENE_CONFIG.DEBUG.BACKGROUND_COLOR,
          padding: SCENE_CONFIG.DEBUG.PADDING,
        }
      )
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    // Colony metrics display
    this.metricsText = this.add
      .text(
        SCENE_CONFIG.DEBUG.X,
        this.scale.height - SCENE_CONFIG.DEBUG.Y_OFFSET_FROM_BOTTOM - 30,
        '',
        {
          fontSize: SCENE_CONFIG.DEBUG.FONT_SIZE,
          color: this.currentTheme.uiColors.text,
          backgroundColor: SCENE_CONFIG.DEBUG.BACKGROUND_COLOR,
          padding: SCENE_CONFIG.DEBUG.PADDING,
        }
      )
      .setDepth(SCENE_CONFIG.UI_DEPTH);

    // Collapsible Touch HUD with full keyboard parity (>= 44x44px hit targets)
    this.touchHud = new TouchHud(this, this.currentTheme, this.getHudState(), {
      onTogglePheromones: () => this.togglePheromones(),
      onToggleTraits: () => this.toggleTraits(),
      onCycleBrush: () => this.cycleBrushMode(),
      onDepositTestPatterns: () => this.depositTestPheromones(),
      onTogglePause: () => this.togglePause(),
      onCycleSpeed: () => this.cycleSpeed(),
      onToggleDiagnostics: () => this.toggleDiagnostics(),
      onReturnToMenu: () => this.returnToMenu(),
    });

    this.updateOverlayStatusText();
    this.setupKeyboardShortcuts();
    if (import.meta.env.DEV || this.diagnosticsEnabled) {
      this.registerDebugHandle();
    }

    // Ensure Phaser always invokes shutdown() on scene stop, restart, or game destroy
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.shutdown, this);

    // Prevent default context menu for right-click ergonomics
    this.input.mouse?.disableContextMenu();
  }

  update(_time: number, delta: number): void {
    // Clamp frame delta so background tab switches never destabilize integration
    const deltaTime = Math.min(delta / 1000, 0.05);
    const speedMultiplier = this.getSpeedMultiplier();

    if (!this.paused) {
      const tickStart = performance.now();
      for (let i = 0; i < speedMultiplier; i++) {
        this.simulationSystem.update(deltaTime);
      }
      this.lastTickMs = performance.now() - tickStart;
    }

    // Render pheromone overlay if visible (performance optimization)
    if (this.pheromoneRenderer.isVisible()) {
      this.pheromoneRenderer.render(this.world.pheromoneGrid);
    }

    // Render obstacles (background layer)
    this.obstacleRenderer.render(this.world.getObstacles());

    // Render colonies (nests)
    this.colonyRenderer.render(this.world.getColonies());

    // Render food sources
    this.foodSourceRenderer.render(this.world.foodSources);

    // Render ants on top
    const ants = this.world.getAllAnts();
    this.antRenderer.render(ants, this.traitOverlayEnabled);

    // Update UI & diagnostics
    this.updateDebugUI(ants);
    this.updateMetricsUI();
    this.touchHud.updateDiagnostics({
      fps: this.game.loop.actualFps,
      tickMs: this.lastTickMs,
      seed: this.world.seed,
      antCount: ants.length,
      speedMultiplier,
      paused: this.paused,
    });

    // Deposit pheromones ONLY when brush mode is explicitly enabled
    this.handleTestPheromoneDeposition();
  }

  private setupKeyboardShortcuts(): void {
    this.input.keyboard?.on('keydown-P', () => this.togglePheromones());
    this.input.keyboard?.on('keydown-Y', () => this.toggleTraits());
    this.input.keyboard?.on('keydown-T', () => this.depositTestPheromones());
    this.input.keyboard?.on('keydown-B', () => this.cycleBrushMode());
    this.input.keyboard?.on('keydown-D', () => this.toggleDiagnostics());
    this.input.keyboard?.on('keydown-SPACE', () => this.togglePause());
    this.input.keyboard?.on('keydown-R', () => this.returnToMenu());
  }

  private togglePheromones(): void {
    this.pheromoneRenderer.toggle();
    this.syncHudAndStatus();
  }

  private toggleTraits(): void {
    this.traitOverlayEnabled = !this.traitOverlayEnabled;
    this.syncHudAndStatus();
  }

  private cycleBrushMode(): void {
    const idx = BRUSH_ORDER.indexOf(this.brushMode);
    this.brushMode = BRUSH_ORDER[(idx + 1) % BRUSH_ORDER.length] ?? 'OFF';
    this.syncHudAndStatus();
  }

  private togglePause(): void {
    this.paused = !this.paused;
    this.syncHudAndStatus();
  }

  private cycleSpeed(): void {
    const levels = SCENE_CONFIG.TOUCH_HUD.SPEED_LEVELS;
    this.speedIndex = (this.speedIndex + 1) % levels.length;
    this.syncHudAndStatus();
  }

  private toggleDiagnostics(): void {
    this.diagnosticsEnabled = !this.diagnosticsEnabled;
    this.syncHudAndStatus();
  }

  private getSpeedMultiplier(): number {
    return SCENE_CONFIG.TOUCH_HUD.SPEED_LEVELS[this.speedIndex] ?? 1;
  }

  private getHudState() {
    return {
      pheromonesVisible: this.pheromoneRenderer.isVisible(),
      traitsVisible: this.traitOverlayEnabled,
      brushMode: this.brushMode,
      paused: this.paused,
      speedMultiplier: this.getSpeedMultiplier(),
      diagnosticsVisible: this.diagnosticsEnabled,
    };
  }

  private syncHudAndStatus(): void {
    this.touchHud.syncState(this.getHudState());
    this.updateOverlayStatusText();
  }

  private updateOverlayStatusText(): void {
    const pheromoneStatus = this.pheromoneRenderer.isVisible() ? 'ON' : 'OFF';
    const traitStatus = this.traitOverlayEnabled ? 'ON' : 'OFF';
    this.pheromoneOverlayText.setText(
      `P: Pheromones (${pheromoneStatus}) | Y: Traits (${traitStatus}) | B: Brush (${this.brushMode}) | Space: Pause`
    );
  }

  /**
   * Paint pheromones only when an explicit BrushMode is active and pointer is not over the Touch HUD.
   * Prevents accidental single-finger touch painting on iPad Safari.
   */
  private handleTestPheromoneDeposition(): void {
    if (this.brushMode === 'OFF') return;

    const pointer = this.input.activePointer;
    if (!pointer.isDown) return;
    if (this.touchHud.isPointerOverHud(pointer.x, pointer.y)) return;

    const pheromoneType =
      this.brushMode === 'FOOD'
        ? PheromoneType.FOOD
        : this.brushMode === 'NEST'
          ? PheromoneType.NEST
          : PheromoneType.DANGER;

    this.world.pheromoneGrid.deposit(pointer.x, pointer.y, pheromoneType, 0.5);
  }

  private registerDebugHandle(): void {
    window.__ANTS_DEBUG__ = {
      getSceneKey: () => this.scene.key,
      getSeed: () => this.world.seed,
      getMetrics: () => {
        const colony = this.world.getColonies()[0];
        return {
          fps: Number(this.game.loop.actualFps.toFixed(1)),
          tickMs: Number(this.lastTickMs.toFixed(3)),
          antCount: this.world.getAllAnts().length,
          foodStored: Number((colony?.foodStored ?? 0).toFixed(3)),
          foodGatheredRate: Number((colony?.foodGatheredRate ?? 0).toFixed(3)),
          foodConsumedRate: Number((colony?.foodConsumedRate ?? 0).toFixed(3)),
          surplusRate: Number((colony?.surplusRate ?? 0).toFixed(3)),
          colonyStatus: colony ? colony.getHealthStatus() : 'dead',
          paused: this.paused,
          speedMultiplier: this.getSpeedMultiplier(),
          pheromonesVisible: this.pheromoneRenderer.isVisible(),
          traitsVisible: this.traitOverlayEnabled,
          diagnosticsVisible: this.diagnosticsEnabled,
          brushMode: this.brushMode,
        };
      },
      getStateCounts: () => this.countAntStates(this.world.getAllAnts()),
      step: (ticks: number, dt: number = 1 / 60) => {
        const safeTicks = Math.max(0, Math.min(10000, Math.floor(ticks)));
        const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 60;
        const start = performance.now();
        for (let i = 0; i < safeTicks; i++) {
          this.simulationSystem.tick(safeDt);
        }
        this.lastTickMs = safeTicks > 0 ? (performance.now() - start) / safeTicks : 0;
      },
      setOverlay: (name: DebugOverlayName, enabled: boolean) => {
        if (name === 'pheromones') {
          this.pheromoneRenderer.setVisible(enabled);
        } else if (name === 'traits') {
          this.traitOverlayEnabled = enabled;
        } else if (name === 'diagnostics') {
          this.diagnosticsEnabled = enabled;
        }
        this.syncHudAndStatus();
      },
      setSpeed: (multiplier: number) => {
        const idx = SCENE_CONFIG.TOUCH_HUD.SPEED_LEVELS.indexOf(multiplier);
        if (idx >= 0) {
          this.speedIndex = idx;
          this.syncHudAndStatus();
        }
      },
      setPaused: (paused: boolean) => {
        this.paused = paused;
        this.syncHudAndStatus();
      },
    };
  }

  /**
   * Generate color legend text based on current theme
   */
  private generateLegendText(): string {
    const colors = this.currentTheme.antColors;

    const getColorName = (hex: number): string => {
      const r = (hex >> 16) & 0xff;
      const g = (hex >> 8) & 0xff;
      const b = hex & 0xff;

      if (r < 80 && g < 80 && b < 80) return 'Dark Gray';
      if (r > 200 && g > 200 && b > 200) return 'White';
      if (Math.abs(r - g) < 30 && Math.abs(g - b) < 30) {
        if (r < 100) return 'Dark Gray';
        if (r < 150) return 'Gray';
        return 'Light Gray';
      }
      if (r > g && r > b) {
        if (g > 100 && b < 100) return 'Orange';
        if (b > 100) return 'Pink';
        return 'Red';
      }
      if (g > r && g > b) return 'Green';
      if (b > r && b > g) return 'Blue';
      if (r > 150 && g > 100 && b < 100) return 'Brown';
      if (g > 150 && b > 150) return 'Cyan';
      return 'Gray';
    };

    const idleColor = getColorName(colors.idle);
    const wanderingColor = getColorName(colors.wandering);
    const foragingColor = getColorName(colors.foraging);
    const returningColor = getColorName(colors.returning);

    return `Colors: ${idleColor}=Idle, ${wanderingColor}=Wandering, ${foragingColor}=Foraging, ${returningColor}=Returning`;
  }

  /**
   * Deposit test pheromones in patterns (triggered by 'T' key or HUD Test button)
   */
  private depositTestPheromones(): void {
    const centerX = this.scale.width / 2;
    const centerY = this.scale.height / 2;

    for (let i = 0; i < 150; i++) {
      this.world.pheromoneGrid.deposit(centerX - 75 + i, centerY - 100, PheromoneType.FOOD, 3.0);
    }

    for (let i = 0; i < 150; i++) {
      this.world.pheromoneGrid.deposit(centerX - 75 + i, centerY, PheromoneType.NEST, 3.0);
    }

    for (let x = 0; x < 60; x++) {
      for (let y = 0; y < 60; y++) {
        this.world.pheromoneGrid.deposit(centerX - 30 + x, centerY + 50 + y, PheromoneType.DANGER, 2.0);
      }
    }

    this.touchHud.showToast('Test pheromones deposited (enable Phero overlay to view)');
  }

  private countAntStates(ants: Ant[]): Record<string, number> {
    const stateCounts: Record<string, number> = {
      [AntState.IDLE]: 0,
      [AntState.WANDERING]: 0,
      [AntState.FORAGING]: 0,
      [AntState.RETURNING]: 0,
    };

    for (const ant of ants) {
      stateCounts[ant.state] = (stateCounts[ant.state] ?? 0) + 1;
    }

    return stateCounts;
  }

  private updateDebugUI(ants: Ant[]): void {
    const stateCounts = this.countAntStates(ants);
    const debugInfo = [
      `Total: ${ants.length}`,
      `Idle: ${stateCounts[AntState.IDLE] ?? 0}`,
      `Wandering: ${stateCounts[AntState.WANDERING] ?? 0}`,
      `Foraging: ${stateCounts[AntState.FORAGING] ?? 0}`,
      `Returning: ${stateCounts[AntState.RETURNING] ?? 0}`,
    ].join(' | ');

    this.debugText.setText(debugInfo);
  }

  private updateMetricsUI(): void {
    const colony = this.world.getColonies()[0];
    if (!colony) return;

    const healthStatus = colony.getHealthStatus();
    const surplus = colony.surplusRate;
    const surplusStr = surplus >= 0 ? `+${surplus.toFixed(2)}` : `${surplus.toFixed(2)}`;

    const metricsInfo = [
      `Food: ${colony.foodStored.toFixed(1)}`,
      `Eaten: ${colony.foodConsumedRate.toFixed(2)}/s`,
      `Gathered: ${colony.foodGatheredRate.toFixed(2)}/s`,
      `Surplus: ${surplusStr}/s`,
      `Status: ${healthStatus}`,
    ].join(' | ');

    this.metricsText.setText(metricsInfo);
  }

  private addTestObstacles(): void {
    const centerX = this.scale.width / 2;
    const centerY = this.scale.height / 2;

    this.world.addObstacle(new Obstacle(centerX / 2, centerY / 2, 35));
    this.world.addObstacle(new Obstacle(centerX * 1.5, centerY / 2, 30));
    this.world.addObstacle(new Obstacle(centerX / 2, centerY * 1.5, 40));
    this.world.addObstacle(new Obstacle(centerX * 1.5, centerY * 1.5, 45));
    this.world.addObstacle(new Obstacle(150, centerY, 25));
  }

  private returnToMenu(): void {
    this.scene.start('MenuScene');
  }

  shutdown(): void {
    if (this.isShutDown) return;
    this.isShutDown = true;
    this.events.off(Phaser.Scenes.Events.DESTROY, this.shutdown, this);

    if (window.__ANTS_DEBUG__?.getSceneKey() === this.scene.key) {
      delete window.__ANTS_DEBUG__;
    }

    if (this.input.keyboard) {
      this.input.keyboard.off('keydown-P');
      this.input.keyboard.off('keydown-Y');
      this.input.keyboard.off('keydown-T');
      this.input.keyboard.off('keydown-B');
      this.input.keyboard.off('keydown-D');
      this.input.keyboard.off('keydown-SPACE');
      this.input.keyboard.off('keydown-R');
    }

    this.touchHud?.destroy();
    this.antRenderer?.destroy();
    this.colonyRenderer?.destroy();
    this.obstacleRenderer?.destroy();
    this.pheromoneRenderer?.destroy();
    this.foodSourceRenderer?.destroy();
  }
}
