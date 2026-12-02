import { MAT } from '../core/materials.js';

/** Model energy tokens, not calibrated joules and not information amplitude. */
export const ENERGY = Object.freeze({
  capacity: 65535, tokensPerResource: 16, harvestPerTick: 8,
  maxTransferPerBond: 16, pumpCost: 8, pistonCost: 4, conveyorCost: 4, sorterCost: 8,
});

const CONDUCTORS = new Set([
  MAT.BATTERY, MAT.POWER_BUS, MAT.GENERATOR, MAT.PUMP, MAT.PISTON,
  MAT.CONVEYOR, MAT.HEATER, MAT.COOLER, MAT.PROGRAM, MAT.SORTER,
  MAT.SHUTTLE,
]);
export const conductsEnergy = material => CONDUCTORS.has(material);

/**
 * Local conversion and conservative power transport run after kernel physics
 * and before computation. Thermal work uses the preceding stored energy;
 * queued transport may use energy delivered in this phase.
 */
export function createEnergySystem() {
  let delta;
  return {
    id: 'energy',
    scratchBytes: () => delta?.byteLength ?? 0,
    step(world) {
      if (!world.energy) return;
      if (delta?.length !== world.size) delta = new Int32Array(world.size);
      const generators = [];
      const claims = new Map();
      world.forEachActiveCell(i => {
        if (world.material[i] !== MAT.GENERATOR) return;
        generators.push(i);
        if (world.resource[i] >= 65535) return;
        const start = world.random(i, 0x454e5247) & 3;
        for (let d = 0; d < 4; d++) {
          const target = world.neighbor(i, (start + d) & 3);
          if (target < 0 || world.material[target] !== MAT.NUTRIENT || world.resource[target] === 0) continue;
          const priority = world.random(i, target ^ 0x4655454c);
          const previous = claims.get(target);
          if (!previous || priority < previous.priority || (priority === previous.priority && i < previous.source)) {
            claims.set(target, { source: i, priority });
          }
          break;
        }
      });
      for (const [target, { source }] of claims) {
        const amount = Math.min(ENERGY.harvestPerTick, world.resource[target], 65535 - world.resource[source]);
        world.resource[source] += amount;
        world.resource[target] -= amount;
        world.markChanged(source);
        world.markChanged(target);
        if (world.resource[target] === 0) world.transform(target, MAT.EMPTY,
          { signal: 0, state: 0, orientation: 0, program: 0 }, 'generator-fuel-uptake');
      }
      let converted = 0;
      for (const i of generators) {
        if (world.resource[i] === 0 || world.energy[i] > ENERGY.capacity - ENERGY.tokensPerResource) continue;
        world.resource[i]--;
        world.energy[i] += ENERGY.tokensPerResource;
        world._energyExpected += ENERGY.tokensPerResource;
        world.energyStats.converted += ENERGY.tokensPerResource;
        world.energyStats.resourceConsumed++;
        world.account('resource-energy-conversion', { resource: -1 });
        world.markChanged(i);
        converted += ENERGY.tokensPerResource;
      }
      const touched = new Set();
      let pairs = 0;
      const transfer = (a, b) => {
        if (b < 0 || !conductsEnergy(world.material[b])) return;
        const flow = Math.max(-ENERGY.maxTransferPerBond, Math.min(ENERGY.maxTransferPerBond,
          Math.trunc((world.energy[a] - world.energy[b]) / 4)));
        if (flow === 0) return;
        delta[a] -= flow;
        delta[b] += flow;
        touched.add(a);
        touched.add(b);
        world.energyStats.transported += Math.abs(flow);
        pairs++;
      };
      world.forEachActiveCell(i => {
        if (!conductsEnergy(world.material[i])) return;
        transfer(i, world.neighbor(i, 1));
        transfer(i, world.neighbor(i, 2));
        for (const direction of [0, 3]) {
          const other = world.neighbor(i, direction);
          if (other >= 0 && !world._workChunks[world._cellChunk[other]]) transfer(i, other);
        }
      });
      for (const i of touched) {
        if (delta[i] !== 0) {
          world.energy[i] += delta[i];
          world.markChanged(i);
        }
        delta[i] = 0;
      }
      world.metrics.energyPairs = pairs;
      world.metrics.energyConverted = converted;
    },
  };
}

export function installEnergy(world) {
  if (world.energy) world.addSystem(createEnergySystem());
  return world;
}
