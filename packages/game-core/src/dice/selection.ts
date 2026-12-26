// Arithmetic on results that were already rolled. Nothing here draws random numbers or decides
// what a result means.

/** @throws RangeError when there are no values or one is not finite. */
export function highestOf(values: readonly number[]): number {
  assertNotEmpty(values);
  assertFinite(values);
  return values.reduce((highest, value) => (value > highest ? value : highest));
}

/** @throws RangeError when there are no values or one is not finite. */
export function lowestOf(values: readonly number[]): number {
  assertNotEmpty(values);
  assertFinite(values);
  return values.reduce((lowest, value) => (value < lowest ? value : lowest));
}

/** The sum of the values; 0 when there are none. @throws RangeError when one is not finite. */
export function sumOf(values: readonly number[]): number {
  assertFinite(values);
  return values.reduce((total, value) => total + value, 0);
}

/**
 * The `count` highest values, in their original order.
 *
 * @throws RangeError unless count is an integer between 0 and the number of values, all finite.
 */
export function keepHighest(values: readonly number[], count: number): number[] {
  return keepFirst(values, count, (a, b) => b - a);
}

/**
 * The `count` lowest values, in their original order.
 *
 * @throws RangeError unless count is an integer between 0 and the number of values, all finite.
 */
export function keepLowest(values: readonly number[], count: number): number[] {
  return keepFirst(values, count, (a, b) => a - b);
}

function keepFirst(
  values: readonly number[],
  count: number,
  compare: (a: number, b: number) => number,
): number[] {
  assertFinite(values);
  if (!Number.isInteger(count) || count < 0 || count > values.length) {
    throw new RangeError(`Cannot keep ${String(count)} of ${values.length} values`);
  }
  return values
    .map((value, index) => ({ value, index }))
    .sort((a, b) => compare(a.value, b.value))
    .slice(0, count)
    .sort((a, b) => a.index - b.index)
    .map(({ value }) => value);
}

function assertNotEmpty(values: readonly number[]): void {
  if (values.length === 0) throw new RangeError('At least one value is needed');
}

function assertFinite(values: readonly number[]): void {
  for (const value of values) {
    if (!Number.isFinite(value)) {
      throw new RangeError(`Values must be finite numbers, got ${String(value)}`);
    }
  }
}
