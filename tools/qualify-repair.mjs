import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRepairLab, runRepairTrial, REPAIR_LAB_SHAPES, REPAIR_LAB_CONDITIONS } from '../src/experiments/repair-lab.js';
import { encodeWorld } from '../src/io/world-format.js';

const args = process.argv.slice(2);
const allowed = new Set(['--out', '--seeds', '--limit', '--resume']);
for (let i = 0; i < args.length; i += 2) {
  if (!allowed.has(args[i]) || args[i + 1] === undefined) throw new Error('Use --out PATH --seeds 1,17,99,607 --limit N --resume PATH');
}
const value = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const seeds = value('--seeds', '1,17,99,607').split(',').map(Number);
const limit = Number(value('--limit', '4096'));
if (seeds.length < 1 || seeds.length > 32 || new Set(seeds).size !== seeds.length
  || seeds.some(seed => !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
  || !Number.isInteger(limit) || limit < 1 || limit > 4096) throw new Error('Invalid bounded campaign seeds or work limit');
const resume = value('--resume', null);
const out = resolve(value('--out', resume ?? 'evidence/renaissance/repair-campaign/campaign.json'));
const sourcePaths = ['src/engine.js', 'src/version.js', 'src/core/world.js', 'src/core/physics.js',
  'src/core/materials.js', 'src/core/random.js', 'src/materials/computation.js', 'src/materials/active.js',
  'src/materials/energy.js', 'src/materials/morphogenesis.js', 'src/io/world-format.js',
  'src/experiments/repair-lab.js', 'tools/qualify-repair.mjs'];
async function sourceIdentity() {
  const digest = createHash('sha256');
  const files = {};
  for (const path of sourcePaths) {
    const bytes = await readFile(path);
    files[path] = createHash('sha256').update(bytes).digest('hex');
    digest.update(path).update('\0').update(bytes).update('\0');
  }
  let head = null;
  try { head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch {}
  return { head, sha256: digest.digest('hex'), files };
}
const source = await sourceIdentity();
const config = { seeds, shapes: Object.keys(REPAIR_LAB_SHAPES), geometries: ['scattered', 'contiguous', 'corners'],
  lesionCounts: [1, 4, 8], conditions: [...REPAIR_LAB_CONDITIONS] };
const matrix = [];
for (const shape of config.shapes) for (const geometry of config.geometries)
  for (const count of config.lesionCounts) for (const seed of seeds) for (const condition of config.conditions) {
    matrix.push({ shape, geometry, count, seed, condition });
  }
let report = { schema: 'material-machine/repair-campaign', version: 1,
  startedAt: new Date().toISOString(), source, config, plannedTrials: matrix.length, status: 'running', rows: [] };
if (resume) {
  report = JSON.parse(await readFile(resolve(resume), 'utf8'));
  if (report.schema !== 'material-machine/repair-campaign' || report.version !== 1
    || JSON.stringify(report.config) !== JSON.stringify(config) || report.source.sha256 !== source.sha256
    || !Array.isArray(report.rows) || report.rows.length > matrix.length) throw new Error('Resume source or campaign identity does not match');
  for (let i = 0; i < report.rows.length; i++) {
    if (report.rows[i].trial !== i || JSON.stringify(report.rows[i].options) !== JSON.stringify(matrix[i])) {
      throw new Error('Resume trial ordering does not match the deterministic matrix');
    }
  }
}
let interrupted = false;
process.on('SIGINT', () => { interrupted = true; });
const baselines = new Map();
async function atomicJSON(path, document) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  await writeFile(temporary, `${JSON.stringify(document, null, 2)}\n`);
  await rename(temporary, path);
}
function summarize() {
  return Object.fromEntries(config.conditions.map(condition => {
    const rows = report.rows.filter(row => row.condition === condition);
    const latencies = rows.map(row => row.physicalRecoveryTicks).filter(value => value !== null);
    return [condition, { trials: rows.length, expectedOutcomesMatched: rows.filter(row => row.pass).length,
      structurallyRebuilt: rows.filter(row => row.repairedCells === row.lesionIndices.length).length,
      signalRecovered: rows.filter(row => row.signalRecoveryTicks !== null).length,
      physicalWorkRecovered: latencies.length,
      recoveryTicks: latencies.length ? { min: Math.min(...latencies), max: Math.max(...latencies),
        mean: latencies.reduce((a, b) => a + b, 0) / latencies.length } : null }];
  }));
}

let evaluated = 0;
const initialRows = report.rows.length;
for (let trial = initialRows; trial < matrix.length && evaluated < limit && !interrupted; trial++) {
  const options = matrix[trial];
  const key = `${options.shape}:${options.seed}`;
  if (!baselines.has(key)) {
    const baseline = createRepairLab(options);
    baseline.world.step(baseline.layout.path.length + 4);
    baselines.set(key, encodeWorld(baseline.world));
  }
  const { world, recoveryCheckpoint, result } = runRepairTrial({ ...options, checkpoint: baselines.get(key) });
  report.rows.push({ trial, options, ...result });
  evaluated++;
  if (options.seed === seeds[0] && options.geometry === 'corners' && options.count === 8) {
    const stem = `${options.shape}-${options.condition}`;
    await atomicJSON(join(dirname(out), 'specimens', `${stem}-recovery-start.json`), recoveryCheckpoint);
    await atomicJSON(join(dirname(out), 'specimens', `${stem}-final.json`), encodeWorld(world, { name: `${stem}: final observation` }));
  }
  if (report.rows.length % 24 === 0 || !result.pass) {
    report.updatedAt = new Date().toISOString();
    report.summary = summarize();
    await atomicJSON(out, report);
    console.log(`${report.rows.length}/${matrix.length} trials; ${report.rows.filter(row => !row.pass).length} unexpected outcomes`);
  }
  // Yield so a Ctrl-C can request a bounded, resumable stop between trials.
  await new Promise(resolve => setImmediate(resolve));
}
report.sourceAfter = await sourceIdentity();
report.sourceStable = report.source.sha256 === report.sourceAfter.sha256;
report.updatedAt = new Date().toISOString();
report.summary = summarize();
report.status = !report.sourceStable ? 'source-changed' : interrupted ? 'interrupted'
  : report.rows.length === matrix.length ? 'complete' : 'partial';
report.expectedOutcomesMatched = report.rows.every(row => row.pass);
await atomicJSON(out, report);
console.log(`${report.status}: ${report.rows.length}/${matrix.length} trials, expected outcomes ${report.expectedOutcomesMatched ? 'matched' : 'FAILED'}; ${out}`);
if (!report.sourceStable || !report.expectedOutcomesMatched) process.exitCode = 1;
