const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
const MAX_VALUE = 1_000_000;

/** The same form as the identifiers of characters and of messages between systems. */
export function checkedId(what: string, value: unknown): string {
  if (typeof value === 'string' && IDENTIFIER.test(value)) return value;
  return invalidCombat(`${what} ${JSON.stringify(value)}`);
}

export function checkedNumber(
  what: string,
  value: unknown,
  minimum = -MAX_VALUE,
  maximum = MAX_VALUE,
): number {
  const isValid = typeof value === 'number' && Number.isInteger(value);
  if (!isValid || value < minimum || value > maximum) {
    return invalidCombat(`${what} ${String(value)}, expected ${minimum} to ${maximum}`);
  }
  // Turns -0, which JSON does not keep, into 0.
  return value + 0;
}

export function checkedDistinct(what: string, values: readonly string[]): void {
  const repeated = values.find((value, index) => values.indexOf(value) !== index);
  if (repeated !== undefined) invalidCombat(`${what} ${repeated} is repeated`);
}

export function invalidCombat(what: string): never {
  throw new RangeError(`Invalid combat data: ${what}`);
}
