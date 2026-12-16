# GitHub Copilot Instructions for Ants.Game

## Project Overview

<!-- Brief description of what this project does and its goals -->

Ants.Game is a SimAnt-inspired ant colony simulation focused on emergent behavior, pheromone systems, and large numbers of autonomous agents. The game prioritizes simulation clarity over visual polish.

## Technology Stack

- **Engine**: Phaser 3 (v3.80+)
- **Language**: TypeScript (v5.3+)
- **Build Tool**: Vite (v5.x)
- **Rendering**: Procedural graphics using Phaser.Graphics (no sprite sheets)

## Architecture Principles

### Simulation-First Design

**CRITICAL**: Core simulation logic MUST be engine-agnostic.

- `/src/sim/` — Pure data structures and logic. **NO Phaser imports allowed.**
- `/src/systems/` — Update loops that operate on sim data
- `/src/render/` — Phaser-specific rendering helpers only (visualization, no logic)
- `/src/scenes/` — Phaser scenes (lifecycle, input, camera)

### Key Constraints

1. **Ants are data, not Phaser objects** — Never subclass `Phaser.GameObjects` for game entities
2. **Separation of concerns** — Simulation state lives in `/sim`, rendering references it
3. **Performance-first** — Design for hundreds/thousands of agents, avoid per-frame allocations
4. **Minimal dependencies** — Keep the dependency tree small and focused

## Code Style Guidelines

### General Principles

- **Clarity over cleverness** — Prefer explicit, readable code
- **Small, focused files** — Each file should have a single, clear purpose
- **Explicit interfaces and enums** — Define contracts clearly
- **Intent-heavy comments** — Explain "why" before implementation details
- **Avoid premature abstraction** — Start simple, refactor when patterns emerge

### Naming Conventions

Follow this naming scheme consistently:

**Files and Folders:**
- **Folders**: kebab-case (e.g., `ant-colony/`, `pheromone-system/`)
- **Class files**: PascalCase.ts (e.g., `Ant.ts`, `Colony.ts`, `PheromoneGrid.ts`)
- **Utility files**: camelCase.ts (e.g., `pheromoneHelpers.ts`, `mathUtils.ts`)
- **Config files**: kebab-case (e.g., `vite.config.ts`, `tsconfig.json`)

**Code Elements:**
- **Classes**: PascalCase (e.g., `class Ant`, `class ColonyManager`)
- **Interfaces/Types**: PascalCase (e.g., `interface AntState`, `type Position`)
- **Enums**: PascalCase (e.g., `enum AntRole`, `enum PheromoneType`)
- **Functions/Variables**: camelCase (e.g., `updateAnt()`, `antPosition`)
- **Constants**: SCREAMING_SNAKE_CASE (e.g., `MAX_ANTS`, `DEFAULT_SPEED`)

### TypeScript Patterns

- **Enable strict mode** — Set `strict: true` in tsconfig.json to enable all strict type-checking options
- **Explicit type annotations** — Avoid implicit `any`; always annotate function parameters, return types, and variable declarations where type inference is unclear
- **Classes for stateful structures** — Use classes for entities, systems, and data structures with behavior; prefer pure functions for stateless operations and utilities 

## Directory Structure

```
/src
  /sim       - Engine-agnostic simulation (NO Phaser imports)
  /systems   - Update loops and orchestration
  /render    - Phaser rendering layer
  /scenes    - Phaser scene definitions
  /types     - Shared TypeScript types
  config.ts  - Global configuration constants
```

## Common Patterns

### Configuration Constants

**Use `src/config.ts` for all magic numbers and tunable values.**

**Pattern:**
```typescript
export const CATEGORY_CONFIG = {
  CONSTANT_NAME: value,
  ANOTHER_CONSTANT: value,
} as const;
```

**Guidelines:**
- Group constants by concern (WORLD_CONFIG, MOVEMENT_CONFIG, RENDER_CONFIG, etc.)
- Use SCREAMING_SNAKE_CASE for constant names
- Add JSDoc comments explaining purpose and impact
- Use `as const` for type safety
- Import and use: `import { WORLD_CONFIG } from '../config'`

**Move to config.ts when:**
- Value appears as a magic number in code
- Value might need tuning or experimentation
- Value is used in multiple places
- Value represents a game design decision

**Examples:**
- ✅ `WORLD_CONFIG.INITIAL_ANT_COUNT` instead of `20`
- ✅ `MOVEMENT_CONFIG.DEFAULT_SPEED` instead of `50`
- ✅ `RENDER_CONFIG.ANT_BODY_RADIUS` instead of `3`

## Documentation & Workflow

For complete up-to-date architectural invariants, verification commands (`npm run check`, `npm test`, `npm run sim:bench`), directory-scoped rules (`src/sim/AGENTS.md`, `src/render/AGENTS.md`, `src/scenes/AGENTS.md`), and the PR review rubric (`.agents/review-rubric.md`), see the root **[AGENTS.md](../AGENTS.md)**.

### Roadmap & Docs Hygiene
- Keep `ROADMAP.md` accurate by marking completed phases as `COMPLETE` (do not silently strip historical phase context).
- Keep `docs/ARCHITECTURE.md` and `docs/BEHAVIOR.md` aligned when core systems change.
- Track feature work and bugs in GitHub Issues rather than checked-in markdown files.

## Verification & Performance

- Run `npm run check` (`type-check`, Biome `lint` + `src/sim/` import boundary check, Vitest `test`, and `vite build`) before opening a PR.
- Run `npm run sim:bench` when changing simulation logic, pheromones, or `src/config.ts` to verify colony survival and 500-ant tick timing (target `< 16.67ms/tick` for 60 FPS).
- Avoid per-frame allocations in hot loops and always pair new renderers with `destroy()` cleanup in scene `shutdown()`.

