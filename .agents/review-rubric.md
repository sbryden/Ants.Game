# Ants.Game Pull Request Review Rubric

Shared review checklist used by the `review-pr` Antigravity skill and automated review workflows.

## Severity Levels

- **BLOCKER** — Must fix before merge (broken invariants, non-determinism, memory/FPS cliff, leaked resources, broken touch controls, failing checks).
- **WARNING** — Should fix or explicitly justify in the PR description (suboptimal hot-loop allocations, missing edge-case test, incomplete theme contrast).
- **NIT** — Optional polish (naming, comments, minor readability).

## Domain Checklist

### 1. Simulation Purity & Determinism
- [ ] **BLOCKER:** No `phaser`, `src/render/*`, or `src/scenes/*` imports in `src/sim/**` or `src/systems/**`.
- [ ] **BLOCKER:** No raw `Math.random()` calls in `src/sim/**` or `src/systems/**` (outside `src/sim/prng.ts`). All randomness flows through `world.rng`.
- [ ] **BLOCKER:** Ant roles are derived dynamically from `AntTraits` (`deriveRole()`), never stored on `Ant`.
- [ ] **WARNING:** Tunable gameplay constants live in config modules (`as const`), not scattered as magic numbers.

### 2. Performance & Scaling Budgets
- [ ] **BLOCKER:** No dense `GRID_CELL_SIZE = 1` allocations or per-cell `graphics.fillRect()` loops introduced on expanded/large worlds.
- [ ] **BLOCKER:** `npm run sim:bench` shows colony remains viable (no unintended starvation collapse) and 500-ant `avgPerTick` does not regress > 15% without justification.
- [ ] **WARNING:** No unnecessary per-ant per-frame heap allocations (`new Map()`, fresh arrays/objects) added inside hot simulation loops.

### 3. Rendering, Themes & Lifecycle
- [ ] **BLOCKER:** Every renderer created in a scene is disposed via `.destroy()` in `shutdown()`.
- [ ] **BLOCKER:** Renderers never mutate simulation state.
- [ ] **WARNING:** Any new visual element renders cleanly across all 3 themes (`default`, `highContrast`, `blackWhite`).

### 4. iPad Safari & Touch Parity
- [ ] **BLOCKER:** No unconditional `pointer.leftButtonDown()` debug side effects that interfere with iPad tap/pan/pinch gestures.
- [ ] **WARNING:** Any new keyboard shortcut in `src/scenes/` has a touch-accessible control (`>= 44×44px` hit target).

### 5. Verification & Hygiene
- [ ] **BLOCKER:** `npm run check` (`type-check`, `lint`, `test`, `build`) passes cleanly.
- [ ] **WARNING:** New simulation logic or bug fixes include targeted Vitest unit/regression tests.
- [ ] **NIT:** Relevant docs (`README.md`, `ROADMAP.md`, `docs/*.md`) updated when behavior or architecture changes.
