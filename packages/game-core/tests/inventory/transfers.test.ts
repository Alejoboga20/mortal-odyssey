import { describe, expect, it } from 'vitest';

import {
  addDrachmas,
  addToStorage,
  canAfford,
  consumeFromStorage,
  countItem,
  createCharacterInventory,
  createSettlementStorage,
  depositAll,
  depositItems,
  missingItems,
  spendDrachmas,
  transferDrachmas,
  transferItems,
  withdrawItems,
  type QuantityPolicy,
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

const authorization = { characterIds: ['ally', 'hero'], granted: true } as const;
const access = { characterId: 'hero', granted: true };
const sword = instance('diagnostic-sword', 'sword-1');

describe('Drachmas', () => {
  const rich = addDrachmas(createCharacterInventory('hero'), 50);
  const poor = createCharacterInventory('ally');

  it('adds and spends without using slots', () => {
    expect(rich).toMatchObject({ drachmas: 50, slots: [] });
    expect(canAfford(rich, 50)).toBe(true);
    expect(succeed(spendDrachmas(rich, 50)).inventory.drachmas).toBe(0);
    expect(failuresOf(spendDrachmas(rich, 51))).toEqual([
      { reason: 'insufficient-funds', quantity: 1 },
    ]);
  });

  it.each([-1, 0.5, NaN, Infinity])('throws for an amount of %d', (amount) => {
    expect(() => addDrachmas(rich, amount)).toThrow(RangeError);
    expect(() => spendDrachmas(rich, amount)).toThrow(RangeError);
    expect(() => canAfford(rich, amount)).toThrow(RangeError);
  });

  it('throws when a balance stops being exact', () => {
    expect(() => addDrachmas(rich, Number.MAX_SAFE_INTEGER)).toThrow(RangeError);
  });

  it('transfers between characters', () => {
    const result = succeed(transferDrachmas({ from: rich, to: poor, amount: 20, authorization }));
    expect([result.from.drachmas, result.to.drachmas]).toEqual([30, 20]);
    const back = { from: poor, to: rich, amount: 1, authorization };
    expect(reasonsOf(transferDrachmas(back))).toEqual(['insufficient-funds']);
    const denied = { ...authorization, granted: false };
    expect(
      reasonsOf(transferDrachmas({ from: rich, to: poor, amount: 1, authorization: denied })),
    ).toEqual(['unauthorized']);
  });
});

describe('transfers between characters', () => {
  const from = carrying([stack('wood', 15), sword]);
  const to = carrying([stack('wood', 12)], 'ally');
  const give = (items: Parameters<typeof transferItems>[0]['items'], policy: QuantityPolicy) =>
    transferItems({ from, to, items, policy, authorization }, rules);

  it('moves items and instances', () => {
    const result = succeed(give([stack('wood', 8), sword], 'all-or-nothing'));
    expect(result.from.slots).toEqual([stack('wood', 7)]);
    expect(result.to.slots).toEqual([stack('wood', 10), stack('wood', 10), sword]);
    expect(result).toMatchObject({ remaining: [], reasons: [] });
  });

  it('refuses the whole transfer when something is missing or does not fit', () => {
    expect(failuresOf(give([sword, stack('stone', 1)], 'all-or-nothing'))).toEqual([
      { reason: 'insufficient-items', itemId: 'stone', quantity: 1 },
    ]);
    expect(failuresOf(give([sword, stack('wood', 9)], 'all-or-nothing'))).toEqual([
      { reason: 'carry-limit', itemId: 'wood', quantity: 1 },
    ]);
  });

  it('moves a part only when asked to, and reports the rest', () => {
    const result = succeed(give([stack('wood', 18)], 'partial'));
    expect(result.moved).toEqual([stack('wood', 8)]);
    expect(result.remaining).toEqual([stack('wood', 3), stack('wood', 7)]);
    expect(result.reasons).toEqual([
      { reason: 'insufficient-items', itemId: 'wood', quantity: 3 },
      { reason: 'carry-limit', itemId: 'wood', quantity: 7 },
    ]);
    expect(countItem(result.from, 'wood') + countItem(result.to, 'wood')).toBe(27);
    expect(reasonsOf(give([stack('stone', 1)], 'partial'))).toEqual(['insufficient-items']);
  });

  it('gives the item that exists, not the one described in the request', () => {
    const forged = { ...sword, itemId: 'diagnostic-armor', properties: { quality: 'divine' } };
    expect(succeed(give([forged], 'all-or-nothing')).moved).toEqual([sword]);
  });

  it('requires an authorization for these two characters', () => {
    const attempt = (characterIds: readonly [string, string], granted: boolean) =>
      transferItems(
        {
          from,
          to,
          items: [sword],
          policy: 'partial',
          authorization: { characterIds, granted },
        },
        rules,
      );
    expect(reasonsOf(attempt(['hero', 'ally'], false))).toEqual(['unauthorized']);
    expect(reasonsOf(attempt(['hero', 'stranger'], true))).toEqual(['unauthorized']);
    expect(() =>
      transferItems({ from, to: from, items: [sword], policy: 'partial', authorization }, rules),
    ).toThrow(RangeError);
  });
});

describe('settlement storage', () => {
  const inventory = carrying([
    stack('wood', 15),
    stack('metal', 5),
    stack('diagnostic-material', 2),
    stack('diagnostic-potion', 1),
    sword,
  ]);
  const storage = addToStorage(
    createSettlementStorage(),
    [stack('wood', 100), stack('stone', 3)],
    catalog,
  );

  it('deposits materials beyond the limits of a character', () => {
    const items = [stack('wood', 12), stack('diagnostic-material', 1)];
    const result = succeed(
      depositItems({ inventory, storage, items, policy: 'all-or-nothing', access }, catalog),
    );
    expect(countItem(result.storage, 'wood')).toBe(112);
    expect(countItem(result.inventory, 'wood')).toBe(3);
    expect(countItem(result.storage, 'diagnostic-material')).toBe(1);
  });

  it('stores other categories only when told to', () => {
    const request = { inventory, storage, items: [stack('wood', 1), sword], access };
    expect(reasonsOf(depositItems({ ...request, policy: 'all-or-nothing' }, catalog))).toEqual([
      'not-storable',
    ]);
    const partial = succeed(depositItems({ ...request, policy: 'partial' }, catalog));
    expect(partial.moved).toEqual([stack('wood', 1)]);
    expect(partial.inventory.slots).toContainEqual(sword);
    const categories = ['weapon', 'basic-resource'] as const;
    const all = depositItems({ ...request, policy: 'all-or-nothing', categories }, catalog);
    expect(succeed(all).storage.items).toContainEqual(sword);
  });

  it('deposits all basic resources and nothing else', () => {
    const result = succeed(depositAll({ inventory, storage, access }, catalog));
    expect(result.inventory.slots.filter((entry) => entry !== null)).toEqual([
      stack('diagnostic-material', 2),
      stack('diagnostic-potion', 1),
      sword,
    ]);
    expect(countItem(result.storage, 'wood')).toBe(115);
    expect(result.remaining).toEqual([]);

    const kept = succeed(depositAll({ inventory, storage, access, except: ['wood'] }, catalog));
    expect(kept.moved).toEqual([stack('metal', 5)]);
    const again = succeed(depositAll({ ...result, access }, catalog));
    expect(again.moved).toEqual([]);
  });

  it('withdraws within the capacity of the character', () => {
    const request = { inventory, storage, items: [stack('wood', 10)], access };
    expect(failuresOf(withdrawItems({ ...request, policy: 'all-or-nothing' }, rules))).toEqual([
      { reason: 'carry-limit', itemId: 'wood', quantity: 5 },
    ]);
    const result = succeed(withdrawItems({ ...request, policy: 'partial' }, rules));
    expect(countItem(result.inventory, 'wood')).toBe(20);
    expect(countItem(result.storage, 'wood')).toBe(95);

    const full = rulesWith({ slots: 6 });
    const stone = { ...request, items: [stack('stone', 1)], policy: 'partial' } as const;
    expect(reasonsOf(withdrawItems(stone, full))).toEqual(['slots-full']);
  });

  it('consumes several resources, all or none', () => {
    const consume = (wood: number, stone: number) =>
      consumeFromStorage({
        characterId: 'hero',
        storage,
        items: [stack('wood', wood), stack('stone', stone)],
        access,
      });
    expect(succeed(consume(60, 3)).storage.items).toEqual([stack('wood', 40)]);
    expect(reasonsOf(consume(60, 4))).toEqual(['insufficient-items']);
    expect(missingItems(storage, [stack('stone', 5)])).toEqual([stack('stone', 2)]);
    expect(countItem(storage, 'wood')).toBe(100);
  });

  it.each([
    ['without access', { characterId: 'hero', granted: false }],
    ['with the access of someone else', { characterId: 'ally', granted: true }],
  ])('refuses every operation %s', (_, denied) => {
    const items = [stack('wood', 1)];
    const request = {
      inventory,
      storage,
      items,
      policy: 'partial',
      access: denied,
    } as const;
    expect(reasonsOf(depositItems(request, catalog))).toEqual(['unauthorized']);
    expect(reasonsOf(depositAll(request, catalog))).toEqual(['unauthorized']);
    expect(reasonsOf(withdrawItems(request, rules))).toEqual(['unauthorized']);
    expect(reasonsOf(consumeFromStorage({ ...request, characterId: 'hero' }))).toEqual([
      'unauthorized',
    ]);
  });
});
