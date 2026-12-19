# Ants.Game — Agent Guidelines

SimAnt-inspired ant colony simulation built with TypeScript, Phaser 3, and Vite.

## Commands

```bash
npm run check       # Full gate: type-check + lint + test + build (run before every PR)
npm run type-check  # Strict TypeScript check (tsc --noEmit)
npm run lint        # Biome lint + src/sim & src/systems zero-Phaser boundary check
npm test            # Vitest headless unit & determinism suite
npm run sim:bench   # Deterministic headless soak & 500-ant ms/tick JSON telemetry
npm run build       # Production bundle (respects VITE_BASE env var)
npm run dev         # Local Vite server on port 3000 (headless, open: false)
```

## Architecture & Layer Map

- `src/sim/` — Pure, engine-agnostic simulation data, seeded PRNG, grids, behaviors, and traits. **Zero Phaser, render, or scene imports** (enforced by Biome). See `src/sim/AGENTS.md`.
- `src/systems/` — Simulation update loops (`SimulationSystem`, `TraitEvolutionSystem`). **Zero Phaser imports** (enforced by Biome).
- `src/render/` — Read-only procedural `Phaser.Graphics` renderers. See `src/render/AGENTS.md`.
- `src/scenes/` — Phaser lifecycle, camera, input, and HUD (`MenuScene`, `MainScene`). See `src/scenes/AGENTS.md`.
- `src/config/` — Domain-split `as const` config modules (`sim.ts`, `render.ts`, `ui.ts`, `themes.ts`, barrel `index.ts`). `src/sim/` and `src/systems/` import strictly from `config/sim`.
- `docs/ARCHITECTURE.md`, `docs/BEHAVIOR.md`, `ROADMAP.md` — Authoritative design and phase documentation.

## Non-Obvious Invariants

1. **Ants are plain data, never Phaser objects.** Keep entity state in `src/sim/` and read it in `src/render/`.
2. **Roles are derived, never stored.** Worker specialization lives strictly in numeric `AntTraits`; `deriveRole()` is debug/display only.
3. **Deterministic simulation.** Thread `world.rng` (`src/sim/prng.ts`) into all stochastic sim/system logic. Never add raw `Math.random()` calls inside `src/sim/` or `src/systems/`.
4. **Performance budget.** Target 500+ ants at 60 FPS (`< 16.67 ms/tick`). Avoid per-frame heap allocations inside ant update loops and verify `sim:bench` deltas after sim/config edits.
5. **Roadmap & Issue hygiene.** Mark completed phases `COMPLETE` in `ROADMAP.md` (keep history). Track work in GitHub Issues (`gh issue`), not checked-in markdown files.

## Remote iPad & Ephemeral VM Workflow

- **Checkpoint early to branches:** Remote conversations run in ephemeral VMs. Commit atomic checkpoints on a feature branch and push / open a Draft PR at the end of multi-step work so progress is never stranded in a single VM.
- **Playable iPad Safari previews:** Every PR automatically deploys to `https://sbryden.github.io/Ants.Game/pr-<NUMBER>/`. After opening or updating a PR, emit actionable `.url.json` URL artifacts (`UserFacing: true`) for both the PR and its Safari preview URL so the user can tap and playtest directly from iPad.
- **Automated PR Review:** Use the `review-pr` workspace skill (independent read-only subagent auditing against `.agents/review-rubric.md`) before finalizing any PR or when asked to review an open PR. Use `ship-pr` for end-to-end delivery.
