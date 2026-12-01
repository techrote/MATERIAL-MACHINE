import test from 'node:test';
import assert from 'node:assert/strict';
import { World, CELL_FIELDS, MAX_WORLD_CELLS } from '../src/core/world.js';
import { MAT } from '../src/core/materials.js';
import { cellRandom, StateHasher } from '../src/core/random.js';

function enclosed(width = 16, height = 16, options = {}) {
  const world = new World({ width, height, ...options });
  for (let x = 0; x < width; x++) {
    world.setCell(x, 0, MAT.WALL);
    world.setCell(x, height - 1, MAT.WALL);
  }
  for (let y = 0; y < height; y++) {
    world.setCell(0, y, MAT.WALL);
    world.setCell(width - 1, y, MAT.WALL);
  }
  return world;
}

test('world bounds and neighborhood do not wrap at rows or corners', () => {
  const w = new World({ width: 3, height: 2 });
  assert.equal(w.index(-1, 0), -1);
  assert.equal(w.index(3, 0), -1);
  assert.equal(w.index(1.1, 0), -1);
  assert.equal(w.neighbor(2, 1), -1);
  assert.equal(w.neighbor(3, 3), -1);
  assert.equal(w.neighbor(0, 0), -1);
  assert.equal(w.neighbor(0, 2), 3);
  assert.equal(w.neighbor(-1, 2), -1);
  assert.equal(w.setCell(-1, 0, MAT.SAND), false);
  assert.throws(() => new World({ width: 0, height: 1 }), /width/);
  assert.throws(() => new World({ width: 4096, height: 4096 }), new RegExp(String(MAX_WORLD_CELLS)));
  assert.throws(() => new World({ width: 1, height: 1, seed: -1 }), /seed/);
  assert.throws(() => w.setCell(1, 1, 255), /Unknown material/);
  assert.throws(() => w.setCell(1, 1, MAT.SAND, { resource: 65536 }), /resource/);
  assert.throws(() => w.setCell(1, 1, MAT.SAND, { orientation: 4 }), /orientation/);
  assert.throws(() => w.step(-1), /step count/);
});

test('stateless integer random streams and FNV-1a64 limbs agree with independent reference', () => {
  assert.equal(cellRandom(42, 19, 500, 7), cellRandom(42, 19, 500, 7));
  assert.notEqual(cellRandom(42, 19, 500, 7), cellRandom(42, 20, 500, 7));
  assert.equal(new Set(Array.from({ length: 1024 }, (_, i) => cellRandom(7, 30, i, 8))).size, 1024);
  const hasher = new StateHasher();
  let reference = 0xcbf29ce484222325n;
  for (let i = 0; i < 4096; i++) {
    const byte = cellRandom(1, 0, i) & 255;
    hasher.byte(byte);
    reference = ((reference ^ BigInt(byte)) * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  assert.equal(hasher.digest(), reference.toString(16).padStart(16, '0'));
});

test('sand moves at most one neighboring step and carries complete cell state', () => {
  const w = new World({ width: 5, height: 8 });
  const props = { temperature: 45, signal: 77, state: 8, resource: 19, orientation: 3, program: 4 };
  w.setCell(2, 1, MAT.SAND, props);
  w.step();
  assert.equal(w.material[w.index(2, 2)], MAT.SAND);
  assert.equal(w.material[w.index(2, 1)], MAT.EMPTY);
  for (const [field, value] of Object.entries(props)) assert.equal(w[field][w.index(2, 2)], value);
  assert.equal(w.metrics.moves, 1);
  assert.ok(w.audit().ok);
});

test('solid corners and barriers prevent tunneling and preserve granular inventory', () => {
  const w = new World({ width: 3, height: 3 });
  w.setCell(1, 0, MAT.SAND);
  w.setCell(0, 0, MAT.WALL);
  w.setCell(2, 0, MAT.WALL);
  w.setCell(1, 1, MAT.WALL);
  w.step(12);
  assert.equal(w.material[w.index(1, 0)], MAT.SAND);
  const box = enclosed(24, 24);
  for (let y = 1; y < 12; y++) for (let x = 1; x < 23; x++) box.setCell(x, y, MAT.SAND);
  const count = box.count(MAT.SAND);
  box.step(160);
  assert.equal(box.count(MAT.SAND), count);
  assert.ok(box.audit().ok);
  for (let x = 0; x < 24; x++) assert.equal(box.material[box.index(x, 23)], MAT.WALL);
});

test('liquid moves laterally into available space without changing occupancy', () => {
  const w = new World({ width: 5, height: 2 });
  for (let x = 0; x < 5; x++) w.setCell(x, 1, MAT.WALL);
  w.setCell(2, 0, MAT.WATER);
  w.step();
  assert.equal(w.material[w.index(2, 0)], MAT.EMPTY);
  assert.equal(w.count(MAT.WATER), 1);
  assert.equal(w.metrics.moves, 1);
  assert.ok(w.audit().ok);
});

test('density exchange sinks granular matter through liquid and conserves all fields', () => {
  const w = new World({ width: 1, height: 3 });
  w.setCell(0, 0, MAT.SAND, { resource: 11 });
  w.setCell(0, 1, MAT.WATER, { resource: 23 });
  w.setCell(0, 2, MAT.WALL);
  w.step();
  assert.equal(w.material[0], MAT.WATER);
  assert.equal(w.material[1], MAT.SAND);
  assert.equal(w.resource[0], 23);
  assert.equal(w.resource[1], 11);
  assert.ok(w.audit().ok);
});

test('destination contention accepts exactly one particle and has no fixed side preference', () => {
  let leftWins = 0;
  for (let seed = 0; seed < 128; seed++) {
    const w = new World({ width: 3, height: 2, seed });
    w.setCell(0, 0, MAT.SAND, { state: 11 });
    w.setCell(2, 0, MAT.SAND, { state: 22 });
    w.setCell(0, 1, MAT.WALL);
    w.setCell(2, 1, MAT.WALL);
    w.step();
    assert.equal(w.material[w.index(1, 1)], MAT.SAND);
    assert.equal(w.metrics.moves, 1);
    assert.equal(w.count(MAT.SAND), 2);
    if (w.state[w.index(1, 1)] === 11) leftWins++;
    assert.ok(w.audit().ok);
  }
  // This is a fixed, deterministic seed panel, not a flaky stochastic assertion.
  assert.ok(leftWins >= 40 && leftWins <= 88, `left won ${leftWins}/128`);
});

test('paired thermal flux conserves signed thermal inventory and respects maximum principle', () => {
  const w = new World({ width: 12, height: 12 });
  for (let i = 0; i < w.size; i++) w.setCell(i % w.width, Math.floor(i / w.width), MAT.METAL,
    { temperature: i % 7 === 0 ? -200 : i % 5 === 0 ? 500 : 20 });
  const heat = w.measure().thermal;
  w.step(100);
  assert.equal(w.measure().thermal, heat);
  assert.ok(w.temperature.every((value) => value >= -200 && value <= 500));
  assert.ok(w.audit().ok);
});

test('ideal heat sources declare injected heat and insulation blocks pair flux', () => {
  const w = new World({ width: 3, height: 1 });
  w.setCell(0, 0, MAT.HEATER, { state: 16 });
  w.setCell(1, 0, MAT.INSULATOR);
  w.setCell(2, 0, MAT.METAL);
  w.step(10);
  assert.equal(w.temperature[0], 180);
  assert.equal(w.temperature[1], 20);
  assert.equal(w.temperature[2], 20);
  assert.equal(w.ledger.byReason['powered-thermal-source'].heat, 160);
  assert.ok(w.audit().ok);
});

test('controlled heater and cooler require high signal, clamp safely and account actual work', () => {
  const w = new World({ width: 3, height: 1 });
  w.setCell(0, 0, MAT.HEATER, { program: 1 });
  w.setCell(2, 0, MAT.COOLER, { program: 1 });
  w.step(5);
  assert.equal(w.temperature[0], 20);
  assert.equal(w.temperature[2], 20);
  w.setCell(0, 0, MAT.HEATER, { program: 1, signal: 255, temperature: 32760, state: 65535 });
  w.setCell(2, 0, MAT.COOLER, { program: 1, signal: 255, temperature: -32760, state: 65535 });
  w.step();
  assert.equal(w.temperature[0], 32767);
  assert.equal(w.temperature[2], -32768);
  assert.ok(w.audit().ok);
});

test('water phase changes preserve occupied cells and resources', () => {
  for (const [from, temperature, to] of [
    [MAT.WATER, -1, MAT.ICE], [MAT.ICE, 1, MAT.WATER],
    [MAT.WATER, 100, MAT.STEAM], [MAT.STEAM, 89, MAT.WATER],
  ]) {
    const w = new World({ width: 1, height: 1 });
    w.setCell(0, 0, from, { temperature, resource: 7 });
    w.step();
    assert.equal(w.material[0], to);
    assert.equal(w.resource[0], 7);
    assert.equal(w.measure().occupied, 1);
    assert.ok(w.audit().ok);
  }
});

test('combustion needs oxidiser; catalyst lowers ignition threshold without consumption', () => {
  const inert = new World({ width: 1, height: 1 });
  inert.setCell(0, 0, MAT.FUEL, { temperature: 300 });
  inert.step(20);
  assert.equal(inert.count(MAT.FUEL), 1);
  const w = new World({ width: 3, height: 1 });
  w.setCell(0, 0, MAT.OXYGEN, { temperature: 80 });
  w.setCell(1, 0, MAT.FUEL, { temperature: 80 });
  w.setCell(2, 0, MAT.CATALYST, { temperature: 80 });
  w.step();
  assert.equal(w.count(MAT.OXYGEN), 0);
  assert.equal(w.count(MAT.FUEL), 0);
  assert.equal(w.count(MAT.ASH), 1);
  assert.equal(w.count(MAT.FIRE), 1);
  assert.equal(w.count(MAT.CATALYST), 1);
  assert.equal(w.measure().occupied, 3);
  assert.ok(w.ledger.byReason.combustion.heat > 0);
  assert.ok(w.audit().ok);
});

test('competing combustion reactions cannot consume one oxidiser twice', () => {
  const w = new World({ width: 3, height: 1 });
  w.setCell(0, 0, MAT.FUEL, { temperature: 250 });
  w.setCell(1, 0, MAT.OXYGEN, { temperature: 250 });
  w.setCell(2, 0, MAT.FUEL, { temperature: 250 });
  w.step();
  assert.equal(w.count(MAT.FUEL), 1);
  assert.equal(w.count(MAT.ASH), 1);
  assert.equal(w.count(MAT.FIRE), 1);
  assert.ok(w.audit().ok);
});

test('corrosion consumes one reagent and destroys conductor identity without missing mass', () => {
  const w = new World({ width: 2, height: 1 });
  w.setCell(0, 0, MAT.ACID);
  w.setCell(1, 0, MAT.WIRE, { signal: 255 });
  w.step();
  assert.equal(w.count(MAT.ACID), 0);
  assert.equal(w.count(MAT.WIRE), 0);
  assert.equal(w.count(MAT.WATER), 1);
  assert.equal(w.count(MAT.SALT), 1);
  assert.equal(w.signal[1], 0);
  assert.equal(w.measure().occupied, 2);
  assert.ok(w.audit().ok);
});

test('finite reaction fronts expire and brittle material fractures at its explicit threshold', () => {
  const w = new World({ width: 3, height: 1 });
  w.setCell(0, 0, MAT.FIRE, { temperature: 480 });
  w.setCell(2, 0, MAT.BRITTLE, { temperature: 250 });
  w.step(21);
  assert.equal(w.count(MAT.FIRE), 0);
  assert.equal(w.count(MAT.BRITTLE), 0);
  assert.equal(w.count(MAT.SAND), 1);
  assert.equal(w.measure().occupied, 2);
  assert.ok(w.audit().ok);
});

test('one movement epoch prevents a gravity-moved cell from being pumped again', () => {
  const w = new World({ width: 1, height: 5 });
  w.setCell(0, 1, MAT.SAND);
  w.addSystem({ id: 'test-pump', step(world) { world.queueMove(2, 4); } });
  w.step();
  assert.equal(w.material[2], MAT.SAND);
  assert.equal(w.material[4], MAT.EMPTY);
  assert.equal(w.metrics.actuatorMoves, 0);
  assert.equal(w.metrics.moves, 1);
});

test('actuator contention cannot duplicate a source and rejects material-replaced stale requests', () => {
  const w = new World({ width: 5, height: 1 });
  w.setCell(2, 0, MAT.METAL);
  w.addSystem({ id: 'two-pumps', step(world) {
    world.queueMove(2, 0);
    world.queueMove(2, 4);
  } });
  w.step();
  assert.equal(w.count(MAT.METAL), 1);
  assert.equal(w.metrics.actuatorMoves, 1);
  assert.ok(w.audit().ok);
  const stale = new World({ width: 3, height: 1 });
  stale.setCell(0, 0, MAT.METAL);
  stale.addSystem({ id: 'stale', step(world) {
    world.queueMove(0, 2);
    world.transform(0, MAT.BRITTLE);
  } });
  stale.step();
  assert.equal(stale.material[0], MAT.BRITTLE);
  assert.equal(stale.material[2], MAT.EMPTY);
  assert.equal(stale.metrics.actuatorMoves, 0);
  assert.throws(() => stale.queueMove(0, 2), /while a system/);
});

test('empty worlds actually stop physics visits and external edits wake sleeping neighbors', () => {
  const w = new World({ width: 64, height: 48, chunkSize: 8 });
  w.step(4);
  assert.equal(w.metrics.cellsProcessed, 0);
  assert.equal(w.metrics.activeChunks, 0);
  w.setCell(15, 7, MAT.SAND);
  w.step();
  assert.equal(w.material[w.index(15, 8)], MAT.SAND);
  assert.ok(w.metrics.cellsProcessed > 0);
  assert.ok(w.metrics.activeChunks < w.chunkCount);
});

test('sleeping and full reference stepping agree through delayed heat, movement and edits', () => {
  const a = enclosed(33, 25, { seed: 0xdeadbeef, sleeping: true, chunkSize: 4 });
  const b = enclosed(33, 25, { seed: 0xdeadbeef, sleeping: false, chunkSize: 4 });
  for (const w of [a, b]) {
    for (let x = 1; x < 32; x++) w.setCell(x, 14, MAT.METAL);
    for (let x = 2; x < 30; x += 3) w.setCell(x, 2, x % 2 ? MAT.WATER : MAT.SAND);
    w.setCell(15, 13, MAT.ICE, { temperature: -10 });
  }
  for (let tick = 0; tick < 400; tick++) {
    if (tick === 70) for (const w of [a, b]) w.setCell(3, 14, MAT.HEATER, { state: 32 });
    if (tick === 130) for (const w of [a, b]) w.clearCell(12, 14);
    if (tick === 250) for (const w of [a, b]) w.setCell(30, 14, MAT.COOLER);
    a.step(); b.step();
    if (tick % 25 === 0) assert.equal(a.hash(), b.hash(), `divergence at tick ${tick + 1}`);
  }
  assert.equal(a.hash(), b.hash());
  assert.ok(a.audit().ok);
  assert.ok(b.audit().ok);
});

test('same seed and input stream reproduce long mixed-material checkpoint hashes', () => {
  function build() {
    const w = enclosed(32, 32, { seed: 1234 });
    const materials = [MAT.SAND, MAT.WATER, MAT.FUEL, MAT.OXYGEN, MAT.ACID, MAT.METAL];
    for (let y = 2; y < 20; y++) for (let x = 2; x < 30; x++) {
      const r = cellRandom(1234, 0, w.index(x, y));
      if (r % 4 === 0) continue;
      w.setCell(x, y, materials[r % materials.length], { temperature: r % 200 });
    }
    return w;
  }
  const a = build();
  const b = build();
  for (let interval = 0; interval < 10; interval++) {
    a.step(80); b.step(80);
    assert.equal(a.hash(), b.hash());
    assert.ok(a.audit().ok);
    assert.ok(b.audit().ok);
  }
});

test('hash covers all universal state and canonical program data, not diagnostic knobs', () => {
  const a = new World({ width: 4, height: 4, sleeping: true });
  const b = new World({ width: 4, height: 4, sleeping: false, chunkSize: 2 });
  a.programs = [{ name: 'a', code: [{ op: 'emit', value: 1 }] }];
  b.programs = [{ code: [{ value: 1, op: 'emit' }], name: 'a' }];
  assert.equal(a.hash(), b.hash());
  const base = a.hash();
  for (const field of CELL_FIELDS) {
    const previous = a[field][0];
    a[field][0]++;
    assert.notEqual(a.hash(), base, field);
    a[field][0] = previous;
  }
  a.tickCount++;
  assert.notEqual(a.hash(), base);
});

test('audit detects accidental cell, resource and thermal mutations; rebase is explicit', () => {
  const w = new World({ width: 2, height: 2 });
  w.material[0] = MAT.SAND;
  w.resource[0] = 8;
  w.temperature[0] = 30;
  const audit = w.audit();
  assert.equal(audit.ok, false);
  assert.deepEqual(audit.delta, { cells: 1, resource: 8, heat: 10 });
  assert.equal(audit.materialMismatches.length, 2);
  w.rebaseAccounting();
  assert.ok(w.audit().ok);
  w.resource[0] -= 3;
  w.account('declared-consumption', { resource: -3 });
  assert.ok(w.audit().ok);
});

test('tiny full and empty worlds, maximum state and bounded queue do not overflow', () => {
  for (const material of [MAT.EMPTY, MAT.SAND, MAT.WATER, MAT.OXYGEN, MAT.FIRE, MAT.HEATER]) {
    const w = new World({ width: 1, height: 1 });
    w.setCell(0, 0, material, { temperature: 32767, resource: 65535, state: 65535, signal: 255, program: 255 });
    w.step(30);
    assert.ok(w.audit().ok, `material ${material}`);
    assert.ok(w.temperature[0] >= -32768 && w.temperature[0] <= 32767);
  }
  const w = new World({ width: 1, height: 1 });
  w.tickCount = Number.MAX_SAFE_INTEGER - 1;
  assert.throws(() => w.step(), /Tick counter/);
  assert.throws(() => w.addSystem({ id: 'bad' }), /step/);
  w.addSystem({ id: 'recursive', step(world) { world.step(); } });
  w.tickCount = 0;
  assert.throws(() => w.step(), /Recursive/);
});

test('malformed accounting and transformation reasons reject without partial mutations', () => {
  const w = new World({ width: 2, height: 2 });
  const hash = w.hash();
  assert.throws(() => w.transform(0, MAT.SAND, { resource: 12 }, ''), /Accounting reason/);
  assert.equal(w.hash(), hash);
  assert.throws(() => w.account('bad-delta', { cells: 4, resource: NaN }), /safe integer/);
  assert.ok(w.audit().ok);
  assert.throws(() => w.account('bad-total', { heat: Number.MAX_SAFE_INTEGER }), /safe integer/);
  assert.ok(w.audit().ok);
});

test('universal state has a measured compact 10-byte SoA footprint', () => {
  const w = new World({ width: 64, height: 64 });
  assert.equal(w.memoryUsage().stateBytesPerCell, 10);
  assert.equal(w.memoryUsage().stateBytes, 64 * 64 * 10);
  assert.ok(w.memoryUsage().scratchBytes > 0);
});
