import { describe, expect, it } from 'vitest';

import {
  acquireItems,
  carryingCapacity,
  equipItem,
  equipmentModifiers,
  equippedItem,
  unequipItem,
  type CharacterInventory,
} from '../../src/index.js';
import {
  carrying,
  catalog,
  failuresOf,
  instance,
  reasonsOf,
  rules,
  rulesWith,
  stack,
  succeed,
} from './helpers.js';

const wearer = { attributes: { STR: 5 }, skills: {} };
const sword = instance('diagnostic-sword', 'sword-1');
const otherSword = instance('diagnostic-sword', 'sword-2');
const armor = instance('diagnostic-armor', 'armor-1');
const ring = instance('diagnostic-ring', 'ring-1');
const backpack = instance('diagnostic-backpack', 'backpack-1');

function equip(
  inventory: CharacterInventory,
  instanceId: string,
  equipmentSlot: string,
  using = rules,
) {
  return equipItem(inventory, { instanceId, equipmentSlot, wearer }, using);
}

describe('equipment', () => {
  it('moves an item between the inventory and its equipment slot', () => {
    const inventory = carrying([sword, stack('wood', 1)]);
    const equipped = succeed(equip(inventory, 'sword-1', 'weapon'));
    expect(equipped.inventory.slots).toEqual([null, stack('wood', 1)]);
    expect(equipped.inventory.equipment).toEqual({ weapon: sword });
    expect(equipped.replaced).toBeNull();
    expect(equippedItem(equipped.inventory, 'weapon')).toEqual(sword);

    const back = succeed(unequipItem(equipped.inventory, 'weapon', rules));
    expect(back.inventory).toEqual(inventory);
    expect(reasonsOf(unequipItem(back.inventory, 'weapon', rules))).toEqual(['slot-empty']);
  });

  it('puts a replaced item where the new one was, even without free slots', () => {
    const full = rulesWith({ slots: 2 });
    const inventory = succeed(equip(carrying([sword, otherSword]), 'sword-1', 'weapon')).inventory;
    const filled = acquireItems(inventory, [stack('wood', 1)], full, 'all-or-nothing').inventory;
    const result = succeed(equip(filled, 'sword-2', 'weapon', full));
    expect(result.replaced).toEqual(sword);
    expect(result.inventory.slots).toEqual([stack('wood', 1), sword]);
    expect(result.inventory.equipment).toEqual({ weapon: otherSword });
  });

  it('refuses other slots, other items and items that are not there', () => {
    const inventory = carrying([sword, instance('diagnostic-letter', 'letter')]);
    expect(reasonsOf(equip(inventory, 'sword-1', 'armor'))).toEqual(['wrong-equipment-slot']);
    expect(reasonsOf(equip(inventory, 'letter', 'weapon'))).toEqual(['wrong-equipment-slot']);
    expect(reasonsOf(equip(inventory, 'sword-9', 'weapon'))).toEqual(['insufficient-items']);
  });

  it('checks requirements against the values of the wearer', () => {
    const inventory = carrying([armor]);
    const equipAs = (attributes: Record<string, number>) =>
      equipItem(
        inventory,
        { instanceId: 'armor-1', equipmentSlot: 'armor', wearer: { attributes, skills: {} } },
        rules,
      );
    expect(equipAs({ STR: 5 }).ok).toBe(true);
    expect(reasonsOf(equipAs({ STR: 4 }))).toEqual(['requirement-not-met']);
    expect(reasonsOf(equipAs({}))).toEqual(['requirement-not-met']);
  });

  it('refuses to unequip without a free slot', () => {
    const one = rulesWith({ slots: 1 });
    const inventory = succeed(equip(carrying([sword]), 'sword-1', 'weapon')).inventory;
    const full = acquireItems(inventory, [stack('wood', 1)], one, 'partial').inventory;
    expect(failuresOf(unequipItem(full, 'weapon', one))).toEqual([
      { reason: 'slots-full', quantity: 1 },
    ]);
  });
});

describe('equipment that changes the carrying capacity', () => {
  const equipped = succeed(equip(carrying([backpack, ring]), 'backpack-1', 'accessory')).inventory;

  it('counts only while equipped, and once', () => {
    expect(carryingCapacity(carrying([backpack]), rules)).toEqual(rules.capacity);
    const capacity = carryingCapacity(equipped, rules);
    expect(capacity.maximumSlots).toBe(20);
    expect(capacity.resourceLimits.wood).toBe(30);
    const result = acquireItems(equipped, [stack('wood', 40)], rules, 'partial');
    expect(result.accepted).toEqual([stack('wood', 30)]);
  });

  it('cannot be removed or replaced while its capacity is needed', () => {
    const loaded = acquireItems(equipped, [stack('wood', 25)], rules, 'partial').inventory;
    const expected = [{ reason: 'carry-limit', itemId: 'wood', quantity: 5 }];
    expect(failuresOf(unequipItem(loaded, 'accessory', rules))).toEqual(expected);
    expect(failuresOf(equip(loaded, 'ring-1', 'accessory'))).toEqual(expected);

    const light = acquireItems(equipped, [stack('wood', 20)], rules, 'partial').inventory;
    expect(unequipItem(light, 'accessory', rules).ok).toBe(true);
  });

  it('allows unrelated changes while over the capacity', () => {
    const inventory = carrying([sword, stack('wood', 20)]);
    const reduced = rulesWith({ slots: 1, limits: { wood: 5 } });
    expect(equip(inventory, 'sword-1', 'weapon', reduced).ok).toBe(true);
  });
});

describe('equipment modifiers', () => {
  it('lists each modifier with its source, in the order of the equipment slots', () => {
    const fine = { ...sword, modifiers: [{ kind: 'defense', amount: 1 }] } as const;
    let inventory = carrying([ring, fine]);
    expect(equipmentModifiers(inventory, catalog)).toEqual([]);
    inventory = succeed(equip(inventory, 'ring-1', 'accessory')).inventory;
    inventory = succeed(equip(inventory, 'sword-1', 'weapon')).inventory;

    const weapon = { sourceId: 'equipment:sword-1', equipmentSlot: 'weapon', itemId: sword.itemId };
    expect(equipmentModifiers(inventory, catalog)).toEqual([
      { ...weapon, modifier: { kind: 'skill', id: 'melee', amount: 1 } },
      { ...weapon, modifier: { kind: 'defense', amount: 1 } },
      {
        sourceId: 'equipment:ring-1',
        equipmentSlot: 'accessory',
        itemId: ring.itemId,
        modifier: { kind: 'attribute', id: 'WIS', amount: 1 },
      },
    ]);
  });
});
