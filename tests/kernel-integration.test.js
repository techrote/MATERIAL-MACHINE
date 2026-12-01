import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPERIMENTS, instantiateExperiment } from '../src/experiments/index.js';
import { encodeWorld, decodeWorld } from '../src/io/world-format.js';
import { InputRecorder, runReplay } from '../src/io/replay.js';
import { MAT } from '../src/core/materials.js';

for (const experiment of EXPERIMENTS) {
  test(`${experiment.id}: sleep/reference, snapshot continuation and edited replay agree`, () => {
    const optimized = instantiateExperiment(experiment.id, { sleeping: true }).world;
    const reference = instantiateExperiment(experiment.id, { sleeping: false }).world;
    optimized.step(27);
    reference.step(27);
    assert.equal(optimized.hash(), reference.hash());

    // Resume from live runtime state, not merely an untouched initial blueprint.
    const resumed = decodeWorld(JSON.stringify(encodeWorld(optimized))).world;
    const recorder = new InputRecorder(optimized);
    const input = { op: 'paint', x: 1, y: 1, material: MAT.WATER,
      props: { resource: 13, temperature: 33 } };
    recorder.apply(optimized, input);
    reference.setCell(1, 1, input.material, input.props);
    resumed.setCell(1, 1, input.material, input.props);
    for (const world of [optimized, reference, resumed]) world.step(43);
    recorder.apply(optimized, { op: 'erase', x: 1, y: 1 });
    reference.clearCell(1, 1);
    resumed.clearCell(1, 1);
    for (const world of [optimized, reference, resumed]) world.step(90);

    assert.equal(optimized.hash(), reference.hash(), 'sleeping must not change the integrated engine');
    assert.equal(optimized.hash(), resumed.hash(), 'resumed runtime state must continue identically');
    const replayed = runReplay(JSON.stringify(recorder.document(optimized)));
    assert.equal(replayed.hash, optimized.hash(), 'recorded edits must reproduce the final checkpoint');
    for (const world of [optimized, reference, resumed, replayed.world]) assert.ok(world.audit().ok);
  });
}
