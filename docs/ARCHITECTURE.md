# Architecture Guide

This document explains the architectural principles and technical decisions behind Ants.Game.

## Design Philosophy

### Simulation First

The core simulation runs independent of the rendering engine. This enables:
- Unit testing without graphics
- Performance profiling of pure logic
- Potential for headless simulation mode
- Easy iteration on behavior without rendering concerns

### Emergent Complexity

Simple individual rules create complex group behaviors:
- Ants follow pheromone gradients
- Pheromones decay over time
- Food sources create natural trails
- Multiple colonies compete for resources

### Performance Awareness

- Object pooling for entities
- Batch rendering operations
- Spatial partitioning for collision detection
- Efficient grid-based pathfinding
- No per-frame allocations in hot loops

## Project Structure

```
Ants.Game/
├── .agents/
│   ├── environment.json           # Cloud devbox bootstrap
│   ├── hooks.json                 # Antigravity lifecycle hooks
│   ├── review-rubric.md           # PR review criteria
│   └── skills/                    # On-demand agent workflows
├── .github/
│   ├── copilot-instructions.md    # Copilot guidelines (synced with AGENTS.md)
│   └── workflows/                 # CI, PR previews, and GitHub Pages deploy
├── docs/
│   ├── ARCHITECTURE.md            # This file
│   └── BEHAVIOR.md                # Ant behavior and mechanics
├── scripts/
│   ├── pr-review-report.mjs       # Automated CI PR review dashboard formatter
│   └── sim-bench.ts               # Headless simulation benchmark & telemetry
├── src/
│   ├── sim/                       # Core simulation (engine-agnostic, Vitest tests)
│   ├── systems/                   # Game systems and update loops
│   ├── render/                    # Phaser rendering layer
│   ├── scenes/                    # Phaser scenes
│   ├── types/                     # TypeScript type definitions
│   └── main.ts                    # Application entry point
├── AGENTS.md                      # Primary AI coding agent guidelines
├── biome.json                     # Linting, formatting, and import boundary rules
├── index.html                     # Vite entry point
├── vite.config.ts                 # Vite configuration
├── tsconfig.json                  # TypeScript configuration
├── package.json                   # Dependencies and scripts
├── README.md                      # Project overview
└── ROADMAP.md                     # Development phases
```

## Core Architecture

This project follows a **simulation-first architecture** with strict separation of concerns:

```
/src
  /sim       - Pure simulation logic (engine-agnostic, NO Phaser imports)
  /systems   - Update loops and game systems
  /render    - Phaser rendering layer (visualization only)
  /scenes    - Phaser scene definitions
  /types     - Shared TypeScript types
```

### Key Principles

1. **Ants are data, not Phaser objects** — Entity state is separate from rendering
2. **Engine-agnostic simulation** — Core logic can run without Phaser
3. **Performance-first** — Designed to support hundreds/thousands of agents
4. **Clarity over cleverness** — Readable, maintainable code

### `/sim` — Simulation Layer

**CRITICAL:** This directory contains pure simulation logic with **NO Phaser dependencies**.

Contains:
- Entity data structures (`Ant`, `Colony`, `FoodSource`, `Obstacle`, `Queen`, `Egg`, `Entrance`, `TileType`)
- Pure behavior functions (movement, perception, state transitions, `layerTransitions`, `diggingBehaviors`)
- Deterministic seeded PRNG (`prng.ts`)
- Grid-based systems (`PheromoneGrid`, `World`, `UndergroundWorld` with compact flat `Uint8Array`/`Int16Array` buffers and lazy BFS entrance navigation)
- Trait profiles and derived role labels (`traits/`)
- Enums and state definitions

Rules:
- No `import ... from 'phaser'` allowed (mechanically enforced by Biome)
- All functions are pure or operate on explicit state
- No rendering logic whatsoever

### `/systems` — Game Systems

Orchestrates simulation updates and coordinates pure domain sub-systems.

Contains:
- `SimulationSystem` — Thin deterministic dual-layer tick orchestrator (surface + underground)
- `UndergroundSystem` — Underground ant navigation (BFS distance-to-entrance gradient), queen feeding/egg-laying, and tunnel wall sliding
- `DiggingSystem` — Colony expansion need assessment (storage, nursery, tunnel congestion, queen) with diminishing returns
- `PheromoneSystem` — Grid decay/diffusion, state-based deposition, and zero-allocation trait-aware trail guidance
- `MetabolismSystem` — Energy consumption, colony feeding, and speed scaling
- `TraitEvolutionSystem` — Periodic trait specialization and decay (including digging/building affinity)

### `/render` — Rendering Layer

Phaser-specific visualization code that reads simulation state.

Contains:
- Renderer classes (`AntRenderer`, `ColonyRenderer`, `PheromoneRenderer`, `UndergroundRenderer`, `QueenRenderer`, `EggRenderer`, etc.)
- Procedural graphics drawing (and dirty-flagged `CanvasTexture` terrain for `UndergroundRenderer`)
- Visual effects and animations
- Theme-based color management

Rules:
- Renderers **read** from simulation state, never modify it
- Each renderer is responsible for a specific entity type
- No game logic in rendering code

### `/scenes` — Phaser Scenes

Phaser lifecycle management, camera, input, touch HUD, and scene orchestration.

Contains:
- `MainScene` — Core gameplay scene, keyboard/touch parity, `window.__ANTS_DEBUG__`
- `TouchHud` — Collapsible theme-aware iPad Touch HUD (`>= 44×44px` targets), diagnostics readout, and error toast
- `MenuScene` — Entry point and configuration panel
- `urlParams.ts` — Deterministic startup URL query flag parser

### `/types` — Shared Types

TypeScript type definitions shared across layers.

Contains:
- Interfaces for configuration (`GameConfig`) and browser debug handles (`DebugHandle`)
- Theme definitions (`Theme`)

## Data Flow

```
User Input → Scene
             ↓
         Systems → Simulation (state update)
             ↓         ↓
         Renderers ← Simulation (state read)
             ↓
         Phaser Display
```

1. **Input** flows from Phaser scenes to systems
2. **Systems** update simulation state
3. **Simulation** contains pure data and logic
4. **Renderers** read simulation state
5. **Phaser** displays the result

## Configuration System

All tunable parameters live in domain modules under `src/config/` (re-exported via `src/config/index.ts`):

- `src/config/sim.ts` — Pure simulation constants (`WORLD_CONFIG`, `MOVEMENT_CONFIG`, `ENERGY_CONFIG`, `BEHAVIOR_CONFIG`, `COLONY_CONFIG`, `PERCEPTION_CONFIG`, `PHEROMONE_CONFIG`, `PHEROMONE_BEHAVIOR_CONFIG`, `FOOD_CONFIG`, `ANT_CARRY_CONFIG`, `TRAIT_CONFIG`, `UNDERGROUND_CONFIG`) — imported directly by `src/sim/` and `src/systems/` (enforced by Biome)
- `src/config/render.ts` — Canvas and renderer constants (`PHASER_CONFIG`, `ANT_RENDER_CONFIG`, `RENDER_CONFIG`, `COLONY_RENDER_CONFIG`, `FOOD_RENDER_CONFIG`, `UNDERGROUND_RENDER_CONFIG`)
- `src/config/ui.ts` — HUD, touch targets, diagnostics, and menu layout (`SCENE_CONFIG`, `MENU_CONFIG`)
- `src/config/themes.ts` — Color schemes (`THEME_CONFIG`: `default`, `highContrast`, `blackWhite`)

Use `as const` for type safety and group constants logically.

## Performance Considerations

### Target Performance
- Support 500+ ants at 60fps
- Maintain smooth rendering with pheromone overlay

### Optimization Strategies

**Spatial Partitioning**
- Grid-based world structure
- Only check nearby entities for perception/collision

**Efficient Data Structures**
- `Float32Array` for pheromone grid
- Flat arrays over nested structures in hot paths
- Object pooling for frequently created/destroyed entities

**Batched Operations**
- Render all ants in single pass
- Update pheromones in batches
- Throttle expensive operations (e.g., diffusion every N frames)

**Avoid Allocations**
- Reuse objects where possible
- No `new` in per-frame update loops
- Cache frequently accessed data

## Extension Points

The architecture is designed for future expansion:

### Planned Extensions
- Underground colony layers and digging (Phase 7)
- Reproduction and brood lifecycle (Phase 8)
- Multiple colony support and competition
- Enhanced perception systems (vision, hearing)
- Combat and threat mechanics

### How to Extend

**Adding New Entity Types:**
1. Create data structure in `/sim`
2. Add system update logic
3. Create renderer in `/render`
4. Wire up in scene

**Adding New Behaviors:**
1. Create pure behavior functions in `/sim/behaviors`
2. Integrate into `SimulationSystem`
3. Add configuration in `config.ts`

**Adding New Rendering:**
1. Create a renderer class in `/render` using `Phaser.Graphics`
2. Read from simulation state only
3. Register in scene and call `destroy()` during scene `shutdown()`
4. Add theme colors to all themes in `THEME_CONFIG`

## Testing Strategy

The simulation-first design enables fast headless verification in Node via **Vitest**:

- **Unit tests** (`npm test`) for pure simulation functions (`PheromoneGrid`, `BehaviorStateMachine`, food harvesting, traits)
- **Determinism & soak tests** verifying identical seeded trajectories and numerical stability
- **Headless benchmarks** (`npm run sim:bench`) measuring colony balance and `ms/tick` performance at 500 ants
- **Boundary enforcement** (`npm run lint`) ensuring `src/sim/` and `src/systems/` remain engine-agnostic
