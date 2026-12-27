import { describe, expect, it } from 'vitest';

import {
  BASIC_RESOURCE_IDS,
  BASIC_RESOURCES,
  createItemCatalog,
  getItemDefinition,
  type EquipmentDefinition,
  type ItemDefinition,
} from '../../src/index.js';
import { catalog } from './helpers.js';

const potion: ItemDefinition = {
  id: 'potion',
  category: 'consumable',
  name: 'Potion',
  description: '',
  stackLimit: 5,
};
const sword: EquipmentDefinition = {
  id: 'sword',
  category: 'weapon',
  name: 'Sword',
  description: '',
  stackLimit: null,
  equipmentSlots: ['weapon'],
};

describe('item catalog', () => {
  it('provides the five basic resources with the provisional stack limits', () => {
    expect(BASIC_RESOURCES.map(({ id }) => id)).toEqual(BASIC_RESOURCE_IDS);
    expect(BASIC_RESOURCES.map(({ stackLimit }) => stackLimit)).toEqual([10, 8, 5, 10, 10]);
  });

  it('finds definitions and rejects unknown items', () => {
    expect(getItemDefinition(catalog, 'wood').category).toBe('basic-resource');
    expect(() => getItemDefinition(catalog, 'drachmas')).toThrow(RangeError);
  });

  it.each<[string, unknown]>([
    ['an invalid id', { ...potion, id: 'Big Potion' }],
    ['an empty name', { ...potion, name: ' ' }],
    ['a stack limit of 0', { ...potion, stackLimit: 0 }],
    ['a consumable without stack limit', { ...potion, stackLimit: null }],
    ['an unknown category', { ...potion, category: 'food' }],
    ['an unknown rarity', { ...potion, rarity: 'divine' }],
    ['an unknown basic resource', { ...potion, category: 'basic-resource' }],
    ['a basic resource in another category', { ...potion, id: 'wood' }],
    ['stackable equipment', { ...sword, stackLimit: 2 }],
    ['a weapon without equipment slot', { ...sword, equipmentSlots: [] }],
    ['an unknown equipment slot', { ...sword, equipmentSlots: ['tail'] }],
    ['an unknown modifier', { ...sword, modifiers: [{ kind: 'luck', amount: 1 }] }],
    [
      'a requirement for a profession',
      { ...sword, requirements: [{ kind: 'profession', id: 'soldier', minimum: 1 }] },
    ],
    [
      'a repeated capacity change',
      {
        ...sword,
        capacityChanges: [
          { kind: 'slots', amount: 1 },
          { kind: 'slots', amount: 2 },
        ],
      },
    ],
    [
      'a capacity change of an unknown item',
      { ...sword, capacityChanges: [{ kind: 'resource', itemId: 'gold', amount: 1 }] },
    ],
  ])('rejects %s', (_, definition) => {
    expect(() => createItemCatalog([definition as ItemDefinition], ['weapon'])).toThrow(RangeError);
  });

  it('accepts valid definitions once', () => {
    expect(createItemCatalog([potion, sword], ['weapon']).items.size).toBe(2);
    expect(() => createItemCatalog([potion, potion], [])).toThrow('Duplicate item');
    expect(() => createItemCatalog([], ['weapon', 'weapon'])).toThrow('Duplicate equipment slot');
  });
});
