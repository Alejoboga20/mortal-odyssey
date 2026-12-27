import { describe, expect, it } from 'vitest';

import {
  addDrachmas,
  addToStorage,
  assertUniqueOwnership,
  createSettlementStorage,
  deserializeCharacterInventory,
  deserializeSettlementStorage,
  equipItem,
  removeItems,
  serializeCharacterInventory,
  serializeSettlementStorage,
} from '../../src/index.js';
import { carrying, catalog, instance, rules, stack, succeed } from './helpers.js';

const sword = {
  ...instance('diagnostic-sword', 'sword-1'),
  properties: { quality: 'fine' },
  modifiers: [{ kind: 'defense', amount: 1 }],
} as const;
const letter = instance('diagnostic-letter', 'letter-1');

function toJson(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

describe('character inventory data', () => {
  let inventory = carrying([sword, stack('wood', 12), letter]);
  inventory = succeed(
    equipItem(
      inventory,
      {
        instanceId: 'sword-1',
        equipmentSlot: 'weapon',
        wearer: { attributes: {}, skills: {} },
      },
      rules,
    ),
  ).inventory;
  inventory = succeed(removeItems(addDrachmas(inventory, 7), [stack('wood', 2)])).inventory;
  const data = serializeCharacterInventory(inventory);

  it('survives JSON, with empty slots and equipment', () => {
    expect(inventory.slots).toEqual([null, stack('wood', 10), null, letter]);
    expect(deserializeCharacterInventory(toJson(data), catalog)).toEqual(inventory);
  });

  it.each<[string, unknown]>([
    ['no object', null],
    ['another version', { ...data, version: 2 }],
    ['no character', { ...data, characterId: '' }],
    ['no slots', { ...data, slots: {} }],
    ['no equipment', { ...data, equipment: [] }],
    ['a negative balance', { ...data, drachmas: -1 }],
    ['an empty stack', { ...data, slots: [stack('wood', 0)] }],
    ['a stack over its limit', { ...data, slots: [stack('wood', 11)] }],
    ['an unknown item', { ...data, slots: [stack('gold', 1)] }],
    ['an unknown kind', { ...data, slots: [{ ...letter, kind: 'pile' }] }],
    ['an invalid property', { ...data, slots: [{ ...letter, properties: { a: null } }] }],
    ['an instance twice', { ...data, slots: [letter, letter] }],
    ['an equipped item also in a slot', { ...data, slots: [sword] }],
    ['an item in the wrong equipment slot', { ...data, equipment: { armor: sword } }],
    ['an equipped stack', { ...data, equipment: { weapon: stack('wood', 1) } }],
  ])('rejects %s', (_, invalid) => {
    expect(() => deserializeCharacterInventory(toJson(invalid), catalog)).toThrow(RangeError);
  });

  it('accepts an inventory over its carrying limit', () => {
    const over = { ...data, slots: [stack('wood', 10), stack('wood', 10), stack('wood', 10)] };
    expect(deserializeCharacterInventory(toJson(over), catalog).slots).toHaveLength(3);
  });
});

describe('settlement storage data', () => {
  it('survives JSON in canonical order', () => {
    const items = [stack('wood', 50), letter, stack('herbs', 1)];
    const storage = addToStorage(createSettlementStorage(), items, catalog);
    expect(addToStorage(createSettlementStorage(), items.toReversed(), catalog)).toEqual(storage);
    const data = toJson(serializeSettlementStorage(storage));
    expect(deserializeSettlementStorage(data, catalog)).toEqual(storage);
  });

  it.each<[string, unknown]>([
    ['another version', { version: 0, items: [] }],
    ['no items', { version: 1 }],
    ['an instance twice', { version: 1, items: [letter, letter] }],
    ['an invalid quantity', { version: 1, items: [stack('wood', -1)] }],
  ])('rejects %s', (_, invalid) => {
    expect(() => deserializeSettlementStorage(invalid, catalog)).toThrow(RangeError);
  });
});

it('finds an instance owned twice, equipped or not', () => {
  const equipped = { ...carrying([]), equipment: { weapon: sword } };
  const other = carrying([sword], 'ally');
  expect(() => {
    assertUniqueOwnership([equipped, carrying([letter], 'ally')]);
  }).not.toThrow();
  expect(() => {
    assertUniqueOwnership([equipped, other]);
  }).toThrow('"sword-1" exists twice');
});
