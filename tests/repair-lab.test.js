import test from 'node:test';
import assert from 'node:assert/strict';
import { MAT } from '../src/engine.js';
import { encodeWorld, decodeWorld } from '../src/io/world-format.js';
import { createRepairLab, runRepairTrial, selectRepairLesions, REPAIR_LAB_SHAPES } from '../src/experiments/repair-lab.js';

test('orthogonal repair paths use physical local templates and an actual sensed material input', () => {
  for (const shape of Object.keys(REPAIR_LAB_SHAPES)) {
    const { world, layout } = createRepairLab({ shape });
    world.step(layout.path.length + 4);
    const last = layout.path.at(-1);
    assert.ok(world.signal[world.index(last.x, last.y)] >= 128, shape);
    assert.equal(world.count(MAT.SOURCE), 0);
    assert.equal(world.count(MAT.CLOCK), 0);
    assert.equal(world.count(MAT.PROGRAM), 0);
    assert.equal(world.count(MAT.SENSOR), 1);
    assert.equal(world.count(MAT.SCAFFOLD), layout.path.length);
    for (let n = 0; n < layout.path.length; n++) {
      const p = layout.path[n], template = layout.templates[n];
      const guard = world.index(template.x, template.y);
      assert.equal(world.neighbor(guard, world.orientation[guard]), world.index(p.x, p.y));
      assert.equal(world.program[guard], p.orientation);
    }
    assert.ok(world.audit().ok);
  }
});

test('scattered, contiguous and corner lesions regain finite-powered output through reconstructed geometry', () => {
  for (const shape of Object.keys(REPAIR_LAB_SHAPES)) for (const geometry of ['scattered', 'contiguous', 'corners']) {
    const { world, result } = runRepairTrial({ shape, geometry, seed: 17, count: 8 });
    assert.ok(result.pass, `${shape}/${geometry}`);
    assert.equal(result.repairedCells, 8);
    assert.equal(result.correctOrientations, 8);
    assert.equal(result.resourcePaid, 64);
    assert.equal(result.energyPaid, 8);
    assert.equal(world.count(MAT.NUTRIENT), 2, 'input and output tokens are conserved');
    assert.ok(result.signalRecoveryTicks < result.physicalRecoveryTicks);
    assert.equal(result.physicalRecoveryTicks - result.signalRecoveryTicks, 1);
  }
});

test('reconstructed material count alone does not establish repaired function', () => {
  const proper = runRepairTrial({ shape: 'meander', geometry: 'corners', count: 8, seed: 99 });
  const wrong = runRepairTrial({ shape: 'meander', geometry: 'corners', count: 8, seed: 99, condition: 'misoriented' });
  assert.equal(proper.result.repairedCells, wrong.result.repairedCells);
  assert.equal(proper.result.resourcePaid, wrong.result.resourcePaid);
  assert.equal(wrong.result.correctOrientations, 0);
  assert.equal(wrong.result.outputSignal, 0);
  assert.equal(wrong.result.observedMoves, 0);
  assert.equal(wrong.result.physicalRecoveryTicks, null);
  assert.ok(wrong.result.pass);
  const restored = decodeWorld(encodeWorld(wrong.world)).world;
  restored.step(128); wrong.world.step(128);
  assert.equal(restored.hash(), wrong.world.hash());
});

test('destroyed-template controls match global resource while lacking reconstructible local memory', () => {
  const options = { shape: 'stair', geometry: 'scattered', seed: 607, count: 8 };
  const intact = runRepairTrial(options);
  const lost = runRepairTrial({ ...options, condition: 'template-loss' });
  assert.equal(lost.result.initialResource, intact.result.initialResource);
  assert.equal(lost.result.remainingResource, lost.result.initialResource);
  assert.equal(lost.result.repairedCells, 0);
  assert.equal(lost.result.physicalRecoveryTicks, null);
  assert.ok(lost.result.pass);
});

test('global abundance cannot replace locally available repair resource or actuator power', () => {
  const poor = runRepairTrial({ shape: 'elbow', count: 8, condition: 'underfunded' }).result;
  assert.ok(poor.initialResource > 8 * 8);
  assert.equal(poor.repairedCells, 0);
  assert.equal(poor.resourcePaid, 0);
  assert.ok(poor.pass);
  const powerless = runRepairTrial({ shape: 'elbow', count: 8, condition: 'unpowered' }).result;
  assert.equal(powerless.repairedCells, 8);
  assert.ok(powerless.signalRecoveryTicks !== null);
  assert.equal(powerless.physicalRecoveryTicks, null);
  assert.equal(powerless.energyPaid, 0);
  assert.ok(powerless.pass);
});

test('repair recovery checkpoints preserve exact continuation and external observation counters', () => {
  for (const condition of ['funded', 'misoriented', 'template-loss', 'unpowered']) {
    const options = { shape: 'meander', geometry: 'corners', seed: 99, count: 8, condition };
    const uninterrupted = runRepairTrial(options).result;
    const resumed = runRepairTrial({ ...options, restoreAt: 6 }).result;
    assert.equal(resumed.finalHash, uninterrupted.finalHash, condition);
    for (const key of ['observedMoves', 'observedRepairs', 'signalRecoveryTicks', 'physicalRecoveryTicks', 'resourcePaid', 'energyPaid']) {
      assert.equal(resumed[key], uninterrupted[key], `${condition}/${key}`);
    }
    assert.ok(resumed.pass);
  }
});

test('an entire bent path reconstructs twice from finite reserve and then stays broken when resource is exhausted', () => {
  const { world, layout } = createRepairLab({ shape: 'meander', seed: 71 });
  world.setEnergy(layout.pump.x, layout.pump.y, 24);
  for (const template of layout.templates) world.transform(world.index(template.x, template.y), MAT.SCAFFOLD,
    { resource: 16 }, 'two-reconstruction-endowment');
  const initial = world.measure().resource;
  for (let cycle = 0; cycle < 3; cycle++) {
    world.clearCell(layout.output.x, layout.output.y);
    world.setCell(layout.payload.x, layout.payload.y, MAT.NUTRIENT, { resource: 0 });
    for (const p of layout.path) world.clearCell(p.x, p.y);
    world.step(layout.path.length + 12);
    if (cycle < 2) {
      assert.equal(world.count(MAT.WIRE), layout.path.length);
      assert.equal(world.material[world.index(layout.output.x, layout.output.y)], MAT.NUTRIENT);
    } else {
      assert.equal(world.count(MAT.WIRE), 0);
      assert.equal(world.material[world.index(layout.output.x, layout.output.y)], MAT.EMPTY);
    }
    assert.ok(world.audit().ok);
  }
  assert.equal(world.measure().resource, 0);
  assert.equal(world.morphogenesisStats.resourceSpent, initial);
  assert.equal(world.morphogenesisStats.repairCells, 2 * layout.path.length);
  assert.equal(world.energyStats.committedActuations, 2);
  assert.equal(world.energyAudit().stored, 8, 'unused actuator power cannot fabricate repair resource');
});

test('lesion selection is reproducible and bounded across geometry families', () => {
  const { layout } = createRepairLab({ shape: 'meander' });
  for (const geometry of ['scattered', 'contiguous', 'corners']) {
    const selected = selectRepairLesions(layout, { count: 12, seed: 513, geometry });
    assert.deepEqual(selected, selectRepairLesions(layout, { count: 12, seed: 513, geometry }));
    assert.equal(new Set(selected).size, 12);
    assert.ok(selected.every(i => i >= 2 && i < layout.path.length - 2));
  }
  assert.throws(() => createRepairLab({ shape: 'unknown' }));
  assert.throws(() => selectRepairLesions(layout, { count: 1000 }));
  assert.throws(() => selectRepairLesions(layout, { geometry: 'global-copy' }));
});
