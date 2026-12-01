import { MAT } from '../core/materials.js';

export function rect(world, x, y, width, height, material, props = {}) {
  for (let dy = 0; dy < height; dy++) for (let dx = 0; dx < width; dx++) world.setCell(x + dx, y + dy, material, props);
}
export function frame(world, x, y, width, height, material = MAT.WALL) {
  rect(world, x, y, width, 1, material); rect(world, x, y + height - 1, width, 1, material);
  rect(world, x, y, 1, height, material); rect(world, x + width - 1, y, 1, height, material);
}
export function count(world, material, region = { x: 0, y: 0, width: world.width, height: world.height }) {
  let total = 0;
  for (let y = region.y; y < region.y + region.height; y++) for (let x = region.x; x < region.x + region.width; x++) {
    const i = world.index(x, y); if (i >= 0 && world.material[i] === material) total++;
  }
  return total;
}
export function averageY(world, material) {
  let n = 0; let sum = 0;
  for (let i = 0; i < world.size; i++) if (world.material[i] === material) { n++; sum += Math.floor(i / world.width); }
  return n ? sum / n : null;
}
