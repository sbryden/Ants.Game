/**
 * Barrel re-export for domain configuration modules.
 * Core simulation (`src/sim/**`) and systems (`src/systems/**`) should import
 * directly from `config/sim` to remain decoupled from rendering, UI, and themes.
 */

export * from './render';
export * from './sim';
export * from './themes';
export * from './ui';
