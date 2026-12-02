import { MAT } from '../core/materials.js';
import { DEFAULT_PROGRAMS, SENSOR_MODE, setPrograms } from '../materials/computation.js';
import { rect, frame, count } from './helpers.js';
import { thermostat } from './circuits.js';

const signal = (w, x, y) => w.signal[w.index(x, y)];
const energySummary = w => {
  const e = w.energyAudit();
  return { storedEnergy: e.stored, suppliedEnergy: e.supplied ?? 0,
    transportWork: e.transportWork ?? 0, thermalWork: e.thermalWork ?? 0,
    dissipation: e.dissipated ?? 0, convertedEnergy: e.converted ?? 0,
    actuations: e.committedActuations ?? 0, energyBalance: e.ok };
};
const morphologySummary = w => ({
  vessels: w.count(MAT.VESSEL), apices: w.count(MAT.GROWTH_APEX), scaffolds: w.count(MAT.SCAFFOLD),
  growthCells: w.morphogenesisStats?.growthCells ?? 0,
  repairCells: w.morphogenesisStats?.repairCells ?? 0,
  terminalDifferentiations: w.morphogenesisStats?.terminalDifferentiations ?? 0,
  resourceSpent: w.morphogenesisStats?.resourceSpent ?? 0,
  harvested: w.morphogenesisStats?.harvested ?? 0,
  remainingResource: w.measure().resource,
  maxGeneration: w.morphogenesisStats?.maxGeneration ?? 0,
});

export function setupFiniteLift(world, { budget = 1600, cutPower = false, sensor = true } = {}) {
  frame(world, 11, 12, 26, 15);
  frame(world, 11, 26, 26, 11);
  rect(world, 14, 27, 22, 9, MAT.WATER);
  rect(world, 12, 35, 2, 1, MAT.WATER);
  rect(world, 10, 25, 1, 11, MAT.WIRE, { orientation: 0 });
  rect(world, 13, 26, 1, 9, MAT.POWER_BUS);
  world.setCell(14, 26, MAT.BATTERY, { energy: budget });
  for (let y = 26; y <= 34; y += 2) {
    world.setCell(10, y, MAT.SPLITTER, { orientation: 0 });
    world.setCell(11, y, MAT.WIRE, { orientation: 1 });
    world.setCell(12, y, MAT.PUMP, { orientation: 0 });
  }
  world.setCell(11, 35, MAT.SENSOR, { orientation: 3, program: SENSOR_MODE.WATER });
  if (cutPower) world.clearCell(13, 30);
  if (!sensor) world.setCell(11, 35, MAT.WALL);
}

export const finiteEnergyLift = {
  id: 'finite-energy-lift', name: 'Finite-energy lift · separate power and information',
  category: 'Renaissance machinery', classification: 'PROMOTE',
  description: 'A finite battery supplies five pumps through a physical power conduit. A separate water-sensing channel commands motion. Every accepted lift pays eight model energy tokens; blocked requests pay nothing. Cutting either path changes actual transport.',
  width: 48, height: 44, seed: 1101, ticks: 600, energyMode: 'finite',
  setup: w => setupFiniteLift(w),
  measure(w) { return { ...energySummary(w), elevatedWater: count(w, MAT.WATER,
    { x: 12, y: 13, width: 24, height: 13 }), totalWater: w.count(MAT.WATER),
    sensor: signal(w, 11, 35), topPump: signal(w, 12, 26), balance: w.audit().ok }; },
  success(m) { return m.elevatedWater >= 8 && m.totalWater === 200 && m.transportWork > 0
    && m.suppliedEnergy === 1600 && m.energyBalance && m.balance; },
  annotations: [
    { x: 2, y: 2, text: 'FINITE ENERGY LIFT' },
    { x: 16, y: 9, text: '1,600 tokens / 8 per accepted lift' },
    { x: 16, y: 20, text: 'Separate power and information paths' },
    { x: 16, y: 39, text: '200 conserved cells; bottom intake' },
  ],
  actions: [
    { id: 'cut-power', label: 'Cut power conduit', kind: 'erase', x: 13, y: 30, width: 1, height: 1 },
    { id: 'restore-power', label: 'Restore power conduit', kind: 'paint', x: 13, y: 30, width: 1, height: 1, material: MAT.POWER_BUS },
    { id: 'cut-control', label: 'Cut control spine', kind: 'erase', x: 10, y: 29, width: 1, height: 1 },
    { id: 'restore-control', label: 'Restore control spine', kind: 'paint', x: 10, y: 29, width: 1, height: 1, material: MAT.WIRE, props: { orientation: 0 } },
    { id: 'recharge', label: 'Add charged battery', kind: 'paint', x: 14, y: 26, width: 1, height: 1, material: MAT.BATTERY, props: { energy: 1600 } },
  ],
};

export const HEART_PROGRAMS = Object.freeze([...DEFAULT_PROGRAMS, {
  name: 'Physical-arrival rising edge', code: [
    { op: 'signal', reg: 'a', port: 'back' }, { op: 'state', reg: 'b' },
    { op: 'compare', reg: 'b', relation: 'eq', value: 0 }, { op: 'and' },
    { op: 'emit', reg: 'a' }, { op: 'signal', reg: 'a', port: 'back' },
    { op: 'compare', reg: 'a', relation: 'gte', value: 128 }, { op: 'store', reg: 'a' },
  ],
}]);

export function setupMaterialHeart(world, { fuel = 128, cutOutput = false, token = true } = {}) {
  setPrograms(world, HEART_PROGRAMS);
  frame(world, 2, 7, 9, 16);
  rect(world, 3, 8, 7, 14, MAT.WATER);
  rect(world, 10, 22, 1, 14, MAT.WALL);
  rect(world, 20, 22, 1, 14, MAT.WALL);
  rect(world, 10, 35, 11, 1, MAT.WALL);
  world.setCell(10, 21, MAT.PUMP, { orientation: 1 });
  world.setCell(10, 22, MAT.POWER_BUS);
  world.setCell(9, 22, MAT.BATTERY, { energy: 512 });
  rect(world, 17, 21, 7, 1, MAT.WIRE, { orientation: 3 });
  rect(world, 16, 18, 1, 4, MAT.WIRE, { orientation: 0 });
  rect(world, 11, 17, 6, 1, MAT.WIRE, { orientation: 3 });
  rect(world, 10, 17, 1, 4, MAT.WIRE, { orientation: 2 });
  world.setCell(20, 21, MAT.PROGRAM, { orientation: 3, program: DEFAULT_PROGRAMS.length });
  world.setCell(24, 21, MAT.SENSOR, { orientation: 3, program: SENSOR_MODE.CONTACT });
  if (token) world.setCell(25, 21, MAT.NUTRIENT, { resource: 0 });
  for (const [x, y, direction] of [[26, 21, 1], [27, 22, 2], [26, 23, 3], [25, 22, 0]]) {
    world.setCell(x, y, MAT.PUMP, { orientation: direction });
  }
  for (const [x, y, direction] of [[26, 20, 2], [28, 22, 3], [26, 24, 0], [24, 22, 1]]) {
    world.setCell(x, y, MAT.SOURCE, { orientation: direction });
  }
  world.setCell(26, 22, MAT.GENERATOR, { resource: fuel });
  world.setCell(27, 20, MAT.SENSOR, { orientation: 0, program: SENSOR_MODE.CONTACT });
  rect(world, 27, 5, 1, 15, MAT.WIRE, { orientation: 0 });
  world.setCell(28, 23, MAT.SENSOR, { orientation: 1, program: SENSOR_MODE.CONTACT });
  rect(world, 29, 23, 15, 1, MAT.WIRE, { orientation: 1 });
  world.setCell(25, 24, MAT.SENSOR, { orientation: 2, program: SENSOR_MODE.CONTACT });
  rect(world, 25, 25, 1, 11, MAT.WIRE, { orientation: 2 });
  if (cutOutput) world.clearCell(16, 20);
}

export const materialHeart = {
  id: 'material-heart', name: 'The material heart · fuel-paid embodied rhythm',
  category: 'Renaissance machinery', classification: 'PROMOTE',
  description: 'One physical nutrient token circulates through four local pumps. A finite resource converter powers circulation. Corner occupancy produces four phases; a bounded edge detector turns actual arrivals into pulses that transfer water into a separate collector using a second finite battery. No CLOCK cell determines the rhythm.',
  width: 48, height: 40, seed: 1752, ticks: 360, energyMode: 'finite', programs: HEART_PROGRAMS,
  setup: w => setupMaterialHeart(w),
  measure(w) { return { ...energySummary(w), tokenCells: w.count(MAT.NUTRIENT), clocks: w.count(MAT.CLOCK),
    transferredWater: count(w, MAT.WATER, { x: 11, y: 22, width: 9, height: 13 }),
    totalWater: w.count(MAT.WATER), remainingFuel: w.resource[w.index(26, 22)], balance: w.audit().ok }; },
  success(m) { return m.tokenCells === 1 && m.clocks === 0 && m.transferredWater >= 8 && m.totalWater === 98
    && m.actuations > 100 && m.convertedEnergy === 2048 && m.energyBalance && m.balance; },
  annotations: [
    { x: 2, y: 2, text: 'THE MATERIAL HEART' },
    { x: 3, y: 5, text: 'Arrival pulses transfer water' },
    { x: 30, y: 18, text: 'Four phases from one circulating cell' },
    { x: 29, y: 28, text: 'Finite fuel; no electronic clock' },
  ],
  actions: [
    { id: 'cut-heart-output', label: 'Cut heartbeat output', kind: 'erase', x: 16, y: 20, width: 1, height: 1 },
    { id: 'restore-heart-output', label: 'Restore heartbeat output', kind: 'paint', x: 16, y: 20, width: 1, height: 1, material: MAT.WIRE, props: { orientation: 0 } },
    { id: 'refuel-heart', label: 'Refuel converter', kind: 'paint', x: 26, y: 22, width: 1, height: 1, material: MAT.GENERATOR, props: { resource: 128 } },
  ],
};

export function setupThermalOrgan(world, { fuel = 1024, coolingBudget = 8192, controller = true } = {}) {
  thermostat.setup(world);
  world.setCell(13, 10, MAT.POWER_BUS);
  world.setCell(14, 10, MAT.GENERATOR, { resource: fuel });
  world.setEnergy(10, 11, coolingBudget);
  if (!controller) {
    const programs = DEFAULT_PROGRAMS.map((p, i) => i === 2
      ? { name: 'Disabled thermal control', code: [{ op: 'constant', reg: 'a', value: 0 }, { op: 'emit', reg: 'a' }] } : p);
    setPrograms(world, programs);
  }
}

export const thermalOrgan = {
  id: 'thermal-organ', name: 'The thermal organ · finite powered homeostasis',
  category: 'Renaissance regulation', classification: 'PROMOTE',
  description: 'A local hysteretic program senses a physical conductor and controls a heater. A finite resource converter feeds heat input; a separately finite cooler supplies the load. Information amplitude, thermal inventory and energy tokens have independent accounting.',
  width: 40, height: 30, seed: 2309, ticks: 1600, energyMode: 'finite',
  setup: w => setupThermalOrgan(w),
  measure(w) { return { ...thermostat.measure(w), ...energySummary(w), remainingFuel: w.resource[w.index(14, 10)] }; },
  success(m) { return m.temperature >= 30 && m.temperature <= 110 && m.instructionCount === 7
    && m.thermalWork > 1000 && m.convertedEnergy > 0 && m.energyBalance && m.balance; },
  annotations: [
    { x: 2, y: 2, text: 'FINITE THERMAL ORGAN' },
    { x: 17, y: 10, text: 'Finite resource converter' },
    { x: 3, y: 18, text: '45/75 local hysteresis; paid heating and cooling' },
    { x: 3, y: 22, text: 'Model tokens, not calibrated joules' },
  ],
  actions: [
    ...thermostat.actions,
    { id: 'cut-thermal-power', label: 'Cut heater power', kind: 'erase', x: 13, y: 10, width: 1, height: 1 },
    { id: 'restore-thermal-power', label: 'Restore heater power', kind: 'paint', x: 13, y: 10, width: 1, height: 1, material: MAT.POWER_BUS },
  ],
};

export function setupMaterialSorter(world, { selected = MAT.SAND, energy = 256 } = {}) {
  frame(world, 4, 21, 36, 16);
  rect(world, 23, 5, 1, 16, MAT.WALL);
  rect(world, 25, 5, 1, 16, MAT.WALL);
  rect(world, 23, 22, 1, 14, MAT.WALL);
  world.clearCell(23, 21);
  world.clearCell(22, 21);
  world.clearCell(24, 22);
  world.setCell(24, 21, MAT.SORTER, { orientation: 2, program: selected });
  world.setCell(25, 21, MAT.POWER_BUS);
  world.setCell(26, 21, MAT.BATTERY, { energy });
  for (let n = 0; n < 7; n++) world.setCell(24, 6 + 2 * n, n % 2 ? MAT.SALT : MAT.SAND);
}

export const materialSorter = {
  id: 'material-sorter', name: 'The material router · spatial sorting',
  category: 'Renaissance machinery', classification: 'PROMOTE',
  description: 'A mixed granular train settles into one bounded router. Its selected material moves forward into one vessel; other grains enter a lateral vessel. Sorting compares actual local matter and pays for accepted transfers; no scene-owned counters move the grains.',
  width: 48, height: 42, seed: 3451, ticks: 200, energyMode: 'finite',
  setup: w => setupMaterialSorter(w),
  measure(w) { return { ...energySummary(w),
    sandRight: count(w, MAT.SAND, { x: 24, y: 22, width: 15, height: 14 }),
    saltLeft: count(w, MAT.SALT, { x: 5, y: 22, width: 18, height: 14 }),
    sandLeft: count(w, MAT.SAND, { x: 5, y: 22, width: 18, height: 14 }),
    saltRight: count(w, MAT.SALT, { x: 24, y: 22, width: 15, height: 14 }),
    sand: w.count(MAT.SAND), salt: w.count(MAT.SALT), balance: w.audit().ok }; },
  success(m) { return m.sandRight === 4 && m.saltLeft === 3 && m.sandLeft === 0 && m.saltRight === 0
    && m.sand === 4 && m.salt === 3 && m.actuations === 7 && m.energyBalance && m.balance; },
  annotations: [
    { x: 2, y: 2, text: 'MATERIAL ROUTING' },
    { x: 4, y: 8, text: 'The incoming train contains two species' },
    { x: 5, y: 28, text: 'Lateral outlet' },
    { x: 25, y: 28, text: 'Selected outlet' },
    { x: 4, y: 39, text: 'Selection is the router program byte: a material ID.' },
  ],
  actions: [
    { id: 'select-salt', label: 'Select salt forward', kind: 'paint', x: 24, y: 21, width: 1, height: 1, material: MAT.SORTER, props: { orientation: 2, program: MAT.SALT } },
    { id: 'select-sand', label: 'Select sand forward', kind: 'paint', x: 24, y: 21, width: 1, height: 1, material: MAT.SORTER, props: { orientation: 2, program: MAT.SAND } },
    { id: 'cut-router-power', label: 'Cut router power', kind: 'erase', x: 25, y: 21, width: 1, height: 1 },
  ],
};

export function setupPositionMemory(world, { write = true, reset = false, energy = 16, token = true } = {}) {
  for (const y of [12, 28]) {
    if (token) world.setCell(24, y, MAT.NUTRIENT, { resource: 0 });
    world.setCell(25, y, MAT.SHUTTLE, { orientation: 1, energy });
    world.setCell(25, y - 1, MAT.SOURCE, { orientation: 2, state: y === 12 && write ? 1 : 0 });
    world.setCell(25, y + 1, MAT.SOURCE, { orientation: 0, state: y === 12 && reset ? 1 : 0 });
    world.setCell(27, y, MAT.SENSOR, { orientation: 1, program: SENSOR_MODE.CONTACT });
    rect(world, 28, y, 27, 1, MAT.WIRE, { orientation: 1 });
    world.setCell(55, y, MAT.THRESHOLD, { orientation: 1 });
    world.setCell(23, y, MAT.SENSOR, { orientation: 3, program: SENSOR_MODE.CONTACT });
    rect(world, 8, y, 15, 1, MAT.WIRE, { orientation: 3 });
  }
}

export const positionMemory = {
  id: 'position-memory', name: 'Matter-position memory · a physical bit',
  category: 'Embodied computation', classification: 'PROMOTE',
  description: 'A finite-energy reversible shuttle moves a real material token between two positions. Occupancy sensors read the bit; no latch register stores it. Opposed commands hold position. Once written, the bit persists without energy or an active command.',
  width: 64, height: 40, seed: 4051, ticks: 100, energyMode: 'finite',
  setup: w => setupPositionMemory(w),
  measure(w) { return { ...energySummary(w),
    writtenOne: w.material[w.index(26, 12)] === MAT.NUTRIENT,
    retainedZero: w.material[w.index(24, 28)] === MAT.NUTRIENT,
    readOne: signal(w, 55, 12), readZero: signal(w, 8, 28),
    tokens: w.count(MAT.NUTRIENT), abstractLatches: w.count(MAT.LATCH), balance: w.audit().ok }; },
  success(m) { return m.writtenOne && m.retainedZero && m.readOne === 255 && m.readZero >= 128
    && m.tokens === 2 && m.abstractLatches === 0 && m.actuations === 1 && m.energyBalance && m.balance; },
  annotations: [
    { x: 2, y: 2, text: 'MEMORY STORED IN MATTER POSITION' },
    { x: 3, y: 8, text: 'Zero readout ← physical token → one readout' },
    { x: 3, y: 18, text: 'Top bit writes once. Lower bit is an unchanged control.' },
    { x: 3, y: 34, text: 'Disable write before reset. Opposed commands hold.' },
  ],
  actions: [
    { id: 'hold-memory', label: 'Disable write command', kind: 'paint', x: 25, y: 11, width: 1, height: 1, material: MAT.SOURCE, props: { orientation: 2, state: 0 } },
    { id: 'reset-memory', label: 'Apply reset command', kind: 'paint', x: 25, y: 13, width: 1, height: 1, material: MAT.SOURCE, props: { orientation: 0, state: 1 } },
    { id: 'release-reset', label: 'Disable reset command', kind: 'paint', x: 25, y: 13, width: 1, height: 1, material: MAT.SOURCE, props: { orientation: 0, state: 0 } },
    { id: 'write-memory', label: 'Apply write command', kind: 'paint', x: 25, y: 11, width: 1, height: 1, material: MAT.SOURCE, props: { orientation: 2, state: 1 } },
  ],
};

export function setupResourceTree(world, { reserve = 4096, nutrient = 256, variant = 1 } = {}) {
  frame(world, 1, 1, world.width - 2, world.height - 2, MAT.SHELL);
  world.setCell(48, 56, MAT.GROWTH_APEX, { orientation: 0, program: variant, resource: reserve });
  if (nutrient) world.setCell(47, 56, MAT.NUTRIENT, { resource: nutrient });
  world.setCell(48, 58, MAT.SOURCE, { orientation: 0 });
  world.setCell(48, 57, MAT.WIRE, { orientation: 0 });
}

export const resourceTree = {
  id: 'vascular-resource-tree', name: 'The resource tree · directed developmental transport',
  category: 'Renaissance morphogenesis', classification: 'PROMOTE',
  description: 'A funded apex builds a branching material network. Every new cell costs twelve resource units; the differentiated vessels acquire finite nutrients, carry resources along their physical ports and propagate information through their actual grown geometry.',
  width: 96, height: 64, seed: 5514, ticks: 480,
  setup: w => setupResourceTree(w),
  measure(w) { let signallingVessels = 0;
    for (let i = 0; i < w.size; i++) if (w.material[i] === MAT.VESSEL && w.signal[i] > 0) signallingVessels++;
    return { ...morphologySummary(w), signallingVessels, balance: w.audit().ok }; },
  success(m) { return m.vessels >= 120 && m.apices >= 8 && m.signallingVessels >= 60
    && m.harvested === 256 && m.remainingResource + m.resourceSpent === 4352 && m.maxGeneration <= 64 && m.balance; },
  annotations: [
    { x: 3, y: 3, text: 'THE VASCULAR RESOURCE TREE' },
    { x: 3, y: 7, text: 'Directed transport removes the old integer diffusion dead band.' },
    { x: 3, y: 11, text: 'Growth is finite, local and bounded; tissue is immobile.' },
    { x: 53, y: 58, text: 'Root endowment + nutrient acquisition' },
  ],
  actions: [
    { id: 'cut-tree', label: 'Cut vascular trunk', kind: 'erase', x: 48, y: 48, width: 1, height: 3 },
    { id: 'feed-tree', label: 'Supply finite root nutrient', kind: 'paint', x: 47, y: 56, width: 1, height: 1, material: MAT.NUTRIENT, props: { resource: 512 } },
    { id: 'inhibit-tree', label: 'Add local growth barrier', kind: 'paint', x: 37, y: 24, width: 20, height: 1, material: MAT.INHIBITOR },
  ],
};

export function setupRegenerativeCircuit(world, { nutrient = 256, templates = true, damaged = true, energy = 1024 } = {}) {
  frame(world, 56, 8, 16, 17);
  frame(world, 56, 24, 16, 15);
  rect(world, 57, 25, 14, 13, MAT.WATER);
  world.setCell(5, 24, MAT.SOURCE, { orientation: 1 });
  for (let x = 6; x <= 59; x++) {
    if (damaged && x >= 24 && x <= 29) continue;
    world.setCell(x, 24, MAT.TISSUE, { orientation: 1 });
  }
  world.setCell(60, 24, MAT.PUMP, { orientation: 0 });
  world.setCell(61, 24, MAT.BATTERY, { energy });
  if (templates) for (let x = 20; x <= 33; x++) world.setCell(x, 25, MAT.SCAFFOLD,
    { orientation: 0, program: 1, state: MAT.TISSUE, resource: 0 });
  world.setCell(19, 25, MAT.VESSEL, { orientation: 1 });
  if (nutrient) world.setCell(18, 25, MAT.NUTRIENT, { resource: nutrient });
}

export const regenerativeCircuit = {
  id: 'regenerative-circuit', name: 'The regenerative circuit · structural memory restores work',
  category: 'Renaissance repair', classification: 'PROMOTE',
  description: 'Six missing cells disconnect a powered pump. An intact physical template rail acquires and distributes finite resource, then reconstructs adjacent channels. Real signal propagation and water lifting recover. Damage that also removes the template is deliberately unrecoverable.',
  width: 80, height: 48, seed: 6811, ticks: 600, energyMode: 'finite',
  setup: w => setupRegenerativeCircuit(w),
  measure(w) { return { ...morphologySummary(w), ...energySummary(w),
    outputSignal: signal(w, 59, 24), elevatedWater: count(w, MAT.WATER,
      { x: 57, y: 9, width: 14, height: 15 }), totalWater: w.count(MAT.WATER), balance: w.audit().ok }; },
  success(m) { return m.repairCells === 6 && m.resourceSpent === 48 && m.outputSignal >= 128
    && m.elevatedWater >= 4 && m.totalWater === 182 && m.remainingResource + m.resourceSpent === 256
    && m.energyBalance && m.balance; },
  annotations: [
    { x: 3, y: 3, text: 'THE REGENERATIVE CIRCUIT' },
    { x: 3, y: 7, text: 'Real missing path → local reconstruction → recovered physical work' },
    { x: 18, y: 20, text: 'Six-cell lesion' },
    { x: 18, y: 30, text: 'A surviving physical rail stores adjacent templates' },
    { x: 4, y: 43, text: '256 resource; 8 per repair. Removing the rail defeats recovery.' },
  ],
  actions: [
    { id: 'repeat-lesion', label: 'Cut six signal cells', kind: 'erase', x: 24, y: 24, width: 6, height: 1 },
    { id: 'destroy-templates', label: 'Destroy corresponding templates', kind: 'erase', x: 24, y: 25, width: 6, height: 1 },
    { id: 'refeed-rail', label: 'Supply finite repair nutrient', kind: 'paint', x: 18, y: 25, width: 1, height: 1, material: MAT.NUTRIENT, props: { resource: 256 } },
  ],
};

export function setupMorphogenicMachine(world, { resource = 256, inhibited = false, energy = 512 } = {}) {
  frame(world, 40, 5, 20, 16);
  frame(world, 40, 20, 20, 18);
  rect(world, 41, 21, 18, 16, MAT.WATER);
  world.setCell(5, 20, MAT.SOURCE, { orientation: 1 });
  world.setCell(6, 20, MAT.GROWTH_APEX, { orientation: 1, resource });
  rect(world, 28, 20, 17, 1, MAT.WIRE, { orientation: 1 });
  world.setCell(45, 20, MAT.PUMP, { orientation: 0 });
  world.setCell(46, 20, MAT.BATTERY, { energy });
  if (inhibited) world.setCell(18, 19, MAT.INHIBITOR);
}

export const morphogenicMachine = {
  id: 'morphogenic-machine', name: 'The morphogenic machine · construction closes the loop',
  category: 'Functional morphology', classification: 'PROMOTE',
  description: 'A finite reserve builds the missing control pathway. An apex locally recognizes a channel at contact and pays for terminal differentiation. Only the resulting material connection can command the finite-powered pump. Insufficient resource or a local inhibitor prevents function.',
  width: 72, height: 44, seed: 7721, ticks: 400, energyMode: 'finite',
  setup: w => setupMorphogenicMachine(w),
  measure(w) { return { ...morphologySummary(w), ...energySummary(w),
    outputSignal: signal(w, 44, 20), elevatedWater: count(w, MAT.WATER,
      { x: 41, y: 6, width: 18, height: 14 }), totalWater: w.count(MAT.WATER), balance: w.audit().ok }; },
  success(m) { return m.vessels === 22 && m.growthCells === 21 && m.terminalDifferentiations === 1
    && m.resourceSpent === 256 && m.remainingResource === 0 && m.outputSignal >= 128
    && m.elevatedWater >= 5 && m.totalWater === 288 && m.energyBalance && m.balance; },
  annotations: [
    { x: 3, y: 3, text: 'THE MORPHOGENIC MACHINE' },
    { x: 3, y: 10, text: 'The missing pathway must be constructed from finite resource.' },
    { x: 5, y: 24, text: '256 resource = 21 new cells × 12 + terminal differentiation × 4' },
    { x: 3, y: 40, text: 'Actual geometry closes the information path and enables work.' },
  ],
  actions: [
    { id: 'block-construction', label: 'Add local growth inhibitor', kind: 'paint', x: 18, y: 19, width: 1, height: 1, material: MAT.INHIBITOR },
    { id: 'release-construction', label: 'Remove local inhibitor', kind: 'erase', x: 18, y: 19, width: 1, height: 1 },
    { id: 'cut-grown-path', label: 'Cut the grown pathway', kind: 'erase', x: 18, y: 20, width: 1, height: 1 },
    { id: 'restore-grown-path', label: 'Restore one vessel', kind: 'paint', x: 18, y: 20, width: 1, height: 1, material: MAT.VESSEL, props: { orientation: 1 } },
  ],
};

export const RENAISSANCE_EXPERIMENTS = Object.freeze([
  finiteEnergyLift, materialHeart, thermalOrgan, materialSorter, positionMemory,
  resourceTree, regenerativeCircuit, morphogenicMachine,
]);
