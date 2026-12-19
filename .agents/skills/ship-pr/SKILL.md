---
name: ship-pr
description: End-to-end delivery workflow for Ants.Game from feature branch through checks, simulation benchmark, visual verification, independent review-pr audit, GitHub PR creation, and iPad Safari preview URL artifacts.
---

# Ship Pull Request (`ship-pr`)

Optimize for one-prompt, hands-off delivery that yields a fast, tap-to-test PR review experience on iPad Safari.

## Steps

1. **Branch hygiene:** Confirm work is on a clean, descriptive feature branch (never push directly to `main`).
2. **Mechanical verification:** Run `npm run check` (`type-check` + Biome `lint` & boundary check + Vitest `test` + `vite build`). Fix all errors before continuing.
3. **Simulation telemetry (when sim/systems/config changed):**
   - Run `npm run sim:bench` and compare against `main` (or capture baseline metrics).
   - Confirm colony viability and check 500-ant `avgPerTick` against the `< 16.67 ms/tick` target.
4. **Visual check (when render/scenes/UI changed):**
   - Activate the `visual-verify` skill to verify the running app in the built-in browser subagent and attach a screenshot carousel artifact.
5. **Independent automated review:**
   - Run the `review-pr` skill to spawn a fresh `research` subagent auditing the diff against `.agents/review-rubric.md`.
   - Resolve all `BLOCKER` findings and re-run `npm run check`.
6. **Push & open PR:**
   - Push the branch (`git push -u origin <branch>`).
   - Open the PR with `gh pr create --base main --head <branch> --title "..." --body "..."` using `.github/PULL_REQUEST_TEMPLATE.md` structure (summary, `sim:bench` metrics, review audit summary, and Safari preview link `https://sbryden.github.io/Ants.Game/pr-<NUMBER>/`).
7. **Surface iPad-friendly URL Artifacts:**
   - Create actionable `.url.json` artifacts (`UserFacing: true`) for:
     - The GitHub Pull Request URL
     - The GitHub Pages Safari preview URL (`https://sbryden.github.io/Ants.Game/pr-<NUMBER>/`)
