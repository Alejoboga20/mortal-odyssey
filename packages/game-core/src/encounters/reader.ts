/* Internal. Reads data that is not trusted: content and saved states. */
import { isRecord } from '../board/board.js';
import { hexCoordinate, hexKey, type HexCoordinate } from '../board/index.js';

type Data = Record<string, unknown>;

/** A technical limit, the same as in the messages between systems. */
const MAX_NUMBER = 1_000_000;

/**
 * Short, because the identifiers of requests are made of these and may have 100 characters. Without
 * colons, because those separate the parts.
 */
const CONTENT_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_CONTENT_ID = 48;
/** What other systems and the modules use. */
const ANY_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;

export function invalid(what: string): never {
  throw new RangeError(`Invalid encounter data: ${what}`);
}

export const readRecord = (what: string, value: unknown): Data =>
  isRecord(value) ? value : invalid(`${what} must be an object`);

export function readList<T>(
  what: string,
  value: unknown,
  read: (each: unknown, what: string) => T,
  minimum = 0,
): T[] {
  if (!Array.isArray(value)) return invalid(`${what} must be a list`);
  if (value.length < minimum) return invalid(`${what} needs at least ${minimum}`);
  // Array.from also visits holes, which `map` alone would keep.
  return Array.from<unknown, T>(value, (each, index) => read(each, `${what}[${index}]`));
}

/** For fields that must be written, so that leaving one out is not mistaken for a decision. */
export const readNullable = <T>(
  what: string,
  value: unknown,
  read: (value: unknown, what: string) => T,
): T | null => (value === null ? null : read(value, what));

export const readText = (value: unknown, what: string): string =>
  typeof value === 'string' && value.trim() !== '' ? value : invalid(`${what} must be a text`);

export const readContentId = (value: unknown, what: string): string =>
  typeof value === 'string' && value.length <= MAX_CONTENT_ID && CONTENT_ID.test(value)
    ? value
    : invalid(`${what} must be lower-case words joined by hyphens, got ${JSON.stringify(value)}`);

export const readId = (value: unknown, what: string): string =>
  typeof value === 'string' && ANY_ID.test(value)
    ? value
    : invalid(`${what} is not an identifier: ${JSON.stringify(value)}`);

export function readInteger(what: string, value: unknown, minimum: number, maximum = MAX_NUMBER) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    return invalid(`${what} must be an integer`);
  }
  if (value < minimum || value > maximum) {
    return invalid(`${what} must be from ${minimum} to ${maximum}, got ${value}`);
  }
  // Adding 0 turns -0, which JSON does not keep, into 0.
  return value + 0;
}

export function readChange(what: string, value: unknown): number {
  const amount = readInteger(what, value, -MAX_NUMBER);
  return amount === 0 ? invalid(`${what} must not be 0`) : amount;
}

export const readOneOf = <T extends string>(
  what: string,
  value: unknown,
  options: readonly T[],
): T =>
  options.find((option) => option === value) ??
  invalid(`${what} must be one of ${options.join(', ')}, got ${JSON.stringify(value)}`);

export function readCoordinate(value: unknown, what: string): HexCoordinate {
  const { q, r } = readRecord(what, value);
  return hexCoordinate(q as number, r as number);
}

export function readCoordinates(value: unknown, what: string): HexCoordinate[] {
  const coordinates = readList(what, value, readCoordinate, 1);
  assertDistinct(what, coordinates.map(hexKey));
  return coordinates;
}

export function assertDistinct(what: string, values: readonly string[]): void {
  const repeated = values.find((value, index) => values.indexOf(value) !== index);
  if (repeated !== undefined) invalid(`${what}: "${repeated}" is repeated`);
}
