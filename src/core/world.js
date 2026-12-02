import { MAT, MATERIALS } from './materials.js';
import { applyPhysics, commitMoves } from './physics.js';
import { cellRandom, StateHasher, canonicalJSON } from './random.js';

export const MAX_WORLD_CELLS = 1_048_576;
export const AMBIENT_TEMPERATURE = 20;
export const CELL_FIELDS = Object.freeze([
  'material', 'temperature', 'signal', 'state', 'resource', 'orientation', 'program',
]);

const FIELD_TYPES = Object.freeze({
  material: Uint8Array, temperature: Int16Array, signal: Uint8Array,
  state: Uint16Array, resource: Uint16Array, orientation: Uint8Array, program: Uint8Array,
});
const FIELD_LIMITS = Object.freeze({
  temperature: [-32768, 32767], signal: [0, 255], state: [0, 65535],
  resource: [0, 65535], orientation: [0, 3], program: [0, 255], energy: [0, 65535],
});
const now = () => globalThis.performance?.now() ?? Date.now();

function integer(value, minimum, maximum, label) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`${label} must be an integer in ${minimum}..${maximum}`);
  }
  return value;
}

function properties(props, finiteEnergy = false) {
  if (props === null || typeof props !== 'object' || Array.isArray(props)) {
    throw new TypeError('Cell properties must be an object');
  }
  for (const key of Object.keys(props)) {
    if (!Object.hasOwn(FIELD_LIMITS, key)) throw new TypeError(`Unknown cell property: ${key}`);
    if (key === 'energy' && !finiteEnergy) throw new TypeError('Energy properties require a finite-energy world');
    integer(props[key], FIELD_LIMITS[key][0], FIELD_LIMITS[key][1], key);
  }
  return props;
}

function accountingReason(reason) {
  if (typeof reason !== 'string' || reason.length === 0 || reason.length > 80) {
    throw new TypeError('Accounting reason must be a nonempty string of at most 80 characters');
  }
}

/**
 * Authoritative integer cellular state. Rendering never participates in stepping.
 * System order is insertion order and is part of an experiment's engine contract.
 */
export class World {
  constructor({ width, height, seed = 1, chunkSize = 16, sleeping = true, energyMode = 'ideal' } = {}) {
    this.width = integer(width, 1, 4096, 'width');
    this.height = integer(height, 1, 4096, 'height');
    this.size = this.width * this.height;
    if (this.size > MAX_WORLD_CELLS) throw new RangeError(`World exceeds ${MAX_WORLD_CELLS} cells`);
    this.seed = integer(seed, 0, 0xffffffff, 'seed');
    this.chunkSize = integer(chunkSize, 1, 128, 'chunkSize');
    if (typeof sleeping !== 'boolean') throw new TypeError('sleeping must be boolean');
    if (energyMode !== 'ideal' && energyMode !== 'finite') throw new TypeError('energyMode must be ideal or finite');
    this.sleeping = sleeping;
    Object.defineProperty(this, 'energyMode', { value: energyMode, enumerable: true });
    this.tickCount = 0;
    this.programs = [];
    this.systems = [];
    for (const field of CELL_FIELDS) this[field] = new FIELD_TYPES[field](this.size);
    this.energy = energyMode === 'finite' ? new Uint16Array(this.size) : null;
    this._energyExpected = 0;
    this.energyStats = this._newEnergyStats();
    this.temperature.fill(AMBIENT_TEMPERATURE);

    this.chunkColumns = Math.ceil(this.width / this.chunkSize);
    this.chunkRows = Math.ceil(this.height / this.chunkSize);
    this.chunkCount = this.chunkColumns * this.chunkRows;
    this.activeChunks = new Uint8Array(this.chunkCount).fill(1);
    this.dirtyChunks = new Uint8Array(this.chunkCount).fill(1);
    this._changedChunks = new Uint8Array(this.chunkCount);
    this._wakeIssued = new Uint8Array(this.chunkCount);
    this._quietTicks = new Uint8Array(this.chunkCount);
    this._intrinsic = new Uint32Array(this.chunkCount);
    this._workChunks = new Uint8Array(this.chunkCount);
    this._cellChunk = new Uint32Array(this.size);
    for (let y = 0; y < this.height; y++) {
      const row = Math.floor(y / this.chunkSize) * this.chunkColumns;
      for (let x = 0; x < this.width; x++) {
        this._cellChunk[y * this.width + x] = row + Math.floor(x / this.chunkSize);
      }
    }

    // All following arrays are solver scratch, never serialization or hash input.
    this._heatDelta = new Int32Array(this.size);
    this._moveDestination = new Int32Array(this.size).fill(-1);
    this._winner = new Int32Array(this.size).fill(-1);
    this._movePriority = new Uint32Array(this.size);
    this._revision = new Uint32Array(this.size);
    this._movedEpoch = new Float64Array(this.size);
    this._moveSources = [];
    this._queuedMoves = [];
    this._inStep = false;
    this._inventory = new Uint32Array(256);
    this._inventory[MAT.EMPTY] = this.size;
    this._expected = { cells: 0, resource: 0, heat: this.size * AMBIENT_TEMPERATURE };
    this.ledger = { byReason: Object.create(null), moves: 0, transformations: 0 };
    this.metrics = this._newMetrics();
  }

  _newMetrics() {
    return {
      tick: this.tickCount, tickMs: 0, physicsMs: 0, movementMs: 0, thermalMs: 0,
      reactionMs: 0, actuatorMs: 0, systemsMs: Object.create(null),
      activeChunks: 0, sleepingChunks: 0, cellsProcessed: 0, thermalPairs: 0,
      proposals: 0, moves: 0, actuatorMoves: 0, contentions: 0,
      rejectedMoves: 0, reactions: 0, heatInjected: 0, energyDenied: 0,
    };
  }

  _newEnergyStats(initial = 0) {
    return {
      initial, input: 0, removed: 0, converted: 0, resourceConsumed: 0,
      transportWork: 0, thermalWork: 0, dissipated: 0,
      transported: 0, committedActuations: 0, deniedActuations: 0,
    };
  }

  /** Explicit laboratory charging; information, heat and resource remain separate. */
  setEnergy(x, y, amount) {
    if (!this.energy) throw new TypeError('Charging requires a finite-energy world');
    integer(amount, 0, 65535, 'energy');
    const index = this.index(x, y);
    if (index < 0) return false;
    return this.transform(index, this.material[index], { energy: amount }, 'editor-energy');
  }

  /** Charge only a committed model operation. Failed requests never spend energy. */
  consumeEnergy(index, amount, { kind = 'transport', dissipation = 0 } = {}) {
    integer(index, 0, this.size - 1, 'energy source');
    integer(amount, 1, 65535, 'energy cost');
    integer(dissipation, 0, amount, 'dissipation');
    if (!['transport', 'thermal'].includes(kind)) throw new TypeError('Unknown energy work domain');
    if (!this.energy) return true;
    if (this.energy[index] < amount) {
      this.metrics.energyDenied++;
      this.energyStats.deniedActuations++;
      return false;
    }
    this.energy[index] -= amount;
    this._energyExpected -= amount;
    this.energyStats[kind === 'thermal' ? 'thermalWork' : 'transportWork'] += amount - dissipation;
    this.energyStats.dissipated += dissipation;
    if (kind === 'transport') this.energyStats.committedActuations++;
    this.markChanged(index);
    return true;
  }

  /** Audited finite-energy token identity; the units are explicitly abstract. */
  energyAudit() {
    if (!this.energy) return { mode: 'ideal', ok: true, stored: null };
    let stored = 0;
    for (const value of this.energy) stored += value;
    const s = this.energyStats;
    const supplied = s.initial + s.input + s.converted;
    const spent = s.removed + s.transportWork + s.thermalWork + s.dissipated;
    const residual = supplied - spent - stored;
    return { mode: 'finite', ok: residual === 0 && stored === this._energyExpected,
      stored, expected: this._energyExpected, supplied, spent, residual, ...s };
  }

  index(x, y) {
    return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 &&
      x < this.width && y < this.height ? y * this.width + x : -1;
  }

  neighbor(index, direction) {
    if (!Number.isInteger(index) || index < 0 || index >= this.size) return -1;
    switch (direction) {
      case 0: return index >= this.width ? index - this.width : -1;
      case 1: return index % this.width + 1 < this.width ? index + 1 : -1;
      case 2: return index + this.width < this.size ? index + this.width : -1;
      case 3: return index % this.width > 0 ? index - 1 : -1;
      default: return -1;
    }
  }

  random(index, salt = 0) { return cellRandom(this.seed, this.tickCount, index, salt); }

  /** Copies only requested authoritative fields; callers own the snapshot. */
  capture(fields = this.energy ? [...CELL_FIELDS, 'energy'] : CELL_FIELDS) {
    const snapshot = { width: this.width, height: this.height, seed: this.seed, tickCount: this.tickCount };
    for (const field of fields) {
      if (!CELL_FIELDS.includes(field) && !(field === 'energy' && this.energy)) throw new TypeError(`Unknown snapshot field: ${field}`);
      snapshot[field] = this[field].slice();
    }
    return snapshot;
  }

  setCell(x, y, material, props = {}) {
    const index = this.index(x, y);
    if (index < 0) return false;
    this._validateMaterial(material);
    properties(props, Boolean(this.energy));
    const defaults = MATERIALS[material].defaults ?? {};
    return this.transform(index, material, {
      temperature: AMBIENT_TEMPERATURE, signal: 0, state: 0, resource: 0,
      orientation: 0, program: 0, ...(this.energy ? { energy: 0 } : {}), ...defaults, ...props,
    }, 'editor');
  }

  clearCell(x, y) { return this.setCell(x, y, MAT.EMPTY); }

  _validateMaterial(material) {
    if (!Number.isInteger(material) || material < 0 || material > 255 || !MATERIALS[material]) {
      throw new RangeError(`Unknown material ID: ${material}`);
    }
  }

  /** Change species and explicit properties, preserving unspecified scalar state. */
  transform(index, material, props = {}, reason = 'transition') {
    integer(index, 0, this.size - 1, 'cell index');
    this._validateMaterial(material);
    properties(props, Boolean(this.energy));
    accountingReason(reason);
    const oldMaterial = this.material[index];
    const oldResource = this.resource[index];
    const oldTemperature = this.temperature[index];
    const oldEnergy = this.energy?.[index] ?? 0;
    let changed = oldMaterial !== material;
    for (const key of Object.keys(props)) {
      if (this[key][index] !== props[key]) changed = true;
      this[key][index] = props[key];
    }
    if (!changed) return false;
    this.material[index] = material;
    if (oldMaterial !== material) {
      this._inventory[oldMaterial]--;
      this._inventory[material]++;
      const chunk = this._cellChunk[index];
      if (MATERIALS[oldMaterial]?.intrinsicActive) this._intrinsic[chunk]--;
      if (MATERIALS[material]?.intrinsicActive) this._intrinsic[chunk]++;
      this.ledger.transformations++;
      this._revision[index]++;
    }
    this.account(reason, {
      cells: Number(material !== MAT.EMPTY) - Number(oldMaterial !== MAT.EMPTY),
      resource: this.resource[index] - oldResource,
      heat: this.temperature[index] - oldTemperature,
    });
    if (this.energy && this.energy[index] !== oldEnergy) {
      const change = this.energy[index] - oldEnergy;
      this._energyExpected += change;
      if (change > 0) this.energyStats.input += change;
      else this.energyStats.removed -= change;
    }
    this.markChanged(index);
    return true;
  }

  /** Accounting declaration; does not itself modify a cell. */
  account(reason, { cells = 0, resource = 0, heat = 0 } = {}) {
    accountingReason(reason);
    const deltas = { cells, resource, heat };
    // Reject the entire declaration before touching any expected balance.
    for (const [name, value] of Object.entries(deltas)) {
      if (!Number.isSafeInteger(value) || !Number.isSafeInteger(this._expected[name] + value)) {
        throw new RangeError(`${name} accounting delta and resulting balance must be safe integers`);
      }
    }
    for (const [name, value] of Object.entries(deltas)) this._expected[name] += value;
    if (cells || resource || heat) {
      const entry = this.ledger.byReason[reason] ??= { cells: 0, resource: 0, heat: 0, events: 0 };
      entry.cells += cells;
      entry.resource += resource;
      entry.heat += heat;
      entry.events++;
    }
  }

  markChanged(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.size) return;
    this.dirtyChunks[this._cellChunk[index]] = 1;
    this.wakeIndex(index);
  }

  /** Wake a one-chunk halo so heat, movement and information can cross boundaries. */
  wakeIndex(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.size) return;
    const chunk = this._cellChunk[index];
    // A chunk's complete halo needs waking only once in an editing/tick epoch.
    if (this._wakeIssued[chunk]) return;
    this._wakeIssued[chunk] = 1;
    const cx = chunk % this.chunkColumns;
    const cy = Math.floor(chunk / this.chunkColumns);
    for (let dy = -1; dy <= 1; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= this.chunkRows) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= this.chunkColumns) continue;
        const c = y * this.chunkColumns + x;
        this.activeChunks[c] = 1;
        this._changedChunks[c] = 1;
        this._quietTicks[c] = 0;
      }
    }
  }

  wakeAll() { this.activeChunks.fill(1); this._quietTicks.fill(0); }

  /** Iterate each cell in the frozen physics work set once, in canonical order. */
  forEachActiveCell(callback) {
    if (this.metrics.activeChunks === 0) return;
    for (let cy = 0; cy < this.chunkRows; cy++) {
      const y0 = cy * this.chunkSize;
      const y1 = Math.min(y0 + this.chunkSize, this.height);
      for (let y = y0; y < y1; y++) {
        for (let cx = 0; cx < this.chunkColumns; cx++) {
          const chunk = cy * this.chunkColumns + cx;
          if (!this._workChunks[chunk]) continue;
          const x0 = cx * this.chunkSize;
          const x1 = Math.min(x0 + this.chunkSize, this.width);
          for (let x = x0; x < x1; x++) callback(y * this.width + x);
        }
      }
    }
  }

  /** Swaps complete cell state; direct laboratory operation, normally use queueMove. */
  swapCells(a, b) {
    integer(a, 0, this.size - 1, 'source index');
    integer(b, 0, this.size - 1, 'destination index');
    if (a === b) return false;
    const ca = this._cellChunk[a];
    const cb = this._cellChunk[b];
    if (ca !== cb) {
      const ia = Number(Boolean(MATERIALS[this.material[a]]?.intrinsicActive));
      const ib = Number(Boolean(MATERIALS[this.material[b]]?.intrinsicActive));
      this._intrinsic[ca] += ib - ia;
      this._intrinsic[cb] += ia - ib;
    }
    for (const field of CELL_FIELDS) {
      const value = this[field][a];
      this[field][a] = this[field][b];
      this[field][b] = value;
    }
    if (this.energy) {
      const value = this.energy[a];
      this.energy[a] = this.energy[b];
      this.energy[b] = value;
    }
    this._revision[a]++;
    this._revision[b]++;
    if (this._inStep) {
      this._movedEpoch[a] = this.tickCount + 1;
      this._movedEpoch[b] = this.tickCount + 1;
    }
    this.ledger.moves++;
    this.markChanged(a);
    this.markChanged(b);
    return true;
  }

  /** Bounded, simultaneous actuator request; a true return means queued, not moved. */
  queueMove(source, destination, { priority = 1, reason = 'actuator', maxDistance = 2,
    energySource = -1, energyCost = 8 } = {}) {
    if (!this._inStep) throw new Error('queueMove is only valid while a system is stepping');
    integer(priority, 0, 255, 'move priority');
    integer(maxDistance, 1, 2, 'move distance');
    if (this.energy) {
      integer(energySource, 0, this.size - 1, 'actuator energy source');
      integer(energyCost, 1, 65535, 'actuator energy cost');
    }
    if (!Number.isInteger(source) || !Number.isInteger(destination) || source < 0 || destination < 0 ||
      source >= this.size || destination >= this.size || source === destination) return false;
    const distance = Math.abs(source % this.width - destination % this.width) +
      Math.abs(Math.floor(source / this.width) - Math.floor(destination / this.width));
    if (distance > maxDistance || this.material[source] === MAT.EMPTY ||
      this.material[destination] !== MAT.EMPTY) return false;
    if (this._queuedMoves.length >= this.size * 2) return false;
    this._queuedMoves.push({ source, destination, priority, reason,
      sourceRevision: this._revision[source], destinationRevision: this._revision[destination],
      energySource, energyCost, energyRevision: this.energy ? this._revision[energySource] : 0 });
    return true;
  }

  addSystem(system) {
    if (!system || typeof system.id !== 'string' || !system.id || typeof system.step !== 'function') {
      throw new TypeError('A system requires a stable id and step(world) function');
    }
    if (this.systems.some((entry) => entry.id === system.id)) throw new Error(`Duplicate system: ${system.id}`);
    this.systems.push(system);
    return this;
  }

  step(count = 1) {
    integer(count, 0, 100000, 'step count');
    if (this._inStep) throw new Error('Recursive stepping is not allowed');
    for (let n = 0; n < count; n++) {
      if (this.tickCount >= Number.MAX_SAFE_INTEGER - 1) throw new RangeError('Tick counter exhausted');
      const started = now();
      this.metrics = this._newMetrics();
      this._changedChunks.fill(0);
      this._wakeIssued.fill(0);
      this._queuedMoves.length = 0;
      for (let c = 0; c < this.chunkCount; c++) {
        this._workChunks[c] = Number(!this.sleeping || Boolean(this.activeChunks[c]) || this._intrinsic[c] > 0);
        this.metrics.activeChunks += this._workChunks[c];
      }
      this.metrics.sleepingChunks = this.chunkCount - this.metrics.activeChunks;
      this._inStep = true;
      try {
        const physicsStart = now();
        applyPhysics(this);
        this.metrics.physicsMs = now() - physicsStart;
        for (const system of this.systems) {
          const systemStart = now();
          system.step(this);
          this.metrics.systemsMs[system.id] = now() - systemStart;
        }
        const actuatorStart = now();
        commitMoves(this, this._queuedMoves, true);
        this.metrics.actuatorMs = now() - actuatorStart;
      } finally {
        this._inStep = false;
        this._queuedMoves.length = 0;
      }
      for (let c = 0; c < this.chunkCount; c++) {
        if (!this.sleeping || this._intrinsic[c] > 0 || this._changedChunks[c]) {
          this.activeChunks[c] = 1;
          this._quietTicks[c] = 0;
        } else {
          this._quietTicks[c] = Math.min(2, this._quietTicks[c] + 1);
          if (this._quietTicks[c] >= 2) this.activeChunks[c] = 0;
        }
      }
      this.tickCount++;
      this.metrics.tick = this.tickCount;
      this.metrics.tickMs = now() - started;
    }
    return this.metrics;
  }

  count(material) { this._validateMaterial(material); return this._inventory[material]; }

  measure() {
    const counts = new Uint32Array(256);
    let resource = 0;
    let thermal = 0;
    for (let i = 0; i < this.size; i++) {
      counts[this.material[i]]++;
      resource += this.resource[i];
      thermal += this.temperature[i];
    }
    const byMaterial = Object.create(null);
    for (let id = 0; id < MATERIALS.length; id++) {
      byMaterial[MATERIALS[id].key ?? MATERIALS[id].name ?? String(id)] = counts[id];
    }
    return { occupied: this.size - counts[MAT.EMPTY], resource, thermal, byMaterial, counts };
  }

  /** Full, opt-in diagnostic sweep: catches unaccounted direct array mutations. */
  audit() {
    const measurement = this.measure();
    const actual = { cells: measurement.occupied, resource: measurement.resource, heat: measurement.thermal };
    const delta = Object.fromEntries(Object.keys(actual).map((key) => [key, actual[key] - this._expected[key]]));
    const materialMismatches = [];
    for (let id = 0; id < 256; id++) {
      if (measurement.counts[id] !== this._inventory[id]) {
        materialMismatches.push({ material: id, actual: measurement.counts[id], expected: this._inventory[id] });
      }
    }
    const energy = this.energy ? this.energyAudit() : null;
    return { ok: Object.values(delta).every((value) => value === 0) && materialMismatches.length === 0 && (!energy || energy.ok),
      actual, expected: { ...this._expected }, delta, materialMismatches, ...(energy ? { energy } : {}) };
  }

  /** Rebuild diagnostic indexes after a validated serialized state is installed. */
  rebuildAccounting() {
    this._inventory.fill(0);
    this._intrinsic.fill(0);
    let resource = 0;
    let heat = 0;
    for (let i = 0; i < this.size; i++) {
      this._validateMaterial(this.material[i]);
      this._inventory[this.material[i]]++;
      if (MATERIALS[this.material[i]].intrinsicActive) this._intrinsic[this._cellChunk[i]]++;
      resource += this.resource[i];
      heat += this.temperature[i];
    }
    this._expected = { cells: this.size - this._inventory[MAT.EMPTY], resource, heat };
    this.ledger = { byReason: Object.create(null), moves: 0, transformations: 0 };
    if (this.energy) {
      this._energyExpected = this.energy.reduce((sum, value) => sum + value, 0);
      this.energyStats = this._newEnergyStats(this._energyExpected);
    }
    this.wakeAll();
    this.dirtyChunks.fill(1);
    this._revision.fill(0);
    this._movedEpoch.fill(0);
  }

  rebaseAccounting() { this.rebuildAccounting(); }

  memoryUsage() {
    const stateBytes = CELL_FIELDS.reduce((sum, field) => sum + this[field].byteLength, 0) + (this.energy?.byteLength ?? 0);
    const scratchBytes = Object.entries(this).reduce((sum, [key, value]) =>
      sum + (key !== 'energy' && !CELL_FIELDS.includes(key) && ArrayBuffer.isView(value) ? value.byteLength : 0), 0);
    return { stateBytes, scratchBytes, typedArrayBytes: stateBytes + scratchBytes,
      stateBytesPerCell: stateBytes / this.size };
  }

  /** Canonical little-endian FNV-1a64 checkpoint, not a cryptographic signature. */
  hash() {
    const hasher = new StateHasher();
    hasher.string(this.energy ? 'MATERIAL-MACHINE/state/v2/finite-energy' : 'MATERIAL-MACHINE/state/v1')
      .u32(this.width).u32(this.height).u32(this.seed);
    hasher.u32(this.tickCount >>> 0).u32(Math.floor(this.tickCount / 0x100000000));
    for (const field of CELL_FIELDS) {
      hasher.string(field);
      const values = this[field];
      const bytes = values.BYTES_PER_ELEMENT;
      for (let i = 0; i < values.length; i++) {
        hasher.byte(values[i]);
        if (bytes === 2) hasher.byte(values[i] >>> 8);
      }
    }
    hasher.string(canonicalJSON(this.programs));
    if (this.energy) {
      hasher.string('energy');
      for (const value of this.energy) hasher.byte(value).byte(value >>> 8);
    }
    return hasher.digest();
  }
}
