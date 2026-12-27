/*
 * TECHNICAL FIXTURES for tests and development. Not game content: the items other than the basic
 * resources, and all their values, are arbitrary and set no precedent.
 */
import type { InventoryCapacity } from './capacity.js';
import { createItemCatalog, type ItemCatalog, type ItemDefinition } from './items.js';
import {
  BASIC_RESOURCES,
  PROVISIONAL_EQUIPMENT_SLOTS,
  PROVISIONAL_INVENTORY_CAPACITY,
} from './provisional.js';

const DIAGNOSTIC_ITEMS: readonly ItemDefinition[] = [
  {
    id: 'diagnostic-material',
    category: 'special-material',
    name: 'Diagnostic material',
    description: 'A special material with its own carrying limit.',
    stackLimit: 2,
  },
  {
    id: 'diagnostic-potion',
    category: 'consumable',
    name: 'Diagnostic potion',
    description: 'A stackable consumable without a carrying limit.',
    stackLimit: 5,
  },
  {
    id: 'diagnostic-sword',
    category: 'weapon',
    name: 'Diagnostic sword',
    description: 'A weapon without requirements.',
    rarity: 'common',
    stackLimit: null,
    equipmentSlots: ['weapon'],
    modifiers: [{ kind: 'skill', id: 'melee', amount: 1 }],
  },
  {
    id: 'diagnostic-armor',
    category: 'armor',
    name: 'Diagnostic armor',
    description: 'Armor with a requirement and a penalty.',
    rarity: 'uncommon',
    stackLimit: null,
    equipmentSlots: ['armor'],
    requirements: [{ kind: 'attribute', id: 'STR', minimum: 5 }],
    modifiers: [
      { kind: 'armor', amount: 2 },
      { kind: 'movement', amount: -1 },
    ],
  },
  {
    id: 'diagnostic-ring',
    category: 'accessory',
    name: 'Diagnostic ring',
    description: 'An accessory.',
    rarity: 'rare',
    stackLimit: null,
    equipmentSlots: ['accessory'],
    modifiers: [{ kind: 'attribute', id: 'WIS', amount: 1 }],
  },
  {
    id: 'diagnostic-backpack',
    category: 'accessory',
    name: 'Diagnostic backpack',
    description: 'Changes the carrying capacity while equipped.',
    rarity: 'common',
    stackLimit: null,
    equipmentSlots: ['accessory'],
    capacityChanges: [
      { kind: 'slots', amount: 4 },
      { kind: 'resource', itemId: 'wood', amount: 10 },
    ],
  },
  {
    id: 'diagnostic-letter',
    category: 'quest',
    name: 'Diagnostic letter',
    description: 'A quest item that does not stack.',
    stackLimit: null,
  },
];

export function createDiagnosticCatalog(): ItemCatalog {
  return createItemCatalog([...BASIC_RESOURCES, ...DIAGNOSTIC_ITEMS], PROVISIONAL_EQUIPMENT_SLOTS);
}

/** The provisional capacity, plus a limit for the diagnostic material. */
export function createDiagnosticCapacity(): InventoryCapacity {
  return {
    ...PROVISIONAL_INVENTORY_CAPACITY,
    resourceLimits: {
      ...PROVISIONAL_INVENTORY_CAPACITY.resourceLimits,
      'diagnostic-material': 3,
    },
  };
}
