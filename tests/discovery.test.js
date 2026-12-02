import test from 'node:test';
import assert from 'node:assert/strict';
import { createGenome, validateGenome, mutateGenome, instantiateGenome, candidateBlueprint,
  evaluateGenome, runDiscovery, validateDiscoveryCheckpoint, discoveryElites, discoveryHash } from '../src/discovery/index.js';
import { decodeWorld } from '../src/io/world-format.js';

const config = { id: 'material-qdd-test', seed: 819, domains: ['lift', 'tissue'], candidates: 6,
  ticks: 48, sampleEvery: 12, batchTicks: 4, bins: 4 };

test('genome mutation preserves finite budgets and bounded local programs', () => {
  for (const domain of ['lift', 'tissue']) {
    const parent = createGenome(domain, 12), before = structuredClone(parent);
    let candidate = parent;
    for (let seed = 1; seed <= 80; seed++) {
      const a = mutateGenome(candidate, seed, { mutations: 8 }), b = mutateGenome(candidate, seed, { mutations: 8 });
      assert.deepEqual(a, b); candidate = a.genome; validateGenome(candidate);
      const field = domain === 'lift' ? 'energy' : 'resource';
      assert.equal(candidate.genes[field].reduce((x, y) => x + y), domain === 'lift' ? 192 : 768);
      if (domain === 'lift') assert.ok(candidate.genes.programs.every(program => program.code.length >= 1 && program.code.length <= 8));
    }
    assert.deepEqual(parent, before);
  }
});

test('finite-energy lift performs causal material work and conserves water', async () => {
  const result = await evaluateGenome(createGenome('lift', 11), { ticks: 160 });
  assert.equal(result.status, 'complete');
  assert.equal(result.controls.intact.elevatedWater, 6);
  assert.equal(result.controls['no-energy'].elevatedWater, 0);
  assert.equal(result.controls['no-actuation'].elevatedWater, 0);
  assert.equal(result.controls['blind-sensors'].elevatedWater, 0);
  assert.equal(result.controls.intact.energySpent, 192);
  assert.equal(result.controls.intact.actuatorMoves * 8, result.controls.intact.energySpent);
  assert.ok(result.causal.energyDependent && result.causal.actuationDependent && result.causal.sensorDependent);
  for (const control of Object.values(result.controls)) assert.equal(control.totalWater, 159);
});

test('resource distribution changes constructed functional reach without adding matter for free', async () => {
  const balanced = createGenome('tissue', 11), focused = structuredClone(balanced);
  focused.genes.resource = [768, 0, 0];
  const first = await evaluateGenome(balanced, { ticks: 240 });
  const second = await evaluateGenome(focused, { ticks: 240 });
  assert.equal(first.controls.intact.reachedTargets, 0);
  assert.equal(second.controls.intact.reachedTargets, 1);
  assert.equal(second.controls['no-resource'].growthCells, 0);
  assert.equal(second.controls['no-growth'].growthCells, 0);
  assert.equal(second.controls.intact.resourceSpent, second.controls.intact.growthCells * 12);
  assert.equal(second.controls.intact.resourceSpent + second.controls.intact.remainingResource, 768);
  assert.ok(second.quality > first.quality);
});

test('same campaign produces identical worlds, causal controls and parentage', async () => {
  const first = await runDiscovery(config), second = await runDiscovery(config);
  assert.deepEqual(first, second);
  assert.equal(first.status, 'complete');
  assert.equal(first.summary.domains.lift.evaluated, 3);
  assert.equal(first.summary.domains.tissue.evaluated, 3);
  for (const result of first.results) assert.equal(result.status, 'ok');
  assert.ok(discoveryElites(first).length > 0);
});

test('mid-candidate cancellation resumes all control worlds and observation counters exactly', async () => {
  let batches = 0;
  const partial = await runDiscovery(config, { shouldStop: () => batches >= 15, onProgress: () => batches++ });
  assert.equal(partial.status, 'paused'); assert.ok(partial.pending.evaluation.tick > 0);
  assert.ok(partial.pending.evaluation.scenarios.length >= 3);
  const resumed = await runDiscovery(JSON.parse(JSON.stringify(partial)));
  assert.deepEqual(resumed, await runDiscovery(config));
});

test('boundary resume preserves family archives and configuration identity', async () => {
  const partial = await runDiscovery(config, { maxEvaluations: 2 });
  assert.equal(partial.nextIndex, 2); assert.equal(partial.pending, null);
  assert.deepEqual(await runDiscovery(partial), await runDiscovery(config));
  const changed = structuredClone(partial); changed.config.ticks++;
  assert.throws(() => validateDiscoveryCheckpoint(changed));
  const edited = structuredClone(partial); edited.results[0].genome.seed++;
  assert.throws(() => validateDiscoveryCheckpoint(edited));
});

test('exported discovery blueprint is an ordinary independently executable saved world', () => {
  const genome = createGenome('lift', 11), document = candidateBlueprint(genome);
  const exported = decodeWorld(document).world, reference = instantiateGenome(genome);
  assert.equal(exported.hash(), reference.hash());
  exported.step(80); reference.step(80);
  assert.equal(exported.hash(), reference.hash()); assert.ok(exported.audit().ok && exported.energyAudit().ok);
});

test('malformed budgets and oversized programs are rejected before world allocation', () => {
  const budget = createGenome('lift', 1); budget.genes.energy[0]++;
  assert.throws(() => instantiateGenome(budget));
  const tape = createGenome('lift', 1); tape.genes.programs[0].code = Array.from({ length: 9 }, () => ({ op: 'pump' }));
  assert.throws(() => instantiateGenome(tape));
  const forged = createGenome('tissue', 1); forged.genes.resource[0] = -1;
  assert.throws(() => instantiateGenome(forged));
});

test('directed vascular transport restores functional growth with the identical finite inventory', async () => {
  const tissue = await evaluateGenome(createGenome('tissue', 11), { ticks: 180 });
  const vascular = await evaluateGenome(createGenome('vascular', 11), { ticks: 180 });
  assert.equal(tissue.controls.intact.reachedTargets, 0);
  assert.equal(vascular.controls.intact.reachedTargets, 2);
  assert.ok(vascular.controls.intact.growthCells > tissue.controls.intact.growthCells);
  assert.equal(vascular.controls.intact.resourceSpent, vascular.controls.intact.growthCells * 12);
  assert.equal(vascular.controls.intact.resourceSpent + vascular.controls.intact.remainingResource, 768);
  assert.equal(vascular.controls['no-resource'].growthCells, 0);
});

test('multi-site damage removes function and finite local templates restore it causally', async () => {
  const genome = createGenome('repair', 11);
  genome.genes.locations = [12, 13, 14, 22, 23, 24, 26, 29];
  const result = await evaluateGenome(genome, { ticks: 120 });
  assert.equal(result.controls.intact.restoredTargets, 6);
  assert.equal(result.controls.intact.resourceSpent, 48);
  assert.equal(result.controls.intact.outputSignal, 255);
  assert.equal(result.controls['no-resource'].outputSignal, 0);
  assert.equal(result.controls['no-template'].outputSignal, 0);
  assert.equal(result.controls.undamaged.outputSignal, 255);
  assert.ok(result.controls.intact.firstOutageTick < result.controls.intact.sustainedRecoveryTick);
  assert.equal(result.interventions.length, 3);
  assert.ok(result.interventions.every(event => event.beforeHash !== event.afterHash));
  const shifted = await evaluateGenome(genome, { ticks: 120, damageTargets: [13, 14, 15, 23, 24, 25] });
  assert.equal(shifted.controls.intact.outputSignal, 0, 'untemplated damage is an explicit unsuccessful holdout');
});

test('repair-domain pause across the damage boundary preserves interventions and outage history', async () => {
  const input = { id: 'repair-replay', seed: 71, domains: ['repair'], candidates: 3, ticks: 100, sampleEvery: 10, batchTicks: 2 };
  let batches = 0;
  const partial = await runDiscovery(input, { onProgress: () => batches++, shouldStop: () => batches >= 27 });
  assert.equal(partial.pending.evaluation.tick, 54);
  assert.equal(partial.pending.evaluation.interventions.length, 3);
  assert.deepEqual(await runDiscovery(JSON.parse(JSON.stringify(partial))), await runDiscovery(input));
});

test('repair blueprint mutation keeps physical sites unique and budgets bounded', () => {
  let genome = createGenome('repair', 55);
  for (let seed = 1; seed < 100; seed++) {
    genome = mutateGenome(genome, seed, { mutations: 8 }).genome;
    assert.equal(new Set(genome.genes.locations.map((x, index) => `${x}:${genome.genes.sides[index]}`)).size, 8);
    assert.equal(genome.genes.resource.reduce((a, b) => a + b), 96);
    validateGenome(genome);
  }
});

test('tournament refinement preserves cross-campaign founder lineage and exact continuation', async () => {
  const base = createGenome('repair', 71);
  const input = { id: 'refinement-replay', seed: 72, domains: ['repair'], candidates: 4, ticks: 80,
    parentSelection: 'tournament', bases: [base], baseLineage: { [discoveryHash(base)]: { campaign: 'prior-study', candidate: 'prior-study-0007' } } };
  const partial = await runDiscovery(input, { maxEvaluations: 2 });
  const full = await runDiscovery(input);
  assert.equal(full.results[0].parent, 'prior-study-0007');
  assert.equal(full.results[0].generation, 'reseeded-archive-founder');
  assert.deepEqual(await runDiscovery(partial), full);
});

test('archive admission reconstructs replacements and rejects edited functional evidence', async () => {
  const report = await runDiscovery(config);
  assert.ok(report.archiveHistory.length > 0);
  const edits = [
    copy => { delete copy.archive[Object.keys(copy.archive)[0]]; },
    copy => copy.archiveHistory.pop(),
    copy => copy.archiveHistory[0].quality++,
    copy => { copy.results[0].archiveAccepted = !copy.results[0].archiveAccepted; },
    copy => { copy.results[1].id = copy.results[0].id; },
    copy => { const descriptors = copy.results[0].descriptors; const key = Object.keys(descriptors)[0]; descriptors.unknown = descriptors[key]; delete descriptors[key]; },
    copy => { delete copy.results[0].controls['no-energy']; },
    copy => { copy.results[0].samples = []; },
  ];
  for (const edit of edits) { const copy = structuredClone(report); edit(copy); assert.throws(() => validateDiscoveryCheckpoint(copy)); }
  const sort = value => Array.isArray(value) ? value.map(sort) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sort(value[key])])) : value;
  assert.doesNotThrow(() => validateDiscoveryCheckpoint(sort(report)));
});

test('pending candidate cannot switch physics, programs or its initial inventory', async () => {
  let batches = 0;
  const report = await runDiscovery(config, { shouldStop: () => batches >= 3, onProgress: () => batches++ });
  for (const edit of [
    copy => { const doc = copy.pending.evaluation.snapshots.intact; doc.energyMode = 'ideal'; doc.runs.forEach(run => run.pop()); },
    copy => { copy.pending.evaluation.snapshots.intact.programs[0].code[0] = { op: 'constant', reg: 'a', value: 99 }; },
    copy => copy.pending.evaluation.trackers.intact.initialResource++,
    copy => { copy.pending.evaluation.trackers.intact.instructions = -1; },
  ]) { const copy = structuredClone(report); edit(copy); assert.throws(() => validateDiscoveryCheckpoint(copy)); }
});

test('single-genome replay ignores unrelated search founders', async () => {
  const genome = createGenome('lift', 11), options = { ticks: 80, bases: [createGenome('tissue', 12)] };
  assert.deepEqual(await evaluateGenome(genome, options), await evaluateGenome(genome, { ticks: 80 }));
});
