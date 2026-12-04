import { createWorld } from '../engine.js';
import { FOUNDATION_EXPERIMENTS } from './foundations.js';
import { CIRCUIT_EXPERIMENTS } from './circuits.js';
import { organismExperiments } from './organisms.js';
import { MECHANICAL_EXPERIMENTS } from './mechanical.js';
import { RENAISSANCE_EXPERIMENTS } from './renaissance.js';

import { AUTONOMOUS_MACHINES } from './autonomous-machines.js';

export const EXPERIMENTS = Object.freeze([...AUTONOMOUS_MACHINES, ...RENAISSANCE_EXPERIMENTS, ...CIRCUIT_EXPERIMENTS, ...MECHANICAL_EXPERIMENTS, ...organismExperiments, ...FOUNDATION_EXPERIMENTS]);
export function getExperiment(id) {
  const experiment = EXPERIMENTS.find(e => e.id === id);
  if (!experiment) throw new Error(`Unknown experiment: ${id}`);
  return experiment;
}
export function instantiateExperiment(id, options = {}) {
  const experiment = typeof id === 'string' ? getExperiment(id) : id;
  const world = createWorld({ width: experiment.width, height: experiment.height, seed: experiment.seed,
    energyMode: experiment.energyMode ?? 'ideal', ...options, programs: options.programs ?? experiment.programs });
  experiment.setup(world);
  return { world, experiment };
}
export function runExperiment(id, { ticks, checkpointEvery = 32, ...options } = {}) {
  const { world, experiment } = instantiateExperiment(id, options);
  ticks ??= experiment.ticks;
  if (!Number.isInteger(ticks) || ticks < 0 || ticks > 100_000) throw new Error('Experiment tick budget must be in 0..100000');
  if (!Number.isInteger(checkpointEvery) || checkpointEvery < 1) throw new Error('Checkpoint interval must be positive');
  const initial = experiment.measure(world);
  const checkpoints = [{ tick: 0, hash: world.hash() }];
  const start = performance.now();
  for (let t = 0; t < ticks; t++) {
    world.step();
    if ((t + 1) % checkpointEvery === 0 || t + 1 === ticks) checkpoints.push({ tick: world.tickCount, hash: world.hash() });
  }
  const elapsedMs = performance.now() - start;
  const measurements = experiment.measure(world);
  const audit = world.audit();
  return { world, result: {
    id: experiment.id, seed: world.seed, width: world.width, height: world.height,
    ticks, initial, measurements, success: Boolean(experiment.success(measurements, initial, world)),
    hash: world.hash(), checkpoints, audit, elapsedMs, ledger: world.ledger,
  } };
}
