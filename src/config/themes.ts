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
    uiColors: {
      title: '#ffffff',
      text: '#dddddd',
      textDim: '#999999',
    },
  },
} as const;
