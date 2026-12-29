import type { ItemEntry, ItemSelection } from '@mortal-odyssey/game-core';

export const AMOUNTS = ['all', 1, 5, 10, 25] as const;
export type Amount = (typeof AMOUNTS)[number];

/** More than there is stays as chosen, so that the engine can refuse it. */
export const selectionOf = (entry: ItemEntry, amount: Amount): ItemSelection =>
  entry.kind === 'stack' && amount !== 'all' ? { ...entry, quantity: amount } : entry;
