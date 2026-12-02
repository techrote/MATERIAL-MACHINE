import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, MAT } from '../src/engine.js';
import { instantiateExperiment } from '../src/experiments/index.js';
import {
  finiteEnergyLift, setupFiniteLift, materialHeart, setupMaterialHeart,
  thermalOrgan, setupThermalOrgan, materialSorter, setupMaterialSorter,
  positionMemory, setupPositionMemory, regenerativeCircuit, setupRegenerativeCircuit,
  morphogenicMachine, setupMorphogenicMachine,
} from '../src/experiments/renaissance.js';

function specimen(experiment, setup, options = {}) {
  const world = createWorld(experiment);
  setup(world, options);
  world.step(experiment.ticks);
  assert.ok(world.audit().ok, `${experiment.id}: material and energy audit`);
  return { world, result: experiment.measure(world) };
}

test('finite lift requires independently intact power and water-sensing paths', () => {
  const baseline = specimen(finiteEnergyLift, setupFiniteLift);
  assert.ok(baseline.result.elevatedWater >= 8);
  assert.equal(baseline.result.totalWater, 200);
  for (const options of [{ budget: 0 }, { cutPower: true }, { sensor: false }]) {
    const control = specimen(finiteEnergyLift, setupFiniteLift, options);
    assert.equal(control.result.elevatedWater, 0, JSON.stringify(options));
    assert.equal(control.result.totalWater, 200);
  }
  assert.equal(baseline.result.transportWork + baseline.result.dissipation + baseline.result.storedEnergy, 1600);
});

test('physical-token circulation generates four occupancy phases without an electronic clock', () => {
  const { world } = instantiateExperiment(materialHeart);
  const corners = [[25, 21], [27, 21], [27, 23], [25, 23]];
  const visited = new Set();
  const arrivals = [];
  let previous = -1;
  for (let t = 0; t < materialHeart.ticks; t++) {
    world.step();
    const present = corners.map(([x, y]) => world.material[world.index(x, y)] === MAT.NUTRIENT);
    assert.equal(present.filter(Boolean).length, 1);
    const corner = present.indexOf(true);
    visited.add(corner);
    if (corner === 0 && previous !== 0) arrivals.push(world.tickCount);
    previous = corner;
  }
  assert.equal(visited.size, 4);
  assert.ok(arrivals.length > 40);
  const periods = arrivals.slice(1).map((tick, i) => tick - arrivals[i]);
  assert.ok(periods.filter(period => period === 4).length > 40);
  assert.equal(world.count(MAT.CLOCK), 0);
  const m = materialHeart.measure(world);
  assert.ok(m.transferredWater >= 50);
  assert.equal(m.totalWater, 98);
  assert.equal(m.convertedEnergy, 128 * 16);
  assert.equal(m.suppliedEnergy, m.storedEnergy + m.transportWork + m.dissipation);
});

test('heart fuel, material token and output-path controls separate rhythm from physical work', () => {
  const empty = specimen(materialHeart, setupMaterialHeart, { token: false });
  const cut = specimen(materialHeart, setupMaterialHeart, { cutOutput: true });
  const unfuelled = specimen(materialHeart, setupMaterialHeart, { fuel: 0 });
  assert.equal(empty.result.transferredWater, 0);
  assert.equal(empty.result.actuations, 0);
  assert.equal(cut.result.transferredWater, 0);
  assert.ok(cut.result.actuations > 200, 'the token still circulates when the readout path is cut');
  assert.ok(unfuelled.result.transferredWater <= 1, 'the initial held token can create one arrival edge, not a pulse train');
  assert.equal(unfuelled.result.convertedEnergy, 0);
  assert.equal(unfuelled.world.material[unfuelled.world.index(25, 21)], MAT.NUTRIENT);
});

test('thermal control causally changes a finite powered conductor while budgets remain explicit', () => {
  const regulated = specimen(thermalOrgan, setupThermalOrgan);
  const disabled = specimen(thermalOrgan, setupThermalOrgan, { controller: false });
  const unfuelled = specimen(thermalOrgan, setupThermalOrgan, { fuel: 0 });
  assert.ok(regulated.result.temperature >= 30 && regulated.result.temperature <= 110);
  assert.ok(regulated.result.temperature > disabled.result.temperature + 40);
  assert.ok(regulated.result.temperature > unfuelled.result.temperature + 40);
  assert.equal(regulated.result.suppliedEnergy, regulated.result.storedEnergy + regulated.result.thermalWork);
  assert.equal(unfuelled.result.convertedEnergy, 0);
});

test('a local material selector changes actual destinations without changing species inventory', () => {
  const sand = specimen(materialSorter, setupMaterialSorter);
  const salt = specimen(materialSorter, setupMaterialSorter, { selected: MAT.SALT });
  const unpowered = specimen(materialSorter, setupMaterialSorter, { energy: 0 });
  assert.equal(sand.result.sandRight, 4);
  assert.equal(sand.result.saltLeft, 3);
  assert.equal(salt.result.sandLeft, 4);
  assert.equal(salt.result.saltRight, 3);
  assert.equal(sand.result.actuations, 7);
  assert.equal(salt.result.actuations, 7);
  assert.equal(unpowered.result.actuations, 0);
  assert.equal(unpowered.result.sandRight + unpowered.result.sandLeft + unpowered.result.saltRight + unpowered.result.saltLeft, 0);
});

test('matter-position memory retains a bit after power and commands vanish, then resets through actual movement', () => {
  const { world } = specimen(positionMemory, setupPositionMemory);
  world.transform(world.index(25, 11), MAT.SOURCE, { state: 0 }, 'hold-command');
  world.setEnergy(25, 12, 0);
  world.step(256);
  assert.equal(world.material[world.index(26, 12)], MAT.NUTRIENT);
  assert.equal(world.signal[world.index(55, 12)], 255);
  assert.equal(world.count(MAT.LATCH), 0);
  world.setEnergy(25, 12, 8);
  world.transform(world.index(25, 13), MAT.SOURCE, { state: 1 }, 'reset-command');
  world.step(64);
  assert.equal(world.material[world.index(24, 12)], MAT.NUTRIENT);
  assert.equal(world.material[world.index(26, 12)], MAT.EMPTY);
  assert.equal(world.signal[world.index(55, 12)], 0);
  assert.ok(world.signal[world.index(8, 12)] >= 128);
  assert.equal(world.energyStats.committedActuations, 2);
  assert.ok(world.audit().ok);
});

test('opposed shuttle commands arbitrate locally by holding position and spending nothing', () => {
  for (const options of [{ write: true, reset: true }, { energy: 0 }]) {
    const { world, result } = specimen(positionMemory, setupPositionMemory, options);
    assert.equal(world.material[world.index(24, 12)], MAT.NUTRIENT);
    assert.equal(result.actuations, 0);
  }
  const noToken = specimen(positionMemory, setupPositionMemory, { token: false });
  assert.equal(noToken.result.readOne, 0);
  assert.equal(noToken.result.readZero, 0);
});

test('functional repair independently needs physical templates, resource and actuator power', () => {
  const normal = specimen(regenerativeCircuit, setupRegenerativeCircuit);
  assert.equal(normal.result.repairCells, 6);
  assert.ok(normal.result.elevatedWater >= 4);
  for (const options of [{ nutrient: 0 }, { templates: false }]) {
    const control = specimen(regenerativeCircuit, setupRegenerativeCircuit, options);
    assert.equal(control.result.repairCells, 0);
    assert.equal(control.result.outputSignal, 0);
    assert.equal(control.result.elevatedWater, 0);
  }
  const unpowered = specimen(regenerativeCircuit, setupRegenerativeCircuit, { energy: 0 });
  assert.equal(unpowered.result.repairCells, 6);
  assert.ok(unpowered.result.outputSignal >= 128);
  assert.equal(unpowered.result.elevatedWater, 0);
});

test('repair preserves the unsuccessful local-budget regime instead of treating global resource as available', () => {
  const limited = specimen(regenerativeCircuit, setupRegenerativeCircuit, { nutrient: 192 });
  assert.equal(limited.result.repairCells, 4);
  assert.equal(limited.result.remainingResource, 160);
  assert.equal(limited.result.outputSignal, 0);
  assert.equal(limited.result.elevatedWater, 0);
  assert.equal(limited.result.remainingResource + limited.result.resourceSpent, 192);
});

test('a constructed pathway is functional only after resource-paid local terminal differentiation', () => {
  const normal = specimen(morphogenicMachine, setupMorphogenicMachine);
  assert.equal(normal.result.growthCells, 21);
  assert.equal(normal.result.terminalDifferentiations, 1);
  assert.equal(normal.result.resourceSpent, 256);
  assert.ok(normal.result.elevatedWater >= 5);
  for (const options of [{ resource: 255 }, { resource: 0 }, { inhibited: true }]) {
    const control = specimen(morphogenicMachine, setupMorphogenicMachine, options);
    assert.equal(control.result.terminalDifferentiations, 0);
    assert.equal(control.result.outputSignal, 0);
    assert.equal(control.result.elevatedWater, 0);
  }
  const unpowered = specimen(morphogenicMachine, setupMorphogenicMachine, { energy: 0 });
  assert.equal(unpowered.result.terminalDifferentiations, 1);
  assert.ok(unpowered.result.outputSignal >= 128);
  assert.equal(unpowered.result.elevatedWater, 0);
});
