import { expect, it } from 'vitest';

import {
  acquireItems,
  assertUniqueOwnership,
  BASIC_RESOURCE_IDS,
  countItem,
  createCharacterInventory,
  createRandom,
  createSettlementStorage,
  depositAll,
  depositItems,
  deserializeCharacterInventory,
  equipItem,
  inspectInventory,
  mergeStacks,
  moveSlot,
  pickRandom,
  serializeCharacterInventory,
  splitStack,
  transferItems,
  unequipItem,
  withdrawItems,
  type CharacterInventory,
  type InventoryResult,
  type ItemEntry,
  type SettlementStorage,
} from '../../src/index.js';
import { catalog, instance, rulesWith, stack } from './helpers.js';

const TRACKED = [...BASIC_RESOURCE_IDS, 'diagnostic-potion', 'diagnostic-backpack'];
const rules = rulesWith({ slots: 6 });

/** The operations that succeeded with any seed. */
const done = new Set<string>();

/** Random operations between two characters, the storage and what was left on the ground. */
it.each(['a', 'b', 'c', 'd', 'e'])('conserves every item (seed %s)', (seed) => {
  const random = createRandom(seed);
  let hero = createCharacterInventory('hero');
  let ally = createCharacterInventory('ally');
  let storage: SettlementStorage = createSettlementStorage();
  let ground: readonly ItemEntry[] = [
    ...BASIC_RESOURCE_IDS.map((id) => stack(id, 45)),
    stack('diagnostic-potion', 12),
    instance('diagnostic-backpack', 'pack-1'),
    instance('diagnostic-backpack', 'pack-2'),
  ];

  const total = (itemId: string): number => {
    const equipped = [hero, ally].flatMap(({ equipment }) => Object.values(equipment));
    return (
      countItem(hero, itemId) +
      countItem(ally, itemId) +
      countItem(storage, itemId) +
      countItem({ items: [...ground, ...equipped] }, itemId)
    );
  };
  const before = TRACKED.map(total);

  const wearer = { attributes: {}, skills: {} };
  const access = { characterId: 'hero', granted: true };
  const authorization = { characterIds: ['hero', 'ally'], granted: true } as const;
  const onHero = (name: string, result: InventoryResult<{ inventory: CharacterInventory }>) => {
    if (!result.ok) return;
    hero = result.inventory;
    done.add(name);
  };

  for (let step = 0; step < 600; step++) {
    const policy = pickRandom(random, ['all-or-nothing', 'partial'] as const);
    const items = [
      stack(pickRandom(random, BASIC_RESOURCE_IDS), random.nextInt(1, 12)),
      ...(random.nextInt(0, 3) === 0 ? [instance('diagnostic-backpack', 'pack-1')] : []),
    ];
    const slot = random.nextInt(0, 7);
    const otherSlot = random.nextInt(0, 7);

    switch (random.nextInt(0, 9)) {
      case 0: {
        const result = acquireItems(hero, ground, rules, 'partial');
        hero = result.inventory;
        ground = result.remaining;
        if (result.accepted.length > 0) done.add('acquire');
        break;
      }
      case 1: {
        const result = transferItems({ from: hero, to: ally, items, policy, authorization }, rules);
        if (result.ok) {
          hero = result.from;
          ally = result.to;
          done.add('give');
        }
        break;
      }
      case 2: {
        const result = transferItems({ from: ally, to: hero, items, policy, authorization }, rules);
        if (result.ok) {
          hero = result.to;
          ally = result.from;
          done.add('receive');
        }
        break;
      }
      case 3: {
        const result = depositItems({ inventory: hero, storage, items, policy, access }, catalog);
        if (result.ok) storage = result.storage;
        onHero('deposit', result);
        break;
      }
      case 4: {
        const result = withdrawItems({ inventory: hero, storage, items, policy, access }, rules);
        if (result.ok) storage = result.storage;
        onHero('withdraw', result);
        break;
      }
      case 5: {
        if (random.nextInt(0, 3) > 0) break;
        const result = depositAll({ inventory: hero, storage, access }, catalog);
        if (result.ok) storage = result.storage;
        onHero('deposit all', result);
        break;
      }
      case 6:
        onHero('split', splitStack(hero, slot, random.nextInt(1, 5), rules));
        break;
      case 7:
        onHero('merge', mergeStacks(hero, slot, otherSlot, rules));
        break;
      case 8:
        onHero('move', moveSlot(hero, slot, otherSlot, rules));
        break;
      default: {
        const instanceId = pickRandom(random, ['pack-1', 'pack-2']);
        const equip = { instanceId, equipmentSlot: 'accessory', wearer };
        if (random.nextInt(0, 1) === 0) onHero('equip', equipItem(hero, equip, rules));
        else onHero('unequip', unequipItem(hero, 'accessory', rules));
      }
    }

    expect(TRACKED.map(total)).toEqual(before);
    assertUniqueOwnership([hero, ally, storage, { items: ground }]);
    for (const inventory of [hero, ally]) {
      const usage = inspectInventory(inventory, rules);
      expect(usage.excessSlots).toBe(0);
      expect(usage.resources.every(({ excess }) => excess === 0)).toBe(true);
      // Also checks the stack limits and that the state is canonical.
      const data: unknown = JSON.parse(JSON.stringify(serializeCharacterInventory(inventory)));
      expect(deserializeCharacterInventory(data, catalog)).toEqual(inventory);
    }
  }
});

it('exercised every operation, instead of only refusing them', () => {
  expect([...done].sort()).toEqual([
    'acquire',
    'deposit',
    'deposit all',
    'equip',
    'give',
    'merge',
    'move',
    'receive',
    'split',
    'unequip',
    'withdraw',
  ]);
});
