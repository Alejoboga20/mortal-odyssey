import type { DeityDefinition } from '@mortal-odyssey/game-core';

/**
 * The rest of the approved pantheon: only who they are. They can be patrons and have temples, but give
 * nothing and take no revenge until product defines it. The GDD has candidates for each of them.
 */
const identity = (id: string, name: string, domain: string): DeityDefinition => ({
  id,
  name,
  domain,
  favorThresholds: [],
  offerings: [],
  interventions: [],
  temple: { buildingDefinitionIds: [`temple-of-${id}`], blessing: {} },
  wrath: null,
  appeasements: [],
  metadata: {
    balance: 'provisional',
    notes: 'Identity only: section 13 of the GDD. Benefits, wrath and offerings are missing.',
  },
});

export const DEITIES_WITHOUT_CONTENT: readonly DeityDefinition[] = [
  identity('athena', 'Athena', 'Wisdom, strategy'),
  identity('poseidon', 'Poseidon', 'Sea, storms'),
  identity('hermes', 'Hermes', 'Travelers, trade'),
  identity('apollo', 'Apollo', 'Light, healing'),
  identity('artemis', 'Artemis', 'Hunt, nature'),
  identity('hades', 'Hades', 'Underworld, death'),
  identity('dionysus', 'Dionysus', 'Celebration, madness'),
];
