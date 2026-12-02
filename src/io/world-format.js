import { createWorld } from '../engine.js';
import { MAT, isMaterial } from '../core/materials.js';
import { ENGINE_VERSION, FORMAT_VERSION, SEMANTICS_VERSION } from '../version.js';
import { validatePrograms } from '../materials/computation.js';

export const FIELDS = Object.freeze(['material', 'temperature', 'signal', 'state', 'resource', 'orientation', 'program']);
const RANGES = [[0, 255], [-32768, 32767], [0, 255], [0, 65535], [0, 65535], [0, 3], [0, 255]];
export const FINITE_FIELDS = Object.freeze([...FIELDS, 'energy']);
const FINITE_RANGES = [...RANGES, [0, 65535]];
export const fieldsForWorld = world => world.energyMode === 'finite' ? FINITE_FIELDS : FIELDS;
export const MAX_IMPORT_BYTES = 48 * 1024 * 1024;
const MAX_CELLS = 1_048_576;
const UTF8 = new TextEncoder();

/** Bound serialized input by its actual UTF-8 size, including non-ASCII text. */
export function checkImportBytes(input, label = 'World file') {
  if (typeof input === 'string' && (input.length > MAX_IMPORT_BYTES
    || UTF8.encode(input).byteLength > MAX_IMPORT_BYTES)) {
    throw new Error(`${label} exceeds the 48 MiB import limit`);
  }
}

function integer(value, min, max, name) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${name} must be an integer in ${min}..${max}`);
  return value;
}

function plain(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error(`${label} must be a plain object`);
  }
}

/** Run-length encoding is explicit and endian-independent. No executable payload. */
export function encodeWorld(world, { kind = 'snapshot', name = 'Untitled material machine' } = {}) {
  if (kind !== 'snapshot' && kind !== 'blueprint') throw new Error('Unknown world kind');
  const runs = [];
  const fields = fieldsForWorld(world);
  let previous = null;
  for (let i = 0; i < world.size; i++) {
    const cell = fields.map(key => world[key][i]);
    if (kind === 'blueprint') {
      cell[2] = 0;
      if (cell[0] === MAT.LATCH || cell[0] === MAT.PROGRAM) cell[3] = 0;
    }
    if (previous && cell.every((v, j) => v === previous[j + 1])) previous[0]++;
    else { previous = [1, ...cell]; runs.push(previous); }
  }
  return {
    schema: 'material-machine/world', version: FORMAT_VERSION, semantics: SEMANTICS_VERSION,
    engine: ENGINE_VERSION, kind, name: String(name).slice(0, 160),
    energyMode: world.energyMode,
    width: world.width, height: world.height, seed: world.seed >>> 0,
    tick: kind === 'snapshot' ? world.tickCount : 0,
    programs: JSON.parse(JSON.stringify(world.programs ?? [])),
    runs,
  };
}

export function stringifyWorld(world, options) { return JSON.stringify(encodeWorld(world, options)); }

/** Validate everything before allocating a World or mutating the current laboratory. */
export function validateWorldDocument(input) {
  if (typeof input === 'string') {
    checkImportBytes(input);
    try { input = JSON.parse(input); } catch { throw new Error('World file is not valid JSON'); }
  }
  plain(input, 'World document');
  const legacy = input.version === 1 && input.semantics === 1;
  if (input.schema !== 'material-machine/world' || (!legacy && input.version !== FORMAT_VERSION)) throw new Error('Unsupported world schema or format version');
  if (!legacy && input.semantics !== SEMANTICS_VERSION) throw new Error('Unsupported simulation semantics version');
  const energyMode = legacy ? 'ideal' : input.energyMode;
  if (!['ideal', 'finite'].includes(energyMode) || (legacy && input.energyMode !== undefined && input.energyMode !== 'ideal')) {
    throw new Error('Invalid energy mode for world format');
  }
  const fields = energyMode === 'finite' ? FINITE_FIELDS : FIELDS;
  const ranges = energyMode === 'finite' ? FINITE_RANGES : RANGES;
  if (!['snapshot', 'blueprint'].includes(input.kind)) throw new Error('World kind must be snapshot or blueprint');
  const width = integer(input.width, 1, 4096, 'width');
  const height = integer(input.height, 1, 4096, 'height');
  if (width * height > MAX_CELLS) throw new Error('World exceeds 1,048,576 cells');
  integer(input.seed, 0, 0xffffffff, 'seed');
  integer(input.tick, 0, Number.MAX_SAFE_INTEGER - 1_000_000, 'tick');
  if (input.kind === 'blueprint' && input.tick !== 0) throw new Error('A blueprint must begin at tick zero');
  if (typeof input.name !== 'string' || input.name.length > 160) throw new Error('World name must contain at most 160 characters');
  const programs = validatePrograms(input.programs);
  if (legacy && programs.some(program => program.code.some(instruction => ['energy', 'add'].includes(instruction.op)))) {
    throw new Error('Renaissance program operations require world format 2');
  }
  if (!Array.isArray(input.runs) || input.runs.length > width * height) throw new Error('Invalid cell runs');
  let count = 0;
  for (let r = 0; r < input.runs.length; r++) {
    const run = input.runs[r];
    if (!Array.isArray(run) || run.length !== fields.length + 1) throw new Error(`Cell run ${r} must contain ${fields.length + 1} integers`);
    count += integer(run[0], 1, width * height, `run ${r} length`);
    if (count > width * height) throw new Error('Cell runs overflow the world');
    for (let f = 0; f < fields.length; f++) integer(run[f + 1], ...ranges[f], `run ${r} ${fields[f]}`);
    if (!isMaterial(run[1])) throw new Error(`Unknown material ${run[1]}`);
    if (legacy && run[1] > MAT.SPLITTER) throw new Error('Renaissance material requires world format 2');
    if (run[1] === MAT.PROGRAM && run[7] >= programs.length) throw new Error(`Missing programme ${run[7]}`);
    if (input.kind === 'blueprint' && (run[3] !== 0 || ((run[1] === MAT.LATCH || run[1] === MAT.PROGRAM) && run[4] !== 0))) {
      throw new Error('Blueprint contains live signal or computational memory');
    }
  }
  if (count !== width * height) throw new Error('Cell runs do not fill the world');
  return { ...input, energyMode, programs };
}

export function decodeWorld(input, options = {}) {
  const doc = validateWorldDocument(input);
  const world = createWorld({ ...options, width: doc.width, height: doc.height, seed: doc.seed,
    programs: doc.programs, energyMode: doc.energyMode });
  const fields = fieldsForWorld(world);
  let offset = 0;
  for (const run of doc.runs) {
    const end = offset + run[0];
    fields.forEach((field, f) => world[field].fill(run[f + 1], offset, end));
    offset = end;
  }
  world.tickCount = doc.tick;
  world.rebaseAccounting();
  world.wakeAll();
  return { world, name: doc.name, kind: doc.kind };
}
