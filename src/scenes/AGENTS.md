# Scene & Input Rules (`src/scenes/`)

1. **Touch parity for every control:** Every keyboard shortcut (`P`, `Y`, `T`, `R`, future `U` underground toggle, camera zoom/reset) must have an accessible touch HUD control so iPad Safari users without a keyboard have full functionality.
2. **Touch ergonomics:** Interactive buttons, toggles, and slider handles must have hit targets of at least `44×44px` and work identically with mouse and touch pointers.
3. **No accidental single-touch side effects:** Never bind debug painting or destructive actions unconditionally to `pointer.leftButtonDown()` (which fires on every single-finger touch in Phaser). Gate debug tools behind an explicit brush/tool toggle.
4. **Lifecycle hygiene:** Clean up all renderers (`destroy()`) and listeners in `shutdown()` when transitioning between `MenuScene` and `MainScene`.
5. **Keep scenes thin:** Scenes wire Phaser lifecycle, camera, input, and HUD only — keep simulation rules in `src/sim/` and `src/systems/`.
