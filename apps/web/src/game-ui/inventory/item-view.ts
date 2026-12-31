import type { ItemRarity } from '@mortal-odyssey/game-core';

/** An item as it is shown. The game decides everything about it. */
export interface ItemView {
  readonly name: string;
  readonly icon?: string | undefined;
  readonly quantity?: number | undefined;
  readonly rarity?: ItemRarity | undefined;
  readonly isEquipped?: boolean | undefined;
}

/** The number of dots says the same as the color. */
export const RARITIES: Record<ItemRarity, { label: string; border: string; dots: number }> = {
  common: { label: 'Common', border: 'border-rarity-common!', dots: 1 },
  uncommon: { label: 'Uncommon', border: 'border-rarity-uncommon!', dots: 2 },
  rare: { label: 'Rare', border: 'border-rarity-rare!', dots: 3 },
  epic: { label: 'Epic', border: 'border-rarity-epic!', dots: 4 },
  legendary: { label: 'Legendary', border: 'border-rarity-legendary!', dots: 5 },
};
