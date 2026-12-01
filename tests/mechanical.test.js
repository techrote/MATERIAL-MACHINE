import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, MAT } from '../src/engine.js';
import { granularPulseClock, setupGranularClock } from '../src/experiments/mechanical.js';

function trace(options = {}, ticks = 120) {
  const world = createWorld(granularPulseClock);
  setupGranularClock(world, options);
  const detector = [];
  const control = [];
  const work = [];
  for (let t = 0; t < ticks; t += 1) {
    world.step();
    if (world.signal[world.index(13, 30)] >= 128) detector.push(world.tickCount);
    if (world.signal[world.index(34, 38)] >= 128) control.push(world.tickCount);
    if (world.metrics.actuatorMoves) work.push(world.tickCount);
  }
  return { world, detector, control, work, measurement: granularPulseClock.measure(world) };
}

test('falling material geometry produces a finite clock without an electronic source or clock', () => {
  const result = trace();
  assert.deepEqual(result.detector, [10, 14, 18, 22, 26]);
  assert.deepEqual(result.control, result.detector.map(t => t + 29));
  assert.equal(result.world.count(MAT.CLOCK), 0);
  assert.equal(result.world.count(MAT.SOURCE), 0);
  assert.equal(result.world.count(MAT.PROGRAM), 0);
  assert.deepEqual(result.world.systems.map(s => s.id), ['computation', 'active']);
  assert.equal(granularPulseClock.success(result.measurement), true);
});

test('changing particle spacing changes the clock period and moving the train changes latency', () => {
  const spaced = trace({ grains: 3, spacing: 6 });
  const translated = trace({ grains: 3, spacing: 6, firstY: 6 });
  assert.deepEqual(spaced.detector, [14, 20, 26]);
  assert.deepEqual(translated.detector, [12, 18, 24]);
  assert.deepEqual(translated.detector, spaced.detector.map(t => t - 2));
  assert.equal(spaced.measurement.grains, 3);
  assert.equal(translated.measurement.grains, 3);
});

test('removing the particle inventory removes both information and physical work', () => {
  const result = trace({ grains: 0 });
  assert.deepEqual(result.detector, []);
  assert.deepEqual(result.control, []);
  assert.deepEqual(result.work, []);
  assert.equal(result.measurement.elevatedWater, 0);
  assert.equal(result.measurement.totalWater, 570);
  assert.equal(result.measurement.balance, true);
});

test('physical shaft obstruction prevents pulses while preserving the grain inventory', () => {
  const result = trace({ blocked: true });
  assert.deepEqual(result.detector, []);
  assert.deepEqual(result.control, []);
  assert.deepEqual(result.work, []);
  assert.equal(result.measurement.grains, 5);
  assert.equal(result.measurement.settledGrains, 0);
  assert.equal(result.measurement.elevatedWater, 0);
  assert.equal(result.measurement.balance, true);
});

test('a cut information path leaves the physical clock running but disables its output work', () => {
  const result = trace({ severed: true });
  assert.deepEqual(result.detector, [10, 14, 18, 22, 26]);
  assert.deepEqual(result.control, []);
  assert.deepEqual(result.work, []);
  assert.equal(result.measurement.grains, 5);
  assert.equal(result.measurement.settledGrains, 5);
  assert.equal(result.measurement.elevatedWater, 0);
  assert.equal(result.measurement.balance, true);
});

test('clearing an obstruction restarts material flow but its compacted geometry has changed the clock', () => {
  const world = createWorld(granularPulseClock);
  setupGranularClock(world, { blocked: true });
  world.step(80);
  assert.equal(granularPulseClock.measure(world).elevatedWater, 0);
  world.clearCell(12, 27);
  const pulses = [];
  let work = 0;
  for (let t = 0; t < 120; t += 1) {
    world.step();
    if (world.signal[world.index(13, 30)] >= 128) pulses.push(world.tickCount);
    work += world.metrics.actuatorMoves;
  }
  assert.deepEqual(pulses, [84, 86, 88, 90, 92]);
  assert.ok(work > 0);
  assert.equal(world.count(MAT.SAND), 5);
  assert.equal(world.count(MAT.WATER), 570);
  assert.equal(world.audit().ok, true);
});

test('actuation follows real intake and outlet availability rather than a command counter', () => {
  const result = trace();
  assert.equal(result.control.length, 5);
  assert.deepEqual(result.work, [39, 43, 51]);
  assert.equal(result.measurement.elevatedWater, result.work.length);
  assert.ok(result.work.length < result.control.length, 'occupied or unavailable transport endpoints must refuse some pulses');
  assert.equal(result.measurement.totalWater, 570);
  assert.equal(result.measurement.grains, 5);
  assert.equal(result.measurement.balance, true);
});

test('mechanical clock replays deterministically with sleeping enabled or disabled', () => {
  const a = trace();
  const b = createWorld({ ...granularPulseClock, sleeping: false });
  setupGranularClock(b);
  b.step(120);
  assert.equal(a.world.hash(), b.hash());
  assert.equal(b.audit().ok, true);
});
