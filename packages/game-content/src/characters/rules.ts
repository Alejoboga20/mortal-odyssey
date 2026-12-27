import type { CharacterRules } from '@mortal-odyssey/game-core';

/**
 * PROVISIONAL: every number here awaits playtesting. Those marked GDD are the examples of section 07
 * or 12 of the Game Design Document. It defines none of the others: they are placeholders that let the
 * system run, not balance.
 */
export const CHARACTER_RULES: CharacterRules = {
  // GDD: initial scale from 1 to 10.
  attributeMinimum: 1,
  // GDD: 1-2 gives -2, 3-4 gives -1, 5-6 gives 0, and so on up to 13-14, which gives +4.
  attributeModifier: { neutralScore: 5, scoresPerStep: 2 },
  statistics: {
    // Placeholder.
    maximumHealth: { base: 20, attributeFactors: { CON: 4 }, minimum: 1 },
    // Placeholder.
    defense: { base: 10, attributeFactors: { DEX: 1 }, minimum: 0 },
    // Placeholder: only equipment and effects give armor.
    armor: { base: 0, minimum: 0 },
    // Placeholders: attributes do not change these yet.
    movementModifier: { base: 0 },
    actionModifier: { base: 0 },
    inventorySlotModifier: { base: 0 },
    // GDD: initiative is D20 + DEX modifier.
    initiativeModifier: { base: 0, attributeFactors: { DEX: 1 } },
  },
  // GDD: a short campaign has levels 1 to 5, creation grants four attribute points, and the initial
  // maximum is 10. The other numbers are placeholders.
  levels: [
    { attributePoints: 4, skillPoints: 0, attributeMaximum: 10, skillMaximum: 6 },
    {
      attributePoints: 1,
      skillPoints: 2,
      attributeMaximum: 11,
      skillMaximum: 7,
      statisticBonuses: { maximumHealth: 4 },
    },
    {
      attributePoints: 1,
      skillPoints: 2,
      attributeMaximum: 12,
      skillMaximum: 8,
      statisticBonuses: { maximumHealth: 4 },
    },
    {
      attributePoints: 1,
      skillPoints: 2,
      attributeMaximum: 13,
      skillMaximum: 9,
      statisticBonuses: { maximumHealth: 4 },
    },
    {
      attributePoints: 1,
      skillPoints: 2,
      attributeMaximum: 14,
      skillMaximum: 10,
      statisticBonuses: { maximumHealth: 4 },
    },
  ],
};
