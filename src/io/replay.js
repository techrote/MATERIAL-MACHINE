import { decodeWorld, encodeWorld, validateWorldDocument, checkImportBytes } from './world-format.js';
import { MAT, isMaterial } from '../core/materials.js';

const MAX_EVENTS = 100_000;
const MAX_REPLAY_TICKS = 100_000;
const MAX_CELL_TICKS = 100_000_000;
const REPLAY_GUIDANCE = 'Save a snapshot or start a fresh recording from a checkpoint.';

/** Export and import admit exactly the same finite simulation work. */
function checkReplayBudget(initial, endTick) {
  if (!Number.isSafeInteger(endTick) || endTick < initial.tick || endTick - initial.tick > MAX_REPLAY_TICKS) {
    throw new Error(`Replay tick budget exceeds 100,000. ${REPLAY_GUIDANCE}`);
  }
  if (initial.width * initial.height * (endTick - initial.tick) > MAX_CELL_TICKS) {
    throw new Error(`Replay exceeds the 100 million cell-tick work budget. ${REPLAY_GUIDANCE}`);
  }
}

function inputProperties(event) {
  const props = event.props === undefined ? {} : event.props;
  if (!props || typeof props !== 'object' || Array.isArray(props)
    || Object.getPrototypeOf(props) !== Object.prototype) {
    throw new Error('Input properties must be a plain object');
  }
  return props;
}

/** The same explicit input operation is used by replay and interactive editing. */
export function applyInput(world, event) {
  if (!event || !Number.isInteger(event.x) || !Number.isInteger(event.y) || world.index(event.x, event.y) < 0) throw new Error('Input coordinate is outside the world');
  if (event.op === 'erase') world.clearCell(event.x, event.y);
  else if (event.op === 'paint') {
    if (!isMaterial(event.material)) throw new Error('Input has an unknown material');
    const props = inputProperties(event);
    const ranges = { temperature: [-32768, 32767], signal: [0, 255], state: [0, 65535], resource: [0, 65535], orientation: [0, 3], program: [0, 255] };
    for (const [key, value] of Object.entries(props)) {
      const range = Object.hasOwn(ranges, key) ? ranges[key] : null;
      if (!range || !Number.isInteger(value) || value < range[0] || value > range[1]) throw new Error(`Invalid input property ${key}`);
    }
    if (event.material === MAT.PROGRAM && (props.program ?? 0) >= world.programs.length) throw new Error('Input refers to a missing programme');
    world.setCell(event.x, event.y, event.material, props);
  } else throw new Error('Unknown input operation');
}

export class InputRecorder {
  constructor(world, name = 'Recorded experiment') {
    this.initial = encodeWorld(world, { name });
    this.events = [];
  }
  apply(world, event) {
    if (this.events.length >= MAX_EVENTS) throw new Error('Input recording reached its 100,000 event limit');
    if (event?.op === 'paint') inputProperties(event);
    const recorded = structuredClone(event);
    applyInput(world, recorded);
    this.events.push({ ...recorded, tick: world.tickCount });
  }
  document(world) {
    checkReplayBudget(this.initial, world.tickCount);
    if (this.events.length > MAX_EVENTS) throw new Error(`Replay exceeds 100,000 events. ${REPLAY_GUIDANCE}`);
    return { schema: 'material-machine/replay', version: 1,
      initial: structuredClone(this.initial), events: structuredClone(this.events),
      endTick: world.tickCount, finalHash: world.hash() };
  }
}

export function runReplay(input) {
  checkImportBytes(input, 'Replay');
  let doc;
  try { doc = typeof input === 'string' ? JSON.parse(input) : input; } catch { throw new Error('Replay is not valid JSON'); }
  if (!doc || doc.schema !== 'material-machine/replay' || doc.version !== 1) throw new Error('Unsupported replay format');
  const initial = validateWorldDocument(doc.initial);
  if (!Array.isArray(doc.events) || doc.events.length > MAX_EVENTS) throw new Error('Invalid replay event count');
  checkReplayBudget(initial, doc.endTick);
  let previous = initial.tick;
  for (const event of doc.events) {
    if (!event || !Number.isSafeInteger(event.tick) || event.tick < previous || event.tick > doc.endTick) throw new Error('Replay events must be ordered within the tick budget');
    previous = event.tick;
  }
  const { world } = decodeWorld(initial);
  for (const event of doc.events) {
    world.step(event.tick - world.tickCount);
    applyInput(world, event);
  }
  world.step(doc.endTick - world.tickCount);
  const hash = world.hash();
  const verified = doc.finalHash !== undefined;
  if (verified && doc.finalHash !== hash) throw new Error(`Replay hash mismatch: expected ${doc.finalHash}, got ${hash}`);
  return { world, hash, verified };
}
