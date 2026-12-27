import { carryLimitOf, inspectInventory, type CarryingRules } from './capacity.js';
import {
  countItem,
  instancesOf,
  missingFailures,
  stackKey,
  takeItems,
  validEntry,
} from './entries.js';
import { getItemDefinition } from './items.js';
import type {
  CharacterInventory,
  InventoryFailure,
  InventoryResult,
  InventorySlots,
  ItemEntry,
  ItemSelection,
  QuantityPolicy,
} from './types.js';
import { assertInteger, assertText, refuse } from './validation.js';

type SlotChange = InventoryResult<{ readonly inventory: CharacterInventory }>;

/** The result of offering items to a character. `accepted` and `remaining` add up to the offer. */
export interface ItemAcquisition {
  readonly inventory: CharacterInventory;
  readonly accepted: readonly ItemEntry[];
  /** Not in the inventory. The caller must keep them somewhere: nothing here does. */
  readonly remaining: readonly ItemEntry[];
  /** What did not fit, and why. Empty exactly when nothing remains. */
  readonly reasons: readonly InventoryFailure[];
}

export function createCharacterInventory(characterId: string): CharacterInventory {
  return {
    characterId: assertText(characterId, 'character id'),
    slots: [],
    equipment: {},
    drachmas: 0,
  };
}

/**
 * Offers items to a character: loot, rewards, purchases or crafted items. Every way of increasing
 * what a character carries goes through here.
 *
 * Items are handled in the given order. A stack first fills compatible stacks in slot order and then
 * uses the first empty slots. With `all-or-nothing`, everything remains unless everything fits.
 *
 * @throws RangeError when an item is invalid or an instance is already in this inventory.
 */
export function acquireItems(
  inventory: CharacterInventory,
  items: readonly ItemEntry[],
  rules: CarryingRules,
  policy: QuantityPolicy,
): ItemAcquisition {
  const { catalog } = rules;
  const offered = items.map((item) => validEntry(item, catalog));
  const usage = inspectInventory(inventory, rules);
  let freeSlots = usage.freeSlots;
  const slots = [...inventory.slots];
  const instanceIds = new Set(instancesOf(inventory).map(({ instanceId }) => instanceId));
  const accepted: ItemEntry[] = [];
  const remaining: ItemEntry[] = [];
  const reasons: InventoryFailure[] = [];

  const placeInFreeSlot = (entry: ItemEntry): void => {
    slots[firstEmptySlot(slots)] = entry;
    freeSlots--;
  };

  for (const item of offered) {
    const { itemId } = item;
    const definition = getItemDefinition(catalog, itemId);
    const carried = countItem({ ...inventory, slots }, itemId);
    const allowance = Math.max(0, carryLimitOf(definition, usage.capacity) - carried);

    if (item.kind === 'instance') {
      if (instanceIds.has(item.instanceId)) {
        throw new RangeError(`Item "${item.instanceId}" is already in the inventory`);
      }
      instanceIds.add(item.instanceId);
      if (allowance > 0 && freeSlots > 0) {
        placeInFreeSlot(item);
        accepted.push(item);
      } else {
        remaining.push(item);
        reasons.push({
          reason: allowance > 0 ? 'slots-full' : 'carry-limit',
          itemId,
          instanceId: item.instanceId,
          quantity: 1,
        });
      }
      continue;
    }

    const stackLimit = definition.stackLimit ?? 1;
    const allowed = Math.min(item.quantity, allowance);
    let unplaced = allowed;
    const key = stackKey(item);
    for (const [index, entry] of slots.entries()) {
      if (unplaced === 0) break;
      if (entry?.kind !== 'stack' || stackKey(entry) !== key) continue;
      const added = Math.min(unplaced, Math.max(0, stackLimit - entry.quantity));
      slots[index] = { ...entry, quantity: entry.quantity + added };
      unplaced -= added;
    }
    while (unplaced > 0 && freeSlots > 0) {
      const quantity = Math.min(unplaced, stackLimit);
      placeInFreeSlot({ ...item, quantity });
      unplaced -= quantity;
    }

    const placed = allowed - unplaced;
    const overLimit = item.quantity - allowed;
    if (placed > 0) accepted.push({ ...item, quantity: placed });
    if (placed < item.quantity) remaining.push({ ...item, quantity: item.quantity - placed });
    if (overLimit > 0) reasons.push({ reason: 'carry-limit', itemId, quantity: overLimit });
    if (unplaced > 0) reasons.push({ reason: 'slots-full', itemId, quantity: unplaced });
  }

  if (policy !== 'partial' && remaining.length > 0) {
    return { inventory, accepted: [], remaining: offered, reasons };
  }
  return { inventory: { ...inventory, slots }, accepted, remaining, reasons };
}

/**
 * Removes every selected item or none: to consume materials, use a consumable or discard something.
 * The caller decides what happens to the removed items.
 */
export function removeItems(
  inventory: CharacterInventory,
  items: readonly ItemSelection[],
): InventoryResult<{
  readonly inventory: CharacterInventory;
  readonly removed: readonly ItemEntry[];
}> {
  const { slots, taken, missing } = takeItems(inventory.slots, items);
  if (missing.length > 0) return refuse(...missingFailures(missing));
  return { ok: true, inventory: withSlots(inventory, slots), removed: taken };
}

/** Moves part of a stack to the first empty slot. */
export function splitStack(
  inventory: CharacterInventory,
  slot: number,
  quantity: number,
  rules: CarryingRules,
): SlotChange {
  assertInteger(quantity, 'quantity', 1);
  const entry = contentsAt(inventory, slot);
  if (!entry) return refuse({ reason: 'slot-empty' });
  if (entry.kind !== 'stack' || quantity >= entry.quantity) {
    return refuse({ reason: 'insufficient-items', itemId: entry.itemId });
  }
  if (inspectInventory(inventory, rules).freeSlots === 0) return refuse({ reason: 'slots-full' });

  const slots = [...inventory.slots];
  slots[slot] = { ...entry, quantity: entry.quantity - quantity };
  slots[firstEmptySlot(slots)] = { ...entry, quantity };
  return { ok: true, inventory: withSlots(inventory, slots) };
}

/** Fills a stack from another. What does not fit stays where it was. */
export function mergeStacks(
  inventory: CharacterInventory,
  from: number,
  to: number,
  rules: Pick<CarryingRules, 'catalog'>,
): SlotChange {
  const source = contentsAt(inventory, from);
  const target = contentsAt(inventory, to);
  if (!source || !target) return refuse({ reason: 'slot-empty' });
  if (
    from === to ||
    source.kind !== 'stack' ||
    target.kind !== 'stack' ||
    stackKey(source) !== stackKey(target)
  ) {
    return refuse({ reason: 'incompatible-stacks' });
  }
  const stackLimit = getItemDefinition(rules.catalog, target.itemId).stackLimit ?? 1;
  const moved = Math.min(source.quantity, stackLimit - target.quantity);
  if (moved <= 0) return refuse({ reason: 'stack-full', itemId: target.itemId });

  const slots = [...inventory.slots];
  slots[to] = { ...target, quantity: target.quantity + moved };
  slots[from] = moved === source.quantity ? null : { ...source, quantity: source.quantity - moved };
  return { ok: true, inventory: withSlots(inventory, slots) };
}

/** Moves the contents of a slot to another one, exchanging them when it is occupied. */
export function moveSlot(
  inventory: CharacterInventory,
  from: number,
  to: number,
  rules: CarryingRules,
): SlotChange {
  const source = contentsAt(inventory, from);
  const target = contentsAt(inventory, to);
  if (!source) return refuse({ reason: 'slot-empty' });
  if (to >= inspectInventory(inventory, rules).capacity.maximumSlots) {
    return refuse({ reason: 'slots-full' });
  }
  const slots = [...inventory.slots];
  // Filling the gap keeps the list free of holes, which JSON would turn into null.
  while (slots.length < to) slots.push(null);
  slots[from] = target;
  slots[to] = source;
  return { ok: true, inventory: withSlots(inventory, slots) };
}

/** Internal. Replaces the slots and drops the empty ones at the end. */
export function withSlots(
  inventory: CharacterInventory,
  slots: InventorySlots,
): CharacterInventory {
  return {
    ...inventory,
    slots: slots.slice(0, slots.findLastIndex((entry) => entry !== null) + 1),
  };
}

/** Internal. The position after the last slot when none is empty. */
export function firstEmptySlot(slots: InventorySlots): number {
  const index = slots.indexOf(null);
  return index === -1 ? slots.length : index;
}

function contentsAt(inventory: CharacterInventory, slot: number): ItemEntry | null {
  return inventory.slots[assertInteger(slot, 'slot', 0)] ?? null;
}
