/**
 * Rendering and Phaser canvas configuration constants.
 */

/**
 * Phaser game engine configuration
 * Canvas dimensions and display settings
 */
export const PHASER_CONFIG = {
  /**
   * Game canvas width in pixels
   */
  CANVAS_WIDTH: 1024,

  /**
   * Game canvas height in pixels
   */
  CANVAS_HEIGHT: 768,

  /**
   * Background color for the game canvas
   */
  BACKGROUND_COLOR: '#7a8357',
} as const;

/**
 * Ant rendering configuration
 * Visual properties for ant appearance
 */
export const ANT_RENDER_CONFIG = {
  /**
   * Radius of ant body circle in pixels
   */
  BODY_RADIUS: 3,

  /**
   * Radius of ant head circle in pixels
   */
  HEAD_RADIUS: 2,

  /**
   * Color of ant head (hex)
   */
  HEAD_COLOR: 0x654321,

  /**
   * Body colors by state (for debug visualization)
   * Each state gets a distinct color to make behavior visible
   */
  STATE_COLORS: {
    IDLE: 0x808080, // Gray - resting
    WANDERING: 0x8b4513, // Brown - exploring
    FORAGING: 0x4a7c4e, // Green - searching for food
    RETURNING: 0x4169a1, // Blue - heading home
  },

  /**
   * Default body color (fallback when state color not found)
   */
  DEFAULT_BODY_COLOR: 0x8b4513,
} as const;

/**
 * Rendering layer depth configuration
 * Controls z-index ordering of visual elements
 */
export const RENDER_CONFIG = {
  /**
   * Depth for textured ground tile layer
   */
  GROUND_DEPTH: 0,

  /**
   * Depth for world boundary border
   */
  BORDER_DEPTH: 1,

  /**
   * Depth for colony nest mound
   */
  COLONY_DEPTH: 3,

  /**
   * Depth for pheromone overlay
   */
  PHEROMONE_DEPTH: 5,

  /**
   * Depth for dynamic food source blobs
   */
  FOOD_DEPTH: 7,

  /**
   * Depth for faceted rock obstacles
   */
  OBSTACLE_DEPTH: 8,

  /**
   * Depth for ants and carried morsels
   */
  ANT_DEPTH: 10,

  /**
   * Depth for UI elements
   * Rendered on top of all game elements
   */
  UI_DEPTH: 100,
} as const;

/**
 * Colony nest rendering configuration
 * Visual properties for colony nest appearance
 */
export const COLONY_RENDER_CONFIG = {
  /**
   * Radius of colony nest circle in pixels
   */
  NEST_RADIUS: 20,

  /**
   * Base fill color of nest (hex)
   */
  NEST_COLOR: 0x704214,

  /**
   * Border color of nest (hex)
   */
  NEST_BORDER_COLOR: 0x8b4513,

  /**
   * Border thickness in pixels
   */
  NEST_BORDER_WIDTH: 2,

  /**
   * Opacity of nest fill (0-1)
   */
  NEST_OPACITY: 0.6,

  /**
   * Multiplier for inner entrance radius (relative to nest radius)
   * 0.4 = entrance is 40% of nest size
   */
  ENTRANCE_RADIUS_MULTIPLIER: 0.4,

  /**
   * Color of nest entrance (hex)
   */
  ENTRANCE_COLOR: 0x000000,

  /**
   * Opacity of nest entrance (0-1)
   */
  ENTRANCE_OPACITY: 0.3,
} as const;

/**
 * Food source rendering configuration
 */
export const FOOD_RENDER_CONFIG = {
  /**
   * Color of food source (tan/brown)
   */
  FOOD_COLOR: 0xd4a574,

  /**
   * Border color of food source
   */
  FOOD_BORDER_COLOR: 0x8b6f47,

  /**
   * Border width in pixels
   */
  FOOD_BORDER_WIDTH: 2,
} as const;

/**
 * Underground side-view rendering configuration
 */
export const UNDERGROUND_RENDER_CONFIG = {
  /** Depth for terrain CanvasTexture image */
  TERRAIN_DEPTH: 1,

  /** Depth for food storage piles and digging progress overlays */
  OVERLAY_DEPTH: 4,

  /** Depth for eggs */
  EGG_DEPTH: 5,

  /** Depth for the queen */
  QUEEN_DEPTH: 6,

  /** Depth for ants (both surface and underground) */
  ANT_DEPTH: 10,

  /** Queen body radius in pixels */
  QUEEN_RADIUS: 8,

  /** Egg radius in pixels */
  EGG_RADIUS: 2.5,

  /** Texture resolution in canvas pixels per tile (128×6 = 768, 96×6 = 576) */
  PIXELS_PER_TILE: 6,

  /** Default zoom level when switching into the Underground cross-section view */
  DEFAULT_ZOOM: 1.8,

  /** Stored food amount representing a full mound visualization in the storage chamber */
  FOOD_PILE_FULL_AMOUNT: 120,

  /** Thresholds for secondary stored-food mounds */
  FOOD_PILE_SECOND_THRESHOLD: 25,
  FOOD_PILE_THIRD_THRESHOLD: 60,
} as const;
