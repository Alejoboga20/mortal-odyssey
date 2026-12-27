import type { ContentMetadata, ProfessionDefinition } from '@mortal-odyssey/game-core';

const FROM_GDD: ContentMetadata = {
  balance: 'provisional',
  notes: 'Attributes: example of GDD section 07. Starting skills: placeholder.',
};

const PLACEHOLDER: ContentMetadata = {
  balance: 'provisional',
  notes: 'Attributes and starting skills: placeholder. The GDD has no example.',
};

/**
 * The eight initial professions of section 05 of the Game Design Document, whose identities and
 * affinities are confirmed. PROVISIONAL: all numbers. A skill of affinity starts at 4, the only value
 * that the GDD shows (engineering +4), so professions with more of them start with more.
 */
export const PROFESSIONS: readonly ProfessionDefinition[] = [
  {
    id: 'engineer',
    name: 'Engineer',
    description: 'Construction, mechanisms, repair and fabrication.',
    baseAttributes: { STR: 4, DEX: 6, CON: 5, INT: 8, WIS: 5, CHA: 4 },
    affinities: { attributeIds: ['INT'], skillIds: ['engineering', 'fabrication'] },
    startingSkills: { engineering: 4, fabrication: 4 },
    techniqueIds: ['improvised-defense'],
    metadata: FROM_GDD,
  },
  {
    id: 'physician',
    name: 'Physician',
    description: 'Healing, injuries, illness and preparations.',
    baseAttributes: { STR: 3, DEX: 5, CON: 5, INT: 8, WIS: 7, CHA: 5 },
    affinities: { attributeIds: ['INT', 'WIS'], skillIds: ['medicine', 'herbalism'] },
    startingSkills: { medicine: 4, herbalism: 4 },
    techniqueIds: ['emergency-stabilization'],
    metadata: FROM_GDD,
  },
  {
    id: 'philosopher',
    name: 'Philosopher',
    description: 'Reasoning, research, strategy and persuasion.',
    baseAttributes: { STR: 2, DEX: 3, CON: 4, INT: 7, WIS: 9, CHA: 7 },
    affinities: {
      attributeIds: ['INT', 'WIS', 'CHA'],
      skillIds: ['research', 'philosophy', 'persuasion'],
    },
    startingSkills: { research: 4, philosophy: 4, persuasion: 4 },
    techniqueIds: ['existential-crisis'],
    metadata: FROM_GDD,
  },
  {
    id: 'soldier',
    name: 'Soldier',
    description: 'Combat, protection and physical challenges.',
    baseAttributes: { STR: 8, DEX: 6, CON: 8, INT: 3, WIS: 3, CHA: 5 },
    affinities: { attributeIds: ['STR', 'CON'], skillIds: ['melee', 'defense', 'athletics'] },
    startingSkills: { melee: 4, defense: 4, athletics: 4 },
    techniqueIds: ['hoplite-formation'],
    metadata: FROM_GDD,
  },
  {
    id: 'hunter',
    name: 'Hunter',
    description: 'Tracking, perception, survival and ranged combat.',
    baseAttributes: { STR: 5, DEX: 8, CON: 6, INT: 4, WIS: 7, CHA: 3 },
    affinities: {
      attributeIds: ['DEX', 'WIS'],
      skillIds: ['marksmanship', 'tracking', 'perception', 'survival', 'stealth'],
    },
    startingSkills: { marksmanship: 4, tracking: 4, perception: 4, survival: 4, stealth: 4 },
    techniqueIds: ['predator-instinct'],
    metadata: PLACEHOLDER,
  },
  {
    id: 'priest',
    name: 'Priest',
    description: 'Religion, rituals, divine effects and curses.',
    baseAttributes: { STR: 4, DEX: 4, CON: 5, INT: 5, WIS: 8, CHA: 6 },
    affinities: { attributeIds: ['WIS'], skillIds: ['religion'] },
    startingSkills: { religion: 4 },
    techniqueIds: ['divine-judgment'],
    metadata: PLACEHOLDER,
  },
  {
    id: 'merchant',
    name: 'Merchant',
    description: 'Trade, negotiation, resources and contacts.',
    baseAttributes: { STR: 4, DEX: 5, CON: 5, INT: 6, WIS: 4, CHA: 9 },
    affinities: { attributeIds: ['CHA'], skillIds: ['persuasion', 'trade'] },
    startingSkills: { persuasion: 4, trade: 4 },
    techniqueIds: ['premium-pepper'],
    metadata: PLACEHOLDER,
  },
  {
    id: 'navigator',
    name: 'Navigator',
    description: 'Orientation, travel, routes and maritime exploration.',
    baseAttributes: { STR: 5, DEX: 6, CON: 6, INT: 5, WIS: 8, CHA: 3 },
    affinities: { attributeIds: ['WIS'], skillIds: ['navigation'] },
    startingSkills: { navigation: 4 },
    techniqueIds: ['man-overboard'],
    metadata: PLACEHOLDER,
  },
];
