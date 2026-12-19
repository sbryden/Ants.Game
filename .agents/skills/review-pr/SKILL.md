---
name: review-pr
description: Perform an independent automated code review of a local branch or GitHub Pull Request against Ants.Game's review rubric using a fresh read-only subagent. Use before opening/updating a PR or when asked to review any PR (e.g., "Review PR #18").
---

# Independent Pull Request Review (`review-pr`)

Audit changes without author bias by delegating inspection to a fresh read-only `research` subagent evaluated strictly against `.agents/review-rubric.md`.

## Workflow

1. **Identify the review target:**
   - **Local branch (pre-PR):** Collect `git diff --stat main...HEAD` and `git diff main...HEAD` (or staged/unstaged changes).
   - **Existing GitHub PR (`#<N>`):** Inspect metadata and files via `gh pr view <N> --json number,title,baseRefName,headRefName,files,statusCheckRollup` and `gh pr diff <N> --name-only`.
2. **Spawn an independent read-only reviewer subagent:**
   - Invoke the `research` subagent (`Role: "Independent PR Reviewer"`).
   - Provide the target (branch diff or PR number) and instruct it to read `.agents/review-rubric.md` plus every modified file in full context.
   - Require structured output grouped strictly by severity:
     - **BLOCKER** (file + line + concrete fix)
     - **WARNING** (file + line + rationale)
     - **NIT** (optional polish)
     - **Verdict:** `APPROVE` | `REQUEST_CHANGES` | `COMMENT`
3. **Verify mechanically (parent agent):**
   - For local branches (or checked-out PRs), ensure `npm run check` passes and review `npm run sim:bench` deltas when `src/sim/`, `src/systems/`, or `src/config*` changed.
4. **Act on findings:**
   - **Pre-PR (your own branch):** Automatically fix every `BLOCKER` and high-value `WARNING`, re-run `npm run check`, and summarize the review audit in the PR body.
   - **Reviewing an existing PR:** Present the structured review concisely to the user. Only post a GitHub PR review (`gh pr review`) or line comments (`gh api repos/.../pulls/<N>/comments`) if the user explicitly asked to submit the review on GitHub.
