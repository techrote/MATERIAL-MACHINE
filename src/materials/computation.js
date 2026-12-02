import { MAT, MATERIALS } from '../core/materials.js';
import { vesselPorts } from './morphogenesis.js';

export const SIGNAL_HIGH = 128;
export const SIGNAL_MAX = 255;
export const MAX_PROGRAMS = 256;
export const MAX_INSTRUCTIONS = 16;
export const SENSOR_MODE = Object.freeze({ CONTACT: 0, HOT: 1, WATER: 2, RESOURCE: 3, COLD: 4 });
export const PROBE_MODE = Object.freeze({ ENERGY: 0, FILL: 1 });

const EMITTERS = new Set([
  MAT.WIRE, MAT.SOURCE, MAT.SWITCH, MAT.NOT, MAT.AND, MAT.OR, MAT.XOR,
  MAT.LATCH, MAT.CLOCK, MAT.SENSOR, MAT.PROGRAM, MAT.TISSUE, MAT.THRESHOLD, MAT.SPLITTER,
  MAT.VESSEL, MAT.PROBE,
]);
const PORTS = Object.freeze({ front: 0, right: 1, back: 2, left: 3 });
const REGISTERS = new Set(['a', 'b']);
const RELATIONS = new Set(['eq', 'ne', 'gt', 'gte', 'lt', 'lte']);
const OWN_KEYS = Object.freeze({
  constant: ['op', 'reg', 'value'],
  signal: ['op', 'reg', 'port'],
  temperature: ['op', 'reg', 'port'],
  material: ['op', 'reg', 'port'],
  resource: ['op', 'reg', 'port'],
  energy: ['op', 'reg', 'port'],
  add: ['op', 'reg', 'value'],
  state: ['op', 'reg'],
  compare: ['op', 'reg', 'relation', 'value'],
  and: ['op'], or: ['op'], xor: ['op'], not: ['op', 'reg'],
  latch: ['op'], store: ['op', 'reg'], emit: ['op', 'reg'], pump: ['op'],
});

function integer(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be an integer in ${min}..${max}`);
  }
}

/** Validate data, never executable source. Returned programs are deeply frozen. */
export function validatePrograms(programs) {
  if (!Array.isArray(programs) || programs.length > MAX_PROGRAMS) {
    throw new RangeError(`programs must be an array of at most ${MAX_PROGRAMS} programs`);
  }
  for (let p = 0; p < programs.length; p += 1) {
    if (!Object.hasOwn(programs, p)) throw new TypeError(`program ${p} is missing`);
  }
  return Object.freeze(programs.map((program, p) => {
    if (!program || typeof program !== 'object' || Array.isArray(program)
      || !Object.hasOwn(program, 'name') || !Object.hasOwn(program, 'code')
      || Object.keys(program).some((key) => !['name', 'code'].includes(key))) {
      throw new TypeError(`program ${p} must contain only name and code`);
    }
    if (typeof program.name !== 'string' || program.name.length < 1 || program.name.length > 80) {
      throw new TypeError(`program ${p} needs a name of 1..80 characters`);
    }
    if (!Array.isArray(program.code) || program.code.length < 1 || program.code.length > MAX_INSTRUCTIONS) {
      throw new RangeError(`program ${p} needs 1..${MAX_INSTRUCTIONS} instructions`);
    }
    for (let k = 0; k < program.code.length; k += 1) {
      if (!Object.hasOwn(program.code, k)) throw new TypeError(`program ${p} instruction ${k} is missing`);
    }
    const code = program.code.map((instruction, k) => {
      const label = `program ${p} instruction ${k}`;
      if (!instruction || typeof instruction !== 'object' || Array.isArray(instruction)) {
        throw new TypeError(`${label} must be an instruction object`);
      }
      const keys = typeof instruction.op === 'string' && Object.hasOwn(OWN_KEYS, instruction.op)
        ? OWN_KEYS[instruction.op] : undefined;
      if (!keys || keys.some((key) => !Object.hasOwn(instruction, key))
        || Object.keys(instruction).some((key) => !keys.includes(key))) {
        throw new TypeError(`${label} has an unknown operation or field`);
      }
      if (keys.includes('reg') && !REGISTERS.has(instruction.reg)) throw new TypeError(`${label} has an invalid register`);
      if (keys.includes('port') && (typeof instruction.port !== 'string'
        || (!Object.hasOwn(PORTS, instruction.port) && instruction.port !== 'self'))) {
        throw new TypeError(`${label} has an invalid port`);
      }
      if (instruction.op === 'signal' && instruction.port === 'self') throw new TypeError(`${label}: signal needs a neighbor port`);
      if (keys.includes('value')) integer(instruction.value, -32768, 65535, `${label} value`);
      if (keys.includes('relation') && !RELATIONS.has(instruction.relation)) throw new TypeError(`${label} has an invalid comparison`);
      return Object.freeze({ ...instruction });
    });
    return Object.freeze({ name: program.name, code: Object.freeze(code) });
  }));
}

export const DEFAULT_PROGRAMS = validatePrograms([
  {
    name: 'Two-input reset-priority memory',
    code: [
      { op: 'signal', reg: 'a', port: 'back' },
      { op: 'signal', reg: 'b', port: 'left' },
      { op: 'latch' },
      { op: 'emit', reg: 'a' },
    ],
  },
  {
    name: 'Water detector',
    code: [
      { op: 'material', reg: 'a', port: 'back' },
      { op: 'compare', reg: 'a', relation: 'eq', value: MAT.WATER },
      { op: 'emit', reg: 'a' },
    ],
  },
  {
    name: 'Hysteretic thermostat (45–75 degrees)',
    code: [
      { op: 'temperature', reg: 'a', port: 'back' },
      { op: 'compare', reg: 'a', relation: 'gte', value: 75 },
      { op: 'temperature', reg: 'b', port: 'back' },
      { op: 'compare', reg: 'b', relation: 'lte', value: 45 },
      { op: 'latch' },
      { op: 'not', reg: 'a' },
      { op: 'emit', reg: 'a' },
    ],
  },
  {
    name: 'Threshold-controlled pump',
    code: [
      { op: 'signal', reg: 'a', port: 'left' },
      { op: 'compare', reg: 'a', relation: 'gte', value: SIGNAL_HIGH },
      { op: 'pump' },
      { op: 'emit', reg: 'a' },
    ],
  },
]);

export function relativeDirection(orientation, port) {
  return (orientation + PORTS[port]) & 3;
}

/** Does this material expose an output toward a given cardinal direction? */
export function emitsToward(world, index, direction) {
  if (index < 0 || !EMITTERS.has(world.material[index])) return false;
  const facing = world.orientation[index] & 3;
  if (world.material[index] === MAT.VESSEL) return Boolean(vesselPorts(world, index) & (1 << direction));
  return world.material[index] === MAT.SPLITTER
    ? direction !== ((facing + 2) & 3)
    : direction === facing;
}

/** A port samples only a physical neighbor with an output pointing at the cell. */
export function signalAtPort(world, signals, index, direction) {
  const neighbor = world.neighbor(index, direction);
  return neighbor >= 0 && emitsToward(world, neighbor, (direction + 2) & 3) ? signals[neighbor] : 0;
}

function maxInput(context, omitFront = false) {
  let value = 0;
  for (let direction = 0; direction < 4; direction += 1) {
    if (omitFront && direction === context.facing) continue;
    value = Math.max(value, signalAtPort(context.world, context.signals, context.index, direction));
  }
  return value;
}

function portInput(context, port) {
  return signalAtPort(context.world, context.signals, context.index, relativeDirection(context.facing, port));
}

function sensedIndex(context, port = 'back') {
  return port === 'self' ? context.index : context.world.neighbor(context.index, relativeDirection(context.facing, port));
}

function requestPump(context, enabled) {
  if (!enabled) return;
  const { world, index, facing } = context;
  const source = world.neighbor(index, (facing + 2) & 3);
  const destination = world.neighbor(index, facing);
  if (source < 0 || destination < 0 || world.material[destination] !== MAT.EMPTY) return;
  if (![MAT.WATER, MAT.ACID, MAT.NUTRIENT].includes(world.material[source])) return;
  if (world.queueMove(source, destination, { priority: 2, reason: 'pump', maxDistance: 2, energySource: index, energyCost: 8 })) {
    context.stats.actuatorRequests += 1;
  }
}

function requestPiston(context, enabled) {
  if (!enabled) return;
  const { world, index, facing } = context;
  const source = world.neighbor(index, facing);
  const destination = source < 0 ? -1 : world.neighbor(source, facing);
  if (source < 0 || destination < 0 || world.material[destination] !== MAT.EMPTY) return;
  if (![MAT.SAND, MAT.WATER, MAT.ACID, MAT.NUTRIENT, MAT.SALT, MAT.ASH, MAT.BRITTLE].includes(world.material[source])) return;
  if (world.queueMove(source, destination, { priority: 2, reason: 'piston', maxDistance: 1, energySource: index, energyCost: 4 })) {
    context.stats.actuatorRequests += 1;
  }
}

function requestConveyor(context, enabled) {
  if (!enabled) return;
  const { world, index, facing } = context;
  const source = world.neighbor(index, 0);
  const destination = source < 0 ? -1 : world.neighbor(source, facing);
  if (source < 0 || destination < 0 || world.material[destination] !== MAT.EMPTY) return;
  if (![MAT.SAND, MAT.WATER, MAT.ACID, MAT.NUTRIENT, MAT.SALT, MAT.ASH].includes(world.material[source])) return;
  if (world.queueMove(source, destination, { priority: 2, reason: 'conveyor', maxDistance: 1, energySource: index, energyCost: 4 })) {
    context.stats.actuatorRequests += 1;
  }
}

/** A bounded local material comparison chooses one of two physical outlets. */
function requestSorter(context, enabled) {
  if (!enabled) return;
  const { world, index, facing } = context;
  const source = world.neighbor(index, (facing + 2) & 3);
  if (source < 0 || world.material[source] === MAT.EMPTY) return;
  const sourceMaterial = world.material[source];
  if (MATERIALS[sourceMaterial].motion === 'static' && sourceMaterial !== MAT.NUTRIENT) return;
  const direction = sourceMaterial === world.program[index] ? facing : (facing + 1) & 3;
  const destination = world.neighbor(index, direction);
  if (destination < 0 || world.material[destination] !== MAT.EMPTY) return;
  if (world.queueMove(source, destination, { priority: 2, reason: 'material-routing', maxDistance: 2,
    energySource: index, energyCost: 8 })) context.stats.actuatorRequests++;
}

function requestShuttle(context) {
  const forward = portInput(context, 'left') >= SIGNAL_HIGH;
  const backward = portInput(context, 'right') >= SIGNAL_HIGH;
  if (forward === backward) return 0;
  const { world, index, facing } = context;
  const direction = forward ? facing : (facing + 2) & 3;
  const source = world.neighbor(index, (direction + 2) & 3);
  const destination = world.neighbor(index, direction);
  if (source >= 0 && destination >= 0 && world.material[source] !== MAT.EMPTY
    && (MATERIALS[world.material[source]].motion !== 'static' || world.material[source] === MAT.NUTRIENT)
    && world.queueMove(source, destination, { priority: 2, reason: 'material-shuttle', maxDistance: 2,
      energySource: index, energyCost: 8 })) context.stats.actuatorRequests++;
  return 255;
}

const comparisons = Object.freeze({
  eq: (a, b) => a === b, ne: (a, b) => a !== b, gt: (a, b) => a > b,
  gte: (a, b) => a >= b, lt: (a, b) => a < b, lte: (a, b) => a <= b,
});

function evaluateProgram(context) {
  const { world, index } = context;
  const program = context.programs[world.program[index]];
  if (!program) {
    context.stats.missingPrograms += 1;
    return 0;
  }
  let a = 0;
  let b = 0;
  let state = world.state[index];
  let output = 0;
  let pump = false;
  // The validated code contains no jumps, recursion, dynamic calls or loops.
  // The runtime cap remains even if callers bypass the supported setter.
  const count = Math.min(program.code.length, MAX_INSTRUCTIONS);
  for (let pc = 0; pc < count; pc += 1) {
    const instruction = program.code[pc];
    let value = instruction.reg === 'a' ? a : b;
    let assign = false;
    let neighbor;
    context.stats.instructions += 1;
    switch (instruction.op) {
      case 'constant': value = instruction.value; assign = true; break;
      case 'signal': value = portInput(context, instruction.port); assign = true; break;
      case 'temperature':
      case 'resource':
      case 'material':
        neighbor = sensedIndex(context, instruction.port);
        value = neighbor < 0 ? (instruction.op === 'temperature' ? 20 : 0) : world[instruction.op][neighbor];
        assign = true;
        break;
      case 'state': value = state; assign = true; break;
      case 'compare': value = comparisons[instruction.relation](value, instruction.value) ? 255 : 0; assign = true; break;
      case 'energy':
        neighbor = sensedIndex(context, instruction.port);
        value = neighbor < 0 || !world.energy ? 0 : world.energy[neighbor];
        assign = true;
        break;
      case 'add': value = Math.max(-32768, Math.min(65535, value + instruction.value)); assign = true; break;
      case 'not': value = value >= SIGNAL_HIGH ? 0 : 255; assign = true; break;
      case 'and': a = a >= SIGNAL_HIGH && b >= SIGNAL_HIGH ? 255 : 0; break;
      case 'or': a = a >= SIGNAL_HIGH || b >= SIGNAL_HIGH ? 255 : 0; break;
      case 'xor': a = (a >= SIGNAL_HIGH) !== (b >= SIGNAL_HIGH) ? 255 : 0; break;
      case 'latch': state = b >= SIGNAL_HIGH ? 0 : a >= SIGNAL_HIGH ? 1 : state & 1; a = state ? 255 : 0; break;
      case 'store': state = Math.min(65535, Math.max(0, value)); break;
      case 'emit': output = Math.min(255, Math.max(0, value)); break;
      case 'pump': pump ||= a >= SIGNAL_HIGH; break;
      default: throw new TypeError(`unsupported material instruction: ${instruction.op}`);
    }
    if (assign) {
      if (instruction.reg === 'a') a = value;
      else b = value;
    }
  }
  if (world.state[index] !== state) {
    world.state[index] = state;
    world.markChanged(index);
  }
  requestPump(context, pump);
  return output;
}

function sensor(context) {
  const { world, index } = context;
  const neighbor = sensedIndex(context);
  if (neighbor < 0) return 0;
  const threshold = world.state[index];
  switch (world.program[index]) {
    case SENSOR_MODE.CONTACT: return world.material[neighbor] !== MAT.EMPTY ? 255 : 0;
    case SENSOR_MODE.HOT: return world.temperature[neighbor] >= (threshold || 60) ? 255 : 0;
    case SENSOR_MODE.WATER: return world.material[neighbor] === MAT.WATER ? 255 : 0;
    case SENSOR_MODE.RESOURCE: return world.resource[neighbor] >= (threshold || 1) ? 255 : 0;
    case SENSOR_MODE.COLD: return world.temperature[neighbor] <= (threshold || 40) ? 255 : 0;
    default: return 0;
  }
}

// New sensor vocabulary has its own material identity. Historically unknown
// SENSOR program bytes remain inert, including in accepted version-1 worlds.
function probe(context) {
  const { world, index } = context;
  const neighbor = sensedIndex(context);
  if (neighbor < 0) return 0;
  const threshold = world.state[index] || 1;
  switch (world.program[index]) {
    case PROBE_MODE.ENERGY: return world.energy && world.energy[neighbor] >= threshold ? 255 : 0;
    case PROBE_MODE.FILL: {
      let occupied = Number(world.material[neighbor] === MAT.WATER);
      for (let direction = 0; direction < 4; direction++) {
        const adjacent = world.neighbor(neighbor, direction);
        if (adjacent >= 0 && world.material[adjacent] === MAT.WATER) occupied++;
      }
      return occupied >= threshold ? 255 : 0;
    }
    default: return 0;
  }
}

const RULES = new Map([
  [MAT.SOURCE, (c) => c.world.state[c.index] & 1 ? 255 : 0],
  [MAT.WIRE, (c) => Math.max(0, maxInput(c, true) - 1)],
  [MAT.TISSUE, (c) => Math.max(0, maxInput(c, true) - 1)],
  [MAT.VESSEL, (c) => {
    const mask = vesselPorts(c.world, c.index);
    let incoming = 0;
    for (let d = 0; d < 4; d++) if (!(mask & (1 << d))) {
      incoming = Math.max(incoming, signalAtPort(c.world, c.signals, c.index, d));
    }
    return Math.max(0, incoming - 1);
  }],
  [MAT.SPLITTER, (c) => Math.max(0, portInput(c, 'back') - 1)],
  [MAT.SWITCH, (c) => c.world.state[c.index] & 1 ? Math.max(0, maxInput(c, true) - 1) : 0],
  [MAT.NOT, (c) => portInput(c, 'back') >= SIGNAL_HIGH ? 0 : 255],
  [MAT.AND, (c) => portInput(c, 'back') >= SIGNAL_HIGH && portInput(c, 'left') >= SIGNAL_HIGH ? 255 : 0],
  [MAT.OR, (c) => portInput(c, 'back') >= SIGNAL_HIGH || portInput(c, 'left') >= SIGNAL_HIGH ? 255 : 0],
  [MAT.XOR, (c) => (portInput(c, 'back') >= SIGNAL_HIGH) !== (portInput(c, 'left') >= SIGNAL_HIGH) ? 255 : 0],
  [MAT.THRESHOLD, (c) => maxInput(c, true) >= (c.world.state[c.index] || SIGNAL_HIGH) ? 255 : 0],
  [MAT.LATCH, (c) => {
    const next = portInput(c, 'left') >= SIGNAL_HIGH ? 0
      : portInput(c, 'back') >= SIGNAL_HIGH ? 1 : c.world.state[c.index] & 1;
    if (next !== c.world.state[c.index]) {
      c.world.state[c.index] = next;
      c.world.markChanged(c.index);
    }
    return next ? 255 : 0;
  }],
  [MAT.CLOCK, (c) => {
    const halfPeriod = Math.max(1, c.world.state[c.index] || 8);
    return c.world.tickCount % (2 * halfPeriod) < halfPeriod ? 255 : 0;
  }],
  [MAT.SENSOR, sensor],
  [MAT.PROBE, probe],
  [MAT.HEATER, (c) => maxInput(c)],
  [MAT.COOLER, (c) => maxInput(c)],
  [MAT.PUMP, (c) => {
    const signal = Math.max(portInput(c, 'left'), portInput(c, 'right'));
    requestPump(c, signal >= SIGNAL_HIGH);
    return signal;
  }],
  [MAT.PISTON, (c) => {
    const signal = maxInput(c);
    requestPiston(c, signal >= SIGNAL_HIGH);
    return signal;
  }],
  [MAT.CONVEYOR, (c) => {
    const signal = maxInput(c);
    requestConveyor(c, signal >= SIGNAL_HIGH);
    return signal;
  }],
  [MAT.SORTER, (c) => {
    const signal = maxInput(c);
    requestSorter(c, !(c.world.state[c.index] & 1) || signal >= SIGNAL_HIGH);
    return signal;
  }],
  [MAT.SHUTTLE, requestShuttle],
  [MAT.PROGRAM, evaluateProgram],
]);

/** One synchronous material-information phase, downstream of kernel physics. */
export function createComputationSystem({ mode = 'adaptive' } = {}) {
  if (!['adaptive', 'dense', 'active'].includes(mode)) throw new TypeError('Computation mode must be adaptive, dense or active');
  let previousPrograms;
  let validatedPrograms = [];
  let oldSignals;
  let nextSignals;
  let workIndices;
  return {
    id: 'computation',
    scratchBytes: () => (oldSignals?.byteLength ?? 0) + (nextSignals?.byteLength ?? 0) + (workIndices?.byteLength ?? 0),
    step(world) {
      if (oldSignals?.length !== world.size) {
        oldSignals = new Uint8Array(world.size);
        nextSignals = new Uint8Array(world.size);
      }
      if (world.programs !== previousPrograms) {
        validatedPrograms = validatePrograms(world.programs ?? []);
        world.programs = validatedPrograms;
        previousPrograms = validatedPrograms;
      }
      const dense = mode === 'dense' || (mode === 'adaptive' && world.metrics.activeChunks * 2 >= world.chunkCount);
      const stats = { computationCells: 0, computationVisited: 0, computationModeUsed: dense ? 'dense' : 'active',
        signalChanges: 0, programmedCells: 0, instructions: 0, missingPrograms: 0, actuatorRequests: 0 };
      const context = { world, signals: oldSignals, programs: validatedPrograms, stats, index: 0, facing: 0 };
      const evaluate = (i) => {
        const rule = RULES.get(world.material[i]);
        if (!rule) { nextSignals[i] = 0; return; }
        context.index = i;
        context.facing = world.orientation[i] & 3;
        stats.computationCells += 1;
        if (world.material[i] === MAT.PROGRAM) stats.programmedCells += 1;
        nextSignals[i] = rule(context);
      };
      const commit = (i) => {
        if (world.signal[i] === nextSignals[i]) return;
        world.signal[i] = nextSignals[i];
        world.markChanged(i);
        stats.signalChanges += 1;
      };
      if (dense) {
        oldSignals.set(world.signal);
        nextSignals.fill(0);
        stats.computationVisited = world.size;
        for (let i = 0; i < world.size; i++) evaluate(i);
        for (let i = 0; i < world.size; i++) commit(i);
      } else {
        if (world.metrics.activeChunks === 0) {
          Object.assign(world.metrics, stats);
          return;
        }
        if (workIndices?.length !== world.size) workIndices = new Int32Array(world.size);
        let count = 0;
        // An inactive signal is a settled fixed point. Any supported scalar or
        // material edit wakes its chunk and halo before this frozen work set.
        // Capture every participating previous value before evaluating any rule.
        world.forEachActiveCell(i => {
          stats.computationVisited++;
          if (!RULES.has(world.material[i]) && world.signal[i] === 0) return;
          workIndices[count++] = i;
          oldSignals[i] = world.signal[i];
        });
        for (let n = 0; n < count; n++) evaluate(workIndices[n]);
        for (let n = 0; n < count; n++) commit(workIndices[n]);
      }
      Object.assign(world.metrics, stats);
    },
  };
}

export function installComputation(world, options = {}) {
  if (world.programs === undefined) world.programs = DEFAULT_PROGRAMS;
  world.addSystem(createComputationSystem(options));
  return world;
}

/** Replace the complete program bank atomically, after validating every program. */
export function setPrograms(world, programs) {
  world.programs = validatePrograms(programs);
  return world.programs;
}
