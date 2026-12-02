import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, MAT } from '../src/engine.js';
import { encodeWorld, decodeWorld } from '../src/io/world-format.js';
import { MORPHOGENESIS, scaffoldTemplate, vesselPorts } from '../src/materials/morphogenesis.js';

function repairFixture({ resource = 0, missingRail = false } = {}) {
  const w = createWorld({ width: 40, height: 18, seed: 411 });
  w.setCell(3, 7, MAT.SOURCE, { orientation: 1 });
  for (let x = 4; x <= 32; x++) w.setCell(x, 7, MAT.TISSUE, { orientation: 1 });
  for (let x = 12; x <= 17; x++) if (!missingRail) {
    w.setCell(x, 8, MAT.SCAFFOLD, { orientation: 0, program: 1, state: MAT.TISSUE, resource });
  }
  return w;
}

test('vascular growth performs one generation per scheduled step and consumes exact resource', () => {
  const w = createWorld({ width: 32, height: 16 });
  w.setCell(3, 7, MAT.GROWTH_APEX, { orientation: 1, resource: 96 });
  w.step();
  assert.equal(w.count(MAT.VESSEL), 1);
  assert.equal(w.count(MAT.GROWTH_APEX), 1);
  assert.equal(w.material[w.index(5, 7)], MAT.EMPTY);
  assert.equal(w.measure().resource, 84);
  assert.equal(w.morphogenesisStats.resourceSpent, 12);
  assert.equal(vesselPorts(w, w.index(3, 7)), 2);
  w.step(120);
  assert.equal(w.morphogenesisStats.growthCells, 8);
  assert.equal(w.measure().resource, 0);
  assert.equal(w.count(MAT.VESSEL), 8);
  assert.ok(w.audit().ok);
});

test('directed vessels deliver root inventory to a distant growth front without an integer diffusion dead band', () => {
  const w = createWorld({ width: 40, height: 16 });
  w.setCell(2, 7, MAT.ROOT, { resource: 120 });
  for (let x = 3; x < 9; x++) w.setCell(x, 7, MAT.VESSEL, { orientation: 1 });
  w.setCell(9, 7, MAT.GROWTH_APEX, { orientation: 1, resource: 0 });
  w.step(240);
  assert.ok(w.morphogenesisStats.growthCells >= 8);
  assert.equal(w.resource[w.index(2, 7)], 0);
  assert.equal(w.measure().resource + w.morphogenesisStats.resourceSpent, 120);
  assert.ok(w.audit().ok);
});

test('nutrient acquisition, local transport and construction form a finite causal chain', () => {
  const build = (nutrient) => {
    const w = createWorld({ width: 36, height: 16 });
    w.setCell(3, 7, MAT.VESSEL, { orientation: 1 });
    w.setCell(4, 7, MAT.GROWTH_APEX, { orientation: 1, resource: 0 });
    if (nutrient) w.setCell(3, 6, MAT.NUTRIENT, { resource: 72 });
    return w;
  };
  const fed = build(true), starved = build(false);
  fed.step(180); starved.step(180);
  assert.equal(fed.morphogenesisStats.growthCells, 6);
  assert.equal(fed.morphogenesisStats.harvested, 72);
  assert.equal(fed.count(MAT.NUTRIENT), 0);
  assert.equal(starved.morphogenesisStats.growthCells, 0);
  assert.equal(fed.measure().resource + fed.morphogenesisStats.resourceSpent, 72);
  assert.ok(fed.audit().ok && starved.audit().ok);
});

test('branching differentiates real output geometry and carries information through the grown vessels', () => {
  const w = createWorld({ width: 48, height: 40, seed: 514 });
  w.setCell(2, 20, MAT.SOURCE, { orientation: 1 });
  w.setCell(3, 20, MAT.GROWTH_APEX, { orientation: 1, program: 1, resource: 768 });
  w.step(240);
  assert.ok(w.count(MAT.GROWTH_APEX) > 2);
  assert.ok(w.count(MAT.VESSEL) > 20);
  let junctions = 0, carrying = 0;
  for (let i = 0; i < w.size; i++) if (w.material[i] === MAT.VESSEL) {
    const ports = vesselPorts(w, i);
    if ((ports & (ports - 1)) !== 0) junctions++;
    if (w.signal[i] > 0) carrying++;
  }
  assert.ok(junctions > 1);
  assert.ok(carrying > 10);
  assert.equal(w.measure().resource + w.morphogenesisStats.resourceSpent, 768);
  assert.ok(w.audit().ok);
});

test('foraging has a local food cue and cannot see through distant obstacles', () => {
  const w = createWorld({ width: 24, height: 24 });
  w.setCell(10, 10, MAT.GROWTH_APEX, { orientation: 1, program: 2, resource: 48 });
  w.setCell(10, 8, MAT.NUTRIENT, { resource: 64 });
  w.step();
  assert.equal(w.material[w.index(10, 9)], MAT.GROWTH_APEX);
  assert.equal(w.material[w.index(11, 10)], MAT.EMPTY);
  assert.equal(w.orientation[w.index(10, 10)], 0);
  assert.ok(w.audit().ok);
});

test('growth contention creates one child and charges only its successful parent', () => {
  const w = createWorld({ width: 12, height: 12 });
  w.setCell(4, 5, MAT.GROWTH_APEX, { orientation: 1, resource: 12 });
  w.setCell(6, 5, MAT.GROWTH_APEX, { orientation: 3, resource: 12 });
  w.step();
  assert.equal(w.count(MAT.VESSEL), 1);
  assert.equal(w.count(MAT.GROWTH_APEX), 2);
  assert.equal(w.measure().resource, 12);
  assert.equal(w.morphogenesisStats.growthCells, 1);
  assert.ok(w.audit().ok);
});

test('a six-cell destroyed pathway loses functionality and an intact resource-funded template rail restores it', () => {
  const w = repairFixture();
  w.step(60);
  assert.ok(w.signal[w.index(32, 7)] > 128);
  for (let x = 12; x <= 17; x++) w.clearCell(x, 7);
  w.step(60);
  assert.equal(w.signal[w.index(32, 7)], 0);
  assert.equal(w.morphogenesisStats.repairCells, 0);
  for (let x = 12; x <= 17; x++) w.transform(w.index(x, 8), MAT.SCAFFOLD, { resource: 8 }, 'repair-supply');
  w.step(60);
  assert.ok(w.signal[w.index(32, 7)] > 128);
  assert.equal(w.morphogenesisStats.repairCells, 6);
  assert.equal(w.morphogenesisStats.resourceSpent, 48);
  assert.equal(w.measure().resource, 0);
  assert.ok(w.audit().ok);
});

test('destroying structural memory or withholding resource prevents wide-gap recovery', () => {
  for (const options of [{ resource: 0 }, { resource: 8, missingRail: true }]) {
    const w = repairFixture(options);
    for (let x = 12; x <= 17; x++) w.clearCell(x, 7);
    w.step(120);
    assert.equal(w.signal[w.index(32, 7)], 0);
    assert.equal(w.morphogenesisStats.repairCells, 0);
    assert.ok(w.audit().ok);
  }
});

test('two incompatible physical templates refuse ambiguous reconstruction without spending resource', () => {
  const w = createWorld({ width: 16, height: 16 });
  w.setCell(8, 7, MAT.SCAFFOLD, { orientation: 2, state: MAT.WIRE, program: 1, resource: 8 });
  w.setCell(8, 9, MAT.SCAFFOLD, { orientation: 0, state: MAT.WIRE, program: 0, resource: 8 });
  w.step(12);
  assert.equal(w.material[w.index(8, 8)], MAT.EMPTY);
  assert.equal(w.measure().resource, 16);
  assert.equal(w.morphogenesisStats.repairCells, 0);
  assert.ok(w.morphogenesisStats.ambiguousRepairs > 0);
  assert.ok(w.audit().ok);
});

test('template range, material allowlist, inhibitor and world edge bound reconstruction', () => {
  const w = createWorld({ width: 16, height: 16 });
  w.setCell(0, 0, MAT.SCAFFOLD, { orientation: 0, resource: 8 });
  w.setCell(4, 8, MAT.SCAFFOLD, { orientation: 0, state: MAT.PUMP, resource: 8 });
  w.setCell(8, 8, MAT.SCAFFOLD, { orientation: 0, program: 255, resource: 8 });
  w.setCell(12, 8, MAT.SCAFFOLD, { orientation: 0, state: MAT.WIRE, resource: 8 });
  w.setCell(12, 6, MAT.INHIBITOR);
  w.step(24);
  assert.equal(w.morphogenesisStats.repairCells, 0);
  assert.equal(w.measure().resource, 32);
  assert.equal(scaffoldTemplate(w, w.index(4, 8)), null);
  assert.ok(w.audit().ok);
});

test('competing collectors acquire a nutrient once, including a one-unit remainder', () => {
  const w = createWorld({ width: 8, height: 8 });
  w.setCell(3, 3, MAT.NUTRIENT, { resource: 1 });
  w.setCell(2, 3, MAT.VESSEL, { orientation: 3 });
  w.setCell(4, 3, MAT.VESSEL, { orientation: 1 });
  w.step(4);
  assert.equal(w.measure().resource, 1);
  assert.equal(w.morphogenesisStats.harvested, 1);
  assert.equal(w.count(MAT.NUTRIENT), 0);
  assert.ok(w.audit().ok);
});

test('capacity-bounded vascular junctions preserve every resource unit under contention', () => {
  const w = createWorld({ width: 16, height: 16 });
  w.setCell(7, 7, MAT.VESSEL, { resource: 65535, program: 15 });
  for (const [x, y, orientation] of [[7, 6, 2], [8, 7, 3], [7, 8, 0], [6, 7, 1]]) {
    w.setCell(x, y, MAT.VESSEL, { orientation, resource: 65534 });
  }
  const inventory = w.measure().resource;
  w.step(120);
  assert.equal(w.measure().resource, inventory);
  assert.ok(w.audit().ok);
});

test('growth and reconstruction preserve exact continuation and sleeping/reference trajectories', () => {
  const a = createWorld({ width: 80, height: 56, seed: 887, sleeping: true });
  a.setCell(8, 28, MAT.GROWTH_APEX, { orientation: 1, program: 1, resource: 2048 });
  a.setCell(8, 27, MAT.NUTRIENT, { resource: 128 });
  const b = decodeWorld(encodeWorld(a), { sleeping: false }).world;
  a.step(80); b.step(80);
  const resumed = decodeWorld(encodeWorld(a)).world;
  for (let t = 0; t < 240; t++) {
    a.step(); b.step(); resumed.step();
    if (t % 40 === 0) {
      assert.equal(a.hash(), b.hash());
      assert.equal(a.hash(), resumed.hash());
    }
  }
  assert.ok(a.audit().ok && b.audit().ok && resumed.audit().ok);
  assert.ok(a.morphogenesisStats.maxGeneration <= MORPHOGENESIS.maxGeneration);
});
