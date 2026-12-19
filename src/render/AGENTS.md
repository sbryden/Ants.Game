# Rendering Layer Rules (`src/render/`)

1. **Read-only simulation access:** Renderers visualize `src/sim/` state and must never mutate `World`, `Colony`, `Ant`, `FoodSource`, or `PheromoneGrid`.
2. **Procedural graphics first:** Use `Phaser.Graphics` (or `CanvasTexture` / offscreen pixel blitting for high-density grids) rather than external sprite sheets.
3. **3-theme coverage required:** Every visual element must read colors from `Theme` (`THEME_CONFIG`) and remain legible across all three themes (`default`, `highContrast`, `blackWhite`).
4. **Mandatory cleanup:** Every renderer must expose a `destroy()` method that releases its Phaser graphics/textures, and scenes must invoke it in `shutdown()`.
5. **Large-map rendering budget:** Avoid calling `graphics.fillRect()` per cell across large pheromone/terrain grids; use `CanvasTexture` pixel writes and camera frustum culling so rendering scales to expanded maps at 60 FPS.
