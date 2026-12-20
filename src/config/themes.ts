/**
 * Visual theme configuration.
 * Does not affect simulation gameplay.
 */

import { ThemeId } from '../types/GameConfig';
import { Theme } from '../types/Theme';

export const THEME_CONFIG: Record<ThemeId, Theme> = {
  default: {
    id: 'default',
    name: 'Default',
    backgroundColor: 0x2d4a2e,
    antColors: {
      idle: 0x808080, // Gray
      wandering: 0x8b4513, // Brown
      foraging: 0x4a7c4e, // Green
      returning: 0x4169a1, // Blue
      digging: 0xc49a6c, // Tan / earth
    },
    pheromoneColors: {
      food: 0xff0000, // Red
      nest: 0x0000ff, // Blue
      danger: 0xffff00, // Yellow
    },
    colonyColors: {
      nest: 0x704214,
      border: 0x8b4513,
      entrance: 0x000000,
    },
    foodColors: {
      food: 0xd4a574,
      border: 0x8b6f47,
    },
    obstacleColor: 0x4a4a4a,
    undergroundColors: {
      sky: 0x5c8ab8,
      grass: 0x3b6e3c,
      dirtLight: 0x6b4f35,
      dirtDark: 0x3e2c1d,
      tunnel: 0x241a12,
      chamber: 0x302318,
      storageChamber: 0x382d1b,
      nurseryChamber: 0x352524,
      chamberBorder: 0x8a6d4f,
      entrance: 0x160f0a,
      queenBody: 0xd4a574,
      queenAccent: 0xffd700,
      egg: 0xf5f5dc,
      foodPile: 0xd4a574,
    },
    uiColors: {
      title: '#ffffff',
      text: '#cccccc',
      textDim: '#aaaaaa',
    },
  },
  highContrast: {
    id: 'highContrast',
    name: 'High Contrast',
    backgroundColor: 0x1a1a1a,
    antColors: {
      idle: 0xaaaaaa, // Light Gray
      wandering: 0xffaa44, // Bright Orange
      foraging: 0x44ff44, // Bright Green
      returning: 0x4488ff, // Bright Blue
      digging: 0xffee55, // Bright Yellow
    },
    pheromoneColors: {
      food: 0xff0055, // Hot Pink
      nest: 0x00ffff, // Cyan
      danger: 0xffff00, // Yellow
    },
    colonyColors: {
      nest: 0xaa6633,
      border: 0xffaa66,
      entrance: 0x000000,
    },
    foodColors: {
      food: 0xffcc66,
      border: 0xff9933,
    },
    obstacleColor: 0x666666,
    undergroundColors: {
      sky: 0x223355,
      grass: 0x22aa44,
      dirtLight: 0x553b22,
      dirtDark: 0x2b1e11,
      tunnel: 0x0e0c0a,
      chamber: 0x1f1912,
      storageChamber: 0x2e2610,
      nurseryChamber: 0x2c1622,
      chamberBorder: 0xffaa44,
      entrance: 0x000000,
      queenBody: 0xffcc44,
      queenAccent: 0xffffff,
      egg: 0xffffff,
      foodPile: 0xffdd55,
    },
    uiColors: {
      title: '#ffffff',
      text: '#ffffff',
      textDim: '#cccccc',
    },
  },
  blackWhite: {
    id: 'blackWhite',
    name: 'Black & White',
    backgroundColor: 0x000000,
    antColors: {
      idle: 0x555555, // Dark Gray
      wandering: 0x999999, // Medium Gray
      foraging: 0xcccccc, // Light Gray
      returning: 0xffffff, // White
      digging: 0xdddddd, // Very Light Gray
    },
    pheromoneColors: {
      food: 0xbbbbbb, // Light Gray
      nest: 0x777777, // Medium Gray
      danger: 0xffffff, // White
    },
    colonyColors: {
      nest: 0x666666,
      border: 0xaaaaaa,
      entrance: 0x000000,
    },
    foodColors: {
      food: 0xdddddd,
      border: 0xffffff,
    },
    obstacleColor: 0x333333,
    undergroundColors: {
      sky: 0x222222,
      grass: 0x666666,
      dirtLight: 0x4a4a4a,
      dirtDark: 0x262626,
      tunnel: 0x080808,
      chamber: 0x161616,
      storageChamber: 0x1f1f1f,
      nurseryChamber: 0x1b1b1b,
      chamberBorder: 0xaaaaaa,
      entrance: 0x000000,
      queenBody: 0xeeeeee,
      queenAccent: 0xffffff,
      egg: 0xffffff,
      foodPile: 0xcccccc,
    },
    uiColors: {
      title: '#ffffff',
      text: '#dddddd',
      textDim: '#999999',
    },
  },
} as const;
