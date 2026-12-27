import type { InventoryFailure } from './types.js';

export function assertInteger(value: unknown, name: string, minimum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(
      `Invalid ${name} ${String(value)}: expected an integer of ${String(minimum)} or more`,
    );
  }
  // Adding 0 turns -0, which JSON cannot represent, into 0.
  return value + 0;
}

export function assertText(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new RangeError(`Invalid ${name}: expected a non-empty string`);
  }
  return value;
}

export function refuse(...failures: InventoryFailure[]): {
  readonly ok: false;
  readonly failures: readonly InventoryFailure[];
} {
  return { ok: false, failures };
}
