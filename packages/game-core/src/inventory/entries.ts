/* Internal operations on lists of items, shared by inventories and storage. */
import { isRecord } from '../board/board.js';
import {
  assertModifiers,
  getItemDefinition,
  MATERIAL_CATEGORIES,
  type ItemCatalog,
} from './items.js';
import type {
  InventoryFailure,
  InventorySlots,
  ItemEntry,
  ItemHolder,
  ItemInstance,
  ItemProperties,
  ItemSelection,
  ItemStack,
} from './types.js';
import { assertInteger, assertText } from './validation.js';

/** Equal for stacks whose units are interchangeable, whatever the order of their properties. */
export function stackKey({ itemId, properties }: ItemStack): string {
  return JSON.stringify([itemId, sortedProperties(properties)]);
}

/** Items that can be taken from a holder: equipped items must be unequipped first. */
export function heldItems(holder: ItemHolder): InventorySlots {
  return 'slots' in holder ? holder.slots : holder.items;
}

export function countItem(holder: ItemHolder, itemId: string): number {
  let total = 0;
  for (const entry of heldItems(holder)) {
    if (entry?.itemId === itemId) total += entry.kind === 'stack' ? entry.quantity : 1;
  }
  return total;
}

/**
 * Takes what exists of each selection. Takes from the last stacks first, so earlier ones stay full.
 * Selections are served in order, so repeated ones add up.
 */
export function takeItems(
  slots: InventorySlots,
  selections: readonly ItemSelection[],
): {
  readonly slots: InventorySlots;
  readonly taken: readonly ItemEntry[];
  readonly missing: readonly ItemSelection[];
} {
  const left = [...slots];
  const taken: ItemEntry[] = [];
  const missing: ItemSelection[] = [];

  for (const selection of selections) {
    if (selection.kind === 'instance') {
      const { instanceId } = selection;
      const index = left.findIndex(
        (entry) => entry?.kind === 'instance' && entry.instanceId === instanceId,
      );
      const found = left[index];
      if (found) {
        taken.push(found);
        left[index] = null;
      } else {
        missing.push({ kind: 'instance', instanceId });
      }
      continue;
    }

    const requested = assertInteger(selection.quantity, 'quantity', 1);
    const key = stackKey(selection);
    let needed = requested;
    for (let index = left.length - 1; index >= 0 && needed > 0; index--) {
      const entry = left[index];
      if (entry?.kind !== 'stack' || stackKey(entry) !== key) continue;
      const quantity = Math.min(needed, entry.quantity);
      needed -= quantity;
      left[index] =
        quantity === entry.quantity ? null : { ...entry, quantity: entry.quantity - quantity };
    }
    // Not a spread: a selection may come from a client and carry other fields.
    const { itemId, properties } = selection;
    const units = { kind: 'stack', itemId, ...(properties && { properties }) } as const;
    if (needed < requested) taken.push({ ...units, quantity: requested - needed });
    if (needed > 0) missing.push({ ...units, quantity: needed });
  }
  return { slots: left, taken, missing };
}

export function missingFailures(missing: readonly ItemSelection[]): InventoryFailure[] {
  return missing.map((selection) =>
    selection.kind === 'stack'
      ? {
          reason: 'insufficient-items',
          itemId: selection.itemId,
          quantity: selection.quantity,
        }
      : { reason: 'insufficient-items', instanceId: selection.instanceId, quantity: 1 },
  );
}

/**
 * What a holder lacks to satisfy a list of requirements; empty when it has everything. Repeated
 * requirements add up.
 */
export function missingItems(
  holder: ItemHolder,
  requirements: readonly ItemSelection[],
): readonly ItemSelection[] {
  return takeItems(heldItems(holder), requirements).missing;
}

/** Returns a checked copy. The input may come from JSON, so its type is not trusted. */
export function validEntry(entry: unknown, catalog: ItemCatalog): ItemEntry {
  if (!isRecord(entry)) throw new RangeError('Invalid item: expected an object');
  const itemId = assertText(entry.itemId, 'item id');
  const definition = getItemDefinition(catalog, itemId);
  const properties = validProperties(entry.properties);
  const own = properties && { properties };

  if (entry.kind === 'stack') {
    if (definition.stackLimit === null) throw new RangeError(`"${itemId}" is not stackable`);
    if (properties && MATERIAL_CATEGORIES.includes(definition.category)) {
      throw new RangeError(`The material "${itemId}" cannot have properties`);
    }
    const quantity = assertInteger(entry.quantity, `quantity of "${itemId}"`, 1);
    return { kind: 'stack', itemId, quantity, ...own };
  }
  if (entry.kind === 'instance') {
    if (definition.stackLimit !== null) throw new RangeError(`"${itemId}" has no instances`);
    return {
      kind: 'instance',
      itemId,
      instanceId: assertText(entry.instanceId, 'instance id'),
      ...own,
      ...(entry.modifiers !== undefined && { modifiers: assertModifiers(entry.modifiers) }),
    };
  }
  throw new RangeError(`Unknown kind of item ${JSON.stringify(entry.kind)}`);
}

/** Every individual item of a holder, equipped ones included. */
export function instancesOf(holder: ItemHolder): ItemInstance[] {
  const equipped = 'equipment' in holder ? Object.values(holder.equipment) : [];
  return [...heldItems(holder), ...equipped].filter((entry) => entry?.kind === 'instance');
}

/**
 * Checks that every individual item exists once across all the given inventories and storage.
 *
 * @throws RangeError when two share an instance identifier.
 */
export function assertUniqueOwnership(holders: Iterable<ItemHolder>): void {
  const seen = new Set<string>();
  for (const holder of holders) {
    for (const { instanceId } of instancesOf(holder)) {
      if (seen.has(instanceId)) throw new RangeError(`Item "${instanceId}" exists twice`);
      seen.add(instanceId);
    }
  }
}

function validProperties(properties: unknown): ItemProperties | undefined {
  if (properties === undefined) return undefined;
  if (!isRecord(properties)) throw new RangeError('Invalid item properties: expected an object');
  for (const [name, value] of Object.entries(properties)) {
    const valid = typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);
    if (!valid) throw new RangeError(`Invalid item property "${name}"`);
  }
  const sorted = sortedProperties(properties as ItemProperties);
  return sorted.length === 0 ? undefined : Object.fromEntries(sorted);
}

function sortedProperties(properties: ItemProperties = {}): [string, string | number | boolean][] {
  return Object.entries(properties).sort(([a], [b]) => (a < b ? -1 : 1));
}
