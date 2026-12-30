/** The form of identifiers in the contracts between systems. */
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;

/** A technical limit that keeps sums exact, not a game rule. */
const MAX_NUMBER = 1_000_000;

export function checkedId(value: unknown, what: string): string {
  if (typeof value !== 'string' || !IDENTIFIER.test(value)) {
    throw new RangeError(`Invalid ${what}: expected an identifier`);
  }
  return value;
}

export function checkedInteger(
  value: unknown,
  what: string,
  minimum: number,
  maximum = MAX_NUMBER,
): number {
  const isValid =
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= minimum &&
    value <= maximum;
  if (!isValid) {
    throw new RangeError(
      `Invalid ${what} ${String(value)}: expected an integer from ${minimum} to ${maximum}`,
    );
  }
  return value + 0;
}

export function assertDistinct(values: readonly string[], what: string): void {
  if (new Set(values).size !== values.length) throw new RangeError(`Repeated ${what}`);
}
