import { createWorld, MAT } from '../engine.js';
import { validatePrograms, SENSOR_MODE } from '../materials/computation.js';
import { MORPHOLOGY } from '../materials/active.js';
import { encodeWorld } from '../io/world-format.js';

export const GENOME_SCHEMA = 'material-machine/discovery-genome';
export const GENOME_VERSION = 1;
export const DISCOVERY_DOMAINS = Object.freeze(['lift', 'tissue', 'vascular', 'repair']);
export const LIFT_ENERGY_BUDGET = 192;
export const TISSUE_RESOURCE_BUDGET = 768;
export const REPAIR_RESOURCE_BUDGET = 96;
export const REPAIR_DAMAGE = Object.freeze([12, 13, 14, 22, 23, 24]);
export const LIFT_SLOTS = Object.freeze([20, 22, 24, 26].map(y => Object.freeze({ x: 12, y })));
export const TISSUE_SLOTS = Object.freeze([10, 18, 26].map(y => Object.freeze({ x: 5, y })));
export const TISSUE_TARGETS = Object.freeze([10, 18, 26].map(y => Object.freeze({ x: 26, y })));

const clone = value => JSON.parse(JSON.stringify(value));
const integer = (value, low, high, label) => {
  if (!Number.isInteger(value) || value < low || value > high) throw new RangeError(`${label} must be an integer in ${low}..${high}`);
  return value;
};
const object = (value, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${label} must be an object`);
};

export function discoveryHash(value) {
  const canonical = input => Array.isArray(input) ? `[${input.map(canonical).join(',')}]`
    : input && typeof input === 'object' ? `{${Object.keys(input).sort().map(key => `${JSON.stringify(key)}:${canonical(input[key])}`).join(',')}}` : JSON.stringify(input);
  let a = 2166136261, b = 0x9e3779b9;
  for (const byte of new TextEncoder().encode(canonical(value))) {
    a = Math.imul(a ^ byte, 16777619); b = Math.imul(b ^ byte, 0x85ebca6b); b ^= b >>> 13;
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

export function genomeRandom(state) {
  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state.rngState ^ (state.rngState >>> 15), 1 | state.rngState);
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function waterPumpProgram() {
  return { name: 'Local water-dependent transfer', code: [
    { op: 'material', reg: 'a', port: 'back' },
    { op: 'compare', reg: 'a', relation: 'eq', value: MAT.WATER },
    { op: 'pump' }, { op: 'emit', reg: 'a' },
  ] };
}

/** Calibrated founding structures; all descendants explicitly record mutations. */
export function createGenome(domain = 'lift', seed = 1) {
  integer(seed, 0, 0xffffffff, 'seed');
  if (!DISCOVERY_DOMAINS.includes(domain)) throw new RangeError('Unknown discovery domain');
  return validateGenome({ schema: GENOME_SCHEMA, version: GENOME_VERSION, domain, seed,
    genes: domain === 'lift' ? {
      orientations: [0, 0, 0, 0], energy: [48, 48, 48, 48], programs: LIFT_SLOTS.map(() => waterPumpProgram()),
      baffles: [0, 0, 0, 0],
    } : domain === 'repair' ? { orientations: Array(8).fill(0), locations: [8, 11, 14, 17, 20, 23, 26, 29],
      sides: Array(8).fill(0), targetOrientations: Array(8).fill(1), resource: Array(8).fill(12) }
      : { orientations: [1, 1, 1], morphology: [MORPHOLOGY.FILAMENT, MORPHOLOGY.FILAMENT, MORPHOLOGY.FILAMENT], resource: [256, 256, 256] } });
}

export function validateGenome(input) {
  object(input, 'Genome');
  if (input.schema !== GENOME_SCHEMA || input.version !== GENOME_VERSION || !DISCOVERY_DOMAINS.includes(input.domain)) throw new RangeError('Unsupported discovery genome');
  integer(input.seed, 0, 0xffffffff, 'seed'); object(input.genes, 'genes');
  const genes = input.genes, count = input.domain === 'lift' ? 4 : input.domain === 'repair' ? 8 : 3;
  const list = (name, low, high) => {
    if (!Array.isArray(genes[name]) || genes[name].length !== count) throw new RangeError(`${name} requires ${count} values`);
    return genes[name].map(value => integer(value, low, high, name));
  };
  const result = { orientations: list('orientations', 0, 3) };
  if (input.domain === 'lift') {
    result.energy = list('energy', 0, LIFT_ENERGY_BUDGET);
    if (result.energy.reduce((a, b) => a + b, 0) !== LIFT_ENERGY_BUDGET) throw new RangeError('Lift genomes must redistribute exactly 192 energy tokens');
    result.baffles = list('baffles', 0, 1);
    result.programs = clone(validatePrograms(genes.programs));
    if (result.programs.length !== 4 || result.programs.some(program => program.code.length > 8)) throw new RangeError('Lift genomes have four bounded tapes of at most eight instructions');
  } else if (input.domain === 'repair') {
    result.locations = list('locations', 6, 31); result.sides = list('sides', 0, 1);
    result.targetOrientations = list('targetOrientations', 0, 3);
    result.resource = list('resource', 0, REPAIR_RESOURCE_BUDGET);
    if (new Set(result.locations.map((x, index) => `${x}:${result.sides[index]}`)).size !== count) throw new RangeError('Repair templates must occupy distinct material sites');
    if (result.resource.reduce((a, b) => a + b, 0) !== REPAIR_RESOURCE_BUDGET) throw new RangeError('Repair genomes must redistribute exactly 96 resource units');
  } else {
    result.morphology = list('morphology', 0, MORPHOLOGY.FORAGING);
    result.resource = list('resource', 0, TISSUE_RESOURCE_BUDGET);
    if (result.resource.reduce((a, b) => a + b, 0) !== TISSUE_RESOURCE_BUDGET) throw new RangeError('Tissue genomes must redistribute exactly 768 resource units');
  }
  return { schema: GENOME_SCHEMA, version: GENOME_VERSION, domain: input.domain, seed: input.seed, genes: result };
}

const instructionPool = Object.freeze([
  { op: 'material', reg: 'a', port: 'back' }, { op: 'material', reg: 'a', port: 'front' },
  { op: 'material', reg: 'b', port: 'back' }, { op: 'temperature', reg: 'a', port: 'self' },
  { op: 'resource', reg: 'a', port: 'back' }, { op: 'signal', reg: 'a', port: 'left' },
  { op: 'compare', reg: 'a', relation: 'eq', value: MAT.WATER },
  { op: 'compare', reg: 'a', relation: 'ne', value: MAT.EMPTY },
  { op: 'compare', reg: 'a', relation: 'gte', value: 20 },
  { op: 'compare', reg: 'b', relation: 'eq', value: MAT.WATER },
  { op: 'constant', reg: 'a', value: 255 }, { op: 'constant', reg: 'a', value: 0 },
  { op: 'state', reg: 'a' }, { op: 'store', reg: 'a' }, { op: 'not', reg: 'a' },
  { op: 'and' }, { op: 'or' }, { op: 'xor' }, { op: 'latch' },
  { op: 'emit', reg: 'a' }, { op: 'pump' },
]);

/** Every mutation is bounded, reproducible, and preserves the finite inventory. */
export function mutateGenome(input, seed, { mutations = 2 } = {}) {
  const genome = validateGenome(input), original = clone(genome);
  integer(seed, 0, 0xffffffff, 'mutation seed'); integer(mutations, 1, 16, 'mutations');
  const state = { rngState: seed }, pick = n => Math.floor(genomeRandom(state) * n), operations = [];
  const genes = genome.genes, count = genes.orientations.length;
  genome.seed = seed;
  for (let mutation = 0; mutation < mutations; mutation++) {
    const kind = pick(genome.domain === 'lift' || genome.domain === 'repair' ? 5 : 3), index = pick(count);
    if (kind === 0) {
      const before = genes.orientations[index], after = (before + 1 + pick(3)) & 3;
      genes.orientations[index] = after; operations.push({ kind: 'orientation', index, before, after });
    } else if (kind === 1) {
      const field = genome.domain === 'lift' ? 'energy' : 'resource';
      const other = (index + 1 + pick(count - 1)) % count;
      const amount = Math.min(genes[field][index], 1 + pick(genome.domain === 'lift' ? 40 : 160));
      genes[field][index] -= amount; genes[field][other] += amount;
      operations.push({ kind: 'redistribute', field, source: index, destination: other, amount });
    } else if (genome.domain === 'repair') {
      if (kind === 2 || kind === 3) {
        const choices = [];
        for (let side = 0; side < 2; side++) for (let x = 6; x <= 31; x++) {
          if (genes.locations.some((other, at) => at !== index && other === x && genes.sides[at] === side)) continue;
          choices.push([x, side]);
        }
        const [x, side] = choices[pick(choices.length)], before = { x: genes.locations[index], side: genes.sides[index] };
        genes.locations[index] = x; genes.sides[index] = side;
        // Moving an intact local template preserves its relative target direction.
        genes.orientations[index] = side === 0 ? 0 : 2;
        operations.push({ kind: 'move-template', index, before, after: { x, side } });
      } else {
        const before = genes.targetOrientations[index], after = (before + 1 + pick(3)) & 3;
        genes.targetOrientations[index] = after; operations.push({ kind: 'target-orientation', index, before, after });
      }
    } else if (genome.domain === 'tissue' || genome.domain === 'vascular') {
      const before = genes.morphology[index], after = (before + 1 + pick(2)) % 3;
      genes.morphology[index] = after; operations.push({ kind: 'morphology', index, before, after });
    } else if (kind === 2) {
      const before = genes.baffles[index]; genes.baffles[index] ^= 1;
      operations.push({ kind: 'baffle', index, before, after: genes.baffles[index] });
    } else {
      const code = genes.programs[index].code, at = pick(code.length), replacement = clone(instructionPool[pick(instructionPool.length)]);
      if (kind === 4 && code.length < 8 && genomeRandom(state) < 0.5) {
        code.splice(at, 0, replacement); operations.push({ kind: 'insert-instruction', program: index, at, instruction: replacement });
      } else if (kind === 4 && code.length > 1) {
        const [removed] = code.splice(at, 1); operations.push({ kind: 'delete-instruction', program: index, at, instruction: removed });
      } else {
        const before = code[at]; code[at] = replacement;
        operations.push({ kind: 'replace-instruction', program: index, at, before, after: replacement });
      }
      genes.programs[index].name = `Evolved local tape ${index + 1}`;
    }
  }
  operations.push({ kind: 'initial-seed', before: original.seed, after: seed });
  return { genome: validateGenome(genome), operations };
}

function line(world, x0, y0, x1, y1, material = MAT.WALL, props = {}) {
  const length = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let n = 0; n <= length; n++) world.setCell(x0 + n * Math.sign(x1 - x0), y0 + n * Math.sign(y1 - y0), material, props);
}
function vessel(world, left, top, right, bottom) {
  line(world, left, top, left, bottom); line(world, right, top, right, bottom); line(world, left, bottom, right, bottom);
}

function controlPrograms(programs, control) {
  return programs.map(program => ({ ...program, code: program.code.map(instruction => {
    if (control === 'no-actuation' && instruction.op === 'pump') return { op: 'constant', reg: 'a', value: 0 };
    if (control === 'blind-sensors' && ['material', 'temperature', 'resource', 'signal'].includes(instruction.op)) return { op: 'constant', reg: instruction.reg, value: 0 };
    return { ...instruction };
  }) }));
}

/** Builds initial conditions only. There is no global runtime controller. */
export function instantiateGenome(input, { energyMode = 'finite', control = 'intact' } = {}) {
  const genome = validateGenome(input);
  if (!['finite', 'ideal'].includes(energyMode)) throw new RangeError('energyMode must be finite or ideal');
  if (!['intact', 'no-energy', 'no-actuation', 'blind-sensors', 'no-resource', 'no-growth', 'no-template', 'undamaged'].includes(control)) throw new RangeError('Unknown discovery control');
  if (genome.domain === 'lift') {
    const programs = controlPrograms(genome.genes.programs, control);
    const world = createWorld({ width: 40, height: 40, seed: genome.seed, energyMode, programs });
    if (energyMode === 'finite' && (!world.energy || typeof world.setEnergy !== 'function')) throw new Error('Finite-energy engine is required; no ideal-mode fallback is permitted.');
    vessel(world, 4, 26, 25, 35);
    for (let y = 27; y < 35; y++) for (let x = 5; x < 25; x++) world.setCell(x, y, MAT.WATER);
    vessel(world, 11, 12, 33, 20);
    line(world, 11, 21, 11, 27); line(world, 13, 21, 13, 26);
    LIFT_SLOTS.forEach(({ x, y }, index) => {
      world.setCell(x, y, MAT.PROGRAM, { orientation: genome.genes.orientations[index], program: index });
      if (energyMode === 'finite') world.setEnergy(x, y, control === 'no-energy' ? 0 : genome.genes.energy[index]);
      if (genome.genes.baffles[index]) world.setCell(8 + index * 4, 27, MAT.WALL);
    });
    return world;
  }
  if (genome.domain === 'repair') {
    if (MAT.SCAFFOLD === undefined) throw new Error('Structural-memory repair engine is required');
    const world = createWorld({ width: 40, height: 28, seed: genome.seed });
    world.setCell(4, 14, MAT.SOURCE, { orientation: 1, state: 1 });
    line(world, 5, 14, 32, 14, MAT.WIRE, { orientation: 1 });
    world.setCell(33, 14, MAT.THRESHOLD, { orientation: 1, state: 128 });
    for (let index = 0; index < 8; index++) {
      world.setCell(genome.genes.locations[index], genome.genes.sides[index] ? 13 : 15,
        control === 'no-template' ? MAT.WALL : MAT.SCAFFOLD,
        { orientation: genome.genes.orientations[index], state: MAT.WIRE, program: genome.genes.targetOrientations[index],
          resource: control === 'no-resource' ? 0 : genome.genes.resource[index] });
    }
    return world;
  }
  const world = createWorld({ width: 36, height: 36, seed: genome.seed });
  line(world, 0, 0, 35, 0); line(world, 0, 35, 35, 35); line(world, 0, 0, 0, 35); line(world, 35, 0, 35, 35);
  const tip = genome.domain === 'vascular' ? MAT.GROWTH_APEX : MAT.TIP;
  const mature = genome.domain === 'vascular' ? MAT.VESSEL : MAT.TISSUE;
  if (tip === undefined || mature === undefined) throw new Error('Directed vascular growth engine is required');
  TISSUE_SLOTS.forEach(({ x, y }, index) => world.setCell(x, y, control === 'no-growth' ? mature : tip,
    { resource: control === 'no-resource' ? 0 : genome.genes.resource[index], orientation: genome.genes.orientations[index], program: genome.genes.morphology[index] }));
  TISSUE_TARGETS.forEach(({ x, y }) => {
    world.setCell(x, y, MAT.SENSOR, { orientation: 1, program: SENSOR_MODE.CONTACT });
    world.setCell(x + 1, y, MAT.WIRE, { orientation: 1 });
    world.setCell(x + 2, y, MAT.THRESHOLD, { orientation: 1, state: 128 });
  });
  // The middle target has a real physical barrier; a straight filament fails.
  line(world, 15, 15, 15, 21, MAT.SHELL);
  return world;
}

export function candidateBlueprint(input, options = {}) {
  const genome = validateGenome(input), world = instantiateGenome(genome, options);
  return { ...encodeWorld(world, { kind: 'blueprint', name: `Discovery ${genome.domain} · ${discoveryHash(genome).slice(0, 8)}` }),
    discovery: { schema: GENOME_SCHEMA, genome, identity: discoveryHash(genome), energyMode: options.energyMode ?? 'finite' } };
}

export function measureGenomeWorld(world, input, tracker = {}) {
  const genome = validateGenome(input);
  if (genome.domain === 'lift') {
    let elevated = 0, energy = 0;
    for (let y = 12; y < 20; y++) for (let x = 12; x < 33; x++) elevated += world.material[world.index(x, y)] === MAT.WATER ? 1 : 0;
    if (world.energy) for (const amount of world.energy) energy += amount;
    const controllerHigh = LIFT_SLOTS.reduce((count, { x, y }) => count + Number(world.signal[world.index(x, y)] >= 128), 0);
    return { elevatedWater: elevated, totalWater: world.count(MAT.WATER), remainingEnergy: energy,
      energySpent: tracker.initialEnergy === undefined ? null : tracker.initialEnergy - energy,
      controllerHigh, balance: world.audit().ok, energyBalance: world.energyAudit ? world.energyAudit().ok : null };
  }
  if (genome.domain === 'repair') {
    let resource = 0; for (const amount of world.resource) resource += amount;
    const targets = tracker.damage ?? REPAIR_DAMAGE;
    const repaired = targets.filter(x => world.material[world.index(x, 14)] === MAT.WIRE && world.orientation[world.index(x, 14)] === 1).length;
    return { restoredTargets: repaired, damageTargets: targets.length, outputSignal: world.signal[world.index(33, 14)],
      functional: world.signal[world.index(33, 14)] >= 128, remainingResource: resource,
      resourceSpent: (tracker.initialResource ?? REPAIR_RESOURCE_BUDGET) - resource,
      templateCount: world.count(MAT.SCAFFOLD), balance: world.audit().ok };
  }
  let living = 0, minX = world.width, maxX = 0, minY = world.height, maxY = 0, resource = 0;
  for (let i = 0; i < world.size; i++) {
    resource += world.resource[i];
    if (![MAT.TIP, MAT.TISSUE, MAT.ROOT, MAT.SEED, MAT.VESSEL, MAT.GROWTH_APEX].includes(world.material[i])) continue;
    living++; const x = i % world.width, y = Math.floor(i / world.width);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const targetSignals = TISSUE_TARGETS.map(({ x, y }) => world.signal[world.index(x + 2, y)] >= 128);
  return { livingCells: living, growthCells: Math.max(0, living - TISSUE_SLOTS.length), tips: world.count(MAT.TIP) + (MAT.GROWTH_APEX === undefined ? 0 : world.count(MAT.GROWTH_APEX)),
    remainingResource: resource, resourceSpent: (tracker.initialResource ?? TISSUE_RESOURCE_BUDGET) - resource,
    targetSignals, reachedTargets: targetSignals.filter(Boolean).length,
    spanX: living ? maxX - minX : 0, spanY: living ? maxY - minY : 0, maxX,
    balance: world.audit().ok };
}
