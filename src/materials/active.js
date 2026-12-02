import { MAT } from '../core/materials.js';
import { createMorphogenesisSystem } from './morphogenesis.js';

/** Integer, deliberately bounded local developmental rules. */
export const ACTIVE = Object.freeze({
  growthCost: 12,
  repairCost: 8,
  harvestPerTick: 8,
  maxTransportPerBond: 4,
  growthInterval: 6,
  repairInterval: 4,
  branchInterval: 4,
  maxGeneration: 64,
  maxResource: 65535,
  retainedResource: 4,
});

export const MORPHOLOGY = Object.freeze({ FILAMENT: 0, BRANCHING: 1, FORAGING: 2 });

const living = (id) => id === MAT.ROOT || id === MAT.TISSUE || id === MAT.TIP
  || id === MAT.SEED || id === MAT.REPAIR;
const harvests = (id) => id === MAT.ROOT || id === MAT.SEED || id === MAT.REPAIR;
const opposite = (direction) => (direction + 2) & 3;

function inhibited(world, target) {
  for (let direction = 0; direction < 4; direction++) {
    const n = world.neighbor(target, direction);
    if (n >= 0 && world.material[n] === MAT.INHIBITOR) return true;
  }
  return false;
}

function claim(claims, target, candidate) {
  const previous = claims.get(target);
  if (!previous || candidate.priority < previous.priority
    || (candidate.priority === previous.priority && candidate.source < previous.source)) {
    claims.set(target, candidate);
  }
}

/** A repair needs local geometric evidence: two aligned living wire ends. */
function repairTemplate(world, target) {
  for (let axis = 0; axis < 2; axis++) {
    const a = world.neighbor(target, axis);
    const b = world.neighbor(target, opposite(axis));
    if (a < 0 || b < 0 || world.material[a] !== MAT.TISSUE || world.material[b] !== MAT.TISSUE) continue;
    const direction = world.orientation[a];
    if (direction !== world.orientation[b] || (direction & 1) !== axis) continue;
    if (world.program[a] !== world.program[b]) continue;
    return { orientation: direction, program: world.program[a] };
  }
  return null;
}

function foodNear(world, target) {
  let score = 0;
  for (let direction = 0; direction < 4; direction++) {
    const n = world.neighbor(target, direction);
    if (n >= 0 && world.material[n] === MAT.NUTRIENT) score += world.resource[n];
  }
  return score;
}

function growthDirections(world, source, available) {
  const forward = world.orientation[source];
  const variant = world.program[source];
  if (variant === MORPHOLOGY.FORAGING) {
    // One-cell look-ahead and one-cell food inspection: no global target/path.
    const choices = [forward, (forward + 1) & 3, (forward + 3) & 3];
    const rank = new Map(choices.map((direction, index) => [direction, index]));
    choices.sort((a, b) => {
      const ai = world.neighbor(source, a);
      const bi = world.neighbor(source, b);
      const as = ai >= 0 ? foodNear(world, ai) : -1;
      const bs = bi >= 0 ? foodNear(world, bi) : -1;
      return bs - as || rank.get(a) - rank.get(b);
    });
    for (const direction of choices) {
      const target = world.neighbor(source, direction);
      if (target >= 0 && world.material[target] === MAT.EMPTY && !inhibited(world, target)) return [direction];
    }
    return [];
  }
  if (variant === MORPHOLOGY.BRANCHING
    && world.state[source] % ACTIVE.branchInterval === ACTIVE.branchInterval - 1
    && available >= ACTIVE.growthCost * 2) {
    const lateral = (forward + (world.random(source, 0x4252414e) & 1 ? 1 : 3)) & 3;
    return [forward, lateral];
  }
  return [forward];
}

/**
 * Every stage reads a stable population. Only integer resource is transported.
 * There is at most one harvest, two growth, or one repair proposal per cell.
 * New cells cannot run active rules until the next tick.
 */
export function createActiveSystem() {
  let next;
  let delta;
  return {
    id: 'active',
    scratchBytes: () => (next?.byteLength ?? 0) + (delta?.byteLength ?? 0),
    step(world) {
      const stats = world.activeStats ??= initialStatistics();
      const cells = [];
      // Living materials are intrinsically active, including dormant tips.
      // The kernel's frozen work set therefore contains every live resource
      // participant, while sleeping empty chunks need no second full scan.
      world.forEachActiveCell((i) => { if (living(world.material[i])) cells.push(i); });
      stats.processedCells = cells.length;
      if (cells.length === 0) return;

      if (next?.length !== world.size) {
        next = new Uint16Array(world.size);
        delta = new Int32Array(world.size);
      }
      for (const i of cells) {
        next[i] = world.resource[i];
        delta[i] = 0;
      }
      const changed = new Set();
      const harvestClaims = new Map();
      const depleted = [];

      // A nutrient particle has one winner even when several roots touch it.
      for (const source of cells) {
        if (!harvests(world.material[source]) || next[source] >= ACTIVE.maxResource) continue;
        const start = world.random(source, 0x464f4f44) & 3;
        for (let offset = 0; offset < 4; offset++) {
          const target = world.neighbor(source, (start + offset) & 3);
          if (target < 0 || world.material[target] !== MAT.NUTRIENT || world.resource[target] === 0) continue;
          claim(harvestClaims, target, {
            source,
            priority: world.random(source, target ^ 0x48415256),
          });
          break;
        }
      }
      for (const [target, intent] of harvestClaims) {
        next[target] = world.resource[target];
        const amount = Math.min(ACTIVE.harvestPerTick, next[target], ACTIVE.maxResource - next[intent.source]);
        next[target] -= amount;
        next[intent.source] += amount;
        changed.add(target);
        changed.add(intent.source);
        stats.harvestedResource += amount;
        if (next[target] === 0) depleted.push(target);
      }

      // Pairwise symmetric flux uses the same post-harvest snapshot. Four
      // incident bonds each remove at most a quarter of the source inventory.
      for (const source of cells) {
        for (const direction of [1, 2]) {
          const target = world.neighbor(source, direction);
          if (target < 0 || !living(world.material[target])) continue;
          const difference = next[source] - next[target];
          const flow = Math.max(-ACTIVE.maxTransportPerBond,
            Math.min(ACTIVE.maxTransportPerBond, Math.trunc(difference / 4)));
          if (flow === 0) continue;
          delta[source] -= flow;
          delta[target] += flow;
          changed.add(source);
          changed.add(target);
          stats.transportedResource += Math.abs(flow);
        }
      }
      for (const source of cells) next[source] += delta[source];

      const actions = new Map();
      for (const source of cells) {
        const material = world.material[source];
        if ((material === MAT.TIP || material === MAT.SEED)
          && world.tickCount % ACTIVE.growthInterval === 0) {
          if (world.state[source] >= ACTIVE.maxGeneration || next[source] < ACTIVE.growthCost) continue;
          if (world.program[source] > MORPHOLOGY.FORAGING) {
            stats.invalidProgramCells++;
            continue;
          }
          const directions = growthDirections(world, source, next[source]);
          let proposed = false;
          for (const direction of directions) {
            const target = world.neighbor(source, direction);
            if (target < 0 || world.material[target] !== MAT.EMPTY || inhibited(world, target)) continue;
            claim(actions, target, {
              source, target, kind: 'growth', orientation: direction,
              program: world.program[source], state: world.state[source] + 1,
              priority: world.random(source, target ^ 0x47524f57),
            });
            proposed = true;
          }
          if (!proposed) stats.blockedGrowth++;
        } else if ((material === MAT.TISSUE || material === MAT.REPAIR)
          && world.tickCount % ACTIVE.repairInterval === 0 && next[source] >= ACTIVE.repairCost) {
          const directions = material === MAT.REPAIR
            ? [0, 1, 2, 3] : [world.orientation[source], opposite(world.orientation[source])];
          for (const direction of directions) {
            const target = world.neighbor(source, direction);
            if (target < 0 || world.material[target] !== MAT.EMPTY || inhibited(world, target)) continue;
            const template = repairTemplate(world, target);
            if (!template) continue;
            claim(actions, target, {
              source, target, kind: 'repair', ...template, state: 0,
              priority: world.random(source, target ^ 0x52455052),
            });
            break;
          }
        }
      }

      const bySource = new Map();
      for (const intent of actions.values()) {
        const list = bySource.get(intent.source) || [];
        list.push(intent);
        bySource.set(intent.source, list);
      }
      let spent = 0;
      for (const [source, intents] of bySource) {
        const growth = intents[0].kind === 'growth';
        const cost = (growth ? ACTIVE.growthCost : ACTIVE.repairCost) * intents.length;
        next[source] -= cost;
        spent += cost;
        changed.add(source);
        if (growth) {
          const available = Math.max(0, next[source] - ACTIVE.retainedResource);
          const perChild = Math.floor(available / intents.length);
          for (const intent of intents) {
            // Empty sites may carry explicitly authored scalar state. Preserve
            // that inventory and retain any overflow in the parent.
            const inherited = world.resource[intent.target];
            const transferred = Math.min(perChild, ACTIVE.maxResource - inherited);
            next[intent.target] = inherited + transferred;
            next[source] -= transferred;
            changed.add(intent.target);
          }
        }
      }
      for (const i of changed) {
        if (world.resource[i] === next[i]) continue;
        world.resource[i] = next[i];
        world.markChanged(i);
      }
      if (spent > 0) world.account('active-biomass', { resource: -spent });
      stats.resourceSpent += spent;
      for (const target of depleted) {
        world.transform(target, MAT.EMPTY, { signal: 0, state: 0, orientation: 0, program: 0 }, 'nutrient-assimilation');
      }
      for (const [source, intents] of bySource) {
        if (intents[0].kind === 'growth') {
          const germinated = world.material[source] === MAT.SEED;
          world.transform(source, germinated ? MAT.ROOT : MAT.TISSUE,
            { orientation: intents[0].orientation }, 'tip-differentiation');
          if (germinated) stats.germinations++;
        }
        for (const intent of intents) {
          world.transform(intent.target, intent.kind === 'growth' ? MAT.TIP : MAT.TISSUE, {
            signal: 0, state: intent.state, orientation: intent.orientation, program: intent.program,
          }, intent.kind === 'growth' ? 'active-growth' : 'local-gap-repair');
          if (intent.kind === 'growth') {
            stats.growthCells++;
            stats.maxGeneration = Math.max(stats.maxGeneration, intent.state);
          } else stats.repairCells++;
        }
      }
    },
  };
}

function initialStatistics() {
  return {
    processedCells: 0, harvestedResource: 0, transportedResource: 0,
    resourceSpent: 0, growthCells: 0, repairCells: 0, germinations: 0,
    blockedGrowth: 0, invalidProgramCells: 0, maxGeneration: 0,
  };
}

export function installActiveMatter(world) {
  world.activeStats = initialStatistics();
  const historical = createActiveSystem();
  const morphology = createMorphogenesisSystem();
  world.addSystem({
    id: 'active',
    scratchBytes: () => historical.scratchBytes() + morphology.scratchBytes(),
    step(w) { historical.step(w); morphology.step(w); },
  });
  return world;
}
