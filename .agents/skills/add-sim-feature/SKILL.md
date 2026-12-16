---
name: add-sim-feature
description: Vertical-slice implementation checklist for adding new simulation entities, systems, behaviors, or layers (such as Phase 7 Underground Colony and Phase 8 Brood Lifecycle) across sim, systems, render, scenes, config, and tests.
---

# Add Simulation Feature (`add-sim-feature`)

Follow this vertical-slice checklist when implementing new mechanics (Phase 7 Underground Colony, Phase 8 Brood, multi-colony, etc.).

## Checklist

1. **Configuration (`src/config.ts` / `src/config/`):**
   - Add an `as const` config block with JSDoc comments explaining each tunable parameter.
   - Document memory/performance scaling limits upfront for grids or spatial structures.
2. **Pure Simulation Data & Logic (`src/sim/`):**
   - Create plain data classes/interfaces and pure behavior functions.
   - **Zero Phaser imports.** Thread `world.rng` for any randomness.
   - Keep ant roles derived from numeric `AntTraits` (never add stored role enums).
   - Avoid per-frame heap allocations in hot loops.
3. **System Orchestration (`src/systems/`):**
   - Integrate into `SimulationSystem` or add a focused sub-system class (`DiggingSystem`, `BroodSystem`, etc.) invoked cleanly from `SimulationSystem.tick(deltaTime)`.
4. **Rendering (`src/render/`):**
   - Add a read-only procedural `Phaser.Graphics` / `CanvasTexture` renderer.
   - Add colors for all 3 themes in `THEME_CONFIG` (`default`, `highContrast`, `blackWhite`).
   - Implement `destroy()` and call it in scene `shutdown()`.
5. **Scene Wiring & Touch Parity (`src/scenes/`):**
   - Wire renderer and controls into `MainScene`.
   - Provide BOTH keyboard shortcut AND a `>= 44×44px` touch HUD button for every new toggle/action.
6. **Verification:**
   - Add deterministic Vitest unit tests in `src/sim/__tests__/` or `src/systems/__tests__/`.
   - Run `npm run check` and `npm run sim:bench`.
   - Update `ROADMAP.md` / `docs/` if a roadmap milestone completed.
