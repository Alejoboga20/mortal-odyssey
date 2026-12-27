import type { CharacterInventory, InventoryResult } from './types.js';
import { assertInteger, refuse } from './validation.js';

/*
 * Drachmas are whole numbers without fractions. Amounts are never negative: adding and spending are
 * different operations.
 */

export function canAfford(inventory: CharacterInventory, amount: number): boolean {
  return inventory.drachmas >= assertInteger(amount, 'amount of Drachmas', 0);
}

/** @throws RangeError when the amount is invalid or the balance stops being a safe integer. */
export function addDrachmas(inventory: CharacterInventory, amount: number): CharacterInventory {
  const added = assertInteger(amount, 'amount of Drachmas', 0);
  return {
    ...inventory,
    drachmas: assertInteger(inventory.drachmas + added, 'balance of Drachmas', 0),
  };
}

export function spendDrachmas(
  inventory: CharacterInventory,
  amount: number,
): InventoryResult<{ readonly inventory: CharacterInventory }> {
  if (!canAfford(inventory, amount)) {
    return refuse({ reason: 'insufficient-funds', quantity: amount - inventory.drachmas });
  }
  return { ok: true, inventory: { ...inventory, drachmas: inventory.drachmas - amount } };
}
