import { hexEquals, type HexCoordinate } from '../board/index.js';
import {
  getPartyCharacter,
  limitCharacterHealth,
  updatePartyCharacter,
  type CharacterId,
} from '../characters/index.js';
import {
  acquireItems,
  addDrachmas,
  assertUniqueOwnership,
  consumeFromStorage,
  depositAll,
  depositItems,
  equipItem,
  removeItems,
  spendDrachmas,
  transferDrachmas,
  transferItems,
  unequipItem,
  withdrawItems,
  type CharacterInventory,
  type ExchangeAuthorization,
  type InventoryResult,
  type ItemEntry,
  type ItemHolder,
  type ItemSelection,
  type QuantityPolicy,
  type StorageAccess,
} from '../inventory/index.js';
import { carryingRules, characterModifiers, characterStatistics } from './statistics.js';
import { ofCharacter, refuse, refuseItems, succeed } from './transitions.js';
import type {
  GameSession,
  ItemCache,
  ItemCost,
  RewardDelivery,
  SessionRules,
  SessionSuccess,
  SessionTransition,
} from './types.js';

/** Whether a character may use the communal storage: only at the settlement. */
export const storageAccess = (session: GameSession, characterId: CharacterId): StorageAccess => ({
  characterId,
  granted: hexEquals(ofCharacter(session.positions, characterId), session.settlement),
});

/** Whether two characters may exchange things: only on the same tile. */
export const exchangeAuthorization = (
  { positions }: GameSession,
  a: CharacterId,
  b: CharacterId,
): ExchangeAuthorization => ({
  characterIds: [a, b],
  granted: hexEquals(ofCharacter(positions, a), ofCharacter(positions, b)),
});

/** Everyone and everything that holds items. */
export const itemHolders = ({
  inventories,
  storage,
  caches,
}: Pick<GameSession, 'inventories' | 'storage' | 'caches'>): readonly ItemHolder[] => [
  ...Object.values(inventories),
  storage,
  ...caches,
];

/*
 * Internal steps of commands. The caller has already checked who acts and charged for it.
 */

export function collectItems(
  session: GameSession,
  characterId: CharacterId,
  cacheId: string,
  policy: QuantityPolicy,
  rules: SessionRules,
): SessionTransition {
  const cache = session.caches.find(({ id }) => id === cacheId);
  if (!cache) return refuse('unknown-cache');
  if (!hexEquals(cache.position, ofCharacter(session.positions, characterId))) {
    return refuse('not-at-cache');
  }
  const { inventory, accepted, remaining, reasons } = acquireItems(
    ofCharacter(session.inventories, characterId),
    cache.items,
    carryingRules(session, characterId, rules),
    policy,
  );
  if (accepted.length === 0) return refuseItems(reasons);
  const caches = session.caches.flatMap((each): ItemCache[] => {
    if (each !== cache) return [each];
    return remaining.length > 0 ? [{ ...cache, items: remaining }] : [];
  });
  return succeed({ ...withInventories(session, inventory), caches }, [
    { type: 'items-collected', characterId, cacheId, accepted, remaining },
  ]);
}

export function giveItems(
  session: GameSession,
  characterId: CharacterId,
  toCharacterId: CharacterId,
  items: readonly ItemSelection[],
  policy: QuantityPolicy,
  rules: SessionRules,
): SessionTransition {
  if (!Object.hasOwn(session.inventories, toCharacterId)) return refuse('unknown-character');
  const result = transferItems(
    {
      from: ofCharacter(session.inventories, characterId),
      to: ofCharacter(session.inventories, toCharacterId),
      items,
      policy,
      authorization: exchangeAuthorization(session, characterId, toCharacterId),
    },
    carryingRules(session, toCharacterId, rules),
  );
  if (!result.ok) return refuseItems(result.failures);
  return succeed(withInventories(session, result.from, result.to), [
    { type: 'items-given', characterId, toCharacterId, moved: result.moved },
  ]);
}

export function giveDrachmas(
  session: GameSession,
  characterId: CharacterId,
  toCharacterId: CharacterId,
  amount: number,
): SessionTransition {
  if (!Object.hasOwn(session.inventories, toCharacterId)) return refuse('unknown-character');
  const result = transferDrachmas({
    from: ofCharacter(session.inventories, characterId),
    to: ofCharacter(session.inventories, toCharacterId),
    amount,
    authorization: exchangeAuthorization(session, characterId, toCharacterId),
  });
  if (!result.ok) return refuseItems(result.failures);
  return succeed(withInventories(session, result.from, result.to), [
    { type: 'drachmas-given', characterId, toCharacterId, amount },
  ]);
}

/** @param items `all-resources` for every basic resource that the character carries. */
export function depositInStorage(
  session: GameSession,
  characterId: CharacterId,
  items: readonly ItemSelection[] | 'all-resources',
  policy: QuantityPolicy,
  rules: SessionRules,
): SessionTransition {
  const holders = {
    inventory: ofCharacter(session.inventories, characterId),
    storage: session.storage,
    access: storageAccess(session, characterId),
  };
  const result =
    items === 'all-resources'
      ? depositAll(holders, rules.items)
      : depositItems({ ...holders, items, policy }, rules.items);
  if (!result.ok) return refuseItems(result.failures);
  return succeed({ ...withInventories(session, result.inventory), storage: result.storage }, [
    { type: 'items-deposited', characterId, moved: result.moved },
  ]);
}

export function withdrawFromStorage(
  session: GameSession,
  characterId: CharacterId,
  items: readonly ItemSelection[],
  policy: QuantityPolicy,
  rules: SessionRules,
): SessionTransition {
  const result = withdrawItems(
    {
      inventory: ofCharacter(session.inventories, characterId),
      storage: session.storage,
      items,
      policy,
      access: storageAccess(session, characterId),
    },
    carryingRules(session, characterId, rules),
  );
  if (!result.ok) return refuseItems(result.failures);
  return succeed({ ...withInventories(session, result.inventory), storage: result.storage }, [
    { type: 'items-withdrawn', characterId, moved: result.moved },
  ]);
}

export function equip(
  session: GameSession,
  characterId: CharacterId,
  instanceId: string,
  equipmentSlot: string,
  rules: SessionRules,
): SessionTransition {
  const { attributes, skills } = characterStatistics(session, characterId, rules);
  const result = equipItem(
    ofCharacter(session.inventories, characterId),
    { instanceId, equipmentSlot, wearer: { attributes, skills } },
    carryingRules(session, characterId, rules),
  );
  if (!result.ok) return refuseItems(result.failures);
  return succeed(limitHealth(withInventories(session, result.inventory), characterId, rules), [
    { type: 'item-equipped', characterId, equipmentSlot, instanceId },
  ]);
}

export function unequip(
  session: GameSession,
  characterId: CharacterId,
  equipmentSlot: string,
  rules: SessionRules,
): SessionTransition {
  const result = unequipItem(
    ofCharacter(session.inventories, characterId),
    equipmentSlot,
    carryingRules(session, characterId, rules),
  );
  if (!result.ok) return refuseItems(result.failures);
  const { instanceId } = result.unequipped;
  return succeed(limitHealth(withInventories(session, result.inventory), characterId, rules), [
    { type: 'item-unequipped', characterId, equipmentSlot, instanceId },
  ]);
}

/*
 * Steps for other systems. They check the state, not whose turn it is: see `payForAction`.
 */

/**
 * Pays all of a cost or nothing: a field construction or an offering from what the character carries,
 * or something at the base from the communal storage. Drachmas are always the character's.
 */
export function payItemCost(
  session: GameSession,
  {
    characterId,
    source,
    cost: { items, drachmas = 0 },
  }: {
    readonly characterId: CharacterId;
    readonly source: 'inventory' | 'storage';
    readonly cost: ItemCost;
  },
): SessionTransition {
  const spent = spendDrachmas(ofCharacter(session.inventories, characterId), drachmas);
  if (!spent.ok) return refuseItems(spent.failures);
  const { inventory } = spent;
  const paid: InventoryResult<{
    readonly session: GameSession;
    readonly removed: readonly ItemEntry[];
  }> =
    source === 'inventory'
      ? withSession(removeItems(inventory, items), (result) =>
          withInventories(session, result.inventory),
        )
      : withSession(
          consumeFromStorage({
            characterId,
            storage: session.storage,
            items,
            access: storageAccess(session, characterId),
          }),
          ({ storage }) => ({ ...withInventories(session, inventory), storage }),
        );
  if (!paid.ok) return refuseItems(paid.failures);
  return succeed(paid.session, [
    { type: 'cost-paid', characterId, source, items: paid.removed, drachmas },
  ]);
}

/**
 * Gives a reward to a character. What does not fit waits where the character is, in a cache of its
 * own, so nothing is lost. Whether the reward is due, and only once, is up to the caller.
 *
 * @throws RangeError when an item is invalid or already exists, or the cache does.
 */
export function deliverReward(
  session: GameSession,
  {
    rewardId,
    characterId,
    items,
    drachmas = 0,
  }: {
    readonly rewardId: string;
    readonly characterId: CharacterId;
    readonly items: readonly ItemEntry[];
    readonly drachmas?: number;
  },
  rules: SessionRules,
): SessionSuccess {
  const { inventory, accepted, remaining } = acquireItems(
    ofCharacter(session.inventories, characterId),
    items,
    carryingRules(session, characterId, rules),
    'partial',
  );
  const rewarded = withInventories(session, addDrachmas(inventory, drachmas));
  const cacheId = remaining.length > 0 ? `reward:${rewardId}` : null;
  const next =
    cacheId === null
      ? rewarded
      : addCache(rewarded, {
          id: cacheId,
          position: ofCharacter(session.positions, characterId),
          items: remaining,
        });
  assertUniqueOwnership(itemHolders(next));
  const delivery: RewardDelivery = {
    rewardId,
    characterId,
    accepted,
    remaining,
    cacheId,
    drachmas,
  };
  return succeed(next, [{ type: 'reward-delivered', ...delivery }]);
}

/** The caches on a tile. */
export const cachesAt = ({ caches }: GameSession, tile: HexCoordinate): readonly ItemCache[] =>
  caches.filter(({ position }) => hexEquals(position, tile));

function addCache(session: GameSession, cache: ItemCache): GameSession {
  if (session.caches.some(({ id }) => id === cache.id)) {
    throw new RangeError(`Duplicate cache "${cache.id}"`);
  }
  return { ...session, caches: [...session.caches, cache] };
}

/** Losing a bonus can lower the maximum health. */
function limitHealth(
  session: GameSession,
  characterId: CharacterId,
  rules: SessionRules,
): GameSession {
  const character = limitCharacterHealth(
    rules.characters,
    getPartyCharacter(session.party, characterId),
    characterModifiers(session, characterId, rules),
  );
  return { ...session, party: updatePartyCharacter(rules.characters, session.party, character) };
}

function withInventories(
  session: GameSession,
  ...changed: readonly CharacterInventory[]
): GameSession {
  const entries = changed.map((inventory) => [inventory.characterId, inventory] as const);
  return { ...session, inventories: { ...session.inventories, ...Object.fromEntries(entries) } };
}

function withSession<T extends { readonly removed: readonly ItemEntry[] }>(
  result: InventoryResult<T>,
  apply: (result: T) => GameSession,
): InventoryResult<{ readonly session: GameSession; readonly removed: readonly ItemEntry[] }> {
  return result.ok ? { ok: true, session: apply(result), removed: result.removed } : result;
}
