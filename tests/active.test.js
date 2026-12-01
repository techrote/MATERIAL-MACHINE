import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/engine.js';
import { MAT } from '../src/core/materials.js';
import { ACTIVE, MORPHOLOGY } from '../src/materials/active.js';
import { organismExperiments } from '../src/experiments/organisms.js';

const world = (width = 16, height = 12, options = {}) => createWorld({ width, height, seed: 1234, ...options });
const resource = (w) => w.resource.reduce((sum, value) => sum + value, 0);
const audit = (w) => assert.equal(w.audit().ok, true, JSON.stringify(w.audit()));
const count = (w, material) => w.material.reduce((sum, value) => sum + Number(value === material), 0);

test('root assimilates finite nutrient inventory without creating resource', () => {
  const w = world();
  w.setCell(5, 5, MAT.ROOT, { resource: 0 });
  w.setCell(5, 6, MAT.NUTRIENT, { resource: 64 });
  w.step(8);
  assert.equal(w.resource[w.index(5, 5)], 64);
  assert.equal(w.material[w.index(5, 6)], MAT.EMPTY);
  assert.equal(resource(w), 64);
  assert.equal(w.activeStats.harvestedResource, 64);
  audit(w);
});

test('competing roots claim a nutrient exactly once', () => {
  const w = world();
  w.setCell(4, 5, MAT.ROOT, { resource: 0 });
  w.setCell(6, 5, MAT.ROOT, { resource: 0 });
  w.setCell(5, 5, MAT.NUTRIENT, { resource: 8 });
  w.step();
  assert.equal(resource(w), 8);
  assert.equal(w.activeStats.harvestedResource, 8);
  assert.deepEqual([w.resource[w.index(4, 5)], w.resource[w.index(6, 5)]].sort((a, b) => a - b), [0, 8]);
  audit(w);
});

test('pairwise resource transport preserves inventory at Uint16 extremes', () => {
  const w = world(3, 3);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
    w.setCell(x, y, MAT.TISSUE, { resource: x === 1 && y === 1 ? 65535 : 0, orientation: 1 });
  }
  w.step(64);
  assert.equal(resource(w), 65535);
  assert.ok(w.resource[w.index(0, 0)] > 0);
  assert.ok(w.resource[w.index(1, 1)] < 65535);
  audit(w);
});

test('new growth runs no earlier than the next scheduled active phase', () => {
  const w = world();
  w.setCell(4, 5, MAT.TIP, { resource: 60, orientation: 1, program: MORPHOLOGY.FILAMENT });
  w.step();
  assert.equal(w.material[w.index(4, 5)], MAT.TISSUE);
  assert.equal(w.material[w.index(5, 5)], MAT.TIP);
  assert.equal(w.material[w.index(6, 5)], MAT.EMPTY);
  assert.equal(resource(w), 60 - ACTIVE.growthCost);
  w.step(ACTIVE.growthInterval - 1);
  assert.equal(w.material[w.index(6, 5)], MAT.EMPTY);
  w.step();
  assert.equal(w.material[w.index(6, 5)], MAT.TIP);
  assert.equal(w.activeStats.growthCells, 2);
  assert.equal(resource(w), 60 - 2 * ACTIVE.growthCost);
  audit(w);
});

test('branching differentiates one parent and pays for both children', () => {
  const w = world();
  w.setCell(8, 8, MAT.TIP, {
    resource: 100, state: ACTIVE.branchInterval - 1, orientation: 0, program: MORPHOLOGY.BRANCHING,
  });
  w.step();
  assert.equal(count(w, MAT.TISSUE), 1);
  assert.equal(count(w, MAT.TIP), 2);
  assert.equal(resource(w), 100 - 2 * ACTIVE.growthCost);
  assert.equal(w.activeStats.resourceSpent, 2 * ACTIVE.growthCost);
  audit(w);
});

test('growth preserves pre-existing empty-site resource and cannot overflow a child', () => {
  const w = world();
  w.setCell(5, 5, MAT.TIP, { resource: 80, orientation: 1 });
  w.setCell(6, 5, MAT.EMPTY, { resource: 65530 });
  w.step();
  assert.equal(w.material[w.index(6, 5)], MAT.TIP);
  assert.equal(w.resource[w.index(6, 5)], 65535);
  assert.equal(resource(w), 80 + 65530 - ACTIVE.growthCost);
  audit(w);
});

test('foraging chooses local nutrient cue and preserves its turned channel direction', () => {
  const w = world();
  w.setCell(5, 5, MAT.TIP, { resource: 80, orientation: 0, program: MORPHOLOGY.FORAGING });
  w.setCell(7, 5, MAT.NUTRIENT, { resource: 64 });
  w.step();
  assert.equal(w.material[w.index(6, 5)], MAT.TIP);
  assert.equal(w.orientation[w.index(5, 5)], 1);
  assert.equal(w.orientation[w.index(6, 5)], 1);
  assert.equal(w.material[w.index(5, 4)], MAT.EMPTY);
  audit(w);
});

test('growth generation bound holds even with maximum resource', () => {
  const w = world();
  w.setCell(5, 5, MAT.TIP, { resource: 65535, state: ACTIVE.maxGeneration, orientation: 0 });
  w.step(120);
  assert.equal(count(w, MAT.TIP), 1);
  assert.equal(count(w, MAT.TISSUE), 0);
  assert.equal(resource(w), 65535);
  assert.equal(w.activeStats.growthCells, 0);
  audit(w);
});

test('zero-resource tips remain dormant instead of creating biomass', () => {
  const w = world();
  w.setCell(5, 5, MAT.TIP, { resource: 0, orientation: 0, program: MORPHOLOGY.BRANCHING });
  w.step(360);
  assert.equal(count(w, MAT.TIP), 1);
  assert.equal(count(w, MAT.TISSUE), 0);
  assert.equal(w.activeStats.resourceSpent, 0);
  audit(w);
});

function livingWire() {
  const w = world(24, 8);
  w.setCell(2, 4, MAT.SOURCE, { state: 1, orientation: 1 });
  for (let x = 3; x <= 18; x++) w.setCell(x, 4, MAT.TISSUE, { orientation: 1, resource: 0 });
  w.setCell(19, 4, MAT.WIRE, { orientation: 1 });
  return w;
}

test('physical damage stops a living circuit; nutrient-fed local repair restores it', () => {
  const w = livingWire();
  w.step(30);
  assert.ok(w.signal[w.index(19, 4)] >= 128);
  w.clearCell(10, 4);
  w.step(30);
  assert.equal(w.material[w.index(10, 4)], MAT.EMPTY);
  assert.equal(w.signal[w.index(19, 4)], 0);
  assert.equal(w.activeStats.repairCells, 0);

  w.setCell(9, 3, MAT.ROOT, { resource: 0 });
  w.setCell(9, 2, MAT.NUTRIENT, { resource: 128 });
  w.step(160);
  assert.equal(w.material[w.index(10, 4)], MAT.TISSUE);
  assert.ok(w.signal[w.index(19, 4)] >= 128);
  assert.equal(w.activeStats.repairCells, 1);
  assert.equal(w.activeStats.resourceSpent, ACTIVE.repairCost);
  assert.equal(resource(w), 128 - ACTIVE.repairCost);
  audit(w);
});

test('repair cannot fabricate missing resources', () => {
  const w = livingWire();
  w.clearCell(10, 4);
  w.step(240);
  assert.equal(w.material[w.index(10, 4)], MAT.EMPTY);
  assert.equal(w.signal[w.index(19, 4)], 0);
  assert.equal(w.activeStats.repairCells, 0);
  assert.equal(resource(w), 0);
  audit(w);
});

test('misaligned ends and two-cell gaps do not imply a reconstructible channel', () => {
  const w = world();
  w.setCell(3, 3, MAT.TISSUE, { orientation: 1, resource: 64 });
  w.setCell(5, 3, MAT.TISSUE, { orientation: 3, resource: 64 });
  w.setCell(3, 7, MAT.TISSUE, { orientation: 1, resource: 64 });
  w.setCell(6, 7, MAT.TISSUE, { orientation: 1, resource: 64 });
  w.step(120);
  assert.equal(w.material[w.index(4, 3)], MAT.EMPTY);
  assert.equal(w.material[w.index(4, 7)], MAT.EMPTY);
  assert.equal(w.material[w.index(5, 7)], MAT.EMPTY);
  assert.equal(w.activeStats.repairCells, 0);
  assert.equal(resource(w), 256);
  audit(w);
});

test('local inhibitor blocks growth and repair without charging their resources', () => {
  const w = world();
  w.setCell(4, 7, MAT.TIP, { orientation: 0, resource: 64 });
  w.setCell(5, 6, MAT.INHIBITOR);
  w.setCell(9, 7, MAT.TISSUE, { orientation: 1, resource: 64 });
  w.setCell(11, 7, MAT.TISSUE, { orientation: 1, resource: 64 });
  w.setCell(10, 6, MAT.INHIBITOR);
  w.step(120);
  assert.equal(w.material[w.index(4, 6)], MAT.EMPTY);
  assert.equal(w.material[w.index(10, 7)], MAT.EMPTY);
  assert.equal(resource(w), 192);
  assert.equal(w.activeStats.resourceSpent, 0);
  audit(w);
});

test('competing growth proposals create one cell and charge only the winning parent', () => {
  const w = world();
  w.setCell(4, 5, MAT.TIP, { resource: 64, orientation: 1 });
  w.setCell(6, 5, MAT.TIP, { resource: 64, orientation: 3 });
  w.step();
  assert.equal(w.material[w.index(5, 5)], MAT.TIP);
  assert.equal(count(w, MAT.TISSUE), 1);
  assert.equal(count(w, MAT.TIP), 2);
  assert.equal(w.activeStats.growthCells, 1);
  assert.equal(resource(w), 128 - ACTIVE.growthCost);
  audit(w);
});

test('unknown morphology remains bounded and dormant', () => {
  const w = world();
  w.setCell(5, 5, MAT.TIP, { resource: 64, orientation: 0, program: 255 });
  w.step(120);
  assert.equal(count(w, MAT.TIP), 1);
  assert.equal(count(w, MAT.TISSUE), 0);
  assert.equal(resource(w), 64);
  assert.ok(w.activeStats.invalidProgramCells > 0);
  audit(w);
});

test('one-cell world and blocked full worlds remain bounded', () => {
  const w = world(1, 1);
  w.setCell(0, 0, MAT.SEED, { resource: 65535, orientation: 0 });
  w.step(120);
  assert.equal(w.material[0], MAT.SEED);
  assert.equal(resource(w), 65535);
  audit(w);
});

for (const experiment of organismExperiments) {
  test(`reproducible active experiment: ${experiment.id}`, () => {
    const w = world(experiment.width, experiment.height, { seed: experiment.seed });
    experiment.setup(w);
    w.step(experiment.ticks);
    const measurements = experiment.measure(w);
    assert.equal(experiment.success(measurements), true, JSON.stringify(measurements));
    audit(w);
  });
}

test('flagship biomass cost follows independently counted cells and exact finite endowment', () => {
  const experiment = organismExperiments.find((entry) => entry.id === 'artificial-organism');
  const w = world(experiment.width, experiment.height, { seed: experiment.seed });
  experiment.setup(w);
  const initial = resource(w);
  assert.equal(initial, 3072 + 3 * 64);
  const initialLiving = count(w, MAT.SEED) + count(w, MAT.ROOT) + count(w, MAT.TISSUE) + count(w, MAT.TIP);
  w.step(experiment.ticks);
  const finalLiving = count(w, MAT.SEED) + count(w, MAT.ROOT) + count(w, MAT.TISSUE) + count(w, MAT.TIP);
  const created = finalLiving - initialLiving;
  assert.ok(created >= 50);
  assert.equal(w.activeStats.repairCells, 0);
  assert.equal(initial - resource(w), created * ACTIVE.growthCost);
  assert.equal(w.activeStats.growthCells, created);
  audit(w);
});

function action(w, experiment, id) {
  const edit = experiment.actions.find((entry) => entry.id === id);
  assert.ok(edit, id);
  for (let y = edit.y; y < edit.y + edit.height; y++) for (let x = edit.x; x < edit.x + edit.width; x++) {
    if (edit.kind === 'erase') w.clearCell(x, y);
    else w.setCell(x, y, edit.material, edit.props ?? {});
  }
}

test('living-channel interaction controls distinguish reparable cuts from wider damage', () => {
  const experiment = organismExperiments.find((entry) => entry.id === 'living-wire-repair');
  const w = world(experiment.width, experiment.height, { seed: experiment.seed });
  experiment.setup(w);
  w.step(experiment.ticks);
  action(w, experiment, 'cut-channel');
  w.step(40);
  assert.equal(w.material[w.index(20, 12)], MAT.TISSUE);
  assert.ok(w.signal[w.index(36, 12)] >= 128);
  action(w, experiment, 'wide-cut');
  action(w, experiment, 'feed-channel');
  w.step(80);
  assert.equal(w.material[w.index(20, 12)], MAT.EMPTY);
  assert.equal(w.material[w.index(21, 12)], MAT.EMPTY);
  assert.equal(w.signal[w.index(36, 12)], 0);
  audit(w);
});

test('negative-control scene actions change actual local growth conditions', () => {
  const inhibited = organismExperiments.find((entry) => entry.id === 'morphogenesis-inhibition');
  const a = world(inhibited.width, inhibited.height, { seed: inhibited.seed });
  inhibited.setup(a);
  a.step(inhibited.ticks);
  assert.equal(a.material[a.index(14, 28)], MAT.EMPTY);
  action(a, inhibited, 'remove-inhibition');
  a.step(12);
  assert.notEqual(a.material[a.index(14, 28)], MAT.EMPTY);
  audit(a);

  const starved = organismExperiments.find((entry) => entry.id === 'starvation-control');
  const b = world(starved.width, starved.height, { seed: starved.seed });
  starved.setup(b);
  b.step(starved.ticks);
  action(b, starved, 'feed-starved-tip');
  assert.equal(resource(b), 128);
  b.step(60);
  assert.ok(b.activeStats.growthCells > 0);
  assert.equal(resource(b) + b.activeStats.growthCells * ACTIVE.growthCost, 128);
  audit(b);
});

test('1000-tick active determinism and sleeping equivalence include damage and resource edits', () => {
  const experiment = organismExperiments.find((entry) => entry.id === 'artificial-organism');
  const a = world(experiment.width, experiment.height, { seed: experiment.seed, sleeping: true });
  const b = world(experiment.width, experiment.height, { seed: experiment.seed, sleeping: false });
  experiment.setup(a);
  experiment.setup(b);
  for (let checkpoint = 0; checkpoint < 10; checkpoint++) {
    if (checkpoint === 4) {
      a.clearCell(40, 44);
      b.clearCell(40, 44);
    }
    if (checkpoint === 6) {
      a.setCell(39, 49, MAT.NUTRIENT, { resource: 128 });
      b.setCell(39, 49, MAT.NUTRIENT, { resource: 128 });
    }
    a.step(100);
    b.step(100);
    assert.equal(a.hash(), b.hash(), `checkpoint ${checkpoint + 1}`);
    audit(a);
    audit(b);
  }
});
