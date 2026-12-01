import { MAT } from '../core/materials.js';
import { DEFAULT_PROGRAMS, SENSOR_MODE, setPrograms } from '../materials/computation.js';

const at = (world, x, y) => world.index(x, y);
const signal = (world, x, y) => world.signal[at(world, x, y)];
const state = (world, x, y) => world.state[at(world, x, y)];

function line(world, x0, y0, x1, y1, material = MAT.WALL, props = {}) {
  const dx = Math.sign(x1 - x0);
  const dy = Math.sign(y1 - y0);
  if (dx && dy) throw new Error('Scene lines must be axis aligned');
  const count = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let n = 0; n <= count; n += 1) world.setCell(x0 + dx * n, y0 + dy * n, material, props);
}

function rectangle(world, x, y, width, height, material, props = {}) {
  for (let yy = y; yy < y + height; yy += 1) {
    for (let xx = x; xx < x + width; xx += 1) world.setCell(xx, yy, material, props);
  }
}

function vessel(world, left, top, right, bottom) {
  line(world, left, top, left, bottom);
  line(world, right, top, right, bottom);
  line(world, left, bottom, right, bottom);
}

function countIn(world, material, left, top, right, bottom) {
  let count = 0;
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) count += Number(world.material[at(world, x, y)] === material);
  }
  return count;
}

function intactBalance(world) { return world.audit().ok; }

export const autonomousPump = {
  id: 'autonomous-pump',
  name: 'Autonomous five-stage lift pump',
  description: 'A water sensor supplies a directed control spine. Five local pumps lift water into an elevated basin; each transfer conserves the complete water cell.',
  width: 48, height: 40, seed: 101, ticks: 500,
  annotations: [
    { x: 3, y: 2, text: 'Water detection → signal spine → five pumps → elevated basin' },
    { x: 15, y: 12, text: 'Upper collection basin' },
    { x: 23, y: 28, text: 'Finite lower reservoir' },
    { x: 3, y: 36, text: 'Cut the control spine at the marked gap; paint it back to resume.' },
  ],
  actions: [
    { id: 'cut-spine', label: 'Cut control spine', kind: 'erase', x: 10, y: 21, width: 1, height: 1 },
    { id: 'repair-spine', label: 'Restore control spine', kind: 'paint', x: 10, y: 21, width: 1, height: 1, material: MAT.WIRE, props: { orientation: 0 } },
  ],
  setup(world) {
    vessel(world, 4, 24, 21, 33);
    rectangle(world, 5, 25, 16, 8, MAT.WATER);
    vessel(world, 11, 9, 32, 16);
    line(world, 11, 17, 11, 25);
    line(world, 13, 17, 13, 24);
    line(world, 10, 15, 10, 25, MAT.WIRE, { orientation: 0 });
    world.setCell(10, 26, MAT.SENSOR, { orientation: 0, program: SENSOR_MODE.WATER });
    for (let y = 16; y <= 24; y += 2) {
      world.setCell(10, y, MAT.SPLITTER, { orientation: 0 });
      world.setCell(11, y, MAT.WIRE, { orientation: 1 });
      world.setCell(12, y, MAT.PUMP, { orientation: 0 });
    }
  },
  measure(world) {
    return {
      elevatedWater: countIn(world, MAT.WATER, 12, 9, 31, 15),
      totalWater: world.count(MAT.WATER),
      sensor: signal(world, 10, 26),
      topPump: signal(world, 12, 16),
      balance: intactBalance(world),
    };
  },
  success(m) { return m.elevatedWater >= 4 && m.totalWater > 80 && m.balance; },
};

export const materialComputer = {
  id: 'material-computer',
  name: 'Two-input material computer',
  description: 'Confined water and a hot physical sample feed an AND gate. A material latch remembers coincidence and drives a pump. Cutting its actual output pathway disables physical work; rebuilding it restores communication.',
  width: 72, height: 48, seed: 207, ticks: 400,
  annotations: [
    { x: 3, y: 3, text: 'WATER + HEAT → AND → MEMORY → PUMP' },
    { x: 3, y: 18, text: 'Water input' },
    { x: 17, y: 7, text: 'Hot sample' },
    { x: 28, y: 12, text: 'Reset input' },
    { x: 33, y: 18, text: 'Severable signal path' },
    { x: 48, y: 25, text: 'Elevated water = physical output' },
    { x: 49, y: 44, text: 'Finite source reservoir' },
  ],
  actions: [
    { id: 'cut-output', label: 'Cut output pathway', kind: 'erase', x: 36, y: 15, width: 1, height: 1 },
    { id: 'repair-output', label: 'Rebuild output pathway', kind: 'paint', x: 36, y: 15, width: 1, height: 1, material: MAT.WIRE, props: { orientation: 1 } },
    { id: 'remove-water-input', label: 'Remove water input', kind: 'erase', x: 7, y: 15, width: 1, height: 1 },
    { id: 'restore-water-input', label: 'Restore water input', kind: 'paint', x: 7, y: 15, width: 1, height: 1, material: MAT.WATER },
    { id: 'reset-memory', label: 'Apply reset signal', kind: 'paint', x: 29, y: 14, width: 1, height: 1, material: MAT.SOURCE, props: { orientation: 2, state: 1 } },
    { id: 'release-reset', label: 'Release reset', kind: 'paint', x: 29, y: 14, width: 1, height: 1, material: MAT.SOURCE, props: { orientation: 2, state: 0 } },
  ],
  setup(world) {
    rectangle(world, 6, 14, 3, 3, MAT.INSULATOR);
    world.setCell(7, 15, MAT.WATER);
    world.setCell(8, 15, MAT.SENSOR, { orientation: 1, program: SENSOR_MODE.WATER });
    line(world, 9, 15, 21, 15, MAT.WIRE, { orientation: 1 });
    rectangle(world, 21, 9, 3, 3, MAT.INSULATOR);
    world.setCell(22, 10, MAT.HEATER, { temperature: 80, state: 4, program: 0 });
    world.setCell(22, 11, MAT.SENSOR, { orientation: 2, program: SENSOR_MODE.HOT, state: 60 });
    line(world, 22, 12, 22, 14, MAT.WIRE, { orientation: 2 });
    world.setCell(22, 15, MAT.AND, { orientation: 1 });
    line(world, 23, 15, 28, 15, MAT.WIRE, { orientation: 1 });
    world.setCell(29, 15, MAT.LATCH, { orientation: 1 });
    world.setCell(29, 14, MAT.SOURCE, { orientation: 2, state: 0 });
    line(world, 30, 15, 42, 15, MAT.WIRE, { orientation: 1 });
    line(world, 43, 15, 43, 32, MAT.WIRE, { orientation: 2 });
    world.setCell(43, 32, MAT.WIRE, { orientation: 1 });
    line(world, 44, 32, 49, 32, MAT.WIRE, { orientation: 1 });
    vessel(world, 46, 25, 64, 32);
    vessel(world, 46, 33, 64, 43);
    rectangle(world, 47, 33, 17, 10, MAT.WATER);
    line(world, 46, 32, 49, 32, MAT.WIRE, { orientation: 1 });
    world.setCell(50, 32, MAT.PUMP, { orientation: 0 });
  },
  measure(world) {
    return {
      waterInput: signal(world, 8, 15),
      heatInput: signal(world, 22, 11),
      conjunction: signal(world, 22, 15),
      remembered: state(world, 29, 15),
      pumpSignal: signal(world, 50, 32),
      elevatedWater: countIn(world, MAT.WATER, 47, 25, 63, 31),
      totalWater: world.count(MAT.WATER),
      balance: intactBalance(world),
    };
  },
  success(m) {
    return m.waterInput === 255 && m.heatInput === 255 && m.remembered === 1 && m.pumpSignal >= 128
      && m.elevatedWater >= 3 && m.totalWater === 171 && m.balance;
  },
};

export const thermostat = {
  id: 'thermostatic-regulator',
  name: 'Programmable thermal regulator',
  description: 'A seven-instruction local material program senses a neighboring conductor, retains hysteresis state and switches an adjacent heater. A continuous cooler is an explicit environmental load.',
  width: 40, height: 30, seed: 309, ticks: 1200,
  annotations: [
    { x: 3, y: 3, text: 'Local temperature → 45/75 hysteresis → controlled heater' },
    { x: 4, y: 18, text: 'The purple cell contains the bounded seven-operation program.' },
    { x: 4, y: 21, text: 'Use the temperature overlay and inspect the central conductor.' },
  ],
  actions: [
    { id: 'remove-controller', label: 'Remove controller', kind: 'erase', x: 11, y: 10, width: 1, height: 1 },
    { id: 'restore-controller', label: 'Restore controller', kind: 'paint', x: 11, y: 10, width: 1, height: 1, material: MAT.PROGRAM, props: { orientation: 1, program: 2 } },
  ],
  setup(world) {
    setPrograms(world, DEFAULT_PROGRAMS);
    rectangle(world, 7, 7, 8, 7, MAT.INSULATOR);
    rectangle(world, 8, 8, 6, 5, MAT.METAL);
    world.setCell(11, 10, MAT.PROGRAM, { orientation: 1, program: 2 });
    world.setCell(12, 10, MAT.HEATER, { program: 1, state: 16 });
    world.setCell(10, 11, MAT.COOLER, { program: 0, state: 2 });
  },
  measure(world) {
    return {
      temperature: world.temperature[at(world, 10, 10)],
      controller: signal(world, 11, 10),
      heater: signal(world, 12, 10),
      hysteresisState: state(world, 11, 10),
      instructionCount: world.metrics.instructions,
      balance: intactBalance(world),
    };
  },
  success(m) { return m.temperature >= 30 && m.temperature <= 110 && m.instructionCount === 7 && m.balance; },
};

export const logicFoundry = {
  id: 'logic-foundry',
  name: 'Local logic and memory foundry',
  description: 'Orientation-sensitive Boolean gates, regenerative thresholds, memory and a clock are assembled from the same editable material cells as every machine.',
  width: 60, height: 48, seed: 411, ticks: 80,
  annotations: [
    { x: 2, y: 2, text: 'Inputs on back and left; output points right. Reset dominates latch set.' },
    { x: 3, y: 8, text: 'NOT' }, { x: 3, y: 15, text: 'AND' },
    { x: 3, y: 22, text: 'OR' }, { x: 3, y: 29, text: 'XOR' },
    { x: 3, y: 36, text: 'LATCH' }, { x: 3, y: 43, text: 'CLOCK' },
  ],
  setup(world) {
    const rows = [
      [8, MAT.NOT, 1, 0], [15, MAT.AND, 1, 1], [22, MAT.OR, 0, 1],
      [29, MAT.XOR, 1, 1], [36, MAT.LATCH, 1, 0],
    ];
    for (const [y, gate, inputA, inputB] of rows) {
      world.setCell(12, y, MAT.SOURCE, { orientation: 1, state: inputA });
      line(world, 13, y, 19, y, MAT.WIRE, { orientation: 1 });
      world.setCell(20, y - 4, MAT.SOURCE, { orientation: 2, state: inputB });
      line(world, 20, y - 3, 20, y - 1, MAT.WIRE, { orientation: 2 });
      world.setCell(20, y, gate, { orientation: 1 });
      line(world, 21, y, 35, y, MAT.WIRE, { orientation: 1 });
      world.setCell(36, y, MAT.THRESHOLD, { orientation: 1, state: 128 });
    }
    world.setCell(12, 43, MAT.CLOCK, { orientation: 1, state: 6 });
    line(world, 13, 43, 36, 43, MAT.WIRE, { orientation: 1 });
  },
  measure(world) {
    return {
      not: signal(world, 36, 8), and: signal(world, 36, 15),
      or: signal(world, 36, 22), xor: signal(world, 36, 29),
      remembered: state(world, 20, 36), clock: signal(world, 12, 43),
      balance: intactBalance(world),
    };
  },
  success(m) { return m.not === 0 && m.and === 255 && m.or === 255 && m.xor === 0 && m.remembered === 1 && m.balance; },
};

export const signalChannel = {
  id: 'signal-channel',
  name: 'Information propagation and damage',
  description: 'A finite-amplitude directed channel propagates exactly one cell per tick with one signal unit of attenuation per wire cell. Its physical gap cuts communication.',
  width: 64, height: 24, seed: 503, ticks: 80,
  annotations: [
    { x: 3, y: 3, text: 'One cell/tick; one amplitude unit/cell; no zero-time wire network.' },
    { x: 24, y: 15, text: 'Cut here, wait for the downstream signal to drain, then restore.' },
  ],
  actions: [
    { id: 'cut-wire', label: 'Cut channel', kind: 'erase', x: 30, y: 10, width: 1, height: 1 },
    { id: 'restore-wire', label: 'Restore channel', kind: 'paint', x: 30, y: 10, width: 1, height: 1, material: MAT.WIRE, props: { orientation: 1 } },
  ],
  setup(world) {
    world.setCell(4, 10, MAT.SOURCE, { orientation: 1, state: 1 });
    line(world, 5, 10, 55, 10, MAT.WIRE, { orientation: 1 });
    world.setCell(56, 10, MAT.THRESHOLD, { orientation: 1, state: 128 });
  },
  measure(world) { return { source: signal(world, 4, 10), endpoint: signal(world, 55, 10), threshold: signal(world, 56, 10), balance: intactBalance(world) }; },
  success(m) { return m.source === 255 && m.endpoint === 204 && m.threshold === 255 && m.balance; },
};

export const CIRCUIT_EXPERIMENTS = Object.freeze([materialComputer, autonomousPump, thermostat, logicFoundry, signalChannel]);
