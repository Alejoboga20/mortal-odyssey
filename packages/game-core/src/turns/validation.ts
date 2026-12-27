import type { TurnParticipantId } from './types.js';

/**
 * Highest value of any points, modifier or number of rounds given by a caller. A technical limit that
 * keeps every sum exact, not a game rule.
 */
export const MAX_TURN_POINTS = 1_000_000;

/** @throws RangeError unless the value is an integer from `min` to `max`. */
export function checkedInteger(
  name: string,
  value: unknown,
  min: number,
  max = MAX_TURN_POINTS,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(
      `Invalid ${name} ${String(value)}: expected an integer from ${min} to ${max}`,
    );
  }
  // Turns -0, which JSON does not keep, into 0.
  return value + 0;
}

/** @throws RangeError unless the value is a string that is not empty. */
export function checkedText(name: string, value: unknown): string {
  if (typeof value !== 'string' || value === '') {
    throw new RangeError(`Invalid ${name}: expected a string that is not empty`);
  }
  return value;
}

/** @throws RangeError when an identifier is empty or repeated. */
export function assertParticipantIds(ids: readonly TurnParticipantId[]): void {
  const seen = new Set<TurnParticipantId>();
  for (const id of ids) {
    checkedText('participant identifier', id);
    if (seen.has(id)) throw new RangeError(`Duplicate participant ${JSON.stringify(id)}`);
    seen.add(id);
  }
}
