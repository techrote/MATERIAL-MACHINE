import { MAT } from '../engine.js';
import { encodeWorld } from '../io/world-format.js';
import { createRepairLab, selectRepairLesions, REPAIR_LAB_CONDITIONS } from './repair-lab.js';

/** Owner-facing authored interventions using ordinary replay inputs. */
export function createRepairScenario({ shape = 'meander', geometry = 'corners', count = 8,
  seed = 1, condition = 'funded' } = {}) {
  if (!REPAIR_LAB_CONDITIONS.includes(condition)) throw new TypeError('Unknown repair condition');
  const { world, layout } = createRepairLab({ shape, seed });
  const indices = selectRepairLesions(layout, { seed, count, geometry });
  const damaged = new Set(indices);
  const damageTick = layout.path.length + 4;
  const supplyTick = damageTick * 2;
  const endTick = supplyTick + layout.path.length + 32;
  const reserve = condition === 'starved' ? 0 : condition === 'underfunded' ? 4 : 8;
  const events = [];
  for (const n of indices) {
    const p = layout.path[n], template = layout.templates[n];
    events.push({ tick: damageTick, op: 'erase', x: p.x, y: p.y });
    if (condition === 'template-loss') events.push({ tick: damageTick, op: 'erase', x: template.x, y: template.y });
    if (condition === 'misoriented') events.push({ tick: damageTick, op: 'paint', x: template.x, y: template.y,
      material: MAT.SCAFFOLD, props: { orientation: template.orientation,
        program: (p.orientation + 2) & 3, state: MAT.WIRE, resource: 0 } });
  }
  for (let n = 0; n < layout.templates.length; n++) {
    if (condition === 'template-loss' && damaged.has(n)) continue;
    const t = layout.templates[n];
    events.push({ tick: supplyTick, op: 'paint', x: t.x, y: t.y, material: MAT.SCAFFOLD,
      props: { orientation: t.orientation, program: condition === 'misoriented' && damaged.has(n)
        ? (t.target.orientation + 2) & 3 : t.target.orientation, state: MAT.WIRE, resource: reserve } });
  }
  if (condition === 'template-loss') events.push({ tick: supplyTick, op: 'paint', ...layout.input,
    material: MAT.NUTRIENT, props: { resource: indices.length * reserve } });
  events.push({ tick: supplyTick, op: 'paint', ...layout.payload, material: MAT.NUTRIENT, props: { resource: 0 } });
  if (condition === 'unpowered') events.push({ tick: supplyTick, op: 'charge', ...layout.pump, energy: 0 });
  return buildDescriptor(world, layout, indices, events, { shape, geometry, count, seed, condition },
    { damageTick, supplyTick, endTick, reserve });
}

function buildDescriptor(world, layout, indices, events, options, timing) {
  const { shape, geometry, count, condition } = options;
  const { damageTick, supplyTick, endTick, reserve } = timing;
  const name = `Bent-path repair: ${shape} / ${condition}`;
  return {
    schema: 'material-machine/repair-scenario', version: 1,
    id: `repair-${shape}-${geometry}-${count}-${condition}`, name,
    classification: condition === 'funded' ? 'PROMOTE' : 'LAB',
    description: 'Surviving local templates rebuild a damaged directed path; signal and finite-powered payload transport are observed separately.',
    options, layout, lesionIndices: indices,
    lesions: indices.map(i => ({ ...layout.path[i], template: layout.templates[i] })),
    initialBlueprint: encodeWorld(world, { kind: 'blueprint', name: `${name}: intact blueprint` }),
    replay: { schema: 'material-machine/replay', version: 2,
      initial: encodeWorld(world, { name: `${name}: intact start` }), events, endTick },
    groups: [
      { id: 'damage', tick: damageTick, label: 'Apply damage', advanceLabel: 'Advance to damage',
        description: 'Remove selected wire sites after intact communication has propagated.',
        events: events.filter(event => event.tick === damageTick) },
      { id: 'resupply', tick: supplyTick, label: 'Supply repair budget', advanceLabel: 'Advance to resupply',
        description: 'After the broken path loses its output, add the selected local resource endowment and a physical payload.',
        events: events.filter(event => event.tick === supplyTick) },
    ],
    phases: [
      { id: 'intact', startTick: 0, endTick: damageTick, label: 'Establish intact communication' },
      { id: 'damaged', startTick: damageTick, endTick: supplyTick, label: 'Remove material and verify lost output' },
      { id: 'recovery', startTick: supplyTick, endTick, label: 'Supply bounded resources and observe recovery' },
    ],
    expected: {
      resourceEndowment: layout.templates.length * reserve,
      rebuiltSites: ['funded', 'misoriented', 'unpowered'].includes(condition) ? indices.length : 0,
      signalRecovered: condition === 'funded' || condition === 'unpowered',
      physicalOutput: condition === 'funded', repairCostPerSite: 8, energyCostPerTransfer: 8,
      boundary: 'The adjacent physical template must survive. Replacing matter does not by itself restore orientation or function.',
    },
  };
}

/** Read-only observations: this never repairs, powers or moves material. */
export function observeRepairScenario(world, scenario) {
  const { layout, lesionIndices } = scenario;
  const endpoint = layout.path.at(-1);
  const missingSites = lesionIndices.filter(n => {
    const p = layout.path[n];
    return world.material[world.index(p.x, p.y)] !== MAT.WIRE;
  }).length;
  const correctlyOrientedSites = lesionIndices.filter(n => {
    const p = layout.path[n], index = world.index(p.x, p.y);
    return world.material[index] === MAT.WIRE && world.orientation[index] === p.orientation;
  }).length;
  const outputSignal = world.signal[world.index(endpoint.x, endpoint.y)];
  return { tick: world.tickCount,
    phase: scenario.phases.find(p => world.tickCount >= p.startTick && world.tickCount < p.endTick)?.id ?? 'complete',
    missingSites, correctlyOrientedSites, outputSignal, signalRecovered: outputSignal >= 128,
    physicalOutput: world.material[world.index(layout.output.x, layout.output.y)] === MAT.NUTRIENT,
    remainingResource: world.measure().resource, storedEnergy: world.energyAudit().stored,
    audit: world.audit().ok };
}
