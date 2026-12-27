import {
  acquireItems,
  createCharacterInventory,
  createDiagnosticCapacity,
  createDiagnosticCatalog,
  type CarryingRules,
  type CharacterInventory,
  type InventoryCapacity,
  type InventoryFailure,
  type InventoryResult,
  type ItemEntry,
  type ItemInstance,
  type ItemStack,
} from '../../src/index.js';

export const catalog = createDiagnosticCatalog();
export const rules: CarryingRules = { catalog, capacity: createDiagnosticCapacity() };

export function rulesWith(capacity: {
  readonly slots?: number;
  readonly limits?: InventoryCapacity['resourceLimits'];
}): CarryingRules {
  const { maximumSlots, resourceLimits } = rules.capacity;
  return {
    catalog,
    capacity: {
      maximumSlots: capacity.slots ?? maximumSlots,
      resourceLimits: { ...resourceLimits, ...capacity.limits },
    },
  };
}

export function stack(itemId: string, quantity: number, properties?: ItemStack['properties']) {
  return { kind: 'stack', itemId, quantity, ...(properties && { properties }) } as const;
}

export function instance(itemId: string, instanceId: string): ItemInstance {
  return { kind: 'instance', itemId, instanceId };
}

/** An inventory holding exactly these items. */
export function carrying(
  items: readonly ItemEntry[],
  characterId = 'hero',
  using = rules,
): CharacterInventory {
  const result = acquireItems(
    createCharacterInventory(characterId),
    items,
    using,
    'all-or-nothing',
  );
  if (result.remaining.length > 0) throw new Error('The test items do not fit');
  return result.inventory;
}

export function succeed<T>(result: InventoryResult<T>): T {
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.failures)}`);
  return result;
}

export function failuresOf(result: InventoryResult<unknown>): readonly InventoryFailure[] {
  if (result.ok) throw new Error('Expected a refusal');
  return result.failures;
}

export function reasonsOf(result: InventoryResult<unknown>): string[] {
  return failuresOf(result).map(({ reason }) => reason);
}
