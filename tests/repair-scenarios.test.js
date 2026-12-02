import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepairScenario, observeRepairScenario } from '../src/experiments/repair-scenarios.js';
import { runRepairTrial, REPAIR_LAB_CONDITIONS } from '../src/experiments/repair-lab.js';
import { decodeWorld } from '../src/io/world-format.js';
import { InputRecorder, runReplay } from '../src/io/replay.js';

test('owner repair scenarios reproduce the headless qualification through ordinary replay events', () => {
  for (const condition of REPAIR_LAB_CONDITIONS) {
    const options = { shape: 'meander', geometry: 'corners', count: 8, seed: 17, condition };
    const scenario = createRepairScenario(options);
    const result = runReplay(scenario.replay);
    const reference = runRepairTrial(options);
    assert.equal(result.hash, reference.result.finalHash, condition);
    const m = observeRepairScenario(result.world, scenario);
    assert.equal(m.signalRecovered, scenario.expected.signalRecovered, condition);
    assert.equal(m.physicalOutput, scenario.expected.physicalOutput, condition);
    assert.equal(8 - m.missingSites, scenario.expected.rebuiltSites, condition);
    assert.ok(m.audit);
    assert.equal(decodeWorld(scenario.initialBlueprint).world.tickCount, 0);
  }
});

test('manual advance, damage and resupply actions preserve observed failure and exact recorded replay', () => {
  const scenario = createRepairScenario({ shape: 'stair', seed: 99 });
  const { world } = decodeWorld(scenario.replay.initial);
  const recorder = new InputRecorder(world, scenario.name);
  const [damage, supply] = scenario.groups;
  world.step(damage.tick - world.tickCount);
  assert.equal(observeRepairScenario(world, scenario).signalRecovered, true);
  for (const event of damage.events) recorder.apply(world, event);
  assert.equal(observeRepairScenario(world, scenario).missingSites, 8);
  world.step(supply.tick - world.tickCount);
  assert.equal(observeRepairScenario(world, scenario).outputSignal, 0);
  for (const event of supply.events) recorder.apply(world, event);
  world.step(scenario.replay.endTick - world.tickCount);
  assert.equal(observeRepairScenario(world, scenario).physicalOutput, true);
  const recorded = recorder.document(world);
  assert.equal(runReplay(recorded).hash, world.hash());
  assert.equal(runReplay(scenario.replay).hash, world.hash());
});
