import { CharacterError, type CharacterErrorCode } from './errors.js';

const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;

/** For JSON, which is not trusted. Lists are not records. */
export function isPlainRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function checkedRecord(value: unknown, what: string): Readonly<Record<string, unknown>> {
  if (!isPlainRecord(value)) {
    throw new CharacterError('invalid-data', `Invalid ${what}: expected an object`);
  }
  return value;
}

export function checkedList(value: unknown, what: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new CharacterError('invalid-data', `Invalid ${what}: expected a list`);
  }
  return value;
}

/** The pattern also keeps names like `__proto__` from becoming keys of a record. */
export function checkedIdentifier(value: unknown, what: string): string {
  if (typeof value !== 'string' || !IDENTIFIER.test(value)) {
    throw new CharacterError(
      'invalid-identifier',
      `Invalid ${what} identifier ${describe(value)}: expected 1 to 100 letters, digits or ._:-`,
    );
  }
  return value;
}

export function checkedText(
  value: unknown,
  what: string,
  code: CharacterErrorCode = 'invalid-definition',
): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new CharacterError(code, `Invalid ${what}: expected text`);
  }
  return value;
}

export function checkedInteger(
  value: unknown,
  what: string,
  minimum: number = Number.MIN_SAFE_INTEGER,
): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) {
    const range = minimum === Number.MIN_SAFE_INTEGER ? 'an integer' : `an integer from ${minimum}`;
    throw new CharacterError(
      'invalid-value',
      `Invalid ${what} ${describe(value)}: expected ${range}`,
    );
  }
  // Without this, -0 would not survive JSON.
  return value + 0;
}

/** The own property, so that keys like `constructor` do not find anything inherited. */
export function ownValue<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

export function sumOfValues(record: Readonly<Record<string, number>>): number {
  return Object.values(record).reduce((sum, value) => sum + value, 0);
}

function describe(value: unknown): string {
  return typeof value === 'number' ? String(value) : (JSON.stringify(value) ?? String(value));
}
