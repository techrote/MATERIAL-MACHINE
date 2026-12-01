/** Stateless integer randomness: no hidden mutable RNG stream or platform floats. */
export function mix32(value) {
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

export function cellRandom(seed, tick, index, salt = 0) {
  return mix32(
    (seed >>> 0) ^ Math.imul((tick + 1) >>> 0, 0x9e3779b1) ^
    Math.imul((index + 1) >>> 0, 0x85ebca77) ^ Math.imul(salt >>> 0, 0xc2b2ae3d),
  );
}

/** FNV-1a 64-bit, using two exact 32-bit limbs rather than slow per-byte BigInts. */
export class StateHasher {
  constructor() {
    this.hi = 0xcbf29ce4;
    this.lo = 0x84222325;
  }

  byte(value) {
    const low = (this.lo ^ (value & 255)) >>> 0;
    const product = low * 0x1b3;
    this.hi = (Math.imul(this.hi, 0x1b3) + Math.imul(low, 0x100) +
      Math.floor(product / 0x100000000)) >>> 0;
    this.lo = product >>> 0;
    return this;
  }

  u32(value) {
    value >>>= 0;
    this.byte(value).byte(value >>> 8).byte(value >>> 16).byte(value >>> 24);
    return this;
  }

  string(value) {
    const bytes = new TextEncoder().encode(value);
    this.u32(bytes.length);
    for (let i = 0; i < bytes.length; i++) this.byte(bytes[i]);
    return this;
  }

  digest() {
    return this.hi.toString(16).padStart(8, '0') + this.lo.toString(16).padStart(8, '0');
  }
}

/** Object-key order cannot accidentally become part of programme identity. */
export function canonicalJSON(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJSON).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) =>
    `${JSON.stringify(key)}:${canonicalJSON(value[key])}`).join(',')}}`;
}
