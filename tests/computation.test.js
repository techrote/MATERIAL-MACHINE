import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { MAT } from '../src/core/materials.js';
import { createWorld } from '../src/engine.js';
import {
  DEFAULT_PROGRAMS, MAX_INSTRUCTIONS, SENSOR_MODE,
  installComputation, setPrograms, validatePrograms,
} from '../src/materials/computation.js';
import {
  CIRCUIT_EXPERIMENTS, materialComputer, thermostat, autonomousPump,
} from '../src/experiments/circuits.js';

function laboratory(width = 16, height = 12, seed = 42) {
  const world = new World({ width, height, seed });
  world.programs = DEFAULT_PROGRAMS;
  return installComputation(world);
}
const get = (world, field, x, y) => world[field][world.index(x, y)];
function edit(world, x, y, props) {
  const index = world.index(x, y);
  world.transform(index, world.material[index], props, 'test-input');
}
function gateWorld(material, a, b) {
  const world = laboratory();
  world.setCell(4, 4, material, { orientation: 1 });
  world.setCell(3, 4, MAT.SOURCE, { orientation: 1, state: a });
  world.setCell(4, 3, MAT.SOURCE, { orientation: 2, state: b });
  return world;
}
function pumpWorld(material = MAT.PUMP, program = 0) {
  const world = laboratory(7, 7);
  world.setCell(3, 3, material, { orientation: 0, program });
  world.setCell(3, 4, MAT.WATER);
  for (const [x, y] of [[2, 4], [4, 4], [2, 5], [3, 5], [4, 5], [4, 3]]) world.setCell(x, y, MAT.WALL);
  world.setCell(2, 3, MAT.SOURCE, { orientation: 1, state: 1 });
  return world;
}

test('signal velocity is exactly one neighbor per tick in all four orientations', () => {
  const dx = [0, 1, 0, -1];
  const dy = [-1, 0, 1, 0];
  for (let orientation = 0; orientation < 4; orientation += 1) {
    const world = laboratory(13, 13);
    world.setCell(6, 6, MAT.SOURCE, { orientation, state: 1 });
    for (let distance = 1; distance <= 5; distance += 1) world.setCell(6 + dx[orientation] * distance, 6 + dy[orientation] * distance, MAT.WIRE, { orientation });
    for (let tick = 1; tick <= 6; tick += 1) {
      world.step();
      for (let distance = 0; distance <= 5; distance += 1) {
        assert.equal(get(world, 'signal', 6 + dx[orientation] * distance, 6 + dy[orientation] * distance), distance < tick ? 255 - distance : 0, `orientation=${orientation} tick=${tick} distance=${distance}`);
      }
    }
    assert.equal(world.audit().ok, true);
  }
});

test('oriented wires turn corners without zero-time propagation or reverse coupling', () => {
  const world = laboratory();
  world.setCell(1, 1, MAT.SOURCE, { orientation: 1, state: 1 });
  world.setCell(2, 1, MAT.WIRE, { orientation: 2 });
  world.setCell(2, 2, MAT.WIRE, { orientation: 2 });
  world.setCell(3, 1, MAT.WIRE, { orientation: 1 });
  world.step(3);
  assert.equal(get(world, 'signal', 2, 2), 253);
  assert.equal(get(world, 'signal', 3, 1), 0, 'an adjacent cell receives nothing without an output pointing at it');
});

test('severing actual conductor cells interrupts communication and rebuilding restores it', () => {
  const world = laboratory(32, 5);
  world.setCell(1, 2, MAT.SOURCE, { orientation: 1, state: 1 });
  for (let x = 2; x <= 28; x += 1) world.setCell(x, 2, MAT.WIRE, { orientation: 1 });
  world.step(30);
  assert.equal(get(world, 'signal', 28, 2), 228);
  world.clearCell(14, 2);
  world.step(20);
  assert.equal(get(world, 'signal', 28, 2), 0);
  world.setCell(14, 2, MAT.WIRE, { orientation: 1 });
  world.step(20);
  assert.equal(get(world, 'signal', 28, 2), 228);
  assert.equal(world.audit().ok, true);
});

for (const [name, material, operation] of [
  ['AND', MAT.AND, (a, b) => a && b],
  ['OR', MAT.OR, (a, b) => a || b],
  ['XOR', MAT.XOR, (a, b) => a !== b],
]) {
  test(`${name} material satisfies its complete two-input truth table`, () => {
    for (const a of [0, 1]) for (const b of [0, 1]) {
      const world = gateWorld(material, a, b);
      world.step(2);
      assert.equal(get(world, 'signal', 4, 4), operation(a, b) ? 255 : 0, `A=${a} B=${b}`);
    }
  });
}

test('NOT reads its back port, independent of irrelevant side signals', () => {
  for (const a of [0, 1]) for (const b of [0, 1]) {
    const world = gateWorld(MAT.NOT, a, b);
    world.step(2);
    assert.equal(get(world, 'signal', 4, 4), a ? 0 : 255);
  }
});

test('latch retains a pulse for 256 ticks and reset dominates simultaneous set', () => {
  const world = gateWorld(MAT.LATCH, 1, 0);
  world.step(2);
  assert.equal(get(world, 'state', 4, 4), 1);
  edit(world, 3, 4, { state: 0 });
  world.step(256);
  assert.equal(get(world, 'state', 4, 4), 1);
  assert.equal(get(world, 'signal', 4, 4), 255);
  edit(world, 3, 4, { state: 1 });
  edit(world, 4, 3, { state: 1 });
  world.step(2);
  assert.equal(get(world, 'state', 4, 4), 0);
  assert.equal(get(world, 'signal', 4, 4), 0);
});

test('clock has the declared integer period and no schedule-direction dependence', () => {
  const world = laboratory();
  world.setCell(4, 4, MAT.CLOCK, { orientation: 1, state: 3 });
  const samples = [];
  for (let tick = 0; tick < 18; tick += 1) { world.step(); samples.push(get(world, 'signal', 4, 4)); }
  assert.deepEqual(samples, [255, 255, 255, 0, 0, 0, 255, 255, 255, 0, 0, 0, 255, 255, 255, 0, 0, 0]);
});

test('splitter broadcasts to three explicit output ports and never its input', () => {
  const world = laboratory();
  world.setCell(4, 5, MAT.SOURCE, { orientation: 0, state: 1 });
  world.setCell(4, 4, MAT.SPLITTER, { orientation: 0 });
  world.setCell(4, 3, MAT.WIRE, { orientation: 0 });
  world.setCell(3, 4, MAT.WIRE, { orientation: 3 });
  world.setCell(5, 4, MAT.WIRE, { orientation: 1 });
  world.step(3);
  for (const [x, y] of [[4, 3], [3, 4], [5, 4]]) assert.equal(get(world, 'signal', x, y), 253);
});

test('switch and threshold use explicit local state', () => {
  const world = laboratory();
  world.setCell(1, 3, MAT.SOURCE, { orientation: 1, state: 1 });
  world.setCell(2, 3, MAT.SWITCH, { orientation: 1, state: 0 });
  world.setCell(3, 3, MAT.THRESHOLD, { orientation: 1, state: 250 });
  world.step(4);
  assert.equal(get(world, 'signal', 3, 3), 0);
  edit(world, 2, 3, { state: 1 });
  world.step(2);
  assert.equal(get(world, 'signal', 3, 3), 255);
  edit(world, 3, 3, { state: 255 });
  world.step();
  assert.equal(get(world, 'signal', 3, 3), 0, 'attenuated 254 is below threshold 255');
});

test('sensors sample physical neighboring material, heat and finite resource', () => {
  const cases = [
    [SENSOR_MODE.CONTACT, MAT.BRITTLE, {}, 1, 255],
    [SENSOR_MODE.WATER, MAT.WATER, {}, 1, 255],
    [SENSOR_MODE.WATER, MAT.BRITTLE, {}, 1, 0],
    [SENSOR_MODE.HOT, MAT.INSULATOR, { temperature: 80 }, 60, 255],
    [SENSOR_MODE.COLD, MAT.INSULATOR, { temperature: 30 }, 40, 255],
    [SENSOR_MODE.RESOURCE, MAT.NUTRIENT, { resource: 9 }, 10, 0],
    [SENSOR_MODE.RESOURCE, MAT.NUTRIENT, { resource: 10 }, 10, 255],
  ];
  for (const [mode, material, props, threshold, expected] of cases) {
    const world = laboratory();
    for (let x = 2; x <= 4; x += 1) world.setCell(x, 5, MAT.WALL);
    world.setCell(2, 4, MAT.WALL);
    world.setCell(3, 4, material, props);
    world.setCell(4, 4, MAT.SENSOR, { orientation: 1, program: mode, state: threshold });
    world.step();
    assert.equal(get(world, 'signal', 4, 4), expected, `sensor mode ${mode}`);
  }
});

test('pump performs bounded physical work and conserves the complete transported cell', () => {
  const world = pumpWorld();
  const water = world.count(MAT.WATER);
  world.step();
  assert.equal(world.metrics.actuatorMoves, 0);
  world.step();
  assert.equal(world.metrics.actuatorMoves, 1);
  assert.equal(get(world, 'material', 3, 2), MAT.WATER);
  assert.equal(get(world, 'material', 3, 4), MAT.EMPTY);
  assert.equal(world.count(MAT.WATER), water);
  assert.equal(world.audit().ok, true);
});

test('blocked pump outlet does not overwrite occupied matter or duplicate water', () => {
  const world = pumpWorld();
  world.setCell(3, 2, MAT.BRITTLE);
  world.step(20);
  assert.equal(world.count(MAT.WATER), 1);
  assert.equal(get(world, 'material', 3, 2), MAT.BRITTLE);
  assert.equal(get(world, 'material', 3, 4), MAT.WATER);
  assert.equal(world.metrics.actuatorMoves, 0);
  assert.equal(world.audit().ok, true);
});

test('piston and conveyor move supported material through the shared kernel', () => {
  const piston = laboratory();
  piston.setCell(3, 3, MAT.SOURCE, { orientation: 1, state: 1 });
  piston.setCell(4, 3, MAT.PISTON, { orientation: 1 });
  piston.setCell(5, 3, MAT.BRITTLE);
  piston.step(2);
  assert.equal(get(piston, 'material', 6, 3), MAT.BRITTLE);
  assert.equal(piston.count(MAT.BRITTLE), 1);
  const belt = laboratory();
  belt.setCell(2, 3, MAT.SOURCE, { orientation: 1, state: 1 });
  belt.setCell(3, 3, MAT.CONVEYOR, { orientation: 1 });
  belt.setCell(4, 3, MAT.WALL);
  belt.setCell(3, 2, MAT.SAND);
  belt.step(2);
  assert.equal(get(belt, 'material', 4, 2), MAT.SAND);
  assert.equal(belt.count(MAT.SAND), 1);
  assert.equal(piston.audit().ok && belt.audit().ok, true);
});

test('program validator canonicalizes immutable JSON data and rejects malformed instructions', () => {
  const valid = validatePrograms([{ name: 'constant', code: [{ op: 'constant', reg: 'a', value: 255 }, { op: 'emit', reg: 'a' }] }]);
  assert.equal(Object.isFrozen(valid), true);
  assert.equal(Object.isFrozen(valid[0].code[0]), true);
  assert.deepEqual(JSON.parse(JSON.stringify(valid)), valid);
  const invalidPrograms = [null, {}, new Array(1), new Array(257).fill(valid[0]), [{ name: '', code: [] }],
    [{ name: 'missing instruction', code: new Array(1) }],
    [Object.create({ name: 'inherited', code: [{ op: 'pump' }] })],
    [{ name: 'long', code: new Array(MAX_INSTRUCTIONS + 1).fill({ op: 'pump' }) }]];
  for (const invalid of invalidPrograms) assert.throws(() => validatePrograms(invalid));
  const invalidInstructions = [
    Object.create({ op: 'pump' }), { op: ['pump'] }, { op: 'signal', reg: 'a', port: ['back'] },
    { op: 'jump', target: 0 }, { op: 'constructor' }, { op: 'toString' }, { op: '__proto__' },
    { op: 'constant', reg: 'a', value: Infinity }, { op: 'constant', reg: 'c', value: 0 },
    { op: 'constant', reg: 'a', value: 65536 }, { op: 'pump', hidden: true },
    { op: 'compare', reg: 'a', relation: 'approximately', value: 3 },
    { op: 'signal', reg: 'a', port: 'self' },
    ...['toString', 'constructor', '__proto__', 'up'].map((port) => ({ op: 'signal', reg: 'a', port })),
  ];
  for (const instruction of invalidInstructions) {
    assert.throws(() => validatePrograms([{ name: 'bad', code: [instruction] }]), JSON.stringify(instruction));
  }
});

test('bounded material program and dedicated latch give identical state transitions', () => {
  const reference = gateWorld(MAT.LATCH, 0, 0);
  const programmed = gateWorld(MAT.PROGRAM, 0, 0);
  edit(programmed, 4, 4, { program: 0 });
  for (let tick = 0; tick < 300; tick += 1) {
    const a = Number(tick % 13 < 2);
    const b = Number(tick % 37 === 0);
    for (const world of [reference, programmed]) {
      edit(world, 3, 4, { state: a });
      edit(world, 4, 3, { state: b });
      world.step();
    }
    assert.equal(get(programmed, 'state', 4, 4), get(reference, 'state', 4, 4));
    assert.equal(get(programmed, 'signal', 4, 4), get(reference, 'signal', 4, 4));
    assert.equal(programmed.metrics.instructions, 4);
  }
});

test('hysteresis is actual persistent local program state', () => {
  const world = laboratory();
  world.setCell(3, 4, MAT.INSULATOR, { temperature: 20 });
  world.setCell(4, 4, MAT.PROGRAM, { orientation: 1, program: 2 });
  for (const [temperature, expected] of [[20, 255], [80, 0], [60, 0], [40, 255], [60, 255]]) {
    edit(world, 3, 4, { temperature });
    world.step();
    assert.equal(get(world, 'signal', 4, 4), expected, `temperature ${temperature}`);
    assert.equal(world.metrics.instructions, 7);
  }
});

test('VM pump requests use the same physical movement and bounded effect path', () => {
  const world = pumpWorld(MAT.PROGRAM, 3);
  world.step(2);
  assert.equal(get(world, 'material', 3, 2), MAT.WATER);
  assert.equal(world.metrics.actuatorMoves, 1);
  assert.equal(world.metrics.instructions, 4);
  assert.equal(world.audit().ok, true);
});

test('repeated pump instructions collapse to one request within the fixed budget', () => {
  const world = pumpWorld(MAT.PROGRAM, 0);
  setPrograms(world, [{ name: 'maximum budget', code: [
    { op: 'constant', reg: 'a', value: 255 }, ...new Array(15).fill({ op: 'pump' }),
  ] }]);
  world.step();
  assert.equal(world.metrics.instructions, MAX_INSTRUCTIONS);
  assert.equal(world.metrics.actuatorRequests, 1);
  assert.equal(world.metrics.actuatorMoves, 1);
  assert.equal(world.count(MAT.WATER), 1);
});

test('missing program fails inertly with an explicit diagnostic', () => {
  const world = laboratory();
  world.programs = validatePrograms([]);
  world.setCell(4, 4, MAT.PROGRAM, { program: 255 });
  world.step();
  assert.equal(world.metrics.missingPrograms, 1);
  assert.equal(world.metrics.instructions, 0);
  assert.equal(get(world, 'signal', 4, 4), 0);
});

test('all supplied material-machine experiments meet their declared scientific criteria', () => {
  for (const experiment of CIRCUIT_EXPERIMENTS) {
    const world = createWorld(experiment);
    experiment.setup(world);
    world.step(experiment.ticks);
    const measured = experiment.measure(world);
    assert.equal(experiment.success(measured), true, `${experiment.id}: ${JSON.stringify(measured)}`);
    assert.equal(world.audit().ok, true);
  }
});

test('flagship requires both physical inputs before memory and actuation engage', () => {
  for (const waterPresent of [false, true]) for (const heatPresent of [false, true]) {
    const world = createWorld(materialComputer);
    materialComputer.setup(world);
    if (!waterPresent) world.clearCell(7, 15);
    if (!heatPresent) world.setCell(22, 10, MAT.INSULATOR, { temperature: 20 });
    world.step(160);
    const measured = materialComputer.measure(world);
    assert.equal(measured.remembered, Number(waterPresent && heatPresent));
    assert.equal(measured.pumpSignal >= 128, waterPresent && heatPresent);
    assert.equal(measured.elevatedWater > 0, waterPresent && heatPresent);
    assert.equal(world.audit().ok, true);
  }
});

test('flagship retains memory after losing input but damaged output stops the actuator', () => {
  const world = createWorld(materialComputer);
  materialComputer.setup(world);
  world.step(120);
  assert.equal(materialComputer.measure(world).remembered, 1);
  world.clearCell(7, 15);
  world.step(60);
  assert.equal(materialComputer.measure(world).remembered, 1);
  assert.ok(materialComputer.measure(world).pumpSignal >= 128);
  world.clearCell(36, 15);
  world.step(60);
  assert.equal(materialComputer.measure(world).remembered, 1);
  assert.equal(materialComputer.measure(world).pumpSignal, 0);
  world.setCell(36, 15, MAT.WIRE, { orientation: 1 });
  world.step(60);
  assert.ok(materialComputer.measure(world).pumpSignal >= 128);
  assert.equal(world.audit().ok, true);
});

test('physical thermostat closes its loop, cycles and bounds the sensed temperature', () => {
  const world = createWorld(thermostat);
  thermostat.setup(world);
  let maxTemperature = -Infinity;
  let powered = 0;
  let unpowered = 0;
  let transitions = 0;
  let previous = 0;
  for (let t = 0; t < 2400; t += 1) {
    world.step();
    const output = get(world, 'signal', 11, 10);
    if (output) powered += 1; else unpowered += 1;
    if (output !== previous) transitions += 1;
    previous = output;
    maxTemperature = Math.max(maxTemperature, get(world, 'temperature', 10, 10));
  }
  assert.ok(powered > 100 && unpowered > 100);
  assert.ok(transitions >= 4, `expected repeated feedback transitions, observed ${transitions}`);
  assert.ok(maxTemperature >= 75 && maxTemperature <= 90, `peak ${maxTemperature}`);
  assert.equal(world.audit().ok, true);
});

test('five-stage autonomous lift moves water ten rows upward without mass creation', () => {
  const world = createWorld(autonomousPump);
  autonomousPump.setup(world);
  const initialWater = world.count(MAT.WATER);
  let transfers = 0;
  for (let tick = 0; tick < autonomousPump.ticks; tick += 1) {
    world.step();
    transfers += world.metrics.actuatorMoves;
  }
  const m = autonomousPump.measure(world);
  assert.ok(m.elevatedWater >= 4);
  assert.ok(transfers >= m.elevatedWater * 5);
  assert.equal(world.count(MAT.WATER), initialWater);
  assert.equal(world.audit().ok, true);
});

test('computational worlds remain deterministic over long seeded runs and edits', () => {
  const a = createWorld(materialComputer);
  const b = createWorld(materialComputer);
  materialComputer.setup(a);
  materialComputer.setup(b);
  for (let t = 0; t < 1000; t += 1) {
    for (const world of [a, b]) {
      if (t === 250) world.clearCell(36, 15);
      if (t === 450) world.setCell(36, 15, MAT.WIRE, { orientation: 1 });
      world.step();
    }
    if (t % 100 === 0) assert.equal(a.hash(), b.hash());
  }
  assert.equal(a.hash(), b.hash());
});

test('executed program bank is frozen and matches the authoritative hashed bank', () => {
  const world = laboratory();
  const raw = [{ name: 'mutable input', code: [{ op: 'constant', reg: 'a', value: 255 }, { op: 'emit', reg: 'a' }] }];
  world.programs = raw;
  world.setCell(4, 4, MAT.PROGRAM, { program: 0 });
  world.step();
  const checkpoint = world.hash();
  raw[0].code[0].value = 0;
  assert.equal(world.hash(), checkpoint, 'mutating the caller-owned input must not mutate authoritative programs');
  assert.equal(Object.isFrozen(world.programs[0].code[0]), true);
  assert.throws(() => { world.programs[0].code[0].value = 0; }, TypeError);
  world.step();
  assert.equal(get(world, 'signal', 4, 4), 255);
});
