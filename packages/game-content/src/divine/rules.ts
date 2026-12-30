import type { ContentMetadata, DivineRules } from '@mortal-odyssey/game-core';

export const DIVINE_PLACEHOLDER: ContentMetadata = {
  balance: 'provisional',
  notes: 'Domain, blessing and wrath: section 13 of the GDD. All numbers: placeholder.',
};

/**
 * PROVISIONAL. The scale is the example of section 13 of the Game Design Document. It leaves the rest
 * open: these are placeholders that let the system run, not balance.
 */
export const DIVINE_RULES: DivineRules = {
  favor: { minimum: 0, maximum: 100 },
  // GDD: the favor of the previous patron is lost.
  patronage: {
    initialFavor: 0,
    favorAfterChange: 0,
    actionCost: 1,
    places: ['temple', 'sanctuary'],
  },
};
