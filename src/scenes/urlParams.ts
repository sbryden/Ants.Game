import { GameConfig, ThemeId } from '../types/GameConfig';

export interface StartupParams {
  scene: 'MenuScene' | 'MainScene';
  config: Partial<GameConfig>;
}

const VALID_THEMES: ReadonlySet<ThemeId> = new Set(['default', 'highContrast', 'blackWhite']);
const VALID_SPEEDS: ReadonlySet<number> = new Set([1, 2, 5]);

function parseSpeedParam(raw: string | null): number | undefined {
  const parsed = parseIntInRange(raw, 1, 5);
  return parsed !== undefined && VALID_SPEEDS.has(parsed) ? parsed : undefined;
}

function parseBoolParam(raw: string | null): boolean | undefined {
  if (raw === null) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'yes') return true;
  if (normalized === '0' || normalized === 'false' || normalized === 'no') return false;
  return undefined;
}

function parseIntInRange(raw: string | null, min: number, max: number): number | undefined {
  if (raw === null || raw.trim() === '') return undefined;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.max(min, Math.min(max, parsed));
}

/**
 * Parse startup URL query flags such as:
 * ?scene=MainScene&seed=42&ants=50&theme=default&pheromones=1&traits=1&debug=1&speed=2
 */
export function parseStartupParams(search: string): StartupParams {
  const params = new URLSearchParams(search);
  const rawScene = params.get('scene')?.trim();
  const scene: 'MenuScene' | 'MainScene' = rawScene === 'MainScene' ? 'MainScene' : 'MenuScene';

  const config: Partial<GameConfig> = {};

  const ants = parseIntInRange(params.get('ants'), 1, 1000);
  if (ants !== undefined) {
    config.antCount = ants;
  }

  const rawTheme = params.get('theme')?.trim() as ThemeId | undefined;
  if (rawTheme && VALID_THEMES.has(rawTheme)) {
    config.theme = rawTheme;
  }

  const seed = parseIntInRange(params.get('seed'), 0, 0xffffffff);
  if (seed !== undefined) {
    config.seed = seed >>> 0;
  }

  const pheromones = parseBoolParam(params.get('pheromones'));
  if (pheromones !== undefined) {
    config.pheromones = pheromones;
  }

  const traits = parseBoolParam(params.get('traits'));
  if (traits !== undefined) {
    config.traits = traits;
  }

  const debug = parseBoolParam(params.get('debug'));
  if (debug !== undefined) {
    config.debug = debug;
  }

  const speed = parseSpeedParam(params.get('speed'));
  if (speed !== undefined) {
    config.speed = speed;
  }

  const rawLayer = params.get('layer')?.trim().toLowerCase();
  if (rawLayer === 'surface' || rawLayer === 'underground') {
    config.layer = rawLayer;
  }

  return { scene, config };
}
