import Phaser from 'phaser';
import { World } from '../sim/World';
import { SimulationSystem } from '../systems/SimulationSystem';
import { AntRenderer } from '../render/AntRenderer';
import { ColonyRenderer } from '../render/ColonyRenderer';
import { GroundRenderer } from '../render/GroundRenderer';
import { GameConfig, ThemeId } from '../types/GameConfig';
import { MENU_CONFIG, THEME_CONFIG } from '../config';

/**
 * MenuScene - Entry point for Ants.Game
 * 
 * Features:
 * - Living background simulation (15 ants)
 * - Start button for immediate play
 * - Configuration panel for ant count and theme
 * - Calm, minimal design
 */
export class MenuScene extends Phaser.Scene {
  // Background simulation
  private world!: World;
  private simulationSystem!: SimulationSystem;
  private groundRenderer!: GroundRenderer;
  private antRenderer!: AntRenderer;
  private colonyRenderer!: ColonyRenderer;

  // UI elements
  private titleText!: Phaser.GameObjects.Text;
  private taglineText!: Phaser.GameObjects.Text;
  private startButton!: Phaser.GameObjects.Container;
  private configButton!: Phaser.GameObjects.Text;
  private textResolution: number = 1;

  // Configuration panel
  private configPanel!: Phaser.GameObjects.Container;
  private configOverlay!: Phaser.GameObjects.Rectangle;
  private isConfigOpen: boolean = false;
  private themeDots: Map<string, Phaser.GameObjects.Arc> = new Map();

  // Configuration state
  private selectedAntCount: number = 40;
  private selectedTheme: ThemeId = 'default';

  // Previous configuration state (for Cancel button)
  private previousAntCount: number = 40;
  private previousTheme: ThemeId = 'default';

  // Slider state
  private sliderHandle!: Phaser.GameObjects.Arc;
  private isDraggingSlider: boolean = false;
  private sliderValueText!: Phaser.GameObjects.Text;
  private isShutDown: boolean = false;

  // Bound listeners for deterministic cleanup
  private handleKeyEsc?: () => void;
  private handleKeyEnter?: () => void;
  private handleResize?: (gameSize: Phaser.Structs.Size) => void;
  private handlePointerMove?: (pointer: Phaser.Input.Pointer) => void;
  private handlePointerUp?: () => void;

  constructor() {
    super({ key: 'MenuScene' });
  }

  create(): void {
    // Reset transient UI state on re-entry from MainScene
    this.isShutDown = false;
    this.isConfigOpen = false;
    this.isDraggingSlider = false;
    this.themeDots.clear();
    this.textResolution = Math.min(window.devicePixelRatio || 1, 2);

    const theme = THEME_CONFIG[this.selectedTheme];

    // Set background color
    this.cameras.main.setBackgroundColor(theme.backgroundColor);

    // Initialize background simulation
    this.initializeBackgroundSimulation();

    // Create UI elements
    this.createUI();

    // Create configuration panel (hidden initially)
    this.createConfigPanel();

    // Lay out elements for current viewport dimensions
    this.layoutUI(this.scale.width, this.scale.height);

    // Set up keyboard shortcuts
    this.setupKeyboardShortcuts();

    // Release slider drag even if finger slides off track before lifting
    this.handlePointerUp = () => {
      if (this.isDraggingSlider) {
        this.isDraggingSlider = false;
        this.sliderHandle?.setFillStyle(MENU_CONFIG.SLIDER.HANDLE_COLOR);
      }
    };
    this.input.on('pointerup', this.handlePointerUp);
    this.input.on('pointerupoutside', this.handlePointerUp);

    // Keep menu centered and scaled when iPad rotates or Split View resizes
    this.handleResize = (gameSize: Phaser.Structs.Size) => {
      const width = gameSize.width;
      const height = gameSize.height;
      this.cameras.main.setViewport(0, 0, width, height);
      this.world.width = width;
      this.world.height = height;
      const colony = this.world.getColonies()[0];
      if (colony) {
        colony.x = width / 2;
        colony.y = height / 2;
      }
      this.layoutUI(width, height);
    };
    this.scale.on('resize', this.handleResize);

    // Ensure Phaser disposes renderers and listeners on scene transition or destroy
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.shutdown, this);
  }

  /**
   * Initialize lightweight background simulation
   */
  private initializeBackgroundSimulation(): void {
    const worldWidth = this.scale.width;
    const worldHeight = this.scale.height;

    // Create world and simulation with fresh live seed
    this.world = new World(worldWidth, worldHeight, Date.now() >>> 0);
    this.simulationSystem = new SimulationSystem(this.world);

    // Create colony at center
    const centerX = worldWidth / 2;
    const centerY = worldHeight / 2;
    const colony = this.world.createColony(centerX, centerY);

    // Spawn ants for background
    for (let i = 0; i < MENU_CONFIG.BACKGROUND_SIM.ANT_COUNT; i++) {
      this.world.spawnAnt(colony);
    }

    // Initialize renderers
    const theme = THEME_CONFIG[this.selectedTheme];
    this.groundRenderer = new GroundRenderer(this, theme);
    this.antRenderer = new AntRenderer(this, theme);
    this.colonyRenderer = new ColonyRenderer(this, theme);

    // Set depth for background elements
    this.groundRenderer.setDepth(MENU_CONFIG.DEPTHS.BACKGROUND);
    this.colonyRenderer.setDepth(MENU_CONFIG.DEPTHS.BACKGROUND + 1);
    this.antRenderer.setDepth(MENU_CONFIG.DEPTHS.BACKGROUND + 2);
  }

  /**
   * Create menu UI elements
   */
  private createUI(): void {
    const centerX = this.scale.width / 2;
    const theme = THEME_CONFIG[this.selectedTheme];

    const textShadow: Phaser.Types.GameObjects.Text.TextShadow = {
      offsetX: 1,
      offsetY: 2,
      color: '#000000',
      blur: 4,
      fill: true,
    };

    // Title
    this.titleText = this.add
      .text(centerX, MENU_CONFIG.TITLE.Y_POSITION, MENU_CONFIG.TITLE.TEXT, {
        fontSize: MENU_CONFIG.TITLE.FONT_SIZE,
        color: theme.uiColors.title,
        fontStyle: 'bold',
        shadow: textShadow,
        resolution: this.textResolution,
      })
      .setOrigin(0.5)
      .setDepth(MENU_CONFIG.DEPTHS.UI_BASE);

    // Tagline
    this.taglineText = this.add
      .text(centerX, MENU_CONFIG.TAGLINE.Y_POSITION, MENU_CONFIG.TAGLINE.TEXT, {
        fontSize: MENU_CONFIG.TAGLINE.FONT_SIZE,
        color: theme.uiColors.text,
        fontStyle: 'italic',
        shadow: textShadow,
        resolution: this.textResolution,
      })
      .setOrigin(0.5)
      .setDepth(MENU_CONFIG.DEPTHS.UI_BASE);

    // Start button
    this.createStartButton(centerX);

    // Configuration button (padded for comfortable >= 44px iPad touch target)
    this.configButton = this.add
      .text(centerX, MENU_CONFIG.CONFIG_BUTTON.Y_POSITION, MENU_CONFIG.CONFIG_BUTTON.TEXT, {
        fontSize: MENU_CONFIG.CONFIG_BUTTON.FONT_SIZE,
        color: theme.uiColors.text,
        padding: { x: 24, y: 14 },
        shadow: textShadow,
        resolution: this.textResolution,
      })
      .setOrigin(0.5)
      .setDepth(MENU_CONFIG.DEPTHS.UI_BASE)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => {
        this.configButton.setStyle({ color: theme.uiColors.title });
      })
      .on('pointerout', () => {
        this.configButton.setStyle({ color: theme.uiColors.text });
      })
      .on('pointerdown', () => {
        this.toggleConfigPanel();
      });
  }

  /**
   * Position and scale menu UI cleanly for any viewport size or iPad orientation
   */
  private layoutUI(width: number, height: number): void {
    const centerX = width / 2;
    const centerY = height / 2;
    const uiScale = Math.min(1, (width - 32) / 480, (height - 32) / 460);

    this.titleText.setPosition(centerX, centerY - 135 * uiScale).setScale(uiScale);
    this.taglineText.setPosition(centerX, centerY - 70 * uiScale).setScale(uiScale);
    this.startButton.setPosition(centerX, centerY + 20 * uiScale).setScale(uiScale);
    this.configButton.setPosition(centerX, centerY + 110 * uiScale).setScale(uiScale);

    if (this.configOverlay) {
      this.configOverlay.setSize(width, height);
      this.configOverlay.setPosition(0, 0);
      if (this.configOverlay.input?.hitArea instanceof Phaser.Geom.Rectangle) {
        this.configOverlay.input.hitArea.setTo(0, 0, width, height);
      }
    }

    if (this.configPanel) {
      const panelCfg = MENU_CONFIG.CONFIG_PANEL;
      const panelScale = Math.min(1, (width - 32) / panelCfg.WIDTH, (height - 32) / panelCfg.HEIGHT);
      this.configPanel.setPosition(centerX, centerY);
      this.configPanel.setScale(panelScale);
    }
  }

  /**
   * Create start button with background and hover effect
   */
  private createStartButton(centerX: number): void {
    const theme = THEME_CONFIG[this.selectedTheme];
    const config = MENU_CONFIG.START_BUTTON;

    this.startButton = this.add.container(centerX, config.Y_POSITION);

    // Measure text to size background
    const tempText = this.add.text(0, 0, config.TEXT, {
      fontSize: config.FONT_SIZE,
      fontStyle: 'bold',
    });
    const textWidth = tempText.width;
    const textHeight = tempText.height;
    tempText.destroy();

    // Button background
    const bgWidth = textWidth + config.PADDING.x * 2;
    const bgHeight = Math.max(textHeight + config.PADDING.y * 2, 56);

    const background = this.add.rectangle(0, 0, bgWidth, bgHeight)
      .setStrokeStyle(config.BORDER_WIDTH, Phaser.Display.Color.HexStringToColor(config.BORDER_COLOR).color)
      .setFillStyle(Phaser.Display.Color.HexStringToColor(config.BACKGROUND_COLOR).color);

    // Button text
    const buttonText = this.add.text(0, 0, config.TEXT, {
      fontSize: config.FONT_SIZE,
      color: theme.uiColors.title,
      fontStyle: 'bold',
      resolution: this.textResolution,
    }).setOrigin(0.5);

    this.startButton.add([background, buttonText]);
    this.startButton.setDepth(MENU_CONFIG.DEPTHS.UI_BASE);
    this.startButton.setSize(bgWidth, bgHeight);
    this.startButton.setInteractive({ useHandCursor: true });

    // Hover effects
    this.startButton.on('pointerover', () => {
      background.setFillStyle(Phaser.Display.Color.HexStringToColor(config.HOVER_COLOR).color);
    });

    this.startButton.on('pointerout', () => {
      background.setFillStyle(Phaser.Display.Color.HexStringToColor(config.BACKGROUND_COLOR).color);
    });

    this.startButton.on('pointerdown', () => {
      this.startSimulation();
    });
  }

  /**
   * Create configuration panel
   */
  private createConfigPanel(): void {
    const centerX = this.scale.width / 2;
    const centerY = this.scale.height / 2;
    const config = MENU_CONFIG.CONFIG_PANEL;
    const theme = THEME_CONFIG[this.selectedTheme];

    // Semi-transparent overlay
    this.configOverlay = this.add
      .rectangle(0, 0, this.scale.width, this.scale.height, 0x000000, 0.7)
      .setOrigin(0)
      .setDepth(MENU_CONFIG.DEPTHS.CONFIG_OVERLAY)
      .setVisible(false)
      .setInteractive()
      .on('pointerdown', () => {
        // Tap outside panel to close
        this.toggleConfigPanel();
      });

    // Panel container
    this.configPanel = this.add.container(centerX, centerY);
    this.configPanel.setDepth(MENU_CONFIG.DEPTHS.CONFIG_PANEL);
    this.configPanel.setVisible(false);

    // Panel background (interactive so taps inside modal don't fall through to overlay)
    const panelBg = this.add.rectangle(0, 0, config.WIDTH, config.HEIGHT, config.BACKGROUND_COLOR, config.BACKGROUND_ALPHA)
      .setStrokeStyle(config.BORDER_WIDTH, config.BORDER_COLOR)
      .setInteractive();

    // Panel title
    const panelTitle = this.add.text(0, -config.HEIGHT / 2 + 36, 'Configuration', {
      fontSize: '30px',
      color: theme.uiColors.title,
      fontStyle: 'bold',
      resolution: this.textResolution,
    }).setOrigin(0.5);

    // Ant count section
    const antCountLabel = this.add.text(-config.WIDTH / 2 + config.PADDING, -135, 'Starting Ants:', {
      fontSize: '20px',
      color: theme.uiColors.text,
      resolution: this.textResolution,
    }).setOrigin(0);

    // Theme selection section
    const themeLabel = this.add.text(-config.WIDTH / 2 + config.PADDING, -15, 'Theme:', {
      fontSize: '20px',
      color: theme.uiColors.text,
      resolution: this.textResolution,
    }).setOrigin(0);

    // Add background and labels to panel FIRST (so they render behind interactive elements)
    this.configPanel.add([
      panelBg,
      panelTitle,
      antCountLabel,
      themeLabel,
    ]);

    // Create touch-friendly slider (adds itself to panel)
    this.createSlider(-config.WIDTH / 2 + config.PADDING, -85);

    // Create theme selector (adds itself to panel)
    this.createThemeSelector(-config.WIDTH / 2 + config.PADDING + 12, 32);

    // Apply button (adds itself to panel)
    const applyBtn = this.createPanelButton('Apply', -80, 196);
    applyBtn.on('pointerdown', () => {
      this.toggleConfigPanel();
    });

    // Cancel button (adds itself to panel)
    const cancelBtn = this.createPanelButton('Cancel', 80, 196);
    cancelBtn.on('pointerdown', () => {
      // Revert to previous values
      this.selectedAntCount = this.previousAntCount;
      this.selectedTheme = this.previousTheme;
      this.updateSliderPosition();
      this.updateThemeSelector();
      this.toggleConfigPanel();
    });
  }

  /**
   * Create touch-friendly slider for ant count selection.
   * Supports both tapping/dragging anywhere on the track and dragging the handle.
   */
  private createSlider(x: number, y: number): void {
    const config = MENU_CONFIG.SLIDER;
    const theme = THEME_CONFIG[this.selectedTheme];
    const trackWidth = config.WIDTH - 40; // Keep room for numeric value label inside panel

    // Slider track visual
    const track = this.add.rectangle(x, y, trackWidth, config.HEIGHT, config.TRACK_COLOR)
      .setOrigin(0, 0.5);

    // Generous 48px-tall invisible hit area over the full track for effortless iPad touch
    const trackHitArea = this.add.rectangle(x, y, trackWidth, 48, 0x000000, 0)
      .setOrigin(0, 0.5)
      .setInteractive({ useHandCursor: true });

    // Slider handle - enlarged visual radius (18px) and 48x48px touch hit circle
    this.sliderHandle = this.add.circle(x, y, config.HANDLE_RADIUS, config.HANDLE_COLOR) as Phaser.GameObjects.Arc;
    this.sliderHandle.setInteractive({
      hitArea: new Phaser.Geom.Circle(config.HANDLE_RADIUS, config.HANDLE_RADIUS, config.HIT_RADIUS),
      hitAreaCallback: Phaser.Geom.Circle.Contains,
      useHandCursor: true,
      draggable: true,
    });
    // Value display
    this.sliderValueText = this.add.text(x + trackWidth + 16, y, '40', {
      fontSize: '24px',
      color: theme.uiColors.text,
      fontStyle: 'bold',
      resolution: this.textResolution,
    }).setOrigin(0, 0.5);

    // Min/Max labels
    const minLabel = this.add.text(x, y + 26, '10', {
      fontSize: '14px',
      color: theme.uiColors.textDim,
      resolution: this.textResolution,
    }).setOrigin(0, 0);

    const maxLabel = this.add.text(x + trackWidth, y + 26, '100', {
      fontSize: '14px',
      color: theme.uiColors.textDim,
      resolution: this.textResolution,
    }).setOrigin(1, 0);

    const applyPanelLocalX = (localX: number): void => {
      const minX = x;
      const maxX = x + trackWidth;
      const clampedX = Phaser.Math.Clamp(localX, minX, maxX);

      this.sliderHandle.x = clampedX;

      // Calculate ant count (10-100, step 5)
      const normalizedValue = (clampedX - minX) / trackWidth;
      const rawValue = 10 + normalizedValue * 90;
      this.selectedAntCount = Math.round(rawValue / 5) * 5;
      this.sliderValueText.setText(this.selectedAntCount.toString());
    };

    const applyPointerToSlider = (pointer: Phaser.Input.Pointer): void => {
      // Convert pointer screen X to configPanel local X (accounting for panel scale)
      const panelScale = this.configPanel.scaleX || 1;
      const localX = (pointer.x - this.configPanel.x) / panelScale;
      applyPanelLocalX(localX);
    };

    // Track pointer moves scene-wide while dragging so vertical finger drift stays responsive
    this.handlePointerMove = (pointer: Phaser.Input.Pointer) => {
      if (this.isDraggingSlider && pointer.isDown) {
        applyPointerToSlider(pointer);
      }
    };
    this.input.on('pointermove', this.handlePointerMove);

    // Tapping or dragging anywhere on the track updates the slider immediately
    trackHitArea.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.isDraggingSlider = true;
      this.sliderHandle.setFillStyle(config.HANDLE_HOVER_COLOR);
      applyPointerToSlider(pointer);
    });

    trackHitArea.on('pointerup', () => {
      this.isDraggingSlider = false;
      this.sliderHandle.setFillStyle(config.HANDLE_COLOR);
    });

    // Handle hover & drag
    this.sliderHandle.on('pointerover', () => {
      this.sliderHandle.setFillStyle(config.HANDLE_HOVER_COLOR);
    });

    this.sliderHandle.on('pointerout', () => {
      if (!this.isDraggingSlider) {
        this.sliderHandle.setFillStyle(config.HANDLE_COLOR);
      }
    });

    this.sliderHandle.on('dragstart', () => {
      this.isDraggingSlider = true;
      this.sliderHandle.setFillStyle(config.HANDLE_HOVER_COLOR);
    });

    this.sliderHandle.on('drag', (_pointer: Phaser.Input.Pointer, dragX: number) => {
      applyPanelLocalX(dragX);
    });

    this.sliderHandle.on('dragend', () => {
      this.isDraggingSlider = false;
      this.sliderHandle.setFillStyle(config.HANDLE_COLOR);
    });

    // Add to panel
    this.configPanel.add([track, trackHitArea, this.sliderHandle, this.sliderValueText, minLabel, maxLabel]);

    // Set initial position
    this.updateSliderPosition();
  }

  /**
   * Update slider handle position based on selected ant count
   */
  private updateSliderPosition(): void {
    const config = MENU_CONFIG.SLIDER;
    const trackWidth = config.WIDTH - 40;
    const sliderX = -MENU_CONFIG.CONFIG_PANEL.WIDTH / 2 + MENU_CONFIG.CONFIG_PANEL.PADDING;

    const normalizedValue = (this.selectedAntCount - 10) / 90;
    const handleX = sliderX + normalizedValue * trackWidth;

    this.sliderHandle.x = handleX;
    this.sliderValueText.setText(this.selectedAntCount.toString());
  }

  /**
   * Create theme selector radio buttons with >=44px touch targets
   */
  private createThemeSelector(x: number, y: number): void {
    const theme = THEME_CONFIG[this.selectedTheme];
    const themes: ThemeId[] = ['default', 'highContrast', 'blackWhite'];
    const spacing = 44;

    themes.forEach((themeId, index) => {
      const themeData = THEME_CONFIG[themeId];
      const yPos = y + index * spacing;

      // Radio button circle (outer ring only, no fill)
      const radio = this.add.circle(x, yPos, 10)
        .setStrokeStyle(2, Phaser.Display.Color.HexStringToColor(theme.uiColors.text).color)
        .setFillStyle(0x000000, 0);

      // Inner dot (if selected)
      const dot = this.add.circle(x, yPos, 6, Phaser.Display.Color.HexStringToColor(theme.uiColors.title).color)
        .setVisible(themeId === this.selectedTheme);

      // Label
      const label = this.add.text(x + 22, yPos, themeData.name, {
        fontSize: '18px',
        color: theme.uiColors.text,
        resolution: this.textResolution,
      }).setOrigin(0, 0.5);

      // Make interactive (>= 44px tall touch target covering both radio circle and label)
      const hitArea = this.add.rectangle(x - 16, yPos, 280, spacing, 0x000000, 0)
        .setOrigin(0, 0.5)
        .setInteractive({ useHandCursor: true });

      hitArea.on('pointerdown', () => {
        this.selectedTheme = themeId;
        this.updateThemeSelector();
      });

      hitArea.on('pointerover', () => {
        label.setStyle({ color: theme.uiColors.title });
      });

      hitArea.on('pointerout', () => {
        label.setStyle({ color: theme.uiColors.text });
      });

      this.configPanel.add([radio, dot, label, hitArea]);
      this.themeDots.set(themeId, dot);
    });
  }

  /**
   * Update theme selector to show current selection
   */
  private updateThemeSelector(): void {
    this.themeDots.forEach((dot, themeId) => {
      dot.setVisible(themeId === this.selectedTheme);
    });
  }

  /**
   * Create a touch-friendly button for the config panel
   */
  private createPanelButton(text: string, x: number, y: number): Phaser.GameObjects.Container {
    const theme = THEME_CONFIG[this.selectedTheme];
    const button = this.add.container(x, y);

    const bg = this.add.rectangle(0, 0, 128, 48)
      .setStrokeStyle(2, Phaser.Display.Color.HexStringToColor(MENU_CONFIG.START_BUTTON.BORDER_COLOR).color)
      .setFillStyle(Phaser.Display.Color.HexStringToColor(MENU_CONFIG.START_BUTTON.BACKGROUND_COLOR).color);

    const btnText = this.add.text(0, 0, text, {
      fontSize: '20px',
      color: theme.uiColors.title,
      fontStyle: 'bold',
      resolution: this.textResolution,
    }).setOrigin(0.5);

    button.add([bg, btnText]);
    button.setSize(128, 48);
    button.setInteractive({ useHandCursor: true });

    button.on('pointerover', () => {
      bg.setFillStyle(Phaser.Display.Color.HexStringToColor(MENU_CONFIG.START_BUTTON.HOVER_COLOR).color);
      button.setScale(1.05);
    });

    button.on('pointerout', () => {
      bg.setFillStyle(Phaser.Display.Color.HexStringToColor(MENU_CONFIG.START_BUTTON.BACKGROUND_COLOR).color);
      button.setScale(1);
    });

    this.configPanel.add(button);
    return button;
  }

  /**
   * Toggle configuration panel visibility
   */
  private toggleConfigPanel(): void {
    this.isConfigOpen = !this.isConfigOpen;

    if (this.isConfigOpen) {
      // Store current values as previous values when opening
      this.previousAntCount = this.selectedAntCount;
      this.previousTheme = this.selectedTheme;

      // Show panel with fade in
      this.configOverlay.setVisible(true);
      this.configPanel.setVisible(true);
      this.configPanel.setAlpha(0);
      this.configPanel.setY(this.scale.height / 2 - 30);

      this.tweens.add({
        targets: this.configPanel,
        alpha: 1,
        y: this.scale.height / 2,
        duration: 300,
        ease: 'Power2',
      });
    } else {
      // Hide panel with fade out
      this.tweens.add({
        targets: this.configPanel,
        alpha: 0,
        y: this.scale.height / 2 + 30,
        duration: 200,
        ease: 'Power2',
        onComplete: () => {
          this.configPanel.setVisible(false);
          this.configOverlay.setVisible(false);
        },
      });
    }
  }

  /**
   * Set up keyboard shortcuts
   */
  private setupKeyboardShortcuts(): void {
    if (!this.input.keyboard) return;

    this.handleKeyEsc = () => {
      if (this.isConfigOpen) {
        this.selectedAntCount = this.previousAntCount;
        this.selectedTheme = this.previousTheme;
        this.updateSliderPosition();
        this.updateThemeSelector();
        this.toggleConfigPanel();
      }
    };

    this.handleKeyEnter = () => {
      if (!this.isConfigOpen) {
        this.startSimulation();
      }
    };

    this.input.keyboard.on('keydown-ESC', this.handleKeyEsc);
    this.input.keyboard.on('keydown-ENTER', this.handleKeyEnter);
  }

  /**
   * Start the simulation with current configuration
   */
  private startSimulation(): void {
    const config: GameConfig = {
      antCount: this.selectedAntCount,
      theme: this.selectedTheme,
    };

    // Transition to MainScene with config
    this.scene.start('MainScene', config);
  }

  update(time: number, delta: number): void {
    // Update background simulation
    const deltaTime = Math.min(delta / 1000, 0.1);
    const timeSec = time / 1000;
    this.simulationSystem.update(deltaTime);

    // Render background ground, colony, and ants
    this.groundRenderer.render(this.scale.width, this.scale.height);
    this.colonyRenderer.render(this.world.getColonies());
    this.antRenderer.render(this.world.getAllAnts(), false, timeSec);
  }

  shutdown(): void {
    if (this.isShutDown) return;
    this.isShutDown = true;
    this.events.off(Phaser.Scenes.Events.DESTROY, this.shutdown, this);

    // Clean up resources idempotently (SHUTDOWN and DESTROY may both fire)
    if (this.groundRenderer) {
      this.groundRenderer.destroy();
    }
    if (this.antRenderer) {
      this.antRenderer.destroy();
    }
    if (this.colonyRenderer) {
      this.colonyRenderer.destroy();
    }

    if (this.input.keyboard) {
      if (this.handleKeyEsc) this.input.keyboard.off('keydown-ESC', this.handleKeyEsc);
      if (this.handleKeyEnter) this.input.keyboard.off('keydown-ENTER', this.handleKeyEnter);
    }

    if (this.handlePointerMove) {
      this.input.off('pointermove', this.handlePointerMove);
    }

    if (this.handlePointerUp) {
      this.input.off('pointerup', this.handlePointerUp);
      this.input.off('pointerupoutside', this.handlePointerUp);
    }

    if (this.handleResize) {
      this.scale.off('resize', this.handleResize);
    }
  }
}
