import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { EXPERIMENTS } from '../src/experiments/index.js';
import { ENGINE_VERSION, SEMANTICS_VERSION } from '../src/version.js';

const [directory, output, ...extra] = process.argv.slice(2);
if (!directory || !output || extra.length) throw new Error('Usage: node tools/compare-runtimes.mjs REPORT_DIRECTORY OUTPUT.json');
const root = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const source = { commit: git('rev-parse', 'HEAD'), tree: git('rev-parse', 'HEAD^{tree}'), dirty: Boolean(git('status', '--porcelain')) };
assert.equal(source.dirty, false, 'Cross-runtime qualification requires clean source');

async function findReports(path) {
  const entries = await readdir(path, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => entry.isDirectory()
    ? findReports(join(path, entry.name))
    : entry.name === 'experiment-results.json' ? [join(path, entry.name)] : []))).flat();
}
const paths = (await findReports(resolve(directory))).sort();
assert.equal(paths.length, 4, 'Expected all four Linux/Windows × Node 22/24 reports');
const expectedEnvironments = new Set(['linux:22', 'linux:24', 'win32:22', 'win32:24']);
const expectedIds = EXPERIMENTS.map(experiment => experiment.id).sort();
const inputs = [];
let reference;
for (const path of paths) {
  const report = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(report.schema, 'material-machine/experiments', `${path}: report schema`);
  assert.equal(report.version, 1, `${path}: report version`);
  assert.equal(report.engine, ENGINE_VERSION, `${path}: engine version`);
  assert.equal(report.semantics, SEMANTICS_VERSION, `${path}: semantics version`);
  assert.deepEqual(report.source, source, `${path}: evidence belongs to another or dirty source`);
  const major = /^v(\d+)\./.exec(report.environment?.node)?.[1];
  const runtime = `${report.environment?.platform}:${major}`;
  assert.ok(expectedEnvironments.delete(runtime), `${path}: duplicate or unexpected runtime ${runtime}`);
  assert.deepEqual(report.results.map(result => result.id).sort(), expectedIds, `${path}: experiment inventory`);
  const observations = report.results.map(result => {
    assert.equal(result.success, true, `${runtime}/${result.id}: phenotype failed`);
    assert.equal(result.audit.ok, true, `${runtime}/${result.id}: accounting failed`);
    return { id: result.id, seed: result.seed, width: result.width, height: result.height,
      ticks: result.ticks, hash: result.hash, checkpoints: result.checkpoints,
      initial: result.initial, measurements: result.measurements, audit: result.audit, ledger: result.ledger };
  }).sort((a, b) => a.id.localeCompare(b.id));
  if (reference) assert.deepEqual(observations, reference, `${runtime}: deterministic checkpoint, measurement or accounting divergence`);
  else reference = observations;
  inputs.push({ runtime, environment: report.environment, source: report.source });
}
assert.equal(expectedEnvironments.size, 0, 'Missing reference runtime');
const result = { schema: 'material-machine/cross-runtime', version: 1, success: true, source,
  engine: ENGINE_VERSION, semantics: SEMANTICS_VERSION, inputs,
  compared: ['initial measurements', 'all checkpoint hashes', 'final hashes', 'final measurements', 'audit', 'ledger'],
  experiments: reference.map(({ id, seed, ticks, hash, checkpoints }) => ({ id, seed, ticks, hash, checkpoints: checkpoints.length })) };
await writeFile(resolve(output), JSON.stringify(result, null, 2) + '\n');
console.log(`PASS ${reference.length} experiments: complete checkpoint sequences and measurements agree across all four runtimes`);
