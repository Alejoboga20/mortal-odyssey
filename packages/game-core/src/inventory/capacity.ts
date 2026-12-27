import { countItem } from './entries.js';
import {
  BASIC_RESOURCE_IDS,
  getItemDefinition,
  isEquipment,
  type ItemCatalog,
  type ItemDefinition,
} from './items.js';
import type { CharacterInventory, InventoryFailure } from './types.js';
import { assertInteger, assertText } from './validation.js';

/** How much a character can carry. Immutable, JSON-compatible data. */
export interface InventoryCapacity {
  readonly maximumSlots: number;
  /**
   * The most units of an item that a character can carry across all stacks, by item identifier. It
   * must include every basic resource and every special material in use. Others are not limited.
   */
  readonly resourceLimits: Readonly<Record<string, number>>;
}

export type CapacityChange =
  | { readonly kind: 'slots'; readonly amount: number }
  | { readonly kind: 'resource'; readonly itemId: string; readonly amount: number };

export type CapacityModifier = CapacityChange & {
  /** What causes the change, such as an effect. A source can change each limit only once. */
  readonly sourceId: string;
};

/** What the operations on an inventory need besides its state. */
export interface CarryingRules {
  readonly catalog: ItemCatalog;
  /**
   * The capacity of the character WITHOUT its equipment, whose changes every operation adds itself.
   * Including them here would apply them twice.
   */
  readonly capacity: InventoryCapacity;
}

export interface CarriedResource {
  readonly itemId: string;
  readonly quantity: number;
  readonly limit: number;
  /** Units that still fit under the limit. A free slot or stack is also needed. */
  readonly free: number;
  /** Units above the limit, after a reduction of the capacity. */
  readonly excess: number;
}

export interface InventoryUsage {
  /** Including the changes from equipment. */
  readonly capacity: InventoryCapacity;
  readonly usedSlots: number;
  readonly freeSlots: number;
  /** Occupied slots above the maximum, after a reduction of the capacity. */
  readonly excessSlots: number;
  /** Every item with a carrying limit, carried or not. */
  readonly resources: readonly CarriedResource[];
}

/** @throws RangeError when a value is invalid or a basic resource has no limit. */
export function createInventoryCapacity(capacity: InventoryCapacity): InventoryCapacity {
  for (const id of BASIC_RESOURCE_IDS) {
    if (!Object.hasOwn(capacity.resourceLimits, id)) {
      throw new RangeError(`Missing carrying limit of "${id}"`);
    }
  }
  return {
    maximumSlots: assertInteger(capacity.maximumSlots, 'maximum slots', 0),
    resourceLimits: Object.fromEntries(
      Object.entries(capacity.resourceLimits).map(([id, limit]) => [
        id,
        assertInteger(limit, `carrying limit of "${id}"`, 0),
      ]),
    ),
  };
}

/**
 * Applies modifiers to a capacity. PROVISIONAL policy: amounts add up, in any order, and a limit
 * never goes below 0.
 *
 * @throws RangeError when a source changes the same limit twice, or an item has no limit to change.
 */
export function modifyCapacity(
  capacity: InventoryCapacity,
  modifiers: Iterable<CapacityModifier>,
): InventoryCapacity {
  const base = createInventoryCapacity(capacity);
  let slots = base.maximumSlots;
  const limits = new Map(Object.entries(base.resourceLimits));
  const applied = new Set<string>();

  for (const modifier of modifiers) {
    const { sourceId, kind } = modifier;
    const amount = assertInteger(modifier.amount, 'capacity change', Number.MIN_SAFE_INTEGER);
    const key = JSON.stringify([
      assertText(sourceId, 'modifier source'),
      kind === 'slots' ? null : modifier.itemId,
    ]);
    if (applied.has(key)) throw new RangeError(`"${sourceId}" changes the same limit twice`);
    applied.add(key);

    if (kind === 'slots') {
      slots += amount;
    } else {
      const limit = limits.get(modifier.itemId);
      if (limit === undefined) throw new RangeError(`"${modifier.itemId}" has no carrying limit`);
      limits.set(modifier.itemId, limit + amount);
    }
  }
  return {
    maximumSlots: Math.max(0, slots),
    resourceLimits: Object.fromEntries(
      Array.from(limits, ([id, limit]) => [id, Math.max(0, limit)]),
    ),
  };
}

/** The capacity of a character including its equipment. For display: operations compute it. */
export function carryingCapacity(
  inventory: CharacterInventory,
  { catalog, capacity }: CarryingRules,
): InventoryCapacity {
  const modifiers: CapacityModifier[] = [];
  for (const { itemId, instanceId } of Object.values(inventory.equipment)) {
    const definition = getItemDefinition(catalog, itemId);
    if (!isEquipment(definition)) continue;
    for (const change of definition.capacityChanges ?? []) {
      modifiers.push({ ...change, sourceId: `equipment:${instanceId}` });
    }
  }
  return modifyCapacity(capacity, modifiers);
}

/** How full an inventory is, and by how much it exceeds a capacity that was reduced. */
export function inspectInventory(
  inventory: CharacterInventory,
  rules: CarryingRules,
): InventoryUsage {
  const capacity = carryingCapacity(inventory, rules);
  const usedSlots = inventory.slots.filter((entry) => entry !== null).length;
  return {
    capacity,
    usedSlots,
    freeSlots: Math.max(0, capacity.maximumSlots - usedSlots),
    excessSlots: Math.max(0, usedSlots - capacity.maximumSlots),
    resources: Object.entries(capacity.resourceLimits).map(([itemId, limit]) => {
      const quantity = countItem(inventory, itemId);
      return {
        itemId,
        quantity,
        limit,
        free: Math.max(0, limit - quantity),
        excess: Math.max(0, quantity - limit),
      };
    }),
  };
}

/** Internal. The carrying limit of an item, or Infinity for items that need none. */
export function carryLimitOf(definition: ItemDefinition, capacity: InventoryCapacity): number {
  const { id, category } = definition;
  const limit = Object.hasOwn(capacity.resourceLimits, id)
    ? capacity.resourceLimits[id]
    : undefined;
  if (limit === undefined && category === 'special-material') {
    throw new RangeError(`Missing carrying limit of "${id}"`);
  }
  return limit ?? Infinity;
}

/**
 * Internal. Why a change must be refused: it takes the inventory over its capacity, or further over
 * it. An excess that already existed does not block changes that leave it as it is.
 */
export function newExcess(
  before: CharacterInventory,
  after: CharacterInventory,
  rules: CarryingRules,
): InventoryFailure[] {
  const old = inspectInventory(before, rules);
  const current = inspectInventory(after, rules);
  const failures: InventoryFailure[] = [];
  if (current.excessSlots > old.excessSlots) {
    failures.push({ reason: 'slots-full', quantity: current.excessSlots - old.excessSlots });
  }
  for (const [index, { itemId, excess }] of current.resources.entries()) {
    const added = excess - (old.resources[index]?.excess ?? 0);
    if (added > 0) failures.push({ reason: 'carry-limit', itemId, quantity: added });
  }
  return failures;
}
