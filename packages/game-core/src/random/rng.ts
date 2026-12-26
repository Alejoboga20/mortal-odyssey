import type { RandomGenerator, SerializedRandomState, StateWords } from './types.js';

/** xoshiro128** 1.1 by Blackman and Vigna: https://prng.di.unimi.it/xoshiro128starstar.c */
export const RANDOM_ALGORITHM = 'xoshiro128**';

/**
 * Identifies how results are produced from a state. Increase it when any change makes an existing
 * state give different results: in the generator, or in how many numbers a function of this package
 * draws and in which order (sampling, weighted selection and dice included).
 */
export const RANDOM_VERSION = 1;

const UINT32_VALUES = 2 ** 32;

/** Internal. Use `createRandom`, `createRandomStream` or `restoreRandom`. */
export class Xoshiro128 implements RandomGenerator {
  #s0: number;
  #s1: number;
  #s2: number;
  #s3: number;

  /** The words must be unsigned 32-bit integers, not all zero. */
  constructor(state: StateWords) {
    [this.#s0, this.#s1, this.#s2, this.#s3] = state;
  }

  nextUint32(): number {
    const s1 = this.#s1;
    const result = Math.imul(rotateLeft(Math.imul(s1, 5), 7), 9) >>> 0;

    this.#s2 ^= this.#s0;
    this.#s3 ^= s1;
    this.#s1 ^= this.#s2;
    this.#s0 ^= this.#s3;
    this.#s2 ^= s1 << 9;
    this.#s3 = rotateLeft(this.#s3, 11);

    return result;
  }

  nextFloat(): number {
    // 53 random bits, the precision of a double, from the upper bits of two outputs.
    const high = this.nextUint32() >>> 5;
    const low = this.nextUint32() >>> 6;
    return (high * 2 ** 26 + low) / 2 ** 53;
  }

  nextInt(min: number, max: number): number {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max)) {
      throw new RangeError(`Bounds must be safe integers, got ${String(min)} and ${String(max)}`);
    }
    if (min > max) throw new RangeError(`min (${min}) must not exceed max (${max})`);
    const size = max - min + 1;
    if (size > UINT32_VALUES) {
      throw new RangeError(`The range ${min} to ${max} holds more than 2^32 values`);
    }

    // A plain modulo favours low values when the size does not divide 2^32, so the incomplete last
    // group is rejected. Less than half of all values are, and every value occurs in the
    // generator's sequence, so this ends.
    const limit = UINT32_VALUES - (UINT32_VALUES % size);
    let value = this.nextUint32();
    while (value >= limit) value = this.nextUint32();
    return min + (value % size);
  }

  serialize(): SerializedRandomState {
    return {
      algorithm: RANDOM_ALGORITHM,
      version: RANDOM_VERSION,
      state: this.#words(),
    };
  }

  clone(): RandomGenerator {
    return new Xoshiro128(this.#words());
  }

  #words(): StateWords {
    // Bitwise operations leave signed integers.
    return [this.#s0 >>> 0, this.#s1 >>> 0, this.#s2 >>> 0, this.#s3 >>> 0];
  }
}

function rotateLeft(value: number, bits: number): number {
  return (value << bits) | (value >>> (32 - bits));
}

/**
 * Continues exactly where `serialize()` was called. Accepts unknown data, such as parsed JSON.
 *
 * @throws TypeError when the data is malformed, RangeError when the algorithm or version is not
 * supported.
 */
export function restoreRandom(serialized: unknown): RandomGenerator {
  if (typeof serialized !== 'object' || serialized === null) {
    throw new TypeError('A serialized random state must be an object');
  }
  const { algorithm, version, state } = serialized as Record<string, unknown>;
  if (typeof algorithm !== 'string' || typeof version !== 'number') {
    throw new TypeError('A serialized random state needs an algorithm and a version');
  }
  if (algorithm !== RANDOM_ALGORITHM || version !== RANDOM_VERSION) {
    throw new RangeError(
      `Unsupported random state: ${algorithm} version ${version}. ` +
        `Expected ${RANDOM_ALGORITHM} version ${RANDOM_VERSION}`,
    );
  }
  if (!isStateWords(state)) {
    throw new TypeError(
      'The state must be four integers between 0 and 4294967295, with at least one not zero',
    );
  }
  return new Xoshiro128(state);
}

function isStateWords(state: unknown): state is StateWords {
  if (!Array.isArray(state) || state.length !== 4) return false;
  // Array.from also visits holes, which `every` alone would skip.
  const words = Array.from<unknown>(state);
  const valid = words.every(
    (word) => typeof word === 'number' && Number.isInteger(word) && word >= 0 && word < 2 ** 32,
  );
  return valid && words.some((word) => word !== 0);
}
