import { MAT } from '../core/materials.js';

export const MORPHOGENESIS = Object.freeze({
  growthCost: 12, repairCost: 8, interval: 6, repairInterval: 4,
  terminalCost: 4,
  maxGeneration: 64, maxChildren: 2, transportRate: 8, harvestRate: 8,
});
export const VASCULAR_VARIANT = Object.freeze({ FILAMENT: 0, BRANCHING: 1, FORAGING: 2 });
const NEW_LIVING = new Set([MAT.VESSEL, MAT.GROWTH_APEX, MAT.SCAFFOLD]);
const ACCEPTS_RESOURCE = new Set([
  MAT.ROOT, MAT.TISSUE, MAT.TIP, MAT.SEED, MAT.REPAIR,
  MAT.VESSEL, MAT.GROWTH_APEX, MAT.SCAFFOLD, MAT.GENERATOR,
]);
const ROOT_DONORS = new Set([MAT.ROOT, MAT.REPAIR, MAT.TISSUE]);
const REPAIRABLE = new Set([MAT.TISSUE, MAT.WIRE, MAT.SPLITTER]);

export function vesselPorts(world, index) {
  const mask = world.program[index];
  return mask === 0 ? 1 << world.orientation[index] : mask <= 15 ? mask : 0;
}

export function scaffoldTemplate(world, index) {
  if (world.material[index] !== MAT.SCAFFOLD || !REPAIRABLE.has(world.state[index]) || world.program[index] > 3) return null;
  return { target: world.neighbor(index, world.orientation[index]),
    material: world.state[index], orientation: world.program[index] };
}

function inhibited(world, index) {
  for (let d = 0; d < 4; d++) {
    const n = world.neighbor(index, d);
    if (n >= 0 && world.material[n] === MAT.INHIBITOR) return true;
  }
  return false;
}

function foodCue(world, index) {
  if (index < 0) return -1;
  let score = 0;
  for (let d = 0; d < 4; d++) {
    const n = world.neighbor(index, d);
    if (n >= 0 && world.material[n] === MAT.NUTRIENT) score += world.resource[n];
  }
  return score;
}

function growthDirections(world, index, available) {
  const direction = world.orientation[index];
  const variant = world.program[index];
  if (variant === VASCULAR_VARIANT.FORAGING) {
    return [direction, (direction + 1) & 3, (direction + 3) & 3]
      .map((d, rank) => ({ d, rank, cue: foodCue(world, world.neighbor(index, d)) }))
      .sort((a, b) => b.cue - a.cue || a.rank - b.rank)
      .filter(({ d }) => {
        const target = world.neighbor(index, d);
        return target >= 0 && world.material[target] === MAT.EMPTY && !inhibited(world, target);
      }).slice(0, 1).map(({ d }) => d);
  }
  if (variant === VASCULAR_VARIANT.BRANCHING && world.state[index] % 4 === 3
    && available >= 2 * MORPHOGENESIS.growthCost) {
    return [direction, (direction + ((world.random(index, 0x56425241) & 1) ? 1 : 3)) & 3];
  }
  return [direction];
}

export function createMorphogenesisSystem() {
  let next;
  let delta;
  let available;
  let room;
  return {
    id: 'morphogenesis',
    scratchBytes: () => (next?.byteLength ?? 0) + (delta?.byteLength ?? 0)
      + (available?.byteLength ?? 0) + (room?.byteLength ?? 0),
    step(world) {
      const stats = world.morphogenesisStats ??= {
        processedCells: 0, harvested: 0, transported: 0, resourceSpent: 0,
        growthCells: 0, repairCells: 0, blockedGrowth: 0, ambiguousRepairs: 0,
        invalidTemplates: 0, maxGeneration: 0,
        terminalDifferentiations: 0,
      };
      stats.processedCells = 0;
      if (world.count(MAT.VESSEL) + world.count(MAT.GROWTH_APEX) + world.count(MAT.SCAFFOLD) === 0) return;
      if (next?.length !== world.size) {
        next = new Uint16Array(world.size);
        delta = new Int32Array(world.size);
        available = new Uint16Array(world.size);
        room = new Uint16Array(world.size);
      }
      const cells = [];
      const participants = new Set();
      world.forEachActiveCell(i => {
        if (!NEW_LIVING.has(world.material[i])) return;
        cells.push(i);
        participants.add(i);
        for (let d = 0; d < 4; d++) {
          const n = world.neighbor(i, d);
          if (n >= 0 && ACCEPTS_RESOURCE.has(world.material[n])) participants.add(n);
        }
      });
      stats.processedCells = cells.length;
      for (const i of participants) { next[i] = world.resource[i]; delta[i] = 0; }
      const changed = new Set();
      const harvest = new Map();
      for (const source of cells) {
        if (world.material[source] === MAT.SCAFFOLD || next[source] === 65535) continue;
        const start = world.random(source, 0x56415343) & 3;
        for (let d = 0; d < 4; d++) {
          const target = world.neighbor(source, (start + d) & 3);
          if (target < 0 || world.material[target] !== MAT.NUTRIENT || world.resource[target] === 0) continue;
          const priority = world.random(source, target ^ 0x56464f4f);
          const previous = harvest.get(target);
          if (!previous || priority < previous.priority || (priority === previous.priority && source < previous.source)) {
            harvest.set(target, { source, priority });
          }
          break;
        }
      }
      const depleted = [];
      for (const [target, { source }] of harvest) {
        next[target] = world.resource[target];
        const amount = Math.min(MORPHOGENESIS.harvestRate, next[target], 65535 - next[source]);
        next[target] -= amount;
        next[source] += amount;
        changed.add(target);
        changed.add(source);
        stats.harvested += amount;
        if (next[target] === 0) depleted.push(target);
      }
      for (const i of participants) { available[i] = next[i]; room[i] = 65535 - next[i]; }
      const transfers = new Map();
      const proposeTransfer = (source, target, cap = MORPHOGENESIS.transportRate) => {
        if (target < 0 || !ACCEPTS_RESOURCE.has(world.material[target]) || next[source] === 0) return;
        const key = source * world.size + target;
        if (!transfers.has(key)) transfers.set(key, { source, target, cap,
          priority: world.random(source, target ^ 0x5654524e) });
      };
      for (const source of cells) {
        if (world.material[source] === MAT.VESSEL) {
          const mask = vesselPorts(world, source);
          for (let d = 0; d < 4; d++) if (mask & (1 << d)) proposeTransfer(source, world.neighbor(source, d));
          const donor = world.neighbor(source, (world.orientation[source] + 2) & 3);
          if (donor >= 0 && ROOT_DONORS.has(world.material[donor])) proposeTransfer(donor, source);
        } else if (world.material[source] === MAT.SCAFFOLD) {
          for (const d of [1, 2]) {
            const target = world.neighbor(source, d);
            if (target < 0 || world.material[target] !== MAT.SCAFFOLD) continue;
            const flow = Math.trunc((next[source] - next[target]) / 4);
            if (flow > 0) proposeTransfer(source, target, Math.min(4, flow));
            if (flow < 0) proposeTransfer(target, source, Math.min(4, -flow));
          }
        }
      }
      for (const transfer of [...transfers.values()].sort((a, b) => a.priority - b.priority || a.source - b.source || a.target - b.target)) {
        const { source, target } = transfer;
        const amount = Math.min(transfer.cap, available[source], room[target]);
        if (amount === 0) continue;
        available[source] -= amount;
        room[target] -= amount;
        delta[source] -= amount;
        delta[target] += amount;
        changed.add(source);
        changed.add(target);
        stats.transported += amount;
      }
      for (const i of participants) next[i] += delta[i];
      this.construct(world, cells, next, changed, stats);
      for (const i of changed) if (world.resource[i] !== next[i]) {
        world.resource[i] = next[i];
        world.markChanged(i);
      }
      for (const target of depleted) world.transform(target, MAT.EMPTY,
        { signal: 0, state: 0, orientation: 0, program: 0 }, 'vascular-uptake');
    },
    construct(world, cells, next, changed, stats) {
      const actions = new Map();
      const ambiguous = new Set();
      let spent = 0;
      if (world.tickCount % MORPHOGENESIS.interval === 0) {
        for (const source of cells) {
          if (world.material[source] !== MAT.GROWTH_APEX || world.program[source] > VASCULAR_VARIANT.FORAGING
            || next[source] < MORPHOGENESIS.terminalCost) continue;
          const direction = world.orientation[source];
          const target = world.neighbor(source, direction);
          if (target < 0 || !REPAIRABLE.has(world.material[target]) || inhibited(world, source)) continue;
          next[source] -= MORPHOGENESIS.terminalCost;
          spent += MORPHOGENESIS.terminalCost;
          changed.add(source);
          world.transform(source, MAT.VESSEL, { program: 1 << direction }, 'vascular-terminal-differentiation');
          stats.terminalDifferentiations++;
        }
      }
      const choose = (candidate) => {
        const previous = actions.get(candidate.target);
        if (!previous || candidate.priority < previous.priority
          || (candidate.priority === previous.priority && candidate.source < previous.source)) {
          actions.set(candidate.target, candidate);
        }
      };
      if (world.tickCount % MORPHOGENESIS.repairInterval === 0) {
        for (const source of cells) {
          if (world.material[source] !== MAT.SCAFFOLD) continue;
          const template = scaffoldTemplate(world, source);
          if (!template) { stats.invalidTemplates++; continue; }
          const { target } = template;
          if (target < 0 || world.material[target] !== MAT.EMPTY || inhibited(world, target)
            || next[source] < MORPHOGENESIS.repairCost || ambiguous.has(target)) continue;
          const previous = actions.get(target);
          if (previous && (previous.material !== template.material || previous.orientation !== template.orientation)) {
            actions.delete(target);
            ambiguous.add(target);
            stats.ambiguousRepairs++;
            continue;
          }
          choose({ source, ...template, kind: 'repair', program: 0, state: 0,
            priority: world.random(source, target ^ 0x56524550) });
        }
      }
      if (world.tickCount % MORPHOGENESIS.interval === 0) {
        for (const source of cells) {
          if (world.material[source] !== MAT.GROWTH_APEX || world.state[source] >= MORPHOGENESIS.maxGeneration
            || next[source] < MORPHOGENESIS.growthCost || world.program[source] > VASCULAR_VARIANT.FORAGING) continue;
          let proposed = 0;
          for (const direction of growthDirections(world, source, next[source])) {
            const target = world.neighbor(source, direction);
            if (target < 0 || world.material[target] !== MAT.EMPTY || inhibited(world, target)
              || ambiguous.has(target) || actions.get(target)?.kind === 'repair') continue;
            choose({ source, target, kind: 'growth', material: MAT.GROWTH_APEX,
              orientation: direction, program: world.program[source], state: world.state[source] + 1,
              priority: world.random(source, target ^ 0x5647524f) });
            proposed++;
          }
          if (!proposed) stats.blockedGrowth++;
        }
      }
      const groups = new Map();
      for (const action of actions.values()) {
        const group = groups.get(action.source) ?? [];
        group.push(action);
        groups.set(action.source, group);
      }
      for (const [source, group] of groups) {
        const growth = group[0].kind === 'growth';
        const cost = group.length * (growth ? MORPHOGENESIS.growthCost : MORPHOGENESIS.repairCost);
        next[source] -= cost;
        spent += cost;
        changed.add(source);
        if (growth) {
          const share = Math.floor(Math.max(0, next[source] - 4) / group.length);
          for (const action of group) {
            const inherited = world.resource[action.target];
            const moved = Math.min(share, 65535 - inherited);
            next[action.target] = inherited + moved;
            next[source] -= moved;
            changed.add(action.target);
          }
          const mask = group.reduce((ports, action) => ports | (1 << action.orientation), 0);
          world.transform(source, MAT.VESSEL,
            { orientation: group[0].orientation, program: mask }, 'vascular-differentiation');
        }
        for (const action of group) {
          world.transform(action.target, action.material, {
            signal: 0, state: action.state, program: action.program, orientation: action.orientation,
          }, growth ? 'vascular-growth' : 'structural-memory-repair');
          if (growth) {
            stats.growthCells++;
            stats.maxGeneration = Math.max(stats.maxGeneration, action.state);
          } else stats.repairCells++;
        }
      }
      if (spent) {
        world.account('renaissance-biomass', { resource: -spent });
        stats.resourceSpent += spent;
      }
    },
  };
}
