import { World } from './core/world.js';
import { installComputation, validatePrograms, DEFAULT_PROGRAMS } from './materials/computation.js';
import { installActiveMatter } from './materials/active.js';
import { installEnergy } from './materials/energy.js';

/** All executable paths assemble the same deterministic phase order here. */
export function createWorld(options = {}) {
  const world = new World(options);
  world.programs = validatePrograms(options.programs ?? DEFAULT_PROGRAMS);
  installEnergy(world);
  installComputation(world, { mode: options.computationMode ?? 'adaptive' });
  installActiveMatter(world);
  return world;
}

export { World };
export { MAT, MATERIALS, MATERIAL_BY_KEY, DIRECTIONS } from './core/materials.js';
export { ENGINE_VERSION, SEMANTICS_VERSION, FORMAT_VERSION } from './version.js';
