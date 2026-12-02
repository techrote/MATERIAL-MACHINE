import { createWorld, MAT } from '../engine.js';
import { cellRandom } from '../core/random.js';
import { encodeWorld, decodeWorld } from '../io/world-format.js';

export const REPAIR_LAB_SHAPES = Object.freeze({
  elbow: [[8, 12], [40, 12], [40, 28], [89, 28]],
  stair: [[8, 8], [30, 8], [30, 20], [56, 20], [56, 28], [89, 28]],
  meander: [[8, 8], [32, 8], [32, 16], [20, 16], [20, 24], [52, 24], [52, 28], [70, 28]],
});
export const REPAIR_LAB_CONDITIONS = Object.freeze(['funded', 'starved', 'underfunded', 'template-loss', 'misoriented', 'unpowered']);

function direction(a, b) {
  if (b.x > a.x) return 1;
  if (b.x < a.x) return 3;
  return b.y > a.y ? 2 : 0;
}

export function repairPath(shape) {
  if (!Object.hasOwn(REPAIR_LAB_SHAPES, shape)) throw new TypeError(`Unknown repair path: ${shape}`);
  const points = REPAIR_LAB_SHAPES[shape];
  const path = [{ x: points[0][0], y: points[0][1] }];
  for (let segment = 1; segment < points.length; segment++) {
    const [tx, ty] = points[segment];
    let { x, y } = path.at(-1);
    const dx = Math.sign(tx - x), dy = Math.sign(ty - y);
    if (dx && dy) throw new Error('A repair path segment must be cardinal');
    while (x !== tx || y !== ty) { x += dx; y += dy; path.push({ x, y }); }
  }
  if (new Set(path.map(p => `${p.x},${p.y}`)).size !== path.length) throw new Error('Repair path overlaps itself');
  return path.map((p, i) => ({ ...p, orientation: i + 1 < path.length ? direction(p, path[i + 1]) : 1 }));
}

/** Initial authored geometry only; repair thereafter belongs to local materials. */
export function createRepairLab({ shape = 'elbow', seed = 1, computationMode = 'adaptive' } = {}) {
  const path = repairPath(shape);
  const world = createWorld({ width: 108, height: 44, seed, energyMode: 'finite', computationMode });
  const first = path[0], last = path.at(-1);
  const sensor = { x: first.x - 1, y: first.y };
  const input = { x: first.x - 2, y: first.y };
  const pump = { x: last.x + 1, y: last.y };
  const payload = { x: pump.x, y: pump.y + 1 };
  const output = { x: pump.x, y: pump.y - 1 };
  world.setCell(input.x, input.y, MAT.NUTRIENT, { resource: 0 });
  world.setCell(sensor.x, sensor.y, MAT.SENSOR, { orientation: 1, program: 0 });
  world.setCell(pump.x, pump.y, MAT.PUMP, { orientation: 0, energy: 8 });
  for (const p of path) world.setCell(p.x, p.y, MAT.WIRE, { orientation: p.orientation });
  const unavailable = new Set([world.index(payload.x, payload.y), world.index(output.x, output.y)]);
  const templates = [];
  for (const p of path) {
    const target = world.index(p.x, p.y);
    const offsets = [(p.orientation + 1) & 3, (p.orientation + 3) & 3, (p.orientation + 2) & 3, p.orientation];
    let guard = -1, offset = -1;
    for (const d of offsets) {
      const candidate = world.neighbor(target, d);
      if (candidate >= 0 && world.material[candidate] === MAT.EMPTY && !unavailable.has(candidate)) {
        guard = candidate; offset = d; break;
      }
    }
    if (guard < 0) throw new Error(`No bounded adjacent template site for ${p.x},${p.y}`);
    const template = { x: guard % world.width, y: Math.floor(guard / world.width),
      orientation: (offset + 2) & 3, target: { ...p } };
    world.setCell(template.x, template.y, MAT.SCAFFOLD,
      { orientation: template.orientation, program: p.orientation, state: MAT.WIRE, resource: 0 });
    templates.push(template);
  }
  return { world, layout: { shape, path, templates, sensor, input, pump, payload, output } };
}

export function selectRepairLesions(layout, { seed = 1, count = 6, geometry = 'scattered' } = {}) {
  if (!Number.isInteger(count) || count < 1 || count > 12) throw new RangeError('Lesion count must be 1..12');
  if (!['scattered', 'contiguous', 'corners'].includes(geometry)) throw new TypeError('Unknown lesion geometry');
  const eligible = layout.path.map((p, i) => i).slice(2, -2);
  if (geometry === 'contiguous') {
    const start = 2 + cellRandom(seed, 0, count, 0x434f4e54) % (layout.path.length - count - 3);
    return Array.from({ length: count }, (_, n) => start + n);
  }
  const corners = new Set(layout.path.map((p, i) => i > 0 && p.orientation !== layout.path[i - 1].orientation ? i : -1));
  return eligible.sort((a, b) => {
    if (geometry === 'corners' && corners.has(a) !== corners.has(b)) return corners.has(a) ? -1 : 1;
    return cellRandom(seed, 0, a, 0x53434154) - cellRandom(seed, 0, b, 0x53434154) || a - b;
  }).slice(0, count).sort((a, b) => a - b);
}

const outputSignal = (world, layout) => {
  const p = layout.path.at(-1);
  return world.signal[world.index(p.x, p.y)];
};

/** Explicit damage and resupply interventions, not a per-tick controller. */
export function prepareRepairTrial({ shape = 'elbow', seed = 1, count = 6, geometry = 'scattered',
  condition = 'funded', computationMode = 'adaptive', checkpoint = null } = {}) {
  if (!REPAIR_LAB_CONDITIONS.includes(condition)) throw new TypeError('Unknown repair condition');
  const { world: fresh, layout } = createRepairLab({ shape, seed, computationMode });
  const world = checkpoint ? decodeWorld(checkpoint, { computationMode }).world : fresh;
  if (!checkpoint) world.step(layout.path.length + 4);
  if (outputSignal(world, layout) < 128) throw new Error('Intact control path did not establish function');
  const intactHash = world.hash();
  const lesions = selectRepairLesions(layout, { seed, count, geometry });
  for (const i of lesions) {
    const p = layout.path[i], template = layout.templates[i];
    world.clearCell(p.x, p.y);
    if (condition === 'template-loss') world.clearCell(template.x, template.y);
    if (condition === 'misoriented') world.transform(world.index(template.x, template.y), MAT.SCAFFOLD,
      { program: (p.orientation + 2) & 3 }, 'template-orientation-fault');
  }
  world.step(layout.path.length + 4);
  if (outputSignal(world, layout) !== 0) throw new Error('Damage control failed to extinguish downstream function');
  const damagedHash = world.hash();
  const reserve = condition === 'starved' ? 0 : condition === 'underfunded' ? 4 : 8;
  let missingEndowment = 0;
  for (const template of layout.templates) {
    const i = world.index(template.x, template.y);
    if (world.material[i] === MAT.SCAFFOLD) world.transform(i, MAT.SCAFFOLD, { resource: reserve }, 'rail-resupply');
    else missingEndowment += reserve;
  }
  // Match global resource between intact-memory and destroyed-memory controls.
  // This sealed resource stays at the existing physical input token; no local
  // collector can spend it to replace a missing structural memory cell.
  if (missingEndowment) world.transform(world.index(layout.input.x, layout.input.y), MAT.NUTRIENT,
    { resource: missingEndowment }, 'matched-unavailable-reserve');
  world.setCell(layout.payload.x, layout.payload.y, MAT.NUTRIENT, { resource: 0 });
  if (condition === 'unpowered') world.setEnergy(layout.pump.x, layout.pump.y, 0);
  return { world, layout, lesions, condition, reserve, intactHash, damagedHash,
    recoveryStart: world.tickCount, initialResource: world.measure().resource };
}

/** Observe bounded recovery, with optional exact continuation interruption. */
export function runRepairTrial(options = {}) {
  const trial = prepareRepairTrial(options);
  const { layout, lesions, condition } = trial;
  let { world } = trial;
  const budget = options.recoveryTicks ?? layout.path.length + 32;
  if (!Number.isInteger(budget) || budget < 1 || budget > 4096) throw new RangeError('Recovery budget must be 1..4096');
  const restoreAt = options.restoreAt ?? -1;
  if (!Number.isInteger(restoreAt) || restoreAt < -1 || restoreAt >= budget) throw new RangeError('Invalid recovery checkpoint tick');
  const recoveryCheckpoint = encodeWorld(world, { name: `Repair lab: ${layout.shape} / ${condition}` });
  const initialEnergy = world.energyAudit().stored;
  let signalRecoveryTicks = null, physicalRecoveryTicks = null;
  let observedMoves = 0, observedRepairs = 0;
  for (let tick = 0; tick < budget; tick++) {
    const before = world.morphogenesisStats?.repairCells ?? 0;
    world.step();
    observedMoves += world.metrics.actuatorMoves;
    observedRepairs += (world.morphogenesisStats?.repairCells ?? 0) - before;
    if (signalRecoveryTicks === null && outputSignal(world, layout) >= 128) signalRecoveryTicks = tick + 1;
    if (physicalRecoveryTicks === null
      && world.material[world.index(layout.output.x, layout.output.y)] === MAT.NUTRIENT) physicalRecoveryTicks = tick + 1;
    if (tick === restoreAt) world = decodeWorld(encodeWorld(world),
      { computationMode: options.computationMode ?? 'adaptive' }).world;
  }
  const repairedCells = lesions.filter(i => {
    const p = layout.path[i];
    return world.material[world.index(p.x, p.y)] === MAT.WIRE;
  }).length;
  const correctOrientations = lesions.filter(i => {
    const p = layout.path[i], index = world.index(p.x, p.y);
    return world.material[index] === MAT.WIRE && world.orientation[index] === p.orientation;
  }).length;
  const remainingResource = world.measure().resource;
  const storedEnergy = world.energyAudit().stored;
  const resourcePaid = trial.initialResource - remainingResource;
  const energyPaid = initialEnergy - storedEnergy;
  const expectRebuilt = ['funded', 'misoriented', 'unpowered'].includes(condition);
  const expectSignal = condition === 'funded' || condition === 'unpowered';
  const expectPhysical = condition === 'funded';
  const audit = world.audit();
  const pass = repairedCells === (expectRebuilt ? lesions.length : 0)
    && correctOrientations === (expectSignal ? lesions.length : 0)
    && resourcePaid === (expectRebuilt ? lesions.length * 8 : 0)
    && observedRepairs === (expectRebuilt ? lesions.length : 0)
    && (signalRecoveryTicks !== null) === expectSignal
    && (physicalRecoveryTicks !== null) === expectPhysical
    && observedMoves === Number(expectPhysical) && energyPaid === Number(expectPhysical) * 8 && audit.ok;
  return { world, recoveryCheckpoint, result: {
    schema: 'material-machine/repair-trial', version: 1, shape: layout.shape,
    seed: world.seed, geometry: options.geometry ?? 'scattered', condition,
    lesionIndices: lesions, lesionCells: lesions.map(i => layout.path[i]),
    pathCells: layout.path.length, templateCells: layout.templates.length,
    recoveryStart: trial.recoveryStart, recoveryTicks: budget, restoreAt,
    intactHash: trial.intactHash, damagedHash: trial.damagedHash, finalHash: world.hash(),
    initialResource: trial.initialResource, remainingResource, resourcePaid,
    initialEnergy, storedEnergy, energyPaid, repairedCells, correctOrientations,
    observedRepairs, observedMoves, signalRecoveryTicks, physicalRecoveryTicks,
    outputSignal: outputSignal(world, layout), materialAudit: audit.ok, pass,
    classification: condition === 'funded' ? 'PROMOTE' : 'LAB',
  } };
}
