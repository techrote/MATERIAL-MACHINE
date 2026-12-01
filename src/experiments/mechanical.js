import { MAT } from '../core/materials.js';
import { SENSOR_MODE } from '../materials/computation.js';
import { rect, frame, count } from './helpers.js';

export const GRANULAR_CLOCK_LAYOUT = Object.freeze({
  shaftX: 12, detectorX: 13, detectorY: 30, barrierY: 27,
  pumpX: 34, pumpY: 38, cutX: 22, cutY: 30,
});

/** Initial conditions only: all timing and work thereafter belong to material rules. */
export function setupGranularClock(world, { grains = 5, spacing = 4, firstY = 4, blocked = false, severed = false } = {}) {
  if (!Number.isInteger(grains) || grains < 0 || grains > 6
    || !Number.isInteger(spacing) || spacing < 2 || spacing > 12
    || !Number.isInteger(firstY) || firstY < 3
    || (grains && firstY + (grains - 1) * spacing >= GRANULAR_CLOCK_LAYOUT.barrierY)) {
    throw new RangeError('Clock grains must fit strictly above the experimental barrier');
  }
  rect(world, 11, 2, 1, 59, MAT.WALL);
  rect(world, 13, 2, 1, 59, MAT.WALL);
  world.setCell(12, 60, MAT.WALL);
  for (let grain = 0; grain < grains; grain += 1) world.setCell(12, firstY + grain * spacing, MAT.SAND);
  world.setCell(13, 30, MAT.SENSOR, { orientation: 1, program: SENSOR_MODE.CONTACT });

  frame(world, 30, 20, 32, 19);
  frame(world, 30, 39, 32, 20);
  rect(world, 31, 39, 30, 19, MAT.WATER);
  rect(world, 14, 30, 19, 1, MAT.WIRE, { orientation: 1 });
  rect(world, 33, 30, 1, 9, MAT.WIRE, { orientation: 2 });
  world.setCell(33, 38, MAT.WIRE, { orientation: 1 });
  world.setCell(34, 38, MAT.PUMP, { orientation: 0 });
  if (blocked) world.setCell(12, 27, MAT.WALL);
  if (severed) world.clearCell(22, 30);
}

export const granularPulseClock = {
  id: 'granular-pulse-clock',
  name: 'Falling-particle material clock',
  category: 'Mechanical computation',
  description: 'Five separated grains fall through a physical contact detector. Their spacing encodes a finite pulse train that crosses matter and commands water-lifting work. Obstructing the shaft suppresses pulses; cutting the wire preserves the falling grains but stops their physical output.',
  width: 72, height: 64, seed: 617, ticks: 120,
  setup: world => setupGranularClock(world),
  measure(world) {
    return {
      grains: count(world, MAT.SAND),
      settledGrains: count(world, MAT.SAND, { x: 12, y: 31, width: 1, height: 29 }),
      detectorSignal: world.signal[world.index(13, 30)],
      pumpSignal: world.signal[world.index(34, 38)],
      elevatedWater: count(world, MAT.WATER, { x: 31, y: 21, width: 30, height: 17 }),
      totalWater: count(world, MAT.WATER),
      balance: world.audit().ok,
    };
  },
  success(m) {
    return m.grains === 5 && m.settledGrains === 5 && m.elevatedWater >= 2
      && m.totalWater === 570 && m.detectorSignal === 0 && m.balance;
  },
  annotations: [
    { x: 2, y: 1, text: 'FINITE PARTICLE CLOCK' },
    { x: 16, y: 5, text: 'Grain spacing stores the time intervals' },
    { x: 15, y: 27, text: 'Contact detector: physical occupancy only' },
    { x: 35, y: 24, text: 'Pulsed physical work' },
    { x: 35, y: 48, text: 'Finite water reservoir' },
    { x: 2, y: 62, text: 'No CLOCK, SOURCE or PROGRAM cell generates these pulses.' },
  ],
  actions: [
    { id: 'block-shaft', label: 'Obstruct grain path', kind: 'paint', x: 12, y: 27, width: 1, height: 1, material: MAT.WALL },
    { id: 'unblock-shaft', label: 'Clear grain path', kind: 'erase', x: 12, y: 27, width: 1, height: 1 },
    { id: 'cut-clock-output', label: 'Cut information path', kind: 'erase', x: 22, y: 30, width: 1, height: 1 },
    { id: 'repair-clock-output', label: 'Restore information path', kind: 'paint', x: 22, y: 30, width: 1, height: 1, material: MAT.WIRE, props: { orientation: 1 } },
  ],
};

export const MECHANICAL_EXPERIMENTS = Object.freeze([granularPulseClock]);
