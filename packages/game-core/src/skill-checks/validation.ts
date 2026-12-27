/**
 * The largest modifier, difficulty or shortfall. A technical limit that keeps every sum exact, not
 * a game rule.
 */
export const MAX_CHECK_VALUE = 1_000_000;

export function readObject(name: string, value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError(`${name} must be an object`);
  }
  return value as Record<string, unknown>;
}

export function readText(name: string, value: unknown): string {
  if (typeof value !== 'string' || value === '') {
    throw new TypeError(`${name} must be a string that is not empty`);
  }
  return value;
}

export function readInteger(name: string, value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(
      `${name} must be an integer from ${min} to ${max}, got ${describe(value)}`,
    );
  }
  // Turns -0, which JSON does not keep, into 0.
  return value + 0;
}

export function readOneOf<T extends string>(
  name: string,
  value: unknown,
  allowed: readonly T[],
): T {
  const found = allowed.find((candidate) => candidate === value);
  if (found === undefined) {
    throw new RangeError(`${name} must be one of ${allowed.join(', ')}, got ${describe(value)}`);
  }
  return found;
}

function describe(value: unknown): string {
  return typeof value === 'object' && value !== null ? 'an object' : String(value);
}
