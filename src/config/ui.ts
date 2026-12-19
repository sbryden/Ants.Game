/**
 * Scene HUD and Menu UI configuration constants.
 */

import { PHASER_CONFIG } from './render';
import { WORLD_CONFIG } from './sim';

/**
 * Scene UI configuration
 * Text positions, sizes, and styling for main scene UI
 */
export const SCENE_CONFIG = {
  /**
   * Title text configuration
   */
  TITLE: {
    X: 16,
    Y: 16,
    FONT_SIZE: '32px',
    COLOR: '#ffffff',
    TEXT: 'Ants!',
  },

  /**
   * Instructions text configuration (positioned cleanly below 44px Touch HUD bar)
   */
  INSTRUCTIONS: {
    X: 16,
    Y: 64,
    FONT_SIZE: '15px',
    COLOR: '#cccccc',
    TEXT: 'Drag / WASD to pan | Pinch / Scroll / - = to zoom',
  },

  /**
   * State legend text configuration
   */
  LEGEND: {
    X: 16,
    Y: 86,
    FONT_SIZE: '12px',
    COLOR: '#aaaaaa',
    TEXT: 'Colors: Gray=Idle, Brown=Wandering, Green=Foraging, Blue=Returning',
  },

  /**
   * Debug info text configuration
   */
  DEBUG: {
    X: 16,
    Y_OFFSET_FROM_BOTTOM: 40,
    FONT_SIZE: '14px',
    COLOR: '#ffffff',
    BACKGROUND_COLOR: '#00000088',
    PADDING: { x: 8, y: 4 },
  },

  /**
   * Collapsible Touch HUD configuration (>= 44x44px hit targets for iPad Safari)
   */
  TOUCH_HUD: {
    MARGIN_X: 16,
    MARGIN_Y: 16,
    BUTTON_HEIGHT: 44,
    BUTTON_MIN_WIDTH: 74,
    TOGGLE_WIDTH: 52,
    BUTTON_GAP: 8,
    FONT_SIZE: '13px',
    DEPTH: 150,
    SPEED_LEVELS: [1, 2, 5] as readonly number[],
  },

  /**
   * Diagnostics readout and error toast configuration
   */
  DIAGNOSTICS: {
    MARGIN_X: 16,
    Y: 70,
    FONT_SIZE: '12px',
    DEPTH: 160,
    TOAST_DURATION_MS: 6000,
  },

  /**
   * UI text depth to appear above game elements
   */
  UI_DEPTH: 100,
} as const;

/**
 * Menu scene configuration
 * Styling and layout constants for the menu UI
 */
export const MENU_CONFIG = {
  /**
   * Title text configuration
   */
  TITLE: {
    TEXT: 'Ants.Game',
    FONT_SIZE: '56px',
    Y_POSITION: 150,
  },

  /**
   * Tagline text configuration
   */
  TAGLINE: {
    TEXT: 'Observe. Adapt. Survive.',
    FONT_SIZE: '24px',
    Y_POSITION: 220,
  },

  /**
   * Start button configuration
   */
  START_BUTTON: {
    TEXT: 'Start Simulation',
    FONT_SIZE: '28px',
    Y_POSITION: 320,
    PADDING: { x: 40, y: 18 },
    BACKGROUND_COLOR: '#4a7c4e',
    HOVER_COLOR: '#5a9c6e',
    BORDER_COLOR: '#ffffff',
    BORDER_WIDTH: 2,
  },

  /**
   * Configuration button
   */
  CONFIG_BUTTON: {
    TEXT: '⚙ Configuration',
    FONT_SIZE: '20px',
    Y_POSITION: 420,
  },

  /**
   * Configuration panel
   */
  CONFIG_PANEL: {
    WIDTH: 500,
    HEIGHT: 480,
    BACKGROUND_COLOR: 0x2a2a2a,
    BACKGROUND_ALPHA: 1.0,
    BORDER_COLOR: 0x4a7c4e,
    BORDER_WIDTH: 3,
    PADDING: 30,
  },

  /**
   * Slider configuration (touch-friendly handle >= 44x44px hit target)
   */
  SLIDER: {
    WIDTH: 400,
    HEIGHT: 10,
    HANDLE_RADIUS: 18,
    HIT_RADIUS: 24,
    TRACK_COLOR: 0x333333,
    HANDLE_COLOR: 0x4a7c4e,
    HANDLE_HOVER_COLOR: 0x5a9c6e,
  },

  /**
   * Background simulation configuration (lightweight)
   */
  BACKGROUND_SIM: {
    ANT_COUNT: 15,
  },

  /**
   * Z-depths for layering
   */
  DEPTHS: {
    BACKGROUND: 0,
    UI_BASE: 100,
    CONFIG_OVERLAY: 200,
    CONFIG_PANEL: 201,
  },
} as const;

/**
 * Camera configuration
 * Controls zoom and pan behavior for navigating the large world (desktop & iPad touch)
 */
export const CAMERA_CONFIG = {
  /**
   * Default minimum zoom level (most zoomed out)
   * CameraController also computes live min zoom from the active viewport dimensions on resize.
   */
  MIN_ZOOM: Math.min(
    PHASER_CONFIG.CANVAS_WIDTH / WORLD_CONFIG.WORLD_WIDTH,
    PHASER_CONFIG.CANVAS_HEIGHT / WORLD_CONFIG.WORLD_HEIGHT
  ),

  /**
   * Maximum zoom level (most zoomed in)
   */
  MAX_ZOOM: 5.0,

  /**
   * Zoom step multiplier applied per scroll tick or key press
   * 0.15 = 15% zoom change per step
   */
  ZOOM_STEP: 0.15,

  /**
   * Zoom step multiplier for on-screen +/- buttons (larger for quick touch zooming)
   */
  BUTTON_ZOOM_STEP: 0.35,

  /**
   * Zoom factor on canvas double-tap
   */
  DOUBLE_TAP_ZOOM_FACTOR: 2.0,

  /**
   * Maximum time between taps (ms) to register a double-tap
   */
  DOUBLE_TAP_MAX_DELAY_MS: 300,

  /**
   * Maximum screen distance (px) between taps to register a double-tap
   */
  DOUBLE_TAP_MAX_DISTANCE: 36,

  /**
   * Minimum pointer movement (px) before a press is treated as a pan drag
   */
  DRAG_THRESHOLD: 6,

  /**
   * Exponential damping factor for post-flick touch pan inertia (higher = stops faster)
   */
  PAN_INERTIA_DAMPING: 8,

  /**
   * Minimum inertia speed (screen px/s) before velocity snaps to zero
   */
  PAN_INERTIA_MIN_SPEED: 15,

  /**
   * Camera pan speed in screen pixels per second for WASD/Arrow keys
   */
  PAN_SPEED: 1000,
} as const;
