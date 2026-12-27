import { isRecord } from '../board/board.js';
import { assertUniqueOwnership, validEntry } from './entries.js';
import { withSlots } from './inventory.js';
import { getItemDefinition, isEquipment, type ItemCatalog } from './items.js';
import { addToStorage } from './storage.js';
import type { CharacterInventory, ItemEntry, ItemInstance, SettlementStorage } from './types.js';
import { assertInteger, assertText } from './validation.js';

export const INVENTORY_DATA_VERSION = 1;

export interface CharacterInventoryData extends CharacterInventory {
  readonly version: typeof INVENTORY_DATA_VERSION;
}

export interface SettlementStorageData extends SettlementStorage {
  readonly version: typeof INVENTORY_DATA_VERSION;
}

export function serializeCharacterInventory(inventory: CharacterInventory): CharacterInventoryData {
  return { version: INVENTORY_DATA_VERSION, ...inventory };
}

export function serializeSettlementStorage(storage: SettlementStorage): SettlementStorageData {
  return { version: INVENTORY_DATA_VERSION, ...storage };
}

/**
 * Restores an inventory from parsed JSON, which is not trusted. An inventory over its carrying
 * capacity is valid: see `inspectInventory`.
 *
 * @throws RangeError when the data is not valid, or refers to items that the catalog does not have.
 */
export function deserializeCharacterInventory(
  data: unknown,
  catalog: ItemCatalog,
): CharacterInventory {
  const { characterId, slots, equipment, drachmas } = versioned(data);
  if (!Array.isArray(slots) || !isRecord(equipment)) {
    throw new RangeError(
      'Invalid inventory data: expected a list of slots and an equipment object',
    );
  }
  const contents = slots.map((slot: unknown) => (slot === null ? null : validSlot(slot, catalog)));
  const inventory = withSlots(
    {
      characterId: assertText(characterId, 'character id'),
      slots: [],
      equipment: Object.fromEntries(
        Object.entries(equipment).map(([slot, item]) => [slot, validEquipped(slot, item, catalog)]),
      ),
      drachmas: assertInteger(drachmas, 'balance of Drachmas', 0),
    },
    contents,
  );
  assertUniqueOwnership([inventory]);
  return inventory;
}

/**
 * Restores a storage from parsed JSON, which is not trusted.
 *
 * @throws RangeError when the data is not valid, or refers to items that the catalog does not have.
 */
export function deserializeSettlementStorage(
  data: unknown,
  catalog: ItemCatalog,
): SettlementStorage {
  const { items } = versioned(data);
  if (!Array.isArray(items)) throw new RangeError('Invalid storage data: expected a list of items');
  // addToStorage checks every item.
  return addToStorage({ items: [] }, items as ItemEntry[], catalog);
}

function versioned(data: unknown): Record<string, unknown> {
  if (!isRecord(data)) throw new RangeError('Invalid inventory data: expected an object');
  if (data.version !== INVENTORY_DATA_VERSION) {
    throw new RangeError(`Unsupported inventory data version ${JSON.stringify(data.version)}`);
  }
  return data;
}

function validSlot(slot: unknown, catalog: ItemCatalog): ItemEntry {
  const entry = validEntry(slot, catalog);
  const { stackLimit } = getItemDefinition(catalog, entry.itemId);
  if (entry.kind === 'stack' && stackLimit !== null && entry.quantity > stackLimit) {
    throw new RangeError(`A stack of "${entry.itemId}" exceeds its limit`);
  }
  return entry;
}

function validEquipped(slot: string, item: unknown, catalog: ItemCatalog): ItemInstance {
  const entry = validEntry(item, catalog);
  const definition = getItemDefinition(catalog, entry.itemId);
  if (
    entry.kind !== 'instance' ||
    !isEquipment(definition) ||
    !definition.equipmentSlots.includes(slot)
  ) {
    throw new RangeError(`"${entry.itemId}" cannot be equipped in "${slot}"`);
  }
  return entry;
}
