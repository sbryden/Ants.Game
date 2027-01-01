/**
 * Game configuration interface
 * Passed between scenes (or startup URL query flags) to configure simulation parameters
 */

export type ThemeId = 'default' | 'highContrast' | 'blackWhite';

/**
 * Configuration data passed from MenuScene (or URL flags) to MainScene
 */
export interface GameConfig {
  /**
   * Number of ants to spawn at start
   * Range: 10-100 in menu (up to 1000 via URL query flag)
   */
  antCount: number;

  /**
   * Visual theme to apply
   */
  theme: ThemeId;

  /**
   * Optional deterministic PRNG seed
   */
  seed?: number;

  /**
   * Start with pheromone overlay enabled
   */
  pheromones?: boolean;

  /**
   * Start with trait specialization visualization enabled
   */
  traits?: boolean;

  /**
   * Start with on-screen diagnostics readout enabled
   */
  debug?: boolean;

  /**
   * Initial simulation speed multiplier (1, 2, or 5)
   */
  speed?: number;

  /**
   * Initial camera view layer ('surface' or 'underground')
   */
  layer?: 'surface' | 'underground';
}
