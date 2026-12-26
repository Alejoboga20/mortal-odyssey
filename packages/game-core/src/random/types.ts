/**
 * A deterministic source of randomness. Every function that needs randomness receives one;
 * nothing reads a shared generator. Every call advances the source.
 */
export interface RandomSource {
  /** A uniform integer in [0, 2^32 - 1]. */
  nextUint32(): number;

  /** A uniform multiple of 2^-53 in [0, 1). */
  nextFloat(): number;

  /**
   * A uniform integer in [min, max], both inclusive.
   *
   * @throws RangeError unless both bounds are safe integers, min <= max, and the range holds at
   * most 2^32 values.
   */
  nextInt(min: number, max: number): number;
}

/** A random source whose position in its sequence can be saved and copied. */
export interface RandomGenerator extends RandomSource {
  /** A snapshot of the current state, as plain JSON-compatible data. Does not advance. */
  serialize(): SerializedRandomState;

  /** An independent generator that continues from the current state. Does not advance. */
  clone(): RandomGenerator;
}

/** The complete state of a generator. It reveals every future result: treat it as private. */
export interface SerializedRandomState {
  readonly algorithm: string;
  readonly version: number;
  /** Four unsigned 32-bit integers, not all zero. */
  readonly state: readonly number[];
}

/** The four unsigned 32-bit words of a generator's state. */
export type StateWords = readonly [number, number, number, number];
