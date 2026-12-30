import type { ItemDefinition } from '@mortal-odyssey/game-core';

/**
 * What the reference recipes make: just enough to show one item of equipment and one that stacks.
 * PROVISIONAL, and not an item catalog. When there is one, these belong in it.
 */
export const CRAFTED_ITEMS: readonly ItemDefinition[] = [
  {
    id: 'bronze-sword',
    category: 'weapon',
    name: 'Bronze sword',
    description: 'A plain sword.',
    rarity: 'common',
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
