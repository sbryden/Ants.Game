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
    backgroundColor: 0x7a8357,
    groundColors: {
      base: 0x7a8357,
      patchLight: 0x8e8d61,
      patchDark: 0x657047,
      pebbleLight: 0xa89f78,
      pebbleDark: 0x4f5638,
      tuft: 0x4e5e36,
      tuftAlpha: 0.25,
    },
    antVisual: {
      useRealisticBlack: true,
      bodyColor: 0x141414,
      highlightColor: 0x4d4d4d,
      legColor: 0x0b0b0b,
      shadowAlpha: 0.24,
    },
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
      nest: 0x7d532b,
      border: 0x59391b,
      entrance: 0x181008,
    },
    foodColors: {
      food: 0xd9a23d,
      border: 0x7a5116,
      highlight: 0xf4d584,
      shadow: 0xa66f1d,
      crumb: 0xe6b85c,
    },
    rockColors: {
      base: 0x76726b,
      highlight: 0x9a958c,
      shadow: 0x504c47,
      crack: 0x383532,
      outline: 0x2c2926,
      dropShadowAlpha: 0.28,
    },
    obstacleColor: 0x76726b,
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
      text: '#f0f0f0',
      textDim: '#dcdcdc',
    },
  },
  highContrast: {
    id: 'highContrast',
    name: 'High Contrast',
    backgroundColor: 0x1a1a1a,
    groundColors: {
      base: 0x1a1a1a,
      patchLight: 0x252525,
      patchDark: 0x121212,
      pebbleLight: 0x383838,
      pebbleDark: 0x0e0e0e,
      tuft: 0x303030,
      tuftAlpha: 0.22,
    },
    antVisual: {
      useRealisticBlack: false,
      bodyColor: 0xd8d8d8,
      highlightColor: 0xffffff,
      legColor: 0xa8a8a8,
      shadowAlpha: 0.0,
    },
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
      highlight: 0xfff0b3,
      shadow: 0xcc8822,
      crumb: 0xffd980,
    },
    rockColors: {
      base: 0x666666,
      highlight: 0x999999,
      shadow: 0x444444,
      crack: 0x222222,
      outline: 0xbbbbbb,
      dropShadowAlpha: 0.2,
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
    groundColors: {
      base: 0x000000,
      patchLight: 0x141414,
      patchDark: 0x050505,
      pebbleLight: 0x2c2c2c,
      pebbleDark: 0x0d0d0d,
      tuft: 0x242424,
      tuftAlpha: 0.2,
    },
    antVisual: {
      useRealisticBlack: false,
      bodyColor: 0xe0e0e0,
      highlightColor: 0xffffff,
      legColor: 0xbbbbbb,
      shadowAlpha: 0.0,
    },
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
      highlight: 0xffffff,
      shadow: 0x999999,
      crumb: 0xeeeeee,
    },
    rockColors: {
      base: 0x333333,
      highlight: 0x666666,
      shadow: 0x1a1a1a,
      crack: 0x999999,
      outline: 0xffffff,
      dropShadowAlpha: 0.0,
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
