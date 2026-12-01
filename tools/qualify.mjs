import { spawnSync } from 'node:child_process';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import os from 'node:os';
import { captureSourceIdentity, assertSourceUnchanged, verifyPackageIdentity } from './browser-smoke.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
for (const arg of args) if (!['--allow-dirty', '--smoke', '--browser'].includes(arg)) throw new Error(`Unknown qualification option ${arg}`);
const source = await captureSourceIdentity(root);
if (source.dirty && !args.includes('--allow-dirty')) throw new Error('Exact-source qualification requires a clean checkout. Commit changes first; --allow-dirty is development evidence only.');
const out = resolve(root, '.qualification'); await mkdir(out, { recursive: true });
const stages = [
  ['source-checks', ['tools/check.mjs']],
  ['scientific-tests', ['--test']],
  ['experiments', ['tools/run.mjs', '--all', '--output', resolve(out, 'experiments.json')]],
  ['benchmarks', ['tools/bench.mjs', ...(args.includes('--smoke') ? ['--smoke'] : []), '--output', resolve(out, 'benchmarks.json')]],
  ['architecture-comparisons', ['tools/compare-kernel.mjs', ...(args.includes('--smoke') ? ['--smoke'] : []), '--out', resolve(out, 'comparisons.json')]],
  ['standalone-build', ['tools/build.mjs']],
  ...(args.includes('--browser') ? [['browser', ['tools/browser-smoke.mjs', ...(args.includes('--allow-dirty') ? ['--allow-dirty'] : [])]]] : []),
];
const report = { schema: 'material-machine/qualification', version: 1, source,
  started: new Date().toISOString(), environment: { node: process.version, v8: process.versions.v8,
    platform: process.platform, arch: process.arch, os: os.release(), cpu: os.cpus()[0]?.model,
    logicalCPUs: os.cpus().length }, mode: 'standard ECMAScript reference; no transpilation or debug/release semantic split',
  browserRequested: args.includes('--browser'), stages: [] };
for (const [name, command] of stages) {
  const start = performance.now();
  const result = spawnSync(process.execPath, command, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  await writeFile(resolve(out, `${name}.log`), (result.stdout ?? '') + (result.stderr ?? ''));
  const stage = { name, command: ['node', ...command], exitCode: result.status, elapsedMs: performance.now() - start, error: result.error?.message ?? null };
  report.stages.push(stage); console.log(`${result.status === 0 ? 'PASS' : 'FAIL'} ${name} (${stage.elapsedMs.toFixed(0)} ms)`);
  if (result.status !== 0) { console.error(result.stdout, result.stderr); process.exitCode = 1; break; }
}
report.sourceVerification = { unchanged: false, nested: [], error: null };
try {
  const completed = name => report.stages.some(stage => stage.name === name && stage.exitCode === 0);
  for (const [stage, filename] of [['experiments', 'experiments.json'], ['benchmarks', 'benchmarks.json'], ['architecture-comparisons', 'comparisons.json']]) {
    if (!completed(stage)) continue;
    const evidence = JSON.parse(await readFile(resolve(out, filename), 'utf8'));
    assert.equal(evidence.source.commit, source.commit, `${stage}: evidence belongs to another source commit`);
    assert.equal(evidence.source.dirty, source.dirty, `${stage}: clean/dirty source identity differs`);
    if (evidence.source.tree !== undefined) assert.equal(evidence.source.tree, source.tree, `${stage}: source tree differs`);
    report.sourceVerification.nested.push({ stage, commit: evidence.source.commit, dirty: evidence.source.dirty });
  }
  let packageIdentity;
  if (completed('standalone-build')) {
    packageIdentity = await verifyPackageIdentity({ root, allowDirty: args.includes('--allow-dirty') });
    assertSourceUnchanged(source, packageIdentity.source);
    report.sourceVerification.nested.push({ stage: 'standalone-build', commit: packageIdentity.source.commit,
      tree: packageIdentity.source.tree, dirty: packageIdentity.source.dirty, sha256: packageIdentity.manifest.sha256 });
  }
  if (completed('browser')) {
    const browserOut = resolve(root, process.env.MM_BROWSER_OUTPUT ?? '.browser-results');
    const evidence = JSON.parse(await readFile(resolve(browserOut, 'browser-report.json'), 'utf8'));
    assertSourceUnchanged(source, evidence.source);
    assert.equal(evidence.sourceUnchanged, true, 'Browser evidence did not verify unchanged source');
    assert.equal(evidence.packageSha256, packageIdentity.manifest.sha256, 'Browser qualified a different package');
    report.sourceVerification.nested.push({ stage: 'browser', commit: evidence.sourceCommit,
      tree: evidence.sourceTree, dirty: evidence.sourceDirty, sha256: evidence.packageSha256 });
  }
  report.sourceAtEnd = await captureSourceIdentity(root);
  assertSourceUnchanged(source, report.sourceAtEnd);
  report.sourceVerification.unchanged = true;
} catch (error) {
  report.sourceVerification.error = error.message;
  console.error(`FAIL source binding: ${error.message}`);
  process.exitCode = 1;
}
report.success = report.stages.length === stages.length && report.stages.every(s => s.exitCode === 0)
  && report.sourceVerification.unchanged;
report.finished = new Date().toISOString();
await writeFile(resolve(out, 'qualification.json'), JSON.stringify(report, null, 2) + '\n');
console.log(`Qualification record: ${resolve(out, 'qualification.json')}`);
