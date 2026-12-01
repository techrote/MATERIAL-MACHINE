import { MAT } from '../core/materials.js';
import { ACTIVE, MORPHOLOGY } from '../materials/active.js';

function boundary(world) {
  for (let x = 0; x < world.width; x++) {
    world.setCell(x, 0, MAT.WALL);
    world.setCell(x, world.height - 1, MAT.WALL);
  }
  for (let y = 1; y < world.height - 1; y++) {
    world.setCell(0, y, MAT.WALL);
    world.setCell(world.width - 1, y, MAT.WALL);
  }
}

function count(world, material) {
  let total = 0;
  for (let i = 0; i < world.size; i++) if (world.material[i] === material) total++;
  return total;
}

function resourceTotal(world) {
  let total = 0;
  for (const amount of world.resource) total += amount;
  return total;
}

function population(world) {
  return {
    roots: count(world, MAT.ROOT),
    tissue: count(world, MAT.TISSUE),
    tips: count(world, MAT.TIP),
    nutrients: count(world, MAT.NUTRIENT),
    remainingResource: resourceTotal(world),
    growthCells: world.activeStats.growthCells,
    repairCells: world.activeStats.repairCells,
    harvestedResource: world.activeStats.harvestedResource,
    spentResource: world.activeStats.resourceSpent,
    maxGeneration: world.activeStats.maxGeneration,
  };
}

export const organismExperiments = [
  {
    id: 'artificial-organism',
    name: 'Artificial organism · bounded branching',
    description: 'A seed acquires neighboring nutrients, germinates, transports integer resources and differentiates into a branching material structure. Expansion stops when resource, space or the generation bound is exhausted.',
    width: 80, height: 56, seed: 12012026, ticks: 360,
    annotations: [
      { x: 3, y: 3, text: 'Finite reserve + nutrients → local transport → branching tissue' },
      { x: 3, y: 6, text: 'New cell: 12 resource. One-cell repair: 8 resource.' },
      { x: 44, y: 48, text: 'Seed/root and nutrient supply' },
    ],
    actions: [
      { id: 'cut-stem', label: 'Cut one trunk cell', kind: 'erase', x: 40, y: 46, width: 1, height: 1 },
      { id: 'wide-cut', label: 'Cut two trunk cells', kind: 'erase', x: 40, y: 44, width: 1, height: 2 },
      { id: 'feed-root', label: 'Add finite root nutrient', kind: 'paint', x: 39, y: 49, width: 1, height: 1, material: MAT.NUTRIENT, props: { resource: 128 } },
    ],
    setup(world) {
      boundary(world);
      world.setCell(40, 49, MAT.SEED, { resource: 3072, orientation: 0, program: MORPHOLOGY.BRANCHING });
      world.setCell(39, 49, MAT.NUTRIENT, { resource: 64 });
      world.setCell(41, 49, MAT.NUTRIENT, { resource: 64 });
      world.setCell(40, 50, MAT.NUTRIENT, { resource: 64 });
      // A small pre-existing shell gives the organism a physical boundary.
      for (let x = 35; x <= 45; x++) world.setCell(x, 52, MAT.SHELL);
    },
    measure: population,
    success(m) {
      return m.roots === 1 && m.tissue >= 50 && m.tips >= 8
        && m.harvestedResource > 0 && m.spentResource > 0
        && m.remainingResource + m.spentResource === 3264
        && m.maxGeneration <= ACTIVE.maxGeneration;
    },
  },
  {
    id: 'resource-filament',
    name: 'Resource-fed filament',
    description: 'A root feeds a directed growth tip. Every new cell costs twelve resource units; differentiated tissue conducts both resource and information.',
    width: 48, height: 48, seed: 4242, ticks: 360,
    annotations: [
      { x: 3, y: 3, text: 'A growth front spends only resource which reaches it.' },
      { x: 27, y: 41, text: 'Root-fed local transport' },
    ],
    actions: [
      { id: 'cut-filament', label: 'Cut filament', kind: 'erase', x: 24, y: 38, width: 1, height: 1 },
      { id: 'feed-root', label: 'Supply root nutrient', kind: 'paint', x: 23, y: 42, width: 1, height: 1, material: MAT.NUTRIENT, props: { resource: 128 } },
    ],
    setup(world) {
      boundary(world);
      world.setCell(24, 42, MAT.ROOT, { resource: 128 });
      world.setCell(24, 41, MAT.TIP, { resource: 128, orientation: 0, program: MORPHOLOGY.FILAMENT });
      world.setCell(23, 42, MAT.NUTRIENT, { resource: 64 });
      world.setCell(25, 42, MAT.NUTRIENT, { resource: 64 });
    },
    measure: population,
    success(m) {
      return m.roots === 1 && m.tissue >= 8 && m.tips === 1
        && m.remainingResource + m.spentResource === 384;
    },
  },
  {
    id: 'living-wire-repair',
    name: 'Living circuit · local repair',
    description: 'A missing cell breaks a directed living signal channel. Aligned neighboring tissue spends finite stored resource to reconstruct the gap; signal then traverses the repaired matter.',
    width: 48, height: 24, seed: 816, ticks: 80,
    annotations: [
      { x: 3, y: 3, text: 'A damaged path repairs only with local resource.' },
      { x: 17, y: 16, text: 'One-cell repair region' },
      { x: 32, y: 9, text: 'Signal output' },
    ],
    actions: [
      { id: 'cut-channel', label: 'Cut one living cell', kind: 'erase', x: 20, y: 12, width: 1, height: 1 },
      { id: 'wide-cut', label: 'Cut a two-cell gap', kind: 'erase', x: 20, y: 12, width: 2, height: 1 },
      { id: 'feed-channel', label: 'Add root with reserve', kind: 'paint', x: 19, y: 11, width: 1, height: 1, material: MAT.ROOT, props: { resource: 64 } },
    ],
    setup(world) {
      boundary(world);
      world.setCell(5, 12, MAT.SOURCE, { state: 1, orientation: 1 });
      for (let x = 6; x <= 35; x++) {
        if (x !== 20) world.setCell(x, 12, MAT.TISSUE, { resource: 16, orientation: 1 });
      }
      world.setCell(36, 12, MAT.WIRE, { orientation: 1 });
    },
    measure(world) {
      return {
        ...population(world),
        gapMaterial: world.material[world.index(20, 12)],
        outputSignal: world.signal[world.index(36, 12)],
      };
    },
    success(m) {
      return m.repairCells === 1 && m.gapMaterial === MAT.TISSUE && m.outputSignal >= 128
        && m.spentResource === ACTIVE.repairCost
        && m.remainingResource + m.spentResource === 29 * 16;
    },
  },
  {
    id: 'morphogenesis-inhibition',
    name: 'Local growth inhibition',
    description: 'Matched resource-loaded tips share one rule. A neighboring inhibitory material blocks one growth front while the other extends, without spending the blocked tip’s resources.',
    width: 48, height: 36, seed: 2203, ticks: 120,
    annotations: [
      { x: 3, y: 3, text: 'Same genome and resource; different local neighborhood.' },
      { x: 8, y: 31, text: 'Inhibited' },
      { x: 31, y: 31, text: 'Control' },
    ],
    actions: [
      { id: 'remove-inhibition', label: 'Remove inhibitor', kind: 'erase', x: 15, y: 28, width: 1, height: 1 },
      { id: 'restore-inhibition', label: 'Restore inhibitor', kind: 'paint', x: 15, y: 28, width: 1, height: 1, material: MAT.INHIBITOR },
    ],
    setup(world) {
      boundary(world);
      world.setCell(14, 29, MAT.TIP, { orientation: 0, resource: 120 });
      world.setCell(15, 28, MAT.INHIBITOR);
      world.setCell(34, 29, MAT.TIP, { orientation: 0, resource: 120 });
    },
    measure(world) {
      return {
        ...population(world),
        inhibitedCell: world.material[world.index(14, 29)],
        inhibitedResource: world.resource[world.index(14, 29)],
        inhibitedFront: world.material[world.index(14, 28)],
      };
    },
    success(m) {
      return m.inhibitedCell === MAT.TIP && m.inhibitedResource === 120
        && m.inhibitedFront === MAT.EMPTY && m.growthCells >= 4
        && m.remainingResource + m.spentResource === 240;
    },
  },
  {
    id: 'starvation-control',
    name: 'Starvation · negative control',
    description: 'A tip without resources remains dormant. This is a deliberately unsuccessful growth regime, proving that a growth programme alone does not create biomass.',
    width: 32, height: 24, seed: 99, ticks: 240,
    annotations: [
      { x: 2, y: 3, text: 'Zero resource: no growth.' },
      { x: 2, y: 6, text: 'Add a funded root to test local reactivation.' },
    ],
    actions: [
      { id: 'feed-starved-tip', label: 'Add root with reserve', kind: 'paint', x: 16, y: 19, width: 1, height: 1, material: MAT.ROOT, props: { resource: 128 } },
    ],
    setup(world) {
      boundary(world);
      world.setCell(16, 18, MAT.TIP, { resource: 0, orientation: 0, program: MORPHOLOGY.BRANCHING });
    },
    measure: population,
    success(m) {
      return m.tips === 1 && m.tissue === 0 && m.growthCells === 0
        && m.remainingResource === 0 && m.spentResource === 0;
    },
  },
];
