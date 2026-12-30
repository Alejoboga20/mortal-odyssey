import type { EncounterContent, EncounterPlacement } from '@mortal-odyssey/game-core';

import { REFERENCE_ENCOUNTERS } from './encounters.js';
import { REFERENCE_QUESTS } from './quests.js';

/**
 * REFERENCE CONTENT for development and tests, not a campaign. Pass it to `createEncounterCatalog` of
 * `game-core`, which validates it.
 */
export const REFERENCE_ENCOUNTER_CONTENT: EncounterContent = {
  encounters: REFERENCE_ENCOUNTERS,
  quests: REFERENCE_QUESTS,
  tables: [],
};

/** Around a settlement at 0,0, on a board that reaches three tiles in every direction. */
export const REFERENCE_ENCOUNTER_PLACEMENTS: readonly EncounterPlacement[] = [
  {
    encounterId: 'inscription-by-the-road',
    definitionId: 'diagnostic-inscription',
    coordinate: { q: 0, r: 1 },
  },
  {
    encounterId: 'storehouse-in-the-grove',
    definitionId: 'diagnostic-storehouse',
    coordinate: { q: -1, r: 2 },
  },
  {
    encounterId: 'traveler-on-the-road',
    definitionId: 'diagnostic-traveler',
    coordinate: { q: 0, r: -1 },
  },
  {
    encounterId: 'bridge-over-the-river',
    definitionId: 'diagnostic-bridge',
    coordinate: { q: 1, r: 0 },
  },
  {
    encounterId: 'ambush-in-the-pass',
    definitionId: 'diagnostic-ambush',
    coordinate: { q: -3, r: 0 },
  },
];
