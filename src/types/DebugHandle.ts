/**
 * Global browser debug & telemetry handle exposed on window.__ANTS_DEBUG__
 * Enables deterministic Browser subagent visual verification and live iPad diagnostics.
 */

export type DebugOverlayName = 'pheromones' | 'traits' | 'diagnostics';

export interface AntsDebugMetrics {
  fps: number;
  tickMs: number;
  antCount: number;
  foodStored: number;
  foodGatheredRate: number;
  foodConsumedRate: number;
  surplusRate: number;
  colonyStatus: string;
  paused: boolean;
  speedMultiplier: number;
  pheromonesVisible: boolean;
  traitsVisible: boolean;
  diagnosticsVisible: boolean;
  brushMode: string;
  activeLayer: 'surface' | 'underground';
  surfaceAntCount: number;
  undergroundAntCount: number;
  eggCount: number;
  tunnelCount: number;
  chamberCount: number;
  queenFoodReserve: number;
}

export interface AntsDebugHandle {
  getSceneKey(): string;
  getSeed(): number;
  getMetrics(): AntsDebugMetrics;
  getStateCounts(): Record<string, number>;
  step(ticks: number, dt?: number): void;
  setOverlay(name: DebugOverlayName, enabled: boolean): void;
  setSpeed(multiplier: number): void;
  setPaused(paused: boolean): void;
  setLayer(layer: 'surface' | 'underground'): void;
}

declare global {
  interface Window {
    __ANTS_DEBUG__?: AntsDebugHandle;
  }
}
