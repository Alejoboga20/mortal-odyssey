/*
 * PROVISIONAL values from section 10 of the Game Design Document, subject to playtesting. Nothing in
 * this module reads them: callers pass them, or others, to the operations.
 */
import type { InventoryCapacity } from './capacity.js';
import type { BasicResourceDefinition } from './items.js';

export const PROVISIONAL_EQUIPMENT_SLOTS = ['weapon', 'secondary', 'armor', 'accessory'] as const;

export const PROVISIONAL_INVENTORY_CAPACITY: InventoryCapacity = {
  maximumSlots: 16,
  resourceLimits: { wood: 20, stone: 16, metal: 10, herbs: 20, textiles: 20 },
};

/** The five confirmed resources. Their stack limits are provisional. */
export const BASIC_RESOURCES: readonly BasicResourceDefinition[] = [
  {
    id: 'wood',
    category: 'basic-resource',
    name: 'Wood',
    description: 'Buildings, tools, bows and ships.',
    stackLimit: 10,
  },
  {
    id: 'stone',
    category: 'basic-resource',
    name: 'Stone',
    description: 'Buildings, walls and bridges.',
    stackLimit: 8,
  },
  {
    id: 'metal',
    category: 'basic-resource',
    name: 'Metal',
    description: 'Weapons, armor and mechanisms.',
    stackLimit: 5,
  },
  {
    id: 'herbs',
    category: 'basic-resource',
    name: 'Herbs',
    description: 'Medicines and consumables.',
    stackLimit: 10,
  },
  {
    id: 'textiles',
    category: 'basic-resource',
    name: 'Textiles',
    description: 'Clothing, bandages and ropes.',
    stackLimit: 10,
  },
];
