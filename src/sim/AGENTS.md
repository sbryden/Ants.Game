# Simulation Layer Rules (`src/sim/`)

1. **Zero engine coupling:** Never import `phaser`, `src/render/*`, or `src/scenes/*` (enforced by Biome `noRestrictedImports`). Everything here must run headlessly in Node via Vitest and `tsx`.
2. **Strict determinism:** Never call `Math.random()` directly (only `src/sim/prng.ts` holds the fallback). Thread `world.rng` (`RandomFn`) into every stochastic behavior, spawn, or state transition.
3. **Derived-only roles:** Never persist a `role` field on `Ant`. Express specialization purely through numeric `AntTraits` multipliers clamped to `[TRAIT_CONFIG.MIN_TRAIT_VALUE, TRAIT_CONFIG.MAX_TRAIT_VALUE]`.
4. **Hot-loop allocation awareness:** Avoid allocating arrays, `Map`s, or fresh config objects per ant per tick. Prefer cached arrays, flat `Float32Array` buffers, and reusable scratch objects.
5. **Scaling & memory budgets (100× map & Phase 7 underground):**
   - Never allocate full-resolution `GRID_CELL_SIZE = 1` dense grids for expanded maps (100× dimensions would exceed ~100 GB of `Float32Array` memory). Use coarser cell sizes or sparse chunked grids targeting **< 64 MB** total grid memory.
   - Keep headless 500-ant tick times under **16.67 ms/tick** (`npm run sim:bench`).
6. **Test every invariant:** Pair new simulation modules or behavior tweaks with deterministic Vitest unit tests under `src/sim/__tests__/`.
