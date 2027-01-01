import Phaser from 'phaser';
import {
  CAMERA_CONFIG,
  RENDER_CONFIG,
  SCENE_CONFIG,
  THEME_CONFIG,
  UNDERGROUND_CONFIG,
  UNDERGROUND_RENDER_CONFIG,
  WORLD_CONFIG,
} from '../config';
import { AntRenderer } from '../render/AntRenderer';
import { ColonyRenderer } from '../render/ColonyRenderer';
import { EggRenderer } from '../render/EggRenderer';
import { FoodSourceRenderer } from '../render/FoodSourceRenderer';
import { GroundRenderer } from '../render/GroundRenderer';
import { ObstacleRenderer } from '../render/ObstacleRenderer';
import { PheromoneRenderer } from '../render/PheromoneRenderer';
import { QueenRenderer } from '../render/QueenRenderer';
import { UndergroundRenderer } from '../render/UndergroundRenderer';
import { Ant } from '../sim/Ant';
import { AntState } from '../sim/AntState';
import { Obstacle } from '../sim/Obstacle';
import { PheromoneType } from '../sim/PheromoneType';
import { World } from '../sim/World';
import { SimulationSystem } from '../systems/SimulationSystem';
import { DebugOverlayName } from '../types/DebugHandle';
import { GameConfig } from '../types/GameConfig';
import { Theme } from '../types/Theme';
import { CameraController } from './CameraController';
import { BrushMode, TouchHud } from './TouchHud';

const BRUSH_ORDER: readonly BrushMode[] = ['OFF', 'FOOD', 'NEST', 'DANGER'];

/**
 * Main game scene for Ants!
 * Wires up Phaser lifecycle to simulation system, procedural rendering,
 * 100× world camera navigation (desktop + iPad touch), Touch HUD parity,
 * diagnostics, and window.__ANTS_DEBUG__.
 */
export class MainScene extends Phaser.Scene {
  private world!: World;
  private simulationSystem!: SimulationSystem;
  private groundRenderer!: GroundRenderer;
  private antRenderer!: AntRenderer;
  private colonyRenderer!: ColonyRenderer;
  private obstacleRenderer!: ObstacleRenderer;
  private pheromoneRenderer!: PheromoneRenderer;
  private foodSourceRenderer!: FoodSourceRenderer;
  private undergroundRenderer!: UndergroundRenderer;
  private queenRenderer!: QueenRenderer;
  private eggRenderer!: EggRenderer;
  private worldBorderGraphics!: Phaser.GameObjects.Graphics;
  private cameraController!: CameraController;
  private touchHud!: TouchHud;
  private currentTheme!: Theme;

  private traitOverlayEnabled: boolean = false;
  private diagnosticsEnabled: boolean = false;
  private paused: boolean = false;
  private speedIndex: number = 0;
  private brushMode: BrushMode = 'OFF';
  private activeLayer: 'surface' | 'underground' = 'surface';
  private pheromonesVisibleOnSurface: boolean = false;
  private surfaceCameraState: { centerX: number; centerY: number; zoom: number } = {
    centerX: WORLD_CONFIG.WORLD_WIDTH / 2,
    centerY: WORLD_CONFIG.WORLD_HEIGHT / 2,
    zoom: 1.0,
  };
  private undergroundCameraState: { centerX: number; centerY: number; zoom: number } = {
    centerX: (UNDERGROUND_CONFIG.GRID_WIDTH * UNDERGROUND_CONFIG.TILE_SIZE) / 2,
    centerY: UNDERGROUND_CONFIG.SURFACE_SKY_ROWS * UNDERGROUND_CONFIG.TILE_SIZE + 96,
    zoom: UNDERGROUND_RENDER_CONFIG.DEFAULT_ZOOM,
  };
  private lastTickMs: number = 0;
  private lastBorderZoom: number = -1;
  private isShutDown: boolean = false;

  private handleResize?: (gameSize: Phaser.Structs.Size) => void;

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
    this.activeLayer = 'surface';
    this.pheromonesVisibleOnSurface = Boolean(config.pheromones);
    this.lastTickMs = 0;
    this.lastBorderZoom = -1;

    const speeds = SCENE_CONFIG.TOUCH_HUD.SPEED_LEVELS;
    const requestedSpeedIdx = config.speed !== undefined ? speeds.indexOf(config.speed) : 0;
    this.speedIndex = Math.max(requestedSpeedIdx, 0);

    // Set up camera and background with theme color
    this.cameras.main.setBackgroundColor(this.currentTheme.backgroundColor);

    // Initialize simulation with configured ant count, seed, and expanded world dimensions
    const worldWidth = WORLD_CONFIG.WORLD_WIDTH;
    const worldHeight = WORLD_CONFIG.WORLD_HEIGHT;
    this.world = new World(worldWidth, worldHeight, seed);
    this.simulationSystem = new SimulationSystem(this.world);

    // Place obstacles before initializeWorld() so starter food never spawns inside obstacles
    this.addTestObstacles();
    this.simulationSystem.initializeWorld(antCount);

    // Ground texture layer (must be created before TouchHud so hudCamera ignores it)
    this.groundRenderer = new GroundRenderer(this, this.currentTheme);
    this.groundRenderer.setDepth(RENDER_CONFIG.GROUND_DEPTH);

    // Draw subtle world boundary border so edges are visible when zoomed far out
    this.worldBorderGraphics = this.add.graphics().setDepth(RENDER_CONFIG.BORDER_DEPTH);
    this.drawWorldBorder(worldWidth, worldHeight);

    // Initialize rendering with theme and explicit layer ordering (all created before TouchHud so HUD camera ignores them)
    this.colonyRenderer = new ColonyRenderer(this, this.currentTheme);
    this.colonyRenderer.setDepth(RENDER_CONFIG.COLONY_DEPTH);
    this.pheromoneRenderer = new PheromoneRenderer(this, this.currentTheme);
    this.foodSourceRenderer = new FoodSourceRenderer(this, this.currentTheme);
    this.foodSourceRenderer.setDepth(RENDER_CONFIG.FOOD_DEPTH);
    this.obstacleRenderer = new ObstacleRenderer(this, this.currentTheme);
    this.obstacleRenderer.setDepth(RENDER_CONFIG.OBSTACLE_DEPTH);
    this.antRenderer = new AntRenderer(this, this.currentTheme);
    this.antRenderer.setDepth(RENDER_CONFIG.ANT_DEPTH);
    this.undergroundRenderer = new UndergroundRenderer(this, this.currentTheme);
    this.queenRenderer = new QueenRenderer(this, this.currentTheme);
    this.eggRenderer = new EggRenderer(this, this.currentTheme);

    if (config.pheromones) {
      this.pheromoneRenderer.setVisible(true);
    }

    const undergroundWorld = this.simulationSystem.getUndergroundWorld();
    this.surfaceCameraState = {
      centerX: worldWidth / 2,
      centerY: worldHeight / 2,
      zoom: 1.0,
    };
    if (undergroundWorld) {
      this.undergroundCameraState = {
        centerX: undergroundWorld.entrance.undergroundX + undergroundWorld.tileSize * 3,
        centerY: undergroundWorld.entrance.undergroundY + undergroundWorld.tileSize * 7,
        zoom: UNDERGROUND_RENDER_CONFIG.DEFAULT_ZOOM,
      };
    }

    // Initialize camera controller (touch pinch/pan, mouse wheel/drag, keyboard WASD/arrows/+/-)
    this.cameraController = new CameraController(this, this.cameras.main, {
      worldWidth,
      worldHeight,
      isSinglePointerPanEnabled: () => this.activeLayer === 'underground' || this.brushMode === 'OFF',
      isPointerBlocked: (x, y) => this.touchHud?.isPointerOverHud(x, y) ?? false,
      onCameraChange: () => {
        this.touchHud?.setZoomLevel(this.cameras.main.zoom);
      },
      onCenterRequested: () =>
        this.centerOnColony(
          this.activeLayer === 'underground' ? UNDERGROUND_RENDER_CONFIG.DEFAULT_ZOOM : 1.0
        ),
    });

    // Dedicated non-zooming HUD camera + collapsible Touch HUD (>= 44x44px hit targets)
    this.touchHud = new TouchHud(
      this,
      this.currentTheme,
      this.generateLegendText(),
      this.getHudState(),
      {
        onTogglePheromones: () => this.togglePheromones(),
        onToggleTraits: () => this.toggleTraits(),
        onCycleBrush: () => this.cycleBrushMode(),
        onDepositTestPatterns: () => this.depositTestPheromones(),
        onTogglePause: () => this.togglePause(),
        onCycleSpeed: () => this.cycleSpeed(),
        onToggleDiagnostics: () => this.toggleDiagnostics(),
        onToggleLayer: () => this.toggleLayer(),
        onReturnToMenu: () => this.returnToMenu(),
        onZoomIn: () => this.cameraController.zoomByFactor(1 + CAMERA_CONFIG.BUTTON_ZOOM_STEP),
        onZoomOut: () => this.cameraController.zoomByFactor(1 - CAMERA_CONFIG.BUTTON_ZOOM_STEP),
        onResetView: () =>
          this.centerOnColony(
            this.activeLayer === 'underground' ? UNDERGROUND_RENDER_CONFIG.DEFAULT_ZOOM : 1.0
          ),
        onCenterColony: () => {
          const targetZoom =
            this.activeLayer === 'underground'
              ? UNDERGROUND_RENDER_CONFIG.DEFAULT_ZOOM
              : this.cameras.main.zoom < 0.25
                ? 1.0
                : undefined;
          this.centerOnColony(targetZoom);
        },
      }
    );
    this.touchHud.setZoomLevel(this.cameras.main.zoom);

    if (config.layer === 'underground') {
      this.setActiveLayer('underground');
    } else {
      this.updateOverlayStatusText();
    }
    this.setupKeyboardShortcuts();
    if (import.meta.env.DEV || this.diagnosticsEnabled) {
      this.registerDebugHandle();
    }

    // Handle viewport resize and iPad orientation changes
    this.handleResize = (gameSize: Phaser.Structs.Size) => {
      const width = gameSize.width;
      const height = gameSize.height;
      this.cameras.main.setViewport(0, 0, width, height);
      this.touchHud.layout(width, height);
      this.cameraController.handleResize();
    };
    this.scale.on('resize', this.handleResize);

    // Ensure Phaser always invokes shutdown() on scene stop, restart, or game destroy
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.shutdown, this);

    // Prevent default context menu for right-click ergonomics
    this.input.mouse?.disableContextMenu();
  }

  update(time: number, delta: number): void {
    // Clamp frame delta so background tab switches never destabilize integration
    const deltaTime = Math.min(delta / 1000, 0.05);
    const timeSec = time / 1000;
    const speedMultiplier = this.getSpeedMultiplier();

    // Update camera panning (WASD/arrows + touch flick inertia)
    this.cameraController.update(deltaTime);

    // Update textured ground alignment & world border stroke width (surface only)
    if (this.activeLayer === 'surface') {
      this.groundRenderer.render(this.world.width, this.world.height);
      this.drawWorldBorder(this.world.width, this.world.height);
    }

    if (!this.paused) {
      const tickStart = performance.now();
      for (let i = 0; i < speedMultiplier; i++) {
        this.simulationSystem.update(deltaTime);
      }
      this.lastTickMs = performance.now() - tickStart;
    }

    const ants = this.world.getAllAnts();
    const undergroundWorld = this.simulationSystem.getUndergroundWorld();

    if (this.activeLayer === 'surface') {
      if (this.pheromoneRenderer.isVisible()) {
        this.pheromoneRenderer.render(this.world.pheromoneGrid);
      }
      this.obstacleRenderer.render(this.world.getObstacles());
      this.colonyRenderer.render(this.world.getColonies());
      this.foodSourceRenderer.render(this.world.foodSources, timeSec);
      this.antRenderer.render(ants, this.traitOverlayEnabled, timeSec, 'surface');
      this.handleTestPheromoneDeposition();
    } else if (undergroundWorld) {
      this.undergroundRenderer.render(undergroundWorld, this.world.getColonies()[0], ants);
      this.queenRenderer.render(undergroundWorld.queen);
      this.eggRenderer.render(undergroundWorld.eggs);
      this.antRenderer.render(ants, this.traitOverlayEnabled, timeSec, 'underground');
    }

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
  }

  private setupKeyboardShortcuts(): void {
    this.input.keyboard?.on('keydown-P', () => this.togglePheromones());
    this.input.keyboard?.on('keydown-Y', () => this.toggleTraits());
    this.input.keyboard?.on('keydown-T', () => this.depositTestPheromones());
    this.input.keyboard?.on('keydown-B', () => this.cycleBrushMode());
    this.input.keyboard?.on('keydown-D', () => this.toggleDiagnostics());
    this.input.keyboard?.on('keydown-U', () => this.toggleLayer());
    this.input.keyboard?.on('keydown-SPACE', () => this.togglePause());
    this.input.keyboard?.on('keydown-R', () => this.returnToMenu());
  }

  private toggleLayer(): void {
    this.setActiveLayer(this.activeLayer === 'surface' ? 'underground' : 'surface');
  }

  private setActiveLayer(layer: 'surface' | 'underground'): void {
    const undergroundWorld = this.simulationSystem.getUndergroundWorld();
    if (layer === 'underground' && !undergroundWorld) return;
    if (this.activeLayer === layer) return;

    // Persist outgoing layer's camera state
    if (this.activeLayer === 'surface') {
      this.surfaceCameraState = this.cameraController.getViewState();
      this.pheromonesVisibleOnSurface = this.pheromoneRenderer.isVisible();
    } else {
      this.undergroundCameraState = this.cameraController.getViewState();
    }

    this.activeLayer = layer;
    const isUnderground = layer === 'underground';

    // Toggle layer visibility
    this.groundRenderer.setVisible(!isUnderground);
    this.worldBorderGraphics.setVisible(!isUnderground);
    this.obstacleRenderer.setVisible(!isUnderground);
    this.colonyRenderer.setVisible(!isUnderground);
    this.foodSourceRenderer.setVisible(!isUnderground);
    this.pheromoneRenderer.setVisible(!isUnderground && this.pheromonesVisibleOnSurface);

    this.undergroundRenderer.setVisible(isUnderground);
    this.queenRenderer.setVisible(isUnderground);
    this.eggRenderer.setVisible(isUnderground);

    if (isUnderground && undergroundWorld) {
      this.cameras.main.setBackgroundColor(this.currentTheme.undergroundColors.dirtDark);
      this.cameraController.setWorldBounds(undergroundWorld.pixelWidth, undergroundWorld.pixelHeight);
      this.cameraController.centerOn(
        this.undergroundCameraState.centerX,
        this.undergroundCameraState.centerY,
        this.undergroundCameraState.zoom
      );
    } else {
      this.cameras.main.setBackgroundColor(this.currentTheme.backgroundColor);
      this.cameraController.setWorldBounds(this.world.width, this.world.height);
      this.cameraController.centerOn(
        this.surfaceCameraState.centerX,
        this.surfaceCameraState.centerY,
        this.surfaceCameraState.zoom
      );
    }

    this.syncHudAndStatus();
  }

  private togglePheromones(): void {
    if (this.activeLayer === 'underground') {
      this.pheromonesVisibleOnSurface = !this.pheromonesVisibleOnSurface;
      this.touchHud.showToast('Pheromone overlay applies to Surface view');
      this.syncHudAndStatus();
      return;
    }
    this.pheromoneRenderer.toggle();
    this.pheromonesVisibleOnSurface = this.pheromoneRenderer.isVisible();
    this.syncHudAndStatus();
  }

  private toggleTraits(): void {
    this.traitOverlayEnabled = !this.traitOverlayEnabled;
    this.syncHudAndStatus();
  }

  private cycleBrushMode(): void {
    const idx = BRUSH_ORDER.indexOf(this.brushMode);
    this.brushMode = BRUSH_ORDER[(idx + 1) % BRUSH_ORDER.length] ?? 'OFF';

    // Automatically enable surface pheromone overlay when picking a brush without leaking it underground
    if (this.brushMode !== 'OFF') {
      this.pheromonesVisibleOnSurface = true;
      if (this.activeLayer === 'surface') {
        this.pheromoneRenderer.setVisible(true);
      } else {
        this.touchHud.showToast('Pheromone brush applies to Surface view');
      }
    }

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

  private centerOnColony(zoom?: number): void {
    if (this.activeLayer === 'underground') {
      const undergroundWorld = this.simulationSystem.getUndergroundWorld();
      if (undergroundWorld) {
        const tx = undergroundWorld.queen
          ? (undergroundWorld.entrance.undergroundX + undergroundWorld.queen.x) * 0.5
          : undergroundWorld.entrance.undergroundX;
        const ty = undergroundWorld.queen
          ? (undergroundWorld.entrance.undergroundY + undergroundWorld.queen.y) * 0.55
          : undergroundWorld.entrance.undergroundY + undergroundWorld.tileSize * 5;
        this.cameraController.centerOn(tx, ty, zoom);
        return;
      }
    }
    const colony = this.world.getColonies()[0];
    const targetX = colony ? colony.x : this.world.width / 2;
    const targetY = colony ? colony.y : this.world.height / 2;
    this.cameraController.centerOn(targetX, targetY, zoom);
  }

  private drawWorldBorder(worldWidth: number, worldHeight: number): void {
    const zoom = Math.max(this.cameras.main.zoom, 0.001);
    if (Math.abs(zoom - this.lastBorderZoom) < 0.0001) {
      return;
    }
    this.lastBorderZoom = zoom;
    const strokeWidth = Math.max(4, 2 / zoom);
    const borderColor = Phaser.Display.Color.HexStringToColor(this.currentTheme.uiColors.title).color;
    this.worldBorderGraphics.clear();
    this.worldBorderGraphics.lineStyle(strokeWidth, borderColor, 0.25);
    this.worldBorderGraphics.strokeRect(0, 0, worldWidth, worldHeight);
  }

  private getSpeedMultiplier(): number {
    return SCENE_CONFIG.TOUCH_HUD.SPEED_LEVELS[this.speedIndex] ?? 1;
  }

  private getHudState() {
    return {
      pheromonesVisible:
        this.activeLayer === 'surface'
          ? this.pheromoneRenderer.isVisible()
          : this.pheromonesVisibleOnSurface,
      traitsVisible: this.traitOverlayEnabled,
      brushMode: this.brushMode,
      paused: this.paused,
      speedMultiplier: this.getSpeedMultiplier(),
      diagnosticsVisible: this.diagnosticsEnabled,
      activeLayer: this.activeLayer,
    };
  }

  private syncHudAndStatus(): void {
    this.touchHud.syncState(this.getHudState());
    this.updateOverlayStatusText();
  }

  private updateOverlayStatusText(): void {
    const pheromoneStatus = this.pheromonesVisibleOnSurface ? 'ON' : 'OFF';
    const traitStatus = this.traitOverlayEnabled ? 'ON' : 'OFF';
    const layerLabel = this.activeLayer === 'underground' ? 'Underground' : 'Surface';
    this.touchHud.setOverlayStatusText(
      `U: View (${layerLabel}) | P: Pheromones (${pheromoneStatus}) | Y: Traits (${traitStatus}) | B: Brush (${this.brushMode}) | Space: Pause`
    );
  }

  /**
   * Paint pheromones only when an explicit BrushMode is active (or desktop right/middle click)
   * and pointer is not over the Touch HUD or mid-pinch.
   * Prevents accidental single-finger touch painting on iPad Safari.
   */
  private handleTestPheromoneDeposition(): void {
    if (this.cameraController.isPinching()) return;

    const pointer = this.input.activePointer;
    if (!pointer.isDown) return;
    if (this.touchHud.isPointerOverHud(pointer.x, pointer.y)) return;
    if (!this.cameraController.isWorldPointer(pointer.id)) return;

    const worldPos = this.cameraController.screenToWorld(pointer.x, pointer.y);

    if (this.brushMode !== 'OFF' && (pointer.wasTouch || pointer.leftButtonDown())) {
      const pheromoneType =
        this.brushMode === 'FOOD'
          ? PheromoneType.FOOD
          : this.brushMode === 'NEST'
            ? PheromoneType.NEST
            : PheromoneType.DANGER;

      this.world.pheromoneGrid.deposit(worldPos.x, worldPos.y, pheromoneType, 0.5);
      return;
    }

    if (!pointer.wasTouch) {
      if (pointer.rightButtonDown()) {
        this.world.pheromoneGrid.deposit(worldPos.x, worldPos.y, PheromoneType.NEST, 0.5);
      }
      if (pointer.middleButtonDown()) {
        this.world.pheromoneGrid.deposit(worldPos.x, worldPos.y, PheromoneType.DANGER, 0.5);
      }
    }
  }

  private registerDebugHandle(): void {
    window.__ANTS_DEBUG__ = {
      getSceneKey: () => this.scene.key,
      getSeed: () => this.world.seed,
      getMetrics: () => {
        const colony = this.world.getColonies()[0];
        const ants = this.world.getAllAnts();
        let undergroundAntCount = 0;
        for (let i = 0; i < ants.length; i++) {
          if (ants[i]?.currentLayer === 'underground') undergroundAntCount++;
        }
        const uw = this.simulationSystem.getUndergroundWorld();
        return {
          fps: Number(this.game.loop.actualFps.toFixed(1)),
          tickMs: Number(this.lastTickMs.toFixed(3)),
          antCount: ants.length,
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
          activeLayer: this.activeLayer,
          surfaceAntCount: ants.length - undergroundAntCount,
          undergroundAntCount,
          eggCount: uw?.eggs.length ?? 0,
          tunnelCount: uw?.tunnelCount ?? 0,
          chamberCount: uw?.chamberCount ?? 0,
          queenFoodReserve: Number((uw?.queen?.foodReserve ?? 0).toFixed(2)),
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
          this.pheromonesVisibleOnSurface = enabled;
          this.pheromoneRenderer.setVisible(this.activeLayer === 'surface' && enabled);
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
      setLayer: (layer: 'surface' | 'underground') => {
        this.setActiveLayer(layer);
      },
    };
  }

  /**
   * Generate color legend text based on current theme
   */
  private generateLegendText(): string {
    if (this.currentTheme.antVisual.useRealisticBlack) {
      return 'Ants: Black workers | Press Y (Traits) for role colors';
    }

    const colors = this.currentTheme.antColors;

    const getColorName = (hex: number): string => {
      const r = (hex >> 16) & 0xff;
      const g = (hex >> 8) & 0xff;
      const b = hex & 0xff;

      if (r < 80 && g < 80 && b < 80) return 'Dark Gray';
      if (r > 235 && g > 235 && b > 235) return 'White';
      if (Math.abs(r - g) < 30 && Math.abs(g - b) < 30) {
        if (r < 100) return 'Dark Gray';
        if (r < 180) return 'Gray';
        return 'Light Gray';
      }
      if (r > g && r > b) {
        if (g > 200 && b < 110) return 'Yellow';
        if (g > 130 && b >= 85 && b <= 130) return 'Tan';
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
    const diggingColor = getColorName(colors.digging);

    return `Colors: ${idleColor}=Idle, ${wanderingColor}=Wandering, ${foragingColor}=Foraging, ${returningColor}=Returning, ${diggingColor}=Digging`;
  }

  /**
   * Deposit test pheromones in patterns around the colony (triggered by 'T' key or HUD Test button)
   */
  private depositTestPheromones(): void {
    const centerX = this.world.width / 2;
    const centerY = this.world.height / 2;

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
      [AntState.DIGGING]: 0,
    };

    for (const ant of ants) {
      stateCounts[ant.state] = (stateCounts[ant.state] ?? 0) + 1;
    }

    return stateCounts;
  }

  private updateDebugUI(ants: Ant[]): void {
    const stateCounts = this.countAntStates(ants);
    let undergroundCount = 0;
    for (let i = 0; i < ants.length; i++) {
      if (ants[i]?.currentLayer === 'underground') undergroundCount++;
    }
    const surfaceCount = ants.length - undergroundCount;

    const debugInfo = [
      `Total: ${ants.length} (S:${surfaceCount} U:${undergroundCount})`,
      `Idle: ${stateCounts[AntState.IDLE] ?? 0}`,
      `Wandering: ${stateCounts[AntState.WANDERING] ?? 0}`,
      `Foraging: ${stateCounts[AntState.FORAGING] ?? 0}`,
      `Returning: ${stateCounts[AntState.RETURNING] ?? 0}`,
      `Digging: ${stateCounts[AntState.DIGGING] ?? 0}`,
    ].join(' | ');

    this.touchHud.setDebugText(debugInfo);
  }

  private updateMetricsUI(): void {
    const colony = this.world.getColonies()[0];
    if (!colony) return;

    if (this.activeLayer === 'underground') {
      const uw = this.simulationSystem.getUndergroundWorld();
      const queenFood = uw?.queen ? uw.queen.foodReserve.toFixed(1) : '0.0';
      const metricsInfo = [
        `Food: ${colony.foodStored.toFixed(1)}`,
        `Queen Reserve: ${queenFood}`,
        `Eggs: ${uw?.eggs.length ?? 0}`,
        `Tunnels: ${uw?.tunnelCount ?? 0}`,
        `Chambers: ${uw?.chamberCount ?? 0}`,
        `Status: ${colony.getHealthStatus()}`,
      ].join(' | ');
      this.touchHud.setMetricsText(metricsInfo);
      return;
    }

    const healthStatus = colony.getHealthStatus();
    const surplus = colony.surplusRate;
    const surplusStr = surplus >= 0 ? `+${surplus.toFixed(2)}` : `${surplus.toFixed(2)}`;
    const uw = this.simulationSystem.getUndergroundWorld();

    const metricsInfo = [
      `Food: ${colony.foodStored.toFixed(1)}`,
      `Eaten: ${colony.foodConsumedRate.toFixed(2)}/s`,
      `Gathered: ${colony.foodGatheredRate.toFixed(2)}/s`,
      `Surplus: ${surplusStr}/s`,
      `Eggs: ${uw?.eggs.length ?? 0}`,
      `Status: ${healthStatus}`,
    ].join(' | ');

    this.touchHud.setMetricsText(metricsInfo);
  }

  /**
   * Place deterministic obstacles around the colony and scattered across the 100× map.
   */
  private addTestObstacles(): void {
    const cfg = WORLD_CONFIG.OBSTACLES;
    const cx = this.world.width / 2;
    const cy = this.world.height / 2;

    const placed: Obstacle[] = [];

    const tryPlace = (x: number, y: number, r: number): boolean => {
      if (Math.hypot(x - cx, y - cy) < cfg.COLONY_CLEAR_RADIUS + r) return false;
      for (const existing of placed) {
        if (Math.hypot(x - existing.x, y - existing.y) < r + existing.radius + cfg.MIN_SPACING) {
          return false;
        }
      }
      for (const food of this.world.foodSources) {
        if (Math.hypot(x - food.x, y - food.y) < r + food.radius + cfg.MIN_SPACING) {
          return false;
        }
      }
      const obstacle = new Obstacle(x, y, r);
      placed.push(obstacle);
      this.world.addObstacle(obstacle);
      return true;
    };

    // Place a handful of local obstacles within initial camera view around the colony
    let localPlaced = 0;
    for (let attempts = 0; localPlaced < cfg.LOCAL_COUNT && attempts < 100; attempts++) {
      const r = cfg.LOCAL_MIN_RADIUS + this.world.rng() * (cfg.LOCAL_MAX_RADIUS - cfg.LOCAL_MIN_RADIUS);
      const angle = this.world.rng() * Math.PI * 2;
      const dist = cfg.COLONY_CLEAR_RADIUS + r + this.world.rng() * cfg.LOCAL_SPREAD_RADIUS;
      if (tryPlace(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist, r)) {
        localPlaced++;
      }
    }

    // Scatter additional obstacles across the full 100× map
    const targetTotal = placed.length + cfg.WORLD_COUNT;
    for (let attempts = 0; placed.length < targetTotal && attempts < cfg.WORLD_COUNT * 10; attempts++) {
      const r = cfg.MIN_RADIUS + this.world.rng() * (cfg.MAX_RADIUS - cfg.MIN_RADIUS);
      const x = r + this.world.rng() * (this.world.width - r * 2);
      const y = r + this.world.rng() * (this.world.height - r * 2);
      tryPlace(x, y, r);
    }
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
      this.input.keyboard.off('keydown-U');
      this.input.keyboard.off('keydown-SPACE');
      this.input.keyboard.off('keydown-R');
    }

    if (this.handleResize) {
      this.scale.off('resize', this.handleResize);
    }

    this.cameraController?.destroy();
    this.touchHud?.destroy();
    this.worldBorderGraphics?.destroy();
    this.groundRenderer?.destroy();
    this.antRenderer?.destroy();
    this.colonyRenderer?.destroy();
    this.obstacleRenderer?.destroy();
    this.pheromoneRenderer?.destroy();
    this.foodSourceRenderer?.destroy();
    this.undergroundRenderer?.destroy();
    this.queenRenderer?.destroy();
    this.eggRenderer?.destroy();
  }
}
