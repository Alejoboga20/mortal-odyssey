import type { ItemDefinition } from '@mortal-odyssey/game-core';

/**
 * Every item that content refers to, besides the basic resources. One list, so that an item is not
 * defined twice. PROVISIONAL: without modifiers, requirements or prices, which nobody has decided.
 * Slots are those of `PROVISIONAL_EQUIPMENT_SLOTS`.
 */
export const ITEMS: readonly ItemDefinition[] = [
  {
    id: 'bronze-sword',
    category: 'weapon',
    name: 'Bronze sword',
    description: 'A short sword for close combat.',
    rarity: 'common',
    stackLimit: null,
    equipmentSlots: ['weapon'],
  },
  {
    id: 'spear',
    category: 'weapon',
    name: 'Spear',
    description: 'Reaches further than a sword.',
    stackLimit: null,
    equipmentSlots: ['weapon'],
  },
  {
    id: 'bow',
    category: 'weapon',
    name: 'Bow',
    description: 'For enemies who are not next to you.',
    stackLimit: null,
    equipmentSlots: ['weapon'],
  },
  {
    id: 'round-shield',
    category: 'armor',
    name: 'Round shield',
    description: 'Protects whoever takes the time to raise it.',
    stackLimit: null,
    equipmentSlots: ['secondary'],
  },
  {
    id: 'philosophical-tome',
    category: 'weapon',
    name: 'Philosophical tome',
    description: 'A heavy argument.',
    stackLimit: null,
    equipmentSlots: ['weapon'],
  },
  {
    id: 'bandages',
    category: 'consumable',
    name: 'Bandages',
    description: 'Clean strips of cloth with herbs.',
    stackLimit: 5,
  },
];
