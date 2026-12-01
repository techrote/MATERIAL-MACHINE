/** Stable material identifiers: serialized worlds depend on these numbers. */
export const MAT = Object.freeze({
  EMPTY: 0, WALL: 1, SAND: 2, WATER: 3, STEAM: 4, ICE: 5,
  METAL: 6, INSULATOR: 7, HEATER: 8, FUEL: 9, OXYGEN: 10,
  FIRE: 11, ASH: 12, ACID: 13, SALT: 14, CATALYST: 15,
  WIRE: 16, SOURCE: 17, SWITCH: 18, NOT: 19, AND: 20,
  OR: 21, XOR: 22, LATCH: 23, CLOCK: 24, SENSOR: 25,
  PUMP: 26, PISTON: 27, PROGRAM: 28, NUTRIENT: 29,
  ROOT: 30, TISSUE: 31, STEM: 31, TIP: 32, BUD: 32, SEED: 33,
  SHELL: 34, REPAIR: 35, INHIBITOR: 36, BRITTLE: 37,
  CONVEYOR: 38, COOLER: 39, THRESHOLD: 40, SPLITTER: 41,
});

const rows = [
  ['EMPTY', 'Empty', 'passive', '#111a22', 'static', 0, 0, false, 'Erase matter.'],
  ['WALL', 'Structure', 'passive', '#64798a', 'static', 255, 2, false, 'Immobile wall; contains moving matter.'],
  ['SAND', 'Granular', 'passive', '#d6b26a', 'powder', 160, 2, false, 'Falls and displaces lighter fluids through exclusive movement proposals.'],
  ['WATER', 'Water', 'fluid', '#4795d1', 'liquid', 100, 8, false, 'Flows under gravity with explicit phase transitions.'],
  ['STEAM', 'Vapour', 'fluid', '#a8cbd1', 'gas', 10, 2, false, 'Rises and condenses when cooled.'],
  ['ICE', 'Ice', 'thermal', '#a5e2ef', 'static', 110, 6, false, 'Solid phase of water.'],
  ['METAL', 'Thermal conductor', 'thermal', '#a1afbd', 'static', 255, 16, false, 'Transfers heat with equal model heat capacity per site.'],
  ['INSULATOR', 'Insulator', 'thermal', '#c4a994', 'static', 255, 0, false, 'Blocks heat transfer and material motion.'],
  ['HEATER', 'Heater', 'thermal', '#f77851', 'static', 255, 12, true, 'Explicit ideal heat source; may be controlled by signal.'],
  ['FUEL', 'Fuel', 'reactive', '#ad744d', 'powder', 125, 2, false, 'Combustion requires a local oxidiser.'],
  ['OXYGEN', 'Oxidiser', 'reactive', '#a4b8e1', 'gas', 12, 2, false, 'Explicit chemical inventory for combustion.'],
  ['FIRE', 'Reaction front', 'reactive', '#ffc363', 'gas', 8, 8, true, 'Finite-duration energetic reaction product.'],
  ['ASH', 'Residue', 'reactive', '#716c7a', 'powder', 135, 2, false, 'Persistent reaction residue.'],
  ['ACID', 'Corrosive', 'reactive', '#a8d966', 'liquid', 95, 4, false, 'Consumes vulnerable material through counted transitions.'],
  ['SALT', 'Spent reagent', 'reactive', '#d1ccaf', 'powder', 150, 2, false, 'Spent chemical reagent.'],
  ['CATALYST', 'Catalyst', 'reactive', '#d69ddc', 'static', 255, 4, false, 'Enables specified local reactions without being consumed.'],
  ['WIRE', 'Signal channel', 'computation', '#49d5bd', 'static', 255, 4, false, 'Directed channel; each hop costs one tick.'],
  ['SOURCE', 'Signal source', 'computation', '#f1db84', 'static', 255, 4, true, 'Ideal directed information source.'],
  ['SWITCH', 'Switch', 'computation', '#c5c68d', 'static', 255, 4, true, 'Local switch controlled by internal state.'],
  ['NOT', 'NOT', 'computation', '#ce91df', 'static', 255, 4, true, 'Inverting local threshold element.'],
  ['AND', 'AND', 'computation', '#efad91', 'static', 255, 4, false, 'Two local inputs must be high.'],
  ['OR', 'OR', 'computation', '#f0c785', 'static', 255, 4, false, 'Either local input may be high.'],
  ['XOR', 'XOR', 'computation', '#ee8fb2', 'static', 255, 4, false, 'Exactly one local input must be high.'],
  ['LATCH', 'Memory latch', 'computation', '#9c9dea', 'static', 255, 4, true, 'Set/reset state survives an input pulse.'],
  ['CLOCK', 'Oscillator', 'computation', '#ffbf76', 'static', 255, 4, true, 'Bounded periodic local oscillator.'],
  ['SENSOR', 'Sensor', 'computation', '#7dc6ec', 'static', 255, 4, true, 'Samples local matter, temperature or resource.'],
  ['PUMP', 'Pump', 'machine', '#74b3e6', 'static', 255, 4, true, 'Ideal powered transport through one pump cell.'],
  ['PISTON', 'Pusher', 'machine', '#dbb194', 'static', 255, 4, true, 'Signal-controlled local displacement.'],
  ['PROGRAM', 'Programmable cell', 'computation', '#d5b2f4', 'static', 255, 4, true, 'Validated, bounded local material programme.'],
  ['NUTRIENT', 'Resource', 'active', '#b4ce71', 'static', 255, 2, false, 'Finite inventory for growth and repair.'],
  ['ROOT', 'Resource collector', 'active', '#cf9576', 'static', 255, 4, true, 'Acquires local resources for connected tissue.'],
  ['TISSUE', 'Living channel', 'active', '#6abf86', 'static', 255, 4, true, 'Carries resources and directed signals.'],
  ['TIP', 'Growth tip', 'active', '#afe9a2', 'static', 255, 4, true, 'Spends resources to extend and differentiate.'],
  ['SEED', 'Developmental seed', 'active', '#e1db9b', 'static', 255, 4, true, 'Local initial state for development.'],
  ['SHELL', 'Membrane', 'active', '#8cba9e', 'static', 255, 2, false, 'Differentiated protective structure.'],
  ['REPAIR', 'Repair tissue', 'active', '#b4ead2', 'static', 255, 4, true, 'Resource-paid reconstruction of bounded tissue gaps.'],
  ['INHIBITOR', 'Inhibitory material', 'active', '#9895b4', 'static', 255, 2, false, 'Physical local growth boundary.'],
  ['BRITTLE', 'Brittle structure', 'passive', '#bcaa92', 'static', 255, 2, false, 'Vulnerable structure for damage experiments.'],
  ['CONVEYOR', 'Transport surface', 'machine', '#acaa7c', 'static', 255, 4, true, 'Directed local material transport.'],
  ['COOLER', 'Cooler', 'thermal', '#7fb7d6', 'static', 255, 12, true, 'Explicit external heat sink.'],
  ['THRESHOLD', 'Comparator', 'computation', '#b9a1df', 'static', 255, 4, false, 'Thresholds an incoming signal.'],
  ['SPLITTER', 'Signal junction', 'computation', '#70c9b4', 'static', 255, 4, false, 'One directed input and three output ports.'],
];

const defaults = {
  STEAM: { temperature: 110 }, ICE: { temperature: -10 }, SOURCE: { state: 1 },
  CLOCK: { state: 8 }, HEATER: { state: 16 }, COOLER: { state: 8 },
  NUTRIENT: { resource: 64 }, ROOT: { resource: 0 }, TIP: { resource: 48 },
  SEED: { resource: 64 }, REPAIR: { resource: 16 },
};
export const MATERIALS = Object.freeze(rows.map((r, id) => Object.freeze({
  id, key: r[0], name: r[1], family: r[2], color: r[3], motion: r[4],
  density: r[5], conductivity: r[6], intrinsicActive: r[7], description: r[8],
  defaults: Object.freeze(defaults[r[0]] ?? {}),
})));
export const MATERIAL_BY_KEY = Object.freeze(Object.fromEntries(MATERIALS.map(m => [m.key, m])));
export const DIRECTIONS = Object.freeze(['North', 'East', 'South', 'West']);
export const DX = Object.freeze([0, 1, 0, -1]);
export const DY = Object.freeze([-1, 0, 1, 0]);
export const isMaterial = id => Number.isInteger(id) && id >= 0 && id < MATERIALS.length;
