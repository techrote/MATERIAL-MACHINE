import assert from 'node:assert/strict';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { createWorld } from '../src/engine.js';
import { MAT } from '../src/core/materials.js';
import { cellRandom } from '../src/core/random.js';
import { ENGINE_VERSION, SEMANTICS_VERSION } from '../src/version.js';

const flags = new Map();
const argumentsList = process.argv.slice(2);
for (let i = 0; i < argumentsList.length; i++) {
  const flag = argumentsList[i];
  if (flags.has(flag)) throw new Error(`Duplicate option ${flag}`);
  if (flag === '--smoke') flags.set(flag, true);
  else if (['--output', '--width', '--height', '--ticks', '--samples', '--seed'].includes(flag)) {
    const value = argumentsList[++i];
    if (value === undefined || value.startsWith('--')) throw new Error(`${flag} needs a value`);
    flags.set(flag, value);
  } else throw new Error(`Unknown option ${flag}; use --smoke, --output FILE, --width N, --height N, --ticks N, --samples N or --seed N`);
}
const smoke = flags.has('--smoke');
function option(flag, fallback, minimum, maximum) {
  const value = flags.has(flag) ? Number(flags.get(flag)) : fallback;
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${flag} must be an integer in ${minimum}..${maximum}`);
  }
  return value;
}
const parameters = Object.freeze({
  width: option('--width', smoke ? 96 : 192, 48, 1024),
  height: option('--height', smoke ? 64 : 128, 48, 1024),
  ticks: option('--ticks', smoke ? 12 : 60, 1, 1000),
  samples: option('--samples', smoke ? 2 : 4, 1, 10),
  seed: option('--seed', 0x4d415454, 0, 0xffffffff),
  warmupTicks: smoke ? 3 : 8,
  sleeping: true,
});
if (parameters.width * parameters.height * parameters.ticks * parameters.samples > 400_000_000) {
  throw new Error('Benchmark exceeds the 400 million cell-tick budget per workload; reduce dimensions, ticks or samples');
}

const RELAY_PROGRAMS = [{ name: 'Benchmark directed relay', code: [
  { op: 'signal', reg: 'a', port: 'back' }, { op: 'emit', reg: 'a' },
] }];

function rectangle(world, x, y, width, height, material, props = {}) {
  for (let yy = y; yy < y + height; yy++) for (let xx = x; xx < x + width; xx++) {
    world.setCell(xx, yy, material, props);
  }
}

function boundary(world) {
  rectangle(world, 0, 0, world.width, 1, MAT.WALL);
  rectangle(world, 0, world.height - 1, world.width, 1, MAT.WALL);
  rectangle(world, 0, 0, 1, world.height, MAT.WALL);
  rectangle(world, world.width - 1, 0, 1, world.height, MAT.WALL);
}

function particles(world, x, y, width, height, fluid = false) {
  for (let yy = y; yy < y + height; yy++) for (let xx = x; xx < x + width; xx++) {
    const r = cellRandom(world.seed, 0, world.index(xx, yy), 0x70617274);
    if (r % 5 !== 0) world.setCell(xx, yy, fluid ? MAT.WATER : MAT.SAND);
  }
}

function reagents(world, x, y, width, height) {
  const split = x + Math.floor(width / 2);
  rectangle(world, split, y, 1, height, MAT.INSULATOR);
  for (let yy = y; yy < y + height; yy++) for (let xx = x; xx < x + width; xx++) {
    if (xx === split) continue;
    if (xx < split) {
      const r = cellRandom(world.seed, 0, world.index(xx, yy), 0xc4e1);
      world.setCell(xx, yy, r % 7 < 3 ? MAT.FUEL : MAT.OXYGEN,
        { temperature: r % 7 < 3 ? 240 : 180 });
    } else world.setCell(xx, yy, yy < y + height / 2 ? MAT.ACID : MAT.BRITTLE);
  }
}

function circuits(world, x, y, width, height) {
  for (let yy = y; yy < y + height; yy += 4) {
    world.setCell(x, yy, MAT.CLOCK, { orientation: 1, state: 4 + (yy % 7) });
    for (let xx = x + 1; xx < x + width; xx++) {
      const kind = (xx - x) % 23 === 0 ? MAT.PROGRAM
        : (xx - x) % 17 === 0 ? MAT.THRESHOLD : MAT.WIRE;
      world.setCell(xx, yy, kind, { orientation: 1, program: 0 });
    }
  }
}

function growth(world, x, y, width, height) {
  const bottom = y + height - 3;
  for (let xx = x + 3; xx < x + width - 2; xx += 12) {
    world.setCell(xx, bottom, MAT.SEED, { orientation: 0, program: 1, resource: 1600 });
    world.setCell(xx, bottom + 1, MAT.NUTRIENT, { resource: 4096 });
  }
}

const WORKLOADS = Object.freeze([
  {
    id: 'mostly-empty', description: 'Bounded world with a tiny static thermal-conductor island; measures complete-engine idle cost.',
    setup(world) { rectangle(world, 3, 3, 3, 3, MAT.METAL); },
  },
  {
    id: 'dense-granular', description: 'Seeded 80% filled granular region falling into the lower vessel.',
    setup(world) { particles(world, 2, 2, world.width - 4, Math.floor(world.height * 0.72)); },
  },
  {
    id: 'fluid', description: 'Seeded 80% filled liquid region with a central obstacle; finite inventory.',
    setup(world) {
      particles(world, 2, 2, world.width - 4, Math.floor(world.height * 0.58), true);
      rectangle(world, Math.floor(world.width / 3), Math.floor(world.height * 0.67), Math.floor(world.width / 3), 2, MAT.WALL);
    },
  },
  {
    id: 'reactive', description: 'Finite hot fuel/oxidiser mixture and separate acid/brittle reaction region; transient chemistry is retained.',
    warmupTicks: 2,
    setup(world) { reagents(world, 2, 2, world.width - 4, Math.floor(world.height * 0.72)); },
  },
  {
    id: 'circuit', description: 'Parallel directed clock/wire/comparator channels with bounded programmable relays.',
    setup(world) { circuits(world, 2, 3, world.width - 4, world.height - 6); },
  },
  {
    id: 'growth', description: 'Distributed finite-resource branching seeds and nutrient reservoirs; all runtime control is local matter.',
    setup(world) { growth(world, 2, 2, world.width - 4, world.height - 4); },
  },
  {
    id: 'mixed', description: 'Four interacting material families in one authoritative world: particles, reactions, circuitry, growth and a thermal bridge.',
    warmupTicks: 2,
    setup(world) {
      const halfWidth = Math.floor(world.width / 2);
      const halfHeight = Math.floor(world.height / 2);
      rectangle(world, halfWidth, 1, 1, world.height - 2, MAT.WALL);
      rectangle(world, 1, halfHeight, world.width - 2, 1, MAT.WALL);
      particles(world, 2, 2, halfWidth - 3, Math.floor(halfHeight * 0.58));
      rectangle(world, 2, halfHeight - 8, halfWidth - 3, 6, MAT.WATER);
      reagents(world, halfWidth + 2, 2, halfWidth - 4, halfHeight - 4);
      circuits(world, 2, halfHeight + 3, halfWidth - 3, halfHeight - 6);
      growth(world, halfWidth + 2, halfHeight + 2, halfWidth - 4, halfHeight - 4);
      rectangle(world, 2, halfHeight, halfWidth - 3, 1, MAT.METAL);
      world.setCell(2, halfHeight, MAT.HEATER, { state: 32 });
    },
  },
]);

function population(world) {
  const measurement = world.measure();
  return { occupied: measurement.occupied, resource: measurement.resource,
    thermal: measurement.thermal,
    byMaterial: Object.fromEntries(Object.entries(measurement.byMaterial).filter(([, value]) => value > 0)) };
}

function runtimeMemory() {
  const { rss, heapTotal, heapUsed, external, arrayBuffers } = process.memoryUsage();
  return { rss, heapTotal, heapUsed, external, arrayBuffers };
}

function allocation(world) {
  const core = world.memoryUsage();
  const systems = Object.fromEntries(world.systems.map((system) => [system.id,
    typeof system.scratchBytes === 'function' ? system.scratchBytes() : null]));
  const knownSystemScratchBytes = Object.values(systems).reduce((sum, size) => sum + (size ?? 0), 0);
  return { ...core, systemScratchBytes: systems, knownSystemScratchBytes,
    knownSimulationTypedArrayBytes: core.typedArrayBytes + knownSystemScratchBytes,
    hasUnreportedSystemScratch: Object.values(systems).some((size) => size === null) };
}

const quantile = (values, q) => {
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const low = Math.floor(position);
  return sorted[low] + (sorted[Math.ceil(position)] - sorted[low]) * (position - low);
};

function sample(workload) {
  if (globalThis.gc) globalThis.gc();
  const processBefore = runtimeMemory();
  const world = createWorld({ width: parameters.width, height: parameters.height,
    seed: parameters.seed, sleeping: parameters.sleeping, programs: RELAY_PROGRAMS });
  boundary(world);
  workload.setup(world);
  const constructed = population(world);
  const warmupTicks = workload.warmupTicks ?? parameters.warmupTicks;
  world.step(warmupTicks);
  const before = population(world);
  const initialCheckpoint = world.hash();
  const activeBefore = { ...world.activeStats };
  const memoryBefore = runtimeMemory();
  const times = [];
  const stages = { thermalMs: 0, reactionMs: 0, movementMs: 0, computationMs: 0, activeMs: 0, actuatorMs: 0 };
  const counters = { physicsWorksetCellVisits: 0, computationRuleCells: 0, programmedCells: 0,
    instructions: 0, activeMatterRuleCells: 0, activeChunks: 0, sleepingChunks: 0,
    movementProposals: 0, moves: 0, actuatorMoves: 0, contentions: 0, rejectedMoves: 0,
    thermalPairs: 0, reactions: 0, signalChanges: 0, netExternalHeat: 0 };
  const started = performance.now();
  for (let tick = 0; tick < parameters.ticks; tick++) {
    const tickStarted = performance.now();
    world.step();
    times.push(performance.now() - tickStarted);
    const metrics = world.metrics;
    for (const name of ['thermalMs', 'reactionMs', 'movementMs', 'actuatorMs']) stages[name] += metrics[name];
    stages.computationMs += metrics.systemsMs.computation ?? 0;
    stages.activeMs += metrics.systemsMs.active ?? 0;
    counters.physicsWorksetCellVisits += metrics.cellsProcessed;
    counters.computationRuleCells += metrics.computationCells ?? 0;
    counters.programmedCells += metrics.programmedCells ?? 0;
    counters.instructions += metrics.instructions ?? 0;
    counters.activeMatterRuleCells += world.activeStats.processedCells;
    counters.activeChunks += metrics.activeChunks;
    counters.sleepingChunks += metrics.sleepingChunks;
    counters.movementProposals += metrics.proposals;
    for (const name of ['moves', 'actuatorMoves', 'contentions', 'rejectedMoves', 'thermalPairs', 'reactions']) {
      counters[name] += metrics[name];
    }
    counters.signalChanges += metrics.signalChanges ?? 0;
    counters.netExternalHeat += metrics.heatInjected;
  }
  const elapsedMs = performance.now() - started;
  const memoryAfter = runtimeMemory();
  const audit = world.audit();
  assert.ok(audit.ok, `${workload.id}: unexpected balance change`);
  const after = population(world);
  const activeDelta = Object.fromEntries(['harvestedResource', 'transportedResource', 'resourceSpent',
    'growthCells', 'repairCells', 'germinations'].map((key) => [key, world.activeStats[key] - activeBefore[key]]));
  const nominalCellTicks = world.size * parameters.ticks;
  return {
    warmupTicks, measuredTicks: parameters.ticks, finalTick: world.tickCount,
    initialCheckpoint, finalCheckpoint: world.hash(), audit,
    elapsedMs, meanTickMs: times.reduce((a, b) => a + b, 0) / times.length,
    medianTickMs: quantile(times, 0.5), p95TickMs: quantile(times, 0.95), maxTickMs: Math.max(...times),
    nominalCellTicks, nominalCellTicksPerSecond: nominalCellTicks / (elapsedMs / 1000),
    physicsWorksetVisitsPerSecond: counters.physicsWorksetCellVisits / (elapsedMs / 1000),
    meanActiveChunks: counters.activeChunks / parameters.ticks,
    meanSleepingChunks: counters.sleepingChunks / parameters.ticks,
    stageMeanMs: Object.fromEntries(Object.entries(stages).map(([key, value]) => [key, value / parameters.ticks])),
    counters, activeDelta, population: { constructed, before, after }, allocation: allocation(world),
    processMemory: { beforeConstruction: processBefore, beforeMeasurement: memoryBefore, afterMeasurement: memoryAfter },
  };
}

let commit = process.env.GITHUB_SHA ?? 'unavailable';
let dirty = null;
const repository = fileURLToPath(new URL('..', import.meta.url));
try {
  commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim();
  dirty = execFileSync('git', ['status', '--porcelain'], { cwd: repository, encoding: 'utf8' }).trim().length > 0;
} catch { /* Built archives do not require a .git directory. */ }

// Alternate workload order, then aggregate each workload's repeated samples.
const results = WORKLOADS.map((workload) => ({ id: workload.id, description: workload.description, samples: [] }));
for (let repetition = 0; repetition < parameters.samples; repetition++) {
  const indices = WORKLOADS.map((_, index) => index);
  if (repetition & 1) indices.reverse();
  for (const index of indices) results[index].samples.push(sample(WORKLOADS[index]));
}
for (const result of results) {
  assert.equal(new Set(result.samples.map((run) => run.initialCheckpoint)).size, 1, `${result.id}: initial state changed across samples`);
  assert.equal(new Set(result.samples.map((run) => run.finalCheckpoint)).size, 1, `${result.id}: final state changed across samples`);
  result.deterministicSamples = true;
  result.summary = {
    medianMeanTickMs: quantile(result.samples.map((run) => run.meanTickMs), 0.5),
    medianP95TickMs: quantile(result.samples.map((run) => run.p95TickMs), 0.5),
    medianNominalCellTicksPerSecond: quantile(result.samples.map((run) => run.nominalCellTicksPerSecond), 0.5),
    medianPhysicsWorksetVisitsPerSecond: quantile(result.samples.map((run) => run.physicsWorksetVisitsPerSecond), 0.5),
    medianStageMs: Object.fromEntries(Object.keys(result.samples[0].stageMeanMs).map((key) =>
      [key, quantile(result.samples.map((run) => run.stageMeanMs[key]), 0.5)])),
    physicsWorksetCellsPerTick: result.samples[0].counters.physicsWorksetCellVisits / parameters.ticks,
    computationRuleCellsPerTick: result.samples[0].counters.computationRuleCells / parameters.ticks,
    activeMatterRuleCellsPerTick: result.samples[0].counters.activeMatterRuleCells / parameters.ticks,
    finalCheckpoint: result.samples[0].finalCheckpoint,
    occupiedBefore: result.samples[0].population.before.occupied,
    occupiedAfter: result.samples[0].population.after.occupied,
  };
}
const report = {
  schema: 'material-machine/benchmark', version: 1, generatedAt: new Date().toISOString(),
  source: { commit, dirty, engineVersion: ENGINE_VERSION, semanticsVersion: SEMANTICS_VERSION },
  environment: { node: process.version, v8: process.versions.v8, platform: process.platform,
    architecture: process.arch, osRelease: os.release(), cpu: os.cpus()[0]?.model ?? 'unknown',
    logicalCpus: os.cpus().length, totalMemory: os.totalmem(), gcBeforeSample: Boolean(globalThis.gc) },
  parameters, results,
  methodology: [
    'Same createWorld assembly as browser and experiments; no renderer runs during these headless measurements.',
    'Each sample reconstructs the same seeded material layout; warmup and hash/audit/serialization are outside timing.',
    'Repeated samples alternate workload order. Full final hashes must agree; there is no timing-based correctness tolerance.',
    'Mean/p95 tick times time world.step; aggregate elapsed time also includes small counter-collection overhead.',
    'Nominal cell-ticks describe world capacity times ticks; they do not mean every cell executed every rule.',
    'Physics workset visits count one movement-stage visit per participating cell; computation/active counters count eligible rule cells.',
    'Full signal-array scans and other subsystem memory traffic are real cost but are not mislabeled as one aggregate visited-cell count.',
    'Core universal state and scratch are separated; optional subsystem scratch hooks report additional typed arrays.',
    'Process memory is whole-process context, includes previous samples until GC, and is not a per-world allocation estimate.',
    'Chemical/growth inventories are finite and change during the run; before/after populations and work counters expose that transient workload.',
    'Cloud CPU measurements do not establish owner-machine performance, renderer FPS, display quality or subjective interaction feel.',
  ],
};
const serialized = JSON.stringify(report, null, 2) + '\n';
if (flags.has('--output')) {
  const output = flags.get('--output');
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, serialized);
  for (const result of results) console.log(`PASS ${result.id.padEnd(16)} ${result.summary.medianMeanTickMs.toFixed(3)} ms/tick · ${result.summary.occupiedBefore}→${result.summary.occupiedAfter} occupied · ${result.summary.finalCheckpoint}`);
  console.log(`Saved ${output} · source ${commit} · dirty=${dirty}`);
} else process.stdout.write(serialized);
