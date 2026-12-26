import type { RandomSource } from './types.js';

/**
 * True with the given probability. 0 is never true and 1 always is. Always draws one float, so the
 * probability does not affect later results.
 *
 * @throws RangeError unless the probability is in [0, 1].
 */
export function checkProbability(random: RandomSource, probability: number): boolean {
  // Negated, so that NaN is rejected too.
  if (!(probability >= 0 && probability <= 1)) {
    throw new RangeError(`A probability must be between 0 and 1, got ${String(probability)}`);
  }
  return random.nextFloat() < probability;
}

/**
 * One element, all equally likely. Draws one integer.
 *
 * @throws RangeError when there are no elements.
 */
export function pickRandom<T>(random: RandomSource, items: readonly T[]): T {
  if (items.length === 0) throw new RangeError('Cannot pick from an empty collection');
  return items[random.nextInt(0, items.length - 1)] as T;
}

/** A shuffled copy, all orders equally likely up to the limits of the generator's state. */
export function shuffle<T>(random: RandomSource, items: readonly T[]): T[] {
  return sampleWithoutReplacement(random, items, items.length);
}

/**
 * `count` elements from different positions, in random order. Draws one integer per element.
 *
 * @throws RangeError unless count is an integer between 0 and the number of elements.
 */
export function sampleWithoutReplacement<T>(
  random: RandomSource,
  items: readonly T[],
  count: number,
): T[] {
  if (!Number.isInteger(count) || count < 0 || count > items.length) {
    throw new RangeError(`Cannot take ${String(count)} of ${items.length} elements`);
  }
  // Fisher-Yates from the front, stopping once `count` positions are decided.
  const result = [...items];
  for (let index = 0; index < count; index++) {
    const chosen = random.nextInt(index, result.length - 1);
    const value = result[chosen] as T;
    result[chosen] = result[index] as T;
    result[index] = value;
  }
  result.length = count;
  return result;
}
