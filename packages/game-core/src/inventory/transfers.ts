/*
 * Operations for gameplay that move things between holders. Each one needs an authorization from the
 * caller, who knows where the characters are. Without it, or when refused, nothing changes.
 */
import type { CarryingRules } from './capacity.js';
import { addDrachmas, spendDrachmas } from './currency.js';
import { missingFailures, takeItems } from './entries.js';
import { acquireItems, withSlots } from './inventory.js';
import {
  getItemDefinition,
  MATERIAL_CATEGORIES,
  type ItemCatalog,
  type ItemCategory,
} from './items.js';
import { addToStorage, removeFromStorage } from './storage.js';
import type {
  CharacterInventory,
  InventoryFailure,
  InventoryResult,
  InventorySlots,
  ItemEntry,
  ItemSelection,
  QuantityPolicy,
  SettlementStorage,
} from './types.js';
import { refuse } from './validation.js';

/** Whether a character may use the storage now, which requires being at the base. */
export interface StorageAccess {
  readonly characterId: string;
  readonly granted: boolean;
}

/** Whether two characters may exchange things now, which requires sharing a hexagon. */
export interface ExchangeAuthorization {
  /** In any order. */
  readonly characterIds: readonly [string, string];
  readonly granted: boolean;
}

export interface MovedItems {
  readonly moved: readonly ItemEntry[];
  /** Requested but not moved. They are still where they were, if they existed. */
  readonly remaining: readonly ItemSelection[];
  /** Why some items remain. */
  readonly reasons: readonly InventoryFailure[];
}

type StorageTransfer = InventoryResult<
  {
    readonly inventory: CharacterInventory;
    readonly storage: SettlementStorage;
  } & MovedItems
>;

/**
 * Gives items to another character. `rules` are those of the receiver.
 *
 * @throws RangeError when both are the same character.
 */
export function transferItems(
  {
    from,
    to,
    items,
    policy,
    authorization,
  }: {
    readonly from: CharacterInventory;
    readonly to: CharacterInventory;
    readonly items: readonly ItemSelection[];
    readonly policy: QuantityPolicy;
    readonly authorization: ExchangeAuthorization;
  },
  rules: CarryingRules,
): InventoryResult<
  { readonly from: CharacterInventory; readonly to: CharacterInventory } & MovedItems
> {
  if (!canExchange(from, to, authorization)) return refuse({ reason: 'unauthorized' });
  const result = moveItems(from.slots, items, policy, (offered) => {
    const { inventory, ...rest } = acquireItems(to, offered, rules, policy);
    return { target: inventory, ...rest };
  });
  if (!result.ok) return result;
  const { source, target, ...moved } = result;
  return { from: withSlots(from, source), to: target, ...moved };
}

/** @throws RangeError when both are the same character or the amount is invalid. */
export function transferDrachmas({
  from,
  to,
  amount,
  authorization,
}: {
  readonly from: CharacterInventory;
  readonly to: CharacterInventory;
  readonly amount: number;
  readonly authorization: ExchangeAuthorization;
}): InventoryResult<{ readonly from: CharacterInventory; readonly to: CharacterInventory }> {
  if (!canExchange(from, to, authorization)) return refuse({ reason: 'unauthorized' });
  const spent = spendDrachmas(from, amount);
  if (!spent.ok) return spent;
  return { ok: true, from: spent.inventory, to: addDrachmas(to, amount) };
}

/**
 * Moves items from a character to the storage. Only materials are storable unless `categories` says
 * otherwise: whether the storage takes other items is an open design decision.
 */
export function depositItems(
  {
    inventory,
    storage,
    items,
    policy,
    access,
    categories = MATERIAL_CATEGORIES,
  }: {
    readonly inventory: CharacterInventory;
    readonly storage: SettlementStorage;
    readonly items: readonly ItemSelection[];
    readonly policy: QuantityPolicy;
    readonly access: StorageAccess;
    readonly categories?: readonly ItemCategory[];
  },
  catalog: ItemCatalog,
): StorageTransfer {
  if (!hasAccess(inventory, access)) return refuse({ reason: 'unauthorized' });
  const result = moveItems(inventory.slots, items, policy, (offered) => {
    const isStorable = ({ itemId }: ItemEntry): boolean =>
      categories.includes(getItemDefinition(catalog, itemId).category);
    const accepted = offered.filter(isStorable);
    const remaining = offered.filter((item) => !isStorable(item));
    return {
      target: addToStorage(storage, accepted, catalog),
      accepted,
      remaining,
      reasons: remaining.map((item) => ({
        reason: 'not-storable',
        itemId: item.itemId,
        quantity: item.kind === 'stack' ? item.quantity : 1,
      })),
    };
  });
  if (!result.ok) return result;
  const { source, target, ...moved } = result;
  return { inventory: withSlots(inventory, source), storage: target, ...moved };
}

/**
 * Deposits everything a character carries of some categories: only basic resources unless told
 * otherwise. Succeeds without moving anything when there is nothing to deposit.
 *
 * @param except Item identifiers to keep.
 */
export function depositAll(
  {
    inventory,
    storage,
    access,
    categories = ['basic-resource'],
    except = [],
  }: {
    readonly inventory: CharacterInventory;
    readonly storage: SettlementStorage;
    readonly access: StorageAccess;
    readonly categories?: readonly ItemCategory[];
    readonly except?: readonly string[];
  },
  catalog: ItemCatalog,
): StorageTransfer {
  const items = inventory.slots
    .filter((entry) => entry !== null)
    .filter(
      (entry) =>
        categories.includes(getItemDefinition(catalog, entry.itemId).category) &&
        !except.includes(entry.itemId),
    );
  return depositItems(
    { inventory, storage, items, policy: 'all-or-nothing', access, categories },
    catalog,
  );
}

/** Moves items from the storage to a character, within what the character can carry. */
export function withdrawItems(
  {
    inventory,
    storage,
    items,
    policy,
    access,
  }: {
    readonly inventory: CharacterInventory;
    readonly storage: SettlementStorage;
    readonly items: readonly ItemSelection[];
    readonly policy: QuantityPolicy;
    readonly access: StorageAccess;
  },
  rules: CarryingRules,
): StorageTransfer {
  if (!hasAccess(inventory, access)) return refuse({ reason: 'unauthorized' });
  const result = moveItems(storage.items, items, policy, (offered) => {
    const acquired = acquireItems(inventory, offered, rules, policy);
    return { ...acquired, target: acquired.inventory };
  });
  if (!result.ok) return result;
  const { source, target, moved, remaining, reasons } = result;
  return {
    ok: true,
    inventory: target,
    storage: { items: source.filter((entry) => entry !== null) },
    moved,
    remaining,
    reasons,
  };
}

/**
 * Consumes stored items on behalf of a character, all or none: for construction or crafting at the
 * base. Who may spend shared resources is an open design decision, left to `access`.
 */
export function consumeFromStorage({
  characterId,
  storage,
  items,
  access,
}: {
  readonly characterId: string;
  readonly storage: SettlementStorage;
  readonly items: readonly ItemSelection[];
  readonly access: StorageAccess;
}): ReturnType<typeof removeFromStorage> {
  return hasAccess({ characterId }, access)
    ? removeFromStorage(storage, items)
    : refuse({ reason: 'unauthorized' });
}

/**
 * Takes the selected items from a source and offers them to a target. What the target does not
 * accept never leaves the source. Refused when nothing could be moved, or, with `all-or-nothing`,
 * when something could not.
 */
function moveItems<T>(
  source: InventorySlots,
  items: readonly ItemSelection[],
  policy: QuantityPolicy,
  offer: (items: readonly ItemEntry[]) => {
    readonly target: T;
    readonly accepted: readonly ItemEntry[];
    readonly remaining: readonly ItemEntry[];
    readonly reasons: readonly InventoryFailure[];
  },
): InventoryResult<{ readonly source: InventorySlots; readonly target: T } & MovedItems> {
  const { taken, missing } = takeItems(source, items);
  if (policy !== 'partial' && missing.length > 0) return refuse(...missingFailures(missing));
  const { target, accepted, remaining, reasons } = offer(taken);
  const failures = [...missingFailures(missing), ...reasons];
  if (failures.length > 0 && (policy !== 'partial' || accepted.length === 0)) {
    return refuse(...failures);
  }
  return {
    ok: true,
    source: takeItems(source, accepted).slots,
    target,
    moved: accepted,
    remaining: [...missing, ...remaining],
    reasons: failures,
  };
}

function hasAccess(character: { readonly characterId: string }, access: StorageAccess): boolean {
  return access.granted && access.characterId === character.characterId;
}

function canExchange(
  from: CharacterInventory,
  to: CharacterInventory,
  { granted, characterIds }: ExchangeAuthorization,
): boolean {
  if (from.characterId === to.characterId) {
    throw new RangeError('A character cannot exchange things with itself');
  }
  return (
    granted && characterIds.includes(from.characterId) && characterIds.includes(to.characterId)
  );
}
