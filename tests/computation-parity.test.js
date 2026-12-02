import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, MAT } from '../src/engine.js';
import { EXPERIMENTS, instantiateExperiment } from '../src/experiments/index.js';

test('dense, active and adaptive computation agree for every complete experiment trajectory', () => {
  for (const experiment of EXPERIMENTS) {
    const worlds = ['dense', 'active', 'adaptive'].map(computationMode =>
      instantiateExperiment(experiment, { computationMode }).world);
    for (let t = 0; t < experiment.ticks; t++) {
      for (const w of worlds) w.step();
      if (t % 64 === 0 || t + 1 === experiment.ticks) {
        assert.equal(worlds[1].hash(), worlds[0].hash(), `${experiment.id} active at ${t + 1}`);
        assert.equal(worlds[2].hash(), worlds[0].hash(), `${experiment.id} adaptive at ${t + 1}`);
      }
    }
    for (const w of worlds) assert.ok(w.audit().ok, experiment.id);
  }
});

test('distant edits, scalar state, moving matter and changing signal materials wake exact dependency halos', () => {
  const worlds = ['dense', 'active', 'adaptive'].map(computationMode =>
    createWorld({ width: 128, height: 96, seed: 607, chunkSize: 8, energyMode: 'finite', computationMode }));
  for (const w of worlds) {
    w.setCell(4, 40, MAT.CLOCK, { orientation: 1, state: 5 });
    for (let x = 5; x < 120; x++) w.setCell(x, 40, MAT.WIRE, { orientation: 1 });
    w.setCell(30, 16, MAT.GROWTH_APEX, { orientation: 1, program: 1, resource: 512 });
    w.setCell(90, 60, MAT.GENERATOR, { resource: 64 });
    w.setCell(91, 60, MAT.POWER_BUS);
    w.setCell(92, 60, MAT.HEATER, { energy: 16, state: 2 });
  }
  for (let t = 0; t < 480; t++) {
    for (const w of worlds) {
      if (t === 80) w.clearCell(63, 40);
      if (t === 180) w.setCell(63, 40, MAT.WIRE, { orientation: 1 });
      if (t === 240) w.setCell(4, 40, MAT.SOURCE, { orientation: 1, state: 1 });
      if (t === 300) w.setCell(70, 40, MAT.WALL, { signal: 255 });
      if (t === 320) w.setCell(70, 40, MAT.WIRE, { orientation: 1, signal: 239 });
      if (t === 360) w.setCell(112, 16, MAT.SAND, { signal: 255, energy: 17, resource: 9 });
      w.step();
    }
    if (t % 32 === 0 || t === 479) {
      assert.equal(worlds[1].hash(), worlds[0].hash(), `active at ${t + 1}`);
      assert.equal(worlds[2].hash(), worlds[0].hash(), `adaptive at ${t + 1}`);
    }
  }
  for (const w of worlds) assert.ok(w.audit().ok);
});

test('settled 512-square worlds avoid unconditional computation scans and still clear a remote invalid signal', () => {
  const dense = createWorld({ width: 512, height: 512, computationMode: 'dense' });
  const adaptive = createWorld({ width: 512, height: 512, computationMode: 'adaptive' });
  for (const w of [dense, adaptive]) w.step(4);
  assert.equal(dense.hash(), adaptive.hash());
  assert.equal(adaptive.metrics.computationVisited, 0);
  assert.equal(dense.metrics.computationVisited, dense.size);
  for (const w of [dense, adaptive]) w.setCell(477, 499, MAT.WALL, { signal: 231 });
  for (let t = 0; t < 5; t++) {
    dense.step(); adaptive.step();
    assert.equal(dense.hash(), adaptive.hash());
  }
  assert.equal(adaptive.signal[adaptive.index(477, 499)], 0);
  assert.equal(adaptive.metrics.computationVisited, 0);
});

test('adaptive dense-to-active-to-dense transitions do not retain stale signal snapshots', () => {
  const worlds = ['dense', 'adaptive'].map(computationMode => createWorld({ width: 64, height: 64, computationMode }));
  const edit = (w, material) => {
    for (let y = 8; y < 64; y += 16) for (let x = 8; x < 64; x += 16) {
      w.setCell(x, y, material, { orientation: 1, state: 2 });
      for (let dx = 1; dx < 8; dx++) w.setCell(x + dx, y, MAT.WIRE, { orientation: 1 });
    }
  };
  for (const w of worlds) edit(w, MAT.CLOCK);
  for (let t = 0; t < 100; t++) {
    if (t === 24) for (const w of worlds) edit(w, MAT.EMPTY);
    if (t === 64) for (const w of worlds) edit(w, MAT.CLOCK);
    for (const w of worlds) w.step();
    assert.equal(worlds[0].hash(), worlds[1].hash());
    if (t === 60) assert.equal(worlds[1].metrics.computationModeUsed, 'active');
    if (t === 90) assert.equal(worlds[1].metrics.computationModeUsed, 'dense');
  }
});
