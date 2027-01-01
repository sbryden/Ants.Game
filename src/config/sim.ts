/**
 * Pure simulation configuration constants.
 * Engine-agnostic — zero Phaser, UI, or Theme imports.
 */

/**
 * World and simulation setup configuration
 */
export const WORLD_CONFIG = {
  /**
   * Number of ants spawned at world initialization
   * Affects initial colony population
   */
  INITIAL_ANT_COUNT: 40,

  /**
   * World width in pixels (100x canvas width for large exploration space)
   * Zoom and pan allow navigation of the full world
   */
  WORLD_WIDTH: 102400,

  /**
   * World height in pixels (100x canvas height for large exploration space)
   * Zoom and pan allow navigation of the full world
   */
  WORLD_HEIGHT: 76800,

  /**
   * World dimensions above which expanded-world starter food/obstacle placement applies
   */
  EXPANDED_WORLD_THRESHOLD_WIDTH: 1600,
  EXPANDED_WORLD_THRESHOLD_HEIGHT: 1200,

  /**
   * Deterministic obstacle placement parameters for expanded maps
   */
  OBSTACLES: {
    LOCAL_COUNT: 5,
    WORLD_COUNT: 60,
    LOCAL_MIN_RADIUS: 25,
    LOCAL_MAX_RADIUS: 45,
    LOCAL_SPREAD_RADIUS: 420,
    MIN_RADIUS: 20,
    MAX_RADIUS: 60,
    COLONY_CLEAR_RADIUS: 180,
    MIN_SPACING: 10,
  },
} as const;

/**
 * Movement and physics configuration
 * Used by SimulationSystem and behavior functions
 */
export const MOVEMENT_CONFIG = {
  /**
   * Ant movement speed in pixels per second
   * Controls how fast ants move across the world
   */
  SPEED: 50,

  /**
   * Time interval (in seconds) between random direction changes
   * Lower values = more erratic movement, higher = smoother paths
   */
  CHANGE_DIRECTION_INTERVAL: 2,

  /**
   * Turn speed coefficient (0-1)
   * Controls how quickly ants can change direction
   * Lower values = more realistic, gradual turns
   */
  TURN_SPEED: 0.3,

  /**
   * Per-ant baseline stride speed range (multiplied by SPEED)
   */
  BASE_SPEED_MIN: 0.75,
  BASE_SPEED_MAX: 1.28,

  /**
   * Dynamic pace burst / pause modulation probabilities and multipliers
   */
  PACE_SLOW_CHANCE: 0.15,
  PACE_SLOW_MIN: 0.35,
  PACE_SLOW_MAX: 0.6,
  PACE_FAST_CHANCE: 0.25,
  PACE_FAST_MIN: 1.18,
  PACE_FAST_MAX: 1.42,
  PACE_NORMAL_MIN: 0.82,
  PACE_NORMAL_MAX: 1.14,
  PACE_DURATION_MIN: 0.5,
  PACE_DURATION_MAX: 1.9,
  PACE_LERP_RATE: 5.0,

  /**
   * Speed penalty applied at full carry capacity (0.18 => 0.82x unloaded speed)
   */
  CARRY_LOAD_SPEED_PENALTY: 0.18,

  /**
   * Context-aware ant-to-ant separation spacing parameters.
   * Ants stay comfortable closer together when near/at food or funneling into the nest,
   * and keep wider personal space when wandering, exploring, or returning in open ground.
   */
  SEPARATION: {
    CELL_SIZE: 24,
    OPEN_SOFT_RADIUS: 22,
    OPEN_HARD_RADIUS: 9.5,
    OPEN_STEER_STRENGTH: 0.85,
    FOOD_COMFORT_RANGE: 38,
    FOOD_SOFT_RADIUS: 11,
    FOOD_HARD_RADIUS: 6.5,
    FOOD_STEER_STRENGTH: 0.4,
    NEST_SOFT_RADIUS: 9,
    NEST_HARD_RADIUS: 5,
    NEST_STEER_STRENGTH: 0.25,
    MAX_PUSH_PER_TICK: 2.0,
  },
} as const;

/**
 * Energy and hunger configuration
 * Drives metabolic decay, eating, and starvation effects
 */
export const ENERGY_CONFIG = {
  /**
   * Maximum energy an ant can have (percent-style scale)
   */
  MAX_ENERGY: 100,

  /**
   * Energy consumption rates (energy per second) by activity state
   */
  CONSUMPTION_RATES: {
    IDLE: 0.5,
    WANDERING: 1.0,
    FORAGING: 1.5,
    RETURNING: 1.0,
    DIGGING: 2.0,
  },

  /**
   * Thresholds that affect behavior and movement speed
   */
  THRESHOLDS: {
    HUNGER: 50,
    STARVATION: 25,
    WELL_FED: 80,
  },

  /**
   * Speed multipliers by energy band
   */
  SPEED_MULTIPLIERS: {
    WELL_FED: 1.0, // 80-100
    NORMAL: 0.95, // 50-80
    HUNGRY: 0.7, // 25-50
    STARVING: 0.3, // 0-25
  },

  /**
   * Chance per second for hungry ants to bail out and return home
   * Applied when energy is below the hunger threshold
   */
  HUNGER_RETURN_CHANCE: 0.5,

  /**
   * Energy recovered per second while eating at the colony
   */
  EATING_RECOVERY_RATE: 20,

  /**
   * Food units consumed per second while eating
   */
  FOOD_CONSUMPTION_RATE: 0.2,
} as const;

/**
 * Behavior state machine configuration
 * Probabilities and durations for ant state transitions
 */
export const BEHAVIOR_CONFIG = {
  /**
   * Chance per second for idle ant to start wandering
   * Higher = ants leave home more frequently
   */
  IDLE_TO_WANDERING_CHANCE: 0.5,

  /**
   * Minimum time (seconds) ant must wander before considering other states
   * Prevents rapid state flickering
   * Increased to 5 (from 3) to allow longer exploration periods
   */
  WANDERING_MIN_DURATION: 5,

  /**
   * Chance per second for wandering ant to transition to foraging
   * Evaluated after minimum wandering duration
   */
  WANDERING_TO_FORAGING_CHANCE: 0.1,

  /**
   * Chance per second for wandering ant to return home
   * Evaluated after minimum wandering duration
   * Lowered to 0.02 (from 0.05) to encourage more exploration
   */
  WANDERING_TO_RETURNING_CHANCE: 0.02,

  /**
   * Minimum time (seconds) ant must forage before considering return
   * Prevents giving up too quickly
   */
  FORAGING_MIN_DURATION: 5,

  /**
   * Chance per second for foraging ant to give up and return home
   * Evaluated after minimum foraging duration
   */
  FORAGING_TO_RETURNING_CHANCE: 0.1,
} as const;

/**
 * Colony configuration
 * Colony behavior and interaction distances
 */
export const COLONY_CONFIG = {
  /**
   * Distance threshold (pixels) for ant to be considered "at home"
   * Used to trigger state transitions when returning to nest
   */
  HOME_ARRIVAL_DISTANCE: 15,

  /**
   * Approximate entrance radius for colony validation (pixels)
   * Used for spawning validation to keep food sources away from colony entrances
   */
  ENTRANCE_RADIUS: 30,

  /**
   * Smoothing factor for rolling-average colony metrics (0-1)
   * Higher values react faster but are noisier
   */
  METRICS_SMOOTHING_FACTOR: 0.2,

  /**
   * Safety buffer of food (per ant) before considering colony struggling
   */
  SAFETY_FOOD_PER_ANT: 0.2,

  /**
   * Staggered initial emergence parameters so ants trickle out of the nest organically
   */
  EMERGENCE_STAGGER_DURATION: 6.0,
  EMERGENCE_INITIAL_BURST_FRACTION: 0.15,
  EMERGENCE_INITIAL_BURST_WINDOW: 0.6,
} as const;

/**
 * Perception and sensing configuration
 * How ants perceive their environment
 */
export const PERCEPTION_CONFIG = {
  /**
   * Range (in pixels) at which ants can detect obstacles
   * Used for collision avoidance behavior
   */
  OBSTACLE_DETECTION_RANGE: 80,

  /**
   * General perception range for future features
   * Useful for pheromone detection, ant-to-ant awareness, etc.
   */
  PERCEPTION_RANGE: 100,
} as const;

/**
 * Pheromone system configuration
 * Controls pheromone behavior, decay, and grid properties
 */
export const PHEROMONE_CONFIG = {
  /**
   * Grid cell size in pixels
   * 10px cells provide fine-grained trail resolution across the 100× world;
   * PheromoneGrid uses sparse storage so only active trail cells consume memory.
   */
  GRID_CELL_SIZE: 10,

  /**
   * Decay rate per second for Food pheromone (0-1)
   * Higher = faster decay. 0.15 lets reinforced trails stay vivid while unreinforced trails fade naturally.
   */
  FOOD_DECAY_RATE: 0.15,

  /**
   * Decay rate per second for Nest pheromone (0-1)
   * Nest trails should last longer than food trails
   */
  NEST_DECAY_RATE: 0.03,

  /**
   * Decay rate per second for Danger pheromone (0-1)
   * Danger signals should fade relatively quickly
   */
  DANGER_DECAY_RATE: 0.1,

  /**
   * Deposition strength for idle ants
   * Idle ants deposit minimal pheromone
   */
  DEPOSITION_IDLE: 0.0,

  /**
   * Deposition strength for wandering ants
   * Wandering ants leave faint nest trails
   */
  DEPOSITION_WANDERING: 0.5,

  /**
   * Deposition strength for foraging ants
   * Foraging ants leave weak food trails (searching, not returning)
   * Increased to 0.5 for better visibility while still weaker than returning
   */
  DEPOSITION_FORAGING: 0.5,

  /**
   * Deposition strength for returning ants
   * Returning ants leave strong trails (found something!)
   * Increased to 2.0 so multiple ants create visibly saturated trails
   */
  DEPOSITION_RETURNING: 2.0,

  /**
   * Update interval for diffusion (in frames)
   * Diffusion is expensive, run every N frames
   * 3 = diffuse every 3 frames (~20 times per second at 60 FPS)
   */
  DIFFUSION_UPDATE_INTERVAL: 3,

  /**
   * Diffusion rate (0-1)
   * Controls how quickly pheromones spread to adjacent cells
   * Lower = more localized trails, higher = broader spread
   * Lowered to 0.05 to concentrate pheromones instead of spreading too thin
   */
  DIFFUSION_RATE: 0.05,

  /**
   * Maximum pheromone strength cap
   * Prevents overflow from repeated depositions
   * Increased to 20.0 to allow visible saturation when multiple ants traverse same path
   */
  MAX_STRENGTH: 20.0,

  /**
   * Minimum pheromone strength threshold for decay clamping
   * Values below this are set to zero to avoid floating point precision issues
   */
  MIN_STRENGTH: 0.001,

  /**
   * Minimum visible strength threshold for rendering
   * Cells below this strength are not rendered (performance optimization)
   */
  RENDER_THRESHOLD: 0.01,

  /**
   * Visualization power curve exponent
   * Controls how pheromone strength maps to visual opacity
   * 0.5 = square root (emphasizes weaker pheromones for better visibility)
   */
  VISUALIZATION_POWER: 0.5,

  /**
   * Maximum opacity for pheromone visualization (0-1)
   * Prevents pheromones from completely obscuring the game view
   */
  MAX_OPACITY: 0.6,

  /**
   * Visualization colors for pheromone types (hex)
   */
  COLORS: {
    FOOD: 0xff0000, // Red
    NEST: 0x0000ff, // Blue
    DANGER: 0xffff00, // Yellow
  },
} as const;

/**
 * Pheromone following behavior configuration
 * Controls how foraging ants sense and follow pheromone trails
 */
export const PHEROMONE_BEHAVIOR_CONFIG = {
  /**
   * Distance in pixels to sample pheromones in each of 8 directions
   * Larger = ants sense further but less precisely (requires more computation)
   * Smaller = ants only sense nearby pheromones (more localized)
   * 80px samples 8 cells ahead at GRID_CELL_SIZE = 10
   */
  SAMPLE_DISTANCE: 80,

  /**
   * Strength of pheromone influence on foraging ant movement (0-1)
   * 0 = ignore pheromones, move randomly
   * 1 = follow pheromone gradient perfectly (greedy)
   * 0.6 = moderately follow trails while maintaining exploration
   */
  FOLLOW_STRENGTH: 0.6,

  /**
   * Randomness factor for pheromone following (0-1)
   * 0 = purely greedy (always choose best direction)
   * 1 = random (never follow pheromones)
   * 0.08 = 8% chance to explore randomly despite pheromone signal
   *
   * This adds natural variation: ants sometimes ignore trails to explore new areas
   * Reduced from 0.15 to make ants more responsive to trails
   */
  EXPLORATION_RANDOMNESS: 0.08,

  /**
   * Minimum pheromone concentration threshold for gradient detection (0-1)
   * Signal below this is considered noise and ignored
   */
  GRADIENT_THRESHOLD: 0.05,

  /**
   * Forward antennae sensing cone half-angle (radians, ~126 deg).
   * Moving ants ignore food pheromone directly behind them to avoid U-turning onto their own trail.
   */
  FORWARD_CONE_RAD: 2.2,

  /**
   * Local food pheromone strength that counts as lingering inside a food-scent zone.
   */
  STALE_TRAIL_THRESHOLD: 0.08,

  /**
   * Displacement (px) that counts as forward progress along a trail (resets empty-trail patience).
   */
  TRAIL_PROGRESS_RADIUS: 45,

  /**
   * Seconds an ant inspects/searches an empty food-scent hotspot before dispersing.
   */
  EMPTY_TRAIL_PATIENCE_MIN: 1.5,
  EMPTY_TRAIL_PATIENCE_MAX: 3.0,

  /**
   * Seconds a disillusioned ant ignores stale food pheromone while fanning out to scout.
   */
  PHEROMONE_IGNORE_MIN: 5.5,
  PHEROMONE_IGNORE_MAX: 9.0,
} as const;

/**
 * Food source configuration
 * Controls food spawning, harvesting, and carrying mechanics
 */
export const FOOD_CONFIG = {
  /**
   * Initial food amount spawned in each source (units)
   */
  INITIAL_FOOD_AMOUNT: 100,

  /**
   * Radius of food source circle in pixels
   */
  SOURCE_RADIUS: 15,

  /**
   * Harvest rate in food units per second
   * When ant is at food source
   */
  HARVEST_RATE: 1.0,

  /**
   * Distance threshold for ant to be "at" food source (pixels)
   * Ant position distance + ant radius must be <= source radius + this threshold
   */
  HARVEST_DISTANCE: 20,

  /**
   * Minimum distance from world edges for food source spawn (pixels)
   */
  SPAWN_EDGE_PADDING: 30,

  /**
   * Maximum attempts to find valid spawn location before fallback
   */
  SPAWN_ATTEMPTS: 10,

  /**
   * Buffer distance around food sources for spawn validation (pixels)
   * Used to ensure food sources don't spawn too close to obstacles or colonies
   */
  SPAWN_BUFFER_DISTANCE: 15,

  /**
   * Standard initial food source count for compact arenas
   */
  DEFAULT_INITIAL_COUNT: 2,

  /**
   * Expanded-world initial and near-colony food placement parameters
   */
  EXPANDED_STARTER_NEAR_COUNT: 2,
  EXPANDED_STARTER_MID_COUNT: 3,
  EXPANDED_STARTER_FAR_COUNT: 12,
  NEAR_COLONY_MIN_RADIUS: 360,
  NEAR_COLONY_MAX_RADIUS: 820,
  MID_COLONY_MIN_RADIUS: 900,
  MID_COLONY_MAX_RADIUS: 1800,
  NEAR_COLONY_RESPAWN_MAX_RADIUS: 950,
  NEAR_COLONY_RESPAWN_THRESHOLD: 1400,
  MIN_FOOD_SPACING: 320,

  /**
   * Food perimeter surrounding, slot capacity, and anti-clipping parameters
   */
  ANT_BODY_CLEARANCE: 4.0,
  ANT_FEEDING_OFFSET: 5.5,
  ANT_SLOT_ARC_SPACING: 17,
  MIN_FEEDING_SLOTS: 2,
  SLOT_HOLD_MARGIN: 16,
  CROWD_ORBIT_OFFSET: 16,
  CROWD_PATIENCE_MIN: 2.5,
  CROWD_PATIENCE_MAX: 4.5,
  FOOD_AVOID_RANGE: 22,
} as const;

/**
 * Ant carrying and inventory configuration
 */
export const ANT_CARRY_CONFIG = {
  /**
   * Maximum food units an ant can carry
   */
  MAX_CAPACITY: 5,

  /**
   * Radius of carrying indicator dot (pixels)
   */
  CARRYING_INDICATOR_RADIUS: 1.5,

  /**
   * Color of carrying indicator (red tint for food)
   */
  CARRYING_INDICATOR_COLOR: 0xff4444,
} as const;

/**
 * Trait system configuration
 * Controls ant specialization and trait evolution
 */
export const TRAIT_CONFIG = {
  /**
   * Initial trait variance when ants spawn
   * Range around baseline 1.0 (e.g., 0.1 means 0.9-1.1)
   */
  INITIAL_VARIANCE: 0.1,

  /**
   * Trait increase rate per task completion
   * Applied when ant successfully performs a task
   */
  TRAIT_INCREASE_RATE: 0.01,

  /**
   * Trait decay rate per update when not using trait
   * Pulls traits back toward baseline 1.0
   */
  TRAIT_DECAY_RATE: 0.001,

  /**
   * Minimum allowed trait value
   * Prevents traits from becoming too weak
   */
  MIN_TRAIT_VALUE: 0.5,

  /**
   * Maximum allowed trait value
   * Prevents runaway specialization
   */
  MAX_TRAIT_VALUE: 2.0,

  /**
   * High affinity threshold for role derivation (debug only)
   * Traits above this are considered "high"
   */
  HIGH_AFFINITY_THRESHOLD: 1.3,

  /**
   * Low affinity threshold for role derivation (debug only)
   * Traits below this are considered "low"
   */
  LOW_AFFINITY_THRESHOLD: 0.7,

  /**
   * Trait evolution update interval (in frames)
   * Trait evolution is expensive, run every N frames
   * 60 = once per second at 60 FPS
   */
  EVOLUTION_UPDATE_INTERVAL: 60,
} as const;

/**
 * Underground colony configuration (Phase 7).
 *
 * Memory budget: uses a fixed 128 × 96 tile grid completely decoupled from the
 * 102400 × 76800 expanded surface world:
 * - tiles: Uint8Array (12,288 bytes)
 * - chamberRoles: Uint8Array (12,288 bytes)
 * - distanceToEntrance: Int16Array (24,576 bytes)
 * - bfsQueue scratch: Int32Array (49,152 bytes)
 * Total grid memory: ~96 KB (far below the 64 MB budget).
 */
export const UNDERGROUND_CONFIG = {
  /** Underground grid width in tiles */
  GRID_WIDTH: 128,

  /** Underground grid height in tiles (depth) */
  GRID_HEIGHT: 96,

  /** World pixel size of each underground tile (pixel dimensions: 1536 × 1152) */
  TILE_SIZE: 12,

  /** Number of sky rows at the top of the side-view cross-section */
  SURFACE_SKY_ROWS: 4,

  /** Initial vertical shaft depth below the entrance (in tiles) */
  INITIAL_SHAFT_DEPTH: 6,

  /** Initial horizontal main tunnel length from the shaft (in tiles) */
  INITIAL_TUNNEL_LENGTH: 7,

  /** Half-width of the initial queen chamber (tiles) */
  INITIAL_CHAMBER_HALF_W: 2,

  /** Half-height of the initial queen chamber (tiles) */
  INITIAL_CHAMBER_HALF_H: 1,

  /** Horizontal offset from the entrance shaft to the initial storage alcove (tiles) */
  INITIAL_STORAGE_OFFSET_X: -5,

  /** Maximum number of ants placed underground at simulation start */
  INITIAL_UNDERGROUND_ANTS: 4,

  /** Maximum fraction of starting ants placed underground */
  INITIAL_UNDERGROUND_MAX_RATIO: 0.2,

  /** Distance threshold (surface px) for entrance proximity check */
  ENTRANCE_PROXIMITY_SURFACE: 24,

  /** Distance threshold (underground px) for entrance proximity check */
  ENTRANCE_PROXIMITY_UNDERGROUND: 20,

  /** Cooldown (seconds) before an ant can transition layers again */
  TRANSITION_COOLDOWN: 3.0,

  /** Per-second probability for an idle surface ant near entrance to enter underground */
  ENTER_IDLE_CHANCE_PER_SEC: 0.15,

  /** Per-second probability for a wandering surface ant near entrance to enter underground */
  ENTER_WANDERING_CHANCE_PER_SEC: 0.2,

  /** Per-second probability for an idle underground ant near entrance to exit to surface */
  EXIT_IDLE_CHANCE_PER_SEC: 0.5,

  /** Per-second probability for a wandering underground ant near entrance to exit to surface */
  EXIT_WANDERING_CHANCE_PER_SEC: 0.8,

  /** Soft target ratio of total colony population residing underground */
  TARGET_UNDERGROUND_RATIO: 0.25,

  /** Base duration (seconds) for an ant to excavate one dirt tile */
  DIGGING_DURATION: 2.0,

  /** Tile search radius when looking for a diggable dirt tile (1 = immediate adjacent frontier, no teleporting) */
  DIGGING_SEARCH_RADIUS_TILES: 1,

  /** Base per-second chance for an idle underground ant to start digging (scaled by pressure & trait) */
  BASE_DIG_CHANCE_PER_SEC: 0.55,

  /** Baseline expansion pressure so starter colonies carve tunnels gradually */
  BASELINE_EXPANSION_PRESSURE: 0.25,

  /** Minimum need pressure threshold required to tag emergent chambers with a specific role */
  NEED_ASSIGN_THRESHOLD: 0.35,

  /** Backoff multiplier applied to queen egg timer when chambers are temporarily full */
  EGG_RETRY_BACKOFF_FACTOR: 0.5,

  /** Probability scaling applied when underground is at or above TARGET_UNDERGROUND_RATIO */
  ENTER_OVER_CAPACITY_SCALE: 0.05,

  /** Max reduction applied to enter chance as population approaches TARGET_UNDERGROUND_RATIO */
  ENTER_CAPACITY_REDUCTION: 0.5,

  /** Exit probability boost when underground population exceeds TARGET_UNDERGROUND_RATIO */
  EXIT_OVERFLOW_BOOST: 2.0,

  /** Seconds between direction picks for wandering underground ants */
  WANDER_STEP_INTERVAL: 0.45,

  /** Energy threshold above which surplus idle underground ants climb up to forage */
  EXIT_TO_FORAGE_ENERGY: 80,

  /** Per-second probability for surplus well-fed idle underground ants to switch to foraging */
  EXIT_TO_FORAGE_CHANCE_PER_SEC: 0.4,

  /** Velocity damping factor when sliding/bouncing off a dirt tile wall */
  WALL_BOUNCE_FACTOR: -0.3,

  /** Minimum bounce speed (px/s) when redirecting off a tunnel dead-end */
  WALL_REDIRECT_MIN_SPEED: 15,

  /** Probability of organically widening an adjacent dirt tile when completing a dig */
  WIDEN_CHANCE: 0.25,

  /** Probability of marking a dug tile directly as chamber when forming space */
  ORGANIC_CHAMBER_CHANCE: 0.12,

  /** Maximum fraction of diggable underground soil allowed to be excavated */
  MAX_EXCAVATED_RATIO: 0.35,

  /** Minimum passable 8-neighbors required to classify a tile as an emergent chamber */
  CHAMBER_MIN_NEIGHBORS: 5,

  /** Stored food capacity per storage chamber tile before expansion pressure peaks */
  FOOD_STORAGE_PER_CHAMBER_TILE: 12,

  /** Eggs supported per nursery chamber tile before expansion pressure peaks */
  EGGS_PER_NURSERY_TILE: 2,

  /** Underground ants supported per tunnel tile before widening pressure peaks */
  ANTS_PER_TUNNEL_TILE: 0.6,

  /** Queen food reserve threshold below which workers prioritize feeding her */
  QUEEN_LOW_FOOD_THRESHOLD: 30,

  /** Queen initial food reserve */
  QUEEN_INITIAL_FOOD: 100,

  /** Queen maximum food reserve */
  QUEEN_MAX_FOOD: 200,

  /** Food units consumed per egg laid */
  QUEEN_FOOD_PER_EGG: 10,

  /** Cooldown between eggs laid by the queen (seconds) */
  QUEEN_EGG_INTERVAL: 10.0,

  /** Amount of food a worker delivers to the queen per feeding */
  QUEEN_FEED_AMOUNT: 15,

  /** Distance (underground px) within which an ant can feed the queen */
  QUEEN_FEED_RADIUS: 24,

  /** Egg hatch duration placeholder for Phase 8 (seconds) */
  EGG_HATCH_TIME: 30,

  /** Hard cap on total eggs stored in the underground world */
  MAX_EGGS: 60,
} as const;
