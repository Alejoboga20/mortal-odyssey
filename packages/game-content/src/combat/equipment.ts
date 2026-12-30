import type { CombatEquipmentDefinition } from '@mortal-odyssey/game-core';

/** What the weapons and shields in `ITEMS` do in combat. Anyone can use any of them. */
export const COMBAT_EQUIPMENT: readonly CombatEquipmentDefinition[] = [
  { itemId: 'bronze-sword', abilityIds: ['sword-slash'] },
  { itemId: 'spear', abilityIds: ['spear-thrust'] },
  { itemId: 'bow', abilityIds: ['bow-shot'] },
  { itemId: 'round-shield', abilityIds: ['raise-shield'] },
  { itemId: 'philosophical-tome', abilityIds: ['tome-strike'] },
];
