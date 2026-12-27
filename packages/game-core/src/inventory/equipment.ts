import { newExcess, type CarryingRules } from './capacity.js';
import { firstEmptySlot, withSlots } from './inventory.js';
import { getItemDefinition, isEquipment, type ItemCatalog } from './items.js';
import type {
  CharacterInventory,
  EquipmentModifier,
  InventoryResult,
  ItemInstance,
} from './types.js';
import { refuse } from './validation.js';

/** Final values of the character, resolved by the caller, that requirements are compared with. */
export interface EquipmentWearer {
  readonly attributes: Readonly<Record<string, number>>;
  readonly skills: Readonly<Record<string, number>>;
}

/** A modifier and the equipped item it comes from. */
export interface EquippedModifier {
  /** Unique to the item. Apply each source once. */
  readonly sourceId: string;
  readonly equipmentSlot: string;
  readonly itemId: string;
  readonly modifier: EquipmentModifier;
}

/**
 * Equips an item from the inventory. An item already in that equipment slot takes its place in the
 * inventory. Refused when the capacity that results cannot hold what the character carries.
 *
 * Requirements are only checked here, against `wearer`. A value it lacks does not meet them.
 */
export function equipItem(
  inventory: CharacterInventory,
  {
    instanceId,
    equipmentSlot,
    wearer,
  }: {
    readonly instanceId: string;
    readonly equipmentSlot: string;
    readonly wearer: EquipmentWearer;
  },
  rules: CarryingRules,
): InventoryResult<{
  readonly inventory: CharacterInventory;
  readonly replaced: ItemInstance | null;
}> {
  const index = inventory.slots.findIndex(
    (entry) => entry?.kind === 'instance' && entry.instanceId === instanceId,
  );
  const item = inventory.slots[index];
  if (item?.kind !== 'instance') return refuse({ reason: 'insufficient-items', instanceId });

  const { itemId } = item;
  const definition = getItemDefinition(rules.catalog, itemId);
  if (!isEquipment(definition) || !definition.equipmentSlots.includes(equipmentSlot)) {
    return refuse({ reason: 'wrong-equipment-slot', itemId, instanceId });
  }
  const unmet = (definition.requirements ?? []).some(({ kind, id, minimum }) => {
    const values = kind === 'attribute' ? wearer.attributes : wearer.skills;
    const value = Object.hasOwn(values, id) ? values[id] : undefined;
    return value === undefined || !(value >= minimum);
  });
  if (unmet) return refuse({ reason: 'requirement-not-met', itemId, instanceId });

  const replaced = equippedItem(inventory, equipmentSlot);
  const slots = [...inventory.slots];
  slots[index] = replaced;
  const result = withSlots(
    { ...inventory, equipment: { ...inventory.equipment, [equipmentSlot]: item } },
    slots,
  );
  const failures = newExcess(inventory, result, rules);
  return failures.length > 0 ? refuse(...failures) : { ok: true, inventory: result, replaced };
}

/**
 * Moves an equipped item to the first empty inventory slot. Refused when it does not fit, or when
 * the capacity without the item cannot hold what the character carries.
 */
export function unequipItem(
  inventory: CharacterInventory,
  equipmentSlot: string,
  rules: CarryingRules,
): InventoryResult<{
  readonly inventory: CharacterInventory;
  readonly unequipped: ItemInstance;
}> {
  const item = equippedItem(inventory, equipmentSlot);
  if (!item) return refuse({ reason: 'slot-empty' });
  const slots = [...inventory.slots];
  slots[firstEmptySlot(slots)] = item;
  const equipment = Object.fromEntries(
    Object.entries(inventory.equipment).filter(([slot]) => slot !== equipmentSlot),
  );
  const result = withSlots({ ...inventory, equipment }, slots);
  const failures = newExcess(inventory, result, rules);
  return failures.length > 0
    ? refuse(...failures)
    : { ok: true, inventory: result, unequipped: item };
}

export function equippedItem(
  inventory: CharacterInventory,
  equipmentSlot: string,
): ItemInstance | null {
  return Object.hasOwn(inventory.equipment, equipmentSlot)
    ? (inventory.equipment[equipmentSlot] ?? null)
    : null;
}

/**
 * The stat modifiers of the equipped items, in the order of the equipment slots. They are neither
 * added up nor applied: how modifiers combine is not decided here. Changes to the carrying capacity
 * are not included, because the inventory operations already apply them.
 */
export function equipmentModifiers(
  inventory: CharacterInventory,
  catalog: ItemCatalog,
): EquippedModifier[] {
  return catalog.equipmentSlots.flatMap((equipmentSlot) => {
    const item = equippedItem(inventory, equipmentSlot);
    if (!item) return [];
    const { itemId, instanceId } = item;
    const definition = getItemDefinition(catalog, itemId);
    const fromDefinition = isEquipment(definition) ? (definition.modifiers ?? []) : [];
    return [...fromDefinition, ...(item.modifiers ?? [])].map((modifier) => ({
      sourceId: `equipment:${instanceId}`,
      equipmentSlot,
      itemId,
      modifier,
    }));
  });
}
