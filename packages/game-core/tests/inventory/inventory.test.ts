import { describe, expect, it } from 'vitest';

import {
  acquireItems,
  countItem,
  createCharacterInventory,
  createInventoryCapacity,
  inspectInventory,
  mergeStacks,
  missingItems,
  modifyCapacity,
  moveSlot,
  PROVISIONAL_INVENTORY_CAPACITY,
  removeItems,
  splitStack,
  type ItemEntry,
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

describe('adding items', () => {
  it('starts empty', () => {
    const empty = createCharacterInventory('hero');
    expect(empty).toEqual({ characterId: 'hero', slots: [], equipment: {}, drachmas: 0 });
    expect(inspectInventory(empty, rules)).toMatchObject({ usedSlots: 0, freeSlots: 16 });
    expect(() => createCharacterInventory('')).toThrow(RangeError);
  });

  it('fills compatible stacks before using new slots', () => {
    const inventory = carrying([stack('wood', 7), stack('herbs', 1)]);
    const result = acquireItems(inventory, [stack('wood', 8)], rules, 'all-or-nothing');
    expect(result.inventory.slots).toEqual([
      stack('wood', 10),
      stack('herbs', 1),
      stack('wood', 5),
    ]);
    expect(result.accepted).toEqual([stack('wood', 8)]);
    expect(inventory.slots[0]).toEqual(stack('wood', 7));
  });

  it('uses the first empty slot', () => {
    const inventory = carrying([stack('wood', 1), stack('stone', 1), stack('metal', 1)]);
    const { inventory: gap } = succeed(removeItems(inventory, [stack('stone', 1)]));
    expect(gap.slots[1]).toBeNull();
    expect(acquireItems(gap, [stack('herbs', 2)], rules, 'partial').inventory.slots[1]).toEqual(
      stack('herbs', 2),
    );
  });

  it('keeps stacks with different properties apart', () => {
    const inventory = carrying([
      stack('diagnostic-potion', 1, { quality: 'fine', batch: 1 }),
      stack('diagnostic-potion', 1),
      stack('diagnostic-potion', 1, { batch: 1, quality: 'fine' }),
    ]);
    expect(inventory.slots).toEqual([
      stack('diagnostic-potion', 2, { batch: 1, quality: 'fine' }),
      stack('diagnostic-potion', 1),
    ]);
    expect(reasonsOf(mergeStacks(inventory, 0, 1, rules))).toEqual(['incompatible-stacks']);
  });

  it('gives every instance its own slot', () => {
    const letters = [instance('diagnostic-letter', 'a'), instance('diagnostic-letter', 'b')];
    expect(carrying(letters).slots).toEqual(letters);
  });

  it.each<[string, unknown]>([
    ['zero units', stack('wood', 0)],
    ['negative units', stack('wood', -1)],
    ['fractions', stack('wood', 1.5)],
    ['NaN', stack('wood', NaN)],
    ['an unknown item', stack('gold', 1)],
    ['a stack of a non-stackable item', stack('diagnostic-sword', 1)],
    ['an instance of a stackable item', instance('wood', 'a')],
    ['an instance without identifier', instance('diagnostic-sword', '')],
    ['a material with properties', stack('wood', 1, { wet: true })],
  ])('throws for %s', (_, item) => {
    expect(() =>
      acquireItems(createCharacterInventory('hero'), [item as ItemEntry], rules, 'partial'),
    ).toThrow(RangeError);
  });

  it('throws for an instance that is already there', () => {
    const letter = instance('diagnostic-letter', 'a');
    expect(() => acquireItems(carrying([letter]), [letter], rules, 'partial')).toThrow(RangeError);
  });
});

describe('carrying limits', () => {
  it('limits a resource even with empty slots', () => {
    const result = acquireItems(
      carrying([stack('wood', 15)]),
      [stack('wood', 9)],
      rules,
      'partial',
    );
    expect(result.accepted).toEqual([stack('wood', 5)]);
    expect(result.remaining).toEqual([stack('wood', 4)]);
    expect(result.reasons).toEqual([{ reason: 'carry-limit', itemId: 'wood', quantity: 4 }]);
    expect(inspectInventory(result.inventory, rules).freeSlots).toBe(14);
  });

  it('runs out of slots before reaching the limit of a resource', () => {
    const small = rulesWith({ slots: 1 });
    const empty = createCharacterInventory('hero');
    const result = acquireItems(empty, [stack('wood', 25)], small, 'partial');
    expect(result.inventory.slots).toEqual([stack('wood', 10)]);
    expect(result.reasons).toEqual([
      { reason: 'carry-limit', itemId: 'wood', quantity: 5 },
      { reason: 'slots-full', itemId: 'wood', quantity: 10 },
    ]);
  });

  it('counts repeated items of one offer together', () => {
    const offer = [stack('metal', 6), stack('metal', 6)];
    const result = acquireItems(createCharacterInventory('hero'), offer, rules, 'partial');
    expect(result.accepted).toEqual([stack('metal', 6), stack('metal', 4)]);
    expect(result.remaining).toEqual([stack('metal', 2)]);
  });

  it('limits special materials, and requires their limit', () => {
    const offer = [stack('diagnostic-material', 4)];
    const empty = createCharacterInventory('hero');
    expect(acquireItems(empty, offer, rules, 'partial').remaining).toEqual([
      stack('diagnostic-material', 1),
    ]);
    const incomplete = { catalog, capacity: PROVISIONAL_INVENTORY_CAPACITY };
    expect(() => acquireItems(empty, offer, incomplete, 'partial')).toThrow(RangeError);
  });

  it('adds up modifiers in any order without going below 0', () => {
    const modifiers = [
      { sourceId: 'strength', kind: 'resource', itemId: 'stone', amount: 4 },
      { sourceId: 'curse', kind: 'resource', itemId: 'stone', amount: -30 },
      { sourceId: 'blessing', kind: 'resource', itemId: 'stone', amount: 12 },
      { sourceId: 'blessing', kind: 'slots', amount: 2 },
    ] as const;
    const result = modifyCapacity(rules.capacity, modifiers);
    expect(result.maximumSlots).toBe(18);
    expect(result.resourceLimits.stone).toBe(2);
    expect(modifyCapacity(rules.capacity, modifiers.toReversed())).toEqual(result);
    expect(modifyCapacity(rules.capacity, [modifiers[1]]).resourceLimits.stone).toBe(0);
  });

  it('rejects modifiers applied twice or without a limit to change', () => {
    const bonus = { sourceId: 'bonus', kind: 'slots', amount: 1 } as const;
    expect(() => modifyCapacity(rules.capacity, [bonus, bonus])).toThrow('twice');
    expect(() =>
      modifyCapacity(rules.capacity, [
        { sourceId: 'bonus', kind: 'resource', itemId: 'gold', amount: 1 },
      ]),
    ).toThrow('no carrying limit');
  });

  it('requires a limit for every basic resource', () => {
    expect(() =>
      createInventoryCapacity({ maximumSlots: 16, resourceLimits: { wood: 20 } }),
    ).toThrow('Missing carrying limit of "stone"');
    expect(() => createInventoryCapacity({ ...rules.capacity, maximumSlots: -1 })).toThrow(
      RangeError,
    );
  });

  it('keeps everything when the capacity is reduced, and blocks only additions', () => {
    const inventory = carrying([stack('wood', 20), stack('herbs', 5)]);
    const reduced = rulesWith({ slots: 2, limits: { wood: 12 } });
    const usage = inspectInventory(inventory, reduced);
    expect(usage).toMatchObject({ usedSlots: 3, freeSlots: 0, excessSlots: 1 });
    expect(usage.resources[0]).toEqual({
      itemId: 'wood',
      quantity: 20,
      limit: 12,
      free: 0,
      excess: 8,
    });

    const offer = [stack('wood', 1), stack('herbs', 1), stack('stone', 1)];
    const result = acquireItems(inventory, offer, reduced, 'partial');
    // Herbs still fit in their stack.
    expect(result.accepted).toEqual([stack('herbs', 1)]);
    const relieved = succeed(removeItems(inventory, [stack('wood', 10)])).inventory;
    expect(inspectInventory(relieved, reduced).excessSlots).toBe(0);
  });
});

describe('rewards', () => {
  const reward = [stack('metal', 4), instance('diagnostic-letter', 'a')];

  it('accepts everything that fits', () => {
    const result = acquireItems(createCharacterInventory('hero'), reward, rules, 'all-or-nothing');
    expect(result).toMatchObject({ accepted: reward, remaining: [], reasons: [] });
  });

  it('keeps the whole reward outside when one part does not fit', () => {
    const inventory = carrying([stack('metal', 8)]);
    const result = acquireItems(inventory, reward, rules, 'all-or-nothing');
    expect(result.inventory).toBe(inventory);
    expect(result.accepted).toEqual([]);
    expect(result.remaining).toEqual(reward);
    expect(result.reasons).toEqual([{ reason: 'carry-limit', itemId: 'metal', quantity: 2 }]);
  });

  it('reports a complete overflow, which can be collected later', () => {
    const inventory = carrying([stack('wood', 1)]);
    const full = rulesWith({ slots: 1 });
    const result = acquireItems(inventory, reward, full, 'partial');
    expect(result.inventory).toEqual(inventory);
    expect(result.remaining).toEqual(reward);
    expect(result.reasons.map(({ reason }) => reason)).toEqual(['slots-full', 'slots-full']);

    const later = acquireItems(result.inventory, result.remaining, rules, 'all-or-nothing');
    expect(later.accepted).toEqual(reward);
  });
});

describe('removing items', () => {
  it('takes from the last stacks first and leaves no empty stacks', () => {
    const inventory = carrying([stack('wood', 15), stack('herbs', 1)]);
    const result = succeed(removeItems(inventory, [stack('wood', 6)]));
    expect(result.inventory.slots).toEqual([stack('wood', 9), null, stack('herbs', 1)]);
    expect(result.removed).toEqual([stack('wood', 6)]);
  });

  it('consumes every resource or none', () => {
    const inventory = carrying([stack('wood', 5), stack('metal', 1)]);
    const cost = [stack('wood', 3), stack('metal', 2), stack('stone', 1)];
    expect(missingItems(inventory, cost)).toEqual([stack('metal', 1), stack('stone', 1)]);
    expect(failuresOf(removeItems(inventory, cost))).toEqual([
      { reason: 'insufficient-items', itemId: 'metal', quantity: 1 },
      { reason: 'insufficient-items', itemId: 'stone', quantity: 1 },
    ]);
    expect(countItem(inventory, 'wood')).toBe(5);
  });

  it('adds up repeated requirements', () => {
    const inventory = carrying([stack('wood', 5)]);
    expect(missingItems(inventory, [stack('wood', 3), stack('wood', 3)])).toEqual([
      stack('wood', 1),
    ]);
  });

  it('removes one instance once', () => {
    const letter = instance('diagnostic-letter', 'a');
    const inventory = carrying([letter]);
    expect(succeed(removeItems(inventory, [letter])).inventory.slots).toEqual([]);
    expect(reasonsOf(removeItems(inventory, [letter, letter]))).toEqual(['insufficient-items']);
  });

  it.each([0, -1, 0.5])('throws for a quantity of %d', (quantity) => {
    const inventory = carrying([stack('wood', 5)]);
    expect(() => removeItems(inventory, [stack('wood', quantity)])).toThrow(RangeError);
  });
});

describe('arranging slots', () => {
  const inventory = carrying([stack('wood', 10), stack('stone', 2)]);

  it('splits a stack and merges it again', () => {
    const split = succeed(splitStack(inventory, 0, 4, rules)).inventory;
    expect(split.slots).toEqual([stack('wood', 6), stack('stone', 2), stack('wood', 4)]);
    expect(succeed(mergeStacks(split, 2, 0, rules)).inventory).toEqual(inventory);
  });

  it('merges only up to the stack limit', () => {
    const wood = carrying([stack('wood', 16)]);
    const split = succeed(splitStack(wood, 0, 3, rules)).inventory;
    expect(split.slots).toEqual([stack('wood', 7), stack('wood', 6), stack('wood', 3)]);
    const merged = succeed(mergeStacks(split, 1, 0, rules)).inventory;
    expect(merged.slots).toEqual([stack('wood', 10), stack('wood', 3), stack('wood', 3)]);
    expect(reasonsOf(mergeStacks(merged, 1, 0, rules))).toEqual(['stack-full']);
  });

  it('refuses impossible splits and merges', () => {
    expect(reasonsOf(splitStack(inventory, 0, 10, rules))).toEqual(['insufficient-items']);
    expect(reasonsOf(splitStack(inventory, 5, 1, rules))).toEqual(['slot-empty']);
    expect(reasonsOf(splitStack(inventory, 0, 1, rulesWith({ slots: 2 })))).toEqual(['slots-full']);
    expect(reasonsOf(mergeStacks(inventory, 0, 1, rules))).toEqual(['incompatible-stacks']);
    expect(reasonsOf(mergeStacks(inventory, 0, 0, rules))).toEqual(['incompatible-stacks']);
    expect(() => splitStack(inventory, 0, 0, rules)).toThrow(RangeError);
    expect(() => splitStack(inventory, -1, 1, rules)).toThrow(RangeError);
  });

  it('moves to empty slots and exchanges occupied ones', () => {
    expect(succeed(moveSlot(inventory, 0, 3, rules)).inventory.slots).toEqual([
      null,
      stack('stone', 2),
      null,
      stack('wood', 10),
    ]);
    expect(succeed(moveSlot(inventory, 0, 1, rules)).inventory.slots).toEqual([
      stack('stone', 2),
      stack('wood', 10),
    ]);
    expect(succeed(moveSlot(inventory, 1, 1, rules)).inventory).toEqual(inventory);
    expect(reasonsOf(moveSlot(inventory, 0, 16, rules))).toEqual(['slots-full']);
    expect(reasonsOf(moveSlot(inventory, 7, 0, rules))).toEqual(['slot-empty']);
  });
});
