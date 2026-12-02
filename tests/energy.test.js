import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, MAT } from '../src/engine.js';
import { encodeWorld, decodeWorld, validateWorldDocument } from '../src/io/world-format.js';
import { validatePrograms, PROBE_MODE } from '../src/materials/computation.js';

function pumpFixture({ energy = 24, blocked = false, signal = true } = {}) {
  const w = createWorld({ width: 12, height: 12, seed: 72, energyMode: 'finite' });
  w.setCell(5, 5, MAT.PUMP, { orientation: 0, energy });
  if (signal) w.setCell(4, 5, MAT.SOURCE, { orientation: 1 });
  w.setCell(5, 6, MAT.WATER, { resource: 7 });
  for (const [x, y] of [[4, 6], [6, 6], [5, 7]]) w.setCell(x, y, MAT.WALL);
  if (blocked) w.setCell(5, 4, MAT.WALL);
  return w;
}

test('finite energy is explicit and original worlds retain ten authoritative bytes', () => {
  const ideal = createWorld({ width: 8, height: 8 });
  const finite = createWorld({ width: 8, height: 8, energyMode: 'finite' });
  assert.equal(ideal.energy, null);
  assert.equal(ideal.memoryUsage().stateBytesPerCell, 10);
  assert.equal(finite.memoryUsage().stateBytesPerCell, 12);
  assert.notEqual(ideal.hash(), finite.hash());
  const before = ideal.hash();
  assert.throws(() => ideal.setCell(1, 1, MAT.PUMP, { energy: 1 }));
  assert.equal(ideal.hash(), before);
  assert.throws(() => createWorld({ width: 8, height: 8, energyMode: 'imaginary' }));
  assert.throws(() => { finite.energyMode = 'ideal'; });
});

test('a successful pump spends exactly eight energy tokens and conserves transported matter', () => {
  const w = pumpFixture();
  w.step(2);
  assert.equal(w.material[w.index(5, 4)], MAT.WATER);
  assert.equal(w.resource[w.index(5, 4)], 7);
  const a = w.energyAudit();
  assert.equal(a.committedActuations, 1);
  assert.equal(a.stored, 16);
  assert.equal(a.transportWork, 6);
  assert.equal(a.dissipated, 2);
  assert.equal(a.residual, 0);
  assert.equal(w.count(MAT.WATER), 1);
  assert.ok(w.audit().ok);
});

test('blocked, unpowered and blind-sensor controls perform no transport work', () => {
  for (const options of [{ blocked: true }, { energy: 0 }, { signal: false }]) {
    const w = pumpFixture(options);
    w.step(24);
    assert.equal(w.energyStats.committedActuations, 0);
    assert.equal(w.material[w.index(5, 6)], MAT.WATER);
    assert.equal(w.energyAudit().stored, options.energy ?? 24);
    assert.ok(w.audit().ok);
  }
});

test('energy follows the complete cell state through gravity and manual swaps', () => {
  const w = createWorld({ width: 9, height: 9, energyMode: 'finite' });
  w.setCell(4, 2, MAT.SAND, { energy: 37, resource: 13 });
  w.step();
  assert.equal(w.energy[w.index(4, 3)], 37);
  assert.equal(w.resource[w.index(4, 3)], 13);
  w.swapCells(w.index(4, 3), w.index(2, 2));
  assert.equal(w.energy[w.index(2, 2)], 37);
  assert.equal(w.energyAudit().stored, 37);
  assert.ok(w.audit().ok);
});

test('a finite heater and cooler pay for their actual bounded heat change', () => {
  for (const [material, energy, expected] of [[MAT.HEATER, 10, 30], [MAT.COOLER, 5, 15]]) {
    const w = createWorld({ width: 8, height: 8, energyMode: 'finite' });
    w.setCell(3, 3, material, { state: 16, energy });
    w.step(12);
    assert.equal(w.temperature[w.index(3, 3)], expected);
    assert.equal(w.energyAudit().stored, 0);
    assert.equal(w.energyStats.thermalWork, energy);
    assert.equal(w.energyStats.transportWork, 0);
    assert.ok(w.audit().ok);
  }
});

test('saturated heat sources pay nothing when temperature cannot change', () => {
  const w = createWorld({ width: 1, height: 1, energyMode: 'finite' });
  w.setCell(0, 0, MAT.HEATER, { temperature: 32767, energy: 17 });
  w.step(8);
  assert.equal(w.energyAudit().stored, 17);
  assert.equal(w.energyStats.thermalWork, 0);
  assert.ok(w.audit().ok);
});

test('local power transport conserves every token at Uint16 extremes and across chunk boundaries', () => {
  const worlds = [true, false].map(sleeping => createWorld({ width: 48, height: 32, seed: 89, energyMode: 'finite', sleeping }));
  for (const w of worlds) {
    for (let x = 4; x < 44; x++) w.setCell(x, 16, MAT.POWER_BUS);
    w.setCell(4, 16, MAT.BATTERY, { energy: 65535 });
    for (const [x, y] of [[15, 15], [16, 15], [15, 17], [16, 17]]) w.setCell(x, y, MAT.BATTERY, { energy: 65535 });
  }
  for (let t = 0; t < 320; t++) {
    for (const w of worlds) w.step();
    if (t % 40 === 0) assert.equal(worlds[0].hash(), worlds[1].hash());
  }
  assert.equal(worlds[0].energyAudit().stored, 5 * 65535);
  assert.ok(worlds[0].energy[worlds[0].index(43, 16)] > 0);
  assert.ok(worlds[0].audit().ok);
});

test('resource conversion pays an exact finite resource-to-energy identity', () => {
  const w = createWorld({ width: 8, height: 8, energyMode: 'finite' });
  w.setCell(3, 3, MAT.GENERATOR);
  w.setCell(2, 3, MAT.NUTRIENT, { resource: 30 });
  w.setCell(4, 3, MAT.BATTERY);
  w.step(40);
  assert.equal(w.energyAudit().converted, 30 * 16);
  assert.equal(w.energyAudit().stored, 30 * 16);
  assert.equal(w.measure().resource, 0);
  assert.equal(w.energyStats.resourceConsumed, 30);
  assert.equal(w.count(MAT.NUTRIENT), 0);
  assert.ok(w.audit().ok);
});

test('two generators sharing one nutrient cannot duplicate fuel or energy', () => {
  const w = createWorld({ width: 8, height: 8, energyMode: 'finite' });
  w.setCell(3, 3, MAT.NUTRIENT, { resource: 1 });
  w.setCell(2, 3, MAT.GENERATOR);
  w.setCell(4, 3, MAT.GENERATOR);
  w.step(10);
  assert.equal(w.energyAudit().stored, 16);
  assert.equal(w.energyStats.resourceConsumed, 1);
  assert.equal(w.count(MAT.NUTRIENT), 0);
  assert.ok(w.audit().ok);
});

test('power-bus cuts isolate a remote actuator while preserving information and remaining energy', () => {
  const w = pumpFixture({ energy: 0 });
  for (let x = 6; x < 10; x++) w.setCell(x, 5, MAT.POWER_BUS);
  w.setCell(10, 5, MAT.BATTERY, { energy: 128 });
  const control = decodeWorld(encodeWorld(w)).world;
  w.clearCell(8, 5);
  w.step(100);
  control.step(100);
  assert.equal(w.energyStats.committedActuations, 0);
  assert.equal(w.signal[w.index(5, 5)], 255);
  assert.ok(control.energyStats.committedActuations > 0);
  assert.ok(w.audit().ok);
  assert.ok(control.audit().ok);
});

test('finite snapshots continue exactly and legacy v1 snapshots remain valid', () => {
  const w = pumpFixture();
  w.step();
  const doc = encodeWorld(w);
  assert.equal(doc.version, 2);
  assert.equal(doc.energyMode, 'finite');
  const r = decodeWorld(doc).world;
  assert.equal(w.hash(), r.hash());
  w.step(120); r.step(120);
  assert.equal(w.hash(), r.hash());
  assert.ok(r.audit().ok);
  const ideal = createWorld({ width: 8, height: 8 });
  ideal.setCell(2, 2, MAT.SAND, { resource: 3 });
  const legacy = encodeWorld(ideal);
  legacy.version = 1; legacy.semantics = 1; delete legacy.energyMode;
  const restored = decodeWorld(legacy).world;
  assert.equal(ideal.hash(), restored.hash());
  ideal.step(30); restored.step(30);
  assert.equal(ideal.hash(), restored.hash());
});

test('invalid finite energy documents and edits reject before mutating live state', () => {
  const w = pumpFixture();
  const before = w.hash();
  for (const energy of [-1, 65536, 0.5, NaN]) assert.throws(() => w.setCell(1, 1, MAT.BATTERY, { energy }));
  assert.equal(w.hash(), before);
  const original = encodeWorld(w);
  for (const mutate of [d => { d.runs[0][8] = -1; }, d => { d.runs[0].pop(); },
    d => { d.energyMode = 'ideal'; }, d => { d.version = 1; d.semantics = 1; }]) {
    const bad = structuredClone(original); mutate(bad);
    assert.throws(() => validateWorldDocument(bad));
  }
  w.energy[w.index(5, 5)]++;
  assert.equal(w.energyAudit().ok, false);
  assert.equal(w.audit().ok, false);
});

test('energy-aware sensors and bounded programs observe energy without spending information amplitude', () => {
  const programs = validatePrograms([{ name: 'Local energy probe', code: [
    { op: 'energy', reg: 'a', port: 'back' },
    { op: 'add', reg: 'a', value: 4 },
    { op: 'store', reg: 'a' }, { op: 'emit', reg: 'a' },
  ] }]);
  const w = createWorld({ width: 10, height: 8, energyMode: 'finite', programs });
  w.setCell(3, 3, MAT.WALL, { energy: 20 });
  w.setCell(4, 3, MAT.PROGRAM, { orientation: 1 });
  w.setCell(3, 4, MAT.PROBE, { orientation: 2, program: PROBE_MODE.ENERGY, state: 10 });
  w.step();
  assert.equal(w.state[w.index(4, 3)], 24);
  assert.equal(w.signal[w.index(4, 3)], 24);
  assert.equal(w.signal[w.index(3, 4)], 255);
  assert.equal(w.energyAudit().stored, 20);
  assert.ok(w.audit().ok);
});

test('contending physical pumps charge only the accepted mover and retain the losing reservoir', () => {
  const winners = new Set();
  for (let seed = 0; seed < 32; seed++) {
    const w = createWorld({ width: 10, height: 10, seed, energyMode: 'finite' });
    w.setCell(4, 5, MAT.PUMP, { orientation: 1, energy: 8 });
    w.setCell(5, 4, MAT.PUMP, { orientation: 2, energy: 8 });
    w.setCell(3, 5, MAT.NUTRIENT, { resource: 0, state: 11 });
    w.setCell(5, 3, MAT.NUTRIENT, { resource: 0, state: 22 });
    w.setCell(4, 4, MAT.SOURCE, { orientation: 2 });
    w.setCell(6, 4, MAT.SOURCE, { orientation: 3 });
    w.step(2);
    const winner = w.state[w.index(5, 5)];
    winners.add(winner);
    assert.ok(winner === 11 || winner === 22);
    assert.equal(w.energy[w.index(4, 5)], winner === 11 ? 0 : 8);
    assert.equal(w.energy[w.index(5, 4)], winner === 22 ? 0 : 8);
    assert.equal(w.energyStats.committedActuations, 1);
    assert.equal(w.energyStats.transportWork, 6);
    assert.equal(w.energyStats.dissipated, 2);
    assert.equal(w.count(MAT.NUTRIENT), 2);
    assert.ok(w.audit().ok);
  }
  assert.equal(winners.size, 2, 'both sides can win across the fixed seeded panel');
});

test('an actuator destroyed and recreated after requesting work cannot spend its replacement energy', () => {
  const w = createWorld({ width: 8, height: 8, energyMode: 'finite' });
  w.setCell(2, 3, MAT.NUTRIENT, { resource: 0 });
  w.setCell(3, 3, MAT.PUMP, { energy: 8 });
  const source = w.index(2, 3), destination = w.index(4, 3), owner = w.index(3, 3);
  w.addSystem({ id: 'queue-before-replacement', step(world) {
    assert.equal(world.queueMove(source, destination, { energySource: owner, energyCost: 8 }), true);
  } });
  w.addSystem({ id: 'replace-actuator', step(world) {
    world.transform(owner, MAT.WALL);
    world.transform(owner, MAT.PUMP);
  } });
  w.step();
  assert.equal(w.material[source], MAT.NUTRIENT);
  assert.equal(w.material[destination], MAT.EMPTY);
  assert.equal(w.energy[owner], 8);
  assert.equal(w.energyStats.committedActuations, 0);
  assert.equal(w.metrics.rejectedMoves, 1);
  assert.ok(w.audit().ok);
});

test('multiple queued moves sharing one finite reservoir cannot overdraw its budget', () => {
  const w = createWorld({ width: 8, height: 8, energyMode: 'finite' });
  const owner = w.index(3, 3);
  w.setCell(3, 3, MAT.BATTERY, { energy: 8 });
  w.setCell(3, 2, MAT.NUTRIENT, { resource: 0, state: 11 });
  w.setCell(3, 4, MAT.NUTRIENT, { resource: 0, state: 22 });
  w.addSystem({ id: 'shared-reservoir', step(world) {
    for (const y of [2, 4]) world.queueMove(world.index(3, y), world.index(4, y),
      { energySource: owner, energyCost: 8 });
  } });
  w.step();
  assert.equal([2, 4].filter(y => w.material[w.index(4, y)] === MAT.NUTRIENT).length, 1);
  assert.equal(w.energyStats.committedActuations, 1);
  assert.equal(w.energyStats.deniedActuations, 1);
  assert.equal(w.energyAudit().stored, 0);
  assert.equal(w.count(MAT.NUTRIENT), 2);
  assert.ok(w.audit().ok);
});
