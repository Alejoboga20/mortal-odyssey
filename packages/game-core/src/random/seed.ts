import { murmurHash3 } from './murmur-hash.js';
import { Xoshiro128 } from './rng.js';
import type { RandomGenerator, StateWords } from './types.js';

/** Identifies how seeds and stream paths become states. Increase it when that changes. */
export const SEED_VERSION = 1;

/**
 * Creates a generator from a seed. The same seed always gives the same sequence.
 *
 * Seeds are compared exactly: case, spaces and Unicode composition matter.
 *
 * @throws RangeError when the seed is empty or has unpaired surrogates, TypeError when it is not a
 * string.
 */
export function createRandom(seed: string): RandomGenerator {
  return new Xoshiro128(deriveState([seed]));
}

/**
 * Creates the generator of a named stream, such as `['campaign', 'weather']`, from a root seed.
 *
 * A pure function of its arguments: streams can be created in any order, and creating one affects
 * no other generator. Creating the same stream again starts it from the beginning, so create it
 * once and then keep its state.
 *
 * @throws RangeError when the path is empty, or when the seed or a name is not a valid seed.
 */
export function createRandomStream(seed: string, path: readonly string[]): RandomGenerator {
  if (path.length === 0) throw new RangeError('A random stream needs at least one name');
  return new Xoshiro128(deriveState([seed, ...path]));
}

function deriveState(parts: readonly string[]): StateWords {
  return replaceZeroState(murmurHash3(encode(parts), SEED_VERSION));
}

/** Internal. An all-zero state would only ever produce zeros, so it becomes a fixed valid one. */
export function replaceZeroState(state: StateWords): StateWords {
  return state.every((word) => word === 0) ? [1, 2, 3, 4] : state;
}

/**
 * Each part as its length followed by its UTF-16 code units, all little-endian. The lengths keep
 * `['ab', 'c']` and `['a', 'bc']` apart, whatever characters the names contain.
 */
function encode(parts: readonly string[]): Uint8Array {
  for (const part of parts) assertSeed(part);
  const size = parts.reduce((total, part) => total + 4 + part.length * 2, 0);
  const view = new DataView(new ArrayBuffer(size));
  let offset = 0;
  for (const part of parts) {
    view.setUint32(offset, part.length, true);
    offset += 4;
    for (let index = 0; index < part.length; index++) {
      view.setUint16(offset, part.charCodeAt(index), true);
      offset += 2;
    }
  }
  return new Uint8Array(view.buffer);
}

function assertSeed(value: unknown): void {
  if (typeof value !== 'string') throw new TypeError('Seeds and stream names must be strings');
  if (value === '') throw new RangeError('Seeds and stream names must not be empty');
  // With the `u` flag this only matches surrogates without a pair. UTF-8 cannot represent them, so
  // storing or sending such a seed would silently change it.
  if (/[\uD800-\uDFFF]/u.test(value)) {
    throw new RangeError('Seeds and stream names must not contain unpaired surrogates');
  }
}
