import { MAT } from '../core/materials.js';
import { rect, frame, count, averageY } from './helpers.js';

export const FOUNDATION_EXPERIMENTS = [
  {
    id: 'granular-basin', name: 'Gravity / fluid basin', category: 'Foundations',
    description: 'Granular matter falls into water, exchanges places with the lighter fluid, and remains inside a structural vessel. Every movement is an exclusive exchange.',
    width: 128, height: 80, seed: 1001, ticks: 240,
    setup(w) {
      frame(w, 4, 4, 120, 72); rect(w, 5, 57, 118, 18, MAT.WATER);
      rect(w, 40, 8, 28, 16, MAT.SAND);
      rect(w, 80, 40, 28, 2, MAT.WALL);
      for (let x = 14; x < 36; x++) w.setCell(x, 34 + Math.floor((x - 14) / 2), MAT.WALL);
    },
    measure: w => ({ sand: count(w, MAT.SAND), water: count(w, MAT.WATER), sandMeanY: averageY(w, MAT.SAND) }),
    success: m => m.sand === 448 && m.water === 2124 && m.sandMeanY > 45,
    annotations: [{ x: 6, y: 2, text: 'DENSITY EXCHANGE' }, { x: 78, y: 38, text: 'CONTAINMENT' }],
  },
  {
    id: 'thermal-bridge', name: 'Thermal bridge / phase change', category: 'Foundations',
    description: 'A heater feeds a metal bridge and a water cell. Paired integer heat exchange conserves the model thermal sum; heater input is separately accounted for.',
    width: 96, height: 56, seed: 1002, ticks: 240,
    setup(w) {
      frame(w, 5, 20, 86, 10, MAT.INSULATOR);
      rect(w, 6, 21, 84, 8, MAT.METAL);
      rect(w, 7, 22, 4, 6, MAT.HEATER, { state: 32 });
      w.setCell(12, 24, MAT.WATER);
      rect(w, 69, 22, 16, 6, MAT.ICE);
    },
    measure: w => ({ hot: w.temperature[w.index(12, 24)], bridge: w.temperature[w.index(20, 24)], ice: count(w, MAT.ICE), thermal: w.measure().thermal }),
    success: m => m.hot > 40 && m.bridge > 20,
    annotations: [{ x: 7, y: 17, text: 'SOURCE' }, { x: 30, y: 17, text: 'INTEGER HEAT FLUX' }, { x: 70, y: 17, text: 'ICE' }],
  },
  {
    id: 'reaction-vessel', name: 'Reaction / corrosion vessels', category: 'Foundations',
    description: 'Finite oxidiser and hot fuel form a bounded reaction. A separate corrosive bath transforms vulnerable structure. These are abstract counted reactions, not calibrated chemistry.',
    width: 104, height: 64, seed: 1003, ticks: 160,
    setup(w) {
      frame(w, 5, 12, 42, 45, MAT.INSULATOR);
      rect(w, 6, 13, 40, 12, MAT.OXYGEN, { temperature: 180 });
      rect(w, 6, 25, 40, 12, MAT.FUEL, { temperature: 220 });
      rect(w, 6, 37, 40, 19, MAT.OXYGEN, { temperature: 200 });
      frame(w, 57, 12, 42, 45, MAT.INSULATOR);
      rect(w, 58, 13, 40, 18, MAT.ACID);
      rect(w, 58, 31, 40, 25, MAT.BRITTLE);
    },
    measure: w => ({ fuel: count(w, MAT.FUEL), ash: count(w, MAT.ASH), salt: count(w, MAT.SALT), brittle: count(w, MAT.BRITTLE) }),
    success: m => m.ash > 0 && m.salt > 0 && m.brittle < 1000,
    annotations: [{ x: 6, y: 9, text: 'FINITE COMBUSTION' }, { x: 58, y: 9, text: 'CORROSION' }],
  },
  {
    id: 'empty-foundry', name: 'Open foundry', category: 'Workspace',
    description: 'A blank bounded work surface. Build from cells, pause to inspect, and save either a runtime snapshot or a reset computational blueprint.',
    width: 160, height: 100, seed: 1, ticks: 32,
    setup: w => frame(w, 0, 0, w.width, w.height),
    measure: w => ({ occupied: w.measure().occupied }), success: m => m.occupied === 516,
    annotations: [],
  },
];
