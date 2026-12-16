#!/usr/bin/env bash
set -euo pipefail

# Antigravity Stop hook: runs fast type-check + Biome boundary lint when TypeScript
# or script files under src/ or scripts/ have uncommitted changes.
# Working directory is .agents/, so repository root is "..".

payload="$(cat)"

continuation_active="$(printf '%s' "$payload" | jq -r '.continuationActive // false' 2>/dev/null || echo "false")"
termination_reason="$(printf '%s' "$payload" | jq -r '.terminationReason // ""' 2>/dev/null || echo "")"

# Never loop if a Stop hook already forced continuation, or if the turn ended abnormally.
if [ "$continuation_active" = "true" ] || [ "$termination_reason" != "NO_TOOL_CALL" ]; then
  printf '{"decision":"stop"}\n'
  exit 0
fi

repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$repo_root"

# Skip if dependencies are not installed yet or no TS/MJS files under src/ or scripts/ changed.
if [ ! -d node_modules ]; then
  printf '{"decision":"stop"}\n'
  exit 0
fi

changed_files="$(git status --porcelain -uall src/ scripts/ 2>/dev/null | grep -E '\.(ts|mjs)$' || true)"
if [ -z "$changed_files" ]; then
  printf '{"decision":"stop"}\n'
  exit 0
fi

output=""
if ! output="$(npm run type-check 2>&1 && npm run lint 2>&1)"; then
  trimmed="$(printf '%s' "$output" | tail -n 40)"
  reason="$(printf 'Type-check or Biome lint failed before finishing turn. Please fix these errors:\n%s' "$trimmed")"
  jq -n --arg reason "$reason" '{"decision":"continue","reason":$reason}'
  exit 0
fi

printf '{"decision":"stop"}\n'
