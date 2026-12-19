---
name: sim-bench
description: Run headless deterministic Ants.Game simulation benchmarks (npm run sim:bench), compare parameter or code changes against main, and render an interactive touch-friendly HTML telemetry artifact.
---

# Simulation Benchmark & Telemetry (`sim-bench`)

Use quantitative headless runs to tune `src/config.ts`, verify emergent colony balance, and guard 500-ant 60 FPS performance.

## Steps

1. **Run the benchmark:**
   - Standard run: `npm run sim:bench` (60s colony soak + 500-ant perf check, seed `42`).
   - Extended soak / custom seed: `npm run sim:bench -- --seed 42 --ticks 10000 --perf-ticks 300`.
2. **Compare against baseline (when tuning or refactoring):**
   - Record before/after JSON metrics: `colonyStatus`, `antCountEnd`, `foodStored`, `foodGatheredRate`, `stateCounts`, `avgTraits`, `timingMs.avgPerTick`, `timingMs.p95PerTick`.
   - Flag regressions if `colonyStatus` degrades to `dead`, population collapses unexpectedly, or 500-ant `avgPerTick` regresses by > 15% (or crosses `16.67 ms`).
3. **Present telemetry cleanly on iPad:**
   - For quick checks, include a compact Markdown comparison table.
   - For balance tuning or multi-seed sweeps, create a compact self-contained HTML chart artifact in the conversation artifact directory and embed it inline via `<agent-embed>` so the user can inspect curves and deltas without reading raw JSON.
