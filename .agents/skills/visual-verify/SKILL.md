---
name: visual-verify
description: Launch a headless Vite dev server as a daemon, inspect Ants.Game via the built-in Browser subagent across desktop and iPad (1024x768) viewports, check console errors and debug telemetry, and build a screenshot carousel artifact.
---

# Visual Verification (`visual-verify`)

Verify Phaser canvas rendering, themes, overlays, and iPad touch layout inside the remote VM without requiring local browser access.

## Steps

1. **Start Vite as a daemon:**
   - Run `npx vite --port 3000 --strictPort` with `IsDaemon: true` so the dev server stays alive for the browser subagent.
2. **Delegate inspection to the `browser` subagent:**
   - Pass `Model: "flash"` unless requested otherwise.
   - Verify zero uncaught page errors or console errors.
   - Capture screenshots across key viewports & states:
     - `MenuScene` (default view + configuration panel open)
     - `MainScene` desktop (`1280×800`) and iPad landscape (`1024×768`)
     - Pheromone overlay ON (`?scene=MainScene&seed=42&pheromones=1&debug=1` or `P` key / `Phero` HUD button)
     - Trait visualization ON (`?scene=MainScene&seed=42&traits=1&debug=1` or `Y` key / `Traits` HUD button)
   - Query `window.__ANTS_DEBUG__.getMetrics()` and `getStateCounts()` alongside screenshots to confirm simulation ticks advance and overlays toggle cleanly.
3. **Present a swipeable artifact for iPad review:**
   - Copy verified screenshots (from `BROWSER_HOST_FACTS`) into the conversation's artifact directory and present a concise Markdown `carousel` artifact showing before/after or per-state visuals.
4. **Clean up:** Stop the background Vite daemon via `manage_task` (`kill`) once screenshots are captured.
