import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDiscovery, discoveryElites, candidateBlueprint } from '../src/discovery/index.js';

const usage = `MATERIAL-MACHINE bounded functional discovery
  node tools/discover.mjs CONFIG.json OUTPUT.json [--max-evaluations N] [--stop-file PATH]
  node tools/discover.mjs --resume CHECKPOINT.json [OUTPUT.json]
  node tools/discover.mjs --export CHECKPOINT.json DIRECTORY

SIGINT/SIGTERM save exact search RNG and all in-progress control worlds.
Creating the optional stop file requests the same bounded stop on any platform.
Durable archive checkpoints are published every sixteen completed candidates.
Mutation preserves finite energy/resource budgets and bounded local programs.
`;
async function atomicJSON(destination, value) {
  await fs.mkdir(path.dirname(path.resolve(destination)), { recursive: true });
  const temporary = `${destination}.pending-${process.pid}`;
  await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`); await fs.rename(temporary, destination);
}

export async function main(args = process.argv.slice(2)) {
  if (!args.length || args.includes('--help')) { process.stdout.write(usage); return; }
  if (args[0] === '--export') {
    if (args.length !== 3) throw new Error('Export needs a checkpoint and directory');
    const state = JSON.parse(await fs.readFile(args[1], 'utf8'));
    for (const result of discoveryElites(state)) await atomicJSON(path.join(args[2], `${result.id}.json`),
      candidateBlueprint(result.genome, { energyMode: state.config.energyMode }));
    return;
  }
  const resume = args[0] === '--resume'; if (resume) args = args.slice(1);
  const source = args[0], destination = args[1] && !args[1].startsWith('--') ? args[1] : resume ? source : null;
  if (!source || !destination) throw new Error('A config and output path are required');
  const at = args.indexOf('--max-evaluations'), maxEvaluations = at < 0 ? undefined : Number(args[at + 1]);
  const stopAt = args.indexOf('--stop-file'), stopFile = stopAt < 0 ? null : args[stopAt + 1];
  if (stopAt >= 0 && (!stopFile || stopFile.startsWith('--'))) throw new Error('--stop-file requires a path');
  const input = JSON.parse(await fs.readFile(source, 'utf8'));
  if (resume && input.schema !== 'material-machine/quality-diversity') throw new Error('Resume needs a discovery checkpoint');
  let stop = false;
  const requestStop = () => { stop = true; process.stderr.write('Saving after the current bounded batch…\n'); };
  process.on('SIGINT', requestStop); process.on('SIGTERM', requestStop);
  try {
    const result = await runDiscovery(input, { maxEvaluations, checkpointEvery: 16, shouldStop: () => stop || Boolean(stopFile && existsSync(stopFile)), onCheckpoint: state => atomicJSON(destination, state),
      onProgress: progress => { if (progress.candidate) process.stderr.write(`${progress.completed}/${progress.total} ${progress.candidate.genome.domain} ${progress.candidate.status} ${progress.candidate.functional ? 'functional' : 'partial'} ${progress.archiveCells} cells\n`); } });
    await atomicJSON(destination, result);
    process.stdout.write(`${JSON.stringify({ status: result.status, output: destination, ...result.summary }, null, 2)}\n`);
  } finally { process.off('SIGINT', requestStop); process.off('SIGTERM', requestStop); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
