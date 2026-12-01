import assert from 'node:assert/strict';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { World } from '../src/core/world.js';
import { MAT } from '../src/core/materials.js';
import { cellRandom } from '../src/core/random.js';

// A bounded, focused kernel comparison, not a renderer or full-engine benchmark.
const args = process.argv.slice(2);
const smoke = args.includes('--smoke');
const outAt = args.indexOf('--out');
const output = outAt >= 0 ? args[outAt + 1] : null;
if (outAt >= 0 && (!output || output.startsWith('--'))) throw new Error('--out requires a file path');
if (args.some((arg, i) => !['--smoke', '--out'].includes(arg) && !(outAt >= 0 && i === outAt + 1))) {
  throw new Error('Usage: node tools/compare-kernel.mjs [--smoke] [--out FILE]');
}
const parameters = Object.freeze({
  width: smoke ? 64 : 128, height: smoke ? 64 : 128, seed: 119822,
  warmupTicks: smoke ? 4 : 12, measuredTicks: smoke ? 12 : 60,
  trials: smoke ? 2 : 4, chunkSize: 16,
  layoutCells: smoke ? 16384 : 262144, layoutPasses: smoke ? 20 : 80,
});
const median = (values) => {
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length & 1 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
};

function createWorkload(kind, sleeping) {
  const { width, height, seed, chunkSize } = parameters;
  const world = new World({ width, height, seed, chunkSize, sleeping });
  if (kind !== 'empty') {
    for (let x = 0; x < width; x++) world.setCell(x, height - 1, MAT.WALL);
  }
  if (kind === 'settled') {
    for (let y = height >> 1; y < height - 1; y++) {
      for (let x = 0; x < width; x++) world.setCell(x, y, MAT.SAND);
    }
  } else if (kind === 'sparse-fall') {
    for (let y = 2; y < 10; y++) for (let x = 2; x < 10; x++) world.setCell(x, y, MAT.SAND);
  } else if (kind === 'dense-mixed') {
    for (let y = 1; y < Math.floor(height * 0.7); y++) for (let x = 1; x < width - 1; x++) {
      const random = cellRandom(seed, 0, world.index(x, y));
      if ((random & 3) !== 0) world.setCell(x, y, random & 4 ? MAT.SAND : MAT.WATER);
    }
  } else if (kind === 'thermal-front') {
    for (let x = 1; x < width - 1; x++) world.setCell(x, height >> 1, MAT.METAL);
    world.setCell(2, height >> 1, MAT.HEATER, { state: 32 });
  }
  return world;
}

function runKernel(kind, sleeping) {
  const world = createWorkload(kind, sleeping);
  world.step(parameters.warmupTicks);
  let visits = 0;
  let moves = 0;
  let activeChunks = 0;
  const phases = { movementMs: 0, thermalMs: 0, reactionMs: 0 };
  const start = performance.now();
  for (let tick = 0; tick < parameters.measuredTicks; tick++) {
    world.step();
    visits += world.metrics.cellsProcessed;
    moves += world.metrics.moves;
    activeChunks += world.metrics.activeChunks;
    for (const key of Object.keys(phases)) phases[key] += world.metrics[key];
  }
  const elapsedMs = performance.now() - start;
  assert.ok(world.audit().ok, `${kind}/${sleeping}: balance failed`);
  return {
    sleeping, elapsedMs, msPerTick: elapsedMs / parameters.measuredTicks,
    physicsWorksetVisits: visits, visitsPerSecond: visits / (elapsedMs / 1000), moves,
    meanActiveChunks: activeChunks / parameters.measuredTicks,
    occupied: world.measure().occupied, checkpoint: world.hash(), phases,
    memory: world.memoryUsage(),
  };
}

function compareKernel(kind) {
  const trials = { sleeping: [], reference: [] };
  for (let trial = 0; trial < parameters.trials; trial++) {
    // AB/BA pairs reduce systematic warmup/order advantage.
    for (const sleeping of trial & 1 ? [false, true] : [true, false]) {
      trials[sleeping ? 'sleeping' : 'reference'].push(runKernel(kind, sleeping));
    }
  }
  const hashes = new Set([...trials.sleeping, ...trials.reference].map((run) => run.checkpoint));
  assert.equal(hashes.size, 1, `${kind}: sleep/reference semantics diverged`);
  const sleepingMs = median(trials.sleeping.map((run) => run.msPerTick));
  const referenceMs = median(trials.reference.map((run) => run.msPerTick));
  return { workload: kind, equivalent: true, checkpoint: [...hashes][0],
    sleepingMedianMsPerTick: sleepingMs, referenceMedianMsPerTick: referenceMs,
    referenceOverSleepingRatio: referenceMs / sleepingMs, trials };
}

function layoutData() {
  const size = parameters.layoutCells;
  const material = new Uint8Array(size);
  const temperature = new Int16Array(size);
  const objects = new Array(size);
  const stride = new Int32Array(size * 7);
  for (let i = 0; i < size; i++) {
    const id = i % 6;
    const temp = i % 200;
    material[i] = id;
    temperature[i] = temp;
    // Extra state mirrors an object-per-cell design, not just a two-field toy.
    objects[i] = { material: id, temperature: temp, signal: 0, state: 0, resource: 0, orientation: 0, program: 0 };
    stride[i * 7] = id;
    stride[i * 7 + 1] = temp;
  }
  return { material, temperature, objects, stride };
}

function compareLayouts() {
  const data = layoutData();
  const size = parameters.layoutCells;
  const kernels = {
    'typed-soa-two-field-pass': () => {
      let sum = 0;
      for (let i = 0; i < size; i++) if (data.material[i] === 3) sum += data.temperature[i];
      return sum;
    },
    'typed-aos-seven-int32-stride': () => {
      let sum = 0;
      for (let i = 0; i < size * 7; i += 7) if (data.stride[i] === 3) sum += data.stride[i + 1];
      return sum;
    },
    'object-aos-seven-fields': () => {
      let sum = 0;
      for (let i = 0; i < size; i++) if (data.objects[i].material === 3) sum += data.objects[i].temperature;
      return sum;
    },
  };
  for (const kernel of Object.values(kernels)) for (let warmup = 0; warmup < 20; warmup++) kernel();
  const trials = Object.fromEntries(Object.keys(kernels).map((name) => [name, []]));
  let expected = null;
  for (let trial = 0; trial < parameters.trials; trial++) {
    const names = Object.keys(kernels);
    if (trial & 1) names.reverse();
    for (const name of names) {
      let checksum = 0;
      const started = performance.now();
      for (let pass = 0; pass < parameters.layoutPasses; pass++) checksum += kernels[name]();
      const elapsedMs = performance.now() - started;
      expected ??= checksum;
      assert.equal(checksum, expected, 'Layout kernels must do equivalent work');
      trials[name].push({ elapsedMs, checksum });
    }
  }
  return {
    scope: 'Read-only two-field scan; not a complete alternative simulator or process-memory measurement',
    checksum: expected,
    knownStorage: { soaUniversalBytesPerCell: 10, typedAoSInt32BytesPerCell: 28,
      objectAoSBytesPerCell: null, objectMemoryNote: 'Engine-managed object overhead not measured here' },
    results: Object.entries(trials).map(([name, runs]) => ({ name,
      medianMs: median(runs.map((run) => run.elapsedMs)), trials: runs })),
  };
}

let commit = 'unavailable';
let dirty = null;
try {
  commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  dirty = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim().length > 0;
} catch { /* Source archives need not contain Git metadata. */ }
const report = {
  schema: 'material-machine/kernel-comparison', version: 1,
  source: { commit, dirty }, generatedAt: new Date().toISOString(), parameters,
  environment: { node: process.version, platform: process.platform, arch: process.arch,
    osRelease: os.release(), cpu: os.cpus()[0]?.model ?? 'unknown', logicalCpus: os.cpus().length },
  kernel: ['empty', 'settled', 'sparse-fall', 'dense-mixed', 'thermal-front'].map(compareKernel),
  layout: compareLayouts(),
  interpretation: [
    'Physics workset visits count one movement-phase visit per participating cell, not every solver operation.',
    'All timed kernel variants must match complete final state hashes; timings are not correctness tolerances.',
    'Sleeping can cost overhead when nearly every chunk is active; dense workload results remain visible.',
    'The layout comparison supports a field-access choice only; it does not prove whole-engine throughput.',
    'State byte count excludes scratch; typed-array memory excludes JavaScript object and runtime overhead.',
    'These are cloud CPU measurements; owner-machine or browser responsiveness is not inferred.',
  ],
};
const serialized = JSON.stringify(report, null, 2) + '\n';
if (output) writeFileSync(output, serialized);
process.stdout.write(serialized);
