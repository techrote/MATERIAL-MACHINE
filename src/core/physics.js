import { MAT, MATERIALS } from './materials.js';

const now = () => globalThis.performance?.now() ?? Date.now();
const clampTemperature = (value) => Math.max(-32768, Math.min(32767, value));
const CORRODIBLE = new Set([
  MAT.METAL, MAT.WIRE, MAT.SAND, MAT.BRITTLE, MAT.ROOT, MAT.TISSUE, MAT.TIP,
  MAT.SEED, MAT.REPAIR, MAT.SHELL, MAT.AND, MAT.OR, MAT.XOR, MAT.LATCH,
]);

/** Physics phases are synchronous internally; each subsequent phase sees its commit. */
export function applyPhysics(world) {
  let started = now();
  thermal(world);
  world.metrics.thermalMs = now() - started;
  started = now();
  reactions(world);
  world.metrics.reactionMs = now() - started;
  started = now();
  movement(world);
  world.metrics.movementMs = now() - started;
}

/** Equal heat capacity at every site. Pair flux is exactly equal and opposite. */
function thermal(world) {
  const { material, temperature, _heatDelta: delta } = world;
  const touched = [];
  let injected = 0;
  world.forEachActiveCell((i) => {
    const id = material[i];
    if ((id === MAT.HEATER || id === MAT.COOLER) &&
      (world.program[i] === 0 || world.signal[i] >= 128)) {
      const power = Math.min(64, world.state[i] || 16) * (id === MAT.HEATER ? 1 : -1);
      let result = clampTemperature(temperature[i] + power);
      if (world.energy && result !== temperature[i]) {
        const paid = Math.min(Math.abs(result - temperature[i]), world.energy[i]);
        if (paid === 0) {
          world.metrics.energyDenied++;
          world.energyStats.deniedActuations++;
          return;
        }
        world.consumeEnergy(i, paid, { kind: 'thermal' });
        result = temperature[i] + Math.sign(power) * paid;
      }
      if (result !== temperature[i]) {
        injected += result - temperature[i];
        temperature[i] = result;
        world.markChanged(i);
      }
    }
  });
  world.account('powered-thermal-source', { heat: injected });
  world.metrics.heatInjected += injected;

  const transfer = (a, b) => {
    if (b < 0) return;
    const conductivity = Math.min(MATERIALS[material[a]].conductivity, MATERIALS[material[b]].conductivity);
    if (conductivity === 0) return;
    const flux = Math.trunc((temperature[b] - temperature[a]) * Math.min(16, conductivity) / 64);
    if (flux === 0) return;
    if (delta[a] === 0) touched.push(a);
    if (delta[b] === 0) touched.push(b);
    delta[a] += flux;
    delta[b] -= flux;
    world.metrics.thermalPairs++;
  };
  world.forEachActiveCell((i) => {
    transfer(i, world.neighbor(i, 1));
    transfer(i, world.neighbor(i, 2));
    // An edge owned by an asleep west/north endpoint is still processed once.
    const left = world.neighbor(i, 3);
    const up = world.neighbor(i, 0);
    if (left >= 0 && !world._workChunks[world._cellChunk[left]]) transfer(i, left);
    if (up >= 0 && !world._workChunks[world._cellChunk[up]]) transfer(i, up);
  });
  // Repeated indices are harmless: the first visit consumes the complete delta.
  for (const i of touched) {
    if (delta[i] !== 0) {
      temperature[i] += delta[i];
      world.markChanged(i);
      delta[i] = 0;
    }
  }
}

/** No reaction can observe a product made by another reaction in this phase. */
function reactions(world) {
  const events = [];
  const { material, temperature, state } = world;
  const event = (source, edits, reason) => {
    events.push({ source, edits: edits.map(([i, id, props]) =>
      ({ i, id, props, revision: world._revision[i] })), reason,
    priority: world.random(source, 0x52ac) });
  };
  world.forEachActiveCell((i) => {
    const id = material[i];
    if (id === MAT.WATER) {
      if (temperature[i] <= 0) event(i, [[i, MAT.ICE, {}]], 'freezing');
      else if (temperature[i] >= 100) event(i, [[i, MAT.STEAM, {}]], 'evaporation');
    } else if (id === MAT.ICE && temperature[i] >= 1) {
      event(i, [[i, MAT.WATER, {}]], 'melting');
    } else if (id === MAT.STEAM && temperature[i] < 90) {
      event(i, [[i, MAT.WATER, {}]], 'condensation');
    } else if (id === MAT.BRITTLE && temperature[i] >= 240) {
      event(i, [[i, MAT.SAND, {}]], 'thermal-fracture');
    } else if (id === MAT.FIRE) {
      if (state[i] >= 20) event(i, [[i, MAT.STEAM, { state: 0 }]], 'reaction-front-expiry');
      else event(i, [[i, MAT.FIRE, { state: state[i] + 1 }]], 'reaction-front-age');
    } else if (id === MAT.FUEL) {
      let oxygen = -1;
      let catalyst = false;
      let fire = false;
      const first = world.random(i, 0xc1) & 3;
      for (let offset = 0; offset < 4; offset++) {
        const neighbor = world.neighbor(i, (first + offset) & 3);
        if (neighbor < 0) continue;
        if (material[neighbor] === MAT.OXYGEN && oxygen < 0) oxygen = neighbor;
        if (material[neighbor] === MAT.CATALYST) catalyst = true;
        if (material[neighbor] === MAT.FIRE) fire = true;
      }
      if (oxygen >= 0 && (fire || temperature[i] >= (catalyst ? 60 : 180))) {
        event(i, [[i, MAT.ASH, { temperature: Math.max(temperature[i], 160) }],
          [oxygen, MAT.FIRE, { temperature: Math.max(temperature[oxygen], 480), state: 0 }]], 'combustion');
      }
    } else if (id === MAT.ACID) {
      const first = world.random(i, 0xac1d) & 3;
      for (let offset = 0; offset < 4; offset++) {
        const target = world.neighbor(i, (first + offset) & 3);
        if (target >= 0 && CORRODIBLE.has(material[target])) {
          event(i, [[i, MAT.WATER, {}], [target, MAT.SALT,
            { signal: 0, state: 0, program: 0 }]], 'corrosion');
          break;
        }
      }
    }
  });
  events.sort((a, b) => b.priority - a.priority || a.source - b.source);
  const used = new Set();
  for (const reaction of events) {
    if (reaction.edits.some((edit) => used.has(edit.i) || world._revision[edit.i] !== edit.revision)) continue;
    for (const edit of reaction.edits) {
      used.add(edit.i);
      world.transform(edit.i, edit.id, edit.props, reaction.reason);
    }
    if (reaction.reason !== 'reaction-front-age') world.metrics.reactions++;
  }
}

function canDisplace(world, source, destination, direction) {
  if (destination < 0) return false;
  const sourceId = world.material[source];
  const destinationId = world.material[destination];
  if (destinationId === MAT.EMPTY) return true;
  const a = MATERIALS[sourceId];
  const b = MATERIALS[destinationId];
  if (b.motion !== 'liquid' && b.motion !== 'gas') return false;
  if (direction === 2) return a.density > b.density;
  if (direction === 0) return a.motion === 'gas' && a.density < b.density;
  return false;
}

/** Each particle proposes at most one bounded destination from unchanged occupancy. */
function movement(world) {
  const sources = world._moveSources;
  sources.length = 0;
  const touched = [];
  const priorities = world._movePriority;
  const winner = world._winner;
  const destinations = world._moveDestination;

  const considerEndpoint = (endpoint, source) => {
    const previous = winner[endpoint];
    if (previous < 0) {
      winner[endpoint] = source;
      touched.push(endpoint);
    } else {
      world.metrics.contentions++;
      if (priorities[source] > priorities[previous] ||
        (priorities[source] === priorities[previous] && source < previous)) winner[endpoint] = source;
    }
  };
  world.forEachActiveCell((i) => {
    world.metrics.cellsProcessed++;
    const definition = MATERIALS[world.material[i]];
    if (definition.motion === 'static') return;
    const gas = definition.motion === 'gas';
    const vertical = gas ? 0 : 2;
    const sideways = (world.random(i, 0x51de) & 1) === 0 ? [3, 1] : [1, 3];
    let destination = world.neighbor(i, vertical);
    if (!canDisplace(world, i, destination, vertical)) {
      destination = -1;
      for (const side of sideways) {
        const beside = world.neighbor(i, side);
        // Solid corners cannot be tunnelled through diagonally.
        if (beside < 0 || (world.material[beside] !== MAT.EMPTY &&
          MATERIALS[world.material[beside]].motion === 'static')) continue;
        const diagonal = world.neighbor(beside, vertical);
        if (canDisplace(world, i, diagonal, vertical)) { destination = diagonal; break; }
      }
    }
    if (destination < 0 && (definition.motion === 'liquid' || gas)) {
      for (const side of sideways) {
        const beside = world.neighbor(i, side);
        if (beside >= 0 && world.material[beside] === MAT.EMPTY) { destination = beside; break; }
      }
    }
    if (destination < 0) return;
    destinations[i] = destination;
    priorities[i] = world.random(i, 0xc07e);
    sources.push(i);
    considerEndpoint(i, i);
    considerEndpoint(destination, i);
    world.metrics.proposals++;
  });
  // A proposal must win at BOTH endpoints. Commit order cannot affect acceptance.
  for (const source of sources) {
    const destination = destinations[source];
    if (winner[source] === source && winner[destination] === source) {
      world.swapCells(source, destination);
      world.metrics.moves++;
    } else world.metrics.rejectedMoves++;
    destinations[source] = -1;
  }
  for (const endpoint of touched) winner[endpoint] = -1;
}

/** Stable bounded actuator contention with one movement epoch shared with gravity. */
export function commitMoves(world, moves, actuator = false) {
  if (moves.length === 0) return;
  moves.sort((a, b) => b.priority - a.priority ||
    world.random(b.source, 0xac70) - world.random(a.source, 0xac70) ||
    a.source - b.source || a.destination - b.destination);
  const epoch = world.tickCount + 1;
  for (const move of moves) {
    world.metrics.proposals++;
    const { source, destination } = move;
    if (world._movedEpoch[source] === epoch || world._movedEpoch[destination] === epoch ||
      world._revision[source] !== move.sourceRevision || world._revision[destination] !== move.destinationRevision ||
      world.material[source] === MAT.EMPTY || world.material[destination] !== MAT.EMPTY) {
      world.metrics.rejectedMoves++;
      continue;
    }
    if (world.energy && (world._revision[move.energySource] !== move.energyRevision ||
      !world.consumeEnergy(move.energySource, move.energyCost, { dissipation: Math.floor(move.energyCost / 4) }))) {
      world.metrics.rejectedMoves++;
      continue;
    }
    world.swapCells(source, destination);
    world.metrics.moves++;
    if (actuator) world.metrics.actuatorMoves++;
  }
}
