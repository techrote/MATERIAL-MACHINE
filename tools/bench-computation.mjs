import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { resolve, dirname, relative, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import os from 'node:os';
import assert from 'node:assert/strict';
import { createWorld, MAT } from '../src/engine.js';

const args = process.argv.slice(2);
const value = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1];
};
const allowed = new Set(['--out', '--sizes', '--ticks', '--warmup', '--rounds']);
for (let i = 0; i < args.length; i += 2) {
  if (!allowed.has(args[i]) || args[i + 1] === undefined) throw new Error('Use --out PATH --sizes 128,256,512 --ticks 128 --warmup 32 --rounds 2');
}
const sizes = value('--sizes', '128,256,512').split(',').map(Number);
const ticks = Number(value('--ticks', '128'));
const warmup = Number(value('--warmup', '32'));
const rounds = Number(value('--rounds', '2'));
if (sizes.some(n => !Number.isInteger(n) || n < 96 || n > 512)
  || !Number.isInteger(ticks) || ticks < 16 || ticks > 2000
  || !Number.isInteger(warmup) || warmup < 1 || warmup > 2000
  || !Number.isInteger(rounds) || rounds < 1 || rounds > 8) throw new Error('Benchmark dimensions or work budget out of range');
const out = resolve(value('--out', 'evidence/renaissance/computation-benchmark.json'));

function git(...parameters) {
  try { return execFileSync('git', parameters, { encoding: 'utf8' }).trim(); } catch { return null; }
}
async function sourceIdentity() {
  const root = resolve('src');
  const paths = [];
  async function walk(path) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const full = join(path, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.name.endsWith('.js')) paths.push(full);
    }
  }
  await walk(root);
  const digest = createHash('sha256');
  for (const path of paths.sort()) digest.update(relative(root, path).replaceAll('\\', '/')).update('\0').update(await readFile(path)).update('\0');
  return { head: git('rev-parse', 'HEAD'), dirty: Boolean(git('status', '--porcelain')), sourceSha256: digest.digest('hex'), sourceFiles: paths.length };
}

const workloads = {
  empty: () => {},
  settled_masonry(w) {
    for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++) {
      if (x % 16 === 0 || y % 16 === 0) w.setCell(x, y, MAT.WALL);
    }
  },
  sparse_pulse(w) {
    const y = Math.floor(w.height / 2);
    w.setCell(24, y, MAT.CLOCK, { orientation: 1, state: 4 });
    for (let x = 25; x < 72; x++) w.setCell(x, y, MAT.WIRE, { orientation: 1 });
  },
  dense_logic(w) {
    for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++) {
      w.setCell(x, y, x % 16 ? MAT.WIRE : MAT.CLOCK, { orientation: 1, state: 4 });
    }
  },
  vascular_growth(w) {
    const x = Math.floor(w.width / 2), y = Math.floor(w.height * 3 / 4);
    w.setCell(x, y, MAT.GROWTH_APEX, { orientation: 0, program: 1, resource: 4096 });
    w.setCell(x - 1, y, MAT.NUTRIENT, { resource: 256 });
  },
};
const percentile = (values, fraction) => {
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position), upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
};
const mean = values => values.reduce((sum, x) => sum + x, 0) / values.length;

function run(size, workload, mode) {
  const world = createWorld({ width: size, height: size, seed: 65021, computationMode: mode });
  workloads[workload](world);
  world.step();
  const firstTickMs = world.metrics.tickMs;
  world.step(warmup - 1);
  const elapsed = [], computation = [], physics = [], visits = [], active = [];
  const started = performance.now();
  for (let tick = 0; tick < ticks; tick++) {
    world.step();
    elapsed.push(world.metrics.tickMs);
    computation.push(world.metrics.systemsMs.computation);
    physics.push(world.metrics.physicsMs);
    visits.push(world.metrics.computationVisited);
    active.push(world.metrics.activeChunks);
  }
  const totalMs = performance.now() - started;
  const memory = world.memoryUsage();
  const systemScratchBytes = world.systems.reduce((sum, system) => sum + (system.scratchBytes?.() ?? 0), 0);
  assert.ok(world.audit().ok, `${workload}/${size}/${mode} accounting`);
  return { mode, firstTickMs, medianTickMs: percentile(elapsed, 0.5), p90TickMs: percentile(elapsed, 0.9),
    meanTickMs: totalMs / ticks, medianComputationMs: percentile(computation, 0.5),
    medianPhysicsMs: percentile(physics, 0.5), meanComputationVisits: mean(visits), meanActiveChunks: mean(active),
    stateBytes: memory.stateBytes, scratchBytes: memory.scratchBytes + systemScratchBytes,
    totalOwnedTypedArrayBytes: memory.typedArrayBytes + systemScratchBytes,
    hash: world.hash(), audit: true };
}

const before = await sourceIdentity();
const results = [];
for (const size of sizes) for (const workload of Object.keys(workloads)) {
  const samples = [];
  for (let round = 0; round < rounds; round++) {
    const order = round % 2 ? ['adaptive', 'dense'] : ['dense', 'adaptive'];
    for (const mode of order) samples.push({ round, ...run(size, workload, mode) });
  }
  assert.equal(new Set(samples.map(sample => sample.hash)).size, 1, `${workload}/${size}: exact trajectory mismatch`);
  const summarize = mode => {
    const subset = samples.filter(sample => sample.mode === mode);
    return { medianTickMs: percentile(subset.map(s => s.medianTickMs), 0.5),
      medianComputationMs: percentile(subset.map(s => s.medianComputationMs), 0.5),
      meanComputationVisits: mean(subset.map(s => s.meanComputationVisits)),
      stateBytes: subset[0].stateBytes, scratchBytes: subset[0].scratchBytes };
  };
  const dense = summarize('dense'), adaptive = summarize('adaptive');
  const row = { size, workload, ticks, warmup, rounds, exactMatch: true, hash: samples[0].hash,
    dense, adaptive, tickSpeedup: dense.medianTickMs / Math.max(Number.EPSILON, adaptive.medianTickMs), samples };
  results.push(row);
  console.log(`${workload} ${size}²: ${row.tickSpeedup.toFixed(2)}× tick speedup; exact trajectories agree`);
}
const after = await sourceIdentity();
assert.equal(before.sourceSha256, after.sourceSha256, 'Engine source changed during the campaign; discard these timings');
const report = {
  schema: 'material-machine/computation-benchmark', version: 1, generatedAt: new Date().toISOString(),
  environment: { platform: process.platform, architecture: process.arch, node: process.version, v8: process.versions.v8,
    cpu: os.cpus()[0]?.model, logicalCpus: os.cpus().length, operatingSystem: os.release() },
  sourceBefore: before, sourceAfter: after,
  method: 'Alternate-order dense/adaptive rounds; identical authored state, warmup and tick budgets. Warm CPU medians; hash and audit outside timed loop. Dense is the retained historical computation algorithm. Renderer and checkpoint cost excluded. Cloud CPU evidence is not an owner-machine prediction.',
  results,
};
await mkdir(dirname(out), { recursive: true });
await writeFile(out, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Wrote ${out}`);
