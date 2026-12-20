import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { AntState } from '../src/sim/AntState';
import { Obstacle } from '../src/sim/Obstacle';
import { World } from '../src/sim/World';
import { SimulationSystem } from '../src/systems/SimulationSystem';

interface ScenarioResult {
  name: string;
  seed: number;
  worldWidth: number;
  worldHeight: number;
  ticks: number;
  simulatedSeconds: number;
  antCountStart: number;
  antCountEnd: number;
  colonyStatus: string;
  foodStored: number;
  foodGatheredRate: number;
  foodConsumedRate: number;
  stateCounts: Record<string, number>;
  avgTraits: {
    gathering: number;
    nursing: number;
    movementSpeed: number;
    carryCapacity: number;
    pheromoneSensitivity: number;
  };
  timingMs: {
    total: number;
    avgPerTick: number;
    p95PerTick: number;
    maxPerTick: number;
  };
}

interface BenchmarkReport {
  timestamp: string;
  nodeVersion: string;
  scenarios: {
    colonySoak: ScenarioResult;
    perf500Ants: ScenarioResult;
  };
}

function parseIntArg(flag: string, fallback: number, minValue: number = 1): number {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return fallback;
  const raw = process.argv[idx + 1];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= minValue ? parsed : fallback;
}

function addStandardObstacles(world: World): void {
  const centerX = world.width / 2;
  const centerY = world.height / 2;
  world.addObstacle(new Obstacle(centerX / 2, centerY / 2, 35));
  world.addObstacle(new Obstacle(centerX * 1.5, centerY / 2, 30));
  world.addObstacle(new Obstacle(centerX / 2, centerY * 1.5, 40));
  world.addObstacle(new Obstacle(centerX * 1.5, centerY * 1.5, 45));
  world.addObstacle(new Obstacle(150, centerY, 25));
}

function runScenario(params: {
  name: string;
  seed: number;
  width: number;
  height: number;
  antCount: number;
  ticks: number;
  dt?: number;
}): ScenarioResult {
  const dt = params.dt ?? 1 / 60;
  const world = new World(params.width, params.height, params.seed);
  const sim = new SimulationSystem(world);
  sim.initializeWorld(params.antCount);
  addStandardObstacles(world);

  const tickDurations = new Float64Array(params.ticks);
  const startAll = performance.now();

  for (let i = 0; i < params.ticks; i++) {
    const t0 = performance.now();
    sim.tick(dt);
    tickDurations[i] = performance.now() - t0;
  }

  const totalMs = performance.now() - startAll;
  const sorted = Array.from(tickDurations).sort((a, b) => a - b);
  const p95Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  const p95 = sorted[p95Index] ?? 0;
  const max = sorted[sorted.length - 1] ?? 0;

  const ants = world.getAllAnts();
  const stateCounts: Record<string, number> = {
    [AntState.IDLE]: 0,
    [AntState.WANDERING]: 0,
    [AntState.FORAGING]: 0,
    [AntState.RETURNING]: 0,
    [AntState.DIGGING]: 0,
  };

  let gatheringSum = 0;
  let nursingSum = 0;
  let speedSum = 0;
  let carrySum = 0;
  let pheromoneSum = 0;

  for (const ant of ants) {
    stateCounts[ant.state] = (stateCounts[ant.state] ?? 0) + 1;
    gatheringSum += ant.traits.taskAffinity.gathering;
    nursingSum += ant.traits.taskAffinity.nursing;
    speedSum += ant.traits.movementSpeed;
    carrySum += ant.traits.carryCapacity;
    pheromoneSum += ant.traits.pheromoneSensitivity;
  }

  const divisor = Math.max(1, ants.length);
  const colony = world.getColonies()[0];

  return {
    name: params.name,
    seed: params.seed,
    worldWidth: params.width,
    worldHeight: params.height,
    ticks: params.ticks,
    simulatedSeconds: Number((params.ticks * dt).toFixed(2)),
    antCountStart: params.antCount,
    antCountEnd: ants.length,
    colonyStatus: colony ? colony.getHealthStatus() : 'dead',
    foodStored: Number((colony?.foodStored ?? 0).toFixed(3)),
    foodGatheredRate: Number((colony?.foodGatheredRate ?? 0).toFixed(3)),
    foodConsumedRate: Number((colony?.foodConsumedRate ?? 0).toFixed(3)),
    stateCounts,
    avgTraits: {
      gathering: Number((gatheringSum / divisor).toFixed(4)),
      nursing: Number((nursingSum / divisor).toFixed(4)),
      movementSpeed: Number((speedSum / divisor).toFixed(4)),
      carryCapacity: Number((carrySum / divisor).toFixed(4)),
      pheromoneSensitivity: Number((pheromoneSum / divisor).toFixed(4)),
    },
    timingMs: {
      total: Number(totalMs.toFixed(2)),
      avgPerTick: Number((totalMs / params.ticks).toFixed(3)),
      p95PerTick: Number(p95.toFixed(3)),
      maxPerTick: Number(max.toFixed(3)),
    },
  };
}

const seed = parseIntArg('--seed', 42, 0);
const soakTicks = parseIntArg('--ticks', 3600);
const perfTicks = parseIntArg('--perf-ticks', 120);

const report: BenchmarkReport = {
  timestamp: new Date().toISOString(),
  nodeVersion: process.version,
  scenarios: {
    colonySoak: runScenario({
      name: 'colonySoak',
      seed,
      width: 400,
      height: 300,
      antCount: 30,
      ticks: soakTicks,
    }),
    perf500Ants: runScenario({
      name: 'perf500Ants',
      seed,
      width: 800,
      height: 600,
      antCount: 500,
      ticks: perfTicks,
    }),
  },
};

const outIdx = process.argv.indexOf('--out');
const outPath = outIdx !== -1 ? process.argv[outIdx + 1] : undefined;
const jsonOutput = `${JSON.stringify(report, null, 2)}\n`;

if (outPath) {
  fs.writeFileSync(outPath, jsonOutput, 'utf8');
} else {
  process.stdout.write(jsonOutput);
}
