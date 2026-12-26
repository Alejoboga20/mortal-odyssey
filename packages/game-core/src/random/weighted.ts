import type { RandomSource } from './types.js';

export interface WeightedEntry<T> {
  readonly value: T;
  /** Finite and not negative. Relative to the other weights: they need not add up to anything. */
  readonly weight: number;
}

/**
 * One value, with probability `weight / total`. Entries of weight 0 are never selected. Draws one
 * float. The order of the entries is part of the input: another order gives other results.
 *
 * @throws RangeError when there are no entries, a weight is negative or not finite, or the total is
 * zero or not finite.
 */
export function pickWeighted<T>(random: RandomSource, entries: readonly WeightedEntry<T>[]): T {
  if (entries.length === 0) throw new RangeError('Cannot pick from an empty collection');

  let total = 0;
  for (const { weight } of entries) {
    if (!Number.isFinite(weight) || weight < 0) {
      throw new RangeError(`A weight must be finite and not negative, got ${String(weight)}`);
    }
    total += weight;
  }
  if (total === 0) throw new RangeError('At least one weight must be greater than zero');
  if (total === Infinity) throw new RangeError('The total weight is too large');

  const point = random.nextFloat() * total;
  let cumulative = 0;
  let selected: WeightedEntry<T> | undefined;
  for (const entry of entries) {
    if (entry.weight === 0) continue;
    selected = entry;
    cumulative += entry.weight;
    if (point < cumulative) break;
  }
  // With extremely small weights the point can round up to the total. The last entry that can be
  // selected is then the right one. There always is one, because the total is positive.
  return (selected as WeightedEntry<T>).value;
}
