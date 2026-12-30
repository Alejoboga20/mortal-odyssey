/** Internal. For content and for parsed JSON, which are not trusted. All throw RangeError. */
import { isRecord } from '../board/board.js';

/** The form that the contracts between systems demand. */
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;

/** Divine definitions are part of longer identifiers, such as those of modifiers. */
const MAX_DEFINITION_ID = 48;

/** The largest number that a request between systems may contain. */
export const MAX_DIVINE_NUMBER = 1_000_000;

export function readRecord(value: unknown, what: string): Record<string, unknown> {
  return isRecord(value) ? value : invalid(what, 'expected an object');
}

export function readList(value: unknown, what: string): unknown[] {
  return Array.isArray(value) ? Array.from<unknown>(value) : invalid(what, 'expected a list');
}

export function readId(value: unknown, what: string): string {
  return typeof value === 'string' && IDENTIFIER.test(value)
    ? value
    : invalid(what, 'expected 1 to 100 letters, digits or ._:-');
}

export function readDefinitionId(value: unknown, what: string): string {
  const id = readId(value, what);
  return id.length <= MAX_DEFINITION_ID
    ? id
    : invalid(what, `expected at most ${MAX_DEFINITION_ID} characters`);
}

export function readText(value: unknown, what: string): string {
  return typeof value === 'string' && value.trim() !== '' ? value : invalid(what, 'expected text');
}

export function readInteger(
  value: unknown,
  what: string,
  minimum = -MAX_DIVINE_NUMBER,
  maximum = MAX_DIVINE_NUMBER,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > maximum) {
    return invalid(what, `expected an integer from ${minimum} to ${maximum}`);
  }
  // Turns -0, which JSON does not keep, into 0.
  return value + 0;
}

export function readOneOf<T extends string>(
  value: unknown,
  what: string,
  options: readonly T[],
): T {
  return (
    options.find((option) => option === value) ??
    invalid(what, `expected one of ${options.join(', ')}`)
  );
}

export function assertDistinct(values: readonly string[], what: string): void {
  if (new Set(values).size !== values.length) invalid(what, 'one is repeated');
}

export function invalid(what: string, why: string): never {
  throw new RangeError(`Invalid ${what}: ${why}`);
}
