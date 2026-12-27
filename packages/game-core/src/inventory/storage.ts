/*
 * The container behind the settlement storage. These operations know nothing about where a character
 * is: gameplay goes through transfers.ts, which requires authorization.
 */
import { missingFailures, stackKey, takeItems, validEntry } from './entries.js';
import type { ItemCatalog } from './items.js';
import type { InventoryResult, ItemEntry, ItemSelection, SettlementStorage } from './types.js';
import { assertInteger, refuse } from './validation.js';

export function createSettlementStorage(): SettlementStorage {
  return { items: [] };
}

/**
 * Adds items without any limit: the storage has no stack, slot or carrying limits.
 *
 * @throws RangeError when an item is invalid or an instance is already stored.
 */
export function addToStorage(
  storage: SettlementStorage,
  items: readonly ItemEntry[],
  catalog: ItemCatalog,
): SettlementStorage {
  const stored = new Map(storage.items.map((entry) => [storageKey(entry), entry]));
  for (const item of items) {
    const entry = validEntry(item, catalog);
    const key = storageKey(entry);
    const existing = stored.get(key);
    if (existing?.kind === 'stack' && entry.kind === 'stack') {
      const quantity = assertInteger(existing.quantity + entry.quantity, 'stored quantity', 1);
      stored.set(key, { ...existing, quantity });
    } else if (existing) {
      throw new RangeError(`An item is already in the storage: ${key}`);
    } else {
      stored.set(key, entry);
    }
  }
  const sorted = [...stored].sort(([a], [b]) => (a < b ? -1 : 1));
  return { items: sorted.map(([, entry]) => entry) };
}

/** Removes every selected item or none. */
export function removeFromStorage(
  storage: SettlementStorage,
  items: readonly ItemSelection[],
): InventoryResult<{
  readonly storage: SettlementStorage;
  readonly removed: readonly ItemEntry[];
}> {
  const { slots, taken, missing } = takeItems(storage.items, items);
  if (missing.length > 0) return refuse(...missingFailures(missing));
  return {
    ok: true,
    storage: { items: slots.filter((entry) => entry !== null) },
    removed: taken,
  };
}

/** Instances are identified by their own identifier only, so a repeated one is always found. */
function storageKey(entry: ItemEntry): string {
  return entry.kind === 'stack'
    ? `stack ${stackKey(entry)}`
    : `instance ${JSON.stringify(entry.instanceId)}`;
}
