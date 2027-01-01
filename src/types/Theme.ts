/**
 * Theme system for visual customization
 * Themes affect colors but not gameplay mechanics
 */

import { ThemeId } from './GameConfig';

/**
 * Complete theme definition
 * Controls all visual colors in the game
 */
export interface Theme {
  /**
   * Unique identifier for this theme
   */
  id: ThemeId;

  /**
   * Display name for menu
   */
  name: string;

  /**
   * Background color for the scene (hex number)
   */
  backgroundColor: number;

  /**
   * Textured ground palette (hex numbers)
   */
  groundColors: {
    base: number;
    patchLight: number;
    patchDark: number;
    pebbleLight: number;
    pebbleDark: number;
    tuft: number;
    tuftAlpha: number;
  };

  /**
   * Ant procedural sprite styling (hex numbers)
   */
  antVisual: {
    useRealisticBlack: boolean;
    bodyColor: number;
    highlightColor: number;
    legColor: number;
    shadowAlpha: number;
  };

  /**
   * Ant body colors by state (hex numbers)
   */
  antColors: {
    idle: number;
    wandering: number;
    foraging: number;
    returning: number;
    digging: number;
  };

  /**
   * Pheromone visualization colors (hex numbers)
   */
  pheromoneColors: {
    food: number;
    nest: number;
    danger: number;
  };

  /**
   * Colony nest colors (hex numbers)
   */
  colonyColors: {
    nest: number;
    border: number;
    entrance: number;
  };

  /**
   * Food source colors (hex numbers)
   */
  foodColors: {
    food: number;
    border: number;
    highlight: number;
    shadow: number;
    crumb: number;
  };

  /**
   * Faceted rock obstacle colors (hex numbers)
   */
  rockColors: {
    base: number;
    highlight: number;
    shadow: number;
    crack: number;
    outline: number;
    dropShadowAlpha: number;
  };

  /**
   * Obstacle color (hex number)
   */
  obstacleColor: number;

  /**
   * Underground cross-section colors (hex numbers)
   */
  undergroundColors: {
    sky: number;
    grass: number;
    dirtLight: number;
    dirtDark: number;
    tunnel: number;
    chamber: number;
    storageChamber: number;
    nurseryChamber: number;
    chamberBorder: number;
    entrance: number;
    queenBody: number;
    queenAccent: number;
    egg: number;
    foodPile: number;
  };

  /**
   * UI text colors (hex strings for Phaser text)
   */
  uiColors: {
    title: string;
    text: string;
    textDim: string;
  };
}
