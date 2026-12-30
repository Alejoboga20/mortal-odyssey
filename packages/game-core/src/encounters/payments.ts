import type { CharacterId } from '../characters/index.js';
import { missingItems, type ItemCatalog, type ItemEntry } from '../inventory/index.js';
import {
  payItemCost,
  storageAccess,
  type GameSession,
  type SessionTransition,
} from '../session/index.js';
import type { EncounterCost, EncounterItemAmount } from './definitions.js';

const toStacks = (items: readonly EncounterItemAmount[]) =>
  items.map(({ itemId, quantity }) => ({ kind: 'stack', itemId, quantity }) as const);

/** Internal. All of the cost, or a refusal. */
export const payCost = (
  session: GameSession,
  characterId: CharacterId,
  { source, items, drachmas }: EncounterCost,
): SessionTransition =>
  payItemCost(session, { characterId, source, cost: { items: toStacks(items), drachmas } });

/** Internal. As much of the cost as there is. */
export function payAvailable(
  session: GameSession,
  characterId: CharacterId,
  { source, items, drachmas }: EncounterCost,
): SessionTransition {
  const inventory = session.inventories[characterId];
  const holder = source === 'inventory' ? inventory : session.storage;
  const canTake = source === 'inventory' || storageAccess(session, characterId).granted;
  const missing = holder && canTake ? missingItems(holder, toStacks(items)) : toStacks(items);
  const available = items.flatMap(({ itemId, quantity }): EncounterItemAmount[] => {
    const lacking = missing.find((each) => each.kind === 'stack' && each.itemId === itemId);
    const left = quantity - (lacking?.kind === 'stack' ? lacking.quantity : 0);
    return left > 0 ? [{ itemId, quantity: left }] : [];
  });
  const money = Math.min(drachmas, inventory?.drachmas ?? 0);
  if (available.length === 0 && money === 0) return { ok: true, session, events: [] };
  // Without items the storage is not needed, and may be out of reach.
  return payCost(session, characterId, {
    source: available.length > 0 ? source : 'inventory',
    items: available,
    drachmas: money,
  });
}

/** Internal. Items that do not stack become individual ones, named after the reward. */
export const toItemEntries = (
  rewardId: string,
  items: readonly EncounterItemAmount[],
  catalog: ItemCatalog,
): readonly ItemEntry[] =>
  items.flatMap(({ itemId, quantity }): ItemEntry[] =>
    catalog.items.get(itemId)?.stackLimit === null
      ? Array.from({ length: quantity }, (_, index) => ({
          kind: 'instance',
          itemId,
          instanceId: `${rewardId}:${itemId}:${index + 1}`,
        }))
      : [{ kind: 'stack', itemId, quantity }],
  );
