import Phaser from 'phaser';
import { World } from '../sim/World';
import { SimulationSystem } from '../systems/SimulationSystem';
import { AntRenderer } from '../render/AntRenderer';
import { ColonyRenderer } from '../render/ColonyRenderer';
import { ObstacleRenderer } from '../render/ObstacleRenderer';
import { PheromoneRenderer } from '../render/PheromoneRenderer';
import { FoodSourceRenderer } from '../render/FoodSourceRenderer';
import { AntState } from '../sim/AntState';
import { Ant } from '../sim/Ant';
import { Obstacle } from '../sim/Obstacle';
import { PheromoneType } from '../sim/PheromoneType';
import { WORLD_CONFIG, THEME_CONFIG, CAMERA_CONFIG } from '../config';
import { GameConfig } from '../types/GameConfig';
import { Theme } from '../types/Theme';
import { CameraController } from './CameraController';
import { HudController, InteractionTool } from './HudController';

const TOOL_ORDER: InteractionTool[] = ['pan', 'food', 'nest', 'danger'];

/**
 * Main game scene for Ants!
 * Wires up Phaser lifecycle to simulation system, rendering, camera navigation, and HUD
 */
export class MainScene extends Phaser.Scene {
  private world!: World;
  private simulationSystem!: SimulationSystem;
  private antRenderer!: AntRenderer;
  private colonyRenderer!: ColonyRenderer;
  private obstacleRenderer!: ObstacleRenderer;
  private pheromoneRenderer!: PheromoneRenderer;
  private foodSourceRenderer!: FoodSourceRenderer;
  private worldBorderGraphics!: Phaser.GameObjects.Graphics;
  private cameraController!: CameraController;
  private hudController!: HudController;
  private currentTheme!: Theme;
  private traitOverlayEnabled: boolean = false;
  private activeTool: InteractionTool = 'pan';

  // Bound listeners for deterministic cleanup on scene shutdown
  private handleKeyP?: () => void;
  private handleKeyY?: () => void;
  private handleKeyT?: () => void;
  private handleKeyR?: () => void;
  private handleResize?: (gameSize: Phaser.Structs.Size) => void;
  private isCleanedUp: boolean = false;

  constructor() {
    super({ key: 'MainScene' });
  }

  create(): void {
    this.isCleanedUp = false;
    this.traitOverlayEnabled = false;
    this.activeTool = 'pan';

    // Get configuration from scene data (passed from MenuScene)
    const config = this.scene.settings.data as GameConfig;
    const antCount = config?.antCount ?? WORLD_CONFIG.INITIAL_ANT_COUNT;
    const themeId = config?.theme ?? 'default';
    this.currentTheme = THEME_CONFIG[themeId];

    // Set up camera and background with theme color
    this.cameras.main.setBackgroundColor(this.currentTheme.backgroundColor);

    // Initialize simulation with configured ant count using the expanded world dimensions
    const worldWidth = WORLD_CONFIG.WORLD_WIDTH;
    const worldHeight = WORLD_CONFIG.WORLD_HEIGHT;
    this.world = new World(worldWidth, worldHeight);
    this.simulationSystem = new SimulationSystem(this.world);
    this.simulationSystem.initializeWorld(antCount);

    // Add obstacles near colony and across the 100× world
    this.addTestObstacles();

    // Draw subtle world boundary border so edges are visible when zoomed far out
    this.worldBorderGraphics = this.add.graphics();
    this.drawWorldBorder(worldWidth, worldHeight);

    // Initialize rendering with theme
    this.antRenderer = new AntRenderer(this, this.currentTheme);
    this.colonyRenderer = new ColonyRenderer(this, this.currentTheme);
    this.obstacleRenderer = new ObstacleRenderer(this, this.currentTheme);
    this.pheromoneRenderer = new PheromoneRenderer(this, this.currentTheme);
    this.foodSourceRenderer = new FoodSourceRenderer(this, this.currentTheme);

    // Initialize camera controller (touch pinch/pan, mouse wheel/drag, keyboard WASD/arrows/+/-)
    this.cameraController = new CameraController(this, this.cameras.main, {
      worldWidth,
      worldHeight,
      isSinglePointerPanEnabled: () => this.activeTool === 'pan',
      onCameraChange: () => {
        if (this.hudController) {
          this.hudController.setZoomLevel(this.cameras.main.zoom);
        }
      },
    });

    // Initialize dedicated fixed HUD camera and touch-friendly controls
    this.hudController = new HudController(
      this,
      this.currentTheme,
      this.generateLegendText(),
      {
        onTogglePheromones: () => this.togglePheromones(),
        onToggleTraits: () => this.toggleTraits(),
        onCycleTool: () => this.cycleTool(),
        onReturnToMenu: () => this.returnToMenu(),
        onZoomIn: () => this.cameraController.zoomByFactor(1 + CAMERA_CONFIG.BUTTON_ZOOM_STEP),
        onZoomOut: () => this.cameraController.zoomByFactor(1 - CAMERA_CONFIG.BUTTON_ZOOM_STEP),
        onResetView: () => this.centerOnColony(1.0),
        onCenterColony: () => {
          const targetZoom = this.cameras.main.zoom < 0.25 ? 1.0 : undefined;
          this.centerOnColony(targetZoom);
        },
      }
    );
    this.hudController.setZoomLevel(this.cameras.main.zoom);

    // Keyboard shortcuts (guarded for touch-only devices without keyboard plugin)
    if (this.input.keyboard) {
      this.handleKeyP = () => this.togglePheromones();
      this.handleKeyY = () => this.toggleTraits();
      this.handleKeyT = () => this.depositTestPheromones();
      this.handleKeyR = () => this.returnToMenu();

      this.input.keyboard.on('keydown-P', this.handleKeyP);
      this.input.keyboard.on('keydown-Y', this.handleKeyY);
      this.input.keyboard.on('keydown-T', this.handleKeyT);
      this.input.keyboard.on('keydown-R', this.handleKeyR);
    }

    // Handle viewport resize and iPad orientation changes
    this.handleResize = (gameSize: Phaser.Structs.Size) => {
      const width = gameSize.width;
      const height = gameSize.height;
      this.cameras.main.setViewport(0, 0, width, height);
      this.hudController.layout(width, height);
      this.cameraController.handleResize();
    };
    this.scale.on('resize', this.handleResize);

    // Register Phaser shutdown lifecycle hook so cleanup runs regardless of how scene exits
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);

    // Prevent default context menu for right-click pheromone deposition on desktop
    this.input.mouse?.disableContextMenu();
  }

  update(_time: number, delta: number): void {
    // Clamp delta to avoid huge simulation jumps when returning from background tab on iPad
    const deltaTime = Math.min(delta / 1000, 0.1);

    // Update camera panning (WASD/arrows + touch flick inertia)
    this.cameraController.update(deltaTime);

    // Update world border stroke width if zoom changed significantly
    this.drawWorldBorder(this.world.width, this.world.height);

    // Update simulation (includes pheromone decay)
    this.simulationSystem.update(deltaTime);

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

    // Update debug UI with state distribution
    this.updateDebugUI(ants);

    // Update colony metrics UI
    this.updateMetricsUI();

    // Handle pheromone deposition (active paint tool or desktop right/middle click)
    this.handlePheromoneDeposition();
  }

  private togglePheromones(): void {
    this.pheromoneRenderer.toggle();
    this.hudController.setPheromoneActive(this.pheromoneRenderer.isVisible());
  }

  private toggleTraits(): void {
    this.traitOverlayEnabled = !this.traitOverlayEnabled;
    this.hudController.setTraitActive(this.traitOverlayEnabled);
  }

  private cycleTool(): void {
    const nextIndex = (TOOL_ORDER.indexOf(this.activeTool) + 1) % TOOL_ORDER.length;
    this.activeTool = TOOL_ORDER[nextIndex];
    this.hudController.setTool(this.activeTool);

    // Automatically turn on pheromone overlay when picking a pheromone brush so strokes are visible
    if (this.activeTool !== 'pan' && !this.pheromoneRenderer.isVisible()) {
      this.pheromoneRenderer.setVisible(true);
      this.hudController.setPheromoneActive(true);
    }
  }

  private centerOnColony(zoom?: number): void {
    const colony = this.world.getColonies()[0];
    const targetX = colony ? colony.x : this.world.width / 2;
    const targetY = colony ? colony.y : this.world.height / 2;
    this.cameraController.centerOn(targetX, targetY, zoom);
  }

  private drawWorldBorder(worldWidth: number, worldHeight: number): void {
    const zoom = Math.max(this.cameras.main.zoom, 0.001);
    const strokeWidth = Math.max(4, 2 / zoom);
    this.worldBorderGraphics.clear();
    this.worldBorderGraphics.lineStyle(strokeWidth, 0xffffff, 0.25);
    this.worldBorderGraphics.strokeRect(0, 0, worldWidth, worldHeight);
  }

  /**
   * Handle manual pheromone deposition:
   * - When a pheromone brush tool (Food/Nest/Danger) is active on the HUD, 1-finger drag / left-click paints
   * - On desktop, right-click (NEST) and middle-click (DANGER) continue to work directly
   * - Never paints during a 2-finger pinch or while pressing a HUD button
   */
  private handlePheromoneDeposition(): void {
    if (this.cameraController.isPinching()) {
      return;
    }

    const pointer = this.input.activePointer;
    if (!pointer.isDown || !this.cameraController.isWorldPointer(pointer.id)) {
      return;
    }

    const worldPos = this.cameraController.screenToWorld(pointer.x, pointer.y);

    if (this.activeTool !== 'pan' && (pointer.wasTouch || pointer.leftButtonDown())) {
      const toolTypeMap: Record<Exclude<InteractionTool, 'pan'>, PheromoneType> = {
        food: PheromoneType.FOOD,
        nest: PheromoneType.NEST,
        danger: PheromoneType.DANGER,
      };
      this.world.pheromoneGrid.deposit(worldPos.x, worldPos.y, toolTypeMap[this.activeTool], 0.5);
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
   * Deposit test pheromones in patterns (triggered by 'T' key)
   * Creates visible patterns to test the pheromone system
   */
  private depositTestPheromones(): void {
    const centerX = this.world.width / 2;
    const centerY = this.world.height / 2;

    // Deposit a horizontal line of FOOD pheromones (red)
    for (let i = 0; i < 150; i++) {
      this.world.pheromoneGrid.deposit(centerX - 75 + i, centerY - 100, PheromoneType.FOOD, 3.0);
    }

    // Deposit a horizontal line of NEST pheromones (blue)
    for (let i = 0; i < 150; i++) {
      this.world.pheromoneGrid.deposit(centerX - 75 + i, centerY, PheromoneType.NEST, 3.0);
    }

    // Deposit a square of DANGER pheromones (yellow)
    for (let x = 0; x < 60; x++) {
      for (let y = 0; y < 60; y++) {
        this.world.pheromoneGrid.deposit(centerX - 30 + x, centerY + 50 + y, PheromoneType.DANGER, 2.0);
      }
    }

    console.log('Test pheromones deposited! You should see red, blue, and yellow patterns.');
  }

  /**
   * Update debug UI showing state distribution
   */
  private updateDebugUI(ants: Ant[]): void {
    const stateCounts = {
      [AntState.IDLE]: 0,
      [AntState.WANDERING]: 0,
      [AntState.FORAGING]: 0,
      [AntState.RETURNING]: 0,
    };

    for (const ant of ants) {
      stateCounts[ant.state as keyof typeof stateCounts]++;
    }

    const debugInfo = [
      `Total: ${ants.length}`,
      `Idle: ${stateCounts[AntState.IDLE]}`,
      `Wandering: ${stateCounts[AntState.WANDERING]}`,
      `Foraging: ${stateCounts[AntState.FORAGING]}`,
      `Returning: ${stateCounts[AntState.RETURNING]}`,
    ].join(' | ');

    this.hudController.setDebugText(debugInfo);
  }

  /**
   * Update colony metrics display
   */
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

    this.hudController.setMetricsText(metricsInfo);
  }

  /**
   * Place a few nearby obstacles around the colony (matching original local feel)
   * plus scatter obstacles randomly across the full 100× map.
   */
  private addTestObstacles(): void {
    const LOCAL_OBSTACLE_COUNT = 5;
    const WORLD_OBSTACLE_COUNT = 60;
    const MIN_RADIUS = 20;
    const MAX_RADIUS = 60;
    const cx = this.world.width / 2;
    const cy = this.world.height / 2;
    const COLONY_CLEAR_RADIUS = 180;

    const placed: Obstacle[] = [];

    const tryPlace = (x: number, y: number, r: number): boolean => {
      if (Math.hypot(x - cx, y - cy) < COLONY_CLEAR_RADIUS + r) return false;
      for (const existing of placed) {
        if (Math.hypot(x - existing.x, y - existing.y) < r + existing.radius + 10) {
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
    for (let attempts = 0; localPlaced < LOCAL_OBSTACLE_COUNT && attempts < 100; attempts++) {
      const r = 25 + Math.random() * 20;
      const angle = Math.random() * Math.PI * 2;
      const dist = COLONY_CLEAR_RADIUS + r + Math.random() * 420;
      if (tryPlace(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist, r)) {
        localPlaced++;
      }
    }

    // Scatter additional obstacles across the full 100× map
    const targetTotal = placed.length + WORLD_OBSTACLE_COUNT;
    for (let attempts = 0; placed.length < targetTotal && attempts < WORLD_OBSTACLE_COUNT * 10; attempts++) {
      const r = MIN_RADIUS + Math.random() * (MAX_RADIUS - MIN_RADIUS);
      const x = r + Math.random() * (this.world.width - r * 2);
      const y = r + Math.random() * (this.world.height - r * 2);
      tryPlace(x, y, r);
    }
  }

  /**
   * Return to menu scene
   */
  private returnToMenu(): void {
    this.scene.start('MenuScene');
  }

  private cleanup(): void {
    if (this.isCleanedUp) return;
    this.isCleanedUp = true;

    if (this.input.keyboard) {
      if (this.handleKeyP) this.input.keyboard.off('keydown-P', this.handleKeyP);
      if (this.handleKeyY) this.input.keyboard.off('keydown-Y', this.handleKeyY);
      if (this.handleKeyT) this.input.keyboard.off('keydown-T', this.handleKeyT);
      if (this.handleKeyR) this.input.keyboard.off('keydown-R', this.handleKeyR);
    }

    if (this.handleResize) {
      this.scale.off('resize', this.handleResize);
    }

    this.cameraController?.destroy();
    this.hudController?.destroy();
    this.worldBorderGraphics?.destroy();
    this.antRenderer?.destroy();
    this.colonyRenderer?.destroy();
    this.obstacleRenderer?.destroy();
    this.pheromoneRenderer?.destroy();
    this.foodSourceRenderer?.destroy();
  }
}
