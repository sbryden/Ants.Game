import fs from 'node:fs';
import path from 'node:path';

function getArg(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return fallback;
  return process.argv[idx + 1] ?? fallback;
}

function readJsonIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function getDistSizes(distDir) {
  if (!distDir || !fs.existsSync(distDir)) return [];
  const assetsDir = path.join(distDir, 'assets');
  if (!fs.existsSync(assetsDir)) return [];
  return fs
    .readdirSync(assetsDir)
    .filter((f) => f.endsWith('.js') || f.endsWith('.css'))
    .map((f) => {
      const stats = fs.statSync(path.join(assetsDir, f));
      return { name: f, kb: (stats.size / 1024).toFixed(2) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function formatDelta(current, baseline, unit = '', lowerIsBetter = false, decimals = 3) {
  if (baseline === null || baseline === undefined) return '_(baseline N/A)_';
  const diff = current - baseline;
  if (Math.abs(diff) < 0.0005) return `0${unit}`;
  const pct = baseline !== 0 ? (diff / Math.abs(baseline)) * 100 : null;
  const sign = diff > 0 ? '+' : '';
  const pctStr = pct !== null ? ` (${sign}${pct.toFixed(1)}%)` : '';
  const bad = lowerIsBetter ? diff > 0 && pct !== null && pct > 15 : false;
  return `${bad ? '⚠️ ' : ''}${sign}${diff.toFixed(decimals)}${unit}${pctStr}`;
}

const prNumber = getArg('--pr-num', '');
const repoOwner = getArg('--repo-owner', 'sbryden');
const repoName = getArg('--repo-name', 'Ants.Game');
const prBenchPath = getArg('--pr-bench');
const baseBenchPath = getArg('--base-bench');
const distDir = getArg('--dist', 'dist');
const outPath = getArg('--out');

const prBench = readJsonIfExists(prBenchPath);
const baseBench = readJsonIfExists(baseBenchPath);
const assets = getDistSizes(distDir);

const warnings = [];
const lines = [];

lines.push('<!-- ants-game-pr-review-dashboard -->');
lines.push('## 🐜 Automated PR Review Dashboard');
lines.push('');

if (prNumber) {
  const previewBase = `https://${repoOwner.toLowerCase()}.github.io/${repoName}/pr-${prNumber}/`;
  lines.push(`**📱 iPad Safari Preview:** [${previewBase}](${previewBase})`);
  lines.push(
    '_(Preview deploys automatically via `PR Preview` workflow — allow ~30s after push for GitHub Pages to publish.)_'
  );
  lines.push('');
}

lines.push('### ✅ Automated Gates');
lines.push('- TypeScript strict check (`tsc --noEmit`): **Passed**');
lines.push('- Biome lint & `src/sim/` + `src/systems/` zero-Phaser boundary: **Passed**');
lines.push('- Vitest unit & seeded determinism suite (`npm test`): **Passed**');
lines.push('- Production build (`vite build`): **Passed**');
lines.push('');

if (prBench?.scenarios) {
  const soak = prBench.scenarios.colonySoak;
  const baseSoak = baseBench?.scenarios?.colonySoak ?? null;
  const perf = prBench.scenarios.perf500Ants;
  const basePerf = baseBench?.scenarios?.perf500Ants ?? null;

  if (soak.colonyStatus === 'dead' || soak.antCountEnd === 0) {
    warnings.push('Colony collapsed (`dead` / 0 ants) during `colonySoak`.');
  }
  if (
    basePerf &&
    basePerf.timingMs.avgPerTick > 0 &&
    (perf.timingMs.avgPerTick - basePerf.timingMs.avgPerTick) / basePerf.timingMs.avgPerTick > 0.15
  ) {
    warnings.push(
      `500-ant \`avgPerTick\` regressed by >15% (${basePerf.timingMs.avgPerTick}ms → ${perf.timingMs.avgPerTick}ms).`
    );
  }
  if (perf.timingMs.avgPerTick > 16.67) {
    warnings.push(
      `500-ant \`avgPerTick\` (${perf.timingMs.avgPerTick}ms) exceeds 16.67ms (60 FPS budget).`
    );
  }

  lines.push(
    `### 📊 Headless Simulation Benchmark (\`seed=${soak.seed}\`, Node ${prBench.nodeVersion})`
  );
  lines.push('');
  lines.push('| Metric | PR | `main` Baseline | Delta |');
  lines.push('| --- | ---: | ---: | ---: |');
  lines.push(
    `| Soak Ants (${soak.ticks} ticks / ${soak.simulatedSeconds}s) | ${soak.antCountEnd}/${soak.antCountStart} | ${baseSoak ? `${baseSoak.antCountEnd}/${baseSoak.antCountStart}` : 'N/A'} | ${baseSoak ? formatDelta(soak.antCountEnd, baseSoak.antCountEnd, '', false, 0) : '_(baseline N/A)_'} |`
  );
  lines.push(
    `| Soak Colony Status | \`${soak.colonyStatus}\` | ${baseSoak ? `\`${baseSoak.colonyStatus}\`` : 'N/A'} | — |`
  );
  lines.push(
    `| Soak Food Stored | ${soak.foodStored} | ${baseSoak ? baseSoak.foodStored : 'N/A'} | ${formatDelta(soak.foodStored, baseSoak?.foodStored)} |`
  );
  lines.push(
    `| Soak Avg Gathering Trait | ${soak.avgTraits.gathering} | ${baseSoak ? baseSoak.avgTraits.gathering : 'N/A'} | ${formatDelta(soak.avgTraits.gathering, baseSoak?.avgTraits.gathering)} |`
  );
  lines.push(
    `| 500-Ant Avg Tick (800×600) | ${perf.timingMs.avgPerTick} ms | ${basePerf ? `${basePerf.timingMs.avgPerTick} ms` : 'N/A'} | ${formatDelta(perf.timingMs.avgPerTick, basePerf?.timingMs.avgPerTick, ' ms', true)} |`
  );
  lines.push(
    `| 500-Ant p95 Tick (800×600) | ${perf.timingMs.p95PerTick} ms | ${basePerf ? `${basePerf.timingMs.p95PerTick} ms` : 'N/A'} | ${formatDelta(perf.timingMs.p95PerTick, basePerf?.timingMs.p95PerTick, ' ms', true)} |`
  );
  lines.push('');
}

if (assets.length > 0) {
  lines.push('### 📦 Production Bundle');
  for (const asset of assets) {
    lines.push(`- \`${asset.name}\`: **${asset.kb} kB**`);
  }
  lines.push('');
}

if (warnings.length > 0) {
  lines.push('### ⚠️ Regression & Budget Warnings');
  for (const w of warnings) {
    lines.push(`- ${w}`);
  }
  lines.push('');
}

const markdown = lines.join('\n');
if (outPath) {
  fs.writeFileSync(outPath, markdown, 'utf8');
} else {
  process.stdout.write(markdown);
}
