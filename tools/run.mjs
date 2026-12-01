import { writeFile, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { EXPERIMENTS, runExperiment } from '../src/experiments/index.js';
import { stringifyWorld } from '../src/io/world-format.js';
import { runReplay } from '../src/io/replay.js';
import { ENGINE_VERSION, SEMANTICS_VERSION } from '../src/version.js';

function sourceIdentity() {
  const cwd = fileURLToPath(new URL('../', import.meta.url));
  try {
    const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
    return { commit: git('rev-parse', 'HEAD'), tree: git('rev-parse', 'HEAD^{tree}'), dirty: Boolean(git('status', '--porcelain')) };
  } catch { return { commit: null, tree: null, dirty: null }; }
}

const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
try {
  if (args.includes('--list')) {
    for (const e of EXPERIMENTS) console.log(`${e.id.padEnd(28)} ${e.width}×${e.height} · ${e.ticks} ticks · ${e.name}`);
  } else if (option('--replay')) {
    const { world, hash, verified } = runReplay(await readFile(option('--replay'), 'utf8'));
    console.log(JSON.stringify({ replay: option('--replay'), tick: world.tickCount, hash, verified, audit: world.audit() }, null, 2));
  } else {
    const ids = args.includes('--all') ? EXPERIMENTS.map(e => e.id) : [option('--experiment') ?? EXPERIMENTS[0].id];
    const results = [];
    let last;
    for (const id of ids) {
      const { result, world } = runExperiment(id, {
        ...(option('--ticks') === undefined ? {} : { ticks: Number(option('--ticks')) }),
        ...(option('--seed') === undefined ? {} : { seed: Number(option('--seed')) }),
        sleeping: !args.includes('--no-sleep'),
      });
      last = world;
      results.push(result);
      console.log(`${result.success && result.audit.ok ? 'PASS' : 'FAIL'} ${id} · ${result.ticks} ticks · ${result.hash} · ${result.elapsedMs.toFixed(1)} ms`);
      console.log(`     ${JSON.stringify(result.measurements)}`);
    }
    if (option('--output')) await writeFile(option('--output'), JSON.stringify({
      schema: 'material-machine/experiments', version: 1, engine: ENGINE_VERSION, semantics: SEMANTICS_VERSION,
      source: sourceIdentity(), environment: { node: process.version, platform: process.platform,
        arch: process.arch, os: os.release() }, results,
    }, null, 2) + '\n');
    if (option('--save') && last) await writeFile(option('--save'), stringifyWorld(last) + '\n');
    if (results.some(r => !r.success || !r.audit.ok)) process.exitCode = 1;
  }
} catch (error) {
  console.error(`Material experiment failed: ${error.message}`);
  process.exitCode = 1;
}
